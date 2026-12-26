cask "islamic-tv-os" do
  version "6.6.0"
  # Verified against the published Apple Silicon DMG and signed v6.6.0 release manifest.
  sha256 "bc0ffe488d0ac6557ba5e68383e719e434edaa3c8023a2c51d8eb3a6ce64376d"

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
