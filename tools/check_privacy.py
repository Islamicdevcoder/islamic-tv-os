#!/usr/bin/env python3
"""No tracked file may hold a secret, a home address of a device or a person's folder, or audio the project never plays."""
import pathlib, re, subprocess
# Read the companion's Unicode-escaped policy without executing project code.
source = pathlib.Path('server/companion.js').read_text(encoding='utf-8')
blocked = re.search(r'const BLOCKED_AUDIO_RE = /(.+)/i;', source)
if not blocked:
    raise SystemExit('Missing audio filter')
policy = re.compile(blocked[1], re.I)
# Match words in translated prose so ordinary words containing a filtered
# substring in another language do not trip the audio policy.
translated = re.compile(r'(?<![^\W\d_])(?:' + blocked[1] + r')(?![^\W\d_])', re.I)
sensitive = re.compile(
    r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|'
    r'\b(?:gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_\w{40,}|AKIA[A-Z0-9]{16})\b|'
    r'(?:[A-Z]:[\\/]Users[\\/]|(?<!\w)/(?:Users|home)/)[\w.-]+[\\/]|'
    r'\b(?!00:00:00:00:00:00)(?:[\da-f]{2}:){5}[\da-f]{2}\b', re.I)
private_ip = re.compile(r'\b(?:192\.168|10\.\d{1,3}|172\.(?:1[6-9]|2\d|3[01]))\.\d{1,3}\.\d{1,3}\b')
# Scope each sample to its file and exact token. Never skip the rest of a line.
sample = '192.168.1.'
examples = {
    'android-app/src/com/islamic/tv/remote/MainActivity.java': [f"placeholder='{sample}100'"],
    'docs/HOME_ASSISTANT.md': [f'for example `{sample}30`', f'for example `http://{sample}30:8123/api/webhook/REPLACE_WITH_RANDOM_WEBHOOK_ID`'],
    'server/customize.html': [f'placeholder="{sample}100"', f"مثل {sample}100'", f'placeholder="Broker Host (e.g. {sample}50)"'],
    'tools/deploy.py': [f' or "http://{sample}100:8080"'],
}
paths = subprocess.check_output(['git', 'ls-files', '-z'], creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0)).decode().split('\0')
errors = 0
for name in filter(None, paths):
    p = pathlib.Path(name)
    if (p.name in {'.deploy.local.json', '.keystore.env', '.env'} or p.name.startswith('.env.')
            or p.suffix.lower() in {'.keystore', '.jks', '.pem', '.key', '.p12'} or policy.search(name)):
        errors += 1
        print('Restricted tracked filename')
        continue
    # Scholar titles also contain ordinary Arabic words with matching substrings.
    prose = name in ('app/js/i18n.js', 'tools/wallpaper/wallpaper-sky.js') or name.startswith('app/assets/library/scholars/') or name == 'app/assets/library/heweny-library.json'
    audio = translated if prose else policy
    data = p.read_bytes()
    if b'\0' in data:
        continue
    for number, line in enumerate(data.decode('utf-8', 'replace').splitlines(), 1):
        for token in examples.get(name, ()):
            line = line.replace(token, '', 1)
        # Only exempt the literal AA through FF example in the desktop MAC hints.
        if name == 'app/js/desktop-modes.js' and any(field in line for field in ("'tvp-mac'", 'macIn.placeholder =')):
            line = line.replace(':'.join(c * 2 for c in 'ABCDEF'), '')
        if sensitive.search(line) or audio.search(line) or private_ip.search(line):
            print(f'Privacy or audio policy violation in {p} at line {number}')
            errors += 1
if errors:
    raise SystemExit(f'{errors} policy violations. Matched contents withheld.')
