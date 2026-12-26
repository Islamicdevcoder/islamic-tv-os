#!/usr/bin/env python3
"""Check the built live wallpaper (dist/wallpaper) in both styles: it fills every monitor shape, never sits under the
taskbar or the icon panels, every ayah and hadith fits, every language fits, and the settings sheet, the host's settings
and the on-screen controls work and are remembered.

  python tools/build_wallpaper.py && python tools/qa_wallpaper.py [--part layout|tv|settings|window|live|cards|tvcards [--tall]]
"""
import json
import re
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import qa_full_matrix as qm  # noqa: E402
from build_standalone import DIST_DIR  # noqa: E402
from qa_layout_parity import chrome_path  # noqa: E402
from qa_platform_smoke import serve_dir  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
DIST = Path(DIST_DIR)
TASKBAR = 48
# Shift the clock, report a taskbar, and run timers 20x faster so hundreds of cards can be measured.
SETUP = """(()=>{const R=Date,o=R.parse('%s')-R.now();class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+o)}
static now(){return R.now()+o}}window.Date=D;Object.defineProperty(Screen.prototype,'availHeight',{get(){return screen.height-%d}});
const T=window.setTimeout;window.setTimeout=(f,d,...a)=>T(f,(d||0)<=600?(d||0)/20:d,...a)})()"""
MEASURE = """(()=>{const q=s=>document.querySelector('#wp '+s).getBoundingClientRect(),r=[],wp=document.querySelector('#wp').getBoundingClientRect();
if(wp.width!==innerWidth||wp.height!==innerHeight||wp.top||wp.left)r.push('does not fill the window');
const main=document.querySelector('#wp .wp-main'),m=q('.wp-main'),c=q('.wp-card'),free=m.bottom-parseFloat(getComputedStyle(main).paddingBottom);
if(c.top<m.top-1||c.bottom>free+1||c.left<m.left-1||c.right>m.right+1)r.push('text does not fit');
if(getComputedStyle(document.querySelector('#wp .wp-card')).isolation!=='isolate')r.push('the shade is under the sky');
if(q('.wp-in').right<Math.max(q('.wp-head').right,q('.wp-strip').right,q('.wp-badges').right)-1)r.push('content wider than its column');
if(document.querySelectorAll('#wp .wp-side').length!==[2,1,1,0][['both','left','right','none'].indexOf(document.querySelector('#wp').dataset.icons)])r.push('wrong number of icon panels');
const ctl=q('.wp-ctl');if(ctl.height&&ctl.top<c.bottom-1&&c.top<ctl.bottom)r.push('controls over the text');
const head=q('.wp-head'),d=q('.wp-dates'),n=q('.wp-next'),s=q('.wp-strip');
if(s.bottom>innerHeight-%d)r.push('prayer times under the taskbar');
if(d.left<n.right&&n.left<d.right&&d.top<n.bottom&&n.top<d.bottom)r.push('dates over the countdown');
if(d.left<-1||d.right>innerWidth+1)r.push('dates cut');
document.querySelectorAll('#wp .wp-strip b').forEach(b=>{if(b.scrollWidth>b.clientWidth+1)r.push('cut: '+b.textContent)});
document.querySelectorAll('#wp .wp-side').forEach(p=>{const b=p.getBoundingClientRect(),i=q('.wp-in'),t=p.querySelector('.wp-side-in');
if(b.width<150)r.push('icon panel narrower than two icon columns');if(b.left<i.right&&i.left<b.right)r.push('content over an icon panel');
if(b.bottom>innerHeight-%d)r.push('icon panel under the taskbar');if(t.scrollWidth>t.clientWidth+1)r.push('panel text cut');
const g=Math.floor(innerWidth/75)*75;if(p.dataset.side==='right'&&b.left>g-150)r.push('right panel misses the icon grid')});
const moon=document.querySelector('#wp [data-k=moon] path');
if(moon&&+document.querySelector('#wp [data-k=moon]').style.opacity>.2){const o=moon.getBoundingClientRect();
[['.wp-dates',d],['.wp-next',n],['.wp-clock',q('.wp-clock')]].forEach(([k,b])=>{if(o.left<b.right&&b.left<o.right&&o.top<b.bottom&&b.top<o.bottom)r.push('moon over '+k)})}
return r})()""" % (TASKBAR, TASKBAR)
TV = """(()=>{const r=[],q=s=>document.querySelector(s).getBoundingClientRect(),s=q('#stage'),W=innerWidth,H=innerHeight,bar=H-%d;
if(getComputedStyle(document.querySelector('#stage')).visibility==='hidden')r.push('stage hidden');
if(Math.abs(s.left)>1||Math.abs(s.top)>1||Math.abs(s.width-W)>1.5||Math.abs(s.height-H)>1.5)r.push('does not fill the window');
let L=0,R=W;document.querySelectorAll('#wp .wp-side').forEach(p=>{const b=p.getBoundingClientRect(),t=p.querySelector('.wp-side-in');if(b.width<150)r.push('icon panel too narrow');
if(b.bottom>bar)r.push('icon panel under the taskbar');if(t.scrollWidth>t.clientWidth+1)r.push('panel text cut');if(p.dataset.side==='left')L=b.right;else R=b.left});
const m=q('#mihrab'),c=q('#showcase-card'),f=q('#mihrab-outer'),b=q('#pc-badge'),h=q('#hijri-date'),g=q('#greg-date'),l=q('.tb-loc');
[['mihrab',m],['card',c],['ribbon',b],['Hijri date',h],['city',l],['date',g]].forEach(([k,x])=>{if(!x.width)r.push(k+' missing');if(x.left<L-1||x.right>R+1)r.push(k+' over an icon panel');if(x.bottom>bar)r.push(k+' under the taskbar')});
const hit=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
if(hit(m,c))r.push('mihrab over the card');if(hit(h,g)||hit(g,l)||hit(h,l))r.push('header texts overlap');if(hit(h,m)||hit(c,h)||hit(c,l))r.push('header over the content');
if(Math.abs(f.width-m.width)>6||Math.abs(f.height-m.height)>6)r.push('arch outline does not match its glass');
document.querySelectorAll('#hijri-date,#greg-date,#loc-label').forEach(e=>{if(e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).display!=='inline')r.push('cut: '+e.textContent)});
document.querySelectorAll('#prayer-list .pr-row').forEach(e=>{const n=e.getBoundingClientRect();if(n.bottom>f.bottom-3)r.push('row on the frame');if(e.querySelector('.pr-label').getClientRects().length>1)r.push('two lines: '+e.textContent)});
const pb=document.querySelector('#pc-body'),body=pb.getBoundingClientRect(),K=body.width/pb.offsetWidth;if(pb.scrollHeight>pb.clientHeight+2)r.push('card text clipped by '+(pb.scrollHeight-pb.clientHeight));['#pc-intro','#pc-text','#pc-meaning','#pc-ref'].forEach(k=>{const e=document.querySelector(k);if(e.hidden||!e.textContent)return;const x=e.getBoundingClientRect();
if(x.top<body.top-1||x.bottom>body.bottom+1||x.left<c.left||x.right>c.right)r.push(k+' outside the card')});return r})()""" % TASKBAR
SHEET = """(()=>{const r=[],e=document.querySelector('#wp .wp-sheet'),b=e.getBoundingClientRect();if(e.hidden)return ['closed'];
if(b.top<0||b.bottom>innerHeight-%d||b.left<0||b.right>innerWidth)r.push('sheet off screen');
e.querySelectorAll('button,p,h2,h3,.wp-line>span').forEach(n=>{const x=n.getBoundingClientRect();if(x.left<b.left-1||x.right>b.right+1||x.bottom>b.bottom+1)r.push('outside the sheet: '+n.textContent);if(n.scrollWidth>n.clientWidth+1)r.push('cut: '+n.textContent)});
const R=[...e.querySelectorAll('.wp-seg')].filter(s=>new Set([...s.children].map(k=>Math.round(k.getBoundingClientRect().height))).size>1||s.getBoundingClientRect().height>[...s.children][0].getBoundingClientRect().height*1.4);if(R.length)r.push('uneven choices: '+R[0].textContent);
const D=[...e.querySelectorAll('.wp-dots i')].map(i=>getComputedStyle(i).backgroundColor);if(D.includes('rgba(0, 0, 0, 0)')||new Set(D).size!==D.length)r.push('colour dots without their colours');
if(/ style=/.test(e.innerHTML))r.push('inline style: blocked in the desktop app');
if(/undefined|Label\b/.test(e.textContent))r.push('missing text');return r})()""" % TASKBAR
SIZES = [(1280, 800), (1366, 768), (1920, 1080), (1440, 960), (2560, 1080), (3840, 1080), (1080, 1920)]
failures = []


