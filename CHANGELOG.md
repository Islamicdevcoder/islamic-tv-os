# Changelog

All notable changes to **Islamic TV OS** are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [6.7.3] - 2026-12-31

### الجديد في هذا الإصدار

- **الأذان بقى جوه البرنامج نفسه** على الكمبيوتر وتلفزيون أندرويد وتلفزيون LG والمتصفح، فبيشتغل حتى لو النت قاطع.
- **على موبايل أندرويد:** لو البرنامج ما اتفتحش فترة طويلة، هيجيلك إشعار قبل ما الأذان يقف بكام يوم.
- **مواقيت المغرب** مظبوطة على التوقيت الجديد حتى على الأجهزة القديمة.
- **تصليحات صغيرة** في الحفظ والبحث عن السور وحالة الصوت على الموبايل.

### Added

- The five Adhan recordings now come with the computer app, the Android TV app, the LG app, the browser extension and the website. They play when IslamCan cannot be reached.
- The Android phone app holds a month of Adhans and only opening it adds more. A notification now says so in the last four days, at most once a day.

### Fixed

- **Morocco** has stayed on GMT all year since 20 September 2026. Devices with older time-zone data could show its times an hour late.
- Where the sun does not rise or set for weeks, such as northern Norway, missing times show a dash with a short note, and the countdown goes to the next time that exists.
- On phones, a recitation or station waiting for the network said "Loading". It now says that it is trying again.
- A verse hidden for memorising was still readable in the commentary beside it.
- Searching for a surah, or for a city in the TV Studio, works without the hamza: المايده finds المائدة.

### Performance

- The clock and countdown update with less work every second, and the phone app no longer checks for closed dialogs several times a second.
- On rooted LG TVs, an error is never kept in place of the page that failed, and the companion limits its record of failed attempts.

