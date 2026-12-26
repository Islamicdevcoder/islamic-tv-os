#!/usr/bin/env python3
"""Islamic TV OS visual QA. Requires Chrome and websocket-client.
Lists accept commas or spaces. Viewports:
  computer            a 1920x1080 browser page, which the app treats as a computer
  phone, phone-land   a touch phone (landscape on LAND_ROOMS)
  lg                  a rooted LG TV: launcher, companion and dish are stand-ins (TV_STUBS)
  lg-plain            an LG TV with only webOS's own bridge
  android-tv          the Android TV app's bridge at its 960x540 WebView size
The TVs are captured on the views where they differ from the computer (TV_ROOMS). Full scans cover 1320 views. CI covers
180 offline views in both languages and a light and dark theme, with CI_TV_ROOMS as its share of TVs. Explicit filters
override the corresponding preset dimensions. Offline runs use a local image
fixture for valid YouTube thumbnail URLs, never for app assets or malformed URLs.
Exit 2 = incomplete capture, 1 = selected --fail-on checks tripped, 0 = complete.
Output includes untriaged observations. Use a fresh --out to keep earlier runs.
"""
import argparse
import base64
import concurrent.futures
import contextlib
import functools
import http.server
import itertools
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import threading
import time
import urllib.request

import websocket

HERE = Path(__file__).resolve().parent
APP = HERE.parent / 'app'
CI_ROOMS = ['home', 'mushaf', 'tafsir', 'scholars', 'scholar', 'episodes', 'audio',
            'channels', 'tv-link', 'khatmah-ramadan', 'settings', 'wizard']
CI_THEMES = ['royal-navy', 'andalus-sand']

THEMES = ['royal-navy', 'madinah-emerald', 'makkah-kiswah', 'andalus-sand', 'damascus-teal']
SIZES = {'computer': (1920, 1080), 'phone': (390, 844), 'phone-land': (844, 390),
         'lg': (1920, 1080), 'lg-plain': (1920, 1080), 'android-tv': (960, 540)}
TV_ROOMS = {
    'lg': ['home', 'home-simple', 'home-large-print', 'ramadan', 'eid', 'mushaf', 'audio', 'scholar-customize', 'live-dish', 'live-ask',
           'live-failed', 'live-retry', 'tv-section', 'tv-failed', 'settings', 'settings-end', 'night', 'masjid', 'wizard'],
    'lg-plain': ['home', 'audio', 'channels', 'live-ask', 'settings', 'settings-end', 'night'],
    'android-tv': ['home', 'home-simple', 'audio', 'scholar-customize', 'channels', 'live-ask', 'tv-section', 'settings', 'settings-end', 'night'],
}
CI_TV_ROOMS = {
    'lg': ['home', 'home-simple', 'audio', 'live-dish', 'live-ask', 'live-failed', 'live-retry', 'tv-section', 'settings'],
    'lg-plain': ['channels', 'live-ask'],
    'android-tv': ['home', 'live-ask', 'tv-section'],
}
# opus-003 / fable-003: a touch phone turned sideways keeps the phone layout. Captured on these rooms unless
# --viewports names it; the layout check fails the capture if the scaled TV stage is used.
LAND_ROOMS = ['home', 'mushaf', 'scholars', 'audio', 'channels', 'settings', 'wizard']
VIEWS = {}


def view(name, route, target, *steps, query='', on=None, lookup='good'):
    """`on`: the only viewports that have this view. `lookup`: what the rooted TV's tuner answers (good, partial, failed)."""
    VIEWS[name] = dict(route=route, target=target, steps=steps, query=query, on=on, lookup=lookup)


def action(name):
    return f'[data-action="{name}"]'


for name, query in [('home', ''), ('home-simple', '&ui=simple'), ('home-large-print', '&fs=large'),
                    ('ramadan', '&ramadan=1'), ('eid', '&eid=1')]:
    view(name, 'home', '#room-home.is-active', query=query)
view('iftar-dua', 'home', '#iftar-dua.is-open', '@iftar', query='&ramadan=1')
view('mushaf', 'mushaf', '#room-mushaf.is-active')
view('tafsir', 'mushaf', '#tafsir-panel:not(.is-closed)', '@more', '#m-tafsir-btn')
for name, route, act in [
    ('surah', 'mushaf', 'pickSurah'), ('juz', 'mushaf', 'pickJuz'),
    ('reciter', 'mushaf', 'pickReciter'), ('repeat', 'mushaf', 'pickRepeat'),
    ('audio-reciter', 'audio', 'audioPickReciter'), ('audio-surah', 'audio', 'audioPickSurah'),
    ('method', 'settings', 'setMethod'), ('settings-reciter', 'settings', 'setMushafReciter')
]:
    steps = ('@more', action(act)) if act in ('pickSurah', 'pickJuz', 'pickReciter', 'pickRepeat') else (action(act),)
    view('picker-' + name, route, '#picker-modal.is-open', *steps)
for i, name in enumerate(['country', 'city']):
    view('picker-' + name, 'settings', '#picker-modal.is-open', '#settings-modal [data-action="setCity"]',
         *(['#picker-grid button'] * i))
view('scholars', 'scholars', '.sl-card')
view('scholar', 'scholars', '.hlib-card', '.sl-card')
view('episodes', 'scholars', '.hlib-ep', '.sl-card', '.hlib-card')
# On a computer this button opens the content page of Settings instead (the studio-* views).
view('scholar-customize', 'scholars', '#sl-custom-modal.is-open', action('slCustomize'), on=('phone', 'phone-land', 'lg', 'lg-plain', 'android-tv'))
view('youtube', 'scholars', '#room-youtube[data-sub="youtube"]', '.sl-sw[data-arg="youtube"]')
view('audio', 'audio', '#room-audio.is-active')
view('adhkar', 'adhkar', '#adhkar-grid .dk-card')
view('dhikr-focus', 'adhkar', '#dhikr-focus.is-open', '#dk-focus-open')
view('channels', 'channels', '#room-channels.is-active')
# TVs: Live from the dish, the question before a stream leaves the app, a tuner that cannot be read, and the TV section.
view('live-dish', 'channels', '#ch-fav .is-sat', on=('lg',))
view('live-ask', 'channels', '#picker-modal.is-open', '#ch-fav .ch-card .is-net', on=('lg', 'lg-plain', 'android-tv'), lookup='partial')
view('live-failed', 'channels', '#room-channels .sat-fail', on=('lg',), lookup='failed')
view('live-retry', 'channels', '#picker-modal.is-open', '#room-channels .sat-fail', '#ch-fav .ch-card', on=('lg',), lookup='failed')
view('tv-section', 'tv', '#apps-row .app-tile', on=('lg', 'android-tv'))
view('tv-failed', 'tv', '#room-tv .sat-fail', on=('lg',), lookup='failed')
NOT_TV = ('computer', 'phone', 'phone-land')
for i, tab in enumerate(['scholars', 'sheikhs', 'radios', 'channels'], 1):
    view('studio-' + tab, 'channels', '.pc-studio', f'.pc-studio-tabs button:nth-child({i})', '@studio', on=NOT_TV)
