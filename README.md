<div align="center">

# Islamic TV OS

**A complete, calm, 100% local Islamic Home Launcher, Companion Engine, and Android Remote Hub for LG webOS Smart TVs**

[![Version](https://img.shields.io/badge/version-4.5.0-D4AF37?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-1E5B48?style=for-the-badge)](LICENSE)
[![Languages](https://img.shields.io/badge/languages-15-264653?style=for-the-badge)](#global-languages--prayer-engine)
[![Zero Cloud](https://img.shields.io/badge/privacy-100%25%20local-0D1829?style=for-the-badge)](#privacy--architecture)

**[العربية (Arabic README)](README.ar.md)** · **[AI One-Shot Setup Prompt](AI_SETUP_PROMPT.md)** · **[Architecture](ARCHITECTURE.md)** · **[Licenses & Credits](LICENSES.md)**

</div>

---

> **Want your AI coding assistant to install and configure everything for you automatically?**  
> Open **[AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md)**, copy the prompt into Claude Code, Codex, Cursor, or Antigravity, give it your TV's IP address, and let it walk you through setup from A to Z.

*(A full video walkthrough showcasing every screen, theme, and mobile feature is coming soon in Releases & here.)*

---

## What Is Islamic TV OS?

**Islamic TV OS** replaces the cluttered, ad-heavy default home screen of rooted **LG webOS TVs** with a serene, museum-grade Islamic sanctuary — paired with a local **Node.js TV Companion** and a lightweight **Native Android Remote & Multi-TV Sync App** (~220 KB) that runs completely on your home Wi-Fi with **zero cloud accounts, zero ads, and zero tracking**.

It also ships with a **Standalone Web Mode** (`tools/build_standalone.py`) that runs in any modern TV browser or desktop screen without root.

---

## Core Features

### 1. Home Sanctuary & Prayer Engine
- **263 global cities** across all continents + **13 prayer calculation methods** (Egyptian, Umm al-Qura, MWL, ISNA, Karachi, Diyanet, Tehran, Singapore, Kuwait, Qatar, Dubai, Moonsighting, and more) + **exact GPS coordinate sync** from the Android app.
- **Live Mihrab Clock & Countdown** with Hijri + Gregorian calendars, automatic Friday **Surah Al-Kahf** quick-launch pill, Ramadan Imsak/Iftar awareness, and **Eid Takbirat**.
- **Universal Adhan Engine:** Companion-driven Adhan across **Home, Live TV, HDMI, and YouTube**, with offline cached audio, selectable muezzins, Iqamah countdown, and optional **Wake-on-Prayer** panel activation.
- **Full-Screen Masjid Board Mode:** Turns your living room TV into a classic mosque prayer-times display board.

### 2. Interactive 604-Page Madinah Mushaf
- High-resolution **2-page open Mushaf spread** (Hafs) with verse-by-verse active highlighting and crisp Arabic calligraphy (`Scheherazade New`, `Amiri`, `Cairo`).
- **21 renowned reciters** with verse-level and surah-level playback, repeat modes (`×3`, `∞`, `Page`), and persistent bottom navigation.
- **Offline Caching:** One-click offline download for Mushaf pages and **Al-Tafsir al-Muyassar** (all 6,236 ayahs) directly into the TV's local companion cache.
- **Khatmah Tracker:** Tracks daily reading progress and syncs seamlessly across multiple household TVs.

### 3. Curated Islamic Rooms
- **Adhkar & Remembrances:** 6 structured collections (**50 remembrances** — Morning, Evening, After Prayer, Sleep with dedicated dark eye-care skin, Mosque, General) with interactive tasbih counters.
- **Classical Library:** 6 authentic collections (**366 curated entries**) plus **20 Ayah & Meaning** and **20 Hadith & Benefit** rotating sanctuary cards.
- **Quran Radio & Islamic Satellite TV:** **11 live Quran radios** and **8 Islamic TV channels** that automatically bind to your TV's real satellite/antenna tuner (zero internet needed when available!).
- **Scholars & Lectures:** **13 curated channels** launching directly into YouTube, fully customizable from the phone Content Hub.

### 4. Visual Polish, Accessibility & Family Protection
- **5 Synced Sanctuary Themes** (applied live across both TV and Mobile):
  1. **Royal Navy** (`royal-navy`) — Classic midnight blue & antique gold
  2. **Madinah Emerald** (`madinah-emerald`) — Deep emerald sanctuary
  3. **Makkah Kiswah** (`makkah-kiswah`) — Royal obsidian & Kiswah gold
  4. **Andalus Sand** (`andalus-sand`) — Warm daylight limestone & bronze
  5. **Damascus Twilight Teal** (`damascus-teal`) — Deep twilight teal & champagne gold
- **15 Global Languages (Full RTL + LTR):**  
  `العربية` · `English` · `Français` · `Türkçe` · `اردو` · `Bahasa Indonesia` · `বাংলা` · `Bahasa Melayu` · `Русский` · `Deutsch` · `中文` · `Español` · `فارسی` · `हिन्दी` · `Kiswahili`
- **3-State Display & Power Engine (`Active → Night Dim → Panel Off`):**
  - Real LG hardware panel backlight dimming in **Night Dim** mode (with quick Quran controls & deep-idle fade) and real **Panel Off** with audio still playing (e.g., Quran recitation at night!).
- **Accessibility & Family Modes:**
  - **Simple / Large-Print Mode** for elders and effortless D-pad navigation.
  - **Child Safe Mode** with 4-digit PIN protection across apps, HDMI inputs, and unrestricted satellite channels.
  - **First-Run Guided Setup Wizard** for language, location, calculation method, and theme.

### 5. Native Android Remote & Multi-TV Sync Hub (`v4.5.0`)
Works on any Android phone — **no IR blaster required**:
- **5-Tab Luxury Mobile UI:** `Home` · `Remote` · `Content Hub` · `Multi-TV Sync` · `Settings`
- **Full Wi-Fi TV Remote:** D-pad, Touchpad, Numpad, color keys, input switcher, panel off/Night Dim toggle, **Hardware Volume Keys → TV Volume**, haptic feedback, and **Wake-on-LAN** power-on.
- **Content Hub:** Add, reorder, hide, or map any of your TV's satellite channels (by channel number), custom Quran radio streams, or YouTube scholar channels from your phone.
- **Multi-TV Fleet Sync:** Link 2+ TVs in the same house and sync themes, settings, custom content, and Khatmah progress between rooms in one tap.
- **QR Code Pairing & Auto LAN Discovery:** Scan the TV's QR code or let the app auto-discover TVs on your Wi-Fi.
- **2-Layer Instant OTA Updates:**
  - *Layer 1:* UI updates load live from your TV companion (`no-store`) — zero reinstall needed.
  - *Layer 2:* Native APK updates self-prompt inside the app directly over your LAN.

---

## Hardware & Requirements

| Component | Requirement |
|---|---|
| **TV (Full Experience)** | Rooted **LG webOS TV** (tested on **webOS 25 / 2025 LG 55" UHD**, compatible with webOS 6–25 with **webOS Homebrew Channel** + **Glasshouse** custom launcher + SSH access) |
| **TV (No-Root Option)** | Any Smart TV / PC browser via `tools/build_standalone.py` |
| **Deployment PC** | Python 3.9+ and OpenSSH client (`ssh`) on Windows, macOS, or Linux |
| **Mobile App** | Android 8.0+ (APK available in Releases, or build locally with JDK 11+ & Android SDK) |

---

## Quick Start

### Option A: Automated Setup via AI Assistant (Recommended)
Copy the ready-made prompt from **[AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md)** into your AI coding agent and provide your TV's local IP address.

### Option B: Manual Deployment (Rooted LG webOS TV)

1. **Prerequisites on the TV:**
   - Root your LG TV via [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) (enable SSH & root boot scripts).
   - Install **[Glasshouse](https://github.com/rorygallagher2024/glasshouse)** so it serves on `http://<TV_IP>:8080`.
   - Configure SSH access to your TV (e.g., an `~/.ssh/config` host alias `lgtv`).

2. **Clone this repository:**
   ```bash
   git clone https://github.com/Islamicdevcoder/islamic-tv-os.git
   cd islamic-tv-os
   ```

3. **Deploy to your TV:**
   ```bash
   python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host lgtv --activate
   ```
   *(Tip: You can create a gitignored `.deploy.local.json` file with `{"glasshouse": "http://<TV_IP>:8080", "ssh_host": "lgtv"}` so future runs only need `python tools/deploy.py --activate`.)*

4. **Open the Mobile Remote:**
   - Install `Islamic-TV-Remote.apk` from the latest [GitHub Release](https://github.com/Islamicdevcoder/islamic-tv-os/releases), **or** open `http://<TV_IP>:8085/customize` in any phone browser (installable as a PWA!).
   - Scan the QR code shown in **TV Settings → Mobile Remote** to pair instantly.

### Option C: Build the Android APK Locally
Requires JDK 11+ (`javac`, `keytool`) and Android SDK (`ANDROID_HOME` or `ANDROID_SDK_ROOT`):
```bash
python tools/build_android_apk.py
```
Outputs a signed `dist/Islamic-TV-Remote.apk` (~220 KB). Set `ISLAMIC_TV_KS_PASS` (or create a local gitignored `.keystore.env`) to use your own persistent signing password so OTA upgrades preserve app data.

### Option D: Standalone Mode (No Root / Browser Preview)
```bash
python tools/build_standalone.py
python tools/preview.py
```

---

## Project Structure

```text
islamic-tv-os/
├── app/                     # TV Home Launcher (HTML/CSS/JS, 15 langs, 5 themes, Mushaf, Library)
│   ├── assets/              # Bundled WOFF2 Arabic fonts & bespoke WebP artwork
│   ├── css/                 # TV-optimized stylesheets (zero backdrop-filter, GPU-light)
│   └── js/                  # adhan.js, prayer.js, data.js, library.js, i18n.js, engines & app.js
├── server/
│   ├── companion.js         # Local Node.js TV daemon (port 8085): audio, Adhan, power, sync, cache
│   ├── customize.html       # 5-tab Mobile Remote & Multi-TV Hub UI (served live via OTA)
│   └── mobile-assets/       # Mobile hero artwork & launcher icons
├── android-app/             # Native Android wrapper (LAN discovery, GPS bridge, haptics, OTA)
├── screensaver/             # Optional webOS screensaver module
├── tools/
│   ├── deploy.py            # Atomic SSH + Glasshouse deployment & health verification
│   ├── setup.py             # Guided TV onboarding & diagnostics helper
│   ├── build_android_apk.py # Zero-Gradle native APK compiler & signer
│   ├── build_standalone.py  # Builds rootless browser bundle
│   ├── qa_contrast.py       # Automated 5-theme WCAG contrast verifier
│   └── preview.py           # Local dev preview server
├── ARCHITECTURE.md          # Module contracts & system architecture
├── AI_SETUP_PROMPT.md       # Bilingual one-shot AI setup guide
└── LICENSES.md              # Full third-party font, software & media attributions
```

---

## Privacy & Architecture

- **100% Local Control:** All settings, PINs, satellite channel mappings, and multi-TV sync stay strictly inside your home LAN.
- **No Accounts / No Analytics:** No cloud backend, no telemetry, no ads.
- **Security Hardening:** Child-lock PINs are restricted to loopback access; remote write actions require your TV's pairing PIN with rate limiting; atomic deployment rolls back automatically if health checks fail.

---

## Disclaimer & Credits

- This is an **independent open-source community project** and is not affiliated with, endorsed by, or connected to **LG Electronics Inc.**
- Rooting a Smart TV or replacing its home launcher is performed at your own discretion and responsibility.
- Built on top of wonderful open-source work including **Glasshouse**, **adhan-js**, **Afnon LG**, **SIL Open Fonts** (`Cairo`, `Amiri`, `Scheherazade New`), and public Quran/Tafsir resources — see **[LICENSES.md](LICENSES.md)** for full attributions and terms.

---

<div align="center">
Made with care for calm, purposeful homes. Released under the <a href="LICENSE">MIT License</a>.
</div>
