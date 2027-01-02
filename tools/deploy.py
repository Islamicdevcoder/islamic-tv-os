"""Package the launcher, install the TV companion and optionally select Custom Home."""
import argparse
import gzip
import hashlib
import io
import json
import os
import re
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import time
from urllib.parse import quote
from urllib.request import Request, urlopen
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
LOCAL_CFG = ROOT / ".deploy.local.json"
_local = json.loads(LOCAL_CFG.read_text(encoding="utf-8")) if LOCAL_CFG.is_file() else {}
GLASSHOUSE = os.environ.get("GLASSHOUSE_URL") or _local.get("glasshouse") or "http://192.168.1.100:8080"
DEFAULT_SSH_HOST = os.environ.get("TV_SSH_HOST") or _local.get("ssh_host") or "lgtv"
HOOK_NAME = "95-islamic-tv-companion"

HOOK = """#!/bin/sh
set -eu
PATH=/usr/bin:/bin:/usr/sbin:/sbin
export PATH
app=/var/lib/islamic-tv/companion.js
pidfile=/tmp/islamic-tv-companion.pid
exec 9>/tmp/islamic-tv-companion.lock
flock -x 9
pid=$(cat "$pidfile" 2>/dev/null || true)
ours() {
    case "$pid" in ''|*[!0-9]*) return 1 ;; esac
    [ -r "/proc/$pid/cmdline" ] &&
        tr '\\000' '\\n' < "/proc/$pid/cmdline" | grep -Fxq "$app"
}
case "${1:-start}" in
    stop|restart)
        if ours; then
            kill "$pid"
            count=0
            while ours && [ "$count" -lt 5 ]; do sleep 1; count=$((count+1)); done
            if ours; then echo "Companion did not stop" >&2; exit 1; fi
        fi
        rm -f "$pidfile"
        [ "$1" != stop ] || exit 0
        ;;
    start) if ours; then exit 0; fi ;;
    *) exit 2 ;;
esac
umask 077
nohup /usr/bin/node "$app" </dev/null >/tmp/islamic-tv-companion.log 2>&1 9>&- &
pid=$!
echo "$pid" > "$pidfile"
count=0
audio_check='"audioBackend":"pulse-pcm"'
for tool in luna-send curl mpg123 paplay; do
    if [ ! -x "/usr/bin/$tool" ]; then audio_check='"audioBackend":"browser"'; fi
done
while [ "$count" -lt 8 ]; do
    sleep 1
    ours || { cat /tmp/islamic-tv-companion.log >&2; exit 1; }
    health=$(wget -q -T 2 -O - http://127.0.0.1:8085/api/health || true)
    if printf '%s' "$health" | grep -Fq '"ok":true' && printf '%s' "$health" | grep -Fq "$audio_check"; then exit 0; fi
    count=$((count+1))
done
echo "Companion health check failed" >&2
exit 1
"""

