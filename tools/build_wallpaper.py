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

from build_standalone import DIST_DIR, ensure_standalone, offline_exclusions

ROOT = Path(__file__).resolve().parent.parent
DIST = Path(DIST_DIR)
STANDALONE_DIR = DIST / "standalone"
OUT_DIR = DIST / "wallpaper"
LAYOUT_DIR = ROOT / "tools" / "wallpaper"
ZIP_PATH = DIST / "islamic-tv-wallpaper.zip"
PREVIEW_SRC = ROOT / "docs" / "gallery" / "07-live-wallpaper.webp"
VERSION = "6.7.3"

SKIP_FILES = {"get.html", "appinfo.json", "manifest.webmanifest", "sw.js", ".nojekyll", "README-STANDALONE.md", "resources"}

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

  /* In the desktop app "automatic" means the app's own city and calculation (`home`), and so does choosing that same
     city by name. Another city gets its own calculation. Lively and Wallpaper Engine have no app: the time zone decides. */
  var home = null, wanted = 'auto';
  function place() {
    var manual = String(wanted || '').trim(), auto = !manual || manual.toLowerCase() === 'auto';
    if (home && (auto || (manual === home.cityId && !home.customLoc))) { lively('times', home); return; }
    if (home) lively('times', { lang: home.lang, digits: home.digits, clock24: home.clock24, hijriAdjust: home.hijriAdjust, iqama: home.iqama,
      customLoc: null, adjust: [0, 0, 0, 0, 0, 0], tzAdjustHr: 0 });
    lively('city', city(manual));
  }
  // Theme, language and city belong to the shared app; WallpaperSky keeps the rest and remembers on-screen choices.
  window.WallpaperSky.base = function (name, value) {
    if (name === 'home') { home = value || null; place(); return; }
    if (name === 'city') { wanted = value; place(); return; }
    if (name === 'language' || name === 'lang') { lively(name, language(value)); if (home) place(); return; }
    lively(name, value);
  };
  window.WallpaperSky.zone = function () { return home ? home.cityId : city('auto'); }; // '' when this PC's time zone has no listed city
  window.livelyPropertyListener = function (name, value) {
    window.WallpaperSky.lively = true;
    window.WallpaperSky.host(name === 'lang' ? 'language' : name, value);
  };
  engine.applyUserProperties = function (props) {
    Object.keys(props || {}).forEach(function (name) {
      if (props[name] && props[name].value !== undefined) window.WallpaperSky.host(name === 'nightdim' ? 'nightDim' : name, props[name].value);
    });
  };
})();
""".replace("__LANGUAGES__", json.dumps(list(LANGUAGES)))


def wallpaper_page(html, scripts=("wallpaper-sky.js", "wallpaper-host.js")):
    """The app's page, turned into the wallpaper's."""
    html = re.sub(r'\s*<link rel="manifest"[^>]*>\s*', "\n", html)
    # Both hosts require an actual file path. data-mode is the app's file-safe
    # equivalent of ?wallpaper=1, available even before the first script runs.
    html, count = re.subn(r'<html\b', '<html data-mode="wallpaper" data-offline="1"', html, count=1)
    if not count:
        raise ValueError("Missing wallpaper root element")
    tags = "".join(f'\n  <script defer src="js/{name}"></script>' for name in scripts)
    html, count = re.subn(r'(<script\b[^>]*\bsrc="js/desktop-modes\.js"[^>]*></script>)', r'\1' + tags, html, count=1)
    if not count:
        raise ValueError("Missing wallpaper host listeners")
    return html.replace("</head>", '  <link rel="stylesheet" href="css/wallpaper-sky.css">\n</head>', 1)


def copy_layout(out):
    shutil.copy2(LAYOUT_DIR / "wallpaper-sky.css", out / "css" / "wallpaper-sky.css")
    shutil.copy2(LAYOUT_DIR / "wallpaper-sky.js", out / "js" / "wallpaper-sky.js")
    (out / "js" / "wallpaper-host.js").write_text(wallpaper_host_script(), encoding="utf-8")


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

    idx_path = OUT_DIR / "index.html"
    html = wallpaper_page(idx_path.read_text(encoding="utf-8"))
    # Strictly offline: wallpaper makes zero external network requests.
    html = html.replace("<head>", """<head>
  <meta http-equiv="Content-Security-Policy" content="default-src 'self' data: blob:; connect-src 'self' data: blob:; script-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'">""", 1)
    copy_layout(OUT_DIR)
    idx_path.write_text(html, encoding="utf-8")
    for excluded in (
        Path("resources/ar/appinfo.json"),
        Path("assets/img/social-preview.png"),
        Path("assets/img/app-icon-512.png"),
        Path("js/heweny-library.js"),
        Path("assets/library/heweny-library.json"),
    ):
        if (OUT_DIR / excluded).exists():
            raise ValueError(f"Unused file slipped into wallpaper: {excluded}")

    # Crisp 960x540 preview thumbnail for Lively Wallpaper & Wallpaper Engine
    from PIL import Image  # here, because the desktop build reuses this file on computers without Pillow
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
        "style": {
            "type": "dropdown",
            "value": 0,
            "text": "Style",
            "items": ["Live Sky (follows the prayer times)", "TV style (mihrab and card)"],
        },
        "icons": {
            "type": "dropdown",
            "value": 0,
            "text": "Icon panels, two columns each",
            "items": ["Both sides", "Left side only", "Right side only", "None"],
        },
        "panels": {
            "type": "checkbox",
            "value": True,
            "text": "Moon, Ramadan countdown and dhikr inside the panels",
        },
        "sky": {
            "type": "dropdown",
            "value": 0,
            "text": "Sky (Live Sky)",
            "items": ["Follows the day", "Always night"],
        },
        "show": {
            "type": "dropdown",
            "value": 0,
            "text": "Show",
            "items": ["Quran, Hadith and Adhkar", "Quran only", "Hadith and Adhkar only"],
        },
        "every": {
            "type": "dropdown",
            "value": 1,
            "text": "Change every",
            "items": ["45 seconds", "2 minutes", "5 minutes", "15 minutes", "1 hour"],
        },
        "theme": {
            "type": "dropdown",
            "value": 1,
            "text": "Appearance & Colors (TV style)",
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
            "text": "Night Dim",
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
                "style": {
                    "order": 1, "text": "Style", "type": "combo", "value": "sky",
                    "options": [{"label": "Live Sky (follows the prayer times)", "value": "sky"},
                                {"label": "TV style (mihrab and card)", "value": "classic"}],
                },
                "icons": {
                    "order": 2, "text": "Icon panels, two columns each", "type": "combo", "value": "both",
                    "options": [{"label": "Both sides", "value": "both"}, {"label": "Left side only", "value": "left"},
                                {"label": "Right side only", "value": "right"}, {"label": "None", "value": "none"}],
                },
                "panels": {
                    "order": 9, "text": "Moon, Ramadan countdown and dhikr inside the panels", "type": "bool", "value": True,
                },
                "sky": {
                    "order": 10, "text": "Sky (Live Sky)", "type": "combo", "value": "auto",
                    "options": [{"label": "Follows the day", "value": "auto"}, {"label": "Always night", "value": "night"}],
                },
                "show": {
                    "order": 3, "text": "Show", "type": "combo", "value": "all",
                    "options": [{"label": "Quran, Hadith and Adhkar", "value": "all"}, {"label": "Quran only", "value": "quran"},
                                {"label": "Hadith and Adhkar only", "value": "hadith"}],
                },
                "every": {
                    "order": 4, "text": "Change every", "type": "combo", "value": "120",
                    "options": [{"label": "45 seconds", "value": "45"}, {"label": "2 minutes", "value": "120"},
                                {"label": "5 minutes", "value": "300"}, {"label": "15 minutes", "value": "900"},
                                {"label": "1 hour", "value": "3600"}],
                },
                "theme": {
                    "order": 5,
                    "text": "Appearance & Colors (TV style)",
                    "type": "combo",
                    "value": "royal-navy",
                    "options": [
                        {"label": "Royal Navy", "value": "royal-navy"},
                        {"label": "Madinah Emerald", "value": "madinah-emerald"},
                        {"label": "Makkah Kiswah", "value": "makkah-kiswah"},
                        {"label": "Andalus Sand", "value": "andalus-sand"},
                        {"label": "Damascus Teal", "value": "damascus-teal"},
                    ],
                },
                "language": {
                    "order": 6,
                    "text": "Language",
                    "type": "combo",
                    "value": "auto",
                    "options": [{"label": label, "value": code} for code, label in LANGUAGES.items()],
                },
                "city": {
                    "order": 7,
                    "text": "City (auto estimates from time zone, or enter your city)",
                    "type": "textinput",
                    "value": "auto",
                },
                "nightdim": {
                    "order": 8,
                    "text": "Night Dim",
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
