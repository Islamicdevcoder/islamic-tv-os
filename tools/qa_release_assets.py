#!/usr/bin/env python3
"""Exercise the release asset checker using only local source and in-memory changes."""
import contextlib
import io
import json
import unittest
from unittest.mock import patch

import check_release_assets as check

WORKFLOW = ".github/workflows/release-desktop.yml"
PAGE = "app/get.html"
TV = "Islamic-TV-AndroidTV.apk"
PHONE = "Islamic-TV-Remote.apk"


class ReleaseAssetTests(unittest.TestCase):
    def test_workflow_inventory(self):
        # Full union of a normal release and a late Mac attachment, independent of any local dist.
        for version in (json.loads(check.read("app/appinfo.json"))["version"], "12.34.56"):
            with self.subTest(version=version):
                desktop = f"Islamic.TV.OS_{version}_"
                signed = {desktop + suffix for suffix in (
                    "amd64.AppImage", "x64-setup.exe", "x64_en-US.msi", "aarch64.app.tar.gz",
                )}
                expected = {
                    desktop + "aarch64.dmg", desktop + "amd64.deb", TV, PHONE,
                    f"com.islamic.tv.sanctuary_{version}_all.ipk", "com.islamic.tv.sanctuary.manifest.json",
                    "islamic-tv.zip", "islamic-tv-standalone.zip", "islamic-tv-wallpaper.zip",
                    "islamic-tv-extension-chrome.zip", "islamic-tv-extension-firefox.zip",
                    "SHA256SUMS.txt", "update-manifest.json", "update-manifest.json.sig", "latest.json",
                } | signed | {name + ".sig" for name in signed}
                self.assertEqual(check.parse_canonical_assets(version), expected)

    def test_branch_union_and_renamed_aliases(self):
        source = """
unrelated = f'debug-{tag}'
image = f'other-{version}.installer'
archive = f'optional-{version}.tar.gz'
required = [image]
required += [file + '.sig' for file in (image,)]
if condition_that_must_never_run():
    required.append('recovered.zip')
else:
    required.append('fresh.zip')
    if late:
        required.extend([
            archive, archive + '.sig',
        ])
# required.append('comment.zip')
"""
        self.assertEqual(check.required_assets(source, "7.0.1"), {
            "other-7.0.1.installer", "other-7.0.1.installer.sig", "optional-7.0.1.tar.gz",
            "optional-7.0.1.tar.gz.sig", "recovered.zip", "fresh.zip",
        })

    def test_unsupported_expressions_fail_instead_of_guessing(self):
        for expression in ("unknown", "make_asset('fake.zip')", "f'{tag}.zip'", "a"):
            with self.subTest(expression=expression), self.assertRaisesRegex(RuntimeError, "filename expression"):
                check.required_assets(f"a = b\nb = a\nrequired = [{expression}]", "1.2.3")
        with self.assertRaisesRegex(RuntimeError, "asset operation"):
            check.required_assets("required = []\nrequired.insert(0, 'new.zip')", "1.2.3")

    def validate(self, path, replacement, expected_error=None):
        original = check.read
        self.assertNotEqual(original(path), replacement)
        output = io.StringIO()
        with patch.object(check, "read", lambda rel: replacement if rel == path else original(rel)):
            with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                result = check.main()
        self.assertEqual(result, int(expected_error is not None), output.getvalue())
        if expected_error is not None:
            self.assertIn(expected_error, output.getvalue())

    def test_missing_sidecars(self):
        workflow = check.read(WORKFLOW)
        self.validate(WORKFLOW, workflow.replace("(appimage, nsis, msi)", "(appimage, nsis)"), ".msi.sig")
        without_mac_sig = workflow.replace("[dmg, mac_tar, mac_tar + '.sig'", "[dmg, mac_tar")
        self.validate(WORKFLOW, without_mac_sig, ".app.tar.gz.sig")

    def test_missing_or_conflicting_metadata(self):
        workflow = check.read(WORKFLOW)
        latest = "'latest.json']"
        self.validate(WORKFLOW, workflow.replace(latest, "'wrong.json']", 1), "inconsistent release metadata")
        self.validate(WORKFLOW, workflow.replace(latest, "'wrong.json']"), "Desktop updater manifest")
        self.validate(WORKFLOW, workflow.replace(latest, "'latest' + '.json']"), "literal release metadata")

    def test_expanded_page_and_reordered_attributes(self):
        version = json.loads(check.read("app/appinfo.json"))["version"]
        page = check.read(PAGE).replace("{version}", version)
        page = page.replace('id="androidtv" ', "").replace(
            f'data-release-asset="{TV}"', f"data-release-asset='{TV}'\n id='androidtv'")
        self.validate(PAGE, page)

    def test_swapped_buttons(self):
        page = check.read(PAGE)
        for key, first, second in (
            ("androidtv", TV, PHONE),
            ("windows", "x64-setup.exe", "x64_en-US.msi"),
            ("linux", "amd64.AppImage", "amd64.deb"),
        ):
            with self.subTest(key=key):
                swapped = page.replace(first, "@swap@").replace(second, first).replace("@swap@", second)
                self.validate(PAGE, swapped, f"#{key}")

    def test_missing_downloads_and_wrong_fallback(self):
        page = check.read(PAGE)
        attr = f'data-release-asset="{TV}"'
        self.validate(PAGE, page.replace(attr, "") + f"<!-- <a id='androidtv' {attr}> -->", "#androidtv")
        self.validate(PAGE, page.replace('data-release-asset="SHA256SUMS.txt"', ""), "missing download for SHA256SUMS")
        self.validate(PAGE, page.replace(f'href="{check.RELEASES}" {attr}',
                                         f'href="{check.RELEASES}/latest/download/{PHONE}" {attr}'), "fallback")
        self.validate(PAGE, page.replace("aarch64.dmg", "aarch64.app.tar.gz"), "#mac")

    def test_swapped_readme_links(self):
        for path in ("README.md", "README.ar.md", "docs/i18n/README.de.md"):
            with self.subTest(path=path):
                text = check.read(path).replace("/" + TV, "/@swap@").replace("/" + PHONE, "/" + TV)
                self.validate(path, text.replace("/@swap@", "/" + PHONE), "link labelled")

    def test_store_links_cannot_substitute_other_release_assets(self):
        cask = "docs/stores/homebrew/islamic-tv-os.rb"
        self.validate(cask, check.read(cask).replace("_aarch64.dmg", "_aarch64.app.tar.gz"), "ending in '.dmg'")
        manifest = "docs/stores/webosbrew/manifest.json"
        data = json.loads(check.read(manifest))
        data["ipkUrl"] = TV
        self.validate(manifest, json.dumps(data), "ending in '.ipk'")

    def test_swapped_ota_apks(self):
        server = "server/ota.js"
        android = "android-tv-app/src/com/islamic/tv/sanctuary/OtaRelease.java"
        self.validate(server, check.read(server).replace(PHONE, TV), f"ending in '{PHONE}'")
        self.validate(android, check.read(android).replace(TV, PHONE), f"ending in '{TV}'")


if __name__ == "__main__":
    unittest.main(verbosity=2)
