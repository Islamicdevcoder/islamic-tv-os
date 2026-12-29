#!/usr/bin/env python3
"""Cross-check canonical release asset filenames across workflows, docs, store kits, and OTA code,
plus static mobile-portrait layout and Android WebView viewport guards."""
import ast
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import sys
import textwrap

ROOT = Path(__file__).resolve().parents[1]
RELEASES = "https://github.com/Islamicdevcoder/islamic-tv-os/releases"
TV_APK = "Islamic-TV-AndroidTV.apk"
PHONE_APK = "Islamic-TV-Remote.apk"


def read(rel: str) -> str:
    return (ROOT / rel).read_text(encoding="utf-8")


def required_assets(source: str, version: str) -> set[str]:
    """Read only the bundle's filename expressions. Never run the workflow or its conditions."""
    assets: set[str] = set()
    declared = False

    def filename(node: ast.expr, names: dict[str, ast.expr]) -> str:
        match node:
            case ast.Constant(value=str(value)):
                return value
            case ast.Name(id=name) if name in names:
                # Resolve only referenced assignments. Discard the binding to reject cycles.
                aliases = names.copy()
                value = aliases.pop(name)
                return filename(value, aliases)
            case ast.JoinedStr(values=parts):
                return "".join(filename(part, names) for part in parts)
            case ast.FormattedValue(value=ast.Name(id="version"), conversion=-1, format_spec=None):
                return version
            case ast.BinOp(left=left, op=ast.Add(), right=right):
                return filename(left, names) + filename(right, names)
        raise RuntimeError(f"Unsupported release filename expression: {ast.unparse(node)}")

    def filenames(node: ast.expr, names: dict[str, ast.expr]) -> list[str]:
        match node:
            case ast.List(elts=items) | ast.Tuple(elts=items):
                return [filename(item, names) for item in items]
            case ast.ListComp(elt=item, generators=[ast.comprehension(
                    target=ast.Name(id=key), iter=values, ifs=[], is_async=0)]):
                return [filename(item, {**names, key: ast.Constant(value)}) for value in filenames(values, names)]
        raise RuntimeError(f"Unsupported release asset list: {ast.unparse(node)}")

    def collect(statements: list[ast.stmt], names: dict[str, ast.expr]):
        nonlocal declared
        for stmt in statements:
            match stmt:
                case ast.Assign(targets=[ast.Name(id="required")], value=value):
                    declared = True
                    assets.update(filenames(value, names))
                case ast.Assign(targets=[ast.Name(id=key)], value=value):
                    names[key] = value
                case ast.AugAssign(target=ast.Name(id="required"), op=ast.Add(), value=value):
                    assets.update(filenames(value, names))
                case ast.Expr(value=ast.Call(func=ast.Attribute(value=ast.Name(id="required"), attr="append"),
                                             args=[value], keywords=[])):
                    assets.add(filename(value, names))
                case ast.Expr(value=ast.Call(func=ast.Attribute(value=ast.Name(id="required"), attr="extend"),
                                             args=[value], keywords=[])):
                    assets.update(filenames(value, names))
                case ast.If(body=body, orelse=other):
                    # Take the union across normal releases, optional macOS and late attachment.
                    collect(body, names.copy())
                    collect(other, names.copy())
                case ast.For(iter=ast.Name(id="required")):
                    break  # End of list assembly, before validation and packaging.
                case _ if any(isinstance(n, ast.Name) and n.id == "required" for n in ast.walk(stmt)):
                    raise RuntimeError(f"Unsupported release asset operation: {ast.unparse(stmt)}")

    collect(ast.parse(source).body, {})
    if not declared:
        raise RuntimeError("Could not find the required asset list")
    return assets


def parse_canonical_assets(version: str) -> set[str]:
    """Extract canonical release asset filenames from .github/workflows/release-desktop.yml."""
    workflow = read(".github/workflows/release-desktop.yml")
    marker = "Validate assets and build TV bundle, checksums and OTA manifest"
    if marker not in workflow:
        raise RuntimeError("Could not find bundle validation step in release-desktop.yml")
    section = workflow.split(marker, 1)[1].split("Publish only after every required upload succeeds", 1)[0]

    script = re.search(r"<<\s*['\"]PY['\"][ \t]*\n(.*?)^[ \t]*PY[ \t]*$", section, re.M | re.S)
    if not script:
        raise RuntimeError("Could not find bundle Python block in release-desktop.yml")
    assets = required_assets(textwrap.dedent(script.group(1)), version)
    # The recovery and publishing steps must agree about generated metadata.
    metadata = []
    for body in re.findall(r"^[ \t]*const metadata\s*=\s*\[([^\]]*)\]", workflow, re.M):
        names = set()
        for entry in body.strip().removesuffix(",").split(","):
            literal = re.fullmatch(r"""(['"])([^'"]+)\1""", entry.strip())
            if not literal:
                raise RuntimeError(f"Expected a literal release metadata filename, got {entry!r}")
            names.add(literal.group(2).replace("{version}", version))
        metadata.append(names)
    if not metadata or any(names != metadata[0] for names in metadata):
        raise RuntimeError("Missing or inconsistent release metadata lists in release-desktop.yml")
    assets.update(metadata[0])
    for name in assets:
        if not re.fullmatch(r"[A-Za-z0-9_][A-Za-z0-9._+-]*", name):
            raise RuntimeError(f"Invalid release filename: {name!r}")
    if len(assets) < 15:
        raise RuntimeError(f"Parsed too few canonical assets ({len(assets)}): {sorted(assets)}")
    return assets


