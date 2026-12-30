#!/usr/bin/env python3
"""Focused, offline Scholars checks. Uses app/ directly, never opens a player."""
import argparse
import base64
import json
from pathlib import Path
import tempfile

import build_latest_videos as latest
from qa_contrast import find_chrome
from qa_full_matrix import APP, CDP, THEMES, TV_STUBS, browser, serve


SETUP = r"""
localStorage.clear();
window.q = sel => document.querySelector(sel);
window.all = sel => Array.from(document.querySelectorAll(sel));
window.lib = () => window.ScholarLibraries;
window.api = () => window.__ISLAMIC_APP__.v54;
window.here = () => api().focused()?.dataset.hk || api().focused()?.id || '-';
window.blockedPlay = 0;
window.open = HTMLMediaElement.prototype.play = () => { blockedPlay++; throw Error('Unexpected playback'); };
window.stopPlayback = e => {
  if (window.probeThumb && e.target.closest('.hlib-ep-thumb')) return;
  if (window.probeThumb && e.target.closest('.hlib-ep-play')) {
    window.probeThumb.push(e.target.closest('.hlib-ep-play').dataset.arg);
    e.preventDefault();
    e.stopImmediatePropagation();
    return;
  }
  if (e.target.closest('[data-action=slPlay],[data-action=slResume],[data-action=slNext],[data-action=slRadio]')) {
    blockedPlay++;
    e.preventDefault();
    e.stopImmediatePropagation();
  }
};
window.addEventListener('click', stopPlayback, true);
"""

KEYS = {'ArrowLeft': 37, 'ArrowUp': 38, 'ArrowRight': 39, 'ArrowDown': 40, 'Enter': 13, 'Escape': 27, 'GoBack': 461}


