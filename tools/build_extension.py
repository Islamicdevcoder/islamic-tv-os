#!/usr/bin/env python3
"""
Build Manifest V3 Browser New Tab Extensions for Chrome, Edge, and Firefox
from `dist/standalone/` (single source of truth).

Outputs:
  - dist/extension-chrome/  + dist/islamic-tv-extension-chrome.zip   (Chrome & Edge)
  - dist/extension-firefox/ + dist/islamic-tv-extension-firefox.zip  (Firefox AMO)

Usage:
    python tools/build_extension.py
"""
import json
import re
import shutil
import zipfile
from pathlib import Path
from PIL import Image

from build_standalone import offline_exclusions

ROOT = Path(__file__).resolve().parent.parent
STANDALONE_DIR = ROOT / "dist" / "standalone"
ICON_SRC = ROOT / "server" / "mobile-assets" / "app-icon-512.png"
VERSION = "6.2.0"

SKIP_FILES = {"get.html", "appinfo.json", "manifest.webmanifest", "sw.js", ".nojekyll", "README-STANDALONE.md"}


def ensure_standalone():
    import subprocess
    import sys
    subprocess.run([sys.executable, str(ROOT / "tools" / "build_standalone.py")], check=True)


def verify_mv3_csp(html: str, path: Path):
    inline_scripts = re.findall(r"<script(?![^>]*\bsrc=)[^>]*>", html, flags=re.IGNORECASE)
    if inline_scripts:
        raise ValueError(f"MV3 CSP violation: inline <script> found in {path}: {inline_scripts}")
    inline_handlers = re.findall(r"\bon[a-z]+\s*=", html, flags=re.IGNORECASE)
    if inline_handlers:
        raise ValueError(f"MV3 CSP violation: inline event handlers in {path}: {inline_handlers[:5]}")


def write_locales(out_dir: Path):
    translations = {
        "en": (
            "Islamic TV OS — Prayer Times & Quran New Tab",
            "Open a new tab to see local prayer times, read a daily reminder or turn the pages of the Quran. No account needed.",
        ),
        "ar": (
            "الواجهة الإسلامية — مواقيت الصلاة والمصحف",
            "افتح علامة تبويب جديدة لتعرف مواقيت الصلاة في مدينتك، وتقرأ تذكرة يومية أو تتصفح المصحف دون الحاجة إلى حساب.",
        ),
    }
    for locale, (name, description) in translations.items():
        if len(description) > 132:
            raise ValueError(f"Extension description too long for {locale}")
        path = out_dir / "_locales" / locale / "messages.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        messages = {"extName": {"message": name}, "extDesc": {"message": description}}
        path.write_text(json.dumps(messages, ensure_ascii=False, indent=2), encoding="utf-8")


def generate_icons(dest_icons_dir: Path):
    dest_icons_dir.mkdir(parents=True, exist_ok=True)
    with Image.open(ICON_SRC) as im:
        im = im.convert("RGBA")
        for size in (16, 32, 48, 128):
            resized = im.resize((size, size), Image.Resampling.LANCZOS)
            resized.save(dest_icons_dir / f"icon-{size}.png", format="PNG", optimize=True)


