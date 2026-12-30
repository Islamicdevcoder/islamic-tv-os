# Islamic TV OS · v6.7.2 publishing checklist

## Before submission

- [ ] Match the release tag, source and package versions. Rebuild the standalone app, extension ZIPs and wallpaper. Test clean installs, upgrades, offline prayer times, Arabic layout and removal.
- [ ] Run [build_store_kit.py](../../tools/build_store_kit.py) with Python 3.10+, Pillow, websocket-client and Chrome on Windows. Use `dist/store-kit/` PNGs for upload and [WebP previews](assets/) for review. Verify [media rights and credits](../../LICENSES.md), especially the Mushaf spread and bundled portraits.
- [ ] Publish the [privacy policy](https://github.com/Islamicdevcoder/islamic-tv-os/blob/main/docs/stores/PRIVACY_POLICY.md) and verify anonymous access. Check both ZIP manifests for `"permissions": []` and no host permissions. Test fresh New Tabs for disabled weather and native search. Verify release checks, update links and Firefox data declarations against actual traffic. Use store-managed extension updates.
- [ ] Prepare [English and Arabic copy](chrome-edge-firefox-listing.md). Confirm the short descriptions match the release and public contact links work. Publish final signed downloads before generating checksums.

## Distribution status

Status describes the channel. Verify the version served by each live listing separately when v6.7.2 ships.

| Status | Channel | Fee | Release check or next step |
|---|---|---:|---|
| Live | [Chrome Web Store](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma) | $5 once | Update the existing listing in the [developer dashboard](https://chrome.google.com/webstore/devconsole/). Check the Chromium ZIP, 128 px icon, 440×280 and 1400×560 promos, 1280×800 screenshots, localized copy and privacy fields. |
| Live | [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc) | $0 | Update the Chromium ZIP in [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login?ref=dd). Verify the 300×300 logo, localized keywords, screenshots and testing notes. |
| Submitted | [Firefox AMO](https://addons.mozilla.org/en-US/firefox/addon/islamic-tv-os/) | $0 | Monitor review in [Developer Hub](https://addons.mozilla.org/en-US/developers/). Keep the Firefox ZIP, matching source, build instructions, data declarations and localized listing ready. |
| Open PR | [WinGet #506263](https://github.com/microsoft/winget-pkgs/pull/506263) | $0 | Follow validation on the existing PR. [Regenerate and validate](winget/README.md) the version manifests against published installers for each update. |
| Live | [Islamicdevcoder/homebrew-tap](https://github.com/Islamicdevcoder/homebrew-tap) | $0 | Check the [Apple Silicon cask](homebrew/README.md) version and DMG SHA-256 after release automation runs. |
| Open PR | [webOS Homebrew Channel #412](https://github.com/webosbrew/apps-repo/pull/412) | $0 | Follow the existing review. Verify the [standalone IPK and manifest](webosbrew/README.md) on the latest release and test Developer Mode on a non-rooted LG TV. |
| To submit | [Amazon Appstore](https://developer.amazon.com/apps-and-games) (Fire TV) | $0 | Test D-pad navigation on Fire TV. Review Amazon’s update and permissions policies, prepare a suitable signed TV build, TV artwork, privacy details and localized copy. |
| To create | [AFTVnews Downloader Code](https://go.aftvnews.com/) | $0 | Point a code at the [stable TV APK](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk). Test the redirect in Downloader on Fire TV and verify the APK digest before sharing the code. |
| To submit | [AlternativeTo](https://alternativeto.net/) | $0 | Check for an existing entry, then supply the project URL, supported platforms, license, screenshots and [live demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1). |
| To submit | [Selfh.st](https://selfh.st/apps/) | $0 | Check directory eligibility for the self-hosted companion. Include setup instructions, supported hardware, license and repository link. |
| To submit | [IzzyOnDroid](https://codeberg.org/IzzyOnDroid/repodata/issues/new?template=.forgejo%2Fissue_template%2Fapp-inclusion-request.yaml) / [F-Droid](https://gitlab.com/fdroid/rfp/-/issues/new) | $0 | Prepare [separate Android submissions](izzyondroid/README.md) for the Android app + TV Remote and Android TV with English and Arabic metadata. |
| To test | [Obtainium](https://github.com/ImranR98/apps.obtainium.imranr.dev/compare) | $0 | Test both [one-tap imports](obtainium/README.md) against public APKs. A directory PR is optional. |
| To test | [Lively Wallpaper](https://github.com/lively-community/lively/discussions/new?category=share-your-wallpapers) | $0 | Import `islamic-tv-wallpaper.zip` in Lively (in addition to the Windows Desktop app’s built-in live wallpaper). Test pause and resume before sharing a preview and release link in the gallery. |

## Chrome Web Store Featured Badge & Enhanced Safe Browsing Trust

New Chrome Web Store developer accounts can temporarily trigger an Enhanced Safe Browsing caution prompt until store trust signals build up. Complete these steps after `v6.7.2` publishes:

- [ ] **Verify the project site in Google Search Console:** Claim `https://islamicdevcoder.github.io/islamic-tv-os/` in Search Console and link it as the official website in the Chrome Web Store Developer Dashboard.
- [ ] **Use a dedicated public support contact:** Replace any personal contact alias in the developer account profile with a dedicated project support address or public repository support URL (`https://github.com/Islamicdevcoder/islamic-tv-os/issues`).
- [ ] **Confirm store polish & localization:** Verify the packaged ZIP includes a crisp 128×128 transparent PNG icon, `_locales/en/messages.json` and `_locales/ar/messages.json`, `"permissions": []`, zero host permissions, and up-to-date 1280×800 screenshots + promo tiles.
- [ ] **Nominate for the Featured badge:** Once `v6.7.2` is live with clean policy compliance, submit the [Chrome Web Store One-Stop Featured nomination form](https://support.google.com/chrome_webstore/contact/one_stop_support) (select *My item* → *Nominate an extension for a Featured badge*).

After publication, open the [device chooser](../../app/get.html) in both languages and verify each public listing and download on a clean device. Archive final hashes, review notes and listing URLs for the next release.
