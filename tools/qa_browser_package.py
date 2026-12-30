#!/usr/bin/env python3
"""Test built MV3 ZIPs and the installed offline PWA. Build with build_extension.py first.

ITV_DIST selects the build folder for both tools. Requires websocket-client and a
Chromium accepting --load-extension (Edge or Chromium, not branded Chrome 137+).
Both archives run as-is on that engine. Gecko-specific metadata is checked on disk.
All profiles are disposable. The only reachable origin is the local PWA fixture.
"""
import argparse
import contextlib
import json
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
import time
import urllib.request
import zipfile

from build_extension import DIST, VERSION, ExtensionHTML, verify_package
from qa_contrast import find_chrome
from qa_full_matrix import CDP
from qa_platform_smoke import serve_dir


def check(ok, message):
    if not ok:
        raise AssertionError(message)


class NewTab(ExtensionHTML):
    def __init__(self, names):
        super().__init__()
        self.names = names
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        super().handle_starttag(tag, attrs)
        a = dict(attrs)
        if tag == "script":
            self.scripts.append(a["src"])
            check(a["src"] in self.names, f"Missing script {a['src']}")
        if tag == "link" and a.get("rel") in ("stylesheet", "preload", "icon", "apple-touch-icon"):
            check(a["href"] in self.names, f"Missing page asset {a['href']}")


def inspect_zip(target):
    path = DIST / f"islamic-tv-extension-{target}.zip"
    verify_package(path)
    with zipfile.ZipFile(path) as z:
        names = set(z.namelist())
        check(len(names) == len(z.infolist()) and not z.testzip(), f"Duplicate or damaged entries in {path}")
        manifest = json.loads(z.read("manifest.json"))
        fields = {"manifest_version", "name", "description", "short_name", "homepage_url", "icons",
                  "chrome_url_overrides", "permissions", "version", "default_locale"}
        if target == "firefox":
            fields.add("browser_specific_settings")
            gecko = manifest["browser_specific_settings"]["gecko"]
            check(gecko["id"] == "islamic-tv-os@islamicdevcoder.org", "Firefox update identity changed")
            check(gecko["data_collection_permissions"] == {"required": ["none"], "optional": ["locationInfo"]},
                  "Firefox data collection changed")
        check(set(manifest) == fields and manifest["version"] == VERSION, f"Unexpected MV3 fields or version in {path}")
        check(manifest["chrome_url_overrides"] == {"newtab": "newtab.html"}, "Unexpected browser overrides")
        page = NewTab(names)
        page.feed(z.read("newtab.html").decode("utf-8"))
        page.close()
        check(page.scripts[:1] == ["js/extension-platform.js"], "Extension bootstrap must run first")
        check(not names.intersection({"sw.js", "index.html", "manifest.webmanifest", "get.html"})
              and not any(n.endswith("/manifest.json") for n in names), "Web-only files in extension")
        for icon in manifest["icons"].values():
            check(z.read(icon), f"Missing icon {icon}")
        for lang in ("en", "ar"):
            strings = json.loads(z.read(f"_locales/{lang}/messages.json"))
            for field, key in (("name", "extName"), ("description", "extDesc")):
                check(manifest[field] == f"__MSG_{key}__" and strings[key]["message"].strip(), f"Missing {field} in {lang}")
        # Require the same offline content the standalone builder just emitted.
        library = DIST / "standalone/assets/library"
        catalog = (library / "manifest.json").read_bytes()
        check(z.read("assets/library/catalog.json") == catalog, "Stale extension book catalog")
        books = json.loads(catalog)["books"]
        for name in [b["file"] for b in books] + ["scholars/index.json", "scholars/huwayni.json"]:
            check(z.read("assets/library/" + name) == (library / name).read_bytes(), f"Stale {name}")
        print(f"PASS {target} ZIP, MV3 permissions, locales, icons, {len(books)} books and scholar catalog")
    return path


