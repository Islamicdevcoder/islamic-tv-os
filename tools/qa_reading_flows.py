#!/usr/bin/env python3
"""Offline reading, local audio and recovery checks. Requires Chrome and websocket-client."""
import argparse
import base64
import json
from pathlib import Path
import time

import qa_full_matrix as qm
from qa_contrast import AUDIT_JS
from qa_layout_parity import chrome_path


class Offline(qm.CDP):
    def offline(self):
        self.call('Fetch.enable', patterns=[{'urlPattern': 'http*://*'}])

    def intercept(self, p):
        if p['request']['url'].startswith(self.origin + '/'):
            msg = dict(id=-1, method='Fetch.continueRequest', params=dict(requestId=p['requestId']))
        else:
            msg = dict(id=-1, method='Fetch.failRequest',
                       params=dict(requestId=p['requestId'], errorReason='InternetDisconnected'))
        self.ws.send(json.dumps(msg))


# No audio source reaches the media pipeline. Tests drive the events and positions.
SILENT = """
HTMLMediaElement.prototype.play = function () { return Promise.resolve(); };
window.qaMedia = el => {
  Object.defineProperties(el, {
    src: { value: '', writable: true }, paused: { value: true, writable: true },
    currentTime: { value: 0, writable: true }, ended: { value: false, writable: true }
  });
  el.play = () => { el.paused = false; return Promise.resolve(); };
  el.pause = () => { el.paused = true; };
  el.load = () => { el.src = ''; el.currentTime = 0; };
};
"""

# Page numbers and verse references only. No external images, audio or synthetic scripture.
SETUP = """
window.M = MushafEngine; window.A = AudioEngine; window.V = __ISLAMIC_APP__.v54;
window.L = LocalQuran; window.el = A.getElement(); qaMedia(el);
window.q = id => document.getElementById(id);
window.focusId = () => V.focused() && V.focused().id;
window.st = M.getState;
window.failPages = false;
window.waitMs = ms => new Promise(r => setTimeout(r, ms));
TvBridge.hasNativeAudio = () => false;
TvBridge.fetchMushafPage = async page => {
  if (failPages) throw Error('offline');
  const first = page === 604 ? 6222 : page === 1 ? 1 : 8 + (page - 2) * 5;
  const verses = Array.from({length: page === 604 ? 15 : page === 1 ? 7 : 5}, (_, i) =>
    Object.assign({verseId: first+i}, IslamicData.verseIdToSurahAyah(first+i)));
  return {ok:true, page, verses, imageUrl: 'assets/img/patterns/rosette.svg?p=' + page};
};
window.keys = (...codes) => codes.forEach(keyCode =>
  document.dispatchEvent(new KeyboardEvent('keydown', {bubbles:true, keyCode})));
window.dataFile = path => {
  const f = new File(['fixture'], path.split('/').pop(), {type:'audio/mpeg',lastModified:123});
  Object.defineProperty(f, 'webkitRelativePath', {value:path});
  return f;
};
"""

def open_app(c, phone, lang, theme, width, height):
    c.reset()
    # Each scenario starts without the previous scenario's bookmark or warmed pages.
    c.call('Storage.clearDataForOrigin', origin=c.origin, storageTypes='local_storage,indexeddb')
    c.call('Emulation.setDeviceMetricsOverride', width=width, height=height, mobile=phone, deviceScaleFactor=1)
    c.call('Emulation.setTouchEmulationEnabled', enabled=phone)
    source = SILENT + ('' if phone else qm.TV_STUBS['lg-plain'])
    script = c.call('Page.addScriptToEvaluateOnNewDocument', source=source)['identifier']
    url = c.origin + f'/index.html?demo=1&qa=reading-flows&lang={lang}&theme={theme}&w={width}'
    c.call('Page.navigate', url=url)
    c.wait(f'location.href==={json.dumps(url)} && window.__ISLAMIC_APP__ && __ISLAMIC_APP__.phone.ready() && !!window.LocalQuran', 15)
    c.call('Page.removeScriptToEvaluateOnNewDocument', identifier=script)
    c.js(SETUP)
    c.js(AUDIT_JS)


