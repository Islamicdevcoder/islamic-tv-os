#!/usr/bin/env python3
"""The desktop app's own tabs: Home, Quran, Adhkar, Scholars, Live, the content page in Settings and the TV window.

Usage:
    python tools/qa_desktop_nav.py [--part tabs|look|keyboard|content|slow|tv]

Runs on dist/desktop (tools/build_desktop.py; ITV_DIST moves it) with a stand-in for the desktop program: nothing on
the network or the computer is touched. The parts use separate browsers and run side by side.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import sys
import tempfile
import time

import qa_full_matrix as qm
from qa_layout_parity import chrome_path
from qa_platform_smoke import serve_dir

ROOT = Path(__file__).resolve().parents[1]
SITE = Path(os.environ.get("ITV_DIST") or ROOT / "dist") / "desktop"
TVS = [".".join(("10", "0", "0", n)) for n in ("20", "21", "22")]
MAC, MAC2 = (":".join(["AA", "BB", "CC", "00", "11", end]) for end in ("22", "33"))  # examples; the privacy check refuses whole addresses
LANGS = "ar en fr tr ur id bn ms ru de zh es fa hi sw".split()
THEMES = "damascus-teal royal-navy madinah-emerald makkah-kiswah andalus-sand".split()
# tab -> (room it opens, label key)
TABS = {"home": ("home", "nav.home"), "quran": ("mushaf", "nav.quran"), "adhkar": ("adhkar", "nav.adhkar"),
        "scholars": ("youtube", "nav.scholars"), "live": ("channels", "nav.live")}
FAKE = """(()=>{window.__calls=[];const tvs=%s,prefs={closeToTray:true,autostart:false};
if(!new URLSearchParams(location.search).has('newtab'))window.__TAURI__={event:{listen:()=>Promise.resolve()},core:{invoke:(n,a)=>{__calls.push([n,a]);
if(n==='get_desktop_prefs'||n==='set_desktop_prefs')return Promise.resolve(Object.assign(prefs,a));
if(n==='discover_tvs')return window.__slow?new Promise(r=>window.__found=()=>r(tvs)):Promise.resolve(tvs);
if(n==='open_tv_studio')return Promise.resolve(true);if(n==='wake_tv')return Promise.resolve({reachable:true,woken:true});return Promise.resolve(null)}}};
window.__errors=[];addEventListener('error',e=>__errors.push(e.message));addEventListener('unhandledrejection',e=>__errors.push(String(e.reason)));
window.q=(s,r)=>(r||document).querySelector(s);window.qa=(s,r)=>[...(r||document).querySelectorAll(s)];window.seen=e=>!!(e&&e.offsetWidth&&e.offsetHeight);
window.app=()=>window.__ISLAMIC_APP__;window.press=s=>{const e=typeof s==='string'?q(s):s;if(!seen(e))throw Error('cannot press '+s);e.click();return 1};
window.top_=()=>{const m=app().v54.topModal();return m?m.id:''};window.shut=()=>{for(let i=0;i<8&&top_();i++)app().v54.closeModal();return 1};
window.pin=p=>{for(const d of p)press('#pin-pad [data-arg="'+d+'"]');return 1};
const go=location.hash;})()""" % json.dumps([dict(ip=TVS[0], name="Living room", mac=MAC, version="6"), dict(ip=TVS[1], name="Bedroom")])
# Text that is cut or runs outside its box, for whatever is on screen.
CUT = """(()=>{const r=[],dock=q('#dock').getBoundingClientRect();if(dock.left<0||dock.right>innerWidth)r.push('dock off screen');
const scope=app().v54.topModal()||document;qa('.dock-tab,.seg-btn,.ql-text b,.rh-title h1,.rh-title p,.sec-title,.pl-item b,.set-btn,.tvp-field span,.tvp-tv b,.modal-head h2,.pc-tab',scope).filter(seen).forEach(e=>{
if(e.scrollWidth>e.clientWidth+2&&getComputedStyle(e).display!=='inline')r.push('cut: '+e.textContent.trim())});
const h=q('.room.is-active .room-head');if(h&&!top_()){const k=[...h.children].filter(seen).map(e=>e.getBoundingClientRect()).sort((a,b)=>a.left-b.left);for(let i=1;i<k.length;i++)if(k[i].left<k[i-1].right-1)r.push('header parts overlap')}
if(qa('[data-i18n]').some(e=>/^(dt|pn)\\./.test(e.textContent)))r.push('untranslated key');return r})()"""
KEYS = dict(ArrowLeft=37, ArrowUp=38, ArrowRight=39, ArrowDown=40, Enter=13, Escape=27, Tab=9, Backspace=8, b=66)


class Page:
    def __init__(self, c, origin):
        self.c, self.origin, self.failures, self.now = c, origin, [], ""
        c.call("Page.addScriptToEvaluateOnNewDocument", source=FAKE)

    def js(self, s):
        return self.c.js(s)

    def check(self, test, what):
        """`test` is JavaScript that must become true, or a plain value."""
        if isinstance(test, str):
            try:
                self.c.wait(test, 4)
                return
            except (TimeoutError, RuntimeError) as e:
                what += f" ({str(e)[:90]})" if isinstance(e, RuntimeError) else ""
        elif test:
            return
        self.failures.append(what)
        try:
            what += " | " + self.js("[app().v54.activeRoom(),top_(),document.activeElement.id||document.activeElement.className,location.hash,JSON.stringify(history.state)].join(' ')")
        except RuntimeError:
            pass
        print("FAIL", what, flush=True)

    def key(self, name, shift=False):
        for kind in ("keyDown", "keyUp"):
            self.c.call("Input.dispatchKeyEvent", type=kind, key=name, code=name if len(name) > 1 else "Key" + name.upper(),
                        windowsVirtualKeyCode=KEYS[name], modifiers=8 if shift else 0)
        time.sleep(.12)

    def click(self, selector):
        x, y = self.js(f"(()=>{{const r=q({json.dumps(selector)}).getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2]}})()")
        for kind in ("mouseMoved", "mousePressed", "mouseReleased"):
            self.c.call("Input.dispatchMouseEvent", type=kind, button="left", x=x, y=y, clickCount=1)

    def size(self, w, h):
        self.c.call("Emulation.setDeviceMetricsOverride", width=w, height=h, mobile=False, deviceScaleFactor=1, screenWidth=w, screenHeight=h)

    def open(self, hash_="", fresh=False, query="", newtab=False):
        if fresh:
            self.js("localStorage.clear();1")
        self.c.call("Page.navigate", url="about:blank")
        mode = "newtab" if newtab else "desktop"
        self.c.call("Page.navigate", url=f"{self.origin}/index.html?{mode}=1{query}{hash_}")
        # Nothing is saved, and the welcome window is still to come, until the stored settings have been read.
        self.c.wait("!!window.app && !!app() && app().v53.ready() && __ISLAMIC_APP__.phone.settingsReady() && !!window.DesktopTabs.openContent && " +
                    ("document.body.classList.contains('mode-newtab')" if newtab else "!!q('#dt-tv-btn')"), 25)
        if not hash_:
            try:
                # A cleared profile always gets the welcome window. On a busy computer it can open late,
                # and would then cover the page in the middle of a check.
                self.c.wait("top_()==='wizard-modal'", 15 if fresh else 2.5)
            except TimeoutError:
                pass
            self.js("shut()")
            # Closing it takes one step back in the browser's history. Keys sent before that has landed can be lost.
            self.c.wait("!app().v54.topModal() && !(history.state&&history.state.itvLayer)", 10)

    def tab(self, name):
        self.js(f"press('#dock [data-arg={name}]')")

    def room(self, room, tab, what):
        self.check(f"app().v54.activeRoom()==={json.dumps(room)} && seen(q('#room-{room}')) && qa('.dock-tab.is-active').map(e=>e.dataset.arg).join()==={json.dumps(tab)}"
                   " && qa('#dock [aria-current=page]').length===1 && q('#dock [aria-current=page]').classList.contains('is-active')", what)

    def finish(self):
        errors = self.js("window.__errors") + [e["text"] for e in self.c.events if e["kind"] in ("exception", "console")]
        self.check(not errors, f"page errors: {errors[:4]}")


def tabs(p):
    """Every tab, link, shortcut and part; the audio across tabs; family sections; Simple Mode."""
    p.size(1280, 720)
    p.open()
    p.check(p.js("qa('.dock-tab').map(e=>e.dataset.arg)") == list(TABS), "the five tabs are not Home, Quran, Adhkar, Scholars, Live")
    p.check(p.js("new Set(qa('.dock-tab i').map(e=>e.innerHTML)).size") == 5, "two tabs share an icon")
    for tab, (room, _) in TABS.items():
        p.tab(tab)
        p.room(room, tab, f"tab {tab} does not open {room} and light itself")
        p.check(f"!q('#room-{room} h1')||q('#room-{room} h1').textContent===q('#dock [data-arg={tab}] span').textContent", f"the title of {tab} is not the tab's name")
    # What each place holds. The old last tab's Studio and TV card are gone from the rooms.
    p.check("qa('#ch-fav .ch-card').map(e=>e.dataset.arg).join()==='makkah,madinah,majd' && qa('#room-channels #radio-grid .radio-card').filter(seen).length>=10", "Live lacks its channels or radios, or lists a channel that never broadcasts")
    p.check("app().getBaseData().channels.map(c=>c.id).sort().join()===qa('#ch-fav .ch-card').map(b=>b.dataset.arg).sort().join()",
            "the default content editor should list exactly the channels this desktop can open")
    p.check("!q('#room-channels .pc-studio, #room-channels .pc-tvcard, .pc-tvcard') && !qa('#room-tv,#ql-tv,[data-action=screenOff],.key').some(seen)", "the Studio, the TV card or TV-only parts still show")
    p.tab("quran")
    p.check("['#m-rail','#book','#mb-play'].every(s=>seen(q(s)))", "the Mushaf lost its page or tools")
    p.js("press('#room-mushaf .dt-seg [data-arg=audio]')")
    p.room("audio", "quran", "the switch does not open the recitations inside Quran")
    p.check("['#surah-player','#pl-go','#local-quran','#lq-pick-folder','#lq-pick-files'].every(s=>seen(q(s))) && qa('#pl-all .pl-item').length===114", "recitations lack the player, local files or the index")
    p.check("!q('#room-audio .radio-card') && !q('#room-audio #adhkar-grid') && !qa('#room-audio [data-action=screenOff],#room-audio .key').some(seen)", "Quran shows radios, adhkar or TV remote keys")
    p.tab("scholars")
    p.tab("quran")
    p.room("audio", "quran", "Quran does not come back to the view it was left on")
    p.js("press('#room-audio .dt-seg [data-arg=mushaf]')")
    p.room("mushaf", "quran", "the switch does not go back to the Mushaf")
    p.check("['book','mls-retry'].includes(app().v54.focused().id)", "opening the Mushaf does not put the arrows on its pages")  # offline: on Try again
    p.tab("adhkar")
    p.check("qa('#adhkar-switch .chip').length>=6 && qa('#adhkar-grid .dk-card').length>3 && seen(q('#dk-focus-open'))", "Adhkar lacks its groups, cards or focus mode")
    p.js("press('#adhkar-switch [data-arg=hadith]')")
    p.check("!!q('#adhkar-grid .is-hadith') && q('#room-adhkar').dataset.adhkar==='hadith'", "hadith do not open")
    # Home tiles have the names of the tabs and go to the same places.
    for i, (tab, room) in enumerate((("quran", "mushaf"), ("adhkar", "adhkar"), ("scholars", "youtube"), ("live", "channels"))):
        p.tab("home")
        p.check(f"qa('#quick-launch .ql-card')[{i}].querySelector('b').textContent===q('#dock [data-arg={tab}] span').textContent", f"tile {i} is not named {tab}")
        p.js(f"press(qa('#quick-launch .ql-card')[{i}])")
        p.room(room, tab, f"the {tab} tile opens the wrong place")
    # Keyboard: B is the Mushaf, Escape returns Home, the arrows walk the dock in both directions.
    p.key("b")
    p.room("mushaf", "quran", "B does not open the Mushaf")
    p.key("Escape")
    p.room("home", "home", "Escape does not return Home")
    for lang, forward in (("ar", "ArrowLeft"), ("en", "ArrowRight")):
        p.js(f"app().setLang('{lang}');app().v54.setFocus(q('#dock [data-arg=home]'));1")
        for tab in list(TABS)[1:]:
            p.key(forward)
            p.check(f"app().v54.focused()===q('#dock [data-arg={tab}]')", f"{forward} does not reach {tab} in {lang}")
        p.key("Enter")
        p.room("channels", "live", f"Enter on the dock does not open Live in {lang}")
        p.key("ArrowUp")
        p.check("q('#room-channels').contains(app().v54.focused())", "Up from the dock does not enter the room")
        p.key("Escape")
    p.js("app().v54.showRoom('audio');app().v54.setFocus(q('#room-audio .dt-seg [data-arg=mushaf]'));1")
    p.key("Enter")
    p.room("mushaf", "quran", "Enter on the switch does not open the Mushaf")
    # Sound goes on across tabs; its bar and card lead to the tab that holds it.
    for start, room, tab in (("app().v54.playRadio(IslamicData.QURAN_RADIOS[1],{originRoom:'audio'})", "channels", "live"),
                             ("AudioEngine.playSurah(IslamicData.RECITERS[0],36,{originRoom:'audio'})", "audio", "quran")):
        p.js(start + ";1")
        for other in TABS:
            p.tab(other)
            p.check("AudioEngine.getState().active", f"sound stops on the way to {other}")
        p.tab("home")
        p.check(f"q('#np-open-label').textContent===q('#dock [data-arg={tab}] span').textContent", f"the now-playing card does not name {tab}")
        p.tab("adhkar")
        p.js("press('#global-np .gnp-info')")
        p.room(room, tab, f"the now-playing bar does not lead to {tab}")
        p.js("AudioEngine.stopAllPlayback();1")
    # What was heard before can be continued where it lives: a surah in Quran's recitations, a station in Live.
    p.check("!seen(q('#audio-resume'))", "continue listening shows with nothing to continue")
    for source, place, box in (("surah", "audio", "#audio-listen"), ("radio", "channels", "#live-radio")):
        p.js(f"localStorage.setItem('itv.lastListening',JSON.stringify({{source:'{source}',title:'Kept {source}',originRoom:'audio'}}));app().v54.showRoom('{place}');AudioEngine.stopAllPlayback();1")
        p.check(f"seen(q('{box} > #audio-resume')) && q('#audio-resume').textContent.includes('Kept {source}') && qa('#audio-resume').length===1", f"continue listening ({source}) is not in {place}")
    p.js("localStorage.removeItem('itv.lastListening');AudioEngine.stopAllPlayback();1")
    # Family settings hide a section wherever it is now; Quran closes only when all it holds is hidden.
    p.js("window.family=async h=>{const s=app().getFamilySnapshot();s.hiddenTabs=h;return app().applyFamilySync(s)};1")
    for hidden, open_, gone in ((["channels"], ["quran", "adhkar", "scholars", "live"], "#live-tv,.ch-card"), (["audio"], ["quran", "adhkar", "scholars", "live"], "#room-audio,.dt-seg,#live-radio,.radio-card"),
                                (["mushaf"], ["quran", "adhkar", "scholars", "live"], ".dt-seg,#ql-quran"), (["audio", "channels"], ["quran", "adhkar", "scholars"], "#room-channels"),
                                (["mushaf", "audio"], ["adhkar", "scholars", "live"], "#room-mushaf"), (["adhkar", "youtube"], ["quran", "live"], "#room-adhkar")):
        p.js("app().v54.showRoom('home');1")
        p.check(p.js(f"family({json.dumps(hidden)})") is True, f"family sections {hidden} were not applied")
        p.check(f"qa('.dock-tab').filter(seen).map(e=>e.dataset.arg).join()==={json.dumps(','.join(['home'] + open_))}", f"wrong tabs with {hidden} hidden")
        for tab in open_:
            p.tab(tab)
            p.check(f"qa('.dock-tab.is-active').map(e=>e.dataset.arg).join()==='{tab}' && seen(q('.room.is-active')) && !qa('{gone}').some(seen)", f"{tab} is wrong with {hidden} hidden")
    p.js("app().v54.showRoom('live');1")
    p.check(p.js("family(['channels','audio'])") is True, "hiding the open tab failed")
    p.room("home", "home", "hiding the open tab does not return Home")
    # Simple Mode keeps the five tabs and their content.
    p.check(p.js("(async()=>{const s=app().getFamilySnapshot();s.hiddenTabs=[];s.mode='simple';return app().applyFamilySync(s)})()") is True, "Simple Mode was not applied")
    for tab, (room, _) in TABS.items():
        p.tab(tab)
        p.room(room, tab, f"{tab} does not open in Simple Mode")
    p.check("qa('#ch-fav .ch-card').some(seen) && qa('#radio-grid .radio-card').some(seen)", "Live is incomplete in Simple Mode")
    p.js("app().v54.showRoom('audio');1")
    p.room("audio", "quran", "the recitations do not open in Simple Mode")
    p.check("seen(q('#pl-go'))", "the recitations are missing in Simple Mode")
    p.tab("home")
    p.check("qa('#quick-launch .ql-card').filter(seen).length===4 && seen(q('#dt-tv-btn'))", "Home is incomplete in Simple Mode")
    p.finish()
    for hash_, room, tab in (("mushaf", "mushaf", "quran"), ("audio", "audio", "quran"), ("adhkar", "adhkar", "adhkar"), ("scholars", "youtube", "scholars"),
                             ("youtube", "youtube", "scholars"), ("channels", "channels", "live"), ("live", "channels", "live")):
        p.open("#" + hash_)
        p.room(room, tab, f"link #{hash_} opens the wrong tab")
    p.finish()


def look(p):
    """Names, titles and fit in 15 languages; every theme; window sizes from 960x600 to 2560x1440."""
    p.size(1280, 720)
    p.open()

    def walk(where):
        for tab, (room, key) in TABS.items():
            p.tab(tab)
            p.check(p.js(f"q('#dock [data-arg={tab}] span').textContent===IslamicI18n.t('{key}')"), f"{where}: {tab} has the wrong name")
            p.check(p.js(f"!q('#room-{room} h1')||q('#room-{room} h1').textContent===IslamicI18n.t('{key}')"), f"{where}: {tab} has the wrong title")
            bad = p.js(CUT)
            p.check(not bad, f"{where} {tab}: {bad[:4]}")
        p.js("app().v54.showRoom('audio');1")
        bad = p.js(CUT)
        p.check(not bad, f"{where} recitations: {bad[:4]}")
        p.js("app().v54.showRoom('home');press('#dt-tv-btn')")
        time.sleep(.05)
        bad = p.js(CUT)
        p.check(not bad, f"{where} TV window: {bad[:4]}")
        p.js("shut();press('#room-home [data-action=settings]')")
        p.check("!!q('#set-desktop')", f"{where}: desktop controls missing")
        cuts = p.js("""qa('#settings-body .set-btn span,#settings-body .set-controls,#settings-body .set-row')
            .filter(e=>e.clientWidth && e.scrollWidth>e.clientWidth+3).map(e=>e.textContent.trim().slice(0,60))""")
        p.check(not cuts, f"{where} Settings overflow: {cuts[:3]}")
        p.js("shut();DesktopTabs.openContent('radios');1")
        time.sleep(.05)
        bad = p.js(CUT)
        p.check(not bad, f"{where} content page: {bad[:4]}")
        p.js("shut()")

    for lang in LANGS:
        p.js(f"app().setLang('{lang}');1")
        time.sleep(.15)
        walk(lang)
    for w, h in ((960, 600), (1280, 800), (1920, 1080), (2560, 1080), (2560, 1440)):
        p.size(w, h)
        time.sleep(.2)
        for lang in ("ar", "de"):
            p.js(f"app().setLang('{lang}');1")
            time.sleep(.1)
            walk(f"{w}x{h} {lang}")
    # The switch's words must be readable on the page's own light, in every theme.
    p.js("""window.lum=c=>{const v=c.match(/[\\d.]+/g).slice(0,3).map(x=>{x/=255;return x<=.03928?x/12.92:Math.pow((x+.055)/1.055,2.4)});return .2126*v[0]+.7152*v[1]+.0722*v[2]};
      window.contrast=(e,b)=>{const x=lum(getComputedStyle(e).color),y=lum(getComputedStyle(b).backgroundColor);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};1""")
    for theme in THEMES:
        p.js(f"app().setTheme('{theme}');app().v54.showRoom('mushaf');1")
        for mode in ("m-night", "m-lamp"):
            p.js(f"q('#room-mushaf').classList.remove('m-night','m-lamp');q('#room-mushaf').classList.add('{mode}');1")
            time.sleep(.25)
            r = p.js("contrast(q('#room-mushaf .seg-btn:not(.is-on)'),q('#room-mushaf .dt-seg'))")
            p.check(r >= 4.5, f"{theme} {mode}: the Quran switch has contrast {r:.1f}")
    p.finish()


def keyboard(p):
    """Real pointer and key events. Check browser focus as well as the app's Enter target."""
    for newtab, w, h, lang, theme in ((False, 1366, 768, "ar", "royal-navy"), (True, 1280, 800, "en", "andalus-sand"),
                                     (False, 960, 600, "de", "damascus-teal")):
        where = f"{'newtab' if newtab else 'desktop'} {lang} {w}x{h}"

        def on(selector, what):
            p.check(f"document.activeElement===q({json.dumps(selector)}) && document.activeElement===app().v54.focused()"
                    " && document.activeElement.classList.contains('is-focused') && visibleFocus()", f"{where}: {what}")

        p.size(w, h)
        p.open(fresh=True, query=f"&lang={lang}&theme={theme}", newtab=newtab)
        p.js("""window.visibleFocus=()=>{const el=document.activeElement,r=el.getBoundingClientRect();
          const box=el.closest('[data-scroll],.pc-list')||q('#stage'),b=box.getBoundingClientRect();
          return r.top>=b.top-1 && r.bottom<=b.bottom+1 && r.left>=b.left-1 && r.right<=b.right+1};1""")
        p.check(f"document.documentElement.lang==='{lang}' && document.documentElement.dataset.theme==='{theme}'", f"{where}: wrong language or theme")
        if newtab:
            p.check("!window.__TAURI__ && !q('#dt-tray-btn') && !q('#dt-fs-btn') && !q('#room-home input[type=search]')", f"{where}: desktop controls or search on New Tab")
        p.click("#dock [data-arg=home]")
        p.key("Tab")
        on("#dock [data-arg=quran]", "Tab and the Enter target disagree on the dock")
        p.room("home", "home", f"{where}: moving focus changed the current section")
        p.key("Enter")
        p.room("mushaf", "quran", f"{where}: Enter did not follow Tab")
        p.key("Escape")
        p.room("home", "home", f"{where}: Escape did not return Home")
        p.click("#room-home [data-action=settings]")
        p.check("top_()==='settings-modal' && !!q('#set-desktop') && app().v54.focused().dataset.action==='closeModal'", f"{where}: Settings did not start on Close")
        p.key("ArrowDown")
        on("#set-uimode .is-on", "Down skipped the active mode in the first row")
        p.key("ArrowUp")
        on("#settings-modal .modal-head button", "Up did not return to Close")
        p.key("Tab")
        on("#set-uimode button", "Tab went behind Settings")
        p.js(f"app().setLang('{lang}');1")
        on("#set-uimode button", "redrawing Settings separated keyboard focus from the selected mode")
        p.key("Tab", shift=True)
        on("#settings-modal .modal-head button", "Shift+Tab skipped Close")
        p.key("Tab", shift=True)
        p.check("q('#settings-body').contains(document.activeElement) && visibleFocus() && q('#settings-body').scrollTop>0", f"{where}: reverse wrap lost the last control")
        # Scroll can put another control under a motionless mouse. The next
        # Tab must still start from the highlighted, keyboard-selected row.
        p.js("q('#set-uimode button').dispatchEvent(new MouseEvent('mouseover',{bubbles:true}));1")
        p.check("app().v54.focused()===document.activeElement", f"{where}: a stationary pointer stole keyboard focus")
        p.key("Tab")
        on("#settings-modal .modal-head button", "Tab escaped the last row")
        if newtab:
            p.check("!q('#set-desktop [data-action=dtPreference]') && !!q('#set-weather-optin')", f"{where}: wrong New Tab settings")
        else:
            p.js(f"q('#set-desktop [data-arg=autostart]').focus();app().setLang('{lang}');1")
            on("#set-desktop [data-arg=autostart]", "the desktop startup preference lost focus on a settings refresh")
            p.key("Enter")
            p.check("q('#set-desktop [data-arg=autostart]').getAttribute('aria-checked')==='true' && __calls.some(c=>c[0]==='set_desktop_prefs'&&c[1].autostart)", f"{where}: startup switch did not reflect the saved preference")
        p.js("app().v54.setFocus(q('#set-desktop [data-action=dtKeyboardHelp]'));1")
        p.key("Enter")
        p.check("top_()==='keyboard-help-modal'", f"{where}: keyboard help did not open")
        p.key("Tab")
        on("#keyboard-help-modal button", "focus left the single-control help dialog")
        p.key("Backspace")
        on("#set-desktop [data-action=dtKeyboardHelp]", "Backspace did not return to the shortcut button")
        p.js("app().v54.setFocus(q('#set-content button'));1")
        p.key("Enter")
        p.check("top_()==='content-modal' && !!q('.pc-tab.is-on')", f"{where}: content did not open")
        p.key("Tab", shift=True)
        on("#content-modal .content-back", "Shift+Tab skipped the content Back button")
        p.click(".pc-tab:nth-child(3)")
        p.check("!!q('.pc-add-toggle') && q('.pc-search-input').clientWidth>300", f"{where}: the search prompt is squeezed next to Add")
        p.click(".pc-add-toggle")
        p.check("document.activeElement===q('.pc-addform input')", f"{where}: Add did not focus the name")
        p.c.call("Input.insertText", text="Local fixture")
        p.key("Backspace")
        p.check("top_()==='content-modal' && q('.pc-addform input').value==='Local fixtur'", f"{where}: Backspace failed to edit")
        p.key("Tab")
        p.check("document.activeElement===qa('.pc-addform input')[1]", f"{where}: Tab skipped the URL")
        p.key("Escape")
        on(".pc-add-toggle", "leaving the field lost its trigger")
        p.key("Escape")
        on("#set-content button", "Escape did not restore the content row")
        p.check("history.state && history.state.itvLayer", f"{where}: missing browser Back entry")
        p.js("history.back();1")
        p.check("!top_() && app().v54.focused()===q('#room-home [data-action=settings]')", f"{where}: browser Back did not restore Settings on Home")
        p.finish()