class Page(CDP):
    def __init__(self, url, origin):
        self.origin = origin
        self.outbound = set()
        self.worker_responses = set()
        super().__init__(url)
        self.call("Network.setBypassServiceWorker", bypass=False)
        self.call("Network.setCacheDisabled", cacheDisabled=True)
        self.call("Emulation.setDeviceMetricsOverride", width=1366, height=768, deviceScaleFactor=1, mobile=False)

    def event(self, name, p):
        super().event(name, p)
        if name in ("Network.requestWillBeSent", "Network.webSocketCreated"):
            url = p.get("request", p)["url"]
            if url.startswith(("http:", "https:", "ws:", "wss:")) and not url.startswith(self.origin + "/"):
                self.outbound.add(url.split("?")[0])
        if name == "Network.responseReceived" and p["response"].get("fromServiceWorker"):
            self.worker_responses.add(p["response"]["url"])

    def offline_mode(self):
        self.call("Network.emulateNetworkConditions", offline=True, latency=0, downloadThroughput=-1, uploadThroughput=-1)

    def finish(self):
        self.js("1")  # drain pending events
        errors = [e for e in self.events if e["kind"] in ("console", "exception", "http")
                  or (e["kind"] == "log" and e["source"] != "network")
                  or (e["kind"] == "request" and not e["canceled"]
                      and e["url"].split("?")[0] not in self.outbound)]
        check(not errors, f"Browser errors: {errors[:3]}")
        if not self.origin:
            check(not self.outbound, f"New Tab attempted external requests: {sorted(self.outbound)}")
        elif self.outbound:
            print("PWA requests blocked:", *sorted(self.outbound))
            expected = {"https://api.github.com/repos/Islamicdevcoder/islamic-tv-os/releases/latest",
                        "https://api.open-meteo.com/v1/forecast",
                        "https://islamicdevcoder.github.io/islamic-tv-os/assets/library/scholars/index.json",
                        "https://raw.githubusercontent.com/Islamicdevcoder/islamic-tv-os/latest-videos/latest.json"}
            check(self.outbound <= expected, f"Unrecognized web requests: {self.outbound - expected}")


@contextlib.contextmanager
def browser(exe, profile, extension=None, origin=""):
    # A bound, non-listening loopback socket rejects proxy connections. Disable
    # Chromium's implicit loopback bypass too, except for our exact fixture port.
    # Keep diagnostics outside the temporary tree. A Chromium helper can hold
    # its inherited log handle briefly after the browser has closed on Windows.
    with socket.socket() as reject, (DIST / "browser-qa.log").open("ab") as log:
        reject.bind(("127.0.0.1", 0))
        args = [exe, "--headless=new", "--no-first-run", "--no-default-browser-check", "--disable-gpu",
                "--disable-default-apps", "--disable-sync", "--disable-background-networking",
                "--disable-component-update", "--mute-audio",
                "--user-data-dir=" + str(profile), "--remote-debugging-port=0",
                "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
                f"--proxy-server=http://127.0.0.1:{reject.getsockname()[1]}",
                "--proxy-bypass-list=<-loopback>" + (";" + origin if origin else "")]
        if extension:
            args.extend(["--disable-extensions-except=" + str(extension), "--load-extension=" + str(extension)])
        else:
            args.append("--disable-extensions")
        proc = subprocess.Popen([*args, "about:blank"], stdout=log, stderr=log,
                                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        try:
            deadline = time.monotonic() + 25
            while proc.poll() is None and time.monotonic() < deadline:
                try:
                    port = int((profile / "DevToolsActivePort").read_text().splitlines()[0])
                    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
                    with opener.open(f"http://127.0.0.1:{port}/json", timeout=1) as response:
                        tab = next(t for t in json.load(response) if t["type"] == "page" and t["url"] == "about:blank")
                    break
                except (OSError, ValueError, IndexError, StopIteration):
                    time.sleep(.1)
            else:
                raise RuntimeError(f"Cannot start headless {exe}")
            c = Page(tab["webSocketDebuggerUrl"], origin)
            try:
                yield c
                c.finish()
            finally:
                with contextlib.suppress(Exception):
                    c.ws.send('{"id":999999,"method":"Browser.close"}')
                    c.ws.close(timeout=1)
        finally:
            try:
                proc.wait(timeout=6)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5)


