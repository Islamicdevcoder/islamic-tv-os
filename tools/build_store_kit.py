#!/usr/bin/env python3
"""Render store PNGs and WebP proofs. Requires Pillow, websocket-client, Chrome,
Windows Georgia/Segoe UI fonts and internet access for the live Mushaf spread.
"""
import base64
import functools
import http.server
import io
import json
import math
import os
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from contextlib import contextmanager
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont, ImageOps
from qa_contrast import CDP, QuietHandler, find_chrome

ROOT = Path(__file__).resolve().parents[1]
DIST = Path(os.environ.get("ITV_DIST") or ROOT / "dist")
SITE = DIST / "standalone"
OUTPUT = DIST / "store-kit"
PROOFS = ROOT / "docs/stores/assets"


def ensure_standalone():
    """Verify dist/standalone exists and matches app/appinfo.json version; rebuild if missing or stale."""
    expected = json.loads((ROOT / "app/appinfo.json").read_text(encoding="utf-8")).get("version")
    appinfo = SITE / "appinfo.json"
    stale = True
    if (SITE / "index.html").is_file() and appinfo.is_file():
        try:
            stale = json.loads(appinfo.read_text(encoding="utf-8")).get("version") != expected
        except (OSError, ValueError):
            stale = True
    if stale:
        subprocess.run([sys.executable, str(ROOT / "tools/build_standalone.py")], check=True)
FONTS = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
SHOTS = [
    ("01-newtab-dark-en", "en", "royal-navy", ""),
    ("02-newtab-dark-ar", "ar", "royal-navy", ""),
    ("03-mushaf-ar", "ar", "royal-navy", "#mushaf"),
    ("04-scholars-hub", "ar", "royal-navy", "#scholars"),
    ("05-andalus-sand-light", "en", "andalus-sand", ""),
]


def publish(image, name, size):
    path = OUTPUT / (name + ".png")
    path.parent.mkdir(parents=True, exist_ok=True)
    image.save(path, optimize=True)
    with Image.open(path) as proof:
        proof.load()
        if proof.format != "PNG" or proof.size != size or not path.stat().st_size:
            raise ValueError(f"Invalid image {name}: {proof.format} {proof.size}")
        proof.thumbnail((800, 500), Image.Resampling.LANCZOS)
        proof.save(PROOFS / (path.stem + ".webp"), quality=84, method=6)
    print(f"OK {name}.png  {size[0]}x{size[1]}  {path.stat().st_size:,} bytes", flush=True)


def store_icon(icon):
    tile = icon.convert("RGBA").resize((96, 96), Image.Resampling.LANCZOS)
    mask = Image.new("L", (384, 384))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 383, 383), radius=80, fill=255)
    canvas = Image.new("RGBA", (128, 128))
    tile.putalpha(ImageChops.multiply(tile.getchannel("A"), mask.resize(tile.size, Image.Resampling.LANCZOS)))
    canvas.paste(tile, (16, 16))
    return canvas


def promo(icon, size):
    """Two compositions with a gold seal and eight-point stars on Royal Navy."""
    small = size[0] == 440
    scale = 3 if small else 2
    w, h = (x * scale for x in size)
    bg = Image.open(SITE / "assets/img/bg-sanctuary.webp").convert("RGB")
    canvas = ImageOps.fit(bg, (w, h), method=Image.Resampling.LANCZOS)
    cx, cy, radius = (220, 84, 54) if small else (1080, 280, 157)
    x, y, r = (v * scale for v in (cx, cy, radius))
    glow = Image.new("L", (w, h))
    ImageDraw.Draw(glow).ellipse((x-r, y-r, x+r, y+r), fill=190)
    canvas.paste("#1A345C", (0, 0, w, h), glow.filter(ImageFilter.GaussianBlur(r)))
    draw = ImageDraw.Draw(canvas, "RGBA")
    gold = "#E5C56B"

    def star(a, b, outer, color, width):
        points = []
        for i in range(17):
            angle = math.pi * i / 8
            d = outer if i % 2 == 0 else outer * 0.762
            points.append((a + d * math.cos(angle), b + d * math.sin(angle)))
        draw.line(points, fill=color, width=width, joint="curve")

    for i in range(2 if small else 7):
        star(x, y, r * (1.45 + i * .185), (212, 175, 55, 124 - 18*i), scale)
    mask = Image.new("L", (2*r, 2*r))
    ImageDraw.Draw(mask).ellipse((0, 0, 2*r-1, 2*r-1), fill=255)
    canvas.paste(icon.resize(mask.size, Image.Resampling.LANCZOS), (x-r, y-r), mask)
    for d in (r, r + 5 * scale):
        draw.ellipse((x-d, y-d, x+d, y+d), outline=gold, width=scale)

    def label(text, font, height, center, color):
        face = ImageFont.truetype(str(FONTS / font), height * scale)
        draw.text(tuple(v*scale for v in center), text, font=face, fill=color, anchor="mm")

    if small:
        label("Islamic TV OS", "georgia.ttf", 44, (220, 186), gold)
        label("Prayer times and Quran in every new tab", "segoeui.ttf", 17, (220, 234), "#F4F1E8")
    else:
        label("N E W   T A B", "seguisb.ttf", 23, (443, 159), "#C9D6EA")
        label("Islamic TV OS", "georgia.ttf", 105, (443, 260), gold)
        star(443*scale, 347*scale, 9*scale, gold, scale)
        for a, b in ((267, 421), (465, 619)):
            draw.line((a*scale, 347*scale, b*scale, 347*scale), fill=gold, width=scale)
        label("Prayer times, Quran and daily reminders", "segoeui.ttf", 33, (443, 410), "#F4F1E8")
    return canvas.resize(size, Image.Resampling.LANCZOS)


