# Islamic TV OS (`v5.1.2`) — System Architecture & Technical Reference

A 100% local, zero-cloud Islamic operating layer built for rooted **LG webOS Smart TVs** (webOS 6–25, 1920×1080 logical 16:9 viewport, D-Pad + Magic Remote + Color Keys), plus cross-platform **Windows/macOS/Linux Desktop App** (`desktop-app/`), **Chrome/Edge/Firefox New Tab Extension** (`tools/build_extension.py`), **Live Desktop Wallpaper** (`tools/build_wallpaper.py`), and an offline **Standalone PWA** (`tools/build_standalone.py`) with edge-to-edge ultrawide support.

---

## 1. High-Level Topology

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        LG webOS Smart TV (LAN)                          │
│                                                                         │
│  ┌────────────────────────────────────┐   loopback / LAN HTTP + SSE     │
│  │  Glasshouse Custom Home (:8080)    │ ◄──────────────────────────────┐│
│  │  app/index.html (Chromium WebView) │                                ││
│  │  - 5 Rooms + 9 Modals/Overlays     │                                ││
│  │  - 10-Book Lazy Library (851 cards)│                                ││
│  │  - 604-Page Madinah Mushaf + Hifz  │                                ││
│  │  - 5 Themes × 15 Languages         │                                ││
│  └────────────────────────────────────┘                                ││
│                     ▲                                                  ││
│                     │ Luna Bus / PulseAudio / File System              ││
│  ┌──────────────────┴────────────────────────────────────────────────┐ ││
│  │  Local Node.js Companion (/var/lib/islamic-tv/companion.js :8085) │◄┘│
│  │  - pulse-pcm Native Audio Engine (bypasses muted WebView audio)   │  │
│  │  - 7-Day Self-Renewing Universal Adhan Scheduler (all TV inputs)  │  │
│  │  - Real Hardware Display Control (Active → Night Dim → Panel Off) │  │
│  │  - Hardware Remote Key Listener (KEY_APPS, KEY_ALEXAVOICE)        │  │
│  │  - Offline Disk-Aware Cache (Mushaf 604p + 6,236-ayah Tafsir)     │  │
│  │  - Sleep Timer (minutes & end-of-surah) + Multi-TV Fleet Sync     │  │
│  │  - Serves Mobile Web UI (/customize) & Signed APK LAN OTA         │  │
│  └───────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────▲──────────────────────────────────────┘
                                   │ Home Wi-Fi LAN (Zero Cloud)
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                Native Android Remote & Sync Hub (v1.4.5)                │
│  - Thin native WebView shell + trusted-origin JS bridge (MainActivity)  │
│  - QR Camera Scanner, GPS Sync, Haptics, Hardware Volume → TV Volume    │
│  - One-tap Wake-on-LAN and reconnect from standby                       │
│  - 2-Layer LAN OTA: live UI from TV (:8085/customize) + signed APK OTA  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. TV Launcher (`app/`)

