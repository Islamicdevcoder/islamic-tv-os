#!/usr/bin/env python3
"""Cross-check canonical release asset filenames across workflows, docs, store kits, and OTA code,
plus static mobile-portrait layout and Android WebView viewport guards."""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def parse_canonical_assets(version: str) -> set[str]:
    """Extract canonical release asset filenames from .github/workflows/release-desktop.yml."""
    workflow = read(".github/workflows/release-desktop.yml")
    marker = "Validate assets and build TV bundle, checksums and OTA manifest"
    if marker not in workflow:
        raise RuntimeError("Could not find bundle validation step in release-desktop.yml")
    section = workflow.split(marker, 1)[1].split("Publish only after every required upload succeeds", 1)[0]

    assets: set[str] = set()
    # Parse dmg = f'...'
    for m in re.finditer(r"dmg\s*=\s*f?['\"]([^'\"]+)['\"]", section):
        assets.add(m.group(1).replace("{version}", version))
    # Parse required = [ ... ]
    req_match = re.search(r"required\s*=\s*\[(.*?)\]", section, re.S)
    if not req_match:
        raise RuntimeError("Could not parse required asset list in release-desktop.yml")
    for m in re.finditer(r"f?['\"]([^'\"]+)['\"]", req_match.group(1)):
        assets.add(m.group(1).replace("{version}", version))
    # Parse required.append(...) / required.extend([...])
    for m in re.finditer(r"required\.(?:append|extend)\(([^\n)]+)\)", section):
        for s in re.finditer(r"f?['\"]([^'\"]+)['\"]", m.group(1)):
            assets.add(s.group(1).replace("{version}", version))
    # Parse metadata assets from publish/recover steps
    meta_match = re.search(r"const metadata\s*=\s*\[([^\]]+)\]", workflow)
    if meta_match:
        for s in re.finditer(r"['\"]([^'\"]+)['\"]", meta_match.group(1)):
            assets.add(s.group(1).replace("{version}", version))
    if len(assets) < 15:
        raise RuntimeError(f"Parsed too few canonical assets ({len(assets)}): {sorted(assets)}")
    return assets