Get the [installer for your device](https://islamicdevcoder.github.io/islamic-tv-os/get.html) or choose a file below. Store updates appear after each store completes its review.

## [6.7.2] - 2026-12-30

### الجديد في هذا الإصدار

- **المشايخ في صفحة واحدة**: المكتبات فوق، وتحتها صف «آخر الفيديوهات» وزر «عرض الكل»، من غير تبديل من فوق.
- **آخر الفيديوهات بقت جديدة فعلًا على كل الأجهزة**، وبتتحدّث كذا مرة في اليوم. قبل كده كانت بتتحدّث على تلفزيون LG المفتوح بس.

### Changed

- **Scholars is one page.** The libraries come first, then a row with the latest videos. "Show all" opens the page with every video, and Back returns to the same place. The switch at the top is gone.
- A scholar the family hides also leaves the row of latest videos.

### Fixed

- The latest videos were a fixed old list everywhere except on a rooted LG TV. Every edition now reads a list that is refreshed every three hours, without Shorts, and keeps the last copy for when there is no internet.

Get the [installer for your device](https://islamicdevcoder.github.io/islamic-tv-os/get.html) or choose a file below. Store updates appear after each store completes its review.

## [6.7.1] - 2026-12-30

### الجديد في هذا الإصدار

- **الإذاعات رجعت «البث المباشر»**: كل إذاعات القرآن تحت القنوات في صفحة واحدة، على التلفزيون والكمبيوتر والموبايل والمتصفح.
- **القنوات اللي ملهاش بث على الإنترنت** (الرحمة والرسالة والندى) بقت تظهر بس على التلفزيون اللي بيستقبلها من الدش.
- **نسخة 6.7 كاملة معاها**: خلفية «سطوح القاهرة»، والأذكار في «شاشة المسجد»، والأذان اللي بيكمل للآخر.

### Changed

- **Quran radio is back in Live**, under the Islamic channels, on TVs, computers, phones and in the browser. 6.6 had moved it into Quran. Quran keeps the Mushaf, the surah player and your own recordings. On phones the surah player has its own row in Quran.
- "Open the radios" in the TV Remote, the now-playing bar and "Continue listening" lead to Live.
- **Hiding sections:** "Channels" in the family settings now hides only the channels, so Live stays open for the radios. Hide "Quran Radio & Recitations" as well to close Live.

### Fixed

- On a busy computer or phone browser, Settings or a section opened right after going back could close by itself.
- Al-Rahma, Al-Resalah and Al-Nada opened an empty YouTube page because they do not broadcast there. They now appear only on a TV that receives them by satellite.

Get the [installer for your device](https://islamicdevcoder.github.io/islamic-tv-os/get.html) or choose a file below. Store updates appear after each store completes its review.

## [6.7.0] - 2026-12-30

### الجديد في هذا الإصدار

- **خلفية «سطوح القاهرة»** للتلفزيون والكمبيوتر: مآذن وقباب خلف الرئيسية وخلف ساعة «شاشة المسجد»، وألوانها بتمشي مع مواقيت الصلاة في مدينتك. تختارها من الإعدادات ← «خلفية الشاشة»، ومقفولة لحد ما تختارها.
- **الأذكار في «شاشة المسجد»**: أذكار الصباح أو المساء تحت المواقيت، ذكر ورا ذكر، وكل واحد بياخد وقت يكفي لقرايته.
- **الأذان بيكمل للآخر**: التلاوة والدروس والراديو بيستنوا الأذان ويرجعوا بعده، ومؤقت النوم ما بيقطعوش.
- **على أندرويد** التلاوة تكمّل للسورة اللي بعدها والشاشة مقفولة، وترجع بعد المكالمة. ولو النت قطع ورجع، الصوت بيرجع لوحده.
- **بداية رمضان والعيد وميعاد العشاء** بقوا واحد على كل الأجهزة حسب تقويم أم القرى. قبل كده تلفزيونات LG والمتصفحات القديمة كان ممكن تفرق يوم أو يومين.
- **مكتبة الشيخ الحويني** اتراجعت: 144 سلسلة و1,609 درس، والمقاطع القصيرة في قسم لوحدها.

### Added

- **Cairo Rooftops** (TV and computer): minarets and domes behind Home and behind the Masjid Board clock, in colours that follow the day's prayer times. Turn it on in Settings under **Screen Background**. It is off by default.
- **Adhkar on the Masjid Board:** the morning or evening adhkar appear under the prayer times, one after the other, each long enough to be read. They stay away if the Adhkar section is hidden.

### Prayer times and Adhan

- Every device now uses the same Umm al-Qura months for Ramadan, Eid and Isha. LG TVs with the companion and older TV browsers used an approximate calendar that could be up to two days off. On the eve of Eid, that moved Isha by 30 minutes in Saudi cities.
- The Adhan plays to its end and at its own volume. A sleep timer that ends during it no longer cuts it, and an Adhan the system interrupts finishes afterwards.
- On Android, recitations, the Mushaf, your own recordings and scholars' lessons wait for the Adhan and come back by themselves. If you paused or stopped, they stay that way.

### Listening

- Sound returns when the network does. Pause always wins over a pending retry.
- On Android, recitation continues to the next surah with the screen locked, waits for a phone call to end, and recovers after airplane mode. A verse silenced by another app stays paused until you press Play.
- **Listen** works on a phone that has just been set up, and the player shows the reciter's name, also while paused.

### Phone, TV and computer

- The phone Mushaf keeps its controls in one place, forgives an uneven swipe, and its Close button is always within reach.
- After a section closes on the TV, a late press of OK is no longer swallowed. The first dhikr count is kept.
- Desktop dialogs return the keyboard to where it was. The download page recognises more devices and says when a file opens from the Releases page.

### Scholars

- The Huwayni library has a corrected catalogue: 144 series and 1,609 lessons, with short clips in a section of their own. Playlists of the other scholars were refreshed.

Get the [installer for your device](https://islamicdevcoder.github.io/islamic-tv-os/get.html) or choose a file below. Store updates appear after each store completes its review.

## [6.6.0] - 2026-12-26

### الجديد في هذا الإصدار

- **على الكمبيوتر** تفتح خيارات خلفية ويندوز وريموت التلفزيون داخل نافذة البرنامج نفسها. ارجع بزر الرجوع أو Escape من غير ما تفقد مكانك.
- **على التلفزيون** يبدأ التحديد على «البث التلفزيوني» في الأجهزة اللي فيها مستقبل قنوات مدعوم. اضغط موافق للمشاهدة، حتى في الوضع المبسّط.
- **على الموبايل** افتح الريموت مباشرة وارجع للتلفزيون اللي اخترته بعد انقطاع الاتصال. الرجوع من القوائم يحافظ على موضع القراءة.
- **أثناء التلاوة** تقدر توقف السورة اللي رجعت لها بعد الأذان وتكمّلها من الريموت، أو تختار النوم بنهايتها. لو المؤقت انتهى أثناء الأذان، الأذان بيكمل.
- **في التفسير** لو الصفحة ما اتحمّلتش، تقدر تعيد المحاولة من نفس الآية.
- **في المتصفح** تلاقي زر التلفزيون من أول مرة. الريموت يفتح في تبويب عادي، من غير صلاحيات إضافية للإضافة.

### One set of sections

- **Home, Quran, Adhkar, Scholars and Live** follow the same order on every screen. Quran includes the Mushaf, recitations and Quran radio. Live brings together the Islamic channels. Supported TVs also have a TV section for the guide, apps and inputs.
- **On TVs with a supported tuner**, Home starts on TV Broadcast. Press OK once to watch, including in Simple Mode.

### Desktop and browsers

- **Windows wallpaper settings and the desktop TV Remote** now open in the main app window. Use Back or Escape to return. If a TV is asleep, retry, wake a saved TV or choose another room. On Linux you may need to pair again once.
- **Chrome, Edge, Firefox and the web app** have a TV shortcut before first pairing. The browser opens the TV’s own controls in a regular tab. The extensions request no new permissions.
- Keyboard navigation keeps focused controls in view and returns to the opening button after closing a dialog.

### Phone, TV and playback

- Open the remote directly. A reconnect keeps the chosen room when another TV responds first. TV addresses accept Arabic and Persian digits. Pairing feedback reflects actual approval.
- Back restores the reading position. Smaller screens, landscape remotes and older TV browsers have clearer labels and more room for controls. Holding a shortcut no longer repeats a single action on Android TV.
- Retrying a Mushaf page keeps the selected surah. Prayer reminders, audio resumption and the sleep timer respect the latest choice through the Adhan and dua.
- Control a resumed recitation from a paired Remote and see every sleep option. A countdown expiring during scheduled Adhan lets it finish. Missing Tafsir pages can be retried without losing the selected verse.

Get the [installer for your device](https://islamicdevcoder.github.io/islamic-tv-os/get.html) or choose a file below. Store updates appear after each store completes its review.

## [6.5.0] - 2026-12-24

### Added
- **Live Sky wallpaper:** a sky that follows the day, the next prayer, today's times, and Quran and hadith cards at a readable size, with framed room for desktop icons on both sides. The TV look is the second style. It has its own settings sheet for looks, content, city and language.
- **Wallpaper without Lively (Windows):** the desktop app shows the live wallpaper behind the desktop icons by itself. It is off by default, pauses during full-screen programs and battery saver, and uses the app's own city and prayer calculation.
- **Updates inside the desktop app:** "Update now" downloads the new version, checks its signature, installs it and opens the app again. It waits while an Adhan is playing or about to start. The `.deb` package keeps the download link.

### Changed
- **Desktop tabs:** Home, Quran, Adhkar, Scholars and Live, one subject each. Choosing what is shown moved to Settings, and the TV Remote has its own button in the top bar.
- **Desktop memory:** the app uses much less memory while it is hidden in the tray, and so does the wallpaper.

### Fixed
- The TV Remote window opens again on Windows, and TVs show their room names.
- The wallpaper's Ramadan countdown no longer slips a day after Maghrib.
- A desktop app that starts minimized no longer takes the keyboard.
- On a busy device, a page that had just opened or closed could move the selection away from the chosen button.

## [6.4.1] - 2026-12-23

### Added
- **Automatic TV search (Android):** opening TV mode lists every TV on the home network by name, including TVs in standby. It searches the Wi-Fi or cable network even when a VPN is on.
- **One-tap pairing:** the TV shows Allow / Don't allow and the phone that asked is paired. The PIN and the QR code still work.
- **Pair home phones automatically:** an optional switch for each TV, off by default. With it on, any device on the home network can pair without a question.
- **Moved TVs:** a paired TV that gets a new address proves itself with a key and stays paired.

### Changed
- **Phone Home:** the clock, countdown, prayer grid, reading card and picture tiles are back, with a TV button, the menu and an Adhan bell on each prayer. Home follows the Android font size.

### Fixed
- Quran and Adhkar cards on phones show their pictures. Surah stars, page numbers and group descriptions are back.
- TVs in standby were missed by the search because they answer slowly.
- An outdated address that one TV kept for another no longer removes the pairing.

## [6.4.0] - 2026-12-22

### Added
- **Phone design (`app/js/phone-shell.js`, `app/css/phone-shell.css`):** touch phones get an app bar, five tabs (Home, Quran, Adhkar, Scholars, Live), bottom sheets and a Settings page, in all 15 languages. Home shows the next prayer, an Adhan bell for each prayer and a TV card. TVs, desktop and the wallpaper keep their layout.
- **Qibla compass** on phones, with a city bearing by default and GPS only on request.
- **One-tap TV hand-off:** the phone opens the TV Remote directly and can send the theme and the Adhan switch to the TV. Changes ask first and keep the TV's PIN and parent checks.
- **Safe Mode on phones:** the parent PIN and the family's hidden sections apply across the new design.

### Fixed (rooted LG TVs)
- **Prayer wake:** LG's On Timer is read back after standby, every 20 minutes and before the wake, and repaired if it is wrong. If the TV still sleeps a minute after the wake time, the companion powers it on.
- **Wakes only for announced prayers:** a prayer whose Adhan is off no longer wakes the TV.
- **Standby after the Adhan:** key events the TV sends by itself no longer keep it on all night. Real remote buttons do, including the arrows, OK and channel keys, which were not recognised before. Changing the volume only delays standby by 15 minutes.
- **Backlight:** a prayer wake that reads brightness 0 no longer leaves the screen dark.
- **Adhan choice:** a stale launcher page or an older phone change can no longer turn the Adhan off.
- **Logs** survive a TV restart (`logs/companion.log`).

### Changed
- `tools/qa_power.js` covers 78 power scenarios. The release gate also checks the phone design and the TV and desktop layouts.

## [6.3.2] - 2026-12-21

### Security
- **Companion PIN brute-force protection (`server/companion.js`):** 10 wrong pairing or parent PINs from the network within 15 minutes freeze network PIN checks for 15 minutes with a TV notice; per-address exponential back-off; constant-time PIN comparison; asynchronous parent-PIN hashing. The TV's own screen keeps the 5-a-minute limit.
- **DNS-rebinding guard:** the companion rejects requests whose `Host` is not an IP address, `localhost` or a local name.
- **Signed OTA updates:** the Ed25519 release key is pinned in `server/ota.js`, and the release workflow refuses to publish without a matching signature (`update-manifest.json.sig`). Releases up to v6.3.1 were unsigned.

### Fixed
- **TV D-pad:** Down from the Home quick-link cards reaches the dock; same-row cards no longer count as below.
- **Phone layout:** chosen by pointer type and screen size, so phones keep the phone layout in landscape and after rotation; TV platforms never get it. The 16:9 TV preview is hidden on touch phones, and focus rings show only after key presses.
- **Channels:** Al-Rahma uses its official YouTube channel; satellite-only channels no longer open YouTube search on phones and desktop; typo in the Zad blurb.
- **Desktop:** external links containing `&` open again.
- **Settings:** the "Open TV Studio" row no longer goes missing when Settings opens before the desktop module loads.
- **Docs and release:** Firefox marked as in review, WinGet as coming soon, Homebrew lag noted; skipped store jobs now warn on the release run.

## [6.3.1] - 2026-12-20

### Fixed
- **Rock-Solid LG webOS Auto-Wake & Post-Adhan Standby (`server/companion.js`, `app/js/app.js`, `app/js/tv-bridge.js`):** Separated system Home lifecycle events (`webOSRelaunch` → `goHomeFromSystem`) from genuine user input, and guarded `POST /api/display/mode` so unmarked loopback display resets can never cancel a timer-owned auto-wake session or undo an in-flight dim while preserving genuine remote, click, foreground-app, and Studio vetoes.
- **Automatic Guarded Launcher Revision Reload (`tools/deploy.py`, `server/ota.js`, `server/companion.js`, `app/js/app.js`):** Stamped matching content revisions in deploy and OTA bundles so Quick Start+ LG TVs verify the live launcher revision over SSE and perform one safe, loop-guarded Home reload instead of staying stuck on stale JavaScript in `WebAppMgr` RAM.
- **Clearer Idle-Off Controls & Power Telemetry (`server/customize.html`, `server/companion.js`, `tools/qa_power.js`):** Distinguished disabled idle, screen-only shutdown, and full standby in TV Studio, added source-labelled activity cancellation logs and serialized brightness restoration, and added a 23-scenario offline power regression suite (`tools/qa_power.js`).
- **Refreshed Scholar Playlists:** Included the weekly verified scholar playlist refresh.

## [6.3.0] - 2026-12-19

### Added
- **Background Audio for Scholars & Recitations:** Seamless foreground `MediaSession` background audio for Scholar talks and Qur’an recitations on Android with a 60-second buffering watchdog, AudioFocus coordination, seek capability checks, and automatic Adhan interruption/restoration.
- **Credential-Free QR Family Sync (`#family=`):** Share household preferences, city, theme, and scholar visibility between non-rooted TVs, phones, and browsers via a URL fragment (`#family=`) with zero PIN export, explicit import confirmation, full TV D-Pad navigation, and optimized 8-mask QR encoding.
- **Nilesat Family Channel Preset Pack & OTA Presets:** Exact-first channel matching, metadata preservation, serialized safe writes, backup selection, and OTA preset staging/rollback with backward compatibility for v6.2.0 upgrades.
- **Native Desktop TV Management & Firefox Consent Flow:** Native `forget_saved_tv` removal with persistent auto-discovery filtering, interface-derived subnet Wake-on-LAN broadcasts, restricted Studio window navigation, and Firefox optional `locationInfo` data-collection consent for live weather.
- **F-Droid / Obtainium Reproducible Distribution:** Byte-identical `--unsigned` APK build flags for both Android Phone and Android TV, pinned repository signing certificate verification (`ANDROID_SIGNING_CERT_SHA256`), unified Obtainium JSONs, and automated Rust unit tests in CI.

### Security & Fixed
- **Android Bridge & PIN Hardening:** Protected all 21 Android phone bridge methods with a per-launch token, isolated YouTube’s player API onto a separate origin, tightened host-bound TV PIN storage (requires one-time re-pairing), extended native Adhan scheduling to 30 days while preserving eligible due alarms, and preserved distinct Android TV media transport keys.
- **LG TV Standby, Adhan & Companion Reliability:** Confirmed Active Standby auto-shutdown after Adhan (`afterAdhanOff: 'immediate'`) with activity/foreground race guards and visual-only fallback, plus hardened SSRF/DNS/redirect/CORS/SSE protections and unique per-device MQTT client IDs in SmartHome.
- **Chromium 68, Mushaf, Themes & 15-Language Parity:** Replaced all 33 `inset` CSS declarations and removed `Object.fromEntries` for LG webOS Chromium 68, fixed Mushaf retry targeting and rotation ayah preservation, guarded Hijri Gregorian ICU fallback, cleared all 14 stale theme lint exceptions (`0 new, 0 removable`), and completed 1,013/1,013 UI translations across all 15 languages.

## [6.2.0] - 2026-12-18

### Added
- **Android Locked-Screen Adhan & Background Quran Playback:** Native `AlarmManager` Adhan scheduling (up to 14 days ahead, reboot/timezone resilient, instant completion callbacks, 5 bundled offline Adhan recordings) and foreground `MediaSession` playback for Qur’an recitations and radio with lock-screen and Bluetooth controls.
- **Smart LG TV Adhan Volume, Broadcast Isolation & Auto-Off:** Prepares and verifies Adhan audio before adjusting TV volume, respects manual volume adjustments during playback, isolates live broadcast/HDMI/YouTube audio cleanly (falling back to visual-only if foreground status cannot be verified), supports an independent Fajr audio policy and “Silence until morning”, and automatically puts auto-woken TVs back to standby after Adhan (vetoed by any manual boot or remote press).
- **Mushaf Auto Theme, Real Khatmah & Offline Tafsir Packs:** Time-based `Auto` Mushaf theme (`Night` before sunrise/after Isha, `Lamp` around Fajr/sunset, `Day` midday), accurate per-ayah resume, real read-pages Khatmah progress, single-page vs spread repeat, scrollable/expandable Tafsir excerpts with Retry and downloadable offline packs, and separate unnumbered Basmalas across all 112 surahs on Android Phone.
- **Safe Multi-TV Fleet Sync & Strict Parental PIN Protection:** Fleet sync excludes room Adhan settings by default, previews diffs, merges without wiping target room favorites, and supports one-tap Undo. Safe Mode requires a confirmed 4-digit PIN and enforces parent authorization across paired remotes, Adhan previews, and Local Studio.

### Fixed
- **Prayer, Hijri & Ramadan Accuracy:** Strict `now >= prayer.timeMs` Adhan timing (never early), Maghrib-aligned Hijri rollover, `hijriAdjust` propagation for Ramadan Umm al-Qura Isha on both launcher and companion, midnight late-Isha retention, Imsak-aligned Suhoor alarms, and IANA timezone handling for Morocco.
- **Audio, Adhkar & Cross-Platform Parity:** Prevented dual-Quran playback on LG, fixed “End of Surah” sleep timer self-cancellation, added 8-step radio stall recovery and cross-tab `BroadcastChannel` audio ownership, fixed Sabah/Masa defaults and per-prayer post-prayer Adhkar resets, fixed Android Hifz tap-to-peek, eliminated fictional LG apps/satellite entries on Android TV, persisted Desktop Wake-on-LAN MAC addresses with localized tray controls, fixed Lively Wallpaper auto-location/language, and refreshed 15-language coverage across all 992 UI keys.

## [6.1.0] - 2026-12-16

### Fixed
- **Every screen speaks your language:** The Mushaf room (key hints, Repeat and Hifz menu, page, juz and surah headers, surah and juz pickers, appearance names), Night Dim countdowns, book toggles, Play/Stop toasts, the Scholars hub and the desktop Content Studio and TV Control panel are now translated into all 15 languages. Built-in radio stations, live channels and adhkar groups show translated names, surahs show their transliterated names in left-to-right languages, and Persian, Urdu, Turkish, Chinese, Spanish and Malay use their own AM/PM marks.
- **Arabic text reads right in other languages:** Arabic explanations, sources and benefits under the Home card and in the Adhkar room now run right-to-left in every UI language, so punctuation and references stay in place.
- **Evening dhikr corrected:** The evening wording of “Allahumma bika amsayna…” now ends with “wa ilayka al-masir” as in Ibn Majah 3868 and al-Adab al-Mufrad 1199. Morning and evening citations were checked again against the hadith collections, and the remaining adhkar and du’as match their sources.
- **Surah names spelled correctly:** إبراهيم, الإنسان, الانفطار and الانشقاق.
- **Honorific for late scholars:** Sheikh Abu Ishaq Al-Huwayni, Sheikh Ibn Uthaymeen and Sheikh al-Albani are shown with “رحمه الله” or its translation, in every language.
- **Cleaner scholar libraries:** Vlogs, informal “unplugged” clips, social-media live streams, light-hearted clips and an unrelated TV programme were removed from the Mufti Menk and Othman Al-Khamis libraries. Religious debates and refutations stay. Several series moved to the right topic, such as tajweed under Qur’an, lessons on Tawhid under Creed and Bulugh al-Maram fiqh lessons under Fiqh. The weekly refresh keeps these rules.
- **Clearer category chips:** “Fiqh & Family” is now “Fiqh & Worship”, and the Books, Youth and Family chips are translated.
- **Consistent room names:** Home tiles now use the same names as the dock.
- **Honest offline wording:** The download page, the READMEs in every language and the store texts now say what works without internet on each platform. Every edition calculates prayer times and shows the 10 reading books offline (in a browser, after the first visit), and plays Qur’an audio files you add yourself. The Android phone app also bundles the Mushaf text and five Adhan recordings (Makkah, Madinah, Egypt, Al-Aqsa and Fajr), while its tafsir and recitations need internet. A rooted LG TV with the companion can download the 604 Mushaf pages and the tafsir, keeps each Adhan recording after its first download and plays audio files from USB. In a browser, the desktop app and on Android TV, the Adhan recording, Mushaf, tafsir and recitations stream online. Everywhere, the scholar series lists are saved for browsing, but the videos open in YouTube and need internet, as do radio and live streams.
- **Scholar and book details in your language:** Scholar specialties, book names and descriptions, the Home badge and reciter details are translated into all 15 languages. Qur’an, hadith and reading texts stay in Arabic.
- **Playback and navigation:** The audio player is reachable with the remote, Stop on a radio card uses your language, local tracks stop from the same chip, empty Studio lists explain how to bring items back, and Back and reload return to the room you were in.
- **Privacy and remote:** The Android remote no longer stores pairing secrets in web storage, and remote keys type into the focused text field.

## [6.0.1] - 2026-12-15

### Added
- **App-Wide In-Place Audio Play/Stop Toggles & Global Mini Now-Playing Bar:** Every radio card, Scholar Library radio button, Full-Surah recitation button, Local Quran track, and Night Dim quick radio now toggles directly between Play and Stop (`■ إيقاف` / `■ Stop`) right where you started it — plus a floating global Now-Playing Stop/Pause bar (`#global-np`) appears above the dock in every room outside Home.
- **16:9 YouTube Episode Thumbnails Inside Playlists:** Every episode row inside Scholar Libraries now displays its crisp 16:9 YouTube video thumbnail with episode number badge, hover play ring, and offline fallback artwork, along with accurate "Back to series" navigation labels.
- **Complete Official YouTube Playlists Auto-Discovery (`tools/build_scholar_library.py`):** Expanded the 7 live scholar libraries from 183 to **1,067 full official playlists (29,129 verified episodes)** across Ahmed Al-Sayed, Mohammed Khairy (Ayat Center), Othman Al-Khamis, Ibn Uthaymeen, Tim Humble, Assim Al-Hakeem, and Mufti Menk — with automatic weekly discovery of both new episodes and brand-new playlists.

### Fixed
- **Full 5-Theme Surface Parity (`app/css/desktop-modes.css`, `theme.css`, `v53-features.css`):** Replaced hardcoded navy-blue backgrounds on Local Content Studio, LG TV Pairing, the floating dock, and Ramadan Iftar cards with live theme surface tokens so Madinah Emerald, Makkah Kiswah, Andalus Sand, Damascus Teal, and Royal Navy all match seamlessly.

## [6.0.0] - 2026-12-15

### Added
- **Unified Android Phone App (`android-app/`, `v6.0.0` / `versionCode 60000`):** `Islamic-TV-Remote.apk` (`com.islamic.tv.remote`) upgrades in place into the full Islamic TV OS app for phones, bundling the Sanctuary (offline prayer times, five Adhan recordings, the Mushaf text and daily readings from 10 books, plus curated scholar libraries whose videos play online in YouTube) with the LG TV Remote behind a one-tap toggle (LAN auto-discovery, Wake-on-LAN, and QR pairing). Pairing PINs are encrypted with the Android Keystore, and the TV bridge is isolated from the offline app.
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
