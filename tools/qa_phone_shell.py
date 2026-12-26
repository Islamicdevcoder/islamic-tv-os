#!/usr/bin/env python3
"""QA for the v6.4 phone-native shell (app/js/phone-shell.js, app/css/phone-shell.css).

  python tools/qa_phone_shell.py                 # checks (release gate)
  python tools/qa_phone_shell.py --part 1/3      # one third of the runs
  python tools/qa_phone_shell.py --shots DIR     # also saves screenshots of every view

Loads the app as a touch phone (offline, frozen clock) and walks every shell view: Home, Quran
(surahs and juz'), Quran radio, Adhkar, Live, Settings (simple mode too), the menu, the
language sheet, the Qibla sheet, and the Scholars and Mushaf rooms behind the bottom bar.
On each view it fails on:
  * horizontal page overflow,
  * a shell control smaller than 44x44 CSS px, a clipped tab label, or unreachable overlay controls,
  * shell text smaller than 13 CSS px,
  * a console error or uncaught exception,
  * a missing translation (a visible "pn." key).
Runs cover all five themes (Arabic and English at 390x844), phone widths 320/360/390/412 and
landscape 568x320 through 844x390, text scaled to 85%, 130%, 160% and 200% (the Android system font size reaches
the shell as --pn-fs), and the other 13 languages at 360x740. --quick (CI) runs two themes
in Arabic and English at 390x844. Behaviour (PIN, hidden sections, bells, Studio intents) is
checked by qa_phone_behaviour.py.
"""
import argparse
import base64
import json
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import qa_full_matrix as qm  # noqa: E402
from qa_layout_parity import FREEZE, chrome_path  # noqa: E402

THEMES = ('royal-navy', 'madinah-emerald', 'makkah-kiswah', 'andalus-sand', 'damascus-teal')
OTHER_LANGS = ('fr', 'tr', 'ur', 'id', 'bn', 'ms', 'ru', 'de', 'zh', 'es', 'fa', 'hi', 'sw')
VIEWS = ('home', 'bells', 'quran', 'quran-juz', 'adhkar', 'radio', 'live', 'settings', 'settings-simple',
         'menu', 'lang', 'qibla', 'scholars', 'mushaf')

STEP = r"""async (view) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = s => document.querySelector(s);
  async function get(sel) {
    for (let i = 0; i < 120; i++) { const e = $(sel); if (e && e.getClientRects().length) return e; await sleep(50); }
    throw Error('missing ' + sel);
  }
  const P = window.PhoneShell, A = window.__ISLAMIC_APP__.phone;
  const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  const tab = async id => { if (A.activeRoom() !== 'home' || document.documentElement.dataset.pnView !== 'shell' || !$('#pn-' + id + ':not([hidden])')) P.tab(id); await sleep(120); };
  if (!P || !P.active()) throw Error('phone shell not active');
  esc(); await sleep(60);
  if (A.topModal()) { A.closeModals(); await sleep(120); }
  switch (view) {
    case 'home': await tab('home'); await get('#room-home .pn-tb'); break;
    case 'bells': await tab('home'); (await get('#room-home .pn-tb')).click(); await get('#pn-sheet.open [data-pn="bell"]'); break;
    case 'quran': await tab('quran'); (await get('[data-pn="quranSeg"][data-arg="surah"]')).click(); await get('#pn-surahs'); break;
    case 'quran-juz': await tab('quran'); (await get('[data-pn="quranSeg"][data-arg="juz"]')).click(); await get('.juz-grid'); break;
    case 'adhkar': await tab('adhkar'); await get('#pn-adhkar .pn-feature'); break;
    case 'radio': await tab('quran'); (await get('[data-pn="quranSeg"][data-arg="radio"]')).click(); await get('#pn-quran-list [data-pn="radio"]'); break;
    case 'live': await tab('live'); await get('#pn-live-list [data-pn="channel"]'); break;
    case 'settings': if (A.state().uiMode !== 'advanced') { A.act('setUiMode', 'advanced'); await sleep(80); } P.route('settings'); await get('#pn-all-settings'); break;
    case 'settings-simple': P.route('settings'); (await get('[data-pn="uiMode"][data-arg="simple"]')).click(); await sleep(200); await get('[data-pn="simpleTab"]'); break;
    case 'menu': if (A.state().uiMode !== 'advanced') { A.act('setUiMode', 'advanced'); await sleep(80); } await tab('home'); (await get('#room-home [data-pn="menu"]')).click(); await get('#pn-menu.open .pn-row'); break;
    case 'lang': P.route('settings'); (await get('[data-pn="langSheet"]')).click(); await get('#pn-sheet.open [data-pn="lang"]'); break;
    case 'qibla': await tab('home'); P.route('qibla'); await get('#pn-sheet.open .q-stats'); break;
    case 'scholars': await tab('home'); (await get('#pn-nav [data-arg="scholars"]')).click(); await get('#room-youtube.is-active'); break;
    case 'mushaf': await tab('quran'); (await get('#pn-quran [data-pn="openPage"]')).click(); await get('#room-mushaf.is-active'); await sleep(500); break;
  }
  window.scrollTo(0, 0);
  const t = document.getElementById('toast'); if (t) t.classList.remove('is-on');
  await document.fonts.ready;
  await sleep(450);
  await Promise.race([Promise.allSettled([...document.images].filter(i => i.getClientRects().length).map(i => i.decode())), sleep(1500)]);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
  return true;
}"""

