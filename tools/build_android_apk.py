#!/usr/bin/env python3
"""
Compile, package, align, and sign the Native Android Remote APK
(`dist/Islamic-TV-Remote.apk`) using the installed Android SDK & JDK 21.

Produces a tiny (~300 KB), zero-bloat native Android app with:
  - Automatic home Wi-Fi TV discovery
  - Instant Layer-1 UI OTA (always loads latest luxury UI from TV companion)
  - Layer-2 Native APK Self-Updater OTA (/api/mobile/version + /api/mobile/apk)
  - Native Android GPS bridge -> TV exact prayer coordinates
  - Native Haptic feedback + Hardware Volume keys -> TV Volume

Usage:
    python tools/build_android_apk.py
"""
import argparse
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
VERSION = "1.4.6"
VERSION_CODE = 11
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


def signing_options():
    parser = argparse.ArgumentParser()
    parser.add_argument("--allow-ephemeral-debug-key", action="store_true",
                        help="Allow a one-off debug signature if the production key is absent.")
    args = parser.parse_args()
    if KEYSTORE.is_file():
        return KEYSTORE, load_ks_pass()
    if not args.allow_ephemeral_debug_key:
        parser.error("Production keystore missing. For local tests only, pass --allow-ephemeral-debug-key.")
    return None, None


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
    items = sorted([p for p in parent.iterdir() if p.is_dir()])
    if not items:
        raise RuntimeError(f"Nothing installed in {parent}")
    return items[-1]


def run(cmd, env=None):
    result = subprocess.run([str(x) for x in cmd], env=env, capture_output=True,
                            text=True, encoding="utf-8", errors="replace")
    if result.returncode:
        raise RuntimeError(f"{Path(cmd[0]).name} failed\n{result.stdout}{result.stderr}")
    return result


def main():
    signing = signing_options()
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

    # Copy Codex-generated flagship app icon into mipmap folders
    icon_src = ROOT / "server" / "mobile-assets" / "app-icon-512.png"
    icon_192 = ROOT / "server" / "mobile-assets" / "app-icon-192.png"
    for folder, src in [("mipmap-xxxhdpi", icon_src), ("mipmap-xxhdpi", icon_192), ("mipmap-xhdpi", icon_192)]:
        dst_dir = resources / folder
        dst_dir.mkdir(parents=True, exist_ok=True)
        if src.exists():
            shutil.copy2(src, dst_dir / "ic_launcher.png")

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
        *java_files,
    ])

    # 4. Dex classes with d8
    class_files = list((BUILD_DIR / "classes").rglob("*.class"))
    run([
        d8,
        "--min-api", "26",
        "--lib", android_jar,
        "--output", BUILD_DIR / "dex",
        *class_files,
    ])

    # 5. Add classes.dex into the APK archive
    import zipfile
    with zipfile.ZipFile(unaligned_apk, "a", zipfile.ZIP_DEFLATED) as zf:
        zf.write(BUILD_DIR / "dex" / "classes.dex", "classes.dex")

    # 6. Align APK
    aligned_apk = BUILD_DIR / "app-aligned.apk"
    run([zipalign, "-f", "-p", "4", unaligned_apk, aligned_apk])

    # Publish only after checking the signed artifact, including the version override.
    signed = BUILD_DIR / OUT_APK.name
    sign_apk(apksigner, aligned_apk, signed, signing)
    run([apksigner, "verify", "--verbose", signed])
    run([zipalign, "-c", "4", signed])
    if signed.stat().st_size > 10 * 1024 * 1024:
        raise RuntimeError("Remote APK exceeds the OTA download limit")
    badging = run([aapt2, "dump", "badging", signed]).stdout.splitlines()[0]
    for field in ("name='com.islamic.tv.remote'", f"versionCode='{VERSION_CODE}'", f"versionName='{VERSION}'"):
        if field not in badging:
            raise RuntimeError(f"Missing APK metadata: {field}")
    signed.replace(OUT_APK)
    size_kb = OUT_APK.stat().st_size / 1024
    print(f"\nSUCCESS: Built & signed Native Android APK -> {OUT_APK} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
