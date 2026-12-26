#!/usr/bin/env python3
"""TV Remote regression checks. Chrome, websocket-client and Node, no server or TV.

Run with --shots DIR to save representative screens. The browser gets a fresh
profile, a dead proxy and request interception. Only local static files are
served. All API replies (including pairing and gestures) are in-memory fixtures.
"""
import argparse
import base64
from contextlib import contextmanager, suppress
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
import time
from urllib.parse import urlsplit
import urllib.request

from qa_full_matrix import CDP
from qa_layout_parity import chrome_path

ROOT = Path(__file__).resolve().parents[1]
SERVER = ROOT / 'server'
NO_WINDOW = getattr(subprocess, 'CREATE_NO_WINDOW', 0)
ORIGIN = 'http://remote.invalid:8085'
LANGS = 'ar en fr tr ur id bn ms ru de zh es fa hi sw'.split()
THEMES = 'royal-navy madinah-emerald makkah-kiswah andalus-sand damascus-teal'.split()


def served_page():
    # Use only the companion's pure page builders. Never load the service.
    script = """
const fs = require('fs'), crypto = require('crypto');
const source = fs.readFileSync('server/companion.js','utf8');
const start = source.indexOf('function studioWords(');
const end = source.indexOf('function channelFlag(', start);
if (start < 0 || end < 0) throw Error('Missing page builders');
const build = new Function('crypto', 'html', source.slice(start, end)
  + '\\nreturn studioWords(studioDashboard(html));');
process.stdout.write(JSON.stringify(build(crypto, fs.readFileSync('server/customize.html','utf8'))));
"""
    return json.loads(subprocess.check_output(['node', '-e', script], cwd=ROOT, creationflags=NO_WINDOW))


MOCK = r"""
const q = window.q = CONFIG;
q.actions = []; q.asks = 0; q.prompts = 0; q.reads = 0; q.settings = [];
navigator.vibrate = () => true;
window.$ = s => document.querySelector(s);
localStorage.clear();
localStorage.setItem('itv.tab', 'settings');
localStorage.setItem('itv.pad', q.pad || 'keys');
const tv = {id:'first', name:q.room, ip:'remote.invalid', port:8085};
const peer = {id:'second', name:q.duplicate ? q.room : 'Library', ip:'library.invalid', port:8085, pin:'1234'};
if (!q.unpaired) tv.pin = '1234';
localStorage.setItem('itv.fleet.v1', JSON.stringify({
  activeId:q.second ? 'second':'first', tvs:q.second || q.peer ? [tv,peer] : [tv]
}));
if (q.native) window.AndroidBridge = {showPhoneApp(){ q.back = true; }};
window.EventSource = class {close(){}};
window.fetch = async (url, init={}) => {
  const u = new URL(url, location.href), path = u.pathname;
  const reply = (data, status=200) => new Response(JSON.stringify(data), {status});
  const pause = key => new Promise(r => { q[key] = r; });
  const second = u.hostname === 'library.invalid';
  const name = second ? 'Library' : q.room;
  if (path === '/api/tv/channels/backups') return reply({ok:true,backups:[]});
  if (path === '/api/tv/channels/audit') return reply({ok:true,counts:{total:5,islamic:1,docs:0,news:0,kids:0,junk:4}});
  if (path === '/api/tv/channels/apply-preset') {
    const b=JSON.parse(init.body);
    if (b.dryRun!==true) { q.unexpectedApply=true; throw Error('Expected preview only'); }
    const action=b.removeJunk;
    const order=['','scrambled','blank','test/shop','SD duplicate'].map((reason,i)=>({
      id:String(i), name:['Quran HD','Family TV','','SHOP TV','Quran SD'][i], frequency:11373, from:i+17,
      to:!i?1:action==='delete'?null:i+1, action:i?action:'none', reason
    }));
    return reply({ok:true,dryRun:true,revision:'fixture',order,changes:order,deleteCount:action==='delete'?4:0,
                  skipCount:action==='skip'?4:0,excluded:[]});
  }
  if (path === '/api/remote/settings') q.settings.push(JSON.parse(init.body));
  if (path === '/api/remote/action') {
    const body = JSON.parse(init.body);
    q.actions.push({...body, second});
    if (q.slowAction) await pause('finishAction');
    if (q.requireParent) return reply({code:'PARENT_PIN_REQUIRED'}, 403);
    if (q.signOut) return reply({ok:false}, 401);
    if (q.actionFail) return reply({ok:false,error:'Unavailable'}, 503);
    if (q.replaced) return reply({ok:false,error:'Playback changed'}, 409);
    if (q.track && body.pageRef === q.track) {
      if (body.action === 'end_of_surah') {
        q.sleep = {ok:true,mode:'surah',endOfSurah:true,owner:'launcher'};
        return reply(q.sleep);
      }
      if (body.action === 'stop') q.stopped = true;
      q.paused = body.action === 'pause';
      return reply({ok:true, playing:!q.paused && !q.stopped, paused:q.paused});
    }
  }
  if (q.offline) throw TypeError('offline');
  if (path === '/api/health') {
    if (q.slowHealth) await pause('finishHealth');
    return reply({ok:true,roomName:name,deviceId:second?'b':'a'});
  }
  if (path === '/api/pair/request') {
    if (JSON.parse(init.body).silent) return reply({state:'ask'});
    q.asks++;
    if (q.slowPair) await pause('finishPair');
    if (q.legacy) return new Response('Not found', {status:404});
    return reply({awake:true,approve:true,ticket:'fixture',expiresIn:15});
  }
  if (path === '/api/pair/status') return reply({state:q.answer || 'pending',pin:'1234'});
  if (path === '/api/remote/pair-prompt') { q.prompts++; return reply({ok:true,shown:true}); }
  if (path === '/api/remote/state') {
    q.reads++;
    if (q.slowState) await pause('finishState');
    if (q.limit) return reply({error:'PIN'},429);
    if (init.headers['X-Studio-Pin'] !== '1234') return reply({ok:false},401);
    if (q.invalid) return reply({ok:true});
    if (q.track) return reply({ok:true,roomName:name,tv:{deviceId:'a'},settings:{theme:q.theme,lang:q.lang},
      audio:{state:{playing:false, paused:false}}, sleep:q.sleep,
      pageRef:q.stopped ? null : q.track,
      nowPlaying:q.stopped ? null : {mode:'surah',title:'سورة البقرة',playing:!q.paused}});
    return reply({ok:true,roomName:name,tv:{deviceId:second?'b':'a'},settings:{theme:q.theme,lang:q.lang}});
  }
  return reply({ok:true});
};
"""


