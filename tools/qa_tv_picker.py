#!/usr/bin/env python3
"""Exercise the PC television picker, host events and browser handoff without contacting a TV."""
import json
from pathlib import Path
import tempfile
import time

from qa_desktop_nav import LANGS, MAC, MAC2, Page, ROOT, SITE, TVS, chrome_path, qm, serve_dir


# Page installs the same host as the desktop navigation suite. Replace discovery
# and events before any application scripts run. No requested URL is followed.
HOST = r"""
(() => {
  window.opened = [];
  window.open = (...args) => { opened.push(args); return null; };
  window.edit = (s, v) => {
    const e = q(s);
    e.value = v;
    e.dispatchEvent(new Event('input', {bubbles:true}));
  };
  window.calls = n => __calls.filter(c => c[0] === n).map(c => c[1]);
  window.rooms = %s;
  if (!window.__TAURI__) return;
  const host = window.__TAURI__, base = host.core.invoke;
  host.event.listen = (name, callback) => {
    if (name === 'desktop:tv-remote') {
      __calls.push(['listener']);
      window.notifyPane = (state, id) => callback({payload:{state, id}});
    }
    return Promise.resolve(() => {});
  };
  host.core.invoke = (name, args) => {
    if (name !== 'discover_tvs') return base(name, args);
    __calls.push([name, args]);
    if (window.hold) return new Promise(resolve => { window.finishScan = () => resolve(rooms); });
    return Promise.resolve(rooms);
  };
})();
""" % json.dumps([dict(ip=TVS[0], name="Sitting room", mac=MAC), dict(ip=TVS[1], name="Library", mac=MAC2)])


def captions(p, button):
    for w, h in [(1366, 768), (1024, 600)]:
        p.size(w, h)
        for lang in LANGS:
            p.js(f"app().setLang('{lang}');1")
            p.c.wait(f"document.documentElement.lang==='{lang}' && q('{button} .tv-caption').textContent===IslamicI18n.t('nav.tv')")
            time.sleep(.10)  # the toolbar refits after translation
            p.check("""(b => {
              const r = b.getBoundingClientRect(), t = q('.tv-caption',b);
              const name = b.getAttribute('aria-label');
              const visible = e => {const r=e.getBoundingClientRect();
                return r.left>=-1 && r.right<=innerWidth+1 && r.top>=-1 && r.bottom<=innerHeight+1 &&
                  e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));};
              return name===IslamicI18n.t('tvRemoteBtn') && name!=='tvRemoteBtn' && visible(b) &&
                (seen(t) ? t.scrollWidth<=t.clientWidth+2 : !!b.closest('.tb-fit-4')) &&
                qa('#room-home .tb-pills button').filter(seen).every(visible);
            })(q('%s'))""" % button, f"{lang} {w} {button} lost its label or a toolbar button")
    print(f"Checked {button} in {len(LANGS)} languages at two sizes", flush=True)
    p.size(1280, 720)
    p.js("app().setLang('en');1")


def choose(p):
    p.js("press('#dt-tv-btn')")
    p.c.wait("qa('.tvp-row').length===2 && !q('.tvp-scan-btn').disabled")
    p.js("press('.tvp-tv')")
    p.c.wait("!!q('#tv-pane[open]') && !!window.notifyPane && calls('open_tv_studio').length>0")
    return p.js("calls('open_tv_studio').slice(-1)[0].id")


