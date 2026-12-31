#!/usr/bin/env python3
"""Build and sign the unified offline Sanctuary and TV Remote phone APK."""
import argparse
import hashlib
import json
import re
import zipfile
import os
import secrets
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP_DIR = ROOT / "android-app"
BUILD_DIR = APP_DIR / "build"
DIST_DIR = ROOT / "dist"
OUT_APK = DIST_DIR / "Islamic-TV-Remote.apk"
VERSION = "6.7.3"
VERSION_CODE = 60703
KEYSTORE = Path(os.environ.get("ANDROID_KEYSTORE_PATH") or APP_DIR / "release.keystore")
KEYSTORE_ENV = ROOT / ".keystore.env"


def detect_sdk() -> Path:
    env_sdk = os.environ.get("ANDROID_HOME") or os.environ.get("ANDROID_SDK_ROOT")
    if env_sdk:
        return Path(env_sdk)
    candidates = [
        Path.home() / "AppData" / "Local" / "Android" / "Sdk",
        Path.home() / "Android" / "Sdk",
        Path.home() / "Library" / "Android" / "sdk",
    ]
    for c in candidates:
        if c.exists():
            return c
    raise RuntimeError("Android SDK not found. Set ANDROID_HOME or ANDROID_SDK_ROOT.")


def load_ks_pass() -> str:
    env_pass = os.environ.get("ANDROID_KEYSTORE_PASS") or os.environ.get("ISLAMIC_TV_KS_PASS")
    if env_pass:
        return env_pass
    if KEYSTORE_ENV.is_file():
        for line in KEYSTORE_ENV.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("ISLAMIC_TV_KS_PASS="):
                return line.split("=", 1)[1].strip()
    raise RuntimeError("Set ANDROID_KEYSTORE_PASS or ISLAMIC_TV_KS_PASS for the release keystore.")


def signing_options(default_apk):
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--unsigned", action="store_true", help="Build an aligned APK without loading signing credentials.")
    parser.add_argument("--output", type=Path, help="Destination for --unsigned (default: dist/*-unsigned.apk).")
    group.add_argument("--allow-ephemeral-debug-key", action="store_true",
                        help="Allow a one-off debug signature if the production key is absent.")
    args = parser.parse_args()
    if args.unsigned:
        output = args.output or default_apk.with_name(default_apk.stem + "-unsigned.apk")
        if output.resolve() == default_apk.resolve():
            parser.error("Unsigned output must differ from the release APK.")
        return None, output
    if args.output:
        parser.error("--output requires --unsigned")
    if KEYSTORE.is_file():
        return (KEYSTORE, load_ks_pass()), default_apk
    if not args.allow_ephemeral_debug_key:
        parser.error("Production keystore missing. For local tests only, pass --allow-ephemeral-debug-key.")
    return (None, None), default_apk


def sign_apk(signer, aligned, signed, options):
    keystore, password = options
    with tempfile.TemporaryDirectory(dir=aligned.parent) as tmp:
        if keystore is None:
            print("WARNING: using an ephemeral Android debug key. Never distribute this APK.")
            keystore = Path(tmp) / "debug.keystore"
            password = secrets.token_urlsafe(32)
            alias = "androiddebugkey"
            run(["keytool", "-genkeypair", "-keystore", keystore, "-alias", alias,
                 "-keyalg", "RSA", "-keysize", "2048", "-validity", "365",
                 "-storepass:env", "BUILD_PASSWORD", "-keypass:env", "BUILD_PASSWORD",
                 "-dname", "CN=Android Debug"], env=dict(os.environ, BUILD_PASSWORD=password))
            key_pass = password
        else:
            alias = os.environ.get("ANDROID_KEY_ALIAS") or "islamictv"
            key_pass = os.environ.get("ANDROID_KEY_PASS") or password
        run([signer, "sign", "--ks", keystore, "--ks-key-alias", alias,
             "--ks-pass", "env:BUILD_PASSWORD", "--key-pass", "env:BUILD_KEY_PASSWORD",
             "--v4-signing-enabled", "false", "--out", signed, aligned],
            env=dict(os.environ, BUILD_PASSWORD=password, BUILD_KEY_PASSWORD=key_pass))


