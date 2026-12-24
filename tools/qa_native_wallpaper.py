#!/usr/bin/env python3
"""Drive the real desktop program's own live wallpaper on a separate, invisible Windows desktop with a stand-in Explorer.
Nothing appears on the person's screen and the real desktop is not touched.

  python tools/qa_native_wallpaper.py <program.exe> --id <app identifier of that build> --part new|old|faults|crash|open

The build needs its own identifier, so that it never shares settings with the installed program:
  npx tauri build --no-bundle --config '{"identifier":"org.islamicdevcoder.itvnative"}'
"""
import argparse
import base64
import ctypes
import json
import os
import shutil
import subprocess
import sys
import time
import urllib.request
from ctypes import wintypes as wt
from pathlib import Path

import websocket

u, k, d = ctypes.WinDLL("user32", use_last_error=True), ctypes.WinDLL("kernel32", use_last_error=True), ctypes.windll.dwmapi
for name, result, args in (
        ("CreateDesktopW", wt.HANDLE, [wt.LPCWSTR, wt.LPCWSTR, ctypes.c_void_p, wt.DWORD, wt.DWORD, ctypes.c_void_p]),
        ("OpenDesktopW", wt.HANDLE, [wt.LPCWSTR, wt.DWORD, wt.BOOL, wt.DWORD]), ("SetThreadDesktop", wt.BOOL, [wt.HANDLE]),
        ("FindWindowW", wt.HWND, [wt.LPCWSTR, wt.LPCWSTR]), ("GetWindow", wt.HWND, [wt.HWND, wt.UINT]),
        ("FindWindowExW", wt.HWND, [wt.HWND, wt.HWND, wt.LPCWSTR, wt.LPCWSTR]),
        ("GetClassNameW", ctypes.c_int, [wt.HWND, wt.LPWSTR, ctypes.c_int]), ("GetWindowRect", wt.BOOL, [wt.HWND, ctypes.POINTER(wt.RECT)]),
        ("GetWindowLongW", ctypes.c_long, [wt.HWND, ctypes.c_int]), ("IsWindowVisible", wt.BOOL, [wt.HWND]),
        ("GetWindowThreadProcessId", wt.DWORD, [wt.HWND, ctypes.POINTER(wt.DWORD)]), ("IsHungAppWindow", wt.BOOL, [wt.HWND]),
        ("DefWindowProcW", ctypes.c_ssize_t, [wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM]),
        ("CreateWindowExW", wt.HWND, [wt.DWORD, wt.LPCWSTR, wt.LPCWSTR, wt.DWORD] + [ctypes.c_int] * 4 + [wt.HWND, wt.HMENU, wt.HINSTANCE, ctypes.c_void_p]),
        ("SetWindowPos", wt.BOOL, [wt.HWND, wt.HWND] + [ctypes.c_int] * 4 + [wt.UINT])):
    getattr(u, name).restype, getattr(u, name).argtypes = result, args
DESK = os.environ.get("ITV_DESK", "itvnative")  # one name per test run, so two can run side by side
failures = []


def check(ok, what):
    print("ok  " if ok else "FAIL", what, flush=True)
    if not ok:
        failures.append(what)