def content(p):
    """Content customisation: from Settings, from Scholars and from an emptied list, with the parent PIN."""
    p.size(1280, 720)
    p.open()
    p.js("press('#room-home [data-action=settings]')")
    p.check("top_()==='settings-modal' && qa('#set-content button').length===1 && !q('#set-tvstudio')", "Settings lacks its content row, or still has a TV row")
    p.check("!!q('#set-desktop')", "the desktop choices left Settings")
    p.js("q('#set-content button').scrollIntoView();press('#set-content button')")
    p.check("top_()==='content-modal' && seen(q('#content-modal .pc-studio')) && qa('.pc-studio .pc-tab').length===4", "the content page does not open")
    p.key("Escape")
    p.check("top_()==='settings-modal' && app().v54.focused()===q('#set-content button')", "Back from the content page does not return to its row")
    p.js("press('#set-content button')")
    p.check("top_()==='content-modal'", "the content page does not open twice")
    p.js("press('.pc-studio .pc-tab:nth-child(3)')")
    p.check("qa('.pc-studio .pc-switch.is-on').length>=10", "the radios are not listed")
    p.js("window.radios=qa('.pc-studio .pc-switch').length;app().v54.setFocus(q('.pc-studio .pc-switch'));1")
    p.key("Enter")
    p.check("qa('.pc-studio .pc-switch.is-on').length===radios-1 && q('#radio-grid').children.length!==radios", "Enter does not hide a radio")
    p.js("qa('.pc-studio .pc-switch.is-on').forEach(b=>b.click());press('.pc-studio .pc-tab:nth-child(4)');qa('.pc-studio .pc-switch.is-on').forEach(b=>b.click());1")
    p.js("press('.pc-studio .pc-add-toggle')")
    p.check("(()=>{const c=q('.content-card').getBoundingClientRect(),r=q('.pc-recovery').getBoundingClientRect();return r.bottom<=c.bottom&&q('.pc-studio .pc-list').clientHeight>120})()", "the content page does not fit with the form open")
    p.js("q('.pc-addform input').value='My channel';qa('.pc-addform input')[1].value='https://example.org/live';q('.pc-addform').requestSubmit();1")
    p.check("qa('.pc-studio .is-custom').length>0", "a link cannot be added")
    p.js("shut();1")
    p.tab("live")
    p.check("qa('#ch-fav .ch-card').length===1", "Live does not follow the content page")
    p.check("!q('#radio-grid .radio-card') && seen(q('#radio-grid .dt-none .set-btn'))", "the radios do not follow the content page")
    p.js("press('#radio-grid .dt-none .set-btn')")
    p.check("top_()==='content-modal' && q('.pc-tab.is-on')===q('.pc-studio .pc-tab:nth-child(3)')", "the emptied list does not open its own part")
    p.js("press('.pc-recovery button');shut()")
    p.check("qa('#radio-grid .radio-card').length===radios", "restoring does not bring the radios back")
    p.tab("scholars")
    p.check("seen(q('.sl-custom-btn'))", "the Scholars page lost its button")
    p.js("press('.sl-custom-btn')")
    p.check("top_()==='content-modal' && q('.pc-tab.is-on')===q('.pc-studio .pc-tab') && qa('.pc-studio .pc-pin').length>5", "the Scholars button does not open the libraries")
    p.js("window.cards=qa('.sl-card').length;press('.pc-studio .pc-switch.is-on')")
    p.key("Escape")
    p.check("!top_() && qa('.sl-card').length===cards-1 && app().v54.focused()===q('.sl-custom-btn')", "hiding a scholar, or the way back to the button, fails")
    # Parent PIN: every door asks, closing locks again.
    p.js("press('#dock [data-arg=home]');press('#room-home [data-action=settings]');q('#set-safe button').click();1")
    p.check("top_()==='pin-modal'", "Safe Mode does not ask for a new PIN")
    p.js("pin('1357');pin('1357')")
    p.check("!q('#safe-badge').hidden && !top_()", "Safe Mode did not start")
    p.tab("scholars")
    p.js("press('.sl-custom-btn')")
    p.check("top_()==='pin-modal'", "the content page opens without the PIN")
    p.key("Tab", shift=True)
    p.check("q('#pin-modal').contains(document.activeElement) && document.activeElement===app().v54.focused()", "Shift+Tab escaped the parent PIN prompt")
    p.js("pin('0000')")
    time.sleep(.5)
    p.check("top_()==='pin-modal'", "a wrong PIN opens the content page")
    p.js("pin('1357')")
    p.check("top_()==='content-modal' && !q('.pc-unlock') && !!q('.pc-studio .pc-switch')", "the right PIN does not open the content page")
    p.js("press('#content-modal .content-back')")
    p.check("!top_() && !!q('.pc-studio .pc-unlock') && !q('.pc-studio .pc-switch')", "closing does not lock the content page")
    p.js("press('#dock [data-arg=home]');press('#room-home [data-action=settings]')")
    p.check("top_()==='pin-modal'", "Settings opens without the PIN")
    p.js("pin('1357')")
    p.check("top_()==='settings-modal'", "the PIN does not open Settings")
    p.js("press('#set-content button')")
    p.check("top_()==='content-modal' && !q('.pc-unlock')", "Settings asks for the PIN twice")
    p.js("shut();press('#dt-tv-btn')")
    p.check("top_()==='pin-modal'", "the TV window opens without the PIN")
    p.finish()


