# Changelog

All notable changes to **Islamic TV OS** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [6.0.1] - 2026-12-15

### Added
- **App-Wide In-Place Audio Play/Stop Toggles & Global Mini Now-Playing Bar:** Every radio card, Scholar Library radio button, Full-Surah recitation button, Local Quran track, and Night Dim quick radio now toggles directly between Play and Stop (`■ إيقاف` / `■ Stop`) right where you started it — plus a floating global Now-Playing Stop/Pause bar (`#global-np`) appears above the dock in every room outside Home.
- **16:9 YouTube Episode Thumbnails Inside Playlists:** Every episode row inside Scholar Libraries now displays its crisp 16:9 YouTube video thumbnail with episode number badge, hover play ring, and offline fallback artwork, along with accurate "Back to series" navigation labels.
- **Complete Official YouTube Playlists Auto-Discovery (`tools/build_scholar_library.py`):** Expanded the 7 live scholar libraries from 183 to **1,067 full official playlists (29,129 verified episodes)** across Ahmed Al-Sayed, Mohammed Khairy (Ayat Center), Othman Al-Khamis, Ibn Uthaymeen, Tim Humble, Assim Al-Hakeem, and Mufti Menk — with automatic weekly discovery of both new episodes and brand-new playlists.

### Fixed
- **Full 5-Theme Surface Parity (`app/css/desktop-modes.css`, `theme.css`, `v53-features.css`):** Replaced hardcoded navy-blue backgrounds on Local Content Studio, LG TV Pairing, the floating dock, and Ramadan Iftar cards with live theme surface tokens so Madinah Emerald, Makkah Kiswah, Andalus Sand, Damascus Teal, and Royal Navy all match seamlessly.

## [6.0.0] - 2026-12-15

### Added
- **Unified Android Phone App (`android-app/`, `v6.0.0` / `versionCode 60000`):** `Islamic-TV-Remote.apk` (`com.islamic.tv.remote`) upgrades in place into the full Islamic TV OS app for phones, bundling the offline Sanctuary (prayer times and Adhan, the 604-page Mushaf, daily readings from 10 books, and curated scholar libraries) with the LG TV Remote behind a one-tap toggle (LAN auto-discovery, Wake-on-LAN, and QR pairing). Pairing PINs are encrypted with the Android Keystore, and the TV bridge is isolated from the offline app.
- **Museum-Grade Scholars Hub:** Official `320×320` scholar portraits, a Featured Curated Series showcase, and scholar playlists that refresh automatically every week.
- **Redesigned Local Content Studio:** A clear four-tab layout with scholar avatars, search, and tactile hide / show / pin switches.

### Changed
- **Luxury Atmospheric Download Page (`app/get.html`):** Architectural Damascus Teal and Andalus Sand backdrops, an etched eight-point star lattice, glass cards, and gentle GPU-composited motion that switches off under `prefers-reduced-motion`. It still makes zero external requests and meets WCAG AA contrast. The **My Phone** tab now offers two clear choices: the unified Android app (auto-recommended on Android phones) and the iPhone & iPad web app.
- **Android Builds:** Android TV APK and Android phone app both move to `v6.0.0`.

## [5.5.0] - 2026-12-15

### Added
- **Multi-Scholar Libraries & YouTube Split (`app/js/scholar-libraries.js` & `app/assets/library/scholars/`):** Kept a clean 5-tab dock with a dedicated **Scholars** room featuring a `[Scholar Libraries | Latest on YouTube]` segmented switch (Simple Mode shows Scholar Libraries only for elders and kids).
- **Verified Wave 1 Arabic & English Scholar Catalogs (`tools/build_scholar_library.py`):** Expanded beyond Sheikh Abu Ishaq Al-Heweny (bundled offline) with lazy-loaded, SHA-256-verified curated libraries for Sheikh Ahmed Al-Sayed, Sheikh Mohammed Khairy (Ayat Center), Sheikh Othman Al-Khamis, Sheikh Ibn Uthaymeen, Ustadh Tim Humble, Sheikh Assim Al-Hakeem, and Mufti Menk, with language filter pills (`All`, `العربية`, `English`), global Continue Watching, and cross-scholar Arabic-aware search.
- **Family Scholar Customization (Hide / Show / Pin):** Families can hide, show, or pin favorite scholars directly inside the app and from TV Studio (`/customize`), synced via `/api/scholars/progress` (with tombstone-aware unwatch sync, bounded on-disk catalog cache, and full `/api/heweny/progress` backward compatibility).
- **Safe Single-Transponder LG Satellite Scan (`server/companion.js`):** Added PIN-protected `/api/tv/channels/scan-transponder` and a TV Studio card that safely disables network/blind sweep, backs up channels first, and adds channels from one transponder without erasing existing lists.
- **Desktop Native Wake-on-LAN & Quiet Browser TV Pill (`desktop-app/src-tauri/src/lib.rs` & `app/js/desktop-modes.js`):** Added main-window-restricted Rust UDP Wake-on-LAN (`wake_tv`), removed legacy browser subnet probing, added a quiet Settings-gated Home TV pill that opens `/customize` in a separate tab while keeping browser extensions strictly `permissions: []`, and added `frame-ancestors 'none'` to TV Studio CSP.