# ── The stand-in Explorer (runs as its own process: --explorer new|old) ──
def explorer(kind):
    u.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    proc = ctypes.WINFUNCTYPE(ctypes.c_ssize_t, wt.HWND, wt.UINT, wt.WPARAM, wt.LPARAM)

    class Class(ctypes.Structure):
        _fields_ = [("style", wt.UINT), ("proc", proc), ("a", ctypes.c_int), ("b", ctypes.c_int), ("instance", wt.HINSTANCE), ("icon", wt.HANDLE),
                    ("cursor", wt.HANDLE), ("brush", wt.HANDLE), ("menu", wt.LPCWSTR), ("name", wt.LPCWSTR)]
    width, height, made = u.GetSystemMetrics(0), u.GetSystemMetrics(1), {}

    def make(cls, parent, ex=0):
        style = 0x56000000 if parent else 0x96000000  # child or popup, visible, clipping
        return u.CreateWindowExW(ex, cls, cls, style, 0, 0, width, height, parent, None, None, None)

    def on(window, message, w, l):
        if message == 0x052C and "worker" not in made:
            if kind == "new":
                made["worker"] = make("WorkerW", made["progman"])
                u.SetWindowPos(made["worker"], 1, 0, 0, 0, 0, 0x13)
            else:  # the icons move to one WorkerW, and an empty one appears behind it
                made["worker"] = make("WorkerW", None, 0x80)
                made["icons"] = make("WorkerW", None, 0x80)
                make("SHELLDLL_DefView", made["icons"])
                u.SetWindowPos(made["worker"], made["icons"], 0, 0, 0, 0, 0x13)
        return u.DefWindowProcW(window, message, w, l)
    keep = proc(on)
    for cls in ("Progman", "WorkerW", "SHELLDLL_DefView", "Game"):
        u.RegisterClassW(ctypes.byref(Class(proc=keep, name=cls)))
    if kind == "game":
        make("Game", None)
    else:
        made["progman"] = make("Progman", None, 0x200080 if kind == "new" else 0x80)
        if kind == "new":
            make("SHELLDLL_DefView", made["progman"], 0x80000)
    message = wt.MSG()
    while u.GetMessageW(ctypes.byref(message), None, 0, 0) > 0:
        u.DispatchMessageW(ctypes.byref(message))


class SI(ctypes.Structure):
    _fields_ = [("cb", wt.DWORD), ("r", wt.LPWSTR), ("desktop", wt.LPWSTR), ("title", wt.LPWSTR)] + [(f"n{i}", wt.DWORD) for i in range(8)] + \
               [("show", wt.WORD), ("r2", wt.WORD), ("p", ctypes.c_void_p), ("i", wt.HANDLE), ("o", wt.HANDLE), ("e", wt.HANDLE)]


class PI(ctypes.Structure):
    _fields_ = [("process", wt.HANDLE), ("thread", wt.HANDLE), ("pid", wt.DWORD), ("tid", wt.DWORD)]


def launch(*command):
    si, pi = SI(), PI()
    si.cb, si.desktop = ctypes.sizeof(si), "winsta0\\" + DESK
    line = ctypes.create_unicode_buffer(subprocess.list2cmdline([str(c) for c in command]))
    assert k.CreateProcessW(None, line, None, None, False, 0x08000000, None, None, ctypes.byref(si), ctypes.byref(pi)), ctypes.get_last_error()
    return pi.pid


def kill(pid, tree=False):
    subprocess.run(["taskkill", "/F", "/PID", str(pid)] + (["/T"] if tree else []), capture_output=True, creationflags=0x08000000)


def cls(h):
    b = ctypes.create_unicode_buffer(100)
    u.GetClassNameW(h, b, 100)
    return b.value


def owner(h):
    q = wt.DWORD()
    u.GetWindowThreadProcessId(h, ctypes.byref(q))
    return q.value


def children(parent):
    out, h = [], u.GetWindow(parent, 5)
    while h:
        out.append(h)
        h = u.GetWindow(h, 2)
    return out


def behind_icons():
    """The shown wallpaper windows, as they really sit under the icons of either kind of desktop."""
    progman = u.FindWindowW("Progman", None)
    if not progman:
        return []
    if u.GetWindowLongW(progman, -20) & 0x200000:
        kids = children(progman)
        names = [cls(h) for h in kids]
        if "SHELLDLL_DefView" not in names or names.index("SHELLDLL_DefView"):
            return []
        tauri = [h for h in kids[1:] if cls(h) == "Tauri Window" and u.IsWindowVisible(h)]
        return tauri if kids[1:1 + len(tauri)] == tauri else []
    icons = None
    while icons := u.FindWindowExW(None, icons, "WorkerW", None):
        if u.FindWindowExW(icons, None, "SHELLDLL_DefView", None):
            worker = u.FindWindowExW(None, icons, "WorkerW", None)
            return [h for h in children(worker) if cls(h) == "Tauri Window" and u.IsWindowVisible(h)] if worker else []
    return []


def wait(test, seconds, step=.25):
    end = time.time() + seconds
    while time.time() < end:
        if value := test():
            return value
        time.sleep(step)
    return test()