class Remote(CDP):
    def offline(self):
        self.page = served_page()
        self.raw = (SERVER / 'customize.html').read_bytes()
        self.blocked = []
        self.call('Network.setCacheDisabled', cacheDisabled=True)
        self.call('Fetch.enable', patterns=[{'urlPattern': '*'}])

    def intercept(self, p):
        u = urlsplit(p['request']['url'])
        path, body = u.path, None
        if u.netloc == 'remote.invalid:8085':
            if path == '/customize':
                body = self.raw if self.native else self.page['html'].encode()
                mime = 'text/html; charset=utf-8'
            elif path.startswith('/customize/assets/'):
                asset = SERVER / 'mobile-assets' / Path(path).name
                if asset.is_file():
                    body = asset.read_bytes()
                    mime = 'font/woff2' if asset.suffix == '.woff2' else 'image/' + asset.suffix[1:]
            elif path.startswith(self.page['base']):
                body = self.page['files'][Path(path).stem].encode()
                mime = 'application/javascript; charset=utf-8'
            elif path == '/customize/manifest.webmanifest':
                body, mime = b'{"name":"Remote","start_url":"/customize"}', 'application/manifest+json'
        args = {'requestId': p['requestId']}
        if body is None:
            self.blocked.append(path)
            method = 'Fetch.failRequest'
            args['errorReason'] = 'InternetDisconnected'
        else:
            method = 'Fetch.fulfillRequest'
            args.update(responseCode=200, body=base64.b64encode(body).decode(),
                        responseHeaders=[{'name': 'Content-Type', 'value': mime}])
        self.ws.send(json.dumps(dict(id=-1, method=method, params=args)))

    def view(self, width=390, height=844):
        self.call('Emulation.setDeviceMetricsOverride', width=width, height=height,
                  deviceScaleFactor=1, mobile=width < 900)
        self.call('Emulation.setTouchEmulationEnabled', enabled=width < 900, maxTouchPoints=3)

    def load(self, width=390, height=844, lang='en', theme=THEMES[0], frag='#tab=remote', **options):
        self.view(width, height)
        self.native = options.get('native', False)
        config = dict(room='تلفاز الصالة' if lang == 'ar' else 'Living room', lang=lang, theme=theme)
        config.update(options)
        source = MOCK.replace('CONFIG', json.dumps(config))
        self.call('Page.navigate', url='about:blank')
        handle = self.call('Page.addScriptToEvaluateOnNewDocument', source=source)
        self.call('Page.navigate', url=ORIGIN + '/customize?lang=' + lang + '&test=' + str(self.seq) + frag)
        self.wait("document.readyState === 'complete' && !!window.__tvBack")
        self.call('Page.removeScriptToEvaluateOnNewDocument', **handle)
        self.js("document.fonts.ready.then(() => new Promise(r => setTimeout(r, 210)))")

    def shot(self, name):
        if self.shots:
            self.js('new Promise(r => setTimeout(r, 380))')
            png = self.call('Page.captureScreenshot', format='png')['data']
            (self.shots / (name + '.png')).write_bytes(base64.b64decode(png))

    def check(self, test):
        if not self.js(test):
            raise AssertionError(test)

    def key(self, key, repeat=False, modifiers=0):
        code = {'Enter': 13, 'Tab': 9, 'Escape': 27, 'ArrowLeft': 37, 'ArrowUp': 38,
                'ArrowRight': 39, 'ArrowDown': 40}.get(key, ord(key[0]))
        for event in ('keyDown', 'keyUp'):
            self.call('Input.dispatchKeyEvent', type=event, key=key, windowsVirtualKeyCode=code,
                      text='\r' if key == 'Enter' and event == 'keyDown' else '',
                      modifiers=modifiers, autoRepeat=repeat and event == 'keyDown')

    def point(self, selector):
        return self.js("""(() => { const b = $(%s), r = b.getBoundingClientRect();
            const x=r.left+r.width/2,y=r.top+r.height/2;
            if (!b.contains(document.elementFromPoint(x,y))) throw Error('Obscured '+b.outerHTML.slice(0,120));
            return {x,y}; })()""" % json.dumps(selector))

    def touch(self, event, *points):
        self.call('Input.dispatchTouchEvent', type='touch' + event, touchPoints=list(points))

    def click(self, selector):
        point = self.point(selector)
        for event in ('mousePressed', 'mouseReleased'):
            self.call('Input.dispatchMouseEvent', type=event, button='left', clickCount=1, **point)

    def tap(self, selector):
        self.touch('Start', self.point(selector))
        self.touch('End')
        self.js('new Promise(r=>setTimeout(r,60))')


