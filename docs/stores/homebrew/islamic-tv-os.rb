cask "islamic-tv-os" do
  version "6.1.0"
  # TODO(v6.1.0): paste the verified SHA-256 of Islamic.TV.OS_6.1.0_aarch64.dmg from the release SHA256SUMS.txt.
  sha256 "TODO-verified-sha256-of-Islamic.TV.OS_6.1.0_aarch64.dmg"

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
