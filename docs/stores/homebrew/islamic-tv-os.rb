cask "islamic-tv-os" do
  version "6.7.1"
  # Verified against the published Apple Silicon DMG and signed v6.7.1 release manifest.
  sha256 "bbea80bc0a6f18a5ac21f5921b1ce60c66343a4f8fe2941332fdc71adcfaf799"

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
