"""Install Islamic TV OS on a rooted LG webOS TV, or restore LG Home."""
import argparse
from contextlib import closing
from http.client import HTTPConnection, HTTPException
import ipaddress
import json
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys
import tempfile
import time
from zipfile import ZipFile

import deploy


ROOT = Path(__file__).resolve().parents[1]
ZIP = ROOT / "islamic-tv.zip"
BASE = "/var/lib/islamic-tv"
HOOK_PATH = "/var/lib/webosbrew/init.d/" + deploy.HOOK_NAME
FILES = deploy.companion_files()
HOME = "/api/home"
UPLOAD = HOME + "/launcher/upload?name=islamic-tv.zip"
SIDELOAD = "/api/apps/install/sideload"

PROBE = """export PATH=/usr/bin:/bin:/usr/sbin:/sbin
echo "uid=$(id -u)"
for p in /usr/bin/node /usr/bin/curl /usr/bin/mpg123 /usr/bin/paplay /usr/bin/luna-send /bin/df; do
    if [ -x "$p" ]; then echo "$p=1"; else echo "$p=0"; fi
done
if [ -x /usr/bin/node ]; then echo "node_version=$(/usr/bin/node -v 2>/dev/null || true)"; fi
for p in flock tar gunzip wget mktemp nohup grep tr chmod cp mv cat rm rmdir mkdir sleep; do
    if command -v "$p" >/dev/null 2>&1; then echo "$p=1"; else echo "$p=0"; fi
done
if [ -w /var/lib ]; then echo writable=1; fi
LC_ALL=C df -Pk /var/lib
"""


def port(value):
    n = int(value)
    if not 1 <= n <= 65535:
        raise ValueError("Ports must be between 1 and 65535")
    return n


def hostname(value):
    try:
        return str(ipaddress.ip_address(value))
    except ValueError:
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9_.-]*", value):
            raise ValueError("Enter a TV IP, hostname or SSH alias without a URL or user prefix")
        return value


def ssh_command(args):
    dest = hostname(args.ssh_host or args.tv)
    cmd = ["ssh", "-T", "-o", "ConnectTimeout=15", "-o", "ServerAliveInterval=15"]
    user = args.ssh_user or (None if args.ssh_host else "root")
    if user:
        if not re.fullmatch(r"[a-zA-Z0-9_][\w.-]*", user):
            raise ValueError("Invalid SSH username")
        cmd += ["-l", user]
    if args.ssh_port:
        cmd += ["-p", str(args.ssh_port)]
    if args.ssh_key:
        cmd += ["-i", str(Path(args.ssh_key).expanduser())]
    return cmd + ["--", dest]


def http_host(args, ssh):
    if args.tv:
        return hostname(args.tv)
    # Read the alias's HostName locally. An SSH alias need not be a DNS name.
    out = subprocess.check_output(ssh[:1] + ["-G"] + ssh[1:], text=True, timeout=10)
    for line in out.splitlines():
        if line.startswith("hostname "):
            return hostname(line.split(None, 1)[1])
    raise ValueError("Cannot resolve the SSH alias. Supply the TV's LAN address with --tv.")


def authority(host, port_num):
    return ("[" + host + "]" if ":" in host else host) + ":" + str(port_num)


class Glasshouse:
    def __init__(self, host, port_num):
        self.host = host
        self.port = port_num
        self.origin = "http://" + authority(host, port_num)

    def request(self, path, data=None):
        method = "GET" if data is None else "POST"
        print(method, self.origin + path, flush=True)
        headers = {}
        token = os.environ.get("GLASSHOUSE_TOKEN")
        if token:
            headers["Authorization"] = "Bearer " + token
        if isinstance(data, bytes):
            headers["Content-Type"] = "application/octet-stream"
        elif data is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(data).encode()
        with closing(HTTPConnection(self.host, self.port, timeout=60)) as conn:
            conn.request(method, path, data, headers)
            response = conn.getresponse()
            raw = response.read()
            if response.status == 401:
                raise ValueError("Glasshouse requires its dashboard token in GLASSHOUSE_TOKEN")
            if response.status == 403:
                raise ValueError("Glasshouse denied the request. Check its dashboard control permissions.")
            try:
                reply = json.loads(raw)
            except ValueError:
                raise ValueError(f"Glasshouse returned HTTP {response.status} without a JSON reply") from None
            if not isinstance(reply, dict) or response.status != 200 or reply.get("ok") is not True:
                reason = reply.get("error", "") if isinstance(reply, dict) else ""
                raise ValueError(f"Glasshouse HTTP {response.status} {reason}")
            return reply


