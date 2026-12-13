# Islamic TV OS · publishing checklist

## Before submission

- [ ] Match the release tag, source and package versions. Rebuild the standalone app, extension ZIPs and wallpaper. Test clean installs, upgrades, offline prayer times, Arabic layout and removal.
- [ ] Run [build_store_kit.py](../../tools/build_store_kit.py) with Python 3.10+, Pillow, websocket-client and Chrome on Windows. Use `dist/store-kit/` PNGs for upload and [WebP previews](assets/) for review. Verify [media rights and credits](../../LICENSES.md), especially the Mushaf spread and bundled portraits.
- [ ] Publish the [privacy policy](https://github.com/Islamicdevcoder/islamic-tv-os/blob/main/docs/stores/PRIVACY_POLICY.md) and verify anonymous access. Check both ZIP manifests for `"permissions": []` and no host permissions. Test fresh New Tabs for disabled weather and native search. Verify release checks, update links and Firefox data declarations against actual traffic. Use store-managed extension updates.
- [ ] Prepare [English and Arabic copy](chrome-edge-firefox-listing.md). Confirm the short descriptions match the release and public contact links work. Publish final signed downloads before generating checksums.

## Submission destinations

| Done | Channel | Fee | Submit or distribute |
|---|---|---:|---|
| ☐ | [Chrome Web Store](https://chrome.google.com/webstore/devconsole/) | $5 once | Chrome ZIP, 128 px icon, 440×280 and 1400×560 promos, five 1280×800 screens, single purpose and privacy fields |
| ☐ | [Edge Add-ons](https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd) | $0 | Same Chrome ZIP, 300×300 logo, screens, localized keywords and testing notes |
| ☐ | [Firefox AMO](https://addons.mozilla.org/en-US/developers/addon/submit/distribution) | $0 | Listed Firefox ZIP, matching source and build instructions, data declarations and screenshots |
| ☐ | [WinGet](https://github.com/microsoft/winget-pkgs/compare) | $0 | [Validate and submit](winget/README.md) the generated version folder by pull request |
| ☐ | [Homebrew](https://github.com/new?name=homebrew-tap&visibility=public) | $0 | Publish the [Apple silicon cask](homebrew/README.md) in the project tap with the matching DMG digest |
| ☐ | [webOS Homebrew Channel](https://github.com/webosbrew/apps-repo/compare) | $0 | [Package the standalone IPK](webosbrew/README.md), fill its hash, upload the manifest and propose the repository entry |
| ☐ | [IzzyOnDroid](https://codeberg.org/IzzyOnDroid/repodata/issues/new?template=.forgejo%2Fissue_template%2Fapp-inclusion-request.yaml) / [F-Droid](https://gitlab.com/fdroid/rfp/-/issues/new) | $0 | [Separate Android submissions](izzyondroid/README.md) for the Remote and TV apps |
| ☐ | [Obtainium](https://github.com/ImranR98/apps.obtainium.imranr.dev/compare) | $0 | Test both [one-tap imports](obtainium/README.md) against public APKs. Directory PR optional |
| ☐ | [Lively Wallpaper](https://github.com/lively-community/lively/discussions/new?category=share-your-wallpapers) | $0 | Import `islamic-tv-wallpaper.zip` in Lively, test pause and resume, then share a preview and the release link in the community gallery discussion |

After approval, verify each public listing and install link on a clean device. Archive final hashes, review notes and listing URLs for the next release.