class Page:
    def __init__(self, url):
        self.w, self.n = websocket.create_connection(url, timeout=20), 0

    def call(self, method, **params):
        self.n += 1
        self.w.send(json.dumps(dict(id=self.n, method=method, params=params)))
        while True:
            r = json.loads(self.w.recv())
            if r.get("id") == self.n:
                return r.get("result", r)

    def js(self, code):
        r = self.call("Runtime.evaluate", expression=code, awaitPromise=True, returnByValue=True)
        return r.get("result", {}).get("value", r.get("exceptionDetails"))


class App:
    def __init__(self, exe, identifier):
        self.exe = exe
        self.local, self.config = Path(os.environ["LOCALAPPDATA"]) / identifier, Path(os.environ["APPDATA"]) / identifier
        self.pid = 0

    def reset(self):
        for f in ("desktop-prefs.json", "wallpaper-values.json", "wallpaper-home.json"):
            (self.config / f).unlink(missing_ok=True)

    def start(self, *args):
        for f in self.local.rglob("DevToolsActivePort"):
            try:
                f.unlink()
            except OSError:
                pass
        self.pid = launch(self.exe, *args)
        found = wait(lambda: self.find("index.html"), 30)
        if not found:
            alive = subprocess.run(["tasklist", "/FI", f"PID eq {self.pid}", "/NH"], capture_output=True, text=True, creationflags=0x08000000).stdout.strip()
            raise SystemExit(f"no main page: {alive}; pages {[x['url'] for x in self.pages()]}; ports {[str(f) for f in self.local.rglob('DevToolsActivePort')]}")
        return Page(found["webSocketDebuggerUrl"])

    def pages(self):
        out = []
        for f in self.local.rglob("DevToolsActivePort"):
            try:
                port = int(f.read_text().split()[0])
                out += [x for x in json.load(urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2)) if x["type"] == "page"]
            except (OSError, ValueError, IndexError):
                pass
        return out

    def find(self, part):
        return next((x for x in self.pages() if part in x["url"]), None)

    def page(self, part, seconds=20):
        return Page(wait(lambda: self.find(part), seconds)["webSocketDebuggerUrl"])

    def helpers(self):
        """The wallpaper's own processes of this very build; the installed program has the same file name."""
        out = subprocess.run(["powershell", "-NoProfile", "-Command",
                              f"Get-CimInstance Win32_Process -Filter \"Name='{Path(self.exe).name}'\" | Where-Object {{ $_.ExecutablePath -eq '{self.exe}' -and $_.CommandLine -like '*--wallpaper-host*' }} | ForEach-Object ProcessId"],
                             capture_output=True, text=True, creationflags=0x08000000).stdout
        return [int(x) for x in out.split()]


def invoke(page, name, args=None):
    return page.js(f"__TAURI__.core.invoke({json.dumps(name)},{json.dumps(args or {})}).then(r=>r===null?'ok':r,e=>'ERR '+e)")


def ready(page):
    wait(lambda: page.js("!!(window.__TAURI__&&window.__ISLAMIC_APP__&&document.querySelector('#dt-wall-btn'))") is True, 20)


def shown(seconds=30):
    return wait(behind_icons, seconds)


def picture(page, name, out):
    if out:
        Path(out).mkdir(parents=True, exist_ok=True)
        (Path(out) / name).write_bytes(base64.b64decode(page.call("Page.captureScreenshot", format="png")["data"]))


def cpu(pids):
    total = 0
    for pid in pids:
        h = k.OpenProcess(0x1000, False, pid)
        if h:
            t = [wt.FILETIME() for _ in range(4)]
            k.GetProcessTimes(wt.HANDLE(h), *map(ctypes.byref, t))
            total += sum((x.dwHighDateTime << 32 | x.dwLowDateTime) for x in t[2:]) / 1e7
            k.CloseHandle(wt.HANDLE(h))
    return total


def family(pid):
    out = subprocess.run(["powershell", "-NoProfile", "-Command", "Get-CimInstance Win32_Process | ForEach-Object { \"$($_.ProcessId) $($_.ParentProcessId)\" }"],
                         capture_output=True, text=True, creationflags=0x08000000).stdout
    pairs, found = [tuple(map(int, x.split())) for x in out.splitlines() if x.strip()], {pid}
    while more := {p for p, q in pairs if q in found} - found:
        found |= more
    return found