def key(c, name):
    codes = {"Enter": 13, "Escape": 27, "ArrowLeft": 37, "ArrowRight": 39}
    for kind in ("keyDown", "keyUp"):
        c.call("Input.dispatchKeyEvent", type=kind, key=name, code=name, windowsVirtualKeyCode=codes[name])


def click(c, selector):
    # Check a real hit target after scrolling. A hidden or covered button must fail.
    node = f"document.querySelector({json.dumps(selector)})"
    c.wait(f"!!{node}")
    c.js(f"{node}.scrollIntoView({{block:'center', behavior:'instant'}})")
    point = """(b => {
      for (let el=b; el; el=el.parentElement) {
        if (el.getAnimations().some(a=>a.playState==='running' && a.effect.getTiming().iterations!==Infinity)) return false;
      }
      const r=b.getBoundingClientRect(), x=r.x+r.width/2, y=r.y+r.height/2;
      return b.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}) &&
        b.contains(document.elementFromPoint(x,y)) && {x,y};
    })(""" + node + ")"
    # Room navigation can still be animating or fitting its translated toolbar.
    # Wait for a stable hit target before dispatching exactly one physical click.
    c.wait(point)
    xy = c.js(point)
    stable = 0
    for _ in range(20):
        time.sleep(.05)
        new = c.js(point)
        stable = stable + 1 if xy and xy == new else 0
        if stable >= 3:
            break
        xy = new
    else:
        raise AssertionError(f"Unstable or obscured target {selector}")
    for kind in ("mousePressed", "mouseReleased"):
        c.call("Input.dispatchMouseEvent", type=kind, button="left", clickCount=1, **xy)


def navigate(c, url, total):
    c.call("Page.navigate", url=url)
    if url == "chrome://newtab/":
        try:
            c.wait("location.protocol==='chrome-extension:' && location.pathname==='/newtab.html'", 12)
        except TimeoutError:
            raise AssertionError("Missing MV3 override. Use --browser with Edge or Chromium accepting --load-extension.")
        check(c.js("chrome.runtime.getManifest().permissions.length===0"), "Runtime requested permissions")
    c.wait("!!window.__ISLAMIC_APP__ && __ISLAMIC_APP__.v53.ready() && document.readyState==='complete'", 20)
    c.wait("document.querySelectorAll('.pr-row .pr-hm').length>=5 && "
           "[...document.querySelectorAll('.pr-row .pr-hm')].every(e=>e.textContent.includes(':'))")
    c.wait(f"IslamicLibraryLoader.getStats().source==='json' && IslamicLibraryLoader.getStats().loaded==={total}", 15)
    check(c.js("Array.from(document.querySelectorAll('#dock .dock-tab'),e=>e.dataset.arg)") ==
          ["home", "quran", "adhkar", "scholars", "live"], "Expected the five browser sections")
    if not c.origin:
        check(c.js("""window.__ISLAMIC_TV_PLATFORM__==='extension' && TvBridge.getPlatformCapabilities().isExtension &&
            document.body.classList.contains('mode-newtab') && !window.__ISLAMIC_OTA__ &&
            !document.querySelector('#room-home input[type=search],#platforms-pill')"""), "Wrong New Tab mode")


def set_preferences(c):
    check(c.js("__ISLAMIC_APP__.getState().theme==='royal-navy' && document.querySelector('#stage').dataset.cardPalette==='auto'"),
          "Unexpected first-run theme")
    c.wait("!!document.querySelector('#wizard-modal.is-open')")
    c.js("__ISLAMIC_APP__.setCity('london'); __ISLAMIC_APP__.setTheme('andalus-sand'); __ISLAMIC_APP__.setLang('ar')")
    c.wait("__ISLAMIC_APP__.getState().cityId==='london'")
    c.js("document.querySelector('#wiz-skip').click()")
    c.wait("JSON.parse(localStorage.getItem('islamic-tv.settings')).wizardDone")