def tv(p):
    """The TV button's window does all the old card did: find, open, wake, add by hand with name and MAC, forget."""
    p.size(1280, 720)
    p.open()
    p.js("__calls.length=0;press('#dt-tv-btn')")
    p.check("top_()==='tv-picker-modal' && qa('.tvp-row').length===2 && qa('.tvp-row .is-found').length===2", "the TVs on the network are not listed")
    p.check("qa('.tvp-row .tvp-cue').filter(e=>e.offsetWidth>60&&e.textContent.trim()).length===2 && !q('#tvp-ip')", "no clear way to open the remote, or the address form is in the way")
    p.js("press('[data-action=tvpScan]')")
    p.check("__calls.some(c=>c[0]==='discover_tvs')", "the search button does not search")
    p.js(f"press('[data-action=tvpWake][data-arg=\"{TVS[0]}\"]')")
    p.check(f"__calls.some(c=>c[0]==='wake_tv'&&c[1].mac==='{MAC}')", "waking a TV sends nothing")
    p.js(f"press('[data-action=tvpWake][data-arg=\"{TVS[1]}\"]')")
    p.check(f"document.activeElement===q('#tvp-mac') && q('#tvp-ip').value==='{TVS[1]}' && q('#tvp-name').value==='Bedroom'", "a TV without a MAC does not ask for it")
    p.js("window.field=q('#tvp-mac');field.value='AA:BB';field.setSelectionRange(1,4);window.__slow=1;q('[data-action=tvpScan]').click();field.focus();1")
    p.check("!!window.__found", "the second search did not start")
    p.js("__found();window.__slow=0;1")
    p.check("!q('[data-action=tvpScan]').disabled", "the search does not end")
    p.check("document.activeElement===field && field.isConnected && field.value==='AA:BB' && field.selectionStart===1 && field.selectionEnd===4", "a search that ends disturbs the form")
    p.js("press('.tvp-go')")
    p.check("!!q('#tvp-err').textContent && top_()==='tv-picker-modal'", "a bad MAC is accepted")
    p.js(f"q('#tvp-name').value='Kitchen';q('#tvp-ip').value='{TVS[2]}';q('#tvp-mac').value='AA-BB-CC-00-11-33';press('.tvp-go')")
    p.check(f"!top_() && __calls.some(c=>c[0]==='open_tv_studio'&&c[1].ip==='{TVS[2]}'&&c[1].title==='Kitchen') && __calls.some(c=>c[0]==='save_tv_mac'&&c[1].mac==='{MAC2}')", "a TV added by hand is not saved and opened")
    p.check("!!q('#tv-pane[open]') && q('#tv-pane-title').textContent==='Kitchen'", "the selected TV is not named in the remote")
    p.key("Tab")
    p.check("q('#tv-pane').contains(document.activeElement)", "Tab left the remote")
    p.key("Escape")
    p.check("!q('#tv-pane[open]') && app().v54.focused()===q('#dt-tv-btn') && __calls.some(c=>c[0]==='close_tv_studio')", "Escape did not close the remote and restore the TV button")
    p.js("press('#dt-tv-btn')")
    p.check(f"!!q('[data-action=tvpOpen][data-arg=\"{TVS[2]}\"]') && !q('#tvp-ip') && !!q('.tvp-add')", "the added TV is not listed, or the form stays open")
    p.js("press('.tvp-add')")
    p.check("document.activeElement===q('#tvp-name') && q('#tvp-ip').value===''", "adding another TV by hand does not open an empty form")
    p.js(f"press('[data-action=tvpForget][data-arg=\"{TVS[2]}\"]')")
    p.check(f"!q('[data-arg=\"{TVS[2]}\"]') && __calls.some(c=>c[0]==='forget_saved_tv'&&c[1].host==='{TVS[2]}') && !localStorage['itv.pc.tvs.v1'].includes('{TVS[2]}')", "a TV cannot be forgotten")
    p.check("q('#tv-picker-modal').contains(app().v54.focused())", "forgetting a TV loses the focus")
    p.js(f"press('[data-action=tvpOpen][data-arg=\"{TVS[0]}\"]')")
    p.check(f"!top_() && __calls.some(c=>c[0]==='open_tv_studio'&&c[1].ip==='{TVS[0]}')", "opening a TV's remote fails")
    p.key("Backspace")
    p.check("!q('#tv-pane[open]') && document.activeElement===q('#dt-tv-btn')", "Backspace did not return from the remote")
    p.js("app().v54.setFocus(q('#dt-tv-btn'));1")
    p.key("Enter")
    p.check("top_()==='tv-picker-modal'", "Enter does not open the TV window")
    p.key("Escape")
    p.check("!top_() && app().v54.focused()===q('#dt-tv-btn')", "Back does not return to the TV button")
    p.finish()


