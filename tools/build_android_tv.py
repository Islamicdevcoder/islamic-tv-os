#!/usr/bin/env python3
"""Package the existing dist/standalone tree as an offline Android TV APK."""

import os
from pathlib import Path
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import zipfile

from PIL import Image, ImageDraw, ImageFont

# Use the Remote's exact SDK selection and local signing configuration.
sys.dont_write_bytecode = True
import build_android_apk as remote

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "android-tv-app"
BUILD = APP / "build"
DIST = ROOT / "dist"
APK = DIST / "Islamic-TV-AndroidTV.apk"
EXCLUDE = {"sw.js", "manifest.webmanifest", "appinfo.json", ".nojekyll", "README-STANDALONE.md",
           "ota-check.js"}
VERSION = "5.2.0"
PACKAGE = "com.islamic.tv.sanctuary"


def run(*args, env=None):
    result = subprocess.run([str(arg) for arg in args], env=env, capture_output=True,
                            encoding="utf-8", errors="replace")
    if result.returncode:
        raise RuntimeError(f"{Path(args[0]).name} failed\n{result.stdout}{result.stderr}")
    return result.stdout


def artwork():
    icon = Image.open(ROOT / "server/mobile-assets/app-icon-512.png").convert("RGBA")
    res = APP / "res"
    for density, size in zip(("mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"), (48, 72, 96, 144, 192)):
        folder = res / f"mipmap-{density}"
        folder.mkdir(exist_ok=True)
        icon.resize((size, size), Image.Resampling.LANCZOS).save(folder / "ic_launcher.png")

    # Draw at 4x for smooth edges on the thin gold rules and letterforms.
    scale = 4
    w, h = 320 * scale, 180 * scale
    banner = Image.new("RGB", (w, h))
    draw = ImageDraw.Draw(banner)
    for y in range(h):
        t = y / (h - 1)
        draw.line((0, y, w, y), fill=(7, round(81 - 57*t), round(83 - 45*t)))
    # Feather the icon's original geometric tile pattern into the surrounding teal.
    art = icon.crop((30, 76, 482, 432)).resize((138*scale, 109*scale), Image.Resampling.LANCZOS)
    mask = Image.new("L", art.size)
    for i in range(15*scale):
        ImageDraw.Draw(mask).rounded_rectangle(
            (i, i, art.width-i-1, art.height-i-1), radius=24*scale-i, fill=int(255*i/(15*scale-1)))
    banner.paste(art, (91*scale, 6*scale), mask)
    fonts = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    face = next((p for p in (fonts / "georgiab.ttf", fonts / "cambriab.ttf",
                             Path("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"),
                             Path("/System/Library/Fonts/Supplemental/Georgia Bold.ttf"))
                 if p.is_file()), None)
    font = ImageFont.truetype(str(face), 28*scale) if face else ImageFont.load_default(size=28*scale)
    gold = "#F9DA97"
    draw.text((160*scale, 131*scale), "Islamic TV OS", font=font, fill=gold, anchor="mm")
    for x, end in ((87, 151), (169, 233)):
        draw.line((x*scale, 158*scale, end*scale, 158*scale), fill="#CFAD69", width=3)
    draw.polygon([(x*scale, y*scale) for x, y in ((156, 158), (160, 154), (164, 158), (160, 162))], fill=gold)
    folder = res / "drawable-xhdpi"
    folder.mkdir(exist_ok=True)
    banner.resize((320, 180), Image.Resampling.LANCZOS).save(folder / "tv_banner.png")


def stage_assets():
    src = DIST / "standalone"
    if not (src / "assets/library/bukhari.json").is_file():
        raise RuntimeError("Build dist/standalone with tools/build_standalone.py first.")
    www = BUILD / "assets/www"
    shutil.copytree(src, www, ignore=shutil.ignore_patterns(*EXCLUDE))
    # Only adapt the staged copy. Skip the PWA worker, PC hub and portrait gestures.
    index = www / "index.html"
    html = index.read_text(encoding="utf-8")
    html = re.sub(r' *<link rel="manifest"[^>]*>', '', html)
    html = re.sub(r' *<script defer src="js/(?:desktop-modes|mobile-ux|pwa-install|ota-check)\.js"></script>', '', html)
    html = re.sub(r'(<meta property="og:title" content="Islamic TV OS v)[\d.]+', rf'\g<1>{VERSION}', html)
    html = html.replace("</head>", '  <script defer src="js/tv-input.js"></script>\n</head>')
    index.write_text(html, encoding="utf-8")
    shutil.copyfile(APP / "tv-input.js", www / "js/tv-input.js")

    # A standalone TV has no companion on :8085. Keep companion probes local
    # and let the existing Adhan and thumbnail code use its standalone URLs.
    bridge = www / "js/tv-bridge.js"
    js = bridge.read_text(encoding="utf-8")
    base = "const base = 'http://' + hostname + ':8085';"
    if base not in js:
        raise RuntimeError("Check the standalone companion URL before packaging.")
    bridge.write_text(js.replace(base, "const base = '';"), encoding="utf-8")


