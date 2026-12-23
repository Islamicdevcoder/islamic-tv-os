#!/usr/bin/env python3
"""Check the built live wallpaper (dist/wallpaper): it fills every monitor shape, never sits under the taskbar, every
ayah and hadith fits, every language fits the header, and the settings and on-screen controls work.

  python tools/build_wallpaper.py && python tools/qa_wallpaper.py [--part layout|cards]
"""
import json
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import qa_full_matrix as qm  # noqa: E402
from qa_layout_parity import chrome_path  # noqa: E402
from qa_platform_smoke import serve_dir  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
TASKBAR = 48
# Shift the clock, report a taskbar, and run timers 20x faster so hundreds of cards can be measured.
SETUP = """(()=>{const R=Date,o=R.parse('%s')-R.now();class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+o)}
static now(){return R.now()+o}}window.Date=D;Object.defineProperty(Screen.prototype,'availHeight',{get(){return screen.height-%d}});
const T=window.setTimeout;window.setTimeout=(f,d,...a)=>T(f,(d||0)<=600?(d||0)/20:d,...a)})()"""
MEASURE = """(()=>{const q=s=>document.querySelector('#wp '+s).getBoundingClientRect(),r=[],wp=document.querySelector('#wp').getBoundingClientRect();
if(wp.width!==innerWidth||wp.height!==innerHeight||wp.top||wp.left)r.push('does not fill the window');
const main=document.querySelector('#wp .wp-main'),m=q('.wp-main'),c=q('.wp-card'),free=m.bottom-parseFloat(getComputedStyle(main).paddingBottom);
if(c.top<m.top-1||c.bottom>free+1||c.left<m.left-1||c.right>m.right+1)r.push('text does not fit');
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
SIZES = [(1280, 800), (1366, 768), (1920, 1080), (1440, 960), (2560, 1080), (3840, 1080), (1080, 1920)]
failures = []


def check(ok, what):
    if not ok:
        failures.append(what)
        print("FAIL", what)


def all_cards(c):
    """Every card in the library, on the smallest common laptop screen."""
    c.js("""window.__cards=(async()=>{const seen=new Set(),bad=[];let least=99,longest=0,small=0,long=0;const wait=ms=>new Promise(r=>requestAnimationFrame(()=>setTimeout(r,ms)));
      const total=parseInt(document.querySelector('#pc-count').textContent.split('/')[1].replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
      for(let i=0;i<total;i++){__ISLAMIC_APP__.wallpaper.step(1);for(let k=0;k<40;k++){await wait(200);if(document.querySelector('#wp .wp-text').textContent===document.querySelector('#pc-text').textContent&&!document.querySelector('#wp .wp-card.is-out'))break}const t=document.querySelector('#wp .wp-text').textContent;seen.add(t);
        const r=%s;if(r.length)bad.push(t.slice(0,40)+': '+r.join());
        const px=parseFloat(getComputedStyle(document.querySelector('#wp .wp-text')).fontSize);if(px<least){least=px;longest=i+1}if(px<18)small++;if(document.querySelector('#wp.is-long'))long++;}
      return window.__done={total,seen:seen.size,bad,least,longest,small,long}})();1""" % MEASURE)
    c.wait("!!window.__done", seconds=100)
    r = c.js("window.__done")
    print(f"cards: {r['total']} shown, {r['seen']} different, smallest scripture text {r['least']:.1f}px (step {r['longest']}), {r['long']} use the skyline space, {r['small']} under 18px")
    check(r["seen"] > r["total"] * .85, f"only {r['seen']} of {r['total']} cards appeared")
    check(not r["bad"], f"cards that do not fit: {r['bad'][:5]}")
    check(r["least"] >= 18, f"scripture text shrinks to {r['least']:.1f}px")


def finish(c):
    errors = [str(e.get("text"))[:200] for e in c.events if e["kind"] in ("console", "exception")]
    check(not errors, f"page errors: {errors[:3]}")
    print("PASS live wallpaper" if not failures else f"{len(failures)} failure(s)")
    return bool(failures)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    part = sys.argv[sys.argv.index("--part") + 1] if "--part" in sys.argv else "all"
    built = ROOT / "dist" / "wallpaper"
    for rel, src in (("js/wallpaper-sky.js", "wallpaper-sky.js"), ("css/wallpaper-sky.css", "wallpaper-sky.css")):
        check((built / rel).read_bytes() == (ROOT / "tools" / "wallpaper" / src).read_bytes(), f"{rel} is stale, rebuild")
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
        for w, h in SIZES if part != "cards" else ():
            for icons in range(4):
                size(w, h)
                put("icons", icons)
                time.sleep(.12)
                check(not (bad := c.js(MEASURE)), f"{w}x{h} icons={icons}: {bad}")
        put("icons", 0)
        size(1366, 768)
        for lang in range(15) if part != "cards" else ():
            put("language", lang)
            time.sleep(.3)
            check(not (bad := c.js(MEASURE)), f"language {lang}: {bad}")
        put("language", 0)
        time.sleep(.5)

        if part != "layout":
            all_cards(c)
        if part == "cards":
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
        put("nightDim", True)
        check(c.js("document.querySelector('#wp').classList.contains('is-dim')"), "night dim")
        put("nightDim", False)
        put("style", 1)
        time.sleep(.4)
        for w, h in SIZES[:2] + SIZES[3:4]:
            size(w, h)
            time.sleep(.2)
            bad = c.js("""(()=>{const s=document.querySelector('#stage').getBoundingClientRect(),r=[];if(getComputedStyle(document.querySelector('#stage')).visibility==='hidden')r.push('hidden');
              if(Math.abs(s.height-innerHeight)>1.5||Math.abs(s.top)>1)r.push('bands above and below');
              const f=document.querySelector('#mihrab-frame').getBoundingClientRect();const l=document.querySelector('.pr-row.is-third').getBoundingClientRect();
              if(l.bottom>f.bottom-4)r.push('last row on the frame');return r})()""")
            check(not bad, f"classic {w}x{h}: {bad}")
        put("style", 0)
        time.sleep(.3)
        check(not c.js("document.querySelector('#wp').hidden"), "back to Live Sky")

        # The Ramadan countdown is the same at noon, after Maghrib and late in the evening, and drops by one a day.
        days = c.js("""(()=>{const D=Date,at=t=>{class X extends D{constructor(...a){if(a.length)super(...a);else super(t)}static now(){return t}}window.Date=X;
          const r=__ISLAMIC_APP__.wallpaper.ramadan();window.Date=D;return r&&r.days};
          return ['2026-12-23T10:00Z','2026-12-23T15:04Z','2026-12-23T20:30Z','2026-12-24T10:00Z','2027-02-07T10:00Z'].map(x=>at(D.parse(x)))})()""")
        check(days[0] == days[1] == days[2] == days[3] + 1 and days[4] == days[0] - 46, f"Ramadan countdown {days}")

        # The sky really follows the prayers: night at Isha, daylight at noon, never out of order.
        night = c.js("""(()=>{const M=6e4,t=[300,410,715,880,1020,1105].map(x=>x*M),n=x=>WallpaperSky.skyAt(x*M,t)[3];return [n(120),n(300),n(420),n(720),n(1015),n(1040),n(1200)]})()""")
        check(night[0] == 1 and night[-1] == 1 and night[2] < .2 and night[3] == 0 and 0 < night[1] < 1 and night[4] < .2 < night[5] < 1, f"sky phases {night}")
        return finish(c)


if __name__ == "__main__":
    sys.exit(main())