def slow(p):
    """The same on a busy computer, where a frame comes long after it was asked for: nothing may take the focus late."""
    p.c.call("Page.addScriptToEvaluateOnNewDocument", source="(()=>{const r=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>r(()=>setTimeout(()=>f(performance.now()),200))})()")
    # The browser's own Back is late there too. It must not take away what was opened after it was asked for.
    p.c.call("Page.addScriptToEvaluateOnNewDocument", source="(()=>{const b=history.back.bind(history);history.back=()=>setTimeout(b,450)})()")
    p.size(1366, 768)
    p.open(fresh=True)
    for room in ("quran", "live"):
        p.tab(room)
        time.sleep(.6)
        p.key("Escape")
        p.check("app().v54.activeRoom()==='home'", f"slow: Escape did not leave {room}")
        time.sleep(.05)
        p.js("press('#room-home [data-action=settings]')")
        time.sleep(1.2)
        p.check(p.js("top_()") == "settings-modal", f"slow: Settings closed by itself after leaving {room}")
        p.js("history.go(-1);1")
        p.check("!top_() && app().v54.activeRoom()==='home'", f"slow: the browser's Back did not close Settings after {room}")
        time.sleep(.6)
    content(p)


PARTS = dict(tabs=tabs, look=look, keyboard=keyboard, content=content, slow=slow, tv=tv)