### Changed
- **Lean Multi-Platform Packaging:** Bundled `scholars/index.json` + `huwayni.json` offline across Standalone PWA, Chrome/Edge/Firefox extensions, Live Wallpaper, and Android TV APK while lazy-loading additional scholar catalogs on demand from GitHub Pages.
- **Android TV APK:** Bumped to `v5.5.0` (`versionCode 50500`).

## [5.4.0] - 2026-12-15

### Added
- **Complete Sheikh Abu Ishaq Al-Heweny Library (`app/js/heweny-library.js` & `app/assets/library/heweny-library.json`):** Full-screen scholar library inside the Sheikhs room with curated series, episode lists, category filtering, live search, Continue Watching resume card, per-episode watched/unwatched tracking synced locally and via the TV companion (`/api/heweny/progress`), and books link.
- **Official Al-Heweny Live Radio:** Added the official 24/7 Sheikh Al-Heweny live radio stream (`alhuwayni-radio`) to both the built-in Radios list and the Scholar Library header.
- **Built-In LG webOS Satellite Channel Manager (`server/companion.js`):** PIN-protected channel audit, timestamped DB backups, dry-run/apply Islamic Family Nilesat preset (cleaning scrambled/test/duplicate junk and placing Kids channels at the end for instant `CH-` access), and paired multi-TV ordering sync.
- **Responsive Laptop TV Studio & Desktop LAN Auto-Discovery (`desktop-app/src-tauri/src/lib.rs` & `app/js/desktop-modes.js`):** Wide 2-column desktop dashboard layout in `/customize`, native Tauri `discover_tvs` LAN auto-discovery for Windows/macOS/Linux, and zero-permission "Open TV Studio" shortcut in browser extensions.

### Changed
- **Android Builds:** Bumped Android TV APK to `v5.4.0` (`versionCode 50400`) and Android Remote APK to `v1.4.7` (`versionCode 12`).

## [5.3.0] - 2026-12-15

### Added
- **Local Quran Audio (`app/js/local-quran.js`):** Play offline MP3, M4A, and OGG recitations from a local folder (desktop, PWA, Android TV) or USB drive (rooted LG webOS via `/api/usb-quran`), matching numbered `001`–`114` filenames to surahs with sleep timer and Hifz repeat support.
- **Full Ramadan Mode (`app/js/ramadan-mode.js`):** Gradual Suhoor wake alarm, automatic Maghrib Iftar dua card, one-tap Tarawih juz jump in the Mushaf, and 30-day Khatmah pace tracking.
- **Qibla Bearing & Simple Mode Accessibility:** Exact Qibla compass bearing on the Masjid Board and mobile remote, plus reduced-motion and enlarged-text refinements in Simple Mode.
- **Device Chooser Landing Page (`app/get.html`):** Bilingual (EN/AR), zero-tracking device picker published to GitHub Pages with platform detection and light/dark theme toggle.
- **Ed25519 OTA Signing & 1-Tag Multi-Channel CI:** Detached `update-manifest.json.sig` verification in `server/ota.js`, automated webOS Homebrew manifest generation, and single-tag release automation across GitHub Releases, browser stores, Homebrew Tap, WinGet, and Android APKs.

### Fixed
- **MV3 Extension Store Compliance:** Renamed the packaged nested library index from `manifest.json` to `assets/library/catalog.json` inside Chrome, Edge, and Firefox extension ZIPs.
- **Android Remote (`v1.4.6`):** Synced Qibla, Ramadan, and OTA updates with the v5.3.0 companion.

## [5.2.0] - 2026-12-14

### Added
- **Standalone Android TV / Google TV / Fire TV APK (`android-tv-app/`):** Zero-root Leanback TV app with full D-Pad navigation, offline prayer engine and 10-book library, and built-in SHA-256 OTA updater.
- **One-Tap LG TV OTA Updates (`server/ota.js`):** Update Glasshouse launcher, companion service, and LAN Remote APK directly from Mobile Studio with SHA-256 verification and automatic health-check rollback.
- **Home Assistant & Smart Home Integration (`server/smarthome.js`):** Zero-dependency MQTT 3.1.1 auto-discovery and HTTP/HTTPS webhooks for Adhan, Night Dim, and Screen Off automations (`docs/HOME_ASSISTANT.md`).
- **Installable Offline Mobile PWA:** Service Worker (`sw.js`) precaching the shell, fonts, prayer engine, and all 10 books (851 entries) with `manifest.webmanifest` and install helpers.
- **Store Publishing Kit (`docs/stores/`):** Privacy policy, publishing checklist, and packaging guides for Chrome Web Store, Microsoft Edge Add-ons, Firefox AMO, WinGet, Homebrew, webOS Homebrew Channel, Obtainium, and IzzyOnDroid.