class Scholars(CDP):
    blocked_catalog = ''
    published = None  # the list of latest videos on the internet, or None while it cannot be reached

    def offline(self):
        self.call('Fetch.enable', patterns=[{'urlPattern': 'http*://*'}])

    def intercept(self, p):
        url = p['request']['url']
        params = {'requestId': p['requestId']}
        if url.startswith(self.origin + '/') and not (self.blocked_catalog and self.blocked_catalog in url):
            method = 'Fetch.continueRequest'
        elif url == latest.PUBLISHED and self.published is not None:
            method = 'Fetch.fulfillRequest'
            body = json.dumps({'v': 1, 'videos': self.published}).encode()
            params.update(responseCode=200, body=base64.b64encode(body).decode(),
                          responseHeaders=[{'name': 'Access-Control-Allow-Origin', 'value': '*'}])
        else:
            method = 'Fetch.failRequest'
            params['errorReason'] = 'InternetDisconnected'
        self.ws.send(json.dumps(dict(id=-1, method=method, params=params)))

    def load(self, device='tv', lang='ar', theme='royal-navy', size=None, extra=''):
        phone = device == 'phone'
        w, h = size or {'tv': (1920, 1080), 'pc': (1366, 768), 'phone': (390, 844)}[device]
        self.call('Page.navigate', url='about:blank')
        self.call('Emulation.setDeviceMetricsOverride', width=w, height=h, mobile=phone, deviceScaleFactor=1)
        self.call('Emulation.setTouchEmulationEnabled', enabled=phone)
        script = SETUP + (TV_STUBS['lg-plain'] if device == 'tv' else '')
        token = self.call('Page.addScriptToEvaluateOnNewDocument', source=script)['identifier']
        self.call('Page.navigate', url=self.origin + f'/?demo=1&theme={theme}&lang={lang}{extra}#scholars')
        self.wait("window.__ISLAMIC_APP__?.v53.ready() && document.readyState === 'complete' && !!q('.sl-card')", seconds=15)
        self.call('Page.removeScriptToEvaluateOnNewDocument', identifier=token)
        self.js('document.fonts.ready.then(() => true)')
        self.settle()
        state = self.js("[api().isTv(), q('#stage').classList.contains('is-mobile-portrait'), document.documentElement.lang, document.documentElement.dataset.theme]")
        assert state == [device == 'tv', phone, lang, theme], state

    def settle(self):
        self.js('new Promise(resolve => setTimeout(resolve, 300))')

    def shot(self, name):
        if self.out:
            self.settle()
            shot = self.call('Page.captureScreenshot', format='png')
            (self.out / (name + '.png')).write_bytes(base64.b64decode(shot['data']))

    def key(self, key):
        for kind in ('rawKeyDown', 'keyUp'):
            self.call('Input.dispatchKeyEvent', type=kind, key=key, code=key, windowsVirtualKeyCode=KEYS[key])

    def click(self, selector):
        self.js(f'q({json.dumps(selector)}).click()')

    def tap(self, selector):
        point = self.js(f"""(() => {{
            const el=q({json.dumps(selector)}), r=el.getBoundingClientRect();
            const x=Math.round(r.left+r.width/2), y=Math.round(r.top+r.height/2);
            return el.contains(document.elementFromPoint(x,y)) ? {{x,y}} : null;
        }})()""")
        assert point, selector
        self.call('Input.dispatchTouchEvent', type='touchStart', touchPoints=[point])
        self.call('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])

    def focus(self, selector):
        self.js(f'api().setFocus(q({json.dumps(selector)}))')

    def type_query(self, value, selector='#sl-q'):
        self.js(f'q({json.dumps(selector)}).focus()')
        self.call('Input.insertText', text=value)
        self.key('Enter')

    def check(self, expr):
        assert self.js('Boolean(' + expr + ')'), (expr, self.js('[lib().view(),here(),scrollY]'))

    def target(self, key):
        self.check(f'here() === {json.dumps(key)} && api().isUsable(api().focused())')
        self.check("""(() => {
          const el=api().focused(), r=el.getBoundingClientRect();
          return r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth &&
            el.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));
        })()""")

    def clean(self):
        self.check("!blockedPlay && !lib().isPlaying() && !q('#sl-player iframe')")
        errors = [e for e in self.events if e['kind'] == 'exception']
        assert not errors, errors[:3]


def catalog():
    data = json.loads((APP / 'assets/library/scholars/huwayni.json').read_text(encoding='utf8'))
    return next(row for row in data['lists'] if len(row['e']) >= 90)


def list_builder():
    """The published list: no Shorts, no all-day broadcast, one scholar after another, and a silent channel keeps its videos."""
    ids = latest.channels()
    assert len(ids) > 10, ids

    def feed(url):
        n = ids.index(url.split('=')[1])
        if n == 1:
            raise OSError('no answer')
        rows = [('video', f'lesson-{n:02}-a', 'A &amp; B', '2026-12-02'), ('video', f'lesson-{n:02}-b', 'B', '2026-12-03'),
                ('shorts', f'short-{n:03}-a', 'C', '2026-12-04'), ('video', f'channel-{n:02}x', 'البث المباشر لقناة', '2026-12-05')]
        return ('<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">' + ''.join(
            f'<entry><yt:videoId>{i}</yt:videoId><title>{t}</title><link href="https://www.youtube.com/{"shorts/" if k == "shorts" else "watch?v="}{i}"/>'
            f'<published>{d}T00:00:00+00:00</published></entry>' for k, i, t, d in rows) + '</feed>').encode()

    kept = {'id': 'kept-video1', 'title': 'K', 'channelId': ids[1], 'published': '2026-12-01T00:00:00+00:00'}
    videos, errors = latest.build([kept], feed)
    assert [v['channelId'] for v in videos[:len(ids)]] == ids and videos[1] == kept and len(errors) == 1, (videos[:3], errors)
    assert len(videos) == 2 * len(ids) - 1 and videos[0]['title'] == 'B' and videos[len(ids)]['title'] == 'A & B', videos
    print('PASS the published list of latest videos')


def videos(c):
    """One page: the libraries, a row of the latest videos, and a page with all of them."""
    ids = latest.channels()
    row = lambda i, name, day: {'id': name, 'title': name, 'channelId': ids[i], 'published': f'2026-12-{day}T00:00:00+00:00'}
    c.published = [row(0, 'huwayni-old', 20), row(1, 'sayed-video', 21), row(2, 'arabi-video', 25), row(3, 'adawi-video', 22),
                   row(4, 'khamis-new1', 26), row(0, 'huwayni-new', 24)]
    shown = "all('#sl-latest .yt-card').map(e=>e.dataset.id).join()"
    c.load('tv')
    c.check("!q('#sl-switch') && lib().subView()==='libraries'")
    c.wait("!!q('#sl-latest .yt-card:not(.sk)')")
    # The newest video of each scholar, newest first.
    c.check(shown + " === 'khamis-new1,arabi-video,huwayni-new,adawi-video'")
    c.check("q('#sl-latest .sl-sec').textContent === IslamicI18n.t('sl.latest')")
    c.focus('.sl-card')
    c.key('ArrowDown')
    c.check("api().focused().closest('#sl-latest')")
    c.key('ArrowDown')
    c.check("api().focused().matches('#sl-latest .yt-card, .sl-feat')")
    c.focus('#sl-latest .yt-card')
    for _ in range(4):
        if c.js("here()==='videos'"):
            break
        c.key('ArrowUp' if c.js("api().focused().matches('#sl-latest .yt-card:last-child')") else 'ArrowLeft')
    c.target('videos')
    c.key('Enter')
    c.wait("lib().subView()==='youtube' && api().focused().matches('#yt-grid .yt-card')")
    c.check("all('#yt-grid .yt-card').length===6 && !q('#slib').offsetHeight && !q('#room-youtube > .room-head').offsetHeight")
    c.shot('all-videos')
    c.key('GoBack')
    c.target('videos')
    c.check("lib().subView()==='libraries' && api().activeRoom()==='youtube' && !q('#yt-top').offsetHeight")
    c.key('GoBack')
    c.check("api().focused().matches('#dock .dock-tab')")
    # A scholar the family hid leaves the row as well. Another section and back starts at the libraries.
    c.js("lib().setHidden('othman-alkhamis',true)")
    c.check(shown + " === 'arabi-video,huwayni-new,adawi-video,sayed-video'")
    c.click('#sl-latest .sl-all')
    c.js("api().showRoom('home');api().showRoom('scholars')")
    c.settle()
    c.check("lib().subView()==='libraries' && q('.sl-card').offsetHeight>0")
    # With one scholar there is no list of scholars, so the videos open from the library.
    c.js("lib().setHidden(lib().scholars().map(s=>s.id).filter(id=>id!=='huwayni'))")
    c.wait("lib().view()==='grid' && !!q('.hlib-card')")
    c.click('.sl-top .sl-all')
    c.check("lib().subView()==='youtube'")
    c.key('GoBack')
    c.target('videos')
    c.clean()

    # The saved copy works without internet. With no copy at all the page does not call its own choices the latest.
    c.published = None
    c.load('pc', extra='&a')
    c.wait("!!q('#sl-latest .yt-card:not(.sk)')")
    c.check("q('#sl-latest .sl-sec').textContent === IslamicI18n.t('sl.picked')")
    c.js("localStorage.setItem('itv.latestVideos.v1'," + json.dumps(json.dumps({'videos': [row(0, 'saved-video', 20)]})) + ")")
    c.js("window.TvBridge.fetchYouTubeFeed(undefined,40).then(r=>{window.saved=r})")
    c.check("saved.fromCache && saved.videos.length===1 && saved.videos[0].id==='saved-video'")
    # The browser's own Back leaves the page with all the videos, then Scholars.
    c.click('#sl-latest .sl-all')
    c.settle()
    c.js('history.back()')
    c.settle()
    c.check("lib().subView()==='libraries' && api().activeRoom()==='youtube' && here()==='videos'")
    c.js('history.back()')
    c.settle()
    c.check("api().activeRoom()==='home'")

    c.published = [row(i, f'phone-vid-{i}', 20 + i) for i in range(5)]
    c.load('phone')
    c.wait("!!q('#sl-latest .yt-card:not(.sk)')")
    c.check("all('#sl-latest .yt-card').filter(e=>e.offsetHeight).length===2")
    c.js("q('#sl-latest .sl-all').scrollIntoView({block:'center'})")
    c.settle()
    c.tap('#sl-latest .sl-all')
    c.wait("lib().subView()==='youtube' && scrollY===0")
    c.js('scrollTo(0,700)')
    c.settle()
    c.tap('#yt-top .hlib-back')  # stays in reach while scrolling
    c.settle()
    c.target('videos')
    c.clean()
    c.published = None
    print('PASS latest videos: row, page with all, Back, hidden scholar, one scholar, no internet, phone')


def partial_search(c):
    c.blocked_catalog = '/scholars/tim-humble.json'
    c.load('tv', 'en', extra='&ui=simple')
    c.check("window.__ISLAMIC_APP__.v53.isSimple() && !q('#sl-latest').offsetWidth")
    c.click('[data-hk="lang:en"]')
    c.js((APP.parent / 'android-tv-app/tv-input.js').read_text(encoding='utf8'))
    c.js("q('#sl-q').focus()")
    c.call('Input.insertText', text='zzzz-absent')
    c.js('dispatchTvKey(13,true,false); dispatchTvKey(13,false,false)')
    c.wait("here()==='searchall' && !!q('[data-hk=hubclear]')", seconds=15)
    c.target('searchall')
    c.check("q('.sl-searchall .sl-muted').textContent === IslamicI18n.t('heweny.loadFail')")
    c.shot('partial-search')
    c.blocked_catalog = ''
    c.key('Enter')
    c.wait("here()==='hubclear' && !q('.sl-searchall')")
    c.key('Enter')
    c.target('hubsearch')
    c.type_query('Ramadan')
    c.wait("!!q('#sl-results .sl-row')")
    c.check("all('#sl-results [data-sid]').every(e=>['tim-humble','assim-alhakeem','mufti-menk'].includes(e.dataset.sid))")
    c.key('GoBack')
    c.target('hubsearch')
    c.clean()
    print('PASS Simple mode, Android TV search keys, partial catalog failure, retry and language filter')


def offline(c):
    # First launch without one packaged catalog, then recover at the same series.
    c.blocked_catalog = '/scholars/huwayni.json'
    c.load('pc', 'en')
    featured = '.sl-feat[data-arg^="huwayni|"]'
    key = c.js(f'q({json.dumps(featured)}).dataset.hk')
    c.click(featured)
    c.wait("here()==='retry'")
    c.target('retry')
    c.shot('offline-retry')
    c.key('Escape')
    c.target(key)
    c.click(featured)
    c.wait("here()==='retry'")
    c.blocked_catalog = ''
    c.key('Enter')
    c.wait("!!q('.hlib-ep')")
    c.key('Escape')
    c.target(key)
    c.clean()
    print('PASS unavailable featured series, retry and return')


def tv(c):
    c.load()
    c.focus('[data-hk="sc:huwayni"]')
    c.key('Enter')
    c.wait("!!q('.hlib-card')")
    c.target('radio')
    c.key('ArrowDown')
    c.target('books')
    c.js("window.firstCard=q('.hlib-card'); true")
    c.focus('.hlib-card:nth-child(40)')
    c.key('ArrowDown')
    c.target('more:grid')
    c.key('Enter')
    c.check("firstCard===q('.hlib-card')")
    c.target(c.js("all('.hlib-card')[40].dataset.hk"))
    c.key('Enter')
    c.wait("!!q('.hlib-ep')")
    c.key('GoBack')
    c.target(c.js("all('.hlib-card')[40].dataset.hk"))
    c.click('[data-hk="st:watched"]')
    c.check("!q('.hlib-card') && q('[data-hk=clear]')")
    c.click('[data-hk="clear"]')
    c.target('search')
    c.type_query('zzzz-no-match', '#sl-lq')
    c.target('clear')
    c.key('Enter')
    c.target('search')
    row = catalog()
    key = 'card:' + row['id']
    c.type_query(row['t'], '#sl-lq')  # it stands beyond the first cards of the grid
    c.wait(f"!!q('[data-hk=\"{key}\"]')")
    c.focus(f'[data-hk="{key}"]')
    c.key('Enter')
    c.js("window.probeThumb=[]; q('.hlib-ep-thumb img').click()")
    c.check("probeThumb.length===1 && probeThumb[0]===q('.hlib-ep').dataset.vid")
    c.js("delete window.probeThumb")
    c.click('[data-hk="st:unwatched"]')
    c.focus('.hlib-ep-w')
    c.key('Enter')
    c.target('ep:w:' + row['e'][1]['id'])
    c.check("!q('.hlib-ep.is-watched') && all('.hlib-ep').length===40")
    c.shot('tv-unwatched')
    c.key('ArrowDown')
    c.target('ep:w:' + row['e'][2]['id'])
    c.key('ArrowRight')
    c.target('ep:p:' + row['e'][2]['id'])
    c.click('[data-hk="st:watched"]')
    c.check("all('.hlib-ep').length===1 && !q('[data-action=slNext]')")
    c.click('.hlib-ep-w')
    c.target('clear')
    c.check("!q('.hlib-ep')")
    c.key('Enter')
    c.target('st:all')
    c.key('GoBack')
    c.target(key)
    c.key('GoBack')
    c.target('sc:huwayni')
    c.js("""q('#sl-q').value='Heweny'; q('#sl-q').dispatchEvent(new Event('input'));
        q('[data-hk="lang:all"]').click()""")
    c.check("q('#sl-q').value==='Heweny' && !!q('.sl-card')")
    c.click('[data-hk="lang:ar"]')
    c.key('GoBack')
    c.type_query('أَبُو، إِسْحَـاق الحُوَيْنِی')
    c.wait("!q('.sl-searchall .sl-muted')")
    c.target('sc:huwayni')
    c.check("lib().normalizeSearch('الکِتَاب ١۲٣، هدى') === 'الكتاب 123 هدي'")
    c.click('[data-hk="lang:en"]')
    c.check("!q('.sl-card') && !q('[data-arg^=\"huwayni|\"]')")
    c.click('[data-hk="lang:ar"]')
    c.key('GoBack')
    c.target('hubsearch')
    c.type_query('zzzzzh')
    c.wait("here()==='hubclear'")
    c.shot('tv-empty')
    c.key('Enter')
    c.target('hubsearch')
    c.type_query(row['t'])
    c.wait("!!q('[data-action=slOpenSeries]')")
    result = 'ser:huwayni:' + row['id']
    c.click(f'[data-hk="{result}"]')
    c.wait("!!q('.hlib-ep')")
    c.key('GoBack')
    c.target(result)
    c.check(f'q("#sl-q").value === {json.dumps(row["t"])}')
    c.key('GoBack')
    c.target('hubsearch')
    c.clean()
    print('PASS Arabic TV remote, filters, watched toggles, search, deep results and Back')


def saved_place(c):
    c.load('pc', 'en', size=(1280, 800))
    row = catalog()
    last = dict(listId=row['id'], vid=row['e'][88]['id'], t=row['e'][88]['t'], at=123456)
    state = {'scholars': {'huwayni': {'last': last}}}
    c.js(f'lib().mergeProgress({json.dumps(state)})')
    c.wait("!!q('.sl-rail-card')")
    c.click('[data-hk="sc:huwayni"]')
    c.wait("!!q('[data-hk=\"resume:open\"]')")
    c.click('[data-hk="st:watched"]')
    c.click('[data-hk="resume:open"]')
    c.target('ep:p:' + last['vid'])
    c.check("all('.hlib-ep').length<=40 && q('.hlib-ep.is-last')")
    c.shot('saved-lesson')
    c.js("window.savedRow=q('.hlib-ep.is-last'); true")
    c.click('[data-action="slEarlier"]')
    c.check("savedRow===q('.hlib-ep.is-last')")
    c.target('ep:p:' + row['e'][79]['id'])
    remote = dict(last, vid=row['e'][80]['id'], at=123457)
    c.js('lib().mergeProgress(' + json.dumps({'scholars': {'huwayni': {'last': remote}}}) + ')')
    c.check("q('.hlib-ep.is-last').dataset.vid===" + json.dumps(remote['vid']))
    c.target('ep:p:' + row['e'][79]['id'])
    c.key('Escape')
    c.target('resume:open')
    c.check("q('[data-hk=\"st:watched\"]').getAttribute('aria-pressed')==='true' && !q('.hlib-card')")
    c.click('[data-hk="resume:w"]')
    c.check("!!q('.hlib-card') && lib().progress().scholars.huwayni.last.vid === " + json.dumps(remote['vid']))
    c.js("lib().mergeProgress({prefs:{hidden:['huwayni'],pinned:[]}})")
    c.wait("lib().view()==='hub' && !q('.sl-rail-card') && !q('[data-hk=\"sc:huwayni\"]')")
    c.js("lib().open('huwayni')")
    c.check("lib().view()==='hub'")
    c.js("lib().setHidden(lib().scholars().map(s=>s.id))")
    c.check("q('[data-hk=restore]') && !q('.sl-card,.sl-feat,.sl-rail-card')")
    c.click('[data-hk="restore"]')
    c.wait("!!q('.sl-card') && !!q('.sl-rail-card')")
    c.clean()
    print('PASS saved episode 89 in a bounded batch, filters, cross-device hide and restore')


def phone(c, lang, theme, width):
    c.load('phone', lang, theme, size=(width, 844))
    c.click('[data-hk="sc:huwayni"]')
    c.wait("!!q('.hlib-card')")
    row = catalog()
    key = 'card:' + row['id']
    while not c.js(f"""!!q('[data-hk="{key}"]')"""):
        c.click('[data-hk="more:grid"]')
    c.js(f"""q('[data-hk="{key}"]').scrollIntoView({{block:'center'}})""")
    c.tap(f'[data-hk="{key}"]')
    c.wait("scrollY===0 && !!q('.hlib-ep')")
    if lang == 'en':
        c.shot('phone-detail')
    c.js("""window.firstEpisode=q('.hlib-ep'); q('[data-hk="more:detail"]').scrollIntoView({block:'center'})""")
    c.tap('[data-hk="more:detail"]')
    c.wait("all('.hlib-ep').length===80")
    c.check("firstEpisode===q('.hlib-ep') && all('.hlib-ep').length===80")
    c.target('ep:p:' + row['e'][40]['id'])
    c.check("Math.abs(q('.sl-top').getBoundingClientRect().top)<1")
    c.check("document.documentElement.scrollWidth===innerWidth")
    # Arabic glyphs extend a few pixels past the CSS line box. Check the actual
    # text bounds within the padded row and ensure the old two-line clamp is gone.
    c.check("""all('.hlib-ep-title').every(e => {
      const range=document.createRange(); range.selectNodeContents(e);
      const text=range.getBoundingClientRect(), row=e.closest('.hlib-ep').getBoundingClientRect();
      return getComputedStyle(e).overflow==='visible' && text.top>=row.top && text.bottom<=row.bottom &&
        text.left>=row.left && text.right<=row.right;
    })""")
    c.shot('phone-long-' + lang + '-' + theme)
    c.js('history.back()')
    c.wait("lib().view()==='grid'")
    c.settle()
    c.target(key)
    if lang == 'en':
        c.shot('phone-back')
    c.tap('.hlib-back')
    c.wait("lib().view()==='hub'")
    c.target('sc:huwayni')
    c.js("lib().setHidden(lib().scholars().map(s=>s.id).filter(id=>id!=='huwayni'))")
    c.wait("!!q('.hlib-card')")
    c.click('.hlib-card')
    c.check("q('.hlib-back').dataset.action==='slBack'")
    if lang == 'en':
        c.shot('phone-single')
    c.tap('.hlib-back')
    c.wait("lib().view()==='grid'")
    c.check("lib().view()==='grid' && q('.hlib-back').dataset.action==='slCustomize'")
    c.clean()
    print('PASS phone', lang, theme, width, 'long lists, browser Back and one visible scholar')


def adhan(c):
    """On Android a lesson must not take the speaker from the phone's own Adhan. The YouTube player is a stand-in."""
    c.load('phone')
    c.js("""(()=>{
      window.made=[]; window.sounding=true;
      window.YT={PlayerState:{ENDED:0,PLAYING:1,PAUSED:2,BUFFERING:3,CUED:5},Player:function(host,o){
        made.push(o.videoId); this.destroy=()=>made.push('gone'); this.playVideo=()=>{}; this.pauseVideo=()=>{};
        this.getIframe=()=>null; this.getCurrentTime=()=>0; this.getDuration=()=>0;}};
      window.IslamicAndroid={isNativeAdhanPlaying:()=>sounding};
      return lib().resumeFromSnapshot({sid:'huwayni',vid:'abcdefghijk',positionSec:5})})()""")
    c.settle()
    c.check("lib().isPlaying() && made.length===0")
    # The media service answers a waiting Play with a pause, and sends Play when the Adhan ends.
    c.js("window.fromService=type=>lib().handleNativeMediaEvent({source:'proxy',type});fromService('remote-pause');1")
    c.check("made.length===0")
    c.js("sounding=false;fromService('remote-play');1")
    c.wait("made.length===1")
    c.js("sounding=true;fromService('remote-pause');1")
    c.check("made.join()==='abcdefghijk,gone'")
    c.js("sounding=false;fromService('remote-play');1")
    c.wait("made.filter(x=>x!=='gone').length===2")
    c.js("lib().stopPlayer();1")
    print('PASS a lesson waits for the phone Adhan, then plays')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--screenshots', type=Path)
    args = parser.parse_args()
    if args.screenshots:
        args.screenshots.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp, serve() as origin, browser(
            find_chrome(), Path(tmp), offline=True, client_class=Scholars) as c:
        c.origin, c.out = origin, args.screenshots
        list_builder()
        partial_search(c)
        offline(c)
        tv(c)
        saved_place(c)
        adhan(c)
        videos(c)  # opens a library, which offline() needs to find missing
        for theme, lang, width in zip(THEMES, ('en', 'ur', 'fr', 'ar', 'de'), (390, 360, 320, 390, 360)):
            phone(c, lang, theme, width)


if __name__ == '__main__':
    main()