view('tv-link', 'channels', '.pc-tvcard', '@tv', on=NOT_TV)
for route in ['settings', 'books', 'pin', 'khatmah', 'reading']:
    view(route, route, '#' + route + '-modal.is-open')
view('khatmah-ramadan', 'khatmah', '#khatmah-modal.is-open', query='&ramadan=1')
view('settings-end', 'settings', '#settings-modal.is-open', '@end', on=('lg', 'lg-plain', 'android-tv'))
view('tv-picker', 'settings', '#tv-picker-modal.is-open', action('openTvStudio'), on=NOT_TV)
for i in range(4):
    view('wizard' if not i else 'wizard-' + str(i+1), 'wizard', '#wizard-modal.is-open',
         *(['#wiz-next'] * i))
view('night', 'night', '#night-dim-overlay.is-open')
view('masjid', 'masjid', '#masjid-overlay.is-open')


# What each TV puts in the page before the app starts. Names and numbers are invented.
TV_STUBS = {
    'lg-plain': "window.PalmServiceBridge=function(){this.call=function(){};this.cancel=function(){}};",
    'android-tv': """window.AndroidTvOta={checkNow(){}};
window.AndroidTV={listInstalledApps:()=>[['com.google.android.youtube.tv','YouTube'],['com.netflix.ninja','Netflix'],['com.android.vending','Google Play Store']]
 .map(([id,title])=>({id,title})),launchApp:()=>true};""",
}
TV_STUBS['lg'] = TV_STUBS['lg-plain'] + r"""(()=>{
 const lookup=__LOOKUP__, store={}, cb=(args,v,err)=>{const f=args[args.length-1];if(typeof f==='function')setTimeout(()=>f(err||null,v),5)};
 const row=([id,title])=>({id,title,icon:null,hidden:false,folder:false});
 const apps=[['youtube.leanback.v4','YouTube AdFree'],['netflix','Netflix'],['com.webos.app.browser','Web Browser'],['com.webos.app.mediadiscovery','Media Player'],['org.webosbrew.hbchannel','Homebrew Channel']].map(row);
 const inputs=[['tv','TV'],['hdmi1','HDMI 1'],['hdmi2','HDMI 2'],['hdmi3','HDMI 3']].map(row);
 const channels=[[2,'Misr Quran Kareem'],[4,'SAUDI CH For Quran HD'],[7,'SAUDI CH For Sunnah HD'],[15,'AL Resala'],[16,'AL RAHMA'],[25,'AL NADA TV'],[319,'Sharjah Quran TV'],[852,'Majd Kids TV HD'],[901,'News One']]
  .map(([number,title])=>({id:'c'+number,number,title,radio:false})).filter(c=>lookup!=='partial'||c.number>300);
 window.Glasshouse={storage:{get(k){cb(arguments,store[k]==null?null:store[k])},set(k,v){store[k]=v;cb(arguments,true)}},
  catalogue(){cb(arguments,{apps,inputs})},channels(){lookup==='failed'?cb(arguments,null,new Error('tuner')):cb(arguments,channels)},
  open(){cb(arguments,true)},lgHome(){cb(arguments,true)},onChanged(){},onCovered(){},onHome(){}};
 window.EventSource=function(){this.close=()=>{};this.addEventListener=()=>{}};
 const power={nightBacklight:'auto',idleAction:'screen_off',idleMinutes:15,prayerWake:true,wakeBeforeMin:5,afterAdhanOff:'5m'};
 const id={deviceId:'abcdefabcdef',version:'0.0.0'}, room='Living Room';
 const replies={'/api/health':{...id,tv:true,audioBackend:'pulse-pcm',name:room,awake:true,pair:1},
  '/api/custom':{...id,lanIp:'192.0.2.10',roomName:room,customizeUrl:'http://192.0.2.10:8085/customize',pin:'0000',custom:{},tvChannels:[],builtins:{}},
  '/api/mushaf/offline-status':{cachedPages:604,totalPages:604,percent:100,running:false,freeMB:9000,cacheMB:160},
  '/api/offline/tafsir/status':{cachedSurahs:114,totalSurahs:114,running:false},'/api/display/status':{step:0,mode:'active',powerState:'Active'},
  '/api/sleep/status':{minutes:0,remainingSec:0},'/api/power/config':{...power,config:power},'/api/usb-quran':{tracks:[],count:0},
  '/api/weather':{tempC:24,code:0,isDay:true},'/api/adhan/catalog':{adhans:[]}};
 const real=window.fetch.bind(window);
 window.fetch=(u,o)=>{const url=new URL(typeof u==='string'?u:u.url,location.href);if(url.port!=='8085')return real(u,o);
  const online=/mushaf\/(page|tafsir|translation)|youtube\/feed/.test(url.pathname);
  return Promise.resolve(new Response(JSON.stringify(online?{ok:false,error:'offline'}:{ok:true,...replies[url.pathname]}),{status:online?503:200,headers:{'Content-Type':'application/json'}}))};
})();"""


def has_view(room, viewport):
    on = VIEWS[room]['on']
    return not on or viewport in on


def navy_colors():
    """Known solid and gradient navy stops, including rgba tokens in theme.css."""
    css = '\n'.join(f.read_text(encoding='utf8') for f in (APP / 'css').glob('*.css'))
    colors = {tuple(bytes.fromhex(h)) for h in re.findall(r'#([a-fA-F0-9]{6})\b', css)}
    colors.update(tuple(map(int, c)) for c in re.findall(r'rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)', css))
    return [','.join(map(str, (r, g, b))) for r, g, b in sorted(colors)
            if r < 50 and g < 66 and g > r and g + 8 <= b < 100]


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 256


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'public, max-age=3600')
        super().end_headers()

    def handle(self):
        with contextlib.suppress(ConnectionError):
            super().handle()