def preflight(ssh, gh):
    rows = []
    def record(label, passed, detail, optional=False):
        rows.append(("PASS" if passed else ("WARN" if optional else "FAIL"), label, detail))
    try:
        output = subprocess.check_output(ssh + [PROBE], text=True, timeout=60)
    except (OSError, subprocess.SubprocessError) as exc:
        record("SSH", False, f"{type(exc).__name__}. Check the SSH host, port, user and key.")
    else:
        record("SSH", True, ssh[-1])
        values = dict(line.split("=", 1) for line in output.splitlines() if "=" in line)
        record("Root access", values.get("uid") == "0", "uid=" + values.get("uid", "?"))
        record("/var/lib", values.get("writable") == "1", "Companion installation directory")
        optional = {"/usr/bin/curl", "/usr/bin/mpg123", "/usr/bin/paplay", "/usr/bin/luna-send"}
        for name in ("/usr/bin/node", "/usr/bin/curl", "/usr/bin/mpg123", "/usr/bin/paplay",
                     "/usr/bin/luna-send", "flock", "/bin/df", "wget", "tar", "gunzip", "mktemp", "nohup"):
            present = values.get(name) == "1"
            if name == "/usr/bin/node" and present and values.get("node_version"):
                reason = values["node_version"]
            else:
                reason = "available" if present else ("missing; browser audio / limited TV controls"
                                                      if name in optional else "missing")
            record(name, present, reason, name in optional)
        missing = [p for p in "grep tr chmod cp mv cat rm rmdir mkdir sleep".split() if values.get(p) != "1"]
        record("Shell utilities", not missing, ", ".join(missing) or "available")
        lines = output.splitlines()
        cols = lines[-1].split() if lines else []
        if len(cols) >= 6 and cols[3].isdigit():
            free = int(cols[3]) / 1024
            estimate = 150
            reserve = 110
            detail = ("estimated pages and reserve fit" if free >= estimate + reserve else
                      "pages alone may fit; insufficient reserve" if free >= estimate else "full set unlikely to fit")
            record("Offline Mushaf", free >= estimate + reserve,
                   f"{free:.1f} MiB free on /var/lib; ~150 MiB for 604 pages + 110 MiB reserve; {detail}", True)
        else:
            record("Offline Mushaf", False, "Cannot read free space on /var/lib", True)
    try:
        status = gh.request(HOME)
        record("Glasshouse Home", isinstance(status.get("enabled"), bool), gh.origin)
        record("Dashboard writes", status.get("writable") is True, "Glasshouse control permission")
    except (OSError, HTTPException, ValueError) as exc:
        record("Glasshouse", False, str(exc))
    print("\nResult  Check                 Details")
    for level, label, detail in rows:
        print(f"{level:6}  {label:20}  {detail}")
    return all(level != "FAIL" for level, _, _ in rows)


def bundle():
    return deploy.companion_bundle()


def package():
    # Include redistributable notices in the ZIP delivered to the household.
    with tempfile.TemporaryDirectory(dir=ZIP.parent) as temp:
        staged = Path(temp) / ZIP.name
        deploy.package(staged)
        with ZipFile(staged, "a") as archive:
            archive.write(ROOT / "LICENSES.md", "LICENSES.txt")
        data = staged.read_bytes()
        os.replace(staged, ZIP)
        return data


def uninstall_script(keep):
    # If a hook was manually removed, its stop routine can still identify our PID.
    stop = shlex.quote(deploy.HOOK)
    script = f"""set -eu
if [ -f {HOOK_PATH} ]; then
    /bin/sh {HOOK_PATH} stop
elif [ -f /tmp/islamic-tv-companion.pid ]; then
    /bin/sh -c {stop} sh stop
fi
rm -f {HOOK_PATH} /tmp/islamic-tv-companion.log
if [ -x /usr/bin/luna-send ]; then
    /usr/bin/luna-send -n 1 luna://com.webos.settingsservice/setSystemSettings '{{"category":"general","settings":{{"screenSaverEnabled":"on"}}}}' </dev/null >/dev/null 2>&1 || true
fi
"""
    if keep:
        return script + "rm -f " + " ".join(shlex.quote(BASE + "/" + name) for name in FILES) + "\n"
    return script + f"rm -rf {BASE} /tmp/islamic-tv-cache\n"


def serialized(script):
    # A stable lock outside the removable data tree. Do not pass it to the daemon.
    return ("set -eu\numask 077\nexec 7>/tmp/islamic-tv-setup.lock\nflock -x 7\n(\n"
            + script + "\n) 7>&-\nexit $?")