### Script Load Order (`app/index.html`)
Glasshouse injects `/assets/home-kit.js` (`window.Glasshouse`) first in `<head>`. Application scripts then load in order:
1. `js/adhan.js` — Offline astronomical prayer calculation library (`window.adhan`).
2. `js/prayer.js` — **263 global cities**, **13 calculation methods**, region grouping, custom GPS coordinates, Hijri calendar & offset (`window.Prayer`).
3. `js/i18n.js` — **15 global languages** (RTL + LTR, 219 keys each) with instant DOM binding (`window.IslamicI18n`).
4. `js/data.js` — Curated starter collections (Surahs, Juz pages, Reciters, Radios, Scholars, Satellite channels, 50 Adhkar) (`window.IslamicData`).
5. `js/library.js` & `js/library-loader.js` — Lazy JSON loader for **10 curated books / 851 deduplicated entries** (`app/assets/library/manifest.json` + `*.json`) with attribution (`ayah`, `hadith`, `hadith_qudsi`, `dua`, `dhikr`, `athar`, `scholar_quote`).
6. `js/card-layout.js` — Dynamic typography fitter (scales Home cards up to `86px` and Full-Screen Reading cards up to `104px` cleanly without overflow).
7. `js/qr-svg.js` — Offline local SVG QR code generator for instant phone pairing.
8. `js/tv-bridge.js` — Unified bridge to Glasshouse + Companion HTTP/SSE (`?client=launcher`), satellite tuner lookup, YouTube Ad-Free launch (`youtube.leanback.v4`), and weather/Mushaf/Tafsir APIs.
9. `js/audio-engine.js` — Synchronized audio controller delegating playback to the TV's `pulse-pcm` companion engine (with browser fallback for Standalone mode).
10. `js/mushaf-engine.js` — 604-page 2-page spread renderer, SVG verse highlight polygons, repeat modes (`×3`, `∞`, `Page`), **Hifz Masking** (`mHifzHide`), **Tafsir + Multi-Language Translation** tabs, and Khatmah tracker.
11. `js/app.js` — Room router, D-Pad spatial focus manager, modal stack, settings persistence, Child Safe PIN guard, Full-Screen Reading Mode (with live GPU-composited countdown bar), Single-Dhikr Focus Ring, Masjid Board, Post-Adhan Dua, Cross-Room Prayer Banner, and fluid 16:9 / ultrawide canvas scaling.
12. `js/preboot.js` & `js/desktop-modes.js` — CSP-compliant (zero inline script) theme preloader + desktop/browser surface layer powering New Tab search (`?newtab=1`), Live Desktop Wallpaper (`?wallpaper=1` with `livelyPropertyListener` & `wallpaperPropertyListener`), Tauri v2 Desktop bridge (`?desktop=1`), offline PWA Service Worker registration (`sw.js`), and pointer-friendly PC hints.

### Rooms & Overlays
- **5 Rooms:** `home` · `mushaf` · `youtube` (Scholars) · `audio` (Quran Radios, Full-Surah Recitations & Adhkar) · `channels` (Zero-Internet Satellite TV & Apps).
- **Overlays & Modals:** `reading-modal` (Full-Screen Contemplative Reading), `books-modal` (10 Books + Favorites), `masjid-overlay` (Masjid Board), `night-dim-overlay` (Active Clock + Quran Controls + Sleep Timer), `dhikr-focus` (Single-Dhikr Focus with circular SVG Tasbih counter), `khatmah-modal`, `settings-modal`, `wizard-modal` (First-Run 4-step Onboarding), `pin-modal` (Child Safe Mode), `post-adhan-dua` (Bukhari 614), `prayer-banner` (Cross-Room Approaching Prayer Alert).

### Performance & Theme Engineering
- **5 Themes:** `royal-navy`, `madinah-emerald`, `makkah-kiswah`, `andalus-sand`, `damascus-teal` — plus independent **Card Palettes** (`auto`, `parchment`, `night`) for Home and Full-Screen Reading.
- **Zero `backdrop-filter` / `blur()`** anywhere in TV CSS (`app/css/*.css`) for smooth 60fps rendering on TV SoCs.
- **Automated Contrast QA (`tools/qa_contrast.py`):** Headless Chrome verifier enforcing WCAG contrast across all 5 themes, rooms, modals, and focus states (`0` failures).

---

## 3. TV Companion Server (`server/companion.js`)

Runs as a single lightweight Node.js daemon installed by `tools/deploy.py` to `/var/lib/islamic-tv/` with boot hook `/var/lib/webosbrew/init.d/95-islamic-tv-companion` (listening on `:8085`).