@contextmanager
def browser(shots):
    with TemporaryDirectory(dir=shots, ignore_cleanup_errors=True) as tmp:
        args = [chrome_path(), '--user-data-dir=' + tmp, '--headless=new', '--mute-audio',
                '--disable-background-networking', '--disable-gpu', '--no-first-run', '--no-default-browser-check',
                '--remote-debugging-port=0', '--proxy-server=http://127.0.0.1:9',
                '--host-resolver-rules=MAP * ~NOTFOUND', 'about:blank']
        proc = subprocess.Popen(args, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=NO_WINDOW)
        c = None
        try:
            port_file = Path(tmp) / 'DevToolsActivePort'
            for _ in range(150):
                if port_file.exists() and port_file.stat().st_size:
                    break
                time.sleep(.1)
            port = port_file.read_text().splitlines()[0]
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=3) as resp:
                tab = next(t for t in json.load(resp) if t['type'] == 'page')
            c = Remote(tab['webSocketDebuggerUrl'])
            c.shots = shots
            c.offline()
            yield c
            assert not c.blocked, c.blocked
            errors = [e for e in c.events if e['kind'] in ('exception', 'console', 'log', 'http')]
            assert not errors, errors
        finally:
            if c:
                with suppress(Exception):
                    c.ws.send('{"id":999999,"method":"Browser.close"}')
                    c.ws.close(timeout=1)
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()



