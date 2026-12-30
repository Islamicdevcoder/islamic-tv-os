#!/usr/bin/env python3
"""Package the app tree as an offline Android TV APK."""

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import zipfile

from PIL import Image, ImageDraw, ImageFont

# Use the Remote's exact SDK selection and local signing configuration.
sys.dont_write_bytecode = True
for _stream in (sys.stdout, sys.stderr):
    if hasattr(_stream, "reconfigure"):
        _stream.reconfigure(encoding="utf-8", errors="replace")
import build_android_apk as remote
from build_standalone import offline_exclusions

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "android-tv-app"
BUILD = APP / "build"
DIST = ROOT / "dist"
APK = DIST / "Islamic-TV-AndroidTV.apk"
EXCLUDE = {"sw.js", "manifest.webmanifest", "appinfo.json", ".nojekyll", "README-STANDALONE.md",
           "ota-check.js", "get.html",
           "desktop-modes.js", "mobile-ux.js", "pwa-install.js",
           "heweny-library.js", "heweny-library.json",
           "social-preview.png", "app-icon-512.png", "app-icon-192.png"}
VERSION = "6.7.2"
PACKAGE = "com.islamic.tv.sanctuary"

# MainActivity also reads this asset for onPageStarted. Keep both entry points
# identical and synchronous so even preboot.js sees the real platform.
TV_BOOTSTRAP = """\
window.__ISLAMIC_TV_PLATFORM__ = 'android-tv';
window.__ISLAMIC_TV_CAPABILITIES__ = Object.freeze({
  isAndroidTv: true, isRootedLg: false, hasCompanion: false, hasLgApps: false,
  hasSatellite: false, hasColorKeys: false, hasScreenOffShortcut: true
});
window.__ISLAMIC_TV_SHORTCUTS__ = Object.freeze({
  nightDim: 'Menu', screenOff: 'Hold Menu', screenOffAlt: 'Info'
});
"""

# The shared bridge normally gets its catalogue from the LG companion.
# Android has a separate launcher API and no inputs or satellite tuner.
TV_CATALOGUE = """
(function (bridge) {
  bridge.getCatalogue = async function () {
    var apps = [];
    try { apps = window.AndroidTV.listInstalledApps(); } catch (_) {}
    return { apps: Array.isArray(apps) ? apps : [], inputs: [] };
  };
  bridge.getChannels = async function () { return []; };
  bridge.findSatelliteChannel = async function () { return null; };
  bridge.openApp = async function (id) {
    try {
      if (!window.AndroidTV.launchApp(id)) return false;
    } catch (_) { return false; }
    try { if (window.AudioEngine) window.AudioEngine.stop(); } catch (_) {}
    return true;
  };
})(window.TvBridge);
"""


def version_code(version):
    if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]?)){2}", version):
        raise ValueError("Expected major.minor.patch with minor and patch below 100")
    major, minor, patch = map(int, version.split("."))
    code = major * 10000 + minor * 100 + patch
    if not 1 <= code <= 2100000000:
        raise ValueError("versionCode outside Android's supported range")
    return code


VERSION_CODE = version_code(VERSION)


def run(*args, env=None):
    result = subprocess.run([str(arg) for arg in args], env=env, capture_output=True,
                            creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0),
                            encoding="utf-8", errors="replace")
    if result.returncode:
        raise RuntimeError(f"{Path(args[0]).name} failed\n{result.stdout}{result.stderr}")
    return result.stdout


def render_tv_banner(icon):
    """Render the 320x180 Leanback launcher banner in Royal Navy (#08111F / #0F1C31 / #D4AF37)."""
    # Draw at 4x for smooth edges on the thin gold rules and letterforms.
    scale = 4
    w, h = 320 * scale, 180 * scale
    banner = Image.new("RGB", (w, h))
    draw = ImageDraw.Draw(banner)
    # Royal Navy vertical gradient: #13223A (19, 34, 58) -> #08111F (8, 17, 31)
    for y in range(h):
        t = y / (h - 1)
        draw.line((0, y, w, y), fill=(
            round(19 - 11 * t),
            round(34 - 17 * t),
            round(58 - 27 * t),
        ))
    # Feather the icon's original geometric tile pattern into Royal Navy.
    art = icon.crop((30, 76, 482, 432)).resize((138 * scale, 109 * scale), Image.Resampling.LANCZOS)
    mask = Image.new("L", art.size)
    for i in range(15 * scale):
        ImageDraw.Draw(mask).rounded_rectangle(
            (i, i, art.width - i - 1, art.height - i - 1), radius=24 * scale - i, fill=int(255 * i / (15 * scale - 1)))
    banner.paste(art, (91 * scale, 6 * scale), mask)
    fonts = Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts"
    face = next((p for p in (fonts / "georgiab.ttf", fonts / "cambriab.ttf",
                             Path("/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf"),
                             Path("/System/Library/Fonts/Supplemental/Georgia Bold.ttf"))
                 if p.is_file()), None)
    font = ImageFont.truetype(str(face), 28 * scale) if face else ImageFont.load_default(size=28 * scale)
    gold = "#F0DC9C"
    draw.text((160 * scale, 131 * scale), "Islamic TV OS", font=font, fill=gold, anchor="mm")
    for x, end in ((87, 151), (169, 233)):
        draw.line((x * scale, 158 * scale, end * scale, 158 * scale), fill="#D4AF37", width=3)
    draw.polygon([(x * scale, y * scale) for x, y in ((156, 158), (160, 154), (164, 158), (160, 162))], fill=gold)
    return banner.resize((320, 180), Image.Resampling.LANCZOS)