def check(ok, what):
    if not ok:
        failures.append(what)
        print("FAIL", what)


def all_cards(c):
    """Every card in the library, on the smallest common laptop screen."""
    c.js("""window.__cards=(async()=>{const seen=new Set(),bad=[];let least=99,longest=0,small=0,long=0,wrapped=0;const wait=ms=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,ms)));
      const total=parseInt(document.querySelector('#pc-count').textContent.split('/')[1].replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      for(let i=0;i<total;i++){__ISLAMIC_APP__.wallpaper.step(1);for(let k=0;k<40;k++){await wait(200);if(document.querySelector('#wp .wp-text').textContent===document.querySelector('#pc-text').textContent&&!document.querySelector('#wp .wp-card.is-out'))break}const t=document.querySelector('#wp .wp-text').textContent;seen.add(t);
        const r=%s;if(r.length)bad.push(t.slice(0,40)+': '+r.join());
        const px=parseFloat(getComputedStyle(document.querySelector('#wp .wp-text')).fontSize);if(px<least){least=px;longest=i+1}if(px<18)small++;if(document.querySelector('#wp.is-long'))long++;const T=document.querySelector('#wp .wp-text');if(T.offsetHeight>px*2.5)wrapped++;}
      return window.__done={total,seen:seen.size,bad,least,longest,small,long,wrapped}})();1""" % MEASURE)
    c.wait("!!window.__done", seconds=100)
    r = c.js("window.__done")
    print(f"cards: {r['total']} shown, {r['seen']} different, smallest scripture text {r['least']:.1f}px (step {r['longest']}), {r['long']} use the skyline space, {r['small']} under 18px, {r['wrapped']} on more than one line")
    check(r["wrapped"] > r["total"] / 2, "long texts shrink to one line instead of wrapping")
    check(r["seen"] > r["total"] * .85, f"only {r['seen']} of {r['total']} cards appeared")
    check(not r["bad"], f"cards that do not fit: {r['bad'][:5]}")
    check(r["least"] >= 24, f"scripture text shrinks to {r['least']:.1f}px")


def tv_cards(c, where):
    """Every card in the TV style: inside the parchment, and never too small to read (those are skipped)."""
    c.js("""window.__tv=(async()=>{const seen=new Set(),bad=[];let least=99;const wait=ms=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,ms))),S=document.querySelector('#stage');
      const total=parseInt(document.querySelector('#pc-count').textContent.split('/')[1].replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      for(let i=0;i<total;i++){__ISLAMIC_APP__.wallpaper.step(1);let last='';for(let k=0;k<40;k++){await wait(300);const t=document.querySelector('#pc-text').textContent;if(t===last)break;last=t}
        seen.add(last);const px=parseFloat(getComputedStyle(document.querySelector('#pc-text')).fontSize)*S.getBoundingClientRect().width/S.offsetWidth;if(px<least)least=px;
        const r=%s;if(r.length)bad.push(last.slice(0,40)+': '+r.join())}
      window.__tvDone={total,seen:seen.size,bad,least}})();1""" % TV)
    c.wait("!!window.__tvDone", seconds=110)
    r = c.js("window.__tvDone")
    print(f"TV style cards {where}: {r['total']} shown, {r['seen']} different, smallest scripture text {r['least']:.1f}px")
    check(r["seen"] > r["total"] * .7, f"only {r['seen']} of {r['total']} cards appeared")
    check(not r["bad"], f"TV style cards that do not fit: {len(r['bad'])} {r['bad'][:4]}")
    check(r["least"] >= 18, f"TV style scripture text shrinks to {r['least']:.1f}px")


