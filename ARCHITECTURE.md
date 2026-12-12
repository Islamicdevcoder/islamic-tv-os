# Islamic TV OS — Architecture & Interface Contract

Target hardware: **LG 55UA85006LA** (webOS 25 / Chromium 120+, 1920×1080 / 4K logical 16:9 viewport, TV Remote D-pad + OK + Back `461` + Color keys `403..406`), hosted via **Glasshouse Custom Launcher** (`http://localhost:8080/home/launcher/`) with a tiny local root companion Node service (`http://<host>:8085`).

## Visual Aesthetic Direction (Approved by User)
Inspired directly by classic Egyptian mosque displays (**جامع العدوي**):
- **Primary Sanctuary Palette:** Deep midnight royal navy-slate (`#0D1829`, `#13223A`), warm brushed antique gold (`#D4AF37`, `#E8C96D`, `#A68232`), warm ivory parchment (`#EFEAD8`, `#F5F0E1`) for Quran/Hadith showcase cards, deep burgundy-crimson (`#6E232B`) category badges (`آية ومعنى`, `حديث وفائدة`), crisp charcoal-emerald ink (`#1A2E26`) on parchment, soft alabaster (`#F4F1E8`) on dark surfaces.
- **Bespoke WebP Assets Already Ready in `app/assets/img/`:**
  - `assets/img/bg-sanctuary.webp` — Deep midnight navy with antique-gold girih geometric pattern & right-side golden glow behind Mihrab.
  - `assets/img/card-parchment.webp` — Warm cotton-paper parchment with left Islamic star watermark & gold/navy bottom illumination strip.
  - `assets/img/bg-night-dim.webp` — Ultra-dark obsidian night sky with faint crescent moon & mosque dome silhouette (for **Night Dim Mode**).
  - `assets/img/mushaf-desk.webp` — Carved dark walnut frame with subtle gold inlay, midnight navy velvet & soft warm center lamp glow behind the 2-page open Mushaf.
- **Local Arabic Fonts Already Ready in `app/css/fonts.css`:**
  - `'Scheherazade New'` (400, 700) — Quranic verses & Ayah calligraphy
  - `'Amiri'` (400, 700) — Editorial Islamic headings, Hadith & classical elegance
  - `'Cairo'` (400, 600, 700, 800) — UI labels, prayer times, clock, navigation

---

## Script Load Order in `app/index.html`
Glasshouse automatically injects `/assets/home-kit.js` (`window.Glasshouse`) first in `<head>`.
Scripts loaded in `app/index.html` (in exact order):
1. `js/adhan.js` -> `window.adhan`
2. `js/prayer.js` -> `window.Prayer`
3. `js/data.js` -> `window.IslamicData` (owned by Codex)
4. `js/tv-bridge.js` -> `window.TvBridge` (owned by Codex)
5. `js/audio-engine.js` -> `window.AudioEngine` (owned by Codex)
6. `js/mushaf-engine.js` -> `window.MushafEngine` (owned by Codex)
7. `js/app.js` -> UI controller (owned by Claude Opus 5.5)

---

## Shared JavaScript Contracts (Exact Signatures)

### 1. `window.IslamicData` (`app/js/data.js`)
```js
window.IslamicData = {
  SHEIKHS: [
    // { id, name, title, specialty, channelId, accentColor, initials, featuredVideos: [{ id, title, duration }] }
    // Includes all 11 verified Ahl al-Sunnah channels:
    // الحويني (UC43bHWI3eZwfxOONWdQBi-w), أحمد السيد (UC7AbKZa30XPMInZIsViiBOQ),
    // د. أحمد العربي (UCF3kYy_SVFZVj5-YbFriKpQ), مصطفى العدوي (UCYW44APHfIo0GyAO9iosHjQ),
    // عثمان الخميس (UCWjCSGhmSGu0VLf2mPFS0Kg), سمير مصطفى (UCU7_lxO9JT7D_pmU1xaAHvQ),
    // الإمام الألباني (UC0zH4oMmj15ZfMyNSPmTxLg), علاء حامد (UCDsTgzLxgYrlj_RoDVQrheQ),
    // حازم شومان (UCPuLTQ4ftEgpxfdSlN3Guhg), ياسر ممدوح (UC4a5m_aUZQ-PARanwoOKHAw),
    // قناة زاد العلمية (UCOll3M-P7oKs5cSrQ9ytt6g)
  ],
  AYAH_CARDS: [
    // { id, badge: 'آية ومعنى', intro: 'قال تعالى :', ayah, surahRef, meaning, theme }
  ],
  HADITH_CARDS: [
    // { id, badge: 'حديث وفائدة', intro: 'قال رسول الله ﷺ :', text, narrator, source, benefit, category }
  ],
  ADHKAR_GROUPS: [
    // { id: 'sabah'|'masa'|'prayer'|'sleep', title, subtitle, items: [{ text, count, ref, virtue }] }
  ],
  RECITERS: [
    // { id, name, style, everyayahFolder, mp3quranBase }
  ],
  QURAN_RADIOS: [
    // { id, name, subtitle, url, category }
  ],
  ISLAMIC_CHANNELS: [
    // { id, name, subtitle, badge, satKeywords: [...], fallbackStreamUrl?, youtubeLiveId? }
    // Maps to real satellite TV channels (0 internet!) when present on TV!
  ],
  SURAHS: [
    // 114 items: { num, name, ayahs, startPage, type: 'مكية'|'مدنية' }
  ],
  JUZ_PAGES: [ /* 30 start page numbers: [1, 22, 42, ...] */ ],
  getSurahByNumber(num),
  verseIdToSurahAyah(verseId), // maps 1..6236 -> { surah, ayah, surahName }
  surahAyahToVerseId(surah, ayah)
};
```

