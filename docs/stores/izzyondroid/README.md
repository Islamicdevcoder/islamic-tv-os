# Android inclusion · IzzyOnDroid and F-Droid

Submit each package separately. Both apps run independently. The Android app also includes a built-in TV Remote for TVs running the Islamic TV OS companion on the same network. Starting with `v6.0.0` (version code `60000`), both Android versions follow the main release tag. The Android app retains its original package ID and filename so existing remote users can upgrade.

| App | Package ID | Signed release asset | Fastlane copy |
|---|---|---|---|
| Islamic TV OS for Android TV | `com.islamic.tv.sanctuary` | `Islamic-TV-AndroidTV.apk` | [English](androidtv/fastlane/metadata/android/en-US/) · [العربية](androidtv/fastlane/metadata/android/ar/) |
| Islamic TV OS for Android phones | `com.islamic.tv.remote` | `Islamic-TV-Remote.apk` | [English](fastlane/metadata/android/en-US/) · [العربية](fastlane/metadata/android/ar/) |

## Before requesting inclusion

- Publish both signed APKs on the same stable [GitHub release](https://github.com/Islamicdevcoder/islamic-tv-os/releases). Verify the package IDs, matching signing certificates, increasing version codes and exact build inputs.
- Build the [standalone assets](../../../tools/build_standalone.py) before building either the [phone app](../../../tools/build_android_apk.py) or [Android TV app](../../../tools/build_android_tv.py). Document the SDK, build tools, JDK, offline dependencies and an unsigned build path for reproducible builds.
- Audit bundled binaries, fonts, images, media rights and network destinations. Explain the remote’s LAN discovery, optional camera and location use, and companion-hosted controls. Review the APK updater and install permission with maintainers. Provide a store flavor without self-updates if required. Test fresh install, offline behavior and upgrade.

## Metadata and submission

Use the matching `fastlane/metadata/android/` tree with both `en-US/` and `ar/` locales in the source location agreed with the repository maintainer. These documentation examples are outside automatic discovery paths. For a monorepo, specify the metadata directory for each application. Keep `title.txt` within 30 characters and `short_description.txt` within 80. Add `images/icon.png`, device-specific screenshots in `images/phoneScreenshots/` or `images/tvScreenshots/` and `changelogs/<versionCode>.txt`. Use real Android captures.

1. **IzzyOnDroid** distributes developer-signed APKs. Review the [inclusion criteria](https://izzyondroid.org/contributing/NewAppInclusions/), search for an existing request, then open the [app inclusion form](https://codeberg.org/IzzyOnDroid/repodata/issues/new?template=.forgejo%2Fissue_template%2Fapp-inclusion-request.yaml) with source, license, APK, metadata path, build steps and privacy details.
2. **F-Droid** builds from source. Check its [inclusion policy](https://f-droid.org/docs/Inclusion_Policy/) and [submission guide](https://f-droid.org/docs/Submitting_to_F-Droid/). File a [packaging request](https://gitlab.com/fdroid/rfp/-/issues/new) or submit an [fdroiddata merge request](https://gitlab.com/fdroid/fdroiddata/-/merge_requests/new) with one metadata YAML per package and a reproducible build recipe. Declare applicable anti-features, including non-free network dependencies where relevant. Do not ship release keystores or depend on prebuilt APKs for this route.
