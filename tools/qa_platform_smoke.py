#!/usr/bin/env python3
"""Offline regression checks for native bridge scripts using the matrix's disposable Chrome."""
import contextlib
import functools
import json
from pathlib import Path
import tempfile
import threading
import time

from build_android_apk import stage_assets
from qa_contrast import find_chrome
from qa_full_matrix import Handler, Server, browser, serve

ROOT = Path(__file__).resolve().parents[1]


@contextlib.contextmanager
def serve_dir(directory):
    class AssetHandler(Handler):
        timeout = 8  # Bound idle Chrome preconnects as well as active transfers.

    handler = functools.partial(AssetHandler, directory=str(directory))
    with Server(("127.0.0.1", 0), handler) as server:
        # Wait for file handles held by individual request threads before the
        # temporary Android bundle is removed on Windows.
        server.daemon_threads = False
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield f"http://127.0.0.1:{server.server_port}"
        finally:
            server.shutdown()
            worker.join()


def source(path):
    return (ROOT / path).read_text(encoding="utf-8")


def studio(c, origin):
    # Start with a real, empty HTTP origin. Install fixtures before any Studio code.
    c.call("Page.navigate", url=origin + "/get.html")
    c.wait("location.pathname==='/get.html' && document.readyState==='complete'")
    c.js("""document.open();
        window.testPin = String(1000 + Math.floor(Math.random()*9000));
        window.saved = window.restored = false;
        window.AndroidBridge = {
          isNative: () => true, getSavedPin: () => { restored = true; return testPin; }, saveKnownTvs: () => {},
          saveDevicePin: (id, pin) => { saved = pin === testPin; }
        };
        window.EventSource = undefined;
        window.fetch = async url => {
          const tv = {deviceId:'abcdefabcdef'};
          const path = new URL(url, location.href).pathname;
          const data = path==='/api/health' ? tv : path==='/api/remote/state' ? {ok:true,tv} : {};
          return new Response(JSON.stringify(data));
        };
        window.seed = () => {
          for (const s of [localStorage,sessionStorage]) {
            s.setItem('islamic-tv-studio-pin',testPin);
            s.setItem('itv.fleet.v1',JSON.stringify({tvs:[{id:'test',ip:'127.0.0.1',pin:testPin}]}));
          }
        };
        seed()""")
    clean = """!localStorage.getItem('islamic-tv-studio-pin') && !sessionStorage.length &&
        !document.cookie && JSON.parse(localStorage.getItem('itv.fleet.v1')).tvs.every(t=>!('pin' in t))"""
    # New companion on an older APK, then simulate the old companion's two writes
    # behind the upgraded APK's document-start guard.
    c.js("document.write(" + json.dumps(source("server/customize.html")) + ");document.close()")
    c.wait("window.restored && window.saved")
    c.wait(clean)
    c.js(source("android-app/studio-storage.js"))
    c.js("seed()")
    c.wait(clean)
    print("PASS Studio restore and storage migration")


def desktop(c, origin):
    version = json.loads(source("app/appinfo.json"))["version"]
    init = c.call("Page.addScriptToEvaluateOnNewDocument", source="""
        window.__TAURI__ = {core:{invoke: name => name==='discover_tvs'
          ? new Promise(resolve=>window.finishScan=()=>resolve([])) : Promise.resolve(null)}};
        localStorage.setItem('itv.ota.cache', JSON.stringify({checkedAt:Date.now(),tag:'v%s'}));
    """ % version)
    c.call("Page.navigate", url=origin + "/index.html?demo=1&lang=en")
    c.wait("window.finishScan && !!document.getElementById('dt-tv-btn')")
    c.js("document.getElementById('dt-tv-btn').click()")
    c.wait("document.querySelectorAll('.tvp-manual input').length===3")
    c.js("""window.fields = [...document.querySelectorAll('.tvp-manual input')];
        fields.forEach((e,i)=>e.value=['Draft','127.0.','AA:BB'][i]);
        fields[2].focus(); fields[2].setSelectionRange(1,4); finishScan();""")
    c.wait("!document.querySelector('.tvp-scan-btn').disabled")
    c.wait("""document.activeElement===fields[2] && fields[2].selectionStart===1 &&
        fields[2].selectionEnd===4 && fields.map(e=>e.value).join('|')==='Draft|127.0.|AA:BB'""")
    c.js("window.__ISLAMIC_OTA__.checkNow()")
    c.wait("!document.getElementById('ota-update-bar')")
    c.call("Page.removeScriptToEvaluateOnNewDocument", identifier=init["identifier"])
    print("PASS desktop draft, selection and equal-version OTA")


