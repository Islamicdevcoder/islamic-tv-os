#!/usr/bin/env python3
"""
Build Live Desktop Wallpaper package for Lively Wallpaper (free/open-source)
and Steam Wallpaper Engine from `dist/standalone/`.

Outputs:
  - dist/wallpaper/
  - dist/islamic-tv-wallpaper.zip

Usage:
    python tools/build_wallpaper.py
"""
import json
import re
import shutil
import zipfile
from pathlib import Path
from PIL import Image

from build_standalone import optional_scholars

ROOT = Path(__file__).resolve().parent.parent
STANDALONE_DIR = ROOT / "dist" / "standalone"
OUT_DIR = ROOT / "dist" / "wallpaper"
ZIP_PATH = ROOT / "dist" / "islamic-tv-wallpaper.zip"
PREVIEW_SRC = ROOT / "docs" / "gallery" / "01-home-sanctuary.webp"
VERSION = "5.5.0"

SKIP_FILES = {"get.html", "appinfo.json", "manifest.webmanifest", "sw.js", ".nojekyll", "README-STANDALONE.md"}
# Artwork used only by the hosted get.html download page.
SKIP_DIRS = {Path("assets/img/get")}


def skip_dirs(directory, names):
    """Leave out download-page-only folders when copying the standalone build."""
    relative = Path(directory).relative_to(STANDALONE_DIR)
    return optional_scholars(directory, names) | {name for name in names if relative / name in SKIP_DIRS}


def ensure_standalone():
    import subprocess
    import sys
    subprocess.run([sys.executable, str(ROOT / "tools" / "build_standalone.py")], check=True)