AUDIT = r"""(view) => {
  const out = [];
  const W = innerWidth;
  const doc = document.scrollingElement || document.documentElement;
  if (doc.scrollWidth > W + 1) out.push(`overflow: page is ${doc.scrollWidth}px wide in a ${W}px viewport`);
  const shown = e => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getClientRects().length;
  const name = e => (e.id ? '#' + e.id : '') + '.' + [...e.classList].join('.') + ' "' + (e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 30) + '"';
  const scope = [...document.querySelectorAll('#pn > :not(#pn-screens), #pn-screens > .pn-screen:not([hidden])')];
  const inScope = e => scope.some(s => s.contains(e));
  // Horizontal scrollers (the verse carousel) may hold cards past the edge by design.
  const scrollerOf = e => e.closest('.verse-track');
  for (const e of document.querySelectorAll('#pn *')) {
    if (!inScope(e) || !shown(e) || e.closest('svg') || scrollerOf(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.width && (r.right > W + 1 || r.left < -1) && getComputedStyle(e).position !== 'fixed') out.push(`overflow: ${name(e)} spans ${Math.round(r.left)}..${Math.round(r.right)}`);
  }
  // A scrollable menu with zero usable height can still have full-sized buttons in the DOM.
  // Check actual hit targets after the opening animation, including the far end of a scrolling overlay.
  const overlay = document.querySelector('#pn-menu.open, #pn-sheet.open');
  if (overlay) {
    const body = overlay.querySelector('.sbody');
    const scroller = body && getComputedStyle(body).overflowY === 'auto' ? body : overlay;
    const buttons = [...scroller.querySelectorAll('button')].filter(shown);
    if (!buttons.length) out.push('overlay: no actions in ' + overlay.id);
    const hit = b => {
      const r = b.getBoundingClientRect();
      return b.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    };
    if (overlay.id === 'pn-menu' && buttons.length && !hit(buttons[0])) out.push('overlay: first menu action inaccessible');
    const close = overlay.querySelector('[data-pn="close"]');
    if (close && !hit(close)) out.push('overlay: dismiss button covered');
    const y = scroller.scrollTop;
    if (buttons.length) {
      const last = buttons[buttons.length - 1], row = last.getBoundingClientRect(), box = scroller.getBoundingClientRect();
      scroller.scrollTop += row.top + row.height / 2 - box.top - box.height / 2;
      if (!hit(last)) out.push('overlay: last action inaccessible in ' + overlay.id);
    }
    scroller.scrollTop = y;
  }
  if (view === 'home') {
    // Home is the app's own room: check what the shell adds to it, and that a bell never covers the prayer time.
    for (const e of document.querySelectorAll('#room-home .tb-pills > button, #room-home .pn-tb, #room-home .tb-loc')) {
      if (!shown(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5) out.push(`target: ${name(e)} is ${Math.round(r.width)}x${Math.round(r.height)}`);
      if (r.right > W + 1 || r.left < -1) out.push(`overflow: ${name(e)} spans ${Math.round(r.left)}..${Math.round(r.right)}`);
    }
    for (const b of document.querySelectorAll('#room-home .pn-tb')) {
      const i = b.querySelector('svg').getBoundingClientRect();
      for (const t of b.parentElement.querySelectorAll('.pr-hm, small, .pr-label')) {
        const r = t.getBoundingClientRect();
        if (r.width && Math.min(i.right, r.right) - Math.max(i.left, r.left) > 1 && Math.min(i.bottom, r.bottom) - Math.max(i.top, r.top) > 3)
          out.push(`overlap: the bell covers "${t.textContent}"`);
      }
    }
    const next = document.querySelector('#room-home .next-ribbon').getBoundingClientRect();
    for (const el of document.querySelectorAll('#room-home .analog, #room-home .digital')) {
      const r = el.getBoundingClientRect();
      if (Math.min(next.right, r.right) - Math.max(next.left, r.left) > 1 &&
          Math.min(next.bottom, r.bottom) - Math.max(next.top, r.top) > 1)
        out.push('overlap: clock and countdown ' + name(el));
    }
    const k = document.querySelector('#khatmah-pill-txt');
    if (k && shown(k) && k.scrollWidth > k.clientWidth + 1) out.push(`clipped: "${k.textContent}"`);
  }
  if (view === 'scholars' || view === 'mushaf') return out.concat(navCheck());
  for (const e of document.querySelectorAll('#pn button, #pn a[href], #pn input, #pn [role="switch"], #pn [role="tab"], #pn [role="radio"]')) {
    if (!inScope(e) || !shown(e)) continue;
    const r = e.getBoundingClientRect();
    if (r.width < 43.5 || r.height < 43.5) out.push(`target: ${name(e)} is ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  for (const e of document.querySelectorAll('#pn *')) {
    if (!inScope(e) || e.closest('svg') || !shown(e)) continue;
    const own = [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim());
    if (!own) continue;
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if (fs < 12.95) out.push(`text: ${name(e)} is ${fs}px`);
    // A word broken across lines: the text runs over more lines than it has words.
    // Chinese and Japanese wrap between characters (no spaces), so the word count means nothing there.
    if (!e.classList.contains('vh')) for (const n of e.childNodes) {
      if (n.nodeType !== 3 || !n.textContent.trim() || /[぀-ヿ㐀-鿿豈-﫿]/.test(n.textContent)) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const lines = new Set([...range.getClientRects()].filter(r => r.width > 0).map(r => Math.round(r.top)));
      const words = n.textContent.trim().split(/[\s\-\u2010]+/).length;
      if (lines.size > words) out.push(`squeezed: ${name(e)} breaks ${words} word(s) over ${lines.size} lines`);
    }
    if (/\bpn\.[a-z]/i.test(e.textContent)) out.push(`i18n: untranslated key in ${name(e)}`);
  }
  return out.concat(navCheck());
  function navCheck() {
    const bad = [];
    for (const e of document.querySelectorAll('#pn-nav button')) {
      const r = e.getBoundingClientRect();
      if (r.width < 43.5 || r.height < 43.5) bad.push(`target: nav ${name(e)} is ${Math.round(r.width)}x${Math.round(r.height)}`);
      const label = e.querySelector('.lbl');
      if (!label || label.clientWidth < 2 || label.scrollWidth > label.clientWidth + 1) bad.push('nav: clipped label ' + name(e));
    }
    return bad;
  }
}"""


