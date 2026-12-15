# Homebrew · Apple Silicon · v5.3.0

The [Islamicdevcoder/homebrew-tap](https://github.com/Islamicdevcoder/homebrew-tap) tap is live. The fully qualified install command is `brew install --cask islamicdevcoder/tap/islamic-tv-os`. Homebrew resolves the tap automatically. The [published cask](https://github.com/Islamicdevcoder/homebrew-tap/blob/main/Casks/islamic-tv-os.rb) determines which version installs.

## Release automation

On each `v*` tag, the [desktop release workflow](../../../.github/workflows/release-desktop.yml) updates the tap’s `Casks/islamic-tv-os.rb` version and SHA-256 from the Apple Silicon DMG when the repository secret `HOMEBREW_TAP_TOKEN` is configured. The token needs contents write access to the tap. If absent, CI skips the tap update and the previous cask stays available.

For v5.3.0, verify that [GitHub Releases](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) serves `Islamic.TV.OS_5.3.0_aarch64.dmg` and that its SHA-256 matches both the published checksums and the live cask. If automation skipped or failed, update the version to `5.3.0` and the verified digest together in the tap. Preserve the version interpolation in the URL. The [local example](islamic-tv-os.rb) may lag the live tap.

## Mac verification

Audit the cask and check its style. On Apple Silicon, verify the mounted bundle name, signature and Gatekeeper result. Test a fresh install, launch, upgrade and removal. Publish the signing status with the release. Keep checksum verification enabled.
