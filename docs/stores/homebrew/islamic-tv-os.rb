cask "islamic-tv-os" do
  version "6.3.1"
  # Verified against SHA256SUMS.txt and the GitHub asset digest of the v6.3.1 release.
  sha256 "7f5f14a1eba264bb44cdaf34a0bf029a08a66617cbae744522e0276cf85b8410"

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
