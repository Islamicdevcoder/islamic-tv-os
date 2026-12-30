#!/usr/bin/env python3
"""Unattended checks for desktop in-app updates: config, release workflow scripts, and UI states."""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import textwrap
import time

from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey

from qa_contrast import find_chrome
from qa_full_matrix import browser, serve

ROOT = Path(__file__).resolve().parents[1]


def check_config_and_capabilities():
    conf = json.loads((ROOT / "desktop-app/src-tauri/tauri.conf.json").read_text(encoding="utf-8"))
    upd = conf.get("plugins", {}).get("updater", {})
    pubkey = upd.get("pubkey", "").strip()
    assert pubkey, "Missing plugins.updater.pubkey"
    lines = base64.b64decode(pubkey).decode("utf-8").splitlines()
    assert len(lines) >= 2 and lines[0].startswith("untrusted comment: minisign public key:"), "Invalid minisign pubkey"
    raw = base64.b64decode(lines[1].strip())
    assert len(raw) >= 10, "Short minisign pubkey"
    key_id = raw[2:10]

    endpoints = upd.get("endpoints", [])
    assert endpoints and all(e.startswith("https://") for e in endpoints), f"Non-HTTPS endpoints: {endpoints}"
    assert any(e.endswith("/releases/latest/download/latest.json") for e in endpoints), endpoints
    assert not upd.get("dangerousInsecureTransportProtocol"), "Production config must not allow insecure transport"
    assert not conf.get("bundle", {}).get("createUpdaterArtifacts"), (
        "createUpdaterArtifacts should only be enabled when signing key is present (PR builds have no secrets)"
    )

    cap = json.loads((ROOT / "desktop-app/src-tauri/capabilities/default.json").read_text(encoding="utf-8"))
    assert cap.get("local") is True and cap.get("windows") == ["main"], cap
    print("PASS config, public key and minimal capabilities")
    return conf["version"], key_id


def make_sig(key, key_id, data, version):
    """A real minisign signature (prehashed, as the Tauri CLI writes it) by a key made for this test."""
    sig = key.sign(hashlib.blake2b(data).digest())
    comment = f"timestamp:0\tfile:test\tversion:{version}"
    lines = ["untrusted comment: test", base64.b64encode(b"ED" + key_id + sig).decode(), "trusted comment: " + comment,
             base64.b64encode(key.sign(sig + comment.encode())).decode()]
    return base64.b64encode(("\n".join(lines) + "\n").encode()).decode()


def extract_latest_json_snippet(workflow_text):
    """Extract the updater signature + latest.json generation block directly from release-desktop.yml."""
    m = re.search(
        r"([ \t]*# Check every desktop update exactly as.*?)\n[ \t]*secret = os\.environ\.pop\('RELEASE_SIGNING_PRIVATE_KEY'",
        workflow_text,
        re.S,
    )
    assert m, "Could not locate desktop updater block in release-desktop.yml"
    return textwrap.dedent(m.group(1))