@contextlib.contextmanager
def serve():
    handler = functools.partial(Handler, directory=str(APP))
    with Server(('127.0.0.1', 0), handler) as server:
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield f'http://127.0.0.1:{server.server_port}'
        finally:
            server.shutdown()
            worker.join()


class CDP:
    def __init__(self, url):
        self.ws = websocket.create_connection(url, timeout=15, suppress_origin=True)
        self.seq = 0
        self.reset()
        for domain in ('Page', 'Network', 'Runtime', 'Log'):
            self.call(domain + '.enable')
        self.call('Network.setBypassServiceWorker', bypass=True)

    def offline(self):
        self.fixture = base64.b64encode((APP / 'assets/img/cards/art-makkah.webp').read_bytes()).decode()
        self.call('Fetch.enable', patterns=[{'urlPattern': 'https://*'}])

    def intercept(self, p):
        url = p['request']['url']
        params = {'requestId': p['requestId']}
        if re.fullmatch(r'https://i\.ytimg\.com/vi/[\w-]{11}/(?:mq|hq|sd|maxres)?default\.jpg', url):
            method = 'Fetch.fulfillRequest'
            params.update(responseCode=200, body=self.fixture,
                          responseHeaders=[{'name': 'Content-Type', 'value': 'image/webp'}])
        else:
            method = 'Fetch.failRequest'
            params['errorReason'] = 'InternetDisconnected'
        # Do not recurse into call() while handling events for another request.
        self.ws.send(json.dumps(dict(id=-1, method=method, params=params)))

    def reset(self):
        self.requests, self.events = {}, []

    def event(self, name, p):
        rid = p.get('requestId')
        if name == 'Fetch.requestPaused':
            self.intercept(p)
        elif name == 'Network.requestWillBeSent':
            self.requests[rid] = p['request']['url']
        elif name == 'Network.responseReceived' and p['response']['status'] >= 400:
            self.events.append(dict(kind='http', url=p['response']['url'], status=p['response']['status']))
        elif name == 'Network.loadingFailed' and rid in self.requests:
            self.events.append(dict(kind='request', url=self.requests[rid], text=p['errorText'],
                                    canceled=p.get('canceled', False)))
        elif name == 'Runtime.consoleAPICalled' and p['type'] in ('error', 'assert'):
            self.events.append(dict(kind='console', text=' '.join(
                str(a.get('value', a.get('description', ''))) for a in p['args'])[:800]))
        elif name == 'Runtime.exceptionThrown':
            d = p['exceptionDetails']
            self.events.append(dict(kind='exception', text=d.get('exception', {}).get('description', d['text'])[:800],
                                    url=d.get('url', ''), line=d['lineNumber']+1))
        elif name == 'Log.entryAdded' and p['entry']['level'] == 'error':
            e = p['entry']
            self.events.append(dict(kind='log', text=e['text'][:600], url=e.get('url', ''), source=e['source']))

    def call(self, method, **params):
        self.seq += 1
        self.ws.send(json.dumps(dict(id=self.seq, method=method, params=params)))
        deadline = time.monotonic()+16
        while time.monotonic() < deadline:
            self.ws.settimeout(max(.1, deadline-time.monotonic()))
            msg = json.loads(self.ws.recv())
            if msg.get('id') == self.seq:
                if 'error' in msg:
                    raise RuntimeError(f'{method}: {msg["error"]}')
                return msg['result']
            if 'method' in msg:
                self.event(msg['method'], msg.get('params', {}))
        raise TimeoutError(method)

    def js(self, expr):
        res = self.call('Runtime.evaluate', expression=expr, returnByValue=True, awaitPromise=True, timeout=12000)
        if 'exceptionDetails' in res:
            e = res['exceptionDetails']
            raise RuntimeError(e.get('exception', {}).get('description', e['text'])[:600])
        return res['result'].get('value')

    def wait(self, test, seconds=7):
        end = time.monotonic()+seconds
        while time.monotonic() < end:
            if self.js(test):
                return
            time.sleep(.075)
        raise TimeoutError(test[:240])

    def unnamed(self, i):
        obj = self.call('Runtime.evaluate', expression=f'window.__qaNames[{i}]')['result']
        nodes = self.call('Accessibility.getPartialAXTree', objectId=obj['objectId'], fetchRelatives=False)['nodes']
        return not nodes or not nodes[0].get('name', {}).get('value', '').strip()


class ChromeStartupError(RuntimeError):
    pass


@contextlib.contextmanager
def browser(path, out, offline=False, *, client_class=CDP, flags=()):
    # Each attempt gets its own profile and process. Never retry a failed test.
    with contextlib.ExitStack() as stack:
        for attempt in range(2):
            try:
                client = stack.enter_context(_launch(path, out, offline, client_class, flags))
                break
            except ChromeStartupError:
                if attempt:
                    raise
                print('Chrome CDP unavailable, retrying with a fresh profile', flush=True)
        yield client