class GuiThread(ctypes.Structure):
    _fields_ = [("size", wt.DWORD), ("flags", wt.DWORD)] + [(n, wt.HWND) for n in ("active", "focus", "capture", "menu", "move", "caret")] + [("rect", wt.RECT)]


def took_focus(pid):
    """Windows of the program that made themselves active. (A hidden desktop has no foreground window to look at.)"""
    found = []

    @ctypes.WINFUNCTYPE(wt.BOOL, wt.HWND, wt.LPARAM)
    def each(h, _):
        if owner(h) == pid:
            info = GuiThread(size=ctypes.sizeof(GuiThread))
            if u.GetGUIThreadInfo(u.GetWindowThreadProcessId(h, None), ctypes.byref(info)):
                # Inside the desktop the wallpaper shares Explorer's input queue, so Explorer's own window shows up too.
                found.extend(cls(w) for w in (info.active, info.focus) if w and owner(w) == pid)
        return True
    u.EnumWindows(each, 0)
    return sorted(set(found))


def normal_use(app, shell, out):
    """Off by default; on, changed, covered by a game, off, restored at start, gone after a crash."""
    app.reset()
    main = app.start()
    ready(main)
    state = invoke(main, "wallpaper_state")
    check(state["supported"] and not state["on"] and not app.helpers(), f"off by default: {state}")
    main.js("__ISLAMIC_APP__.setLang('ar');__ISLAMIC_APP__.setCity('alexandria')")
    time.sleep(.5)
    main.js("dispatchEvent(new Event('focus'))")
    time.sleep(.5)
    lively = state["lively"]
    t = time.time()
    state = invoke(main, "show_wallpaper", {"on": True})
    panes = shown()
    screens = u.GetSystemMetrics(80)
    check(len(panes) == screens, f"{len(panes)} wallpaper window(s) for {screens} screen(s), after {time.time() - t:.1f}s")
    r = wt.RECT()
    u.GetWindowRect(panes[0], ctypes.byref(r))
    check((r.right - r.left, r.bottom - r.top) == (u.GetSystemMetrics(0), u.GetSystemMetrics(1)), f"fills the screen: {r.left},{r.top},{r.right},{r.bottom}")
    ex = u.GetWindowLongW(panes[0], -20)
    check(ex & 0x080000A0 == 0x080000A0 and not ex & 0x40000, f"no activation, no clicks, no taskbar button: 0x{ex:X}")
    check(not (took := took_focus(app.helpers()[0])), f"the wallpaper does not take the keyboard {took}")
    wall = app.page("wallpaper-live")
    look = "(()=>{const a=__ISLAMIC_APP__.getState();return [a.lang,a.cityId,document.documentElement.classList.contains('wp-tv-on'),document.visibilityState,!!document.querySelector('#wp .wp-strip li'),getComputedStyle(document.querySelector('#wp .wp-ctl')).display]})()"
    now = wall.js(look)
    if not lively:
        check(now[:3] == ["ar", "alexandria", False], f"starts with the app's language and city: {now}")
    check(now[3:] == ["visible", True, "none"], f"drawn, without controls: {now}")
    check(wall.js("document.documentElement.classList.contains('wp-tv-on')?document.querySelector('#pc-text').textContent.length>5:+getComputedStyle(document.querySelector('#wp .wp-card')).opacity>.99&&document.querySelector('#wp .wp-text').textContent.length>5") is True, "its first card is on it")
    wait(lambda: invoke(main, "wallpaper_state")["status"] == "shown", 5)
    check(invoke(main, "wallpaper_state")["status"] == "shown", "reported as shown")
    for name in ("get_desktop_prefs", "wallpaper_values", "show_wallpaper", "discover_tvs", "open_external_url", "set_wallpaper_value"):
        answer = str(invoke(wall, name, {"on": False, "url": "https://example.com", "name": "style", "value": 1}))
        check(answer.startswith("ERR"), f"the wallpaper page may not use {name}")
    picture(wall, "live-page.png", out)
    times = "[...document.querySelectorAll('#prayer-list .pr-row')].map(r=>r.textContent.replace(/\\s+/g,' ').trim()).join('|')"
    old = wall.js(times)
    main.js("__ISLAMIC_APP__.wallpaper.follow({cityId:'mansoura',adjust:[1,0,2,0,3,0]})")
    follows = wait(lambda: main.js(times) == wall.js(times) != old, 5)
    check(bool(follows), f"a new city and correction in the app are on the wallpaper at once: {wall.js(times)}")

    check(invoke(main, "open_wallpaper_settings", {"title": "إعدادات الخلفية"}) == "ok", "settings window opens")
    sheet = app.page("wallpaper-settings")
    wait(lambda: sheet.js("!!document.querySelector('#wp [data-n=live]')") is True, 20)
    time.sleep(1)
    picture(sheet, "settings-on.png", out)
    sheet.js("document.querySelector('#wp [data-v=classic]').click()")
    check(wait(lambda: wall.js(look)[2] is True, 3), "a style chosen in the window is on the wallpaper at once")
    sheet.js("document.querySelector('#wp [data-n=live]').click()")
    check(wait(lambda: not behind_icons(), 5, .1), "switched off in the window: the desktop is free")
    time.sleep(1.5)
    check(not app.helpers(), "its process is gone")
    picture(sheet, "settings-off.png", out)
    sheet.js("document.querySelector('#wp [data-n=live]').click()")
    check(bool(shown()), "switched on again in the window")
    check(app.page("wallpaper-live").js(look)[2] is (now[2] if lively else True), "own choices kept, or Lively's taken over")
    kill(app.pid)  # the app alone, as in a crash
    check(wait(lambda: not behind_icons(), 5, .1), "the app crashed: the desktop is free")
    time.sleep(2.5)
    check(not app.helpers(), "no process stays behind")

    app.start("--minimized")
    check(bool(shown()), "restored at start with --minimized")
    check(app.page("wallpaper-live").js(times) != old and app.page("wallpaper-live").js("__ISLAMIC_APP__.getState().cityId") == "mansoura", "the app's city is still on it after a restart")
    check(not (took := took_focus(app.pid) + took_focus(app.helpers()[0])), f"a minimized start leaves the keyboard alone {took}")
    launch(app.exe, "--wallpaper-host")
    time.sleep(3)
    check(len(behind_icons()) == screens and len(app.helpers()) == 1, "started by hand, the wallpaper part ends by itself")