def native(p):
    p.open()
    captions(p, '#dt-tv-btn')
    first = choose(p)
    p.check("__calls.findIndex(c=>c[0]==='listener') < __calls.findIndex(c=>c[0]==='open_tv_studio')",
            "the native panel can load before its listener")
    p.key('Escape')
    p.js(f"notifyPane('ready',{first});1")
    p.check("!q('#tv-pane[open]') && !calls('show_tv_studio').length && document.activeElement===q('#dt-tv-btn')",
            "late load after Back reopened the guest")
    second = choose(p)
    p.js(f"notifyPane('offline',{second});1")
    p.check("seen(q('#tv-pane section button:last-child')) && document.activeElement===q('#tv-pane section button')",
            "offline does not offer Retry and Wake")
    p.js("press('#tv-pane section button:last-child')")
    p.c.wait("calls('open_tv_studio').length===3")
    p.check(f"calls('wake_tv').length===1 && calls('wake_tv')[0].mac==='{MAC}'", "Wake used a different TV")
    third = p.js("calls('open_tv_studio')[2].id")
    p.js(f"notifyPane('offline',{second});notifyPane('ready',{third});1")
    p.check(f"calls('show_tv_studio').length===1 && calls('show_tv_studio')[0].id==={third} && "
            "q('#tv-pane.connected bdi').hidden && q('#tv-pane-title').textContent===IslamicI18n.t('tvRemoteBtn')",
            "the connected title can show a stale room")
    p.js(f"notifyPane('back',{third});1")
    p.check("!q('#tv-pane[open]') && document.activeElement===q('#dt-tv-btn')", "guest Back lost the opener")
    fourth = choose(p)
    p.js(f"notifyPane('offline',{fourth});press('#tv-pane section button')")
    p.c.wait("calls('open_tv_studio').length===5")
    p.js("notifyPane('moved',calls('open_tv_studio')[4].id);1")
    p.check("document.activeElement===q('#tv-pane header button:last-child') && !qa('#tv-pane section button').some(seen)",
            "a changed TV allows a retry on the stale address")
    p.js("window.hold=true;press('#tv-pane header button:last-child')")
    p.c.wait("!!window.finishScan && top_()==='tv-picker-modal'")
    p.js("""const b=q('.tvp-tv');app().v54.setFocus(b);b.focus();
        [rooms[0].ip,rooms[1].ip]=[rooms[1].ip,rooms[0].ip]; rooms.reverse();
        window.hold=false;finishScan();1""")
    p.c.wait("!q('.tvp-scan-btn').disabled")
    p.check(f"""document.activeElement===app().v54.focused() && document.activeElement.dataset.arg==='{TVS[1]}' &&
            document.activeElement.closest('.tvp-row').dataset.mac==='{MAC}' &&
            localStorage['itv.tvStudio.ip']==='{TVS[1]}' && JSON.parse(localStorage['itv.pc.tvs.v1']).length===2 &&
            rooms.every(r=>JSON.parse(localStorage['itv.pc.tvs.v1']).some(s=>s.ip===r.ip&&s.mac===r.mac&&s.name===r.name))""",
            "a lease swap changed the selected room, its keyboard target or a saved name")
    p.js(f"press('.tvp-add');edit('#tvp-ip','{TVS[0]}');1")
    p.check(f"q('#tvp-name').value==='Library' && q('#tvp-mac').value==='{MAC2}'", "address suggestions are stale")
    p.js(f"edit('#tvp-ip','{TVS[2]}');1")
    p.check("!q('#tvp-name').value && !q('#tvp-mac').value", "another address inherited the name or Wake identity")
    p.js(f"edit('#tvp-name','My room');edit('#tvp-ip','{TVS[1]}');1")
    p.check(f"q('#tvp-name').value==='My room' && q('#tvp-mac').value==='{MAC}'", "manual name overwritten")
    p.js("edit('#tvp-ip','192.0.2.1');press('.tvp-go')")
    p.check("!!q('#tvp-err').textContent && calls('open_tv_studio').length===5 && opened.length===0",
            "desktop tried to use an outside address or opened a window")
    p.finish()


def browser(p):
    p.open(fresh=True, newtab=True)
    p.c.call("Page.bringToFront")
    captions(p, '#home-tv-pill')
    p.js("press('#home-tv-pill')")
    p.c.wait("document.activeElement===q('#tvp-name') && app().v54.focused()===document.activeElement")
    p.check("getComputedStyle(q('#tvp-name')).transform==='none'", "the focused room field encroaches on the address")
    p.c.call("Input.insertText", text="S")
    p.check("q('#tvp-name').value==='S'", "the name field dropped the first character")
    p.js("edit('#tvp-ip','192.0.2.1');press('.tvp-go')")
    p.check("!opened.length && !!q('#tvp-err').textContent && !q('#tvp-mac,.tvp-scan-btn')", "browser address validation")
    for ip in (TVS[0].translate(str.maketrans('0123456789.', '٠١٢٣٤٥٦٧٨٩٫')),
               TVS[0].translate(str.maketrans('0123456789', '۰۱۲۳۴۵۶۷۸۹'))):
        p.js("edit('#tvp-ip'," + json.dumps(ip) + ");press('.tvp-go')")
        p.check(f"!top_() && opened.length===1 && opened[0].join('|')==='http://{TVS[0]}:8085/customize#tab=remote|_blank|noopener'",
                "the browser did not open the D-pad safely for localized digits")
        p.js("opened.length=0;window.__ISLAMIC_TV_STUDIO__.open();press('.tvp-add')")
    p.js("window.realSet=Storage.prototype.setItem;Storage.prototype.setItem=()=>{throw Error('full')};1")
    try:
        p.js(f"edit('#tvp-ip','{TVS[2]}');press('.tvp-go')")
        p.check(f"opened.length===1 && localStorage['itv.tvStudio.ip']==='{TVS[0]}'", "full storage changed the saved target")
    finally:
        p.js("Storage.prototype.setItem=window.realSet;1")
    p.finish()


def main():
    for source in ("tv-remote.js", "tv-remote.css"):
        if (ROOT / "desktop-app" / source).read_bytes() != (SITE / source.split(".")[-1] / source).read_bytes():
            raise AssertionError("Stale desktop assets, rebuild with build_desktop.py")
    with serve_dir(SITE) as origin, tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, \
            qm.browser(chrome_path(), Path(tmp), offline=True) as c:
        c.reset()
        p = Page(c, origin)
        c.call("Page.addScriptToEvaluateOnNewDocument", source=HOST)
        p.size(1280, 720)
        native(p)
        browser(p)
        print(f"FAIL {p.failures}" if p.failures else "PASS desktop TV selection, reconnection and browser handoff")
        return int(bool(p.failures))


if __name__ == "__main__":
    raise SystemExit(main())