### Key Subsystems
- **Audio Backend (`pulse-pcm`):** Streams Quran recitations, live radios, Adhan, and Eid Takbirat directly through native PulseAudio PCM on the TV, solving the Glasshouse WebView muted HTML5 `<audio>` issue while keeping playback alive when the screen panel is off.
- **Universal 7-Day Adhan Scheduler:** Stores a self-renewing 7-day rolling schedule (`prayers-schedule.json`), caches muezzin audio offline, fires reliably across **Home, Live TV, HDMI, and YouTube**, and deduplicates so reopening Home never double-plays.
- **Hardware Display & Power Controller (`DisplayCtrl` & `PowerSaverCtrl`):** Manages real LG LED backlight dimming (`Active → Night Dim → Panel Off`) with a crash-safe brightness restoration journal, prevents stock LG screensavers on Home, and supports **Wake-on-Prayer**.
- **Hardware Remote Key Watcher (`watchRemoteKeys`):** Watches `/var/log/messages` (`NL_BUTTON_CLICK`) for `KEY_APPS` (cycles the 3-state hardware power mode) and `KEY_ALEXAVOICE` (returns to Islamic TV Home from any app or cycles rooms). Works alongside **Glasshouse Remote Keys** (`/var/lib/tvweb/remotekeys.json`) which remaps branded buttons (`Netflix`, `Prime Video`, `Disney+`, `Shahid`, etc.).
- **Offline Storage Manager:** Disk-space-aware downloader with safe atomic writes for all 604 Mushaf pages and all 6,236 ayahs of Al-Tafsir al-Muyassar.
- **50 Local HTTP/SSE Endpoints:** Covers `/api/health`, `/api/audio/*`, `/api/adhan/*`, `/api/display/*`, `/api/power/*`, `/api/sleep/*`, `/api/mushaf/*`, `/api/offline/tafsir/*`, `/api/custom/*` (up to 500 custom items + YouTube handle resolver + live satellite channel tuner list), `/api/remote/*`, `/api/fleet/*` (Multi-TV Sync + Wake-on-LAN), `/api/weather`, `/api/youtube/*`, `/api/mobile/*` (LAN APK OTA), and `/customize` (Mobile Web UI + PWA manifest + assets).

### Pairing and launcher events

When pairing is needed, the remote automatically calls `POST /api/remote/pair-prompt` to display the pairing PIN on the TV. This rate-limited request returns status only. The launcher reads the PIN locally from `GET /api/custom`. LAN responses omit the pairing PIN and the Child Safe PIN (`safePin`), and protected LAN requests require `X-Studio-Pin`. The companion rate-limits incorrect attempts per client IP.

For `GET /api/audio/events?client=launcher`, the companion checks the socket’s remote address. Only loopback connections claiming the launcher role receive `remote-cmd` and `next-room` server-sent events (SSE). The pairing event signals the launcher to show the prompt without carrying the PIN.

---

## 4. Native Android Remote & Multi-TV Hub (`android-app/` + `server/customize.html`)

- **Thin Native Shell (`MainActivity.java`, APK `v1.4.5`):** Built with zero heavyweight frameworks via `tools/build_android_apk.py`, reading live `PackageInfo` versions for accurate LAN OTA detection.
- **Native JS bridge (`window.AndroidBridge`)** exposes `getAppVersionCode`, `getAppVersionName`, `haptic`, `requestGps`, `isNative`, `scanQr`, `wakeOnLan`, `setThemeColors`, `installApk`, `saveKnownTvs`, `connectIp`, `rescanLan` and the pairing and wake methods below. Sensitive operations check that the WebView is on the app’s local page or the current TV’s origin. Android validates downloaded APKs before installation.
  - `saveDevicePin(deviceId, pin)` stores a four-digit PIN in Android preferences under the TV’s persistent hexadecimal `deviceId` from `GET /api/health`. When DHCP changes the address, the app can restore pairing after rediscovering the TV.
  - `getSavedPin(deviceId)` returns the stored PIN or an empty string if the ID or PIN is invalid, the entry is missing or the caller fails the trust check.
  - `wakeAndConnect(mac, ip)` validates the MAC and LAN address, sends Wake-on-LAN packets and polls the companion. It opens `/customize` when the TV responds. A return value of `true` indicates valid inputs. It does not confirm a connection.
