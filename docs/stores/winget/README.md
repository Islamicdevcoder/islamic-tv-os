# WinGet · Islamicdevcoder.IslamicTVOS

Use Python 3 with PyYAML and the Windows Package Manager. From the project root, run [the generator](../../../tools/gen_winget_manifest.py) with `--tag v5.1.2 --dry-run` to check the previous public release without writing files. It streams both x64 installers, verifies their length and any published GitHub SHA-256 digest, and prints three YAML documents. No installer runs.

1. After the [stable release](https://github.com/Islamicdevcoder/islamic-tv-os/releases) is public, run the generator with `--tag v5.3.0` (or specify a later stable tag). Both the NSIS per-user EXE and WiX machine MSI must be uploaded. The generator stops if either is missing.
2. The output is `dist/store-kit/winget/manifests/i/Islamicdevcoder/IslamicTVOS/<version>/`. Use `--output` to choose another parent of `manifests/`. Check the version, default English locale, installer URLs and hashes. Confirm the installed publisher, scopes, silent install and removal in a clean Windows VM. Record MSI product codes if required for matching.
3. Validate the **version directory** with WinGet's `validate --manifest` option. Copy only that directory into the corresponding path of a fork of [microsoft/winget-pkgs](https://github.com/microsoft/winget-pkgs/fork). Follow the active initial listing PR ([microsoft/winget-pkgs#506263](https://github.com/microsoft/winget-pkgs/pull/506263)) or open a [pull request](https://github.com/microsoft/winget-pkgs/compare) against `master` for subsequent versions and follow the validation bot.

Regenerate after any asset replacement. Never change a version by editing the URLs alone.