# The desktop app's side, as its pages see it. `__state` is what wallpaper_state reports.
FAKE = """(()=>{let v=%s;const calls=window.__calls=[],copy=x=>JSON.parse(JSON.stringify(x));window.__state={supported:true,on:false,lively:true,status:''};
const source=()=>!__state.on&&__state.lively, values=()=>source()?v:window.__own||v;
const handlers=window.__handlers={};window.__TAURI__={event:{listen:(n,f)=>{handlers[n]=f;return Promise.resolve()}},core:{invoke:(n,a)=>{
if(n!=='wallpaper_state')calls.push([n,a]);
if(n==='take_wallpaper_request'){const yes=!!window.__tray;window.__tray=false;return Promise.resolve(yes)}
if(n==='wallpaper_values')return window.__badRead?Promise.reject('read failed'):Promise.resolve({...copy(values()),lively:source()});
if(n==='wallpaper_state')return Promise.resolve(copy(__state));if(window.__refuse)return Promise.reject('no');
if(n==='set_wallpaper_value'){
  const apply=()=>{if(a.lively!==source())return Promise.reject('source changed');values()[a.name]=a.value};
  if(window.__delay)return new Promise((resolve,reject)=>{window.__finish=ok=>ok?resolve(apply()):reject('no')});return Promise.resolve(apply())}
if(n==='show_wallpaper'){__state.on=a.on;__state.status=a.on?'starting':'';return Promise.resolve(copy(__state))}return Promise.resolve(null)}}}})()"""
LANGS = ["ar", "en", "fr", "tr", "ur", "id", "bn", "ms", "ru", "de", "zh", "es", "fa", "hi", "sw"]


def desktop_ready(c):
    c.wait("!!document.querySelector('#dt-tray-btn') && !!window.__ISLAMIC_APP__.v53.ready()", seconds=20)
    c.js("__ISLAMIC_APP__.setCity('cairo');1")
    c.wait("!__ISLAMIC_APP__.v54.topModal() || !!document.querySelector('[data-action=wizSkip]')", seconds=5)
    c.js("if(__ISLAMIC_APP__.v54.topModal()) document.querySelector('[data-action=wizSkip]').click();1")
    c.wait("!__ISLAMIC_APP__.v54.topModal()", seconds=5)