def run_remote(ssh, script, data=None, dry=False):
    if dry:
        print(subprocess.list2cmdline(ssh) if os.name == "nt" else shlex.join(ssh))
        print("Remote shell command:\n" + script)
    else:
        subprocess.run(ssh + [script], input=data, check=True, timeout=180)


def show_plan(args, ssh, gh):
    if args.action in ("preflight", "install"):
        run_remote(ssh, PROBE, dry=True)
        print("GET", gh.origin + HOME)
    if args.action == "install":
        print("Create/replace", ZIP)
        for path in sorted((ROOT / "app").rglob("*")):
            if path.is_file() and not path.is_symlink():
                print("  ", path, "->", path.relative_to(ROOT / "app").as_posix())
        print("  ", ROOT / "LICENSES.md", "-> LICENSES.txt")
        for name, path in FILES.items():
            print("Tar stdin:", path, "->", BASE + "/" + name)
        print("Generated hook ->", HOOK_PATH, "\n" + deploy.HOOK)
        print("GET", gh.origin + "/api/apps/install/status")
        run_remote(ssh, serialized(deploy.INSTALL), dry=True)
        print("If sideloading is off: POST", gh.origin + SIDELOAD, '{"enabled":true}')
        print("POST", gh.origin + UPLOAD, "<", ZIP)
        print("If setup enabled sideloading: POST", gh.origin + SIDELOAD, '{"enabled":false}')
        if args.activate:
            print("POST", gh.origin + HOME + "/launcher", '{"choose":"own"}')
            print("POST", gh.origin + HOME + "/enable", "{}")
            if args.start_on_home:
                print("POST", gh.origin + HOME + "/start-on-home", '{"startOnHome":true}')
    if args.action == "uninstall":
        print("POST", gh.origin + HOME + "/disable", "{}")
        print("GET", gh.origin + HOME)
        run_remote(ssh, serialized(uninstall_script(args.keep_data)), dry=True)


def enable_sideload(gh, wait_seconds=60):
    reply = gh.request(SIDELOAD, {"enabled": True})
    if reply.get("sideload") is True or not reply.get("asking"):
        return
    print("Glasshouse requested approval on the TV screen — press Allow on the TV (waiting up to 60s)...", flush=True)
    deadline = time.monotonic() + wait_seconds
    while time.monotonic() < deadline:
        time.sleep(2)
        st = gh.request("/api/apps/install/status")
        if st.get("sideload") is True:
            return
    raise ValueError(
        "Timed out waiting for sideload approval on the TV. "
        "Press Allow on the TV screen (or set GLASSHOUSE_TOKEN) and retry."
    )


def execute(args, ssh, gh):
    if args.dry_run:
        show_plan(args, ssh, gh)
        return 0
    if args.action == "uninstall":
        gh.request(HOME + "/disable", {})
        state = gh.request(HOME)
        if state.get("enabled") is not False or state.get("restorePending"):
            raise ValueError("Glasshouse has not confirmed recovery. Retry LG Home in its Home dashboard.")
        if (state.get("bar") or {}).get("enabled"):
            print("Custom Home is off. Glasshouse Bar is active; select LG Home in the Home dashboard.")
        else:
            print("Glasshouse Custom Home is off. Stock LG Home restored.")
        run_remote(ssh, serialized(uninstall_script(args.keep_data)))
        print("Companion and boot hook removed.", "Data and cache preserved." if args.keep_data
              else "Companion data and cache removed.")
        return 0
    if not preflight(ssh, gh):
        return 1
    if args.action == "preflight":
        return 0
    status = gh.request("/api/apps/install/status")
    if not isinstance(status.get("sideload"), bool):
        raise ValueError("Glasshouse did not report its sideload setting")
    data = package()
    print("Installing companion and checking its health...", flush=True)
    run_remote(ssh, serialized(deploy.INSTALL), bundle())
    sideload_changed = False
    try:
        if not status["sideload"]:
            enable_sideload(gh)
            sideload_changed = True
        gh.request(UPLOAD, data)
    finally:
        if sideload_changed:
            try:
                gh.request(SIDELOAD, {"enabled": False})
            except (OSError, HTTPException, ValueError) as exc:
                raise ValueError("Could not confirm sideloading is off. Turn it off in Glasshouse. " + str(exc)) from exc
    if args.activate:
        gh.request(HOME + "/launcher", {"choose": "own"})
        gh.request(HOME + "/enable", {})
        if args.start_on_home:
            try:
                gh.request(HOME + "/start-on-home", {"startOnHome": True})
            except (OSError, HTTPException, ValueError) as exc:
                print(f"[warn] Could not enable Start on Home: {exc}", file=sys.stderr)
        print("Glasshouse Custom Home activated.")
    print("Uploaded", ZIP.name)
    print("Phone/PC Customization Studio: http://" + authority(gh.host, 8085) + "/customize")
    return 0


