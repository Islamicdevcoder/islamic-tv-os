#!/usr/bin/env python3
"""
Build the Non-Rooted Standalone Edition of Islamic TV OS v5.0.0.

Produces `dist/standalone/` containing:
  1. Ready-to-host Static Web / PWA app (works on GitHub Pages, Cloudflare Pages,
     any LAN server, or Android TV WebView — zero root companion required!).
  2. LG webOS Non-Rooted App metadata (`appinfo.json`) ready for packaging with
     `ares-package dist/standalone` (LG Developer Mode / LG Content Store).
  3. Android TV / Fire TV WebView & PWA instructions (`README-STANDALONE.md`).

Usage:
    python tools/build_standalone.py
"""
import json
import os
from pathlib import Path
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.path.join(ROOT, "app")
OUT_DIR = os.path.join(ROOT, "dist", "standalone")


def build():
    if os.path.exists(OUT_DIR):
        shutil.rmtree(OUT_DIR)
    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Copy full web frontend cleanly (HTML, CSS, JS, fonts, WebP artworks)
    shutil.copytree(APP_DIR, OUT_DIR, dirs_exist_ok=True)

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
        "version": "5.0.0",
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

    # 3. Web App / PWA / Android TV Manifest
    manifest = {
        "name": "الواجهة الإسلامية · Islamic TV OS",
        "short_name": "Islamic TV",
        "description": "4K Islamic Smart TV Sanctuary: Prayer Times, 604-page Mushaf, 10 Languages, Adhkar, Masjid Board & Quran Radios",
        "start_url": "./index.html",
        "display": "fullscreen",
        "orientation": "landscape",
        "background_color": "#0A1424",
        "theme_color": "#0A1424",
        "icons": [
            {
                "src": "assets/img/cards/art-makkah.webp",
                "sizes": "480x270",
                "type": "image/webp"
            }
        ]
    }
    with open(os.path.join(OUT_DIR, "manifest.webmanifest"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    # 4. Inject manifest link into standalone index.html (non-destructive)
    idx_path = os.path.join(OUT_DIR, "index.html")
    with open(idx_path, "r", encoding="utf-8") as f:
        html = f.read()
    if 'manifest.webmanifest' not in html:
        html = html.replace(
            '<meta name="color-scheme" content="dark">',
            '<meta name="color-scheme" content="dark">\n  <link rel="manifest" href="manifest.webmanifest">',
            1,
        )
        with open(idx_path, "w", encoding="utf-8") as f:
            f.write(html)

    # 5. Concise deployment guide for Non-Rooted LG TV, Android TV, and Web Hosting
    readme = """# Islamic TV OS v5.0.0 — Non-Rooted Standalone Edition

Works on **any Smart TV, Android TV, non-rooted LG webOS TV (Developer Mode / Content Store), or modern browser** with zero root access and zero companion server required.

## What Works Out of the Box (Zero Root)
- **5 Bespoke 4K Themes** (Royal Navy, Madinah Emerald, Makkah Kiswah, Andalus Sand, Damascus Teal)
- **10 Global Languages** with automatic RTL/LTR mirroring (`ar, en, fr, tr, ur, id, bn, ms, ru, de`)
- **Offline Astronomical Prayer Engine** (100+ global cities, Hijri calendar, Ramadan Imsak/Iftar, Iqama countdown)
- **604-Page Madinah Mushaf** with synced ayah audio (20 reciters), Arabic Tafsir Al-Muyassar, and on-demand Quran Translations in 9 languages
- **21 Full-Surah Reciters & 11 Live 24/7 Quran Radios** (including Abdul Rahman Al-Majed, Nasser Al-Qatami, Khalid Al-Jaleel, Al-Husary, Al-Minshawi)
- **366 Authentic Islamic Library Cards** + **Daily Adhkar & Focus Mode**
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
   ares-install --device mytv dist/com.islamic.tv.sanctuary_5.0.0_all.ipk
   ares-launch --device mytv com.islamic.tv.sanctuary
   ```
3. **Static Web Hosting (GitHub Pages / Cloudflare Pages / Netlify):**
   Upload the `dist/standalone/` directory directly — zero build step needed.
"""
    with open(os.path.join(OUT_DIR, "README-STANDALONE.md"), "w", encoding="utf-8") as f:
        f.write(readme)

    # Count total files & size
    files = 0
    total_bytes = 0
    for r, _, fns in os.walk(OUT_DIR):
        for fn in fns:
            files += 1
            total_bytes += os.path.getsize(os.path.join(r, fn))
    print(f"Built Non-Rooted Standalone Edition -> {OUT_DIR}")
    print(f"Files: {files} | Total size: {total_bytes / (1024 * 1024):.2f} MB")


if __name__ == "__main__":
    build()
