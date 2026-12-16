#!/usr/bin/env python3
"""
i18n coverage guard for Islamic TV OS.

Loads app/js/i18n.js in Node (it exports IslamicI18n under CommonJS) and checks:

  1. Every language has every key that BOTH ar and en have.
  2. Every statically visible key used by the app exists in i18n.js
     (in ar AND en). Scanned patterns:
        T('key'  /  T("key"          (app.js, scholar-libraries.js, heweny-library.js)
        I18N.t('key' / IslamicI18n.t('key' / I.t('key' / API.t('key'
        i18nText('key'                (desktop-modes.js)
        loadText('key'                (mushaf-engine.js)
        data-i18n="key" / data-i18n-aria="key"   (index.html, get.html)
     Keys built at runtime ('sl.topic.' + x) cannot be checked statically and are skipped,
     except these families, which must exist in EVERY language: desktop-modes.js
     L('ar', 'en') -> 'pcs.' + en, mTheme.* / repeat.* (Mushaf), and radio.<id>.*,
     chan.<id>.*, adhkar.<id>.* for the built-in entries of data.js.
  3. Optionally (--strict-copies), flags non-ar/en values that are identical to the
     English text and look like untranslated English sentences.

Usage:
    python tools/qa_i18n_coverage.py            # human summary, exit 1 on failure
    python tools/qa_i18n_coverage.py --json out.json
    python tools/qa_i18n_coverage.py --strict-copies
"""
import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
I18N = os.path.join(ROOT, 'app', 'js', 'i18n.js')
JS_DIR = os.path.join(ROOT, 'app', 'js')
HTML_FILES = [os.path.join(ROOT, 'app', 'index.html')]

# Values that may legitimately be identical to English in other languages
# (brand names, symbols, short codes, numbers-only templates).
COPY_ALLOW = re.compile(r'^[\s\W\d{}A-Z_]*$|YouTube|HDMI|USB|LG|webOS|PWA|Wi-?Fi|QR|IPTV|OK$|^OK|Studio$')

CALL_RE = re.compile(
    r"""(?:\bT|\bI18N\.t|IslamicI18n\.t|\bI\.t|\bAPI\.t|\bi18nText|\bloadText)\(\s*(['"])([A-Za-z][A-Za-z0-9_.\-]*)\1\s*[,)]"""
)
ATTR_RE = re.compile(r'data-i18n(?:-aria)?="([^"]+)"')
NODE_DUMP = (
    "const m=require(process.argv[1]);"
    "process.stdout.write(JSON.stringify({langs:m.LANGS.map(l=>l.code),str:m._strings}));"
)


def load_strings():
    out = subprocess.run(['node', '-e', NODE_DUMP, I18N], capture_output=True, check=True)
    data = json.loads(out.stdout.decode('utf-8'))
    return data['langs'], data['str']


def used_keys():
    used = {}
    files = [os.path.join(JS_DIR, f) for f in sorted(os.listdir(JS_DIR))
             if f.endswith('.js') and f not in ('i18n.js', 'adhan.js')]
    for path in files:
        with open(path, encoding='utf-8') as fh:
            for ln, line in enumerate(fh, 1):
                for m in CALL_RE.finditer(line):
                    key = m.group(2)
                    if key.endswith('.'):
                        continue  # dynamic prefix such as 'lq.' + key
                    used.setdefault(key, '%s:%d' % (os.path.relpath(path, ROOT), ln))
    for path in HTML_FILES:
        if not os.path.exists(path):
            continue
        with open(path, encoding='utf-8') as fh:
            for ln, line in enumerate(fh, 1):
                for m in ATTR_RE.finditer(line):
                    used.setdefault(m.group(1), '%s:%d' % (os.path.relpath(path, ROOT), ln))
    return used


# desktop-modes.js shows L('عربي', 'English') and looks up 'pcs.' + English in every other language.
L_RE = re.compile(r"""\bL\(\s*(['"])((?:(?!\1)[^\\]|\\.)*)\1\s*,\s*(['"])((?:(?!\3)[^\\]|\\.)*)\3\s*\)""")
DATA_DUMP = (
    "global.window=global;require(process.argv[1]);const D=global.IslamicData;"
    "process.stdout.write(JSON.stringify({radio:D.QURAN_RADIOS.map(x=>x.id),chan:D.ISLAMIC_CHANNELS.map(x=>x.id),"
    "adhkar:D.ADHKAR_GROUPS.map(x=>x.id)}));"
)


