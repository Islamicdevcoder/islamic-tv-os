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
  3. The TV Remote page (server/customize.html) carries its own word table, #words, which a TV serves
     one language at a time. A line there that repeats an app text must equal it in all 15 languages, except in the languages that
     REMOTE_OWN lists with the reason.
  4. Optionally (--strict-copies), flags non-ar/en values that are identical to the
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

REMOTE_PAGE = os.path.join(ROOT, 'server', 'customize.html')
# A line counts as a copy of an app text when its Arabic is the same, or when this many of the 15 languages are.
REMOTE_COPY = 10
# Arabic of the #words line: (app key it is closest to, languages that differ on purpose, why).
_ALL = 'en fr tr ur id bn ms ru de zh es fa hi sw'
REMOTE_OWN = {
    # The same Arabic word, another meaning.
    'القنوات': ('pcs.Live Channels', _ALL, 'the TV\'s channels, not only live streams'),
    'كل الأجهزة': ('allPlatforms', _ALL, 'all paired TVs, not all platforms'),
    'من': ('ofWord', _ALL, '"from" one TV to another, not "3 of 10"'),
    'المصادر': ('readingSources', _ALL, 'the TV\'s inputs, not the sources of a text'),
    'الحالي': ('currentWord', 'en fr tr ru fa hi sw', 'the TV in use, not the prayer now'),
    'off:تشغيل': ('heweny.play', _ALL, 'turn on, not play'),
    'off:إيقاف': ('repeat.off', 'es sw', 'a short button label'),
    # The other languages use one word where Arabic has several.
    'إعادة': ('heweny.retry', 'ar', 'a short button label'),
    'مطفأ': ('offState', 'ar fr ru es', 'a TV that is switched off, not a setting'),
    'غير مفعّل': ('offState', 'ar', 'a state beside a feature\'s name'),
    'معطّل': ('repeat.off', 'ar', 'a choice among several'),
    'تلفاز': ('nav.tv', 'ar fr ru', 'one TV, not the TV section'),
    'المسجد الحرام': ('ndMakkahSub', 'ar', 'the mosque\'s name'),
    'مؤقّت النوم': ('sleepTimerLabel', 'ar', 'written with the shadda'),
    'جزء': ('juzWord', 'ar', 'stands before a number'),
    'الصفحة {n}': ('pn.pageN', 'ar', 'one page, named in a sentence'),
    'الصلاة التالية': ('pn.nextPrayer', 'ar sw', 'the page says التالية and Sala everywhere'),
    'جارٍ الفحص…': ('dtCheckingUpdates', 'ar', 'also shown while a TV is checked'),
    'أُوقف وضع الطفل الآمن': ('tstSafeOff', 'ar', 'names the switch that was used'),
    'تخصيص العائلة والمزامنة المحلية': ('familySyncLabel', 'ar', 'the QR code is already in view'),
    # This page's own style: "TV" instead of "télé" and "Fernseher", and short durations.
    'تطبيق على التلفاز': ('pn.applyTv', 'ar fr ru de', 'the page says TV'),
    '{n} س': ('pn.durH', 'ar zh sw', 'a short duration'),
    '{n} د': ('pn.durM', 'ar bn zh sw', 'a short duration'),
    '{n} دقيقة': ('pn.durM', 'ar bn zh sw', 'a number the user picks, always over ten'),
    'كل القنوات': ('ql.tunerSub', 'de fa', 'the page says Kanäle and شبکه everywhere'),
    'وصول سريع': ('pn.shortcuts', 'ar ur zh es fa', 'actions on the TV, not app shortcuts'),
    'قبل أن تخلد للنوم': ('pn.nightNow', 'ar en zh', 'a full sentence'),
    # One thing here, a general action or a list in the app.
    'أضفه': ('pcs.Add', 'ar en id', 'adds the item just shown'),
    'إضافة القناة': ('pcs.Add channel', 'ar fr tr id fa', 'adds the channel just typed'),
    'إضافة الإذاعة': ('pcs.Add radio', 'ar en fr tr de', 'adds the station just typed'),
    'الإذاعة': ('pn.radios', 'ar fr tr es fa', 'one station'),
}

CALL_RE = re.compile(
    r"""(?:\bT|\bI18N\.t|IslamicI18n\.t|\bI\.t|\bAPI\.t|\bi18nText|\bloadText)\(\s*(['"])([A-Za-z][A-Za-z0-9_.\-]*)\1\s*[,)]"""
)
ATTR_RE = re.compile(r'data-i18n(?:-aria)?="([^"]+)"')
NODE_DUMP = (
    "const m=require(process.argv[1]);"
    "process.stdout.write(JSON.stringify({langs:m.LANGS.map(l=>l.code),str:m._strings}));"
)


