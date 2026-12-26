# webOS Homebrew Channel · standalone web app

[Homebrew Channel PR #412](https://github.com/webosbrew/apps-repo/pull/412) is open. Follow that review for the existing submission. Use the standalone build for non-rooted TVs. It runs without the companion service. The full rooted launcher is a separate distribution.

The [local manifest](manifest.json) matches the [published v6.6.0 manifest](https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v6.6.0/com.islamic.tv.sanctuary.manifest.json). Its `ipkHash.sha256` was verified against the standalone IPK in that release. The [release workflow](../../../.github/workflows/release-desktop.yml) generates a manifest from the packaged IPK. Recheck the version and digest against the final asset after every rebuild.

1. Build `dist/standalone` with [build_standalone.py](../../../tools/build_standalone.py). Check its `appinfo.json` for `com.islamic.tv.sanctuary`, version `6.6.0` and main file `index.html`. Ensure the icon paths exist and work on the target webOS version.
2. In the webOS CLI, give `ares-package` the directory `dist/standalone` and output option `-o dist/store-kit/webosbrew`. Review any [requiredACG warning](https://webostv.developer.lge.com/develop/guides/acg-guide) for the target firmware. A standalone build that uses no Luna APIs may need an explicit empty array. Test the resulting `com.islamic.tv.sanctuary_6.6.0_all.ipk` on a developer-mode TV. Check cold launch, D-pad focus, Back, offline prayer times, media playback and removal.
3. Check that the final IPK's lowercase SHA-256 matches the 64 hex digits in `ipkHash.sha256`. Confirm that the IPK appears alongside the manifest named `com.islamic.tv.sanctuary.manifest.json` in the **same GitHub release**. The relative `ipkUrl` resolves there. Verify the public downloads and hash before submission. Keep both assets on every latest release.
4. In the existing PR, check `packages/com.islamic.tv.sanctuary.yml` against the entry below. Check the [submission rules](https://github.com/webosbrew/apps-repo#submit-your-application), include cleared TV screenshots, declare applicable [anti-features](https://repo.webosbrew.org/anti-features), disclose AI assistance and describe human review and on-device testing in the [pull request](https://github.com/webosbrew/apps-repo/pull/412).

```yaml
title: Islamic TV OS
iconUri: https://raw.githubusercontent.com/Islamicdevcoder/islamic-tv-os/main/server/mobile-assets/app-icon-512.png
manifestUrl: https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/com.islamic.tv.sanctuary.manifest.json
category: utility
pool: main
description: |
  View local prayer times, read daily reminders and browse Quran, Adhkar, Scholars and Live with your TV remote.
  Online pages and streams require internet access.
```

For each update, align the package ID and version, IPK name, tagged icon URL and digest. Recheck the latest-release URL after publication.