def main() -> int:
    version = json.loads(read("app/appinfo.json"))["version"]
    canonical = parse_canonical_assets(version)
    errors: list[str] = []

    def require_asset(source: str, filename: str):
        if filename not in canonical:
            errors.append(f"{source}: asset {filename!r} is not in canonical release assets")

    # 1. app/get.html: data-release-asset and direct release download links
    get_html = read("app/get.html")
    get_assets = re.findall(r'data-release-asset="([^"]+)"', get_html)
    if not get_assets:
        errors.append("app/get.html: no data-release-asset attributes found")
    for raw in get_assets:
        require_asset("app/get.html [data-release-asset]", raw.replace("{version}", version))
    for raw in re.findall(r"releases/latest/download/([A-Za-z0-9._+-]+)", get_html):
        require_asset("app/get.html [latest/download]", raw)
    for tag, raw in re.findall(r"releases/download/(v[0-9.]+)/([A-Za-z0-9._+-]+)", get_html):
        if tag == f"v{version}":
            require_asset("app/get.html [download]", raw)

    # 2. README.md and README.ar.md
    for doc in ("README.md", "README.ar.md"):
        text = read(doc)
        found = re.findall(r"releases/latest/download/([A-Za-z0-9._+-]+)", text)
        if not found:
            errors.append(f"{doc}: no releases/latest/download links found")
        for raw in found:
            require_asset(doc, raw)
        for tag, raw in re.findall(r"releases/download/(v[0-9.]+)/([A-Za-z0-9._+-]+)", text):
            if tag == f"v{version}":
                require_asset(doc, raw)

    # 3. docs/stores/{obtainium,homebrew,webosbrew}/*
    imports = {
        "docs/obtainium.json": ("remote", "com.islamic.tv.remote", "Islamic-TV-Remote.apk"),
        "docs/obtainium-tv.json": ("androidtv", "com.islamic.tv.sanctuary", "Islamic-TV-AndroidTV.apk"),
    }
    paths = sorted((ROOT / "docs").glob("obtainium*.json")) + sorted((ROOT / "docs/stores/obtainium").glob("*.json"))
    payloads = {}
    for path in paths:
        rel = path.relative_to(ROOT).as_posix()
        try:
            data = json.loads(read(rel))
            if path.parent == ROOT / "docs":
                data, = data["apps"]
            settings = json.loads(data["additionalSettings"])
            pattern = settings["apkFilterRegEx"]
            matches = [a for a in canonical if re.search(pattern, a)]
            if len(matches) != 1 or not matches[0].endswith(".apk"):
                errors.append(f"{rel}: expected exactly one canonical APK, got {matches!r}")
            if settings.get("includePrereleases") is not False:
                errors.append(f"{rel}: only stable releases are allowed")
            payloads[rel] = (data, matches)
        except (KeyError, TypeError, ValueError, re.error) as exc:
            errors.append(f"{rel}: invalid Obtainium configuration ({exc})")
    for backup, (target, package, apk) in imports.items():
        store = f"docs/stores/obtainium/islamic-tv-{target}.json"
        for rel in (backup, store):
            if rel not in payloads:
                errors.append(f"{rel}: missing or invalid Obtainium import")
                continue
            data, matches = payloads[rel]
            if data.get("id") != package or matches != [apk]:
                errors.append(f"{rel}: expected {package} with {apk}")
        if payloads.get(backup) != payloads.get(store):
            errors.append(f"{backup}: app payload differs from {store}")

    cask = read("docs/stores/homebrew/islamic-tv-os.rb")
    cask_url = re.search(r'url\s+"https://github\.com/[^"]+/releases/download/v#\{version\}/([^"]+)"', cask)
    if not cask_url:
        errors.append("docs/stores/homebrew/islamic-tv-os.rb: missing release download url")
    else:
        require_asset("docs/stores/homebrew/islamic-tv-os.rb", cask_url.group(1).replace("#{version}", version))

    webos = json.loads(read("docs/stores/webosbrew/manifest.json"))
    require_asset("docs/stores/webosbrew/manifest.json", str(webos.get("ipkUrl", "")))
    webos_sha = str(webos.get("ipkHash", {}).get("sha256", ""))
    if not re.fullmatch(r"[0-9a-f]{64}", webos_sha):
        errors.append(f"docs/stores/webosbrew/manifest.json: ipkHash.sha256 is not a verified 64-hex digest ({webos_sha!r})")

    for store_doc in (
        "docs/stores/obtainium/README.md",
        "docs/stores/homebrew/README.md",
        "docs/stores/webosbrew/README.md",
    ):
        if (ROOT / store_doc).is_file():
            text = read(store_doc)
            for raw in re.findall(r"releases/latest/download/([A-Za-z0-9._+-]+)", text):
                require_asset(store_doc, raw)

    # 4. tools/gen_winget_manifest.py
    winget_src = read("tools/gen_winget_manifest.py")
    prefix_m = re.search(r'prefix\s*=\s*f"([^"]+)"', winget_src)
    suffixes = re.findall(r'prefix\s*\+\s*"([^"]+)"', winget_src)
    if not prefix_m or not suffixes:
        errors.append("tools/gen_winget_manifest.py: could not parse installer filename patterns")
    else:
        prefix = prefix_m.group(1).replace("{version}", version)
        for suffix in suffixes:
            require_asset("tools/gen_winget_manifest.py", prefix + suffix)

    # 5. app/js/ota-check.js
    ota_js = read("app/js/ota-check.js")
    fn_m = re.search(r"function assetPattern\(\)\s*\{(.*?)\n  \}", ota_js, re.S)
    if not fn_m:
        errors.append("app/js/ota-check.js: missing assetPattern()")
    else:
        patterns = re.findall(r"return\s+/([^/]+)/([a-z]*)\s*;", fn_m.group(1))
        if not patterns:
            errors.append("app/js/ota-check.js: no regexes found in assetPattern()")
        for pat, flags in patterns:
            rx = re.compile(pat, re.I if "i" in flags else 0)
            if not any(rx.search(a) for a in canonical):
                errors.append(f"app/js/ota-check.js: regex /{pat}/{flags} matches no canonical release asset")

    # 6. server/ota.js
    server_ota = read("server/ota.js")
    for const_name in ("MANIFEST", "ZIP", "APK", "SUMS"):
        m = re.search(rf"const\s+{const_name}\s*=\s*['\"]([^'\"]+)['\"]", server_ota)
        if not m:
            errors.append(f"server/ota.js: missing const {const_name}")
        else:
            require_asset(f"server/ota.js [{const_name}]", m.group(1))

    # 6b. Signed OTA: the pinned key must be present and the release job must refuse to skip signing.
    if not re.search(r"const EMBEDDED_PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\\n' \+\s*'[A-Za-z0-9+/=]{40,}\\n'", server_ota):
        errors.append("server/ota.js: EMBEDDED_PUBLIC_KEY must pin the Ed25519 release key")
    require_asset("OTA signature", "update-manifest.json.sig")
    if "RELEASE_SIGNING_PRIVATE_KEY is required" not in read(".github/workflows/release-desktop.yml"):
        errors.append("release-desktop.yml: the bundle step must fail when RELEASE_SIGNING_PRIVATE_KEY is missing")

    # 7. android-tv-app/src/com/islamic/tv/sanctuary/OtaRelease.java
    ota_java = read("android-tv-app/src/com/islamic/tv/sanctuary/OtaRelease.java")
    for const_name in ("APK", "SUMS"):
        m = re.search(rf'static\s+final\s+String\s+{const_name}\s*=\s*"([^"]+)"', ota_java)
        if not m:
            errors.append(f"OtaRelease.java: missing {const_name}")
        else:
            require_asset(f"OtaRelease.java [{const_name}]", m.group(1))

    # 8. Static mobile-portrait CSS guard in app/css/theme.css
    theme_css = read("app/css/theme.css")
    portrait_guard = re.search(
        r"@media[^{]*orientation\s*:\s*portrait[^{]*\{[^}]*#stage\s*\{[^}]*width\s*:\s*100%",
        theme_css,
        re.S,
    )
    if not portrait_guard:
        errors.append("app/css/theme.css: missing portrait @media guard for #stage (width: 100%)")

    # 9. Static Android phone sanctuary WebView viewport guard in MainActivity.java
    main_java = read("android-app/src/com/islamic/tv/remote/MainActivity.java")
    sanc_m = re.search(r"private\s+(?:Sanctuary)?WebView\s+createSanctuary\(\)\s*\{(.*?)\n    \}", main_java, re.S)
    if not sanc_m:
        errors.append("MainActivity.java: missing createSanctuary()")
    else:
        body = sanc_m.group(1)
        if "setUseWideViewPort(false)" not in body:
            errors.append("MainActivity.java: createSanctuary() must call setUseWideViewPort(false)")
        if "setLoadWithOverviewMode(false)" not in body:
            errors.append("MainActivity.java: createSanctuary() must call setLoadWithOverviewMode(false)")

    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    print(f"OK: {len(canonical)} canonical release assets cross-checked across all consumers + portrait/WebView guards")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