def artwork():
    icon = Image.open(ROOT / "server/mobile-assets/app-icon-512.png").convert("RGBA")
    res = BUILD / "res"
    shutil.copytree(APP / "res", res, dirs_exist_ok=True)
    for density, size in zip(("mdpi", "hdpi", "xhdpi", "xxhdpi", "xxxhdpi"), (48, 72, 96, 144, 192)):
        folder = res / f"mipmap-{density}"
        folder.mkdir(exist_ok=True)
        icon.resize((size, size), Image.Resampling.LANCZOS).save(folder / "ic_launcher.png")

    folder = res / "drawable-xhdpi"
    folder.mkdir(exist_ok=True)
    render_tv_banner(icon).save(folder / "tv_banner.png")


def stage_assets():
    # Source directly from app so a stale dist/standalone cannot ship outdated assets.
    src = ROOT / "app"
    if not (src / "assets/library/bukhari.json").is_file():
        raise RuntimeError("Missing app/assets/library/bukhari.json.")
    www = BUILD / "assets/www"
    def ignore(directory, names):
        return EXCLUDE.intersection(names) | offline_exclusions(directory, names)

    shutil.copytree(src, www, ignore=ignore)
    # Only adapt the staged copy. Skip the PWA worker, PC hub and portrait gestures.
    index = www / "index.html"
    html = index.read_text(encoding="utf-8")
    html = re.sub(r' *<link rel="manifest"[^>]*>', '', html)
    html = re.sub(r' *<script defer src="js/(?:desktop-modes|mobile-ux|pwa-install|ota-check)\.js"></script>\r?\n?', '', html)
    html = re.sub(r'data-app-version="[^"]+"', f'data-app-version="{VERSION}"', html)
    html = re.sub(r'(<meta property="og:title" content="Islamic TV OS v)[\d.]+', rf'\g<1>{VERSION}', html)
    boot = '<script src="js/android-tv.js"></script>'
    first_script = html.find('<script')
    if first_script < 0 or first_script >= html.find('src="js/app.js"'):
        raise RuntimeError("Android TV bootstrap must precede the launcher.")
    html = html[:first_script] + boot + '\n  ' + html[first_script:]
    (www / "js/android-tv.js").write_text(TV_BOOTSTRAP, encoding="utf-8")
    # Older launchers unconditionally prepend LG Home even for a real Android
    # catalogue. Apply this compatibility fix only to that exact staged layout.
    launcher = www / "js/app.js"
    source = launcher.read_text(encoding="utf-8")
    legacy = r"CH\.tiles = \[\{ kind: 'lg', [^\n]+?\}\]\.concat\(apps, inputs\);"
    if re.search(legacy, source):
        tiles = """CH.tiles = apps;
    $('#apps-row').previousElementSibling.hidden = !apps.length;
    $('#apps-row').hidden = !apps.length;"""
        launcher.write_text(re.sub(legacy, tiles, source), encoding="utf-8")
        html = html.replace("</head>", """  <style>
    #ch-scroll [hidden], #ch-scroll #apps-row ~ *,
    #room-channels [data-i18n="roomChannelsSub"],
    #room-channels [data-i18n="secFavChannelsSub"] { display: none !important; }
  </style>
</head>""")
        html = re.sub(r'<span data-i18n="secApps">.*?</small>', 'Android TV', html)
    if '__ISLAMIC_TV_SHORTCUTS__' not in source:
        html = re.sub(r'<small data-i18n="ndAppsHint">.*?</small>',
                      '<small><span data-i18n="nightDim">Night Dim</span> (Menu) · '
                      '<span data-i18n="blackAudioOnly">Audio only</span> (Hold Menu / Info)</small>', html)
    html = html.replace("</head>", '  <script defer src="js/tv-input.js"></script>\n</head>')
    if 'src="js/tv-input.js"' not in html:
        raise RuntimeError("Failed to inject js/tv-input.js into index.html")
    index.write_text(html, encoding="utf-8")
    shutil.copyfile(APP / "tv-input.js", www / "js/tv-input.js")

    # A standalone TV has no companion on :8085. Keep companion probes local
    # and let the existing Adhan and thumbnail code use its standalone URLs.
    bridge = www / "js/tv-bridge.js"
    js = bridge.read_text(encoding="utf-8")
    base = "const base = 'http://' + hostname + ':8085';"
    if base not in js:
        raise RuntimeError("Check the standalone companion URL before packaging.")
    bridge.write_text(js.replace(base, "const base = '';") + TV_CATALOGUE, encoding="utf-8")