class NewTabHandler(QuietHandler):
    """Apply the same root marker as build_extension.py without modifying the site."""

    def do_GET(self):
        parts = urllib.parse.urlsplit(self.path)
        if parts.path == "/js/extension-platform.js":
            body = b"window.__ISLAMIC_TV_PLATFORM__ = 'extension';\n"
            self.send_response(200)
            self.send_header("Content-Type", "application/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if parts.path != "/index.html":
            return super().do_GET()
        html = (SITE / "index.html").read_bytes().replace(
            b"<html ", b'<html data-mode="newtab" ', 1)
        html = html.replace(
            b"<script ", b'<script src="js/extension-platform.js"></script>\n  <script ', 1)
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(html)))
        self.end_headers()
        self.wfile.write(html)


@contextmanager
def browser(handler_class=NewTabHandler):
    chrome = find_chrome()
    if not chrome:
        raise RuntimeError("Install Chrome to capture the store screenshots.")
    handler = functools.partial(handler_class, directory=str(SITE))
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile, \
            http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}/index.html"
        proc = subprocess.Popen([
            chrome, "--headless=new", "--mute-audio", "--no-first-run", "--no-default-browser-check",
            "--disable-background-networking", "--disable-sync",
            "--remote-debugging-port=0",
            f"--user-data-dir={profile}", "about:blank"
        ], stderr=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
        client = None
        try:
            for _ in range(100):
                try:
                    port = (Path(profile) / "DevToolsActivePort").read_text().splitlines()[0]
                    with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=2) as res:
                        tabs = json.load(res)
                    target = next(t for t in tabs if t["type"] == "page")
                    client = CDP(target["webSocketDebuggerUrl"])
                    break
                except (OSError, IndexError, StopIteration):
                    time.sleep(.1)
            if not client:
                raise RuntimeError("Chrome did not open a debugging target")
            client.send("Emulation.setDeviceMetricsOverride", {
                "width": 1280, "height": 800, "deviceScaleFactor": 1, "mobile": False})
            client.send("Network.enable")
            # Do not connect the temporary profile to any running personal companion.
            client.send("Network.setBlockedURLs", {"urls": ["*:8085/*"]})
            # Preboot reads the fast cache. The bridge (or app.js fallback)
            # then reconciles it against the authoritative settings.
            client.send("Page.enable")
            client.send("Page.addScriptToEvaluateOnNewDocument", {"source": """
                if (location.href.startsWith(%s)) {
                    // Deterministic Tuesday daytime (6 Rajab 1448 AH, 15:08 Cairo) for crisp daytime Mushaf and untruncated dates.
                    const T0 = Date.UTC(2026, 11, 15, 13, 8, 46);
                    const RealDate = Date;
                    class FrozenDate extends RealDate {
                        constructor(...a) { if (a.length) super(...a); else super(T0); }
                        static now() { return T0; }
                    }
                    FrozenDate.UTC = RealDate.UTC; FrozenDate.parse = RealDate.parse;
                    window.Date = FrozenDate;
                    const query = new URLSearchParams(location.search);
                    const saved = JSON.stringify({
                        wizardDone: true, wizardPending: false,
                        digits: query.get('lang') === 'en' ? 'latn' : 'ar'
                    });
                    for (const key of ['itv.settings.fast', 'islamic-tv.settings', 'itv.settings'])
                        localStorage.setItem(key, saved);
                }
            """ % json.dumps(base)})
            yield client, base
        finally:
            if client:
                try:
                    client.send("Browser.close")
                except (OSError, RuntimeError):
                    pass
                client.close()
            else:
                proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait()
            server.shutdown()