def sign(signer, aligned, signed):
    # Keep secrets off the command line, out of subprocess logs and out of the APK.
    def sign_with(keystore, password):
        run(signer, "sign", "--ks", keystore, "--ks-key-alias", "islamictv",
            "--ks-pass", "env:TV_BUILD_PASSWORD", "--key-pass", "env:TV_BUILD_PASSWORD",
            "--v4-signing-enabled", "false", "--out", signed, aligned,
            env=dict(os.environ, TV_BUILD_PASSWORD=password))

    if remote.KEYSTORE.is_file():
        print("Using the Remote release keystore.")
        sign_with(remote.KEYSTORE, remote.load_ks_pass())
        return

    print("WARNING: No release keystore. This is a temporary debug signature.")
    with tempfile.TemporaryDirectory(dir=BUILD) as temp:
        keystore = Path(temp) / "temporary.keystore"
        password = secrets.token_urlsafe(32)
        run("keytool", "-genkeypair", "-keystore", keystore, "-alias", "islamictv",
            "-keyalg", "RSA", "-keysize", "2048", "-validity", "365",
            "-storepass:env", "TV_BUILD_PASSWORD", "-keypass:env", "TV_BUILD_PASSWORD",
            "-dname", "CN=Android Debug", env=dict(os.environ, TV_BUILD_PASSWORD=password))
        sign_with(keystore, password)


def verify(apk, aapt2, signer, align):
    signatures = run(signer, "verify", "--verbose", apk)
    print(signatures.strip())
    for version in (1, 2, 3):
        if not re.search(rf"Verified using v{version} scheme .*: true", signatures):
            raise RuntimeError(f"Missing APK signature v{version}")
    if apk.stat().st_size > 15 * 1024 * 1024:
        raise RuntimeError("APK exceeds the Android TV OTA download limit")
    run(align, "-c", "4", apk)
    badging = run(aapt2, "dump", "badging", apk)
    print(badging.strip())
    required = [f"name='{PACKAGE}'", "versionCode='1'", f"versionName='{VERSION}'",
                "targetSdkVersion:'34'", f"launchable-activity: name='{PACKAGE}.MainActivity'",
                f"leanback-launchable-activity: name='{PACKAGE}.MainActivity'",
                "uses-feature-not-required: name='android.software.leanback'",
                "uses-feature-not-required: name='android.hardware.touchscreen'"]
    if not re.search(r"leanback-launchable-activity: .*banner='[^']*/tv_banner\.png'", badging):
        raise RuntimeError("Missing Leanback TV banner")
    if not re.search(r"(?:minSdkVersion|sdkVersion):'21'", badging):
        raise RuntimeError("Incorrect minimum Android SDK")
    for marker in required:
        if marker not in badging:
            raise RuntimeError(f"Missing badging: {marker}")
    permissions = set(re.findall(r"uses-permission: name='([^']+)'", badging))
    if permissions != {"android.permission.INTERNET", "android.permission.ACCESS_NETWORK_STATE",
                       "android.permission.REQUEST_INSTALL_PACKAGES"}:
        raise RuntimeError("Unexpected Android permissions")
    tree = run(aapt2, "dump", "xmltree", "--file", "AndroidManifest.xml", apk)
    if f"{PACKAGE}.ota" not in tree or "ApkFileProvider" not in tree:
        raise RuntimeError("Missing OTA provider")
    if "android.intent.category.LEANBACK_LAUNCHER" not in tree or "android:banner" not in tree:
        raise RuntimeError("Missing Leanback launcher or banner")
    with zipfile.ZipFile(apk) as z:
        if z.testzip() or not any(name.endswith("/tv_banner.png") for name in z.namelist()):
            raise RuntimeError("Damaged APK or missing TV banner")
        for name in ("classes.dex", "assets/www/index.html", "assets/www/js/tv-input.js",
                     "assets/www/assets/library/bukhari.json"):
            print(f"Verified {name} ({z.getinfo(name).file_size:,} bytes)")
            if not z.getinfo(name).file_size:
                raise RuntimeError(f"Empty {name}")
        for path in (BUILD / "assets").rglob("*"):
            if path.is_file() and z.read(path.relative_to(BUILD).as_posix()) != path.read_bytes():
                raise RuntimeError(f"Packaged asset differs: {path.name}")
        if any(Path(name).name in EXCLUDE for name in z.namelist()):
            raise RuntimeError("PWA or webOS metadata included in APK")
    print("Verified Leanback launcher, tv_banner, alignment and all staged assets.")


def main():
    sdk = remote.detect_sdk()
    bt = remote.latest_subdir(sdk / "build-tools")
    platform = sdk / "platforms/android-35"
    if not platform.exists():
        platform = remote.latest_subdir(sdk / "platforms")
    jar = platform / "android.jar"
    aapt2, d8, align, signer = (remote.pick_tool(bt, name) for name in ("aapt2", "d8", "zipalign", "apksigner"))
    print(f"Building TV APK with {bt.name} and {platform.name}")
    for name in ("assets", "gen", "classes", "dex"):
        folder = BUILD / name
        if folder.exists():
            shutil.rmtree(folder)
        folder.mkdir(parents=True)
    artwork()
    stage_assets()
    resources = BUILD / "res.zip"
    unsigned = BUILD / "unsigned.apk"
    aligned = BUILD / "aligned.apk"
    signed = BUILD / APK.name
    run(aapt2, "compile", "--dir", APP / "res", "-o", resources)
    run(aapt2, "link", "-I", jar, "--manifest", APP / "AndroidManifest.xml",
        "-A", BUILD / "assets", "--java", BUILD / "gen", "-o", unsigned, resources)
    sources = [p for folder in (APP / "src", BUILD / "gen") for p in folder.rglob("*.java")]
    run("javac", "--release", "11", "-encoding", "UTF-8", "-classpath", jar,
        "-d", BUILD / "classes", *sources)
    run(d8, "--min-api", "21", "--lib", jar, "--output", BUILD / "dex",
        *(BUILD / "classes").rglob("*.class"))
    with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED) as z:
        z.write(BUILD / "dex/classes.dex", "classes.dex")
    run(align, "-f", "-p", "4", unsigned, aligned)
    sign(signer, aligned, signed)
    verify(signed, aapt2, signer, align)
    signed.replace(APK)
    print(f"Built dist/{APK.name} ({APK.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