def pairing(c):
    c.load(unpaired=True, frag='#pin=0000&tab=remote')
    c.wait("!!$('#sh-pin.show')")
    c.check("!location.hash && $('#app').dataset.activeTab==='remote'")
    c.check("$('#pair-ask').textContent.includes('Allow') && q.asks===1")
    c.check("!JSON.stringify(localStorage).includes('0000') && !$('#toast-t').textContent.includes('paired')")
    c.key('Escape')
    c.check("!$('#pin-notice').hidden && $('#pin-notice').offsetWidth>0 && $('.ok').disabled")
    c.key('ArrowUp')
    c.check("!q.actions.length && document.activeElement === $('#pin-notice button')")
    c.load(unpaired=True, frag='#pin=1234&tab=remote', slowState=True)
    c.check("!location.hash && !JSON.stringify(localStorage).includes('1234') && $('.ok').disabled")
    c.js("q.slowState=false;q.finishState()")
    c.wait("!$('.ok').disabled")
    c.check("!q.asks && $('#toast-t').textContent.includes('QR')")
    c.load()
    c.js("q.slowState=true; void window.__onQrScanned('http://library.invalid:8085/customize#pin=1234')")
    c.wait("!!q.finishState")
    c.check("!$('#toast-t').textContent.includes('paired') && $('.ok').disabled")
    c.js("q.slowState=false;q.finishState()")
    c.wait("$('#toast-t').textContent.includes('QR') && !$('.ok').disabled")
    c.check("$('#tv-pill-name').innerText==='Library'")
    c.load()
    c.js("window.__onQrResult('http://library.invalid:8085/customize#pin=9876')")
    c.wait("!!$('#sh-pin.show')")
    c.check("!$('#toast-t').textContent.includes('paired') && !JSON.stringify(localStorage).includes('9876')")
    c.load(native=True, unpaired=True, answer='approved')
    c.wait("$('#pair-ask').textContent==='TV paired'")
    c.check("!$('#pin-in').value && !JSON.stringify(localStorage).includes('1234')")
    c.wait("!$('#sh-pin.show')")
    c.check("!$('.ok').disabled && q.asks===1")
    c.load(unpaired=True, answer='denied')
    c.wait("$('#pair-ask').textContent.includes('declined')")
    c.check("!$('#btn-pair-ask').hidden")
    c.js("q.answer='approved';$('#btn-pair-ask').click()")
    c.wait("!$('.ok').disabled")
    c.check("q.asks===2")
    c.load(unpaired=True, slowPair=True, answer='approved')
    c.key('Escape')
    c.js("q.finishPair()")
    c.check("!q.reads && !$('#sh-pin.show') && $('.ok').disabled")
    c.load(unpaired=True, legacy=True)
    c.wait("q.prompts===1")
    c.check("$('#pair-ask').textContent.includes('code') && $('#pin-in').type==='password'")
    c.shot('pair-legacy')
    c.js("$('#pin-in').focus()")
    c.call('Input.insertText', text='٩٩٩٩')
    c.wait("$('#pair-ask').textContent.includes('Incorrect')")
    c.check("!$('#pin-in').value && !JSON.stringify(localStorage).includes('9999')")
    c.js("q.limit=true")
    c.call('Input.insertText', text='١٢٣٤')
    c.wait("$('#pair-ask').textContent.includes('Too many')")
    c.check("$('.ok').disabled")
    c.js("q.limit=false; $('#pin-in').select()")
    time.sleep(.32)
    c.call('Input.insertText', text='۱۲۳۴')
    c.wait("!$('.ok').disabled")
    print('PASS verified and rejected QR, native approval, denial/retry, legacy prompt, localized digits, rate limit')


def connection(c):
    c.load(offline=True)
    c.check("$('#btn-retry').offsetWidth>0 && $('.ok').disabled && $('#tv-status').textContent.includes('offline')")
    c.shot('offline')
    c.js("q.offline=false")
    c.tap('#btn-retry')
    c.wait("!$('.ok').disabled && $('#offline').hidden")
    c.js("q.offline=true")
    c.tap('.dk.right')
    c.wait("!$('#offline').hidden")
    c.key('ArrowLeft')
    c.check('q.actions.length===1')
    c.js("q.offline=false;q.slowHealth=true; $('#btn-retry').click()")
    c.check("$('.ok').disabled && $('#tv-status').innerText==='Checking'")
    c.js("q.slowHealth=false;q.finishHealth()")
    c.wait("!$('.ok').disabled && $('#offline').hidden")
    c.check('q.actions.length===1')
    c.load(offline=True)
    c.js("q.offline=false; document.dispatchEvent(new Event('visibilitychange'))")
    c.wait("!$('.ok').disabled && $('#offline').hidden")
    c.check('!q.actions.length')
    c.load(invalid=True)
    c.check("!$('#offline').hidden && $('#offline-t').textContent.includes('Invalid') && $('.ok').disabled")
    c.load(signOut=True)
    c.key('ArrowRight')
    c.wait("!!$('#sh-pin.show')")
    c.check("$('.ok').disabled && q.asks===1")
    print('PASS retry, dropped command, resume without replay, invalid state, re-pair')