- **5-Tab Mobile UI (`server/customize.html`):** `Home` · `Remote` (D-Pad, Magic Touchpad, Numpad, Inputs, Hardware Volume Keys → TV Volume, Cold-Start WOL) · `Content Hub` (Channels with real tuner numbers, Scholars, Radios, JSON backup) · `Multi-TV Sync` · `Settings` (with synced 5-theme styling + Reading Mode, Mushaf, Adhan, GPS, Sleep Timer, QR, and Health sheets).

---

## 5. Desktop App, Browser Extension & Live Wallpaper (`desktop-app/` + `tools/`)

All non-TV targets share the exact same single-source-of-truth frontend built by `tools/build_standalone.py`:

- **Native Desktop App (`desktop-app/` — Tauri v2):** Lightweight Rust/WebView shell (`~4 MB` Windows NSIS installer, plus `.msi`, macOS `.dmg`, Linux `.deb`/`.AppImage` built automatically by `.github/workflows/release-desktop.yml`). Includes System Tray with live next-prayer tooltip, minimize-to-tray background Adhan & native OS prayer notifications, launch-at-startup (`--minimized`), single-instance lock, `F11` fullscreen ambient mode, and `desktop:tray-hidden` animation pausing (~0% GPU when hidden).
- **Browser New Tab Extension (`tools/build_extension.py`):** Packages Manifest V3 builds for Chrome/Edge (`islamic-tv-extension-chrome.zip`) and Firefox (`islamic-tv-extension-firefox.zip`) with zero invasive permissions, zero inline scripts, and a theme-matched switchable web search bar (`/` shortcut).
- **Live Desktop Wallpaper (`tools/build_wallpaper.py`):** Packages `islamic-tv-wallpaper.zip` with `LivelyInfo.json` / `LivelyProperties.json` (Lively Wallpaper) and `project.json` (Wallpaper Engine) for clutter-free ambient desktop display with live theme, language, city, and night-dim controls.
- **Offline Desktop & Mobile PWA (`tools/build_standalone.py`)** ships `manifest.webmanifest` and a **Network-First** Service Worker (`sw.js`) via `.github/workflows/pages.yml`. Same-origin GET requests fall back to the cache if the network fetch fails. A **non-zero-byte guard** checks response bodies before precaching or updating cached assets, so an empty response cannot overwrite a working copy.

---

## 6. Developer & Deployment Tooling (`tools/`)

| Tool | Purpose |
|---|---|
| `tools/deploy.py` | Packages `islamic-tv.zip`, deploys the companion and launcher via SSH and Glasshouse, includes the signed APK if staged, verifies `:8085/api/health`, and rolls back on failure. |
| `tools/setup.py` | Guided interactive CLI installer. |
| `tools/build_android_apk.py` | Compiles and signs `dist/Islamic-TV-Remote.apk` using local JDK 11+ & Android SDK (`ISLAMIC_TV_KS_PASS` / gitignored `.keystore.env`). |
| `tools/build_standalone.py` | Bundles the zero-root offline PWA / standalone web edition (`sw.js`, `manifest.webmanifest`, `appinfo.json`). |
| `tools/build_extension.py` | Packages Chrome/Edge and Firefox Manifest V3 New Tab extensions from `dist/standalone/`. |
| `tools/build_wallpaper.py` | Packages Lively Wallpaper and Wallpaper Engine live desktop wallpaper archives from `dist/standalone/`. |
| `tools/preview.py` | Local HTTP preview server for fast browser testing. |
| `tools/qa_contrast.py` | Automated headless Chrome WCAG contrast guard across all 5 themes and rooms. |
