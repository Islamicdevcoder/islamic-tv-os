#!/usr/bin/env python3
"""Run from the repository root with python tools/qa_e2e_smoke.py.

Requires Chrome/Chromium (optional CHROME path) and websocket-client, like
qa_contrast.py. Uses a temporary profile, ephemeral loopback ports and CDP
fixtures for external media/images. No live streams, TV or sign-in required.
Exits nonzero on a failed check, console.error or uncaught exception.
"""
import base64
import io
import json
import os
from pathlib import Path
import tempfile
import time
import wave

from qa_contrast import CDP, find_chrome
from qa_full_matrix import browser, serve


def wav_fixture():
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setparams((1, 1, 8000, 0, "NONE", ""))
        out.writeframes(b"\x80" * 80000)
    return buf.getvalue()


class Smoke(CDP):
    def __init__(self, url):
        super().__init__(url)
        self.errors = []
        self.wav = wav_fixture()

    def send(self, method, params=None):
        # Pump events even during navigation. Fixture replies need no round trip.
        self.seq += 1
        self.ws.send(json.dumps(dict(id=self.seq, method=method, params=params or {})))
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == self.seq:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg["result"]
            event, p = msg.get("method"), msg.get("params", {})
            if event == "Runtime.exceptionThrown" or (event == "Runtime.consoleAPICalled" and p["type"] == "error"):
                self.errors.append(p)
            elif event == "Fetch.requestPaused":
                kind = p["resourceType"]
                mime, data = "application/json", b"{}"
                if kind == "Media":
                    mime, data = "audio/wav", self.wav
                elif kind == "Image":
                    mime, data = "image/svg+xml", b'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"/>'
                headers = [{"name": "Content-Type", "value": mime}, {"name": "Access-Control-Allow-Origin", "value": "*"}]
                reply = dict(requestId=p["requestId"], responseCode=200, responseHeaders=headers,
                             body=base64.b64encode(data).decode())
                self.ws.send(json.dumps(dict(id=0, method="Fetch.fulfillRequest", params=reply)))

    def check(self, expr, timeout=8):
        end = time.monotonic() + timeout
        while True:
            ok = self.eval(f"Boolean({expr})")
            if self.errors:
                raise AssertionError(self.errors)
            if ok:
                return
            if time.monotonic() >= end:
                raise AssertionError("Timed out waiting for " + expr)
            time.sleep(.06)

    def click(self, selector):
        sel = json.dumps(selector)
        self.check(f"q({sel})?.offsetWidth > 0")
        if selector == "#gnp-stop":
            # Exercise hit testing too, so an overlay blocking the player fails the smoke test.
            point = self.eval(f"""(() => {{const r=q({sel}).getBoundingClientRect();
                return {{x:r.x+r.width/2, y:r.y+r.height/2}}}})()""")
            for kind in ("mousePressed", "mouseReleased"):
                self.send("Input.dispatchMouseEvent", dict(type=kind, button="left", clickCount=1, **point))
        else:
            self.eval(f"q({sel}).click()")

    def recitations(self):
        """Quran section, recitations and radio side."""
        self.click('.dock-tab[data-arg="quran"]')
        self.click('.room.is-active .dt-seg [data-arg="audio"]')
        self.check("q('#room-audio.is-active')")

    def key(self, name, code):
        for kind in ("rawKeyDown", "keyUp"):
            self.send("Input.dispatchKeyEvent", dict(type=kind, key=name, code=name, windowsVirtualKeyCode=code))

    def exercise(self, origin):
        self.send("Page.enable")
        self.send("Runtime.enable")
        self.send("Emulation.setDeviceMetricsOverride", dict(width=1920, height=1080, mobile=False, deviceScaleFactor=1))
        self.send("Fetch.enable", {"patterns": [{"urlPattern": "https://*"}]})
        self.send("Page.addScriptToEvaluateOnNewDocument", {"source": """
          (() => {
            // Pin a deterministic mid-morning Cairo clock (10:00 EET) so CI never flakes during live Adhan/Iqama banner windows.
            const OrigDate = Date;
            const baseMs = OrigDate.UTC(2026, 5, 15, 7, 0, 0);
            const t0 = performance.now();
            const fixedNow = () => Math.floor(baseMs + (performance.now() - t0));
            class MockDate extends OrigDate {
              constructor(...args) { super(...(args.length ? args : [MockDate.now()])); }
              static now() { return fixedNow(); }
            }
            window.Date = MockDate;
          })();
          window.q = s => document.querySelector(s);
          window.all = s => Array.from(document.querySelectorAll(s));
          window.opened = [];
          window.open = url => { opened.push(url); return {}; };
          window.players = new Set();
          const play = HTMLMediaElement.prototype.play;
          HTMLMediaElement.prototype.play = function() { players.add(this); return play.call(this); };
          window.state = () => AudioEngine.getState();
          window.silent = () => [...players].every(el => el.paused);
        """})
        ready = "window.__ISLAMIC_APP__?.v53.ready()"
        self.send("Page.navigate", {"url": origin + "/?demo=1&lang=en#scholars"})
        self.check(ready)
        self.click('[data-action="slOpen"][data-arg="huwayni"]')
        self.check("q('.hlib-card') && q('#sl-lib-scroll').scrollTop === 0")
        self.click(".hlib-card")
        self.check("""all('.hlib-ep').length > 1 && all('.hlib-ep').every(row =>
            row.querySelector('.hlib-ep-thumb img')?.src.includes('/vi/' + row.dataset.vid + '/')) &&
            q('.hlib-ep-thumb img').naturalWidth > 0 && q('.hlib-ep-play').offsetWidth > 0""")
        self.key("Escape", 27)
        self.check("q('.hlib-card') && !q('.hlib-ep') && q('[data-action=\"slRadio\"]')?.offsetWidth > 0")
        print("PASS scholar and series thumbnails")
        stopped = "!state().active && !state().playing && !state().loading && silent() && q('#global-np').hidden"
        for selector, mode in [('[data-action="slRadio"]', 'radio'), ('.radio-card', 'radio'), ('#pl-go', 'surah')]:
            if selector == '.radio-card':
                self.recitations()
            for stop in (selector, "#gnp-stop"):
                self.click(selector)
                self.check(f"state().mode === '{mode}' && state().playing && !silent() && !q('#global-np').hidden")
                self.click(stop)
                self.check(stopped)
            print("PASS same control and global stop", selector)
        self.click(".radio-card")
        self.check("state().playing && !silent()")
        self.eval("__ISLAMIC_APP__.v54.setFocus(all('#audio-listen [data-focusable]').filter(e => e.offsetWidth).pop())")
        self.key("ArrowDown", 40)
        self.check("q('#global-np .is-focused')")
        self.key("ArrowDown", 40)
        self.check("q('.dock-tab.is-focused')")
        self.key("ArrowUp", 38)
        self.check("q('#gnp-toggle.is-focused')")
        self.key("Enter", 13)
        self.check("silent() && !state().playing")
        self.key("ArrowRight", 39)
        self.check("q('#gnp-stop.is-focused')")
        self.key("Enter", 13)
        self.check(stopped + " && q('.room.is-active .is-focused')")
        print("PASS player D-pad and focus return")

        self.click(".radio-card")
        self.check("""state().playing && state().radioId === 'cairo' &&
            q('.radio-card b').textContent === 'Holy Quran Radio, Cairo'""")
        self.eval("""window.radioSrc = q('#tvAudio').currentSrc;
            window.radioStarts = 0;
            q('#tvAudio').addEventListener('loadstart', () => radioStarts++)""")
        self.click('.dock-tab[data-arg="home"]')
        self.click('[data-action="settings"]')
        self.click('[data-action="setLang"][data-arg="fr"]')
        self.click('#settings-modal [data-action="closeModal"]')
        self.recitations()
        self.check("""q('.radio-card.is-current b')?.textContent === 'Radio du Saint Coran, Le Caire' &&
            q('#gnp-title').textContent === q('.radio-card b').textContent &&
            state().playing && state().radioId === 'cairo' && !silent() &&
            q('#tvAudio').currentSrc === radioSrc && radioStarts === 0""")
        print("PASS language switch updates the playing station without reloading")

        self.click('.dock-tab[data-arg="home"]')
        self.click('[data-action="settings"]')
        self.eval("""window.realNow = Date.now;
            window.fajr = __ISLAMIC_APP__.v53.schedule().T0[0];
            Date.now = () => fajr - 900000;
            window.adhanEvents = [];
            addEventListener('islamic:adhan', e => adhanEvents.push(e.detail))""")
        self.click('[data-action="toggleAdhan"]')
        self.check("!q('#toast').textContent.includes('hors ligne')")
        self.click('#settings-modal [data-action="closeModal"]')
        self.eval("Date.now = () => fajr + 2000")
        self.recitations()
        self.check("""!TvBridge.isCompanionReachable() && state().mode === 'adhan' &&
            state().playing && !state().radioId && !q('.radio-card.is-current') &&
            q('#tvAudio').currentSrc === 'https://www.islamcan.com/audio/adhan/azan20.mp3' &&
            !q('#tvAudio').paused && [...players].filter(el => !el.paused).length === 1 &&
            !q('#global-np').hidden && q('#gnp-title').textContent === "C'est l'heure de la prière de Fajr" &&
            adhanEvents.length === 1 && adhanEvents[0].label === q('#gnp-title').textContent""")
        self.click("#gnp-stop")
        self.check(stopped)
        self.eval("Date.now = realNow; __ISLAMIC_APP__.setLang('en')")
        print("PASS scheduled standalone Adhan replaces radio and stops cleanly")

        self.eval("window.firstStation = q('.radio-card b').textContent; window.count = all('.radio-card').length")
        self.click('.dock-tab[data-arg="home"]')
        self.click('[data-action="settings"]')
        self.click('#set-content [data-action="dtContent"]')
        self.click(".pc-studio-tabs button:nth-child(3)")
        self.check("all('.pc-switch.is-on').length === count")
        self.eval("q('.pc-switch').focus()")
        self.key("Enter", 13)
        self.check("""all('.pc-switch.is-on').length === count - 1 && !q('.pc-switch').classList.contains('is-on')
                   && !opened.length && q('#content-modal.is-open')""")
        self.click('#content-modal [data-action="closeModal"]')
        self.click('#settings-modal [data-action="closeModal"]')
        self.recitations()
        hidden = "all('.radio-card').length === count - 1 && all('.radio-card b').every(b => b.textContent !== firstStation)"
        self.check(hidden + " && !opened.length && location.hash === '#audio'")
        station, count = self.eval("[firstStation, count]")
        self.send("Page.reload")
        self.check(ready + " && typeof firstStation === 'undefined'")
        self.eval(f"window.firstStation = {json.dumps(station)}; window.count = {count}")
        self.check(hidden + " && q('#room-audio.is-active') && q('#nd-qs-cairo').hidden")
        print("PASS Studio Enter, hidden station and reload")

        # The TV Remote window opens from Settings; the D-pad must reach its address field.
        self.click('.dock-tab[data-arg="home"]')
        self.click('[data-action="settings"]')
        self.click('#set-tvstudio [data-action="openTvStudio"]')
        self.check("q('#tv-picker-modal.is-open #tvp-ip')")
        self.eval("__ISLAMIC_APP__.v54.setFocus(q('#tv-picker-modal [data-action=closeModal], #tvp-close'))")
        for _ in range(8):
            if self.eval("Boolean(q('#tvp-body .is-focused'))"):
                break
            self.key("ArrowDown", 40)
            time.sleep(.05)
        self.check("q('#tvp-body .is-focused')")
        print("PASS D-pad reaches the TV Remote window")

        # fable-001 / opus-005: on TV Home, ArrowDown from any quick-link card reaches the dock within 3 presses
        # (the focused card's 4px lift must not make same-row cards count as "below").
        for lang in ("ar", "en"):
            self.send("Page.navigate", {"url": origin + f"/?demo=1&lang={lang}&theme=royal-navy"})
            self.check(ready + " && all('#quick-launch .ql-card').length > 1")
            self.check("!q('#stage').classList.contains('is-mobile-portrait')")
            for i in range(self.eval("all('#quick-launch .ql-card').length")):
                self.eval(f"__ISLAMIC_APP__.v54.setFocus(all('#quick-launch .ql-card')[{i}])")
                time.sleep(.45)  # let the focus lift finish, as on a TV where presses are seconds apart
                for _ in range(3):
                    self.key("ArrowDown", 40)
                    time.sleep(.3)
                    if self.eval("Boolean(q('#quick-launch .ql-card.is-focused'))"):
                        raise AssertionError(f"ArrowDown from quick-link card {i} ({lang}) stayed in the card row")
                    if self.eval("Boolean(q('[data-zone=\"dock\"].is-focused'))"):
                        break
                self.check("q('[data-zone=\"dock\"].is-focused')", timeout=2)
        print("PASS TV Home D-pad Down from every quick-link card reaches the dock")

    def exercise_phone_portrait(self, origin):
        self.send("Page.enable")
        self.send("Runtime.enable")
        self.send("Emulation.setDeviceMetricsOverride", dict(width=390, height=844, mobile=True, deviceScaleFactor=2))
        self.send("Emulation.setTouchEmulationEnabled", dict(enabled=True, maxTouchPoints=5))
        self.send("Fetch.enable", {"patterns": [{"urlPattern": "https://*"}]})
        self.send("Page.addScriptToEvaluateOnNewDocument", {"source": """
          (() => {
            // Pin a deterministic mid-morning Cairo clock (10:00 EET) so CI never flakes during live Adhan/Iqama banner windows.
            const OrigDate = Date;
            const baseMs = OrigDate.UTC(2026, 5, 15, 7, 0, 0);
            const t0 = performance.now();
            const fixedNow = () => Math.floor(baseMs + (performance.now() - t0));
            class MockDate extends OrigDate {
              constructor(...args) { super(...(args.length ? args : [MockDate.now()])); }
              static now() { return fixedNow(); }
            }
            window.Date = MockDate;
          })();
          window.q = s => document.querySelector(s);
          window.all = s => Array.from(document.querySelectorAll(s));
          window.players = new Set();
          const play = HTMLMediaElement.prototype.play;
          HTMLMediaElement.prototype.play = function() { players.add(this); return play.call(this); };
          window.state = () => AudioEngine.getState();
          window.silent = () => [...players].every(el => el.paused);
        """})
        self.send("Page.navigate", {"url": origin + "/?demo=1&lang=en"})
        ready = "window.__ISLAMIC_APP__?.v53.ready()"
        self.check(ready)
        self.check("""q('#stage')?.classList.contains('is-mobile-portrait') &&
            document.documentElement.scrollWidth <= window.innerWidth""")
        # fable-010: no D-pad ring on a touch phone until a key is pressed.
        self.check("!q('.is-focused')")

        # v6.4 phone shell: the overflow menu opens and closes without horizontal overflow.
        self.check("window.PhoneShell?.active() && !!q('#room-home .pn-tb')")
        self.click('#room-home [data-pn="menu"]')
        self.check("""q('#pn-menu')?.classList.contains('open') &&
            q('#room-home [data-pn="menu"]')?.getAttribute('aria-expanded') === 'true' &&
            document.documentElement.scrollWidth <= window.innerWidth""")
        # fable-002: the TV-preview toggle is not offered on a touch phone.
        self.check("!q('#mobile-tv-toggle')?.isConnected")
        self.click('#pn-scrim')
        self.check("""!q('#pn-menu')?.classList.contains('open') &&
            q('#room-home [data-pn="menu"]')?.getAttribute('aria-expanded') === 'false'""")

        # Scholars room renders cleanly on portrait mobile behind the bottom bar.
        self.click('#pn-nav [data-arg="scholars"]')
        self.check("""q('#room-youtube.is-active') && q('.sl-card')?.offsetWidth > 0 &&
            document.documentElement.scrollWidth <= window.innerWidth""")

        # Radio play and stop from the Quran tab and the mini player.
        stopped = "!state().active && !state().playing && !state().loading && silent() && q('#pn-mini').hidden"
        self.click('#pn-nav [data-arg="quran"]')
        self.click('#pn-quran [data-pn="quranSeg"][data-arg="radio"]')
        self.check("q('#pn-quran:not([hidden]) [data-pn=\"radio\"]')?.offsetWidth > 0")
        self.click('#pn-quran [data-pn="radio"]')
        self.check("state().mode === 'radio' && state().playing && !silent() && !q('#pn-mini').hidden")
        self.click('#pn-mini [data-pn="miniStop"]')
        self.check(stopped)

        # Language switch to Arabic RTL and back to English LTR keeps portrait layout overflow-free.
        self.click('#pn-nav [data-arg="home"]')
        self.check("q('#room-home')?.offsetWidth > 0")
        self.click('#room-home [data-pn="menu"]')
        self.click('#pn-menu [data-pn="settings"]')
        self.click('#pn-settings [data-pn="langSheet"]')
        self.click('#pn-sheet [data-pn="lang"][data-arg="ar"]')
        self.check("document.documentElement.lang === 'ar' && document.documentElement.dir === 'rtl'")
        self.click('#pn-settings [data-pn="back"]')
        self.check("""q('#stage')?.classList.contains('is-mobile-portrait') &&
            document.documentElement.scrollWidth <= window.innerWidth""")
        self.eval("__ISLAMIC_APP__.setLang('en')")
        self.check("""document.documentElement.lang === 'en' && document.documentElement.dir === 'ltr' &&
            document.documentElement.scrollWidth <= window.innerWidth""")
        print("PASS phone portrait (390x844) shell menu, Scholars, Quran radio and language switch")

        # opus-003 / fable-003: a coarse-pointer phone keeps the touch layout in landscape, whether it is
        # rotated after boot or boots sideways, and never gets the scaled 1920x1080 stage.
        phone = """q('#stage')?.classList.contains('is-mobile-portrait') &&
            document.documentElement.hasAttribute('data-mobile-ux') &&
            getComputedStyle(q('#stage')).transform === 'none' &&
            matchMedia('(pointer: coarse)').matches &&
            document.documentElement.scrollWidth <= window.innerWidth"""
        self.send("Emulation.setDeviceMetricsOverride", dict(width=844, height=390, mobile=True, deviceScaleFactor=2))
        self.check("innerWidth === 844 && " + phone)
        self.send("Page.navigate", {"url": origin + "/?demo=1&lang=ar"})
        self.check(ready + " && innerWidth === 844 && " + phone + " && !q('.is-focused')")
        self.check("!q('#mobile-tv-toggle')?.isConnected")
        # Any key brings the ring back. A synthetic Shift keeps focus and scroll still, so no thumbnail loads are
        # left paused in the Fetch fixture when the browser closes.
        self.eval("document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Shift', bubbles: true}))")
        self.check("q('.is-focused')")
        self.send("Emulation.setDeviceMetricsOverride", dict(width=390, height=844, mobile=True, deviceScaleFactor=2))
        self.check("innerWidth === 390 && " + phone)
        print("PASS phone landscape (844x390) keeps the touch layout, rotation both ways, no TV preview toggle")

        # TV platforms never get the phone layout, even with touch at the Android TV WebView size (960x540).
        init = self.send("Page.addScriptToEvaluateOnNewDocument", {"source":
            "window.AndroidTV = {listInstalledApps: () => [], launchApp: () => false};"})
        self.send("Emulation.setDeviceMetricsOverride", dict(width=960, height=540, mobile=True, deviceScaleFactor=1))
        self.send("Page.navigate", {"url": origin + "/?demo=1&lang=en"})
        self.check(ready + """ && innerWidth === 960 && !q('#stage').classList.contains('is-mobile-portrait') &&
            !document.documentElement.hasAttribute('data-mobile-ux') && q('#stage').style.transform.includes('scale')""")
        self.send("Page.removeScriptToEvaluateOnNewDocument", {"identifier": init["identifier"]})
        self.send("Page.navigate", {"url": "about:blank"})
        print("PASS Android TV bridge at 960x540 with touch keeps the TV stage")


def main():
    chrome = os.environ.get("CHROME") or find_chrome()
    if not chrome:
        raise RuntimeError("Set CHROME to a Chrome/Chromium executable")
    flags = ("--remote-allow-origins=*", "--autoplay-policy=no-user-gesture-required")
    with serve() as origin, tempfile.TemporaryDirectory() as profiles:
        tv_dir = Path(profiles) / "tv"
        phone_dir = Path(profiles) / "phone"
        tv_dir.mkdir(parents=True, exist_ok=True)
        phone_dir.mkdir(parents=True, exist_ok=True)
        with browser(chrome, tv_dir, client_class=Smoke, flags=flags) as client:
            client.exercise(origin)
        with browser(chrome, phone_dir, client_class=Smoke, flags=flags) as client:
            client.exercise_phone_portrait(origin)


if __name__ == "__main__":
    main()
