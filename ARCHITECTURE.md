# Islamic TV OS v6.7.3 — System architecture

The shared frontend runs on LG webOS with or without root, in a standalone Android TV APK, on desktop and in browsers. The [device picker](https://islamicdevcoder.github.io/islamic-tv-os/get.html) comes from `app/get.html`. The [Pages workflow](.github/workflows/pages.yml) publishes the standalone build, including the Arabic picker at `get.html?lang=ar`.

Prayer calculations and the 10-book library run locally. LG hardware controls and phone pairing use a LAN companion. Release checks, online media and weather use external services. Smart home integrations are optional.

---

## 1. LG webOS and Android Phone App

**Start with the standalone app.** The webOS package `com.islamic.tv.sanctuary_6.7.3_all.ipk` wraps the standalone build with `appinfo.json` and `index.html`. Install it through LG Developer Mode or an existing webOS Homebrew Channel. It runs alongside LG Home and needs no root, SSH, Glasshouse or companion. Developer Mode installations depend on the LG developer session remaining active.

**Optional rooted setup.** The diagram shows the Glasshouse deployment. Only this path runs the companion that provides USB access, hardware control, system-wide Adhan and Android TV Remote pairing.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                        LG webOS Smart TV (LAN)                          │
│                                                                         │
│  ┌────────────────────────────────────┐   loopback / LAN HTTP + SSE     │
│  │  Glasshouse Custom Home (:8080)    │ ◄──────────────────────────────┐│
│  │  app/index.html (Chromium WebView) │                                ││
│  │  - 6 Sections + Modals/Overlays    │                                ││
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
│           Unified Android Phone App & TV Remote Hub (v6.7.3)            │
│  - Full offline sanctuary (prayer times, 5 Adhan clips, Mushaf, books)  │
│  - Built-in LG TV Remote & Studio WebView + trusted-origin JS bridge    │
│  - QR Camera Scanner, GPS Sync, Haptics, Hardware Volume → TV Volume    │
│  - One-tap Wake-on-LAN and reconnect from standby                       │
│  - 2-Layer LAN OTA: live UI from TV (:8085/customize) + signed APK OTA  │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## 2. TV Launcher (`app/`)

### Core scripts in `app/index.html`
Glasshouse supplies `/assets/home-kit.js` (`window.Glasshouse`) on LG. The theme preloader `js/preboot.js` runs in `<head>` before the deferred application scripts.
1. `js/adhan.js` — Offline astronomical prayer calculation library (`window.adhan`).
2. `js/prayer.js` — **263 global cities**, **13 calculation methods**, region grouping, custom GPS coordinates, Hijri calendar & offset (`window.Prayer`).
3. `js/i18n.js` — **15 global languages** (RTL + LTR) with instant DOM binding (`window.IslamicI18n`).
4. `js/data.js` — Curated starter collections (Surahs, Juz pages, Reciters, Radios, Scholars, Satellite channels, 50 Adhkar) (`window.IslamicData`).
5. `js/library.js` & `js/library-loader.js` — Lazy JSON loader for **10 curated books / 851 deduplicated entries** (`app/assets/library/manifest.json` + `*.json`) with attribution (`ayah`, `hadith`, `hadith_qudsi`, `dua`, `dhikr`, `athar`, `scholar_quote`).
6. `js/card-layout.js` — Dynamic typography fitter (scales Home cards up to `86px` and Full-Screen Reading cards up to `104px` cleanly without overflow).
7. `js/qr-svg.js` — Offline local SVG QR code generator for instant phone pairing.
8. `js/tv-bridge.js` — Unified bridge to Glasshouse + Companion HTTP/SSE (`?client=launcher`), satellite tuner lookup, YouTube Ad-Free launch (`youtube.leanback.v4`), and weather/Mushaf/Tafsir APIs.
9. `js/audio-engine.js` — Synchronized audio controller delegating playback to the TV's `pulse-pcm` companion engine (with browser fallback for Standalone mode).
10. `js/mushaf-engine.js` — 604-page 2-page spread renderer, SVG verse highlight polygons, repeat modes (`×3`, `∞`, `Page`), **Hifz Masking** (`mHifzHide`), **Tafsir + Multi-Language Translation** tabs, and Khatmah tracker.
11. `js/themes.js` and `js/sections.js` — The one list of the five themes (names, main colours, first-run default) and the one list of the main sections. The TV dock, the phone's tab bar (`js/phone-shell.js`) and the Home tiles all read `sections.js`. `js/desktop-tabs.js` adds what only a computer's page has: the surah index, and content customisation in Settings.
12. `js/app.js` — Room router, D-Pad spatial focus manager, modal stack, settings persistence, Child Safe PIN guard, Full-Screen Reading Mode (with live GPU-composited countdown bar), Single-Dhikr Focus Ring, Masjid Board, Post-Adhan Dua, Cross-Room Prayer Banner, and fluid 16:9 / ultrawide canvas scaling.
13. `js/desktop-modes.js` — Desktop and browser integration for New Tab mode (`?newtab=1`, keeping search in the browser’s native address bar), Live Desktop Wallpaper (`?wallpaper=1` with `livelyPropertyListener` & `wallpaperPropertyListener`), Tauri v2 Desktop bridge (`?desktop=1`), offline PWA Service Worker registration (`sw.js`), and pointer-friendly PC hints.
14. `js/mobile-ux.js` and [`app/js/pwa-install.js`](app/js/pwa-install.js) — Phone controls, Android installation prompts, iOS Safari **Add to Home Screen** instructions and offline library checks. [`mobile-pwa.css`](app/css/mobile-pwa.css) provides the portrait layout.
15. [`app/js/ota-check.js`](app/js/ota-check.js) — Desktop and web release notifications. It skips LG, new tabs, extensions and wallpaper. The native TV APK omits this script.
16. `js/scholar-libraries.js` — **Scholars Hub** with curated scholar portraits/emblems, featured series showcase, weekly refreshed playlist catalogs (`app/assets/library/scholars/`) and a row of the latest videos. A rooted TV reads them through its companion; every other edition reads `latest.json` from the `latest-videos` branch, which `latest-videos.yml` refreshes every three hours.

### Reading, audio, Scholars Hub, Content Studio and prayer features in v6.7.3

- **Scholars Hub & Content Studio.** `app/js/scholar-libraries.js` renders curated scholar libraries with portraits, topic filters, and weekly refreshed YouTube catalogs (`app/assets/library/scholars/index.json` + per-scholar JSONs). The Local Content Studio (a page of Settings on computers, part of the Live room on phones) provides four tabs (Scholars, Sheikhs, Radios, Channels) with avatars, search, and hide/show/pin switches, localized across all 15 languages.
- **Library index.** [The source index](app/assets/library/manifest.json) lives at `app/assets/library/manifest.json`. [The MV3 builder](tools/build_extension.py) renames the packaged copy to `assets/library/catalog.json` so Chrome and Edge see only the extension’s root `manifest.json`. [The loader](app/js/library-loader.js) tries the catalog first in extensions and the manifest first elsewhere, then tries the alternate filename before falling back to bundled data.
- **Local Quran Audio.** `app/js/local-quran.js` maps numbered filenames (`001`–`114`) to surahs for offline MP3, M4A and OGG playback, including the sleep timer and Hifz repeat. Desktop, PWA and Android TV use files from a user-selected folder where the host supports selection. On rooted LG webOS, the companion exposes USB recitations through `/api/usb-quran`.
- **Full Ramadan Mode.** `app/js/ramadan-mode.js` uses the prayer schedule for a gradual Suhoor alarm and an automatic Iftar dua card at Maghrib. The Tarawih action opens the night’s juz in the Mushaf. The Khatmah tracker compares reading progress with a 30-day schedule.
- **Qibla and accessibility.** `Prayer.qibla(lat, lng)` calculates the bearing clockwise from true north for the selected location. `Prayer.qiblaInfo` adds a rounded degree value and compass direction for display on the Masjid Board and remote. `app/css/v53-features.css` styles the new controls. Simple Mode reduces motion and enlarges text for older readers.

### Timer continuity

The player saves the current surah, position and sleep choice before the Adhan. Choosing Off or another duration during the Adhan or dua updates that saved choice. When the page resumes a seekable surah itself, a fresh launcher report can show the end-of-surah setting on the Remote. That indicator expires and cannot authorize a native playback action. The companion still checks the active track before arming a native timer.

### Rooms & Overlays
- **Five common sections and a TV section on supported devices** (`app/js/sections.js`): Home (`home`) · Quran (`mushaf` + `audio`: recitations and local files) · Adhkar (`adhkar`) · Scholars (`youtube`) · Live (`channels`: the curated Islamic channels, then Quran radio; on a TV with a tuner they play from its own dish, elsewhere as online streams, and a stream that would leave the app asks first) · TV (`tv`: the tuner guide, installed apps and inputs, without repeating the curated list). TV appears only on a rooted LG and on Android TV. On a TV with a tuner, Home selects TV Broadcast at startup in both the normal and Simple modes. One press opens the tuner. Room ids are kept for saved state, deep links and the companion. The family's hidden section "channels" closes TV and the channels in Live, and "audio" closes the recitations and the radios in Live. Live itself closes when both are hidden.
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
- **Local HTTP/SSE endpoints:** Covers `/api/health`, `/api/audio/*`, `/api/adhan/*`, `/api/display/*`, `/api/power/*`, `/api/sleep/*`, `/api/mushaf/*`, `/api/offline/tafsir/*`, `/api/custom/*` (open, customizable lists of scholars, channels and radios, YouTube handle resolution and tuner lookup), `/api/remote/*`, `/api/fleet/*` (Multi-TV Sync + Wake-on-LAN), `/api/weather`, `/api/youtube/*`, `/api/mobile/*` (LAN APK OTA), and `/customize` (Mobile Web UI + PWA manifest + assets).

### Smart home and TV updates

[`server/smarthome.js`](server/smarthome.js) uses Node built-ins for MQTT 3.1.1 auto-discovery and HTTP/HTTPS webhooks. It publishes TV state and can trigger automations on Adhan, Night Dim and Screen Off. See [Home Assistant setup](docs/HOME_ASSISTANT.md) for broker permissions, topics and webhook examples.

Mobile Studio calls [`server/ota.js`](server/ota.js) through the companion. After initial deployment, the TV downloads and verifies `islamic-tv.zip` and the optional `Islamic-TV-Remote.apk` using the authenticated release manifest and checksums. It stages the files, backs up the companion, replaces the local files and uploads the launcher to Glasshouse on loopback. A separate worker restarts the service and automatically restores the companion backup if the health check fails. No PC or SSH session is needed for these updates.

| Method | Companion route | Behavior |
| --- | --- | --- |
| GET | `/api/usb-quran` | List USB tracks by surah with name, size and playback URL. LAN callers need the pairing PIN. |
| GET | `/api/usb-quran/stream?f=<id>` | Stream a listed track by its opaque identifier. Byte ranges allow seeking. |
| GET | `/api/smarthome` | Read status and configuration with secrets removed. |
| POST | `/api/smarthome` | Save MQTT and webhook settings. |
| POST | `/api/smarthome/test-mqtt` or `/api/smarthome/test-webhook` | Test the selected integration. |
| GET | `/api/system/ota/status` | Read the installed version and current update progress. |
| GET | `/api/system/ota/check` | Check the latest release. Add `?force=1` to refresh the result. |
| POST | `/api/system/ota/install` | Install the verified release. The companion emits `ota-progress` events over SSE. |

All POST routes above require the pairing PIN for LAN callers.

### Pairing and launcher events

When pairing is needed, the Remote can request approval on the TV. A request alone does not confirm pairing. Manual pairing can use the rate-limited `POST /api/remote/pair-prompt` to display the code on the TV. This endpoint returns status only. The launcher reads the PIN locally from `GET /api/custom`. LAN responses omit the pairing PIN and the Child Safe PIN (`safePin`), and protected LAN requests require `X-Studio-Pin`. The companion rate-limits incorrect attempts per client IP.

For `GET /api/audio/events?client=launcher`, the companion checks the socket’s remote address. Only loopback connections claiming the launcher role receive `remote-cmd` and `next-room` server-sent events (SSE). The pairing event signals the launcher to show the prompt without carrying the PIN.

---

## 4. Android apps

### Standalone Android TV APK v6.7.3

[`android-tv-app/`](android-tv-app/) packages the standalone frontend for Android TV, Google TV and Android-based Fire TV devices. The Leanback launcher banner opens a WebView backed by bundled files at `appassets.islamic.tv`. `MainActivity` maps native D-Pad, Back and media keys to the shared interface. The bundled library and prayer engine work offline without root or an LG companion.

`OtaUpdater` retrieves `Islamic-TV-AndroidTV.apk` and `SHA256SUMS.txt` from the release. It checks the digest, application identity, version and signing certificate before handing the APK to the Android installer for confirmation.

### Unified Android Phone App & TV Remote v6.7.3 (`android-app/` + `server/customize.html`)

- **Unified Native App (`MainActivity.java`, `Islamic-TV-Remote.apk` `v6.7.3`):** Combines the complete offline Islamic TV OS phone sanctuary (prayer times, five built-in Adhan recordings, offline Madinah Mushaf text via `phone.js`/`phone.css`, and bundled daily readings) with the built-in LG TV Remote & Multi-TV Sync Hub. Built with zero heavyweight frameworks via `tools/build_android_apk.py`, reading live `PackageInfo` versions for accurate LAN OTA detection.
- **Native JS bridge (`window.AndroidBridge`)** exposes `getAppVersionCode`, `getAppVersionName`, `haptic`, `requestGps`, `isNative`, `scanQr`, `wakeOnLan`, `setThemeColors`, `installApk`, `saveKnownTvs`, `connectIp`, `rescanLan` and the pairing and wake methods below. Sensitive operations check that the WebView is on the app’s local page or the current TV’s origin. Android validates downloaded APKs before installation.
  - `saveDevicePin(deviceId, pin)` stores a four-digit PIN in Android preferences under the TV’s persistent hexadecimal `deviceId` from `GET /api/health`. When DHCP changes the address, the app can restore pairing after rediscovering the TV.
  - `getSavedPin(deviceId)` returns the stored PIN or an empty string if the ID or PIN is invalid, the entry is missing or the caller fails the trust check.
  - `wakeAndConnect(mac, ip)` validates the MAC and LAN address, sends Wake-on-LAN packets and polls the companion. It opens `/customize` when the TV responds. A return value of `true` indicates valid inputs. It does not confirm a connection.
- **5-Tab Mobile UI (`server/customize.html`):** `Home` · `Remote` (D-Pad, Magic Touchpad, Numpad, Inputs, Hardware Volume Keys → TV Volume, Cold-Start WOL) · `Content Hub` (Channels with real tuner numbers, Scholars, Radios, JSON backup) · `Multi-TV Sync` · `Settings` (with synced 5-theme styling + Reading Mode, Mushaf, Adhan, GPS, Sleep Timer, QR, and Health sheets).

---

## 5. Desktop App, Browser Extension & Live Wallpaper (`desktop-app/` + `tools/`)

These targets share the standalone frontend built by `tools/build_standalone.py`.

- **Native desktop app** in [desktop-app](desktop-app/) uses Tauri v2. The tray shows the next prayer and supports background Adhan, notifications and startup. Windows wallpaper options from the toolbar, tray and Settings use the same sheet in the main window. Closing the sheet restores the previous keyboard target.
- **Desktop TV Remote** uses a separate Wry webview below a local navigation bar in the same native window. The main document stays loaded. The selected TV must have a private IPv4 address on the companion port. A reported device address that conflicts with the saved MAC requires reselection. The remote view can signal readiness and Back. It has no Tauri commands. The local bar handles offline status, retry and wake. Windows reuses the main WebView2 environment. Linux uses its own remote profile, so an upgrade may require pairing again.
- **Browser TV Remote** opens the chosen TV's controls in a regular tab with no opener. On desktop, the web app and New Tab extension ask for the local TV address and store the selection locally. They do not search the network or send wake packets. The desktop program has its own discovery and wake controls.
- **Browser New Tab Extension (`tools/build_extension.py`):** Packages Manifest V3 builds for Chrome/Edge (`islamic-tv-extension-chrome.zip`) and Firefox (`islamic-tv-extension-firefox.zip`) with `permissions: []`, zero inline scripts, weather disabled by default, and search kept in the browser’s native address bar.
- **Live Desktop Wallpaper (`tools/build_wallpaper.py`):** Packages `islamic-tv-wallpaper.zip` with `LivelyInfo.json` / `LivelyProperties.json` (Lively Wallpaper) and `project.json` (Wallpaper Engine) for clutter-free ambient desktop display with live theme, language, city, and night-dim controls.
- **Offline desktop and mobile PWA** ships `manifest.webmanifest` and `sw.js` via GitHub Pages. The service worker precaches the shell, prayer scripts and all 10 books (851 entries). It fetches known same-origin assets from the network first and falls back to their cached copies. Empty or partial responses are rejected. An incomplete core download leaves the previous worker active. A new worker activates automatically after installation.

### One-tag CI release pipeline and OTA verification

A single version tag such as `v6.7.3` starts the [release workflow](.github/workflows/release-desktop.yml). CI builds the web packages, desktop installers and standalone LG IPK. It builds and signs the Android TV and unified Android Phone/Remote v6.7.3 APKs when the Android signing credentials are present. Otherwise, both signed APKs must already be attached to that tag’s release. The packaging job validates the assets, builds the rooted LG launcher bundle and generates the update metadata.

| Release file | Consumer and verification |
| --- | --- |
| `SHA256SUMS.txt` | The LG companion and Android TV updater compare downloaded assets with their SHA-256 digests. Android also enforces app signing. |
| `update-manifest.json` | Records the version, tag, generation time, URLs, sizes and SHA-256 digests. The required detached Ed25519 signature is `update-manifest.json.sig`. |
| `com.islamic.tv.sanctuary.manifest.json` | The webOS Homebrew Channel manifest identifies the standalone IPK by relative URL and SHA-256 and declares `rootRequired: false`. |

CI requires the OTA signing identity to match the public key already trusted by the companion. The LG updater authenticates the exact manifest bytes, checks the release tag and version, then verifies each selected file's URL, size and SHA-256. A missing or invalid signature stops the update on pinned installations. The desktop updater uses its own pinned key and requires signed installer artifacts. Neither private key ships with the application.

The update channels are [Chrome Web Store](https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma), [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc), Firefox AMO, webOS Homebrew Channel, Android TV APK, Android Remote APK, the [macOS Homebrew tap](https://github.com/Islamicdevcoder/homebrew-tap) and WinGet. After the GitHub release is published, separate jobs submit the browser extensions, update the Homebrew cask and propose WinGet packages when their respective credentials are configured. Store approval and installation timing remain channel-specific. See the [distribution status](docs/stores/PUBLISHING_CHECKLIST.md) for pending listings.

The desktop and web checker queries GitHub’s latest stable release at most once a day during normal use. On the web it displays a dismissible download link to a matching installer or release page. The desktop app offers Update now, which downloads, verifies the signature, installs and reopens, never during an Adhan; the `.deb` package keeps the download link. Browser stores manage extension updates. See the [privacy policy](docs/stores/PRIVACY_POLICY.md) for details.

---

## 6. Developer & Deployment Tooling (`tools/`)

| Tool | Purpose |
|---|---|
| `tools/deploy.py` | Packages `islamic-tv.zip`, deploys the companion (including `smarthome.js` and `ota.js`) and launcher via SSH and Glasshouse, includes the signed APK if staged, verifies `:8085/api/health`, and rolls back on failure. |
| `tools/setup.py` | Guided interactive CLI installer. |
| [`tools/build_android_tv.py`](tools/build_android_tv.py) | Packages the standalone build as the signed `dist/Islamic-TV-AndroidTV.apk`. |
| `tools/build_android_apk.py` | Compiles and signs `dist/Islamic-TV-Remote.apk` using local JDK 11+ & Android SDK (`ISLAMIC_TV_KS_PASS` / gitignored `.keystore.env`). |
| `tools/build_standalone.py` | Bundles the zero-root offline PWA / standalone web edition (`sw.js`, `manifest.webmanifest`, `appinfo.json`). |
| `tools/build_extension.py` | Packages Chrome/Edge and Firefox Manifest V3 New Tab extensions from `dist/standalone/`. |
| `tools/build_wallpaper.py` | Packages Lively Wallpaper and Wallpaper Engine live desktop wallpaper archives from `dist/standalone/`. |
| `tools/preview.py` | Local HTTP preview server for fast browser testing. |
| `tools/qa_contrast.py` | Automated headless Chrome WCAG contrast guard across all 5 themes and rooms. |