def pick_tool(bt: Path, name: str) -> Path:
    for suffix in (".exe", ".bat", ""):
        p = bt / (name + suffix)
        if p.exists():
            return p
    return bt / name


def latest_subdir(parent: Path) -> Path:
    # Prefer a stable SDK even when a newer release candidate is installed.
    versions = []
    for path in parent.iterdir():
        match = re.fullmatch(r"(?:android-)?(\d+(?:\.\d+)*)(?:[-. ]?(rc|preview)[-. ]?(\d*))?", path.name, re.I)
        if path.is_dir() and match:
            versions.append((not match[2], tuple(map(int, match[1].split("."))), int(match[3] or 0), path))
    if not versions:
        raise RuntimeError(f"No versioned SDK directories in {parent}")
    return max(versions)[-1]


def add_dex(apk, dex):
    # Avoid leaking the current build time into the unsigned archive.
    with zipfile.ZipFile(apk, "a") as archive:
        archive.writestr(zipfile.ZipInfo("classes.dex"), dex.read_bytes(), compress_type=zipfile.ZIP_DEFLATED)


def run(cmd, env=None):
    result = subprocess.run([str(x) for x in cmd], env=env, capture_output=True,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                            text=True, encoding="utf-8", errors="replace")
    if result.returncode:
        raise RuntimeError(f"{Path(cmd[0]).name} failed\n{result.stdout}{result.stderr}")
    return result


EXCLUDE = {"sw.js", "manifest.webmanifest", "appinfo.json", ".nojekyll", "README-STANDALONE.md",
           "get.html", "pwa-install.js",
           "heweny-library.js", "heweny-library.json",
           "mobile-pwa.css",
           "social-preview.png", "app-icon-512.png", "app-icon-192.png"}


