# Homebrew · Apple Silicon · v6.6.0

The [Islamicdevcoder/homebrew-tap](https://github.com/Islamicdevcoder/homebrew-tap) tap is live. The fully qualified install command is `brew install --cask islamicdevcoder/tap/islamic-tv-os`. Homebrew resolves the tap automatically. The [published cask](https://github.com/Islamicdevcoder/homebrew-tap/blob/main/Casks/islamic-tv-os.rb) determines which version installs.

## Release automation

On each `v*` tag, the [desktop release workflow](../../../.github/workflows/release-desktop.yml) updates the tap’s `Casks/islamic-tv-os.rb` version and SHA-256 from the Apple Silicon DMG when the repository secret `HOMEBREW_TAP_TOKEN` is configured. The token needs contents write access to the tap. If absent, CI skips the tap update and the previous cask stays available.

The [local example](islamic-tv-os.rb) and live cask were checked against the [v6.6.0 release](https://github.com/Islamicdevcoder/islamic-tv-os/releases/tag/v6.6.0). The SHA-256 of `Islamic.TV.OS_6.6.0_aarch64.dmg` matches the published checksums and signed update manifest.

After each release, verify the downloaded DMG before updating the example. If automation skipped or failed, update the version and verified digest together in the tap. Preserve the version interpolation in the URL.

## Mac verification

Audit the cask and check its style. On Apple Silicon, verify the mounted bundle name, signature and Gatekeeper result. Test a fresh install, launch, upgrade and removal. Publish the signing status with the release. Keep checksum verification enabled.