def faults(app, shell, out):
    """A game covers it, something else sits on top, Explorer restarts."""
    app.reset()
    app.config.mkdir(parents=True, exist_ok=True)
    (app.config / "desktop-prefs.json").write_text('{"wallpaper":true}')
    app.start("--minimized")
    first = shown()
    check(bool(first), "shown")
    helper = app.helpers()
    before, t = cpu(tree := family(helper[0])), time.time()
    time.sleep(10)
    print(f"     idle: {(cpu(tree) - before) / (time.time() - t) * 100:.2f}% of one processor core, {len(tree)} processes")

    game = launch(sys.executable, __file__, "--explorer", "game")
    check(wait(lambda: not behind_icons(), 5, .1), "rests while a program covers the whole screen")
    time.sleep(2)
    before, t = cpu(tree), time.time()
    time.sleep(5)
    used = (cpu(tree) - before) / (time.time() - t) * 100
    check(used < 2, f"covered: {used:.2f}% of one processor core")
    kill(game)
    check(bool(shown(6)), "back when that program closes")
    wall = app.page("wallpaper-live")
    check(wall.js("document.visibilityState") == "visible", "and drawing again")

    progman = u.FindWindowW("Progman", None)
    other = next(h for h in children(progman) if cls(h) == "WorkerW")
    u.SetWindowPos(other, children(progman)[0], 0, 0, 0, 0, 0x4013)
    time.sleep(1.5)
    check(bool(behind_icons()), "goes back under the icons when another window took its place")

    kill(shell[0])
    time.sleep(3)
    check(not behind_icons(), "no desktop while Explorer is gone")
    shell[0] = launch(sys.executable, __file__, "--explorer", "new")
    check(bool(shown(25)), "back after Explorer restarted")
    check(app.helpers() != helper, "in a fresh process")