def snapshot(c, label):
    time.sleep(.35)
    shot = c.call('Page.captureScreenshot', format='jpeg', quality=88)
    (c.out / f'{label}.jpg').write_bytes(base64.b64decode(shot['data']))


def check(c, name, expr):
    result = c.js(expr)
    print(('PASS' if result is True else 'FAIL'), name, '' if result is True else str(result), flush=True)
    if result is not True:
        c.failures.append(name)


def tv(c):
    open_app(c, False, 'ar', 'royal-navy', 1366, 768)
    c.js("V.showRoom('mushaf')")
    c.wait("st().rightData && q('m-loadstate').hidden && focusId()==='book'")
    check(c, 'TV layout and two pages', "V.isTv() && st().leftPage===2")
    c.js('keys(37)')
    c.wait("st().rightPage===3 && !st().loading")
    c.js('keys(39)')
    c.wait("st().rightPage===1 && !st().loading")
    check(c, 'forward and reverse keep book focus', "focusId()==='book'")
    c.js('M.selectAyah(2,4);failPages=true;M.goToPage(19)')
    c.wait("st().pageError && !q('mls-retry').hidden")
    check(c, 'failed jump keeps bookmark and focuses Retry',
          "st().savedAyah===4 && st().savedSurah===2 && focusId()==='mls-retry'")
    snapshot(c, 'tv-retry')
    contrast(c)
    c.js('failPages=false;keys(13)')
    c.wait("!st().loading && st().rightPage===19 && st().rightData && q('m-loadstate').hidden")
    # Large jumps offer to mark skipped pages as read. Decline with Back.
    if c.js("V.topModal()===q('picker-modal')"):
        c.js('keys(461)')
    check(c, 'OK retries and refocuses book', "focusId()==='book' || focusId()")
    c.js('failPages=true;M.goToSurah(114)')
    c.js('failPages=false;M.retrySpread()')
    check(c, 'retry reopens the requested surah on a shared page', 'st().activeAyah.surah===114 || st().activeAyah.surah')
    if c.js("V.topModal()===q('picker-modal')"):
        c.js('keys(461)')
    c.js("M.goToPage(2).then(()=>M.selectAyah(2,4))")
    c.js('M.retrySpread()')
    check(c, 'image retry keeps selected left-page ayah',
          'st().activeAyah.ayah===4 && st().activeAyah.surah===2 || [st().savedSurah,st().savedAyah]')
    c.js('M.nextSpread();M.nextSpread();M.nextAyah(false)')
    time.sleep(.35)
    check(c, 'rapid page turns followed by ayah skip settle',
          '!st().loading && !!st().rightData || [st().loading,st().pendingTarget]')
    c.js("M.goToPage(1)")
    check(c, 'declining jump never fills unread pages', "M.getKhatmahStats().readCount<10")
    ayah_audio(c)
    time.sleep(.35)
    c.js("keys(461)")
    c.wait("V.activeRoom()!=='mushaf'")
    c.js("q('pc-read').click()")
    c.wait("q('reading-modal').classList.contains('is-open') && q('rm-text').textContent")
    c.wait("focusId()==='rm-canvas'")
    c.js("window.beforeCard=q('rm-progress').textContent;keys(37)")
    c.wait("q('rm-progress').textContent!==beforeCard")
    c.js("keys(40)")
    check(c, 'reader arrow enters dock', "focusId()==='rm-auto-btn' || focusId()")
    legacy_dock(c)
    c.js('keys(27)')
    c.wait("!q('reading-modal').classList.contains('is-open')")
    check(c, 'Back leaves reading with usable focus', "V.isUsable(V.focused())")
    local_audio(c)


def contrast(c):
    issues = c.js("""(() => {
      const html=document.documentElement, original=html.dataset.theme, cur=V.focused();
      const focused=cur && cur.classList.contains('is-focused');
      const issues=[];
      for(const theme of %s){
        html.dataset.theme=theme;
        const result=__qaAuditView('retry','#m-loadstate',1);
        for(const item of result.issues)issues.push([theme,item.selector,item.ratio]);
      }
      html.dataset.theme=original;
      if(focused)cur.classList.add('is-focused');
      return issues;
    })()""" % json.dumps(qm.THEMES))
    print('Retry contrast across five themes', issues)
    if issues:
        c.failures.append('retry contrast')