def check_release_workflow(version, key_id):
    wf_path = ROOT / ".github/workflows/release-desktop.yml"
    wf = wf_path.read_text(encoding="utf-8")
    assert wf.count("TAURI_SIGNING_PRIVATE_KEY secret is required") >= 2, (
        "Both build-desktop and build-macos must fail clearly if TAURI_SIGNING_PRIVATE_KEY is missing on releases"
    )
    assert "'latest.json'" in wf and "macAssets" in wf, "release-desktop.yml must publish latest.json and late macOS updater assets"
    snippet = extract_latest_json_snippet(wf)

    key = Ed25519PrivateKey.generate()
    pub = base64.b64encode(b"Ed" + key_id + key.public_key().public_bytes_raw()).decode()

    def sign(path, signer=key, kid=key_id, ver=version):
        path.with_name(path.name + ".sig").write_text(make_sig(signer, kid, path.read_bytes(), ver), encoding="utf-8")

    def run_snippet(pkg_dir, late=False):
        code = "\n".join([
            "import base64, datetime, hashlib, json, os, pathlib",
            f"version = {version!r}",
            f"tag = 'v' + version",
            f"late = {late!r}",
            f"pkg = pathlib.Path({str(pkg_dir)!r})",
            "repo = 'Islamicdevcoder/islamic-tv-os'",
            "dmg = f'Islamic.TV.OS_{version}_aarch64.dmg'",
            "mac_tar = f'Islamic.TV.OS_{version}_aarch64.app.tar.gz'",
            "nsis = f'Islamic.TV.OS_{version}_x64-setup.exe'",
            "msi = f'Islamic.TV.OS_{version}_x64_en-US.msi'",
            "appimage = f'Islamic.TV.OS_{version}_amd64.AppImage'",
            snippet,
            "files = {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(pkg.iterdir())}",
            "(pkg / 'SHA256SUMS.txt').write_text(''.join(f'{h}  {n}\\n' for n, h in files.items()), encoding='utf-8')",
        ])
        return subprocess.run([sys.executable, "-I", "-c", code], cwd=pkg_dir.parent, capture_output=True, text=True,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))

    with tempfile.TemporaryDirectory(prefix="itv-wf-qa-") as tmp:
        pkg = Path(tmp) / "packages"
        pkg.mkdir()
        conf = Path(tmp) / "desktop-app/src-tauri/tauri.conf.json"
        conf.parent.mkdir(parents=True)
        pubkey = base64.b64encode(f"untrusted comment: test\n{pub}\n".encode()).decode()
        conf.write_text(json.dumps({"plugins": {"updater": {"pubkey": pubkey}}}))
        for name in (
            f"Islamic.TV.OS_{version}_x64-setup.exe",
            f"Islamic.TV.OS_{version}_x64_en-US.msi",
            f"Islamic.TV.OS_{version}_amd64.AppImage",
            f"Islamic.TV.OS_{version}_amd64.deb",
        ):
            (pkg / name).write_bytes(b"payload-" + name.encode())
        for name in (
            f"Islamic.TV.OS_{version}_x64-setup.exe",
            f"Islamic.TV.OS_{version}_x64_en-US.msi",
            f"Islamic.TV.OS_{version}_amd64.AppImage",
        ):
            sign(pkg / name)

        # 1. Initial release (Windows + Linux, before macOS arrives)
        res = run_snippet(pkg, late=False)
        assert res.returncode == 0, res.stderr
        latest = json.loads((pkg / "latest.json").read_text(encoding="utf-8"))
        assert latest["version"] == version
        assert set(latest["platforms"]) == {
            "windows-x86_64-nsis",
            "windows-x86_64-msi",
            "linux-x86_64-appimage",
            "linux-x86_64",
        }, latest["platforms"]
        assert "windows-x86_64" not in latest["platforms"], "Never publish bare windows-x86_64 (would mix MSI and NSIS)"
        assert latest["platforms"]["windows-x86_64-msi"]["url"].endswith(".msi")
        assert latest["platforms"]["windows-x86_64-nsis"]["url"].endswith("-setup.exe")
        sums = (pkg / "SHA256SUMS.txt").read_text(encoding="utf-8")
        assert "latest.json" in sums and f"Islamic.TV.OS_{version}_x64_en-US.msi.sig" in sums

        # 2. Late macOS arrival (macos_only): adds darwin-aarch64 without breaking Windows/Linux
        (pkg / "latest.json").unlink()
        (pkg / "SHA256SUMS.txt").unlink()
        (pkg / f"Islamic.TV.OS_{version}_aarch64.dmg").write_bytes(b"dmg")
        (pkg / f"Islamic.TV.OS_{version}_aarch64.app.tar.gz").write_bytes(b"mac-tar-gz")
        sign(pkg / f"Islamic.TV.OS_{version}_aarch64.app.tar.gz")
        res = run_snippet(pkg, late=True)
        assert res.returncode == 0, res.stderr
        latest2 = json.loads((pkg / "latest.json").read_text(encoding="utf-8"))
        assert set(latest2["platforms"]) == {
            "windows-x86_64-nsis",
            "windows-x86_64-msi",
            "linux-x86_64-appimage",
            "linux-x86_64",
            "darwin-aarch64",
        }, latest2["platforms"]
        assert latest2["platforms"]["darwin-aarch64"]["url"].endswith(".app.tar.gz")
        sums2 = (pkg / "SHA256SUMS.txt").read_text(encoding="utf-8")
        assert "latest.json" in sums2 and f"Islamic.TV.OS_{version}_aarch64.app.tar.gz.sig" in sums2

        # 3. Another key, a changed file and a signature for another version must stop the release
        msi = pkg / f"Islamic.TV.OS_{version}_x64_en-US.msi"
        for change, message in (
                (lambda: sign(msi, kid=b"\xff" * 8), "key ID mismatch"),
                (lambda: sign(msi, signer=Ed25519PrivateKey.generate()), "does not match its file"),
                (lambda: (sign(msi), msi.write_bytes(b"changed")), "does not match its file"),
                (lambda: sign(msi, ver="0.0.1"), "another version")):
            change()
            res = run_snippet(pkg, late=False)
            assert res.returncode != 0 and message in res.stderr + res.stdout, (message, res.stderr)

    print("PASS release workflow scripts (initial, late macOS merge, bad-key rejection)")


