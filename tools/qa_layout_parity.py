#!/usr/bin/env python3
"""Prove a change leaves the TV and desktop layouts pixel-identical.

  python tools/qa_layout_parity.py capture --out .qa/parity/before
  (make the change)
  python tools/qa_layout_parity.py capture --out .qa/parity/after
  python tools/qa_layout_parity.py compare .qa/parity/before .qa/parity/after

Captures run offline with a frozen clock, a seeded Math.random and no animations, so two
captures of the same code are byte-identical. compare exits 1 when any image differs and
writes diff images next to the "after" set.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import os
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import qa_full_matrix as qm  # noqa: E402

FREEZE = r"""(() => {
  const T0 = Date.UTC(2026, 2, 10, 9, 12, 30);
  const Real = Date;
  class FrozenDate extends Real {
    constructor(...a) { if (a.length) super(...a); else super(T0); }
    static now() { return T0; }
  }
  FrozenDate.UTC = Real.UTC; FrozenDate.parse = Real.parse;
  window.Date = FrozenDate;
  let seed = 1234567;
  Math.random = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const css = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
  const add = () => { const s = document.createElement('style'); s.textContent = css; (document.head || document.documentElement).appendChild(s); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();"""

# (name, hash route, extra steps, viewport, query)
TV_VIEWS = [
    ('home', '', ()), ('mushaf', 'mushaf', ()), ('scholars', 'scholars', ()), ('audio', 'audio', ()),
    ('adhkar', 'adhkar', ()), ('channels', 'channels', ()), ('settings', 'settings', ()),
    ('khatmah', 'khatmah', ()), ('qibla', 'qibla', ()), ('night', 'night', ()), ('masjid', 'masjid', ()),
]
VIEWPORTS = {
    'tv': dict(size=(1920, 1080), query=''),
    'desktop': dict(size=(1366, 768), query=''),
    'desktop-app': dict(size=(1280, 800), query='&desktop=1'),
}
JOBS = ([(v, t, l, 'tv') for v, _, _ in TV_VIEWS for t in ('royal-navy', 'andalus-sand', 'madinah-emerald') for l in ('ar', 'en')] +
        [(v, t, l, vp) for v in ('home', 'settings', 'mushaf', 'scholars') for t in ('royal-navy', 'damascus-teal')
         for l in ('ar', 'en') for vp in ('desktop', 'desktop-app')])
ROUTES = {v: r for v, r, _ in TV_VIEWS}


def chrome_path():
    for path in [os.getenv('CHROME'), r'C:\Program Files\Google\Chrome\Application\chrome.exe',
                 r'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe',
                 shutil.which('google-chrome'), shutil.which('chromium'), shutil.which('chrome')]:
        if path and Path(path).is_file():
            return path
    raise SystemExit('Set CHROME to a Chrome/Chromium executable')


def capture(out, app=None):
    if app:
        qm.APP = Path(app).resolve()
    out = Path(out).resolve()
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)
    hashes = {}
    with qm.serve() as origin, qm.browser(chrome_path(), out, offline=True) as c:
        c.call('Page.addScriptToEvaluateOnNewDocument', source=FREEZE)
        for view, theme, lang, vp in JOBS:
            w, h = VIEWPORTS[vp]['size']
            route = ROUTES[view]
            url = f'/index.html?demo=1&theme={theme}&lang={lang}&qa=parity{VIEWPORTS[vp]["query"]}' + (f'#{route}' if route else '')
            c.call('Emulation.setDeviceMetricsOverride', width=w, height=h, mobile=False, deviceScaleFactor=1)
            c.call('Emulation.setTouchEmulationEnabled', enabled=False)
            c.call('Page.navigate', url='about:blank')
            c.call('Page.navigate', url=origin + url)
            c.wait('window.__ISLAMIC_APP__?.v53.ready() && document.readyState==="complete"', seconds=20)
            c.js("""(async()=>{await document.fonts.ready;await new Promise(r=>setTimeout(r,3200));
              await Promise.race([Promise.allSettled([...document.images].map(i=>i.decode())),new Promise(r=>setTimeout(r,1500))]);
              await new Promise(r=>setTimeout(r,600));
              await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return 1})()""")
            mobile = c.js("document.documentElement.classList.contains('is-mobile-portrait')")
            if mobile:
                raise SystemExit(f'{view} {vp}: unexpected phone layout')
            import base64
            data = base64.b64decode(c.call('Page.captureScreenshot', format='png', fromSurface=True)['data'])
            name = f'{view}--{theme}--{lang}--{vp}.png'
            (out / name).write_bytes(data)
            hashes[name] = hashlib.sha256(data).hexdigest()
            print(name, hashes[name][:12], flush=True)
    (out / 'hashes.json').write_text(json.dumps(hashes, indent=1), encoding='utf8')
    print(f'{len(hashes)} screenshots in {out}')


def _diff(pa, pb):
    """(changed pixels, bounding box) between two PNGs, or (0, None) when the pixels match."""
    from PIL import Image, ImageChops
    ia, ib = Image.open(pa).convert('RGB'), Image.open(pb).convert('RGB')
    if ia.size != ib.size:
        return ia.size[0] * ia.size[1], (0, 0) + ia.size, None
    diff = ImageChops.difference(ia, ib)
    box = diff.getbbox()
    if not box:
        return 0, None, None
    mask = diff.convert('L').point(lambda v: 255 if v else 0)
    return mask.histogram()[255], box, mask


def compare(before, after, alt=None, tolerance=0):
    """Every shot in AFTER must match BEFORE (or ALT, a second baseline run of the same code) pixel for
    pixel; a shot that differs from both by at most TOLERANCE pixels is reported as antialiasing noise."""
    before, after = Path(before), Path(after)
    alt = Path(alt) if alt else None
    a = json.loads((before / 'hashes.json').read_text(encoding='utf8'))
    b = json.loads((after / 'hashes.json').read_text(encoding='utf8'))
    c = json.loads((alt / 'hashes.json').read_text(encoding='utf8')) if alt else {}
    rows, bad, noise = [], 0, 0
    for name in sorted(set(a) | set(b)):
        if name not in a or name not in b:
            rows.append((name, 'missing'))
            bad += 1
            continue
        if a[name] == b[name] or c.get(name) == b[name]:
            rows.append((name, 'identical'))
            continue
        px, box, mask = _diff(before / name, after / name)
        if alt and px and name in c:
            px2, box2, mask2 = _diff(alt / name, after / name)
            if px2 < px:
                px, box, mask = px2, box2, mask2
        if not px:
            rows.append((name, 'identical pixels'))
            continue
        if mask is not None:
            mask.save(after / ('diff--' + name))
        if px <= tolerance:
            rows.append((name, f'noise: {px} px in {box}'))
            noise += 1
            continue
        rows.append((name, f'DIFFERENT: {px} px in {box}'))
        bad += 1
    report = '\n'.join(f'{state:44} {name}' for name, state in rows)
    summary = f'{len(rows) - bad - noise}/{len(rows)} identical, {noise} within {tolerance} px of antialiasing noise, {bad} different'
    (after / 'compare.txt').write_text(report + '\n' + summary + '\n', encoding='utf8')
    print(report)
    print(summary)
    return int(bool(bad))


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('capture')
    c.add_argument('--out', required=True)
    c.add_argument('--app', help='app directory to serve (default: this checkout)')
    d = sub.add_parser('compare')
    d.add_argument('before')
    d.add_argument('after')
    d.add_argument('--alt', help='a second baseline run of the same code; matching either baseline passes')
    d.add_argument('--tolerance', type=int, default=0, help='pixels a shot may differ by and still count as noise')
    args = p.parse_args()
    if args.cmd == 'capture':
        started = time.monotonic()
        capture(args.out, args.app)
        print(f'Elapsed {time.monotonic() - started:.0f}s')
        return 0
    return compare(args.before, args.after, args.alt, args.tolerance)


if __name__ == '__main__':
    raise SystemExit(main())