def legacy_dock(c):
    # Chromium 68 ignores gap on flex. Keep the app's real text and the remote focus halo.
    c.js("""window.noGap=document.createElement('style');
      noGap.textContent='#rm-dock,#rm-dock button{gap:0!important}';
      document.head.appendChild(noGap)""")
    snapshot(c, 'tv-reader-no-flex-gap')
    check(c, 'TV reader keeps controls separate without flex gap', """(() => {
      const buttons=[...q('rm-dock').children].map(b=>b.getBoundingClientRect()).sort((a,b)=>a.x-b.x);
      return buttons.every((r,i)=>r.left>=0 && r.right<=innerWidth && (!i || r.left>buttons[i-1].right));
    })()""")
    c.js('noGap.remove()')
    check(c, 'reading controls fit all locales', """(() => {
      const root=document.documentElement, lang=root.lang, i=IslamicI18n, dock=q('rm-dock'), problems=[];
      const old=root.dataset.fs;
      function label(code) {
        i.setLang(code);i.applyDom(dock);
        q('rm-auto-label').textContent=i.t('readingPlay');
        q('rm-fav-label').textContent=i.t('readingFavAdd');
        q('rm-palette-label').textContent=i.t('cardPaletteAuto');
      }
      for(const fs of ['normal','large']) {
        root.dataset.fs=fs;
        for(const l of i.LANGS) {
          label(l.code);
          const r=dock.getBoundingClientRect();
          if(r.left<0 || r.right>innerWidth)problems.push([l.code,fs,Math.round(r.width)]);
        }
      }
      label(lang);
      if (old) root.dataset.fs=old;else delete root.dataset.fs;
      return problems.length?problems:true;
    })()""")
    # Parse reading.css as a TV without the inset shorthand would.
    c.js(r"""(async()=>{
      window.readerLink=document.querySelector('link[href="css/reading.css"]');
      window.fallback=document.createElement('style');
      fallback.textContent=(await (await fetch(readerLink.href)).text()).replace(/^\s*inset:.*;/gm,'');
      readerLink.after(fallback);readerLink.disabled=true;
    })()""")
    check(c, 'TV reader still fills screen without inset',
          "q('reading-modal').offsetWidth>1800 && q('rm-canvas').offsetHeight>500 || [q('reading-modal').offsetWidth,q('rm-canvas').offsetHeight]")
    snapshot(c, 'tv-reader-no-inset')
    c.js("fallback.remove();readerLink.disabled=false")


def ayah_audio(c):
    c.js("""(async()=>{
      await M.playFromAyah(1,2,1); el.onplaying(); M.togglePlay();
      await M.nextAyah(); await M.nextAyah();
    })()""")
    check(c, 'successive skips while paused select successive ayahs',
          'st().activeAyah.ayah===4 && !st().playing || st().activeAyah.ayah')
    c.js("""(async()=>{
      await M.playFromAyah(1,2,1);el.onplaying();M.togglePlay();
      await M.goToPage(3);await M.nextAyah();await M.nextAyah();
    })()""")
    check(c, 'paused skips after browsing return to the recitation and advance',
          'st().activeAyah.ayah===4 && !st().playing && !st().playingAyah || st().activeAyah.ayah')
    c.js("""(async()=>{
      await M.playFromAyah(1,2,1);el.onplaying();M.togglePlay();
      M.clearImageCache();failPages=true;
      M.nextSpread();M.nextSpread();M.clearImageCache();
      await M.nextAyah(false);await waitMs(300);
    })()""")
    check(c, 'failed paused skip leaves offline page turn recoverable',
          '!st().loading && !!st().pageError && st().pendingTarget===5 || [st().loading,st().pendingTarget,st().rightPage,st().pageError]')
    c.js('M.nextAyah(true)')
    check(c, 'failed playback lookup preserves the page Retry target',
          '!!st().pageError && st().pendingTarget===5 && !!st().playbackError')
    c.js('failPages=false;M.stop();M.goToPage(1)')
    c.js("""(async()=>{
      M.stop(); window.origPlay=el.play; window.starts=0;
      el.play=()=>{starts++; return new Promise((resolve,reject)=>window.failPlay=reject)};
      await M.playFromAyah(1,2,1); el.onerror();
      failPlay({name:'AbortError'}); await waitMs(450);
    })()""")
    check(c, 'late rejected play cannot replace pending retry',
          'starts===1 && A.getState().retryAt>Date.now() || starts')
    c.js("""el.play=origPlay; M.retryNow();el.onplaying();M.setRepeatMode('ayah3');
      for(let i=0;i<2;i++){el.onended();el.onplaying()}""")
    check(c, 'repeat three keeps first two endings on same ayah',
          'st().playingAyah.ayah===2 && st().repeatMode==="ayah3"')
    c.js("el.onended();el.onplaying()")
    check(c, 'third ending advances', 'st().playingAyah.ayah===3')
    c.js("M.stop(); M.setRepeatMode('off')")