def save_shot(c, out_dir, name):
    if not out_dir:
        return
    out_dir.mkdir(parents=True, exist_ok=True)
    res = c.call("Page.captureScreenshot", format="png")
    (out_dir / f"{name}.png").write_bytes(base64.b64decode(res["data"]))


def check_ui(version, shot_dir=None):
    chrome = find_chrome()
    assert chrome, "Chrome not found"
    parts = [int(x) for x in version.split(".")]
    newer_ver = f"{parts[0]}.{parts[1]}.{parts[2] + 1}"

    with tempfile.TemporaryDirectory(prefix="itv-upd-ui-", ignore_cleanup_errors=True) as tmp, serve() as origin, browser(chrome, Path(tmp)) as c:
        c.call("Emulation.setDeviceMetricsOverride", width=1280, height=760, deviceScaleFactor=1, mobile=False)
        init = c.call(
            "Page.addScriptToEvaluateOnNewDocument",
            source=f"""
                window.__QA_CALLS__ = [];
                window.__QA_LISTENERS__ = {{}};
                window.__QA_UPDATER__ = {{
                  supported: true,
                  installerKind: 'msi',
                  currentVersion: '{version}',
                  nextVersion: '{newer_ver}',
                  installResult: 'ok'
                }};
                window.__TAURI__ = {{
                  core: {{
                    invoke: function (cmd, args) {{
                      window.__QA_CALLS__.push({{ cmd: cmd, args: args }});
                      var cfg = window.__QA_UPDATER__;
                      if (cmd === 'desktop_update_info') {{
                        return Promise.resolve({{
                          version: cfg.currentVersion,
                          supported: cfg.supported,
                          installerKind: cfg.installerKind,
                          target: cfg.supported ? 'windows-x86_64-msi' : null
                        }});
                      }}
                      if (cmd === 'check_app_update') {{
                        if (cfg.checkErr) return Promise.reject(cfg.checkErr);
                        return Promise.resolve({{
                          supported: cfg.supported,
                          installerKind: cfg.installerKind,
                          currentVersion: cfg.currentVersion,
                          available: !!cfg.nextVersion,
                          version: cfg.nextVersion || null,
                          notes: cfg.nextVersion ? 'Test release' : null
                        }});
                      }}
                      if (cmd === 'download_app_update') {{
                        return new Promise(function (resolve, reject) {{
                          window.__QA_INSTALL_RESOLVE__ = resolve;
                          window.__QA_INSTALL_REJECT__ = reject;
                        }});
                      }}
                      if (cmd === 'get_desktop_prefs') {{
                        return Promise.resolve({{ closeToTray: true, autostart: false, lang: 'en', seenCloseHint: true, wallpaper: false }});
                      }}
                      if (cmd === 'set_tray_language') {{
                        return Promise.resolve({{ closeToTray: true, autostart: false, lang: (args && args.lang) || 'en', seenCloseHint: true, wallpaper: false }});
                      }}
                      return Promise.resolve(null);
                    }}
                  }},
                  event: {{
                    listen: function (name, fn) {{
                      window.__QA_LISTENERS__[name] = fn;
                      return Promise.resolve(function () {{}});
                    }}
                  }}
                }};
            """,
        )

        # English (LTR) flow: offer, adhan guard, progress, failure, Settings row
        c.call("Page.navigate", url=origin + "/index.html?desktop=1&lang=en")
        c.wait("!!document.querySelector('#ota-update-bar .ota-btn')")
        assert c.js("window.__QA_CALLS__.filter(x=>/^(download|install)_app_update$/.test(x.cmd)).length") == 0, "Must never auto-install"
        offer_txt = c.js("document.getElementById('ota-update-bar').innerText")
        assert "Update now" in offer_txt and newer_ver in offer_txt, offer_txt
        save_shot(c, shot_dir, "banner-offer-en")

        # Adhan guard: refuses install during active adhan
        c.js("window.dispatchEvent(new CustomEvent('islamic:adhan', {detail:{id:'makkah',label:'Dhuhr'}}))")
        c.js("window.__ISLAMIC_OTA__.installNow()")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('Adhan')")
        assert c.js("window.__QA_CALLS__.filter(x=>/^(download|install)_app_update$/.test(x.cmd)).length") == 0, "Installed during adhan!"
        c.js("window.dispatchEvent(new CustomEvent('itv:adhan-ended'))")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('Update now')")

        # Progress state
        c.js("document.querySelector('#ota-update-bar .ota-btn').click()")
        c.wait("typeof window.__QA_INSTALL_REJECT__ === 'function'")
        c.js("window.__QA_LISTENERS__['desktop:update-progress']({payload:{stage:'downloading',downloaded:4200,total:10000,percent:42}})")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('42%')")
        save_shot(c, shot_dir, "banner-progress-en")

        # An adhan starts during the download: the app stays open until it is over, then installs without another press
        installs = "window.__QA_CALLS__.filter(x=>x.cmd==='install_app_update').length"
        c.js("window.__ISLAMIC_APP__.v53.schedule=()=>({Tm:[],T0:[],T1:[]})")  # only this adhan, whatever the real time is
        c.js("window.dispatchEvent(new CustomEvent('islamic:adhan', {detail:{id:'makkah',label:'Dhuhr'}}));window.__QA_INSTALL_RESOLVE__()")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('Adhan')")
        assert c.js(installs) == 0, "Restarted during the adhan"
        c.js("window.dispatchEvent(new CustomEvent('itv:adhan-ended'))")
        c.wait(installs + "===1")
        c.call("Page.navigate", url=origin + "/index.html?desktop=1&lang=en&again=1")
        c.wait("!!document.querySelector('#ota-update-bar .ota-btn') && !window.__QA_INSTALL_REJECT__")
        # The same when a prayer is only a minute away
        c.js("window.__ISLAMIC_APP__.v53.schedule=()=>({Tm:[],T0:[Date.now()+60000],T1:[]});window.__ISLAMIC_APP__.phone.adhanInfo=()=>({mode:'audio'});document.querySelector('#ota-update-bar .ota-btn').click()")
        c.wait("typeof window.__QA_INSTALL_REJECT__ === 'function'")
        c.js("window.__QA_INSTALL_RESOLVE__()")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('Adhan')")
        assert c.js(installs) == 0, "Restarted a minute before the adhan"
        # A check that ends now must not offer the update a second time
        c.js("window.__ISLAMIC_OTA__.checkNow(true)")
        assert c.js("window.__ISLAMIC_OTA__.getState().phase") == "waiting"
        # The computer wakes a minute after a prayer: its adhan may still start. A silent prayer holds nothing up.
        c.js("window.__ISLAMIC_APP__.v53.schedule=()=>({Tm:[],T0:[Date.now()-60000],T1:[]})")
        time.sleep(2.5)
        assert c.js(installs) == 0, "Restarted while a late adhan could still start"
        c.js("window.__ISLAMIC_APP__.phone.adhanInfo=()=>({mode:'off'})")
        c.wait(installs + "===1")
        c.call("Page.navigate", url=origin + "/index.html?desktop=1&lang=en&again=2")
        c.wait("!!document.querySelector('#ota-update-bar .ota-btn') && !window.__QA_INSTALL_REJECT__")
        c.js("document.querySelector('#ota-update-bar .ota-btn').click()")
        c.wait("typeof window.__QA_INSTALL_REJECT__ === 'function'")

        # Failure state (signature error -> clear message + Retry + Download link)
        c.js("window.__QA_INSTALL_REJECT__('signature:bad minisign')")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('Retry') && document.getElementById('ota-update-bar').innerText.includes('Download')")
        fail_txt = c.js("document.getElementById('ota-update-bar').innerText")
        assert "signature" in fail_txt.lower(), fail_txt
        save_shot(c, shot_dir, "banner-failure-en")

        # Settings row (English)
        c.js("window.__ISLAMIC_OTA__.dismiss('v" + newer_ver + "')")
        c.wait("!document.getElementById('ota-update-bar')")
        c.js("location.hash = '#settings'")
        c.wait("!!document.getElementById('set-updates')")
        c.js("document.getElementById('set-updates').scrollIntoView({block:'center'})")
        set_txt = c.js("document.getElementById('set-updates').parentNode.innerText")
        assert "Check for updates" in set_txt and f"v{version}" in set_txt, set_txt
        save_shot(c, shot_dir, "settings-updates-en")
        # The keyboard works in the row, and a failed check offers nothing to install
        c.js("window.__QA_UPDATER__.checkErr='network:offline';1")
        c.wait("!!document.querySelector('#settings-modal .is-focused')")  # Settings focuses its first button a frame after it opens
        checks = "window.__QA_CALLS__.filter(x=>x.cmd==='check_app_update').length"
        before = c.js(checks)
        for _ in range(4):  # Settings may draw itself again just then on a busy computer, which moves the focus
            # ... to Close, where Enter shuts Settings. Open it again before the next try.
            c.js("if(!document.querySelector('#settings-modal.is-open'))window.__ISLAMIC_APP__.phone.act('settings');1")
            c.wait("(()=>{const b=document.querySelector('[data-action=otaCheck]');if(b.classList.contains('is-focused'))return true;window.__ISLAMIC_APP__.v54.setFocus(b);return false})()")
            for kind in ("keyDown", "keyUp"):
                c.call("Input.dispatchKeyEvent", type=kind, key="Enter", code="Enter", windowsVirtualKeyCode=13)
            try:
                c.wait(f"{checks}>{before}", seconds=2)
                break
            except TimeoutError:
                print("Enter was lost, trying again", flush=True)
        c.wait("!!document.querySelector('.dt-upd-status.is-err')")
        assert c.js(checks) == before + 1, "Enter does not check exactly once"
        assert not c.js("(document.getElementById('ota-update-bar')||{innerText:''}).innerText.includes('Retry')"), "A failed check looks like a failed install"

        # The newest release has no update file: the release page answers instead of an error
        c.js(f"""window.__QA_UPDATER__.checkErr='server:404';window.__fetch=window.fetch;
          window.fetch=(u,o)=>String(u).includes('api.github.com')?Promise.resolve(new Response(JSON.stringify({{tag_name:'v{version}',assets:[]}}))):window.__fetch(u,o);
          document.querySelector('[data-action=otaCheck]').click();1""")
        c.wait("document.querySelector('#set-updates .dt-upd-status').textContent.includes('Up to date')")

        # Arabic (RTL) flow: offer, progress, failure, Settings row
        c.call("Page.navigate", url=origin + "/index.html?desktop=1&lang=ar")
        c.wait("!!document.getElementById('ota-update-bar') || !!window.__ISLAMIC_OTA__")
        c.js("localStorage.removeItem('itv.ota.cache'); window.__ISLAMIC_OTA__.checkNow(true)")
        c.wait("document.getElementById('ota-update-bar') && document.getElementById('ota-update-bar').dir === 'rtl'")
        ar_offer = c.js("document.getElementById('ota-update-bar').innerText")
        assert "حدّث الآن" in ar_offer, ar_offer
        save_shot(c, shot_dir, "banner-offer-ar")

        c.js("document.querySelector('#ota-update-bar .ota-btn').click()")
        c.wait("typeof window.__QA_INSTALL_REJECT__ === 'function'")
        c.js("window.__QA_LISTENERS__['desktop:update-progress']({payload:{stage:'downloading',downloaded:6400,total:10000,percent:64}})")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('64%')")
        save_shot(c, shot_dir, "banner-progress-ar")

        c.js("window.__QA_INSTALL_REJECT__('network:offline')")
        c.wait("document.getElementById('ota-update-bar').innerText.includes('إعادة المحاولة')")
        save_shot(c, shot_dir, "banner-failure-ar")

        c.js("window.__ISLAMIC_OTA__.dismiss('v" + newer_ver + "')")
        c.wait("!document.getElementById('ota-update-bar')")
        c.js("location.hash = '#settings'")
        c.wait("!!document.getElementById('set-updates')")
        c.js("document.getElementById('set-updates').scrollIntoView({block:'center'})")
        ar_set = c.js("document.getElementById('set-updates').parentNode.innerText")
        assert "التحقق من التحديثات" in ar_set and f"v{version}" in ar_set, ar_set
        save_shot(c, shot_dir, "settings-updates-ar")

        # Unsupported install (.deb / unknown): keeps a plain download link, never invokes install_app_update
        c.call("Page.removeScriptToEvaluateOnNewDocument", identifier=init["identifier"])
        init2 = c.call(
            "Page.addScriptToEvaluateOnNewDocument",
            source=f"""
                window.__TAURI__ = {{
                  core: {{
                    invoke: function (cmd) {{
                      if (cmd === 'desktop_update_info') return Promise.resolve({{ version: '{version}', supported: false, installerKind: 'deb', target: null }});
                      return Promise.resolve(null);
                    }}
                  }},
                  event: {{ listen: function () {{ return Promise.resolve(function () {{}}); }} }}
                }};
                localStorage.setItem('itv.ota.cache', JSON.stringify({{
                  checkedAt: Date.now(),
                  tag: 'v{newer_ver}',
                  url: 'https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v{newer_ver}/Islamic.TV.OS_{newer_ver}_amd64.deb',
                  ota_snooze_until: 0
                }}));
            """,
        )
        c.call("Page.navigate", url=origin + "/index.html?desktop=1&lang=en")
        c.wait("!!document.getElementById('ota-update-bar')")
        deb_txt = c.js("document.getElementById('ota-update-bar').innerText")
        assert "Update now" in deb_txt, deb_txt
        assert c.js("document.querySelector('#ota-update-bar .ota-btn').tagName") == "A", deb_txt
        c.call("Page.removeScriptToEvaluateOnNewDocument", identifier=init2["identifier"])

    print("PASS desktop updater UI (EN/AR offer, adhan guard, progress, failure, Settings row, .deb fallback)")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", type=Path, help="Optional directory to save EN/AR screenshots")
    args = parser.parse_args()
    version, key_id = check_config_and_capabilities()
    check_release_workflow(version, key_id)
    check_ui(version, args.screenshots)
    print("ALL desktop updater checks passed")


if __name__ == "__main__":
    main()