def build():
    ensure_standalone()
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for item in STANDALONE_DIR.iterdir():
        if item.name in SKIP_FILES:
            continue
        dst = OUT_DIR / item.name
        if item.is_dir():
            shutil.copytree(item, dst, ignore=skip_dirs)
        else:
            shutil.copy2(item, dst)

    # Both hosts require an actual file path. data-mode is the app's file-safe
    # equivalent of ?wallpaper=1, available even before the first script runs.
    idx_path = OUT_DIR / "index.html"
    html = idx_path.read_text(encoding="utf-8")
    html = re.sub(r'\s*<link rel="manifest"[^>]*>\s*', "\n", html)
    html, count = re.subn(r'<html\b', '<html data-mode="wallpaper" data-offline="1"', html, count=1)
    if not count:
        raise ValueError("Missing wallpaper root element")
    # Only allow outbound requests for optional scholar catalogs.
    html = html.replace("<head>", """<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; connect-src 'self' data: blob: https://islamicdevcoder.github.io/islamic-tv-os/assets/library/scholars/; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'">""", 1)
    idx_path.write_text(html, encoding="utf-8")

    # Crisp 960x540 preview thumbnail for Lively Wallpaper & Wallpaper Engine
    preview_src = PREVIEW_SRC if PREVIEW_SRC.exists() else (ROOT / "app" / "assets" / "img" / "bg-theme-teal.webp")
    with Image.open(preview_src) as im:
        im = im.convert("RGB")
        im.thumbnail((960, 540), Image.Resampling.LANCZOS)
        im.save(OUT_DIR / "preview.jpg", format="JPEG", quality=88, optimize=True)

    # Lively Wallpaper metadata (Arguments MUST be null unless using built-in Lively flags)
    lively_info = {
        "AppVersion": f"{VERSION}.0",
        "Title": "Islamic TV OS — Live Prayer & Ayah Wallpaper",
        "Thumbnail": "preview.jpg",
        "Preview": "preview.jpg",
        "Desc": "Calm, 100% offline Islamic desktop wallpaper with live astronomical prayer times, Hijri calendar, and rotating Quran/Hadith cards in 15 languages.",
        "Author": "Islamicdevcoder",
        "License": "MIT",
        "Contact": "https://github.com/Islamicdevcoder/islamic-tv-os",
        "Type": 1,
        "FileName": "index.html",
        "Arguments": None,
        "IsAbsolutePath": False,
    }
    (OUT_DIR / "LivelyInfo.json").write_text(json.dumps(lively_info, ensure_ascii=False, indent=2), encoding="utf-8")

    # Lively Wallpaper live right-click customization controls
    lively_props = {
        "theme": {
            "type": "dropdown",
            "value": 0,
            "text": "Theme",
            "items": ["Damascus Teal", "Royal Navy", "Madinah Emerald", "Makkah Kiswah", "Andalus Sand"],
        },
        "language": {
            "type": "dropdown",
            "value": 0,
            "text": "Language",
            "items": [
                "Arabic", "English", "French", "Turkish", "Urdu",
                "Indonesian", "Bengali", "Malay", "Russian", "German",
                "Chinese", "Spanish", "Persian", "Hindi", "Swahili",
            ],
        },
        "city": {
            "type": "textbox",
            "value": "Cairo",
            "text": "City (263 global cities, e.g. Cairo, Makkah, London, Istanbul)",
        },
        "nightDim": {
            "type": "checkbox",
            "value": False,
            "text": "Calm Night Dim Mode",
        },
    }
    (OUT_DIR / "LivelyProperties.json").write_text(json.dumps(lively_props, ensure_ascii=False, indent=2), encoding="utf-8")

    # Steam Wallpaper Engine metadata & properties
    we_project = {
        "title": "Islamic TV OS — Live Prayer & Ayah Wallpaper",
        "description": "Calm 100% local Islamic desktop wallpaper with offline prayer times, Hijri date, and rotating Quran/Hadith cards in 15 languages.",
        "file": "index.html",
        "preview": "preview.jpg",
        "type": "web",
        "general": {
            "properties": {
                "theme": {
                    "order": 1,
                    "text": "Theme",
                    "type": "combo",
                    "value": "damascus-teal",
                    "options": [
                        {"label": "Damascus Teal", "value": "damascus-teal"},
                        {"label": "Royal Navy", "value": "royal-navy"},
                        {"label": "Madinah Emerald", "value": "madinah-emerald"},
                        {"label": "Makkah Kiswah", "value": "makkah-kiswah"},
                        {"label": "Andalus Sand", "value": "andalus-sand"},
                    ],
                },
                "language": {
                    "order": 2,
                    "text": "Language",
                    "type": "combo",
                    "value": "ar",
                    "options": [
                        {"label": "Arabic", "value": "ar"},
                        {"label": "English", "value": "en"},
                        {"label": "French", "value": "fr"},
                        {"label": "Turkish", "value": "tr"},
                        {"label": "Urdu", "value": "ur"},
                        {"label": "Indonesian", "value": "id"},
                        {"label": "Bengali", "value": "bn"},
                        {"label": "Malay", "value": "ms"},
                        {"label": "Russian", "value": "ru"},
                        {"label": "German", "value": "de"},
                        {"label": "Chinese", "value": "zh"},
                        {"label": "Spanish", "value": "es"},
                        {"label": "Persian", "value": "fa"},
                        {"label": "Hindi", "value": "hi"},
                        {"label": "Swahili", "value": "sw"},
                    ],
                },
                "city": {
                    "order": 3,
                    "text": "City",
                    "type": "textinput",
                    "value": "Cairo",
                },
                "nightdim": {
                    "order": 4,
                    "text": "Calm Night Dim",
                    "type": "bool",
                    "value": False,
                },
            }
        },
    }
    (OUT_DIR / "project.json").write_text(json.dumps(we_project, ensure_ascii=False, indent=2), encoding="utf-8")

    # Zip ready for Lively drag-and-drop
    if ZIP_PATH.exists():
        ZIP_PATH.unlink()
    with zipfile.ZipFile(ZIP_PATH, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        for file_path in sorted(OUT_DIR.rglob("*")):
            if file_path.is_file():
                zf.write(file_path, file_path.relative_to(OUT_DIR).as_posix())

    size_mb = ZIP_PATH.stat().st_size / (1024 * 1024)
    print(f"OK Live Wallpaper -> {ZIP_PATH} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    build()