def local_audio(c):
    c.js("""V.showRoom('audio'); L.loadFiles(['A/001.mp3','B/001.mp3','C/011.mp3'].map(dataFile));
      window.tracks = [...q('lq-grid').querySelectorAll('button')];
      tracks[1].click(); el.onplaying(); V.setFocus(tracks[1]);""")
    snapshot(c, 'local-duplicate')
    check(c, 'only the playing duplicate has Stop',
          "tracks.filter(b=>b.classList.contains('is-on')).map(b=>b.dataset.arg).join()===A.getState().localKey")
    c.js('tracks[1].click()')
    check(c, 'second press stops local playback', '!A.getState().active')
    c.js("L.play('s1');el.onplaying();el.currentTime=42;el.onerror()")
    check(c, 'retry pending', 'A.getState().retryAt>Date.now()')
    c.js("A.togglePlay('pause')")
    check(c, 'pause cancels retry indicator',
          '!A.getState().retryAt && !A.getState().retryCount && !A.getState().loading || A.getState().retryCount')
    c.js("A.togglePlay('play');if(el.onloadedmetadata)el.onloadedmetadata();el.onplaying();el.currentTime=49;el.ontimeupdate();A.togglePlay('pause')")
    check(c, 'resume records new position after interrupted playback', 'A.getLastListening().offset===49 || A.getLastListening().offset')
    c.js('A.stop()')
    c.js("""L.play('s1');el.onplaying();el.currentTime=21;el.onerror();A.retryNow();
      A.togglePlay('pause');el.onloadedmetadata();A.togglePlay('play');el.currentTime=28;el.onplaying();A.togglePlay('pause')""")
    check(c, 'metadata arrival while paused does not freeze saved position', 'A.getLastListening().offset===28 || A.getLastListening().offset')
    c.js("A.stop()")
    c.js("""window.radio={id:'fixture',name:'Fixture',urls:['mock:first','mock:second']};
      A.playRadio(radio);el.onerror();""")
    check(c, 'radio uses second URL before retry', "el.src==='mock:second' && !A.getState().retryAt")
    c.js("el.onerror();A.togglePlay('pause');window.dispatchEvent(new Event('online'))")
    check(c, 'network return respects radio pause', "!A.getState().loading && !A.getState().retryAt && el.paused")
    c.js("A.stop();A.setAutoContinue(true);L.play('s1');el.onplaying();el.onended()")
    check(c, 'local auto-continue follows recording order', "A.getState().localKey==='s1-1'")
    c.js("A.setSleepEndOfSurah(true);el.onplaying();A.togglePlay('pause');A.togglePlay('play')")
    check(c, 'pause and resume preserve sleep setting', 'A.getSleepTimer().endOfSurah')
    c.js('A.stop()')
    usb(c)


def usb(c):
    c.js("""TvBridge.companionBaseUrl='https://fixture.invalid';
      TvBridge.isCompanionDown=()=>false;
      window.savedFetch=window.fetch;
      window.fetch=(url,opts)=>String(url).includes('/api/usb-quran')?
        new Promise(resolve=>window.usbDone=()=>resolve({ok:true,json:async()=>[{id:'two',name:'002.mp3'}]})):
        savedFetch(url,opts);
      window.scan=L.rescanUsb();L.loadFiles([dataFile('Folder/003.mp3')]);L.play('s3');el.onplaying();
      usbDone(); scan""")
    check(c, 'late USB answer leaves newer file choice playing',
          "L.count().source==='files' && A.getState().localKey==='s3' && A.getState().playing")
    c.js("window.scan=L.rescanUsb();usbDone();scan")
    c.js("L.play('s2');el.onplaying();window.scan=L.rescanUsb();usbDone();scan")
    check(c, 'unchanged USB scan keeps current playback', "A.getState().localKey==='s2' && A.getState().playing")
    c.js('window.scan=L.rescanUsb();L.unload();usbDone();scan')
    check(c, 'late USB answer respects Clear', '!L.hasTracks() && !A.getState().active')
    c.js("A.stop();window.fetch=savedFetch")