## [5.1.2] - 2026-12-13

### Added
- **Portrait Mobile-First Web UX (`app/css/mobile-pwa.css`, `app/js/mobile-ux.js`, `app/js/pwa-install.js`):** Dedicated smartphone navigation, iOS Safari and Android Chrome installation guidance, and offline readiness indicators.
- **Multi-Platform Release Pipeline:** Automated GitHub Actions builds for Windows (`.exe`/`.msi`), macOS Apple Silicon (`.dmg`), Linux (`.AppImage`/`.deb`), browser extensions, live wallpaper, and LG webOS `.ipk`.

### Security & Fixes
- P0/P1 companion, pairing, and library hardening.
- Network-first Service Worker caching with partial/empty response rejection and GitHub Pages asset verification.
- Updated Android Remote to `v1.4.5`.

## [5.1.1] - 2026-12-13

### Added
- **Zero-Friction Auto-Popup TV Pairing (Android Remote `v1.4.4`):** Companion prompts the TV to display the pairing PIN automatically on screen while keeping PINs off unauthenticated LAN responses.
- **DHCP-Proof Device Vault & 1-Tap Wake-on-LAN (Android Remote `v1.4.3`–`v1.4.4`):** Persistent `deviceId` PIN vault survives LAN IP changes, paired with named TV cards, passive LAN auto-watch, and one-tap Wake + Auto-Connect.

## [5.1.0] - 2026-12-13

### Added
- **Native Desktop App (`desktop-app/` — Tauri v2):** Lightweight Windows, macOS, and Linux app with System Tray next-prayer tooltip, background Adhan and OS notifications, startup launch, `F11` ambient mode, and near-zero GPU use when hidden.
- **Browser New Tab Extension (`tools/build_extension.py`):** Manifest V3 packages for Chrome, Edge, and Firefox with `"permissions": []` and zero tracking.
- **Live Desktop Wallpaper (`tools/build_wallpaper.py`):** Lively Wallpaper and Wallpaper Engine archive with live theme, language, city, and night-dim controls.
- **15-Language Documentation & Live Demo:** Full 15-language README suite (`README.md`, `README.ar.md`, and 13 `docs/i18n/README.*.md` translations), visual gallery, and GitHub Pages live demo (`?demo=1&lang=`).
- **Ultrawide Display Fill & PC Local Studio:** Fluid ultrawide canvas scaling, PC live streams, and native LAN TV auto-discovery.

## [5.0.1] - 2026-12-13

### Changed & Fixed
- **Full-Stack Performance Optimization:** Reduced idle timers, bounded caches, and tuned rendering across TV launcher, companion, mobile UI, and Android Remote (`v1.4.1` / `v1.4.2`).
- **Reliable Android LAN OTA:** Read live `PackageInfo` `versionCode`/`versionName` so update banners clear cleanly after installation.
- **Bespoke Launcher & PWA Icons:** Added unified app icons across Android Remote and web PWA.
- **P0/P1 Safety Hardening:** Tightened trusted-origin bridge checks and companion error handling.

## [5.0.0] - 2026-12-13

### Added
- **Full-Screen Contemplative Reading Mode:** Auto-scaling typography, GPU-composited countdown bar (`15–120s`), favorites, home pinning, and independent **Match Theme**, **Warm Parchment**, and **Calm Night** card palettes.
- **10-Book / 851-Entry Attributed Library:** Lazy-loaded, deduplicated Qur'an, tafsir, hadith, dua, dhikr, and scholarly reflection collections.
- **604-Page Madinah Mushaf & Hifz Mode:** Two-page spread with SVG verse highlighting, repeat modes (`×3`, `∞`, `Page`), Hifz text masking, *Al-Tafsir al-Muyassar* for 6,236 verses, translations, and Khatmah tracking.
- **5 Themes × 15 Languages:** Royal Navy, Madinah Emerald, Makkah Kiswah, Andalus Sand, and Damascus Twilight Teal with automated WCAG contrast verification (`tools/qa_contrast.py`).
- **LG webOS Companion (`server/companion.js`) & Android Remote (`v1.4.0`):** Native `pulse-pcm` audio engine with Panel Off playback, universal 7-day Adhan scheduler across all TV inputs, hardware backlight Night Dim, Child Safe PIN, Multi-TV Sync, and Zero-to-Hero AI Setup Prompt (`AI_SETUP_PROMPT.md`).