def run(name, origin):
    started = time.monotonic()
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp, qm.browser(chrome_path(), Path(tmp), offline=True) as c:
        c.reset()
        p = Page(c, origin)
        c.call("Page.navigate", url=origin + "/get.html")
        c.wait("location.pathname==='/get.html' && document.readyState==='complete'")
        PARTS[name](p)
    print(f"{'FAIL' if p.failures else 'PASS'} desktop {name} ({time.monotonic() - started:.0f}s)", flush=True)
    return p.failures


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    names = [sys.argv[sys.argv.index("--part") + 1]] if "--part" in sys.argv else list(PARTS)
    if any((SITE / f).read_bytes() != (ROOT / "app" / f).read_bytes() for f in ("js/sections.js", "js/desktop-tabs.js", "css/desktop-modes.css", "js/app.js")):
        print("FAIL dist/desktop is stale: run tools/build_desktop.py")
        return 1
    # One browser for every two cores: six on GitHub's four-core machine starve each other and miss their deadlines.
    # The `slow` part covers a busy computer on purpose.
    at_once = max(1, min(len(names), (os.cpu_count() or 2) // 2))
    with serve_dir(SITE) as origin, ThreadPoolExecutor(at_once) as pool:
        failures = sum((f.result() for f in [pool.submit(run, n, origin) for n in names]), [])
    print("PASS desktop tabs" if not failures else f"{len(failures)} failure(s)")
    return int(bool(failures))


if __name__ == "__main__":
    raise SystemExit(main())
