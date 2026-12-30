cask "islamic-tv-os" do
  version "6.7.2"
  # Verified against the published Apple Silicon DMG and signed v6.7.2 release manifest.
  sha256 "dabb815e9777761cdbdb582a5f432b24a1d3f42e58d3dccd4e85793bb55e2faf"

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
