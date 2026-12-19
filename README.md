[English](README.md) · [العربية](README.ar.md) · [Français](docs/i18n/README.fr.md) · [Türkçe](docs/i18n/README.tr.md) · [اردو](docs/i18n/README.ur.md) · [Bahasa Indonesia](docs/i18n/README.id.md) · [বাংলা](docs/i18n/README.bn.md) · [Bahasa Melayu](docs/i18n/README.ms.md) · [Русский](docs/i18n/README.ru.md) · [Deutsch](docs/i18n/README.de.md) · [中文](docs/i18n/README.zh.md) · [Español](docs/i18n/README.es.md) · [فارسی](docs/i18n/README.fa.md) · [हिन्दी](docs/i18n/README.hi.md) · [Kiswahili](docs/i18n/README.sw.md)

<div align="center">

<img src="docs/hero-banner.webp" alt="Islamic TV OS on a television, a laptop and a phone, showing prayer times, the Mushaf and a daily verse" width="100%">

# Islamic TV OS

**Prayer times, the Qur’an and a daily reminder on every screen at home — free, private, with prayer times that work offline.**

[![Try Live Demo](https://img.shields.io/badge/Try%20Live%20Demo-%E2%96%B6-0d4a46?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en)
[![Download for Your Device](https://img.shields.io/badge/Download%20for%20Your%20Device-%E2%86%93-9a6b1f?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/get.html)

[![Version v6.3.0](https://img.shields.io/badge/version-v6.3.0-0d4a46?style=flat-square)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)
[![License MIT](https://img.shields.io/badge/license-MIT-9a6b1f?style=flat-square)](LICENSE)
![15 Languages](https://img.shields.io/badge/languages-15-465880?style=flat-square)
![Zero Telemetry](https://img.shields.io/badge/telemetry-zero-146c42?style=flat-square)
[![CI](https://img.shields.io/github/actions/workflow/status/Islamicdevcoder/islamic-tv-os/ci-verify.yml?branch=main&style=flat-square&label=CI)](https://github.com/Islamicdevcoder/islamic-tv-os/actions/workflows/ci-verify.yml)
[![Chrome Web Store](https://img.shields.io/badge/Chrome%20Web%20Store-Available-0d4a46?style=flat-square)](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma)
[![Microsoft Edge Add-ons](https://img.shields.io/badge/Edge%20Add--ons-Available-146c42?style=flat-square)](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc)

</div>

## Why families use it

- **Never miss a prayer.** Offline prayer times for 263 cities, the Adhan, an Iqamah countdown and a full-screen Masjid Board.
- **The Qur’an, beautifully.** The 604-page Madinah Mushaf with *Al-Tafsir al-Muyassar*, translations, Hifz mode and Khatmah tracking.
- **Authentic daily reminders.** 851 attributed readings from 10 books and collections, plus curated Qur’an radio and scholars’ lessons.
- **Calm and safe for every age.** No ads, no accounts, no tracking. Simple Mode for elders and a Child Safe PIN for little ones.
- **One home, every screen.** TV, computer, browser and phone, in 15 languages with right-to-left and left-to-right layouts.

## Watch the walkthrough · 2:52 · No music

https://github.com/user-attachments/assets/0939e22a-9741-4ccb-81b7-e089bf52b977

[Download the full video in 1080p (34 MB)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v5.0.0/Islamic-TV-OS-Showcase-Final-Web.mp4) · [Latest releases](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)

## Explore the screens

| On the TV | More ways to use it |
|:---:|:---:|
| ![Home screen with the next prayer and a reading card](docs/gallery/01-home-sanctuary.webp)<br>**See what’s next at a glance** | ![Mushaf with the tafsir panel open](docs/gallery/02-mushaf-tafsir.webp)<br>**Read a verse alongside its explanation** |
| ![Full-screen reading and book selection](docs/gallery/03-reading-10books.webp)<br>**Choose from 10 books and collections** | ![Prayer board and dhikr counter](docs/gallery/04-masjid-dhikr.webp)<br>**Display prayer times or focus on one dhikr** |
| ![Theme and language settings](docs/gallery/05-themes-languages.webp)<br>**Choose a theme and language for your home** | ![Android remote controls](docs/gallery/06-android-remote.webp)<br>**Control the TV from your phone** |

## What’s new in v6.3.0

- **Background audio for Scholars & 30-day Adhan on Android.** Scholar talks and Qur’an recitations keep playing smoothly in the background with a 60-second buffering watchdog and AudioFocus coordination, while native Adhan scheduling now covers 30 days ahead without dropping due prayers during refreshes.
- **Credential-free QR Family Sync & Nilesat Preset Pack.** Share household settings across non-rooted TVs, phones and browsers through a `#family=` fragment with zero PIN export, explicit import confirmation and full D-Pad support, alongside exact-first Nilesat family presets with OTA staging and rollback.
- **Deep security & LG TV standby hardening.** Every Android phone bridge method is protected by a per-launch token with an isolated YouTube origin and host-bound TV PINs; LG TVs reliably return to Active Standby after auto-woken Adhan with activity/foreground guards; and companion SSRF, CORS and MQTT boundaries are tightened.
- **Chromium 68, Desktop & 15-language parity.** Legacy CSS/JS fallbacks (`inset`, `Object.fromEntries`), Mushaf retry and rotation preservation, zero theme lint exceptions across 5 themes, native Desktop TV forgetting with subnet-aware Wake-on-LAN, Firefox optional `locationInfo` consent, reproducible `--unsigned` F-Droid APKs, and 1,013/1,013 translations in all 15 languages.

### What works without internet

| Where | Works offline | Needs internet |
|---|---|---|
| **Every edition** | Prayer times for 263 cities, the Masjid Board and the 851 readings from 10 books (in a browser after the first visit). Qur’an audio files you add yourself. | Radio and live streams, weather, and scholar videos, which open in YouTube. Scholar series lists are saved, so you can browse them offline. |
| **Android phone app** | Also the full Mushaf text in the Madinah page layout and five built-in Adhan recordings: Makkah, Madinah, Egypt, Al-Aqsa and Fajr. | Tafsir, translations and online recitations. |
| **Rooted LG TV with the companion** | Also the 604 Mushaf pages and *Al-Tafsir al-Muyassar* once downloaded, each Adhan recording after its first download, USB audio files and satellite or antenna channels. | Online recitations. |
| **Browser, desktop app, Android TV and LG without root** | Prayer times and the 10 books, as above. | The Adhan recording, Mushaf pages, tafsir and online recitations. |

### Introduced in v6.0

- **One Android app for everything.** `Islamic-TV-Remote.apk` is now the full Islamic TV OS app for your phone: offline prayer times, five built-in Adhan recordings, the Mushaf text and daily readings from 10 books, with tafsir, recitations and scholar videos online. The LG TV Remote is built in. Switch it on in one tap to find your TV on the home network, wake it with Wake-on-LAN and pair by QR code. It installs over the earlier Android Remote app.
- **A scholars hub worthy of the library.** Scholar portraits or channel emblems, a featured curated-series showcase and scholar playlists that refresh automatically every week.
- **A redesigned Local Content Studio.** Four clear tabs with avatars, search and tactile hide, show and pin switches.
- **A calmer, richer download page.** The [device picker](https://islamicdevcoder.github.io/islamic-tv-os/get.html) now sits on an architectural backdrop with gentle motion, and still makes zero external requests.

See the full [changelog](CHANGELOG.md).

## Install on your device

The easiest way is the **[device picker](https://islamicdevcoder.github.io/islamic-tv-os/get.html)**. It detects your device and offers the right download. Every option is free.

### My TV

| Device | Download | Notes |
|---|---|---|
| **Android TV · Google TV · Fire TV** (v6.3.0) | [`Islamic-TV-AndroidTV.apk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) · [Obtainium](https://raw.githubusercontent.com/Islamicdevcoder/islamic-tv-os/main/docs/obtainium-tv.json) | For the TV itself. No root. D-pad and Leanback launcher. The app updates itself with SHA-256 verification, or import the Obtainium JSON for automatic GitHub release updates. |
| **LG webOS Smart TV — No Root** | [`.ipk` from the latest release](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) | Install with LG Developer Mode ([webOS Dev Manager](https://github.com/webosbrew/dev-manager-desktop)) or the [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel). LG Home stays in place. |
| **Any Smart TV browser** | [Open the live app](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en) | Nothing to install. |
| **LG webOS — Rooted** | [`islamic-tv.zip`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/islamic-tv.zip) | Full home launcher and companion. See [advanced setup](#advanced-rooted-lg-webos) below. |

### My Computer

| Device | Download | Notes |
|---|---|---|
| **Windows 10 & 11 (64-bit)** | [`.exe` or `.msi`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) · [WinGet](docs/stores/winget/README.md) | System tray with the next prayer, background Adhan, launch at startup and `F11` ambient mode. Use the [manifest generator](tools/gen_winget_manifest.py) and the [WinGet guide](docs/stores/winget/README.md) to prepare the package. Once approved, install with `winget install Islamicdevcoder.IslamicTVOS`. |
| **macOS (Apple Silicon)** | [`.dmg`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) or Homebrew | `brew install --cask islamicdevcoder/tap/islamic-tv-os` |
| **Linux (64-bit)** | [`.AppImage` or `.deb`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) | Portable AppImage, or a deb package for Debian and Ubuntu. |
| **Live Wallpaper** | [`islamic-tv-wallpaper.zip`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/islamic-tv-wallpaper.zip) | For [Lively Wallpaper](https://www.rocksdanister.com/lively/) or Wallpaper Engine. Live theme, language and city controls. |

### My Browser

| Browser | Install | Notes |
|---|---|---|
| **Chrome · Brave · Opera** | [Chrome Web Store](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma) | A calm New Tab with zero permissions. Google may show its standard Enhanced Safe Browsing notice for new publishers. Choose **Continue to install**. |
| **Microsoft Edge** | [Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc) | The same New Tab from Microsoft’s store. |
| **Firefox** | [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/islamic-tv-os/) · [`islamic-tv-extension-firefox.zip`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/islamic-tv-extension-firefox.zip) | Install directly from Mozilla Add-ons, or sideload the signed ZIP. |
| **Any browser** | [Instant Browser Mode](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en) | Click **Install App** in Chrome or Edge to pin it as a desktop app. Prayer times and the 10 books then work offline. Preview the [New Tab](https://islamicdevcoder.github.io/islamic-tv-os/?newtab=1&lang=en) and [Wallpaper](https://islamicdevcoder.github.io/islamic-tv-os/?wallpaper=1&lang=en) modes. |

### My Phone

| Device | Download | Notes |
|---|---|---|
| **Android app — full app + built-in TV Remote** (v6.3.0) | [`Islamic-TV-Remote.apk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk) · [Obtainium](https://raw.githubusercontent.com/Islamicdevcoder/islamic-tv-os/main/docs/obtainium.json) | Android 8.0+. Prayer times, five built-in Adhan recordings, the Mushaf text and readings from 10 books work offline. Tafsir, recitations, radio and scholar videos need internet. Import [`docs/obtainium.json`](docs/obtainium.json) in [Obtainium](docs/stores/obtainium/README.md) for automatic updates. The LG TV Remote is optional: switch it on in one tap for home-network discovery, Wake-on-LAN and QR pairing. Installs over the earlier Android Remote app. |
| **iPhone & iPad** | [Open the app](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en) | Web app. In Safari, tap **Share**, then **Add to Home Screen**. After the first visit, all 10 books and the prayer engine work offline. The Adhan recording, Mushaf, tafsir and audio need internet. |

<details>
<summary><strong>Verify your downloads (SHA-256)</strong></summary>

Every release ships [`SHA256SUMS.txt`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/SHA256SUMS.txt). Save it next to your downloads and run this in that folder:

```sh
sha256sum --ignore-missing -c SHA256SUMS.txt
```

On macOS, use `shasum -a 256 --ignore-missing -c SHA256SUMS.txt`. On Windows, run `Get-FileHash <file> -Algorithm SHA256` in PowerShell and compare the result with the matching line.

</details>

### Advanced: rooted LG webOS

<details>
<summary><strong>Show the rooted LG setup steps</strong></summary>

A rooted LG TV can use Islamic TV OS as its full home screen. You get the Adhan over HDMI, Live TV and YouTube, real backlight dimming, Panel Off listening, satellite reception without internet, button remapping, and downloads of the Mushaf pages, tafsir and Adhan recordings for offline use.

1. **Check your TV.** Confirm your firmware with the [AI setup prompt](AI_SETUP_PROMPT.md). Paste it into Claude Code, Codex, Cursor or Antigravity in your project folder. On a rooted TV, enable root boot scripts and SSH in [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) and install [Glasshouse](https://github.com/rorygallagher2024/glasshouse) on port `8080`. The project targets webOS 6–25 and has been tested on webOS 25. Compatibility varies by model and firmware.
2. **Install from a computer.** Clone [the repository](https://github.com/Islamicdevcoder/islamic-tv-os) on Windows, macOS or Linux with Python 3.9+ and OpenSSH. Run [the guided installer](tools/setup.py), enter the TV’s LAN address or SSH alias, choose `preflight`, then run it again with `install` and enable Custom Home. For scripted installs, [deploy.py](tools/deploy.py) accepts `--glasshouse`, `--ssh-host` and `--activate`. In `http://<TV_IP>:8085/api/health`, look for `"ok":true` and `"audioBackend":"pulse-pcm"`.
3. **Pair your phone.** [Download the APK](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk) and scan the TV’s QR code, or open `http://<TV_IP>:8085/customize` in your phone browser. To build your own signed `dist/Islamic-TV-Remote.apk`, use [the APK builder](tools/build_android_apk.py) with JDK 11+, the Android SDK and `ISLAMIC_TV_KS_PASS` in your environment or private `.keystore.env`.

For example, if you cloned the project to `C:\Projects\islamic-tv-os`, open Windows Command Prompt and start the installer there. The `install` step replaces the launcher in Glasshouse’s `own` slot. Choose `uninstall` in the same tool to restore LG Home.

```bat
cd /d "C:\Projects\islamic-tv-os"
python tools/setup.py
```

To build packages yourself, see [build_extension.py](tools/build_extension.py), [build_wallpaper.py](tools/build_wallpaper.py) and [desktop-app/README.md](desktop-app/README.md).

</details>

## A closer look

### Read comfortably from across the room

Press **OK** on the Home card, click with the Magic Remote or tap on your phone. The text scales to fit the screen and the controls fade away. Turn pages yourself or advance every **15–120 seconds**. Filter by source, save favorites or pin one card to Home. Pick **Match Theme**, **Warm Parchment** or **Calm Night** independently of the rest of the screen.

The [library index](app/assets/library/manifest.json) lists all 10 books and collections: **851 distinct, attributed cards**. They include Qur’anic verses with brief explanations, reflections drawn from al-Sa‘di, Sahih al-Bukhari, Sahih Muslim, Riyad al-Salihin, Kitab al-Riqaq, al-Nawawi’s Forty, al-Adab al-Mufrad, supplications and remembrances, and selections from Ibn al-Qayyim and early scholars. In browser extension packages, the builder renames this file to `assets/library/catalog.json` to meet store rules against nested manifests.

### Follow the next prayer

Choose from **263 cities and 13 calculation methods**, or send GPS coordinates from Android. The clock shows the Hijri and Gregorian dates, a countdown, a Friday reminder for Surat al-Kahf, Ramadan information and Eid takbirat. The **Masjid Board** puts the timetable on the full screen and shows the exact Qibla bearing.

On LG, the companion renews a **seven-day Adhan schedule** even while you watch another input. Choose a muezzin, enable individual prayers including Fajr, set an Iqamah countdown and wake the display for prayer. After the Adhan, the dua narrated in Sahih al-Bukhari 614 appears.

### Read, memorize and resume

The **604-page Madinah Mushaf** in the Hafs narration shows facing pages and highlights the current verse. Repeat a verse three times, loop it or repeat a page. **Hifz** hides the text while you listen. Switch between tafsir, translations and night view, then resume your Khatmah on a linked TV. *Al-Tafsir al-Muyassar* covers all **6,236 verses**. Mushaf pages and tafsir load online. A rooted LG with the companion can download all 604 pages and the tafsir for offline use, and the Android phone app has the Mushaf text built in. Recitations always stream, unless you play your own audio files.

### Ramadan, local audio and smart homes

**Ramadan Mode** wakes you gently for Suhoor, shows the Iftar dua at Maghrib and opens tonight’s Tarawih juz in one tap. **Local Qur’an Audio** plays MP3, M4A and OGG files from a folder or USB drive, matching `001`–`114` filenames to surahs. The LG companion supports [Home Assistant](docs/HOME_ASSISTANT.md) through MQTT auto-discovery and webhooks for Adhan, Night Dim or Screen Off.

### Choose your own content from your phone

In **Content Hub**, add a scholar’s YouTube channel by URL, handle or ID, hide or restore suggestions, preview public Qur’an radio streams and back up your choices as JSON. Search the TV tuner by channel name or number and save satellite or antenna stations for direct viewing without internet. For daily adhkar, choose from 50 remembrances in six collections, or open a single dhikr with a circular tasbih counter.

### Listen with the panel off

**Apps** cycles through Active, Night Dim and Panel Off. Night Dim lowers the physical backlight and restores it later. With the panel off, the native `pulse-pcm` engine keeps recitation or radio playing. Set the sleep timer in minutes or **at the end of the current surah**. Bounded caches, idle timers and a [contrast check](tools/qa_contrast.py) keep the launcher light and readable.

### Make it work for the whole family

The first-run wizard offers **5 themes × 15 languages**. Royal Navy, Madinah Emerald, Makkah Kiswah, Andalus Sand and Damascus Twilight Teal sync across TV and phone. **Simple Mode** offers larger text and less motion for elders. A **four-digit Child Safe PIN** restricts apps, HDMI inputs and TV channels.

### One Android app, with the remote built in

Since **v6.0.0**, the Android app carries the full experience on your phone, with offline prayer times, Adhan recordings, Mushaf text and books, and the LG TV Remote is one tap away. Turn it on and the app finds your TV on the home network. Use the D-pad, touchpad, number and color keys, HDMI selector or your phone’s volume buttons. The pairing PIN pops up on the TV and is stored encrypted with the Android Keystore. The app remembers the TV even if its IP address changes. Wake it from standby with **Wake-on-LAN**, sync themes, content and Khatmah progress, and get signed APK updates over the LAN.

### For publishers and packagers

The Chrome, Edge and Firefox extensions require no API permissions (`permissions: []`). Firefox declares optional location sharing for weather. See the [publishing checklist](docs/stores/PUBLISHING_CHECKLIST.md), [privacy policy](docs/stores/PRIVACY_POLICY.md) and packaging resources for [WinGet](docs/stores/winget/README.md), [Homebrew](docs/stores/homebrew/README.md), [webOS Homebrew](docs/stores/webosbrew/README.md), [Obtainium](docs/stores/obtainium/README.md) and [IzzyOnDroid](docs/stores/izzyondroid/README.md).

## Privacy, architecture and credits

Control, settings, PINs, tuner mappings and multi-TV sync stay on your home network. No cloud account is required. The hosted demo, weather, online media, release checks and downloads use the internet. The Android bridge is restricted to the paired companion, and deployment can roll back if its health check fails.

This independent project is unaffiliated with LG Electronics. Rooting and replacing Home carry risks. Check compatibility before changing your TV. Thanks to Glasshouse, adhan-js, Afnon LG, the Qur’an and tafsir providers, and the creators of Cairo, Amiri and Scheherazade New.

[Architecture](ARCHITECTURE.md) · [Sources and acknowledgments](LICENSES.md) · [Changelog](CHANGELOG.md) · [MIT license](LICENSE)