def dynamic_keys():
    """Keys the app builds at runtime; each must exist in every language like a static key."""
    keys = {}
    path = os.path.join(JS_DIR, 'desktop-modes.js')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as fh:
            src = fh.read()
        for m in L_RE.finditer(src):  # calls may span lines
            en = re.sub(r"\\(['\"\\])", r'\1', m.group(4))
            keys.setdefault('pcs.' + en, 'app/js/desktop-modes.js:%d' % (src.count('\n', 0, m.start()) + 1))
    for k in ('mTheme.day', 'mTheme.lamp', 'mTheme.night', 'repeat.off', 'repeat.ayah3', 'repeat.ayahInf',
              'repeat.page', 'repeat.range'):
        keys.setdefault(k, 'app/js/app.js (built at runtime)')
    try:
        out = subprocess.run(['node', '-e', DATA_DUMP, os.path.join(JS_DIR, 'data.js')], capture_output=True, check=True)
        ids = json.loads(out.stdout.decode('utf-8'))
        fields = {'radio': ('name', 'subtitle'), 'chan': ('name', 'subtitle'), 'adhkar': ('title', 'subtitle')}
        for prefix, items in ids.items():
            for i in items:
                for f in fields[prefix]:
                    keys.setdefault('%s.%s.%s' % (prefix, i, f), 'app/js/data.js (built-in %s)' % prefix)
    except (subprocess.CalledProcessError, ValueError, KeyError):
        keys['<data.js could not be loaded>'] = 'app/js/data.js'
    return keys


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--json', help='write the full report to this file')
    ap.add_argument('--strict-copies', action='store_true',
                    help='also fail on values that are verbatim English copies')
    ap.add_argument('--quiet', action='store_true')
    args = ap.parse_args()

    langs, STR = load_strings()
    base = set(STR['ar']) & set(STR['en'])
    report = {'base_keys': len(base), 'languages': {}, 'unknown_used_keys': {}, 'english_copies': {}}
    failed = False

    for lg in langs:
        have = set(STR.get(lg, {}))
        missing = sorted(base - have)
        copies = []
        if lg not in ('ar', 'en'):
            for k in sorted(base & have):
                v, e = STR[lg][k], STR['en'][k]
                if v == e and len(e) > 3 and re.search(r'[a-z]{3}', e) and not COPY_ALLOW.search(e):
                    copies.append(k)
        report['languages'][lg] = {
            'have': len(base & have), 'total': len(base),
            'pct': round(100.0 * len(base & have) / max(1, len(base)), 2),
            'missing': missing,
        }
        report['english_copies'][lg] = copies
        if missing:
            failed = True
        if args.strict_copies and copies:
            failed = True

    used = used_keys()
    for k, where in sorted(used.items()):
        if k not in STR['ar'] or k not in STR['en']:
            report['unknown_used_keys'][k] = where
    report['dynamic_missing'] = {}
    for k, where in sorted(dynamic_keys().items()):
        absent = [lg for lg in langs if k not in STR.get(lg, {})]
        if absent:
            report['dynamic_missing'][k] = {'where': where, 'languages': absent}
    if report['unknown_used_keys'] or report['dynamic_missing']:
        failed = True

    if args.json:
        with open(args.json, 'w', encoding='utf-8') as fh:
            json.dump(report, fh, ensure_ascii=False, indent=1)

    if not args.quiet:
        print('Base keys (present in both ar and en): %d' % len(base))
        print('%-4s %8s %8s %8s %s' % ('lang', 'have', 'missing', 'pct', 'en-copies'))
        for lg in langs:
            r = report['languages'][lg]
            print('%-4s %8d %8d %7.2f%% %d' % (lg, r['have'], len(r['missing']), r['pct'],
                                              len(report['english_copies'][lg])))
        if report['unknown_used_keys']:
            print('\nKeys used in app code but absent from i18n.js (ar/en): %d' % len(report['unknown_used_keys']))
            for k, w in list(report['unknown_used_keys'].items())[:200]:
                print('  %-40s %s' % (k, w))
        if report['dynamic_missing']:
            print('\nRuntime-built keys missing in some languages: %d' % len(report['dynamic_missing']))
            for k, r in list(report['dynamic_missing'].items())[:200]:
                print('  %-40s %s  [%s]' % (k, r['where'], ','.join(r['languages'])))
        for lg in langs:
            miss = report['languages'][lg]['missing']
            if miss:
                print('\n[%s] missing %d: %s%s' % (lg, len(miss), ', '.join(miss[:25]), ' …' if len(miss) > 25 else ''))
        print('\nRESULT: %s' % ('FAIL' if failed else 'PASS'))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