def runs(quick):
    out = [(t, l, (390, 844), 100) for t in THEMES for l in ('ar', 'en')]
    out += [('royal-navy', l, vp, 100) for vp in ((360, 740), (412, 915), (844, 390)) for l in ('ar', 'en')]
    out += [(t, l, (360, 740), fs) for fs in (130, 160) for l in ('ar', 'en') for t in ('damascus-teal', 'andalus-sand')]
    # Android allows up to 200% system font; the shell clamps --pn-fs at 2.
    out += [('royal-navy', l, (360, 740), 200) for l in ('ar', 'en')]
    out += [('royal-navy', l, (320, 568), 100) for l in ('ar', 'en')]
    out += [('royal-navy', 'ar', (568, 320), 100), ('royal-navy', 'en', (640, 320), 200),
            ('royal-navy', 'en', (360, 740), 85)]
    # The other 13 languages at 360 px.
    out += [('royal-navy', l, (360, 740), 100) for l in OTHER_LANGS]
    if quick:
        out = [r for r in out if r[3] == 100 and r[2] == (390, 844) and r[0] in ('royal-navy', 'andalus-sand')]
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--shots', help='save a PNG of every view into this folder')
    ap.add_argument('--quick', action='store_true', help='two themes at 390x844 only')
    ap.add_argument('--part', default='1/1', help='run one share of the list, e.g. 2/3, to split it over processes')
    ap.add_argument('--out', default='.qa/phone-shell', help='scratch folder for the Chrome profile')
    args = ap.parse_args()
    if hasattr(sys.stdout, 'reconfigure'):
        sys.stdout.reconfigure(encoding='utf-8')
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    part, parts = map(int, args.part.split('/'))
    shots = Path(args.shots).resolve() if args.shots else None
    if shots:
        (shots / 'extra').mkdir(parents=True, exist_ok=True)
    problems, notes, checked = [], [], 0
    started = time.monotonic()
    with qm.serve() as origin, qm.browser(chrome_path(), out, offline=True) as c:
        c.call('Page.addScriptToEvaluateOnNewDocument', source=FREEZE)
        for theme, lang, (w, h), fs in runs(args.quick)[part - 1::parts]:
            tag = f'{theme}--{lang}--{w}x{h}' + (f'--text{fs}' if fs != 100 else '')
            c.reset()
            c.call('Emulation.setDeviceMetricsOverride', width=w, height=h, mobile=True, deviceScaleFactor=2 if shots else 1)
            c.call('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
            c.call('Page.navigate', url='about:blank')
            c.call('Page.navigate', url=f'{origin}/index.html?demo=1&theme={theme}&lang={lang}&qa=phone')
            try:
                c.wait('window.PhoneShell && PhoneShell.active() && !!document.querySelector("#room-home .pn-tb")', seconds=25)
            except TimeoutError:
                problems.append(f'{tag}: phone shell did not start')
                continue
            if fs != 100:
                c.js(f"(() => {{ window.IslamicAndroid = {{ fontScale: () => {fs / 100} }}; document.dispatchEvent(new Event('visibilitychange')); delete window.IslamicAndroid; return document.documentElement.style.getPropertyValue('--pn-fs') }})()")
            for view in VIEWS:
                try:
                    c.js(f'({STEP})({json.dumps(view)})')
                except RuntimeError as err:
                    problems.append(f'{tag} {view}: {err}')
                    continue
                checked += 1
                for p in c.js(f'({AUDIT})({json.dumps(view)})') or []:
                    # At 200% on a 360 px phone (about 11 rem wide) a long name may wrap inside a word; that is
                    # reported, not failed. Overflow, target, text-size and translation checks still fail there.
                    if fs >= 200 and p.startswith('squeezed:'):
                        notes.append(f'{tag} {view}: {p}')
                    else:
                        problems.append(f'{tag} {view}: {p}')
                if shots:
                    data = base64.b64decode(c.call('Page.captureScreenshot', format='png')['data'])
                    main = fs == 100 and (w, h) == (390, 844)
                    (shots / (f'{view}--{theme}--{lang}.png' if main else f'extra/{view}--{tag}.png')).write_bytes(data)
            for e in c.events:
                if e['kind'] in ('console', 'exception'):
                    problems.append(f'{tag}: {e["kind"]}: {e.get("text", "")[:300]}')
            print(f'{tag}: {len(VIEWS)} views', flush=True)
    print(f'Checked {checked} views in {time.monotonic() - started:.0f}s')
    if notes:
        print(f'{len(notes)} notes (200% text, not failures), e.g.:')
        for p in notes[:8]:
            print('  ' + p)
    if problems:
        seen = []
        for p in problems:
            if p not in seen:
                seen.append(p)
        print(f'{len(seen)} problems:')
        for p in seen[:200]:
            print('  ' + p)
        return 1
    print('Phone shell: PASS')
    return 0


if __name__ == '__main__':
    sys.exit(main())