# tar on stdin works on the TV even when its SSH server has no SFTP subsystem.
INSTALL = """set -eu
base=/var/lib/islamic-tv
hook=/var/lib/webosbrew/init.d/95-islamic-tv-companion
umask 077
mkdir -p "$base" /var/lib/webosbrew/init.d
exec 8>"$base/deploy.lock"
flock -x 8
stage=$(mktemp -d "$base/.install.XXXXXX")
cleanup() {
    rm -rf "$stage"
}
trap cleanup EXIT
gunzip -c | tar -xf - -C "$stage"
/usr/bin/node --check "$stage/companion.js"
/usr/bin/node --check "$stage/smarthome.js"
/usr/bin/node --check "$stage/ota.js"
/usr/bin/node --check "$stage/data.js"
/usr/bin/node --check "$stage/adhan.js"
/usr/bin/node --check "$stage/prayer.js"
/bin/sh -n "$stage/hook"
test -d "$stage/mobile-assets"
test -s "$stage/presets/nilesat-family.json"
test -d "$stage/scholars"
for name in companion.js smarthome.js ota.js data.js adhan.js prayer.js customize.html Islamic-TV-Remote.apk; do
    if [ -f "$base/$name" ]; then cp -p "$base/$name" "$stage/old-$name"; fi
done
if [ -d "$base/mobile-assets" ]; then cp -Rp "$base/mobile-assets" "$stage/old-mobile-assets"; fi
if [ -d "$base/scholars" ]; then cp -Rp "$base/scholars" "$stage/old-scholars"; fi
if [ -d "$base/presets" ]; then cp -Rp "$base/presets" "$stage/old-presets"; fi
if [ -f "$hook" ]; then cp -p "$hook" "$stage/old-hook"; fi
apk_new=0
if [ -s "$stage/Islamic-TV-Remote.apk" ]; then apk_new=1; fi
install_files() {
    mv "$stage/data.js" "$base/data.js" &&
    mv "$stage/adhan.js" "$base/adhan.js" &&
    mv "$stage/prayer.js" "$base/prayer.js" &&
    mv "$stage/smarthome.js" "$base/smarthome.js" &&
    mv "$stage/ota.js" "$base/ota.js" &&
    mv "$stage/customize.html" "$base/customize.html" &&
    mv "$stage/companion.js" "$base/companion.js" &&
    rm -rf "$base/mobile-assets" && mv "$stage/mobile-assets" "$base/mobile-assets" &&
    rm -rf "$base/scholars" && mv "$stage/scholars" "$base/scholars" &&
    rm -rf "$base/presets" && mv "$stage/presets" "$base/presets" &&
    ( [ "$apk_new" -eq 0 ] || mv "$stage/Islamic-TV-Remote.apk" "$base/Islamic-TV-Remote.apk" ) &&
    chmod 755 "$stage/hook" &&
    mv "$stage/hook" "$hook" &&
    "$hook" restart 8>&-
}
if ! install_files; then
    if [ -x "$hook" ]; then "$hook" stop 8>&- || true; fi
    for name in companion.js smarthome.js ota.js data.js adhan.js prayer.js customize.html; do
        if [ -f "$stage/old-$name" ]; then mv "$stage/old-$name" "$base/$name"; else rm -f "$base/$name"; fi
    done
    if [ -f "$stage/old-Islamic-TV-Remote.apk" ]; then
        mv "$stage/old-Islamic-TV-Remote.apk" "$base/Islamic-TV-Remote.apk"
    elif [ "$apk_new" -eq 1 ]; then
        rm -f "$base/Islamic-TV-Remote.apk"
    fi
    rm -rf "$base/mobile-assets"
    if [ -d "$stage/old-mobile-assets" ]; then mv "$stage/old-mobile-assets" "$base/mobile-assets"; fi
    rm -rf "$base/scholars"
    if [ -d "$stage/old-scholars" ]; then mv "$stage/old-scholars" "$base/scholars"; fi
    rm -rf "$base/presets"
    if [ -d "$stage/old-presets" ]; then mv "$stage/old-presets" "$base/presets"; fi
    if [ -f "$stage/old-hook" ]; then
        mv "$stage/old-hook" "$hook"
        "$hook" start 8>&-
    else
        rm -f "$hook"
    fi
    exit 1
fi
"""


def package(destination):
    app = ROOT / "app"
    manifest = json.loads((app / "appinfo.json").read_text(encoding="utf-8"))
    if manifest["main"] != "index.html" or not (app / "index.html").is_file():
        raise ValueError("Missing launcher entry point")
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as temp:
        temp_path = Path(temp.name)
    try:
        with ZipFile(temp_path, "w", ZIP_DEFLATED) as archive:
            # Same content stamp as OTA, including same-version hotfixes. Glasshouse
            # swaps the extracted directory only after a successful upload.
            digest = hashlib.sha256()
            files = sorted((item.relative_to(app).as_posix(), item) for item in app.rglob("*")
                           if item.is_file() and not item.is_symlink())
            for name, item in files:
                data = item.read_bytes()
                digest.update(name.encode("utf-8") + b"\0" + hashlib.sha256(data).digest())
                if name == "index.html":
                    index = data
                else:
                    archive.writestr(name, data)
            rev = digest.hexdigest()[:20]
            html = index.decode("utf-8").replace("<html ", f'<html data-launcher-rev="{rev}" ', 1)
            html = re.sub(r'(src="js/[^"]+\.js|href="css/[^"]+\.css)"', rf'\1?v={rev}"', html)
            archive.writestr("index.html", html)
            archive.writestr("launcher-rev.txt", rev)
        os.replace(temp_path, destination)
        return rev
    finally:
        if temp_path.exists():
            temp_path.unlink()


def companion_files():
    files = {
        "companion.js": ROOT / "server/companion.js",
        "smarthome.js": ROOT / "server/smarthome.js",
        "ota.js": ROOT / "server/ota.js",
        "data.js": ROOT / "app/js/data.js",
        "adhan.js": ROOT / "app/js/adhan.js",
        "prayer.js": ROOT / "app/js/prayer.js",
        "customize.html": ROOT / "server/customize.html",
    }
    apk = ROOT / "dist/Islamic-TV-Remote.apk"
    if apk.is_file() and apk.stat().st_size > 0:
        files["Islamic-TV-Remote.apk"] = apk
    else:
        print(
            "[warn] dist/Islamic-TV-Remote.apk not found — skipping OTA APK bundle "
            "(download from GitHub Releases to enable LAN APK updates).",
            file=sys.stderr,
        )
    mobile = ROOT / "server/mobile-assets"
    for asset in sorted(mobile.rglob("*")):
        if asset.is_file() and not asset.is_symlink():
            files[asset.relative_to(mobile.parent).as_posix()] = asset
    scholars = ROOT / "app/assets/library/scholars"
    for name in ("index.json", "huwayni.json"):
        src = scholars / name
        if src.is_file() and not src.is_symlink():
            files[f"scholars/{name}"] = src
    presets = ROOT / "app/assets/presets"
    if presets.is_dir():
        for preset in sorted(presets.glob("*.json")):
            if preset.is_file() and not preset.is_symlink():
                files[f"presets/{preset.name}"] = preset
    return files


