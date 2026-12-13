# Homebrew tap · Apple silicon

**One-time setup** — [create the public homebrew-tap repository](https://github.com/new?name=homebrew-tap&visibility=public) under `Islamicdevcoder` with [this cask](islamic-tv-os.rb) at `Casks/islamic-tv-os.rb` on the default branch. Homebrew automatically resolves the fully qualified cask name `Islamicdevcoder/tap/islamic-tv-os`. No central submission or separate tap registration is needed.

The cask pins the published **5.1.2** ARM64 DMG and its SHA-256. For 5.2.0, first publish `Islamic.TV.OS_5.2.0_aarch64.dmg`, then replace both the version and checksum with the values verified from that download. Keep the version interpolation in the URL. Never disable checksum verification.

On an Apple silicon Mac, verify the mounted bundle name, signature and Gatekeeper result, run Homebrew's cask audit and style checks, then test installation, launch and removal from the tap. An unsigned build may be blocked by macOS. Publish signing status with the release.