def stage_assets(dest=None):
    # Source directly from app so an old dist/standalone cannot ship stale portraits or books.
    src = ROOT / "app"
    www = Path(dest) if dest is not None else (APP_DIR / "assets/www")
    catalogs = src / "assets/library/scholars"
    entries = json.loads((catalogs / "index.json").read_text(encoding="utf-8-sig"))["scholars"]
    keep = {"index.json", "huwayni.json"} | {e["id"] + ".json" for e in entries if e.get("bundled")}

    def ignore(directory, names):
        directory = Path(directory)
        if directory == catalogs:
            return {name for name in names if name.endswith(".json") and name not in keep}
        if directory == src / "assets":
            return {"adhan"}  # the phone has its own copies in offline/
        if directory == src / "assets/img":
            return {"get"}
        return EXCLUDE.intersection(names)

    if www.exists():
        shutil.rmtree(www)
    shutil.copytree(src, www, ignore=ignore)
    offline = APP_DIR / "offline"
    text = (offline / "uthmani.txt").read_bytes()
    if hashlib.sha256(text).hexdigest() != "ac0724796cbbda0f4801470fbbd11d0f3c5802067bae0493466d0128b0c667af":
        raise RuntimeError("Unexpected Tanzil Uthmani text")
    pages = json.loads((offline / "pages.json").read_text())
    if len(pages) != 605 or pages[0] != 0 or pages[-1] != 6236 or sorted(set(pages)) != pages:
        raise RuntimeError("Invalid Mushaf page boundaries")
    shutil.copytree(offline, www / "offline")
    for name in ("phone.js", "phone.css", "jsQR.js", "jsQR-LICENSE.txt", "pair.js", "studio-storage.js"):
        shutil.copyfile(APP_DIR / name, www / name)

    index = www / "index.html"
    html = index.read_text(encoding="utf-8")
    html = re.sub(r' *<link rel="manifest"[^>]*>', '', html)
    html = re.sub(r' *<link rel="stylesheet" href="css/mobile-pwa\.css">\r?\n?', '', html)
    html = re.sub(r' *<script defer src="js/pwa-install\.js"></script>\r?\n?', '', html)
    html = re.sub(r'data-app-version="[^"]+"', f'data-app-version="{VERSION}"', html)
    html = html.replace('<script defer src="js/mushaf-engine.js">',
                        '<link rel="stylesheet" href="phone.css">\n  <script defer src="phone.js"></script>\n  '
                        '<script defer src="js/mushaf-engine.js">')
    if (html.count('<script src="js/preboot.js"></script>') != 1
            or 'src="phone.js"' not in html or 'src="js/mobile-ux.js"' not in html):
        raise RuntimeError("Check the phone script loading order")
    index.write_text(html, encoding="utf-8")

    def patch(script, marker, replacement):
        path = www / "js" / script
        js = path.read_text(encoding="utf-8")
        if js.count(marker) != 1:
            raise RuntimeError(f"Check phone integration in {script}: {marker}")
        path.write_text(js.replace(marker, replacement), encoding="utf-8")

    patch("tv-bridge.js", "const base = 'http://' + hostname + ':8085';", "const base = '';")
    # Extend both the JS calculation and native alarm budget. Include current
    # policy separately so refreshes can retain eligible pending broadcasts.
    patch("app.js", "nativeAlarms() ? 15 : 3", "nativeAlarms() ? 31 : 3")
    patch("app.js", "p.timeMs <= now + 14 * 86400000", "p.timeMs <= now + 30 * 86400000")
    patch("app.js", ".slice(0, 75)", ".slice(0, 155)")
    patch("app.js", "scheduleNativeAdhans(JSON.stringify(items))",
          """scheduleNativeAdhans(JSON.stringify({
          items, enabled: S.adhan.enabled,
          duePrayers: Object.keys(S.adhan.prayers).reduce((map, key) => {
            map[key] = prayerMode(key, now) === 'audio';
            return map;
          }, {})
        }))""")
    patch("app.js", "const exact = android.canScheduleExactAlarms && android.canScheduleExactAlarms();",
          """const status = android.getAdhanStatus ? JSON.parse(android.getAdhanStatus()) : {};
      const exact = 'canScheduleExactAlarms' in status ? status.canScheduleExactAlarms : android.canScheduleExactAlarms && android.canScheduleExactAlarms();
      const horizon = status.lastScheduledMs ? new Date(status.lastScheduledMs).toLocaleDateString(S.lang) : '';""")
    patch("app.js", "permission = setRow(T('alarmPermission'), '',",
          """permission = setRow(T('alarmPermission'), (status.reliableDelivery === false || status.needsRefresh ? '⚠ ' : '') + horizon,""")
    patch("app.js", "setBtn('alarmNotify', '', T('notifications'))",
          "setBtn('alarmNotify', '', T('notifications') + (status.canPostNotifications ? ' ✓' : ' ⚠'))")
    # Keep the shared verse selection, tap targets, playback and bookmark logic.
    patch("app.js", "const ch = svg.children;", "const ch = window.renderPhonePage(pageEl, data);")
    patch("app.js", "pageEl.dataset.key = key;", "pageEl.dataset.key = key;\n    window.clearPhonePage(pageEl);")
    for name, number in (("makkah", 1), ("madinah", 2), ("egypt", 3), ("aqsa", 15), ("fajr", 20)):
        patch("app.js", f"https://www.islamcan.com/audio/adhan/azan{number}.mp3", f"offline/{name}.ogg")
    return www


