#!/usr/bin/env python3
"""
Build the web files for the desktop app: `dist/desktop/` is the standalone app plus the live wallpaper's settings page.

Usage:
    python tools/build_desktop.py [--reuse-standalone]
"""
import argparse
import re
import shutil

from build_standalone import ensure_standalone
from build_wallpaper import DIST, LAYOUT_DIR, STANDALONE_DIR, copy_layout, wallpaper_page

OUT_DIR = DIST / "desktop"


def build(reuse_standalone=False):
    ensure_standalone(reuse_standalone)
    if OUT_DIR.exists():
        shutil.rmtree(OUT_DIR)
    shutil.copytree(STANDALONE_DIR, OUT_DIR)
    copy_layout(OUT_DIR)
    shutil.copy2(LAYOUT_DIR / "wallpaper-window.js", OUT_DIR / "js" / "wallpaper-window.js")
    index = (OUT_DIR / "index.html").read_text(encoding="utf-8")
    page = wallpaper_page(index,
                          ("wallpaper-sky.js", "wallpaper-host.js", "wallpaper-window.js"))
    (OUT_DIR / "wallpaper-settings.html").write_text(page, encoding="utf-8")
    # The wallpaper button belongs to the desktop app alone, so no other platform downloads it.
    shutil.copy2(LAYOUT_DIR / "desktop-wallpaper.js", OUT_DIR / "js" / "desktop-wallpaper.js")
    index, count = re.subn(r'(<script\b[^>]*\bsrc="js/desktop-modes\.js"[^>]*></script>)',
                           r'\1\n  <script defer src="js/desktop-wallpaper.js"></script>', index, count=1)
    if not count:
        raise ValueError("Missing desktop-modes.js")
    (OUT_DIR / "index.html").write_text(index, encoding="utf-8")
    print(f"OK Desktop web files -> {OUT_DIR}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reuse-standalone", action="store_true", help="Use the existing dist/standalone build")
    build(parser.parse_args().reuse_standalone)