def touch(c, selector, delta=0):
    # Wait through the shell's view transition before measuring its hit target.
    time.sleep(.4)
    x, y = c.js("""(() => {
      const b=document.querySelector(%s);
      if(b.getBoundingClientRect().bottom>innerHeight)b.scrollIntoView({block:'center',behavior:'instant'});
      const r=b.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];
    })()""" % json.dumps(selector))
    c.call('Input.dispatchTouchEvent', type='touchStart', touchPoints=[dict(x=x, y=y)])
    time.sleep(.07)
    if delta:
        for step in (.25, .5, 1):
            c.call('Input.dispatchTouchEvent', type='touchMove', touchPoints=[dict(x=x+delta*step, y=y)])
            time.sleep(.05)
    c.call('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])


def mobile(c, lang, theme, w, h):
    open_app(c, True, lang, theme, w, h)
    c.js("PhoneShell.tab('quran')")
    c.wait("!!document.querySelector('[data-pn=openPage]')")
    touch(c, '[data-pn=openPage]')
    c.wait("V.activeRoom()==='mushaf' && st().rightData && q('m-loadstate').hidden")
    time.sleep(.35)
    check(c, 'single page ' + lang, 'st().leftPage===null')
    c.js('M.goToPage(1)')
    c.js("M.setTheme('night')")
    time.sleep(.35)
    touch(c, '#book', 78 if lang == 'ar' else -78)
    time.sleep(.4)
    check(c, 'swipe page ' + lang, 'st().rightPage===2 && !st().loading || st().rightPage')
    c.js("failPages=true;M.clearImageCache();M.goToPage(5)")
    c.js("q('page-right').querySelector('img').classList.add('is-ready')")
    c.wait("!q('mls-retry').hidden")
    snapshot(c, 'phone-'+lang+'-retry')
    contrast(c)
    check(c, 'late image hidden ' + lang, "getComputedStyle(q('page-right').querySelector('img')).opacity==='0'")
    c.js("failPages=false")
    touch(c, '#mls-retry')
    # Keep processing intercepted local image requests until the retry settles.
    c.wait("st().rightPage===5 && !!st().rightData && q('m-loadstate').hidden")
    check(c, 'touch retries page ' + lang,
          "q('page-right').querySelector('img').classList.contains('is-ready') && st().rightData.page===5")
    c.js("keys(27)")
    time.sleep(.25)
    check(c, 'Back returns to phone shell ' + lang, "V.activeRoom()==='home' && document.documentElement.dataset.pnView==='shell'")
    c.js("__ISLAMIC_APP__.phone.openCard(0)")
    c.wait("q('reading-modal').classList.contains('is-open') && q('rm-text').textContent")
    snapshot(c, 'phone-'+lang+'-reading')
    c.js("window.oldProgress=q('rm-progress').textContent")
    touch(c, '#rm-canvas', 78 if lang == 'ar' else -78)
    time.sleep(.4)
    check(c, 'swipe reading card ' + lang, "q('rm-progress').textContent!==oldProgress")
    touch(c, '.rm-btn--back')
    time.sleep(.3)
    check(c, 'touch closes reader ' + lang, "!q('reading-modal').classList.contains('is-open')")


def commentary(c):
    # Use only the bundled, unmodified opening verse and a harmless status
    # marker for the mocked provider. No internet or synthesized scripture.
    first = (Path(__file__).resolve().parents[1] / 'android-app/offline/uthmani.txt').read_text('utf-8').splitlines()[0]
    open_app(c, True, 'en', 'royal-navy', 390, 844)
    c.js("""failPages=true; TvBridge.fetchTafsir=async()=>({ok:false});
          TvBridge.fetchTranslation=async()=>({ok:false}); __ISLAMIC_APP__.phone.showRoom('mushaf')""")
    c.wait("!!st().pageError && !q('mls-retry').hidden")
    c.js("q('m-tafsir-btn').click()")
    c.wait("!q('tafsir-panel').classList.contains('is-closed') && !q('tf-retry').hidden")
    check(c, 'no empty verse stop, blank credit or expansion without a page',
          """q('tf-ayah').hidden && !V.isUsable(q('tf-ayah')) && q('tf-source').parentElement.hidden &&
          q('tf-ref').hidden && document.querySelector('[data-action=tfExpand]').hidden &&
          q('tf-retry').getBoundingClientRect().height >= 44""")
    c.js("q('tf-tab-tr').click()")
    c.wait("q('tf-title').innerText===q('tf-tab-tr').innerText")
    snapshot(c, 'tafsir-no-page')
    c.js("window.fixtureVerse=" + json.dumps(first))
    c.js("""failPages=false;
          const pages=TvBridge.fetchMushafPage;
          TvBridge.fetchMushafPage=async n=>{const page=await pages(n);
            if(n===1)page.verses[0].text=fixtureVerse; return page;};
          V.setFocus(q('tf-retry')); q('tf-retry').click()""")
    c.wait("st().rightData && !q('tf-ref').hidden && !q('tf-ayah').hidden && !q('tf-retry').hidden")
    check(c, 'retry restores the opening verse and moves focus to the requested text',
          """q('tf-ayah').textContent.includes(fixtureVerse) && !document.querySelector('[data-action=tfExpand]').hidden &&
             !q('tf-text').classList.contains('is-loading') && q('tf-source').parentElement.hidden && V.isUsable(V.focused())""")
    c.js("""TvBridge.fetchTranslation=async()=>({ok:true,text:'[offline QA]',source:'[provider]',dir:'ltr'});
            V.setFocus(q('tf-retry')); q('tf-retry').click()""")
    c.wait("q('tf-retry').hidden && q('tf-text').textContent==='[offline QA]'")
    check(c, 'successful retry restores source and clears hidden button focus',
          """!q('tf-source').parentElement.hidden && q('tf-source').textContent==='[provider]' &&
          focusId()!=='tf-retry' && V.isUsable(V.focused())""")
    c.js("q('tf-tab-ar').click()")
    c.wait("!q('tf-retry').hidden && q('tf-source').parentElement.hidden")
    c.js("q('tf-tab-tr').click()")
    c.wait("!q('tf-source').parentElement.hidden && q('tf-source').textContent==='[provider]' && q('tf-retry').hidden")
    check(c, 'cached text restores the correct source', "q('tf-text').textContent==='[offline QA]'")
    c.js("q('m-hifz-hide').click()")
    check(c, 'a verse hidden for memorising is hidden in the commentary too',
          """q('tf-ayah').hidden && document.querySelector('[data-action=tfExpand]').hidden &&
             !q('tf-text').hidden""")
    c.js("q('m-hifz-hide').click()")
    check(c, 'showing the text brings the verse back', "!q('tf-ayah').hidden && q('tf-ayah').textContent.includes(fixtureVerse)")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--out', type=Path, default=Path('.qa/reading-flows'))
    out = ap.parse_args().out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    with qm.serve() as origin, qm.browser(chrome_path(), out, offline=True, client_class=Offline) as c:
        c.origin, c.out, c.failures = origin, out, []
        try:
            for scenario, args in [(tv, ()), (mobile, ('en', 'andalus-sand', 390, 844)),
                                   (mobile, ('ar', 'royal-navy', 360, 640)), (commentary, ())]:
                scenario(c, *args)
                errors = [e for e in c.events if e['kind'] == 'exception']
                if errors:
                    print(errors)
                    c.failures.append('uncaught exception in ' + scenario.__name__)
        except Exception:
            snapshot(c, 'failure')
            print(c.js("({url:location.href, focus:window.focusId&&focusId(),room:window.V&&V.activeRoom()})"))
            print([e for e in c.events if e['kind']=='exception'])
            raise
        print('Failures:', c.failures)
        return int(bool(c.failures))


if __name__ == '__main__':
    raise SystemExit(main())