def tv(c, origin):
    c.call("Page.navigate", url=origin + "/index.html?demo=1&lang=en&qa=tv#scholars")
    c.wait("!!document.querySelector('#sl-q')")
    c.js(source("android-tv-app/tv-input.js"))
    c.js("""const field = document.querySelector('#sl-q');
        field.focus(); field.value='Ramadan'; field.dispatchEvent(new Event('input'));
        dispatchTvKey(13,true,false); dispatchTvKey(13,false,false);""")
    c.wait("document.activeElement!==field && !!document.querySelector('[data-action=slPlay]')")
    print("PASS Android TV Enter on scholar search")


def phone_sanctuary(c, origin=None):
    c.call("Emulation.setDeviceMetricsOverride", width=390, height=718, mobile=True, deviceScaleFactor=2)
    c.call("Emulation.setTouchEmulationEnabled", enabled=True, maxTouchPoints=5)
    init = c.call("Page.addScriptToEvaluateOnNewDocument", source="""
        window.tvModeOpened = 0;
        window.sanctuaryGpsRequests = 0;
        window.IslamicAndroid = {
          hasPairedTv: () => false,
          openTvMode: () => { window.tvModeOpened++; },
          setSanctuaryAppearance: () => {},
          requestSanctuaryGps: () => { window.sanctuaryGpsRequests++; },
          openExternalUrl: () => true
        };
    """)
    try:
        with tempfile.TemporaryDirectory() as stage_tmp:
            phone_www = stage_assets(Path(stage_tmp) / "www")
            with serve_dir(phone_www) as phone_origin:
                c.call("Page.navigate", url=phone_origin + "/index.html?demo=1&lang=en")
                c.wait(
                    "window.__PHONE_TEXT_MUSHAF__ === true && "
                    "window.__ISLAMIC_APP__?.v53.ready() && "
                    "!!(window.PhoneShell && PhoneShell.active())"
                )
                c.wait("""(() => {
                    const stage = document.getElementById('stage');
                    const rect = stage.getBoundingClientRect();
                    const btn = document.querySelector('#room-home .pn-h-tv');
                    return stage.classList.contains('is-mobile-portrait') &&
                        getComputedStyle(stage).transform === 'none' &&
                        rect.width <= 390.5 &&
                        btn && btn.offsetWidth > 0 && btn.offsetHeight > 0;
                })()""")
                # v6.4 phone shell: Home's TV button and the app-bar TV chip on the other tabs both open the native TV mode in one tap.
                c.js("document.querySelector('#room-home .pn-h-tv').click()")
                c.wait("window.tvModeOpened === 1")
                c.js("PhoneShell.tab('quran');document.querySelector('#pn-quran .pn-tvchip').click()")
                c.wait("window.tvModeOpened === 2")
                # The legacy dock and TV-preview toggle stay out of the phone shell.
                c.wait("""(() => {
                    const hidden = el => !el || getComputedStyle(el).display === 'none';
                    return hidden(document.getElementById('mobile-tv-toggle')) && hidden(document.getElementById('dock'));
                })()""")

                # Simulate hidden-to-visible WebView resize (0x0 -> 390x718) without losing portrait layout.
                c.js("""(() => {
                    const wDesc = Object.getOwnPropertyDescriptor(window, 'innerWidth');
                    const hDesc = Object.getOwnPropertyDescriptor(window, 'innerHeight');
                    Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => 0 });
                    Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 0 });
                    window.dispatchEvent(new Event('resize'));
                    if (wDesc) Object.defineProperty(window, 'innerWidth', wDesc); else delete window.innerWidth;
                    if (hDesc) Object.defineProperty(window, 'innerHeight', hDesc); else delete window.innerHeight;
                    window.dispatchEvent(new Event('resize'));
                })()""")
                c.wait("""(() => {
                    const stage = document.getElementById('stage');
                    return stage.classList.contains('is-mobile-portrait') &&
                        getComputedStyle(stage).transform === 'none' &&
                        stage.getBoundingClientRect().width <= 390.5;
                })()""")

                # 1. Mushaf: offline text page renders cleanly, single page (#page-left hidden, no range),
                #    and .m-loadstate stays hidden after 1.5s.
                c.js("__ISLAMIC_APP__.phone.showRoom('mushaf')")
                c.wait("""(() => {
                    const room = document.getElementById('room-mushaf');
                    const paper = document.querySelector('#room-mushaf .phone-page');
                    return room && room.classList.contains('is-active') &&
                        paper && paper.querySelectorAll('.ayah-poly').length > 0;
                })()""")
                time.sleep(1.5)
                mushaf_state = c.js("""(() => {
                    const paper = document.querySelector('#room-mushaf .phone-page');
                    const verses = paper ? paper.querySelector('.phone-verses') : null;
                    const left = document.getElementById('page-left');
                    const pages = document.getElementById('m-pages');
                    const loadState = document.querySelector('#room-mushaf .m-loadstate');
                    const leftHidden = !left || left.offsetWidth === 0 || getComputedStyle(left).display === 'none';
                    const pagesText = pages ? pages.textContent.trim() : '';
                    const loadVisible = !!(loadState && !loadState.hidden && loadState.offsetWidth > 0 &&
                        getComputedStyle(loadState).display !== 'none' &&
                        getComputedStyle(loadState).visibility !== 'hidden');
                    return {
                        ayahCount: paper ? paper.querySelectorAll('.ayah-poly').length : 0,
                        fontSize: verses ? parseFloat(getComputedStyle(verses).fontSize) : 0,
                        leftHidden,
                        pagesText,
                        hasRange: /[-–—]/.test(pagesText),
                        loadVisible
                    };
                })()""")
                if (not mushaf_state or mushaf_state["ayahCount"] <= 0 or not mushaf_state["leftHidden"] or
                        not mushaf_state["pagesText"] or mushaf_state["hasRange"] or
                        mushaf_state["loadVisible"] or mushaf_state["fontSize"] < 18):
                    raise RuntimeError(f"Phone Mushaf regression: {mushaf_state}")

                # 2. Channels: Local Content Studio + Phone LG TV hub visible, TV-only apps & satellite hidden,
                #    and clicking the phone LG TV button invokes IslamicAndroid.openTvMode().
                c.js("__ISLAMIC_APP__.phone.showRoom('channels')")
                c.wait("""(() => {
                    const room = document.getElementById('room-channels');
                    const hub = document.querySelector('#pc-hub-wrap, .pc-hub-wrap, .pc-hub');
                    const tvBtn = document.querySelector('.pc-tvcard .pc-tv-primary .pc-btn');
                    return room && room.classList.contains('is-active') &&
                        hub && hub.offsetWidth > 0 && hub.offsetHeight > 0 &&
                        tvBtn && tvBtn.offsetWidth > 0;
                })()""")
                channels_state = c.js("""(() => {
                    const isHidden = el => !el || el.offsetWidth === 0 || getComputedStyle(el).display === 'none';
                    const hub = document.querySelector('#pc-hub-wrap, .pc-hub-wrap, .pc-hub');
                    const apps = document.getElementById('apps-row');
                    const sat = document.getElementById('sat-grid');
                    const satTools = document.querySelector('#room-channels .sat-tools');
                    const legacyApps = document.getElementById('ch-apps');
                    const legacySat = document.getElementById('ch-sat');
                    return {
                        pcMode: document.body.classList.contains('is-pc-mode'),
                        hubVisible: !!(hub && hub.offsetWidth > 0 && hub.offsetHeight > 0),
                        appsHidden: isHidden(apps) && isHidden(legacyApps),
                        satHidden: isHidden(sat) && isHidden(satTools) && isHidden(legacySat)
                    };
                })()""")
                if (not channels_state or not channels_state["pcMode"] or not channels_state["hubVisible"] or
                        not channels_state["appsHidden"] or not channels_state["satHidden"]):
                    raise RuntimeError(f"Phone Channels regression: {channels_state}")
                c.js("document.querySelector('.pc-tvcard .pc-tv-primary .pc-btn').click()")
                c.wait("window.tvModeOpened === 3")

                # 3. Soft keyboard resize (390x360, height < width): portrait mode must stay active.
                c.call("Emulation.setDeviceMetricsOverride", width=390, height=360, mobile=True, deviceScaleFactor=2)
                c.js("window.dispatchEvent(new Event('resize'))")
                c.wait("""(() => {
                    const stage = document.getElementById('stage');
                    return window.innerWidth === 390 && window.innerHeight === 360 &&
                        stage.classList.contains('is-mobile-portrait') &&
                        document.documentElement.classList.contains('is-mobile-portrait') &&
                        getComputedStyle(stage).transform === 'none';
                })()""")
                c.call("Emulation.setDeviceMetricsOverride", width=390, height=718, mobile=True, deviceScaleFactor=2)
                c.js("window.dispatchEvent(new Event('resize'))")
                print("PASS phone sanctuary bundle (390x718), Mushaf single-page offline, Channels hub & IME resize")
                c.call("Page.navigate", url="about:blank")
    finally:
        c.call("Page.removeScriptToEvaluateOnNewDocument", identifier=init["identifier"])
        c.call("Emulation.setTouchEmulationEnabled", enabled=False)
        c.call("Emulation.setDeviceMetricsOverride", width=1920, height=1080, mobile=False, deviceScaleFactor=1)


def main():
    chrome = find_chrome()
    if not chrome:
        raise RuntimeError("Set CHROME to a Chrome/Chromium executable")
    with tempfile.TemporaryDirectory() as temp, serve() as origin, browser(chrome, temp, True) as c:
        c.call("Emulation.setDeviceMetricsOverride", width=1920, height=1080, mobile=False, deviceScaleFactor=1)
        studio(c, origin)
        desktop(c, origin)
        tv(c, origin)
        phone_sanctuary(c, origin)
        if any(e["kind"] in ("console", "exception") for e in c.events):
            raise RuntimeError("Browser error during platform smoke checks")


if __name__ == "__main__":
    main()
