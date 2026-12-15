[English](README.md) · [العربية](README.ar.md) · [Français](docs/i18n/README.fr.md) · [Türkçe](docs/i18n/README.tr.md) · [اردو](docs/i18n/README.ur.md) · [Bahasa Indonesia](docs/i18n/README.id.md) · [বাংলা](docs/i18n/README.bn.md) · [Bahasa Melayu](docs/i18n/README.ms.md) · [Русский](docs/i18n/README.ru.md) · [Deutsch](docs/i18n/README.de.md) · [中文](docs/i18n/README.zh.md) · [Español](docs/i18n/README.es.md) · [فارسی](docs/i18n/README.fa.md) · [हिन्दी](docs/i18n/README.hi.md) · [Kiswahili](docs/i18n/README.sw.md)

# Islamic TV OS

Read the Qur’an, follow prayer times and listen to recitations on your TV. On a compatible LG webOS TV, Islamic TV OS can also become your home screen, with a local companion service and an Android remote.

[![Live demo ▶](https://img.shields.io/badge/Live%20demo-%E2%96%B6-13795B?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en)
[![Version v5.4.0](https://img.shields.io/badge/Version-v5.4.0-1B3554?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)
[![Android Remote v1.4.7](https://img.shields.io/badge/Android%20Remote-v1.4.7-297342?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk)
[![Android TV APK v5.4.0](https://img.shields.io/badge/Android%20TV%20APK-v5.4.0-08665B?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk)
![Languages 15](https://img.shields.io/badge/Languages-15-465880?style=for-the-badge)
![Local control 100%](https://img.shields.io/badge/Local%20control-100%25-08665B?style=for-the-badge)
[![License MIT](https://img.shields.io/badge/License-MIT-775511?style=for-the-badge)](LICENSE)

> **[Try the live demo in one click](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en)**
>
> The browser demo adapts to smartphones in portrait mode and to widescreen PC and TV displays. No installation or root access required. Select the reading card and press **OK** to go full screen.

[![Choose your device →](https://img.shields.io/badge/Choose%20your%20device-%E2%86%92-126457?style=for-the-badge)](https://islamicdevcoder.github.io/islamic-tv-os/get.html)
[![Chrome Web Store LIVE](https://img.shields.io/badge/Chrome%20Web%20Store-LIVE-146C42?style=for-the-badge)](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma)
[![Microsoft Edge Add-ons LIVE](https://img.shields.io/badge/Microsoft%20Edge%20Add--ons-LIVE-096692?style=for-the-badge)](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc)
[![macOS Homebrew Tap LIVE](https://img.shields.io/badge/macOS%20Homebrew%20Tap-LIVE-795016?style=for-the-badge)](https://github.com/Islamicdevcoder/homebrew-tap)

macOS (Apple Silicon) · `brew install --cask islamicdevcoder/tap/islamic-tv-os`

> **[Zero-to-Hero AI Setup Prompt](AI_SETUP_PROMPT.md)**
>
> Paste the English or Arabic prompt into Claude Code, Codex, Cursor or Antigravity in your project folder. For LG webOS, the assistant starts with the standalone `.ipk` and checks whether your firmware supports the optional rooted Glasshouse setup. You can remap buttons, install Ad-Free YouTube, set up ad blocking, choose a muezzin and sync your TVs.

## Watch the walkthrough · 2:52 · No music

https://github.com/user-attachments/assets/0939e22a-9741-4ccb-81b7-e089bf52b977

[Download the full video in 1080p (34 MB)](https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v5.0.0/Islamic-TV-OS-Showcase-Final-Web.mp4) · [Latest releases and TV package](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)

## Explore the screens

| On the TV | More ways to use it |
|:---:|:---:|
| ![Home screen with the next prayer and a reading card](docs/gallery/01-home-sanctuary.webp)<br>**See what’s next at a glance** | ![Mushaf with the tafsir panel open](docs/gallery/02-mushaf-tafsir.webp)<br>**Read a verse alongside its explanation** |
| ![Full-screen reading and book selection](docs/gallery/03-reading-10books.webp)<br>**Choose from 10 books and collections** | ![Prayer board and dhikr counter](docs/gallery/04-masjid-dhikr.webp)<br>**Display prayer times or focus on one dhikr** |
| ![Theme and language settings](docs/gallery/05-themes-languages.webp)<br>**Choose a theme and language for your home** | ![Android remote controls](docs/gallery/06-android-remote.webp)<br>**Control the TV from your phone** |

## How you can run it

| Mode | What you need | What you can do |
|---|---|---|
| **Android TV / Google TV / Fire TV** | [APK v5.3.0](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) · No root required | D-Pad · Leanback · OTA (SHA-256) |
| **Live demo / Desktop PWA** | Any Smart TV, PC or tablet with a modern browser. No root. | Installable offline PWA with the Madinah Mushaf, Hifz masking, tafsir and translations, 15 languages, prayer times for 263 cities, 851 cards from 10 books, the Masjid Board, adhkar and Qur’an radio. |
| **Native Desktop App** | Windows, macOS or Linux ([Tauri v2 installers](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest)). | Lightweight native app with System Tray, background Adhan & OS prayer notifications, launch at startup, fullscreen ambient mode (`F11`) and near-zero GPU use when minimized. |
| **Browser New Tab Extension** | [Chrome Web Store](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma), [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc) or ZIPs (`islamic-tv-extension-*.zip`, Manifest V3, zero permissions). | Replaces every new tab with the calm prayer & reading dashboard while search stays in your browser’s native address bar (zero permissions required). |
| **Live Desktop Wallpaper** | Free open-source [Lively Wallpaper](https://www.rocksdanister.com/lively/) or Wallpaper Engine (`islamic-tv-wallpaper.zip`). | Turns your desktop background into a clutter-free live prayer-time & rotating ayah/hadith wallpaper with live theme, language and city controls. |
| **LG webOS (No Root `.ipk`)** | Developer Mode or [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) | Read offline and check prayer times in a standalone app. LG Home stays in place. |
| **Rooted LG webOS** | Compatible firmware, Homebrew Channel, SSH and Glasshouse. | A replacement Home screen, universal Adhan over HDMI, Live TV and YouTube, real backlight dimming, Panel Off, internet-free satellite reception, physical button remapping and offline caching. |
| **Android Remote v1.4.6** | Android 8.0+ and a TV running the companion on the same home network. No IR required. | Pair by QR code, control playback and volume, wake a TV from standby, manage content and sync multiple TVs. |

## What’s in v5.3.0

- **Local Quran Audio.** Choose a folder on desktop, in the PWA or on Android TV, or use a USB drive on rooted LG webOS. Play MP3, M4A and OGG files offline. The player matches filenames numbered `001`–`114` to surahs and supports a sleep timer and Hifz repeat.
- **Full Ramadan Mode.** Wake up gradually for Suhoor. At Maghrib, the Iftar dua card appears automatically. Open tonight’s Tarawih juz in the Mushaf with one tap and track your daily pace for a 30-day Khatmah.
- **Qibla and accessibility.** The Masjid Board and remote show the exact Qibla bearing in degrees from north. Simple Mode reduces motion and enlarges text for older readers.
- **Verified OTA updates.** A single tag triggers zero-touch packaging for Chrome Web Store, Microsoft Edge Add-ons, Firefox AMO, webOS Homebrew Channel (`manifest.json`), Android TV APK, Android Remote APK (v1.4.6), macOS Homebrew Tap and WinGet. Firefox AMO, webOS Homebrew and WinGet are pending review. Your device may still ask you to confirm installation.
- **Android TV, Google TV and Fire TV.** Install [`Islamic-TV-AndroidTV.apk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-AndroidTV.apk) without root. Launch the app from its Leanback banner and use your remote’s D-Pad. All 851 entries and prayer calculations work offline. The built-in OTA updater verifies the APK with SHA-256.
- **Over-the-air (OTA) updates.** After initial setup, update your LG TV with one tap in Mobile Studio, without a PC or SSH. The TV verifies SHA-256 checksums before updating the Glasshouse launcher, the companion and, when available, the Remote APK. If the companion fails to restart, the TV automatically restores its previous version. Android Remote updates over the LAN. Desktop and web users get release notifications. A service worker updates the mobile PWA automatically.
- **[Home Assistant](docs/HOME_ASSISTANT.md) and smart homes.** The LG companion supports MQTT 3.1.1 auto-discovery without extra dependencies. Use HTTP/HTTPS webhooks to trigger automations for Adhan, Night Dim or Screen Off.
- **Offline mobile PWA.** Open [the demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en) on iOS or Android and choose **Add to Home Screen**. The portrait layout is designed for phones. Once cached, all 10 books (851 entries) and the prayer engine work offline.
- **Publishing kit.** The Chrome, Edge and Firefox New Tab extensions request no permissions (`permissions: []`). See the [publishing checklist](docs/stores/PUBLISHING_CHECKLIST.md) and [privacy policy](docs/stores/PRIVACY_POLICY.md) for store submissions, plus manifests and packaging resources for [WinGet](docs/stores/winget/README.md), [Homebrew](docs/stores/homebrew/README.md), [webOS Homebrew](docs/stores/webosbrew/README.md), [Obtainium](docs/stores/obtainium/README.md) and [IzzyOnDroid](docs/stores/izzyondroid/README.md).

### Read comfortably from across the room

Press **OK** on the Home card, click with the Magic Remote or tap on your phone. The text scales to fit the screen and the controls fade away. Turn pages yourself or advance every **15–120 seconds**. Filter by source, save favorites or pin one card to Home. Pick **Match Theme**, **Warm Parchment** or **Calm Night** independently of the rest of the screen.

The [library index](app/assets/library/manifest.json) lists all 10 books and collections. In Manifest V3 (MV3) extension packages, the builder renames `app/assets/library/manifest.json` to `assets/library/catalog.json` to meet Chrome Web Store and Microsoft Edge Add-ons rules against nested manifests.

The collections contain **851 distinct, attributed cards**. They include Qur’anic verses with brief explanations, reflections drawn from al-Sa‘di, Sahih al-Bukhari, Sahih Muslim, Riyad al-Salihin, Kitab al-Riqaq, al-Nawawi’s Forty, al-Adab al-Mufrad, supplications and remembrances, and selections from Ibn al-Qayyim and early scholars. Home also shows local weather and playback controls that follow you between sections.

### Follow the next prayer

Choose from **263 cities and 13 calculation methods**, or send GPS coordinates from Android. The clock shows the Hijri and Gregorian dates, a countdown, a Friday reminder for Surat al-Kahf, Ramadan information and Eid takbirat. The **Masjid Board** puts the timetable on the full screen.

On LG, the companion renews a **seven-day Adhan schedule** even while you watch another input. Choose a muezzin, enable individual prayers including Fajr, set an Iqamah countdown and wake the display for prayer. An advance banner appears across sections, followed after the Adhan by the dua narrated in Sahih al-Bukhari 614.

### Read, memorize and resume

The **604-page Madinah Mushaf** in the Hafs narration shows facing pages and highlights the current verse. Repeat a verse three times, loop it or repeat a page. **Hifz** hides the text while you listen. Switch between tafsir, translations and night view, then resume your Khatmah on a linked TV. The companion checks free space before caching all pages and *Al-Tafsir al-Muyassar* for **6,236 verses**.

### Choose your own content from your phone

In **Content Hub**, add a scholar’s YouTube channel by URL, handle or ID, hide or restore suggestions, preview public Qur’an radio streams and back up your choices as JSON. Search the TV tuner by channel name or number and save satellite or antenna stations for direct viewing without internet. For daily adhkar, choose from 50 remembrances in six collections, including a dark bedtime view, or open a single dhikr with a circular tasbih counter.

### Listen with the panel off

**Apps** cycles through Active, Night Dim and Panel Off. Night Dim lowers the physical backlight and saves its previous level for restoration. With the panel off, the native `pulse-pcm` engine keeps recitation or radio playing. Set the sleep timer in minutes or **at the end of the current surah**. **Alexa** returns to Home from an app or cycles through sections on Home.

Leave `apps` and `alexa` blank in Glasshouse **Remote Keys** for the companion to handle them. Assign Netflix, Prime Video, Disney+ or Shahid to an app, live television or brightness controls. Glasshouse also offers DNS ad blocking and telemetry controls. Bounded caches, idle timers and a [contrast check](tools/qa_contrast.py) help keep the launcher light and readable.

### Make it work for the whole family

The first-run wizard offers **5 themes × 15 languages**, with right-to-left and left-to-right layouts. Royal Navy, Madinah Emerald, Makkah Kiswah, Andalus Sand and Damascus Twilight Teal sync across TV and phone. **Simple Mode** offers larger text for elders. A **four-digit Child Safe PIN** restricts apps, HDMI inputs and TV channels.

### Use your Android phone as the remote

The native **v1.4.6** app has Home, Remote, Content Hub, Multi-TV Sync and Settings tabs. Use the D-pad, touchpad, number and color keys, HDMI selector or your phone’s volume buttons. The pairing PIN pops up automatically on the TV. The app remembers the TV even if DHCP changes its IP address. Tap once to wake it from standby with **Wake-on-LAN**. Sync settings, themes, content and Khatmah progress. The interface loads from the TV, and the app offers signed APK updates over the LAN.

## Quick start

1. **LG webOS (No Root)** · Install the standalone [`.ipk`](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) package through Developer Mode or an existing webOS Homebrew Channel. Open it from LG Home and test the D-pad.
2. **Browser & Desktop PWA.** [Open the demo](https://islamicdevcoder.github.io/islamic-tv-os/?demo=1&lang=en) and click **Install App** in Chrome/Edge to pin it as an offline desktop app. Or try [New Tab preview](https://islamicdevcoder.github.io/islamic-tv-os/?newtab=1&lang=en) and [Wallpaper preview](https://islamicdevcoder.github.io/islamic-tv-os/?wallpaper=1&lang=en).
3. **Desktop App, New Tab Extension & Live Wallpaper.** Download ready-to-use packages from [Latest Releases](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest) (Windows `.exe`/`.msi`, macOS `.dmg`, Linux `.AppImage`/`.deb`, Chrome/Edge & Firefox `.zip`, and Lively/Wallpaper Engine `.zip`) — or build them locally with [build_extension.py](tools/build_extension.py), [build_wallpaper.py](tools/build_wallpaper.py), and [desktop-app/README.md](desktop-app/README.md).

### Optional LG setup with root and Glasshouse

1. **LG TV.** Check your exact firmware first with the [AI setup prompt](AI_SETUP_PROMPT.md). On a rooted TV, enable root boot scripts and SSH in [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) and install [Glasshouse](https://github.com/rorygallagher2024/glasshouse) on port `8080`. The project targets webOS 6–25 and has been tested on webOS 25. Compatibility varies by model and firmware.
2. **Install from a computer.** Clone [the repository](https://github.com/Islamicdevcoder/islamic-tv-os) on Windows, macOS or Linux with Python 3.9+ and OpenSSH. Run [the guided installer](tools/setup.py) with Python, enter the TV’s LAN address or SSH alias, choose `preflight`, then run it again with `install` and enable Custom Home. For scripted installs, [deploy.py](tools/deploy.py) accepts `--glasshouse`, `--ssh-host` and `--activate`. In `http://<TV_IP>:8085/api/health`, look for `"ok":true` and `"audioBackend":"pulse-pcm"`.
3. **Pair your phone.** [Download the APK](https://github.com/Islamicdevcoder/islamic-tv-os/releases/latest/download/Islamic-TV-Remote.apk) and scan the TV’s QR code, or open `http://<TV_IP>:8085/customize` in your phone browser as a PWA. To build your own signed `dist/Islamic-TV-Remote.apk`, use [the APK builder](tools/build_android_apk.py) with JDK 11+, the Android SDK and `ISLAMIC_TV_KS_PASS` in your environment or private `.keystore.env`.

For example, if you cloned the project to `C:\Projects\islamic-tv-os`, open Windows Command Prompt and start the installer there. The `install` step replaces the launcher in Glasshouse’s `own` slot. Choose `uninstall` in the same tool to restore LG Home.

```bat
cd /d "C:\Projects\islamic-tv-os"
python tools/setup.py
```

## Privacy, architecture and credits

Control, settings, PINs, tuner mappings and multi-TV sync stay on your home network. No cloud account is required. The hosted demo, weather, online media, release checks and downloads use the internet. The Android bridge is restricted to the paired companion, and deployment can roll back if its health check fails.

This independent project is unaffiliated with LG Electronics. Rooting and replacing Home carry risks. Check compatibility before changing your TV. Thanks to Glasshouse, adhan-js, Afnon LG, the Qur’an and tafsir providers, and the creators of Cairo, Amiri and Scheherazade New.

[Architecture](ARCHITECTURE.md) · [Sources and acknowledgments](LICENSES.md) · [MIT license](LICENSE)