def navigation(c):
    c.load(1366, 768, second=True)
    c.check("$('#tv-pill-name').innerText===q.room && $('#app').dataset.activeTab==='remote'")
    c.click('.ok')
    c.check("q.actions.length===1 && !q.actions[0].second")
    c.js("$('.tv-pill').focus()")
    c.key('Enter')
    c.wait("!!$('#sh-tvs.show')")
    c.key('Tab', modifiers=8)
    c.check("$('#sh-tvs').contains(document.activeElement)")
    c.key('Tab')
    c.key('ArrowRight')
    c.check("$('#sh-tvs').contains(document.activeElement) && q.actions.length===1")
    c.key('Escape')
    c.check("!$('.sheet.show') && document.activeElement===$('.tv-pill')")
    c.key('Enter')
    c.wait("!!$('#sh-tvs.show')")
    c.js("$('#tv-list [data-switch=second]').click()")
    c.wait("$('#tv-pill-name').innerText==='Library' && !$('.ok').disabled")
    c.click('.dk.left')
    c.check("q.actions.length===2 && q.actions[1].second")
    c.load(frag='', second=True)
    c.check("$('#tv-pill-name').innerText==='Library' && $('#app').dataset.activeTab==='settings'")
    c.check("!window.__itvIntent('#tab=bad') && window.__itvIntent('#tab=remote')")
    c.check("$('#app').dataset.activeTab==='remote' && window.__tvBack()===false")
    c.js("location.hash='tab=remote'")
    c.wait("!location.hash && $('#tv-pill-name').innerText===q.room && !$('.ok').disabled")
    c.load(peer=True, duplicate=True)
    c.check("$('#tv-status').innerText.includes('remote.invalid:8085')")
    c.load(slowHealth=True)
    c.tap('.dock [data-tab=home]')
    c.js("q.slowHealth=false;q.finishHealth()")
    c.wait("q.reads>0")
    c.check("$('#app').dataset.activeTab==='home'")
    c.tap('.dock [data-tab=remote]')
    c.check("window.__tvBack() && $('#app').dataset.activeTab==='home'")
    c.load(slowHealth=True, frag='')
    c.check("window.__itvIntent('tab=remote') && $('#app').dataset.activeTab==='remote'")
    c.js("q.slowHealth=false; q.finishHealth()")
    c.wait("!$('.ok').disabled")
    c.load(native=True)
    c.tap('.tv-pill')
    c.check("window.__tvBack() && !$('.sheet.show') && !window.__tvBack()")
    c.tap('#btn-phone-app')
    c.check('q.back')
    c.load(frag='#tab=settings&theme=andalus-sand')
    c.wait("!!$('#sh-confirm.show')")
    c.key('Escape')
    c.check("!q.settings.length && !$('.sheet.show')")
    print('PASS target routing, saved room, slow startup, switch, dialog focus, phone Back, intent confirmation')