def interactive(args):
    print("Islamic TV OS setup\nPress Enter for the defaults in brackets.")
    args.tv = input("TV LAN IP or hostname (blank to use SSH alias): ").strip()
    args.ssh_host = input("SSH host alias (blank for direct SSH): ").strip()
    if not args.ssh_host and not args.tv:
        raise ValueError("A TV address or SSH alias is required")
    default = "SSH config" if args.ssh_host else "root"
    args.ssh_user = input(f"SSH user [{default}]: ").strip()
    raw = input("SSH port [SSH config or 22]: ").strip()
    args.ssh_port = port(raw) if raw else None
    args.ssh_key = input("SSH private key file [SSH config / agent]: ").strip()
    args.glasshouse_port = port(input("Glasshouse HTTP port [8080]: ").strip() or 8080)
    args.action = input("Action: install / preflight / uninstall [preflight]: ").strip().lower() or "preflight"
    if args.action not in ("install", "preflight", "uninstall"):
        raise ValueError("Choose install, preflight or uninstall")
    if args.action == "install":
        print("Uploading replaces Glasshouse's 'own' launcher slot.")
        args.activate = input("Select it and enable Custom Home? [y/N]: ").strip().lower() in ("y", "yes")
        if args.activate:
            args.start_on_home = input("Also start on Islamic TV OS when powered on? [y/N]: ").strip().lower() in ("y", "yes")
    if args.action == "uninstall":
        choice = input("Companion settings and downloads: keep / erase [keep]: ").strip().lower() or "keep"
        if choice not in ("keep", "erase"):
            raise ValueError("Choose keep or erase")
        args.keep_data = choice == "keep"


def main():
    parser = argparse.ArgumentParser(description=__doc__, epilog="Run without arguments for guided setup.")
    actions = parser.add_mutually_exclusive_group()
    for action, desc in (("preflight", "Check TV prerequisites and Glasshouse"),
                         ("install", "Install the companion and upload the launcher"),
                         ("uninstall", "Restore LG Home and remove the companion")):
        actions.add_argument("--" + action, dest="action", action="store_const", const=action, help=desc)
    parser.add_argument("--tv", "--tv-ip", help="TV LAN IP or hostname for Glasshouse and direct SSH")
    parser.add_argument("--ssh-host", help="OpenSSH alias for the same TV (reads its HostName if --tv is omitted)")
    parser.add_argument("--ssh-user", help="SSH user (direct default: root; aliases use SSH config)")
    parser.add_argument("--ssh-port", type=port, help="SSH port (default: SSH config or 22)")
    parser.add_argument("--ssh-key", help="Path to an OpenSSH private key")
    parser.add_argument("--glasshouse-port", type=port, default=8080, help="Glasshouse HTTP port (default: 8080)")
    parser.add_argument("--dry-run", action="store_true", help="Print the plan offline (default action: install)")
    parser.add_argument("--activate", action="store_true", help="Select the uploaded launcher and enable Custom Home")
    parser.add_argument("--start-on-home", action="store_true", help="Also tell Glasshouse to open Islamic TV OS on power-on")
    parser.add_argument("--keep-data", action="store_true", help="Preserve companion settings and cache on uninstall")
    args = parser.parse_args()
    try:
        if len(sys.argv) == 1:
            interactive(args)
        if not args.action and args.dry_run:
            args.action = "install"
        if not args.action or not (args.tv or args.ssh_host):
            parser.error("choose an action and supply --tv or --ssh-host")
        if args.activate and args.action != "install":
            parser.error("--activate requires --install")
        if args.start_on_home and not args.activate:
            parser.error("--start-on-home requires --activate")
        if args.keep_data and args.action != "uninstall":
            parser.error("--keep-data requires --uninstall")
        ssh = ssh_command(args)
        return execute(args, ssh, Glasshouse(http_host(args, ssh), args.glasshouse_port))
    except subprocess.CalledProcessError as exc:
        print(f"SSH failed (exit {exc.returncode}). Check the SSH diagnostics above.", file=sys.stderr)
    except (OSError, HTTPException, ValueError, subprocess.TimeoutExpired, EOFError) as exc:
        print("Setup stopped:", exc, file=sys.stderr)
    except KeyboardInterrupt:
        print("\nSetup interrupted.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    sys.exit(main())