def build_target(target_name: str, out_dir: Path, zip_path: Path, firefox: bool = False):
    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # Copy standalone web files cleanly without webOS/PWA-only metadata
    for item in STANDALONE_DIR.iterdir():
        if item.name in SKIP_FILES:
            continue
        dst = out_dir / item.name
        if item.is_dir():
            shutil.copytree(item, dst, ignore=offline_exclusions)
        else:
            shutil.copy2(item, dst)

    # Create CSP-clean newtab.html with data-mode="newtab"
    idx_path = out_dir / "index.html"
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(r'\s*<link rel="manifest"[^>]*>\s*', "\n", html)
    if "<html " in html:
        html = html.replace("<html ", '<html data-mode="newtab" ', 1)
    else:
        html = html.replace("<html>", '<html data-mode="newtab">', 1)
    # Run before preboot and the shared settings/audio listeners. All new tabs
    # share the extension origin for storage events and BroadcastChannel, with
    # no extension APIs, background worker, inline code or extra permissions.
    html, count = re.subn(
        r"<script\b", '<script src="js/extension-platform.js"></script>\n  <script',
        html, count=1, flags=re.IGNORECASE,
    )
    if not count:
        raise ValueError("Missing extension bootstrap script")
    (out_dir / "js" / "extension-platform.js").write_text(
        "window.__ISLAMIC_TV_PLATFORM__ = 'extension';\n", encoding="utf-8",
    )
    verify_mv3_csp(html, out_dir / "newtab.html")
    (out_dir / "newtab.html").write_text(html, encoding="utf-8")
    idx_path.unlink(missing_ok=True)

    # Chrome Web Store & Edge Add-ons reject packages containing any nested manifest.json.
    lib_manifest = out_dir / "assets" / "library" / "manifest.json"
    if lib_manifest.exists():
        lib_manifest.replace(out_dir / "assets" / "library" / "catalog.json")

    if any(out_dir.rglob("manifest.json")):
        raise ValueError("Nested extension manifest detected")
    for excluded in (
        Path("assets/img/social-preview.png"),
        Path("assets/img/app-icon-512.png"),
        Path("js/heweny-library.js"),
        Path("assets/library/heweny-library.json"),
    ):
        if (out_dir / excluded).exists():
            raise ValueError(f"Unused file slipped into extension: {excluded}")
    huwayni = Path("assets/library/scholars/huwayni.json")
    if not (out_dir / huwayni).is_file() or (out_dir / huwayni).read_bytes() != (STANDALONE_DIR / huwayni).read_bytes():
        raise ValueError("Missing or incomplete bundled scholar catalog: scholars/huwayni.json")

    write_locales(out_dir)
    generate_icons(out_dir / "icons")

    # Manifest V3 (zero scary permissions, 100% local & privacy-first)
    manifest = {
        "manifest_version": 3,
        "default_locale": "en",
        "name": "__MSG_extName__",
        "homepage_url": "https://islamicdevcoder.github.io/islamic-tv-os/get.html",
        "short_name": "Islamic TV",
        "version": VERSION,
        "description": "__MSG_extDesc__",
        "icons": {
            "16": "icons/icon-16.png",
            "32": "icons/icon-32.png",
            "48": "icons/icon-48.png",
            "128": "icons/icon-128.png",
        },
        "chrome_url_overrides": {
            "newtab": "newtab.html",
        },
        "permissions": [],
    }
    if firefox:
        manifest["browser_specific_settings"] = {
            "gecko": {
                "id": "islamic-tv-os@islamicdevcoder.org",
                "strict_min_version": "109.0",
                "data_collection_permissions": {
                    "required": ["none"]
                },
            }
        }
    (out_dir / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # Zip cleanly with forward slashes
    if zip_path.exists():
        zip_path.unlink()
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for file_path in sorted(out_dir.rglob("*")):
            if file_path.is_file():
                zf.write(file_path, file_path.relative_to(out_dir).as_posix())

    size_mb = zip_path.stat().st_size / (1024 * 1024)
    print(f"OK {target_name:18s} -> {zip_path} ({size_mb:.2f} MB)")


def build():
    ensure_standalone()
    build_target(
        "Chrome / Edge MV3",
        ROOT / "dist" / "extension-chrome",
        ROOT / "dist" / "islamic-tv-extension-chrome.zip",
        firefox=False,
    )
    build_target(
        "Firefox MV3",
        ROOT / "dist" / "extension-firefox",
        ROOT / "dist" / "islamic-tv-extension-firefox.zip",
        firefox=True,
    )


if __name__ == "__main__":
    build()