def exercise(c, restored):
    # The disposable browser can have another blank tab active on startup.
    c.call("Page.bringToFront")
    if restored:
        check(c.js("__ISLAMIC_APP__.getState()") == {"theme": "andalus-sand", "lang": "ar", "cityId": "london"},
              "Lost user choices")
        check(c.js("document.documentElement.dir==='rtl' && !document.querySelector('#wizard-modal.is-open')"),
              "RTL or setup completion lost")
    else:
        c.wait("!!document.querySelector('#wizard-modal.is-open')")
        key(c, "Escape")
        c.wait("!document.querySelector('#wizard-modal.is-open')")
        c.js("__ISLAMIC_APP__.setLang('en')")
        c.wait("document.documentElement.dir==='ltr'")
    c.wait("!!document.querySelector('#ql-quran.is-focused')")
    key(c, "ArrowLeft" if restored else "ArrowRight")
    c.wait("!!document.querySelector('#ql-adhkar.is-focused')")
    key(c, "Enter")
    c.wait("!!document.querySelector('#room-adhkar.is-active .dk-card')")
    key(c, "Escape")
    c.wait("!!document.querySelector('#room-home.is-active #ql-adhkar.is-focused')")
    # The shortcut is present on first use, without a remembered TV.
    click(c, "#room-home #home-tv-pill")
    c.wait("""!!document.querySelector('#tv-picker-modal.is-open #tvp-name:focus')""")
    c.call("Input.insertText", text="T")
    check(c.js("document.querySelector('#tvp-name').value === 'T'"), "Picker dropped the first letter")
    key(c, "Escape")
    c.wait("""!document.querySelector('#tv-picker-modal.is-open') &&
        document.activeElement === document.querySelector('#home-tv-pill')""")
    click(c, "#home-tv-pill")
    c.wait("!!document.querySelector('#tv-picker-modal.is-open #tvp-name:focus')")
    click(c, "#tvp-close")
    c.wait("""!document.querySelector('#tv-picker-modal.is-open') &&
        document.activeElement === document.querySelector('#home-tv-pill')""")
    click(c, "#room-home [data-action=settings]")
    c.wait("!!document.querySelector('#settings-modal.is-open')")
    click(c, "#settings-modal [data-action=openTvStudio]")
    c.wait("""!!document.querySelector('#tv-picker-modal.is-open #tvp-ip') &&
        document.querySelector('#tvp-ip').checkVisibility() && !!document.querySelector('#tvp-title').innerText.trim()""")
    check(not c.js("!!document.querySelector('.tvp-scan-btn,#tvp-mac,.tvp-wake')"), "Native-only discovery controls")
    key(c, "Escape")
    c.wait("""!document.querySelector('#tv-picker-modal.is-open') &&
        !!document.querySelector('#settings-modal.is-open [data-action=openTvStudio].is-focused')""")
    key(c, "Escape")
    c.wait("!document.querySelector('#settings-modal.is-open')")


def extension_test(exe, path, work, total):
    ext = work / "unpacked"
    with zipfile.ZipFile(path) as z:
        z.extractall(ext)
    url = "chrome://newtab/"
    with browser(exe, work / "fresh", ext) as c:
        navigate(c, url, total)
        check(c.js("chrome.runtime.getManifest().version") == VERSION, "Wrong extension version")
        check(c.js("__ISLAMIC_APP__.getState().theme==='royal-navy' && document.querySelector('#weather').hidden"),
              "Expected Royal Navy and weather off on first open")
        exercise(c, False)
        # Include delayed catalog refreshes in the default-use network audit.
        c.wait("performance.now()>7500", 10)
        print("PASS", path.name, c.call("Browser.getVersion")["product"], "New Tab, English keys and TV picker")
    # Simulate an older manifest on this same unpacked path and disposable
    # profile. Only this test copy changes. Restore the archive for the upgrade.
    manifest = ext / "manifest.json"
    original = manifest.read_bytes()
    manifest.write_text(json.dumps(dict(json.loads(original), version="0.0.1")), encoding="utf-8")
    with browser(exe, work / "upgrade", ext) as c:
        navigate(c, url, total)
        check(c.js("chrome.runtime.getManifest().version") == "0.0.1", "Did not load predecessor fixture")
        identity = c.js("chrome.runtime.id")
        set_preferences(c)
    manifest.write_bytes(original)
    with browser(exe, work / "upgrade", ext) as c:
        c.offline_mode()
        navigate(c, url, total)
        check(c.js("[chrome.runtime.id, chrome.runtime.getManifest().version]") == [identity, VERSION],
              "Extension identity or update failed")
        exercise(c, True)
    print("PASS", path.name, "offline upgrade fixture, Arabic keys and TV picker, zero outbound attempts")


