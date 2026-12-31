#!/usr/bin/env python3
"""
Build the Non-Rooted Standalone Edition of Islamic TV OS.

Produces `dist/standalone/` containing:
  1. Ready-to-host Static Web / PWA app (works on GitHub Pages, Cloudflare Pages,
     any LAN server, or Android TV WebView — zero root companion required!).
  2. LG webOS Non-Rooted App metadata (`appinfo.json`) ready for packaging with
     `ares-package dist/standalone` (LG Developer Mode / LG Content Store).
  3. Android TV / Fire TV WebView & PWA instructions (`README-STANDALONE.md`).

Usage:
    python tools/build_standalone.py
"""
import hashlib
from html import escape
import json
import os
import re
from pathlib import Path
import shutil

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP_DIR = os.environ.get("ITV_APP") or os.path.join(ROOT, "app")
DIST_DIR = os.environ.get("ITV_DIST") or os.path.join(ROOT, "dist")  # both can move, so two builds can run side by side
OUT_DIR = os.path.join(DIST_DIR, "standalone")
VERSION = "6.7.3"
TITLE = f"Islamic TV OS v{VERSION}"
DESCRIPTION = (
    "15 Global Languages · 263 Global Cities · 10-Book 851-Entry Library · "
    "Full-Screen Reading Mode"
)


SITE = "https://islamicdevcoder.github.io/islamic-tv-os/"
RELEASES = "https://github.com/Islamicdevcoder/islamic-tv-os/releases"
SCHOLAR_DIR = Path("assets/library/scholars")
CORE_SCHOLARS = {"index.json", "huwayni.json"}


def optional_scholars(directory, names):
    """shutil.copytree filter for packages that fetch optional catalogs on demand."""
    folder = Path(directory)
    if folder.parts[-3:] != SCHOLAR_DIR.parts:
        return set()
    keep = CORE_SCHOLARS.copy()
    index = folder / "index.json"
    if index.is_file():
        data = json.loads(index.read_text(encoding="utf-8-sig"))
        entries = data if isinstance(data, list) else data.get("scholars", [])
        keep.update(entry["id"] + ".json" for entry in entries if entry.get("bundled") is True)
    return {name for name in names if name.endswith(".json") and name not in keep}


def offline_exclusions(directory, names):
    """Keep scholar portraits and bundled catalogs; omit download-page art, webOS icons, and legacy duplicates."""
    parts = Path(directory).parts
    if parts[-2:] == ("assets", "img"):
        return {"get", "social-preview.png", "app-icon-512.png", "webos-icon-80.png", "webos-icon-130.png"}
    if parts[-2:] == ("assets", "library"):
        return {"heweny-library.json"}
    if parts[-1:] == ("js",):
        return {"heweny-library.js"}
    return optional_scholars(directory, names)


def generate_webos_icons(out_dir):
    """Generate 80x80 and 130x130 PNG launcher icons required by LG webOS appinfo.json."""
    icon_512 = Path(ROOT) / "server" / "mobile-assets" / "app-icon-512.png"
    icon_192 = Path(ROOT) / "server" / "mobile-assets" / "app-icon-192.png"
    src = icon_512 if icon_512.is_file() else icon_192
    img_dir = Path(out_dir) / "assets" / "img"
    img_dir.mkdir(parents=True, exist_ok=True)
    targets = ((80, img_dir / "webos-icon-80.png"), (130, img_dir / "webos-icon-130.png"))
    try:
        from PIL import Image
        with Image.open(src) as im:
            im = im.convert("RGBA")
            for size, dest in targets:
                im.resize((size, size), Image.Resampling.LANCZOS).save(dest, format="PNG", optimize=True)
    except ImportError:
        fallback = icon_192 if icon_192.is_file() else src
        for _, dest in targets:
            shutil.copyfile(fallback, dest)


def resolve_download(match):
    tag = match.group()
    asset = re.search(r"""\sdata-release-asset\s*=\s*(["'])(.*?)\1""", tag, re.I | re.S)
    if not asset:
        return tag
    filename = asset[2].replace("{version}", VERSION)
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._+-]*", filename):
        raise ValueError(f"Invalid release asset filename: {filename}")
    # The download page upgrades only confirmed assets to direct links.
    tag = tag[:asset.start(2)] + filename + tag[asset.end(2):]
    href = f'href="{RELEASES}"'
    updated, count = re.subn(r"""\shref\s*=\s*(["']).*?\1""", " " + href, tag, count=1, flags=re.I | re.S)
    return updated if count else tag[:-1] + " " + href + ">"


