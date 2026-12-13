# Android inclusion · IzzyOnDroid and F-Droid

Submit each package separately. The included [Fastlane metadata](fastlane/metadata/android/en-US/) describes **Islamic TV Remote** (`com.islamic.tv.remote`). It needs a compatible TV companion on the same network. **Islamic TV OS for Android TV** (`com.islamic.tv.sanctuary`) is a separate standalone app. Use its [own copy](androidtv/fastlane/metadata/android/en-US/) for a TV submission.

## Before requesting inclusion

- Publish a stable, signed APK for each package on [GitHub Releases](https://github.com/Islamicdevcoder/islamic-tv-os/releases) with a matching source tag. Verify the package ID, signing certificate, increasing versionCode and exact build inputs. The phone release version can differ from the repository tag.
- Document SDK, build tools, JDK and offline dependencies for [Remote](../../../tools/build_android_apk.py) and [Android TV](../../../tools/build_android_tv.py). TV requires [standalone assets](../../../tools/build_standalone.py) first. Document an unsigned build path without private signing material for reproducible builds.
- Audit bundled binaries, fonts, images, media rights and network destinations. Explain Remote's LAN discovery, optional camera and location use, and companion-hosted interface. Review its APK updater and install permission with maintainers. Provide a store flavor without self-updates if required. Test fresh install, offline behavior and upgrade.

## Metadata and submission

Use the matching `fastlane/metadata/android/en-US/` tree in the source location agreed with the repository maintainer. These documentation examples are outside automatic discovery paths. For a monorepo, specify the metadata directory for each application. Keep `title.txt` within 30 characters and `short_description.txt` within 80. Add `images/icon.png`, device-specific screenshots in `images/phoneScreenshots/` or `images/tvScreenshots/` and `changelogs/<versionCode>.txt`. Use real Android captures.

1. **IzzyOnDroid** distributes developer-signed APKs. Review the [inclusion criteria](https://izzyondroid.org/contributing/NewAppInclusions/), search for an existing request, then open the [app inclusion form](https://codeberg.org/IzzyOnDroid/repodata/issues/new?template=.forgejo%2Fissue_template%2Fapp-inclusion-request.yaml) with source, license, APK, metadata path, build steps and privacy details.
2. **F-Droid** builds from source. Check its [inclusion policy](https://f-droid.org/docs/Inclusion_Policy/) and [submission guide](https://f-droid.org/docs/Submitting_to_F-Droid/). File a [packaging request](https://gitlab.com/fdroid/rfp/-/issues/new) or submit an [fdroiddata merge request](https://gitlab.com/fdroid/fdroiddata/-/merge_requests/new) with one metadata YAML per package and a reproducible build recipe. Declare applicable anti-features, including non-free network dependencies where relevant. Do not ship release keystores or depend on prebuilt APKs for this route.
