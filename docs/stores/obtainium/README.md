# Obtainium · one-tap imports

On Android with [Obtainium](https://github.com/ImranR98/Obtainium/releases) installed, open the link for your device and confirm the package ID before installing. The links use Obtainium's public redirect page, which has its own analytics. To avoid that site, use the `obtainium://app/` portion directly in a compatible client.

- [Add Islamic TV OS for Android phones](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.islamic.tv.remote%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FIslamicdevcoder%2Fislamic-tv-os%22%2C%22author%22%3A%22Islamicdevcoder%22%2C%22name%22%3A%22Islamic%20TV%20OS%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5EIslamic-TV-Remote%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22versionDetection%5C%22%3Atrue%7D%22%7D) · [inspect the JSON](islamic-tv-remote.json)
- [Add Islamic TV OS for Android TV](https://apps.obtainium.imranr.dev/redirect?r=obtainium://app/%7B%22id%22%3A%22com.islamic.tv.sanctuary%22%2C%22url%22%3A%22https%3A%2F%2Fgithub.com%2FIslamicdevcoder%2Fislamic-tv-os%22%2C%22author%22%3A%22Islamicdevcoder%22%2C%22name%22%3A%22Islamic%20TV%20OS%20for%20Android%20TV%22%2C%22preferredApkIndex%22%3A0%2C%22additionalSettings%22%3A%22%7B%5C%22includePrereleases%5C%22%3Afalse%2C%5C%22fallbackToOlderReleases%5C%22%3Atrue%2C%5C%22apkFilterRegEx%5C%22%3A%5C%22%5EIslamic-TV-AndroidTV%5C%5C%5C%5C.apk%24%5C%22%2C%5C%22autoApkFilterByArch%5C%22%3Afalse%2C%5C%22versionDetection%5C%22%3Atrue%7D%22%7D) · [inspect the JSON](islamic-tv-androidtv.json)

## Package and locale checks

The imports track the same repository. Verify each exact filename and Android ID before confirming installation. Use the shared Fastlane copy for localized directory listings. The import payloads keep stable app names across languages.

| APK | Android ID | Store copy |
|---|---|---|
| `Islamic-TV-AndroidTV.apk` | `com.islamic.tv.sanctuary` | [English](../izzyondroid/androidtv/fastlane/metadata/android/en-US/) · [العربية](../izzyondroid/androidtv/fastlane/metadata/android/ar/) |
| `Islamic-TV-Remote.apk` | `com.islamic.tv.remote` | [English](../izzyondroid/fastlane/metadata/android/en-US/) · [العربية](../izzyondroid/fastlane/metadata/android/ar/) |

The [phone backup](../../obtainium.json) and [TV backup](../../obtainium-tv.json) wrap the same respective app objects in an `apps` array for file import. Each one-tap import is an [Obtainium app payload](https://github.com/ImranR98/apps.obtainium.imranr.dev/blob/main/BADGING.md). The nested `additionalSettings` value is intentionally a JSON **string**. The filename filter accepts only its own signed stable APK. Starting with `v6.0.0` (version code `60000`), both apps match the stable GitHub release tag. The full Android app includes the built-in TV Remote and keeps its original package ID and APK filename. If you already track the remote in Obtainium, enable version detection in its settings to compare the installed version with the release tag.

Test both links against the final release and check signing continuity. If a payload changes, regenerate its link from the compact, URL-encoded JSON. A directory listing is optional. For one, check the [eligibility rules](https://github.com/ImranR98/apps.obtainium.imranr.dev/blob/main/CONTRIBUTING.md) and wrap each payload as a separate complex configuration.
