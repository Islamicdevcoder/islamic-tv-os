# webOS Homebrew Channel · standalone web app

Use the standalone build only. This package needs neither a rooted TV nor the separate companion service. The [manifest](manifest.json) contains the digest of the local 5.2.0 test package in `dist/store-kit/webosbrew/`. Recompute the digest for every rebuild, even for the same version.

1. Build `dist/standalone` with [build_standalone.py](../../../tools/build_standalone.py). Check its `appinfo.json` for `com.islamic.tv.sanctuary`, version `5.2.0` and main file `index.html`. Ensure the icon paths exist and work on the target webOS version.
2. In the webOS CLI, give `ares-package` the directory `dist/standalone` and output option `-o dist/store-kit/webosbrew`. Review any [requiredACG warning](https://webostv.developer.lge.com/develop/guides/acg-guide) for the target firmware. A standalone build that uses no Luna APIs may need an explicit empty array. Test the resulting `com.islamic.tv.sanctuary_5.2.0_all.ipk` on a developer-mode TV. Check cold launch, D-pad focus, Back, offline prayer times, media playback and removal.
3. Compute the final IPK's lowercase SHA-256 and insert its 64 hex digits in `ipkHash.sha256`. Publish the IPK alongside the completed template named `com.islamic.tv.sanctuary.manifest.json` in the **same GitHub release**. The relative `ipkUrl` resolves there. Verify the public downloads and hash before submission. Keep both assets on every latest release.
4. Fork [webosbrew/apps-repo](https://github.com/webosbrew/apps-repo/fork). Add `packages/com.islamic.tv.sanctuary.yml` using the entry below. Check the [submission rules](https://github.com/webosbrew/apps-repo#submit-your-application), include cleared TV screenshots, declare applicable [anti-features](https://repo.webosbrew.org/anti-features), disclose AI assistance and describe human review and on-device testing in the [pull request](https://github.com/webosbrew/apps-repo/compare).

```yaml
title: Islamic TV OS
iconUri: https://raw.githubusercontent.com/Islamicdevcoder/islamic-tv-os/main/server/mobile-assets/app-icon-512.png
manifestUrl: https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/com.islamic.tv.sanctuary.manifest.json
category: utility
pool: main
description: |
  View local prayer times, read daily reminders and open the Mushaf with your TV remote.
  Online pages and streams require internet access.
```

For each update, align the package ID and version, IPK name, tagged icon URL and digest. Recheck the latest-release URL after publication.
