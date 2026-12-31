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


TV_STUB = r"""(() => {
  const last = (args, v) => { const f = args[args.length - 1]; if (typeof f === 'function') setTimeout(() => f(null, v), 5); };
  const store = {}, tv = window.tv = { asked: 0, waiting: [], opened: [], urls: [], events: [] };
  window.q = s => document.querySelector(s); window.all = s => [...document.querySelectorAll(s)]; window.app = () => __ISLAMIC_APP__;
  if (/palm=1/.test(location.search)) window.PalmServiceBridge = function () {
    this.cancel = () => {};
    this.call = (uri, args) => { if (/applicationManager\/launch/.test(uri)) { tv.opened.push(['browser']); tv.urls.push(String(args)); } setTimeout(() => this.onservicecallback && this.onservicecallback('{"returnValue":true}'), 5); };
  };
  if (!/glass=0/.test(location.search)) window.Glasshouse = { storage: { get(k) { last(arguments, store[k] == null ? null : store[k]); }, set(k, v) { store[k] = v; last(arguments, true); } },
    catalogue() { last(arguments, { apps: [], inputs: [{ id: 'tv', title: 'TV' }] }); },
    channels(f) { tv.asked++; tv.waiting.push(f); },
    open(kind, id) { tv.opened.push([kind, id]); last(arguments, true); }, lgHome() { last(arguments, true); }, onChanged() {}, onCovered() {}, onHome() {} };
  window.EventSource = function () { tv.events.push(this); this.close = () => {}; this.addEventListener = () => {}; };
  const real = window.fetch.bind(window);
  // The companion's own content (guide order, hidden channels) reaches the app a moment after the page: with
  // content=held, only when the test calls tv.sendContent(more). A sheikh called qa-content shows that it was applied.
  const content = more => JSON.stringify({ ok: true, custom: Object.assign({ customSheikhs: [{ id: 'qa-content', channelId: 'UCqa', name: 'QA' }] }, more) });
  const held = /content=held/.test(location.search) ? new Promise(send => { tv.sendContent = send; }) : Promise.resolve();
  window.fetch = (u, o) => {
    const url = new URL(typeof u === 'string' ? u : u.url, location.href), custom = url.pathname === '/api/custom';
    if (url.port !== '8085') return real(u, o);
    return (custom ? held : Promise.resolve()).then(more => new Response(custom ? content(more) : '{"ok":true}', { headers: { 'Content-Type': 'application/json' } }));
  };
})();"""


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

    def radios(self):
        """Live, which holds the radios under the channels."""
        self.click('.dock-tab[data-arg="live"]')
        self.check("q('#room-channels.is-active') && q('#room-channels .radio-card')?.offsetWidth")

    def recitations(self):
        """Quran section, recitations side."""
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
                self.radios()
            elif mode == 'surah':
                self.recitations()
            for stop in (selector, "#gnp-stop"):
                self.click(selector)
                self.check(f"state().mode === '{mode}' && state().playing && !silent() && !q('#global-np').hidden")
                self.click(stop)
                self.check(stopped)
            print("PASS same control and global stop", selector)
        self.radios()
        self.click(".radio-card")
        self.check("state().playing && !silent()")
        self.eval("__ISLAMIC_APP__.v54.setFocus(all('#live-radio [data-focusable]').filter(e => e.offsetWidth).pop())")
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
        self.radios()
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
        self.radios()
        self.check("""!TvBridge.isCompanionReachable() && state().mode === 'adhan' &&
            state().playing && !state().radioId && !q('.radio-card.is-current') &&
            q('#tvAudio').currentSrc === 'https://www.islamcan.com/audio/adhan/azan20.mp3' &&
            !q('#tvAudio').paused && [...players].filter(el => !el.paused).length === 1 &&
            !q('#global-np').hidden && q('#gnp-title').textContent === "C'est l'heure de la prière de Fajr" &&
            adhanEvents.length === 1 && adhanEvents[0].label === q('#gnp-title').textContent""")
        self.eval("q('#tvAudio').dispatchEvent(new Event('error'))")
        self.check("state().mode === 'adhan' && state().playing && q('#tvAudio').currentSrc.endsWith('/assets/adhan/fajr.mp3')")
        print("PASS the Adhan plays from the app itself when its site cannot be reached")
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
        self.radios()
        hidden = "all('.radio-card').length === count - 1 && all('.radio-card b').every(b => b.textContent !== firstStation)"
        self.check(hidden + " && !opened.length && location.hash === '#channels'")
        station, count = self.eval("[firstStation, count]")
        self.send("Page.reload")
        self.check(ready + " && typeof firstStation === 'undefined'")
        self.eval(f"window.firstStation = {json.dumps(station)}; window.count = {count}")
        self.check(hidden + " && q('#room-channels.is-active') && q('#nd-qs-cairo').hidden")
        print("PASS Studio Enter, hidden station and reload")

        # The TV Remote window opens from Settings; the D-pad must reach its address field.
        self.click('.dock-tab[data-arg="home"]')
        self.click('[data-action="settings"]')
        self.click('#set-tvstudio [data-action="openTvStudio"]')
        self.check("q('#tv-picker-modal.is-open #tvp-ip')")
        self.eval("__ISLAMIC_APP__.v54.setFocus(q('#tv-picker-modal [data-action=closeModal], #tvp-close'))")
        for _ in range(8):
            if self.eval("Boolean(q('#tvp-ip.is-focused'))"):
                break
            self.key("ArrowDown", 40)
            time.sleep(.05)
        self.check("q('#tvp-ip.is-focused')")
        print("PASS D-pad reaches the TV Remote window's address field")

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

    def exercise_rooted_tv(self, origin):
        """A rooted LG TV with a stand-in launcher whose channel lookup answers only when the test says so."""
        good = '[{"id":"c4","number":4,"title":"SAUDI CH For Quran HD","radio":false},{"id":"c16","number":16,"title":"AL RAHMA","radio":false}]'
        ready = "window.__ISLAMIC_APP__?.v53.ready() && __ISLAMIC_APP__.phone?.settingsReady() && document.readyState === 'complete'"
        self.send("Page.enable")
        self.send("Runtime.enable")
        self.send("Emulation.setDeviceMetricsOverride", dict(width=1920, height=1080, mobile=False, deviceScaleFactor=1))
        self.send("Fetch.enable", {"patterns": [{"urlPattern": "https://*"}]})
        self.send("Page.addScriptToEvaluateOnNewDocument", {"source": TV_STUB})

        def load(palm, room, glass=1, extra=""):
            self.send("Page.navigate", {"url": "about:blank"})
            self.send("Page.navigate", {"url": origin + f"/?demo=1&lang=en&theme=royal-navy&palm={int(palm)}&glass={glass}{extra}"})
            self.check(ready)
            # The app looks the channels up again when content arrives after a failed lookup (checked on its own below).
            # Everything else counts lookups, so it starts once the content is in.
            if glass and "content=held" not in extra:
                self.check("app().v54.sheikh('qa-content')", timeout=20)
            self.eval(f"app().v54.showRoom('{room}'); 1")
            if glass and room != "home":
                self.check("tv.waiting.length === 1")

        def answer(js):
            self.eval(f"tv.waiting.splice(0).forEach(f => f({js})); 1")

        def ok_on(name):
            self.eval(f"app().v54.setFocus(all('.room.is-active .ch-card, .room.is-active .sat-item').find(e => e.textContent.includes('{name}')))")
            self.key("Enter", 13)

        def ok_on_makkah():
            ok_on("Holy Quran Channel")
        fail, ok = "new Error('tuner')", "null, " + good
        items = "q('#picker-modal.is-open') && all('#picker-grid .pk-item').map(e => e.innerText.trim()).join()"

        for palm in (True, False):  # with and without webOS's own bridge, which can open LG's browser
            # OK while the lookup is pending waits for it, and then opens the dish channel, never the TV's browser.
            load(palm, "channels")
            ok_on_makkah()
            time.sleep(.3)
            self.check("!tv.opened.length && tv.asked === 1")
            answer(ok)
            self.check("tv.opened.length === 1 && tv.opened[0].join() === 'channel,c4'")
            # Not on the dish: nothing opens on its own, and the browser only when it is picked.
            load(palm, "channels")
            ok_on_makkah()
            answer('null, [{"id":"c9","number":9,"title":"Sport","radio":false}]')
            self.check("q('#sat-count').textContent.includes('1')")
            time.sleep(.3)
            self.check("!tv.opened.length && !q('#picker-modal.is-open')")
            if palm:
                ok_on_makkah()
                self.check(items + " === 'Open in the browser,Cancel' && !tv.opened.length")
                self.click("#picker-grid .pk-item")
                self.check("tv.opened.join() === 'browser'")
            else:
                self.check("!all('#ch-fav .ch-card').length && q('#ch-fav').innerText.trim()")
            # A failed lookup is named, opens nothing, and offers Retry first.
            load(palm, "channels")
            answer(fail)
            self.check("q('#room-channels .sat-fail').offsetWidth && q('#room-channels .sat-fail').innerText.includes(\"Could not read the TV's channels\") && all('#ch-fav .ch-card').length === 8")
            ok_on_makkah()
            self.check(items + f" === '{'Retry now,Open in the browser,Cancel' if palm else 'Retry now,Cancel'}' && !tv.opened.length")
            self.click("#picker-grid .pk-item")
            self.check("tv.asked === 2 && !tv.opened.length")
            answer(ok)
            self.check("!q('#room-channels .sat-fail').offsetWidth && all('#sat-grid .sat-item').length === 2 && all('#ch-fav .is-sat').length === 2")
            # A later failure, or an empty list, keeps the last good one; a later visit asks again; Retry asks at once.
            self.eval("app().v54.showRoom('home'); __ISLAMIC_APP__.phone.act('refreshAll'); app().v54.showRoom('channels'); 1")
            for n, reply in ((3, fail), (4, "null, []")):
                self.check(f"tv.asked === {n}")
                answer(reply)
                self.check("q('#room-channels .sat-fail').offsetWidth && all('#sat-grid .sat-item').length === 2 && all('#ch-fav .is-sat').length === 2")
                self.eval("app().v54.showRoom('home'); app().v54.showRoom('channels'); 1")
            self.check("tv.asked === 5")
            answer(fail)
            self.click("#room-channels .sat-fail .set-btn")
            self.check("tv.asked === 6")
            answer(ok)
            self.eval("app().v54.showRoom('home'); app().v54.showRoom('tv'); 1")
            time.sleep(.2)
            self.check("tv.asked === 6")  # a lookup that worked is kept
            # The TV section is the whole tuner, apps and inputs. It does not repeat Live.
            self.check("!q('#room-tv .ch-card') && all('#sat-grid .sat-item').length === 2 && all('#sat-filter .chip').map(e => e.textContent).join() === 'All,TV,Radios' && app().v54.focused().closest('#apps-row')")
        # Content that arrives after a failed lookup asks the tuner again at once, so Live does not stay on the failure.
        load(True, "channels", extra="&content=held")
        answer(fail)
        self.check("q('#room-channels .sat-fail').offsetWidth && tv.asked === 1")
        self.eval("tv.sendContent(); 1")
        self.check("app().v54.sheikh('qa-content') && tv.asked === 2 && tv.waiting.length === 1")
        answer(ok)
        self.check("!q('#room-channels .sat-fail').offsetWidth && all('#ch-fav .is-sat').length === 2 && tv.asked === 2")
        print("PASS Live plays from the dish, asks before leaving the app, and failed lookups offer Retry and are not kept")

        # OK opens the channel that was chosen, even when content that moves or hides channels arrives in between.
        dish = 'null, [[4,"SAUDI CH For Quran HD"],[7,"SAUDI CH For Sunnah HD"],[15,"AL Resala"],[16,"AL RAHMA"]].map(([number,title]) => ({id:"c"+number,number,title,radio:false}))'
        moved = "tv.sendContent({hiddenChannels:['makkah'],channelGuideOrder:[{builtinId:'resala',number:15},{builtinId:'rahma',number:16},{builtinId:'madinah',number:7}]}); 1"
        applied = "app().v54.sheikh('qa-content') && all('.room.is-active .ch-card')[0]?.textContent.includes('Al-Resalah')"
        focus = "app().v54.focused()?.textContent.includes('%s')"
        load(True, "channels", extra="&content=held")  # while the lookup is pending
        ok_on("Sunnah Channel")
        self.eval(moved)
        self.check(applied + " && !tv.opened.length")
        answer(dish)
        self.check("tv.opened.length > 0")
        self.check("tv.opened.join(';') === 'channel,c7' && " + focus % "Sunnah Channel")
        load(True, "channels", extra="&content=held")  # the chosen channel itself is hidden: nothing opens in its place
        ok_on("Sunnah Channel")
        self.eval("tv.sendContent({hiddenChannels:['madinah']}); 1")
        self.check("app().v54.sheikh('qa-content') && !all('.room.is-active .ch-card').some(e => e.textContent.includes('Sunnah Channel'))")
        answer(dish)
        self.check("all('#ch-fav .is-sat').length === 3")
        time.sleep(.3)
        self.check("!tv.opened.length && !q('#picker-modal.is-open')")
        load(True, "channels", extra="&content=held")  # while the question about the browser is open
        answer('null, [{"id":"c9","number":9,"title":"Sport","radio":false}]')
        self.check("q('#sat-count').textContent.includes('1')")
        ok_on("Sunnah Channel")
        self.check("q('#picker-modal.is-open')")
        self.eval(moved)  # neither Al-Resalah nor Al-Rahma is on this dish, and they have no stream to offer instead
        self.check("app().v54.sheikh('qa-content') && all('.room.is-active .ch-card').map(e => e.dataset.arg).join() === 'madinah,majd'")
        self.click("#picker-grid .pk-item")
        self.check("tv.urls.length === 1")
        self.check("tv.urls[0].includes('SaudiSunnahTv')")
        load(True, "tv", extra="&content=held")  # the TV section's guide keeps the remote on its channel
        answer(dish)
        self.check("all('#sat-grid .sat-item').length === 4")
        self.eval("app().v54.setFocus(all('#sat-grid .sat-item').find(e => e.textContent.includes('Sunnah'))); 1")
        self.eval(moved)
        self.check("app().v54.sheikh('qa-content') && all('#sat-grid .sat-item')[0].textContent.includes('Resala')")
        self.check(focus % "Sunnah")
        self.key("Enter", 13)
        self.check("tv.opened.join(';') === 'channel,c7'")
        print("PASS OK opens the chosen channel when the order or the hidden list arrives in between")

        # The same for Quran radio: a station hidden between drawing and pressing never moves OK to its neighbour.
        # The engine only notes the station, so nothing is played.
        def stations(name):
            load(True, "home", extra="&content=held")
            self.eval("window.played = []; AudioEngine.playRadio = r => { played.push(r.id); }; app().v54.showRoom('channels'); 1")
            self.check("all('#radio-grid .radio-card').length > 5")
            self.eval(f"app().v54.setFocus(all('#radio-grid .radio-card').find(e => e.textContent.includes('{name}'))); 1")
            self.check(focus % name)
        stations("Madinah")
        self.eval("tv.sendContent({hiddenRadios:['cairo'],customRadios:[{id:'qa-radio',name:'QA station',urls:['https://qa.invalid/a.mp3']}]}); 1")
        self.check("app().v54.sheikh('qa-content') && !all('.radio-card').some(e => e.textContent.includes('Cairo')) && all('.radio-card').pop().textContent.includes('QA station')")
        self.check(focus % "Madinah")
        self.key("Enter", 13)
        self.check("played.join() === 'madinah'")
        self.eval("tv.events.forEach(e => e.onmessage && e.onmessage({data: JSON.stringify({type: 'remote-cmd', action: 'play-radio', payload: {id: 'qa-radio'}})})); 1")
        self.check("played.join() === 'madinah,qa-radio'")
        self.eval("app().phone.playRadio(0); 1")  # an older caller sends the place in the list
        self.check("played.join() === 'madinah,qa-radio,makkah'")
        stations("Madinah")  # the chosen station itself is hidden: the remote moves on, and nothing plays in its place
        self.eval("tv.sendContent({hiddenRadios:['madinah']}); 1")
        self.check("app().v54.sheikh('qa-content') && !all('.radio-card').some(e => e.textContent.includes('Madinah')) && app().v54.focused()?.offsetWidth")
        self.eval("app().phone.playRadio('madinah'); 1")
        time.sleep(.3)
        self.check("!played.length")
        print("PASS OK plays the chosen Quran radio when the station list changes in between")

        # Next and Previous pass over a station hidden after playback began. A scholar's radio keeps its own list.
        # Playback is stubbed: the engine picks the station, and nothing is loaded.
        load(True, "home", extra="&content=held")
        self.eval("HTMLMediaElement.prototype.play = () => Promise.resolve(); HTMLMediaElement.prototype.load = () => {}; app().v54.showRoom('channels'); 1")
        self.check("all('#radio-grid .radio-card').length > 5")
        order = self.eval("all('#radio-grid .radio-card').map(e => e.dataset.arg)")
        self.eval(f"app().phone.playRadio('{order[0]}'); 1")
        self.check(f"AudioEngine.getState().radioId === '{order[0]}'")
        self.eval(f"tv.sendContent({{hiddenRadios:['{order[1]}']}}); 1")
        self.check(f"app().v54.sheikh('qa-content') && !q('.radio-card[data-arg=\"{order[1]}\"]')")
        for step, want in ((1, order[2]), (-1, order[0]), (-1, order[-1])):
            self.eval(f"AudioEngine.stepRadio({step}); 1")  # as the media keys do, with no list of their own
            self.check(f"AudioEngine.getState().radioId === '{want}'")
        self.eval("AudioEngine.playRadio({id:'qa-a',name:'A',url:'https://qa.invalid/a.mp3',originRoom:'scholars'}, {queue:['a','b'].map(x => ({id:'qa-'+x,name:x,url:'https://qa.invalid/'+x+'.mp3',originRoom:'scholars'}))}); AudioEngine.stepRadio(1); 1")
        self.check("AudioEngine.getState().radioId === 'qa-b'")
        self.eval("AudioEngine.stop(); 1")
        print("PASS Next and Previous pass over a hidden Quran radio")

        # Home: the remote starts on the tuner tile (the owner's choice), and one OK opens the tuner, in both modes.
        for mode in ("advanced", "simple"):
            load(True, "home", extra="&ui=" + mode)
            self.check("app().v54.focused().id === 'ql-tv' && all('#quick-launch .ql-card').filter(e => e.offsetWidth).length === 5 && q('#ql-tv b').textContent === 'Live TV'")
            self.key("Enter", 13)
            self.check("tv.opened.length === 1 && tv.opened[0].join() === 'input,tv'")
        # A plain LG TV has no tuner tile and no TV section, and its streams ask too.
        load(True, "channels", glass=0)
        self.check("!q('#ql-tv').offsetWidth && !q('#dock [data-arg=tv]') && all('#ch-fav .ch-card').length === 3 && q('#ch-fav-title').textContent === 'Islamic Live Streams'")
        ok_on_makkah()
        self.check(items + " === 'Open in the browser,Cancel' && !tv.opened.length")
        self.click("#picker-grid .pk-item:last-child")
        time.sleep(.3)
        self.check("!q('#picker-modal.is-open') && !tv.opened.length")
        print("PASS the tuner is one press from Home in both modes; a plain LG TV asks before opening its browser")
        load(False, "tv")
        answer(ok)

        # Scholars: the remote reaches "hide and show scholars" from where the room starts, uses it, and comes back.
        self.eval("app().v54.showRoom('youtube'); 1")
        self.check("q('[data-action=slCustomize]')?.offsetWidth > 0")
        on_button = "app().v54.focused()?.dataset.action === 'slCustomize'"
        for name, code in [("ArrowUp", 38)] * 3 + [("ArrowLeft", 37)] * 8 + [("ArrowRight", 39)] * 12:
            if self.eval(f"Boolean({on_button})"):
                break
            self.key(name, code)
            time.sleep(.05)
        self.check(on_button)
        self.key("Enter", 13)
        self.check("q('#sl-custom-modal.is-open')?.contains(app().v54.focused())")
        self.key("Enter", 13)
        self.check("ScholarLibraries.prefs().hidden.length === 1")
        self.key("Enter", 13)
        self.check("ScholarLibraries.prefs().hidden.length === 0")
        self.key("GoBack", 461)
        self.check(f"!q('#sl-custom-modal.is-open') && {on_button}")
        print("PASS the remote opens, uses and leaves the scholars' hide and show window")

        # Hidden sections stay shut from Night Dim, the remote and links.
        self.eval("""window.family = p => app().applyFamilySync(Object.assign(app().getFamilySnapshot(), p));
            family({hiddenTabs: ['mushaf', 'audio', 'library', 'adhkar']}).then(r => window.applied = r); 1""")
        self.check("window.applied === true")
        self.eval("app().v54.showRoom('home'); 1")
        self.key("F1", 403)
        self.check("q('#night-dim-overlay.is-open') && !all('.nd-qs').some(e => e.offsetWidth) && q('#night-dim-overlay').contains(app().v54.focused()) && app().v54.focused().offsetWidth")
        self.eval("""['mushaf', 'cairo', 'makkah', 'sleep-adhkar'].forEach(a => __ISLAMIC_APP__.phone.act('ndQuick', a));
            [['play-surah', {surah: 1}], ['play-radio', {id: 'cairo'}], ['mushaf-play', {}], ['mushaf-jump', {page: 9}], ['adhkar-open', {cat: 'sabah', focus: true}]]
              .forEach(c => tv.events.forEach(e => e.onmessage && e.onmessage({data: JSON.stringify({type: 'remote-cmd', action: c[0], payload: c[1]})}))); 1""")
        time.sleep(.6)
        self.check("tv.events.length && !AudioEngine.getState().active && !MushafEngine.getState().playing && !q('#dhikr-focus.is-open') && app().v54.activeRoom() === 'home'")
        self.key("F1", 403)
        self.eval("location.hash = 'books'; dispatchEvent(new HashChangeEvent('hashchange')); __ISLAMIC_APP__.phone.act('openBooks'); 1")
        time.sleep(.3)
        self.check("!q('#books-modal.is-open') && !all('[data-action=openBooks]').some(e => e.offsetWidth)")
        print("PASS hidden sections stay closed to Night Dim, the remote and links")

        # Safe Mode: the city on Home asks for the PIN, and cancelling changes nothing.
        self.eval("window.applied = null; family({safe: 1, hiddenTabs: []}).then(r => window.applied = r); 1")
        for _ in range(2):  # set, then confirm
            self.check("q('#pin-modal.is-open')")
            for d in "1357":
                self.eval(f"__ISLAMIC_APP__.phone.act('pinKey', '{d}'); 1")
                time.sleep(.05)
            time.sleep(.3)
            if self.eval("window.applied"):
                break
        self.check("window.applied === true && !q('#pin-modal.is-open') && app().getFamilySnapshot().safe === 1")
        self.eval("app().v54.showRoom('home'); app().v54.setFocus(q('#room-home .tb-loc')); 1")
        self.key("Enter", 13)
        self.check("q('#pin-modal.is-open') && !q('#picker-modal.is-open')")
        self.eval("__ISLAMIC_APP__.phone.act('pinKey', 'cancel'); 1")
        self.check("!q('#pin-modal.is-open') && !q('#picker-modal.is-open')")
        self.eval("app().v54.setFocus(q('#room-home .tb-loc')); 1")
        self.key("Enter", 13)
        for d in "1357":
            self.eval(f"__ISLAMIC_APP__.phone.act('pinKey', '{d}'); 1")
            time.sleep(.05)
        self.check("q('#picker-modal.is-open')")
        print("PASS Safe Mode guards the city on TV Home")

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

        # Radio play and stop from the Live tab and the mini player.
        stopped = "!state().active && !state().playing && !state().loading && silent() && q('#pn-mini').hidden"
        self.click('#pn-nav [data-arg="live"]')
        self.check("q('#pn-live:not([hidden]) [data-pn=\"radio\"]')?.offsetWidth > 0")
        self.click('#pn-live [data-pn="radio"]')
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
        rooted_dir = Path(profiles) / "rooted"
        rooted_dir.mkdir()
        with browser(chrome, rooted_dir, client_class=Smoke, flags=flags) as client:
            client.exercise_rooted_tv(origin)
        with browser(chrome, tv_dir, client_class=Smoke, flags=flags) as client:
            client.exercise(origin)
        with browser(chrome, phone_dir, client_class=Smoke, flags=flags) as client:
            client.exercise_phone_portrait(origin)


if __name__ == "__main__":
    main()
