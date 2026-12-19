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

    # Public READMEs, localized READMEs, and architecture/security docs
    match("README.md", r"img\.shields\.io/badge/version-v(\d+\.\d+\.\d+)")
    match("README.md", r"^## What[’']s new in v(\d+\.\d+\.\d+)")
    match("README.ar.md", r"img\.shields\.io/badge/version-v(\d+\.\d+\.\d+)")
    match("README.ar.md", r"^## الجديد في الإصدار v(\d+\.\d+\.\d+)")
    i18n_readmes = sorted((ROOT / "docs/i18n").glob("README.*.md"))
    if len(i18n_readmes) < 13:
        errors.append(f"docs/i18n: expected 13 localized READMEs, found {len(i18n_readmes)}")
    for readme in i18n_readmes:
        rel = readme.relative_to(ROOT).as_posix()
        text = readme.read_text(encoding="utf-8")
        badges = re.findall(r"img\.shields\.io/badge/[^)\s]+-v(\d+\.\d+\.\d+)", text)
        if not badges or any(v != version for v in badges):
            check(rel + " badges", badges)
        stale = re.findall(r"\bv(?:1\.4\.\d+|5\.4\.0)\b", text)
        if stale:
            errors.append(f"{rel}: stale version reference(s) {stale!r}")

    match("ARCHITECTURE.md", r"^# Islamic TV OS v(\d+\.\d+\.\d+)")
    match("ARCHITECTURE.md", r"com\.islamic\.tv\.sanctuary_(\d+\.\d+\.\d+)_all\.ipk")
    if re.search(r"\bv(?:1\.4\.\d+|5\.3\.0)\b", read("ARCHITECTURE.md")):
        errors.append("ARCHITECTURE.md: contains stale v1.4.x or v5.3.0 reference")

    match("AI_SETUP_PROMPT.md", r"^# AI Zero-to-Hero Setup & Concierge Prompt — Islamic TV OS v(\d+\.\d+\.\d+)")
    match("AI_SETUP_PROMPT.md", r"com\.islamic\.tv\.sanctuary_(\d+\.\d+\.\d+)_all\.ipk")
    if re.search(r"\bv(?:1\.4\.\d+|5\.3\.0)\b", read("AI_SETUP_PROMPT.md")):
        errors.append("AI_SETUP_PROMPT.md: contains stale v1.4.x or v5.3.0 reference")

    minor_line = f"{major}.{minor}"
    match("SECURITY.md", r"`(\d+\.\d+)\.x`", minor_line)
    match("SECURITY.md", r"`<\s*(\d+\.\d+\.\d+)`")

    customize = read("server/customize.html")
    fallbacks = re.findall(r"d\.currentVersion\s*\|\|\s*remote\.tvVersion\s*\|\|\s*['\"]([^'\"]+)['\"]", customize)
    for fb in fallbacks:
        check("server/customize.html fallback", fb)
    if re.search(r"remote\.tvVersion\s*\|\|\s*['\"]5\.2\.0['\"]", customize):
        errors.append("server/customize.html: stale '5.2.0' fallback detected")

    # Store metadata and fastlane changelogs
    match("docs/stores/homebrew/islamic-tv-os.rb", r'^\s*version "([^"]+)"')
    webos_manifest = json.loads(read("docs/stores/webosbrew/manifest.json"))
    check("docs/stores/webosbrew/manifest.json version", webos_manifest.get("version"))
    icon_uri = webos_manifest.get("iconUri")
    if not isinstance(icon_uri, str) or f"/v{version}/" not in icon_uri:
        errors.append(f"docs/stores/webosbrew/manifest.json iconUri: expected tag v{version}, got {icon_uri!r}")
    check(
        "docs/stores/webosbrew/manifest.json ipkUrl",
        webos_manifest.get("ipkUrl"),
        f"com.islamic.tv.sanctuary_{version}_all.ipk",
    )
    match("docs/stores/PUBLISHING_CHECKLIST.md", r"\bv(\d+\.\d+\.\d+)\b")
    for locale in ("en-US", "ar"):
        for filename in ("title.txt", "short_description.txt", "full_description.txt"):
            path = ROOT / "fastlane/metadata/android" / locale / filename
            if not path.is_file() or not path.read_text(encoding="utf-8").strip():
                errors.append(f"{path.relative_to(ROOT).as_posix()}: missing or empty Android metadata")
    for base in ("docs/stores/izzyondroid", "docs/stores/izzyondroid/androidtv"):
        for locale in ("en-US", "ar"):
            changelog = ROOT / base / "fastlane/metadata/android" / locale / "changelogs" / f"{code}.txt"
            if not changelog.is_file() or not changelog.read_text(encoding="utf-8").strip():
                errors.append(f"{changelog.relative_to(ROOT).as_posix()}: missing or empty changelog for versionCode {code}")

    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"Version {version}, Android versionCode {code}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