@contextlib.contextmanager
def _launch(path, out, offline, client_class, flags):
    profile = Path(tempfile.mkdtemp(dir=out, prefix='.chrome-'))
    proc = client = None
    try:
        network = ['--proxy-server=http://127.0.0.1:9'] if offline else []
        proc = subprocess.Popen([path, *network, *flags, '--headless=new', '--no-first-run', '--no-default-browser-check',
                                 '--disable-dev-shm-usage', '--disable-gpu',
                                 '--disable-background-networking', '--mute-audio', '--remote-debugging-port=0',
                                 '--user-data-dir='+str(profile), 'about:blank'],
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        deadline = time.monotonic()+20
        while time.monotonic() < deadline and proc.poll() is None:
            try:
                port = (profile/'DevToolsActivePort').read_text().splitlines()[0]
                with urllib.request.urlopen(f'http://127.0.0.1:{port}/json', timeout=2) as resp:
                    tabs = json.load(resp)
                url = next(t['webSocketDebuggerUrl'] for t in tabs if t['type'] == 'page')
                client = client_class(url)
                break
            except (OSError, ValueError, IndexError, StopIteration, websocket.WebSocketException):
                time.sleep(.12)
        if not client:
            raise ChromeStartupError('Chrome CDP unavailable after two attempts')
        if offline:
            client.offline()
        yield client
    finally:
        if client:
            with contextlib.suppress(Exception):
                client.ws.send('{"id":999999,"method":"Browser.close"}')
                client.ws.close(timeout=1)
        if proc and proc.poll() is None:
            try:
                proc.wait(timeout=4)
            except subprocess.TimeoutExpired:
                if os.name == 'nt':
                    subprocess.run(['taskkill', '/PID', str(proc.pid), '/T', '/F'], capture_output=True,
                                   creationflags=subprocess.CREATE_NO_WINDOW)
                if proc.poll() is None:
                    proc.kill()
                proc.wait(timeout=5)
        for _ in range(10):
            shutil.rmtree(profile, ignore_errors=True)
            if not profile.exists():
                break
            time.sleep(.2)

SETUP = r"""async ({target,steps})=>{
 const sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
 async function get(sel){
   for(let i=0;i<160;i++){
     const e=document.querySelector(sel);
     if(e && e.getClientRects().length) return e;
     await sleep(50);
   }
   throw Error('Missing '+sel);
 }
 for(const s of steps){
   if(s==='@iftar'){
     const maghrib=__ISLAMIC_APP__.v53.schedule().T0[4];
     Date.now=()=>maghrib-60000;
     RamadanMode.refresh();
   } else if(s==='@more'){
     // v6.1 phone Mushaf: Juz and Repeat sit behind the "More" toggle; on TV the toggle is hidden.
     const more=document.getElementById('m-more-btn');
     if(more && more.getClientRects().length && more.getAttribute('aria-expanded')!=='true') more.click();
   } else if(s==='@end'){
     await document.fonts.ready;
     // The panel is drawn again when the TV's own settings arrive: stay at the bottom until its height settles.
     const body=await get('#settings-body');
     for(let i=0,h=0,same=0;i<40&&same<6;i++){same=body.scrollHeight===h?same+1:0;h=body.scrollHeight;body.scrollTop=h;await sleep(50)}
   } else if(s==='@studio'||s==='@tv'){
     (await get(s==='@tv'?'.pc-tvcard':'.pc-studio')).scrollIntoView({block:'start',behavior:'instant'});
   } else (await get(s)).click();
   await sleep(65);
 }
 let missing='';
 try{await get(target)}catch(err){missing=err.message}
 await document.fonts.ready;
 await sleep(340);
 if(steps.includes('@tv')||steps.includes('@studio')){
   await sleep(300);
   (await get(target)).scrollIntoView({block:'start',behavior:'instant'});
   await sleep(150);
 }
 if(target.includes('data-sub')) {
   for(let i=0;i<40 && document.querySelector('.yt-card.sk');i++) await sleep(60);
 }
 const visible=e=>{const r=e.getBoundingClientRect();
   return r.width>1&&r.height>1&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0};
 const imgs=[...document.images].filter(visible);
 await Promise.race([Promise.allSettled(imgs.map(e=>e.decode())),sleep(2100)]);
 await new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok)));
 // Modals fade in: on slow CI runners the target exists before it is visible. Wait up to 4 s.
 const shown=e=>e&&e.checkVisibility({opacityProperty:true,visibilityProperty:true});
 for(let i=0;i<80 && !missing && !shown(document.querySelector(target));i++) await sleep(50);
 const el=document.querySelector(target);
 if(!missing && !shown(el))missing='Hidden '+target;
 return {active:document.querySelector('.room.is-active')?.id,
   theme:document.documentElement.dataset.theme,lang:document.documentElement.lang,
   viewport:[innerWidth,innerHeight],mobile:document.documentElement.classList.contains('is-mobile-portrait'),
   target:el?.id||el?.className||'',selection:el?.dataset.arg||el?.dataset.vid||'',inViewport:!!el&&visible(el),missing};
}"""

AUDIT = r"""(target,navy,phone)=>{
 const modal=document.querySelector(target)?.closest('.modal,.reading-modal,.nd,.df-overlay,.masjid-overlay,#iftar-dua');
 const root=modal||document.body, issues=[], controls=[], cache=new WeakMap(), colors=new Set(navy);
 const candidates=window.__qaNames=[];
 const interactive='button,a[href],input:not([type=hidden]),textarea,select,[role=button],[role=tab],[role=switch],[data-focusable],[role=checkbox]';
 const label=e=>e.id?'#'+e.id:e.localName+'.'+[...e.classList].filter(c=>!c.startsWith('is-')).slice(0,3).join('.')+
   (e.dataset.action?'['+e.dataset.action+']':'');
 const box=(l,t,r,b)=>({l,t,r,b,w:r-l,h:b-t});
 const intersect=(a,b)=>box(Math.max(a.l,b.l),Math.max(a.t,b.t),Math.min(a.r,b.r),Math.min(a.b,b.b));
 const screen=box(0,0,innerWidth,innerHeight);
 const bounds=e=>{
   if(!e)return screen;
   if(cache.has(e))return cache.get(e);
   const p=bounds(e.parentElement), cs=getComputedStyle(e), r=e.getBoundingClientRect();
   const clip=box(cs.overflowX==='visible'?p.l:Math.max(r.left,p.l),cs.overflowY==='visible'?p.t:Math.max(r.top,p.t),
     cs.overflowX==='visible'?p.r:Math.min(r.right,p.r),cs.overflowY==='visible'?p.b:Math.min(r.bottom,p.b));
   cache.set(e,clip);return clip;
 };
 function add(kind,e,b,extra={}){
   const host=e.closest('[data-arg],[data-vid],.pc-item');
   issues.push({kind,selector:label(e),parent:label(e.parentElement),
     text:(e.getAttribute('aria-label')||e.innerText||e.alt||'').trim().replace(/\s+/g,' ').slice(0,90),
     ref:host?.dataset.arg||host?.dataset.vid||'',rect:[b.l,b.t,b.w,b.h].map(Math.round),...extra});
 }
 let images=0, portraits=0, thumbs=0;
 for(const e of [root,...root.querySelectorAll('*')]){
   if(!(e instanceof HTMLElement)||!e.checkVisibility({opacityProperty:true,visibilityProperty:true})||
      e.closest('.tip,.sr-only,.room:not(.is-active)'))continue;
   const r=e.getBoundingClientRect();
   if(r.width<2||r.height<2||r.left>=innerWidth||r.top>=innerHeight||r.bottom<=0||r.right<=0)continue;
   const b=intersect(box(r.left,r.top,r.right,r.bottom),bounds(e.parentElement));
   if(b.w<2||b.h<2)continue;
   const cs=getComputedStyle(e);
   if(e.tagName==='IMG'){
     images++;
     if(!e.naturalWidth)add(e.complete?'broken-image':'pending-image',e,b,{url:(e.currentSrc||e.src).slice(0,250)});
   }
   if(e.matches('.sl-card,.sl-intro,.sl-cm-row,.hlib-card,.hlib-ep,.yt-card:not(.sk),.sl-feat,.sl-row')){
     const portrait=e.matches('.sl-card,.sl-intro,.sl-cm-row');
     if(portrait)portraits++;else thumbs++;
     const img=e.querySelector(portrait?'.sl-medal img':'.hlib-cover img,.hlib-ep-thumb img,.yt-thumb img,.sl-feat-cover img,.sl-row-cover img');
     if(!img||!img.getClientRects().length||!img.checkVisibility({opacityProperty:true,visibilityProperty:true})||
        (img.complete&&!img.naturalWidth)||/art-library\.webp/.test(img.src))
       add(portrait?'missing-portrait':'missing-thumbnail',e,b,{url:img?.src?.slice(0,250)||''});
     if(e.matches('.hlib-ep') && (!img || !img.naturalWidth || !img.getClientRects().length ||
         !img.checkVisibility({opacityProperty:true,visibilityProperty:true}) ||
         /art-library\.webp/.test(img.src) || !img.src.includes('/'+e.dataset.vid+'/')))
       add('missing-episode-thumbnail',e,b,{url:img?.src?.slice(0,250)||''});
   }
   if(e.matches(interactive)&&cs.pointerEvents!=='none'){
     if(e.matches('label')&&e.querySelector('input')) continue;
     controls.push([e,b]);
     if(e.matches('button')&&cs.overflowX==='visible'&&[...e.children].some(child=>{
       const t=child.getBoundingClientRect();
       return !child.matches('.tip,[aria-hidden=true]')&&t.width>3&&t.height>3&&
         getComputedStyle(child).position!=='absolute'&&(t.left<r.left-3||t.right>r.right+3);
     }))add('label-spill',e,b,{over:[Math.max(0,e.scrollWidth-e.clientWidth),0]});
     const icon=e.querySelector(':scope > svg:only-child');
     if(icon&&!e.innerText.trim()&&icon.querySelector('line,path')&&
        [...icon.querySelectorAll('path,line,polyline')].every(p=>getComputedStyle(p).stroke==='none'&&
          (p.localName==='line'||!/[zZ]/.test(p.getAttribute('d')||''))))add('blank-icon',e,b);
     if(phone && (r.width<43.99||r.height<43.99))add('small-target',e,b,{size:[+r.width.toFixed(1),+r.height.toFixed(1)]});
     if((!e.getAttribute('aria-label')?.trim()&&!e.innerText?.trim())||e.closest('[aria-hidden=true]'))
       add('unnamed',e,b,{candidate:candidates.push(e)-1});
   }
   if(e.matches('.ch-status')){
     const c=e.closest('.ch-card').getBoundingClientRect();
     if(r.left<c.left+3||r.right>c.right-3)add('clipped-text',e,b,{over:[Math.round(Math.max(c.left-r.left,r.right-c.right)),0]});
   }
   const hasText=[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
   const styled=cs.textOverflow==='ellipsis'||cs.webkitLineClamp!=='none';
   if(e.clientWidth&&(hasText||styled||e.matches('h1,h2,h3,label'))){
     const x=e.scrollWidth-e.clientWidth,y=e.scrollHeight-e.clientHeight;
     const hardX=x>1&&!['auto','scroll'].includes(cs.overflowX),hardY=y>Math.max(5,parseFloat(cs.fontSize)*.3)&&['hidden','clip'].includes(cs.overflowY);
     if(e.matches('.nd-qs b, .nd-qs small')){
       const tile=e.closest('.nd-qs').getBoundingClientRect();
       if(hardX||hardY||r.top<tile.top-1||r.bottom>tile.bottom+1)
         add('clipped-text',e,b,{over:[Math.max(0,x),Math.max(0,y)]});
     }
     if((hardX||hardY)&&e.innerText.trim())add(styled?'ellipsis':'overflow',e,b,
       {over:[Math.max(0,x),Math.max(0,y)],overflow:cs.overflow,lines:cs.webkitLineClamp});
   }
   if(document.documentElement.dataset.theme!=='royal-navy'){
     for(const m of (cs.backgroundColor+' '+cs.backgroundImage).matchAll(/rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/g)){
       if(colors.has(m.slice(1,4).join(','))&&Number(m[4]??1)>=.48){
         add('navy',e,b,{color:m[0],gradient:cs.backgroundColor!==m[0]});break;
       }
     }
   }
 }
 // Also test adjacent panels, even when the hidden information is non-interactive.
 for(const group of root.querySelectorAll('.kh-summary,.pc-hub-wrap,.wiz-foot')){
   const children=[...group.children].filter(e=>e.checkVisibility({opacityProperty:true,visibilityProperty:true}));
   for(const [i,e] of children.entries())for(const other of children.slice(i+1)){
     const rect=x=>{const r=x.getBoundingClientRect();return intersect(box(r.left,r.top,r.right,r.bottom),bounds(x.parentElement))};
     const c=intersect(rect(e),rect(other));
     if(c.w>=6&&c.h>=6)add('panel-overlap',e,c,{other:label(other)});
   }
 }
 for(let i=0;i<controls.length;i++){
   const [e,b]=controls[i];
   for(const [other,bb] of controls.slice(i+1)){
     if(e.contains(other)||other.contains(e))continue;
     // The floating dock intentionally covers the tail of a vertically scrollable list.
     if(phone && !!e.closest('#dock')!==!!other.closest('#dock')){
       let p=(e.closest('#dock')?other:e).parentElement, scrollable=false;
       for(;p;p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+2){scrollable=true;break}
       if(scrollable)continue;
     }
     const c=intersect(b,bb);
     if(c.w<3||c.h<3)continue;
     const stack=document.elementsFromPoint(c.l+c.w/2,c.t+c.h/2);
     if(stack.includes(e)&&stack.includes(other))add('overlap',e,c,{other:label(other),otherText:other.innerText.trim().slice(0,55)});
   }
 }
 return {issues,counts:{images,portraits,thumbs,controls:controls.length}};
}"""


def capture(c, out, origin, job, colors):
    room, theme, lang, viewport = job
    spec = VIEWS[room]
    w, h = SIZES[viewport]
    if viewport.startswith('phone'):
        # v6.4 phone shell (app/js/phone-shell.js): Home is the app's Home room with the shell's bells, and #settings opens the shell's
        # Settings page; the full settings dialog is one tap further, on "All settings".
        spec = dict(spec)
        if spec['target'] == '#room-home.is-active':
            spec['target'] = '#room-home .pn-tb'
        if spec['route'] == 'settings':
            spec['steps'] = ('#pn-all-settings',) + tuple(spec['steps'])
    elif room == 'tv-link' or room.startswith('studio-'):
        # On a computer the Studio is a page of Settings and the TV link is the TV Remote window; phones keep both in Live.
        steps = (action('openTvStudio'),) if room == 'tv-link' else ('#set-content '+action('dtContent'), spec['steps'][0])
        spec = dict(spec, route='settings', steps=steps, target='#tv-picker-modal.is-open' if room == 'tv-link' else '#content-modal .pc-studio')
    path = f'screenshots/{room}--{theme}--{lang}--{viewport}.jpg'
    # The viewport is in the address because going to the same address with a #hash does not load the page again.
    url = f'/index.html?demo=1&theme={theme}&lang={lang}&qa={room}&on={viewport}{spec["query"]}#{spec["route"]}'
    row = dict(room=room, theme=theme, lang=lang, viewport=viewport, url=url, issues=[], image=None)
    c.reset()
    stub = None
    try:
        phone = viewport.startswith('phone')
        if viewport in TV_STUBS:
            source = TV_STUBS[viewport].replace('__LOOKUP__', json.dumps(spec['lookup']))
            stub = c.call('Page.addScriptToEvaluateOnNewDocument', source=source)['identifier']
        c.call('Emulation.setDeviceMetricsOverride', width=w, height=h, mobile=phone, deviceScaleFactor=2 if viewport == 'android-tv' else 1)
        c.call('Emulation.setTouchEmulationEnabled', enabled=phone)
        c.call('Page.navigate', url=origin+url)
        c.wait(f'location.href==={json.dumps(origin+url)} && window.__ISLAMIC_APP__?.v53.ready() && document.readyState!=="loading"', seconds=15)
        state = c.js(f'({SETUP})({json.dumps(spec)})')
        row['state'] = state
        if state['missing'] or not state['inViewport']:
            row['error'] = state['missing'] or 'Target out of view: '+spec['target']
        if (state['theme'], state['lang'], state['viewport'], state['mobile']) != (theme, lang, [w,h], phone):
            raise RuntimeError('Wrong layout: '+str(state))
        scan = c.js(f'({AUDIT})({json.dumps(spec["target"])},{json.dumps(colors)},{json.dumps(phone)})')
        row['counts'] = scan['counts']
        for issue in scan['issues']:
            if issue['kind'] != 'unnamed' or c.unnamed(issue.pop('candidate')):
                row['issues'].append(issue)
    except Exception as err:
        row['error'] = str(err)[:700]
    try:
        shot = c.call('Page.captureScreenshot', format='jpeg', quality=84, fromSurface=True)
        (out/path).write_bytes(base64.b64decode(shot['data']))
        row['image'] = path
    except Exception as err:
        row['error'] = row.get('error','') + ' capture: ' + str(err)[:300]
    if stub:
        with contextlib.suppress(Exception):
            c.call('Page.removeScriptToEvaluateOnNewDocument', identifier=stub)
    row['events'] = c.events.copy()
    return row

SHEET = r"""<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Islamic TV OS · Visual QA</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#10151b;color:#ebefef;font:14px/1.4 system-ui,sans-serif}
header{position:sticky;top:0;background:#10151bf5;z-index:5;padding:12px 2vw;border-bottom:1px solid #37414e}
h1,h2,p{margin:0}h1{font-size:19px}h2{font-size:18px;padding:16px 0 8px;text-transform:capitalize}
p,small{color:#b6c5cf}header,nav,footer,.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
nav{margin-left:auto}button,select{color:inherit;font:inherit;background:#212d39;border:1px solid #3c4957;border-radius:6px;padding:6px;cursor:pointer;max-width:100%}
button:hover,button:focus-visible{outline:2px solid #e2bf72}main{padding:0 2vw 40px}section{content-visibility:auto;contain-intrinsic-size:auto 1050px}
.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:9px}
.card{padding:0;overflow:hidden;position:relative;text-align:left}
.frame{position:relative;display:block;margin:auto}.card .frame{width:100%}.card .phone{width:min(66%,162px)}
img{display:block;width:100%;height:auto}footer{padding:6px 8px;justify-content:space-between;font-size:12px}
.badge{position:absolute;top:5px;left:5px;background:#a21a29f5;color:white;font-size:11px;border-radius:4px;padding:3px 6px;max-width:96%;pointer-events:none}
.mark{position:absolute;border:2px solid #ff3448;background:#ff23321a;pointer-events:none}
.clean .mark,.clean .badge{display:none}dialog{border:1px solid #45525e;border-radius:10px;padding:12px;color:inherit;background:#141c25;width:96vw;max-width:1800px;max-height:97vh}
dialog::backdrop{background:#000b}.bar{margin-bottom:10px}.bar b{margin-right:auto}
#inspect{display:flex;align-items:flex-start;gap:12px}#visual{flex:1;min-width:0}#visual .frame{width:min(100%,143vh)}#visual .phone{width:min(100%,38vh)}
#details{width:28%;max-height:79vh;overflow:auto;overflow-wrap:anywhere}#details div{padding:8px 0;border-bottom:1px solid #37414e}
strong{color:#ff8791}a{color:#e2bf72}label{cursor:pointer}
@media(max-width:1050px){.grid{grid-template-columns:repeat(3,minmax(0,1fr))}nav{margin:0}}
@media(max-width:680px){body{font-size:12px}h1{font-size:15px}.grid{grid-template-columns:repeat(2,minmax(0,1fr))}header{position:static}#inspect{display:block}#details{width:auto;max-height:none}.card .phone{width:85%}footer{font-size:10px}}
</style>
<header><div><h1>Islamic TV OS · Visual QA</h1><p id="count"></p></div><nav id="filters"></nav></header>
<main><p style="margin-top:12px">Red marks show scanner observations awaiting review. Open a frame for details. Use ← and → to compare. Network logs are available in each frame.</p><div id="list"></div></main>
<dialog id="viewer"><div class="bar"><b id="caption"></b><button id="prev" aria-label="Previous">←</button>
<button id="next" aria-label="Next">→</button><a id="full" target="_blank" rel="noopener">Original</a><button id="close">Close</button></div>
<div id="inspect"><div id="visual"></div><aside id="details"></aside></div></dialog>
<script>
const data=__DATA__, $=id=>document.getElementById(id), rows=data.screens, filters={}, dialog=$('viewer');
const make=(tag,text,cl)=>{const el=document.createElement(tag);if(text)el.textContent=text;if(cl)el.className=cl;return el};
const uniq=a=>[...new Set(a)];
let shown=[],current=0;
function kinds(r){
 return uniq([...(r.error?['screen failed']:[]),...r.issues.map(x=>x.kind),
 ...r.events.filter(e=>!e.diagnostic).map(e=>e.kind)]);
}
function filter(key,all,values){
 const s=filters[key]=make('select');s.setAttribute('aria-label',all);s.add(new Option(all,''));
 for(const v of values)s.add(new Option(v,v));s.onchange=render;$('filters').append(s);
}
for(const k of ['room','theme','lang','viewport'])filter(k,'All '+({lang:'languages'}[k]||k+'s'),uniq(rows.map(r=>r[k])));
filter('kind','All checks',['Any flag',...uniq(rows.flatMap(kinds)).sort()]);
const label=make('label',' Show marks'),cb=make('input');cb.type='checkbox';cb.checked=true;
cb.onchange=()=>document.body.classList.toggle('clean',!cb.checked);label.prepend(cb);$('filters').append(label);
function frame(r,detail){
 const [w,h]=data.sizes[r.viewport],wrap=make('span',null,'frame '+r.viewport);
 if(!r.image)return make('span','No capture');
 const img=make('img');img.width=w;img.height=h;img.alt=[r.room,r.theme,r.lang,r.viewport].join(' ');
 if(!detail)img.loading='lazy';img.src=r.image;wrap.append(img);
 for(const issue of r.issues){
   if(!issue.rect||filters.kind.value&&!['Any flag',issue.kind].includes(filters.kind.value))continue;
   const [x,y,a,b]=issue.rect,m=make('i',null,'mark');
   Object.assign(m.style,{left:x/w*100+'%',top:y/h*100+'%',width:a/w*100+'%',height:b/h*100+'%'});wrap.append(m);
 }
 return wrap;
}
function render(){
 const f=Object.fromEntries(Object.entries(filters).map(([k,v])=>[k,v.value]));
 shown=[];$('list').replaceChildren();
 for(const room of Object.keys(data.views)){
   const group=rows.filter(r=>r.room===room&&Object.entries(f).every(([k,v])=>!v||(k==='kind'?
     (v==='Any flag'?kinds(r).length:kinds(r).includes(v)):r[k]===v)));
   if(!group.length)continue;
   group.sort((a,b)=>b.viewport.localeCompare(a.viewport)||a.lang.localeCompare(b.lang));
   const section=make('section'),grid=make('div',null,'grid');
   section.append(make('h2',room.replaceAll('-',' ')+' · '+group.length),grid);
   for(const r of group){
     const card=make('button',null,'card'),i=shown.push(r)-1, flags=kinds(r);
     card.onclick=()=>inspect(i);card.append(frame(r,false));
     if(flags.length)card.append(make('span',flags.slice(0,2).join(' · ')+(flags.length>2?' +'+(flags.length-2):''),'badge'));
     const foot=make('footer');foot.append(make('b',r.theme),make('span',r.lang.toUpperCase()+' · '+r.viewport.toUpperCase()));
     card.append(foot);grid.append(card);
   }
   $('list').append(section);
 }
 $('count').textContent=shown.length+' of '+data.expected+' frames · '+shown.filter(r=>kinds(r).length).length+' flagged';
}
function inspect(i){
 current=(i+shown.length)%shown.length;const r=shown[current],d=$('details');
 $('caption').textContent=[r.room,r.theme,r.lang,r.viewport,data.sizes[r.viewport].join('×')].join(' · ');
 $('visual').replaceChildren(frame(r,true));$('full').href=r.image||'';
 d.replaceChildren(make('p',r.url));if(r.error)d.append(make('strong',r.error));
 for(const item of [...r.issues,...r.events]){
   const row=make('div');row.append(make('strong',item.kind+' '),make('b',item.selector||item.status||''),
    make('p',[item.text,item.other,item.otherText,item.color,item.url,item.size?.join('×'),item.over?.join('×')].filter(Boolean).join(' · ')));
   d.append(row);
 }
 if(!r.issues.length&&!r.events.length&&!r.error)d.append(make('p','No flags'));
 if(!dialog.open)dialog.showModal();d.scrollTop=dialog.scrollTop=0;
}
$('prev').onclick=()=>inspect(current-1);$('next').onclick=()=>inspect(current+1);$('close').onclick=()=>dialog.close();
dialog.onkeydown=e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();inspect(current+(e.key==='ArrowRight'?1:-1))}};
render();
</script></html>"""


def write_sheet(out, data):
    encoded = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', r'\u003c')
    (out/'contact-sheet.html').write_text(SHEET.replace('__DATA__', encoded), encoding='utf8')

def refine(row):
    """Keep the checks reproducible without treating intended layers as collisions."""
    for event in row['events']:
        # Retain raw HTTP failures for inspection. Missing generated assets and external
        # rate limits are not UI failures. Visible broken images are audited separately.
        if (event.get('canceled') or event.get('source') == 'network' or
                event['kind'] in ('request', 'http')):
            event['diagnostic'] = True
    retained = []
    seen = set()
    for issue in row['issues']:
        kind, selector = issue['kind'], issue['selector']
        if kind == 'navy':
            # The Teal palette also contains cool dark colors. Navy has a steeper blue ramp.
            r, g, b = map(int, re.findall(r'\d+', issue['color'])[:3])
            if b-g < g-r or selector.startswith(('span.yt-dur', 'span.hlib-ep-no-badge',
                    'span.hlib-ep-tplay', 'span.hlib-count-pill', 'span.sl-feat-scrim', 'span.sl-feat-n',
                    '#masjid-overlay', '#nd-')):
                continue  # Intentional photo scrims, Night Dim and Masjid backing.
        if kind == 'overlap' and row['room']=='tafsir' and row['viewport']=='phone':
            if issue['other']=='#book' or issue['other'].startswith('button.m-turn'):
                continue  # Bottom sheet floats over the Quran by design.
        if kind == 'ellipsis' and (selector in ('#ql-livetv-sub', '#ql-audio-sub', 'small.bp-author') or
                (issue.get('lines') not in (None, 'none') and selector.startswith(('p.', 'small.')))):
            continue  # Multi-line summaries deliberately clamp.
        if kind in ('ellipsis', 'overflow') and not issue['over'][0] and issue['over'][1]<=6:
            continue  # Cairo glyph descent can extend beyond the nominal line box.
        key = (kind, selector, tuple(issue['rect']), issue.get('other'))
        if key not in seen:
            retained.append(issue)
            seen.add(key)
    row['issues'] = retained
    return row


def choose(values, allowed, parser):
    if not values:
        return list(allowed)
    keys = list(dict.fromkeys(v.strip().lower() for arg in values for v in arg.split(',')))
    if not all(k in allowed for k in keys):
        parser.error('Choose from '+', '.join(allowed))
    return keys


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--out', type=Path, default=HERE.parent / '.qa/matrix')
    p.add_argument('--preset', choices=['ci', 'full'], default='full')
    p.add_argument('--offline', action='store_true', help='Use local thumbnail fixtures and block external services')
    for key, options in [('themes', THEMES), ('langs', ['ar','en']), ('viewports', SIZES), ('rooms', VIEWS)]:
        p.add_argument('--'+key, nargs='+', help=', '.join(options))
    p.add_argument('--jobs', type=int, default=4)
    p.add_argument('--fail-on', nargs='+', default=[], help='Observation kinds separated by commas or spaces, or all')
    args = p.parse_args()
    start = time.monotonic()
    ci_rooms = args.preset == 'ci' and not args.rooms
    if args.preset == 'ci':
        args.themes = args.themes or CI_THEMES
        args.offline = True
    out = args.out.resolve()
    (out/'screenshots').mkdir(parents=True, exist_ok=True)
    chrome = next((path for path in [os.getenv('CHROME'), r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                   r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
                   r'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
                   shutil.which('google-chrome'), shutil.which('google-chrome-stable'),
                   shutil.which('chromium'), shutil.which('chrome'),
                   '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
                   if path and Path(path).is_file()), None)
    if not chrome:
        p.error('Set CHROME to a Chrome/Chromium executable')
    rooms = choose(args.rooms, VIEWS, p)

    def wanted(room, viewport):
        if not has_view(room, viewport):
            return False
        if viewport in TV_ROOMS:
            return room in CI_TV_ROOMS[viewport] if ci_rooms else bool(args.viewports) or room in TV_ROOMS[viewport]
        return (not ci_rooms or room in CI_ROOMS) and (viewport != 'phone-land' or bool(args.viewports) or room in LAND_ROOMS)
    jobs = [job for job in itertools.product(rooms, choose(args.themes, THEMES, p), choose(args.langs, ['ar','en'], p),
                                             choose(args.viewports, SIZES, p)) if wanted(job[0], job[3])]
    if not jobs:
        p.error('None of these views exists on these viewports')
    rooms = [room for room in rooms if any(job[0] == room for job in jobs)]
    count = min(len(jobs), max(1, args.jobs))
    results, lock, stop = {}, threading.Lock(), threading.Event()
    colors = navy_colors()

    def save():
        data = dict(sizes=SIZES, offline=args.offline, views={k:VIEWS[k] for k in rooms}, expected=len(jobs),
                    screens=[results[j] for j in jobs if j in results])
        temp = out/'results.tmp'
        temp.write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding='utf8')
        temp.replace(out/'results.json')
        return data

    def run(chunk):
        with browser(chrome, out, args.offline) as c:
            for job in chunk:
                if stop.is_set():
                    return
                row = refine(capture(c, out, origin, job, colors))
                if 'error' in row:
                    # One retry for a capture error only (slow runner, late transition). Real faults fail twice;
                    # layout issues found in a successful capture are never retried.
                    retry = refine(capture(c, out, origin, job, colors))
                    retry['retried'] = True
                    row = retry
                with lock:
                    results[job] = row
                    if 'error' in row:
                        print('ERROR', job, ascii(row['error']), flush=True)
                    if len(results)%20==0:
                        print(f'{len(results)}/{len(jobs)} {job[0]}', flush=True)
                        save()

    try:
        with serve() as origin, concurrent.futures.ThreadPoolExecutor(count) as pool:
            futures = [pool.submit(run, jobs[i::count]) for i in range(count)]
            try:
                for f in concurrent.futures.as_completed(futures):
                    f.result()
            finally:
                stop.set()
    finally:
        write_sheet(out, save())
    errors = sum('error' in r for r in results.values())
    print(f'{len(results)}/{len(jobs)} screens, {errors} capture errors')
    if errors or len(results)!=len(jobs):
        return 2
    print(f'Elapsed {time.monotonic()-start:.1f}s; offline fixtures: {args.offline}')
    fail = {kind.strip() for arg in args.fail_on for kind in arg.split(',')}
    failed = 0
    for row in results.values():
        for item in row['issues'] + row['events']:
            kind = item['kind']
            if item.get('diagnostic') and (item.get('canceled') or kind not in fail):
                continue
            if kind in fail or 'all' in fail:
                if failed < 15:
                    print(row['image'], kind, ascii(item.get('selector') or item.get('text') or item.get('url')))
                failed += 1
    if failed:
        print(f'{failed} selected observations')
    return int(bool(failed))


if __name__ == '__main__':
    raise SystemExit(main())
