#!/usr/bin/env python3
"""Run from the repository root with python tools/qa_e2e_smoke.py.

Requires Chrome/Chromium (optional CHROME path) and websocket-client, like
qa_contrast.py. Uses a temporary profile, ephemeral loopback ports and CDP
fixtures for external media/images. No live streams, TV or sign-in required.
Exits nonzero on a failed check, console.error or uncaught exception.
"""
import base64
import functools
import http.server
import io
import json
import os
from pathlib import Path
import subprocess
import tempfile
import threading
import time
import urllib.request
import wave

from qa_contrast import APP_DIR, CDP, QuietHandler, find_chrome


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

    def key(self, name, code):
        for kind in ("rawKeyDown", "keyUp"):
            self.send("Input.dispatchKeyEvent", dict(type=kind, key=name, windowsVirtualKeyCode=code))

    def exercise(self, origin):
        self.send("Page.enable")
        self.send("Runtime.enable")
        self.send("Emulation.setDeviceMetricsOverride", dict(width=1920, height=1080, mobile=False, deviceScaleFactor=1))
        self.send("Fetch.enable", {"patterns": [{"urlPattern": "https://*"}]})
        self.send("Page.addScriptToEvaluateOnNewDocument", {"source": """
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
        self.send("Page.navigate", {"url": origin + "/?demo=1&lang=en#scholars"})
        ready = "window.__ISLAMIC_APP__?.v53.ready()"
        self.check(ready)
        self.click('[data-action="slOpen"][data-arg="huwayni"]')
        self.check("q('.hlib-card') && q('#sl-lib-scroll').scrollTop === 0")
        self.click(".hlib-card")
        self.check("""all('.hlib-ep').length > 1 && all('.hlib-ep').every(row =>
            row.querySelector('.hlib-ep-thumb img')?.src.includes('/vi/' + row.dataset.vid + '/')) &&
            q('.hlib-ep-thumb img').naturalWidth > 0 && q('.hlib-ep-play').offsetWidth > 0""")
        self.key("Escape", 27)
        print("PASS scholar and series thumbnails")
        stopped = "!state().active && !state().playing && !state().loading && silent() && q('#global-np').hidden"
        for selector, mode in [('[data-action="slRadio"]', 'radio'), ('.radio-card', 'radio'), ('#pl-go', 'surah')]:
            if selector == '.radio-card':
                self.click('.dock-tab[data-arg="audio"]')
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

        self.eval("window.firstStation = q('.radio-card b').textContent; window.count = all('.radio-card').length")
        self.click('.dock-tab[data-arg="channels"]')
        self.click(".pc-studio-tabs button:nth-child(3)")
        self.check("all('.pc-switch.is-on').length === count")
        self.eval("q('.pc-switch').focus()")
        self.key("Enter", 13)
        self.check("""all('.pc-switch.is-on').length === count - 1 && !q('.pc-switch').classList.contains('is-on')
                   && !opened.length && __ISLAMIC_APP__.v54.activeRoom() === 'channels'""")
        self.click('.dock-tab[data-arg="audio"]')
        hidden = "all('.radio-card').length === count - 1 && all('.radio-card b').every(b => b.textContent !== firstStation)"
        self.check(hidden + " && !opened.length && location.hash === '#audio'")
        station, count = self.eval("[firstStation, count]")
        self.send("Page.reload")
        self.check(ready + " && typeof firstStation === 'undefined'")
        self.eval(f"window.firstStation = {json.dumps(station)}; window.count = {count}")
        self.check(hidden + " && q('#room-audio.is-active') && q('#nd-qs-cairo').hidden")
        print("PASS Studio Enter, hidden station and reload")


def main():
    chrome = os.environ.get("CHROME") or find_chrome()
    if not chrome:
        raise RuntimeError("Set CHROME to a Chrome/Chromium executable")
    handler = functools.partial(QuietHandler, directory=APP_DIR)
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, tempfile.TemporaryDirectory() as profile:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        proc = subprocess.Popen([chrome, "--headless=new", "--mute-audio", "--disable-background-networking",
                                 "--remote-debugging-port=0", "--remote-allow-origins=*",
                                 "--autoplay-policy=no-user-gesture-required", "--user-data-dir=" + profile,
                                 "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        client = None
        try:
            for _ in range(100):
                try:
                    port = (Path(profile) / "DevToolsActivePort").read_text().splitlines()[0]
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2) as res:
                        tab = next(t for t in json.load(res) if t["type"] == "page")
                    client = Smoke(tab["webSocketDebuggerUrl"])
                    break
                except (OSError, IndexError, StopIteration):
                    time.sleep(.1)
            if not client:
                raise RuntimeError("Chrome CDP failed to start")
            client.exercise(f"http://127.0.0.1:{server.server_port}")
        finally:
            if client:
                client.close()
            proc.terminate()
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            server.shutdown()


if __name__ == "__main__":
    main()