class DownloadLinks(HTMLParser):
    def __init__(self):
        super().__init__()
        self.links = []

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a" and "data-release-asset" in attrs:
            self.links.append(attrs)


def main() -> int:
    version = json.loads(read("app/appinfo.json"))["version"]
    try:
        canonical = parse_canonical_assets(version)
    except (RuntimeError, SyntaxError) as exc:
        print(f"release-desktop.yml: {exc}", file=sys.stderr)
        return 1
    errors: list[str] = []

    def require_asset(source: str, filename: str, suffix: str = ""):
        if filename not in canonical:
            errors.append(f"{source}: asset {filename!r} is not in canonical release assets")
        elif suffix and not filename.endswith(suffix):
            errors.append(f"{source}: expected a download ending in {suffix!r}, got {filename!r}")

    require_asset("Desktop updater manifest", "latest.json")
    for asset in sorted(canonical):
        if asset.endswith((".AppImage", ".exe", ".msi", ".app.tar.gz")):
            require_asset("Desktop updater signature", asset + ".sig")
        if asset.endswith(".sig"):
            require_asset("Signed payload", asset.removesuffix(".sig"))

    def download_urls(name: str):
        return (f"{RELEASES}/latest/download/{name}", f"{RELEASES}/download/v{version}/{name}")

    # 1. Check the destination of each button, including when both swapped names are valid.
    get_html = read("app/get.html").replace("{version}", version)
    parser = DownloadLinks()
    parser.feed(get_html)
    parser.close()
    expected = {
        "androidtv": TV_APK, "android-app": PHONE_APK,
        "webos": ".ipk", "webos-root": "islamic-tv.zip", "windows": "-setup.exe",
        "windows-msi": ".msi", "mac": ".dmg", "linux": ".AppImage", "linux-deb": ".deb",
        "wallpaper": "islamic-tv-wallpaper.zip", "firefox": "islamic-tv-extension-firefox.zip",
    }
    downloads = {}
    for link in parser.links:
        key, name = link.get("id"), link.get("data-release-asset") or ""
        downloads.setdefault(key, []).append(name)
        source = f"app/get.html #{key}" if key else "app/get.html [data-release-asset]"
        require_asset(source, name, expected.get(key, ""))
        if link.get("href") not in (RELEASES, *download_urls(name)):
            errors.append(f"{source}: expected Releases fallback or a download link for {name!r}")
    for key in expected:
        links = downloads.get(key, [])
        if len(links) != 1:
            errors.append(f"app/get.html #{key}: expected one download, got {links!r}")
    for asset in ("SHA256SUMS.txt", "islamic-tv-standalone.zip", "islamic-tv-extension-chrome.zip"):
        if not any(asset in names for names in downloads.values()):
            errors.append(f"app/get.html: missing download for {asset}")
    for raw in re.findall(r"releases/latest/download/([A-Za-z0-9._+-]+)", get_html):
        require_asset("app/get.html [latest/download]", raw)
    for tag, raw in re.findall(r"releases/download/(v[0-9.]+)/([A-Za-z0-9._+-]+)", get_html):
        if tag == f"v{version}":
            require_asset("app/get.html [download]", raw)

    # 2. The main and localized READMEs
    docs = ["README.md", "README.ar.md"]
    docs.extend(p.relative_to(ROOT).as_posix() for p in sorted((ROOT / "docs/i18n").glob("README.*.md")))
    for doc in docs:
        text = read(doc)
        found = re.findall(r"releases/latest/download/([A-Za-z0-9._+-]+)", text)
        if not found:
            errors.append(f"{doc}: no releases/latest/download links found")
        for raw in found:
            require_asset(doc, raw)
        for label, url in re.findall(r"\[`([^`\s]+)`\]\(([^)]*)\)", text):
            if label in canonical and url not in download_urls(label):
                errors.append(f"{doc}: link labelled {label!r} points to {url!r}")
        for tag, raw in re.findall(r"releases/download/(v[0-9.]+)/([A-Za-z0-9._+-]+)", text):
            if tag == f"v{version}":
                require_asset(doc, raw)

    # 3. docs/stores/{obtainium,homebrew,webosbrew}/*
    imports = {
        "docs/obtainium.json": ("remote", "com.islamic.tv.remote", PHONE_APK),
        "docs/obtainium-tv.json": ("androidtv", "com.islamic.tv.sanctuary", TV_APK),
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
        require_asset("docs/stores/homebrew/islamic-tv-os.rb", cask_url.group(1).replace("#{version}", version), ".dmg")

    webos = json.loads(read("docs/stores/webosbrew/manifest.json"))
    require_asset("docs/stores/webosbrew/manifest.json", str(webos.get("ipkUrl", "")), ".ipk")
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
            require_asset(f"server/ota.js [{const_name}]", m.group(1), PHONE_APK if const_name == "APK" else "")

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
            require_asset(f"OtaRelease.java [{const_name}]", m.group(1), TV_APK if const_name == "APK" else "")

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