def playback(c):
    c.load(lang='ar', native=True, frag='#tab=home', track=96)
    c.wait("$('#np-title').innerText==='سورة البقرة' && $('#play-use').getAttribute('href')==='#i-pause'")
    c.shot('resumed')
    c.tap('#btn-play')
    c.wait("q.paused && $('#play-use').getAttribute('href')==='#i-play'")
    c.tap('#btn-play')
    c.wait("!q.paused && $('#play-use').getAttribute('href')==='#i-pause'")
    c.js("$('#sleep-chips').scrollIntoView({block:'center'})")
    c.check("$('#sleep-chips').scrollWidth <= $('#sleep-chips').clientWidth + 1")
    c.js("$('#sleep-chips [data-min=surah]').focus()")
    c.tap('#sleep-chips [data-min=surah]')
    c.wait("!!$('#sleep-chips [data-min=surah].on')")
    c.check("$('#sleep-chips [data-min=surah]').getAttribute('aria-pressed')==='true'")
    if c.shots:
        c.wait("!$('#toast').classList.contains('show')")
        c.shot('sleep')
    c.tap('#sleep-chips [data-min=surah]')
    c.js("$('#btn-stop').scrollIntoView({block:'center'})")
    c.tap('#btn-stop')
    c.wait("q.stopped && $('#btn-stop').disabled")
    c.check("q.actions.map(a=>a.action).join(',')==='pause,resume,end_of_surah,stop'")
    c.check("q.actions.every(a=>a.pageRef===96 && !a.second)")
    c.check("!JSON.stringify(localStorage).includes('pageRef')")
    c.load(1366, 768, lang='en', frag='#tab=home', track=97, replaced=True)
    c.wait("$('#play-use').getAttribute('href')==='#i-pause'")
    c.click('#btn-play')
    c.wait("$('#toast-t').innerText.includes('Check the recitation')")
    c.check("q.actions.length===1 && q.actions[0].pageRef===97 && $('#play-use').getAttribute('href')==='#i-pause'")
    print('PASS active page playback, pause, resume, sleep and stop on the same session')


def satellite(c):
    """Only dry-run previews. Never submit or confirm a change."""
    words = {row.split('|')[0]: row.split('|') for row in (SERVER / 'customize.html').read_text(encoding='utf-8').splitlines()
             if row.startswith(('حذف نهائي|', 'تخطّي|', 'مشفّرة|', 'تجربة أو تسوّق|', 'نسخة عادية لها بديل عالي الدقة|'))}
    for lang in LANGS:
        c.load(320, 568, lang, THEMES[3])
        c.js("$('.dock [data-tab=content]').click();$('.sat-link').click();1")
        c.wait("$('#sat-total').innerText!=='—' && !$('#sat-preview').disabled")
        c.check("$('.dock [aria-current=page]').dataset.tab==='content' && $('.dock [aria-current=page]').offsetWidth>0")
        for mode in (('delete','skip') if lang in ('ar','en') else ('delete',)):
            c.js("$('#sat-junk-mode').value='"+mode+"';$('#sat-junk-mode').dispatchEvent(new Event('change'));$('#sat-preview').click();1")
            c.wait("""!$('#sat-result').hidden && !$('#sat-apply').hidden &&
                    $('#sat-apply').getBoundingClientRect().bottom<=$('.dock').getBoundingClientRect().top &&
                    $('#sat-apply').getBoundingClientRect().top>=0""")
            c.check(r"""(()=>{const r=$('#sat-rows');
                return r.children.length===5 && r.scrollWidth<=r.clientWidth+1 &&
                  !/scrambled|test\/shop|SD duplicate/.test(r.innerText) &&
                  !q.unexpectedApply && !q.actions.length})()""")
            # Persian and Urdu also use the word حذف. Check each complete translated action and reason.
            labels = [words[k][LANGS.index(lang)] for k in ('حذف نهائي' if mode == 'delete' else 'تخطّي',
                      'مشفّرة', 'تجربة أو تسوّق', 'نسخة عادية لها بديل عالي الدقة')]
            c.check(json.dumps(labels) + ".every(x=>$('#sat-rows').textContent.includes(x))")
            if lang in ('ar','en') and mode == 'delete':
                c.shot('preview-'+lang)
        if lang == 'en':
            c.view(1024, 680)
            c.wait("$('.dock [aria-current=page]').dataset.tab==='satellite'")
            c.view(320, 568)
            c.wait("$('.dock [aria-current=page]').dataset.tab==='content'")
            c.key('Escape')
        else:
            c.check("window.__tvBack()")
        c.check("$('#app').dataset.activeTab==='content' && document.activeElement===$('.sat-link')")
    c.load(1366, 768)
    c.click('.dock [data-tab=satellite]')
    c.check("$('.dock [aria-current=page]').dataset.tab==='satellite' && __tvBack() && $('#app').dataset.activeTab==='home'")
    print('PASS localized TV channel previews and Back in 15 languages')