def window(c, origin):
    """Main desktop page only. A fake native bridge persists choices in the same order as Lively."""
    check(not (DIST / "desktop/wallpaper-settings.html").exists(), "desktop still builds a settings window")
    rust = (ROOT / "desktop-app/src-tauri/src/wallpaper.rs").read_text(encoding="utf-8")
    check("WebviewWindowBuilder" not in rust and "create_window(" not in rust, "wallpaper settings still create a webview")
    check('window.label() == "main"' in rust and 'emit_to("main", "desktop:wallpaper-settings"' in rust, "settings should use main only")
    # Theme 0 (Damascus Teal) is not the default, so Reset must send theme=1 (Royal Navy).
    now = dict(style=1, icons=2, panels=True, sky=0, show=1, every=3, theme=0, language=0, city="london", nightDim=False)

    def size(w, h):
        c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, mobile=False, deviceScaleFactor=1, screenWidth=1280, screenHeight=800)

    def press(q):
        c.js(f"document.querySelector({json.dumps('#wp-options ' + q)}).click();1")
        time.sleep(.06)

    def key(name, code, shift=False):
        for event in ("keyDown", "keyUp"):
            c.call("Input.dispatchKeyEvent", type=event, key=name, code=name, windowsVirtualKeyCode=code, modifiers=8 if shift else 0)

    def opened():
        c.wait('!!document.querySelector("#wp-options[open] footer")', seconds=10)
        check(c.js("document.querySelectorAll('dialog#wp-options[open]').length===1 && !window.WallpaperSky && !document.querySelector('#wp,iframe[src*=wallpaper]')"),
              "wallpaper runtime or duplicate dialog in desktop app")

    def closed(target="dt-wall-btn"):
        c.wait("!document.querySelector('#wp-options[open]')", seconds=5)
        check(c.js("document.activeElement.id") == target, f"focus did not return to {target}")
        check(c.js("__ISLAMIC_APP__.v54.focused().id") == target, f"app focus did not return to {target}")

    size(1000, 750)
    c.call("Page.addScriptToEvaluateOnNewDocument", source=FAKE % json.dumps(now))
    c.call("Page.navigate", url=origin + "/index.html?desktop=1&lang=ar")
    desktop_ready(c)
    c.wait("!!document.querySelector('#dt-wall-btn')", seconds=10)
    c.js("window.__start=__ISLAMIC_APP__.getState();window.__store=localStorage.getItem('itv-wallpaper');1")
    start = "document.querySelector('#dt-wall-btn').click();1"
    c.js(start)
    opened()
    check(c.js("document.activeElement.dataset.v") == "classic", "open should focus the current style")
    check(c.js("!!document.querySelector('#wp-options [data-close][aria-keyshortcuts=Escape]')"), "no Escape hint")
    check(c.js("!__calls.some(x=>/^(open|close)_wallpaper_settings$/.test(x[0]))"), "native settings window invoked")
    pressed = lambda: c.js("[...document.querySelectorAll('#wp-options [aria-pressed=true]')].map(b=>b.dataset.n+'='+b.dataset.v)")  # noqa: E731
    check(pressed() == ["style=classic", "theme=damascus-teal", "icons=right", "show=quran", "every=900"], f"window does not show the wallpaper's values: {pressed()}")
    c.js("__calls.length=0;1")
    sent = lambda: c.js("__calls.filter(x=>x[0]==='set_wallpaper_value').map(x=>x[1].name+'='+x[1].value)")  # noqa: E731
    for q in ("[data-v=sky]", "[data-v=night]", '[data-n=icons][data-v=none]', "[data-n=nightDim]", "[data-v=hadith]", '[data-v="45"]', "[data-go=language]", "[data-v=en]", "[data-go=city]", '[data-go="city:Egypt"]', "[data-v=cairo]"):
        press(q)
    check(sent() == ["style=0", "sky=1", "icons=3", "nightDim=true", "show=2", "every=0", "language=1", "city=cairo"], f"window sends {sent()}")
    check(c.js("JSON.stringify(__start)===JSON.stringify(__ISLAMIC_APP__.getState()) && __store===localStorage.getItem('itv-wallpaper')"),
          "wallpaper language, style or city changed the app or wrote host storage")
    check(c.js("__calls.filter(x=>x[0]==='set_wallpaper_value').every(x=>x[1].lively===true)"), "wrong destination for Lively")
    c.js("__calls.length=0;1")
    press("[data-reset]")
    check(sorted(sent()) == sorted(["icons=0", "sky=0", "show=0", "every=1", "theme=1", "nightDim=false"]), f"reset sends {sent()}")
    # At narrow sizes scroll vertically. Keep horizontal fit, colour dots and text checks.
    inline = SHEET.replace("#wp .wp-sheet", "#wp-options").replace(f"innerHeight-{TASKBAR}", "innerHeight+1").replace(
        "x.bottom>b.bottom+1", "x.bottom>b.top+e.scrollHeight+2").replace("if(e.hidden)", "if(!e.open)")
    for style in ("classic", "sky"):
        press(f"[data-v={style}]")
        for lang in range(15):
            c.js(f"__ISLAMIC_APP__.setLang('{LANGS[lang]}');1")
            time.sleep(.08)
            for w, h in ((1000, 750), (640, 480), (1280, 720), (960, 600), (390, 844)):
                size(w, h)
                time.sleep(.03)
                bad = c.js(inline)
                check(not bad, f"window {style} {w}x{h} language {lang}: {bad}")

    for theme in ("royal-navy", "andalus-sand", "madinah-emerald", "makkah-kiswah", "damascus-teal"):
        c.js(f"__ISLAMIC_APP__.setTheme('{theme}');1")
        c.wait(f"document.documentElement.dataset.theme==='{theme}'", seconds=4)
        check(c.js("""getComputedStyle(document.querySelector('#wp-options')).getPropertyValue('--sheet').trim()===
          getComputedStyle(document.documentElement).getPropertyValue('--navy-950').trim()"""), f"panel does not use app theme {theme}")
    # The on/off switch: tells who shows the wallpaper now, and that Lively can be closed once the app does it.
    c.js("__ISLAMIC_APP__.setLang('ar');1")
    size(1000, 750)
    time.sleep(.3)
    line = lambda: c.js("(()=>{const b=document.querySelector('#wp-options [data-n=live]');return [b.getAttribute('aria-checked'),b.querySelector('small').textContent]})()")  # noqa: E731
    before = line()
    check(before[0] == "false" and "Lively" in before[1], f"switch before: {before}")
    c.js("__calls.length=0;window.__own=%s;1" % json.dumps(dict(now, style=0, city="cairo")))
    press("[data-n=live]")
    time.sleep(.3)
    after = line()
    check(after[0] == "true" and "Lively" in after[1] and after[1] != before[1], f"switch after: {after}")
    check(c.js("__calls.map(x=>x[0]+(x[1]?x[1].on:''))") == ["show_wallpapertrue", "wallpaper_values"], f"switch calls {c.js('__calls')}")
    check("style=sky" in pressed(), "the panel kept the other wallpaper's values")
    check(c.js("document.activeElement.dataset.n==='live'"), "switch lost focus after changing the source")
    notes, messages = {}, {}
    for lang, code in enumerate(LANGS):
        c.js(f"__ISLAMIC_APP__.setLang('{LANGS[lang]}');1")
        time.sleep(.2)
        messages[code] = c.js("[0,1,2,3].map(WallpaperStatus)")
        check(all(text and "?" not in text for text in messages[code]), f"bad wallpaper status in {code}")
        check(c.js("document.querySelector('#wp-options h2').textContent===IslamicI18n.t('dtWallpaper')"), f"heading in {code}")
        notes[code] = c.js("""[[false,false,''],[false,true,''],[true,true,'shown'],[true,true,'saver'],[true,false,'failed'],[true,false,'shown']].map(s=>{
          const t=WallpaperLive({on:s[0],lively:s[1],status:s[2]});return t.label+'|'+t.note})""")
        for state in ("{on:false,lively:true,status:''}", "{on:true,lively:true,status:'shown'}", "{on:true,lively:false,status:'failed'}"):
            c.js(f"Object.assign(__state,{state});window.__n=document.querySelector('#wp-options [data-n=live] small').textContent;1")
            c.wait(f"document.querySelector('#wp-options [data-n=live] small').textContent===WallpaperLive(__state).note", seconds=15) if lang < 2 else None
        if lang < 2:
            for w, h in ((1000, 750), (640, 480)):
                size(w, h)
                time.sleep(.1)
                bad = c.js(inline)
                check(not bad, f"switch {w}x{h} {code}: {bad}")
            size(1000, 750)
    check(len({n[0] for n in messages.values()}) == 15, "missing status translations")
    check(all(len(set(n)) == 5 and n[0] == n[5] for n in notes.values()), "switch texts repeat or are missing")
    check(len({n[0] for n in notes.values()}) == 15, "the switch is not translated everywhere")

    def until(test, seconds=15):
        try:
            c.wait(test, seconds=seconds)
            return True
        except TimeoutError:
            return False

    # The window reads the state every 4 seconds: press only once it shows the wallpaper as on, with nothing reported yet.
    said, switched = "document.querySelectorAll('#wp-options footer p.wp-error:not(:empty)').length", "document.querySelector('#wp-options [data-n=live]').getAttribute('aria-checked')==='true'"
    c.js("Object.assign(__state,{on:true,lively:false,status:'shown'});__ISLAMIC_APP__.setLang('ar');1")
    check(until(f"{switched}&&document.querySelector('#wp-options [data-n=live] small').textContent===WallpaperLive(__state).note"), "the window does not follow the wallpaper's state")
    check(not c.js("!!document.querySelector('#wp-options p.wp-error')"), "false error reported before refusal")
    c.js("window.__refuse=true;1")
    press("[data-n=live]")
    check(until(f"{said}>0&&{switched}"), "a refused switch is not reported")
    size(1000, 750)
    # A choice that is accepted clears the report, so the next one can only come from the refused change.
    c.js("window.__refuse=false;1")
    press("[data-v=night]")
    check(until(f"{said}===0"), "an accepted change leaves the old report")
    c.js("window.__refuse=true;1")
    press("[data-v=classic]")
    check(until(f"{said}>0"), "a refused change is not reported")
    check("style=sky" in pressed(), "failed choice still appears saved")
    c.js("window.__refuse=false;__calls.length=0;1")
    press(".wp-done")
    closed()
    check(c.js("document.body.classList.contains('mode-desktop') && !__calls.length"), "closing touched the native window")
    c.js(start)
    opened()
    check("style=sky" in pressed(), "reopened panel lost its choices")
    # Modal keyboard handling and nested Back, including the real history entry.
    c.js("document.querySelector('#wp-options .wp-done').focus()")
    key("Tab", 9)
    check(c.js("document.activeElement.hasAttribute('data-close')"), "Tab escapes dialog")
    key("Tab", 9, True)
    check(c.js("document.activeElement.classList.contains('wp-done')"), "Shift+Tab escapes dialog")
    press("[data-go=city]")
    check(c.js("!!document.querySelector('#wp-options [data-go][aria-keyshortcuts=Escape]')"), "no Back keyboard hint")
    press('[data-go="city:Egypt"]')
    key("Escape", 27)
    check(c.js("document.activeElement.dataset.go") == "city:Egypt", "Escape loses country focus")
    c.js("history.back();1")
    c.wait("document.activeElement.dataset.go==='city'", seconds=4)
    key("Escape", 27)
    closed()
    c.js(start)
    opened()
    c.js("document.querySelector('#wp-options [data-v=sky]').focus()")
    key("ArrowLeft", 37)
    check(c.js("document.activeElement.dataset.v") == "classic", "RTL arrow navigation")
    key("Enter", 13)
    check("style=classic" in pressed(), "Enter did not activate the style")
    press("header [data-close]")
    closed()

    # Consecutive changes must reach the host in order, and Done waits for the final acknowledgment.
    c.js(start)
    opened()
    c.js("window.__delay=true;__calls.length=0;1")
    press("[data-v=sky]")
    press("[data-v=classic]")
    press(".wp-done")
    check(c.js("document.querySelector('#wp-options footer p').textContent===WallpaperStatus(2)"), "no saving status while waiting")
    check(sent() == ["style=0"] and c.js("!!document.querySelector('#wp-options[open]')"), "save order or premature close")
    c.js("__finish(true);1")
    c.wait("__calls.filter(x=>x[0]==='set_wallpaper_value').length===2", seconds=3)
    check(sent() == ["style=0", "style=1"], "latest choice never saved")
    c.js("window.__delay=false;__finish(false);1")
    c.wait(said + ">0", seconds=3)
    check("style=sky" in pressed(), "failed queued edit lost the previous successful choice")
    press("[data-v=classic]")
    check(c.js("document.querySelector('#wp-options footer p').textContent===WallpaperStatus(3)"), "missing confirmation after retry")
    press(".wp-done")
    closed()

    # Escape must not drop pending writes, and a prompt reopen must wait for them.
    c.js(start)
    opened()
    c.js("window.__delay=true;__calls.length=0;1")
    press("[data-v=sky]")
    key("Escape", 27)
    closed()
    c.js(start)
    check(not c.js("__calls.some(x=>x[0]==='wallpaper_values')"), "reread before pending save completed")
    c.js("window.__delay=false;__finish(true);1")
    opened()
    check("style=sky" in pressed(), "stale choice on prompt reopen")
    press("[data-v=classic]")
    press(".wp-done")
    closed()

    # The tray opens the same panel and never duplicates it.
    c.js("window.__tray=true;__handlers['desktop:wallpaper-settings']();1")
    opened()
    check("style=classic" in pressed(), "retry not saved")
    c.js("window.__tray=true;__handlers['desktop:wallpaper-settings']();1")
    opened()
    key("BrowserBack", 166)
    closed()
    c.js("window.__badRead=true;" + start)
    c.wait("!!document.querySelector('#wp-options[open] > .wp-done')", seconds=4)
    check(not c.js("!!document.querySelector('#wp-options [data-n]')"), "read failure exposes defaults")
    c.js("window.__badRead=false;1")
    press(".wp-done")
    opened()
    press(".wp-done")
    closed()
    c.js("document.querySelector('[data-action=settings]').click();1")
    c.wait("!!document.querySelector('#set-wall-options')", seconds=4)
    c.js("document.querySelector('#set-wall-options').click();1")
    opened()
    c.js("__ISLAMIC_BACK__();1")
    closed("set-wall-options")
    check(c.js("__ISLAMIC_APP__.v54.topModal().id") == "settings-modal", "Back dismissed underlying Settings")

    # The tray can be clicked before the page has a listener. Exactly one startup request should be consumed.
    c.call("Page.addScriptToEvaluateOnNewDocument", source="window.__tray=true;")
    c.call("Page.navigate", url=origin + "/index.html?desktop=1&pending=1")
    opened()
    check(c.js("!__tray && __calls.filter(x=>x[0]==='wallpaper_values').length===1"), "lost or repeated startup request")
    key("Escape", 27)
    check(not c.js("!!document.querySelector('#wp-options[open]')"), "startup dialog cannot be dismissed")
    c.js(start)
    opened()
    for event in ("mousePressed", "mouseReleased"):
        c.call("Input.dispatchMouseEvent", type=event, x=2, y=2, button="left", clickCount=1)
    closed()


