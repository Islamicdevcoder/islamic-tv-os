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
import argparse
import json
import re
import shutil
import zipfile
from pathlib import Path
from PIL import Image

from build_standalone import ensure_standalone, offline_exclusions

ROOT = Path(__file__).resolve().parent.parent
STANDALONE_DIR = ROOT / "dist" / "standalone"
OUT_DIR = ROOT / "dist" / "wallpaper"
ZIP_PATH = ROOT / "dist" / "islamic-tv-wallpaper.zip"
PREVIEW_SRC = ROOT / "docs" / "gallery" / "01-home-sanctuary.webp"
VERSION = "6.2.0"

SKIP_FILES = {"get.html", "appinfo.json", "manifest.webmanifest", "sw.js", ".nojekyll", "README-STANDALONE.md"}

# Lively saves dropdown indices. Append Auto to keep existing manual selections stable.
LANGUAGES = {
    "ar": "Arabic", "en": "English", "fr": "French", "tr": "Turkish", "ur": "Urdu",
    "id": "Indonesian", "bn": "Bengali", "ms": "Malay", "ru": "Russian", "de": "German",
    "zh": "Chinese", "es": "Spanish", "fa": "Persian", "hi": "Hindi", "sw": "Swahili",
    "auto": "Auto (system language)",
}


def wallpaper_host_script():
    """Translate host values before the shared app's queued language/city setters."""
    return r"""(function () {
  'use strict';
  var languages = __LANGUAGES__;
  var lively = window.livelyPropertyListener;
  var engine = window.wallpaperPropertyListener;
  var apply = engine.applyUserProperties;

  function language(value) {
    var code = /^\d+$/.test(String(value)) ? languages[Number(value)] : value;
    if (code && code !== 'auto') return code;
    var preferred = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language];
    for (var i = 0; i < preferred.length; i++) {
      var primary = String(preferred[i]).toLowerCase().split(/[-_]/)[0];
      if (languages.indexOf(primary) >= 0) return primary;
    }
    return 'en';
  }

  function city(value) {
    var manual = String(value || '').trim();
    if (manual && manual.toLowerCase() !== 'auto') return manual;
    var prayer = window.Prayer;
    if (!prayer || !prayer.deviceZoneName || !prayer.CITIES) return '';
    var place = prayer.deviceZoneName().split('/').pop().toLowerCase().replace(/[_ -]/g, '');
    var aliases = { qatar: 'doha', bahrain: 'manama', calcutta: 'kolkata', dacca: 'dhaka' };
    var key = aliases[place] || place;
    var match = prayer.CITIES.find(function (c) {
      return c.id === key || c.en.toLowerCase().replace(/[_ -]/g, '') === key;
    });
    // An unknown zone must leave the app's saved city or initial estimate alone.
    return match ? match.id : '';
  }

  window.livelyPropertyListener = function (name, value) {
    if (name === 'language' || name === 'lang') value = language(value);
    if (name === 'city') value = city(value);
    lively(name, value);
  };
  engine.applyUserProperties = function (props) {
    if (!props) return;
    var resolved = Object.assign({}, props);
    if (props.language) resolved.language = { value: language(props.language.value) };
    if (props.city) resolved.city = { value: city(props.city.value) };
    apply.call(engine, resolved);
  };
})();
""".replace("__LANGUAGES__", json.dumps(list(LANGUAGES)))


def build(reuse_standalone=False):
    ensure_standalone(reuse_standalone)
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    for item in STANDALONE_DIR.iterdir():
        if item.name in SKIP_FILES:
            continue
        dst = OUT_DIR / item.name
        if item.is_dir():
            shutil.copytree(item, dst, ignore=offline_exclusions)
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
    # Strictly offline: wallpaper makes zero external network requests.
    html = html.replace("<head>", """<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; connect-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'">""", 1)
    html, count = re.subn(
        r'(<script\b[^>]*\bsrc="js/desktop-modes\.js"[^>]*></script>)',
        r'\1' + '\n  <script defer src="js/wallpaper-host.js"></script>', html, count=1,
    )
    if not count:
        raise ValueError("Missing wallpaper host listeners")
    (OUT_DIR / "js" / "wallpaper-host.js").write_text(wallpaper_host_script(), encoding="utf-8")
    idx_path.write_text(html, encoding="utf-8")
    for excluded in (
        Path("assets/img/social-preview.png"),
        Path("assets/img/app-icon-512.png"),
        Path("js/heweny-library.js"),
        Path("assets/library/heweny-library.json"),
    ):
        if (OUT_DIR / excluded).exists():
            raise ValueError(f"Unused file slipped into wallpaper: {excluded}")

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
            "value": list(LANGUAGES).index("auto"),
            "text": "Language",
            "items": list(LANGUAGES.values()),
        },
        "city": {
            "type": "textbox",
            "value": "auto",
            "text": "City (auto estimates from time zone, or enter your city, e.g. London)",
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
                    "value": "auto",
                    "options": [{"label": label, "value": code} for code, label in LANGUAGES.items()],
                },
                "city": {
                    "order": 3,
                    "text": "City (auto estimates from time zone, or enter your city)",
                    "type": "textinput",
                    "value": "auto",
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reuse-standalone", action="store_true", help="Package the existing dist/standalone build")
    build(parser.parse_args().reuse_standalone)
