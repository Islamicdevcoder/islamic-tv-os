#!/usr/bin/env python3
"""
Build the Non-Rooted Standalone Edition of Islamic TV OS v5.1.2.

Produces `dist/standalone/` containing:
  1. Ready-to-host Static Web / PWA app (works on GitHub Pages, Cloudflare Pages,
     any LAN server, or Android TV WebView — zero root companion required!).
  2. LG webOS Non-Rooted App metadata (`appinfo.json`) ready for packaging with
     `ares-package dist/standalone` (LG Developer Mode / LG Content Store).
  3. Android TV / Fire TV WebView & PWA instructions (`README-STANDALONE.md`).

Usage:
    python tools/build_standalone.py
"""
from html import escape
import json
import os
from pathlib import Path
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.path.join(ROOT, "app")
OUT_DIR = os.path.join(ROOT, "dist", "standalone")
VERSION = "5.1.2"
TITLE = f"Islamic TV OS v{VERSION}"
DESCRIPTION = (
    "15 Global Languages · 263 Global Cities · 10-Book 851-Entry Library · "
    "Full-Screen Reading Mode"
)


def build():
    if os.path.exists(OUT_DIR):
        shutil.rmtree(OUT_DIR)
    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Copy full web frontend cleanly (HTML, CSS, JS, fonts, WebP artworks)
    shutil.copytree(APP_DIR, OUT_DIR, dirs_exist_ok=True)
    (Path(OUT_DIR) / ".nojekyll").write_bytes(b"")

    # Keep each reading book at its original relative URL, including nested collections.
    library = Path(APP_DIR) / "assets" / "library"
    for book in library.rglob("*.json"):
        packaged = Path(OUT_DIR) / book.relative_to(APP_DIR)
        if packaged.read_bytes() != book.read_bytes():
            raise ValueError(f"Incomplete standalone book: {book.name}")
        json.loads(packaged.read_text(encoding="utf-8-sig"))

    # 2. LG webOS non-rooted appinfo.json (compatible with ares-package & Developer Mode)
    appinfo = {
        "id": "com.islamic.tv.sanctuary",
        "version": VERSION,
        "vendor": "Islamic TV OS",
        "type": "web",
        "main": "index.html",
        "title": "الواجهة الإسلامية · Islamic TV",
        "icon": "assets/img/cards/art-makkah.webp",
        "largeIcon": "assets/img/cards/art-makkah.webp",
        "bgColor": "#0A1424",
        "iconColor": "#D4AF37",
        "resolution": "1920x1080",
        "handlesRelaunch": True,
        "disableBackHistoryAPI": True,
        "supportQuickStart": True
    }
    with open(os.path.join(OUT_DIR, "appinfo.json"), "w", encoding="utf-8") as f:
        json.dump(appinfo, f, ensure_ascii=False, indent=2)

    # 3. Web App / Desktop PWA / Android TV Manifest
    icons = []
    for size in (192, 512):
        filename = f"app-icon-{size}.png"
        src = f"assets/img/{filename}"
        shutil.copyfile(Path(ROOT) / "server" / "mobile-assets" / filename, Path(OUT_DIR) / src)
        icons.append({"src": src, "sizes": f"{size}x{size}", "type": "image/png", "purpose": "any"})
        icons.append({"src": src, "sizes": f"{size}x{size}", "type": "image/png", "purpose": "maskable"})
    manifest = {
        "name": "الواجهة الإسلامية · Islamic TV OS",
        "short_name": "Islamic TV",
        "description": f"{TITLE} · {DESCRIPTION}",
        "start_url": "./?demo=1",
        "scope": "./",
        "display": "standalone",
        "display_override": ["window-controls-overlay", "standalone", "fullscreen"],
        "orientation": "any",
        "background_color": "#0A1424",
        "theme_color": "#0A1424",
        "icons": icons,
    }
    with open(os.path.join(OUT_DIR, "manifest.webmanifest"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    # 3b. Lightweight Offline-First Service Worker (Network-First + non-zero-byte guard)
    sw_js = f"""const CACHE = 'islamic-tv-pwa-v{VERSION}';
const CORE = [
  './',
  './index.html',
  './manifest.webmanifest',
  './js/preboot.js',
  './js/app.js',
  './js/desktop-modes.js',
  './js/mobile-ux.js',
  './css/theme.css',
  './css/home.css',
  './css/desktop-modes.css',
  './css/mobile-home.css',
  './css/mobile-rooms.css',
  './css/mobile-modals.css'
];
self.addEventListener('install', (e) => {{
  e.waitUntil(
    caches.open(CACHE).then((c) => Promise.all(
      CORE.map((u) => fetch(u, {{ cache: 'no-store' }}).then((r) => {{
        if (!r || !r.ok) return;
        const cl = r.headers.get('content-length');
        if (cl === '0') return;
        return r.clone().blob().then((b) => {{ if (b.size > 0) return c.put(u, r); }});
      }}).catch(() => {{}}))
    )).catch(() => {{}})
  );
  self.skipWaiting();
}});
self.addEventListener('activate', (e) => {{
  e.waitUntil(
    caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('islamic-tv-pwa-') && k !== CACHE).map((k) => caches.delete(k))))
  );
  self.clients.claim();
}});
self.addEventListener('fetch', (e) => {{
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const matchOpts = {{ ignoreSearch: url.pathname.endsWith('/') || url.pathname.endsWith('/index.html') }};
  e.respondWith(
    fetch(req).then((res) => {{
      if (res && res.ok && res.type === 'basic') {{
        const cl = res.headers.get('content-length');
        if (cl !== '0') {{
          const copy = res.clone();
          res.clone().blob().then((b) => {{
            if (b.size > 0) caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {{}});
          }}).catch(() => {{}});
        }}
      }}
      return res;
    }}).catch(() => caches.match(req, matchOpts))
  );
}});
"""
    (Path(OUT_DIR) / "sw.js").write_text(sw_js, encoding="utf-8")

    # 4. Add only missing metadata to the standalone copy.
    idx_path = Path(OUT_DIR) / "index.html"
    head, closing, body = idx_path.read_text(encoding="utf-8").partition("</head>")
    if not closing:
        raise ValueError("Missing </head> in standalone index.html")
    tags = {
        'rel="manifest"': '<link rel="manifest" href="manifest.webmanifest">',
        'property="og:title"': f'<meta property="og:title" content="{escape(TITLE)}">',
        'property="og:description"': f'<meta property="og:description" content="{escape(DESCRIPTION)}">',
        'name="description"': f'<meta name="description" content="{escape(DESCRIPTION)}">',
    }
    additions = "".join(f"  {tag}\n" for key, tag in tags.items() if key not in head)
    idx_path.write_text(head + additions + closing + body, encoding="utf-8")

    # 5. Concise deployment guide for Non-Rooted LG TV, Android TV, and Web Hosting
    readme = f"""# {TITLE} — Non-Rooted Standalone Edition

Works on **any Smart TV, Android TV, non-rooted LG webOS TV (Developer Mode / Content Store), or modern browser** with zero root access and zero companion server required.

## What Works Out of the Box (Zero Root)
- **5 Bespoke 4K Themes** (Royal Navy, Madinah Emerald, Makkah Kiswah, Andalus Sand, Damascus Teal)
- **15 Global Languages** with automatic RTL/LTR mirroring (`ar, en, fr, tr, ur, id, bn, ms, ru, de, zh, es, fa, hi, sw`)
- **Offline Astronomical Prayer Engine** (263 Global Cities, Hijri calendar, Ramadan Imsak/Iftar, Iqama countdown)
- **604-Page Madinah Mushaf** with synced ayah audio, Arabic Tafsir Al-Muyassar, and on-demand Quran translations
- **Full-Surah Recitations & Live Quran Radios**
- **10-Book 851-Entry Library** with **Full-Screen Reading Mode**, **Daily Adhkar & Focus Mode**
- **Simple / Advanced Mode**, **Elderly Large-Print Mode**, **Full-Screen Masjid Prayer Board**, **Friday Surah Al-Kahf Reminder**, and **Quiet Household Khatmah Tracker**

## Quick Launch Options
1. **Local / LAN / Smart TV Browser:**
   ```bash
   cd dist/standalone
   python -m http.server 8090
   ```
   Open `http://<YOUR-PC-IP>:8090` on any TV browser (LG Web Browser, Samsung Tizen, Android TV TVBro, Fire TV Silk).
2. **Non-Rooted LG webOS TV (Official Developer Mode `.ipk`):**
   ```bash
   ares-package dist/standalone -o dist/
   ares-install --device mytv dist/com.islamic.tv.sanctuary_{VERSION}_all.ipk
   ares-launch --device mytv com.islamic.tv.sanctuary
   ```
3. **Static Web Hosting (GitHub Pages / Cloudflare Pages / Netlify):**
   Upload the `dist/standalone/` directory directly — zero build step needed.
   Append `?demo=1` to the hosted URL for the browser demo or `?demo=1&lang=fr` to start it in French.
"""
    with open(os.path.join(OUT_DIR, "README-STANDALONE.md"), "w", encoding="utf-8") as f:
        f.write(readme)

    # Count total files & size, and fail loudly if any real asset is 0 bytes
    files = 0
    total_bytes = 0
    empty_files = []
    for r, _, fns in os.walk(OUT_DIR):
        for fn in fns:
            fp = os.path.join(r, fn)
            sz = os.path.getsize(fp)
            if fn != ".nojekyll" and sz == 0:
                empty_files.append(os.path.relpath(fp, OUT_DIR))
            files += 1
            total_bytes += sz
    if empty_files:
        raise ValueError(f"Zero-byte files detected in standalone build: {empty_files}")
    print(f"Built Non-Rooted Standalone Edition -> {OUT_DIR}")
    print(f"Files: {files} | Total size: {total_bytes / (1024 * 1024):.2f} MB")


if __name__ == "__main__":
    build()