def same_times(c, origin):
    """The app and its wallpaper show the same times: "automatic" is the app's own city and calculation, not the time zone's."""
    cases = [dict(cityId="mansoura"), dict(cityId="mansoura", adjust=[2, 0, -3, 4, 1, 5], hijriAdjust=1, clock24=True),
             dict(cityId="london", method="MUSLIM_WORLD_LEAGUE", madhab="HANAFI", tzAdjustHr=1), dict(cityId="cairo", customLoc=dict(lat=31.04, lng=31.38, name="بيتنا")),
             dict(cityId="cairo", customLoc=None, method="", madhab="", adjust=[0] * 6, hijriAdjust=0, tzAdjustHr=0, clock24=False)]
    rows = "[...document.querySelectorAll('#prayer-list .pr-row')].map(r=>r.textContent.replace(/\\s+/g,' ').trim()).join('|')+'|'+document.querySelector('#hijri-date').textContent"
    told, seen = [], []
    c.js("__ISLAMIC_APP__.setLang('ar');1")
    time.sleep(.6)
    for case in cases:  # follow() on the app's own page changes and saves its settings, as Settings does
        c.js(f"__calls.length=0;__ISLAMIC_APP__.wallpaper.follow({json.dumps(case)});1")
        c.wait("__calls.some(x=>x[0]==='wallpaper_home')", seconds=5)
        time.sleep(.4)
        told.append(c.js("__calls.filter(x=>x[0]==='wallpaper_home').pop()[1].times"))
        seen.append(c.js(rows))
    check(len(set(seen)) == len(cases), f"the cases do not differ: {seen}")
    c.js("__calls.length=0;dispatchEvent(new Event('focus'));dispatchEvent(new Event('blur'));1")
    check(not c.js("__calls.filter(x=>x[0]==='wallpaper_home').length"), "unchanged times are sent again")
    base = dict(style=0, icons=0, panels=True, sky=0, show=0, every=1, theme=0, language=0, city="auto", nightDim=False)
    c.call("Page.navigate", url=origin + "/wallpaper-live.html?same=1")
    c.wait("!!(window.ItvWallpaper&&window.WallpaperSky&&window.__ISLAMIC_APP__)", seconds=20)

    def wallpaper(**now):
        c.js(f"ItvWallpaper({json.dumps(dict(base, **now))});1")
        time.sleep(.6)
        return c.js(rows)

    for case, home, want in zip(cases, told, seen):
        got = wallpaper(home=home)
        check(got == want, f"wallpaper and app differ for {case}: {got} / {want}")
        if case["cityId"] == "mansoura":
            check(wallpaper(home=home, city="mansoura") == want, "the app's own city, chosen by name, differs from the app")
            strip = c.js("document.querySelector('#wp .wp-strip').textContent.replace(/\\s+/g,'')")
            hours = c.js("[...document.querySelectorAll('#prayer-list .pr-row .pr-hm')].map(x=>x.textContent.replace(/\\s+/g,''))")
            check(hours and all(h in strip for h in hours), f"the strip shows other times: {strip} / {hours}")
    plain = wallpaper(home=None, city="london")
    check(wallpaper(home=dict(told[1], clock24=False, hijriAdjust=0), city="london") == plain, "another city takes the app's corrections along")
    check(wallpaper(home=told[0], language=1) != seen[0] and not re.search("[٠-٩]", c.js("document.querySelector('#prayer-list').textContent")), "an English wallpaper shows Arabic digits")
    check(wallpaper(home=told[0], language=0) == seen[0], "back to Arabic")