def add_metadata(page):
    head, closing, body = page.read_text(encoding="utf-8").partition("</head>")
    if not closing:
        raise ValueError(f"Missing </head> in {page.name}")
    download = page.name == "get.html"
    url = SITE + ("get.html" if download else "")
    title = "Choose your device · Islamic TV OS" if download else TITLE
    description = "Get Islamic TV OS for your browser, desktop, TV or phone." if download else DESCRIPTION
    image = SITE + "assets/img/social-preview.png"
    tags = {
        'rel="canonical"': f'<link rel="canonical" href="{url}">',
        'name="description"': f'<meta name="description" content="{escape(description)}">',
        'property="og:title"': f'<meta property="og:title" content="{escape(title)}">',
        'property="og:description"': f'<meta property="og:description" content="{escape(description)}">',
        'property="og:type"': '<meta property="og:type" content="website">',
        'property="og:url"': f'<meta property="og:url" content="{url}">',
        'property="og:image"': f'<meta property="og:image" content="{image}">',
        'name="twitter:card"': '<meta name="twitter:card" content="summary_large_image">',
        'name="twitter:title"': f'<meta name="twitter:title" content="{escape(title)}">',
        'name="twitter:description"': f'<meta name="twitter:description" content="{escape(description)}">',
        'name="twitter:image"': f'<meta name="twitter:image" content="{image}">',
    }
    if download:
        body = re.sub(r"""<[a-zA-Z][\w:-]*(?:[^>"']|"[^"]*"|'[^']*')*>""", resolve_download, body)
    else:
        head = re.sub(r'data-app-version="[^"]+"', f'data-app-version="{VERSION}"', head)
        tags.update({
            'rel="manifest"': '<link rel="manifest" href="manifest.webmanifest">',
            'rel="icon"': '<link rel="icon" href="assets/img/app-icon-192.png">',
            'name="theme-color"': '<meta name="theme-color" content="#08111F">',
            'name="mobile-web-app-capable"': '<meta name="mobile-web-app-capable" content="yes">',
            'name="apple-mobile-web-app-capable"': '<meta name="apple-mobile-web-app-capable" content="yes">',
            'name="apple-mobile-web-app-status-bar-style"': '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
            'name="apple-mobile-web-app-title"': '<meta name="apple-mobile-web-app-title" content="Islamic TV OS">',
            'rel="apple-touch-icon"': '<link rel="apple-touch-icon" href="assets/img/app-icon-192.png">',
        })
    additions = "".join(f"  {tag}\n" for key, tag in tags.items() if key not in head)
    page.write_text(head + additions + closing + body, encoding="utf-8")


def tree_digest(folder):
    """Include names as well as bytes so added, removed and renamed files count."""
    root = Path(folder)
    digest = hashlib.sha256()
    for path in sorted(p for p in root.rglob("*") if p.is_file()):
        digest.update(path.relative_to(root).as_posix().encode("utf-8") + b"\0")
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def standalone_inputs():
    digest = hashlib.sha256(tree_digest(APP_DIR).encode("ascii"))
    for path in (Path(__file__), Path(ROOT) / "docs/social-preview.png",
                 Path(ROOT) / "server/mobile-assets/app-icon-192.png",
                 Path(ROOT) / "server/mobile-assets/app-icon-512.png"):
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def ensure_standalone(reuse=False):
    """Only share a build while both its inputs and packaged tree still match."""
    if not reuse:
        build()
        return
    out = Path(OUT_DIR)
    if not all((out / name).is_file() for name in ("index.html", "sw.js", "appinfo.json")):
        raise ValueError("Run build_standalone.py before --reuse-standalone")
    if json.loads((out / "appinfo.json").read_bytes()).get("version") != VERSION:
        raise ValueError("Standalone version mismatch. Rebuild before packaging.")
    stamp = out.parent / ".standalone-build.json"
    try:
        recorded = json.loads(stamp.read_bytes())
    except (OSError, ValueError) as error:
        raise ValueError("Missing or invalid standalone build record. Rebuild before packaging.") from error
    if recorded != {"inputs": standalone_inputs(), "output": tree_digest(out)}:
        raise ValueError("Standalone sources or output changed. Rebuild before packaging.")