def keyboard(c):
    c.load(1366, 768)
    for key in ('ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft', 'Enter', 'Backspace', '7'):
        c.key(key)
    c.key('Enter', repeat=True)
    c.key('ArrowLeft', modifiers=2)
    c.check("q.actions.map(a=>a.name).join()==='UP,RIGHT,DOWN,LEFT,ENTER,BACK,7'")
    c.click('[data-key=MUTE]')
    c.click('.dk.left')
    c.key('Enter')
    c.check("q.actions.slice(-3).map(a=>a.name).join()==='MUTE,LEFT,ENTER'")
    c.js("q.actions=[]; $('#p-remote [data-power]').focus()")
    c.key('Enter')
    c.key('Enter', repeat=True)
    c.check("!q.actions.length && !!$('#p-remote .armed')")
    c.js("$('.dk.right').focus()")
    c.key('Enter')
    c.check("q.actions.length===1 && q.actions[0].name==='RIGHT' && !$('.armed')")
    c.js("$('#ime').focus(); q.slowAction=true")
    c.call('Input.insertText', text='Living room')
    c.key('ArrowLeft')
    c.key('Enter')
    c.key('Enter')
    c.call('Input.insertText', text='!')
    c.js("q.slowAction=false;q.finishAction()")
    c.wait("!$('#ime-form').hasAttribute('aria-busy')")
    c.check("q.actions.length===2 && q.actions[1].text==='Living room' && $('#ime').value.includes('!')")
    c.js("q.actionFail=true")
    c.key('Enter')
    c.wait("!$('#ime-form').hasAttribute('aria-busy')")
    c.check("$('#ime').value.includes('!') && !!$('#toast.err')")
    c.key('Escape')
    c.js("q.actionFail=false; q.requireParent=true; $('.ok').focus()")
    c.key('Enter')
    c.wait("!!$('form[role=dialog]')")
    c.key('ArrowDown')
    c.check("window.__tvBack() && !$('form[role=dialog]') && q.actions.length===4 && document.activeElement===$('.ok')")
    c.js("q.requireParent=false; $('#pad-mode .on').focus()")
    c.key('ArrowRight')
    c.check("$('#dpad').classList.contains('tp') && localStorage.getItem('itv.pad')==='touch'")
    c.key('Tab')
    c.check("document.activeElement===$('[data-scroll]')")
    c.key('Enter')
    c.check("q.actions.length===5 && q.actions[4].type==='scroll'")
    c.load(1366, 768, 'ar')
    c.js("$('#pad-mode .on').focus()")
    c.key('ArrowLeft')
    c.check("$('#dpad').classList.contains('tp')")
    print('PASS keyboard navigation and shortcuts, IME, repeat guard, parent approval cancellation, RTL tab order')


def touch(c):
    c.load(native=True)
    for selector in ('.dk.left', '.ok', '[data-key=MUTE]', '[data-key=HOME]'):
        c.tap(selector)
    c.check("q.actions.map(a=>a.name).join()==='LEFT,ENTER,MUTE,HOME'")
    c.touch('Start', c.point('[data-key=MENU]'))
    c.touch('Cancel')
    c.check("q.actions.length===4")
    c.touch('Start', c.point('.dk.up'))
    c.wait("q.actions.length>5")
    c.touch('Cancel')
    c.js("q.count=q.actions.length")
    time.sleep(.35)
    c.check("q.actions.length===q.count && !$('.pressed')")
    c.touch('Start', c.point('.dk.down'))
    c.js("window.__itvIntent('tab=home')")
    time.sleep(.7)
    c.touch('End')
    c.check("q.actions.length===q.count+1 && !$('.pressed')")
    c.js("window.__itvIntent('tab=remote');q.actions=[]")
    c.tap('[data-pad=num]')
    c.tap('[data-key="0"]')
    c.check("q.actions.length===1 && q.actions[0].name==='0'")
    c.tap('[data-pad=touch]')
    c.tap('#tpad')
    c.tap('[data-scroll]')
    c.check("q.actions.length===3 && q.actions[1].type==='click' && q.actions[2].type==='scroll'")
    p = c.point('#tpad')
    c.touch('Start', p)
    c.touch('Move', dict(x=p['x']+40, y=p['y']-25))
    c.touch('End')
    c.wait('q.actions.length>3')
    c.check("q.actions.slice(3).every(a=>a.type==='move') && q.actions[3].dx===64 && q.actions[3].dy===-40")
    c.touch('Start', p)
    c.touch('Cancel')
    c.check("!$('.touching') && q.actions.filter(a=>a.type==='click').length===1")
    c.shot('touch')
    c.js("q.slowAction=true")
    c.touch('Start', p)
    c.touch('Move', dict(x=p['x']+2, y=p['y']+1))
    c.touch('End')
    c.js("window.__itvIntent('tab=home'); q.finishAction()")
    c.check("q.actions.filter(a=>a.type==='click').length===1")
    print('PASS touch taps, hold, cancel, tab change, digits, tap vs swipe, pointer gain, scroll')


