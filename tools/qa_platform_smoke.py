#!/usr/bin/env python3
"""Offline regression checks for native bridge scripts using the matrix's disposable Chrome."""
import json
from pathlib import Path
import tempfile

from qa_contrast import find_chrome
from qa_full_matrix import browser, serve

ROOT = Path(__file__).resolve().parents[1]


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
    c.call("Page.navigate", url=origin + "/index.html?demo=1&lang=en#channels")
    c.wait("window.finishScan && document.querySelectorAll('.pc-tvform input').length===3")
    c.js("""window.fields = [...document.querySelectorAll('.pc-tvform input')];
        fields.forEach((e,i)=>e.value=['Draft','127.0.','AA:BB'][i]);
        fields[2].focus(); fields[2].setSelectionRange(1,4); finishScan();""")
    c.wait("!document.querySelector('.pc-scan.is-busy')")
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


def main():
    chrome = find_chrome()
    if not chrome:
        raise RuntimeError("Set CHROME to a Chrome/Chromium executable")
    with tempfile.TemporaryDirectory() as temp, serve() as origin, browser(chrome, temp, True) as c:
        c.call("Emulation.setDeviceMetricsOverride", width=1920, height=1080, mobile=False, deviceScaleFactor=1)
        studio(c, origin)
        desktop(c, origin)
        tv(c, origin)
        if any(e["kind"] in ("console", "exception") for e in c.events):
            raise RuntimeError("Browser error during platform smoke checks")


if __name__ == "__main__":
    main()
