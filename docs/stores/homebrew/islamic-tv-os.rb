cask "islamic-tv-os" do
  version "6.7.3"
  # Verified against the published Apple Silicon DMG and signed v6.7.3 release manifest.
  sha256 "2ee07774b1a38f19f254ff0bf1ba94c2bd51c9b46a5ce467fd470c5af48d867f"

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
