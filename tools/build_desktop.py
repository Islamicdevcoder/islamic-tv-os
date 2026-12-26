#!/usr/bin/env python3
"""
Build the web files for the desktop app: `dist/desktop/` is the standalone app plus the live wallpaper and its in-app controls.

Usage:
    python tools/build_desktop.py [--reuse-standalone]
"""
import argparse
from pathlib import Path
import re
import shutil

from build_standalone import ensure_standalone
from build_wallpaper import DIST, LAYOUT_DIR, STANDALONE_DIR, copy_layout, wallpaper_page

OUT_DIR = DIST / "desktop"
NATIVE_UI = Path(__file__).resolve().parents[1] / "desktop-app"


def build(reuse_standalone=False):
    ensure_standalone(reuse_standalone)
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    shutil.copytree(STANDALONE_DIR, OUT_DIR)
    copy_layout(OUT_DIR)
    for name in ("wallpaper-words.js", "wallpaper-window.js", "wallpaper-live.js", "desktop-wallpaper.js"):
        shutil.copy2(LAYOUT_DIR / name, OUT_DIR / "js" / name)
    index = (OUT_DIR / "index.html").read_text(encoding="utf-8")
    live = wallpaper_page(index, ("wallpaper-sky.js", "wallpaper-host.js", "wallpaper-live.js"))
    (OUT_DIR / "wallpaper-live.html").write_text(live, encoding="utf-8")
    # Only the main desktop app has a native TV view and its local navigation bar.
    for ext in ("js", "css"):
        name = "tv-remote." + ext
        shutil.copy2(NATIVE_UI / name, OUT_DIR / ext / name)
    # Load only the sheet renderer in main. The wallpaper host and its listeners stay on the live page.
    index = index.replace("</head>", '  <link rel="stylesheet" href="css/wallpaper-sky.css">\n'
                                     '  <link rel="stylesheet" href="css/tv-remote.css">\n</head>', 1)
    scripts = """
  <script defer src="js/tv-remote.js"></script>
  <script defer src="js/wallpaper-words.js"></script>
  <script defer src="js/wallpaper-sky.js" data-options></script>
  <script defer src="js/wallpaper-window.js"></script>
  <script defer src="js/desktop-wallpaper.js"></script>"""
    index, count = re.subn(r'(<script\b[^>]*\bsrc="js/desktop-modes\.js"[^>]*></script>)',
                           r'\1' + scripts, index, count=1)
    if not count:
        raise ValueError("Missing desktop-modes.js")
    (OUT_DIR / "index.html").write_text(index, encoding="utf-8")
    print(f"OK Desktop web files -> {OUT_DIR}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reuse-standalone", action="store_true", help="Use the existing dist/standalone build")
    build(parser.parse_args().reuse_standalone)
