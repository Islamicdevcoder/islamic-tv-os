<div align="center">

# Islamic TV OS

**A calm, power-optimized, 100% local Islamic Home Launcher, TV Companion Engine, and Native Android Remote Hub for LG webOS Smart TVs**

[![Version](https://img.shields.io/badge/version-5.0.0-D4AF37?style=for-the-badge)](https://github.com/Islamicdevcoder/islamic-tv-os/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-1E5B48?style=for-the-badge)](LICENSE)
[![Languages](https://img.shields.io/badge/languages-15-264653?style=for-the-badge)](#themes-languages--family-accessibility)
[![Zero Cloud](https://img.shields.io/badge/privacy-100%25%20local-0D1829?style=for-the-badge)](#privacy--architecture)

**[العربية (Arabic README)](README.ar.md)** · **[AI One-Shot Setup Prompt](AI_SETUP_PROMPT.md)** · **[Architecture](ARCHITECTURE.md)** · **[Licenses & Credits](LICENSES.md)**

<br />

<a href="https://github.com/Islamicdevcoder/islamic-tv-os/releases/download/v5.0.0/Islamic-TV-OS-Showcase-Final-Web.mp4">
  <img src="docs/showcase-poster.webp" alt="Watch the Full Islamic TV OS Showcase Video (1080p, 0% Music)" width="820" />
</a>

*Click above to watch/download the full 1080p showcase walkthrough (`2:52`, 0% music — TV launcher, 604-page Mushaf, 10-book reading mode, power optimization, and IR-free Android remote) · **[Download APK & Package in Releases](https://github.com/Islamicdevcoder/islamic-tv-os/releases/tag/v5.0.0)***

</div>

---

> **Want your AI coding assistant to handle everything from a brand-new TV to a customized home sanctuary?**  
> Open **[AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md)** and paste it into Claude Code, Codex, Cursor, or Antigravity. It checks your **TV model & webOS version**, tells you whether rooting is needed (or launches **No-Root Standalone Mode**), guides you step-by-step through **rooting, Homebrew Channel, SSH & Glasshouse**, deploys Islamic TV OS, and then offers an interactive menu to **remap physical TV remote buttons** (Netflix / Prime / Disney+ / Shahid / Apps / Alexa), install **Ad-Free YouTube**, enable **Glasshouse Adblock & telemetry blocking**, map satellite channels, customize scholars/radios/muezzins, and sync multiple TVs.

---

## What Is Islamic TV OS?

**Islamic TV OS (`v5.0.0`)** replaces the ad-heavy default home screen of rooted **LG webOS TVs** with a calm, deeply customizable Islamic sanctuary — paired with a local **Node.js TV Companion** and a lightweight **Native Android Remote & Multi-TV Sync App** (~220 KB) that runs completely on your home Wi-Fi with **zero cloud accounts, zero ads, and zero tracking**.

It also includes a **Standalone Web Mode** (`tools/build_standalone.py`) that runs in any modern Smart TV or desktop browser without root.

---

## Core Features

### 1. Home Sanctuary, Adaptive Cards & Full-Screen Contemplative Reading (`v5.0`)
- **Smart Adaptive Typography:** Each Ayah, Hadith, or scholarly reflection is dynamically measured and scaled to fill the reading surface cleanly for effortless 3-meter living-room legibility.
- **Full-Screen Contemplative Reading Mode:** Press **OK** (or click with Magic Remote / tap on your phone) to expand the Home card into a distraction-free 1920×1080 reading view with Previous/Next navigation, configurable auto-rotation (`15–120s`), book/source filtering, Favorites, and auto-hiding controls.
- **Calm Night Reading Palette:** Switch the reading card independently between **Match Theme**, **Warm Parchment**, and **Calm Night** (eye-care dark tones matched to all 5 themes) on both Home and Full-Screen Reading Mode — from either TV or phone.
- **Expanded Curated Islamic Library:** **10 classical collections** (**851 curated, deduplicated entries** across Qur'an Reflections, Tafsir al-Sa'di, Sahih al-Bukhari, Sahih Muslim, Riyad al-Salihin, Kitab al-Riqaq, Al-Nawawi's Forty, Al-Adab al-Mufrad, Hisn al-Muslim, and Ibn al-Qayyim's Al-Fawaid) with explicit content attribution (`ayah`, `hadith`, `athar`, `scholar_quote`), **Pinned Card on Home**, and lazy JSON loading for instant TV boot.
- **Live Home Companions:** Local **Live Weather** badge and a persistent cross-room **Now Playing Bar** so Quran recitation or radio stays controllable from any room.

### 2. Global Prayer Engine & Reliable Universal Adhan
- **263 global cities** + **13 prayer calculation methods** (Egyptian, Umm al-Qura, MWL, ISNA, Diyanet, Karachi, Tehran, Singapore, Kuwait, Qatar, Dubai, Moonsighting, etc.) + **exact GPS coordinate sync** from the Android app.
- **Live Mihrab Clock & Countdown** with Hijri + Gregorian calendars, automatic Friday **Surah Al-Kahf** pill, Ramadan awareness, and **Eid Takbirat**.
- **7-Day Self-Renewing Universal Adhan:** Companion-driven Adhan fires reliably across **Home, Live TV, HDMI, and YouTube**, regenerates its 7-day rolling schedule automatically even when the launcher stays covered, lets you choose your **Muezzin** (Makkah, Madinah, Al-Aqsa, Egypt, etc.) and per-prayer toggles (including Fajr Adhan), shows a **Cross-Room Prayer Approaching Banner**, displays the **Post-Adhan Dua** (Bukhari 614) automatically, supports **Iqamah countdowns**, and can wake the screen on prayer time.
- **Full-Screen Masjid Board Mode:** Transforms your TV into a classic mosque prayer-time display board.

### 3. Interactive 604-Page Madinah Mushaf
- High-resolution **2-page open Mushaf spread** (Hafs) with verse-by-verse active highlighting and local Arabic calligraphy (`Scheherazade New`, `Amiri`, `Cairo`).
- **Curated Renowned Reciters** with verse/surah playback, repeat modes (`×3`, `∞`, `Page`), **Hifz Memorization Masking Mode** (hide text to test memorization while listening), **Tafsir + Multi-Language Translation Tabs**, Night Mushaf, and persistent navigation.
- **Offline Caching:** One-click disk-aware offline download for all 604 Mushaf pages and **Al-Tafsir al-Muyassar** (all 6,236 ayahs).
- **Khatmah Tracker:** Tracks reading progress (including automatic Juz 30 completion) and syncs across multiple household TVs.

### 4. Your Content, Your Choice — Open Personalization From Your Phone
Islamic TV OS ships with **curated starter collections** so it works out of the box — and nothing is locked or limited to the defaults:
- **Scholars & Lectures:** Start with curated ad-free YouTube scholar channels, then **add any scholar or channel** (by YouTube URL, `@handle`, or channel ID with automatic avatar lookup) or hide built-in items anytime from your phone's **Content Hub**.
- **Satellite TV Channels (Zero Internet):** Reads your TV's real satellite/antenna tuner list, lets you search by channel number or broadcast name, map any channel to your Islamic TV room, and tune directly from the TV or phone with **zero internet usage**.
- **Quran Radio Streams:** Start with curated live Quran stations and **add any public Quran stream** from your phone, with instant TV preview, hide/restore controls, and JSON backup/import.
- **Adhkar & Single-Dhikr Focus Ring:** 6 structured collections (**50 remembrances** including Morning, Evening, After Prayer, and a dark eye-care Sleep Adhkar skin) plus a full-screen **Single-Dhikr Focus Overlay** with an interactive circular SVG Tasbih counter.

### 5. Power Optimization & Smart-TV Performance Engineering
Designed specifically for real Smart TV hardware so it stays cool, responsive, and energy-conscious during all-day household use:
- **Real LG Hardware Panel Control (`Active → Night Dim → Panel Off`):** Directly dims the TV's physical LED backlight in **Night Dim** (with configurable brightness & safe restoration journal), or turns the physical **Panel Off** while Quran recitation or radio continues playing cleanly via the native **`pulse-pcm`** companion audio engine (also solving muted WebView HTML5 audio).
- **Smart Sleep Timer & Screensaver Control:** Built-in **Sleep Timer** (by minutes or **at the End of the Current Surah**) from both Night Dim and Mobile; prevents intrusive default LG screensavers on Home, transitions smoothly into low-light Night Dim / Panel Off on idle, and supports hardware **Wake-on-Prayer** and **Wake-on-LAN**.
- **Lightweight webOS Rendering & Automated Contrast QA:** Zero CSS `backdrop-filter` or `blur()` on the TV launcher, GPU-light transforms, bounded Mushaf/Tafsir memory caches, debounced page turns, throttled idle timers, visible-only mobile polling, and an automated 5-theme WCAG contrast guard (`tools/qa_contrast.py`).
- **Hardware Remote Shortcuts (Islamic TV OS + Glasshouse):**
  - **Built into Islamic TV OS (`server/companion.js`):** The physical **`Apps`** button cycles the 3-state hardware power mode (`Active → Night Dim → Panel Off with Audio On`), and the **`Alexa`** button jumps straight back to Islamic TV Home from any external app (or cycles rooms when on Home).
  - **Powered by Glasshouse (`http://<TV_IP>:8080` → Remote Keys):** Remap branded streaming buttons (**Netflix, Prime Video, Disney+, Shahid**, etc.) to **Ad-Free YouTube**, **Satellite Live TV**, **Brightness Up/Down**, or any app — plus optional DNS Adblock and disabling heavy LG telemetry services. (Clearing `apps` and `alexa` in Glasshouse hands them cleanly to Islamic TV OS, and **[AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md)** lets your AI configure all of this for you!)

### 6. Themes, Languages & Family Accessibility
- **5 Synced Sanctuary Themes** (applied live across both TV and Mobile): `Royal Navy`, `Madinah Emerald`, `Makkah Kiswah`, `Andalus Sand` (Daylight), and `Damascus Twilight Teal`.
- **15 Global Languages (Full RTL + LTR):** `العربية` · `English` · `Français` · `Türkçe` · `اردو` · `Bahasa Indonesia` · `বাংলা` · `Bahasa Melayu` · `Русский` · `Deutsch` · `中文` · `Español` · `فارسی` · `हिन्दी` · `Kiswahili`.
- **Simple / Large-Print Mode for Elders** + **Child Safe Mode (4-digit PIN)** across apps, HDMI inputs, and satellite channels + **First-Run Guided Setup Wizard**.

### 7. Native Android Remote & Multi-TV Sync Hub (`v5.0.0` / APK `v1.4.0`)
Works on any Android phone — **no IR blaster required**:
- **5-Tab Mobile UI:** `Home` · `Remote` · `Content Hub` · `Multi-TV Sync` · `Settings`.
- **Full Wi-Fi TV Remote:** D-pad, Touchpad, Numpad, color keys, HDMI input switcher, Reading Mode controller, **Hardware Volume Keys → TV Volume**, haptic feedback, and **Cold-Start Wake-on-LAN** (works even when all TVs in the house are powered off!).
- **Multi-TV Fleet Sync:** Link 2+ TVs in your home and sync themes, settings, custom content, and Khatmah progress cleanly between rooms.
- **QR Code Pairing & 2-Layer LAN OTA Updates:** UI updates load live from your TV companion (`no-store`), while native APK updates prompt securely inside the app over your local network.

---

## Hardware & Requirements

| Component | Requirement |
|---|---|
| **TV (Full Experience)** | Rooted **LG webOS TV** (tested on **webOS 25 / 2025 LG 55" UHD**, compatible with webOS 6–25 with **webOS Homebrew Channel** + **Glasshouse** + SSH) |
| **TV (No-Root Option)** | Any Smart TV / PC browser via `tools/build_standalone.py` |
| **Deployment PC** | Python 3.9+ and OpenSSH client (`ssh`) on Windows, macOS, or Linux |
| **Mobile App** | Android 8.0+ (APK in Releases, or build locally with JDK 11+ & Android SDK) |

---

## Quick Start

### Option A: Automated Setup via AI Assistant (Recommended)
Copy the ready-made prompt from **[AI_SETUP_PROMPT.md](AI_SETUP_PROMPT.md)** into your AI coding agent and provide your TV's local IP address.

### Option B: Manual Deployment (Rooted LG webOS TV)
1. Install [webOS Homebrew Channel](https://github.com/webosbrew/webos-homebrew-channel) (enable SSH & root boot scripts) and **[Glasshouse](https://github.com/rorygallagher2024/glasshouse)** (`http://<TV_IP>:8080`).
2. Clone & deploy:
   ```bash
   git clone https://github.com/Islamicdevcoder/islamic-tv-os.git
   cd islamic-tv-os
   python tools/deploy.py --glasshouse http://<TV_IP>:8080 --ssh-host lgtv --activate
   ```
   *(Or run `python tools/setup.py` for guided onboarding.)*
3. Install `Islamic-TV-Remote.apk` from [GitHub Releases](https://github.com/Islamicdevcoder/islamic-tv-os/releases), or open `http://<TV_IP>:8085/customize` in any mobile browser (installable PWA) and scan the TV's QR code.

### Option C: Build the Android APK Locally
```bash
python tools/build_android_apk.py
```
Outputs a signed `dist/Islamic-TV-Remote.apk` (~220 KB). Set `ISLAMIC_TV_KS_PASS` (or a gitignored `.keystore.env`) for your own persistent signing key.

### Option D: Standalone Mode (No Root / Browser Preview)
```bash
python tools/build_standalone.py
python tools/preview.py
```

---

## Privacy & Architecture

- **100% Local Control:** Settings, PINs, satellite channel mappings, and multi-TV sync stay strictly inside your home LAN.
- **Hardened Native Bridge & Atomic Rollback:** Android bridge methods are restricted to the paired LAN companion origin; OTA APK downloads are validated before install; `deploy.py` atomically backs up and rolls back on health-check failure.

---

## Disclaimer & Credits

- Independent open-source community project — not affiliated with, endorsed by, or connected to **LG Electronics Inc.**
- Rooting a Smart TV or replacing its home launcher is performed at your own discretion and responsibility.
- Built on top of open-source work including **Glasshouse**, **adhan-js**, **Afnon LG**, **SIL Open Fonts** (`Cairo`, `Amiri`, `Scheherazade New`), and public Quran/Tafsir resources — see **[LICENSES.md](LICENSES.md)** for full attributions.

---

<div align="center">
Made with care for calm, purposeful homes. Released under the <a href="LICENSE">MIT License</a>.
</div>