### 2. `window.TvBridge` (`app/js/tv-bridge.js`)
```js
window.TvBridge = {
  companionBaseUrl: string, // auto-resolved http://<hostname>:8085
  isTvEnvironment(): boolean,
  getCatalogue(): Promise<{ apps: Array, inputs: Array }>,
  getChannels(): Promise<Array<{ id, number, title, name, radio }>>,
  findSatelliteChannel(satKeywords: string[]): Promise<{ id, number, name } | null>,
  openApp(appId: string): Promise<boolean>,
  openInput(inputId: string): Promise<boolean>,
  openChannel(channelId: string): Promise<boolean>,
  openYouTube(videoIdOrUrl: string): Promise<boolean>, // Launches YouTube AdFree (youtube.leanback.v4) on TV
  openLgHome(): Promise<boolean>,
  turnOffScreen(): Promise<boolean>, // Real panel backlight OFF via companion /api/screen/off
  turnOnScreen(): Promise<boolean>,
  storageGet(key: string, defaultValue: any): Promise<any>,
  storageSet(key: string, value: any): Promise<boolean>,
  fetchWeather(lat: number, lng: number): Promise<{ ok, tempC, conditionAr, icon }>,
  fetchYouTubeFeed(channelId?: string, limit?: number): Promise<{ ok, videos: Array, fromCache?: boolean }>,
  fetchMushafPage(page: number): Promise<{
    ok: boolean, page: number, imageUrl: string, fallbackImageUrl: string,
    viewBox: { w: 1447, h: 2297 },
    verses: Array<{ verseId, surah, ayah, surahName, text, points: string }>
  }>,
  fetchTafsir(surah: number, ayah: number): Promise<{ ok, text, source }>,
  onCovered(cb: (covered: boolean) => void): void,
  onHome(cb: () => void): void,
};
```

### 3. `window.AudioEngine` (`app/js/audio-engine.js`)
```js
window.AudioEngine = {
  playRadio(radioObj): void,
  playSurah(reciterObj, surahNum): void,
  togglePlay(): void,
  stop(): void,
  getState(): { active: boolean, playing: boolean, loading: boolean, mode: 'radio'|'surah'|'mushaf'|null, title: string, subtitle: string, error: string|null },
  setExternalState(partialState): void, // used by MushafEngine to show in persistent Now-Playing bar
  subscribe(listener: (state) => void): () => void,
};
```

### 4. `window.MushafEngine` (`app/js/mushaf-engine.js`)
```js
window.MushafEngine = {
  init(): Promise<void>,
  getState(): {
    rightPage: number,   // odd page 1..603
    leftPage: number,    // even page 2..604
    rightData: object|null,
    leftData: object|null,
    loading: boolean,
    playing: boolean,
    reciterId: string,
    activeAyah: { page, surah, ayah, verseId, surahName, text } | null,
    repeatMode: 'off' | 'ayah3' | 'ayahInf' | 'page',
    nightMode: boolean,
    surahLabel: string,
    juzNumber: number
  },
  goToPage(page: number): Promise<void>, // normalizes to (odd, even) book spread
  nextSpread(): Promise<void>,           // +2 pages (RTL forward)
  prevSpread(): Promise<void>,           // -2 pages (RTL backward)
  goToSurah(surahNum: number): Promise<void>,
  goToJuz(juzNum: number): Promise<void>,
  setReciter(reciterId: string): void,
  setRepeatMode(mode: 'off'|'ayah3'|'ayahInf'|'page'): void,
  toggleNightMode(): void,
  playFromAyah(surah: number, ayah: number, page?: number): Promise<void>,
  playCurrentSpread(): Promise<void>,
  togglePlay(): void,
  stop(): void,
  nextAyah(): void,
  prevAyah(): void,
  subscribe(listener: (state) => void): () => void,
};
```

---

## Companion Server Endpoints (`server/companion.js`, Port `8085`)
- `GET /api/health`
- `GET /api/weather?lat=...&lng=...`
- `GET /api/youtube/feed?channelId=...&limit=...`
- `GET /api/mushaf/page/:page` (1..604)
- `GET /api/mushaf/image/:page` (proxies & caches `newapi.hefzmoyaser.net/storage/mushaf_images/hafs/{page}.webp`)
- `GET /api/mushaf/tafsir/:surah/:ayah` (proxies & caches `api.quran.com/api/v4/tafsirs/16/by_ayah/{s}:{a}`)
- `POST /api/screen/off`
- `POST /api/screen/on`

## File Ownership (Zero Overlap!)
- **Codex (`gpt-6.2-astra`)**: `server/companion.js`, `app/appinfo.json`, `app/js/data.js`, `app/js/tv-bridge.js`, `app/js/audio-engine.js`, `app/js/mushaf-engine.js`, `tools/preview.py`, `tools/deploy.py`
- **Claude Opus 5.5 (`claude-opus-5-5`)**: `app/index.html`, `app/css/theme.css`, `app/css/home.css`, `app/css/mushaf.css`, `app/css/rooms.css`, `app/js/app.js`