def crashes(app, shell, out):
    """The page's process or the wallpaper's own process dies."""
    app.reset()
    app.config.mkdir(parents=True, exist_ok=True)
    (app.config / "desktop-prefs.json").write_text('{"wallpaper":true}')
    app.start("--minimized")
    check(bool(shown()), "shown")
    wall = app.page("wallpaper-live")
    try:
        wall.w.settimeout(2)
        wall.call("Page.crash")
    except Exception:  # noqa: BLE001 - the page is gone, so it cannot answer
        pass
    gone = wait(lambda: not behind_icons(), 15, .1)  # WebView2 reports the end late on a busy computer: 6 s measured
    check(gone, "the page crashed: its window goes away")
    check(bool(shown(25)), "and comes back")
    kill(app.helpers()[0])
    check(wait(lambda: not behind_icons(), 5, .05), "its process was killed: the desktop is free")
    check(bool(shown(25)), "and it comes back")


def opening(app, shell, out):
    """The settings window right after start: with new and with existing storage. Reports the slowest answer."""
    app.reset()
    slow = []
    for n in range(4):
        if n % 2 == 0:
            shutil.rmtree(app.local / "wallpaper-settings", ignore_errors=True)
        main = app.start()
        wait(lambda: main.js("!!window.__TAURI__") is True, 20, .05)
        t = time.time()
        main.js("window.__o='';__TAURI__.core.invoke('open_wallpaper_settings',{title:'x'}).then(()=>__o='ok',e=>__o='ERR '+e);1")
        gaps, last = 0, time.time()
        while time.time() - t < 25:
            answer = main.js("__o")
            gaps, last = max(gaps, time.time() - last), time.time()
            if answer:
                break
            time.sleep(.05)
        took = time.time() - t
        sheet = app.page("wallpaper-settings")
        wait(lambda: sheet.js("!!document.querySelector('#wp .wp-sheet footer')") is True, 20, .1)
        print(f"     {'new' if n % 2 == 0 else 'known'} storage: answered {answer or 'nothing'} after {took:.1f}s, drawn after {time.time() - t:.1f}s")
        slow.append(took)
        check(answer == "ok" and took < 10, f"settings window answers ({took:.1f}s)")
        kill(app.pid, tree=True)
        time.sleep(1)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("exe", nargs="?")
    parser.add_argument("--id")
    parser.add_argument("--part", choices=("new", "old", "faults", "crash", "open"), default="new")
    parser.add_argument("--pictures")
    parser.add_argument("--explorer", help=argparse.SUPPRESS)
    a = parser.parse_args()
    if a.explorer:
        return explorer(a.explorer)
    if not a.exe or not a.id or a.id == "org.islamicdevcoder.islamictvos":
        parser.error("give a test build and its own identifier")
    u.SetProcessDpiAwarenessContext(ctypes.c_void_p(-4))
    desk = u.CreateDesktopW(DESK, None, None, 0, 0x10000000, None)
    assert desk and u.SetThreadDesktop(desk), ctypes.get_last_error()
    os.environ["WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"] = "--remote-debugging-port=0 --remote-allow-origins=* --mute-audio"
    app, shell = App(Path(a.exe).resolve(), a.id), [launch(sys.executable, __file__, "--explorer", "old" if a.part == "old" else "new")]
    try:
        wait(lambda: u.FindWindowW("Progman", None), 10)
        {"new": normal_use, "old": normal_use, "faults": faults, "crash": crashes, "open": opening}[a.part](app, shell, a.pictures)
    finally:
        kill(app.pid, tree=True)
        for pid in app.helpers():
            kill(pid, tree=True)
        # Also stop any orphaned WebView2 processes for this test identifier whose parent already ended.
        subprocess.run(["powershell", "-NoProfile", "-Command",
                        f"Get-CimInstance Win32_Process -Filter \"Name='msedgewebview2.exe'\" | Where-Object {{ $_.CommandLine -like '*{a.id}*' }} | ForEach-Object {{ Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }}"],
                       capture_output=True, creationflags=0x08000000)
        kill(shell[0])
    print("PASS native wallpaper" if not failures else f"{len(failures)} failure(s)")
    return bool(failures)


if __name__ == "__main__":
    sys.exit(main())