def live(c, origin):
    """The page behind the desktop icons, and the button and the switch in the app itself."""
    rust = (ROOT / "desktop-app/src-tauri/src/wallpaper.rs").read_text(encoding="utf-8")
    counts = {n: int(k) for names, k in re.findall(r'^\s+((?:"\w+"(?: \| )?)+) => (\d+),', rust, re.M) for n in re.findall(r"\w+", names)}
    listed = re.findall(r'"(\w+)"', re.search(r"const LANGUAGES[^=]+= \[(.*?)\]", rust, re.S)[1])
    lively = json.loads((DIST / "wallpaper" / "LivelyProperties.json").read_text(encoding="utf-8"))
    check({n: len(p["items"]) for n, p in lively.items() if "items" in p} == dict(counts, language=len(listed)), f"desktop app and wallpaper disagree on the choices: {counts}")
    check(listed == LANGS + ["auto"], "language order differs")

    c.call("Emulation.setDeviceMetricsOverride", width=1280, height=800, mobile=False, deviceScaleFactor=1, screenWidth=1280, screenHeight=800)
    c.call("Page.addScriptToEvaluateOnNewDocument", source=FAKE % "{}" + ";Object.defineProperty(Screen.prototype,'availHeight',{get(){return screen.height-(window.__bar||%d)}})" % TASKBAR)
    c.call("Page.navigate", url=origin + "/wallpaper-live.html")
    c.wait("!!(window.ItvWallpaper&&window.WallpaperSky)", seconds=20)
    time.sleep(1.5)
    check("backdrop_drawn" not in c.js("__calls.map(x=>x[0])"), "shown before it has its settings")
    first = dict(style=0, icons=0, panels=True, sky=0, show=0, every=1, theme=0, language=0, city="cairo", nightDim=False)
    c.js(f"ItvWallpaper({json.dumps(first)});1")
    c.wait("__calls.some(x=>x[0]==='backdrop_drawn')", seconds=15)
    check(c.js("(()=>{const k=document.querySelector('#wp .wp-card');return +getComputedStyle(k).opacity>.99&&document.querySelector('#wp .wp-text').textContent.length>5})()"), "shown before its first card")
    check(not (bad := c.js(MEASURE)), f"live page: {bad}")
    c.js("__calls.length=0;document.dispatchEvent(new MouseEvent('mousemove',{clientX:640,clientY:300}));1")
    check(c.js("getComputedStyle(document.querySelector('#wp .wp-ctl')).display") == "none", "controls on the live wallpaper")
    c.js("window.__bar=96;dispatchEvent(new Event('resize'));1")
    check(c.js("getComputedStyle(document.querySelector('#wp')).getPropertyValue('--task').trim()") == "96px", "a taller taskbar is ignored")
    c.js("window.__bar=0;dispatchEvent(new Event('resize'));1")
    c.js(f"ItvWallpaper({json.dumps(dict(first, style=1, theme=1, language=1, city='london', icons=2))});1")
    time.sleep(.8)
    got = c.js("(()=>{const a=__ISLAMIC_APP__.getState();return [document.documentElement.classList.contains('wp-tv-on'),a.theme,a.lang,a.cityId,document.querySelector('#wp').dataset.icons]})()")
    check(got == [True, "royal-navy", "en", "london", "right"], f"live changes: {got}")
    check(not (bad := c.js(TV)), f"live page, TV style: {bad}")

    c.call("Page.navigate", url=origin + "/index.html?desktop=1")
    c.wait("!!document.querySelector('#dt-wall-btn')", seconds=20)
    c.wait("__calls.some(x=>x[0]==='wallpaper_home')", seconds=5)
    home = c.js("__calls.filter(x=>x[0]==='wallpaper_home')[0][1].times")
    check(home["lang"] in LANGS and home["cityId"], f"home {home}")
    same_times(c, origin)
    c.call("Page.navigate", url=origin + "/index.html?desktop=1&again=1")
    c.wait("!!document.querySelector('#dt-wall-btn')", seconds=20)
    desktop_ready(c)
    c.js("document.querySelector('#dt-wall-btn').click();1")
    c.wait("!!document.querySelector('#wp-options[open] footer')", seconds=5)
    c.js("document.querySelector('#wp-options .wp-done').click();1")
    check(not c.js("!!document.querySelector('#wp-options[open]')"), "Done did not close inline settings")
    # Settings draws #set-desktop itself, as often as it likes; the switch has to come back each time.
    settings = "document.querySelector('[data-action=settings]').click();1"
    c.js(settings)
    c.wait("!!document.querySelector('#set-desktop #set-live-wallpaper')", seconds=5)
    c.js("(()=>{const o=document.querySelector('#set-desktop'),n=o.cloneNode(true);n.querySelector('#set-live-wallpaper').remove();o.replaceWith(n)})();1")
    time.sleep(.2)
    check(c.js("document.querySelectorAll('#set-live-wallpaper').length") == 1, "the switch is gone after Settings redraws")
    look = "(()=>{const b=document.querySelector('#set-live-wallpaper');return [b.getAttribute('aria-checked'),b.textContent,b.disabled,b.nextElementSibling.dataset.action]})()"
    off = c.js(look)
    c.js("__calls.length=0;document.querySelector('#set-live-wallpaper').click();1")
    time.sleep(.3)
    on = c.js(look)
    check(off[0] == "false" and on[0] == "true" and off[1] != on[1] and not on[2] and on[3] == "dtKeyboardHelp", f"Settings switch {off} {on}")
    check(c.js("__calls.filter(x=>x[0]==='show_wallpaper').map(x=>x[1].on)") == [True], "Settings switch call")
    c.call("Page.addScriptToEvaluateOnNewDocument", source="window.__state.supported=false")
    c.call("Page.navigate", url=origin + "/index.html?desktop=1&other=1")
    desktop_ready(c)
    time.sleep(.3)
    c.js(settings)
    c.wait("!!document.querySelector('#set-desktop')", seconds=5)
    time.sleep(.3)
    check(not c.js("!!document.querySelector('#dt-wall-btn,#set-live-wallpaper,#set-wall-options,#wp-options')"), "shown where the app has no live wallpaper")


