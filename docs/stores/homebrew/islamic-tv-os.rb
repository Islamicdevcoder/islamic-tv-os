cask "islamic-tv-os" do
  version "6.3.2"
  # Verified against SHA256SUMS.txt and the GitHub asset digest of the v6.3.2 release.
  sha256 "60efacc63e0895540e37a0af0cbe88417350f3b83578bb55be6110688f22698c"

  url "https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v#{version}/Islamic.TV.OS_#{version}_aarch64.dmg"
  name "Islamic TV OS"
  desc "Prayer clock with Quran reading and daily reminders"
  homepage "https://github.com/Islamicdevcoder/islamic-tv-os"

  livecheck do
    url :url
    strategy :github_latest
  end

  depends_on arch: :arm64

  app "Islamic TV OS.app"
end