def verify(apk, aapt2, signer, align):
    if signer is not None:
        signatures = run(signer, "verify", "--verbose", apk)
        print(signatures.strip())
        for version in (1, 2, 3):
            if not re.search(rf"Verified using v{version} scheme .*: true", signatures):
                raise RuntimeError(f"Missing APK signature v{version}")
    if apk.stat().st_size >= 15 * 1024 * 1024:
        raise RuntimeError("APK exceeds the Android TV OTA download limit")
    run(align, "-c", "4", apk)
    badging = run(aapt2, "dump", "badging", apk)
    print(badging.strip())
    required = [f"name='{PACKAGE}'", f"versionCode='{VERSION_CODE}'", f"versionName='{VERSION}'",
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
        for name in ("classes.dex", "assets/www/index.html", "assets/www/js/android-tv.js",
                     "assets/www/js/tv-input.js", "assets/www/js/family-sync.js",
                     "assets/www/assets/library/bukhari.json"):
            print(f"Verified {name} ({z.getinfo(name).file_size:,} bytes)")
            if not z.getinfo(name).file_size:
                raise RuntimeError(f"Empty {name}")
        for path in (BUILD / "assets").rglob("*"):
            if path.is_file() and z.read(path.relative_to(BUILD).as_posix()) != path.read_bytes():
                raise RuntimeError(f"Packaged asset differs: {path.name}")
        if any(Path(name).name in EXCLUDE for name in z.namelist()):
            raise RuntimeError("PWA or webOS metadata included in APK")
        if any(name.startswith("assets/www/assets/img/get/") for name in z.namelist()):
            raise RuntimeError("Download-page artwork included in APK")
        index = json.loads(z.read("assets/www/assets/library/scholars/index.json"))
        for scholar in index["scholars"]:
            portrait = f"assets/img/scholars/{scholar['id']}.webp"
            if not z.getinfo("assets/www/" + portrait).file_size:
                raise RuntimeError(f"Empty portrait: {portrait}")
    print("Verified Leanback launcher, tv_banner, alignment and all staged assets.")


def main():
    signing, output = remote.signing_options(APK)
    sdk = remote.detect_sdk()
    bt = remote.latest_subdir(sdk / "build-tools")
    platform = sdk / "platforms/android-35"
    if not platform.exists():
        platform = remote.latest_subdir(sdk / "platforms")
    jar = platform / "android.jar"
    aapt2, d8, align, signer = (remote.pick_tool(bt, name) for name in ("aapt2", "d8", "zipalign", "apksigner"))
    print(f"Building TV APK with {bt.name} and {platform.name}")
    for name in ("assets", "gen", "classes", "dex", "res"):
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
    run(aapt2, "compile", "--dir", BUILD / "res", "-o", resources)
    run(aapt2, "link", "-I", jar, "--manifest", APP / "AndroidManifest.xml",
        "--replace-version", "--version-code", VERSION_CODE, "--version-name", VERSION,
        "-A", BUILD / "assets", "--java", BUILD / "gen", "-o", unsigned, resources)
    sources = [p for folder in (APP / "src", BUILD / "gen") for p in folder.rglob("*.java")]
    run("javac", "--release", "11", "-encoding", "UTF-8", "-classpath", jar,
        "-d", BUILD / "classes", *sorted(sources))
    run(d8, "--min-api", "21", "--lib", jar, "--output", BUILD / "dex",
        *sorted((BUILD / "classes").rglob("*.class")))
    remote.add_dex(unsigned, BUILD / "dex/classes.dex")
    run(align, "-f", "-p", "4", unsigned, aligned)
    if signing is not None:
        remote.sign_apk(signer, aligned, signed, signing)
    artifact = signed if signing is not None else aligned
    verify(artifact, aapt2, signer if signing is not None else None, align)
    output.parent.mkdir(parents=True, exist_ok=True)
    if signing is None:
        shutil.move(artifact, output)
    else:
        artifact.replace(output)
    print(f"Built {'signed' if signing else 'unsigned'} {output} ({output.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