def build():
    # Keep this record outside every distributable. A failed rebuild must not
    # leave a previously verified tree eligible for reuse.
    stamp = Path(OUT_DIR).parent / ".standalone-build.json"
    stamp.unlink(missing_ok=True)
    inputs = standalone_inputs()
    if os.path.exists(OUT_DIR):
        shutil.rmtree(OUT_DIR)
    os.makedirs(OUT_DIR, exist_ok=True)

    # Publish every scholar catalog on Pages, including those omitted from offline packages.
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
    generate_webos_icons(OUT_DIR)
    appinfo = {
        "id": "com.islamic.tv.sanctuary",
        "version": VERSION,
        "vendor": "Islamic TV OS",
        "type": "web",
        "main": "index.html",
        "title": "Islamic TV OS",
        "icon": "assets/img/webos-icon-80.png",
        "largeIcon": "assets/img/webos-icon-130.png",
        "bgColor": "#08111F",
        "iconColor": "#D4AF37",
        "resolution": "1920x1080",
        "requiredACG": [],
        "handlesRelaunch": True,
        "disableBackHistoryAPI": True,
        "supportQuickStart": True
    }
    with open(os.path.join(OUT_DIR, "appinfo.json"), "w", encoding="utf-8") as f:
        json.dump(appinfo, f, ensure_ascii=False, indent=2)
    ar_res = Path(OUT_DIR) / "resources" / "ar"
    ar_res.mkdir(parents=True, exist_ok=True)
    (ar_res / "appinfo.json").write_text(
        json.dumps({"title": "الواجهة الإسلامية"}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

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
        "short_name": "Islamic TV OS",
        "description": f"{TITLE} · {DESCRIPTION}",
        "start_url": "./",
        "scope": "./",
        "display": "standalone",
        "display_override": ["window-controls-overlay", "standalone", "fullscreen"],
        "orientation": "any",
        "background_color": "#08111F",
        "theme_color": "#08111F",
        "icons": icons,
        "categories": ["lifestyle", "books", "education"],
        "shortcuts": [
            {"name": "Quran", "url": "./#mushaf"},
            {"name": "Reading Mode", "url": "./#reading"},
            {"name": "Adhkar", "url": "./#adhkar"},
        ],
    }
    with open(os.path.join(OUT_DIR, "manifest.webmanifest"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)

    # Hash the final page bytes, including generated metadata.
    out = Path(OUT_DIR)
    add_metadata(out / "index.html")
    if (out / "get.html").is_file():
        add_metadata(out / "get.html")

    # 3b. Precache the shell, offline fonts, geometric SVG patterns, and library data.
    # Omit legacy duplicates and get.html marketing assets from the PWA precache.
    shutil.copyfile(Path(ROOT) / "docs/social-preview.png", out / "assets/img/social-preview.png")
    core = ["./", "./index.html", "./manifest.webmanifest"]
    sw_excluded = {
        "js/heweny-library.js",
        "assets/library/heweny-library.json",
        "assets/img/webos-icon-80.png",
        "assets/img/webos-icon-130.png",
    }
    on_demand = []
    for pattern in ("js/*.js", "css/*.css", "assets/library/**/*.json", "assets/presets/*.json",
                    "assets/fonts/*.woff2", "assets/img/**/*.webp", "assets/img/**/*.svg", "assets/img/*.png",
                    "assets/adhan/*.mp3"):
        for path in sorted(out.glob(pattern)):
            relative = path.relative_to(out)
            rel_posix = relative.as_posix()
            if rel_posix in sw_excluded or rel_posix.startswith("assets/img/get/"):
                continue
            optional = relative.parent == SCHOLAR_DIR and relative.name not in CORE_SCHOLARS
            (on_demand if optional else core).append("./" + rel_posix)
    digest = hashlib.sha256()
    for rel in core[1:] + on_demand:  # "./" aliases index.html
        digest.update(rel.encode("utf-8") + bytes(1))
        digest.update(hashlib.sha256((out / rel).read_bytes()).digest())
    sw_js = (
        f"const CACHE = 'islamic-tv-pwa-v{VERSION}-{digest.hexdigest()[:16]}';\n"
        f"const CORE = {json.dumps(core, indent=2)};\n"
        f"const ON_DEMAND = {json.dumps(on_demand)};\n"
    ) + r"""
const assets = new Set(CORE.concat(ON_DEMAND).map(path => new URL(path, self.location.href).href));

async function checkedFetch(request) {
  const response = await fetch(request);
  if (!response.ok || response.type !== 'basic' || response.status === 206 ||
      response.headers.get('content-length') === '0' || !(await response.clone().blob()).size) {
    throw new Error('Incomplete offline asset');
  }
  return response;
}

self.addEventListener('install', event => {
  // Retain the previous worker if the new shell or library is incomplete.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    async function precache(path) {
      const request = new Request(new URL(path, self.location.href), { cache: 'no-store' });
      try {
        await cache.put(path, await checkedFetch(request));
      } catch (error) {
        // A missing decorative image or recording should not block offline prayer times.
        if (!path.endsWith('.webp') && !path.endsWith('.mp3') && !path.endsWith('/social-preview.png')) throw error;
      }
    }
    for (let offset = 0; offset < CORE.length; offset += 8) {
      await Promise.all(CORE.slice(offset, offset + 8).map(precache));
    }
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('islamic-tv-pwa-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// A player asks for a part of the Adhan. Safari accepts nothing but that part.
async function recording(request, href) {
  const cached = await caches.match(href, { cacheName: CACHE }).catch(() => null);
  if (!cached) return fetch(request);
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || '');
  if (!range) return cached;
  const data = await cached.blob();
  const start = Number(range[1]), end = Math.min(range[2] ? Number(range[2]) : data.size - 1, data.size - 1);
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + data.size } });
  return new Response(data.slice(start, end + 1), { status: 206, headers: {
    'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1),
    'Content-Range': 'bytes ' + start + '-' + end + '/' + data.size } });
}

// The page must use the active version, even during a rolling update.
self.addEventListener('message', event => {
  if (event.data !== 'itv:offline-assets' || !event.ports[0]) return;
  const files = CORE.filter(path => path.startsWith('./assets/library/') || path.startsWith('./assets/fonts/'));
  event.ports[0].postMessage({ name: CACHE, files });
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('.mp3') && assets.has(url.href)) { event.respondWith(recording(request, url.href)); return; }
  if (request.headers.has('range')) return;
  // Canonical keys allow offline demo links without storing query parameters
  // or caching unrelated same-origin requests (e.g. private companion APIs).
  url.search = '';
  url.hash = '';
  if (!assets.has(url.href)) return;
  event.respondWith((async () => {
    // The next version's install refreshes immutable assets in the background.
    if (/\.(woff2|webp|png|svg)$/i.test(url.pathname)) {
      try {
        const cached = await caches.match(url.href, { cacheName: CACHE });
        if (cached) return cached;
      } catch (_) { /* Cache storage may be unavailable. Try the network. */ }
    }
    let response;
    try {
      response = await checkedFetch(request);
    } catch (error) {
      const cached = await caches.match(url.href, { cacheName: CACHE });
      if (cached) return cached;
      throw error;
    }
    // A quota error must not prevent use of a successful network response.
    try { await (await caches.open(CACHE)).put(url.href, response.clone()); } catch (_) {}
    return response;
  })());
});
"""
    (out / "sw.js").write_text(sw_js, encoding="utf-8")

    # 4. Concise deployment guide for Non-Rooted LG TV, Android TV, and Web Hosting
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
    if standalone_inputs() != inputs:
        raise ValueError("Standalone sources changed during the build. Rebuild before packaging.")
    stamp.write_text(json.dumps({"inputs": inputs, "output": tree_digest(out)}), encoding="utf-8")
    print(f"Built Non-Rooted Standalone Edition -> {OUT_DIR}")
    print(f"Files: {files} | Total size: {total_bytes / (1024 * 1024):.2f} MB")


if __name__ == "__main__":
    build()