def focus(c):
    c.load(320, 568, lang='de', room='Fernseher im großen Wohnzimmer')
    for width, height in [(320, 568), (844, 390), (900, 600)]:
        c.view(width, height)
        c.js("$('.tv-pill').focus();window.scrollTo(0,0)")
        for _ in range(25):
            c.key('Tab')
            c.check("""(() => {
              const el=document.activeElement, r=el.getBoundingClientRect();
              return el.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));
            })()""")
    print('PASS 75 Tab stops clear of sticky header and navigation')


def layout(c):
    audit = r"""(() => {
      const visible = b => b.offsetWidth && getComputedStyle(b).visibility==='visible';
      const pad = $('#dpad'), room = $('#tv-pill-name');
      const items = [...document.querySelectorAll('#p-remote button,.dock button,.tv-pill')].filter(visible);
      return [
        document.documentElement.scrollWidth > innerWidth && 'page overflow',
        room.scrollWidth > room.clientWidth + 1 && 'room clipped',
        ...items.filter(b=>b.scrollWidth>b.clientWidth+1 || b.scrollHeight>b.clientHeight+3)
          .map(b=>'clipping '+b.innerText),
        ...items.filter(b=>b.offsetWidth<44 || b.offsetHeight<44).map(b=>'target '+b.outerHTML.slice(0,90)),
        pad.getBoundingClientRect().width>pad.parentElement.clientWidth && 'pad overflow',
        innerWidth===844 && pad.className==='dpad' && pad.getBoundingClientRect().bottom>$('.dock').getBoundingClientRect().top && 'pad behind dock',
        innerWidth>=844 && pad.getBoundingClientRect().right>$('.r-mid').getBoundingClientRect().left &&
          pad.getBoundingClientRect().left<$('.r-mid').getBoundingClientRect().right && 'pad overlap'
      ].filter(Boolean);
    })()"""
    sizes = [(320, 568), (390, 844), (844, 390), (900, 600), (1366, 768)]
    failures = []
    for i, lang in enumerate(LANGS):
        theme = THEMES[i % len(THEMES)]
        c.load(320, 568, lang, theme, native=i % 2 == 0, room='Fernseher im großen Wohnzimmer')
        c.check("document.documentElement.lang===q.lang && document.documentElement.dataset.theme===q.theme")
        c.check("document.documentElement.dir===(['ar','ur','fa'].includes(q.lang)?'rtl':'ltr')")
        for w, h in sizes:
            c.view(w, h)
            for mode, count in [('keys', 5), ('touch', 2), ('num', 12)]:
                c.js(f"""$('#pad-mode [data-pad={mode}]').click()""")
                c.check("""[...document.querySelectorAll('#dpad button')].filter(b=>
                    !b.disabled && b.tabIndex>=0 && getComputedStyle(b).visibility==='visible').length===%d""" % count)
                errors = c.js(audit)
                if errors:
                    failures.append((lang, w, mode, errors))
    assert not failures, failures[:12]
    print('PASS 15 languages across 5 themes, 5 viewport sizes and 3 pad modes (225 layouts)')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--shots', type=Path)
    args = parser.parse_args()
    if args.shots:
        args.shots.mkdir(parents=True, exist_ok=True)
    with browser(args.shots) as c:
        for check in [pairing, connection, navigation, playback, satellite, keyboard, touch, focus, layout]:
            check(c)
        if args.shots:
            for name, kw in [
                ('pc', dict(width=1366, height=768)), ('phone', dict(native=True, lang='ar')),
                ('compact', dict(width=320, height=568, lang='de', room='Fernseher im großen Wohnzimmer',
                                 pad='num', theme='andalus-sand')),
                ('tablet', dict(width=900, height=600, lang='fr')),
                ('landscape', dict(width=844, height=390, lang='ar', native=True)),
            ]:
                c.load(**kw)
                c.shot(name)


if __name__ == '__main__':
    main()