def finish(c):
    errors = [str(e.get("text"))[:200] for e in c.events if e["kind"] in ("console", "exception")]
    check(not errors, f"page errors: {errors[:3]}")
    print("PASS live wallpaper" if not failures else f"{len(failures)} failure(s)")
    return bool(failures)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    part = sys.argv[sys.argv.index("--part") + 1] if "--part" in sys.argv else "all"
    built = DIST / "wallpaper"
    for rel, src in (("js/wallpaper-sky.js", "wallpaper-sky.js"), ("css/wallpaper-sky.css", "wallpaper-sky.css")):
        check((built / rel).read_bytes() == (ROOT / "tools" / "wallpaper" / src).read_bytes(), f"{rel} is stale, rebuild")
    if part in ("all", "window"):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, serve_dir(DIST / "desktop") as origin, \
                qm.browser(chrome_path(), Path(tmp), offline=True) as c:
            c.reset()
            window(c, origin)
            if part == "window" or failures:
                return finish(c)
    if part in ("all", "live"):
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, serve_dir(DIST / "desktop") as origin, \
                qm.browser(chrome_path(), Path(tmp), offline=True) as c:
            c.reset()
            live(c, origin)
            if part == "live" or failures:
                return finish(c)
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, serve_dir(built) as origin, \
            qm.browser(chrome_path(), Path(tmp), offline=True) as c:
        def size(w, h):
            c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, mobile=False, deviceScaleFactor=1, screenWidth=w, screenHeight=h)

        def put(name, value):
            c.js(f"livelyPropertyListener({json.dumps(name)},{json.dumps(value)});1")

        c.reset()
        size(1280, 800)
        c.call("Page.addScriptToEvaluateOnNewDocument", source=SETUP % ("2026-12-28T19:30:00Z", TASKBAR))
        c.call("Page.navigate", url=origin + "/index.html")
        c.wait('!!(window.WallpaperSky && document.querySelector("#wp .wp-strip li"))', seconds=20)
        for name, value in (("language", 0), ("city", "cairo"), ("nightDim", False)):
            put(name, value)
        time.sleep(1)
        want = lambda name: part in ("all", name)  # noqa: E731
        for w, h in SIZES if want("layout") else ():
            for icons in range(4):
                size(w, h)
                put("icons", icons)
                time.sleep(.12)
                check(not (bad := c.js(MEASURE)), f"{w}x{h} icons={icons}: {bad}")
        put("icons", 0)
        size(1366, 768)
        for lang in range(15) if want("layout") else ():
            put("language", lang)
            time.sleep(.3)
            check(not (bad := c.js(MEASURE)), f"language {lang}: {bad}")
        for w, h in ((1080, 1920), (1024, 768)) if want("layout") else ():
            size(w, h)
            for lang in range(15):
                put("language", lang)
                time.sleep(.2)
                check(not (bad := c.js(MEASURE)), f"{w}x{h} language {lang}: {bad}")
        put("language", 0)
        size(1366, 768)

        if want("tv"):
            put("style", 1)
            for w, h in SIZES:
                for icons in range(4):
                    size(w, h)
                    put("icons", icons)
                    time.sleep(.2)
                    check(not (bad := c.js(TV)), f"TV style {w}x{h} icons={icons}: {bad}")
            put("icons", 0)
            for w, h in ((1280, 800), (1080, 1920)):
                size(w, h)
                for lang in range(15):
                    put("language", lang)
                    time.sleep(.3)
                    check(not (bad := c.js(TV)), f"TV style {w}x{h} language {lang}: {bad}")
            put("language", 0)
            size(1280, 800)
            for theme in range(5):
                put("theme", theme)
                time.sleep(.3)
                check(not (bad := c.js(TV)), f"TV style theme {theme}: {bad}")
            put("theme", 0)
            put("style", 0)
        time.sleep(.5)

        if want("cards"):
            all_cards(c)
        if want("tvcards"):
            put("style", 1)
            for w, h in ((1280, 800), (1080, 1920)) if part == "all" else ((1080, 1920),) if "--tall" in sys.argv else ((1280, 800),):
                size(w, h)
                time.sleep(.5)
                c.js("window.__tvDone=0;1")
                tv_cards(c, f"{w}x{h}")
            put("style", 0)
        if not want("settings"):
            return finish(c)

        # Settings and controls
        for value, ayah in ((1, True), (2, False)):
            put("show", value)
            time.sleep(.6)
            for _ in range(4):
                c.js("document.querySelector('#wp [data-k=fwd]').click();1")
                time.sleep(.25)
                check(c.js("!document.querySelector('#wp .wp-text').classList.contains('is-hadith')") is ayah, f"show={value} mixes kinds")
        put("show", 0)
        x, y = c.js("(()=>{const b=document.querySelector('#wp .wp-main').getBoundingClientRect();return [b.left+b.width/2,b.top+40]})()")
        check(c.js("getComputedStyle(document.querySelector('#wp .wp-ctl')).pointerEvents") == "none", "controls visible while idle")
        c.call("Input.dispatchMouseEvent", type="mouseMoved", x=x, y=y)
        check(c.js("getComputedStyle(document.querySelector('#wp .wp-ctl')).pointerEvents") == "auto", "controls do not appear on mouse move")
        hold = c.js("""(()=>{const a=__ISLAMIC_APP__.wallpaper,original=a.hold,calls=[],b=document.querySelector('#wp [data-k=hold]'),before=b.title;
          a.hold=on=>{calls.push(on);original(on)};b.click();const paused=b.title;b.click();a.hold=original;
          return [calls,before!==paused,b.title===before]})()""")
        check(hold == [[True, False], True, True], f"standalone wallpaper hold and resume: {hold}")
        put("nightDim", True)
        check(c.js("document.querySelector('#wp').classList.contains('is-dim')"), "night dim")
        put("nightDim", False)

        # The settings sheet: every choice works, fits in every language, and survives a reload with the host's old values.
        press = lambda q: (c.js(f"document.querySelector({json.dumps('#wp ' + q)}).click();1"), time.sleep(.25))  # noqa: E731
        press(".wp-gear")
        for style in ("classic", "sky"):
            press(f'[data-n=style][data-v={style}]')
            for lang in range(15):
                put("language", lang)
                time.sleep(.2)
                for w, h in ((1280, 800), (1366, 768), (1080, 1920)):
                    size(w, h)
                    time.sleep(.1)
                    check(not (bad := c.js(SHEET)), f"settings {style} {w}x{h} language {lang}: {bad}")
        put("language", 0)
        for w, h in SIZES + [(1024, 768), (768, 1024)]:
            size(w, h)
            for icons in range(4):
                put("icons", icons)
                time.sleep(.1)
                check(not (bad := c.js(SHEET)), f"settings {w}x{h} icons={icons}: {bad}")
        put("icons", 0)
        size(1280, 800)
        for key, code in (("Tab", 9), ("Escape", 27)):
            c.call("Input.dispatchKeyEvent", type="keyDown", key=key, code=key, windowsVirtualKeyCode=code)
            check(c.js("document.querySelector('#wp .wp-sheet').contains(document.activeElement)") is (key == "Tab"), f"{key} in the settings")
        check(c.js("document.querySelector('#wp .wp-sheet').hidden"), "Escape does not close the settings")
        press(".wp-gear")
        time.sleep(.3)
        press('[data-go=city]')
        check(not (bad := c.js(SHEET)), f"countries: {bad}")
        press('[data-page="1"]')
        check(not (bad := c.js(SHEET)), f"countries, page 2: {bad}")
        press('[data-page="-1"]')
        press('[data-go="city:United Kingdom"]')
        check(not (bad := c.js(SHEET)), f"cities: {bad}")
        press('[data-v=london]')
        for q in ('[data-n=style][data-v=classic]', '[data-v=royal-navy]', '[data-v=right]', '[data-n=panels][data-v="0"]', '[data-v=quran]', '[data-v="900"]', '[data-n=nightDim][data-v="1"]'):
            press(q)
        state = """(()=>{const a=__ISLAMIC_APP__.getState(),q=s=>document.querySelector(s);return [document.documentElement.classList.contains('wp-tv-on'),a.theme,a.cityId,a.lang,document.querySelectorAll('#wp .wp-side').length,
          (q('#wp .wp-side')||{dataset:{}}).dataset.side,q('#wp').classList.contains('is-plain'),q('#wp').classList.contains('is-dim'),q('#wp [data-k=kind]').textContent]})()"""
        chosen = [True, "royal-navy", "london", "ar", 1, "right", True, True, "القرآن"]
        check(c.js(state) == chosen, f"choices not applied: {c.js(state)}")
        c.call("Page.reload")
        time.sleep(.3)
        c.wait('!!(window.WallpaperSky && document.querySelector("#wp"))', seconds=20)
        for name, value in (("style", 0), ("icons", 0), ("panels", True), ("show", 0), ("nightDim", False), ("theme", 0), ("language", 0), ("city", "cairo")):
            put(name, value)
        time.sleep(.8)
        check(c.js(state) == chosen, f"choices lost after a restart: {c.js(state)}")
        put("theme", 2)
        time.sleep(.3)
        check(c.js("__ISLAMIC_APP__.getState().theme") == "madinah-emerald", "a new choice in the host's own panel is ignored")
        press(".wp-gear")
        c.call("Input.dispatchMouseEvent", type="mousePressed", x=20, y=400, button="left", clickCount=1)
        check(c.js("document.querySelector('#wp .wp-sheet').hidden"), "a click outside does not close the settings")
        for name, value in (("style", 1), ("style", 0), ("icons", 1), ("icons", 0), ("show", 1), ("show", 0), ("nightDim", True), ("nightDim", False)):
            put(name, value)
        time.sleep(.4)
        check(c.js("document.documentElement.classList.contains('wp-sky-on')") and not (bad := c.js(MEASURE)), "back to Live Sky")

        # The Ramadan countdown is the same at noon, after Maghrib and late in the evening, and drops by one a day.
        days = c.js("""(()=>{const D=Date,at=t=>{class X extends D{constructor(...a){if(a.length)super(...a);else super(t)}static now(){return t}}window.Date=X;
          const r=__ISLAMIC_APP__.wallpaper.ramadan();window.Date=D;return r&&r.days};
          return ['2026-12-23T10:00Z','2026-12-23T15:04Z','2026-12-23T20:30Z','2026-12-24T10:00Z','2027-02-07T10:00Z'].map(x=>at(D.parse(x)))})()""")
        check(days[0] == days[1] == days[2] == days[3] + 1 and days[4] == days[0] - 46, f"Ramadan countdown {days}")

        # The Khatmah line under the arch takes a new language's digits at once, not at its next 20-second refresh.
        pace = "document.querySelector('#rs-pace').hidden?'':document.querySelector('#rs-pace').textContent"
        put("style", 1)
        c.js("__ISLAMIC_APP__.phone.act('ramadanPreview');1")
        for lang, right, wrong in ((1, "[0-9]", "[٠-٩۰-۹]"), (0, "[٠-٩]", "[0-9۰-۹]"), (12, "[۰-۹]", "[0-9٠-٩]"), (1, "[0-9]", "[٠-٩۰-۹]"), (0, "[٠-٩]", "[0-9۰-۹]")):
            put("language", lang)
            time.sleep(.8)
            line = c.js(pace)
            check(re.search(right, line) and not re.search(wrong, line), f"Khatmah line in {LANGS[lang]}: {line!r}")
        c.js("__ISLAMIC_APP__.phone.act('setDigits','latn');1")
        time.sleep(.5)
        check(not re.search("[٠-٩]", line := c.js(pace)) and re.search("[0-9]", line), f"Khatmah line ignores the digits setting: {line!r}")
        c.js("__ISLAMIC_APP__.phone.act('setDigits','ar');__ISLAMIC_APP__.phone.act('ramadanPreview');1")
        put("style", 0)

        # The sky really follows the prayers: night at Isha, daylight at noon, never out of order.
        night = c.js("""(()=>{const M=6e4,t=[300,410,715,880,1020,1105].map(x=>x*M),n=x=>WallpaperSky.skyAt(x*M,t)[3];return [n(120),n(300),n(420),n(720),n(1015),n(1040),n(1200)]})()""")
        check(night[0] == 1 and night[-1] == 1 and night[2] < .2 and night[3] == 0 and 0 < night[1] < 1 and night[4] < .2 < night[5] < 1, f"sky phases {night}")
        return finish(c)


if __name__ == "__main__":
    sys.exit(main())
