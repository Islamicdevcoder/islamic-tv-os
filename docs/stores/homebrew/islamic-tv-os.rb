cask "islamic-tv-os" do
  version "5.1.2"
  sha256 "972007ad017bc92bd27cb1e50c2c271998367f5a3a4a6dd4b31c0067fc5f4010"

  url "https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v#{version}/Islamic.TV.OS_#{version}_aarch64.dmg"
  name "Islamic TV OS"
  desc "Prayer clock with Quran reading and daily reminders"
  homepage "https://github.com/Islamicdevcoder/islamic-tv-os"

  depends_on arch: :arm64

  app "Islamic TV OS.app"
end
