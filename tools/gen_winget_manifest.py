#!/usr/bin/env python3
"""Build WinGet 1.6 manifests from a published GitHub release. Requires PyYAML."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request

import yaml

REPO = "Islamicdevcoder/islamic-tv-os"
HOME = f"https://github.com/{REPO}"
PACKAGE = "Islamicdevcoder.IslamicTVOS"
SCHEMA = "1.6.0"
DEFAULT_OUT = Path(__file__).resolve().parents[1] / "dist/store-kit/winget"


def download(url):
    request = urllib.request.Request(url, headers={"User-Agent": "Islamic-TV-OS-store-kit"})
    return urllib.request.urlopen(request, timeout=60)


def installer(asset, tag, kind, scope):
    url = f"{HOME}/releases/download/{tag}/{asset['name']}"
    if asset["browser_download_url"] != url or asset["state"] != "uploaded":
        raise ValueError(f"Unexpected installer source or state for {asset['name']}")
    digest = hashlib.sha256()
    length = 0
    with download(url) as response:
        for chunk in iter(lambda: response.read(1024 * 256), b""):
            digest.update(chunk)
            length += len(chunk)
    if not length or length != asset["size"]:
        raise ValueError(f"Incomplete download for {url}")
    if asset.get("digest") and asset["digest"] != "sha256:" + digest.hexdigest():
        raise ValueError(f"GitHub digest mismatch for {url}")
    return {
        "Architecture": "x64", "InstallerType": kind, "Scope": scope,
        "InstallerUrl": url, "InstallerSha256": digest.hexdigest().upper(),
    }


def manifests(tag):
    version = tag[1:]
    with download(f"https://api.github.com/repos/{REPO}/releases/tags/{tag}") as response:
        release = json.load(response)
    if release["tag_name"] != tag or release["draft"] or release["prerelease"]:
        raise ValueError(f"Expected a stable release for {tag}")
    assets = {a["name"]: a for a in release["assets"]}
    prefix = f"Islamic.TV.OS_{version}_x64"
    variants = [(prefix + "-setup.exe", "nullsoft", "user"),
                (prefix + "_en-US.msi", "wix", "machine")]
    missing = [name for name, *_ in variants if name not in assets]
    if missing:
        raise ValueError("Missing release assets: " + ", ".join(missing))
    installers = [installer(assets[name], tag, kind, scope) for name, kind, scope in variants]
    parts = [
        ("", "version", {"DefaultLocale": "en-US"}),
        (".installer", "installer", {
            "InstallModes": ["interactive", "silent", "silentWithProgress"],
            "Installers": installers,
        }),
        (".locale.en-US", "defaultLocale", {
            "PackageLocale": "en-US",
            "Publisher": "Islamic TV OS", "PublisherUrl": "https://github.com/Islamicdevcoder",
            "PublisherSupportUrl": HOME + "/issues",
            "PackageName": "Islamic TV OS", "PackageUrl": HOME,
            "License": "MIT", "LicenseUrl": f"{HOME}/blob/{tag}/LICENSE",
            "ShortDescription": "A desktop prayer clock with local prayer times, Quran reading and daily reminders.",
            "Tags": ["adhan", "islam", "prayer-times", "quran"],
            "ReleaseNotesUrl": f"{HOME}/releases/tag/{tag}",
        }),
    ]
    files = {}
    for suffix, kind, data in parts:
        document = {
            "PackageIdentifier": PACKAGE, "PackageVersion": version, **data,
            "ManifestType": kind, "ManifestVersion": SCHEMA,
        }
        header = f"# yaml-language-server: $schema=https://aka.ms/winget-manifest.{kind}.{SCHEMA}.schema.json\n\n"
        files[PACKAGE + suffix + ".yaml"] = header + yaml.safe_dump(
            document, sort_keys=False, width=120, allow_unicode=True)
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--tag", default="v6.4.1", help="Published stable tag, e.g. v6.4.1")
    parser.add_argument("--dry-run", action="store_true", help="Hash assets and print YAML without writing files")
    parser.add_argument("--output", type=Path, default=DEFAULT_OUT, help="Directory containing manifests/")
    args = parser.parse_args()
    if not re.fullmatch(r"v[0-9]+\.[0-9]+\.[0-9]+", args.tag):
        parser.error("expected a stable release tag like v6.4.1")
    try:
        files = manifests(args.tag)
    except (OSError, KeyError, ValueError, urllib.error.URLError) as exc:
        sys.exit(f"Cannot generate manifests for {args.tag}: {exc}")
    folder = args.output / "manifests/i/Islamicdevcoder/IslamicTVOS" / args.tag[1:]
    if not args.dry_run:
        folder.mkdir(parents=True, exist_ok=True)
    for filename, content in files.items():
        if args.dry_run:
            print(f"---\n# {filename}\n{content}", end="")
        else:
            path = folder / filename
            path.write_text(content, encoding="utf-8")
            print(path)


if __name__ == "__main__":
    main()