def web_test(exe, work, total, previous):
    site = DIST / "standalone"
    if previous:
        check((previous / "sw.js").read_bytes() != (site / "sw.js").read_bytes(), "Need two distinct PWA builds")
        site = shutil.copytree(previous, work / "site")
    with contextlib.ExitStack() as server:
        origin = server.enter_context(serve_dir(site))
        with browser(exe, work / "web", origin=origin) as c:
            navigate(c, origin + "/", json.loads((site / "assets/library/manifest.json").read_bytes())["total"])
            set_preferences(c)
            active = "navigator.serviceWorker.controller && navigator.serviceWorker.controller.state==='activated'"
            c.wait(active, 60)
            if previous:
                old = c.js("caches.keys()")
                c.js("window.oldWorker=navigator.serviceWorker.controller;true")
                shutil.copytree(DIST / "standalone", site, dirs_exist_ok=True)
                c.js("navigator.serviceWorker.getRegistration().then(r=>r.update()).then(()=>true)")
                # controllerchange can precede completion of activation and cache cleanup.
                c.wait("navigator.serviceWorker.controller!==oldWorker && " + active, 60)
                updated = c.js("caches.keys()")
                check(len(updated) == 1 and updated != old, f"Previous cache not replaced: {old} -> {updated}")
                print("PASS PWA cache update", old, "->", updated)
            c.call("Page.navigate", url="about:blank")
            c.wait("location.href==='about:blank'")
            server.close()
            c.offline_mode()
            c.worker_responses.clear()
            navigate(c, origin + "/index.html?offline-check=1", total)
            check({origin + "/index.html?offline-check=1", origin + "/assets/library/manifest.json"} <= c.worker_responses,
                  "Offline shell or catalog did not come from the service worker")
            exercise(c, True)
            print("PASS", c.call("Browser.getVersion")["product"], "offline PWA with server stopped,",
                  len(c.worker_responses), "service worker responses")


@contextlib.contextmanager
def workspace():
    tmp = tempfile.TemporaryDirectory(dir=DIST.resolve(), prefix="browser-qa-")
    try:
        yield Path(tmp.name)
    finally:
        # A browser process can exit just before its profile databases close on Windows.
        for attempt in range(20):
            try:
                tmp.cleanup()
                break
            except PermissionError:
                if attempt == 19:
                    raise
                time.sleep(.25)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", help="Chromium executable supporting unpacked extensions")
    parser.add_argument("--web-browser", help="Separate Chromium executable for the PWA")
    parser.add_argument("--previous-web", type=Path, help="Test activating an update over a different standalone build")
    parser.add_argument("--static", action="store_true", help="Only check both ZIPs")
    args = parser.parse_args()
    paths = [inspect_zip(target) for target in ("chrome", "firefox")]
    if args.static:
        return
    edge = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
    exe = args.browser or (edge if edge.is_file() else shutil.which("chromium") or find_chrome())
    check(exe, "Specify --browser")
    total = json.loads((DIST / "standalone/assets/library/manifest.json").read_bytes())["total"]
    with workspace() as tmp:
        for path in paths:
            extension_test(exe, path, tmp / path.stem, total)
        web_test(args.web_browser or find_chrome() or exe, tmp, total, args.previous_web)


if __name__ == "__main__":
    main()
