#!/usr/bin/env python3
"""Check source and build metadata against app/appinfo.json and optionally a release tag."""
import argparse
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]


def read(path):
    return (ROOT / path).read_text(encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", help="Expected release tag (vX.Y.Z)")
    args = parser.parse_args()
    version = json.loads(read("app/appinfo.json"))["version"]
    if not re.fullmatch(r"(?:0|[1-9]\d*)(?:\.(?:0|[1-9]\d?)){2}", version):
        parser.error("Expected stable major.minor.patch with minor and patch below 100")
    major, minor, patch = map(int, version.split("."))
    code = str(major * 10000 + minor * 100 + patch)
    errors = []

    def check(path, actual, expected=version):
        if actual != expected:
            errors.append(f"{path}: expected {expected}, got {actual!r}")

    def match(path, pattern, expected=version):
        values = re.findall(pattern, read(path), re.M)
        if not values or any(v != expected for v in values):
            check(path, values, expected)

    if args.tag:
        check("tag", args.tag, "v" + version)
    match("app/index.html", r'data-app-version="([^"]+)"')
    # Exclude SVG path coordinates, which can resemble dotted version numbers.
    labels = re.sub(r"<svg\b.*?</svg>", "", read("app/get.html"), flags=re.S)
    versions = re.findall(r"\d+\.\d+\.\d+", labels)
    if len(versions) < 4 or any(v != version for v in versions):
        check("app/get.html", versions)
    match("app/js/app.js", r"""const APP_VERSION = .*\|\| ['"]([^'"]+)""")
    # Missing metadata may instead disable OTA. A hard-coded fallback must agree.
    for fallback in re.findall(r"""dataset\.appVersion\s*\|\|\s*['"]([^'"]+)""", read("app/js/ota-check.js")):
        check("app/js/ota-check.js", fallback)
    match("server/companion.js", r"const COMPANION_VERSION = '([^']+)'")
    for name in ("standalone", "extension", "wallpaper", "android_apk", "android_tv"):
        match(f"tools/build_{name}.py", r'^VERSION = "([^"]+)"')
    match("tools/build_android_apk.py", r"^VERSION_CODE = (\d+)", code)
    match("tools/gen_winget_manifest.py", r'"--tag", default="v([^"]+)"')
    for platform in ("android-app", "android-tv-app"):
        manifest = f"{platform}/AndroidManifest.xml"
        match(manifest, r'android:versionName="([^"]+)"')
        match(manifest, r'android:versionCode="([^"]+)"', code)
    activity = "android-app/src/com/islamic/tv/remote/MainActivity.java"
    match(activity, r'APP_VERSION_NAME = "([^"]+)"')
    match(activity, r"APP_VERSION_CODE = (\d+);", code)
    for name in ("package.json", "package-lock.json", "src-tauri/tauri.conf.json"):
        path = "desktop-app/" + name
        data = json.loads(read(path))
        check(path, data["version"])
        if name == "package-lock.json":
            check(path + " root package", data["packages"][""]["version"])
    match("desktop-app/src-tauri/Cargo.toml", r'^version = "([^"]+)"')
    match("desktop-app/src-tauri/Cargo.lock", r'^name = "islamic-tv-os"\nversion = "([^"]+)"')
    match("desktop-app/README.md", r'(\d+\.\d+\.\d+)')
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Version {version}, Android versionCode {code}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