def verify_assets(apk, www):
    with zipfile.ZipFile(apk) as z:
        if z.testzip():
            raise RuntimeError("Damaged APK")
        files = {name.removeprefix("assets/www/") for name in z.namelist() if name.startswith("assets/www/")}
        required = {
            "index.html", "phone.js", "phone.css", "studio-storage.js",
            "js/desktop-modes.js", "js/family-sync.js", "css/desktop-modes.css",
            "offline/pages.json", "offline/uthmani.txt",
            "js/local-quran.js", "js/qibla-screen.js", "js/scholar-libraries.js",
            "js/mobile-ux.js", "js/ota-check.js",
            "assets/library/scholars/index.json", "assets/library/scholars/huwayni.json",
        }
        catalog_dir = "assets/library/scholars/"
        advertised = json.loads(z.read("assets/www/" + catalog_dir + "index.json"))["scholars"]
        allowed = {"index.json", "huwayni.json"} | {e["id"] + ".json" for e in advertised if e.get("bundled")}
        packaged = {Path(name).name for name in files if name.startswith(catalog_dir) and name.endswith(".json")}
        if packaged != allowed:
            raise RuntimeError("Unexpected scholar catalog selection")
        books = json.loads(z.read("assets/www/assets/library/manifest.json"))["books"]
        if len(books) < 10:
            raise RuntimeError("Missing reading books")
        for book in books:
            if len(json.loads(z.read(f"assets/www/assets/library/{book['id']}.json"))) != book["count"]:
                raise RuntimeError("Incomplete reading book")
        for entry in z.infolist():
            if entry.filename.lower().endswith(".ogg") and entry.compress_type != zipfile.ZIP_STORED:
                raise RuntimeError(f"AssetManager.openFd requires uncompressed audio: {entry.filename}")
        required.update(f"offline/{name}.ogg" for name in ("makkah", "madinah", "egypt", "aqsa", "fajr"))
        portraits = {p.name for p in (ROOT / "app/assets/img/scholars").glob("*.webp")}
        required.update("assets/img/scholars/" + name for name in portraits)
        if len(portraits) < 8 or not required <= files:
            raise RuntimeError(f"Incomplete phone assets: {required - files}")
        if any(Path(name).name in EXCLUDE or name.startswith("assets/img/get/") for name in files):
            raise RuntimeError("Web-only assets included")
        index_html = z.read("assets/www/index.html").decode("utf-8")
        dm_css = index_html.find('href="css/desktop-modes.css"')
        mobile_css_matches = list(re.finditer(r'href="css/mobile-[^"]+\.css"', index_html))
        if dm_css < 0 or not mobile_css_matches or any(dm_css >= m.start() for m in mobile_css_matches):
            raise RuntimeError("desktop-modes.css must load before mobile-*.css in assets/www/index.html")
        scholars_js = index_html.find('src="js/scholar-libraries.js"')
        dm_js = index_html.find('src="js/desktop-modes.js"')
        mobile_js = index_html.find('src="js/mobile-ux.js"')
        if scholars_js < 0 or dm_js < 0 or mobile_js < 0 or not (scholars_js < dm_js < mobile_js):
            raise RuntimeError("desktop-modes.js must load after scholar-libraries.js and before mobile-ux.js")
        phone_js = index_html.find('src="phone.js"')
        mushaf_js = index_html.find('src="js/mushaf-engine.js"')
        if 'href="phone.css"' not in index_html or phone_js < 0 or mushaf_js < 0 or not (phone_js < mushaf_js):
            raise RuntimeError("phone.css and phone.js must load before js/mushaf-engine.js")
        for path in www.rglob("*"):
            if path.is_file() and z.read("assets/www/" + path.relative_to(www).as_posix()) != path.read_bytes():
                raise RuntimeError(f"Incorrect packaged asset: {path.name}")
        print(f"Verified {len(files)} phone assets including {len(portraits)} scholar portraits.")


