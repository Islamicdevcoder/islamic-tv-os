#!/usr/bin/env python3
"""Makes the TV Remote page's fonts in server/mobile-assets from the app's own files in app/assets/fonts.

    python tools/build_remote_fonts.py            # needs fonttools and brotli; run again when the app's fonts change

The same letter shapes, without what the page cannot show: weights outside 400-800 (Cairo) and
Arabic presentation forms, rare letter blocks no text of the page or a TV uses.
"""
import io
import os
import sys
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parents[1]
SRC, OUT = ROOT / 'app/assets/fonts', ROOT / 'server/mobile-assets'
# Arabic, Persian and Urdu letters, all vowel and Quran marks, digits, joiners, and the ligatures for the Prophet and Allah.
ARABIC = [*range(0x600, 0x700), *range(0x8D3, 0x900), 0x200C, 0x200D, 0x200E, 0x200F, 0x2010, 0x2011, 0x25CC, 0xFD3E, 0xFD3F, 0xFDF2, *range(0xFDFA, 0xFDFE)]
out = Path(sys.argv[1]) if len(sys.argv) > 1 else OUT
for name in ('Cairo-arabic', 'Cairo-latin', 'Amiri-400-arabic', 'Amiri-700-arabic', 'Amiri-700-latin'):
    font = TTFont(SRC / (name + '.woff2'), recalcTimestamp=False)
    if 'fvar' in font:
        instancer.instantiateVariableFont(font, {'wght': (400, 400, 800)}, inplace=True)
        font.flavor, buf = None, io.BytesIO()
        font.save(buf)
        font = TTFont(io.BytesIO(buf.getvalue()), recalcTimestamp=False)
    opt = subset.Options(layout_features=['*'], notdef_outline=True, hinting=True, flavor='woff2', name_IDs=['*'], legacy_kern=True)
    opt.drop_tables = [t for t in opt.drop_tables if t not in ('kern',)]
    s = subset.Subsetter(opt)
    s.populate(unicodes=ARABIC if name.endswith('arabic') else list(font.getBestCmap()))
    s.subset(font)
    subset.save_font(font, str(out / (name + '.woff2')), opt)
    print(name, os.path.getsize(SRC / (name + '.woff2')), '->', os.path.getsize(out / (name + '.woff2')), len(font.getBestCmap()), 'characters', len(font.getGlyphOrder()), 'glyphs')