def prepare_screenshot(client):
    # Exclude changeable library totals and the selected reciter from publicity.
    client.eval("""document.querySelectorAll('.pc-counter, #rm-progress, #m-reciter-val')
        .forEach(el => el.style.setProperty('display', 'none', 'important'))""")
    if not client.eval("""(() => {
        const wizard = document.getElementById('wizard-modal');
        return wizard?.getAttribute('aria-hidden') === 'true' &&
            !wizard.getClientRects().length && !wizard.classList.contains('is-open');
    })()"""):
        raise RuntimeError("Cannot verify that the Welcome wizard is hidden. Refusing capture.")


def capture(client, base, name, lang, theme, section):
    # Force a full navigation even when only the boot-time hash changes.
    url = f"{base}?newtab=1&lang={lang}&theme={theme}&shot={name}{section}"
    client.send("Page.navigate", {"url": url})
    checks = {
        "": "document.querySelector('#room-home.is-active #pc-body')?.innerText.trim()",
        "#mushaf": "document.querySelectorAll('#room-mushaf.is-active img.is-ready').length === 2",
        "#reading": "document.querySelector('#reading-modal[aria-hidden=false] #rm-text')?.innerText.trim()",
        "#scholars": "document.querySelectorAll('#room-youtube.is-active .sl-card').length >= 4",
    }
    ready = f"""location.href === {json.dumps(url)} && document.readyState === 'complete' &&
        window.__ISLAMIC_APP__?.getState().lang === '{lang}' &&
        window.__ISLAMIC_APP__.getState().theme === '{theme}' && !!({checks[section]})"""
    deadline = time.monotonic() + 45
    while not client.eval(ready):
        if time.monotonic() > deadline:
            state = client.eval("document.body.innerText.slice(0, 260)")
            raise RuntimeError(f"View did not finish loading: {name} {state!r}")
        time.sleep(.2)
    client.eval("document.fonts.ready.then(() => true)")
    time.sleep(1.6)  # Entrance transitions, deferred library and card layout.
    if section == "":
        # Advance to an uplifting serenity verse (Ash-Sharh 94:5) instead of a condolence verse.
        client.eval("""(() => {
            const btn = document.querySelector('[data-action="cardNext"]');
            for (let i = 0; i < 80; i++) {
                const txt = document.querySelector('#pc-body')?.innerText || '';
                if (txt.includes('العُسْرِ') || txt.includes('بِذِكْرِ اللَّهِ') || txt.includes('فَتَرْضَى')) break;
                if (!btn) break;
                btn.click();
            }
        })()""")
        time.sleep(0.4)
    if client.eval("!!document.querySelector('#nt-search-input')"):
        raise RuntimeError("Unexpected custom search field. Refresh the standalone store build.")
    if client.eval("""document.documentElement.dataset.mode !== 'newtab' ||
            performance.getEntriesByType('resource').some(r => r.name.includes('open-meteo.com'))"""):
        raise RuntimeError("New Tab privacy defaults failed. Verify the extension marker and weather opt-in.")
    prepare_screenshot(client)
    data = client.send("Page.captureScreenshot", {"format": "png"})["data"]
    publish(Image.open(io.BytesIO(base64.b64decode(data))), "screenshots/" + name, (1280, 800))


def main():
    ensure_standalone()
    PROOFS.mkdir(parents=True, exist_ok=True)
    with Image.open(ROOT / "server/mobile-assets/app-icon-512.png") as source:
        publish(store_icon(source), "chrome-edge/icon-128", (128, 128))
        icon = source.convert("RGB")
    publish(icon.resize((300, 300), Image.Resampling.LANCZOS), "edge/logo-300x300", (300, 300))
    for name, size in (("small", (440, 280)), ("marquee", (1400, 560))):
        publish(promo(icon, size), f"chrome-edge/promo-{name}-{size[0]}x{size[1]}", size)
    with browser() as (client, base):
        for shot in SHOTS:
            capture(client, base, *shot)


if __name__ == "__main__":
    main()