def main():
    signing, output = signing_options(OUT_APK)
    sdk = detect_sdk()
    bt = latest_subdir(sdk / "build-tools")
    plat = sdk / "platforms" / "android-35"
    if not plat.exists():
        plat = latest_subdir(sdk / "platforms")
    android_jar = plat / "android.jar"
    aapt2 = pick_tool(bt, "aapt2")
    d8 = pick_tool(bt, "d8")
    zipalign = pick_tool(bt, "zipalign")
    apksigner = pick_tool(bt, "apksigner")
    javac = shutil.which("javac")
    if not javac:
        raise RuntimeError("JDK `javac` not found in PATH. Install JDK 11+ and add it to PATH.")
    if BUILD_DIR.exists():
        shutil.rmtree(BUILD_DIR)
    resources = BUILD_DIR / "res"
    shutil.copytree(APP_DIR / "res", resources)
    (BUILD_DIR / "gen").mkdir(parents=True)
    (BUILD_DIR / "classes").mkdir(parents=True)
    (BUILD_DIR / "dex").mkdir(parents=True)
    DIST_DIR.mkdir(parents=True, exist_ok=True)

    # Avoid packaging a 512px icon for an Android launcher slot of 192px.
    icon_src = ROOT / "server" / "mobile-assets" / "app-icon-512.png"
    if icon_src.exists():
        from PIL import Image
        with Image.open(icon_src) as icon:
            for density, size in (("xhdpi", 96), ("xxhdpi", 144), ("xxxhdpi", 192)):
                icon.resize((size, size), Image.Resampling.LANCZOS).save(
                    resources / f"mipmap-{density}" / "ic_launcher.png")

    www = stage_assets()

    # 1. Compile Android resources with aapt2
    res_flat = BUILD_DIR / "res.zip"
    run([aapt2, "compile", "--dir", resources, "-o", res_flat])

    # 2. Link resources & generate R.java
    unaligned_apk = BUILD_DIR / "app-unaligned.apk"
    run([
        aapt2, "link",
        "-I", android_jar,
        "--manifest", APP_DIR / "AndroidManifest.xml",
        "--replace-version", "--version-code", VERSION_CODE, "--version-name", VERSION,
        "-A", www.parent, "-0", "ogg",
        "--java", BUILD_DIR / "gen",
        "-o", unaligned_apk,
        res_flat,
    ])

    # 3. Compile Java sources (target Java 11 bytecode for Android D8)
    java_files = list((APP_DIR / "src").rglob("*.java")) + list((BUILD_DIR / "gen").rglob("*.java"))
    run([
        javac, "--release", "11", "-encoding", "UTF-8",
        "-classpath", android_jar,
        "-d", BUILD_DIR / "classes",
        *sorted(java_files),
    ])

    # 4. Dex classes with d8
    class_files = list((BUILD_DIR / "classes").rglob("*.class"))
    run([
        d8,
        "--min-api", "26",
        "--lib", android_jar,
        "--output", BUILD_DIR / "dex",
        *sorted(class_files),
    ])

    # 5. Add classes.dex into the APK archive
    add_dex(unaligned_apk, BUILD_DIR / "dex" / "classes.dex")

    # 6. Align APK
    aligned_apk = BUILD_DIR / "app-aligned.apk"
    run([zipalign, "-f", "-p", "4", unaligned_apk, aligned_apk])

    artifact = aligned_apk
    if signing is not None:
        artifact = BUILD_DIR / OUT_APK.name
        sign_apk(apksigner, aligned_apk, artifact, signing)
        run([apksigner, "verify", "--verbose", artifact])
        # Android 8+ prefers v2, so exercise JAR verification against API 23 as well.
        signatures = run([apksigner, "verify", "--min-sdk-version", "23", "--verbose", artifact]).stdout
        for version in (1, 2, 3):
            if not re.search(rf"Verified using v{version} scheme .*: true", signatures):
                raise RuntimeError(f"Missing APK signature v{version}")
        print("Verified v1, v2 and v3 signatures.")
    verify_assets(artifact, www)
    run([zipalign, "-c", "4", artifact])
    if artifact.stat().st_size >= 10 * 1024 * 1024:
        raise RuntimeError("Remote APK exceeds the OTA download limit")
    badging = run([aapt2, "dump", "badging", artifact]).stdout
    if not re.search(r"(?:minSdkVersion|sdkVersion):'26'", badging) or "application-label:'Islamic TV OS'" not in badging:
        raise RuntimeError("Check phone SDK and launcher label")
    for field in ("targetSdkVersion:'35'", "name='com.islamic.tv.remote'", f"versionCode='{VERSION_CODE}'", f"versionName='{VERSION}'"):
        if field not in badging:
            raise RuntimeError(f"Missing APK metadata: {field}")
    output.parent.mkdir(parents=True, exist_ok=True)
    if signing is None:
        shutil.move(artifact, output)
    else:
        artifact.replace(output)
        OUT_APK.with_suffix(".apk.idsig").unlink(missing_ok=True)
    print(f"Built {'signed' if signing else 'unsigned'} {output} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