def load_strings():
    out = subprocess.run(['node', '-e', NODE_DUMP, I18N], capture_output=True, check=True,
                         creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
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
        out = subprocess.run(['node', '-e', DATA_DUMP, os.path.join(JS_DIR, 'data.js')], capture_output=True, check=True,
                             creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
        ids = json.loads(out.stdout.decode('utf-8'))
        fields = {'radio': ('name', 'subtitle'), 'chan': ('name', 'subtitle'), 'adhkar': ('title', 'subtitle')}
        for prefix, items in ids.items():
            for i in items:
                for f in fields[prefix]:
                    keys.setdefault('%s.%s.%s' % (prefix, i, f), 'app/js/data.js (built-in %s)' % prefix)
    except (subprocess.CalledProcessError, ValueError, KeyError):
        keys['<data.js could not be loaded>'] = 'app/js/data.js'
    return keys


def remote_words(langs, STR):
    """(problems, exceptions no longer needed, number of shared lines) of the TV Remote page's word table."""
    with open(REMOTE_PAGE, encoding='utf-8') as fh:
        page = fh.read()
    order = re.search(r'const WORD_LANGS = \[([^\]]+)\]', page)
    table = re.search(r'<script type="text/plain" id="words">\n(.*?)</script>', page, re.S)
    order = re.findall(r"'(\w+)'", order.group(1)) if order else []
    if not table or sorted(order) != sorted(langs):
        return ['the page has no #words table, or WORD_LANGS does not name the app\'s languages'], [], 0

    def plain(text):  # placeholders have other names on each side: {name} here, {s} there
        return re.sub(r'\{\w+\}', '{}', text or '')

    where = {}
    for lg in order:
        for key, text in STR[lg].items():
            where.setdefault((lg, plain(text)), set()).add(key)
    problems, unused, shared = [], set(REMOTE_OWN), 0
    first = page.count('\n', 0, table.start(1)) + 1
    for ln, line in enumerate(table.group(1).rstrip('\n').split('\n'), first):
        cells = line.split('|')
        name = cells[0]
        if len(cells) != len(order) or not all(c.strip() for c in cells):
            problems.append('line %d: %s: needs %d filled columns' % (ln, name, len(order)))
            continue
        cells = dict(zip(order, [re.sub(r'^off:', '', name)] + cells[1:]))

        def differs(key):
            return [lg for lg in order if plain(cells[lg]) != plain(STR[lg].get(key))]

        own = REMOTE_OWN.get(name)
        if own:
            key, allowed = own[0], own[1].split()
            off = differs(key)
            if not off:
                continue  # the same as the app now: reported as an exception that can go
            unused.discard(name)
            off = [lg for lg in off if lg not in allowed]
        else:
            votes = {}
            for lg in order:
                for k in where.get((lg, plain(cells[lg])), ()):
                    votes[k] = votes.get(k, 0) + 1
            twins = where.get(('ar', plain(cells['ar'])), set())
            if not votes:
                continue
            key = max(votes, key=lambda k: (k in twins, votes[k], k))
            if key not in twins and votes[key] < REMOTE_COPY:
                continue  # the page's own text
            off = differs(key)
        shared += 1
        for lg in off:
            problems.append('line %d: %s [%s] is "%s", but %s in i18n.js is "%s"' % (
                ln, name, lg, cells[lg], key, STR[lg].get(key)))
    return problems, sorted(unused), shared


def remote_methods():
    """The TV Remote page's calculation methods must be the app's: same order (prayer.js) and names (app.js)."""
    def read(*parts):
        with open(os.path.join(ROOT, *parts), encoding='utf-8') as fh:
            return fh.read()
    order = re.findall(r"'(\w+)'", re.search(r"var METHODS = \[(.*?)\]", read('app', 'js', 'prayer.js'), re.S).group(1))
    app = read('app', 'js', 'app.js')
    ar, en = (dict(re.findall(r"(\w+): '([^']+)'", re.search(r'const METHOD_%s = \{(.*?)\};' % lg, app, re.S).group(1)))
              for lg in ('AR', 'EN'))
    table = re.search(r'const METHODS = \[\n(.*?)\n  \];', read('server', 'customize.html'), re.S)
    ours = re.findall(r"\['(\w+)', '([^']+)', '([^']+)'\]", table.group(1)) if table else []
    theirs = [(m, ar.get(m), en.get(m)) for m in order]
    return [] if ours == theirs else ['METHODS differ from the app: %s' % sorted(set(ours) ^ set(theirs), key=str)]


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

    remote, unused, shared = remote_words(langs, STR)
    remote += remote_methods()
    report['remote_page'] = {'shared': shared, 'problems': remote, 'unused_exceptions': unused}
    if remote:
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
        print('\nTV Remote page: %d lines shared with the app, %d differ' % (shared, len(remote)))
        for line in remote:
            print('  server/customize.html ' + line)
        if unused:
            print('  exceptions in REMOTE_OWN that can go: ' + ' · '.join(unused))
        print('\nRESULT: %s' % ('FAIL' if failed else 'PASS'))
    return 1 if failed else 0


if __name__ == '__main__':
    sys.exit(main())