def companion_bundle():
    bundle = io.BytesIO()
    files = {name: source.read_bytes() for name, source in companion_files().items()}
    if not files.get("presets/nilesat-family.json"):
        raise ValueError("Missing app/assets/presets/nilesat-family.json")
    if not any(name.startswith("mobile-assets/") for name in files):
        raise ValueError("Missing server/mobile-assets")
    if not any(name.startswith("scholars/") for name in files):
        raise ValueError("Missing app/assets/library/scholars catalogs")
    files["hook"] = HOOK.encode()
    with tarfile.open(fileobj=bundle, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for name, content in files.items():
            entry = tarfile.TarInfo(name)
            entry.size = len(content)
            entry.mode = 0o600
            archive.addfile(entry, io.BytesIO(content))
    return gzip.compress(bundle.getvalue(), compresslevel=6)


def install_companion(ssh_host):
    subprocess.run(["ssh", "-T", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=15", "--", ssh_host, INSTALL],
                   input=companion_bundle(), check=True, timeout=180)


def _gh_headers(content_type=None):
    headers = {}
    token = os.environ.get("GLASSHOUSE_TOKEN")
    if token:
        headers["Authorization"] = "Bearer " + token
    if content_type:
        headers["Content-Type"] = content_type
    return headers


def get_json(base, route):
    request = Request(base.rstrip("/") + route, headers=_gh_headers())
    with urlopen(request, timeout=60) as response:
        return json.load(response)


def post(base, route, body, content_type="application/json"):
    request = Request(base.rstrip("/") + route, data=body, method="POST",
                      headers=_gh_headers(content_type))
    with urlopen(request, timeout=60) as response:
        reply = json.load(response)
    if not reply.get("ok"):
        raise RuntimeError(reply.get("error", "Glasshouse rejected the request"))
    return reply


def enable_sideload(base, wait_seconds=60):
    reply = post(base, "/api/apps/install/sideload", b'{"enabled":true}')
    if reply.get("sideload") is True or not reply.get("asking"):
        return
    print("Glasshouse requested approval on the TV screen — press Allow on the TV (waiting up to 60s)...", flush=True)
    deadline = time.monotonic() + wait_seconds
    while time.monotonic() < deadline:
        time.sleep(2)
        st = get_json(base, "/api/apps/install/status")
        if st.get("sideload") is True:
            return
    raise RuntimeError(
        "Timed out waiting for sideload approval on the TV. "
        "Press Allow on the TV screen (or set GLASSHOUSE_TOKEN) and retry."
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--activate", action="store_true", help="Select the uploaded launcher and enable Glasshouse Home")
    parser.add_argument("--start-on-home", action="store_true", help="Also tell Glasshouse to open Islamic TV OS on power-on")
    parser.add_argument("--glasshouse", default=GLASSHOUSE, help="Glasshouse HTTP origin (or set GLASSHOUSE_URL / .deploy.local.json)")
    parser.add_argument("--ssh-host", default=DEFAULT_SSH_HOST, help="SSH host alias for the same TV (or set TV_SSH_HOST / .deploy.local.json)")
    args = parser.parse_args()
    destination = ROOT / "islamic-tv.zip"
    rev = package(destination)
    status = get_json(args.glasshouse, "/api/apps/install/status")
    if not isinstance(status.get("sideload"), bool):
        raise ValueError("Glasshouse did not report its sideload setting")
    install_companion(args.ssh_host)
    sideload_changed = False
    try:
        if not status["sideload"]:
            enable_sideload(args.glasshouse)
            sideload_changed = True
        post(args.glasshouse, "/api/home/launcher/upload?name=" + quote(destination.name),
             destination.read_bytes(), "application/octet-stream")
    finally:
        if sideload_changed:
            try:
                post(args.glasshouse, "/api/apps/install/sideload", b'{"enabled":false}')
            except Exception as exc:
                raise RuntimeError("Could not restore sideloading to off. Check Glasshouse.") from exc
    if args.activate:
        post(args.glasshouse, "/api/home/launcher", b'{"choose":"own"}')
        post(args.glasshouse, "/api/home/enable", b'{}')
        if args.start_on_home:
            try:
                post(args.glasshouse, "/api/home/start-on-home", b'{"startOnHome":true}')
            except Exception as exc:
                print(f"[warn] Could not enable Start on Home: {exc}", file=sys.stderr)
    print(f"Uploaded {destination.name} (launcher rev={rev}) and verified the TV companion on port 8085.")
    if args.activate:
        print("Glasshouse Custom Home activated.")


if __name__ == "__main__":
    main()

