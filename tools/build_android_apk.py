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
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
APP_DIR = ROOT / "android-app"
BUILD_DIR = APP_DIR / "build"
DIST_DIR = ROOT / "dist"
OUT_APK = DIST_DIR / "Islamic-TV-Remote.apk"
KEYSTORE = APP_DIR / "release.keystore"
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
    env_pass = os.environ.get("ISLAMIC_TV_KS_PASS")
    if env_pass:
        return env_pass
    if KEYSTORE_ENV.is_file():
        for line in KEYSTORE_ENV.read_text(encoding="utf-8").splitlines():
            if line.strip().startswith("ISLAMIC_TV_KS_PASS="):
                return line.split("=", 1)[1].strip()
    return "islamic-tv-local-build"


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


def run(cmd):
    args = [str(x) for x in cmd]
    secrets = set()
    display = []
    for i, arg in enumerate(args):
        if i and args[i - 1].lower() in {"-storepass", "-keypass", "--ks-pass", "--key-pass"}:
            secrets.add(arg.removeprefix("pass:"))
            display.append("***")
        elif arg.startswith("pass:"):
            secrets.add(arg[5:])
            display.append("pass:***")
        else:
            display.append(arg)
    print(">>", " ".join(display))
    r = subprocess.run(args, capture_output=True, text=True)
    if r.returncode != 0:
        for secret in secrets:
            if secret:
                r.stdout = r.stdout.replace(secret, "***")
                r.stderr = r.stderr.replace(secret, "***")
        print(r.stdout)
        print(r.stderr, file=sys.stderr)
        raise SystemExit(r.returncode)
    return r


def main():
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
    keytool = shutil.which("keytool") or str(Path(javac).with_name("keytool.exe" if os.name == "nt" else "keytool"))
    ks_pass = load_ks_pass()

    if BUILD_DIR.exists():
        shutil.rmtree(BUILD_DIR)
    (BUILD_DIR / "compiled_res").mkdir(parents=True)
    (BUILD_DIR / "gen").mkdir(parents=True)
    (BUILD_DIR / "classes").mkdir(parents=True)
    (BUILD_DIR / "dex").mkdir(parents=True)
    DIST_DIR.mkdir(parents=True, exist_ok=True)

    # Copy Codex-generated flagship app icon into mipmap folders
    icon_src = ROOT / "server" / "mobile-assets" / "app-icon-512.png"
    icon_192 = ROOT / "server" / "mobile-assets" / "app-icon-192.png"
    for folder, src in [("mipmap-xxxhdpi", icon_src), ("mipmap-xxhdpi", icon_192), ("mipmap-xhdpi", icon_192)]:
        dst_dir = APP_DIR / "res" / folder
        dst_dir.mkdir(parents=True, exist_ok=True)
        if src.exists():
            shutil.copy2(src, dst_dir / "ic_launcher.png")

    # 1. Compile Android resources with aapt2
    res_flat = BUILD_DIR / "res.zip"
    run([aapt2, "compile", "--dir", APP_DIR / "res", "-o", res_flat])

    # 2. Link resources & generate R.java
    unaligned_apk = BUILD_DIR / "app-unaligned.apk"
    run([
        aapt2, "link",
        "-I", android_jar,
        "--manifest", APP_DIR / "AndroidManifest.xml",
        "--java", BUILD_DIR / "gen",
        "-o", unaligned_apk,
        res_flat,
    ])

    # 3. Compile Java sources (target Java 11 bytecode for Android D8)
    java_files = list((APP_DIR / "src").rglob("*.java")) + list((BUILD_DIR / "gen").rglob("*.java"))
    run([
        javac, "--release", "11",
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

    # 7. Ensure persistent signing keystore exists (so future OTA APKs upgrade cleanly!)
    if not KEYSTORE.exists():
        run([
            keytool, "-genkeypair", "-v",
            "-keystore", KEYSTORE,
            "-alias", "islamictv",
            "-keyalg", "RSA", "-keysize", "2048", "-validity", "10000",
            "-storepass", ks_pass, "-keypass", ks_pass,
            "-dname", "CN=Islamic TV Remote, OU=OpenSource, O=IslamicTVOS",
        ])

    # 8. Sign with apksigner (v1 + v2 + v3 APK signature scheme!)
    run([
        apksigner, "sign",
        "--ks", KEYSTORE,
        "--ks-key-alias", "islamictv",
        "--ks-pass", f"pass:{ks_pass}",
        "--key-pass", f"pass:{ks_pass}",
        "--out", OUT_APK,
        aligned_apk,
    ])
    run([apksigner, "verify", "--verbose", OUT_APK])
    size_kb = OUT_APK.stat().st_size / 1024
    print(f"\nSUCCESS: Built & signed Native Android APK -> {OUT_APK} ({size_kb:.1f} KB)")


if __name__ == "__main__":
    main()
