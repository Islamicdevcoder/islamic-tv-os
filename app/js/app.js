/*
 * Islamic TV · app.js — the UI controller for «الواجهة الإسلامية».
 * Owns rooms, D-pad focus, the Mihrab prayer pillar, the parchment showcase, the 2-page Mushaf view,
 * Sheikhs/YouTube, Quran audio & adhkar, channels, Night Dim and Settings.
 * Talks only to the contracts in ARCHITECTURE.md: Prayer, IslamicData, TvBridge, AudioEngine, MushafEngine.
 * Every external call is guarded, so the page still renders in a plain PC browser preview.
 */
(function () {
  'use strict';
  // Studio rows and the LG TV link band render native buttons (desktop-modes.js) without data-focusable.
  const NATIVE_FOCUS = '.pc-studio button, .pc-tvcard button';

  /* ══════════════════════════════════════════════════════════ helpers */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.prototype.slice.call((root || document).querySelectorAll(sel));
  const stage = $('#stage');
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const APP_VERSION = (document.documentElement && document.documentElement.getAttribute('data-app-version')) || '6.7.3';
  /** v5.3: tells local-quran.js / ramadan-mode.js what changed ('itv:room', 'itv:settings', …) without coupling. */
  function emitV53(name, detail) {
    try { window.dispatchEvent(new CustomEvent('itv:' + name, { detail: detail || {} })); } catch (_) {}
  }

  /* ══════════════════════════════════════════════════════════ icons */
  const ICONS = {
    home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
    mushaf: '<path d="M12 6.5C10 5 7 4.4 3.5 5v13.2c3.5-.6 6.5 0 8.5 1.5 2-1.5 5-2.1 8.5-1.5V5C17 4.4 14 5 12 6.5Z"/><path d="M12 6.5v13.2"/>',
    youtube: '<rect x="2.8" y="5" width="18.4" height="14" rx="4"/><path class="f" d="M10 9.2v5.6l4.8-2.8Z"/>',
    scholar: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.2c.8-4.2 3.7-6.2 7.5-6.2s6.7 2 7.5 6.2"/>',
    live: '<circle cx="12" cy="12" r="2.2"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 19a10 10 0 0 1 0-14M19 5a10 10 0 0 1 0 14"/>',
    headphones: '<path d="M4 15.5V12a8 8 0 0 1 16 0v3.5"/><rect x="3.5" y="13.5" width="4" height="6.5" rx="1.6"/><rect x="16.5" y="13.5" width="4" height="6.5" rx="1.6"/>',
    tv: '<rect x="3" y="6.5" width="18" height="12" rx="2"/><path d="M8.5 3 12 6.5 15.5 3M8 21.5h8"/>',
    moon: '<path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z"/>',
    power: '<path d="M12 3.5v8"/><path d="M6.6 7a7.5 7.5 0 1 0 10.8 0"/>',
    sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
    play: '<path class="f" d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2Z"/>',
    pause: '<rect class="f" x="6.5" y="5" width="4" height="14" rx="1"/><rect class="f" x="13.5" y="5" width="4" height="14" rx="1"/>',
    stop: '<rect class="f" x="6" y="6" width="12" height="12" rx="2"/>',
    'skip-l': '<path class="f" d="M17 6.2v11.6a.7.7 0 0 1-1.1.6L8 12.6a.7.7 0 0 1 0-1.2l7.9-5.8a.7.7 0 0 1 1.1.6Z"/><path d="M6 6v12"/>',
    'skip-r': '<path class="f" d="M7 6.2v11.6a.7.7 0 0 0 1.1.6l7.9-5.8a.7.7 0 0 0 0-1.2L8.1 5.6A.7.7 0 0 0 7 6.2Z"/><path d="M18 6v12"/>',
    'chev-l': '<path d="M14.5 5.5 8 12l6.5 6.5"/>',
    'chev-r': '<path d="M9.5 5.5 16 12l-6.5 6.5"/>',
    'chev-d': '<path d="M5.5 9.5 12 16l6.5-6.5"/>',
    back: '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    repeat: '<path d="M4 11.5V10a3.5 3.5 0 0 1 3.5-3.5H19"/><path d="M16 3.5 19 6.5l-3 3"/><path d="M20 12.5V14a3.5 3.5 0 0 1-3.5 3.5H5"/><path d="M8 20.5 5 17.5l3-3"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    list: '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle class="f" cx="4.8" cy="6.5" r="1.2"/><circle class="f" cx="4.8" cy="12" r="1.2"/><circle class="f" cx="4.8" cy="17.5" r="1.2"/>',
    layers: '<path d="M12 3.5 3 8.2l9 4.7 9-4.7Z"/><path d="m3 12.2 9 4.7 9-4.7"/><path d="m3 16.2 9 4.7 9-4.7"/>',
    scroll: '<path d="M7 4h10.5A2.5 2.5 0 0 1 20 6.5V7h-3.5"/><path d="M16.5 7v11a2.5 2.5 0 0 1-2.5 2.5H6.5A2.5 2.5 0 0 1 4 18v-.5h10V18a2.5 2.5 0 0 0 2.5 2.5"/><path d="M7 4a2.5 2.5 0 0 0-2.5 2.5v11"/><path d="M8.5 9.5h5M8.5 13h5"/>',
    pin: '<path d="M12 21s-6.5-5.7-6.5-11a6.5 6.5 0 0 1 13 0c0 5.3-6.5 11-6.5 11Z"/><circle cx="12" cy="10" r="2.4"/>',
    pushpin: '<path d="M9 3.5h6l-1 6.2 3.2 3.3H6.8L10 9.7Z"/><path d="M12 13v7.5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.8V5M12 19v2.2M2.8 12H5M19 12h2.2M5.5 5.5l1.6 1.6M16.9 16.9l1.6 1.6M5.5 18.5l1.6-1.6M16.9 7.1l1.6-1.6"/>',
    cloud: '<path d="M7 18.5h10.2a4.2 4.2 0 0 0 .5-8.4A5.6 5.6 0 0 0 6.9 11 3.8 3.8 0 0 0 7 18.5Z"/>',
    partly: '<path d="M8.5 3.2v1.5M3.2 8.5h1.5M4.8 4.8l1 1M12.2 4.8l-1 1"/><path d="M5.7 11a3.4 3.4 0 0 1 6.2-2.6"/><path d="M8.6 19.5h8.9a3.7 3.7 0 0 0 .4-7.4 5 5 0 0 0-9.6.8 3.3 3.3 0 0 0 .3 6.6Z"/>',
    rain: '<path d="M7 15h10.2a4.2 4.2 0 0 0 .5-8.4A5.6 5.6 0 0 0 6.9 7.5 3.8 3.8 0 0 0 7 15Z"/><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5"/>',
    fog: '<path d="M4 9h16M6 13h12M4 17h16"/>',
    radio: '<rect x="3.5" y="8.5" width="17" height="11.5" rx="2"/><path d="M7 8.5 16.5 4"/><circle cx="15.5" cy="14.2" r="2.6"/><path d="M6.8 12.5h3.6M6.8 16h3.6"/>',
    beads: '<circle cx="12" cy="4.6" r="1.6"/><circle cx="17.2" cy="6.8" r="1.6"/><circle cx="19.4" cy="12" r="1.6"/><circle cx="17.2" cy="17.2" r="1.6"/><circle cx="6.8" cy="6.8" r="1.6"/><circle cx="4.6" cy="12" r="1.6"/><circle cx="6.8" cy="17.2" r="1.6"/><path d="M12 18v3.5M10.4 21.5h3.2"/>',
    check: '<path d="M5 12.5 10 17.5 19.5 7"/>',
    refresh: '<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.5v4h-4"/>',
    satellite: '<path d="M4.5 19.5a9 9 0 0 1 0-12.7l12.7 12.7a9 9 0 0 1-12.7 0Z"/><path d="m10.8 13.2 4.2-4.2"/><path d="M14.5 3.5a6 6 0 0 1 6 6M14.5 6.8a2.7 2.7 0 0 1 2.7 2.7"/>',
    globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.4 2.4 3.6 5.2 3.6 8.5s-1.2 6.1-3.6 8.5c-2.4-2.4-3.6-5.2-3.6-8.5S9.6 5.9 12 3.5Z"/>',
    hdmi: '<path d="M3 8.5h18v4.2l-2.5 2.8h-13L3 12.7Z"/><path d="M7 11.5h10"/>',
    apps: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
    star: '<rect x="6.2" y="6.2" width="11.6" height="11.6"/><rect x="6.2" y="6.2" width="11.6" height="11.6" transform="rotate(45 12 12)"/>',
    book: '<path d="M12 6.5C10 5 7 4.4 3.5 5v13.2c3.5-.6 6.5 0 8.5 1.5 2-1.5 5-2.1 8.5-1.5V5C17 4.4 14 5 12 6.5Z"/><path d="M12 6.5v13.2"/>',
    mosque: '<path d="M3.5 20h17"/><path d="M6.5 20v-6.5c0-3 2.5-5 5.5-7 3 2 5.5 4 5.5 7V20"/><path d="M12 4.5v2"/><path d="M4.5 20v-8.5l1-1.5 1 1.5"/><path d="M17.5 11.5l1-1.5 1 1.5V20"/>',
    sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3Z"/><path d="M18.5 3.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z"/>',
    expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
    heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.3a4.3 4.3 0 0 1 7.5 2.5C19.5 15.4 12 20 12 20Z"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>'
  };
  const svgOf = (name) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  const ic = (name, cls) => '<i data-icon="' + name + '" data-drawn="' + name + '"' + (cls ? ' class="' + cls + '"' : '') + '>' + svgOf(name) + '</i>';
  function setIcon(el, name) {
    if (!el || el.getAttribute('data-drawn') === name) return;
    el.setAttribute('data-icon', name);
    el.setAttribute('data-drawn', name);
    el.innerHTML = svgOf(name);
  }
  function hydrateIcons(root) { $$('i[data-icon]', root).forEach((el) => setIcon(el, el.getAttribute('data-icon'))); }

  /* ══════════════════════════════════════════════════════════ data (with offline fallbacks) */
  const FB_SURAH_NAMES = ('الفاتحة|البقرة|آل عمران|النساء|المائدة|الأنعام|الأعراف|الأنفال|التوبة|يونس|هود|يوسف|الرعد|إبراهيم|الحجر|النحل|الإسراء|الكهف|مريم|طه|الأنبياء|الحج|المؤمنون|النور|الفرقان|الشعراء|النمل|القصص|العنكبوت|الروم|لقمان|السجدة|الأحزاب|سبأ|فاطر|يس|الصافات|ص|الزمر|غافر|فصلت|الشورى|الزخرف|الدخان|الجاثية|الأحقاف|محمد|الفتح|الحجرات|ق|الذاريات|الطور|النجم|القمر|الرحمن|الواقعة|الحديد|المجادلة|الحشر|الممتحنة|الصف|الجمعة|المنافقون|التغابن|الطلاق|التحريم|الملك|القلم|الحاقة|المعارج|نوح|الجن|المزمل|المدثر|القيامة|الإنسان|المرسلات|النبأ|النازعات|عبس|التكوير|الانفطار|المطففين|الانشقاق|البروج|الطارق|الأعلى|الغاشية|الفجر|البلد|الشمس|الليل|الضحى|الشرح|التين|العلق|القدر|البينة|الزلزلة|العاديات|القارعة|التكاثر|العصر|الهمزة|الفيل|قريش|الماعون|الكوثر|الكافرون|النصر|المسد|الإخلاص|الفلق|الناس').split('|');
  const FB = {
    AYAH_CARDS: [
      { id: 'fb-a1', badge: 'آية ومعنى', intro: 'قال تعالى :', ayah: 'الَّذِينَ آمَنُوا وَتَطْمَئِنُّ قُلُوبُهُم بِذِكْرِ اللَّهِ ۗ أَلَا بِذِكْرِ اللَّهِ تَطْمَئِنُّ الْقُلُوبُ', surahRef: 'سورة الرعد · الآية ٢٨', meaning: 'بذكر الله وطاعته تسكن القلوب وتأنس، ويزول عنها القلق والاضطراب.' },
      { id: 'fb-a2', badge: 'آية ومعنى', intro: 'قال تعالى :', ayah: 'فَاذْكُرُونِي أَذْكُرْكُمْ وَاشْكُرُوا لِي وَلَا تَكْفُرُونِ', surahRef: 'سورة البقرة · الآية ١٥٢', meaning: 'اذكروا الله بالطاعة يذكركم بالثواب والمغفرة، واشكروا نعمه ولا تجحدوها.' },
      { id: 'fb-a3', badge: 'آية ومعنى', intro: 'قال تعالى :', ayah: 'قَالَ رَبِّ إِنِّي وَهَنَ الْعَظْمُ مِنِّي وَاشْتَعَلَ الرَّأْسُ شَيْبًا وَلَمْ أَكُن بِدُعَائِكَ رَبِّ شَقِيًّا', surahRef: 'سورة مريم · الآية ٤', meaning: 'اشتكى زكريا عليه السلام وهن العظم وشيب الرأس، وتوسّل إلى ربه بإحسانه السابق؛ فما خاب عبدٌ أكثر من الدعاء.' }
    ],
    HADITH_CARDS: [
      { id: 'fb-h1', badge: 'حديث وفائدة', intro: 'قال رسول الله ﷺ :', text: 'كَلِمَتَانِ خَفِيفَتَانِ عَلَى اللِّسَانِ، ثَقِيلَتَانِ فِي الْمِيزَانِ، حَبِيبَتَانِ إِلَى الرَّحْمَنِ: سُبْحَانَ اللَّهِ وَبِحَمْدِهِ، سُبْحَانَ اللَّهِ الْعَظِيمِ', narrator: 'عن أبي هريرة رضي الله عنه', source: 'متفق عليه', benefit: 'عمل يسير وأجر عظيم؛ فلا تحقرنّ من الذكر شيئاً.' },
      { id: 'fb-h2', badge: 'حديث وفائدة', intro: 'قال رسول الله ﷺ :', text: 'أَحَبُّ الْأَعْمَالِ إِلَى اللَّهِ أَدْوَمُهَا وَإِنْ قَلَّ', narrator: 'عن عائشة رضي الله عنها', source: 'متفق عليه', benefit: 'المداومة على العمل القليل خيرٌ من الانقطاع عن الكثير.' }
    ],
    JUZ_PAGES: [1, 22, 42, 62, 82, 102, 121, 142, 162, 182, 201, 222, 242, 262, 282, 302, 322, 342, 362, 382, 402, 422, 442, 462, 482, 502, 522, 542, 562, 582],
    SURAHS: FB_SURAH_NAMES.map((name, i) => ({ num: i + 1, name: name, ayahs: null, type: '' }))
  };
  const RAW = window.IslamicData || {};
  const LIB = window.IslamicLibrary || null;
  const LOADER = window.IslamicLibraryLoader || null;
  const CL = window.CardLayout || null;
  const I18N = window.IslamicI18n || null;
  const T = (k, vars, fallback) => {
    const text = I18N && typeof I18N.t === 'function' ? I18N.t(k, vars) : k;
    return text === k && fallback ? fallback : text;
  };
  const list = (a, fb) => (Array.isArray(a) && a.length ? a : (fb || []));
  /**
   * v5.4: the official live radio of Sheikh Abu Ishaq Al-Heweny joins the built-in stations. It is appended to the
   * shared IslamicData list itself, so the Audio room, remote catalogue, prev/next stepping and AudioEngine all treat
   * it exactly like the other radios. The stream answers 200 audio/mpeg without CORS headers: never set crossOrigin.
   */
  // Direct stream mount first (stream.php can return 403 on some clients); keep official redirect URL as fallback.
  const HEWENY_RADIO_MOUNT = 'https://radio.alhuwayni.com/listen/alhuwayni/radio.mp3';
  const HEWENY_RADIO_URL = 'https://www.alhuwayni.com/radio/stream.php?channel=alhuwayni';
  const HEWENY_RADIO = {
    id: 'alhuwayni-radio', name: 'إذاعة الشيخ أبي إسحاق الحويني', ar: 'إذاعة الشيخ أبي إسحاق الحويني', en: 'Sheikh Al-Heweny Live Radio',
    subtitle: 'البث المباشر من الموقع الرسمي', url: HEWENY_RADIO_MOUNT, urls: [HEWENY_RADIO_MOUNT, HEWENY_RADIO_URL], category: 'المشايخ',
    art: 'assets/img/sheikhs/huwayni.webp'
  };
  if (Array.isArray(RAW.QURAN_RADIOS) && !RAW.QURAN_RADIOS.some((r) => r && r.id === HEWENY_RADIO.id)) {
    try { RAW.QURAN_RADIOS.push(HEWENY_RADIO); } catch (_) { /* frozen list: added to BASE_DATA below */ }
  }
  const BASE_DATA = {
    sheikhs: list(RAW.SHEIKHS).slice(),
    radios: list(RAW.QURAN_RADIOS).slice(),
    channels: list(RAW.ISLAMIC_CHANNELS).slice()
  };
  if (!BASE_DATA.radios.some((r) => r && r.id === HEWENY_RADIO.id)) BASE_DATA.radios.push(HEWENY_RADIO);
  const DATA = {
    sheikhs: BASE_DATA.sheikhs.slice(),
    ayahs: list(RAW.AYAH_CARDS, FB.AYAH_CARDS),
    hadiths: list(RAW.HADITH_CARDS, FB.HADITH_CARDS),
    adhkar: list(RAW.ADHKAR_GROUPS),
    reciters: list(RAW.RECITERS),
    radios: BASE_DATA.radios.slice(),
    channels: BASE_DATA.channels.slice(),
    surahs: list(RAW.SURAHS, FB.SURAHS),
    juz: list(RAW.JUZ_PAGES, FB.JUZ_PAGES)
  };
  const THEMES = window.IslamicThemes.LIST;
  const DEFAULT_THEME = window.IslamicThemes.DEFAULT;
  const VALID_THEMES = new Set(THEMES.map((t) => t.id));
  /** A theme's name in the UI language. */
  const themeLabel = (t) => t ? T(t.key, null, t.ar) : '';
  // v5 library: 10 books (851 entries) from assets/library/ via IslamicLibraryLoader; inline legacy books are merged in.
  const V5_BOOK_IDS = ['ayah', 'riyad', 'raqaq', 'nawawi', 'adab', 'hisn', 'bukhari', 'muslim', 'saadi', 'fawaid'];
  const V5_NEW_BOOK_IDS = ['bukhari', 'muslim', 'saadi', 'fawaid'];
  const ALL_BOOK_IDS = V5_BOOK_IDS.concat((LIB && Array.isArray(LIB.BOOKS) ? LIB.BOOKS.map((b) => b.id) : []).filter((id) => V5_BOOK_IDS.indexOf(id) < 0));
  const CUSTOM_INFO = { customizeUrl: '', pin: '', lanIp: '', roomName: '' };
  const surahByNum = (n) => DATA.surahs.find((s) => +s.num === +n) || null;
  /** Built-in radio / channel / adhkar text in the UI language; entries customised in the Studio keep their own text. */
  const dataText = (prefix, item, field, builtin) => {
    const v = item ? item[field] : '';
    const base = item && Array.isArray(builtin) ? builtin.find((x) => x && x.id === item.id) : null;
    return base && v && base[field] === v ? T(prefix + '.' + item.id + '.' + field, null, v) : (v || '');
  };
  const radioText = (r, field) => dataText('radio', r, field, BASE_DATA.radios);
  const channelText = (ch, field) => dataText('chan', ch, field, BASE_DATA.channels);
  /** Surah name for display: Arabic in Arabic-script UIs, the standard transliteration elsewhere (fable-008). */
  const surahName = (n) => { const s = surahByNum(n); return s ? (s.en && !isRtlLang() ? s.en : s.name) : ''; };
  const reciterById = (id) => DATA.reciters.find((r) => r.id === id) || null;
  /** opus-012: a built-in reciter's name and style in the UI language; the Arabic stays the data. */
  const RECITER_STYLE_KEYS = { 'مرتل · حفص عن عاصم': 'reciterStyleHafs', 'مرتل · السور الكاملة': 'reciterStyleFull' };
  const reciterName = (r) => (r ? T('reciter.' + r.id + '.name', null, r.name) : '');
  const reciterStyle = (r) => (r && r.style ? (RECITER_STYLE_KEYS[r.style] ? T(RECITER_STYLE_KEYS[r.style], null, r.style) : r.style) : '');
  const sheikhById = (id) => DATA.sheikhs.find((s) => s.id === id) || null;

  const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];
  const WEEKDAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const EN_WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const EN_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const JUZ_ORD = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر',
    'الحادي عشر', 'الثاني عشر', 'الثالث عشر', 'الرابع عشر', 'الخامس عشر', 'السادس عشر', 'السابع عشر', 'الثامن عشر', 'التاسع عشر', 'العشرون',
    'الحادي والعشرون', 'الثاني والعشرون', 'الثالث والعشرون', 'الرابع والعشرون', 'الخامس والعشرون', 'السادس والعشرون', 'السابع والعشرون', 'الثامن والعشرون', 'التاسع والعشرون', 'الثلاثون'];
  const METHOD_AR = {
    EGYPTIAN: 'الهيئة المصرية العامة للمساحة', UMM_AL_QURA: 'تقويم أم القرى', MUSLIM_WORLD_LEAGUE: 'رابطة العالم الإسلامي',
    KARACHI: 'جامعة العلوم الإسلامية بكراتشي', DUBAI: 'دبي', KUWAIT: 'الكويت', QATAR: 'قطر', NORTH_AMERICA: 'أمريكا الشمالية (ISNA)',
    MOON_SIGHTING_COMMITTEE: 'لجنة رؤية الهلال', SINGAPORE: 'سنغافورة', OMAN_AWQAF: 'وزارة الأوقاف العُمانية',
    DIYANET: 'رئاسة الشؤون الدينية التركية (ديانت)', TEHRAN: 'معهد الجيوفيزياء بطهران'
  };
  const METHOD_EN = {
    EGYPTIAN: 'Egyptian General Authority of Survey', UMM_AL_QURA: 'Umm al-Qura', MUSLIM_WORLD_LEAGUE: 'Muslim World League',
    KARACHI: 'University of Islamic Sciences, Karachi', DUBAI: 'Dubai', KUWAIT: 'Kuwait', QATAR: 'Qatar', NORTH_AMERICA: 'North America (ISNA)',
    MOON_SIGHTING_COMMITTEE: 'Moonsighting Committee', SINGAPORE: 'Singapore', OMAN_AWQAF: 'Oman Ministry of Awqaf',
    DIYANET: 'Diyanet (Turkey)', TEHRAN: 'Institute of Geophysics, Tehran'
  };
  /** A calculation method's name: Arabic for Arabic-script UIs, English elsewhere. */
  const methodName = (id) => {
    const arabicScript = S && (S.lang === 'ar' || S.lang === 'ur' || S.lang === 'fa');
    return (arabicScript ? (METHOD_AR[id] || METHOD_EN[id]) : (METHOD_EN[id] || METHOD_AR[id])) || id || '';
  };
  const REPEAT_LABELS = { off: 'إيقاف', ayah3: 'تكرار الآية ٣×', ayahInf: 'تكرار مستمر', page: 'تكرار الصفحة', spread: 'تكرار الصفحتين', range: 'تكرار نطاق آيات' };

  /* ══════════════════════════════════════════════════════════ bridge & storage */
  function bridge(name) {
    const args = Array.prototype.slice.call(arguments, 1);
    const b = window.TvBridge;
    if (!b || typeof b[name] !== 'function') return Promise.resolve(null);
    try {
      return Promise.resolve(b[name].apply(b, args)).catch((err) => { if (!(err && err.companionOffline)) console.warn('[TvBridge.' + name + ']', err); return null; });
    } catch (err) {
      console.warn('[TvBridge.' + name + ']', err);
      return Promise.resolve(null);
    }
  }
  const hasBridge = (name) => !!(window.TvBridge && typeof window.TvBridge[name] === 'function');
  /** LG webOS TV (Glasshouse / Luna bridge) — the only surface where "TV"-specific copy and LG actions belong. */
  const IS_TV = (() => { try { return hasBridge('isTvEnvironment') && !!window.TvBridge.isTvEnvironment(); } catch (e) { return false; } })();
  const capabilities = () => hasBridge('getPlatformCapabilities') ? window.TvBridge.getPlatformCapabilities() : {};
  const nativeAlarms = () => window.IslamicAndroid && typeof window.IslamicAndroid.scheduleNativeAdhans === 'function';
  async function companionPost(path, body, pin) {
    const base = reachableCompanionBase();
    if (!base || !capabilities().isRootedLg) return false;
    const headers = { 'Content-Type': 'application/json' };
    if (pin) headers['X-Parent-Pin'] = pin;
    try {
      const res = await fetch(base + path, { method: 'POST', redirect: 'error', headers, body: JSON.stringify(body) });
      return res.ok && (await res.json()).ok === true;
    } catch (_) { return false; }
  }
  const HAS_TAURI = !!(window.__TAURI__ || window.__TAURI_INTERNALS__);
  /** The main sections (sections.js): which rooms each holds and what the family settings hide. */
  const SEC = window.Sections;
  /** A computer's page (desktop-tabs.js: desktop app, extension, web); null on TVs and phones. */
  const DT = window.DesktopTabs || null;
  function openExternal(url) {
    if (!url || !/^https?:\/\//i.test(String(url))) return false;
    if (hasBridge('openExternalUrl')) return window.TvBridge.openExternalUrl(url);
    if (HAS_TAURI) return false;
    try { const t = window.open(url, '_blank', 'noopener'); if (t) t.opener = null; return !!t; } catch (_) { return false; }
  }

  function storeGet(key, def) {
    if (hasBridge('storageGet')) return bridge('storageGet', key, def).then((v) => (v == null ? def : v));
    try { const raw = localStorage.getItem('itv.' + key); return Promise.resolve(raw ? JSON.parse(raw) : def); } catch (e) { return Promise.resolve(def); }
  }
  function storeSet(key, value) {
    if (hasBridge('storageSet')) return bridge('storageSet', key, value);
    try { localStorage.setItem('itv.' + key, JSON.stringify(value)); } catch (e) { return Promise.resolve(false); }
    return Promise.resolve(true);
  }

  const AE = window.AudioEngine || null;
  const ME = window.MushafEngine || null;
  function call(engine, label, name, args) {
    if (!engine || typeof engine[name] !== 'function') { toast(T('tstNotReady', { name: label })); return null; }
    try {
      const r = engine[name].apply(engine, args || []);
      if (r && typeof r.catch === 'function') r.catch((e) => console.warn('[' + name + ']', e));
      return r;
    } catch (e) { console.warn('[' + name + ']', e); return null; }
  }
  function me(name) { return call(ME, T('engMushaf'), name, Array.prototype.slice.call(arguments, 1)); }
  function ae(name) { return call(AE, T('engAudio'), name, Array.prototype.slice.call(arguments, 1)); }
  const audioState = () => { try { return AE && AE.getState ? AE.getState() : null; } catch (e) { return null; } };
  const mushafState = () => { try { return ME && ME.getState ? ME.getState() : null; } catch (e) { return null; } };

  /* ══════════════════════════════════════════════════════════ settings */
  const DEFAULT_IQAMA = { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 };
  const DEFAULT_ADHAN = { enabled: false, muezzin: 'makkah', fajrSpecial: true, volume: 18, prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true } };
  const DEFAULTS = {
    cityId: 'cairo', customLoc: null, method: '', madhab: '', adjust: [0, 0, 0, 0, 0, 0], hijriAdjust: 0, tzAdjustHr: 0,
    digits: 'ar', clock24: false, mushafReciter: '', audioReciter: '', pinnedHadith: '', autoContinue: true,
    theme: DEFAULT_THEME, lang: 'ar', uiMode: 'advanced', hiddenTabs: [], hiddenBooks: [], largePrint: false, books: ALL_BOOK_IDS.slice(),
    iqama: Object.assign({}, DEFAULT_IQAMA),
    adhan: JSON.parse(JSON.stringify(DEFAULT_ADHAN)),
    khatmah: { doneJuz: [], lastPage: 1 },
    safeMode: false, safePinSet: false, safePinHash: '', wizardDone: false, wizardPending: false,
    homeScene: 'theme', cardPalette: 'auto', readingIntervalSec: 45, favoriteIds: [], cardFilter: '', booksRev: 5,
    // v5.3: Sunnah-fast switches (Prayer.FAST_LABELS bits; bit 6 = Mondays & Thursdays together) and Ramadan Mode
    fastBits: 127,
    ramadan: { preview: false, suhoor: false, suhoorMin: 45 },
    weatherOptIn: false
  };
  const TIME_KEYS = ['cityId', 'customLoc', 'method', 'madhab', 'adjust', 'hijriAdjust', 'tzAdjustHr', 'clock24', 'iqama'];
  const SUHOOR_MINUTES = [30, 45, 60, 90];
  let S = JSON.parse(JSON.stringify(DEFAULTS));
  let settingsAuthoritative = false;
  let settingsReadyPromise = null;
  let bootRendered = false;
  let bootRenderedPromise = null;
  const pendingRemotePatches = [];
  function whenSettingsReady(fn) {
    if (settingsAuthoritative) { fn(); return; }
    if (settingsReadyPromise) {
      settingsReadyPromise.then(() => { if (settingsAuthoritative) fn(); });
    }
  }
  function whenBootAndSettingsReady(fn) {
    if (settingsAuthoritative && bootRendered) { fn(); return; }
    const ps = [];
    if (!settingsAuthoritative && settingsReadyPromise) ps.push(settingsReadyPromise);
    if (!bootRendered && bootRenderedPromise) ps.push(bootRenderedPromise);
    if (!ps.length) { fn(); return; }
    Promise.all(ps).then(() => { if (settingsAuthoritative && bootRendered) fn(); });
  }
  function closeSettingsIfOpen() {
    const sm = $('#settings-modal');
    if (!sm) return;
    if (modalStack.indexOf(sm) >= 0) {
      while (modalStack.indexOf(sm) >= 0) closeModal();
    } else if (sm.classList.contains('is-open')) {
      sm.classList.remove('is-open');
      sm.style.zIndex = '';
      sm.setAttribute('aria-hidden', 'true');
      invalidateFocusCache();
    }
  }
  const familyTabs = ['youtube', 'channels', 'audio', 'mushaf', 'adhkar', 'qibla', 'library'];
  let legacyProtectionLocked = false;
  // The Adhan choice (on/off and each prayer's mode) carries the time the user last changed it.
  // The companion refuses an older or unstamped change, so a stale page or a defaults fallback
  // can no longer switch the Adhan off behind the user's back.
  function adhanStamp(a) {
    const t = a && Number(a.updatedAt);
    return Number.isSafeInteger(t) && t > 0 ? t : 0;
  }
  function adhanIntent(a) {
    if (!a || typeof a !== 'object') return 'off:-';
    const pp = a.perPrayer || {}, pr = a.prayers || {};
    return (a.enabled === true ? 'on' : 'off') + ':' +
      ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].map(k => pp[k] || (pr[k] === false ? 'off' : 'audio')).join(',');
  }
  function stampAdhanChange(target) {
    const before = settingsBaseline && settingsBaseline.adhan;
    if (!target || !target.adhan || !before || adhanIntent(target.adhan) === adhanIntent(before)) return;
    if (adhanStamp(target.adhan) > adhanStamp(before)) return;
    target.adhan.updatedAt = Math.max(Date.now(), adhanStamp(before) + 1);
  }
  function normalizeSettings(raw) {
    const s = Object.assign(JSON.parse(JSON.stringify(DEFAULTS)), raw && typeof raw === 'object' ? raw : {});
    if (!Array.isArray(s.adjust) || s.adjust.length !== 6) s.adjust = [0, 0, 0, 0, 0, 0];
    s.adjust = s.adjust.map((v) => clamp(v | 0, -30, 30));
    s.hijriAdjust = clamp(s.hijriAdjust | 0, -2, 2);
    s.tzAdjustHr = clamp(s.tzAdjustHr | 0, -1, 1);
    s.autoContinue = s.autoContinue !== false;
    s.theme = VALID_THEMES.has(s.theme) ? s.theme : DEFAULT_THEME;
    s.lang = (I18N && I18N.LANGS && I18N.LANGS.some((l) => l.code === s.lang)) ? s.lang : 'ar';
    s.uiMode = s.uiMode === 'simple' ? 'simple' : 'advanced';
    s.largePrint = !!s.largePrint;
    const kh = (s.khatmah && typeof s.khatmah === 'object') ? s.khatmah : {};
    const doneJuz = Array.isArray(kh.doneJuz) ? Array.from(new Set(kh.doneJuz.map((n) => clamp(n | 0, 1, 30)))).sort((a, b) => a - b) : [];
    s.khatmah = { doneJuz, lastPage: clamp(kh.lastPage | 0 || 1, 1, 604) };
    const cl = s.customLoc;
    if (cl && typeof cl === 'object' && Number.isFinite(Number(cl.lat)) && Number.isFinite(Number(cl.lng)) && Math.abs(Number(cl.lat)) <= 85 && Math.abs(Number(cl.lng)) <= 180) {
      s.customLoc = { lat: Number(Number(cl.lat).toFixed(4)), lng: Number(Number(cl.lng).toFixed(4)), name: String(cl.name || '').trim().slice(0, 60) };
    } else {
      s.customLoc = null;
    }
    s.wizardPending = !!s.wizardPending;
    if (!Array.isArray(s.books) || !s.books.length) {
      s.books = ALL_BOOK_IDS.slice();
    } else {
      // v5 migration: saves from v4.x only knew the 6 inline books → switch the 4 new books on once
      const raw0 = raw && typeof raw === 'object' ? raw : {};
      const books0 = (raw0.booksRev | 0) < 5 ? s.books.concat(V5_NEW_BOOK_IDS) : s.books;
      const cleanBooks = ALL_BOOK_IDS.filter((id) => books0.indexOf(id) >= 0);
      s.books = cleanBooks.length ? cleanBooks : ALL_BOOK_IDS.slice();
    }
    s.booksRev = 5;
    s.hiddenTabs = familyTabs.filter(id => Array.isArray(s.hiddenTabs) && s.hiddenTabs.indexOf(id) >= 0);
    s.hiddenBooks = ALL_BOOK_IDS.filter(id => s.books.indexOf(id) < 0);
    s.homeScene = s.homeScene === 'cairo' ? 'cairo' : 'theme';
    s.cardPalette = ['auto', 'parchment', 'night'].indexOf(s.cardPalette) >= 0 ? s.cardPalette : 'auto';
    s.readingIntervalSec = [15, 30, 45, 60, 90, 120].indexOf(s.readingIntervalSec | 0) >= 0 ? (s.readingIntervalSec | 0) : 45;
    s.favoriteIds = Array.isArray(s.favoriteIds)
      ? Array.from(new Set(s.favoriteIds.filter((id) => typeof id === 'string' && id && id.length <= 80))).slice(-500)
      : [];
    s.cardFilter = (s.cardFilter === '__favorites__' || ALL_BOOK_IDS.indexOf(s.cardFilter) >= 0) ? s.cardFilter : '';
    const iq = (s.iqama && typeof s.iqama === 'object') ? s.iqama : {};
    s.iqama = {
      fajr: clamp(iq.fajr != null ? (iq.fajr | 0) : 20, 0, 45),
      dhuhr: clamp(iq.dhuhr != null ? (iq.dhuhr | 0) : 15, 0, 45),
      asr: clamp(iq.asr != null ? (iq.asr | 0) : 15, 0, 45),
      maghrib: clamp(iq.maghrib != null ? (iq.maghrib | 0) : 10, 0, 45),
      isha: clamp(iq.isha != null ? (iq.isha | 0) : 15, 0, 45)
    };
    const ad = (s.adhan && typeof s.adhan === 'object') ? s.adhan : {};
    const ap = (ad.prayers && typeof ad.prayers === 'object') ? ad.prayers : {};
    s.adhan = {
      enabled: !!ad.enabled,
      updatedAt: adhanStamp(ad),
      fajrVolume: ad.fajrVolume === 0 ? 0 : clamp(Math.round(Number(ad.fajrVolume) || 12), 8, 50),
      perPrayer: {},
      overrideSilent: ad.overrideSilent === true,
      quietHours: ad.quietHours && [ad.quietHours.start, ad.quietHours.end].every(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) ? ad.quietHours : null,
      silenceUntilMorning: Number.isSafeInteger(ad.silenceUntilMorning) && ad.silenceUntilMorning > Date.now() ? ad.silenceUntilMorning : 0,
      muezzin: ['makkah', 'madinah', 'egypt', 'aqsa'].indexOf(ad.muezzin) >= 0 ? ad.muezzin : 'makkah',
      fajrSpecial: ad.fajrSpecial !== false,
      volume: ad.volume === 0 ? 0 : clamp(ad.volume != null && Number.isFinite(Number(ad.volume)) ? Math.round(Number(ad.volume)) : 18, 8, 50),
      prayers: {
        fajr: ap.fajr !== false, dhuhr: ap.dhuhr !== false, asr: ap.asr !== false,
        maghrib: ap.maghrib !== false, isha: ap.isha !== false
      }
    };
    Object.keys(s.adhan.prayers).forEach(key => {
      const value = ad.perPrayer && ad.perPrayer[key];
      const mode = ['audio', 'visual', 'off'].indexOf(value) >= 0 ? value : (ap[key] === false ? 'off' : 'audio');
      s.adhan.perPrayer[key] = mode;
      // A single bell can disable other prayers without erasing their preferred modes.
      s.adhan.prayers[key] = ap[key] !== false && mode !== 'off';
    });
    s.iqamaChime = s.iqamaChime === true;
    delete s.safePin;
    s.safePinHash = /^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(s.safePinHash || '') ? s.safePinHash : '';
    s.safePinSet = !!(capabilities().isRootedLg && s.safePinSet === true);
    // A missing or unmigrated credential must never silently remove protection.
    s.safeMode = legacyProtectionLocked || !!s.safeMode;
    s.wizardDone = !!s.wizardDone;
    s.fastBits = Number.isFinite(Number(s.fastBits)) ? (Number(s.fastBits) & 127) : 127;
    const rm = (s.ramadan && typeof s.ramadan === 'object') ? s.ramadan : {};
    s.ramadan = {
      preview: !!rm.preview,
      suhoor: !!rm.suhoor,
      suhoorMin: SUHOOR_MINUTES.indexOf(rm.suhoorMin | 0) >= 0 ? (rm.suhoorMin | 0) : 45
    };
    s.weatherOptIn = !!s.weatherOptIn;
    if (!DATA || !Array.isArray(DATA.reciters) || !DATA.reciters.some((r) => r.id === s.mushafReciter && r.everyayahFolder)) {
      s.mushafReciter = 'husary';
    }
    return s;
  }
  let settingsBaseline = null;
  const cloneSettings = value => JSON.parse(JSON.stringify(value));
  function rememberSettings() { settingsBaseline = cloneSettings(S); }
  function reconcileSettings(base, local, remote) {
    if (JSON.stringify(base) === JSON.stringify(local)) return remote;
    if (![base, local, remote].every(v => v && typeof v === 'object' && !Array.isArray(v))) return local;
    const result = Object.assign({}, remote);
    Object.keys(local).forEach(k => {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') return;
      result[k] = reconcileSettings(base[k], local[k], remote[k]);
    });
    return result;
  }
  function mergeSiblingSettings(other) {
    const base = settingsBaseline || S;
    const merged = reconcileSettings(base, S, Object.assign({}, base, other));
    // Rooted TVs accept protection changes only after companion verification.
    // Local changes must carry a valid credential, including on a concurrent save.
    if (capabilities().isRootedLg || (S.safeMode &&
        (!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(other.safePinHash || '') ||
          (!other.safeMode && other.safePinHash !== S.safePinHash)))) {
      merged.safeMode = S.safeMode;
      merged.safePinSet = S.safePinSet;
      merged.safePinHash = S.safePinHash;
    }
    return merged;
  }
  function companionSettings() {
    const out = Object.assign({}, S);
    delete out.safePinHash;
    delete out.safePinSet;
    // Tells the companion this page stamps Adhan changes (pages from before it did not).
    out.adhanStampAware = true;
    return out;
  }
  const saveSettings = (skipMirror, candidate) => {
    if (!settingsAuthoritative || legacyProtectionLocked) return Promise.resolve(false);
    // Publish sensitive changes to other windows only after the authoritative write succeeds.
    if (candidate) {
      stampAdhanChange(candidate);
      candidate._revision = Date.now() + '-' + Math.random().toString(36).slice(2);
      return storeSet('settings', candidate).then(ok => {
        if (ok !== true) return false;
        try { localStorage.setItem('itv.settings.fast', JSON.stringify(candidate)); } catch (_) {}
        return true;
      });
    }
    S.hiddenBooks = ALL_BOOK_IDS.filter(id => S.books.indexOf(id) < 0);
    try {
      if (settingsBaseline && !capabilities().isRootedLg) {
        const sibling = JSON.parse(localStorage.getItem('itv.settings.fast') || 'null');
        if (sibling && sibling.wizardDone && sibling._revision && sibling._revision !== settingsBaseline._revision) {
          S = normalizeSettings(mergeSiblingSettings(sibling));
        }
      }
    } catch (_) {}
    stampAdhanChange(S);
    try {
      S._revision = Date.now() + '-' + Math.random().toString(36).slice(2);
      localStorage.setItem('itv.settings.fast', JSON.stringify(S));
    } catch (_) {}
    rememberSettings();
    emitV53('saved');
    if (!skipMirror && capabilities().isRootedLg) lastMirrorSave = bridge('saveSettingsBackup', companionSettings());
    return storeSet('settings', S);
  };
  let lastMirrorSave = null;
  function siblingSettings(event) {
    if (event.key === 'itv.scholars.progress.v1' && event.newValue && window.ScholarLibraries) {
      try { window.ScholarLibraries.mergeProgress(JSON.parse(event.newValue)); } catch (_) {}
      return;
    }
    if (['itv.settings.fast', 'itv.settings', 'islamic-tv.settings'].indexOf(event.key) < 0 || !event.newValue) return;
    whenSettingsReady(() => {
      let other;
      try {
        const latest = localStorage.getItem(event.key);
        if (latest && latest !== event.newValue) return;
        other = JSON.parse(event.newValue);
      } catch (_) { return; }
      if (!other || typeof other !== 'object' || Array.isArray(other) || (other._revision && other._revision === S._revision)) return;
      const merged = mergeSiblingSettings(other);
      applyRemoteSettingsPatch(merged, null, { silent: true, storage: true });
      settingsBaseline = normalizeSettings(Object.assign({}, settingsBaseline, other, {
        safeMode: S.safeMode, safePinSet: S.safePinSet, safePinHash: S.safePinHash
      }));
    });
  }
  let fullI18nLang = '';
  function refreshDynamicI18nLabels() {
    platformLabels();
    if (typeof refreshQuickLaunch === 'function' && $('#ql-mushaf-sub')) refreshQuickLaunch();
    if (AU.radios) { renderRadios(); markCurrentRadio(audioState()); }
    if (AU.built) {
      const focused = Focus.cur && Focus.cur.matches('#adhkar-switch .chip') ? Focus.cur.dataset : null;
      renderPlayer();
      renderAdhkarSwitch();
      if (AU.tab === 'adhkar') renderAdhkar();
      markCurrentRadio(audioState());
      if (focused) setFocus($('[data-action="' + focused.action + '"][data-arg="' + focused.arg + '"]'), { noScroll: true });
    }
    if (activeRoom === 'channels') renderLive();
    if (CH.seen && capabilities().hasSatellite) { renderSatPage(); paintSatState(); }
    if (AE && AE.refreshLabels) AE.refreshLabels();
    if (toastLabel && $('#toast').classList.contains('is-on')) $('#toast').textContent = toastLabel();
    if ($('#home-np')) {
      const ast = audioState();
      if (ast && ast.active) {
        const npOpenLbl = $('#np-open-label');
        if (npOpenLbl) npOpenLbl.textContent = npTab(ast);
      }
    }
    if (P && clock) {
      const now = Date.now();
      const ps = (psCache && psCache.value) ? psCache.value : prayerState(now);
      if (typeof renderDates === 'function') renderDates(now);
      if (typeof renderStatusBinds === 'function') renderStatusBinds(now, ps);
    }
    if (cards && cards.length && typeof fillCard === 'function') {
      fillCard({ skipFit: true });
      if (RM && RM.open && typeof fillReading === 'function') fillReading();
    }
    if (typeof updateReadingChrome === 'function' && $('#reading-modal')) updateReadingChrome();
    if (typeof topModal === 'function') {
      const tm = topModal();
      if (tm === $('#wizard-modal') && typeof renderWizard === 'function') renderWizard();
      if (tm === $('#books-modal') && typeof renderBooksModal === 'function') renderBooksModal();
    }
    if (M && M.st && typeof renderMushaf === 'function' && (M.inited || activeRoom === 'mushaf')) renderMushaf(M.st);
    if (typeof updateKhatmahBadge === 'function') updateKhatmahBadge();
    if (typeof updateSleepUi === 'function') updateSleepUi();
    if (typeof updateNdQuickLaunch === 'function') updateNdQuickLaunch();
    if (ND && ND.open && typeof renderNightDimPanel === 'function') renderNightDimPanel(audioState());
    if (topModal && typeof topModal === 'function' && topModal() === $('#settings-modal') && typeof renderSettings === 'function') renderSettings();
    try { if (window.LocalQuran && typeof window.LocalQuran.refresh === 'function') window.LocalQuran.refresh(); } catch (e) { /* optional module */ }
    try { if (window.RamadanMode && typeof window.RamadanMode.refresh === 'function') window.RamadanMode.refresh(); } catch (e) { /* optional module */ }
  }
  function applyLang(langCode, opts) {
    if (!I18N) return;
    I18N.setLang(langCode || 'ar');
    applyI18n(opts);
    S.digits = languageDigits(langCode);
  }
  function languageDigits(langCode) {
    const locale = I18N && I18N.LANGS && I18N.LANGS.find(l => l.code === langCode);
    if (locale && locale.digits === 'fa') return 'fa';
    if (langCode === 'ur') return S.digits;
    return langCode === 'ar' ? 'ar' : 'latn';
  }
  function ensureDomI18n(root) {
    const lang = S.lang || 'ar';
    if (!root || fullI18nLang === lang || root._i18nLang === lang) return;
    if (I18N && typeof I18N.applyDom === 'function') {
      I18N.applyDom(root);
      root._i18nLang = lang;
      if (root === document || root.id === 'room-home') refreshDynamicI18nLabels();
      else if (root.id === 'reading-modal' && typeof updateReadingChrome === 'function') updateReadingChrome();
      else if (root.id === 'night-dim-overlay' && typeof updateNdQuickLaunch === 'function') updateNdQuickLaunch();
      else if (root.id === 'wizard-modal' && typeof renderWizard === 'function') renderWizard();
    }
  }
  /* Static labels via data-i18n (incl. the v5 reading dock),
     then the dynamic v5 reading / books labels. */
  function applyI18n(opts) {
    const lang = S.lang || 'ar';
    const bootScoped = !!(opts && opts.bootScoped);
    if (I18N && typeof I18N.applyDom === 'function') {
      if (bootScoped) {
        const home = $('#room-home'), dock = $('#dock');
        if (home) { I18N.applyDom(home); home._i18nLang = lang; }
        if (dock) { I18N.applyDom(dock); dock._i18nLang = lang; }
        fullI18nLang = '';
        const runFull = () => {
          if ((S.lang || 'ar') !== lang || fullI18nLang === lang) return;
          I18N.applyDom(document);
          fullI18nLang = lang;
          refreshDynamicI18nLabels();
        };
        if (typeof requestIdleCallback === 'function') requestIdleCallback(runFull, { timeout: 1500 });
        else setTimeout(runFull, 450);
      } else {
        I18N.applyDom(document);
        fullI18nLang = lang;
      }
    }
    if (!bootScoped) {
      refreshDynamicI18nLabels();
      if (cards && cards.length) { fillCard(); if (RM.open) fillReading(); }
    } else if (cards && cards.length) {
      fillCard({ skipFit: true });
      if (RM.open) fillReading();
    }
  }
  function updateSafeBadge() {
    const b = $('#safe-badge');
    if (b) b.hidden = !S.safeMode;
    notifyUiSync();
  }
  /** Tells the phone shell (the only listener) that Safe Mode, hidden sections, the UI mode or the household's own content changed. */
  let uiSyncQueued = false;
  function notifyUiSync() {
    if (uiSyncQueued) return;
    uiSyncQueued = true;
    setTimeout(() => {
      uiSyncQueued = false;
      try { document.dispatchEvent(new Event('itv:ui-sync')); } catch (e) { /* very old WebView */ }
    }, 0);
  }
  function hiddenRoom(name) { return SEC.closed(name); }
  /** A part the family hid. Live stays open for its radios when only the channels are hidden. */
  function familyOff(name) { return SEC.isOff(name); }
  /** The TV section holds apps and inputs, so Simple Mode leaves it out. */
  function advancedOnly(name) { return name === 'tv' && S.uiMode === 'simple'; }
  function applyUiMode(mode) {
    notifyUiSync();
    const before = Focus.cur;
    const hadNativeFocus = before && document.activeElement === before;
    // Measure distance in the row people saw before the update. A trip to
    // the dock leaves that same tile as the destination of Up.
    const tile = Focus.roomMem.home;
    const row = tile && tile.matches('#quick-launch .ql-card') && inLayer(tile)
      ? $$('#quick-launch .ql-card').filter(isUsable) : null;
    SEC.hide(S.hiddenTabs);
    if (window.FamilySync) window.FamilySync.applyHiddenTabsStyle(S.hiddenTabs);
    invalidateFocusCache();
    const m = mode === 'simple' ? 'simple' : 'advanced';
    const changed = stage.dataset.ui !== m;
    stage.dataset.ui = m;
    // v5.3: body.simple-mode drives the calm, motion-free styles in v53-features.css (elders / family mode)
    if (document.body) document.body.classList.toggle('simple-mode', m === 'simple');
    if (changed) invalidateFocusCache();
    // v5.5: Simple Mode keeps the Scholars room (libraries only, no raw YouTube feed); the TV section stays advanced-only.
    if (hiddenRoom('library') && topModal() === $('#books-modal')) closeModal();
    if (hiddenRoom('qibla') && topModal() === $('#qibla-modal')) closeModal();
    if (hiddenRoom('adhkar') && DF.open) closeDhikrFocus();
    if (familyOff('channels') && topModal() === $('#picker-modal') && PK.tag === 'stream') closeModal();
    if (hiddenRoom(activeRoom) || advancedOnly(activeRoom)) {
      showRoom('home');
    } else if (changed && activeRoom === 'youtube') {
      ROOM_ENTER.youtube();
    }
    // Family changes can hide just the focused tile, tab or shortcut without changing rooms.
    if (row && !isUsable(tile) && inLayer(tile)) {
      const next = survivingHomeTile(row, tile) || defaultFocus();
      if (Focus.cur === tile) setFocus(next);
      else Focus.roomMem.home = next;
    }
    if (Focus.cur && (!isUsable(Focus.cur) || !inLayer(Focus.cur))) setFocus(defaultFocus());
    // An OK already on its way may be for the withdrawn control, including when
    // its whole room closed. For one second it only settles on the new selection.
    if (before && Focus.cur && Focus.cur !== before && activeRoom === 'home' && Focus.cur.closest('#room-home') && inLayer(Focus.cur)) {
      Focus.confirmUntil = performance.now() + 1000;
      pointerEnabled = false;
      if (hadNativeFocus && !familyOpen() && document.activeElement !== Focus.cur) Focus.cur.focus({ preventScroll: true });
    }
  }
  function applyLargePrint(on) {
    if (on) document.documentElement.dataset.fs = 'large';
    else document.documentElement.removeAttribute('data-fs');
  }
  function applyTheme(themeId) {
    const id = VALID_THEMES.has(themeId) ? themeId : DEFAULT_THEME;
    document.documentElement.dataset.theme = id;
    const metaCs = document.querySelector('meta[name="color-scheme"]');
    if (metaCs) metaCs.setAttribute('content', window.IslamicThemes.get(id).light ? 'light' : 'dark');
    applyCardPalette();
  }
  let lastCustomSig = null;
  let guideOrder = [], skippedNumbers = new Set();
  function applyCustomPayload(res) {
    if (!res || res.ok === false) return;
    const sig = JSON.stringify([res.customizeUrl, res.lanIp, res.pin, res.roomName, res.custom]);
    if (sig === lastCustomSig) return;
    lastCustomSig = sig;
    if (res.customizeUrl) CUSTOM_INFO.customizeUrl = String(res.customizeUrl);
    if (res.lanIp) CUSTOM_INFO.lanIp = String(res.lanIp);
    if (res.pin) CUSTOM_INFO.pin = String(res.pin);
    if (res.roomName) CUSTOM_INFO.roomName = String(res.roomName);
    const c = res.custom && typeof res.custom === 'object' ? res.custom : {};
    const compBase = (window.TvBridge && window.TvBridge.companionBaseUrl) || '';

    const hidSh = new Set(Array.isArray(c.hiddenSheikhs) ? c.hiddenSheikhs : []);
    const extSh = (Array.isArray(c.customSheikhs) ? c.customSheikhs : []).map((s) => Object.assign({}, s, {
      avatar: s.hasAvatar ? (compBase + '/api/custom/avatar/' + encodeURIComponent(s.channelId)) : '',
      featuredVideos: Array.isArray(s.featuredVideos) ? s.featuredVideos : []
    }));
    DATA.sheikhs = BASE_DATA.sheikhs.filter((s) => !hidSh.has(s.id)).concat(extSh);

    const hidCh = new Set(Array.isArray(c.hiddenChannels) ? c.hiddenChannels : []);
    const extCh = Array.isArray(c.customChannels) ? c.customChannels : [];
    guideOrder = Array.isArray(c.channelGuideOrder) ? c.channelGuideOrder.filter(Boolean) : [];
    skippedNumbers = new Set((Array.isArray(c.skippedChannelNumbers) ? c.skippedChannelNumbers : []).map(String));
    const ranks = new Map(), overrides = new Map();
    guideOrder.forEach((row, i) => {
      const id = row.builtinId || row.id;
      ranks.set(id, i);
      if (row.number) overrides.set(id, String(row.number));
    });
    DATA.channels = BASE_DATA.channels.filter(x => !hidCh.has(x.id)).concat(extCh)
      .map((ch, i) => ({ ch: overrides.has(ch.id) ? Object.assign({}, ch, { channelNumber: overrides.get(ch.id) }) : ch,
        rank: ranks.has(ch.id) ? ranks.get(ch.id) : guideOrder.length + i }))
      .filter(row => !skippedNumbers.has(String(row.ch.channelNumber)))
      .sort((a, b) => a.rank - b.rank).map(row => row.ch);

    const hidRad = new Set(Array.isArray(c.hiddenRadios) ? c.hiddenRadios : []);
    const extRad = Array.isArray(c.customRadios) && AE ? c.customRadios.filter(r => r && !AE.isBlockedAudio(r)) : [];
    DATA.radios = BASE_DATA.radios.filter((x) => !hidRad.has(x.id)).concat(extRad);
    updateNdQuickLaunch();

    // Refresh open surfaces cleanly
    YT.filtersBuilt = false;
    YT.cache = {};
    YT.loading = {};
    if (activeRoom === 'youtube') ROOM_ENTER.youtube();
    if (AU.radios) { renderRadios(); markCurrentRadio(audioState()); }
    renderLive();
    if (CH.seen) { CH.at = 0; if (activeRoom === 'tv' || (activeRoom === 'channels' && liveFromDish())) enterTv(); }
    refreshQuickLaunch();
    if (topModal() === $('#settings-modal')) renderSettings();
    notifyUiSync();
  }
  function syncCustomFromCompanion() {
    if (!hasBridge('getCustom')) return Promise.resolve(null);
    return bridge('getCustom').then((res) => {
      if (res && res.ok) applyCustomPayload(res);
      return res;
    });
  }
  function detectInitialCityId() {
    if (!P || typeof P.deviceZoneName !== 'function') return 'cairo';
    const zn = P.deviceZoneName();
    if (!zn) return 'cairo';
    const map = {
      'Africa/Cairo': 'cairo', 'Asia/Riyadh': 'riyadh', 'Asia/Dubai': 'dubai',
      'Asia/Kuwait': 'kuwait', 'Asia/Qatar': 'doha', 'Asia/Amman': 'amman',
      'Asia/Beirut': 'beirut', 'Asia/Damascus': 'damascus', 'Asia/Baghdad': 'baghdad',
      'Africa/Casablanca': 'casablanca', 'Africa/Algiers': 'algiers', 'Africa/Tunis': 'tunis',
      'Africa/Tripoli': 'tripoli', 'Africa/Khartoum': 'khartoum',
      'Europe/London': 'london', 'Europe/Paris': 'paris', 'Europe/Berlin': 'berlin',
      'Europe/Istanbul': 'istanbul', 'America/Toronto': 'toronto', 'America/New_York': 'newyork',
      'America/Chicago': 'chicago', 'America/Los_Angeles': 'losangeles',
      'Asia/Karachi': 'karachi', 'Asia/Jakarta': 'jakarta', 'Asia/Kuala_Lumpur': 'kualalumpur',
      'Australia/Sydney': 'sydney'
    };
    const guess = map[zn];
    return (guess && P.CITIES.some((c) => c.id === guess)) ? guess : 'cairo';
  }

  /* ══════════════════════════════════════════════════════════ power saving */
  const PW = {
    nightBacklight: 'auto', // 'auto' | 0 | 5 | 10
    idleAction: 'off',      // 'off' | 'screen_off' | 'standby'
    idleMinutes: 15,        // 5 | 15 | 30 | 60
    prayerWake: false, fajrNightDim: true, afterAdhanOff: '5m',
    wakeBeforeMin: 5,       // 5 | 10 | 15 | 20
    stayAfterMin: 30,       // 20 | 30 | 45
    nextWake: null
  };
  let lastPrayerSyncDay = '';
  function afterAdhanLabel() {
    return T('adhanLabel') + ' + ' + N(20) + ' ' + T('secUnit');
  }
  function applyPowerResponse(res) {
    if (!res || res.ok === false) return false;
    const cfg = (res.config && typeof res.config === 'object') ? res.config : res;
    if (cfg.nightBacklight !== undefined) {
      PW.nightBacklight = cfg.nightBacklight === 'auto' ? 'auto' : Number(cfg.nightBacklight);
    }
    if (cfg.idleAction !== undefined) PW.idleAction = String(cfg.idleAction || 'off');
    if (cfg.idleMinutes !== undefined) PW.idleMinutes = Number(cfg.idleMinutes) || 15;
    if (cfg.prayerWake !== undefined) PW.prayerWake = !!cfg.prayerWake;
    if (cfg.fajrNightDim !== undefined) PW.fajrNightDim = !!cfg.fajrNightDim;
    if (cfg.afterAdhanOff) PW.afterAdhanOff = cfg.afterAdhanOff;
    if (cfg.wakeBeforeMin !== undefined) PW.wakeBeforeMin = Number(cfg.wakeBeforeMin) || 5;
    if (cfg.stayAfterMin !== undefined) PW.stayAfterMin = Number(cfg.stayAfterMin) || 30;
    if ('nextWake' in res) PW.nextWake = res.nextWake || null;
    else if ('nextWake' in cfg) PW.nextWake = cfg.nextWake || null;
    return true;
  }
  function formatNextWake(nw) {
    if (!nw || typeof nw !== 'object') return '';
    const wakeMs = Number(nw.wakeMs != null ? nw.wakeMs : (nw.wakeAt != null ? nw.wakeAt : (nw.timeMs != null ? nw.timeMs : NaN)));
    const key = nw.key || '';
    const row = key ? ROWS.find((r) => r.key === key) : null;
    const name = nw.name || (row ? row.name : '');
    let timeStr = '';
    if (Number.isFinite(wakeMs) && wakeMs > 0 && clock) {
      const t = hm(wakeMs);
      timeStr = t.text + (t.suf ? ' ' + t.suf : '');
    } else if (Number.isFinite(Number(nw.hour)) && Number.isFinite(Number(nw.minute))) {
      let h = Number(nw.hour);
      const m = Number(nw.minute);
      let suf = '';
      if (!S.clock24) { suf = h < 12 ? T('clockAm', null, 'ص') : T('clockPm', null, 'م'); h = h % 12 || 12; }
      timeStr = N((S.clock24 ? pad(h) : h) + ':' + pad(m)) + (suf ? ' ' + suf : '');
    }
    return [name, timeStr].filter(Boolean).join(' ');
  }
  function syncPowerConfig() {
    if (!hasBridge('getPowerConfig')) return Promise.resolve(null);
    return bridge('getPowerConfig').then((res) => {
      const before = JSON.stringify(PW);
      if (applyPowerResponse(res) && JSON.stringify(PW) !== before && topModal() === $('#settings-modal')) {
        renderSettings();
      }
      return res;
    });
  }
  function prayerMode(key, at) {
    const a = S.adhan;
    if (!a.enabled || !a.prayers[key]) return 'off';
    const mode = (a.perPrayer || {})[key] || 'audio';
    if (mode !== 'audio') return mode;
    if (S.adhanMode === 'visual' || a.silenceUntilMorning > at) return 'visual';
    const q = a.quietHours;
    if (q) {
      const time = clock.wall(at).toISOString().slice(11, 16);
      if (q.start < q.end ? time >= q.start && time < q.end : q.start > q.end && (time >= q.start || time < q.end)) return 'visual';
    }
    return 'audio';
  }
  const adhanSound = key => key === 'fajr' && S.adhan.fajrSpecial ? 'fajr' : S.adhan.muezzin;
  function adhanVolume(key) {
    const vol = key === 'fajr' ? S.adhan.fajrVolume : S.adhan.volume;
    return vol === 0 ? 60 : clamp(vol * 2, 16, 100);
  }
  function pushPrayerScheduleToCompanion() {
    if (!P || !clock || !settingsAuthoritative || S.locationPending) return Promise.resolve(null);
    const now = Date.now();
    lastPrayerSyncDay = todayKey(now);
    const daysAhead = nativeAlarms() ? 15 : 3;
    const list = P.buildPrayerSchedule(prayerParams(), clock, now, nativeAlarms() ? 900000 : 65000, daysAhead)
      .map(p => ({ key: p.key, name: rowName(p.key, p.timeMs), timeMs: Math.trunc(p.timeMs) }));
    if (nativeAlarms()) {
      const items = list.filter(p => p.timeMs >= now - 900000 && p.timeMs <= now + 14 * 86400000 && prayerMode(p.key, p.timeMs) === 'audio')
        .slice(0, 75)
        .map(p => {
          const audioId = adhanSound(p.key);
          return { timeMs: p.timeMs, prayer: p.key, occurrenceId: p.key + ':' + p.timeMs,
            title: T('timeForPrayer', { name: p.name }), subtitle: cityLabel(city),
            audioId, url: STANDALONE_ADHAN_URLS[audioId], volume: adhanVolume(p.key), overrideSilent: S.adhan.overrideSilent };
        });
      try {
        if (window.IslamicAndroid.scheduleNativeAdhans(JSON.stringify(items)) === false && items.length) toast(T('alarmPermission'));
      } catch (_) { toast(T('alarmPermission')); }
    }
    if (!capabilities().isRootedLg) return Promise.resolve(null);
    if (!list.length || !hasBridge('syncPrayerSchedule')) return Promise.resolve(null);
    return bridge('syncPrayerSchedule', list).then((res) => {
      if (applyPowerResponse(res) && topModal() === $('#settings-modal')) {
        renderSettings();
      }
      return res;
    });
  }
  function updatePowerConfig(patch, toastMsg) {
    Object.assign(PW, patch);
    if (topModal() === $('#settings-modal')) renderSettings();
    if (toastMsg) toast(toastMsg);
    if (!hasBridge('setPowerConfig')) return Promise.resolve(null);
    return bridge('setPowerConfig', patch).then((res) => {
      const before = JSON.stringify(PW);
      if (applyPowerResponse(res) && JSON.stringify(PW) !== before && topModal() === $('#settings-modal')) {
        renderSettings();
      }
      if (patch.prayerWake && !PW.nextWake) {
        pushPrayerScheduleToCompanion();
      }
      return res;
    });
  }

  /* ══════════════════════════════════════════════════════════ formatting */
  const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  const FA_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
  const N = (v) => {
    if (S.digits === 'latn') return String(v);
    const tbl = S.digits === 'fa' ? FA_DIGITS : AR_DIGITS;
    return String(v).replace(/[0-9]/g, (d) => tbl[d]);
  };
  const isRtlLang = () => (I18N && typeof I18N.isRtl === 'function') ? I18N.isRtl() : (S.lang === 'ar' || S.lang === 'ur' || S.lang === 'fa');
  const cityLabel = (c) => {
    if (!c) return '—';
    return isRtlLang() ? (c.ar + (c.countryAr ? ' · ' + c.countryAr : '')) : ((c.en || c.ar) + (c.countryEn ? ' · ' + c.countryEn : ''));
  };
  function displayWall(ms) { return clock.wall(ms + (S.tzAdjustHr | 0) * 3600000); }
  function hm(ms) {
    if (!isFinite(ms)) return { text: '—', suf: '' };
    const w = displayWall(ms);
    let h = w.getUTCHours();
    const m = w.getUTCMinutes();
    let suf = '';
    if (!S.clock24) {
      suf = h < 12 ? T('clockAm', null, 'AM') : T('clockPm', null, 'PM');
      h = h % 12 || 12;
    }
    return { text: N((S.clock24 ? pad(h) : h) + ':' + pad(m)), suf: suf };
  }
  function hms(ms, withSec) {
    if (!isFinite(ms)) return '—';
    let s = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(s / 3600); s -= h * 3600;
    const m = Math.floor(s / 60); s -= m * 60;
    if (withSec === false) {
      if (h) return N(h + ':' + pad(m));
      const mm = Math.max(1, m);
      if (S.lang && S.lang !== 'ar') return N(mm) + ' ' + (T('minUnit') || 'min');
      return mm === 1 ? 'دقيقة واحدة' : mm === 2 ? 'دقيقتان' : N(mm) + (mm <= 10 ? ' دقائق' : ' دقيقة');
    }
    return N(h ? h + ':' + pad(m) + ':' + pad(s) : m + ':' + pad(s));
  }
  /** A percentage with the script's own sign (٪ in Arabic-script UIs). */
  const pctText = (v) => N(v) + (isRtlLang() ? '٪' : '%');
  const ornate = (t) => (/[﴿﴾]/.test(t) ? esc(t) : '<span class="orn">﴿</span>' + esc(t) + '<span class="orn">﴾</span>');
  function textOf(html) {
    const s = String(html == null ? '' : html);
    if (!/[<&]/.test(s)) return s.trim();
    try { return new DOMParser().parseFromString(s, 'text/html').body.textContent.trim(); } catch (e) { return s.trim(); }
  }

  /* ══════════════════════════════════════════════════════════ toast */
  let toastTimer = null, toastLabel = null;
  function toast(msg, ms) {
    const t = $('#toast');
    toastLabel = typeof msg === 'function' ? msg : null;
    t.textContent = toastLabel ? toastLabel() : msg;
    t.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.classList.remove('is-on'); toastLabel = null; }, ms || 2800);
  }

  /* ══════════════════════════════════════════════════════════ stage scale */
  let SCALE = 1;
  let wallpaperFit = null; // the live wallpaper's TV style lays the stage out between its two icon panels
  /** The prayer arch and the reading card are drawn for one height: draw them again when a window's shape changes it. */
  function setStageHeight(px) {
    if (stage.style.height === px + 'px') return;
    stage.style.height = px + 'px';
    if (bootRendered && !isWallpaperSurface) { buildMihrab(); refitAll(); }
  }
  function fitStage() {
    if (wallpaperFit && window.innerWidth && window.innerHeight) {
      SCALE = wallpaperFit(stage, window.innerWidth, window.innerHeight);
      return;
    }
    invalidateFocusCache();
    const w = window.innerWidth, h = window.innerHeight;
    if (w === 0 || h === 0) return;
    if (w === 1920 && h === 1080) {
      const leftMobile = stage.classList.contains('is-mobile-portrait');
      SCALE = 1;
      stage.style.width = '1920px';
      setStageHeight(1080);
      stage.style.transform = 'none';
      stage.style.removeProperty('--uw-pad');
      stage.classList.remove('is-ultrawide', 'is-mobile-portrait');
      document.documentElement.classList.remove('is-mobile-portrait');
      if (leftMobile) { try { refitAll(); } catch (_) {} }
      return;
    }
    const aspect = w / (h || 1);
    const isNonTv = !hasBridge('isTvEnvironment') || !window.TvBridge.isTvEnvironment();
    const effW = Math.min(w, (window.visualViewport && window.visualViewport.width) || w);
    const forceTv = document.body.classList.contains('force-tv-view');
    const docMode = (document.documentElement.dataset && document.documentElement.dataset.mode) || '';
    const isAndroidPhone = !!window.IslamicAndroid && !forceTv;
    // preboot.js owns the choice: touch input and a short side under 900px, never on a TV platform.
    const layout = window.__ITV_LAYOUT__;
    const isMobilePortrait = layout ? layout.isTouchLayout() : isAndroidPhone || (
      isNonTv
      && !document.body.classList.contains('mode-wallpaper') && docMode !== 'wallpaper'
      && !document.body.classList.contains('mode-desktop') && docMode !== 'desktop'
      && !forceTv
      && effW < 900 && h > effW
    );
    if (isMobilePortrait) {
      const changed = !stage.classList.contains('is-mobile-portrait');
      SCALE = 1;
      stage.style.width = '100%';
      stage.style.height = 'auto';
      stage.style.transform = 'none';
      stage.style.removeProperty('--uw-pad');
      stage.classList.remove('is-ultrawide');
      stage.classList.add('is-mobile-portrait');
      document.documentElement.classList.add('is-mobile-portrait');
      if (changed) { try { fitCard(); if (RM && RM.open) fitReading(); } catch (_) {} }
      return;
    }
    const leftMobile = stage.classList.contains('is-mobile-portrait');
    stage.classList.remove('is-mobile-portrait');
    document.documentElement.classList.remove('is-mobile-portrait');
    if (isNonTv && aspect > (16 / 9 + 0.015)) {
      // Wide browser windows & 21:9 / 32:9 ultrawide monitors: fill 100% edge-to-edge with zero black bars
      SCALE = h / 1080 || 1;
      const logicalW = Math.min(3840, Math.max(1920, Math.round(w / SCALE)));
      const uwPad = Math.max(56, Math.round((logicalW - 2360) / 2));
      stage.style.width = logicalW + 'px';
      setStageHeight(1080);
      stage.style.setProperty('--uw-pad', uwPad + 'px');
      stage.classList.add('is-ultrawide');
      stage.style.transform = 'translate(' + Math.round((w - logicalW * SCALE) / 2) + 'px,0px) scale(' + SCALE + ')';
      if (leftMobile) { try { refitAll(); } catch (_) {} }
      return;
    }
    stage.style.width = '1920px';
    stage.style.removeProperty('--uw-pad');
    stage.classList.remove('is-ultrawide');
    SCALE = Math.min(w / 1920, h / 1080) || 1;
    // A computer's page and the live wallpaper fill 16:10, 3:2 and taller screens: a letterboxed stage left a visible
    // band above and below. A TV keeps its 16:9 stage, and a page never grows past 4:3 (a tall, narrow window).
    const fills = isNonTv && !forceTv && !capabilities().isAndroidTv;
    const stageH = isWallpaperSurface ? Math.max(1080, Math.round(h / SCALE)) : fills ? clamp(Math.round(h / SCALE), 1080, 1440) : 1080;
    setStageHeight(stageH);
    stage.style.transform = 'translate(' + (w - 1920 * SCALE) / 2 + 'px,' + (h - stageH * SCALE) / 2 + 'px) scale(' + SCALE + ')';
    if (leftMobile) { try { refitAll(); } catch (_) {} }
  }

  /* ══════════════════════════════════════════════════════════ prayer engine */
  const P = window.Prayer || null;
  let city = null, clock = null, dayCache = { key: null };
  const ROWS = [
    { key: 'fajr', name: 'الفجر', idx: 0 },
    { key: 'sunrise', name: 'الشروق', idx: 1 },
    { key: 'dhuhr', name: 'الظهر', idx: 2 },
    { key: 'asr', name: 'العصر', idx: 3 },
    { key: 'maghrib', name: 'المغرب', idx: 4 },
    { key: 'isha', name: 'العشاء', idx: 5 },
    { key: 'third', name: 'الثلث الأخير', idx: -1 }
  ];
  const PRAYER_KEYS = { fajr: 1, dhuhr: 1, asr: 1, maghrib: 1, isha: 1 };
  const IQAMA_MIN = { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 };
  const iqamaOf = (key) => (S.iqama && S.iqama[key] != null ? (S.iqama[key] | 0) : (IQAMA_MIN[key] || 0));
  const CLOCK_RING_C = 584.34;
  const DHIKR_RING_C = 339.29;
  const fmtMmSs = (ms) => {
    const tot = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(tot / 60);
    const s = tot % 60;
    return N(pad(m) + ':' + pad(s));
  };

  function nearestCityTo(lat, lng) {
    let best = P.CITIES[0], bestD = Infinity;
    for (let i = 0; i < P.CITIES.length; i++) {
      const c = P.CITIES[i];
      const d = Math.hypot(c.lat - lat, c.lng - lng);
      if (d < bestD) { bestD = d; best = c; }
    }
    return best;
  }
  function initLocation() {
    if (!P) return;
    if (S.customLoc && Number.isFinite(S.customLoc.lat) && Number.isFinite(S.customLoc.lng)) {
      const near = nearestCityTo(S.customLoc.lat, S.customLoc.lng);
      const nm = S.customLoc.name || (isRtlLang() ? near.ar : (near.en || near.ar));
      city = Object.assign({}, near, { lat: S.customLoc.lat, lng: S.customLoc.lng, ar: nm, en: nm });
    } else {
      city = P.cityById(S.cityId);
    }
    clock = P.clockFor(city);
    dayCache = { key: null };
    invalidatePrayerCache();
    $('#loc-label').textContent = S.locationPending && !isDemoPreview && !isWallpaperSurface ? T('pickCityTitle') : cityLabel(city);
  }
  const prayerParams = () => ({ method: S.method || city.method, madhab: S.madhab || city.madhab, adjust: S.adjust, hijriAdjust: S.hijriAdjust });

  let timesMissingTold = false;
  function daySchedule(now) {
    const key = clock.dayStart(now, 0);
    if (dayCache.key === key) return dayCache;
    const p = prayerParams();
    const T0 = P.timesFor(p, clock, now, 0);
    const T1 = P.timesFor(p, clock, now, 1);
    const Tm = P.timesFor(p, clock, now, -1);
    // الثلث الأخير: Maghrib + 2/3 of the night up to the next Fajr.
    const thirdTonight = T0[4] + Math.round((T1[0] - T0[4]) * 2 / 3);
    const thirdLastNight = Tm[4] + Math.round((T0[0] - Tm[4]) * 2 / 3);
    let events = [
      { key: 'maghrib', t: Tm[4] }, { key: 'isha', t: Tm[5] }, { key: 'third', t: thirdLastNight },
      { key: 'fajr', t: T0[0] }, { key: 'sunrise', t: T0[1] }, { key: 'dhuhr', t: T0[2] },
      { key: 'asr', t: T0[3] }, { key: 'maghrib', t: T0[4] }, { key: 'isha', t: T0[5] },
      { key: 'third', t: thirdTonight }, { key: 'fajr', t: T1[0] }
    ];
    if (!events.every((e) => isFinite(e.t))) {
      // Far north or south the sun may not rise or set for weeks. Count to the times this place does have.
      events = [];
      [Tm, T0, T1].forEach((day) => day.forEach((t, i) => { if (isFinite(t)) events.push({ key: ROWS.find((r) => r.idx === i).key, t: t }); }));
      if (!timesMissingTold) { timesMissingTold = true; toast(() => T('timesMissing'), 9000); }
    }
    events.sort((a, b) => a.t - b.t);
    dayCache = {
      key: key, T0: T0, T1: T1, Tm: Tm,
      thirdTonight: thirdTonight,
      thirdLastNight: thirdLastNight,
      events: events
    };
    return dayCache;
  }
  const rowName = (key, now) => {
    const fri = !!(P && clock && P.isFriday(clock, now));
    if (I18N && typeof I18N.prayerName === 'function') return I18N.prayerName(key, fri);
    return key === 'dhuhr' && fri ? 'الجمعة' : (ROWS.find((r) => r.key === key) || {}).name;
  };

  function prayerState(now) {
    const d = daySchedule(now);
    // After midnight (before Fajr) the night in progress began with yesterday's Maghrib.
    const third = now < d.T0[0] ? d.thirdLastNight : d.thirdTonight;
    const events = d.events;
    let i = -1;
    for (let k = 0; k < events.length; k++) {
      if (events[k].t > now) { i = k; break; }
    }
    if (i < 1) i = i < 0 ? events.length - 1 : 1;
    const next = events[i], prev = events[i - 1];
    const afterIsha = now >= d.T0[5];
    const rows = ROWS.map((r) => {
      let t = r.key === 'third' ? third : (r.key === 'fajr' && afterIsha ? d.T1[0] : d.T0[r.idx]);
      const isNext = r.key === next.key;
      if (isNext) t = next.t;
      return { key: r.key, name: rowName(r.key, now), t: t, next: isNext, past: !isNext && t <= now };
    });
    const sincePrev = now - prev.t;
    const iqMin = iqamaOf(prev.key);
    const iqamaRemMs = iqMin > 0 ? Math.max(0, iqMin * 60000 - sincePrev) : 0;
    const isIqama = iqMin > 0 && sincePrev >= 0 && iqamaRemMs > 0;
    const remNext = next.t - now;
    const isSoon = !isIqama && remNext > 0 && remNext <= 15 * 60000;
    return {
      rows: rows, next: next, prev: prev, d: d,
      progress: clamp(sincePrev / Math.max(1, next.t - prev.t), 0, 1),
      sincePrev: sincePrev,
      iqamaRemMs: iqamaRemMs,
      isIqama: isIqama,
      isSoon: isSoon,
      isNow: isIqama
    };
  }
  const psCache = { minute: null, cityId: null, value: null };
  function invalidatePrayerCache() {
    psCache.minute = null;
    psCache.value = null;
  }
  function cachedPrayerState(now, minute) {
    const min = minute != null ? minute : Math.floor(now / 60000);
    const curCityId = city ? city.id : null;
    if (psCache.value && psCache.minute === min && psCache.cityId === curCityId && now < psCache.value.next.t) {
      const ps = psCache.value;
      const sincePrev = now - ps.prev.t;
      const iqMin = iqamaOf(ps.prev.key);
      const iqamaRemMs = iqMin > 0 ? Math.max(0, iqMin * 60000 - sincePrev) : 0;
      const isIqama = iqMin > 0 && sincePrev >= 0 && iqamaRemMs > 0;
      const remNext = ps.next.t - now;
      ps.progress = clamp(sincePrev / Math.max(1, ps.next.t - ps.prev.t), 0, 1);
      ps.sincePrev = sincePrev;
      ps.iqamaRemMs = iqamaRemMs;
      ps.isIqama = isIqama;
      ps.isSoon = !isIqama && remNext > 0 && remNext <= 15 * 60000;
      ps.isNow = isIqama;
      return { ps: ps, fresh: false };
    }
    const ps = prayerState(now);
    psCache.minute = min;
    psCache.cityId = curCityId;
    psCache.value = ps;
    return { ps: ps, fresh: true };
  }

  /* ══════════════════════════════════════════════════════════ home: mihrab, dial, clock */
  function archPath(x, y, w, h, shoulder, r) {
    const cx = x + w / 2, sy = y + shoulder, b = y + h;
    return 'M' + x + ',' + (b - r) + ' L' + x + ',' + sy +
      ' C' + x + ',' + (y + shoulder * 0.46) + ' ' + (x + w * 0.27) + ',' + (y + shoulder * 0.15) + ' ' + cx + ',' + y +
      ' C' + (x + w * 0.73) + ',' + (y + shoulder * 0.15) + ' ' + (x + w) + ',' + (y + shoulder * 0.46) + ' ' + (x + w) + ',' + sy +
      ' L' + (x + w) + ',' + (b - r) + ' Q' + (x + w) + ',' + b + ' ' + (x + w - r) + ',' + b +
      ' L' + (x + r) + ',' + b + ' Q' + x + ',' + b + ' ' + x + ',' + (b - r) + ' Z';
  }
  function buildMihrab() {
    const m = $('#mihrab');
    const W = m.offsetWidth || 560, H = isWallpaperSurface ? 842 : m.offsetHeight || 842, SH = 236; // the wallpaper's height is fixed in desktop-modes.css, which applies after boot
    if (W === 560 && H === 842 && !m.dataset.drawn) return; // index.html already has this size
    m.dataset.drawn = '1';
    $('#mihrab-glass').style.clipPath = "path('" + archPath(0, 0, W, H, SH, 18) + "')";
    $('#mihrab-frame').setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    $('#mihrab-outer').setAttribute('d', archPath(1.5, 1.5, W - 3, H - 3, SH, 17));
    $('#mihrab-inner').setAttribute('d', archPath(11, 14, W - 22, H - 25, SH - 8, 10));
  }
  function buildDial() {
    let ticks = '';
    for (let i = 0; i < 60; i++) {
      const major = i % 5 === 0, a = i * Math.PI / 30, r1 = major ? 76 : 80.5, r2 = 85;
      ticks += '<line class="tick' + (major ? ' major' : '') + '" x1="' + (100 + r1 * Math.sin(a)).toFixed(2) + '" y1="' + (100 - r1 * Math.cos(a)).toFixed(2) +
        '" x2="' + (100 + r2 * Math.sin(a)).toFixed(2) + '" y2="' + (100 - r2 * Math.cos(a)).toFixed(2) + '"/>';
    }
    $('#analog-ticks').innerHTML = ticks;
    $('#analog-numerals').innerHTML = [[12, 0], [3, 90], [6, 180], [9, 270]].map((p) => {
      const a = p[1] * Math.PI / 180;
      return '<text x="' + (100 + 63 * Math.sin(a)).toFixed(1) + '" y="' + (100 - 63 * Math.cos(a)).toFixed(1) + '">' + N(p[0]) + '</text>';
    }).join('');
  }
  let elHandS, elHandM, elHandH, elDigTime, elDigSec, elDigAmpm, elNextRibbon, elNextLabel, elNextCount, elNextProgress, elClockArc, elNdProgFill;
  function cacheHomeRefs() {
    elHandS = $('#hand-s');
    elHandM = $('#hand-m');
    elHandH = $('#hand-h');
    elDigTime = $('#dig-time');
    elDigSec = $('#dig-sec');
    elDigAmpm = $('#dig-ampm');
    elNextRibbon = $('#next-ribbon');
    elNextLabel = $('#next-label');
    elNextCount = $('#next-count');
    elNextProgress = $('#next-progress');
    elClockArc = $('#clock-arc');
    elNdProgFill = $('#nd-prog-fill');
    if (elNextProgress) {
      elNextProgress.style.width = '100%';
      elNextProgress.style.transformOrigin = 'right center';
      elNextProgress.style.transform = 'scaleX(0)';
    }
    if (elNdProgFill) {
      elNdProgFill.style.width = '100%';
      elNdProgFill.style.transformOrigin = 'right center';
      elNdProgFill.style.transform = 'scaleX(0)';
    }
  }
  const handDeg = {};
  function setHand(el, id, deg) {
    if (!el) return;
    const prev = handDeg[id];
    if (prev != null) {
      const base = prev - (((prev % 360) + 360) % 360);
      deg = base + deg;
      if (deg < prev - 0.01) deg += 360;
    }
    if (prev === deg) return;
    handDeg[id] = deg;
    el.style.transform = 'rotate(' + deg + 'deg)';
  }
  function buildPrayerList() {
    $('#prayer-list').innerHTML = ROWS.map((r) =>
      '<li class="pr-row' + (r.key === 'third' ? ' is-third' : '') + '" data-key="' + r.key + '">' +
      '<span class="pr-name">' + (r.key === 'third' ? ic('moon') : '') + '<span class="pr-label">' + r.name + '</span></span>' +
      '<span class="pr-time"><span class="pr-hm">--:--</span><small></small></span></li>').join('');
  }

  /** New text in the same text node: the clock changes every second, all day. */
  function setText(el, text) {
    if (!el) return;
    const node = el.firstChild;
    if (node && node.nodeType === 3 && !node.nextSibling) node.nodeValue = text;
    else el.textContent = text;
  }
  let lastClockMin = null, lastSecText = '';
  function updateClocks(now) {
    if (!clock) return;
    const w = displayWall(now);
    const h = w.getUTCHours(), m = w.getUTCMinutes(), s = w.getUTCSeconds();
    setHand(elHandS, 'hand-s', s * 6);
    const secText = ':' + N(pad(s));
    if (secText !== lastSecText) {
      lastSecText = secText;
      setText(elDigSec, secText);
    }
    const minKey = Math.floor(now / 60000);
    if (minKey !== lastClockMin) {
      lastClockMin = minKey;
      setHand(elHandM, 'hand-m', m * 6);
      setHand(elHandH, 'hand-h', (h % 12) * 30 + m * 0.5);
      const t = hm(now);
      setText(elDigTime, t.text);
      setText(elDigAmpm, t.suf);
    }
  }

  let lastPrayerSig = '', lastPrayerSnapshot = null;
  function renderPrayers(ps) {
    lastPrayerSnapshot = ps;
    const sig = ps.rows.map((r) => r.key + r.t + r.next + r.past + r.name).join('|') + S.digits + S.clock24;
    if (sig === lastPrayerSig) return;
    lastPrayerSig = sig;
    ps.rows.forEach((r) => {
      const li = $('.pr-row[data-key="' + r.key + '"]');
      if (!li) return;
      li.classList.toggle('is-next', r.next);
      li.classList.toggle('is-past', r.past);
      $('.pr-label', li).textContent = r.name;
      const prName = $('.pr-name', li);
      if (prName) { prName.setAttribute('data-badge-next', TT('badgeNext')); prName.setAttribute('data-badge-soon', TT('badgeSoon')); }
      const t = hm(r.t);
      $('.pr-hm', li).textContent = t.text;
      $('small', li).textContent = t.suf;
    });
  }

  let lastLabelKey = '', lastCountText = '', lastProgressPct = '', lastIsNow = null, lastIsSoon = null, lastSoonKey = '';
  let lastTrayTickMin = -1, lastTrayLabelKey = '';
  /**
   * Puts the bold prayer name exactly where {name} sits in a localized template, so word order stays natural
   * ("{name} vaktine kalan", "距{name}还有", "{name} में शेष समय") instead of appending the name at the end.
   */
  function boldNameIn(tpl, name) {
    const t = String(tpl == null ? '' : tpl);
    const i = t.indexOf('{name}');
    if (i < 0) return esc(t) + ' <b>' + esc(name) + '</b>';
    return esc(t.slice(0, i)) + '<b>' + esc(name) + '</b>' + esc(t.slice(i + 6));
  }
  function updateCountdown(ps, now) {
    if (ps.isIqama !== lastIsNow) {
      lastIsNow = ps.isIqama;
      if (elNextRibbon) {
        elNextRibbon.classList.toggle('is-now', !!ps.isIqama);
        elNextRibbon.classList.toggle('is-iqama', !!ps.isIqama);
      }
      const mihrabEl = $('.mihrab');
      if (mihrabEl) mihrabEl.classList.toggle('is-iqama', !!ps.isIqama);
    }
    const soonKey = ps.isSoon ? ps.next.key : '';
    if (ps.isSoon !== lastIsSoon || soonKey !== lastSoonKey) {
      lastIsSoon = ps.isSoon;
      lastSoonKey = soonKey;
      if (elNextRibbon) elNextRibbon.classList.toggle('is-soon', !!ps.isSoon);
      const mihrabEl = $('.mihrab');
      if (mihrabEl) mihrabEl.classList.toggle('is-soon', !!ps.isSoon);
      $$('#prayer-list .pr-row').forEach((li) => {
        li.classList.toggle('is-soon', !!ps.isSoon && li.dataset.key === ps.next.key);
      });
    }
    let labelKey, countText;
    if (ps.isIqama) {
      const nm = rowName(ps.prev.key, now);
      labelKey = 'iqama|' + nm + '|' + S.lang;
      if (labelKey !== lastLabelKey) {
        lastLabelKey = labelKey;
        // masjidIqamaLabel is a standalone label in every language ("Kamete kalan", "伊卡玛倒计时"); the count follows below
        const iqLbl = TT('masjidIqamaLabel', 'الإقامة بعد');
        if (elNextLabel) elNextLabel.innerHTML = boldNameIn(T('timeForPrayer'), nm) + ' · ' + esc(iqLbl);
      }
      countText = fmtMmSs(ps.iqamaRemMs);
    } else {
      const nm = rowName(ps.next.key, now);
      labelKey = 'next|' + nm + '|' + S.lang;
      if (labelKey !== lastLabelKey) {
        lastLabelKey = labelKey;
        if (elNextLabel) elNextLabel.innerHTML = boldNameIn(T('remainingTo'), nm);
      }
      countText = hms(ps.next.t - now);
    }
    if (countText !== lastCountText) {
      lastCountText = countText;
      setText(elNextCount, countText);
    }
    const pct = ps.progress.toFixed(3);
    if (pct !== lastProgressPct) {
      lastProgressPct = pct;
      if (elNextProgress) elNextProgress.style.transform = 'scaleX(' + pct + ')';
      if (elClockArc) elClockArc.style.strokeDashoffset = (CLOCK_RING_C * (1 - ps.progress)).toFixed(2);
    }
    dispatchTrayTick(ps, now, labelKey);
  }

  const HOUR_UNIT_MAP = {
    ar: 'س', en: 'h', fr: 'h', tr: 'sa', ur: 'گھنٹہ', id: 'j', bn: 'ঘ', ms: 'j',
    ru: 'ч', de: 'Std', zh: '小时', es: 'h', fa: 'ساعت', hi: 'घं', sw: 'saa'
  };
  function fmtTrayRem(remMs) {
    const remMins = Math.max(0, Math.round(remMs / 60000));
    const remH = Math.floor(remMins / 60), remM = remMins % 60;
    const hU = TT('hourUnit', HOUR_UNIT_MAP[S.lang] || 'h');
    const mU = TT('minUnit', 'm');
    return (remH > 0 ? (N(remH) + hU + ' ') : '') + N(remM) + mU;
  }
  function dispatchTrayTick(ps, now, labelKey) {
    if (!ps || !ps.next) return;
    const trayMin = Math.floor(now / 60000);
    const key = labelKey || ('next|' + ps.next.key + '|' + S.lang);
    if (trayMin === lastTrayTickMin && key === lastTrayLabelKey) return;
    lastTrayTickMin = trayMin;
    lastTrayLabelKey = key;
    try {
      window.dispatchEvent(new CustomEvent('islamic:prayer-tick', {
        detail: { nextKey: ps.next.key, nextName: rowName(ps.next.key, now), remainingText: fmtTrayRem(ps.next.t - now) }
      }));
    } catch (_) {}
  }

  let dismissedBannerKey = '', bannerVisible = false;
  function dismissPrayerBanner() {
    const el = $('#prayer-banner');
    if (el && el.dataset.occ) dismissedBannerKey = el.dataset.occ;
    if (el) { el.classList.remove('is-open'); el.hidden = true; }
    bannerVisible = false;
    if (ND.open && !paused) scheduleTick();
  }
  const firedStorage = 'islamic-tv.lastAdhan';
  let lastAdhanFiredKey = '', claimingAdhan = '';
  function alreadyFired(id) {
    if (id === lastAdhanFiredKey) return true;
    try {
      const saved = JSON.parse(localStorage.getItem(firedStorage));
      return !!saved && saved.occurrenceId === id && Date.now() - saved.timestamp < 900000;
    } catch (_) { return false; }
  }
  function markFired(occurrenceId) {
    lastAdhanFiredKey = occurrenceId;
    try { localStorage.setItem(firedStorage, JSON.stringify({ occurrenceId, timestamp: Date.now() })); } catch (_) {}
  }
  let PREVIEW_RAMADAN = false, PREVIEW_EID = false;
  /** v5.3: Ramadan Mode outside Ramadan — the ?ramadan=1 preview link or the Settings "Preview / Enable" switch. */
  const isRamadanPreview = () => !!(PREVIEW_RAMADAN || (S.ramadan && S.ramadan.preview));
  // The Android phone build replaces the five IslamCan URLs with bundled Ogg recordings.
  const STANDALONE_ADHAN_URLS = {
    makkah: 'https://www.islamcan.com/audio/adhan/azan1.mp3',
    madinah: 'https://www.islamcan.com/audio/adhan/azan2.mp3',
    egypt: 'https://www.islamcan.com/audio/adhan/azan3.mp3',
    aqsa: 'https://www.islamcan.com/audio/adhan/azan15.mp3',
    fajr: 'https://www.islamcan.com/audio/adhan/azan20.mp3',
    eid: 'https://archive.org/download/EidTakbirBySheikhAliMullah/EidTakbirBySheikhAliMullah.mp3'
  };
  function previewingAdhan(st) { return !!(st && st.active && st.mode === 'adhanPreview'); }
  let previewGeneration = 0, companionPreview = false;
  function stopPreview() {
    previewGeneration++;
    if (companionPreview) bridge('audioStop');
    companionPreview = false;
    if (previewingAdhan(audioState())) ae('stop');
  }
  async function playAdhanAudio(id, label, preview, prayer) {
    const st = audioState();
    if (preview && pendingPostAdhan) return;
    if (preview && previewingAdhan(st)) { stopPreview(); return; }
    if (preview && companionPreview) stopPreview();
    if (preview && capabilities().isRootedLg) {
      const generation = ++previewGeneration;
      companionPreview = true;
      const stopped = await ae('stopAllPlayback');
      if (generation !== previewGeneration) return;
      const ok = stopped !== false && await companionPost('/api/adhan/play', { id, preview: true, prayer: prayer || 'dhuhr' });
      if (generation !== previewGeneration) return;
      if (!ok) { companionPreview = false; toast(T('playFailed')); }
      return;
    }
    if (id === 'eid' && st && st.active && st.mode === 'eid') {
      ae('stop');
      toast(T('tstTakbeeratStopped'));
      return;
    }
    const base = reachableCompanionBase();
    const urls = [STANDALONE_ADHAN_URLS[id] || STANDALONE_ADHAN_URLS.makkah];
    // The same recordings come with the app, for when there is no internet or the site is gone.
    if (id !== 'eid') urls[navigator.onLine === false ? 'unshift' : 'push']('assets/adhan/' + (STANDALONE_ADHAN_URLS[id] ? id : 'makkah') + '.mp3');
    if (base && preview) urls.unshift(base + '/api/adhan/audio/' + encodeURIComponent(id));
    if (!preview && id !== 'eid') {
      window.dispatchEvent(new CustomEvent('islamic:adhan', { detail: { id, label } }));
      toast(label);
    }
    const browserVolPct = adhanVolume(prayer);
    ae('playAdhan', label, urls, preview ? 'adhanPreview' : id === 'eid' ? 'eid' : 'adhan', browserVolPct);
  }
  let lastRamadanSig = '';
  /** v5.3: re-evaluate the Ramadan strip right away (preview switch, Suhoor settings) and tell ramadan-mode.js. */
  function refreshRamadanNow() {
    lastRamadanSig = '';
    if (P && clock) {
      const now = Date.now();
      updateRamadanAndEid(now, cachedPrayerState(now).ps);
    }
    if (window.RamadanMode && typeof window.RamadanMode.refresh === 'function') window.RamadanMode.refresh();
  }
  function updateRamadanAndEid(now, ps) {
    if (!P || !clock) return;
    const h = hijriOf(now);
    const isRamadan = isRamadanPreview() || h.month === 8;
    const isEid = PREVIEW_EID || (h.month === 9 && h.day === 1) || (h.month === 11 && h.day >= 10 && h.day <= 13);
    let imStr = '', ifStr = '', beforeImsak = false, beforeIftar = false, remStr = '';
    if (isRamadan && ps && ps.d && ps.d.T0) {
      const imsakMs = ps.d.T0[0] - 10 * 60000;
      const iftarMs = ps.d.T0[4];
      const imT = hm(imsakMs);
      const ifT = hm(iftarMs);
      imStr = imT.text + (imT.suf ? ' ' + imT.suf : '');
      ifStr = ifT.text + (ifT.suf ? ' ' + ifT.suf : '');
      beforeImsak = now < imsakMs;
      beforeIftar = now >= ps.d.T0[0] && now < iftarMs;
      // the separator comes from CSS (.rs-count::before); an extra ' · ' here printed it twice
      remStr = beforeIftar ? hms(iftarMs - now, false) : '';
    }
    const sig = (isRamadan ? '1' : '0') + '|' + (isEid ? '1' : '0') + '|' + imStr + '|' + ifStr + '|' + (beforeImsak ? '1' : '0') + '|' + (beforeIftar ? '1' : '0') + '|' + remStr;
    if (sig === lastRamadanSig) return;
    lastRamadanSig = sig;
    const eidBtn = $('#eid-btn');
    if (eidBtn) {
      const nextHidden = !isEid;
      if (eidBtn.hidden !== nextHidden) {
        eidBtn.hidden = nextHidden;
        invalidateFocusCache();
      }
    }
    const strip = $('#ramadan-strip');
    const mih = $('#mihrab');
    if (!strip || !mih) return;
    strip.hidden = !isRamadan;
    mih.classList.toggle('is-ramadan', isRamadan);
    if (!isRamadan || !ps || !ps.d || !ps.d.T0) return;
    const elIm = $('#rs-imsak-time'), elIf = $('#rs-iftar-time'), elRem = $('#rs-iftar-rem');
    if (elIm) elIm.textContent = imStr;
    if (elIf) elIf.textContent = ifStr;
    $('#rs-imsak').classList.toggle('is-next', beforeImsak);
    $('#rs-iftar').classList.toggle('is-next', beforeIftar);
    if (elRem) elRem.textContent = remStr;
  }
  let pendingPostAdhan = null;
  function cancelPendingPostAdhan() {
    if (!pendingPostAdhan) return;
    if (pendingPostAdhan.timer) clearTimeout(pendingPostAdhan.timer);
    pendingPostAdhan = null;
  }
  const finishedAdhans = new Set();
  let postAdhanTimer = null;
  function beginAdhan(key, occurrenceId, source) {
    if (!occurrenceId || finishedAdhans.has(occurrenceId) || (pendingPostAdhan && pendingPostAdhan.id === occurrenceId)) return false;
    markFired(occurrenceId);
    pauseReadingAuto();
    clearTimeout(postAdhanTimer);
    $('#post-adhan-dua').hidden = true;
    cancelPendingPostAdhan();
    companionPreview = false;
    previewGeneration++;
    ae('suspendForAdhan', { phoneAdhan: source === 'phone', companionAdhan: source === 'companion' || capabilities().isRootedLg });
    pendingPostAdhan = { key, id: occurrenceId, source, timer: null };
    if (source === 'companion') {
      pendingPostAdhan.timer = setTimeout(() => finishInterruption({ occurrenceId, type: 'adhan-timeout' }, source), 600000);
    }
    return true;
  }
  function showPostAdhanDua(id) {
    if (!id || finishedAdhans.has(id) || (pendingPostAdhan && pendingPostAdhan.id !== id)) return;
    finishedAdhans.add(id);
    if (finishedAdhans.size > 32) finishedAdhans.delete(finishedAdhans.values().next().value);
    cancelPendingPostAdhan();
    const el = $('#post-adhan-dua');
    el.hidden = false;
    clearTimeout(postAdhanTimer);
    postAdhanTimer = setTimeout(() => {
      el.hidden = true;
      ae('resumeAfterAdhan');
    }, 45000);
  }
  window.addEventListener('itv:adhan-ended', () => {
    if (pendingPostAdhan && pendingPostAdhan.source !== 'companion') showPostAdhanDua(pendingPostAdhan.id);
  });
  function finishInterruption(ev, source) {
    const pending = pendingPostAdhan;
    if (!ev || ev.preview || !pending || pending.source !== source ||
        (ev.occurrenceId && ev.occurrenceId !== pending.id)) return;
    const failed = ev.failed || ev.cancelled || ev.canceled || ev.timeout ||
      /^(failed|cancelled|canceled|timeout|error)$/.test(ev.outcome || ev.status || ev.reason);
    if ((ev.type === 'adhan-ended' || ev.adhanEnded) && ev.completed !== false && !failed) {
      showPostAdhanDua(pending.id);
      return;
    }
    finishedAdhans.add(pending.id);
    if (finishedAdhans.size > 32) finishedAdhans.delete(finishedAdhans.values().next().value);
    cancelPendingPostAdhan();
    ae('resumeAfterAdhan');
  }
  function companionFired(ev) {
    if (!ev || ev.preview || !ev.occurrenceId || finishedAdhans.has(ev.occurrenceId)) return;
    if (pendingPostAdhan && pendingPostAdhan.id === ev.occurrenceId && pendingPostAdhan.source === 'local') {
      // A late acknowledgement after a lost response wins over the page fallback.
      cancelPendingPostAdhan();
      ae('stopAllPlayback', { keepSuspended: true, companionAdhan: true });
    }
    if (beginAdhan(ev.prayer, ev.occurrenceId, 'companion') && ev.mode === 'visual') {
      clearTimeout(pendingPostAdhan.timer);
      pendingPostAdhan.timer = setTimeout(() => showPostAdhanDua(ev.occurrenceId), 15000);
    }
  }
  async function checkAdhanTrigger(ps, now) {
    if (!settingsAuthoritative || S.locationPending || !ps || !ps.prev || !PRAYER_KEYS[ps.prev.key]) return;
    const key = ps.prev.key, timeMs = ps.prev.t;
    if (!P.isPrayerDue({ key, timeMs }, now, 65000)) return;
    const occKey = key + ':' + timeMs;
    const mode = prayerMode(key, timeMs);
    if (mode === 'off' || alreadyFired(occKey) || claimingAdhan === occKey) return;
    if (capabilities().isRootedLg && hasBridge('playAdhan')) {
      claimingAdhan = occKey;
      try {
        const result = await bridge('playAdhan', adhanSound(key));
        if (alreadyFired(occKey)) return;
        if (result && result.ok && !result.simulated && !result.notDue && !result.standby &&
            (!result.occurrenceId || result.occurrenceId === occKey)) {
          if (result.alreadyFired || result.cancelled) { markFired(occKey); return; }
          if (result.occurrenceId || result.visual || result.muted) {
            companionFired({ prayer: key, occurrenceId: occKey, mode: result.visual || result.muted ? 'visual' : mode });
            return;
          }
        }
        // A dropped response does not prove failure. Check active and completed sessions.
        const status = await bridge('adhanStatus');
        if (alreadyFired(occKey)) return;
        if (status && status.active && !status.active.preview && status.active.occurrenceId === occKey) {
          companionFired(status.active);
          return;
        }
        if (status && status.lastEnded && status.lastEnded.occurrenceId === occKey) { markFired(occKey); return; }
      } finally { claimingAdhan = ''; }
      if (alreadyFired(occKey) || prayerMode(key, timeMs) !== mode || !P.isPrayerDue({ key, timeMs }, Date.now(), 65000)) return;
    }
    const native = nativeAlarms() && mode === 'audio';
    if (!beginAdhan(key, occKey, native ? 'phone' : 'local')) return;
    const id = adhanSound(key), label = T('timeForPrayer', { name: rowName(key, now) });
    if (!native && mode === 'audio') { playAdhanAudio(id, label, false, key); return; }
    window.dispatchEvent(new CustomEvent('islamic:adhan', { detail: { id, label } }));
    toast(label);
    // Native builds without an end callback have a ten-minute service limit.
    pendingPostAdhan.timer = setTimeout(() => showPostAdhanDua(occKey), native ? 600000 : 15000);
  }
  let lastIqama = '';
  function iqamaNow(ps, now) {
    const delay = iqamaOf(ps.prev.key);
    if (!delay) return false;
    const at = ps.prev.t + delay * 60000;
    if (now < at || now >= at + 20000) return false;
    if (lastIqama !== at) {
      lastIqama = at;
      if (S.iqamaChime && !pendingPostAdhan && prayerMode(ps.prev.key, now) === 'audio') {
        try {
          const ctx = new window.AudioContext(), note = ctx.createOscillator(), gain = ctx.createGain();
          gain.gain.setValueAtTime(0.045, ctx.currentTime);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.65);
          note.connect(gain); gain.connect(ctx.destination);
          note.onended = () => ctx.close();
          note.start(); note.stop(ctx.currentTime + 0.7);
        } catch (_) {}
      }
    }
    return true;
  }
  function updatePrayerBanner(ps, now) {
    checkAdhanTrigger(ps, now);
    const el = $('#prayer-banner');
    if (!el) return;
    const isAdhanWindow = !!(ps && IQAMA_MIN[ps.prev.key] && ps.sincePrev >= 0 && ps.sincePrev < 120000);
    const occKey = isAdhanWindow ? (ps.prev.key + ':' + ps.prev.t) : '';
    const atIqama = iqamaNow(ps, now);
    const shouldShow = atIqama || isAdhanWindow && (activeRoom !== 'home' || ND.open) && dismissedBannerKey !== occKey;
    if (shouldShow) {
      const nm = rowName(ps.prev.key, now);
      const tEl = $('#pb-title'), sEl = $('#pb-sub');
      if (tEl) tEl.textContent = atIqama ? T('iqamaNow') + ' · ' + nm : T('timeForPrayer', { name: nm }) || ('حان الآن موعد أذان ' + nm);
      if (sEl) sEl.textContent = ps.isIqama ? ((S.lang === 'ar' || !I18N) ? ('الإقامة بعد ' + fmtMmSs(ps.iqamaRemMs)) : T('iqamaAfter', { time: fmtMmSs(ps.iqamaRemMs) })) : '';
      el.dataset.occ = occKey;
      el.hidden = false;
      el.classList.add('is-open');
      bannerVisible = true;
    } else if (bannerVisible || !el.hidden) {
      el.classList.remove('is-open');
      el.hidden = true;
      bannerVisible = false;
    }
  }

  const FAST_BADGE = {
    0: 'الأيام البيض',
    1: 'العشر من ذي الحجة',
    2: 'صيام يوم عرفة',
    3: 'صيام تاسوعاء',
    4: 'صيام عاشوراء',
    5: 'ستّ من شوال',
    6: 'صيام الإثنين',
    7: 'صيام الخميس'
  };
  function sunnahBadges(h, wd, now) {
    const b = [];
    const eidFitr = h.month === 9 && h.day === 1;
    const eidAdha = h.month === 11 && h.day >= 10 && h.day <= 13;
    if (eidFitr) b.push(T('eidFitr') || 'عيد الفطر المبارك');
    else if (eidAdha) b.push(h.day === 10 ? (T('eidAdha') || 'عيد الأضحى المبارك') : TT('tashreeq', 'أيام التشريق'));
    if (h.month === 8) {
      b.push(T('ramadanKareem') || 'رمضان كريم');
      if (h.day >= 21) b.push(T('lastTenNights') || 'العشر الأواخر');
    }
    // Exact Sunnah window for Surah Al-Kahf: Thursday Maghrib -> Friday Maghrib
    let isKahfWindow = wd === 5;
    if (P && clock && now != null) {
      const d = daySchedule(now);
      const maghrib = d && d.T0 ? d.T0[4] : NaN;
      if (Number.isFinite(maghrib)) {
        isKahfWindow = (wd === 4 && now >= maghrib) || (wd === 5 && now < maghrib);
      }
    }
    if (isKahfWindow) b.push(TT('kahfReminder', 'سورة الكهف · الجمعة'));
    if (P && typeof P.fastKind === 'function') {
      const fk = P.fastKind(h.month, h.day, wd, S.fastBits != null ? (S.fastBits | 0) : P.FAST_DEFAULT);
      if (fk >= 0 && FAST_BADGE[fk]) b.push(TT('fastB' + fk, FAST_BADGE[fk]));
    }
    return b.slice(0, 2);
  }

  function hijriOf(now) {
    return P.getReligiousHijriDate(now, daySchedule(now).T0, S.hijriAdjust, clock);
  }
  function hijriText(now) {
    const h = hijriOf(now), wd = displayWall(now).getUTCDay();
    const wdName = (I18N && I18N.weekday) ? I18N.weekday(wd) : WEEKDAYS[wd];
    const moName = (I18N && I18N.hijriMonth) ? I18N.hijriMonth(h.month) : HIJRI_MONTHS[h.month];
    const era = TT('hijriEra', isRtlLang() ? 'هـ' : ' AH');
    return wdName + ' ' + N(h.day) + ' ' + moName + ' ' + N(h.year) + era;
  }
  let PREVIEW_KAHF = false;
  function isKahfWindowNow(wd, now) {
    if (PREVIEW_KAHF) return true;
    let ok = wd === 5;
    if (P && clock && now != null) {
      const d = daySchedule(now);
      const maghrib = d && d.T0 ? d.T0[4] : NaN;
      if (Number.isFinite(maghrib)) ok = (wd === 4 && now >= maghrib) || (wd === 5 && now < maghrib);
    }
    return ok;
  }
  /**
   * The Gregorian date in the UI language (Intl.DateTimeFormat, Gregorian calendar, Latin digits then N() so the
   * Digits setting decides). w is a wall-clock Date whose UTC fields hold local time, hence timeZone 'UTC'.
   * Engines without Intl data for a language fall back to English.
   */
  const GREG_FMT = { key: '', fmt: null };
  function gregText(w, long) {
    const key = (S.lang || 'en') + (long ? '|L' : '|S');
    if (GREG_FMT.key !== key) {
      GREG_FMT.key = key;
      GREG_FMT.fmt = null;
      try {
        if (typeof Intl === 'object' && typeof Intl.DateTimeFormat === 'function') {
          GREG_FMT.fmt = new Intl.DateTimeFormat((S.lang || 'en') + '-u-nu-latn-ca-gregory', long
            ? { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }
            : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
        }
      } catch (e) { GREG_FMT.fmt = null; }
    }
    let out = '';
    if (GREG_FMT.fmt) { try { out = GREG_FMT.fmt.format(w); } catch (e) { out = ''; } }
    if (!out) out = (long ? '' : EN_WD[w.getUTCDay()] + ' ') + w.getUTCDate() + ' ' + EN_MON[w.getUTCMonth()] + ' ' + w.getUTCFullYear();
    return N(out);
  }
  let lastHijriStr = '', lastGregStr = '', lastSunnahHtml = '', lastBindTimeHtml = '', lastBindNextTxt = '';
  function renderDates(now) {
    const w = displayWall(now), wd = w.getUTCDay();
    const hStr = hijriText(now);
    if (hStr !== lastHijriStr) { lastHijriStr = hStr; $('#hijri-date').textContent = hStr; scheduleTopbarFit(); }
    const gStr = gregText(w, false);
    if (gStr !== lastGregStr) { lastGregStr = gStr; $('#greg-date').textContent = gStr; }
    // Of two badges, the one a crowded bar can spare: "Ramadan Kareem" once the last ten nights start, else the second.
    const hd = hijriOf(now), spare = hd.month === 8 && hd.day >= 21 ? 0 : 1;
    const sHtml = sunnahBadges(hd, wd, now).map((t, i) => '<span class="sb-badge' + (i === spare ? ' is-spare' : '') + '">' + esc(t) + '</span>').join('');
    if (sHtml !== lastSunnahHtml) { lastSunnahHtml = sHtml; $('#sunnah-badges').innerHTML = sHtml; scheduleTopbarFit(); }
    const kb = $('#kahf-btn');
    if (kb) {
      const nextHidden = !isKahfWindowNow(wd, now);
      if (kb.hidden !== nextHidden) {
        kb.hidden = nextHidden;
        invalidateFocusCache();
      }
    }
    refreshSpecialPills();
  }
  function refreshSpecialPills() {
    const tb = $('#room-home .topbar');
    if (!tb) return;
    const shown = ['#kahf-btn', '#eid-btn', '#tarawih-btn'].some((sel) => { const b = $(sel); return !!(b && !b.hidden); });
    tb.classList.toggle('has-special-pill', shown);
    scheduleTopbarFit();
  }
  /* Top bar fit: when the pills + location/weather no longer fit their column (Ramadan Tarawih pill, Kahf/Eid pills,
     the demo "All platforms" pill, long translations), step through progressively tighter layouts so nothing
     spills over the centred Gregorian date or the weather, and no Hijri date is cut by its badges. */
  const TB_FIT_LEVELS = 5;
  const TB_FIT_BREATH = 10; // keep the city / weather clear of the centred date, never flush against it
  let tbFitTimer = 0;
  function scheduleTopbarFit() {
    if (tbFitTimer) return;
    tbFitTimer = setTimeout(() => { tbFitTimer = 0; fitTopbar(); }, 60);
  }
  function topbarNeed(side) {
    const cs = getComputedStyle(side);
    const gap = parseFloat(cs.columnGap || cs.gridColumnGap || cs.gap) || 0;
    let w = 0, n = 0;
    for (let i = 0; i < side.children.length; i++) {
      const c = side.children[i];
      if (c.hidden || !c.offsetWidth) continue;
      const ccs = getComputedStyle(c);
      if (ccs.position === 'absolute') continue; // the city, once it sits under the date
      w += c.offsetWidth + (parseFloat(ccs.marginLeft) || 0) + (parseFloat(ccs.marginRight) || 0);
      n++;
    }
    return w + Math.max(0, n - 1) * gap;
  }
  function fitTopbar() {
    const tb = $('#room-home .topbar');
    const side = tb && $('.tb-left', tb);
    if (!tb || !side) return;
    for (let i = 1; i <= TB_FIT_LEVELS; i++) tb.classList.remove('tb-fit-' + i, 'tb-date-' + i);
    if (stage.classList.contains('is-mobile-portrait') || getComputedStyle(side).display !== 'flex') return;
    // No pills on show (the live wallpaper): the city keeps its own column, which is only as wide as the city.
    const pills = $('.tb-pills', side), crowded = !!(pills && pills.offsetWidth);
    for (let lvl = 1; crowded && lvl <= TB_FIT_LEVELS; lvl++) {
      if (topbarNeed(side) <= side.clientWidth - TB_FIT_BREATH) break;
      tb.classList.add('tb-fit-' + lvl);
    }
    // The other side: the Hijri date is the only part that can shrink, so a cut date means the row is too long.
    // In the wallpaper the Gregorian date's column gives way instead, and must stay as wide as that date.
    const date = $('#hijri-date'), row = $('.tb-right', tb), mid = $('.tb-center', tb), greg = $('#greg-date');
    for (let lvl = 1; lvl <= 4; lvl++) {
      if (date.scrollWidth <= date.clientWidth && row.scrollWidth <= row.clientWidth && (crowded || greg.offsetWidth <= mid.clientWidth)) break;
      tb.classList.add('tb-date-' + lvl);
    }
  }

  function renderStatusBinds(now, ps) {
    const t = hm(now);
    const timeHtml = esc(t.text) + (t.suf ? '<small>' + t.suf + '</small>' : '');
    if (timeHtml !== lastBindTimeHtml) {
      lastBindTimeHtml = timeHtml;
      $$('[data-bind="time"]').forEach((el) => { el.innerHTML = timeHtml; });
    }
    const nxt = ps ? hm(ps.next.t) : null;
    const txt = ps ? (T('nextPrefix') || 'القادمة:') + ' ' + (ps.next.key === 'third' ? ((I18N && I18N.prayerName) ? I18N.prayerName('third', false) : 'الثلث الأخير') : rowName(ps.next.key, now)) + ' · ' + nxt.text + ' ' + nxt.suf : '';
    if (txt !== lastBindNextTxt) {
      lastBindNextTxt = txt;
      $$('[data-bind="next"]').forEach((el) => { el.textContent = txt; });
    }
  }

  /* ══════════════════════════════════════════════════════════ tick loop */
  let paused = false, tickTimer = null, lastTickMinute = null, lastReportDay = '';
  function tick() {
    if (!P || !clock) return;
    const now = Date.now();
    const minute = Math.floor(now / 60000);
    const minChanged = minute !== lastTickMinute;
    const homeVisible = activeRoom === 'home' && !ND.open && !MJ.open;
    const nearPrayerEdge = !!(psCache.value && (now >= psCache.value.next.t - 2000 || (now - psCache.value.prev.t) < 125000));
    const nearIqama = psCache.value && psCache.value.isIqama;
    if (!homeVisible && !MJ.open && !minChanged && !bannerVisible && !nearPrayerEdge && !nearIqama) return;
    const cached = cachedPrayerState(now, minute);
    const ps = cached.ps;
    if (homeVisible) {
      updateClocks(now);
      updateCountdown(ps, now);
      if (cached.fresh && !minChanged) renderPrayers(ps);
    }
    if (MJ.open) renderMasjid(now, ps);
    updatePrayerBanner(ps, now);
    if (cached.fresh && !minChanged) { renderDates(now); resetDayCounts(now); }
    if (minChanged) {
      lastTickMinute = minute;
      paintScene(now);
      updateRamadanAndEid(now, ps);
      renderPrayers(ps);
      renderDates(now);
      renderStatusBinds(now, ps);
      if (ND.open) renderNightDim(now, ps);
      updateSleepUi();
      if (activeRoom === 'mushaf' && M.st && M.st.themePreference === 'auto') renderMushaf(M.st);
      resetDayCounts(now);
      const dayNow = todayKey(now);
      if (lastPrayerSyncDay && lastPrayerSyncDay !== dayNow) {
        pushPrayerScheduleToCompanion();
      }
      // Only an active page-owned timer needs a fresh report on otherwise idle minutes.
      const pageTrack = capabilities().isRootedLg && (audioState() || {}).pageSurah;
      if ((lastReportDay && lastReportDay !== dayNow) || pageTrack) reportRemoteNow(false);
      lastReportDay = dayNow;
    }
  }
  function scheduleTick() {
    clearTimeout(tickTimer);
    if (paused) return;
    tick();
    const now = Date.now();
    const homeVisible = activeRoom === 'home' && !ND.open && !MJ.open;
    const ps = psCache.value;
    const nearPrayerEdge = !!(ps && (now >= ps.next.t - 2000 || (now - ps.prev.t) < 125000));
    let delay;
    if (homeVisible || MJ.open || bannerVisible || nearPrayerEdge || (ps && ps.isIqama)) {
      delay = 1000 - (now % 1000) + 10;
    } else {
      const msToNextMinute = 60000 - (now % 60000) + 60;
      let msToNextPrayerEdge = msToNextMinute;
      if (ps && ps.next && ps.next.t > now) {
        const untilEdge = ps.next.t - now - 1500;
        if (untilEdge < msToNextPrayerEdge) msToNextPrayerEdge = untilEdge;
      }
      delay = Math.max(1000, Math.min(msToNextMinute, msToNextPrayerEdge));
    }
    tickTimer = setTimeout(scheduleTick, delay);
  }

  /* ══════════════════════════════════════════════════════════ weather */
  function weatherIcon(icon, cond) {
    const code = typeof icon === 'number' ? icon : (/^\d+$/.test(String(icon || '')) ? parseInt(icon, 10) : NaN);
    let kind = 'clear';
    if (!isNaN(code)) kind = code <= 1 ? 'clear' : code <= 2 ? 'partly' : code <= 3 ? 'cloud' : code < 50 ? 'fog' : 'rain';
    else {
      const s = String(icon || '') + ' ' + String(cond || '');
      if (/rain|drizzle|storm|thunder|shower|snow|مطر|رعد|أمطار|ثلج/i.test(s)) kind = 'rain';
      else if (/fog|mist|haze|dust|sand|ضباب|غبار|شبورة/i.test(s)) kind = 'fog';
      else if (/partly|few|scattered|غائم جزئ|سحب متفرقة/i.test(s)) kind = 'partly';
      else if (/cloud|overcast|غائم|سحب|غيوم/i.test(s)) kind = 'cloud';
    }
    if (kind !== 'clear') return kind;
    if (P && clock) { const d = daySchedule(Date.now()), now = Date.now(); if (now < d.T0[1] || now > d.T0[4]) return 'moon'; }
    return 'sun';
  }
  /** What this edition is called, beside the version in Settings. */
  function editionKey() {
    const c = capabilities();
    if (c.isAndroidTv) return 'ed.androidTv';
    if (c.isRootedLg || c.isNonRootedLg) return 'ed.lg';
    if (c.isAndroidPhone) return 'ed.android';
    if (c.isDesktop) return 'ed.desktop';
    if (c.isExtension) return 'ed.extension';
    const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
    return isDemoPreview && !installed ? 'ed.webDemo' : 'ed.web';
  }
  function isExtensionEnv() {
    const proto = (typeof location !== 'undefined' && location.protocol) || '';
    const mode = (document.documentElement.dataset && document.documentElement.dataset.mode) || '';
    return proto === 'chrome-extension:' || proto === 'moz-extension:' || mode === 'newtab';
  }
  function getFirefoxPermissionsApi() {
    const proto = (typeof location !== 'undefined' && location.protocol) || '';
    if (proto !== 'moz-extension:') return null;
    if (typeof browser === 'undefined' || !browser || !browser.permissions) return null;
    return browser.permissions;
  }
  function hasFirefoxLocationConsent() {
    const perms = getFirefoxPermissionsApi();
    if (!perms || typeof perms.getAll !== 'function') return Promise.resolve(true);
    try {
      return Promise.resolve(perms.getAll()).then((all) => {
        if (!all || !Array.isArray(all.data_collection)) return true;
        return all.data_collection.indexOf('locationInfo') !== -1;
      }, () => true);
    } catch (_) {
      return Promise.resolve(true);
    }
  }
  function requestFirefoxLocationConsent() {
    const perms = getFirefoxPermissionsApi();
    if (!perms || typeof perms.request !== 'function') return Promise.resolve(true);
    try {
      return Promise.resolve(perms.request({ data_collection: ['locationInfo'] })).then(
        (granted) => !!granted,
        (err) => (err && err.name === 'TypeError') ? true : false
      );
    } catch (err) {
      return Promise.resolve(!!(err && err.name === 'TypeError'));
    }
  }
  function revokeFirefoxLocationConsent() {
    const perms = getFirefoxPermissionsApi();
    if (!perms || typeof perms.remove !== 'function') return;
    try {
      Promise.resolve(perms.remove({ data_collection: ['locationInfo'] })).catch(() => {});
    } catch (_) {}
  }
  function refreshWeather(forceOptIn) {
    const box = $('#weather');
    if ((document.documentElement.dataset && document.documentElement.dataset.offline === '1') ||
        isWallpaperSurface || document.body.classList.contains('mode-wallpaper')) {
      if (box) box.hidden = true;
      return;
    }
    if (!city) return;
    if (isExtensionEnv() && !S.weatherOptIn && !forceOptIn) {
      if (box) box.hidden = true;
      return;
    }
    const cityId = S.cityId;
    const lat = city.lat;
    const lng = city.lng;
    const runFetch = () => {
      if (S.cityId !== cityId) return;
      if (isExtensionEnv() && !S.weatherOptIn && !forceOptIn) {
        if (box) box.hidden = true;
        return;
      }
      bridge('fetchWeather', lat, lng).then((r) => {
        if (S.cityId !== cityId) return;
        const b = $('#weather');
        if (!r || r.ok === false || r.tempC == null || isNaN(+r.tempC)) { if (b) b.hidden = true; return; }
        if (b) b.hidden = false;
        $('#weather-temp').textContent = N(Math.round(+r.tempC)) + '°';
        $('#weather-cond').textContent = r.conditionAr || '';
        setIcon($('#weather-icon'), weatherIcon(r.icon, r.conditionAr));
      });
    };
    if (getFirefoxPermissionsApi()) {
      hasFirefoxLocationConsent().then((ok) => {
        if (!ok) {
          if (S.weatherOptIn) {
            S.weatherOptIn = false;
            saveSettings();
            if (topModal() === $('#settings-modal')) renderSettings();
          }
          if (box) box.hidden = true;
          return;
        }
        runFetch();
      });
      return;
    }
    runFetch();
  }

  /* ══════════════════════════════════════════════════════════ parchment showcase + v5 library pool */
  const FAV_FILTER = '__favorites__';
  const CARD_PALETTES = ['auto', 'parchment', 'night'];
  const PALETTE_CYCLE = { auto: 'night', night: 'parchment', parchment: 'auto' };
  const PALETTE_KEYS = { auto: 'cardPaletteAuto', parchment: 'cardPaletteParchment', night: 'cardPaletteNight' };
  const READING_INTERVALS = [15, 30, 45, 60, 90, 120];
  const MAX_FAVORITES = 500;
  const KIND_INTRO_AR = {
    ayah: 'قال تعالى :', hadith: 'قال رسول الله ﷺ :', hadith_qudsi: 'قال الله تعالى في الحديث القدسي :',
    dhikr: 'من الأذكار المأثورة :', dua: 'من الدعاء المأثور :', athar: 'من آثار السلف :', scholar_quote: 'من فوائد العلماء :'
  };
  const KIND_INTRO_KEY = {
    ayah: 'introAyah', hadith: 'introHadith', hadith_qudsi: 'introHadithQudsi', dhikr: 'introDhikr',
    dua: 'introDua', athar: 'introAthar', scholar_quote: 'introScholar'
  };
  const LEGACY_DHIKR_INTRO = 'من الأذكار والدعوات الصحيحة :';
  let wallpaperEverySec = 0, wallpaperHold = false; // set only by the live wallpaper's own settings
  const cardMs = () => (wallpaperEverySec || clamp((S.readingIntervalSec | 0) || 45, 15, 120)) * 1000;
  const TT = (key, fb) => { const v = T(key); return v && v !== key ? v : fb; };
  let cards = [], cardIdx = 0, cardTimer = null;

  function kindOf(e, bookId) {
    if (e && e.kind && KIND_INTRO_AR[e.kind]) return e.kind;
    if (bookId === 'ayah' || (e && e.ayah)) return 'ayah';
    const intro = (e && e.intro) || '';
    if (/عن ربه|يقول الله تعالى/.test(intro)) return 'hadith_qudsi';
    if (intro === LEGACY_DHIKR_INTRO) return /^(اللَّهُمَّ|رَبِّ|رَبَّنَا|يَا مُقَلِّبَ)/.test((e && e.text) || '') ? 'dua' : 'dhikr';
    return 'hadith';
  }
  function bookMetaList() {
    const m = LOADER && typeof LOADER.getManifest === 'function' ? LOADER.getManifest() : null;
    if (m && Array.isArray(m.books) && m.books.length) {
      return m.books.map((b) => ({
        id: b.id, title: TT('book.' + b.id + '.title', b.title || b.id), author: TT('book.' + b.id + '.sub', b.subtitle || ''), badge: b.badge || b.title || '',
        emblem: b.emblem || ('assets/img/books/emblem-' + b.id + '.webp'),
        count: typeof LOADER.getBookCount === 'function' ? LOADER.getBookCount(b.id)
          : (LOADER.isLoaded && LOADER.isLoaded(b.id) ? LOADER.getEntriesForBooks([b.id]).length : (b.count || 0))
      }));
    }
    return (LIB && Array.isArray(LIB.BOOKS) ? LIB.BOOKS : []).map((b) => ({
      id: b.id, title: TT('book.' + b.id + '.title', b.title || b.id), author: TT('book.' + b.id + '.sub', b.author || ''), badge: b.badge || b.title || '',
      emblem: 'assets/img/books/emblem-' + b.id + '.webp', count: b.count || 0
    }));
  }
  const bookMeta = (id) => bookMetaList().find((b) => b.id === id) || null;
  /** opus-012: a built-in book badge in the UI language (the Arabic badge stays the data); custom badges keep their text. */
  const BADGE_KEYS = { 'آية ومعنى': 'book.ayah.badge', 'حديث وفائدة': 'cardBadgeHadith' };
  const badgeText = (c) => {
    const m = c && c.bookId ? bookMeta(c.bookId) : null;
    const key = m && c.badge === m.badge ? 'book.' + m.id + '.badge' : BADGE_KEYS[c && c.badge];
    return key ? TT(key, c.badge) : ((c && c.badge) || '');
  };
  function libraryTotal() {
    const m = LOADER && typeof LOADER.getManifest === 'function' ? LOADER.getManifest() : null;
    if (m && m.total) return m.total;
    return LIB && Array.isArray(LIB.ENTRIES) ? LIB.ENTRIES.length : 0;
  }

  /* One card shape for every source: v5 JSON entries, legacy inline entries and pinned adhkar hadiths */
  function cardFromEntry(e, legacyOrMeta, maybeLegacy) {
    let legacy = false, meta = undefined;
    if (legacyOrMeta && typeof legacyOrMeta === 'object') {
      meta = legacyOrMeta;
      legacy = !!maybeLegacy;
    } else if (legacyOrMeta === null) {
      meta = null;
      legacy = !!maybeLegacy;
    } else {
      legacy = !!legacyOrMeta;
      meta = maybeLegacy;
    }
    const bookId = e.bookId || '';
    const kind = kindOf(e, bookId);
    const isAyah = kind === 'ayah';
    const text = (legacy ? (e.ayah || e.text) : e.text) || '';
    let source;
    if (legacy) source = isAyah ? (e.surahRef || e.source || '') : [e.narrator, e.source].filter(Boolean).join(' · ');
    else source = e.source || (isAyah ? (e.surahRef || '') : [e.narrator, e.ref].filter(Boolean).join(' · '));
    const resolvedMeta = meta !== undefined ? meta : (bookId ? bookMeta(bookId) : null);
    return {
      id: e.id, bookId, kind,
      badge: e.badge || (resolvedMeta && resolvedMeta.badge) || (isAyah ? 'آية ومعنى' : 'حديث وفائدة'),
      customIntro: e.customIntro || '',
      ownIntro: e.intro || '', text, source, benefit: e.benefit || e.meaning || ''
    };
  }
  const DEFAULT_KIND_INTROS_AR = new Set(Object.values(KIND_INTRO_AR));
  /* customIntro (all languages) → entry.intro (Arabic UI) → kind intro. Never misattribute non-Prophetic speakers. */
  function introFor(c) {
    if (!c) return '';
    const kind = KIND_INTRO_AR[c.kind] ? c.kind : 'hadith';
    const isGenericProphetic = (s) => /^قال\s+(رسول الله|النبي)\s*ﷺ/.test(s);
    const custom = (c.customIntro || '').trim();
    if (custom && !((kind === 'athar' || kind === 'scholar_quote' || kind === 'ayah') && isGenericProphetic(custom))) {
      return custom;
    }
    let own = (c.ownIntro || '').trim();
    if (own && (kind === 'athar' || kind === 'scholar_quote' || kind === 'ayah') && isGenericProphetic(own)) own = '';
    if (own && !DEFAULT_KIND_INTROS_AR.has(own) && !isGenericProphetic(own)) {
      return own;
    }
    if (!S.lang || S.lang === 'ar') {
      if (own) return own;
      if (LOADER && typeof LOADER.getIntroForKind === 'function') return LOADER.getIntroForKind(kind, 'ar');
      return TT(KIND_INTRO_KEY[kind], KIND_INTRO_AR[kind]);
    }
    const v = TT(KIND_INTRO_KEY[kind], '');
    if (v) return v;
    return LOADER && typeof LOADER.getIntroForKind === 'function' ? LOADER.getIntroForKind(kind, S.lang) : KIND_INTRO_AR[kind];
  }
  function bookCards(bookId, metaById) {
    const meta = metaById ? (metaById.get(bookId) || null) : bookMeta(bookId);
    if (LOADER && typeof LOADER.isLoaded === 'function' && LOADER.isLoaded(bookId)) {
      return LOADER.getEntriesForBooks([bookId]).map((e) => cardFromEntry(e, meta, false));
    }
    if (LIB && typeof LIB.getEntries === 'function') return (LIB.getEntries(bookId) || []).map((e) => cardFromEntry(Object.assign({ bookId }, e), meta, true));
    return [];
  }
  function resolveCard(id, metaById) {
    if (!id) return null;
    if (LOADER && typeof LOADER.getEntryById === 'function') {
      const e = LOADER.getEntryById(id);
      if (e) return cardFromEntry(e, metaById ? (metaById.get(e.bookId) || null) : undefined, false);
    }
    const hit = LIB && Array.isArray(LIB.ENTRIES) ? LIB.ENTRIES.find((e) => e.id === id) : null;
    return hit ? cardFromEntry(hit, metaById ? (metaById.get(hit.bookId) || null) : undefined, true) : null;
  }
  const activeBookIds = () => {
    const on = Array.isArray(S.books) && S.books.length ? S.books : ALL_BOOK_IDS;
    return ALL_BOOK_IDS.filter((id) => on.indexOf(id) >= 0);
  };
  const isFav = (id) => !!id && Array.isArray(S.favoriteIds) && S.favoriteIds.indexOf(id) >= 0;
  const favoriteCards = (metaById) => (Array.isArray(S.favoriteIds) ? S.favoriteIds : []).map((id) => resolveCard(id, metaById)).filter(Boolean);

  /* Rebuild the active pool (books / single book / favourites). opts.keepId keeps the visible entry. */
  function buildCards(opts) {
    opts = opts || {};
    const metaById = new Map();
    const metas = bookMetaList();
    for (let i = 0; i < metas.length; i++) metaById.set(metas[i].id, metas[i]);
    const filter = S.cardFilter || '';
    let list = [];
    if (filter === FAV_FILTER) {
      list = favoriteCards(metaById);
      // Saved favourites can belong to a book that hasn't loaded yet. Keep the
      // choice through first paint so onLibraryUpdate can restore the right pool.
      if (!list.length && (!S.favoriteIds.length || !LOADER || !LOADER.isLoaded || ALL_BOOK_IDS.every(id => LOADER.isLoaded(id)))) S.cardFilter = '';
    } else if (filter && ALL_BOOK_IDS.indexOf(filter) >= 0) {
      list = bookCards(filter, metaById);
      if (!list.length && !(LOADER && LOADER.loadBook)) S.cardFilter = '';
    }
    if (!list.length) {
      const buckets = activeBookIds().map((id) => bookCards(id, metaById)).filter((b) => b.length);
      // Always include pinned hadith from DATA.hadiths if user pinned one from Adhkar room
      if (S.pinnedHadith) {
        const pinObj = DATA.hadiths.find((h) => h.id === S.pinnedHadith);
        if (pinObj && !buckets.some((b) => b.some((x) => x.id === pinObj.id))) {
          buckets.unshift([cardFromEntry(Object.assign({ bookId: 'pinned', kind: 'hadith' }, pinObj), null, true)]);
        }
      }
      if (buckets.length) {
        const maxLen = Math.max.apply(null, buckets.map((b) => b.length));
        for (let i = 0; i < maxLen; i++) for (let b = 0; b < buckets.length; b++) if (buckets[b][i]) list.push(buckets[b][i]);
      } else {
        const ayahMeta = metaById.get('ayah') || null;
        const ay = DATA.ayahs.map((c) => cardFromEntry(Object.assign({ bookId: 'ayah', kind: 'ayah' }, c), ayahMeta, true));
        const hd = DATA.hadiths.map((c) => cardFromEntry(Object.assign({ kind: 'hadith' }, c), null, true));
        for (let i = 0; i < Math.max(ay.length, hd.length); i++) { if (ay[i]) list.push(ay[i]); if (hd[i]) list.push(hd[i]); }
      }
    }
    if (!list.length) list.push({ kind: 'ayah', id: 'x', bookId: 'ayah', badge: 'آية ومعنى', ownIntro: '', text: 'إِنَّ مَعَ الْعُسْرِ يُسْرًا', source: 'سورة الشرح · الآية ٦', benefit: '' });
    const prevIdx = cardIdx;
    cards = list;
    const keep = opts.keepId != null ? cards.findIndex((c) => c.id === opts.keepId) : -1;
    if (keep >= 0) { cardIdx = keep; return; }
    if (opts.keepIndex) { cardIdx = clamp(prevIdx, 0, cards.length - 1); return; }
    if (opts.start) { cardIdx = 0; return; }
    const pinned = S.pinnedHadith ? cards.findIndex((c) => c.id === S.pinnedHadith) : -1;
    const dayNo = Math.floor(Date.now() / 86400000);
    cardIdx = pinned >= 0 ? pinned : (dayNo * 5) % cards.length;
  }
  const isPinnedCard = () => !!(S.pinnedHadith && cards[cardIdx] && cards[cardIdx].id === S.pinnedHadith);
  const currentCard = () => cards[cardIdx] || null;
  const scriptureHtml = (c) => (c.kind === 'ayah' ? ornate(c.text) : '«' + esc(c.text) + '»');
  function fillCard(opts) {
    const c = currentCard();
    if (!c) return;
    const body = $('#pc-body');
    const skipFit = !!(opts && opts.skipFit);
    // Read box dimensions BEFORE mutating text DOM so zero forced synchronous reflow occurs
    const boxW = !skipFit && body ? body.clientWidth : 0;
    const boxH = !skipFit && body ? body.clientHeight : 0;
    $('#pc-badge-text').textContent = badgeText(c);
    $('#pc-intro').textContent = introFor(c);
    const t = $('#pc-text');
    t.setAttribute('dir', 'rtl');
    t.setAttribute('lang', 'ar');
    t.classList.toggle('is-hadith', c.kind !== 'ayah');
    t.innerHTML = scriptureHtml(c);
    const mEl = $('#pc-meaning');
    const benefitIsAr = /[\u0600-\u06FF]/.test(c.benefit || '');
    mEl.setAttribute('dir', benefitIsAr ? 'rtl' : 'auto');
    if (benefitIsAr) mEl.setAttribute('lang', 'ar'); else mEl.removeAttribute('lang');
    mEl.textContent = c.benefit;
    mEl.hidden = !c.benefit;
    const refEl = $('#pc-ref');
    const srcIsAr = /[\u0600-\u06FF]/.test(c.source || '');
    refEl.setAttribute('dir', srcIsAr ? 'rtl' : 'auto');
    if (srcIsAr) refEl.setAttribute('lang', 'ar'); else refEl.removeAttribute('lang');
    refEl.textContent = c.source;
    $('#pc-count').textContent = N(cardIdx + 1) + ' / ' + N(cards.length);
    $('#pc-pinned').hidden = !isPinnedCard();
    const sc = $('#showcase-card');
    if (sc) sc.setAttribute('data-kind', c.kind);
    body.classList.remove('is-out');
    if (!skipFit) fitCard(boxW, boxH);
  }
  /* Smart adaptive typography (CardLayout) — one write per card, no scrollHeight loop */
  function homeLayoutKey() {
    const home = $('#room-home');
    return [S.theme, isRtlLang() ? 'rtl' : 'ltr', home && home.classList.contains('has-np') ? 'np' : '', S.largePrint ? 'L' : ''].join('|');
  }
  function fitCard(boxW, boxH) {
    const c = currentCard();
    const body = $('#pc-body');
    if (!c || !body) return null;
    if (stage.classList.contains('is-mobile-portrait')) {
      ['--cl-text', '--cl-benefit', '--cl-intro', '--cl-source', '--fit', '--pc-fit'].forEach((p) => body.style.removeProperty(p));
      return null;
    }
    if (CL && typeof CL.applyToCard === 'function') {
      try {
        return CL.applyToCard(body, {
          mode: 'home', kind: c.kind, text: c.text, benefit: c.benefit, source: c.source, intro: introFor(c),
          largePrint: !!S.largePrint, layoutKey: homeLayoutKey(),
          boxW: boxW || undefined, boxH: boxH || undefined
        });
      } catch (e) { console.warn('[CardLayout]', e); }
    }
    body.style.setProperty('--fit', '1');
    body.style.setProperty('--pc-fit', '1');
    return null;
  }
  function refitAll() {
    if (CL && typeof CL.clearCache === 'function') CL.clearCache();
    fitCard();
    if (RM.open) fitReading();
  }
  function applyCardPalette() {
    const p = CARD_PALETTES.indexOf(S.cardPalette) >= 0 ? S.cardPalette : 'auto';
    stage.setAttribute('data-card-palette', p);
    const rm = $('#reading-modal');
    if (rm) rm.setAttribute('data-card-palette', p);
  }

  function renderBooksModal() {
    const grid = $('#books-grid');
    if (!grid) return;
    const books = bookMetaList();
    if (!books.length) return;
    const active = new Set(activeBookIds());
    const focusIsGrid = Focus.cur && grid.contains(Focus.cur);
    const keepAct = focusIsGrid ? (Focus.cur.dataset.action || '') : '';
    const keepId = focusIsGrid ? (Focus.cur.dataset.arg || '') : null;
    const favCount = favoriteCards().length;
    const favOn = S.cardFilter === FAV_FILTER;
    const favTile = '<button class="book-pick book-pick--fav' + (favOn ? ' is-on is-checked' : '') + '" role="checkbox" aria-checked="' + (favOn ? 'true' : 'false') + '" data-focusable data-zone="books" data-action="toggleFavFilter" data-arg="' + FAV_FILTER + '">' +
      '<span class="bp-cover bp-cover--fav" aria-hidden="true" style="display:flex;align-items:center;justify-content:center;font-size:40px;line-height:1;color:var(--gold, #D4AF37);background:rgba(212,175,55,.12)">★</span>' +
      '<b class="bp-title">' + esc(TT('readingFavsFilter', 'المفضلة')) + '</b>' +
      '<small class="bp-author">' + esc(favCount ? (favOn ? TT('readingFavSaved', 'في المفضلة') : TT('readingTitle', 'وضع القراءة المتأمّلة')) : TT('readingNoFavs', 'لا توجد بطاقات محفوظة بعد')) + '</small>' +
      '<em class="bp-count">' + esc(T('favSavedCount', { n: N(favCount) })) + '</em></button>';
    grid.innerHTML = favTile + books.map((b) => {
      const on = active.has(b.id);
      const solo = S.cardFilter === b.id;
      return '<button class="book-pick' + (on ? ' is-on is-checked' : '') + (solo ? ' is-solo' : '') + '" role="checkbox" aria-checked="' + (on ? 'true' : 'false') + '" data-focusable data-zone="books" data-action="toggleBook" data-arg="' + esc(b.id) + '">' +
        '<img class="bp-cover" src="' + esc(b.emblem) + '" alt="" loading="lazy" decoding="async" width="58" height="76">' +
        '<b class="bp-title">' + esc(b.title) + '</b>' +
        '<small class="bp-author">' + esc(b.author || '') + '</small>' +
        '<em class="bp-count">' + esc(T('bookCardsCount', { n: N(b.count || 0) })) + '</em></button>';
    }).join('');
    invalidateFocusCache();
    if (keepId != null) {
      const el = $$('[data-focusable]', grid).find((x) => (x.dataset.action || '') === keepAct && (x.dataset.arg || '') === keepId);
      if (el) setFocus(el, { noScroll: true });
    }
  }
  function openBooksModal() {
    if (hiddenRoom('library')) return;
    if (!LIB && !LOADER) { toast(T('tstLibraryNA')); return; }
    if (LOADER && typeof LOADER.init === 'function') LOADER.init().then(() => { if (topModal() === $('#books-modal')) renderBooksModal(); }).catch(() => {});
    renderBooksModal();
    openModal($('#books-modal'));
  }
  /* Rebuild after any book / filter change, keeping the visible entry when it is still in the pool */
  function rebuildPool(opts) {
    const cur = currentCard();
    buildCards(Object.assign({ keepId: cur ? cur.id : null, keepIndex: true }, opts || {}));
    renderCard(false);
    if (RM.open) fillReading();
    if (topModal() === $('#books-modal')) renderBooksModal();
    if (topModal() === $('#settings-modal')) renderSettings();
    reportRemoteSoon();
  }
  function ensureBooksLoaded(ids) {
    if (!LOADER || typeof LOADER.loadBook !== 'function') return;
    const missing = (ids || []).filter((id) => !LOADER.isLoaded(id));
    if (!missing.length) return;
    if (missing.length > 1 && typeof LOADER.loadBooks === 'function') {
      LOADER.loadBooks(missing).catch(() => {});
    } else {
      missing.forEach((id) => LOADER.loadBook(id).catch(() => {}));
    }
  }
  function toggleBook(bookId) {
    if (ALL_BOOK_IDS.indexOf(bookId) < 0) return;
    const set = new Set(activeBookIds());
    if (set.has(bookId)) {
      if (set.size <= 1) { toast(T('tstKeepOneBook')); return; }
      set.delete(bookId);
    } else {
      set.add(bookId);
    }
    S.books = ALL_BOOK_IDS.filter((id) => set.has(id));
    if (S.cardFilter && S.cardFilter !== FAV_FILTER) S.cardFilter = '';
    saveSettings();
    ensureBooksLoaded(S.books);
    rebuildPool();
    const b = bookMeta(bookId);
    toast(T(set.has(bookId) ? 'bookShown' : 'bookHidden', { name: b ? b.title : bookId }, (set.has(bookId) ? 'تم تفعيل: ' : 'تم إخفاء: ') + (b ? b.title : bookId)));
  }
  /* '' = all enabled books · '__favorites__' · a single bookId */
  function setCardFilter(f) {
    let next = f === 'all' || f == null ? '' : String(f);
    if (next === FAV_FILTER) {
      if (!favoriteCards().length) { toast(TT('readingNoFavs', 'لا توجد بطاقات محفوظة بعد')); return false; }
    } else if (next && ALL_BOOK_IDS.indexOf(next) < 0) {
      return false;
    }
    if (next && next !== FAV_FILTER && activeBookIds().indexOf(next) < 0) {
      S.books = ALL_BOOK_IDS.filter((id) => id === next || activeBookIds().indexOf(id) >= 0);
    }
    const changed = (S.cardFilter || '') !== next;
    S.cardFilter = next;
    saveSettings();
    if (next && next !== FAV_FILTER) ensureBooksLoaded([next]);
    rebuildPool({ keepIndex: false, start: changed });
    return true;
  }
  function toggleFavorite(id) {
    const c = currentCard();
    const target = id || (c && c.id);
    if (!target || target === 'x') return;
    const favs = Array.isArray(S.favoriteIds) ? S.favoriteIds.slice() : [];
    const i = favs.indexOf(target);
    const adding = i < 0;
    if (adding) { favs.push(target); while (favs.length > MAX_FAVORITES) favs.shift(); } else favs.splice(i, 1);
    S.favoriteIds = favs;
    const removingFromFilter = !adding && S.cardFilter === FAV_FILTER;
    if (removingFromFilter && !favs.length) S.cardFilter = '';
    saveSettings();
    if (removingFromFilter) rebuildPool({ keepIndex: true });
    updateReadingChrome();
    if (topModal() === $('#books-modal')) renderBooksModal();
    toast(adding ? ('★ ' + TT('readingFavSaved', 'في المفضلة')) : TT('readingFavAdd', 'إضافة للمفضلة') + ' ✕');
    reportRemoteSoon();
  }
  function setCardPalette(p) {
    if (CARD_PALETTES.indexOf(p) < 0) return;
    S.cardPalette = p;
    applyCardPalette();
    saveSettings();
    updateReadingChrome();
    if (topModal() === $('#settings-modal')) renderSettings();
    toast(TT('cardPaletteLabel', 'لون بطاقة القراءة') + ': ' + TT(PALETTE_KEYS[p], p));
    reportRemoteSoon();
  }

  let cardSwap = null;
  function renderCard(animate) {
    clearTimeout(cardSwap);
    if (!animate) { fillCard(); if (RM.open) fillReading(); return; }
    $('#pc-body').classList.add('is-out');
    if (RM.open) $('#rm-canvas').classList.add('is-out');
    cardSwap = setTimeout(() => { fillCard(); if (RM.open) fillReading(); }, RM.open ? 180 : 110);
  }
  let cardTimerGen = 0;
  function stopCardTimer() {
    cardTimerGen++;
    clearTimeout(cardTimer);
    cardTimer = null;
    const t = $('#pc-timer');
    if (t) t.classList.remove('run');
    const rt = $('#rm-timer');
    if (rt) rt.classList.remove('run');
  }
  function armTimerBar(el, durMs) {
    if (!el) return;
    const gen = cardTimerGen;
    el.style.setProperty('--dur', durMs + 'ms');
    requestAnimationFrame(() => {
      if (gen !== cardTimerGen) return;
      requestAnimationFrame(() => {
        if (gen !== cardTimerGen) return;
        el.classList.add('run');
      });
    });
  }
  /* Single unified rotation timer: Home card when Home is visible, Reading Mode only when auto is on */
  function startCardTimer() {
    stopCardTimer();
    if (document.hidden || ND.open || MJ.open || DF.open || cards.length < 2) return;
    const top = topModal();
    if (RM.open) {
      if (top !== $('#reading-modal') || !RM.auto) return;
      const dur = cardMs();
      armTimerBar($('#rm-timer'), dur);
      cardTimer = setTimeout(() => cycleCard(1), dur);
      return;
    }
    if (paused || top || activeRoom !== 'home' || isPinnedCard() || wallpaperHold) return;
    const dur = cardMs();
    armTimerBar($('#pc-timer'), dur);
    cardTimer = setTimeout(() => cycleCard(1), dur);
  }
  function cycleCard(dir) {
    if (!cards.length) return;
    cardIdx = (cardIdx + dir + cards.length) % cards.length;
    renderCard(true);
    startCardTimer();
    reportRemoteSoon();
  }
  let libRebuildTimer = null;
  function onLibraryUpdate() {
    clearTimeout(libRebuildTimer);
    libRebuildTimer = setTimeout(() => {
      const m = LOADER && LOADER.getManifest ? LOADER.getManifest() : null;
      if (m && Array.isArray(m.books)) m.books.forEach((b) => { if (ALL_BOOK_IDS.indexOf(b.id) < 0) ALL_BOOK_IDS.push(b.id); });
      // Legacy ids (inline library / older saves) → canonical v5 ids
      if (LOADER && Array.isArray(S.favoriteIds) && S.favoriteIds.length) {
        const mapped = Array.from(new Set(S.favoriteIds.map((id) => { const e = LOADER.getEntryById(id); return e ? e.id : id; })));
        if (mapped.join('|') !== S.favoriteIds.join('|')) { S.favoriteIds = mapped; saveSettings(); }
      }
      const cur = currentCard();
      let keepId = cur ? cur.id : null;
      if (keepId && LOADER) { const e = LOADER.getEntryById(keepId); if (e) keepId = e.id; }
      const before = cur ? cur.id + '|' + cards.length : '';
      buildCards({ keepId, keepIndex: true });
      const after = currentCard() ? currentCard().id + '|' + cards.length : '';
      if (before !== after) {
        // The visible entry stays put; only counters / pool size change.
        fillCard();
        if (RM.open) fillReading();
      }
      if (topModal() === $('#books-modal')) renderBooksModal();
      reportRemoteSoon();
    }, 80);
  }

  /* ══════════════════════════════════════════════════════════ v5 full-screen contemplative reading */
  const RM = { open: false, auto: false, hideTimer: null, lastDock: null };
  const rmEl = () => $('#reading-modal');
  function updateReadingChrome() {
    const el = rmEl();
    if (!el) return;
    const c = currentCard();
    const fav = !!(c && isFav(c.id));
    el.classList.toggle('is-auto', RM.open && RM.auto);
    el.classList.toggle('is-fav', fav);
    const ab = $('#rm-auto-btn');
    if (ab) {
      ab.classList.toggle('is-on', RM.auto);
      ab.setAttribute('aria-pressed', RM.auto ? 'true' : 'false');
      setIcon($('#rm-auto-ic'), RM.auto ? 'pause' : 'play');
      $('#rm-auto-label').textContent = RM.auto ? TT('readingPause', 'إيقاف التدوير') : TT('readingPlay', 'تشغيل تلقائي');
    }
    const as = $('#rm-auto-sec');
    if (as) as.textContent = ' (' + T('secAbbr', { n: N((S.readingIntervalSec | 0) || 45) }) + ')';
    const fb = $('#rm-fav-btn');
    if (fb) {
      fb.classList.toggle('is-on', fav);
      fb.setAttribute('aria-pressed', fav ? 'true' : 'false');
      $('#rm-fav-label').textContent = fav ? TT('readingFavSaved', 'في المفضلة') : TT('readingFavAdd', 'إضافة للمفضلة');
    }
    const pl = $('#rm-palette-label');
    const p = CARD_PALETTES.indexOf(S.cardPalette) >= 0 ? S.cardPalette : 'auto';
    if (pl) pl.textContent = TT(PALETTE_KEYS[p], p);
    const pb = $('#rm-palette-btn');
    if (pb) pb.classList.toggle('is-on', p !== 'auto');
  }
  function fitReading(boxW, boxH) {
    const c = currentCard();
    const canvas = $('#rm-canvas');
    if (!c || !canvas) return null;
    if (stage.classList.contains('is-mobile-portrait')) {
      ['--cl-text', '--cl-benefit', '--cl-intro', '--cl-source', '--fit', '--pc-fit'].forEach((p) => canvas.style.removeProperty(p));
      return null;
    }
    if (!CL || typeof CL.applyToCard !== 'function') return null;
    try {
      return CL.applyToCard(canvas, {
        mode: 'reading', kind: c.kind, text: c.text, benefit: c.benefit, source: c.source, intro: introFor(c),
        largePrint: !!S.largePrint, layoutKey: S.largePrint ? 'L' : '',
        boxW: boxW || undefined, boxH: boxH || undefined
      });
    } catch (e) { console.warn('[CardLayout]', e); return null; }
  }
  function fillReading() {
    const el = rmEl();
    const c = currentCard();
    if (!el || !c) return;
    const canvas = $('#rm-canvas');
    const boxW = canvas ? canvas.clientWidth : 0;
    const boxH = canvas ? canvas.clientHeight : 0;
    el.setAttribute('data-kind', c.kind);
    $('#rm-badge-text').textContent = badgeText(c);
    $('#rm-progress').textContent = N(cardIdx + 1) + ' / ' + N(cards.length);
    $('#rm-intro').textContent = introFor(c);
    const rmText = $('#rm-text');
    rmText.setAttribute('dir', 'rtl');
    rmText.setAttribute('lang', 'ar');
    rmText.innerHTML = scriptureHtml(c);
    const be = $('#rm-benefit');
    const rmBenAr = /[\u0600-\u06FF]/.test(c.benefit || '');
    be.setAttribute('dir', rmBenAr ? 'rtl' : 'auto');
    if (rmBenAr) be.setAttribute('lang', 'ar'); else be.removeAttribute('lang');
    be.textContent = c.benefit;
    be.hidden = !c.benefit;
    const dv = el.querySelector('.rm-divider');
    if (dv) dv.style.display = c.benefit ? '' : 'none';
    const rmSrc = $('#rm-source');
    const rmSrcAr = /[\u0600-\u06FF]/.test(c.source || '');
    rmSrc.setAttribute('dir', rmSrcAr ? 'rtl' : 'auto');
    if (rmSrcAr) rmSrc.setAttribute('lang', 'ar'); else rmSrc.removeAttribute('lang');
    rmSrc.textContent = c.source;
    canvas.classList.remove('is-out');
    updateReadingChrome();
    fitReading(boxW, boxH);
  }
  function wakeReadingControls() {
    if (!RM.open) return;
    const el = rmEl();
    el.classList.remove('is-controls-hidden');
    clearTimeout(RM.hideTimer);
    RM.hideTimer = setTimeout(() => {
      if (!RM.open || topModal() !== el) return;
      if (Focus.cur && Focus.cur.dataset.zone === 'reading') return;   // never hide while the dock has focus
      el.classList.add('is-controls-hidden');
    }, 6000);
  }
  function openReading(opts) {
    opts = opts || {};
    const el = rmEl();
    if (!el || !cards.length) return;
    if (opts.entryId) {
      const k = cards.findIndex((c) => c.id === opts.entryId);
      if (k >= 0) cardIdx = k;
    }
    if (RM.open) {
      if (opts.entryId) renderCard(false);
      if (opts.auto != null) setReadingAuto(!!opts.auto);
      return;
    }
    clearTimeout(cardSwap);
    $('#pc-body').classList.remove('is-out');
    RM.open = true;
    RM.auto = !!opts.auto;
    RM.lastDock = null;
    applyCardPalette();
    openModal(el);                       // pushes on the modal stack, stops the Home timer
    el._prevFocus = $('#pc-read');
    fillCard();
    fillReading();
    requestAnimationFrame(() => { if (RM.open && topModal() === el) setFocus($('#rm-canvas'), { noScroll: true }); });
    wakeReadingControls();
    startCardTimer();
    reportRemoteSoon();
  }
  function onReadingClosed() {
    RM.open = false;
    RM.auto = false;
    clearTimeout(RM.hideTimer);
    const el = rmEl();
    el.classList.remove('is-controls-hidden', 'is-auto');
    el._prevFocus = $('#pc-read');
    stopCardTimer();
    clearTimeout(cardSwap);
    fillCard();                          // Home shows the exact entry that was being read
    reportRemoteSoon();
  }
  function closeReading() {
    while (RM.open && modalStack.length) {
      const top = topModal();
      closeModal();
      if (top === rmEl()) break;
    }
  }
  function setReadingAuto(on) {
    RM.auto = !!on;
    if (RM.auto && !document.hidden) paused = false;
    updateReadingChrome();
    if (RM.auto && RM.open) startCardTimer(); else if (RM.open) stopCardTimer();
    reportRemoteSoon();
  }
  function pauseReadingAuto() {
    if (RM.open && RM.auto) setReadingAuto(false);
  }
  function readingSummary() {
    const c = currentCard();
    if (!c) return { open: RM.open };
    let snippet = String(c.text || '').replace(/\s+/g, ' ').trim();
    if (snippet.length > 180) snippet = snippet.slice(0, 177) + '…';
    const meta = bookMeta(c.bookId);
    return {
      open: RM.open, entryId: c.id, bookId: c.bookId, bookName: meta ? meta.title : '', badge: c.badge, kind: c.kind,
      snippet, index: cardIdx + 1, total: cards.length, auto: RM.open ? RM.auto : false,
      palette: CARD_PALETTES.indexOf(S.cardPalette) >= 0 ? S.cardPalette : 'auto', favorite: isFav(c.id),
      filter: S.cardFilter || '', intervalSec: S.readingIntervalSec
    };
  }
  let remoteSoonTimer = null;
  function reportRemoteSoon() {
    clearTimeout(remoteSoonTimer);
    remoteSoonTimer = setTimeout(() => reportRemoteNow(false), 250);
  }
  function handleReadingRemote(act, pl) {
    if (act === 'readingOpen' || (act === 'readingToggleAuto' && !RM.open)) {
      if (!RM.open) {
        closeAllModals(); closeNightDim(); closeDhikrFocus();
        if (MJ.open) closeMasjid();
        if (activeRoom !== 'home') showRoom('home');
      }
      openReading({ entryId: pl.entryId || pl.id, auto: act === 'readingToggleAuto' ? (pl.auto == null ? true : !!pl.auto) : (pl.auto == null ? undefined : !!pl.auto) });
    } else if (act === 'readingClose') closeReading();
    else if (act === 'readingNext') cycleCard(1);
    else if (act === 'readingPrev') cycleCard(-1);
    else if (act === 'readingToggleAuto') setReadingAuto(pl.auto == null ? !RM.auto : !!pl.auto);
    else if (act === 'readingSetPalette') setCardPalette(pl.palette || pl.value);
    else if (act === 'readingToggleFav') toggleFavorite(pl.entryId || pl.id);
    else if (act === 'readingSetBook') setCardFilter(pl.bookId != null ? pl.bookId : (pl.book != null ? pl.book : (pl.id != null ? pl.id : pl.value)));
  }

  /* ══════════════════════════════════════════════════════════ focus engine (spatial D-pad) */
  const Focus = { cur: null, roomMem: {}, tabbing: false, confirmUntil: 0 };
  // fable-010: in the phone layout the D-pad ring (.is-focused) shows only while the last input was a key press,
  // so a tap or a deep link never leaves a gold ring that looks like a selection. Focus.cur is still tracked.
  let keyInput = false;
  const quietFocus = () => !keyInput && document.documentElement.classList.contains('is-mobile-portrait');
  document.addEventListener('keydown', () => {
    if (keyInput) return;
    keyInput = true;
    if (Focus.cur) Focus.cur.classList.add('is-focused');
  }, true);
  document.addEventListener('pointerdown', () => {
    keyInput = false;
    Focus.tabbing = false;
    if (Focus.cur && quietFocus()) Focus.cur.classList.remove('is-focused');
  }, true);
  const modalStack = [];
  const topModal = () => modalStack[modalStack.length - 1] || null;
  let activeRoom = 'home';

  const bookEl = () => $('#book');
  const playBtnEl = () => $('#mb-play');
  const activeDockEl = () => $('#dock .dock-tab.is-active') || $('#dock .dock-btn.is-on') || $('#dock .dock-tab') || $('#dock .dock-btn') || firstUsable('[data-focusable]', $('#dock'));

  const MJ = { open: false, prevFocus: null, dkGroup: '', dkIdx: 0, dkUntil: 0, dkSig: '' };
  function layerRoots() {
    const m = topModal();
    if (m) return [m];
    if (MJ.open) return [$('#masjid-overlay')];
    if (DF.open) return [$('#dhikr-focus')];
    if (ND.open) return [$('#night-dim-overlay')];
    // v5.3: the Iftar Dua card floats over any room; while shown its Close button is reachable with the D-pad.
    const ifd = $('#iftar-dua');
    const roots = [$('#room-' + activeRoom), $('#dock')];
    const player = $('#global-np');
    if (player && !player.hidden) roots.push(player);
    if (ifd && !ifd.hidden) roots.push(ifd);
    return roots;
  }
  const inLayer = (el) => layerRoots().some((r) => r && r.contains(el));
  function isUsable(el) {
    if (!el || !el.isConnected || el.disabled || el.offsetParent === null) return false;
    if (el.dataset.zone === 'tafsir' && !M.tafsirOpen) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  const FocusCache = { key: '', items: null, scMap: null, createdAt: 0, timer: null };
  const FOCUS_CACHE_TTL = 300;
  function invalidateFocusCache() {
    FocusCache.key = '';
    FocusCache.items = null;
    FocusCache.scMap = null;
    FocusCache.createdAt = 0;
    if (FocusCache.timer) { clearTimeout(FocusCache.timer); FocusCache.timer = null; }
  }
  function focusLayerKey(roots) {
    let k = M.tafsirOpen ? '1|' : '0|';
    for (let i = 0; i < roots.length; i++) k += (roots[i] ? (roots[i].id || i) : '-') + '|';
    return k;
  }
  function measureFocusables() {
    const roots = layerRoots();
    const key = focusLayerKey(roots);
    const now = performance.now();
    const s = SCALE || 1;
    if (FocusCache.items && FocusCache.key === key && (now - FocusCache.createdAt) <= FOCUS_CACHE_TTL) {
      let valid = true;
      const items = FocusCache.items;
      for (let i = 0; i < items.length; i++) {
        if (!items[i].el.isConnected || items[i].el.disabled) { valid = false; break; }
      }
      if (valid) {
        FocusCache.scMap.forEach((info) => {
          info.st = info.sc.scrollTop;
          info.sl = info.sc.scrollLeft;
        });
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          const scInfo = it.scInfo;
          const top = it.baseTop - (scInfo ? scInfo.st * s : 0);
          const left = it.baseLeft - (scInfo ? scInfo.sl * s : 0);
          const r = it.r;
          r.top = top;
          r.bottom = top + it.h;
          r.left = left;
          r.right = left + it.w;
          it.cx = left + it.w * 0.5;
          it.cy = top + it.h * 0.5;
        }
        return items;
      }
      invalidateFocusCache();
    }
    const out = [];
    const scMap = new Map();
    const skipTafsir = !M.tafsirOpen;
    for (let i = 0; i < roots.length; i++) {
      const root = roots[i];
      if (!root || root.hidden || root.offsetParent === null) continue;
      const nodes = root.querySelectorAll('[data-focusable], ' + NATIVE_FOCUS);
      for (let j = 0; j < nodes.length; j++) {
        const el = nodes[j];
        if (el.disabled || el.offsetParent === null) continue;
        if (skipTafsir && el.dataset.zone === 'tafsir') continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        const sc = el.closest('[data-scroll]');
        let scInfo = null;
        if (sc) {
          scInfo = scMap.get(sc);
          if (!scInfo) {
            scInfo = {
              sc: sc,
              rect: sc.getBoundingClientRect(),
              scrollH: sc.scrollHeight,
              clientH: sc.clientHeight,
              scrollW: sc.scrollWidth,
              clientW: sc.clientWidth,
              st: sc.scrollTop,
              sl: sc.scrollLeft
            };
            scMap.set(sc, scInfo);
          }
        }
        const baseTop = r.top + (scInfo ? scInfo.st * s : 0);
        const baseLeft = r.left + (scInfo ? scInfo.sl * s : 0);
        const rectObj = { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width, height: r.height };
        out.push({
          el: el, scInfo: scInfo, baseTop: baseTop, baseLeft: baseLeft, w: r.width, h: r.height,
          r: rectObj, cx: (r.left + r.right) * 0.5, cy: (r.top + r.bottom) * 0.5
        });
      }
    }
    FocusCache.key = key;
    FocusCache.items = out;
    FocusCache.scMap = scMap;
    FocusCache.createdAt = now;
    if (FocusCache.timer) clearTimeout(FocusCache.timer);
    FocusCache.timer = setTimeout(invalidateFocusCache, FOCUS_CACHE_TTL);
    return out;
  }
  function firstUsable(sel, root) { return $$(sel, root).find(isUsable) || null; }

  function computeScrollDelta(el, rect, scInfo) {
    const sc = scInfo ? scInfo.sc : el.closest('[data-scroll]');
    if (!sc) return null;
    const c = scInfo ? scInfo.rect : sc.getBoundingClientRect();
    // During modalCardIn a long Tab jump can miss by a whole row. Direct
    // jumps need the dialog's current scale, including the entrance animation.
    const s = (!scInfo && topModal() && sc.offsetHeight && c.height / sc.offsetHeight) || SCALE || 1;
    const padPx = 44 * s;
    const r = rect || el.getBoundingClientRect();
    const canV = scInfo ? (scInfo.scrollH > scInfo.clientH + 1) : (sc.scrollHeight > sc.clientHeight + 1);
    const canH = scInfo ? (scInfo.scrollW > scInfo.clientW + 1) : (sc.scrollWidth > sc.clientWidth + 1);
    let dx = 0, dy = 0;
    if (canV) {
      if (r.top < c.top + padPx) dy = (r.top - c.top - padPx) / s;
      else if (r.bottom > c.bottom - padPx) dy = Math.min((r.bottom - c.bottom + padPx) / s, (r.top - c.top - padPx) / s);
    }
    if (canH) {
      if (r.left < c.left + padPx) dx = (r.left - c.left - padPx) / s;
      else if (r.right > c.right - padPx) dx = (r.right - c.right + padPx) / s;
    }
    return (dx || dy) ? { sc: sc, dx: dx, dy: dy } : null;
  }

  function setFocus(el, opts) {
    if (!el) return;
    // Strict read-before-write to guarantee zero forced synchronous reflow per keypress.
    // A closing window puts other buttons under a resting pointer. Wait for a real move.
    if (opts && opts.still) pointerEnabled = false;
    const studio = el.matches(NATIVE_FOCUS);
    const scrollOp = !studio && (!opts || !opts.noScroll) ? computeScrollDelta(el, opts && opts.rect, opts && opts.scInfo) : null;
    if (Focus.cur && Focus.cur !== el) {
      Focus.cur.classList.remove('is-focused');
      Focus.confirmUntil = 0;
    }
    Focus.cur = el;
    if (studio) {
      if (el !== document.activeElement) el.focus({ preventScroll: true });
      // Studio rows have a second scrollbar inside the room.
      if (!opts || !opts.noScroll) {
        el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        invalidateFocusCache();
      }
    } else if (Focus.tabbing && el !== document.activeElement && el.tagName === 'BUTTON' && !familyOpen()) {
      el.focus({ preventScroll: true });
    } else if (document.activeElement && document.activeElement.matches(NATIVE_FOCUS)) {
      document.activeElement.blur();
    }
    syncHistory();
    el.classList.toggle('is-focused', !quietFocus());
    const room = el.closest('.room');
    if (room) Focus.roomMem[room.dataset.room] = el;
    if (scrollOp) {
      if (scrollOp.dy) scrollOp.sc.scrollTop += scrollOp.dy;
      if (scrollOp.dx) scrollOp.sc.scrollLeft += scrollOp.dx;
    }
    onFocusChanged(el);
  }

  function findBest(curItem, items, dir) {
    const cur = curItem.el, a = curItem.r, acx = curItem.cx, acy = curItem.cy;
    const horiz = dir === 'left' || dir === 'right';
    // These controls form horizontal rows, even with a wide space between filters and pages.
    const rowOnly = horiz && (cur.dataset.zone === 'dock' || cur.dataset.zone === 'satf' || cur.dataset.zone === 'satpager');
    const settingsRows = !horiz && (IS_TV || window.DesktopTabs) && topModal() === $('#settings-modal');
    let best = null, bestScore = Infinity, nearest = Infinity;
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      const el = it.el;
      if (el === cur || el.contains(cur) || cur.contains(el)) continue;
      const b = it.r, bcx = it.cx, bcy = it.cy;
      let primary, overlap, ortho;
      if (horiz) {
        const ok = dir === 'left' ? (bcx < acx - 1 && b.left < a.left - 1) : (bcx > acx + 1 && b.right > a.right + 1);
        if (!ok) continue;
        primary = dir === 'left' ? Math.max(0, a.left - b.right) : Math.max(0, b.left - a.right);
        overlap = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (rowOnly && (overlap <= 0 || (cur.dataset.zone === 'dock' && el.dataset.zone !== 'dock'))) continue;
        ortho = Math.abs(bcy - acy);
      } else {
        // fable-001 / opus-005: a candidate must clear the current item's centre. The focused card is lifted 4px and
        // scaled (home.css), so same-row neighbours measure a few px lower and used to count as "below".
        const ok = dir === 'up' ? (bcy < acy - 1 && b.top < a.top - 1 && b.bottom < acy) :
          (bcy > acy + 1 && b.bottom > a.bottom + 1 && b.top > acy);
        if (!ok) continue;
        primary = dir === 'up' ? Math.max(0, a.top - b.bottom) : Math.max(0, b.top - a.bottom);
        // Settings alternates full and short rows. Move one line at a time even if
        // a more distant control lines up better. Close is fixed above the scroll area.
        if (settingsRows) {
          const distance = it.scInfo ? Math.abs(bcy - acy) : Infinity;
          if (distance > nearest + 12) continue;
          if (distance < nearest - 12) bestScore = Infinity;
          nearest = Math.min(nearest, distance);
        }
        overlap = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        ortho = Math.abs(bcx - acx);
      }
      const score = primary + (overlap > 0 ? 0 : 80 - overlap * 2) + ortho * 0.3;
      if (score < bestScore) { bestScore = score; best = it; }
    }
    return best;
  }

  function moveFocus(dir) {
    const run = (allowRetry) => {
      const wasCached = !!FocusCache.items;
      const items = measureFocusables();
      const cur = Focus.cur;
      let curItem = null;
      for (let i = 0; i < items.length; i++) {
        if (items[i].el === cur) { curItem = items[i]; break; }
      }
      if (!curItem) {
        if (allowRetry && wasCached && cur && isUsable(cur) && inLayer(cur)) {
          invalidateFocusCache();
          run(false);
          return;
        }
        setFocus(defaultFocus());
        return;
      }
      if (dir === 'down' && (IS_TV || window.DesktopTabs) && topModal() === $('#settings-modal') && cur.closest('.modal-head')) {
        setFocus(firstUsable('#set-uimode .is-on') || firstUsable('#settings-body [data-focusable]'));
        return;
      }
      let best = findBest(curItem, items, dir);
      // Finish scrollable content before moving through the player to the dock.
      const curDock = cur.dataset.zone === 'dock';
      if (curDock && dir === 'down') return; // offscreen rows can extend below the fixed dock
      if (dir === 'down' && !curDock && (!best || best.el.dataset.zone === 'dock' || best.el.dataset.zone === 'gnp')) {
        const roomItems = items.filter((it) => it.el.dataset.zone !== 'dock' && it.el.dataset.zone !== 'gnp');
        best = findBest(curItem, roomItems, dir) || items.find((it) => it.el.id === 'gnp-toggle') || best;
      }
      if (!best) return;
      let targetItem = best;
      const bestDock = best.el.dataset.zone === 'dock';
      if (bestDock && !curDock) {
        const act = activeDockEl();
        if (act) {
          for (let i = 0; i < items.length; i++) {
            if (items[i].el === act) { targetItem = items[i]; break; }
          }
        }
      } else if (curDock && !bestDock && dir === 'up') {
        const mem = Focus.roomMem[activeRoom];
        if (mem) {
          for (let i = 0; i < items.length; i++) {
            if (items[i].el === mem) {
              if (items[i].r.bottom > 0 && items[i].r.top < window.innerHeight) targetItem = items[i];
              break;
            }
          }
        }
      }
      if (!isUsable(targetItem.el) || (targetItem !== best && !isUsable(best.el))) {
        if (allowRetry && wasCached) {
          invalidateFocusCache();
          run(false);
        }
        return;
      }
      setFocus(targetItem.el, { rect: targetItem.r, scInfo: targetItem.scInfo });
    };
    run(true);
  }

  /** Where the remote starts on Home: the tuner on TVs that have one (the owner's choice, as in v6.5.0), else Quran. */
  const HOME_FIRST = '#ql-tv[data-action="openLiveTv"]';
  function survivingHomeTile(row, before) {
    // Broadcast keeps its established fallback to Quran when channels close.
    if (before.matches(HOME_FIRST)) return null;
    const index = row.indexOf(before);
    if (index < 0) return null;
    // In both reading directions prefer the following tile at equal distance.
    for (let step = 1; step < row.length; step++) {
      if (isUsable(row[index + step])) return row[index + step];
      if (isUsable(row[index - step])) return row[index - step];
    }
    return null;
  }
  function defaultFocus() {
    const m = topModal();
    if (m && m.id === 'reading-modal') return $('#rm-canvas');
    // Wizard: the step's active choice; Settings: Close (never "Simple Mode" by position, one OK from switching modes)
    if (m && m.id === 'wizard-modal') return wizardFocusTarget();
    if (m && m.id === 'content-modal') return firstUsable('.pc-tab.is-on', m) || firstUsable('.pc-unlock', m) || firstUsable('[data-focusable]', m);
    if (m && m.id === 'settings-modal') return firstUsable('.modal-head [data-action="closeModal"]', m) || firstUsable('.modal-body .is-on', m) || firstUsable('[data-focusable]', m);
    if (m) return firstUsable('.pk-item.is-selected', m) || firstUsable('.modal-body [data-focusable]', m) || firstUsable('[data-focusable]', m);
    if (MJ.open) return $('#mj-exit') || firstUsable('[data-focusable]', $('#masjid-overlay'));
    if (DF.open) return $('#df-count-btn') || firstUsable('[data-focusable]', $('#dhikr-focus'));
    if (ND.open) {
      const st = audioState();
      return ndFocus(st, $('#night-dim-overlay'));
    }
    const room = $('#room-' + activeRoom);
    let el = null;
    if (activeRoom === 'home') el = firstUsable(HOME_FIRST) || firstUsable('#ql-quran') || firstUsable('#quick-launch .ql-card') || firstUsable('#np-toggle');
    else if (activeRoom === 'mushaf') el = bookEl();
    else if (activeRoom === 'youtube') el = extFocus('youtube') || firstUsable('#yt-grid .yt-card') || firstUsable('#yt-filters .chip.is-on');
    else if (activeRoom === 'audio') el = firstUsable('#audio-tabs .seg-btn.is-on');
    else if (activeRoom === 'adhkar') el = firstUsable('#adhkar-switch .chip.is-on');
    else if (activeRoom === 'channels') el = firstUsable('#ch-fav [data-focusable]') || firstUsable('#radio-grid [data-focusable]') || firstUsable('.pc-studio .pc-tab.is-on', room);
    else if (activeRoom === 'tv') el = firstUsable('#apps-row [data-focusable]') || firstUsable('#sat-grid [data-focusable]');
    return el || firstUsable('[data-focusable]', room) || $('#dock .dock-tab.is-active');
  }

  function onFocusChanged(el) {
    // Moving away cancels a deferred OK, including a later return to the same card.
    if (CH.want && (el.dataset.action !== 'openFav' || el.dataset.arg !== CH.want.arg)) CH.want = null;
    if (activeRoom !== 'mushaf') return;
    const book = bookEl();
    if (el !== book && M.cursor >= 0) exitCursor();
    updateHint();
  }

  function activate(el, user) {
    if (!el) return;
    Focus.confirmUntil = 0;
    invalidateFocusCache();
    el.classList.add('is-pressed');
    setTimeout(() => el.classList.remove('is-pressed'), 85);
    const act = el.dataset.action || el.dataset.act;
    const fn = ACTIONS[act];
    if (fn && ['slCustomize', 'slRestore', 'openHomeTv', 'openTvStudio', 'dtOpenTv', 'tvpManual', 'tvpOpen', 'tvpWake', 'tvpForget'].indexOf(act) >= 0) {
      guardSafeMode(() => fn(el.dataset.arg, el));
    } else if (act === 'setCity' && el.closest('#room-home')) {
      // Settings and the wizard are already behind the PIN; the city on Home changes the prayer times just the same.
      guardSafeMode(() => fn(), T('safeVerifySettings'));
    } else if (fn) fn(el.dataset.arg, el, user);
    else if (el.matches(NATIVE_FOCUS)) el.click();
  }

  /* ══════════════════════════════════════════════════════════ rooms */
  const ROOM_ENTER = {
    home: () => { refreshQuickLaunch(); },
    mushaf: () => enterMushaf(),
    // The Scholars room opens on its libraries with a row of the latest videos (scholar-libraries.js). The page with
    // all the videos opens from that row (never in Simple Mode).
    youtube: () => {
      const SL = window.ScholarLibraries;
      if (SL && typeof SL.onRoomEnter === 'function') {
        try { if (SL.onRoomEnter() === true) return; } catch (e) { console.warn('[scholars]', e); }
      }
      if (S.uiMode !== 'simple') enterYouTube();
    },
    audio: () => { AU.tab = 'listen'; enterAudio(); },
    adhkar: () => { AU.tab = 'adhkar'; enterAudio(); },
    channels: () => enterLive(),
    tv: () => enterTv()
  };
  function reportRemoteNow(withCatalog, pageReply) {
    if (!hasBridge('reportRemote')) return;
    const np = audioState();
    const hidePageTrack = np && np.pageSurah && (paused || document.hidden);
    const mst = M.st || (ME && typeof ME.getState === 'function' ? ME.getState() : null);
    let prayersSummary = null;
    if (lastPrayerSnapshot && Array.isArray(lastPrayerSnapshot.rows)) {
      prayersSummary = {
        city: (city && (city.ar || city.en)) || '',
        hijri: $('#hijri-date') ? $('#hijri-date').textContent : '',
        nextKey: lastPrayerSnapshot.next ? lastPrayerSnapshot.next.key : '',
        nextName: lastPrayerSnapshot.next ? lastPrayerSnapshot.next.name : '',
        nextTime: lastPrayerSnapshot.next ? lastPrayerSnapshot.next.t : 0,
        rows: lastPrayerSnapshot.rows.map((r) => {
          const ft = hm(r.t);
          return { key: r.key, name: r.name, time: ft.text + (ft.suf ? ' ' + ft.suf : ''), ms: r.t, next: !!r.next, past: !!r.past };
        })
      };
    }
    const payload = {
      room: MJ.open ? 'masjid' : activeRoom,
      sleepReportedAt: Date.now(),
      pageSurah: !paused && !document.hidden && np ? np.pageSurah : '',
      pageReply,
      pageSleep: !!(!paused && !document.hidden && np && np.pageSleepEndOfSurah),
      nowPlaying: np && np.active && !hidePageTrack ? { title: np.title || '', sub: np.sub || (np.mode === 'surah' && !np.localKey && np.subtitle) || '', playing: !!np.playing, mode: np.mode || '' } : null,
      prayers: prayersSummary,
      mushaf: mst ? { page: mst.rightPage || mst.page || 1, leftPage: mst.leftPage || 0, surah: currentSurahNum(), juz: mst.juzNumber || 1, tafsirOpen: !!M.tafsirOpen } : null,
      reading: readingSummary()
    };
    if (withCatalog) {
      payload.catalog = {
        themes: THEMES.map((t) => ({ id: t.id, label: themeLabel(t), bg: t.swatch.bg, acc: t.swatch.acc })),
        langs: (I18N && I18N.LANGS) ? I18N.LANGS.map((l) => ({ code: l.code, name: l.name })) : [{ code: 'ar', name: 'العربية' }],
        reciters: DATA.reciters.map((r) => ({ id: r.id, name: r.name })),
        radios: DATA.radios.map((r) => ({ id: r.id, name: radioText(r, 'name') })),
        cities: P && Array.isArray(P.CITIES) ? P.CITIES.map((c) => ({ id: c.id, ar: c.ar, en: c.en, countryAr: c.countryAr, countryEn: c.countryEn })) : []
      };
    }
    bridge('reportRemote', payload);
  }
  // Live, session-bound requests only. The companion never queues these or
  // launches Home for them. A hidden or replaced player cannot accept them.
  let lastPageRequest = 0;
  async function handlePageControl(pl) {
    if (!pl || !Number.isSafeInteger(pl.id) || pl.id <= lastPageRequest) return;
    lastPageRequest = pl.id;
    function current() {
      const age = Date.now() - pl.at;
      return Number.isSafeInteger(pl.at) && age >= 0 && age <= 3000 && !paused &&
        !document.hidden && !hiddenRoom('audio') && !!pl.track && (audioState() || {}).pageSurah === pl.track;
    }
    let ok = false;
    try {
      if (current()) {
        if (pl.command === 'stop') ok = AE.stopPageSurah(pl.track);
        else if (pl.command === 'sleep') ok = await AE.requestSleepEndOfSurah(current) && current();
        else if (pl.command === 'pause' || pl.command === 'play') {
          const play = pl.command === 'play';
          const cancelResume = AE.togglePlay(pl.command);
          if (play && current() && !audioState().playing) {
            // A play() call can fail. Wait for the element's playing event.
            let unsubscribe;
            await new Promise(resolve => {
              const timer = setTimeout(resolve, Math.max(0, pl.at + 3000 - Date.now()));
              unsubscribe = AE.subscribe(st => {
                if (st.playing || st.error || !st.active) { clearTimeout(timer); resolve(); }
              });
            });
            unsubscribe();
          }
          ok = current() && !!audioState().playing === play;
          if (!ok && typeof cancelResume === 'function') cancelResume();
        }
      }
    } catch (_) {}
    reportRemoteNow(false, { id: pl.id, ok });
  }
  /** v5.5 room aliases: «scholars» is the Scholars room, whose DOM id stays room-youtube for saved state & deep links. */
  const ROOM_ALIAS = { scholars: 'youtube', sheikhs: 'youtube', quran: 'mushaf', live: 'channels' };
  function showRoom(name, opts) {
    if (ROOM_ALIAS[name]) name = ROOM_ALIAS[name];
    if (hiddenRoom(name) || advancedOnly(name)) name = 'home';
    const next = $('#room-' + name);
    if (!next) return;
    opts = opts || {};
    invalidateFocusCache();
    ensureDomI18n(next);
    if (name !== activeRoom) {
      if (previewingAdhan(audioState())) ae('stop');
      if (DF.open) closeDhikrFocus();
      $('#room-' + activeRoom).classList.remove('is-active');
      next.classList.add('is-active');
      if (activeRoom === 'mushaf') {
        exitCursor();
        clearMushafZen();
        if (ME && typeof ME.clearImageCache === 'function') ME.clearImageCache();
      }
      activeRoom = name;
      stage.dataset.room = name;
      SEC.entered(name);
      const tab = SEC.of(name);
      $$('.dock-tab').forEach((t) => t.classList.toggle('is-active', t.dataset.arg === tab));
      if (ROOM_ENTER[name]) ROOM_ENTER[name]();
      syncGlobalNowPlaying(audioState());
      reportRemoteNow(false);
      emitV53('room', { room: name });
    }
    if (name === 'home') { if (!paused) scheduleTick(); startCardTimer(); }
    else { stopCardTimer(); if (P && clock) updatePrayerBanner(cachedPrayerState(Date.now()).ps, Date.now()); if (!paused) scheduleTick(); }
    if (topModal() || ND.open || MJ.open) return; // a family update can change the room behind an overlay
    const keepDock = !!opts.fromDock;
    if (keepDock) { setFocus(activeDockEl()); return; }
    const mem = Focus.roomMem[name];
    setFocus(mem && isUsable(mem) ? mem : defaultFocus());
  }

  function cycleDockRoom() {
    closeAllModals();
    closeNightDim();
    closeDhikrFocus();
    exitCursor();
    const ids = SEC.ids.filter((id) => { const room = SEC.roomFor(id); return id === 'home' || (room !== 'home' && !advancedOnly(room)); });
    const to = ids[(ids.indexOf(SEC.of(activeRoom)) + 1) % ids.length];
    showRoom(SEC.roomFor(to));
    toast(T(SEC.labelOf(to)));
  }

  function familyOpen() { return !!(window.FamilySync && window.FamilySync.isOpen()); }
  function handleAppBack(user) {
    // A modal HTML dialog sits above the stage, including an already open Settings page.
    const dialog = document.querySelector('dialog[open]');
    if (dialog && !dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) return true;
    if (familyOpen()) { window.FamilySync.closeModal(); return true; }
    if (DM.blackFallback) { hideBlackFallback(); DM.step = 0; bridge('setDisplayMode', 0, user); return true; }
    if (bannerVisible) { dismissPrayerBanner(); return true; }
    if (topModal() === $('#picker-modal') && PK.parents.length) {
      const parent = PK.parents.pop();
      openPicker(parent.options);
      setFocus($('#picker-grid').children[parent.index]);
      return true;
    }
    if (topModal()) { closeModal(); return true; }
    if (RM.open) { closeReading(); return true; }
    if (window.RamadanMode && typeof window.RamadanMode.handleBack === 'function' && window.RamadanMode.handleBack()) return true;
    if (MJ.open) { closeMasjid(); return true; }
    if (DF.open) { closeDhikrFocus(); return true; }
    if (ND.open) { closeNightDim(user); return true; }
    if (activeRoom === 'mushaf' && M.cursor >= 0) { exitCursor(); return true; }
    if (activeRoom === 'mushaf' && M.tafsirOpen) { toggleTafsir(false); return true; }
    if (extBack()) return true;
    if (activeRoom !== 'home') { showRoom('home'); return true; }
    return false;
  }
  function goBack(user) {
    if (!handleAppBack(user)) setFocus(defaultFocus());
  }
  window.__ISLAMIC_BACK__ = handleAppBack;

  /*
   * v5.4/v5.5 room sub-views (scholar-libraries.js): a module can claim Back inside the active room (series detail ->
   * library grid -> room) and provide the room's default focus while its sub-view is open.
   */
  const EXT = { back: [], focus: [], layer: [] };
  function extBack() {
    for (let i = EXT.back.length - 1; i >= 0; i--) {
      try { if (EXT.back[i](activeRoom) === true) return true; } catch (e) { console.warn('[back handler]', e); }
    }
    return false;
  }
  function extFocus(room) {
    for (let i = EXT.focus.length - 1; i >= 0; i--) {
      try {
        const el = EXT.focus[i](room);
        if (el && isUsable(el)) return el;
      } catch (e) { console.warn('[focus provider]', e); }
    }
    return null;
  }

  /*
   * Browser / PWA / phone Back: while something is open over Home (a room, modal, Night Dim, Masjid board, dhikr
   * focus) one history entry is kept, so Back closes it (goBack) instead of leaving the app. LG webOS (Back = key
   * 461, handled in onKey) and the wallpaper never use history; Android TV routes Back through dispatchTvKey.
   */
  const HIST = { armed: !!(history.state && history.state.itvLayer), ignoreNext: false, timer: null, wait: null };
  const HIST_OFF = IS_TV || location.hostname === 'appassets.islamic.tv' || typeof window.dispatchTvKey === 'function' || (() => {
    try { return new URLSearchParams(location.search || '').get('wallpaper') === '1' || document.documentElement.dataset.mode === 'wallpaper'; } catch (e) { return true; }
  })();
  function backLayerOpen() {
    return !!(familyOpen() || topModal() || MJ.open || DF.open || ND.open || activeRoom !== 'home' || extLayerOpen());
  }
  /** v6.4 phone shell (phone-shell.js): its own sheets, tabs and Settings route also keep one Back entry. */
  function extLayerOpen() {
    for (let i = 0; i < EXT.layer.length; i++) {
      try { if (EXT.layer[i]()) return true; } catch (e) { /* a broken provider never traps Back */ }
    }
    return false;
  }
  /** The phone shell can take over a route (Settings, Qibla) with its own screen. False everywhere else. */
  function phoneRoute(name, arg) {
    try { return !!(window.PhoneShell && typeof window.PhoneShell.route === 'function' && window.PhoneShell.route(name, arg)); } catch (e) { return false; }
  }
  function syncHistory() {
    if (HIST_OFF || HIST.timer || !window.history || typeof history.pushState !== 'function') return;
    HIST.timer = setTimeout(() => {
      HIST.timer = null;
      if (HIST.ignoreNext) return; // our own Back is still on its way: its popstate continues from here
      const open = backLayerOpen();
      try {
        const base = location.pathname + location.search;
        const room = activeRoom === 'youtube' ? 'scholars' : activeRoom;
        const overlayLink = open && !ROOM_ENTER[location.hash.slice(1)] && !ROOM_ALIAS[location.hash.slice(1)];
        const hash = activeRoom !== 'home' ? '#' + room : (overlayLink || location.hash === '#home' ? location.hash : '');
        if (open && !HIST.armed) {
          // Back always lands on a clean Home URL, including after an initial deep link.
          if (location.hash) history.replaceState(history.state, '', base);
          history.pushState({ itvLayer: 1 }, '', base + hash);
          HIST.armed = true;
        } else if (!open && HIST.armed && history.state && history.state.itvLayer) {
          HIST.armed = false;
          // The browser goes back later, and on a busy computer much later. An entry added meanwhile would be the one
          // it removes, and the page just opened would close by itself, so nothing is added until it has arrived.
          HIST.ignoreNext = true;
          clearTimeout(HIST.wait);
          HIST.wait = setTimeout(() => { if (HIST.ignoreNext) { HIST.ignoreNext = false; syncHistory(); } }, 5000);
          history.back();
        } else if (location.hash !== hash) {
          history.replaceState(history.state, '', base + hash);
        }
      } catch (e) { /* sandboxed frame: Back keeps its default behaviour */ }
    }, 0);
  }
  if (!HIST_OFF) {
    window.addEventListener('popstate', () => {
      if (HIST.ignoreNext) { HIST.ignoreNext = false; clearTimeout(HIST.wait); syncHistory(); return; }
      if (!HIST.armed || location.hash) return;
      HIST.armed = false;
      if (backLayerOpen()) goBack();
      syncHistory();
    });
  }

  function updateSleepUi() {
    const sm = AE && typeof AE.getSleepMode === 'function' ? AE.getSleepMode() : null;
    const isEndOfSurah = !!(sm && sm.endOfSurah);
    const info = AE && typeof AE.getSleepTimer === 'function' ? AE.getSleepTimer() : { minutes: 0, remainingSec: 0 };
    const remSec = !isEndOfSurah && info && info.remainingSec > 0 ? info.remainingSec : 0;
    const remMin = remSec > 0 ? Math.max(1, Math.ceil(remSec / 60)) : 0;
    const hasSleep = isEndOfSurah || remMin > 0;
    const npSleep = $('#np-sleep');
    if (npSleep) {
      npSleep.hidden = !hasSleep;
      if (isEndOfSurah) npSleep.textContent = T('sleepEndSurahChip');
      else if (remMin > 0) npSleep.textContent = T('sleepInChip', { n: N(remMin) });
    }
    const ndChip = $('#nd-sleep-chip');
    if (ndChip) {
      ndChip.hidden = !hasSleep;
      if (isEndOfSurah) ndChip.textContent = T('sleepEndSurahChip');
      else if (remMin > 0) ndChip.textContent = T('sleepInChip', { n: N(remMin) });
    }
    const ndLbl = $('#nd-sleep-lbl');
    if (ndLbl) {
      ndLbl.textContent = isEndOfSurah ? T('endOfSurah') : (remMin > 0 ? T('sleepShort', { n: N(remMin) }) : T('sleepTimer'));
      const ndBtn = ndLbl.closest('button');
      if (ndBtn) ndBtn.classList.toggle('is-on', hasSleep);
    }
    const activeMin = (!isEndOfSurah && remMin > 0) ? (info.minutes || 0) : 0;
    $$('#set-sleep [data-act="set-sleep"], #set-sleep [data-action="set-sleep"]').forEach((b) => {
      b.classList.toggle('is-on', !isEndOfSurah && (parseInt(b.dataset.arg, 10) || 0) === activeMin);
    });
  }
  function setSleepTimer(arg) {
    const mins = Math.max(0, parseInt(arg, 10) || 0);
    if (AE && typeof AE.setSleepTimer === 'function') AE.setSleepTimer(mins);
    toast(mins > 0 ? T(capabilities().isRootedLg ? 'tstSleepIn' : 'sleepInChip', { n: N(mins) }) : T('tstSleepOff'));
    updateSleepUi();
  }
  function cycleNdSleep() {
    const st = audioState();
    const inSurah = !!(st && st.active && st.mode === 'surah');
    const steps = inSurah ? [0, 30, 60, 90, 'surah'] : [0, 30, 60, 90];
    const sm = AE && typeof AE.getSleepMode === 'function' ? AE.getSleepMode() : { mode: 'off', minutes: 0, remainingSec: 0, endOfSurah: false };
    const cur = sm.endOfSurah ? 'surah' : (sm.remainingSec > 0 ? (sm.minutes || 0) : 0);
    let next;
    const idx = steps.indexOf(cur);
    if (idx >= 0) {
      next = steps[(idx + 1) % steps.length];
    } else if (typeof cur === 'number') {
      next = steps.find((m) => typeof m === 'number' && m > cur);
      if (next == null) next = inSurah ? 'surah' : 0;
    } else {
      next = 0;
    }
    if (next === 'surah') {
      if (AE && AE.requestSleepEndOfSurah) AE.requestSleepEndOfSurah().then(ok => {
        toast(T(ok ? 'tstSleepEos' : 'retryNow'));
        updateSleepUi();
      });
      return;
    }
    // setSleepTimer already clears end-of-surah. A separate Off request could
    // reach the companion after the newly selected minute countdown.
    setSleepTimer(next);
  }
  function toggleAutoCont(el) {
    S.autoContinue = !S.autoContinue;
    saveSettings();
    if (AE && typeof AE.setAutoContinue === 'function') AE.setAutoContinue(S.autoContinue);
    const btn = el || $('#set-autocont') || $('[data-act="set-autocont"], [data-action="set-autocont"]');
    if (btn) {
      btn.classList.toggle('is-on', S.autoContinue);
      const sp = btn.querySelector('span');
      if (sp) sp.textContent = S.autoContinue ? T('autoContOn', null, 'مفعّل · تلاوة متواصلة') : T('autoContOff', null, 'متوقف · سورة واحدة');
    }
    toast(S.autoContinue ? T('tstAutoContOn') : T('tstAutoContOff'));
  }

  /* ══════════════════════════════════════════════════════════ now playing & transport */
  const NP_KICKER_KEYS = { radio: 'liveNow', surah: 'nowPlaying', mushaf: 'mushafRecitation', scholar: 'nav.scholars' };
  const ND_MODE_KEYS = { mushaf: 'modeMushaf', surah: 'modeSurah', radio: 'modeRadio', scholar: 'nav.scholars' };
  const ND_SKIP_KEYS = { mushaf: ['prevAyah', 'nextAyah'], surah: ['prevSurah', 'nextSurah'], radio: ['prevStation', 'nextStation'], scholar: ['prev', 'next'] };
  let lastSkipAt = 0;
  function transport(cmd) {
    if (cmd === 'prev' || cmd === 'next') {
      const now = Date.now();
      if (now - lastSkipAt < 300) return;
      lastSkipAt = now;
    }
    const st = audioState();
    const mode = st && st.active ? st.mode : null;
    if (cmd === 'play' || cmd === 'pause') {
      const playing = !!(st && (st.playing || st.loading));
      if (cmd === 'play' && playing) return;
      if (cmd === 'pause' && !playing) {
        // The engine may be holding a resume for after Adhan or a focus loss.
        // Forward the explicit intent without toggling a quiet player on.
        if (st) ae('togglePlay', 'pause');
        return;
      }
      if (mode === 'scholar' && window.ScholarLibraries) {
        window.ScholarLibraries[cmd === 'play' ? 'resumePlayer' : 'pausePlayer']();
        return;
      }
      if (mode) { ae('togglePlay', cmd); return; }
      cmd = 'toggle';
    }
    if (cmd === 'toggle') {
      if (mode === 'scholar' && window.ScholarLibraries && typeof window.ScholarLibraries.togglePlay === 'function') { window.ScholarLibraries.togglePlay(); return; }
      if (mode === 'mushaf' && ME) { me('togglePlay'); return; }
      if (mode) { ae('togglePlay'); return; }
      if (activeRoom === 'mushaf' && !ND.open && ME) { mPlay(); return; }
      return;
    }
    if (cmd === 'stop') {
      if (pendingPostAdhan && pendingPostAdhan.source === 'phone' && window.IslamicAndroid.stopNativeAdhan) {
        window.IslamicAndroid.stopNativeAdhan();
        finishInterruption({ type: 'adhan-cancelled' }, 'phone');
        return;
      }
      if (mode === 'scholar' && window.ScholarLibraries && typeof window.ScholarLibraries.stopPlayer === 'function') { window.ScholarLibraries.stopPlayer(); return; }
      if (!mode) ae('stop');
      if (mode === 'mushaf' && ME) { me('stop'); return; }
      if (mode) { ae('stop'); return; }
      if (activeRoom === 'mushaf' && ME) me('stop');
      return;
    }
    const delta = cmd === 'next' ? 1 : -1;
    if (mode === 'scholar' && window.ScholarLibraries && typeof window.ScholarLibraries.stepEpisode === 'function') {
      window.ScholarLibraries.stepEpisode(delta);
    } else if (mode === 'mushaf' && ME) {
      me(delta > 0 ? 'nextAyah' : 'prevAyah');
    } else if (mode === 'surah' && AE) {
      ae('stepSurah', delta);
    } else if (mode === 'radio' && AE) {
      ae('stepRadio', delta, DATA.radios);
    } else if (activeRoom === 'mushaf' && !ND.open && ME) {
      me(delta > 0 ? 'nextAyah' : 'prevAyah');
    }
  }
  function updateNdQuickLaunch() {
    ['cairo', 'makkah'].forEach((id) => {
      const btn = $('#nd-qs-' + id);
      if (btn) btn.hidden = hiddenRoom('audio') || !DATA.radios.some((r) => r.id === id);
    });
    $('#nd-qs-mushaf').hidden = hiddenRoom('mushaf');
    $('#nd-qs-sleep').hidden = hiddenRoom('adhkar');
    if (ND.open && !DF.open && !topModal() && Focus.cur && Focus.cur.matches('.nd-qs') && Focus.cur.hidden) {
      invalidateFocusCache();
      setFocus(defaultFocus());
    }
    const sub = $('#nd-qs-mushaf-sub');
    if (!sub) return;
    const ms = mushafState();
    const pg = (ms && ms.savedPage > 1) ? ms.savedPage
      : (ms && ms.rightPage > 1) ? ms.rightPage
      : (savedMushafPrefs && savedMushafPrefs.page > 1) ? savedMushafPrefs.page
      : 1;
    sub.textContent = T('pageWord') + ' ' + N(pg);
  }
  function renderNightDimPanel(st) {
    const active = !!(st && st.active);
    const ndActive = $('#nd-active');
    const ndIdle = $('#nd-idle');
    const wasActive = ndActive ? !ndActive.hidden : false;
    if (ndActive) ndActive.hidden = !active;
    if (ndIdle) ndIdle.hidden = active;
    if (active) {
      const modeChip = $('#nd-mode-chip');
      if (modeChip) {
        modeChip.textContent = T(ND_MODE_KEYS[st.mode] || 'nowPlaying');
        modeChip.classList.toggle('is-live', st.mode === 'radio');
      }
      const recEl = $('#nd-reciter');
      if (recEl) recEl.textContent = st.subtitle || '';
      const titleEl = $('#nd-np-title');
      if (titleEl) titleEl.textContent = st.title || T('holyQuran');
      const subEl = $('#nd-np-sub');
      if (subEl) {
        if (st.loading) {
          subEl.textContent = T('loadingTxt');
        } else if (st.error) {
          subEl.textContent = st.error;
        } else if (st.mode === 'mushaf') {
          const ms = mushafState();
          const ref = (ms && (ms.playingAyah || ms.activeAyah)) || null;
          if (ref && ref.text) {
            const h = ornate(ref.text);
            if (subEl.innerHTML !== h) subEl.innerHTML = h;
          }
          else subEl.textContent = st.playing ? '' : T('pausedTxt');
        } else if (st.mode === 'surah') {
          const autoCont = AE && typeof AE.getAutoContinue === 'function' ? AE.getAutoContinue() : S.autoContinue;
          if (autoCont && st.surahNum) {
            const nextNum = st.surahNum < 114 ? st.surahNum + 1 : 1;
            const nextName = surahName(nextNum);
            subEl.textContent = nextName ? T('ndNextSurah', { name: nextName }) : '';
          } else {
            subEl.textContent = st.playing ? '' : T('pausedTxt');
          }
        } else {
          subEl.textContent = st.playing ? '' : T('pausedTxt');
        }
      }
      setIcon($('#nd-play-ic'), st.playing ? 'pause' : 'play');
      const labels = (ND_SKIP_KEYS[st.mode] || ['prev', 'next']).map((k) => T(k));
      const prevLbl = $('#nd-prev-lbl');
      const nextLbl = $('#nd-next-lbl');
      if (prevLbl) prevLbl.textContent = labels[0];
      if (nextLbl) nextLbl.textContent = labels[1];
    } else {
      updateNdQuickLaunch();
    }
    if (wasActive !== active) invalidateFocusCache();
    if (ND.open && !DF.open && !topModal() && (wasActive !== active || !isUsable(Focus.cur))) {
      setFocus(ndFocus(st, $('#night-dim-overlay')));
    }
  }
  function syncGlobalNowPlaying(st) {
    const gnp = $('#global-np');
    if (!gnp) return;
    const active = !!(st && st.active);
    const show = active && activeRoom !== 'home' && !(activeRoom === 'mushaf' && st.mode === 'mushaf');
    const wasHidden = gnp.hidden;
    gnp.hidden = !show;
    if (stage) stage.classList.toggle('has-gnp', show);
    if (show) {
      const playing = !!st.playing && !st.loading;
      gnp.classList.toggle('is-playing', playing);
      $('#gnp-toggle').setAttribute('aria-label', T('playPause'));
      const t = $('#gnp-title'), sub = $('#gnp-sub'), icEl = $('#gnp-toggle-ic');
      if (t) t.textContent = st.title || T('holyQuran');
      if (sub) sub.textContent = st.loading ? T('loadingTxt') : (st.error || st.subtitle || '');
      if (icEl) setIcon(icEl, st.playing ? 'pause' : 'play');
    }
    if (wasHidden !== gnp.hidden) {
      invalidateFocusCache();
      if (!show && gnp.contains(Focus.cur)) {
        const mem = Focus.roomMem[activeRoom];
        setFocus(isUsable(mem) && inLayer(mem) ? mem : defaultFocus());
      }
    }
  }
  function mediaOptions(options) {
    return Object.assign({ originRoom: 'audio', nativeMedia: !!(AE && AE.canDelegateNativeMedia && AE.canDelegateNativeMedia()) }, options);
  }
  /** The room that holds what is playing. */
  function npRoom(st) {
    const room = st.mode === 'mushaf' ? 'mushaf' : st.originRoom;
    if (room === 'scholars' || room === 'youtube' || room === 'mushaf') return room;
    return st.mode === 'radio' ? 'channels' : 'audio';
  }
  /** The "open" button carries the name of the section it goes to. */
  const npTab = (st) => T(SEC.labelOf(SEC.of(ROOM_ALIAS[npRoom(st)] || npRoom(st))));
  function startRadio(r, options) {
    ae('playRadio', r, mediaOptions(options || { queue: DATA.radios, originRoom: r.originRoom || 'audio' }));
    toast(() => T('tstRadio', { name: radioText(r, 'name') }));
  }
  function isRadioActive(r, st) {
    return !!(st && st.active && st.mode === 'radio' && r && (st.radioId ? st.radioId === r.id : st.id === r.id || st.title === r.name));
  }
  function isSelectedSurahActive(st) {
    if (!st || !st.active || st.mode !== 'surah') return false;
    if (+st.surahNum !== +AU.surah) return false;
    const rc = reciterById(AU.reciterId);
    return !rc || !st.subtitle || st.subtitle === reciterName(rc);
  }
  function syncSurahPlayBtn(st) {
    const b = $('#pl-go');
    if (!b) return;
    const on = isSelectedSurahActive(st || audioState());
    b.classList.toggle('is-stop', on);
    const icEl = b.querySelector('i[data-icon]');
    const sp = b.querySelector('span');
    if (icEl) setIcon(icEl, on ? 'stop' : 'play');
    if (sp) sp.textContent = on ? T('stop', null, S.lang === 'ar' ? 'إيقاف' : 'Stop') : T('playLabel', null, S.lang === 'ar' ? 'تشغيل' : 'Play');
  }
  let lastNpReportSig = null;
  function syncListeningControls(st) {
    const last = AE && AE.getLastListening && AE.getLastListening();
    const resume = $('#audio-resume'), retry = $('#audio-retry');
    const failed = !!(st && st.mode === 'radio' && (st.error || st.retryAt || st.retryCount));
    if (resume.hidden === !!last || retry.hidden === failed) invalidateFocusCache();
    // "Continue" sits with what it continues: a station in Live, a recitation in Quran.
    const host = last && last.source === 'radio' ? $('#live-radio') : $('#audio-listen');
    if (resume.parentNode !== host) {
      host.insertBefore(resume, host.id === 'live-radio' ? retry : host.firstChild);
      invalidateFocusCache();
    }
    resume.hidden = !last;
    if (last) $('span', resume).textContent = T('resumeListening') + ' · ' + (last.title || T('holyQuran'));
    retry.hidden = !failed;
    if (failed) $('span', retry).textContent = T('playFailed') + ' · ' + T('retryNow');
    const stop = $('#mb-stop'), again = $('#mb-retry');
    const playing = !!(st && st.mode === 'mushaf' && st.active);
    const stalled = playing && !!(st.retryAt || st.error || (M.st && M.st.playbackError));
    if (stop.hidden === playing || again.hidden === stalled) invalidateFocusCache();
    stop.hidden = !playing;
    again.hidden = !stalled;
    if (Focus.cur && Focus.cur.hidden && [stop, again, retry, resume].indexOf(Focus.cur) >= 0) setFocus(defaultFocus());
  }
  function renderNowPlaying(st) {
    syncListeningControls(st);
    const active = !!(st && st.active);
    const np = $('#home-np'), ql = $('#quick-launch'), home = $('#room-home'), strip = $('#home-strip');
    const wasActive = home ? home.classList.contains('has-np') : !np.hidden;
    const wasNpHidden = np ? np.hidden : true;
    const hadFocus = Focus.cur && np.contains(Focus.cur);
    np.hidden = !active;
    if (ql) ql.hidden = false;
    if (home) home.classList.toggle('has-np', active);
    if (strip) strip.classList.toggle('has-np', active);
    if (active) {
      const playing = !!st.playing && !st.loading;
      np.classList.toggle('is-playing', playing);
      $('#np-kicker').textContent = st.loading ? T('loadingTxt') : st.error ? T('playFailed') : st.playing ? T(NP_KICKER_KEYS[st.mode] || 'nowPlaying') : T('pausedTxt');
      $('#np-title').textContent = st.title || T('holyQuran');
      $('#np-sub').textContent = st.error || st.subtitle || '';
      setIcon($('#np-toggle-ic'), st.playing ? 'pause' : 'play');
      const mushaf = st.mode === 'mushaf';
      setIcon($('#np-open-ic'), mushaf ? 'mushaf' : 'headphones');
      $('#np-open-label').textContent = npTab(st);
    }
    if (wasActive !== active || (np && wasNpHidden !== np.hidden)) {
      invalidateFocusCache();
      if (activeRoom === 'home') requestAnimationFrame(() => fitCard());
    }
    const npSig = active ? ['on', !!st.playing, st.mode || '', st.title || '', !!st.sleepEndOfSurah, !!st.error].join('|') : 'off';
    if (npSig !== lastNpReportSig) {
      const first = lastNpReportSig === null;
      lastNpReportSig = npSig;
      if (!first) reportRemoteSoon();
    }
    if (hadFocus && activeRoom === 'home' && !ND.open && !topModal() && !isUsable(Focus.cur)) setFocus(defaultFocus());
    renderNightDimPanel(st);
    updateSleepUi();
    markCurrentRadio(st);
    syncSurahPlayBtn(st);
    syncGlobalNowPlaying(st);
    const preview = previewingAdhan(st);
    const test = $('#settings-body [data-action="testAdhan"]');
    if (test) {
      setIcon($('i', test), preview ? 'stop' : 'play');
      $('span', test).textContent = T(preview ? 'stop' : 'testAdhan');
    }
    const eid = !!(st && st.active && st.mode === 'eid');
    const pill = $('#eid-btn');
    if (pill) pill.classList.toggle('is-playing', eid && st.playing && !st.loading);
    const takbeerat = $('#settings-body [data-action="playEidTakbeerat"]');
    if (takbeerat) {
      setIcon($('i', takbeerat), eid ? 'stop' : 'sparkles');
      $('span', takbeerat).textContent = T(eid ? 'stop' : 'eidTakbeerat');
    }
    // The engine publishes idle just before dispatching itv:adhan-ended.
    if (pendingPostAdhan && pendingPostAdhan.source === 'local' && !pendingPostAdhan.timer && (!st || !st.active || st.mode !== 'adhan')) {
      const pending = pendingPostAdhan;
      setTimeout(() => { if (pendingPostAdhan === pending) cancelPendingPostAdhan(); }, 0);
    }
    if (st && st.error && (preview || eid || st.mode === 'adhan')) {
      toast(T('playFailed'));
      if (st.mode === 'adhan' && pendingPostAdhan) {
        const id = pendingPostAdhan.id;
        ae('stopAllPlayback', { keepSuspended: true });
        showPostAdhanDua(id);
      } else ae('stop');
      return;
    }
    try { window.dispatchEvent(new CustomEvent('itv:audio-state', { detail: st || {} })); } catch (_) {}
  }
  function npToggle() { transport('toggle'); }
  function npStop() { transport('stop'); }
  let savedMushafPrefs = null;
  function refreshQuickLaunch() {
    const ms = mushafState();
    const pg = (ms && ms.rightPage > 1) ? ms.rightPage
      : (ms && ms.savedPage > 1) ? ms.savedPage
      : (savedMushafPrefs && savedMushafPrefs.page > 1 ? savedMushafPrefs.page : 1);
    const lbl = (ms && ms.surahLabel) || (savedMushafPrefs && savedMushafPrefs.surahLabel) || '';
    const isPhoneSingle = !!(window.IslamicAndroid || window.__PHONE_TEXT_MUSHAF__ || typeof window.renderPhonePage === 'function' || document.documentElement.classList.contains('is-mobile-portrait'));
    const qlMushaf = $('#ql-mushaf-sub');
    if (qlMushaf) {
      qlMushaf.textContent = pg > 1
        ? (T('continueFromPage', { n: N(pg) }, 'متابعة من صفحة ' + N(pg)) + (lbl ? ' · ' + lbl : ''))
        : (isPhoneSingle
            ? TT('mushafSubPhone', S.lang === 'ar' ? 'تلاوة وتفسير وتحفيظ بتزامن صوتي' : 'Read with synced audio & tafsir')
            : TT('mushafSub', 'صفحتان مفتوحتان بتزامن صوتي'));
    }
    updateNdQuickLaunch();
  }

  /* ══════════════════════════════════════════════════════════ mushaf room */
  const M = {
    inited: false, st: null, cursor: -1, cursorPending: null, cursorPendingTarget: null,
    tafsirOpen: false, tafsirKey: '', tafsirTab: 'ar', tafsirCache: new Map(), tafsirTimer: null,
    zenTimer: null,
    lastSpread: 0, hintMode: null,
    activePolys: [], cursorPolys: [],
    polyBySA: new Map(), polyByVid: new Map(), lastPaintSig: '',
    vsRight: false, vsLeft: false, vsList: []
  };

  function clearMushafZen() {
    clearTimeout(M.zenTimer);
    M.zenTimer = null;
    const rm = $('#room-mushaf');
    if (rm) rm.classList.remove('m-zen');
  }
  function wakeMushafZen() {
    const rm = $('#room-mushaf');
    if (rm) rm.classList.remove('m-zen');
    clearTimeout(M.zenTimer);
    M.zenTimer = null;
    if (activeRoom !== 'mushaf') return;
    M.zenTimer = setTimeout(() => {
      M.zenTimer = null;
      if (activeRoom === 'mushaf' && !M.tafsirOpen && M.cursor < 0 && !topModal() && !ND.open && !DF.open) {
        const r = $('#room-mushaf');
        if (r) r.classList.add('m-zen');
      }
    }, 6000);
  }

  function enterMushaf() {
    if (!ME) { toast(T('tstMushafNA')); renderMushaf(null); return; }
    if (!M.inited) {
      M.inited = true;
      Promise.resolve(call(ME, 'محرك المصحف', 'init')).then(() => {
        if (S.mushafReciter && ME.setReciter) me('setReciter', S.mushafReciter);
        renderMushaf(mushafState());
      }).catch((e) => { console.warn(e); toast(T('tstMushafLoadFail')); });
    }
    renderMushaf(mushafState());
    wakeMushafZen();
  }

  function polygonsOf(v) {
    const pairs = (nums) => { const out = []; for (let i = 0; i + 1 < nums.length; i += 2) out.push(nums[i] + ',' + nums[i + 1]); return out.join(' '); };
    const ptStr = (p) => (Array.isArray(p) ? p.join(',') : (p && p.x != null ? p.x + ',' + p.y : ''));
    let src = v.polygons || v.points || v.coords || [];
    if (typeof src === 'string') return src.split(/\s*[|;]\s*/).filter(Boolean);
    if (!Array.isArray(src) || !src.length) return [];
    if (typeof src[0] === 'number') return [pairs(src)];
    if ((Array.isArray(src[0]) && src[0].length === 2 && typeof src[0][0] === 'number') || (src[0] && src[0].x != null)) return [src.map(ptStr).join(' ')];
    return src.map((p) => {
      if (typeof p === 'string') return p;
      if (Array.isArray(p)) return typeof p[0] === 'number' ? pairs(p) : p.map(ptStr).join(' ');
      return (p && (p.points || p.d)) || '';
    }).filter(Boolean);
  }

  function rebuildPolyIndex() {
    M.polyBySA.clear();
    M.polyByVid.clear();
    M.lastPaintSig = '';
    const pages = [$('#page-right'), $('#page-left')];
    for (let p = 0; p < pages.length; p++) {
      const pg = pages[p];
      if (!pg) continue;
      if (pg._bySA) {
        pg._bySA.forEach((arr, k) => {
          const ex = M.polyBySA.get(k);
          M.polyBySA.set(k, ex ? ex.concat(arr) : arr.slice());
        });
      }
      if (pg._byVid) {
        pg._byVid.forEach((arr, k) => {
          const ex = M.polyByVid.get(k);
          M.polyByVid.set(k, ex ? ex.concat(arr) : arr.slice());
        });
      }
    }
  }

  function renderPage(pageEl, num, data) {
    if (!pageEl) return;
    const img = $('img', pageEl), svg = $('svg', pageEl);
    pageEl.classList.toggle('is-loading', !!(num && !data));
    const key = (num || 0) + '|' + (data ? (data.imageUrl || '') + '|' + ((data.verses || []).length) : 'x');
    if (pageEl.dataset.key === key) return;
    pageEl.dataset.key = key;
    $('.page-no', pageEl).textContent = num ? N(num) : '';
    if (!data) {
      svg.innerHTML = '';
      img.classList.remove('is-ready');
      if (!num) img.removeAttribute('src');
      M.activePolys = [];
      M.cursorPolys = [];
      pageEl._bySA = null;
      pageEl._byVid = null;
      rebuildPolyIndex();
      return;
    }
    const vb = data.viewBox || { w: 1447, h: 2297 };
    svg.setAttribute('viewBox', '0 0 ' + (vb.w || 1447) + ' ' + (vb.h || 2297));
    const isTextMushaf = !!(window.__PHONE_TEXT_MUSHAF__ || typeof window.renderPhonePage === 'function');
    const src = isTextMushaf ? '' : (data.imageUrl || data.fallbackImageUrl);
    if (src && img.getAttribute('src') !== src) {
      img.decoding = 'async';
      img.classList.remove('is-ready');
      img.dataset.fb = '';
      const gen = (img._gen = (img._gen || 0) + 1);
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().catch(() => {}).then(() => { if (img._gen === gen) img.classList.add('is-ready'); });
        } else if (img._gen === gen) {
          img.classList.add('is-ready');
        }
      };
      img.onerror = () => {
        if (data.fallbackImageUrl && !img.dataset.fb && src !== data.fallbackImageUrl) { img.dataset.fb = '1'; img.src = data.fallbackImageUrl; }
      };
      img.src = src;
    } else if (src && img.getAttribute('src') === src && img.complete && img.naturalWidth > 0) {
      img.classList.add('is-ready');
    }
    M.activePolys = [];
    M.cursorPolys = [];
    svg.innerHTML = (data.verses || []).map((v) => polygonsOf(v).map((pts) =>
      '<polygon class="ayah-poly" points="' + esc(pts) + '" data-vid="' + esc(v.verseId) + '" data-s="' + (v.surah | 0) + '" data-a="' + (v.ayah | 0) + '" data-page="' + num + '"/>').join('')).join('');
    const bySA = new Map(), byVid = new Map();
    const ch = svg.children;
    for (let i = 0; i < ch.length; i++) {
      const el = ch[i];
      const sk = el.dataset.s + ':' + el.dataset.a;
      let arr = bySA.get(sk);
      if (!arr) { arr = []; bySA.set(sk, arr); }
      arr.push(el);
      const vk = el.dataset.vid;
      if (vk) {
        let varr = byVid.get(vk);
        if (!varr) { varr = []; byVid.set(vk, varr); }
        varr.push(el);
      }
    }
    pageEl._bySA = bySA;
    pageEl._byVid = byVid;
    rebuildPolyIndex();
    if (ME && typeof ME.notifyPageReady === 'function') ME.notifyPageReady();
  }

  function spreadVerses() {
    const st = M.st;
    if (!st) return [];
    if (M.vsRight === st.rightData && M.vsLeft === st.leftData) return M.vsList;
    M.vsRight = st.rightData;
    M.vsLeft = st.leftData;
    const tag = (arr, page) => (arr || []).map((v) => Object.assign({ page: page }, v));
    M.vsList = tag(st.rightData && st.rightData.verses, st.rightPage).concat(tag(st.leftData && st.leftData.verses, st.leftPage));
    return M.vsList;
  }
  const cursorVerse = () => (M.cursor >= 0 ? spreadVerses()[M.cursor] || null : null);

  function paintAyahs() {
    const st = M.st;
    const pa = st && st.playingAyah;
    const paOnSpread = !!(pa && (pa.page === st.rightPage || (st.leftPage != null && pa.page === st.leftPage)));
    const act = (pa && paOnSpread) ? pa : (st && st.activeAyah);
    const actKey = act
      ? (act.surah && act.ayah ? ('sa:' + (+act.surah) + ':' + (+act.ayah)) : (act.verseId != null ? ('vid:' + act.verseId) : ''))
      : '';
    const cur = cursorVerse();
    const curKey = cur ? ((+cur.surah) + ':' + (+cur.ayah)) : '';
    const sig = actKey + '|' + curKey;
    if (sig === M.lastPaintSig) return;
    M.lastPaintSig = sig;
    for (let i = 0; i < M.activePolys.length; i++) M.activePolys[i].classList.remove('is-active');
    for (let i = 0; i < M.cursorPolys.length; i++) M.cursorPolys[i].classList.remove('is-cursor');
    M.activePolys = [];
    M.cursorPolys = [];
    if (act) {
      const list = (act.surah && act.ayah)
        ? M.polyBySA.get((+act.surah) + ':' + (+act.ayah))
        : (act.verseId != null ? M.polyByVid.get(String(act.verseId)) : null);
      if (list) {
        for (let i = 0; i < list.length; i++) { list[i].classList.add('is-active'); M.activePolys.push(list[i]); }
        if (st && st.playing && M.activePolys[0] && M.activePolys[0].closest && M.activePolys[0].closest('.phone-verses')) {
          try { M.activePolys[0].scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
        }
      }
    }
    if (cur) {
      const list = M.polyBySA.get(curKey);
      if (list) {
        for (let i = 0; i < list.length; i++) { list[i].classList.add('is-cursor'); M.cursorPolys.push(list[i]); }
      }
    }
  }

  function updateBar() {
    const st = M.st;
    const a = cursorVerse() || (st && st.playing && st.playingAyah) || (st && st.activeAyah) || null;
    const badgeEl = $('#mb-badge');
    const textEl = $('#mb-text');
    if (a) {
      if (badgeEl) badgeEl.textContent = (surahName(a.surah) || a.surahName) + ' : ' + N(a.ayah);
      if (textEl) textEl.textContent = a.text || '';
    } else {
      if (badgeEl) badgeEl.textContent = st && st.rightPage ? T('mushafPageN', { n: N(st.rightPage) }, 'صفحة ' + N(st.rightPage)) : '—';
      if (textEl) textEl.textContent = T('mbHint', null, 'اختر آية أو اضغط تشغيل لبدء التلاوة');
    }
    const barEl = $('.m-bar') || $('.m-rail');
    if (barEl) barEl.classList.toggle('is-loading', !!(st && st.loading));
    setIcon($('#mb-play-ic'), st && st.playing ? 'pause' : 'play');
  }

  const MUSHAF_THEME_LABELS = { day: 'نهاري', lamp: 'دافئ', night: 'ليلي' };
  function renderMushaf(st) {
    M.st = st;
    if (!st) { updateBar(); return; }
    if (st.rightPage && !st.loading && st.rightData) {
      trackKhatmahPage((st.activeAyah && st.activeAyah.page) || st.rightPage);
      const settledKey = st.rightPage + ':' + (st.leftPage || 0);
      if (settledKey !== M.reportedSpread) { M.reportedSpread = settledKey; reportRemoteSoon(); }
    }
    const rm = $('#room-mushaf');
    const preference = st.themePreference || st.theme || 'auto';
    const theme = preference === 'auto' ? ME.resolveAutoTheme(Date.now(), clock ? daySchedule(Date.now()).T0 : null) : preference;
    rm.classList.toggle('m-lamp', theme === 'lamp');
    rm.classList.toggle('m-night', theme === 'night');
    const book = bookEl();
    if (book) book.classList.toggle('is-playing', !!st.playing);
    const nightBtn = $('#m-night-btn');
    if (nightBtn) {
      nightBtn.classList.toggle('is-on', theme !== 'day');
      const sp = nightBtn.querySelector('span');
      if (sp) sp.textContent = T('mTheme.' + preference, null, MUSHAF_THEME_LABELS[theme] || 'نهاري');
    }
    const retBtn = $('#m-return-recite');
    if (retBtn) {
      const pa = st.playingAyah;
      const away = !!(pa && st.playing && pa.page && pa.page !== st.rightPage && (!st.leftPage || pa.page !== st.leftPage));
      const nextHidden = !away;
      if (retBtn.hidden !== nextHidden) {
        retBtn.hidden = nextHidden;
        invalidateFocusCache();
      }
      if (away) {
        const lbl = retBtn.querySelector('span');
        const txt = T('returnReciteP', { n: N(pa.page) }, 'العودة للتلاوة · ص ' + N(pa.page));
        if (lbl) lbl.textContent = txt;
        else retBtn.textContent = txt;
      }
    }
    const first = spreadVerses()[0];
    let label = st.surahLabel || (st.activeAyah && st.activeAyah.surahName) || (first && (first.surahName || surahName(first.surah))) || '';
    const labelNum = (st.activeAyah && st.activeAyah.surah) || (first && first.surah);
    if (!isRtlLang() && labelNum && surahName(labelNum)) label = surahName(labelNum); // transliterated in LTR languages (fable-008)
    const elSurah = $('#m-surah');
    if (elSurah) elSurah.textContent = label ? (/^سورة/.test(label) ? label : T('lq.surah', { name: label }, 'سورة ' + label)) : T('nav.quran');
    const elJuz = $('#m-juz');
    if (elJuz) elJuz.textContent = st.juzNumber ? T('mushafJuzN', { n: S.lang === 'ar' ? (JUZ_ORD[st.juzNumber - 1] || N(st.juzNumber)) : N(st.juzNumber) }, 'الجزء ' + (JUZ_ORD[st.juzNumber - 1] || N(st.juzNumber))) : T('nav.quran');
    const elPages = $('#m-pages');
    if (elPages) {
      elPages.textContent = st.leftPage
        ? T('mushafPages', { a: N(st.rightPage || 1), b: N(st.leftPage || 2) }, 'صفحة ' + N(st.rightPage || 1) + ' - ' + N(st.leftPage || 2))
        : T('mushafPageN', { n: N(st.rightPage || 1) }, 'صفحة ' + N(st.rightPage || 1));
    }
    const rc = reciterById(st.reciterId);
    const elRecTop = $('#m-reciter-val');
    if (elRecTop) elRecTop.textContent = rc ? reciterName(rc) : '—';
    const elRecBar = $('#mb-reciter');
    if (elRecBar) elRecBar.textContent = rc ? reciterName(rc) : '—';
    const elRepVal = $('#m-repeat-val');
    if (elRepVal) elRepVal.textContent = T('repeat.' + (REPEAT_LABELS[st.repeatMode] ? st.repeatMode : 'off'), null, REPEAT_LABELS[st.repeatMode] || 'إيقاف');
    const elRepBtn = $('#m-repeat-btn');
    if (elRepBtn) elRepBtn.classList.toggle('is-on', !!st.repeatMode && st.repeatMode !== 'off');

    let turned = null;
    if (M.lastSpread && st.rightPage && st.rightPage !== M.lastSpread) turned = st.rightPage > M.lastSpread ? 'next' : 'prev';
    if (st.rightPage) M.lastSpread = st.rightPage;
    renderPage($('#page-right'), st.rightPage, st.rightData);
    renderPage($('#page-left'), st.leftPage || null, st.leftPage ? st.leftData : null);
    if (turned && book) {
      const dx = turned === 'next' ? -18 : 18;
      $$('.page', book).forEach((pg) => {
        if (pg.animate) pg.animate([{ opacity: 0.45, transform: 'translateX(' + dx + 'px)' }, { opacity: 1, transform: 'none' }], { duration: 140, easing: 'cubic-bezier(.22,.8,.24,1)' });
      });
      if (M.cursor >= 0 && !M.cursorPending) { M.cursorPending = 'first'; M.cursorPendingTarget = st.rightPage; }
    }
    if (M.cursorPending && !st.loading) {
      const targetReady = !!(st.rightData && st.rightData.page === st.rightPage &&
        (!st.leftPage || (st.leftData && st.leftData.page === st.leftPage)));
      if (st.error) {
        M.cursorPending = null;
        M.cursorPendingTarget = null;
      } else if (targetReady && (!M.cursorPendingTarget || st.rightPage === M.cursorPendingTarget)) {
        const vs = spreadVerses();
        if (vs.length) {
          M.cursor = M.cursorPending === 'last' ? vs.length - 1 : 0;
          M.cursorPending = null;
          M.cursorPendingTarget = null;
        }
      } else if (st.pendingTarget == null && M.cursorPendingTarget && st.rightPage !== M.cursorPendingTarget) {
        M.cursorPending = null;
        M.cursorPendingTarget = null;
      }
    }
    if (M.cursor >= 0) M.cursor = Math.min(M.cursor, Math.max(0, spreadVerses().length - 1));
    paintAyahs();
    updateBar();
    if (M.tafsirOpen) queueTafsir();
  }

  function enterCursor() {
    const vs = spreadVerses();
    if (!vs.length) { toast(T('tstPageNotLoaded')); return; }
    let idx = 0;
    const act = M.st && M.st.activeAyah;
    if (act) { const k = vs.findIndex((v) => +v.surah === +act.surah && +v.ayah === +act.ayah); if (k >= 0) idx = k; }
    M.cursor = idx;
    const book = bookEl();
    if (book) book.classList.add('is-selecting');
    clearMushafZen();
    paintAyahs(); updateBar(); updateHint();
    if (M.tafsirOpen) queueTafsir();
  }
  function exitCursor() {
    if (M.cursor < 0 && !M.cursorPending) return;
    M.cursor = -1;
    M.cursorPending = null;
    M.cursorPendingTarget = null;
    const book = bookEl();
    if (book) book.classList.remove('is-selecting');
    paintAyahs(); updateBar(); updateHint();
    if (activeRoom === 'mushaf') wakeMushafZen();
  }
  function moveCursor(delta) {
    const vs = spreadVerses(), st = M.st;
    const i = M.cursor + delta;
    const single = !!(st && !st.leftPage);
    const stepSize = single ? 1 : 2;
    const maxRight = single ? 604 : 603;
    if (i < 0) {
      if (st && st.rightPage > 1) {
        const baseRight = st.pendingTarget != null ? st.pendingTarget : st.rightPage;
        M.cursorPending = 'last';
        M.cursorPendingTarget = Math.max(1, baseRight - stepSize);
        me('prevSpread');
      }
      return;
    }
    if (i >= vs.length) {
      if (st && (single ? st.rightPage < 604 : st.leftPage < 604)) {
        const baseRight = st.pendingTarget != null ? st.pendingTarget : st.rightPage;
        M.cursorPending = 'first';
        M.cursorPendingTarget = Math.min(maxRight, baseRight + stepSize);
        me('nextSpread');
      }
      return;
    }
    M.cursor = i;
    paintAyahs(); updateBar();
    if (M.tafsirOpen) queueTafsir();
  }
  function playCursor() {
    const v = cursorVerse();
    exitCursor();
    if (v) me('playFromAyah', +v.surah, +v.ayah, v.page);
  }

  function updateHint() {
    const h = $('#book-hint');
    if (!h) return;
    const on = activeRoom === 'mushaf' && Focus.cur === bookEl();
    h.classList.toggle('is-on', on);
    const mode = M.cursor >= 0;
    if (M.hintMode === mode) return;
    M.hintMode = mode;
    const rows = mode
      ? [['▲ ▼', T('hintSelPrevNext', null, 'الآية السابقة / التالية')], ['OK', T('hintSelPlay', null, 'التلاوة من هذه الآية')], [T('back', null, 'رجوع'), T('hintSelEnd', null, 'إنهاء الاختيار')]]
      : [['OK', T('hintPlayPause', null, 'تشغيل / إيقاف مؤقت')], ['◀ ▶', T('hintTurnPages', null, 'تقليب الصفحات')], ['▲', T('hintTools', null, 'شريط التلاوة')], ['▼', T('hintDock', null, 'الأقسام')]];
    h.innerHTML = rows.map((r) => '<div><b>' + esc(r[0]) + '</b><span>' + esc(r[1]) + '</span></div>').join('');
  }

  function setTafsirExpanded(expanded) {
    const verse = $('#tf-ayah'), button = $('#tf-tools [data-action="tfExpand"]');
    verse.classList.toggle('is-expanded', expanded);
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = T(expanded ? 'back' : 'mushaf.more');
  }
  function toggleTafsir(force) {
    invalidateFocusCache();
    M.tafsirOpen = force == null ? !M.tafsirOpen : !!force;
    if (ME && typeof ME.setTafsirOpen === 'function') ME.setTafsirOpen(M.tafsirOpen);
    const panel = $('#tafsir-panel');
    if (panel) panel.classList.toggle('is-closed', !M.tafsirOpen);
    const mStage = $('#m-stage');
    if (mStage) mStage.classList.toggle('tafsir-open', M.tafsirOpen);
    const tfBtn = $('#m-tafsir-btn');
    if (tfBtn) tfBtn.classList.toggle('is-on', M.tafsirOpen);
    const mbTfBtn = $('#mb-tafsir');
    if (mbTfBtn) mbTfBtn.classList.toggle('is-on', M.tafsirOpen);
    if (M.tafsirOpen) { clearMushafZen(); M.tafsirKey = ''; queueTafsir(0); }
    else {
      setTafsirExpanded(false);
      if (Focus.cur && panel && panel.contains(Focus.cur)) setFocus(bookEl());
      if (activeRoom === 'mushaf') wakeMushafZen();
    }
  }
  function tafsirKeyNow() {
    const v = cursorVerse() || (M.st && M.st.activeAyah) || spreadVerses()[0];
    if (!v) return '';
    const tr = (S.lang && S.lang !== 'ar') ? S.lang : 'en';
    return v.surah + ':' + v.ayah + ':' + (M.tafsirTab === 'tr' ? ('tr-' + tr) : 'ar');
  }
  function hasBridgeTafsirCached(v, wantTr, trLang) {
    const b = window.TvBridge;
    if (!v || !b) return false;
    if (wantTr) return typeof b.hasCachedTranslation === 'function' && b.hasCachedTranslation(+v.surah, +v.ayah, trLang);
    return typeof b.hasCachedTafsir === 'function' && b.hasCachedTafsir(+v.surah, +v.ayah);
  }
  function queueTafsir(delay) {
    clearTimeout(M.tafsirTimer);
    if (delay == null) {
      const v = cursorVerse() || (M.st && M.st.activeAyah) || spreadVerses()[0];
      const wantTr = M.tafsirTab === 'tr';
      const trLang = (S.lang && S.lang !== 'ar') ? S.lang : 'en';
      if ((M.tafsirCache instanceof Map && M.tafsirCache.has(tafsirKeyNow())) || hasBridgeTafsirCached(v, wantTr, trLang)) {
        syncTafsir();
        return;
      }
    }
    M.tafsirTimer = setTimeout(syncTafsir, delay == null ? 260 : delay);
  }
  function setTafsirTab(tab) {
    M.tafsirTab = tab === 'tr' ? 'tr' : 'ar';
    const bAr = $('#tf-tab-ar'), bTr = $('#tf-tab-tr');
    if (bAr) bAr.classList.toggle('is-on', M.tafsirTab === 'ar');
    if (bTr) bTr.classList.toggle('is-on', M.tafsirTab === 'tr');
    M.tafsirKey = '';
    if (M.tafsirOpen) syncTafsir();
  }
  function tafsirEdition() {
    return M.tafsirTab === 'ar' ? 'tafsir' : S.lang === 'ar' ? 'en' : S.lang;
  }
  function updateTafsirPack() {
    const btn = $('#tf-pack');
    let status;
    try { status = ME.getOfflineTafsirStatus(tafsirEdition()); } catch (_) {}
    btn.hidden = !status;
    if (!status) return;
    btn.textContent = (status.complete ? '✓ ' + T('tafsir') : T(status.downloading ? 'offlineDownloading' : 'offlineDownload')) +
      ' · ' + N(status.completed) + '/' + N(status.total);
    btn.setAttribute('aria-busy', String(status.downloading));
    invalidateFocusCache();
  }
  async function manageTafsirPack() {
    const edition = tafsirEdition();
    const errorKey = edition === 'tafsir' ? 'tafsirPackError' : 'translationError';
    try {
      const status = ME.getOfflineTafsirStatus(edition);
      if (status.downloading) return;
      if (status.complete) {
        openPicker({ title: T('removePack'), cols: 2, items: [{ label: T('pinCancel'), selected: true }, { label: T('removePack'), remove: true }],
          onPick: item => {
            if (item.remove) ME.clearOfflineTafsirPack(edition).then(updateTafsirPack).catch(() => toast(T(errorKey)));
          } });
        return;
      }
      const task = ME.downloadOfflineTafsirPack(edition, updateTafsirPack);
      updateTafsirPack();
      const result = await task;
      if (!result.complete) toast(T(errorKey));
      else { toast(T('tstDlDone')); if (M.tafsirOpen) ACTIONS.tfRetry(); }
    } catch (_) { toast(T(errorKey)); }
    updateTafsirPack();
  }
  function setTafsirSource(name) {
    const source = $('#tf-source');
    source.textContent = name || '';
    source.parentElement.hidden = !name;
  }
  function syncTafsir() {
    const v = cursorVerse() || (M.st && M.st.activeAyah) || spreadVerses()[0] || null;
    const box = $('#tf-text');
    const titleEl = $('#tf-title');
    const wantTr = M.tafsirTab === 'tr';
    const verse = $('#tf-ayah'), expand = $('#tf-tools [data-action="tfExpand"]'), retry = $('#tf-retry');
    if (titleEl) titleEl.textContent = T(wantTr ? 'tafsirTabTr' : 'tafsirTabAr');
    $('#tf-ref').hidden = !v;
    verse.hidden = expand.hidden = !(v && v.text) || !!M.hifzHidden; // no peeking at a verse being tested
    if (verse.hidden && verse.classList.contains('is-expanded')) setTafsirExpanded(false);
    const displaced = verse.hidden && (Focus.cur === verse || Focus.cur === expand);
    if (!v) {
      M.tafsirKey = '';
      $('#tf-ref').textContent = verse.textContent = '';
      setTafsirSource('');
      const pending = !!(M.st && M.st.loading);
      box.classList.toggle('is-loading', pending);
      box.dir = 'auto';
      box.textContent = T(pending ? 'loadingTxt' : 'mushaf.errPage');
      retry.hidden = pending;
      if (displaced || (pending && Focus.cur === retry)) setFocus(pending ? box : retry);
      updateTafsirPack();
      invalidateFocusCache();
      return;
    }
    const trLang = (S.lang && S.lang !== 'ar') ? S.lang : 'en';
    const key = v.surah + ':' + v.ayah + ':' + (wantTr ? ('tr-' + trLang) : 'ar');
    if (displaced) setFocus(box);
    if (key === M.tafsirKey) {
      if (!verse.hidden && !verse.textContent) { verse.innerHTML = ornate(v.text); invalidateFocusCache(); }
      return;
    }
    M.tafsirKey = key;
    retry.hidden = true;
    if (Focus.cur === retry) setFocus(box);
    setTafsirSource('');
    verse.scrollTop = 0;
    updateTafsirPack();
    $('#tf-ref').textContent = (surahName(v.surah) || v.surahName) + ' · ' + N(v.ayah);
    verse.innerHTML = v.text ? ornate(v.text) : '';
    invalidateFocusCache();
    box.scrollTop = 0;
    const cachedVal = M.tafsirCache instanceof Map ? M.tafsirCache.get(key) : M.tafsirCache[key];
    if (cachedVal) {
      box.classList.remove('is-loading');
      box.dir = cachedVal.dir || 'rtl';
      box.textContent = cachedVal.text;
      setTafsirSource(cachedVal.source);
      return;
    }
    const warmHit = hasBridgeTafsirCached(v, wantTr, trLang);
    if (!warmHit) {
      box.classList.add('is-loading');
      box.dir = wantTr && trLang !== 'ur' ? 'ltr' : 'rtl';
      box.textContent = T(wantTr ? 'translationLoading' : 'loadingTxt');
    }
    const req = wantTr ? bridge('fetchTranslation', +v.surah, +v.ayah, trLang) : bridge('fetchTafsir', +v.surah, +v.ayah);
    req.then((r) => {
      if (M.tafsirKey !== key) return;
      box.classList.remove('is-loading');
      if (r && r.ok !== false && r.text) {
        const text = textOf(r.text);
        const entry = { text, dir: r.dir || (wantTr && trLang !== 'ur' ? 'ltr' : 'rtl'), source: r.source || (wantTr ? 'Quran.com' : 'التفسير الميسر') };
        if (!(M.tafsirCache instanceof Map)) M.tafsirCache = new Map();
        M.tafsirCache.delete(key);
        M.tafsirCache.set(key, entry);
        if (M.tafsirCache.size > 80) M.tafsirCache.delete(M.tafsirCache.keys().next().value);
        box.dir = entry.dir;
        box.textContent = entry.text;
        setTafsirSource(entry.source);
      } else {
        $('#tf-retry').hidden = false;
        invalidateFocusCache();
        box.dir = 'auto';
        box.textContent = wantTr ? T('translationError') : T('mushaf.loadErrorSub');
      }
    });
  }

  function mPlay() {
    const st = M.st || mushafState();
    const bar = audioState();
    if (bar && bar.mode === 'mushaf' && (bar.playing || bar.loading || (ME && typeof ME.isPaused === 'function' && ME.isPaused()))) {
      return me('togglePlay');
    }
    if (!st) return me('playCurrentSpread');
    if (!st.activeAyah && !st.playing) me('playCurrentSpread'); else me('togglePlay');
  }

  /* ══════════════════════════════════════════════════════════ sheikhs & youtube */
  const YT = { filter: 'all', cache: {}, loading: {}, req: 0, filtersBuilt: false };
  function initials(s) { return s.initials || String(s.name || '').replace(/^(الشيخ|الإمام|د\.|الدكتور)\s*/, '').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join(' '); }
  function enterYouTube() {
    if (!DATA.sheikhs.length) {
      ++YT.req;
      $('#yt-filters').innerHTML = '';
      const grid = $('#yt-grid');
      grid.classList.remove('is-loading');
      grid._sig = '';
      grid.innerHTML = noneShown('sheikhs') || '<p class="room-note">' + esc(T('dt.noneShown')) + '</p>';
      invalidateFocusCache();
      return;
    }
    if (!YT.filtersBuilt) {
      YT.filtersBuilt = true;
      $('#yt-filters').innerHTML = ['<button class="chip is-on" data-focusable data-zone="ytf" data-action="ytFilter" data-arg="all">' + ic('star') + '<span data-i18n="sl.all">' + esc(T('sl.all')) + '</span></button>']
        .concat(DATA.sheikhs.map((s) => '<button class="chip" data-focusable data-zone="ytf" data-action="ytFilter" data-arg="' + esc(s.id) + '">' +
          '<span class="avatar' + (s.avatar ? ' has-img' : '') + '" style="--av:' + esc(s.accentColor || '#D4AF37') + '">' +
          (s.avatar ? '<img alt="" loading="lazy" decoding="async" width="38" height="38" src="' + esc(s.avatar) + '">' : esc(initials(s))) +
          '</span>' + esc(s.name) + '</button>')).join('');
      $$('#yt-filters img').forEach((img) => img.addEventListener('error', () => img.remove(), { once: true }));
      invalidateFocusCache();
      loadYt('all');
      return;
    }
    const c = YT.cache[YT.filter];
    if (!c || Date.now() - c.at > 20 * 60000) loadYt(YT.filter);
    else renderYtGrid(c.videos, c.note, true);
  }
  /** Use companion media endpoints only after a successful health check. */
  function reachableCompanionBase() {
    const b = window.TvBridge;
    if (!b || !b.companionBaseUrl) return '';
    try { return typeof b.isCompanionReachable === 'function' && !b.isCompanionReachable() ? '' : b.companionBaseUrl; } catch (e) { return ''; }
  }
  function normVideo(v) {
    const id = v.id || v.videoId || '';
    const isYtId = typeof id === 'string' && /^[\w-]{11}$/.test(id);
    const chId = v.channelId || v.channel || '';
    const sh = DATA.sheikhs.find((s) => (chId && s.channelId === chId) || (v.sheikhId && s.id === v.sheikhId)) || null;
    const compBase = reachableCompanionBase();
    return {
      id: id, title: v.title || '', published: v.published || v.publishedAt || v.date || v.updated || '',
      thumb: isYtId ? (compBase ? compBase + '/api/youtube/thumb/' + id : 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg') : 'assets/img/cards/art-library.webp',
      fallbackThumb: isYtId ? ('https://i.ytimg.com/vi/' + id + '/mqdefault.jpg') : 'assets/img/cards/art-library.webp',
      duration: v.duration || '', sheikh: sh, author: v.author || v.channelTitle || ''
    };
  }
  function featuredFor(sh) {
    const compBase = reachableCompanionBase();
    return (sh ? [sh] : DATA.sheikhs).reduce((acc, s) => acc.concat((s.featuredVideos || []).map((fv) => {
      const id = fv.id || '';
      const isYtId = typeof id === 'string' && /^[\w-]{11}$/.test(id);
      return {
        id: id, title: fv.title, duration: fv.duration || '', published: '',
        thumb: isYtId ? (compBase ? compBase + '/api/youtube/thumb/' + id : 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg') : 'assets/img/cards/art-library.webp',
        fallbackThumb: isYtId ? ('https://i.ytimg.com/vi/' + id + '/mqdefault.jpg') : 'assets/img/cards/art-library.webp',
        sheikh: s
      };
    })), []);
  }
  function relDate(v) {
    const t = Date.parse(v);
    if (!t) return '';
    if (S.lang && S.lang !== 'ar') {
      const date = new Date(t);
      try {
        return N(date.toLocaleDateString(S.lang + '-u-nu-latn-ca-gregory',
          { year: 'numeric', month: 'short', day: 'numeric' }));
      } catch (_) { return N(date.toISOString().slice(0, 10)); }
    }
    const days = Math.floor((Date.now() - t) / 86400000);
    if (days <= 0) return 'اليوم';
    if (days === 1) return 'أمس';
    if (days === 2) return 'منذ يومين';
    if (days <= 10) return 'منذ ' + N(days) + ' أيام';
    if (days < 14) return 'منذ ' + N(days) + ' يوماً';
    const w = Math.floor(days / 7);
    if (days < 30) return w === 2 ? 'منذ أسبوعين' : 'منذ ' + N(w) + ' أسابيع';
    const m = Math.floor(days / 30);
    if (m < 12) return m === 1 ? 'منذ شهر' : m === 2 ? 'منذ شهرين' : m <= 10 ? 'منذ ' + N(m) + ' أشهر' : 'منذ ' + N(m) + ' شهراً';
    const y = Math.floor(days / 365);
    return y <= 1 ? 'منذ سنة' : y === 2 ? 'منذ سنتين' : 'منذ ' + N(y) + ' سنوات';
  }
  function skeletons(n) {
    let s = '';
    for (let i = 0; i < n; i++) s += '<div class="yt-card sk"><div class="yt-thumb shimmer"></div><div class="yt-body"><div class="sk-line shimmer"></div><div class="sk-line short shimmer"></div></div></div>';
    return s;
  }
  function loadYt(filter) {
    const sameFilter = YT.filter === filter;
    YT.filter = filter;
    $$('#yt-filters .chip').forEach((c) => c.classList.toggle('is-on', c.dataset.arg === filter));
    emitV53('ytFilter', { filter: filter });
    const grid = $('#yt-grid');
    const req = ++YT.req;
    const cached = YT.cache[filter];
    if (cached) renderYtGrid(cached.videos, cached.note, sameFilter);
    else { grid._sig = ''; grid._html = ''; grid.classList.add('is-loading'); grid.innerHTML = skeletons(8); invalidateFocusCache(); }
    if (!sameFilter) $('#yt-scroll').scrollTop = 0;
    fetchYt(filter).then((c) => { if (req === YT.req && c !== cached) renderYtGrid(c.videos, c.note, true); });
  }
  /** One request per list at a time, shared by the row in the Scholars page and the page with all the videos. */
  function fetchYt(filter) {
    const cache = YT.cache, loading = YT.loading;
    if (cache[filter] && Date.now() - cache[filter].at < 20 * 60000) return Promise.resolve(cache[filter]);
    if (loading[filter]) return loading[filter];
    const sh = sheikhById(filter);
    return (loading[filter] = bridge('fetchYouTubeFeed', sh ? sh.channelId : undefined, sh ? 24 : 40).then((res) => {
      delete loading[filter];
      let videos = res && res.ok !== false && Array.isArray(res.videos) ? res.videos.map(normVideo).filter((v) => v.id && v.sheikh) : [];
      let note = '';
      if (!videos.length) {
        videos = featuredFor(sh);
        note = 'ytFeaturedNote';
      } else if (res.fromCache) note = 'ytCachedNote';
      // Without a fresh list, ask again after a minute instead of twenty.
      return (cache[filter] = { videos: videos, note: note, at: Date.now() - (note ? 19 * 60000 : 0) });
    }));
  }
  /** The newest video of each scholar, newest first, as cards. Null until the list has loaded. */
  function latestVideos(count, hidden) {
    const c = YT.cache.all;
    if (!c) return null;
    const seen = {};
    const rows = c.videos.map((v, i) => ({ v: v, i: i, t: Date.parse(v.published) || 0 })).sort((a, b) => b.t - a.t || a.i - b.i)
      .filter((r) => {
        const id = r.v.sheikh ? r.v.sheikh.id : '';
        if (seen[id] || (hidden || []).indexOf(id) >= 0) return false;
        return (seen[id] = true);
      }).slice(0, count);
    return { html: rows.map((r) => ytCard(r.v, 'yt:' + r.v.id)).join(''), selected: c.note === 'ytFeaturedNote' };
  }
  function ytCard(v, key) {
    const nowMs = Date.now();
    const sh = v.sheikh || DATA.sheikhs.find((s) => (v.channelId && s.channelId === v.channelId) || (v.sheikhId && s.id === v.sheikhId)) || null;
    const sheikhName = sh ? sh.name : (v.author || T('heweny.single'));
    const avatar = sh && sh.avatar ? sh.avatar : '';
    const pubMs = v.published ? Date.parse(v.published) : NaN;
    const isNew = !isNaN(pubMs) && pubMs <= nowMs && (nowMs - pubMs) < 48 * 3600 * 1000;
    return '<button class="yt-card" data-focusable data-zone="ytg" data-action="ytOpen" data-arg="' + esc(v.id) + '" data-id="' + esc(v.id) + '"' + (key ? ' data-hk="' + esc(key) + '"' : '') + '>' +
      '<span class="yt-thumb"><img loading="lazy" decoding="async" width="320" height="180" alt="" src="' + esc(v.thumb) + '" data-fb="' + esc(v.fallbackThumb || '') + '">' +
      (isNew ? '<span class="yt-new" data-i18n="ytNew">' + esc(T('ytNew')) + '</span>' : '') +
      '<span class="yt-play">' + ic('play') + '</span>' + (v.duration ? '<span class="yt-dur">' + esc(v.duration) + '</span>' : '') + '</span>' +
      '<span class="yt-body"><span class="yt-title">' + esc(v.title) + '</span><span class="yt-meta">' +
      '<span class="yt-sheikh" style="--av:' + esc((sh && sh.accentColor) || '#D4AF37') + '">' +
      (avatar ? '<img class="yt-avatar" loading="lazy" decoding="async" width="28" height="28" src="' + esc(avatar) + '" alt="">' : '') +
      '<span class="yt-sheikh-name">' + esc(sheikhName) + '</span></span>' +
      '<span class="yt-date">' + esc(relDate(v.published)) + '</span></span></span></button>';
  }
  function renderYtGrid(videos, note, preservePos) {
    const grid = $('#yt-grid');
    grid.classList.remove('is-loading');
    if (!videos.length) {
      if (grid._sig === '__empty__') return;
      grid._sig = '__empty__';
      grid._html = '';
      grid.innerHTML = '<p class="room-note" data-i18n="ytEmpty">' + esc(T('ytEmpty')) + '</p>';
      invalidateFocusCache();
      return;
    }
    const nowMs = Date.now();
    let sig = (note || '') + '|' + S.lang + '|' + S.digits + '|' + Math.floor(nowMs / 3600000);
    for (let i = 0; i < videos.length; i++) {
      const v = videos[i];
      sig += '|' + v.id + ':' + (v.title || '') + ':' + (v.duration || '') + ':' + (v.published || '');
    }
    if (grid._sig === sig) return;
    grid._sig = sig;
    const sc = $('#yt-scroll') || grid.closest('.room-scroll');
    const prevScroll = sc ? sc.scrollTop : 0;
    const hadFocus = Focus.cur && grid.contains(Focus.cur);
    const focusedId = hadFocus ? (Focus.cur.dataset.id || Focus.cur.dataset.arg || '') : '';
    const html = (note ? '<p class="room-note inline" data-i18n="' + esc(note) + '">' + esc(T(note)) + '</p>' : '') + videos.map((v) => ytCard(v)).join('');
    if (grid._html === html) return;
    grid._html = html;
    grid.innerHTML = html;
    invalidateFocusCache();
    if (!grid._imgBound) {
      grid._imgBound = true;
      grid.addEventListener('load', (e) => { if (e.target && e.target.tagName === 'IMG') e.target.classList.add('is-ready'); }, true);
      grid.addEventListener('error', (e) => {
        const img = e.target;
        if (!img || img.tagName !== 'IMG') return;
        if (img.dataset.fb && img.src !== img.dataset.fb) {
          const fb = img.dataset.fb;
          img.dataset.fb = '';
          img.src = fb;
          return;
        }
        img.style.display = 'none';
      }, true);
    }
    $$('img', grid).forEach((img) => { if (img.complete && img.naturalWidth) img.classList.add('is-ready'); });
    if (preservePos && sc) sc.scrollTop = prevScroll;
    if (hadFocus && activeRoom === 'youtube') {
      let target = null;
      if (focusedId) {
        target = $$('#yt-grid .yt-card').find((el) => (el.dataset.id || el.dataset.arg) === focusedId) || null;
      }
      setFocus(target || firstUsable('#yt-grid .yt-card') || firstUsable('#yt-filters .chip.is-on'), { noScroll: !!(preservePos && target) });
    }
  }
  // The companion calls the per-playlist map lastByList. The library's own
  // sync already batches watched/deleted records, so send only newer bookmarks.
  let syncingSeries = false, seriesQueued = false;
  async function syncScholarSeries() {
    const lib = window.ScholarLibraries, base = reachableCompanionBase();
    if (!lib || !lib.exportProgress || !base || !capabilities().isRootedLg) return;
    if (syncingSeries) { seriesQueued = true; return; }
    syncingSeries = true;
    try {
      const res = await fetch(base + '/api/settings?progress=1', { cache: 'no-store', redirect: 'error' });
      if (!res.ok) return;
      const remote = (await res.json()).scholarProgress;
      if (!remote || !remote.scholars) return;
      Object.keys(remote.scholars).forEach(id => {
        const row = remote.scholars[id];
        row.bySeries = row.lastByList || row.bySeries;
      });
      lib.mergeProgress(remote);
      const local = lib.exportProgress().scholars;
      for (const id of Object.keys(local)) {
        const bookmarks = local[id].bySeries || {};
        const known = (remote.scholars[id] || {}).bySeries || {};
        const changes = Object.create(null);
        Object.keys(bookmarks).forEach(list => {
          const entry = bookmarks[list];
          if (!entry || !/^[\w-]{11}$/.test(entry.vid) || (known[list] && known[list].at >= entry.at)) return;
          changes[list] = Object.assign({}, entry, { idx: Math.max(0, entry.idx | 0) });
        });
        if (Object.keys(changes).length) {
          await companionPost('/api/scholars/progress', { scholars: { [id]: { lastByList: changes } } });
        }
      }
    } catch (_) { /* local progress remains available for the next sync */ }
    finally {
      syncingSeries = false;
      if (seriesQueued) { seriesQueued = false; setTimeout(syncScholarSeries, 500); }
    }
  }
  // ScholarLibraries confirms an episode only after this promise resolves true.
  function openVideo(id) {
    return guardSafeMode(async () => {
      const external = typeof id === 'string' && /^https?:\/\//i.test(id);
      if (!external && !/^[\w-]{11}$/.test(id || '')) return false;
      const url = external ? id : 'https://www.youtube.com/watch?v=' + id;
      const caps = capabilities();
      let opened = false;
      try {
        if (!external && (caps.isRootedLg || caps.isNonRootedLg || caps.isAndroidPhone || caps.isAndroidTv)) {
          opened = await bridge('openYouTube', id);
        } else if (HAS_TAURI || window.IslamicAndroid || IS_TV) opened = await openExternal(url);
        else {
          // noopener returns null even on success. Detach the opener before navigating.
          const child = window.open('about:blank', '_blank');
          if (child) { child.opener = null; child.location.replace(url); opened = true; }
        }
      } catch (_) { opened = false; }
      if (opened !== true && !(opened && opened.ok === true)) { toast(T(IS_TV ? 'tstYoutubeFail' : 'youtubeOpenError')); return false; }
      if (!IS_TV && AE) AE.stopAllPlayback();
      if (caps.isRootedLg) setTimeout(syncScholarSeries, 0);
      return true;
    }, T('tstOpeningLesson'));
  }

  /* ══════════════════════════════════════════════════════════ quran audio & adhkar */
  const AU = { built: false, tab: 'listen', reciterId: '', surah: 1, group: '', manualGroup: false, lastAutoGroup: '', counts: {}, cycles: {}, countsDay: '' };
  const QUICK_SURAHS = [1, 18, 36, 55, 56, 67, 2];
  let adhkarSaveTimer = null;
  let adhkarHydrated = false;
  const pendingAdhkarOps = [];
  function todayKey(now) {
    const t = now != null ? now : Date.now();
    if (clock) return String(clock.dayStart(t, 0));
    const d = new Date(t);
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function saveAdhkarCounts() {
    if (!adhkarHydrated) return;
    clearTimeout(adhkarSaveTimer);
    adhkarSaveTimer = setTimeout(() => {
      adhkarSaveTimer = null;
      if (!adhkarHydrated) return;
      const day = AU.countsDay || todayKey();
      AU.countsDay = day;
      storeSet('adhkarCounts', { day: day, counts: AU.counts, cycles: AU.cycles });
    }, 400);
  }
  function hydrateAdhkarCounts(savedAdhkar) {
    const today = todayKey();
    AU.countsDay = today;
    AU.cycles = adhkarCycles(Date.now());
    if (savedAdhkar && savedAdhkar.counts && typeof savedAdhkar.counts === 'object') {
      const loaded = {};
      Object.keys(savedAdhkar.counts).forEach((gid) => {
        if (savedAdhkar.cycles ? savedAdhkar.cycles[gid] !== AU.cycles[gid] : (savedAdhkar.day !== today || gid === 'prayer')) return;
        const grp = savedAdhkar.counts[gid];
        if (grp && typeof grp === 'object') loaded[gid] = Object.assign({}, grp);
      });
      AU.counts = loaded;
    } else {
      AU.counts = {};
    }
    adhkarHydrated = true;
    const hadOps = pendingAdhkarOps.length > 0;
    while (pendingAdhkarOps.length) {
      const op = pendingAdhkarOps.shift();
      if (!op) continue;
      if (op.reset) {
        AU.counts[op.reset] = {};
      } else if (op.groupId != null && op.idx != null) {
        const g = DATA.adhkar.find((x) => x.id === op.groupId);
        const it = g && g.items && g.items[op.idx];
        const max = it ? Math.max(1, it.count | 0) : Infinity;
        const counts = AU.counts[op.groupId] || (AU.counts[op.groupId] = {});
        counts[op.idx] = Math.min(max, Math.max(0, (counts[op.idx] | 0) + (op.delta | 0)));
      }
    }
    if (AU.built && AU.tab === 'adhkar') renderAdhkar();
    if (DF.open) renderDhikrFocus();
    if (hadOps) saveAdhkarCounts();
  }
  function syncAutoAdhkarGroup() {
    const auto = defaultGroup();
    if (!AU.manualGroup || (AU.lastAutoGroup && AU.lastAutoGroup !== auto)) {
      AU.group = auto;
      AU.manualGroup = false;
    }
    AU.lastAutoGroup = auto;
  }
  function enterAudio() {
    syncListeningControls(audioState());
    if (!AU.built) {
      AU.built = true;
      AU.reciterId = S.audioReciter || (DATA.reciters[0] && DATA.reciters[0].id) || '';
      const now = Date.now();
      AU.surah = P && clock && P.isFriday(clock, now) ? 18 : (P && clock && now >= daySchedule(now).T0[5] ? 67 : 1);
      syncAutoAdhkarGroup();
      renderPlayer();
      renderAdhkarSwitch();
    } else {
      syncAutoAdhkarGroup();
    }
    if (AU.tab === 'adhkar') renderAdhkar();
  }
  /** On a computer an emptied list says so and opens the page that fills it again. */
  function noneShown(part) {
    return DT ? '<div class="room-note dt-none"><p>' + esc(T('dt.noneShown')) + '</p>' + setBtn('dtContent', part, T('dt.content'), 'sliders') + '</div>' : '';
  }
  // Cards carry the station's id, never its place: the content page or the family's hidden list can change the list at
  // any moment. A number that is no station's id is still a place in the list, as older callers sent it.
  const radioById = (id) => DATA.radios.find((r) => String(r.id) === String(id)) || (typeof id === 'number' ? DATA.radios[id] : undefined);
  function renderRadios() {
    const grid = $('#radio-grid'), focusArg = Focus.cur && grid.contains(Focus.cur) ? Focus.cur.dataset.arg : null;
    grid.innerHTML = DATA.radios.length ? DATA.radios.map((r) =>
      '<button class="radio-card' + (r.art ? ' has-art' : '') + '" data-focusable data-zone="radios" data-action="playRadio" data-arg="' + esc(r.id) + '">' +
      (r.art ? '<span class="card-art-bg" style="background-image:url(\'' + esc(r.art) + '\')"></span>' : '') +
      '<span class="rc-live">مباشر</span><span class="rc-medal' + (r.art ? ' has-art' : '') + '">' +
      (r.art ? '<img class="rc-art" alt="" loading="lazy" decoding="async" width="82" height="82" src="' + esc(r.art) + '">' : ic('radio')) +
      '<span class="eq"><i></i><i></i><i></i><i></i></span></span>' +
      '<span class="rc-text"><b>' + esc(radioText(r, 'name')) + '</b><small>' + esc(radioText(r, 'subtitle') || r.category || '') + '</small></span></button>').join('')
      : noneShown('radios') || '<p class="room-note">' + esc(T('dt.noneShown')) + '</p>';
    invalidateFocusCache();
    if (focusArg != null && inLayer(grid)) setFocus(byArg(grid, focusArg) || defaultFocus(), { noScroll: true });
  }
  /** Live opened for its radios: the station that is playing, or the first one. */
  function focusRadios() {
    if (activeRoom !== 'channels') return;
    const el = firstUsable('#radio-grid .is-current') || firstUsable('#radio-grid [data-focusable]');
    if (el) setFocus(el);
  }
  function markCurrentRadio(st) {
    const stopLbl = '■ ' + T('stop');
    const liveLbl = T('liveBadge', null, S.lang === 'ar' ? 'مباشر' : 'Live');
    $$('#radio-grid .radio-card').forEach((card) => {
      const r = radioById(card.dataset.arg);
      const cur = isRadioActive(r, st);
      card.classList.toggle('is-current', cur);
      card.classList.toggle('is-playing', cur && !!st.playing);
      const badge = card.querySelector('.rc-live');
      if (badge) badge.textContent = cur ? stopLbl : liveLbl;
    });
  }
  let plQuickBuilt = false;
  function renderPlayer() {
    const rc = reciterById(AU.reciterId);
    $('#pl-reciter').textContent = rc ? reciterName(rc) : T('chooseReciter', null, 'اختر القارئ');
    $('#pl-surah').textContent = surahName(AU.surah) ? T('lq.surah', { name: surahName(AU.surah) }, 'سورة ' + surahName(AU.surah)) : '—';
    const pq = $('#pl-quick');
    if (!plQuickBuilt) {
      plQuickBuilt = true;
      pq.innerHTML = QUICK_SURAHS.map((n) =>
        '<button class="chip' + (n === AU.surah ? ' is-on' : '') + '" data-focusable data-zone="plq" data-action="audioQuick" data-arg="' + n + '">' + esc(surahName(n)) + '</button>').join('');
    } else {
      const btns = pq.children;
      for (let i = 0; i < btns.length; i++) {
        btns[i].textContent = surahName(+btns[i].dataset.arg);
        btns[i].classList.toggle('is-on', +btns[i].dataset.arg === AU.surah);
      }
    }
    // On a computer the whole surah index is on the page, each one a press away.
    const all = DT && $('#pl-all');
    if (all) {
      if (!all.children.length) {
        all.innerHTML = DATA.surahs.map((s) => '<button class="pl-item" data-focusable data-zone="plq" data-action="audioQuick" data-arg="' + s.num + '"><small></small><b></b></button>').join('');
      }
      $$('.pl-item', all).forEach((b) => {
        const n = +b.dataset.arg;
        b.firstChild.textContent = N(n);
        b.lastChild.textContent = surahName(n);
        b.classList.toggle('is-on', n === AU.surah);
      });
      invalidateFocusCache();
    }
    syncSurahPlayBtn(audioState());
  }
  function playSurah() {
    if (isSelectedSurahActive(audioState())) {
      transport('stop');
      toast(T('tstPlaybackStopped', null, 'تم إيقاف التلاوة'));
      return;
    }
    // Listen on the phone's Quran page can come before the player ever opened.
    if (!AU.reciterId) AU.reciterId = S.audioReciter || (DATA.reciters[0] && DATA.reciters[0].id) || '';
    const rc = reciterById(AU.reciterId);
    if (!rc) { toast(T('tstPickReciter')); return; }
    const num = AU.surah;
    ae('playSurah', rc, num, mediaOptions());
    toast(() => T('lq.surah', { name: surahName(num) }) + ' · ' + reciterName(rc));
  }

  function adhkarGroups() {
    return DATA.adhkar.concat([{ id: 'hadith', title: T('adhkar.hadith.title', null, 'الأحاديث النبوية'), subtitle: T('adhkar.hadith.subtitle', null, 'اضغط OK على أي حديث لتثبيته في الواجهة الرئيسية') }]);
  }
  function defaultGroup() {
    if (!P || !clock) return (DATA.adhkar[0] && DATA.adhkar[0].id) || 'hadith';
    const now = Date.now(), d = daySchedule(now);
    const want = RAW.getSabahMasaCycleKey(now, d.T0, clock).split(':')[0];
    return DATA.adhkar.some((g) => g.id === want) ? want : ((DATA.adhkar[0] && DATA.adhkar[0].id) || 'hadith');
  }
  function renderAdhkarSwitch() {
    $('#adhkar-switch').innerHTML = adhkarGroups().map((g) =>
      '<button class="chip' + (g.id === AU.group ? ' is-on' : '') + '" data-focusable data-zone="adk" data-action="adhkarGroup" data-arg="' + esc(g.id) + '">' + esc(dataText('adhkar', g, 'title', RAW.ADHKAR_GROUPS)) + '</button>').join('');
  }
  function adhkarCycles(now) {
    if (!P || !clock) return {};
    const d = daySchedule(now);
    const cycle = RAW.getSabahMasaCycleKey(now, d.T0, clock);
    const date = cycle.slice(cycle.indexOf(':') + 1);
    const latest = d.events.filter(e => PRAYER_KEYS[e.key] && e.t <= now).pop();
    // Before a midnight-crossing Isha the previous Maghrib still owns the counter.
    const prayer = latest || { key: 'maghrib', t: d.Tm[4] };
    return { sabah: 'sabah:' + date, masa: 'masa:' + date, sleep: 'sleep:' + date,
      prayer: RAW.getPostPrayerCycleKey(clock.wall(prayer.t).toISOString().slice(0, 10), prayer.key) };
  }
  function resetDayCounts(now) {
    if (!clock || !adhkarHydrated) return;
    const cycles = adhkarCycles(now);
    let changed = false;
    Object.keys(cycles).forEach(id => {
      if (cycles[id] !== AU.cycles[id]) { AU.counts[id] = {}; changed = true; }
    });
    AU.cycles = cycles;
    AU.countsDay = todayKey(now);
    if (changed) {
      saveAdhkarCounts();
      if (DF.open) { clearTimeout(DF.advanceTimer); renderDhikrFocus(); }
    }
    if (AU.built) {
      const prev = AU.group;
      syncAutoAdhkarGroup();
      if ((changed || prev !== AU.group) && AU.tab === 'adhkar') renderAdhkar();
    }
  }
  function adhkarComplete(group, counts) {
    return group.items.length > 0 && group.items.every((it, index) => (counts[index] | 0) >= Math.max(1, it.count | 0));
  }
  function dkCountHtml(done, total) {
    return done >= total ? ic('check') + N(total) + ' / ' + N(total) : N(done) + ' / ' + N(total);
  }
  function adhkarSigFor(g) {
    if (!g) return '';
    if (g.id === 'hadith') return 'hadith|' + S.pinnedHadith + '|' + DATA.hadiths.length + '|' + S.digits;
    const counts = AU.counts[g.id] || {};
    const items = g.items || [];
    let s = g.id + '|' + S.digits + '|' + items.length;
    for (let i = 0; i < items.length; i++) s += ',' + (counts[i] | 0);
    return s;
  }
  function renderAdhkar() {
    const g = adhkarGroups().find((x) => x.id === AU.group) || adhkarGroups()[0];
    if (!g) return;
    AU.group = g.id;
    const ra = $('#room-adhkar');
    if (ra) ra.dataset.adhkar = g.id;
    $$('#adhkar-switch .chip').forEach((c) => c.classList.toggle('is-on', c.dataset.arg === g.id));
    requestAnimationFrame(() => {
      const onChip = $('#adhkar-switch .chip.is-on');
      if (onChip && typeof onChip.scrollIntoView === 'function') {
        onChip.scrollIntoView({ block: 'nearest', inline: 'center' });
      }
    });
    $('#adhkar-sub').textContent = dataText('adhkar', g, 'subtitle', RAW.ADHKAR_GROUPS);
    const focusOpenBtn = $('[data-act="dk-focus-open"], [data-action="dk-focus-open"], #dk-focus-open');
    if (focusOpenBtn) {
      const nextHidden = g.id === 'hadith';
      if (focusOpenBtn.hidden !== nextHidden) {
        focusOpenBtn.hidden = nextHidden;
        invalidateFocusCache();
      }
    }
    const grid = $('#adhkar-grid');
    const sig = adhkarSigFor(g);
    if (grid._adhkarSig === sig) return;
    grid._adhkarSig = sig;
    const hadFocus = Focus.cur && grid.contains(Focus.cur);
    const focusArg = hadFocus ? Focus.cur.dataset.arg : null;
    if (g.id === 'hadith') {
      grid.innerHTML = DATA.hadiths.map((h) => {
        const pinned = S.pinnedHadith === h.id;
        return '<button class="dk-card is-hadith' + (pinned ? ' is-pinned' : '') + '" data-focusable data-zone="dkg" data-action="hadithPin" data-arg="' + esc(h.id) + '">' +
          '<span class="dk-text"><span class="dk-intro">' + esc(h.intro || 'قال رسول الله ﷺ :') + '</span> «' + esc(h.text) + '»</span>' +
          (h.benefit ? '<span class="dk-benefit" dir="rtl">' + esc(h.benefit) + '</span>' : '') +
          '<span class="dk-foot"><span class="dk-ref" dir="rtl">' + esc([h.narrator, h.source].filter(Boolean).join(' · ')) + '</span>' +
          '<span class="dk-count">' + (pinned ? ic('check') + 'مثبّت في الرئيسية' : ic('pushpin') + 'تثبيت في الرئيسية') + '</span></span></button>';
      }).join('') || '<p class="room-note">لا توجد أحاديث بعد.</p>';
    } else {
      const counts = AU.counts[g.id] || {};
      grid.innerHTML = (g.items || []).map((it, i) => {
        const total = Math.max(1, it.count | 0), done = Math.min(total, counts[i] | 0);
        return '<button class="dk-card' + (done >= total ? ' is-done' : '') + '" data-focusable data-zone="dkg" data-action="dhikrTap" data-arg="' + i + '">' +
          '<span class="dk-text">' + esc(it.text) + '</span>' +
          (it.virtue ? '<span class="dk-benefit" dir="rtl">' + esc(it.virtue) + '</span>' : '') +
          '<span class="dk-foot"><span class="dk-ref" dir="rtl">' + esc(it.ref || '') + '</span><span class="dk-count">' + dkCountHtml(done, total) + '</span></span></button>';
      }).join('') || '<p class="room-note">لا توجد أذكار في هذا القسم بعد.</p>';
    }
    invalidateFocusCache();
    if (hadFocus && (activeRoom === 'audio' || activeRoom === 'adhkar')) {
      const again = focusArg != null ? $('#adhkar-grid [data-arg="' + focusArg + '"]') : null;
      setFocus(again || firstUsable('#adhkar-switch .chip.is-on'), { noScroll: !!again });
    }
  }
  function dhikrTap(arg, el) {
    resetDayCounts(Date.now());
    const g = adhkarGroups().find((x) => x.id === AU.group);
    if (!g || !g.items) return;
    const i = +arg, it = g.items[i];
    const total = Math.max(1, it.count | 0);
    const counts = AU.counts[g.id] || (AU.counts[g.id] = {});
    const done = Math.min(total, (counts[i] | 0) + 1);
    counts[i] = done;
    if (!adhkarHydrated) {
      pendingAdhkarOps.push({ groupId: g.id, idx: i, delta: 1 });
    } else {
      saveAdhkarCounts();
    }
    const grid = $('#adhkar-grid');
    if (grid) grid._adhkarSig = adhkarSigFor(g);
    el.classList.remove('bump');
    requestAnimationFrame(() => el.classList.add('bump'));
    $('.dk-count', el).innerHTML = dkCountHtml(done, total);
    if (done >= total && !el.classList.contains('is-done')) {
      el.classList.add('is-done');
      const allDone = adhkarComplete(g, counts);
      if (allDone) toast(T('tstCompleted', { name: g.title }));
      setTimeout(() => {
        if (Focus.cur !== el) return;
        const nextCard = $$('#adhkar-grid .dk-card').find((c, k) => k > i && !c.classList.contains('is-done'));
        if (nextCard) setFocus(nextCard);
      }, 650);
    }
  }
  function hadithPin(id) {
    const prev = S.pinnedHadith;
    S.pinnedHadith = S.pinnedHadith === id ? '' : id;
    saveSettings();
    const grid = $('#adhkar-grid');
    if (grid && AU.group === 'hadith') {
      const nodes = $$('.dk-card.is-hadith', grid);
      for (let i = 0; i < nodes.length; i++) {
        const card = nodes[i];
        const cid = card.dataset.arg;
        if (cid === prev || cid === id) {
          const pinned = S.pinnedHadith === cid;
          card.classList.toggle('is-pinned', pinned);
          const cnt = $('.dk-count', card);
          if (cnt) cnt.innerHTML = pinned ? (ic('check') + 'مثبّت في الرئيسية') : (ic('pushpin') + 'تثبيت في الرئيسية');
        }
      }
      grid._adhkarSig = 'hadith|' + S.pinnedHadith + '|' + DATA.hadiths.length + '|' + S.digits;
    }
    if (S.pinnedHadith) {
      const k = cards.findIndex((c) => c.id === id);
      if (k >= 0) { cardIdx = k; renderCard(false); }
      toast(T('tstPinned'));
    } else {
      $('#pc-pinned').hidden = true;
      toast(T('tstUnpinned'));
    }
  }

  /* ══════════════════════════════════════════════════════════ single-dhikr focus mode */
  const DF = { open: false, groupId: null, idx: 0, prevFocus: null, advanceTimer: null, fromNightDim: false };
  function openDhikrFocus(groupOverride, opts) {
    const targetId = groupOverride || AU.group;
    const g = DATA.adhkar.find((x) => x.id === targetId);
    if (hiddenRoom('adhkar')) return;
    if (!g || !g.items || !g.items.length) { toast(T('tstPickAdhkar')); return; }
    const overlay = $('#dhikr-focus');
    if (!overlay) return;
    const isDim = !!(opts && opts.dim);
    const counts = AU.counts[g.id] || {};
    let idx = g.items.findIndex((it, k) => (counts[k] | 0) < Math.max(1, it.count | 0));
    if (idx < 0) idx = 0;
    clearTimeout(DF.advanceTimer);
    DF.advanceTimer = null;
    invalidateFocusCache();
    ensureDomI18n(overlay);
    DF.open = true;
    DF.groupId = g.id;
    DF.idx = idx;
    overlay.dataset.adhkar = g.id;
    DF.prevFocus = Focus.cur;
    DF.fromNightDim = isDim;
    if (isDim) {
      clearTimeout(ND.idleTimer);
      clearTimeout(ND.deepTimer);
    }
    overlay.hidden = false;
    overlay.classList.toggle('is-dim', isDim);
    overlay.style.zIndex = isDim ? '75' : '';
    overlay.classList.add('is-open');
    overlay.setAttribute('aria-hidden', 'false');
    renderDhikrFocus();
    requestAnimationFrame(() => { if (DF.open && !topModal()) setFocus($('#df-count-btn') || firstUsable('[data-focusable]', overlay)); });
  }
  function renderDhikrFocus() {
    const g = DATA.adhkar.find((x) => x.id === DF.groupId);
    if (!g || !g.items || !g.items.length) return;
    DF.idx = clamp(DF.idx, 0, g.items.length - 1);
    const it = g.items[DF.idx];
    const max = Math.max(1, it.count | 0);
    const counts = AU.counts[g.id] || {};
    const cur = Math.min(max, counts[DF.idx] | 0);
    const elGrp = $('#df-group'), elPos = $('#df-pos'), elText = $('#df-text'), elVirt = $('#df-virtue'), elRef = $('#df-ref');
    const elCur = $('#df-count-cur'), elMax = $('#df-count-max'), elRing = $('#df-ring-fill');
    if (elGrp) elGrp.textContent = dataText('adhkar', g, 'title', RAW.ADHKAR_GROUPS);
    if (elPos) elPos.textContent = T('dhikrPos', { i: N(DF.idx + 1), n: N(g.items.length) }, 'ذكر ' + N(DF.idx + 1) + ' من ' + N(g.items.length));
    if (elText) elText.textContent = it.text || '';
    if (elVirt) { elVirt.textContent = it.virtue || ''; elVirt.hidden = !it.virtue; }
    if (elRef) { elRef.textContent = it.ref || ''; elRef.hidden = !it.ref; }
    if (elCur) elCur.textContent = N(cur);
    if (elMax) elMax.textContent = N(max);
    if (elRing) elRing.style.strokeDashoffset = (DHIKR_RING_C * (1 - cur / max)).toFixed(2);
    const done = cur >= max;
    const overlay = $('#dhikr-focus'), btn = $('#df-count-btn');
    if (overlay) overlay.classList.toggle('is-done', done);
    if (btn) btn.classList.toggle('is-done', done);
  }
  function dhikrFocusTap() {
    if (!DF.open) return;
    resetDayCounts(Date.now());
    clearTimeout(DF.advanceTimer);
    DF.advanceTimer = null;
    const g = DATA.adhkar.find((x) => x.id === DF.groupId);
    if (!g || !g.items || !g.items[DF.idx]) return;
    const it = g.items[DF.idx];
    const max = Math.max(1, it.count | 0);
    const counts = AU.counts[g.id] || (AU.counts[g.id] = {});
    const alreadyDone = adhkarComplete(g, counts);
    const cur = Math.min(max, (counts[DF.idx] | 0) + 1);
    counts[DF.idx] = cur;
    if (!adhkarHydrated) {
      pendingAdhkarOps.push({ groupId: g.id, idx: DF.idx, delta: 1 });
    } else {
      saveAdhkarCounts();
    }
    const btn = $('#df-count-btn');
    if (btn) {
      btn.classList.remove('bump');
      requestAnimationFrame(() => btn.classList.add('bump'));
    }
    renderDhikrFocus();
    if (cur >= max) {
      if (!adhkarComplete(g, counts)) {
        let nextIdx = (DF.idx + 1) % g.items.length;
        while ((counts[nextIdx] | 0) >= Math.max(1, g.items[nextIdx].count | 0)) nextIdx = (nextIdx + 1) % g.items.length;
        DF.advanceTimer = setTimeout(() => {
          DF.advanceTimer = null;
          if (!DF.open) return;
          DF.idx = nextIdx;
          renderDhikrFocus();
        }, 450);
      } else if (!alreadyDone) {
        toast(T('tstCompleted', { name: g.title }));
      }
    }
  }
  function dhikrFocusStep(delta) {
    if (!DF.open) return;
    clearTimeout(DF.advanceTimer);
    DF.advanceTimer = null;
    const g = DATA.adhkar.find((x) => x.id === DF.groupId);
    if (!g || !g.items || !g.items.length) return;
    const next = clamp(DF.idx + delta, 0, g.items.length - 1);
    if (next === DF.idx) return;
    DF.idx = next;
    renderDhikrFocus();
  }
  function closeDhikrFocus() {
    if (!DF.open) return;
    clearTimeout(DF.advanceTimer);
    DF.advanceTimer = null;
    const wasFromNd = DF.fromNightDim;
    invalidateFocusCache();
    DF.open = false;
    DF.fromNightDim = false;
    const overlay = $('#dhikr-focus');
    if (overlay) {
      overlay.classList.remove('is-open', 'is-done', 'is-dim');
      overlay.style.zIndex = '';
      overlay.setAttribute('aria-hidden', 'true');
      overlay.hidden = true;
    }
    if (AU.built) renderAdhkar();
    if (wasFromNd && ND.open) wakeNightDim();
    const pf = DF.prevFocus;
    setFocus(pf && isUsable(pf) && inLayer(pf) ? pf : defaultFocus(), { noScroll: true });
  }

  /* ══════════════════════════════════════════════════════════ channels & apps */
  const CH = { at: 0, seen: false, req: null, failed: false, catalogue: null, want: null, sat: {}, list: [], filter: 'all', page: 0, per: 24, tiles: [] };
  const normSat = (s) => String(s || '').toLowerCase().replace(/[\s_-]+/g, ' ').trim();
  function matchSatChannel(tvList, keywords, channelNumber) {
    if (channelNumber != null && String(channelNumber).trim() !== '') {
      const want = String(channelNumber).trim();
      for (let j = 0; j < tvList.length; j++) {
        if (String(tvList[j].number || '').trim() === want) return tvList[j];
      }
    }
    for (let i = 0; i < keywords.length; i++) {
      const term = normSat(keywords[i]);
      if (!term) continue;
      let partial = null;
      for (let j = 0; j < tvList.length; j++) {
        const c = tvList[j];
        if (c.norm === term) return c;
        if (!partial && c.norm.indexOf(term) >= 0) partial = c;
      }
      if (partial) return partial;
    }
    return null;
  }
  function platformLabels() {
    const caps = capabilities(), shortcuts = window.__ISLAMIC_TV_SHORTCUTS__ || {};
    const hint = $('#nd-cycle-hint small');
    if (hint && !caps.isRootedLg) {
      hint.removeAttribute('data-i18n');
      if (caps.isAndroidTv) {
        hint.textContent = T('nightDim') + ' · ' + (shortcuts.nightDim || 'Menu') + '   /   ' +
          T('blackAudioOnly') + ' · ' + (shortcuts.screenOff || 'Hold Menu') + ' / ' + (shortcuts.screenOffAlt || 'Info');
      } else if (caps.isNonRootedLg) hint.textContent = T('keyRed') + ' · ' + T('nightDim') + '   /   ' + T('keyGreen') + ' · ' + T('blackAudioOnly');
      else if (caps.isAndroidPhone) hint.textContent = '';
      else hint.textContent = 'R · ' + T('nightDim') + '   /   G · ' + T('blackAudioOnly') + (ACTIONS.dtKeyboardHelp ? '   /   ? ⌨' : '');
    }
    if (!IS_TV) $('#mj-exit span').setAttribute('data-i18n', 'close'); // no remote, no Back key
    $('#mj-exit span').textContent = T($('#mj-exit span').getAttribute('data-i18n'));
    const apps = $('#apps-row');
    apps.previousElementSibling.hidden = apps.hidden = !CH.tiles.length;
    // An Android TV has apps, but no HDMI list of its own.
    if (caps.isAndroidTv) {
      $('span', apps.previousElementSibling).setAttribute('data-i18n', 'secInstalledApps');
      $('span', apps.previousElementSibling).textContent = T('secInstalledApps');
      $('small', apps.previousElementSibling).hidden = $('#room-tv .rh-title p').hidden = true;
    }
    const noSat = !caps.hasSatellite, sat = $('#sat-grid');
    sat.hidden = $('#sat-count').parentNode.hidden = noSat;
    $('.sat-tools').hidden = noSat || !CH.list.length;
    // Live on a TV with a tuner is the dish's Islamic channels; elsewhere the streams, "opens in your browser".
    [['#ch-fav-title', noSat ? 'pcStreams' : 'secFavChannels'], ['#ch-fav-sub', noSat ? 'pcStreamsSub' : 'secFavChannelsSub']].forEach((p) => {
      $(p[0]).setAttribute('data-i18n', p[1]);
      $(p[0]).textContent = T(p[1]);
    });
    $('#ch-fav-sub').hidden = noSat && (IS_TV || caps.isAndroidTv || caps.isAndroidPhone);
    if (caps.isNonRootedLg) {
      $$('[data-action="screenOff"]').forEach(el => { el.hidden = true; el.style.display = 'none'; });
    }
  }
  function enterLive() {
    platformLabels();
    if (liveFromDish()) enterTv(); // reads the dish channels, then draws Live again
    renderLive();
    syncListeningControls(audioState());
    if (!AU.radios) { AU.radios = true; renderRadios(); }
    markCurrentRadio(audioState());
  }
  function enterTv() {
    const caps = capabilities();
    platformLabels();
    // Only a lookup that worked is kept, for ten minutes; a failed one is tried again on the next visit.
    if (!caps.isAndroidTv && (CH.req || (CH.at && Date.now() - CH.at < 10 * 60000))) return;
    CH.seen = true;
    if (caps.isAndroidTv) {
      let apps;
      try { apps = window.AndroidTV.listInstalledApps(); } catch (_) {}
      renderTiles({ apps: Array.isArray(apps) ? apps : [] });
      return;
    }
    if (caps.hasLgApps && !CH.tiles.length) renderTiles(CH.catalogue); // Live TV and LG Home need no lookup: the remote starts there
    if (caps.hasLgApps) bridge('getCatalogue').then((res) => { if (res) CH.catalogue = res; renderTiles(CH.catalogue); });
    if (caps.hasSatellite) loadSatellite();
    else CH.at = Date.now();
  }
  /** Reads the tuner's channels. A failed or empty answer keeps the last good list, says so, and offers Retry. */
  function loadSatellite() {
    if (CH.req) return CH.req;
    CH.failed = false;
    CH.req = bridge('getChannels').then((res) => {
      const arr = Array.isArray(res) ? res : (res && Array.isArray(res.channels) ? res.channels : []);
      CH.req = null;
      if (!arr.length) {
        CH.failed = true;
        satelliteRead();
        return;
      }
      CH.at = Date.now();
      const kws = DATA.channels.reduce((a, c) => a.concat((c.satKeywords || []).map((k) => String(k).toLowerCase())), []);
      const lit = kws.filter(Boolean).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
      const kwRe = lit.length ? new RegExp(lit.join('|')) : null;
      CH.list = arr.map((c) => {
        const name = c.name || c.title || c.channelName || '';
        const low = name.toLowerCase();
        return {
          id: c.id != null ? c.id : c.channelId,
          number: c.number != null ? c.number : c.channelNumber,
          name: name,
          norm: normSat(name),
          radio: !!c.radio,
          islamic: kwRe ? kwRe.test(low) : false
        };
      });
      const tvList = CH.list.filter((c) => !c.radio);
      if (tvList.length) bridge('syncTvChannels', tvList);
      // Keep the complete tuner inventory for Studio, then apply the household guide locally.
      const rank = new Map();
      guideOrder.forEach((row, i) => { if (row.number) rank.set(String(row.number), i); });
      CH.list = CH.list.filter(c => !skippedNumbers.has(String(c.number)))
        .map((c, i) => ({ c, rank: rank.has(String(c.number)) ? rank.get(String(c.number)) : guideOrder.length + i }))
        .sort((a, b) => a.rank - b.rank).map(row => row.c);
      const visibleTv = CH.list.filter(c => !c.radio);
      DATA.channels.forEach((ch) => {
        const m = matchSatChannel(visibleTv, ch.satKeywords || [ch.name], ch.channelNumber);
        CH.sat[ch.id] = m && m.id != null ? m : null;
      });
      renderSatFilter();
      renderSatPage();
      satelliteRead();
    });
    paintSatState();
    return CH.req;
  }
  function satelliteRead() {
    if (activeRoom === 'channels') renderLive();
    paintSatState();
    const want = CH.want;
    CH.want = null;
    // OK on a card that was still searching: go on only if the user is still on that card.
    if (!want || !Focus.cur || !inLayer(Focus.cur) || activeRoom !== want.room || Focus.cur.dataset.action !== 'openFav' || Focus.cur.dataset.arg !== want.arg) return;
    if (CH.failed || CH.sat[want.arg]) openFav(want.arg);
    else toast(T('chSatMissing')); // the card now says how it can be opened: a second OK decides
  }
  function paintSatState() {
    $('#sat-count').textContent = CH.list.length || CH.at ? T('chSatCount', { n: N(CH.list.length) }) : CH.failed ? '' : T('satReading');
    const dish = liveFromDish();
    $$('.sat-fail').forEach((el) => {
      const hide = !CH.failed || (el.closest('#room-channels') && !dish);
      if (hide && Focus.cur && el.contains(Focus.cur)) setFocus(defaultFocus());
      el.hidden = !!hide;
    });
    invalidateFocusCache();
  }
  /**
   * On a TV a stream opens outside the app, in LG's browser or YouTube, where Back does not return here. So it is
   * never the result of OK on a channel: the user picks it here. After a failed tuner lookup, Retry comes first.
   */
  function askStream(id) {
    if (familyOff('channels')) return;
    const ch = channelById(id);
    if (!ch) return;
    const dish = capabilities().hasSatellite, items = [];
    if (dish && CH.failed) items.push({ label: T('retryNow'), value: 'retry' });
    if (canOpenLive(ch)) items.push({ label: outsideLabel(ch), value: 'open' });
    if (!items.length) { toast(T('tstChannelMissing')); return; }
    items.push({ label: T('pinCancel'), value: '' });
    openPicker({ tag: 'stream', channelId: id, title: channelText(ch, 'name'), sub: dish ? T(CH.failed ? 'chSatFail' : 'chSatMissing') : T('chOnline'), cols: items.length, items, onPick: (it) => {
      if (it.value === 'open') openLive(channelById(id));
      else if (it.value === 'retry') ACTIONS.satRetry();
    } });
  }
  /** An Android TV hands the link to its YouTube app; an LG TV opens it in its browser. */
  function outsideLabel(ch) {
    const link = channelLink(ch);
    return T(!link || (capabilities().isAndroidTv && /\/\/([^/]+\.)?(youtube\.com|youtu\.be)\//.test(link)) ? 'pcOpenYt' : 'chOpenBrowser');
  }
  function satStatus(ch) {
    const s = CH.sat[ch.id];
    if (s === undefined) return '<span class="ch-status is-wait">' + ic('satellite') + esc(T(CH.failed ? 'chSatFail' : 'chSatSearch')) + '</span>';
    if (s) return '<span class="ch-status is-sat">' + ic('satellite') + esc(T('chSatInfo', { hd: /hd/i.test(s.name || '') ? ' HD' : '', n: N(s.number) })) + '</span>';
    if (canOpenLive(ch)) return netStatus(ch);
    return '<span class="ch-status">' + ic('satellite') + esc(T('chSatMissing')) + '</span>';
  }
  const netStatus = (ch) => '<span class="ch-status is-net">' + ic('globe') + esc(IS_TV ? outsideLabel(ch) : T('chOnline')) + '</span>';
  const channelLink = (ch) => ch.webUrl || ch.fallbackStreamUrl || '';
  /** Whether this device can open the channel's online stream. */
  function canOpenLive(ch) {
    return !!(ch.youtubeLiveId || (channelLink(ch) && (!IS_TV || bridgeCanOpenWeb())));
  }
  const bridgeCanOpenWeb = () => hasBridge('canOpenWeb') && window.TvBridge.canOpenWeb();
  // Cards carry the channel's id, never its place: the companion's order and hidden list can arrive at any moment.
  const channelById = (id) => DATA.channels.find((ch) => String(ch.id) === String(id));
  const byArg = (box, arg) => $$('[data-arg]', box).find((el) => el.dataset.arg === arg);
  function channelCards(grid, action, list, status, empty) {
    const focusArg = Focus.cur && grid.contains(Focus.cur) ? Focus.cur.dataset.arg : null;
    const picker = $('#picker-modal');
    const opener = picker._prevFocus && grid.contains(picker._prevFocus) ? picker._prevFocus.dataset.arg : null;
    grid.innerHTML = list.map((ch) =>
      '<button class="ch-card' + (ch.art ? ' has-art' : '') + '" data-focusable data-zone="chf" data-action="' + action + '" data-arg="' + esc(ch.id) + '">' +
      (ch.art ? '<span class="card-art-bg" style="background-image:url(\'' + esc(ch.art) + '\')"></span>' : '') +
      '<span class="ch-logo' + (ch.art ? ' has-art' : '') + '">' +
      (ch.art ? '<img class="ch-art" alt="" loading="lazy" decoding="async" width="96" height="96" src="' + esc(ch.art) + '">' : esc(ch.logoText || String(ch.name || '').replace(/^قناة\s+/, '').split(/\s+/).slice(0, 2).join(' '))) +
      '</span>' +
      '<span class="ch-text"><b>' + esc(channelText(ch, 'name')) + '</b><small>' + esc(channelText(ch, 'subtitle')) + '</small>' + status(ch) + '</span></button>').join('') || empty;
    invalidateFocusCache();
    if (opener != null) picker._prevFocus = byArg(grid, opener);
    // A guide update can withdraw the channel while its confirmation is open.
    if (topModal() === picker && PK.tag === 'stream' && !byArg(grid, String(PK.options.channelId))) closeModal();
    if (focusArg != null && inLayer(grid)) setFocus(byArg(grid, focusArg) || defaultFocus());
  }
  /** A TV with a tuner shows the Islamic channels from its own dish, whether or not its launcher can open web pages. */
  const liveFromDish = () => !!capabilities().hasSatellite;
  /** Live: the Islamic channels this device can play. The TV section never repeats them. */
  function renderLive() {
    const dish = liveFromDish();
    channelCards($('#ch-fav'), dish ? 'openFav' : 'openLive', DATA.channels.filter((ch) => (dish && CH.sat[ch.id] !== null) || canOpenLive(ch)), dish ? satStatus : netStatus,
      noneShown('channels') || '<p class="room-note">' + esc(T(dish && DATA.channels.length ? 'chSatMissing' : 'dt.noneShown')) + '</p>');
  }
  function openLive(ch) {
    if (!ch) return;
    const name = channelText(ch, 'name'), link = channelLink(ch);
    guardSafeMode(() => {
      if (familyOff('channels')) return;
      if (link && canOpenLive(ch)) {
        toast(() => T('tstOpeningLive', { name }));
        return Promise.resolve(IS_TV && !capabilities().isAndroidTv ? bridge('openWebOnTv', link) : openExternal(link)).then((ok) => { if (!ok) toast(T('tstChannelFail')); });
      }
      toast(() => T('tstOpeningLiveYt', { name }));
      return bridge('openYouTube', ch.youtubeLiveId).then((ok) => { if (!ok) toast(T(IS_TV ? 'tstYoutubeFail' : 'youtubeOpenError')); });
    }, name);
  }
  function openFav(id) {
    if (familyOff('channels')) return;
    const ch = channelById(id);
    if (!ch) return;
    const s = CH.sat[ch.id];
    if (s) {
      toast(() => T('tstOpenSat', { name: channelText(ch, 'name'), n: N(s.number) }));
      guardSafeMode(() => {
        if (familyOff('channels')) return;
        return bridge('openChannel', s.id).then(ok => { if (!ok) toast(T('tstChannelFail')); });
      }, channelText(ch, 'name'));
    } else if (s === undefined && !CH.failed) {
      // Not known yet whether the dish has it: never leave for the browser on a guess.
      CH.want = { arg: String(id), room: activeRoom };
      toast(T('chSatSearch'));
      loadSatellite();
    } else askStream(id);
  }
  const isTuner = (i) => !!i && !!(i.tuner || i.id === 'com.webos.app.livetv' || i.id === 'tv');
  function renderTiles(res) {
    const apps = (res && Array.isArray(res.apps) ? res.apps : []).filter((a) => a && !a.hidden && !a.folder).map((a) => ({ kind: 'app', id: a.id || a.appId, title: a.title || a.name || a.label || a.id, icon: a.icon || a.iconUrl || a.largeIcon || a.image || '' }));
    // The first tile opens the tuner, so its own input is not listed again.
    const inputs = (res && Array.isArray(res.inputs) ? res.inputs : []).filter((a) => a && !a.hidden && !isTuner(a)).map((a) => ({ kind: 'input', id: a.id || a.inputId || a.appId, title: a.label || a.title || a.name || a.id, icon: a.icon || a.iconUrl || '' }));
    const caps = capabilities();
    const row = $('#apps-row');
    const kept = Focus.cur && row.contains(Focus.cur) ? CH.tiles[+Focus.cur.dataset.arg] : null;
    CH.tiles = caps.isAndroidTv ? apps : caps.hasLgApps ? [{ kind: 'live', id: 'live', title: T('liveTv'), icon: '' }, { kind: 'lg', id: 'lg', title: T('lgHome'), icon: '' }].concat(apps, inputs) : [];
    row.previousElementSibling.hidden = row.hidden = !CH.tiles.length;
    row.innerHTML = CH.tiles.map((t, i) => {
      const glyph = t.kind === 'live' ? ic('satellite') : t.kind === 'lg' ? ic('home') : t.kind === 'input' ? ic('hdmi') : esc(String(t.title || '?').trim().charAt(0));
      const label = t.kind === 'live' ? ' data-i18n="liveTv"' : t.kind === 'lg' ? ' data-i18n="lgHome"' : '';
      return '<button class="app-tile" data-focusable data-zone="apps" data-action="openTile" data-arg="' + i + '">' +
        '<span class="app-icon' + (t.icon ? ' has-img' : '') + '">' + (t.icon ? '<img alt="" loading="lazy" decoding="async" width="72" height="72" src="' + esc(t.icon) + '">' : glyph) + '</span>' +
        '<span' + label + '>' + esc(t.title) + '</span></button>';
    }).join('');
    invalidateFocusCache();
    if (kept && inLayer(row)) {
      const index = CH.tiles.findIndex(t => t.kind === kept.kind && t.id === kept.id);
      setFocus(row.children[index] || defaultFocus());
    }
    $$('img', row).forEach((img) => img.addEventListener('error', () => {
      const box = img.parentNode;
      box.classList.remove('has-img');
      box.textContent = String((CH.tiles[+box.parentNode.dataset.arg] || {}).title || '?').charAt(0);
    }));
  }
  /** Rooted LG: straight to the tuner. */
  function openLiveTv() {
    guardSafeMode(() => {
      if (familyOff('channels')) return;
      const verified = S.safeMode;
      toast(T('tstOpeningLiveTv'));
      return bridge('getCatalogue').then((res) => {
        // A family update can arrive while the tuner list is in flight.
        if (familyOff('channels') || (S.safeMode && !verified)) return;
        const inputs = (res && Array.isArray(res.inputs)) ? res.inputs : [];
        const tuner = inputs.find(isTuner);
        const launch = tuner ? bridge('openInput', tuner.id) : bridge('openApp', 'com.webos.app.livetv');
        return launch.then((ok) => { if (!ok) toast(T('tstLiveTvFail')); });
      });
    }, T('safeVerifyLiveTv'));
  }
  function openTile(i) {
    const t = CH.tiles[+i];
    if (!t) return;
    if (t.kind === 'live') { openLiveTv(); return; }
    guardSafeMode(() => {
      if (hiddenRoom('tv') || advancedOnly('tv')) return;
      if (capabilities().isAndroidTv) {
        return bridge('openApp', t.id).then(ok => {
          if (!ok) toast(T('tstOpenFail', { name: t.title }));
          else if (AE) AE.stopAllPlayback();
        });
      }
      if (t.kind === 'lg') return bridge('openLgHome');
      toast(T('tstOpening', { name: t.title }));
      return bridge(t.kind === 'input' ? 'openInput' : 'openApp', t.id).then((ok) => { if (!ok) toast(T('tstOpenFail', { name: t.title })); });
    }, t.title);
  }
  const SAT_FILTERS = [['all', 'sl.all'], ['tv', 'nav.tv'], ['radio', 'pcs.Radios']];
  function satFiltered() {
    return CH.list.filter((c) => CH.filter === 'all' || (CH.filter === 'tv' && !c.radio) || (CH.filter === 'radio' && c.radio));
  }
  function renderSatFilter() {
    const box = $('#sat-filter');
    if (!box) return;
    if (!box.children.length) {
      box.innerHTML = SAT_FILTERS.map((f) =>
        '<button class="chip' + (f[0] === CH.filter ? ' is-on' : '') + '" data-focusable data-zone="satf" data-action="satFilter" data-arg="' + f[0] + '" data-i18n="' + f[1] + '">' + esc(T(f[1])) + '</button>').join('');
      invalidateFocusCache();
    } else {
      for (let i = 0; i < box.children.length; i++) {
        const b = box.children[i];
        b.classList.toggle('is-on', b.dataset.arg === CH.filter);
      }
    }
  }
  function renderSatPage() {
    const items = satFiltered(), grid = $('#sat-grid');
    const kept = Focus.cur && grid.contains(Focus.cur) ? Focus.cur.dataset.arg : null;
    const at = kept == null ? -1 : items.findIndex((c) => String(c.id) === kept);
    if (at >= 0) CH.page = Math.floor(at / CH.per);
    const pages = Math.max(1, Math.ceil(items.length / CH.per));
    CH.page = clamp(CH.page, 0, pages - 1);
    $('.sat-tools').hidden = !CH.list.length;
    const pager = $('#sat-page').parentNode;
    pager.hidden = pages === 1;
    if (pager.hidden && pager.contains(Focus.cur) && inLayer(pager)) setFocus(firstUsable('#sat-filter .is-on') || defaultFocus());
    $('#sat-page').textContent = T('pageOf', { i: N(CH.page + 1), n: N(pages) }, 'صفحة ' + N(CH.page + 1) + ' من ' + N(pages));
    const slice = items.slice(CH.page * CH.per, CH.page * CH.per + CH.per);
    grid.innerHTML = slice.map((c) =>
      '<button class="sat-item' + (c.islamic ? ' is-islamic' : '') + '" data-focusable data-zone="satg" data-action="openSat" data-arg="' + esc(c.id) + '">' +
      '<span class="sat-num">' + N(c.number != null ? c.number : '—') + '</span><span class="sat-name" dir="auto">' + esc(c.name) + '</span>' + (c.radio ? ic('radio') : '') + '</button>').join('') ||
      '<p class="room-note">' + (CH.list.length || CH.at ? esc(T('pcs.No matching items')) : CH.failed ? '' : esc(T('satReading'))) + '</p>';
    invalidateFocusCache();
    if (kept != null && inLayer(grid)) setFocus(byArg(grid, kept) || defaultFocus());
    else if (activeRoom === 'tv' && !topModal() && Focus.cur && !isUsable(Focus.cur)) setFocus(defaultFocus());
  }
  function openSat(id) {
    const c = CH.list.find((x) => String(x.id) === String(id));
    guardSafeMode(() => {
      if (hiddenRoom('tv') || advancedOnly('tv')) return;
      toast(T('tstOpening', { name: c ? c.name : T('nav.tv') }));
      return bridge('openChannel', c ? c.id : id).then((ok) => { if (!ok) toast(T('tstChannelFail')); });
    }, c ? c.name : T('nav.tv'));
  }

  /* ══════════════════════════════════════════════════════════ night dim & display mode */
  const DM = { step: 0, surface: 'home', blackFallback: false };
  const ND = { open: false, idle: false, idleTimer: null, deepTimer: null, driftTimer: null, prevFocus: null };
  let blackFallbackEl = null;
  function showBlackFallback() {
    DM.blackFallback = true;
    if (!blackFallbackEl) {
      blackFallbackEl = document.createElement('div');
      blackFallbackEl.id = 'screen-off-fallback';
      blackFallbackEl.style.cssText = 'position:absolute;top:0;right:0;bottom:0;left:0;z-index:200;background:#000;cursor:none;';
      stage.appendChild(blackFallbackEl);
    }
    blackFallbackEl.hidden = false;
  }
  function hideBlackFallback() {
    DM.blackFallback = false;
    if (blackFallbackEl) blackFallbackEl.hidden = true;
  }
  function renderNightDim(now, ps) {
    if (!clock) return;
    const t = hm(now);
    $('#nd-time').textContent = t.text;
    $('#nd-ampm').textContent = t.suf;
    $('#nd-hijri').textContent = hijriText(now);
    if (ps) {
      if (ps.isIqama) {
        const nm = rowName(ps.prev.key, now);
        const iqMins = Math.max(1, Math.ceil(ps.iqamaRemMs / 60000));
        $('#nd-next').textContent = T('ndIqamaNow', { name: nm, n: N(iqMins) }, 'حان وقت صلاة ' + nm + ' · الإقامة بعد ' + N(iqMins) + ' د');
      } else {
        const nm = ps.next.key === 'third' ? T('lastThirdNight', null, 'الثلث الأخير من الليل') : rowName(ps.next.key, now);
        $('#nd-next').textContent = T('ndRemaining', { name: nm, time: hms(ps.next.t - now, false) }, 'المتبقي على ' + nm + ' : ' + hms(ps.next.t - now, false));
      }
      if (elNdProgFill) elNdProgFill.style.transform = 'scaleX(' + clamp(ps.progress, 0, 1).toFixed(3) + ')';
    }
    updateSleepUi();
  }
  function drift() {
    const el = $('#nd-drift');
    el.style.setProperty('--dx', Math.round((Math.random() * 2 - 1) * 240) + 'px');
    el.style.setProperty('--dy', Math.round((Math.random() * 2 - 1) * 120) + 'px');
  }
  function wakeNightDim() {
    const o = $('#night-dim-overlay');
    ND.idle = false;
    o.classList.remove('is-idle', 'is-deep');
    clearTimeout(ND.idleTimer);
    clearTimeout(ND.deepTimer);
    if (!ND.open) return;
    ND.idleTimer = setTimeout(() => {
      if (!ND.open || DF.open) return;
      ND.idle = true;
      o.classList.add('is-idle');
    }, 9000);
    ND.deepTimer = setTimeout(() => {
      if (!ND.open || DF.open) return;
      o.classList.add('is-deep');
    }, 5 * 60 * 1000);
  }
  /** Night Dim starts on the player, or on the first thing that may be played here. */
  function ndFocus(st, o) {
    return (st && st.active ? $('#nd-toggle') : firstUsable('.nd-qs', o)) || firstUsable('[data-focusable]', o);
  }
  function openNightDimLocal() {
    if (ND.open) return;
    invalidateFocusCache();
    if (MJ.open) closeMasjid();
    closeAllModals();
    closeDhikrFocus();
    clearMushafZen();
    ND.open = true;
    ND.idle = false;
    ND.prevFocus = Focus.cur;
    const o = $('#night-dim-overlay');
    ensureDomI18n(o);
    o.classList.add('is-open');
    o.setAttribute('aria-hidden', 'false');
    stage.classList.add('nd-open');
    if (P && clock) {
      const now = Date.now();
      const ps = prayerState(now);
      renderNightDim(now, ps);
      updatePrayerBanner(ps, now);
    }
    updateNdQuickLaunch();
    renderNowPlaying(audioState());
    drift();
    clearInterval(ND.driftTimer);
    ND.driftTimer = setInterval(() => { if (!paused) drift(); }, 30 * 60000);
    stopCardTimer();
    wakeNightDim();
    if (!paused) scheduleTick();
    const st = audioState();
    setFocus(ndFocus(st, o));
  }
  function closeNightDimLocal() {
    if (!ND.open) return;
    invalidateFocusCache();
    if (DF.open && DF.fromNightDim) closeDhikrFocus();
    ND.open = false;
    ND.idle = false;
    const o = $('#night-dim-overlay');
    o.classList.remove('is-open', 'is-idle', 'is-deep');
    o.setAttribute('aria-hidden', 'true');
    stage.classList.remove('nd-open');
    clearInterval(ND.driftTimer);
    clearTimeout(ND.idleTimer);
    clearTimeout(ND.deepTimer);
    const pf = ND.prevFocus;
    setFocus(pf && isUsable(pf) && inLayer(pf) ? pf : defaultFocus());
    if (!paused) scheduleTick();
    if (activeRoom === 'home') startCardTimer();
    else if (activeRoom === 'mushaf') wakeMushafZen();
    if (P && clock) updatePrayerBanner(cachedPrayerState(Date.now()).ps, Date.now());
  }
  function openNightDim() {
    openNightDimLocal();
    DM.step = 1;
    DM.surface = 'home';
    bridge('setDisplayMode', 1);
  }
  function closeNightDim(user) {
    if (!ND.open && DM.step === 0) return;
    closeNightDimLocal();
    DM.step = 0;
    DM.surface = 'home';
    bridge('setDisplayMode', 0, user);
  }
  function goScreenOff() {
    toast(T('tstScreenOff'), 3200);
    DM.step = 2;
    bridge('setDisplayMode', 2);
    const native = !!(window.TvBridge && typeof window.TvBridge.hasNativeAudio === 'function' && window.TvBridge.hasNativeAudio());
    if (!native) showBlackFallback();
  }
  function handleNdQuick(arg) {
    if (hiddenRoom(arg === 'mushaf' ? 'mushaf' : arg === 'sleep-adhkar' ? 'adhkar' : 'audio')) return;
    if (arg === 'mushaf') {
      toast(T('tstContinueMushaf'));
      me('resumeAudio');
      return;
    }
    if (arg === 'cairo' || arg === 'makkah') {
      const r = DATA.radios.find((x) => x.id === arg);
      if (r) {
        if (isRadioActive(r, audioState())) {
          transport('stop');
          toast(T('tstRadioStopped', null, 'تم إيقاف الإذاعة'));
        } else {
          startRadio(r);
        }
      }
      return;
    }
    if (arg === 'sleep-adhkar') {
      openDhikrFocus('sleep', { dim: true });
    }
  }

  /* ══════════════════════════════════════════════════════════ v3.0: Safe Mode PIN, Onboarding Wizard & Offline Mushaf */
  const OFFLINE = { cachedPages: 0, totalPages: 604, percent: 0, running: false, freeMB: 0, cacheMB: 0 };
  function syncOfflineStatus() {
    if (!hasBridge('getOfflineMushafStatus')) return Promise.resolve(null);
    return bridge('getOfflineMushafStatus').then((res) => {
      if (res && res.ok) {
        Object.assign(OFFLINE, res);
        updateOfflineBoxUi();
      }
      return res;
    });
  }
  function updateOfflineBoxUi() {
    const box = $('#offline-box');
    if (!box) return;
    const p = clamp((OFFLINE.cachedPages || 0) / (OFFLINE.totalPages || 604), 0, 1);
    box.style.setProperty('--p', p.toFixed(4));
    box.classList.toggle('is-busy', !!OFFLINE.running);
    box.classList.toggle('is-done', !OFFLINE.running && (OFFLINE.cachedPages || 0) >= (OFFLINE.totalPages || 604));
    const cnt = $('#offline-count-b'), pct = $('#offline-pct'), note = $('#offline-note');
    if (cnt) cnt.textContent = N(OFFLINE.cachedPages || 0);
    if (pct) pct.textContent = pctText(OFFLINE.percent || 0);
    if (note) {
      note.textContent = OFFLINE.running
        ? T('offlineBusy')
        : ((OFFLINE.cachedPages >= OFFLINE.totalPages)
          ? T('tstDlDone')
          : T('offlineSpace', { free: N(OFFLINE.freeMB || 0), cache: N(OFFLINE.cacheMB || 0) }));
    }
  }

  const PIN = { mode: 'verify', buf: '', onOk: null, label: '' };
  function renderPinDots(isErr) {
    const dots = $$('#pin-dots .pin-dot');
    dots.forEach((d, i) => {
      d.classList.toggle('is-filled', i < PIN.buf.length);
      d.classList.toggle('is-err', !!isErr);
    });
    const card = $('#pin-card');
    if (card) card.classList.toggle('is-err', !!isErr);
  }
  function openPinModal(mode, label, onOk) {
    if (!settingsAuthoritative && mode === 'set') {
      whenSettingsReady(() => openPinModal(mode, label, onOk));
      return;
    }
    PIN.request = (PIN.request || 0) + 1;
    PIN.first = '';
    PIN.busy = false;
    PIN.mode = mode || 'verify';
    PIN.buf = '';
    PIN.onOk = onOk || null;
    PIN.label = label || '';
    $('#pin-title').textContent = mode === 'set' ? (T('pinTitleSet') || 'اختر رمز حماية الأطفال (4 أرقام)') : (T('pinTitleEnter') || 'أدخل رمز الحماية (4 أرقام)');
    $('#pin-sub').textContent = label || (mode === 'set' ? (T('pinHintSet') || 'يُطلب هذا الرمز عند الخروج إلى يوتيوب أو التطبيقات الخارجية') : (T('pinHintEnter') || 'حماية الأطفال مفعّلة'));
    $('#pin-err').textContent = '';
    renderPinDots(false);
    openModal($('#pin-modal'));
  }
  async function hashPin(code, existing) {
    const crypto = window.crypto;
    if (!crypto || !crypto.subtle) throw new Error('Web Crypto unavailable');
    const hex = bytes => Array.from(bytes).map(v => ('0' + v.toString(16)).slice(-2)).join('');
    const salt = existing ? new Uint8Array(existing.split('.')[0].match(/../g).map(v => parseInt(v, 16))) : crypto.getRandomValues(new Uint8Array(16));
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 120000, salt }, key, 256);
    return hex(salt) + '.' + hex(new Uint8Array(bits));
  }
  function setBridgePin(code) {
    if (hasBridge('setParentPin')) window.TvBridge.setParentPin(code);
  }
  async function verifyParent(code) {
    if (S.safePinSet) return companionPost('/api/parent/verify', {}, code);
    return !!S.safePinHash && await hashPin(code, S.safePinHash) === S.safePinHash;
  }
  async function setProtection(enabled, code, previous, family) {
    const next = family || cloneSettings(S);
    if (capabilities().isRootedLg) {
      const body = Object.assign({}, next, { safeMode: enabled });
      delete body.safePinHash;
      delete body.safePinSet;
      if (code) body.safePin = code;
      if (!await companionPost('/api/settings', body, previous)) throw new Error('Settings rejected');
      next.safePinSet = true;
      next.safePinHash = '';
    } else if (code) next.safePinHash = await hashPin(code);
    if (enabled && !next.safePinSet && !next.safePinHash) throw new Error('Missing PIN');
    next.safeMode = enabled;
    if (!await saveSettings(true, next)) {
      if (enabled && capabilities().isRootedLg) {
        S.safeMode = S.safePinSet = true;
        updateSafeBadge();
        closeSettingsIfOpen();
      }
      throw new Error('Settings write failed');
    }
    if (!family) {
      S = next;
      rememberSettings();
      updateSafeBadge();
    }
    if (enabled) closeSettingsIfOpen();
    if (topModal() === $('#settings-modal')) renderSettings();
    if (!family) toast(T(enabled ? 'tstSafeOn' : 'tstSafeOff'));
    return true;
  }
  async function handlePinKey(arg) {
    if (PIN.busy || topModal() !== $('#pin-modal')) return;
    if (arg === 'cancel') { closeModal(); return; }
    if (arg === 'clear') { PIN.buf = PIN.buf.slice(0, -1); $('#pin-err').textContent = ''; renderPinDots(false); return; }
    if (!/^\d$/.test(arg) || PIN.buf.length >= 4) return;
    PIN.buf += arg;
    $('#pin-err').textContent = '';
    renderPinDots(false);
    if (PIN.buf.length < 4) return;
    const request = PIN.request, code = PIN.buf, setting = PIN.mode === 'set';
    if (setting && !PIN.first) {
      PIN.first = code;
      PIN.buf = '';
      $('#pin-sub').textContent = T('confirmPin');
      renderPinDots(false);
      return;
    }
    PIN.busy = true;
    try {
      const valid = setting ? PIN.first === code : await verifyParent(code);
      if (request !== PIN.request) return;
      if (!valid) {
        PIN.buf = PIN.first = '';
        if (setting) $('#pin-sub').textContent = T('pinSetPrompt');
        $('#pin-err').textContent = T('pinWrong');
        renderPinDots(true);
        return;
      }
      const fn = PIN.onOk, previous = PIN.previous;
      PIN.onCancel = null;
      closeModal();
      if (setting && !fn) await setProtection(true, code, previous);
      else if (fn) {
        if (!setting && S.safePinSet) setBridgePin(code);
        try { await fn(code); }
        finally { if (topModal() !== $('#settings-modal')) setBridgePin(''); }
      }
    } catch (_) { toast(T('pinUnavailable')); }
    finally { if (request === PIN.request) PIN.busy = false; }
  }
  function guardSafeMode(fn, label) {
    return new Promise(resolve => {
      whenSettingsReady(() => {
        const run = code => {
          try { return Promise.resolve(fn(code)).then(resolve, () => { toast(T('pinUnavailable')); resolve(false); }); }
          catch (_) { resolve(false); }
        };
        if (!S.safeMode) { run(); return; }
        if (topModal() === $('#pin-modal')) { resolve(false); return; }
        openPinModal('verify', label || T('pinHintEnter'), run);
        PIN.onCancel = () => resolve(false);
      });
    });
  }

  const WIZ = { step: 0 };
  function openWizard() {
    WIZ.step = 0;
    renderWizard();
    openModal($('#wizard-modal'));
  }
  function renderWizard() {
    const stepLabels = [
      T('wizStep1') || 'اللغة والوضع والمدينة',
      T('wizStep2') || 'تأكيد الساعة',
      T('wizStep3') || 'المظهر وطريقة الحساب',
      T('wizStep4') || 'التاريخ الهجري'
    ];
    $('#wiz-steps').innerHTML = stepLabels.map((lbl, i) =>
      '<li class="wiz-step' + (i < WIZ.step ? ' is-done' : i === WIZ.step ? ' is-cur' : '') + '">' +
      '<span class="wiz-step-num">' + (i < WIZ.step ? ic('check') : N(i + 1)) + '</span>' +
      '<span class="wiz-step-label">' + esc(lbl) + '</span></li>'
    ).join('');
    $('#wiz-meta').textContent = N(WIZ.step + 1) + ' / ' + N(4);
    const prevBtn = $('#wiz-prev');
    if (prevBtn) prevBtn.disabled = WIZ.step === 0;
    $('#wiz-next-lbl').textContent = WIZ.step === 3 ? (T('wizFinish') || 'ابدأ الاستخدام ✓') : (T('wizNext') || 'التالي');

    const body = $('#wiz-body');
    const c = city || { ar: 'القاهرة', countryAr: 'مصر', method: 'EGYPTIAN' };
    const now = Date.now();
    if (WIZ.step === 0) {
      const langs = (I18N && I18N.LANGS) ? I18N.LANGS : [{ code: 'ar', name: 'العربية' }];
      body.innerHTML =
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:12px;">' +
          '<h3 class="wiz-title" style="margin:0">' + esc(stepLabels[0]) + '</h3>' +
          '<button class="wiz-opt is-on' + (S.locationPending ? ' needs-city' : '') + '" style="min-height:64px;padding-block:10px;padding-inline:22px 84px;flex:none;" data-focusable data-zone="wiz" data-action="setCity">' + ic('pin') +
          '<span class="wiz-opt-text"><b style="font-size:21px">' + esc(cityLabel(c)) + '</b><small>' + esc(S.locationPending ? T('pickCityTitle') : T('cityLabel')) + '</small></span></button>' +
        '</div>' +
        '<div class="wiz-grid" style="--cols:5">' +
        langs.map((l) =>
          '<button class="wiz-opt' + (S.lang === l.code ? ' is-on' : '') + '" style="min-height:68px;padding-block:10px;padding-inline:16px 68px;" data-focusable data-zone="wiz" data-action="wizLang" data-arg="' + esc(l.code) + '">' +
          '<span class="wiz-opt-text"><b style="font-size:21px">' + esc(l.name) + '</b><small>' + esc(l.code.toUpperCase()) + '</small></span></button>'
        ).join('') +
        '</div>' +
        '<div class="wiz-mode-row">' +
          '<button class="wiz-mode-card' + (S.uiMode === 'simple' ? ' is-on' : '') + '" data-focusable data-zone="wiz" data-action="setUiMode" data-arg="simple">' + ic('home') +
          '<div><b>' + esc(T('uiSimple')) + '</b><small>' + esc(T('uiSimpleDesc')) + '</small></div></button>' +
          '<button class="wiz-mode-card' + (S.uiMode === 'advanced' ? ' is-on' : '') + '" data-focusable data-zone="wiz" data-action="setUiMode" data-arg="advanced">' + ic('sliders') +
          '<div><b>' + esc(T('uiAdvanced')) + '</b><small>' + esc(T('uiAdvancedDesc')) + '</small></div></button>' +
        '</div>';
    } else if (WIZ.step === 1) {
      const t = clock ? hm(now) : { text: '--:--', suf: '' };
      body.innerHTML =
        '<h3 class="wiz-title">' + esc(T('wizClockConfirm') || 'هل الساعة المحلية صحيحة الآن؟') + '</h3>' +
        '<div class="wiz-clock-big">' +
        '<div class="wiz-clock-time">' + esc(t.text) + (t.suf ? ' <small>' + esc(t.suf) + '</small>' : '') + '</div>' +
        '<p class="wiz-cap">' + esc(IS_TV ? T('wizClockHint') : T('wizClockHintDevice')) + '</p>' +
        '<div class="wiz-pills">' +
        [[-1, T('hourMinus1')], [0, T('tzAuto')], [1, T('hourPlus1')]].map((p) =>
          '<button class="wiz-pill' + ((S.tzAdjustHr | 0) === p[0] ? ' is-on' : '') + '" data-focusable data-zone="wiz" data-action="wizTz" data-arg="' + p[0] + '">' + esc(p[1]) + '</button>'
        ).join('') +
        '</div></div>';
    } else if (WIZ.step === 2) {
      body.innerHTML =
        '<h3 class="wiz-title">' + esc(T('wizStep3') || 'اختر المظهر وطريقة الحساب') + '</h3>' +
        '<div class="wiz-grid" style="--cols:3">' +
        THEMES.map((t) =>
          '<button class="wiz-opt' + (S.theme === t.id ? ' is-on' : '') + '" data-focusable data-zone="wiz" data-action="setTheme" data-arg="' + esc(t.id) + '">' +
          '<span class="th-swatch" style="--th-bg:' + t.bg + ';--th-ring:' + t.ring + ';--th-acc:' + t.acc + '"></span>' +
          '<span class="wiz-opt-text"><b>' + esc(themeLabel(t)) + '</b></span></button>'
        ).join('') +
        '<button class="wiz-opt" data-focusable data-zone="wiz" data-action="setMethod">' + ic('layers') +
        '<span class="wiz-opt-text"><b>' + esc(T('methodLabel') || 'طريقة الحساب') + '</b><small>' + esc(S.method ? methodName(S.method) : methodName(c.method)) + '</small></span></button>' +
        '</div>';
    } else {
      body.innerHTML =
        '<h3 class="wiz-title">' + esc(T('wizHijriConfirm') || 'هل التاريخ الهجري اليوم مطابق لبلدك؟') + '</h3>' +
        '<div class="wiz-hijri-big">' +
        '<div class="wiz-hijri-date">' + esc(clock ? hijriText(now) : '—') + '</div>' +
        '<p class="wiz-cap">' + esc(T('wizHijriHint') || 'اضبط التاريخ الهجري حسب رؤية الهلال في بلدك') + '</p>' +
        '<div class="wiz-pills">' +
        [-2, -1, 0, 1, 2].map((d) =>
          '<button class="wiz-pill' + ((S.hijriAdjust | 0) === d ? ' is-on' : '') + '" data-focusable data-zone="wiz" data-action="wizHijri" data-arg="' + d + '">' + esc(N((d > 0 ? '+' : '') + d)) + '</button>'
        ).join('') +
        '</div></div>';
    }
    invalidateFocusCache();
    requestAnimationFrame(() => { if (topModal() === $('#wizard-modal')) setFocus(wizardFocusTarget(), { noScroll: true }); });
  }
  /**
   * The wizard's safe first focus: the step's active choice (the chosen language, "Automatic (0)", the current
   * theme, today's Hijri offset) — never "−1 hour" or "−2" by position — else Next.
   */
  function wizardFocusTarget() {
    if (WIZ.step === 0 && S.locationPending) return $('#wiz-body [data-action="setCity"]');
    const on = WIZ.step === 0
      ? ($('#wiz-body [data-action="wizLang"].is-on') || $('#wiz-body [data-action="wizLang"]'))
      : $('#wiz-body .is-on');
    if (on && isUsable(on)) return on;
    const nx = $('#wiz-next');
    return (nx && isUsable(nx)) ? nx : firstUsable('#wiz-body [data-focusable]');
  }
  function stepWizard(delta) {
    if (S.locationPending && WIZ.step === 0 && +delta > 0) { pickCity(); return; }
    const next = WIZ.step + (+delta || 0);
    if (next < 0) return;
    if (next >= 4) {
      S.wizardDone = true;
      S.wizardPending = false;
      saveSettings();
      closeModal();
      toast(T('tstSaved'));
      return;
    }
    WIZ.step = next;
    renderWizard();
  }

  /* ══════════════════════════════════════════════════════════ modals: picker & settings */
  function openModal(el) {
    // Opening a layer under a stationary pointer can fire mouseover without
    // a mouse move. Keep the dialog's chosen focus until the pointer moves.
    pointerEnabled = false;
    invalidateFocusCache();
    ensureDomI18n(el);
    if (!el._iconsHydrated) { hydrateIcons(el); el._iconsHydrated = true; }
    if (modalStack.indexOf(el) < 0) { el._prevFocus = Focus.cur; modalStack.push(el); }
    // #reading-modal keeps its CSS z-index (96, above Masjid / post-Adhan); modals opened over it go higher
    el.style.zIndex = el.id === 'reading-modal' ? '' : String((RM.open ? 100 : 80) + modalStack.length * 2);
    clearMushafZen();
    el.classList.add('is-open');
    el.setAttribute('aria-hidden', 'false');
    stopCardTimer();
    const before = Focus.cur;
    requestAnimationFrame(() => {
      // On a busy device this frame comes late: the page may be closed by then, or a control in it already chosen.
      if (topModal() !== el || (Focus.cur !== before && el.contains(Focus.cur) && isUsable(Focus.cur))) return;
      setFocus(defaultFocus());
    });
  }
  function closeModal() {
    const el = modalStack.pop();
    if (!el) return;
    invalidateFocusCache();
    el.classList.remove('is-open');
    el.style.zIndex = '';
    el.setAttribute('aria-hidden', 'true');
    if (el.id === 'suhoor-modal' && activeSuhoor) suhoorAction('dismiss');
    if (el.id === 'picker-modal' && PK.tag.indexOf('pair:') === 0) { // Back or X on "let this phone control the TV?" means no
      const id = PK.tag.slice(5);
      PK.tag = '';
      clearTimeout(pairTimer);
      companionPost('/api/pair/decide', { id, allow: false });
    }
    if (el.id === 'pin-modal') {
      PIN.request++;
      if (PIN.onCancel) PIN.onCancel();
      PIN.onCancel = PIN.onOk = null;
      PIN.buf = PIN.first = PIN.previous = '';
    }
    if (el.id === 'settings-modal') { stopPreview(); setBridgePin(''); }
    if (el.id === 'reading-modal') onReadingClosed();
    const pf = el._prevFocus;
    setFocus(pf && isUsable(pf) && inLayer(pf) ? pf : defaultFocus(), { noScroll: !IS_TV });
    // Pointer dismissal must restore the keyboard target too, including a scrolled Settings opener.
    if (el.id === 'tv-picker-modal' && !IS_TV && Focus.cur && isUsable(Focus.cur) && inLayer(Focus.cur)) {
      Focus.cur.focus({ preventScroll: true });
    }
    // Restore the opener first so renderSettings can find it again after replacing the controls.
    if (el.id === 'books-modal' && topModal() === $('#settings-modal')) renderSettings();
    if (topModal() === $('#reading-modal')) { startCardTimer(); wakeReadingControls(); }
    if (!modalStack.length && activeRoom === 'home' && !ND.open) startCardTimer();
    if (!modalStack.length && activeRoom === 'mushaf' && !ND.open) wakeMushafZen();
    if (!modalStack.length) document.dispatchEvent(new CustomEvent('itv:modals-closed'));
  }
  function closeAllModals() { while (modalStack.length) closeModal(); }

  const PK = { items: [], onPick: null, holdUntil: 0, tag: '', options: null, parents: [] };
  function openPicker(o) {
    if (topModal() !== $('#picker-modal')) PK.parents = [];
    PK.options = o;
    PK.holdUntil = o.holdMs ? Date.now() + o.holdMs : 0;
    PK.tag = o.tag || '';
    PK.items = o.items;
    PK.onPick = o.onPick;
    $('#picker-title').textContent = o.title;
    $('#picker-sub').textContent = o.sub || '';
    const grid = $('#picker-grid');
    grid.classList.toggle('is-surah-index', !!o.surahIndex);
    grid.style.setProperty('--cols', o.cols || 4);
    grid.innerHTML = o.items.map((it, i) =>
      '<button class="pk-item' + (it.selected ? ' is-selected' : '') + '" data-focusable data-zone="pk" data-action="pickerPick" data-arg="' + i + '">' +
      (it.num != null ? '<span class="pk-num"><span>' + N(it.num) + '</span></span>' : '') +
      '<span class="pk-text"><b>' + esc(it.label) + '</b>' + (it.sub ? '<small>' + esc(it.sub) + '</small>' : '') + '</span></button>').join('');
    $('#picker-scroll').scrollTop = 0;
    invalidateFocusCache();
    const pm = $('#picker-modal');
    if (topModal() === pm) setFocus(defaultFocus()); else openModal(pm);
  }
  // A phone on the home network asks to control this TV. OK presses in the first second and a bit belong to whatever
  // was on screen before, so they do not answer.
  let pairTimer = null;
  function closePairRequest(id) {
    clearTimeout(pairTimer);
    if (PK.tag === 'pair:' + id && topModal() === $('#picker-modal')) { PK.tag = ''; closeModal(); }
  }
  function showPairRequest(req) {
    if (!req || !req.id) return;
    closeAllModals(); closeNightDim(); closeDhikrFocus();
    if (MJ.open) closeMasjid();
    openPicker({
      title: T('pairAsk'), sub: req.name ? '\u2068' + req.name + '\u2069 · ' + T('pairAskSub') : T('pairAskSub'), cols: 2, tag: 'pair:' + req.id, holdMs: 1200,
      items: [{ label: T('pairAllow'), allow: true }, { label: T('pairDeny'), allow: false }],
      onPick: (it) => {
        clearTimeout(pairTimer);
        companionPost('/api/pair/decide', { id: req.id, allow: it.allow === true })
          .then((ok) => toast(T(!ok ? 'pairExpired' : it.allow ? 'pairDone' : 'pairDenied')));
      }
    });
    clearTimeout(pairTimer);
    pairTimer = setTimeout(() => closePairRequest(req.id), Math.max(1000, Math.min(60000, +req.ms || 60000)));
  }
  function pickerPick(i) {
    const it = PK.items[+i], fn = PK.onPick;
    if (!it || Date.now() < PK.holdUntil) return;
    if (it.drill) { PK.parents.push({ options: PK.options, index: +i }); fn(it); return; }
    PK.tag = '';
    closeModal();
    if (fn) fn(it);
  }

  function currentSurahNum() {
    const st = M.st || mushafState();
    const a = st && st.activeAyah;
    if (a && a.surah) return +a.surah;
    const f = spreadVerses()[0];
    return f ? +f.surah : 1;
  }
  function surahItems(selected) {
    return DATA.surahs.map((s) => ({ num: +s.num, label: surahName(s.num) || s.name, sub: [s.type ? T(s.type === 'مدنية' ? 'madani' : 'makki', null, s.type) : '', s.ayahs ? T('ayahsN', { n: N(s.ayahs) }, N(s.ayahs) + ' آية') : '', s.startPage ? T('pageAbbr', { n: N(s.startPage) }, 'ص ' + N(s.startPage)) : ''].filter(Boolean).join(' · '), selected: +s.num === selected, value: +s.num }));
  }
  function pickSurah() {
    openPicker({ title: T('surahIndex', null, 'فهرس السور'), sub: T('surahIndexSub', null, 'اختر سورة لفتح صفحتها في المصحف'), cols: 5, surahIndex: true, items: surahItems(currentSurahNum()), onPick: (it) => me('goToSurah', it.value) });
  }
  function pickJuz() {
    const cur = (M.st && M.st.juzNumber) || 1;
    openPicker({
      title: T('juzIndex', null, 'أجزاء القرآن الكريم'), sub: T('juzIndexSub', null, 'ثلاثون جزءاً'), cols: 5,
      items: DATA.juz.map((p, i) => ({ num: i + 1, label: T('mushafJuzN', { n: S.lang === 'ar' ? JUZ_ORD[i] : N(i + 1) }, 'الجزء ' + JUZ_ORD[i]), sub: T('juzStartsAt', { n: N(p) }, 'يبدأ من صفحة ' + N(p)), selected: i + 1 === cur, value: i + 1 })),
      onPick: (it) => me('goToJuz', it.value)
    });
  }
  function reciterItems(selected, mushafOnly) {
    const list = mushafOnly ? DATA.reciters.filter((r) => !!r.everyayahFolder) : DATA.reciters;
    return list.map((r) => ({ label: reciterName(r), sub: reciterStyle(r), selected: r.id === selected, value: r.id }));
  }
  function pickReciter() {
    const st = M.st || mushafState();
    openPicker({
      title: T('mushafReciterLabel') || 'قارئ المصحف', sub: T('mushafReciterSub', null, 'تُتلى الآيات بصوت القارئ مع تظليل الآية'), cols: 3, items: reciterItems(st && st.reciterId, true),
      onPick: (it) => { me('setReciter', it.value); S.mushafReciter = it.value; saveSettings(); }
    });
  }

  /* ══════════════════════════════════════════════════════════ v3.5: Khatmah & Masjid Board */
  let khSaveTimer = null;
  function juzForPage(p) {
    const jp = DATA.juz || [];
    let j = 1;
    for (let i = 0; i < jp.length; i++) {
      if (jp[i] <= p) j = i + 1;
      else break;
    }
    return j;
  }
  function updateKhatmahBadge() {
    const el = $('#khatmah-pill-txt');
    if (!el) return;
    const stats = khatmahStats();
    el.textContent = T('khatmahPill', { done: N(stats.readCount), total: N(stats.total) });
    if (el.parentNode && el.parentNode.setAttribute) el.parentNode.setAttribute('aria-label', el.textContent);
  }
  let khResetArmed = false, khResetTimer = null;
  function juzEndPage(j) {
    const jp = DATA.juz || [];
    if (j >= 30) return 604;
    return Math.max(1, (jp[j] || 605) - 1);
  }
  function khatmahStats() {
    return ME && ME.getKhatmahStats ? ME.getKhatmahStats() : { readCount: 0, total: 604, currentPage: 1 };
  }
  function readPageSet() {
    // The engine writes this snapshot synchronously with each page change.
    let prefs = savedMushafPrefs;
    try {
      const recent = JSON.parse(localStorage.getItem('itv.mushaf.position') || 'null');
      if (recent && (!prefs || recent.updatedAt > (prefs.updatedAt || 0) || !prefs.readPages)) prefs = recent;
    } catch (_) {}
    return new Set(prefs && Array.isArray(prefs.readPages) ? prefs.readPages : []);
  }
  let markingPages = false;
  function syncReadJuz() {
    const pages = readPageSet();
    const done = [];
    for (let j = 1; j <= 30; j++) {
      let page = DATA.juz[j - 1];
      while (page <= juzEndPage(j) && pages.has(page)) page++;
      if (page > juzEndPage(j)) done.push(j);
    }
    S.khatmah.doneJuz = done;
  }
  function markRange(first, last, read) {
    markingPages = true;
    try {
      const pages = readPageSet();
      for (let p = first; p <= last; p++) if (pages.has(p) !== read) ME.markPageRead(p, read);
    } finally { markingPages = false; }
    syncReadJuz();
  }
  function confirmThrough(page) {
    openPicker({ title: T('markThrough') + ' · ' + T('mushafPageN', { n: N(page) }),
      sub: T('confirmPages', { n: N(page) }), cols: 2,
      items: [{ label: T('pinCancel'), selected: true }, { label: T('markThrough'), confirm: true }],
      onPick: item => {
        if (!item.confirm) return;
        ME.markPagesReadUpTo(page);
        syncReadJuz();
        saveSettings();
        if (topModal() === $('#khatmah-modal')) renderKhatmah();
      } });
  }
  function trackKhatmahPage(page) {
    const p = clamp(page | 0, 1, 604);
    const prev = S.khatmah.lastPage;
    const stats = khatmahStats();
    if (prev === p && M.readCount === stats.readCount) return;
    const jumped = M.reportedSpread && p > prev + 4 && !M.st.playing && !topModal() && activeRoom === 'mushaf';
    M.readCount = stats.readCount;
    S.khatmah.lastPage = p;
    syncReadJuz();
    updateKhatmahBadge();
    if (jumped && stats.readCount < p - 1) confirmThrough(p - 1);
    clearTimeout(khSaveTimer);
    khSaveTimer = setTimeout(() => { saveSettings(); }, 2500);
  }
  function renderKhatmah() {
    const kh = S.khatmah || { doneJuz: [], lastPage: 1 };
    const doneSet = new Set(kh.doneJuz || []);
    const stats = khatmahStats();
    const curJuz = juzForPage(kh.lastPage || 1);
    const meta = $('#kh-meta');
    if (meta) {
      // the templates carry the literal 604 / 30: show them in the Digits setting too; RTL joins with a dash, never
      // " · " beside an Arabic-Indic digit (the dot reads as the digit zero ٠)
      const prog = T('khatmahProgress', { page: N(kh.lastPage || 1), juz: N(curJuz) }).replace('604', N(604));
      const juzDone = N(stats.readCount) + '/' + N(stats.total) + ' ' + T('pagesWord');
      meta.textContent = prog + (isRtlLang() ? '  —  ' : '  ·  ') + juzDone;
    }
    const fill = $('#kh-fill');
    if (fill) fill.style.setProperty('--p', (stats.readCount / stats.total).toFixed(4));
    const grid = $('#kh-grid');
    if (!grid) return;
    const jp = DATA.juz || [];
    grid.innerHTML = Array.from({ length: 30 }, (_, i) => {
      const n = i + 1;
      const on = doneSet.has(n);
      const isCur = n === curJuz;
      const startP = jp[i] || 1;
      return '<button class="kh-juz' + (on ? ' is-done' : '') + (isCur ? ' is-cur' : '') + '" data-focusable data-zone="khatmah" data-action="khToggle" data-arg="' + n + '">' +
        '<b>' + esc(T('juzWord') + ' ' + N(n)) + '</b>' +
        '<small>' + (on ? '✓' : esc(isCur ? T('currentWord') : T('pageAbbr', { n: N(startP) }))) + '</small></button>';
    }).join('');
    invalidateFocusCache();
    updateKhatmahBadge();
    if (window.RamadanMode && typeof window.RamadanMode.refresh === 'function') window.RamadanMode.refresh();
  }
  function openKhatmah() {
    renderKhatmah();
    openModal($('#khatmah-modal'));
  }
  /* ── v5.3: Qibla bearing (Prayer.qiblaInfo) for the Masjid Board and Settings ── */
  const QIBLA_WORD = { ar: 'القبلة', en: 'Qibla', fr: 'Qibla', tr: 'Kıble', ur: 'قبلہ', id: 'Kiblat', bn: 'কিবলা',
    ms: 'Kiblat', ru: 'Кибла', de: 'Qibla', zh: 'Qibla', es: 'Alquibla', fa: 'قبله', hi: 'क़िबला', sw: 'Kibla' };
  function qiblaData() {
    if (!P || !city || typeof P.qiblaInfo !== 'function') return null;
    try { return P.qiblaInfo(city.lat, city.lng); } catch (e) { return null; }
  }
  /** A tiny crisp compass: north tick on top, the needle rotated to the exact bearing (SVG attribute, CSP-safe). */
  function qiblaCompassSvg(deg) {
    const r = Math.round(deg * 10) / 10;
    return '<svg class="qibla-compass" viewBox="0 0 48 48" aria-hidden="true" focusable="false">' +
      '<circle class="qc-ring" cx="24" cy="24" r="20.5"/>' +
      '<path class="qc-ticks" d="M24 4.5v4M24 39.5v4M4.5 24h4M39.5 24h4"/>' +
      '<path class="qc-north" d="M24 .8l2.6 4.2h-5.2z"/>' +
      '<g transform="rotate(' + r + ' 24 24)"><path class="qc-tail" d="M24 24v13"/><path class="qc-needle" d="M24 7l5.4 15.6L24 19.6l-5.4 3z"/></g>' +
      '<circle class="qc-hub" cx="24" cy="24" r="2.6"/></svg>';
  }
  /** "القبلة ١٣٦° جنوب شرق" in Arabic, "Qibla 136° SE" elsewhere: one language, in the digits the user chose. */
  function qiblaTextHtml(q) {
    const word = TT('qiblaWord', QIBLA_WORD[S.lang] || QIBLA_WORD.en);
    const dirName = q.idx != null ? TT('cmp' + q.idx, S.lang === 'ar' ? q.ar : q.en) : (S.lang === 'ar' ? q.ar : q.en);
    if (S.lang === 'ar') return '<bdi class="qb-ar">' + esc(word + ' ' + N(q.rounded) + '° ' + dirName) + '</bdi>';
    return '<bdi class="qb-word">' + esc(word) + '</bdi> <bdi class="qb-latin">' + esc(N(q.rounded) + '° ' + dirName) + '</bdi>';
  }
  function qiblaBadgeHtml(q = qiblaData()) {
    if (!q) return '';
    if (q.nearMakkah) return '<span class="qibla-badge"><span class="qb-text">' + esc(T('qibla.inMakkah')) + '</span></span>';
    return '<span class="qibla-badge">' + qiblaCompassSvg(q.deg) + '<span class="qb-text">' + qiblaTextHtml(q) + '</span></span>';
  }
  const MJ_CACHE = {
    els: null,
    citySig: '', dateSig: '', clockMinSig: '', secText: '', nextLabel: '', nextCount: '', iqamaSig: '', gridSig: '', qiblaSig: ''
  };
  function masjidEls() {
    if (MJ_CACHE.els) return MJ_CACHE.els;
    MJ_CACHE.els = {
      city: $('#mj-city'),
      date: $('#mj-date'),
      clock: $('#mj-clock'),
      sec: $('#mj-sec'),
      ampm: $('#mj-ampm'),
      nextLabel: $('#mj-next-label'),
      nextCount: $('#mj-next-count'),
      iqama: $('#mj-iqama'),
      grid: $('#mj-grid'),
      qibla: $('#mj-qibla')
    };
    return MJ_CACHE.els;
  }
  function openMasjid() {
    if (MJ.open) return;
    invalidateFocusCache();
    closeAllModals();
    closeNightDim();
    closeDhikrFocus();
    MJ.prevFocus = Focus.cur;
    MJ.open = true;
    const ov = $('#masjid-overlay');
    if (ov) {
      ensureDomI18n(ov);
      ov.hidden = false;
      ov.setAttribute('aria-hidden', 'false');
      ov.classList.add('is-open');
      if (!ov._iconsHydrated) { hydrateIcons(ov); ov._iconsHydrated = true; }
    }
    stopCardTimer();
    const now = Date.now();
    renderMasjid(now, P && clock ? cachedPrayerState(now).ps : null);
    scheduleTick();
    requestAnimationFrame(() => { if (MJ.open && !topModal()) setFocus($('#mj-exit'), { noScroll: true }); });
  }
  function closeMasjid() {
    if (!MJ.open) return;
    invalidateFocusCache();
    MJ.open = false;
    const ov = $('#masjid-overlay');
    if (ov) {
      ov.classList.remove('is-open');
      ov.setAttribute('aria-hidden', 'true');
      ov.hidden = true;
    }
    if (activeRoom === 'home') startCardTimer();
    scheduleTick();
    setFocus(MJ.prevFocus && isUsable(MJ.prevFocus) ? MJ.prevFocus : defaultFocus(), { noScroll: true });
  }
  /** Cairo rooftops behind Home and the Masjid board, when Settings asks for it. Phones and the live wallpaper keep their own. */
  function paintScene(now) {
    const on = S.homeScene === 'cairo' && !!(window.HomeScene && P && clock) && !isWallpaperSurface &&
      !stage.classList.contains('is-mobile-portrait');
    let slot = '';
    if (on) {
      const d = daySchedule(now);
      // Until the Isha of a night that crosses midnight, the evening in progress is yesterday's.
      slot = window.HomeScene.slotAt(now, now < d.Tm[5] ? d.Tm : d.T0);
      document.documentElement.dataset.scene = 'cairo';
    } else document.documentElement.removeAttribute('data-scene');
    [[$('#home-scene'), 'home', true], [$('#mj-scene'), 'board', MJ.open]].forEach(([el, id, seen]) => {
      const want = seen ? slot : '';
      if (!el || (el._slot === undefined ? '' : el._slot) === want) return;
      el._slot = want;
      el.innerHTML = want === '' ? '' : window.HomeScene.svg(want, id);
    });
  }
  /** Under the board's times: the morning or evening adhkar, one after the other, each long enough to be read. */
  function renderMasjidDhikr(now) {
    const box = $('#mj-dhikr');
    if (!box) return;
    const g = P && !hiddenRoom('adhkar') && DATA.adhkar.find((x) => x.id === defaultGroup());
    const items = (g && g.items) || [];
    box.hidden = !items.length;
    if (!items.length) return;
    const readMs = (it) => clamp(10 + it.text.length * .13, 20, 60) * 1000;
    if (g.id !== MJ.dkGroup) { MJ.dkGroup = g.id; MJ.dkIdx = 0; MJ.dkUntil = 0; }
    else if (now >= MJ.dkUntil) { MJ.dkIdx = (MJ.dkIdx + 1) % items.length; MJ.dkUntil = 0; }
    const it = items[MJ.dkIdx];
    // A turn never lasts over a minute: a later end means the clock was set back.
    if (!MJ.dkUntil || MJ.dkUntil - now > 60000) MJ.dkUntil = now + readMs(it);
    const sig = [g.id, MJ.dkIdx, S.lang, S.digits, stage.classList.contains('is-mobile-portrait')].join('|');
    if (sig === MJ.dkSig) return;
    MJ.dkSig = sig;
    $('#mj-dk-title').textContent = dataText('adhkar', g, 'title', RAW.ADHKAR_GROUPS);
    $('#mj-dk-ref').textContent = it.ref || '';
    const count = $('#mj-dk-count'), text = $('#mj-dk-text');
    count.hidden = !(it.count > 1);
    count.textContent = N(it.count) + '×';
    text.textContent = it.text;
    text.style.fontSize = '';
    // The strip keeps one height, so the board never moves; a long dhikr is set smaller.
    for (let px = 44; !stage.classList.contains('is-mobile-portrait') && px >= 26; px -= 2) {
      text.style.fontSize = px + 'px';
      if (text.scrollHeight <= text.clientHeight) break;
    }
  }
  const AR_GMON = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const MJ_KEYS = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];
  function renderMasjid(now, ps) {
    if (!MJ.open || !clock) return;
    paintScene(now);
    renderMasjidDhikr(now);
    const els = masjidEls();
    const c = city || { ar: 'القاهرة', countryAr: 'مصر', en: 'Cairo', countryEn: 'Egypt' };
    const cityText = cityLabel(c);
    if (cityText !== MJ_CACHE.citySig) {
      MJ_CACHE.citySig = cityText;
      if (els.city) els.city.textContent = cityText;
    }
    if (els.qibla) {
      const qSig = (c.lat || '') + ',' + (c.lng || '') + '|' + S.lang + '|' + S.digits;
      if (qSig !== MJ_CACHE.qiblaSig) {
        MJ_CACHE.qiblaSig = qSig;
        const qHtml = qiblaBadgeHtml();
        els.qibla.innerHTML = qHtml;
        els.qibla.hidden = !qHtml;
      }
    }
    const w = displayWall(now);
    const minKey = Math.floor(now / 60000);
    const dateSig = minKey + '|' + S.lang + '|' + S.digits + '|' + (S.hijriAdjust | 0) + '|' + (S.tzAdjustHr | 0);
    if (dateSig !== MJ_CACHE.dateSig) {
      MJ_CACHE.dateSig = dateSig;
      if (els.date) {
        // RTL: a dash, never " · " beside Arabic-Indic digits (the dot reads as the digit zero ٠)
        els.date.textContent = hijriText(now) + (isRtlLang() ? '  —  ' : '  ·  ') + gregText(w, true);
      }
    }
    const s = w.getUTCSeconds();
    const secText = ':' + N(pad(s));
    if (secText !== MJ_CACHE.secText) {
      MJ_CACHE.secText = secText;
      setText(els.sec, secText);
    }
    const clockMinSig = minKey + '|' + (S.clock24 ? '24' : '12') + '|' + S.digits + '|' + S.lang + '|' + (S.tzAdjustHr | 0);
    if (clockMinSig !== MJ_CACHE.clockMinSig) {
      MJ_CACHE.clockMinSig = clockMinSig;
      let h = w.getUTCHours();
      const m = w.getUTCMinutes();
      let suf = '';
      if (!S.clock24) {
        suf = h < 12 ? T('clockAm', null, 'AM') : T('clockPm', null, 'PM');
        h = h % 12 || 12;
      }
      if (els.clock) els.clock.textContent = N((S.clock24 ? pad(h) : h) + ':' + pad(m));
      if (els.ampm) els.ampm.textContent = suf;
    }
    if (!ps) return;
    const isThird = ps.next.key === 'third';
    const nextName = isThird
      ? ((I18N && I18N.prayerName) ? I18N.prayerName('third', false) : 'الثلث الأخير')
      : rowName(ps.next.key, now);
    const nextLbl = isThird
      ? T('remainingTo', { name: nextName })
      : ((T('masjidNextLabel') || 'الصلاة القادمة') + ': ' + nextName);
    if (nextLbl !== MJ_CACHE.nextLabel) {
      MJ_CACHE.nextLabel = nextLbl;
      if (els.nextLabel) els.nextLabel.textContent = nextLbl;
    }
    const nextCnt = hms(Math.max(0, ps.next.t - now), true);
    if (nextCnt !== MJ_CACHE.nextCount) {
      MJ_CACHE.nextCount = nextCnt;
      setText(els.nextCount, nextCnt);
    }
    if (els.iqama) {
      const iqMin = iqamaOf(ps.prev.key);
      const iqAt = iqMin > 0 ? ps.prev.t + iqMin * 60000 : 0;
      if (iqAt > now && now >= ps.prev.t) {
        const iqTxt = T('iqamaAfter', { time: hms(iqAt - now, true) });
        if (MJ_CACHE.iqamaSig !== iqTxt) {
          MJ_CACHE.iqamaSig = iqTxt;
          els.iqama.hidden = false;
          els.iqama.textContent = iqTxt;
        }
      } else if (MJ_CACHE.iqamaSig !== '__off__') {
        MJ_CACHE.iqamaSig = '__off__';
        els.iqama.hidden = true;
      }
    }
    const grid = els.grid;
    const ds = daySchedule(now);
    const times = ds && Array.isArray(ds.T0) ? ds.T0 : null;
    if (grid && times) {
      const rowMap = new Map((Array.isArray(ps.rows) ? ps.rows : []).map((r) => [r.key, r.t]));
      const resolvedTimes = MJ_KEYS.map((k, idx) => (rowMap.has(k) ? rowMap.get(k) : times[idx]));
      const highlightKey = (ps.next && ps.next.key !== 'third') ? ps.next.key : '';
      const gridSig = ds.key + '|' + highlightKey + '|' + S.lang + '|' + S.digits + '|' + (S.clock24 ? '1' : '0') + '|' + (S.tzAdjustHr | 0) +
        '|' + iqamaOf('fajr') + ',' + iqamaOf('dhuhr') + ',' + iqamaOf('asr') + ',' + iqamaOf('maghrib') + ',' + iqamaOf('isha') +
        '|' + resolvedTimes.join(',');
      if (gridSig !== MJ_CACHE.gridSig) {
        MJ_CACHE.gridSig = gridSig;
        grid.innerHTML = MJ_KEYS.map((k, idx) => {
          const t = resolvedTimes[idx];
          const ft = hm(t);
          const isNext = highlightKey === k;
          const iq = iqamaOf(k);
          return '<div class="mj-cell' + (isNext ? ' is-next' : '') + '">' +
            '<span class="mj-name">' + esc(rowName(k, now)) + '</span>' +
            '<strong class="mj-time"><span>' + esc(ft.text) + '</span>' + (ft.suf ? '<small>' + esc(ft.suf) + '</small>' : '') + '</strong>' +
            (iq > 0 ? '<span class="mj-iq">' + esc(TT('masjidIqamaLabel') + ' +' + N(iq)) + '</span>' : '<span class="mj-iq">&nbsp;</span>') +
            '</div>';
        }).join('');
      }
    }
  }
  function pickRepeat() {
    const cur = (M.st && M.st.repeatMode) || 'off';
    const items = [
      ['off', T('repeat.off', null, 'إيقاف'), T('repeat.offSub', null, 'تلاوة متصلة')],
      ['ayah3', T('repeat.ayah3', null, 'تكرار الآية ٣×'), T('repeat.ayah3Sub', null, 'كل آية ثلاث مرات')],
      ['ayahInf', T('repeat.ayahInf', null, 'تكرار مستمر'), T('repeat.ayahInfSub', null, 'الآية نفسها حتى الإيقاف')],
      ['page', T('repeat.page'), T('mushafPageN', { n: N((M.st && M.st.activeAyah && M.st.activeAyah.page) || (M.st && M.st.rightPage) || 1) })],
      ['spread', T('repeat.spread'), T('repeat.pageSub')],
      ['range5', T('hifzRangeBtn') || 'تكرار نطاق (٥ آيات)', T('repeat.range5Sub', { n: N(5) }, 'يبدأ من الآية الحالية ويكرر ٥ آيات للحفظ')],
      ['hifzHide', M.hifzHidden ? (T('hifzShowText') || 'إظهار النص') : (T('hifzHideText') || 'إخفاء النص للاختبار'), T('repeat.hideSub', null, 'اختبر حفظك ثم اضغط OK للإظهار')],
      ['juzAmma', T('repeat.juzAmma', null, 'مراجعة جزء عمّ'), T('repeat.juzAmmaSub', { p: N(582) }, 'الانتقال مباشرة إلى سورة النبأ (ص ٥٨٢)')]
    ].filter(r => r[0] !== 'spread' || (M.st && M.st.leftPage)).map((r) => ({ label: r[1], sub: r[2], value: r[0], selected: r[0] === cur || (r[0] === 'range5' && cur === 'range') }));
    openPicker({
      title: T('hifzModeTitle') || 'التكرار والتحفيظ', sub: T('hifzModeSub', null, 'لمراجعة الآيات وتثبيت الحفظ'), cols: 3, items,
      onPick: (it) => {
        if (it.value === 'range5') {
          const rows = spreadVerses();
          const startRef = cursorVerse() || (M.st && (M.st.playingAyah || M.st.activeAyah)) || rows[0];
          if (startRef && ME && typeof ME.setHifzRange === 'function') {
            const startVid = startRef.verseId || (RAW.surahAyahToVerseId ? RAW.surahAyahToVerseId(startRef.surah, startRef.ayah) : 0);
            const endVid = startVid ? Math.min(6236, startVid + 4) : 0;
            const endRef = endVid && RAW.verseIdToSurahAyah ? RAW.verseIdToSurahAyah(endVid) : null;
            if (endRef) {
              ME.setHifzRange(startRef, Object.assign({ verseId: endVid }, endRef));
              toast(T('tstRange5'));
            }
          }
        } else if (it.value === 'hifzHide') {
          toggleHifzHide();
        } else if (it.value === 'juzAmma') {
          me('goToJuz', 30);
          toast(T('tstJuzAmma'));
        } else {
          me('setRepeatMode', it.value);
        }
      }
    });
  }
  function toggleHifzHide(force) {
    M.hifzHidden = force != null ? !!force : !M.hifzHidden;
    const bk = bookEl();
    if (bk) bk.classList.toggle('is-hifz-hidden', M.hifzHidden);
    if (M.tafsirOpen) syncTafsir();
    const btn = $('#m-hifz-hide');
    if (btn) {
      btn.classList.toggle('is-on', M.hifzHidden);
      const b = $('b', btn);
      if (b) b.textContent = M.hifzHidden ? (T('hifzShowText') || 'إظهار النص') : (T('hifzHideText') || 'إخفاء للحفظ');
    }
  }

  /* settings */
  function setRow(label, hint, controls, wide, ctlId) {
    return '<div class="set-row' + (wide ? ' wide' : '') + '"><div class="set-label">' + label + (hint ? '<small>' + hint + '</small>' : '') + '</div><div class="set-controls"' + (ctlId ? ' id="' + ctlId + '"' : '') + '>' + controls + '</div></div>';
  }
  function setBtn(action, arg, text, icon, on, id) {
    return '<button class="set-btn' + (on ? ' is-on' : '') + '"' + (id ? ' id="' + id + '"' : '') + ' data-focusable data-zone="set" data-action="' + action + '" data-act="' + action + '" data-arg="' + esc(arg) + '">' + (icon ? ic(icon) : '') + '<span>' + esc(text) + '</span></button>';
  }
  let suhoorTimer, activeSuhoor;
  function showSuhoorControls(alarm) {
    const modal = $('#suhoor-modal');
    activeSuhoor = alarm || activeSuhoor || {};
    const at = activeSuhoor.imsakMs || (activeSuhoor.fajrMs && activeSuhoor.fajrMs - 600000);
    $('#suhoor-message').textContent = at ? T('rm.suhoor', { time: window.__ISLAMIC_APP__.v53.fmtTime(at) }) : T('rmSuhoorOn');
    if (topModal() !== modal) openModal(modal);
    clearTimeout(suhoorTimer);
    suhoorTimer = setTimeout(hideSuhoorControls, 300000);
  }
  function hideSuhoorControls() {
    clearTimeout(suhoorTimer);
    activeSuhoor = null;
    if (topModal() === $('#suhoor-modal')) closeModal();
  }
  function suhoorAction(action) {
    const rm = window.RamadanMode;
    const ok = rm && (action === 'snooze' ? rm.snoozeSuhoor(5) : rm.dismissSuhoor());
    if (!ok && activeSuhoor && activeSuhoor.occurrenceId && capabilities().isRootedLg) {
      bridge('controlSuhoor', action, activeSuhoor.occurrenceId);
    } else if (!ok && action === 'snooze') { toast(T('rmNotReady')); return; }
    if (!ok && (audioState() || {}).originRoom === 'suhoor') ae('stop');
    hideSuhoorControls();
    if (topModal() === $('#settings-modal')) renderSettings();
  }
  function saveAdhanPolicy() {
    saveSettings();
    pushPrayerScheduleToCompanion();
    if (topModal() === $('#settings-modal')) renderSettings();
  }
  const policyLabels = { audio: 'onCheck', visual: 'visualOnly', off: 'offState' };
  function adhanPolicyRows() {
    const a = S.adhan, now = Date.now(), q = a.quietHours;
    const android = capabilities().isAndroidPhone && window.IslamicAndroid;
    let permission = '';
    if (android && nativeAlarms()) {
      const exact = android.canScheduleExactAlarms && android.canScheduleExactAlarms();
      permission = setRow(T('alarmPermission'), '', (android.openExactAlarmSettings ?
        setBtn('alarmAccess', '', T('alarmPermission') + (exact ? ' ✓' : ''), null, exact) : '') +
        (android.requestNotificationPermission ? setBtn('alarmNotify', '', T('notifications')) : ''), true);
    }
    return setRow(T('fajrVolume'), '', [8, 12, 18, 25, 35, 0].map(v =>
      setBtn('fajrVolume', String(v), v ? N(v) : T('autoWord'), null, a.fajrVolume === v)).join('') +
      setBtn('previewFajr', '', T('testAdhan') + ' · ' + rowName('fajr', now), 'play') + setBtn('stopPreview', '', T('stop'), 'stop'), true) +
      setRow(T('adhanEachLabel'), T('adhanEachHint'), Object.keys(a.prayers).map(key => {
        const mode = a.prayers[key] ? a.perPrayer[key] : 'off';
        return setBtn('prayerPolicy', key, rowName(key, now) + ' · ' + T(policyLabels[mode]), null, mode === 'audio');
      }).join(''), true) +
      setRow(T('quietHours'), T('visualOnly'), setBtn('quietHours', '', q ? q.start + ' – ' + q.end : T('offState'), 'moon', !!q) +
        setBtn('silenceMorning', '', T('silenceMorning'), null, a.silenceUntilMorning > now), true) +
      setRow(T('iqamaNow'), '', setBtn('iqamaChime', '', T('iqamaChime') + ' · ' + T(S.iqamaChime ? 'onCheck' : 'offState'), null, S.iqamaChime)) + permission;
  }
  function renderSettings() {
    const body = $('#settings-body');
    const prevScroll = body.scrollTop;
    const keep = Focus.cur && body.contains(Focus.cur) ? [Focus.cur.dataset.action || Focus.cur.dataset.act, Focus.cur.dataset.arg] : null;
    const restoreKeyboard = keep && window.DesktopTabs && document.activeElement === Focus.cur && topModal() === $('#settings-modal');
    const c = city || { ar: '—', countryAr: '', method: 'EGYPTIAN', madhab: 'shafi' };
    const mr = reciterById(S.mushafReciter);
    const sleepInfo = AE && typeof AE.getSleepTimer === 'function' ? AE.getSleepTimer() : { minutes: 0, remainingSec: 0 };
    const activeSleep = sleepInfo && sleepInfo.remainingSec > 0 ? (sleepInfo.minutes || 0) : 0;
    const minU = ' ' + T('minUnit');
    const pName = (k) => (I18N && typeof I18N.prayerName === 'function' ? I18N.prayerName(k, false) : k);
    const sleepBtns = [[0, T('offWord')], [15, N(15) + minU], [30, N(30) + minU], [60, N(60) + minU], [90, N(90) + minU]]
      .map((p) => setBtn('set-sleep', String(p[0]), p[1], null, activeSleep === p[0])).join('');
    const powerBlBtns = [
      ['auto', T('pwSmart', { a: pctText(0), b: pctText(10) }), PW.nightBacklight === 'auto'],
      ['0', T('pwMax', { n: N(0) }), PW.nightBacklight === 0],
      ['5', pctText(5), PW.nightBacklight === 5],
      ['10', pctText(10), PW.nightBacklight === 10]
    ].map((p) => setBtn('setPowerBl', p[0], p[1], null, p[2])).join('');
    const powerIdleBtns = [
      ['off', T('offWord'), PW.idleAction === 'off'],
      ['screen_off', T('blackAudioOnly'), PW.idleAction === 'screen_off'],
      ['standby', T('pwStandby', { n: N(1) }), PW.idleAction === 'standby']
    ].map((p) => setBtn('setPowerIdle', p[0], p[1], null, p[2])).join('');
    const powerIdleMinRow = PW.idleAction !== 'off'
      ? setRow(esc(T('pwIdleLabel')), '', [5, 15, 30, 60].map((m) => setBtn('setPowerIdleMin', String(m), N(m) + minU, null, PW.idleMinutes === m)).join(''), false, 'set-power-idle-min')
      : '';
    const nextWakeStr = PW.prayerWake ? formatNextWake(PW.nextWake) : '';
    const wakeHint = PW.prayerWake
      ? (T('pwWakeOn') + (nextWakeStr ? ' · ' + T('pwNextWake', { t: nextWakeStr }) : ''))
      : T('pwWakeHint');
    const powerWakeRows =
      setRow(esc(T('pwWindowsLabel', { n: N(5) })), esc(wakeHint), setBtn('setPowerWake', '', PW.prayerWake ? T('pwWindowsOn') : T('offState'), 'power', PW.prayerWake), true, 'set-power-wake') +
      (PW.prayerWake
        ? (setRow(esc(T('pwBeforeLabel')), '', [5, 10, 15, 20].map((m) => setBtn('setPowerBefore', String(m), N(m) + minU, null, PW.wakeBeforeMin === m)).join(''), false, 'set-power-before') +
           setRow(esc(T('pwStayLabel')), '', setBtn('setPowerStay', 'immediate', afterAdhanLabel(), null, PW.afterAdhanOff === 'immediate') +
             [5, 10, 15, 20, 30, 45].map(m => setBtn('setPowerStay', String(m), N(m) + minU, null, PW.afterAdhanOff === m + 'm')).join('') +
             setBtn('afterIqama', '', T('iqamaNow') + ' + ' + N(2) + minU, null, PW.afterAdhanOff === 'iqama'), true, 'set-power-stay') +
           setRow(esc(rowName('fajr', Date.now())), '', setBtn('fajrDim', '', T('nightDim'), 'moon', PW.fajrNightDim)))
        : '');
    const names = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'].map(pName);
    const adj = '<div class="adj-grid" style="width:100%">' + names.map((n, i) =>
      '<div class="adj"><span>' + esc(n) + '</span><div class="adj-ctl">' +
      '<button class="step-btn" data-focusable data-zone="set" data-action="setAdj" data-arg="' + i + ':1">+</button>' +
      '<span class="adj-val' + (S.adjust[i] ? ' nz' : '') + '" data-adj="' + i + '">' + N((S.adjust[i] > 0 ? '+' : '') + S.adjust[i]) + '</span>' +
      '<button class="step-btn" data-focusable data-zone="set" data-action="setAdj" data-arg="' + i + ':-1">−</button></div></div>').join('') + '</div>';
    const langBtns = ((I18N && I18N.LANGS) ? I18N.LANGS : [{ code: 'ar', name: 'العربية' }]).map((l) =>
      setBtn('setLang', l.code, l.name, null, S.lang === l.code)
    ).join('');
    const themeBtns = THEMES.map((t) =>
      '<button class="set-btn theme-btn' + (S.theme === t.id ? ' is-on' : '') + '" data-focusable data-zone="set" data-action="setTheme" data-act="setTheme" data-arg="' + esc(t.id) + '">' +
      '<span class="th-swatch" style="--th-bg:' + t.bg + ';--th-ring:' + t.ring + ';--th-acc:' + t.acc + '"></span><span>' + esc(themeLabel(t)) + '</span></button>'
    ).join('');
    const sceneRow = isWallpaperSurface || stage.classList.contains('is-mobile-portrait') ? '' :
      setRow(T('sceneLabel'), T('sceneHint'), setBtn('setScene', 'theme', T('cardPaletteAuto'), null, S.homeScene !== 'cairo') +
        setBtn('setScene', 'cairo', T('sceneCairo'), 'mosque', S.homeScene === 'cairo'), true, 'set-scene');
    const enabledCount = activeBookIds().length;
    const paletteBtns = ['auto', 'parchment', 'night'].map((p) =>
      setBtn('setCardPalette', p, TT(PALETTE_KEYS[p], p), p === 'night' ? 'moon' : (p === 'parchment' ? 'scroll' : 'sparkles'), S.cardPalette === p)).join('');
    const intervalBtns = READING_INTERVALS.map((n) =>
      setBtn('setReadingInterval', String(n), N(n) + ' ' + T('secUnit'), null, S.readingIntervalSec === n)).join('');
    const studioUrl = CUSTOM_INFO.customizeUrl || ((window.TvBridge && window.TvBridge.companionBaseUrl) ? window.TvBridge.companionBaseUrl + '/customize' : 'http://<TV-IP>:8085/customize');
    const qrTarget = studioUrl + (CUSTOM_INFO.pin ? ('#pin=' + encodeURIComponent(CUSTOM_INFO.pin)) : '');
    let qrSvg = '';
    if (window.QrSvg && /^https?:\/\//i.test(studioUrl)) {
      if (renderSettings._qrKey !== qrTarget) {
        renderSettings._qrVal = window.QrSvg.toSvg(qrTarget);
        renderSettings._qrKey = qrTarget;
      }
      qrSvg = renderSettings._qrVal;
    }
    const studioHtml = '<div class="studio-box">' +
      (qrSvg ? '<div class="studio-qr" aria-label="QR Code">' + qrSvg + '</div>' : '') +
      '<div class="studio-info">' +
      (CUSTOM_INFO.roomName ? '<span class="studio-room">' + esc(CUSTOM_INFO.roomName) + '</span>' : '') +
      '<span class="studio-url">' + esc(studioUrl) + '</span>' +
      (CUSTOM_INFO.pin ? '<span class="studio-pin">' + esc(T('pinCode')) + ': ' + esc(CUSTOM_INFO.pin) + '</span>' : '') +
      '</div></div>';
    const iqPrayers = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].map((k) => [k, pName(k)]);
    const iqamaHtml = '<div class="iqama-grid" style="width:100%">' + iqPrayers.map(([k, nm]) =>
      '<div class="adj' + (iqamaOf(k) === 0 ? ' is-off' : '') + '" data-iqama-row="' + k + '"><span>' + esc(nm) + '</span><div class="adj-ctl">' +
      '<button class="step-btn" data-focusable data-zone="set" data-action="setIqama" data-arg="' + k + ':5">+</button>' +
      '<span class="adj-val' + (iqamaOf(k) ? ' nz' : '') + '" data-iqama="' + k + '">' + N(iqamaOf(k)) + '</span>' +
      '<button class="step-btn" data-focusable data-zone="set" data-action="setIqama" data-arg="' + k + ':-5">−</button></div></div>'
    ).join('') + '</div>';
    const muezzins = [['makkah', T('muezMakkah')], ['madinah', T('muezMadinah')], ['egypt', T('muezEgypt')], ['aqsa', T('muezAqsa')]];
    const currentAudio = audioState();
    const testingAdhan = previewingAdhan(currentAudio);
    const eid = currentAudio && currentAudio.active && currentAudio.mode === 'eid';
    const adhanVols = [12, 18, 25, 35, 0];
    const adhanControls =
      setBtn('toggleAdhan', '', S.adhan.enabled ? T('onCheck') : T('offState'), 'headphones', S.adhan.enabled) +
      muezzins.map(([id, nm]) => setBtn('setAdhanMuezzin', id, nm, null, S.adhan.muezzin === id)).join('') +
      adhanVols.map((v) => setBtn('setAdhanVolume', String(v), v === 0 ? T('autoWord', null, 'تلقائي') : N(v), null, S.adhan.volume === v)).join('') +
      setBtn('testAdhan', '', T(testingAdhan ? 'stop' : 'testAdhan'), testingAdhan ? 'stop' : 'play') +
      setBtn('playEidTakbeerat', '', T(eid ? 'stop' : 'eidTakbeerat'), eid ? 'stop' : 'sparkles');
    const offPct = clamp((OFFLINE.cachedPages || 0) / (OFFLINE.totalPages || 604), 0, 1);
    const offlineHtml =
      '<div class="offline-box' + (OFFLINE.running ? ' is-busy' : (OFFLINE.cachedPages >= OFFLINE.totalPages ? ' is-done' : '')) + '" id="offline-box" style="--p:' + offPct.toFixed(4) + '">' +
        '<div class="offline-meta"><span class="offline-count"><b id="offline-count-b">' + N(OFFLINE.cachedPages || 0) + '</b><small>/ ' + N(OFFLINE.totalPages || 604) + ' ' + esc(T('pagesWord')) + '</small></span><span class="offline-pct" id="offline-pct">' + pctText(OFFLINE.percent || 0) + '</span></div>' +
        '<div class="offline-bar"><span class="offline-fill"></span></div>' +
        '<div class="offline-foot"><small class="offline-note" id="offline-note">' + esc(OFFLINE.running ? T('offlineBusy') : T('offlineSpace', { free: N(OFFLINE.freeMB || 0), cache: N(OFFLINE.cacheMB || 0) })) + '</small>' +
        '<div class="offline-actions">' +
          '<button class="set-btn offline-dl" data-focusable data-zone="set" data-action="offlineDownload">' + ic('mushaf') + '<span>' + esc(T('offlineDlAll')) + '</span></button>' +
          '<button class="set-btn offline-cancel" data-focusable data-zone="set" data-action="offlineCancel">' + ic('stop') + '<span>' + esc(T('offlineStop')) + '</span></button>' +
        '</div></div></div>';
    const uiModeBtns =
      setBtn('setUiMode', 'simple', T('uiSimple') || 'الوضع البسيط (للعائلة وكبار السن)', 'home', S.uiMode === 'simple') +
      setBtn('setUiMode', 'advanced', T('uiAdvanced') || 'الوضع المتقدم (كامل الخيارات)', 'sliders', S.uiMode === 'advanced');
    const largePrintBtns =
      setBtn('toggleLargePrint', '', S.largePrint ? (T('largePrintOn') || 'مفعّل · خط كبير') : (T('largePrintOff') || 'عادي'), 'sparkles', S.largePrint);
    // v5.4: the Masjid board and the household Khatmah have their own row (they are tools, not a font size)
    const toolsBtns =
      setBtn('openMasjid', '', T('masjidMode'), 'mosque') +
      setBtn('openKhatmah', '', T('khatmahTitle'), 'book');
    const toolsRow = setRow(esc(T('toolsLabel')), esc(T('toolsHint')), toolsBtns, true, 'set-tools');
    // v5.3: Qibla bearing, Ramadan Mode (preview + Suhoor alarm) and the Sunnah-fast switches
    const q = qiblaData();
    const qHtml = qiblaBadgeHtml(q);
    const qiblaRow = qHtml
      ? setRow(esc(T('qiblaLabel')), esc(cityLabel(c)) + (q.nearMakkah ? '' : ' · ' + esc(T('qiblaHint'))),
        '<div class="qibla-setting">' + qHtml + '</div>' + (ACTIONS.openQibla ? setBtn('openQibla', '', TT('qibla.open', S.lang === 'ar' ? 'عرض بوصلة القبلة' : 'Open the Qibla compass'), 'pin') : ''), true, 'set-qibla')
      : '';
    const rmc = S.ramadan || DEFAULTS.ramadan;
    const ramadanControls =
      setBtn('ramadanPreview', '', rmc.preview ? T('rmPreviewOn') : T('rmPreviewOff'), 'moon', rmc.preview) +
      setBtn('ramadanSuhoor', '', rmc.suhoor ? T('rmSuhoorOn') : T('rmSuhoorOff'), 'sun', rmc.suhoor) +
      (rmc.suhoor ? SUHOOR_MINUTES.map((m) => setBtn('ramadanSuhoorMin', String(m), T('rmSuhoorMin', { n: N(m) }), null, rmc.suhoorMin === m)).join('') : '') +
      setBtn('ramadanTestAlarm', '', T('rmTest'), 'play');
    const rmApi = window.RamadanMode;
    const wake = rmc.suhoor && rmApi && rmApi.getSuhoorWakePayload(Date.now());
    const alarm = wake && rmApi.getNextSuhoorAlarm(Date.now());
    const nextAlarm = alarm ? ' · ' + T('next') + ' ' + gregText(clock.wall(alarm), false) + ' ' + window.__ISLAMIC_APP__.v53.fmtTime(alarm) : '';
    const ramadanRow = setRow(esc(T('rmLabel')), esc(T('rmHint') + nextAlarm), ramadanControls, true, 'set-ramadan');
    const fastBtns = (P && Array.isArray(P.FAST_LABELS) && typeof P.fastSwitchLabel === 'function')
      ? P.FAST_LABELS.map((_, bit) => setBtn('toggleFast', String(bit), TT('fastSw' + bit, P.fastSwitchLabel(bit, S.lang)), null, ((S.fastBits | 0) & (1 << bit)) !== 0)).join('')
      : '';
    const fastRow = fastBtns
      ? setRow(esc(T('fastLabel')), esc(T('fastHint')), fastBtns, true, 'set-fasts')
      : '';
    const isStandalone = !capabilities().isRootedLg;
    const weatherRow = isExtensionEnv()
      ? setRow(
          esc(T('weatherOptInLabel')),
          esc(T('weatherOptInHint')),
          setBtn('toggleWeatherOptIn', '', S.weatherOptIn ? T('onCheck') : T('offState'), 'sun', S.weatherOptIn),
          false, 'set-weather-optin'
        )
      : '';
    const otaUpdateBtn = (window.AndroidTvOta && typeof window.AndroidTvOta.checkNow === 'function')
      ? setBtn('checkAppUpdate', '', T('checkUpdates'), 'refresh')
      : '';
    const safeControls =
      setBtn('toggleSafeMode', '', S.safeMode ? T('safeOn') : T('safeOff'), 'power', S.safeMode) +
      (S.safeMode ? setBtn('changeSafePin', '', T('changePin'), 'sliders') : '');
    const cityBtn = setBtn('setCity', '', cityLabel(c), 'pin');
    const libTotal = typeof libraryTotal === 'function' ? (libraryTotal() | 0) : 0;
    const surfaceName = T(editionKey());
    if (S.uiMode === 'simple') {
      body.innerHTML = '<div class="set-grid">' +
        setRow(T('uiModeLabel') || 'مستوى الواجهة (بسيط / متقدم)', T('uiSimpleDesc') || 'الوضع البسيط يخفي الإعدادات المعقدة لراحة كبار السن والعائلة', uiModeBtns, true, 'set-uimode') +
        setRow(T('largePrintLabel') || 'الخط الكبير لكبار السن', T('largePrintSub') || 'تكبير الخط لكبار السن', largePrintBtns, true, 'set-accessibility') +
        toolsRow +
        setRow(T('langLabel') || 'اللغة', '', langBtns, true, 'set-lang') +
        setRow(T('themeLabel') || 'المظهر والألوان', '', themeBtns, true, 'set-theme') +
        sceneRow +
        setRow(T('cityLabel') || 'المدينة', '', cityBtn, true) +
        weatherRow +
        qiblaRow +
        ramadanRow +
        setRow(T('adhanSoundLabel'), '', adhanControls, true, 'set-adhan') + adhanPolicyRows() +
        setRow(T('safeModeLabel') || 'حماية الأطفال (Safe Mode)', '', safeControls, true, 'set-safe') +
        (window.FamilySync ? setRow(T('familySyncLabel'), '', setBtn('openFamilySync', '', T('familySyncBtn'), 'sliders'), true, 'set-family-sync') : '') +
        setRow(T('cardPaletteLabel') || 'لون بطاقة القراءة', TT('readingTitle', 'وضع القراءة المتأمّلة'), paletteBtns, true, 'set-card-palette') +
        setRow((T('openWizardBtn') || 'معالج الإعداد السريع') + ' · v' + APP_VERSION, '', setBtn('openWizard', '', T('openWizardBtn') || 'معالج الإعداد السريع', 'sparkles') + otaUpdateBtn, true) +
        '</div>';
    } else {
      body.innerHTML = '<div class="set-grid">' +
        setRow(T('uiModeLabel') || 'مستوى الواجهة (بسيط / متقدم)', T('uiAdvancedDesc') || 'بدّل إلى الوضع البسيط لواجهة هادئة خالية من التعقيد', uiModeBtns, true, 'set-uimode') +
        setRow(T('largePrintLabel') || 'الخط الكبير لكبار السن', T('largePrintSub') || 'تكبير الخط لكبار السن', largePrintBtns, true, 'set-accessibility') +
        toolsRow +
        setRow(T('themeLabel') || 'المظهر والألوان', T('themeHint') || 'يُطبَّق فورًا على كل شاشات البرنامج', themeBtns, true, 'set-theme') +
        sceneRow +
        setRow(T('langLabel') || 'اللغة', T('langHint') || 'يُطبَّق فورًا على كل الشاشات', langBtns, true, 'set-lang') +
        (hiddenRoom('library') ? '' : setRow(T('booksLabel') || 'مصادر كتب الواجهة الرئيسية', esc(libTotal ? T('booksHint', { n: N(libTotal) }) : T('booksSub')), setBtn('openBooks', '', T('booksEnabled', { n: N(enabledCount), total: N(ALL_BOOK_IDS.length) }), 'book'), true)) +
        setRow(T('cardPaletteLabel') || 'لون بطاقة القراءة', TT('readingTitle', 'وضع القراءة المتأمّلة'), paletteBtns, true, 'set-card-palette') +
        setRow(T('readingIntervalLabel') || 'مدة العرض', TT('readingPlay', 'تشغيل تلقائي'), intervalBtns, true, 'set-reading-interval') +
        (isStandalone ? '' : setRow(T('tvRemoteBtn'), T('studioSub') || 'أضف مشايخك وقنواتك وإذاعاتك من هاتفك', studioHtml, true, 'set-studio')) +
        // Desktop: the TV link has one door, the TV button in the top bar.
        (DT ? setRow(esc(T('dt.content')), esc(T('dt.contentHint')), setBtn('dtContent', '', T('dt.content'), 'sliders'), true, 'set-content') : '') +
        (capabilities().isDesktop || IS_TV || capabilities().isAndroidTv || capabilities().isNonRootedLg || !ACTIONS.openTvStudio ? '' : setRow(esc(T('tvRemoteBtn')), esc(T('tvStudioHint')),
          setBtn('openTvStudio', '', T('tvRemoteBtn'), 'tv'), true, 'set-tvstudio')) +
        setRow(T('adhanSoundLabel'), T('adhanHint') || 'تشغيل الأذان عند دخول وقت الصلاة', adhanControls, true, 'set-adhan') + adhanPolicyRows() +
        setRow(T('safeModeLabel') || 'حماية الأطفال (Safe Mode)', T('safeModeHint') || 'يطلب رمز PIN قبل فتح التطبيقات الخارجية أو الإعدادات', safeControls, true, 'set-safe') +
        (window.FamilySync ? setRow(T('familySyncLabel'), T('familySyncHint'), setBtn('openFamilySync', '', T('familySyncBtn'), 'sliders'), true, 'set-family-sync') : '') +
        (isStandalone ? '' : setRow(T('offlineMushafLabel') || 'المصحف دون إنترنت', T('offlineMushafHint') || 'نزّل صفحات المصحف لاستخدامها دون إنترنت', offlineHtml, true, 'set-offline')) +
        setRow(T('iqamaLabel') || 'دقائق الإقامة بعد الأذان', T('iqamaHint') || 'الدقائق بين الأذان والإقامة', iqamaHtml, true, 'set-iqama') +
        setRow(T('cityLabel') || 'المدينة', esc(T('cityHint')), cityBtn) +
        weatherRow +
        setRow(T('methodLabel') || 'طريقة الحساب', '', setBtn('setMethod', '', S.method ? methodName(S.method) : T('methodAuto', { name: methodName(c.method) }), 'layers')) +
        setRow(T('madhabLabel') || 'مذهب صلاة العصر', '', setBtn('setMadhab', '', T('autoWord'), null, !S.madhab) + setBtn('setMadhab', 'shafi', T('madhabMajority'), null, S.madhab === 'shafi') + setBtn('setMadhab', 'hanafi', T('madhabHanafi'), null, S.madhab === 'hanafi')) +
        setRow(T('hijriLabel') || 'تعديل التاريخ الهجري', esc(T('inDays')), setBtn('setHijri', '-1', T('dayMinus'), null) + '<span class="adj-val' + (S.hijriAdjust ? ' nz' : '') + '" id="set-hijri-val">' + N((S.hijriAdjust > 0 ? '+' : '') + S.hijriAdjust) + '</span>' + setBtn('setHijri', '1', T('dayPlus'), null)) +
        setRow(T('prayerAdjLabel') || 'تعديل مواقيت الصلاة', esc(T('adjHint')), adj, true) +
        qiblaRow +
        ramadanRow +
        fastRow +
        setRow(T('sleepTimerLabel') || 'مؤقت النوم', T(DT ? 'sleepTimerSubAudio' : 'sleepTimerSub'), sleepBtns, false, 'set-sleep') +
        setRow(T('autoContinueLabel') || 'الانتقال التلقائي للسورة التالية', T('autoContinueSub') || 'متابعة التلاوة عند انتهاء السورة', setBtn('set-autocont', '', S.autoContinue ? T('autoContOn') : T('autoContOff'), 'repeat', S.autoContinue, 'set-autocont')) +
        (isStandalone ? '' : (
          setRow(T('nightBacklightLabel') || 'إضاءة الوضع الليلي', esc(T('pwBlHint', { n: N(70) })), powerBlBtns, true, 'set-power-bl') +
          setRow(esc(T('pwIdleRow')), esc(T('pwIdleRowHint')), powerIdleBtns, PW.idleAction === 'off', 'set-power-idle') +
          powerIdleMinRow +
          powerWakeRows
        )) +
        setRow(T('clockFormat') || 'صيغة الوقت', '', setBtn('setClock', '12', T('clock12'), null, !S.clock24) + setBtn('setClock', '24', T('clock24'), null, S.clock24)) +
        setRow(T('digitsLabel') || 'الأرقام', '', setBtn('setDigits', 'ar', T('digitsArabic'), null, S.digits !== 'latn') + setBtn('setDigits', 'latn', T('digitsLatin'), null, S.digits === 'latn')) +
        setRow(T('mushafReciterLabel') || 'قارئ المصحف الافتراضي', '', setBtn('setMushafReciter', '', mr ? reciterName(mr) : T('byMushaf'), 'mic')) +
        setRow(esc(surfaceName) + ' · v' + APP_VERSION, '', setBtn('openWizard', '', T('openWizardBtn') || 'معالج الإعداد السريع', 'sparkles') + otaUpdateBtn + (IS_TV && !isStandalone ? setBtn('lgHome', '', T('lgHome') || 'واجهة LG الرئيسية', 'tv') : '') + setBtn('refreshAll', '', T('refreshData') || 'تحديث البيانات', 'refresh')) +
        '</div>';
    }
    if (window.DesktopTabs && window.DesktopTabs.mountSettings) window.DesktopTabs.mountSettings();
    body.scrollTop = prevScroll;
    invalidateFocusCache();
    if (keep) {
      const again = $$('[data-focusable]', body).find((el) => (el.dataset.action || el.dataset.act) === keep[0] && (el.dataset.arg || '') === (keep[1] || ''));
      if (isUsable(again)) {
        setFocus(again, { noScroll: !(IS_TV || window.DesktopTabs) });
        if (restoreKeyboard && document.activeElement !== again) again.focus({ preventScroll: true });
      }
      else if (topModal() === $('#settings-modal')) setFocus(defaultFocus());
    }
  }
  function openSettings() {
    guardSafeMode(() => {
      renderSettings();
      openModal($('#settings-modal'));
      syncPowerConfig();
      syncCustomFromCompanion();
      syncOfflineStatus();
    }, T('safeVerifySettings'));
  }
  function applySettings(opts) {
    opts = opts || {};
    if (!opts.storage) saveSettings();
    if (opts.reciterOnly) {
      if (topModal() === $('#settings-modal')) renderSettings();
      return;
    }
    if (opts.adjIdx != null) {
      dayCache = { key: null };
      invalidatePrayerCache();
      lastTickMinute = null;
      lastPrayerSig = '';
      lastLabelKey = ''; lastCountText = ''; lastProgressPct = ''; lastIsNow = null; lastIsSoon = null; lastSoonKey = '';
      const v = S.adjust[opts.adjIdx];
      const sp = $('#settings-body .adj-val[data-adj="' + opts.adjIdx + '"]');
      if (sp) { sp.textContent = N((v > 0 ? '+' : '') + v); sp.classList.toggle('nz', !!v); }
      scheduleTick();
      pushPrayerScheduleToCompanion();
      return;
    }
    if (opts.iqamaKey) {
      invalidatePrayerCache();
      lastTickMinute = null;
      lastLabelKey = ''; lastCountText = ''; lastIsNow = null;
      const v = iqamaOf(opts.iqamaKey);
      const sp = $('#settings-body .adj-val[data-iqama="' + opts.iqamaKey + '"]');
      if (sp) { sp.textContent = N(v); sp.classList.toggle('nz', !!v); }
      const row = $('#settings-body .adj[data-iqama-row="' + opts.iqamaKey + '"]');
      if (row) row.classList.toggle('is-off', v === 0);
      scheduleTick();
      return;
    }
    if (opts.hijriOnly) {
      dayCache = { key: null };
      invalidatePrayerCache();
      pushPrayerScheduleToCompanion();
      lastTickMinute = null;
      const v = S.hijriAdjust;
      const sp = $('#set-hijri-val');
      if (sp) { sp.textContent = N((v > 0 ? '+' : '') + v); sp.classList.toggle('nz', !!v); }
      scheduleTick();
      return;
    }
    const prevCityId = city && city.id;
    initLocation();
    lastTickMinute = null;
    lastClockMin = null; lastSecText = '';
    lastPrayerSig = '';
    lastLabelKey = ''; lastCountText = ''; lastProgressPct = ''; lastIsNow = null; lastIsSoon = null; lastSoonKey = '';
    if (opts.digitsChanged) buildDial();
    scheduleTick();
    if (opts.cityChanged || opts.prayerOnly || (city && city.id !== prevCityId)) pushPrayerScheduleToCompanion();
    if (opts.cityChanged || (city && city.id !== prevCityId)) refreshWeather();
    if (topModal() === $('#settings-modal')) renderSettings();
    if (opts.digitsChanged) {
      fillCard();
      if (RM.open) fillReading();
      if (AU.built && AU.tab === 'adhkar') renderAdhkar();
      if (CH.seen) { renderSatPage(); paintSatState(); if (activeRoom === 'channels') renderLive(); }
      if (M.st) renderMushaf(M.st);
      refreshQuickLaunch();
    }
  }
  function pickCity() {
    const rtl = isRtlLang();
    const pickCountryFromList = (list, title) => {
      const seen = new Map();
      list.forEach((c) => {
        if (!seen.has(c.countryAr)) seen.set(c.countryAr, { ar: c.countryAr, en: c.countryEn || c.countryAr, count: 0 });
        seen.get(c.countryAr).count++;
      });
      const countries = Array.from(seen.values());
      openPicker({
        title: title || T('pickCountryTitle') || 'اختر الدولة', sub: T('pickCityTitle') || 'ثم اختر المدينة', cols: 4,
        items: countries.map((co) => ({
          label: rtl ? co.ar : co.en,
          sub: T('citiesWord', { n: N(co.count) }),
          value: co.ar,
          selected: city && city.countryAr === co.ar,
          drill: true
        })),
        onPick: (it) => openPicker({
          title: it.label, sub: T('pickCityTitle') || 'اختر المدينة', cols: 4,
          items: list.filter((c) => c.countryAr === it.value).map((c) => ({
            label: rtl ? c.ar : (c.en || c.ar),
            sub: rtl ? (c.en || '') : c.ar,
            value: c.id,
            selected: city && city.id === c.id
          })),
          onPick: (ct) => {
            S.locationPending = false;
            S.cityId = ct.value; S.customLoc = null; S.method = ''; S.madhab = '';
            applySettings({ cityChanged: true });
            if (topModal() === $('#wizard-modal')) renderWizard();
            toast(ct.label + ' ✓');
          }
        })
      });
    };
    if (Array.isArray(P.REGIONS) && P.REGIONS.length && P.REGIONS.every((r) => r && Array.isArray(r.countries))) {
      openPicker({
        title: T('pickRegionTitle') || 'اختر المنطقة', sub: T('pickCountryTitle') || 'ثم الدولة والمدينة', cols: 3,
        items: P.REGIONS.map((reg) => {
          const list = P.CITIES.filter((c) => reg.countries.indexOf(c.countryAr) >= 0 || reg.countries.indexOf(c.countryEn) >= 0);
          return {
            label: rtl ? reg.ar : (reg.en || reg.ar),
            sub: T('citiesWord', { n: N(list.length) }),
            value: reg.id,
            selected: city && list.some((c) => c.id === city.id),
            drill: true
          };
        }),
        onPick: (rIt) => {
          const reg = P.REGIONS.find((r) => r.id === rIt.value);
          const list = reg ? P.CITIES.filter((c) => reg.countries.indexOf(c.countryAr) >= 0 || reg.countries.indexOf(c.countryEn) >= 0) : P.CITIES;
          pickCountryFromList(list, rIt.label);
        }
      });
    } else {
      pickCountryFromList(P.CITIES);
    }
  }
  function pickMethod() {
    openPicker({
      title: T('methodPickTitle'), sub: '', cols: 3,
      items: [{ label: T('methodAutoCity'), sub: methodName(city.method), value: '', selected: !S.method }]
        .concat(P.METHODS.map((m) => ({ label: methodName(m), value: m, selected: S.method === m }))),
      onPick: (it) => { S.method = it.value; applySettings({ prayerOnly: true }); }
    });
  }

  /* ══════════════════════════════════════════════════════════ actions */
  const ACTIONS = {
    /** A dock tab or Home tile opens its section; on a phone, the section's own tab. */
    section: (id, el) => {
      if (window.PhoneShell && window.PhoneShell.active()) { window.PhoneShell.tab(id); return; }
      showRoom(SEC.roomFor(id), { fromDock: !!(el && el.dataset.zone === 'dock') });
    },
    /** The Quran section's switch: the Mushaf, or recitations and radio. */
    quranView: (room, el) => {
      const from = activeRoom;
      showRoom(room);
      if (!el || el.dataset.zone !== 'qseg') return;
      if (from !== activeRoom) Focus.roomMem[from] = null; // coming back must not land on the button that leaves again
      setFocus(room === 'mushaf' ? bookEl() : defaultFocus());
    },
    nightDim: (arg, el, user) => (ND.open ? closeNightDim(user) : openNightDim()),
    nightDimExit: (arg, el, user) => closeNightDim(user),
    ndPrev: () => transport('prev'),
    ndNext: () => transport('next'),
    ndToggle: () => transport('toggle'),
    ndStop: () => transport('stop'),
    ndQuick: (arg) => handleNdQuick(arg),
    'nd-sleep': () => cycleNdSleep(),
    ndSleep: () => cycleNdSleep(),
    'set-sleep': (arg) => setSleepTimer(arg),
    setSleep: (arg) => setSleepTimer(arg),
    'set-autocont': (arg, el) => toggleAutoCont(el),
    setAutocont: (arg, el) => toggleAutoCont(el),
    'pb-dismiss': () => dismissPrayerBanner(),
    pbDismiss: () => dismissPrayerBanner(),
    screenOff: () => goScreenOff(),
    satRetry: () => { loadSatellite(); if (activeRoom === 'channels') renderLive(); },
    settings: () => { if (!phoneRoute('settings')) openSettings(); },
    openWizard: () => guardSafeMode(openWizard),
    wizStep: (d) => stepWizard(d),
    wizSkip: () => { if (S.locationPending) { pickCity(); return; } S.wizardDone = true; S.wizardPending = false; saveSettings(); closeModal(); },
    setUiMode: (mode) => {
      const targetMode = mode === 'simple' ? 'simple' : 'advanced';
      const apply = () => {
        S.uiMode = targetMode;
        applyUiMode(targetMode);
        saveSettings();
        if (topModal() === $('#settings-modal')) renderSettings();
        if (topModal() === $('#wizard-modal')) renderWizard();
        toast(targetMode === 'simple' ? T('tstSimple') : T('tstAdvanced'));
      };
      if (targetMode === 'advanced') {
        if (!settingsAuthoritative) {
          whenSettingsReady(() => ACTIONS.setUiMode(mode));
          return;
        }
        if (S.safeMode) {
          guardSafeMode(apply, T('safeVerifyAdvanced'));
          return;
        }
      }
      apply();
    },
    wizLang: (code) => {
      S.lang = code;
      applyLang(code);
      applySettings({ digitsChanged: true });
      renderWizard();
    },
    wizTz: (hr) => {
      S.tzAdjustHr = clamp(parseInt(hr, 10) || 0, -1, 1);
      applySettings({ formatChanged: true });
      renderWizard();
    },
    wizHijri: (d) => {
      S.hijriAdjust = clamp(parseInt(d, 10) || 0, -2, 2);
      applySettings({ hijriOnly: true });
      renderWizard();
    },
    mHifzHide: () => toggleHifzHide(),
    setLang: (code) => {
      S.lang = code;
      applyLang(code);
      setTafsirTab(code && code !== 'ar' ? 'tr' : 'ar');
      updateKhatmahBadge();
      applySettings({ digitsChanged: true });
      // Android keeps the words of the coming Adhans with its alarms.
      if (nativeAlarms()) pushPrayerScheduleToCompanion();
      toast(T('langChangedToast') || 'تم تغيير اللغة ✓');
    },
    setIqama: (arg) => {
      const p = arg.split(':');
      const k = p[0], d = parseInt(p[1], 10) || 0;
      if (!S.iqama) S.iqama = Object.assign({}, DEFAULT_IQAMA);
      S.iqama[k] = clamp((S.iqama[k] | 0) + d, 0, 45);
      applySettings({ iqamaKey: k });
    },
    afterIqama: () => updatePowerConfig({ afterAdhanOff: 'iqama' }),
    fajrDim: () => updatePowerConfig({ fajrNightDim: !PW.fajrNightDim }),
    snoozeSuhoor: () => suhoorAction('snooze'),
    dismissSuhoor: () => suhoorAction('dismiss'),
    alarmAccess: () => window.IslamicAndroid.openExactAlarmSettings(),
    alarmNotify: () => window.IslamicAndroid.requestNotificationPermission(),
    previewFajr: () => playAdhanAudio(adhanSound('fajr'), T('tstAdhanTest'), true, 'fajr'),
    stopPreview: () => stopPreview(),
    fajrVolume: v => { S.adhan.fajrVolume = +v; saveAdhanPolicy(); },
    prayerPolicy: key => {
      const modes = ['audio', 'visual', 'off'];
      const current = S.adhan.prayers[key] ? S.adhan.perPrayer[key] : 'off';
      S.adhan.perPrayer[key] = modes[(modes.indexOf(current) + 1) % modes.length];
      S.adhan.prayers[key] = S.adhan.perPrayer[key] !== 'off';
      saveAdhanPolicy();
    },
    quietHours: () => {
      const current = S.adhan.quietHours;
      openPicker({ title: T('quietHours'), sub: T('visualOnly'), cols: 2,
        items: ['', '21:00–06:00', '22:00–06:00', '23:00–07:00', '00:00–05:00'].map(value =>
          ({ value, label: value || T('offState'), selected: value === (current ? current.start + '–' + current.end : '') })),
        onPick: item => {
          const parts = item.value.split('–');
          S.adhan.quietHours = item.value ? { start: parts[0], end: parts[1] } : null;
          saveAdhanPolicy();
        } });
    },
    silenceMorning: () => {
      const now = Date.now(), d = daySchedule(now);
      S.adhan.silenceUntilMorning = S.adhan.silenceUntilMorning > now ? 0 : (d.T0[0] > now ? d.T0[0] : d.T1[0]) + 65001;
      saveAdhanPolicy();
    },
    iqamaChime: () => { S.iqamaChime = !S.iqamaChime; saveSettings(); renderSettings(); },
    toggleAdhan: () => {
      S.adhan.enabled = !S.adhan.enabled;
      saveSettings();
      pushPrayerScheduleToCompanion();
      if (S.adhan.enabled && reachableCompanionBase()) bridge('prefetchAdhan', [S.adhan.muezzin, 'fajr', 'eid']);
      if (topModal() === $('#settings-modal')) renderSettings();
      toast(S.adhan.enabled ? T('adhanLabel') + ' · ' + T('onCheck') : T('tstAdhanOff'));
    },
    setAdhanMuezzin: (id) => {
      S.adhan.muezzin = id;
      saveSettings();
      pushPrayerScheduleToCompanion();
      if (reachableCompanionBase()) bridge('prefetchAdhan', [id, 'fajr']);
      if (topModal() === $('#settings-modal')) renderSettings();
      toast(T('adhanMuezzin') + ' · ' + T('muez' + id.charAt(0).toUpperCase() + id.slice(1)));
    },
    setAdhanVolume: (raw) => {
      const n = Number(raw);
      S.adhan.volume = n === 0 ? 0 : clamp(Math.round(n || 18), 8, 50);
      saveSettings();
      pushPrayerScheduleToCompanion();
      if (topModal() === $('#settings-modal')) renderSettings();
      toast(T('adhanLabel') + ' · ' + (S.adhan.volume === 0 ? T('autoWord', null, 'تلقائي') : N(S.adhan.volume)));
    },
    testAdhan: () => playAdhanAudio(S.adhan.muezzin || 'makkah', T('tstAdhanTest'), true),
    playEidTakbeerat: () => playAdhanAudio('eid', T('eidTakbeerat')),
    toggleSafeMode: () => whenSettingsReady(() => {
      if (S.safeMode) guardSafeMode(pin => setProtection(false, '', pin), T('safeModeLabel'));
      else if (S.safePinSet || S.safePinHash) openPinModal('verify', T('safeModeLabel'), pin => setProtection(true, '', pin));
      else openPinModal('set', T('pinSetPrompt'));
    }),
    changeSafePin: () => guardSafeMode(pin => {
      openPinModal('set', T('pinNewPrompt'));
      PIN.previous = pin;
    }, T('changePin')),
    openFamilySync: () => { if (window.FamilySync) { closeSettingsIfOpen(); window.FamilySync.openModal(); } },
    pinKey: (arg) => handlePinKey(arg),
    offlineDownload: () => {
      toast(T('tstDlStart'));
      bridge('startOfflineMushafDownload').then((r) => {
        if (r && r.ok) { Object.assign(OFFLINE, r); updateOfflineBoxUi(); }
      });
    },
    offlineCancel: () => {
      bridge('cancelOfflineMushafDownload').then((r) => {
        if (r && r.ok) { Object.assign(OFFLINE, r); updateOfflineBoxUi(); toast(T('tstDlStopped')); }
      });
    },
    openBooks: () => openBooksModal(),
    toggleBook: (id) => toggleBook(id),
    toggleFavFilter: () => setCardFilter(S.cardFilter === FAV_FILTER ? '' : FAV_FILTER),
    openReading: () => openReading(),
    closeReading: () => closeReading(),
    readingPrev: () => cycleCard(-1),
    readingNext: () => cycleCard(1),
    readingAuto: () => { setReadingAuto(!RM.auto); toast(RM.auto ? TT('readingPlay', 'تشغيل تلقائي') : TT('readingPause', 'إيقاف التدوير'), 1400); },
    readingPalette: () => setCardPalette(PALETTE_CYCLE[S.cardPalette] || 'night'),
    readingFav: () => toggleFavorite(),
    setCardPalette: (p) => setCardPalette(p),
    setReadingInterval: (n) => {
      const v = parseInt(n, 10) || 45;
      if (READING_INTERVALS.indexOf(v) < 0) return;
      S.readingIntervalSec = v;
      saveSettings();
      if (topModal() === $('#settings-modal')) renderSettings();
      reportRemoteSoon();
    },
    setTheme: (id) => {
      if (!VALID_THEMES.has(id)) return;
      S.theme = id;
      applyTheme(id);
      saveSettings();
      const t = THEMES.find((x) => x.id === id);
      if (topModal() === $('#settings-modal')) renderSettings();
      if (topModal() === $('#wizard-modal')) renderWizard();
      refitAll();
      toast(T('tstTheme', { name: t ? themeLabel(t) : id }));
    },
    setScene: (id) => {
      S.homeScene = id === 'cairo' ? 'cairo' : 'theme';
      paintScene(Date.now());
      saveSettings();
      if (topModal() === $('#settings-modal')) renderSettings();
      toast(T('sceneLabel') + ': ' + T(S.homeScene === 'cairo' ? 'sceneCairo' : 'cardPaletteAuto'));
    },
    closeModal: () => closeModal(),
    cardPrev: () => cycleCard(-1),
    cardNext: () => cycleCard(1),
    npToggle: () => npToggle(),
    npStop: () => npStop(),
    npOpen: () => {
      const st = audioState() || {};
      if (st.mode === 'scholar' && window.ScholarLibraries && typeof window.ScholarLibraries.openPlayer === 'function') {
        window.ScholarLibraries.openPlayer();
        return;
      }
      const room = npRoom(st);
      showRoom(room);
      if (room === 'audio') setFocus(defaultFocus());
      if (room === 'channels') focusRadios();
    },
    resumeLast: () => { if (!ae('resumeLastListening', DATA.radios)) toast(T('playFailed')); },
    retryAudio: () => { if (!ae('retryNow')) toast(T('playFailed')); },
    mStop: () => { if ((audioState() || {}).mode === 'mushaf') ae('stopAllPlayback'); },
    mRetry: () => me('retryNow'),

    bookOk: () => (M.hifzHidden ? toggleHifzHide(false) : (M.cursor >= 0 ? playCursor() : mPlay())),
    'm-cursor': () => { const b = bookEl(); if (b) setFocus(b, { noScroll: true }); enterCursor(); },
    mCursor: () => { const b = bookEl(); if (b) setFocus(b, { noScroll: true }); enterCursor(); },
    'm-return-recite': () => me('returnToRecitation'),
    mReturnRecite: () => me('returnToRecitation'),
    mNext: () => me('nextSpread'),
    mPrev: () => me('prevSpread'),
    mPlay: () => mPlay(),
    mPrevAyah: () => me('prevAyah'),
    mNextAyah: () => me('nextAyah'),
    mNight: () => me('cycleTheme'),
    mTafsir: () => toggleTafsir(),
    pickSurah: () => pickSurah(),
    pickJuz: () => pickJuz(),
    pickReciter: () => pickReciter(),
    pickRepeat: () => pickRepeat(),

    ytFilter: (id) => loadYt(id),
    ytOpen: (id) => openVideo(id),

    /** The companion still says "audio, adhkar view"; the adhkar are a room of their own. */
    audioTab: (tab) => { if (activeRoom === 'audio' || activeRoom === 'adhkar') showRoom(tab === 'adhkar' ? 'adhkar' : 'audio'); },
    playRadio: (id) => {
      const r = radioById(id);
      if (!r) return;
      if (isRadioActive(r, audioState())) {
        transport('stop');
        toast(T('tstRadioStopped', null, 'تم إيقاف الإذاعة'));
        return;
      }
      startRadio(r);
    },
    audioPickReciter: () => openPicker({
      title: T('chooseReciter'), sub: T('pickReciterSub'), cols: 3, items: reciterItems(AU.reciterId),
      onPick: (it) => { AU.reciterId = it.value; S.audioReciter = it.value; saveSettings(); renderPlayer(); }
    }),
    audioPickSurah: () => openPicker({
      title: T('chooseSurah'), sub: T('pickSurahSub'), cols: 5, surahIndex: true, items: surahItems(AU.surah),
      onPick: (it) => { AU.surah = it.value; renderPlayer(); }
    }),
    audioPlaySurah: () => playSurah(),
    audioQuick: (n, el) => { AU.surah = +n; renderPlayer(); if (el && Focus.cur !== el) setFocus(el, { noScroll: true }); playSurah(); },
    adhkarGroup: (id) => { AU.manualGroup = true; AU.group = id; renderAdhkar(); },
    adhkarReset: () => {
      AU.counts[AU.group] = {};
      if (!adhkarHydrated) pendingAdhkarOps.push({ reset: AU.group });
      else saveAdhkarCounts();
      renderAdhkar();
      toast(T('tstCountReset'));
    },
    dhikrTap: (i, el) => dhikrTap(i, el),
    hadithPin: (id) => hadithPin(id),
    'dk-focus-open': () => openDhikrFocus(),
    dkFocusOpen: () => openDhikrFocus(),
    'df-tap': () => dhikrFocusTap(),
    dfTap: () => dhikrFocusTap(),
    'df-prev': () => dhikrFocusStep(-1),
    dfPrev: () => dhikrFocusStep(-1),
    'df-next': () => dhikrFocusStep(1),
    dfNext: () => dhikrFocusStep(1),
    'df-close': () => closeDhikrFocus(),
    dfClose: () => closeDhikrFocus(),

    openFav: (id) => openFav(id),
    openLive: (id) => (IS_TV ? askStream(id) : openLive(channelById(id))),
    openLiveTv: () => openLiveTv(),
    openTile: (i) => openTile(i),
    openSat: (id) => openSat(id),
    satFilter: (f) => { CH.filter = f; CH.page = 0; renderSatFilter(); setFocus($('#sat-filter [data-arg="' + f + '"]'), { noScroll: true }); renderSatPage(); },
    satPage: (d) => { CH.page += +d; renderSatPage(); },

    pickerPick: (i) => pickerPick(i),

    setCity: () => (P ? pickCity() : toast(T('tstCitiesNA'))),
    setMethod: () => (P ? pickMethod() : null),
    setMadhab: (v) => { S.madhab = v || ''; applySettings({ prayerOnly: true }); },
    setAdj: (arg) => { const p = arg.split(':'); const i = +p[0]; S.adjust[i] = clamp((S.adjust[i] | 0) + (+p[1]), -30, 30); applySettings({ adjIdx: i }); },
    setHijri: (d) => { S.hijriAdjust = clamp((S.hijriAdjust | 0) + (+d), -2, 2); applySettings({ hijriOnly: true }); },
    setClock: (v) => { S.clock24 = v === '24'; applySettings({ formatChanged: true }); },
    setDigits: (v) => { S.digits = v; applySettings({ digitsChanged: true }); },
    openKahf: () => { closeAllModals(); showRoom('mushaf'); setTimeout(() => me('goToSurah', 18), 80); toast(T('kahfReminder') || 'سورة الكهف · الجمعة'); },
    openKhatmah: () => openKhatmah(),
    /* v5.3 · Ramadan Mode & Sunnah-fast switches (Settings) */
    ramadanPreview: () => {
      S.ramadan.preview = !S.ramadan.preview;
      saveSettings();
      refreshRamadanNow();
      if (topModal() === $('#settings-modal')) renderSettings();
      toast(S.ramadan.preview
        ? T('rmTstPreviewOn')
        : T('rmTstPreviewOff'));
    },
    ramadanSuhoor: () => {
      S.ramadan.suhoor = !S.ramadan.suhoor;
      saveSettings();
      refreshRamadanNow();
      if (topModal() === $('#settings-modal')) renderSettings();
      const m = S.ramadan.suhoorMin;
      toast(S.ramadan.suhoor
        ? T('rmTstSuhoorOn', { n: N(m) })
        : T('rmTstSuhoorOff'));
    },
    ramadanSuhoorMin: (arg) => {
      const m = parseInt(arg, 10) || 45;
      if (SUHOOR_MINUTES.indexOf(m) < 0) return;
      S.ramadan.suhoorMin = m;
      saveSettings();
      refreshRamadanNow();
      if (topModal() === $('#settings-modal')) renderSettings();
    },
    ramadanTestAlarm: () => {
      if (window.RamadanMode && typeof window.RamadanMode.testAlarm === 'function') window.RamadanMode.testAlarm();
      else toast(T('rmNotReady'));
    },
    toggleFast: (arg) => {
      const bit = parseInt(arg, 10);
      if (!(bit >= 0 && bit < 7)) return;
      S.fastBits = ((S.fastBits | 0) ^ (1 << bit)) & 127;
      saveSettings();
      lastSunnahHtml = '';
      if (P && clock) renderDates(Date.now());
      if (topModal() === $('#settings-modal')) renderSettings();
    },
    khMark: () => {
      ME.markPageRead(S.khatmah.lastPage, true);
      syncReadJuz(); saveSettings(); renderKhatmah();
    },
    khThrough: () => confirmThrough(S.khatmah.lastPage),
    khToggle: (arg) => {
      const n = clamp(parseInt(arg, 10) || 0, 1, 30);
      if (!S.khatmah) S.khatmah = { doneJuz: [], lastPage: 1 };
      markRange(DATA.juz[n - 1], juzEndPage(n), S.khatmah.doneJuz.indexOf(n) < 0);
      saveSettings();
      renderKhatmah();
      setFocus($('#kh-grid [data-arg="' + n + '"]'), { noScroll: true });
    },
    khContinue: () => {
      const p = (S.khatmah && S.khatmah.lastPage) || 1;
      closeAllModals();
      showRoom('mushaf');
      setTimeout(() => me('goToPage', p), 80);
    },
    khReset: () => {
      if (!khResetArmed) {
        khResetArmed = true;
        clearTimeout(khResetTimer);
        khResetTimer = setTimeout(() => { khResetArmed = false; }, 5000);
        toast(T('khResetConfirm'));
        return;
      }
      khResetArmed = false;
      clearTimeout(khResetTimer);
      markRange(1, 604, false);
      S.khatmah = { doneJuz: [], lastPage: 1 };
      saveSettings();
      renderKhatmah();
      toast(T('khatmahReset') || 'بدء ختمة جديدة ✓');
    },
    openMasjid: () => openMasjid(),
    closeMasjid: () => closeMasjid(),
    tfTab: (arg) => setTafsirTab(arg),
    tfRetry: async () => {
      if (!M.tafsirKey && ME && ME.retrySpread) {
        $('#tf-text').textContent = T('loadingTxt');
        try { await ME.retrySpread(); } catch (_) {}
      }
      if (M.tafsirOpen) { M.tafsirKey = ''; syncTafsir(); }
    },
    tfPack: manageTafsirPack,
    tfExpand: () => {
      const verse = $('#tf-ayah');
      setTafsirExpanded(!verse.classList.contains('is-expanded'));
      invalidateFocusCache();
      setFocus(verse);
    },
    toggleLargePrint: () => {
      S.largePrint = !S.largePrint;
      applyLargePrint(S.largePrint);
      saveSettings();
      if (topModal() === $('#settings-modal')) renderSettings();
      refitAll();
      toast(S.largePrint ? (T('largePrintOn') || 'الخط الكبير مفعّل ✓') : (T('largePrintOff') || 'الخط العادي ✓'));
    },
    setMushafReciter: () => openPicker({
      title: T('mushafReciterLabel') || 'قارئ المصحف الافتراضي', sub: '', cols: 3, items: reciterItems(S.mushafReciter, true),
      onPick: (it) => { S.mushafReciter = it.value; if (M.inited) me('setReciter', it.value); applySettings({ reciterOnly: true }); }
    }),
    setPowerBl: (arg) => {
      const val = arg === 'auto' ? 'auto' : clamp(parseInt(arg, 10) || 0, 0, 20);
      const lbl = val === 'auto' ? T('pwSmart', { a: N(0) + '%', b: N(10) + '%' }) : N(val) + '%';
      updatePowerConfig({ nightBacklight: val }, T('pwTstBl', { v: lbl }));
    },
    setPowerIdle: (arg) => {
      const val = (arg === 'screen_off' || arg === 'standby') ? arg : 'off';
      const lbl = val === 'off' ? T('offState') : (val === 'screen_off' ? T('blackAudioOnly') : T('pwStandby', { n: N(1) }));
      updatePowerConfig({ idleAction: val }, T('pwTstIdle', { v: lbl }));
    },
    setPowerIdleMin: (arg) => {
      const mins = parseInt(arg, 10) || 15;
      updatePowerConfig({ idleMinutes: mins }, T('pwTstIdleMin', { n: N(mins) }));
    },
    setPowerWake: () => {
      const next = !PW.prayerWake;
      updatePowerConfig({ prayerWake: next }, next ? T('pwTstWindowsOn') : T('pwTstWindowsOff'));
    },
    setPowerBefore: (arg) => {
      const mins = parseInt(arg, 10) || 15;
      updatePowerConfig({ wakeBeforeMin: mins }, T('pwTstBefore', { n: N(mins) }));
    },
    setPowerStay: (arg) => {
      if (arg === 'immediate') return updatePowerConfig({ afterAdhanOff: 'immediate' }, afterAdhanLabel());
      const mins = parseInt(arg, 10) || 30;
      updatePowerConfig({ afterAdhanOff: mins + 'm' }, T('pwTstStay', { n: N(mins) }));
    },
    toggleWeatherOptIn: () => {
      const wantOn = !S.weatherOptIn;
      const applyWeatherOptIn = (on) => {
        S.weatherOptIn = !!on;
        saveSettings();
        if (S.weatherOptIn) refreshWeather(true);
        else { const box = $('#weather'); if (box) box.hidden = true; }
        if (topModal() === $('#settings-modal')) renderSettings();
        toast(S.weatherOptIn ? T('onCheck') : T('offState'));
      };
      if (wantOn && getFirefoxPermissionsApi()) {
        requestFirefoxLocationConsent().then((granted) => {
          applyWeatherOptIn(granted);
        });
        return;
      }
      if (!wantOn && getFirefoxPermissionsApi()) revokeFirefoxLocationConsent();
      applyWeatherOptIn(wantOn);
    },
    checkAppUpdate: () => {
      if (window.AndroidTvOta && typeof window.AndroidTvOta.checkNow === 'function') {
        try { window.AndroidTvOta.checkNow(); } catch (e) { console.warn('[AndroidTvOta]', e); }
      }
    },
    lgHome: () => guardSafeMode(() => bridge('openLgHome')),
    refreshAll: () => { YT.cache = {}; CH.at = 0; bridge('invalidateCache'); refreshWeather(); syncPowerConfig(); pushPrayerScheduleToCompanion(); toast(T('tstRefreshing')); }
  };

  /* ══════════════════════════════════════════════════════════ remote keys */
  const DIRS = { 37: 'left', 38: 'up', 39: 'right', 40: 'down' };
  function navigate(dir) {
    const cur = Focus.cur;
    if (RM.open && topModal() === rmEl()) {
      wakeReadingControls();
      const canvas = $('#rm-canvas');
      const inDock = !!(cur && cur.dataset.zone === 'reading');
      if (!inDock) {
        if (dir === 'left' || dir === 'right') {
          // RTL: ◀ = next (reading direction), LTR mirrored: ▶ = next
          const next = isRtlLang() ? dir === 'left' : dir === 'right';
          cycleCard(next ? 1 : -1);
          return;
        }
        if (dir === 'down') {
          const t = RM.lastDock && isUsable(RM.lastDock) ? RM.lastDock : $('#rm-auto-btn');
          if (t) setFocus(t, { noScroll: true });
          wakeReadingControls();
          return;
        }
        if (cur !== canvas) setFocus(canvas, { noScroll: true });
        return;
      }
      if (dir === 'up') { RM.lastDock = cur; setFocus(canvas, { noScroll: true }); wakeReadingControls(); return; }
      if (dir === 'down') return;
    }
    if (DF.open && !topModal() && cur === $('#df-count-btn')) {
      if (dir === 'left') { dhikrFocusStep(1); return; }
      if (dir === 'right') { dhikrFocusStep(-1); return; }
    }
    // Keep the player between the room and dock even when content scrolls behind it.
    const toggle = $('#gnp-toggle');
    if (cur && isUsable(toggle) && inLayer(toggle)) {
      const zone = cur.dataset.zone;
      if ((zone === 'dock' && dir === 'up') || (cur === bookEl() && M.cursor < 0 && dir === 'down')) {
        setFocus(toggle);
        return;
      }
      if (zone === 'gnp') {
        if (dir === 'down') setFocus(activeDockEl());
        else if (dir === 'up') {
          const mem = Focus.roomMem[activeRoom];
          setFocus(isUsable(mem) ? mem : defaultFocus());
        } else {
          const other = cur === toggle ? $('#gnp-stop') : toggle;
          if ((other.getBoundingClientRect().left < cur.getBoundingClientRect().left) === (dir === 'left')) setFocus(other);
        }
        return;
      }
    }
    if (!topModal() && !ND.open && !DF.open && activeRoom === 'mushaf') {
      if (cur === bookEl()) {
        if (M.cursor >= 0) { moveCursor(dir === 'left' || dir === 'down' ? 1 : -1); return; }
        if (dir === 'left') { me('nextSpread'); return; }
        if (dir === 'right') { me('prevSpread'); return; }
        if (dir === 'down') {
          const dk = activeDockEl();
          if (dk && isUsable(dk)) { setFocus(dk); return; }
        }
        if (dir === 'up') {
          const pb = playBtnEl();
          if (pb && isUsable(pb)) { setFocus(pb); return; }
        }
      } else if (cur && cur.dataset.zone === 'dock' && dir === 'up') {
        const bk = bookEl();
        if (bk && isUsable(bk)) { setFocus(bk); return; }
        const pb = playBtnEl();
        if (pb && isUsable(pb)) { setFocus(pb); return; }
      }
    }
    if (cur && cur.hasAttribute('data-scrollbox') && (dir === 'up' || dir === 'down')) {
      const canDown = cur.scrollTop + cur.clientHeight < cur.scrollHeight - 4, canUp = cur.scrollTop > 2;
      if (dir === 'down' && canDown) { cur.scrollTop += 170; return; }
      if (dir === 'up' && canUp) { cur.scrollTop -= 170; return; }
    }
    moveFocus(dir);
  }
  let pointerEnabled = false, lastPtrX = -1, lastPtrY = -1, lastRepeatAt = 0;
  const ND_IDLE_PASSTHROUGH = [461, 27, 8, 403, 404, 37, 39, 412, 413, 415, 417, 19, 10252, 179];
  const NAV_KEY_CODES = { Enter: 13, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40, Backspace: 8, Escape: 27 };
  const KEY_NAME_CODES = Object.assign({ MediaPlayPause: 179, MediaStop: 178, MediaTrackNext: 176, MediaTrackPrevious: 177 }, NAV_KEY_CODES);
  function reportActivityDirect(e, source) {
    // The key code lets the companion tell a remote button from a key event the TV sends by itself.
    if (e.isTrusted && capabilities().isRootedLg && hasBridge('reportActivity')) {
      window.TvBridge.reportActivity(source, source === 'launcher-key' ? (e.keyCode | 0) || KEY_NAME_CODES[e.key] || 0 : undefined);
    }
  }
  function onKey(e) {
    if (e.key === 'Tab' || e.keyCode === 9) pointerEnabled = false;
    if (e.keyCode || (e.key && e.key !== 'Unidentified')) reportActivityDirect(e, 'launcher-key');
    if (familyOpen()) {
      window.FamilySync.onKey(e);
      return;
    }
    if (document.body.classList.contains('mode-wallpaper')) return;
    const tgt = e.target && e.target !== document ? e.target : document.activeElement;
    if (tgt && tgt.matches && tgt.matches('.tvp-manual input') && e.keyCode === 13 &&
        (!settingsAuthoritative || S.safeMode)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      guardSafeMode(() => { if (tgt.isConnected && inLayer(tgt)) ACTIONS.tvpManual(); });
      return;
    }
    if (tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.tagName === 'SELECT' || tgt.isContentEditable)) {
      return;
    }
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.altKey || e.metaKey) return;
    if (e.key === '?' && ACTIONS.dtKeyboardHelp && !topModal() && !e.repeat) {
      e.preventDefault(); ACTIONS.dtKeyboardHelp(); return;
    }
    let k = e.keyCode || (e.key === 'Tab' ? 9 : NAV_KEY_CODES[e.key]);
    // PC-preview shortcuts: R/G/Y/B = colour keys, Space = play/pause.
    const map = { 82: 403, 71: 404, 89: 405, 66: 406, 32: 10252 };
    if (map[k]) k = map[k];
    if (DM.blackFallback) {
      hideBlackFallback();
      DM.step = 0;
      bridge('setDisplayMode', 0, e.isTrusted);
      e.preventDefault();
      return;
    }
    if (activeRoom === 'mushaf' && !ND.open) wakeMushafZen();
    if (RM.open) wakeReadingControls();
    if (e.repeat && (k === 13 || k === 461 || k === 27 || k === 8 || e.keyCode === 32 || (k >= 403 && k <= 406))) {
      e.preventDefault();
      return;
    }
    if (ND.open && !DF.open) {
      const wasIdle = ND.idle || $('#night-dim-overlay').classList.contains('is-idle');
      wakeNightDim();
      if (wasIdle && ND_IDLE_PASSTHROUGH.indexOf(k) < 0) { e.preventDefault(); return; }
    }
    let handled = true;
    if (IS_TV && k === 9) {
      // A USB keyboard shares the D-pad cursor. Native Tab otherwise starts on
      // Home even with a dialog open and Enter acts on a different button.
      Focus.tabbing = true;
      pointerEnabled = false;
      // A tab stop or its parent may have disappeared during a held arrow.
      invalidateFocusCache();
      const items = measureFocusables();
      const i = items.findIndex(it => it.el === Focus.cur);
      if (i < 0) setFocus(defaultFocus());
      else setFocus(items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].el);
    } else if (DIRS[k]) {
      pointerEnabled = false;
      const now = performance.now();
      if (e.repeat) {
        stage.classList.add('is-repeat');
        if (now - lastRepeatAt < 55) { e.preventDefault(); return; }
      }
      lastRepeatAt = now;
      navigate(DIRS[k]);
    } else {
      invalidateFocusCache();
      pointerEnabled = false;
      switch (k) {
        case 13:
          // Another OK can arrive before the first focus frame of a modal or overlay.
          if (!isUsable(Focus.cur) || !inLayer(Focus.cur)) {
            setFocus(defaultFocus());
            if (DF.open && !topModal()) dhikrFocusTap();
          } else if (Focus.confirmUntil > performance.now()) Focus.confirmUntil = 0;
          else if (DF.open && !topModal()) {
            const act = Focus.cur && (Focus.cur.dataset.action || Focus.cur.dataset.act);
            if (act === 'df-prev' || act === 'df-next' || act === 'df-close' || act === 'dfPrev' || act === 'dfNext' || act === 'dfClose') activate(Focus.cur);
            else dhikrFocusTap();
          } else if (activeRoom === 'mushaf' && Focus.cur === bookEl() && M.cursor >= 0 && !topModal() && !ND.open) playCursor();
          else activate(Focus.cur, e.isTrusted);
          break;
        case 461: case 27: case 8: goBack(e.isTrusted); break;
        case 403: if (ND.open) closeNightDim(e.isTrusted); else openNightDim(); break;
        case 404: goScreenOff(); break;
        case 405:
          if (topModal() || ND.open || DF.open) break;
          if (activeRoom === 'mushaf') toggleTafsir();
          else if (activeRoom === 'home') cycleCard(1);
          break;
        case 406: closeAllModals(); closeDhikrFocus(); closeNightDim(e.isTrusted); showRoom('mushaf'); break;
        case 415: transport('play'); break;
        case 19: transport('pause'); break;
        case 10252: case 179: transport('toggle'); break;
        case 413: transport('stop'); break;
        case 176: case 417: transport('next'); break;
        case 177: case 412: transport('prev'); break;
        case 33:
          if (topModal() && topModal().id === 'picker-modal') {
            const items = $$('#picker-grid .pk-item');
            const idx = items.indexOf(Focus.cur);
            if (items.length) setFocus(items[Math.max(0, (idx < 0 ? 0 : idx) - 12)]);
          } else if (activeRoom === 'mushaf' && !topModal() && !ND.open && !DF.open) me('prevSpread');
          else handled = false;
          break;
        case 34:
          if (topModal() && topModal().id === 'picker-modal') {
            const items = $$('#picker-grid .pk-item');
            const idx = items.indexOf(Focus.cur);
            if (items.length) setFocus(items[Math.min(items.length - 1, (idx < 0 ? 0 : idx) + 12)]);
          } else if (activeRoom === 'mushaf' && !topModal() && !ND.open && !DF.open) me('nextSpread');
          else handled = false;
          break;
        default: handled = false;
      }
    }
    if (handled) e.preventDefault();
  }

  /* ══════════════════════════════════════════════════════════ pointer (Magic Remote / PC) */
  function bindPointer() {
    // Desktop Studio also binds native buttons and form submissions outside
    // the shared action dispatcher. Authorize only the original control.
    let authorizedControl = null;
    function guardStudioControl(event) {
      if (settingsAuthoritative && !S.safeMode) return;
      const el = event.type === 'submit' ? event.target.closest('.pc-tvform, .tvp-manual')
        : event.target.closest('.pc-tv-item button, .pc-tv-primary button:not(.pc-scan)');
      if (!el || el === authorizedControl) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      guardSafeMode(() => {
        if (!el.isConnected || !inLayer(el)) return false;
        authorizedControl = el;
        try {
          if (event.type === 'submit') el.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
          else el.click();
        } finally { authorizedControl = null; }
      });
    }
    stage.addEventListener('click', (e) => reportActivityDirect(e, 'launcher-click'), true);
    stage.addEventListener('wheel', (e) => { if (e.deltaY || e.deltaX) reportActivityDirect(e, 'launcher-wheel'); }, { capture: true, passive: true });
    stage.addEventListener('click', guardStudioControl, true);
    stage.addEventListener('submit', guardStudioControl, true);
    stage.addEventListener('mouseover', (e) => {
      if (!pointerEnabled) return;
      const el = e.target.closest && e.target.closest('[data-focusable]');
      if (el && el !== Focus.cur && inLayer(el) && isUsable(el)) setFocus(el, { noScroll: true });
    });
    window.addEventListener('itv:scholars-prefs', () => {
      if (activeRoom === 'youtube' && !topModal() && !isUsable(Focus.cur)) setFocus(defaultFocus());
    });
    // Studio owns its native clicks. Mirror Tab focus and recover after a tab or pin rebuilds the list.
    stage.addEventListener('focusin', (e) => {
      if (e.target !== Focus.cur && e.target.matches(NATIVE_FOCUS) && inLayer(e.target)) setFocus(e.target, { noScroll: true });
    });
    stage.addEventListener('click', (e) => {
      const btn = e.target.closest('.pc-studio button');
      if (!btn || !inLayer(btn)) return;
      const row = btn.closest('.pc-item');
      const selector = btn.matches('.pc-pin') ? '.pc-pin' : '.pc-switch';
      const page = btn.closest('.modal'); // the desktop app shows the Studio as a page of Settings
      setTimeout(() => {
        if (btn.isConnected || (page ? topModal() !== page : activeRoom !== 'channels' || topModal())) return;
        const replacement = row && $$('.pc-studio .pc-item').find((item) => item.dataset.q === row.dataset.q);
        const target = (replacement && $(selector, replacement)) || $('.pc-studio .pc-tab.is-on');
        if (isUsable(target) && inLayer(target) && !document.activeElement.matches('input')) setFocus(target);
      });
    }, true);
    stage.addEventListener('click', (e) => {
      invalidateFocusCache();
      if (DM.blackFallback) {
        hideBlackFallback();
        DM.step = 0;
        bridge('setDisplayMode', 0, e.isTrusted);
        return;
      }
      if (ND.open && !DF.open) wakeNightDim();
      if (activeRoom === 'mushaf' && !ND.open) wakeMushafZen();
      if (RM.open) wakeReadingControls();
      if (bannerVisible && e.target.closest && e.target.closest('#prayer-banner')) {
        dismissPrayerBanner();
        return;
      }
      const poly = e.target.closest && e.target.closest('.ayah-poly');
      if (poly && activeRoom === 'mushaf' && !topModal()) {
        exitCursor();
        if (M.tafsirOpen && ME && typeof ME.selectAyah === 'function') {
          ME.selectAyah(+poly.dataset.s, +poly.dataset.a, +poly.dataset.page);
          queueTafsir(0);
        } else {
          me('playFromAyah', +poly.dataset.s, +poly.dataset.a, +poly.dataset.page);
        }
        return;
      }
      if (e.target.classList && e.target.classList.contains('modal-scrim')) { closeModal(); return; }
      const gnpInfo = e.target.closest && e.target.closest('#global-np .gnp-info');
      if (gnpInfo && inLayer(gnpInfo)) { ACTIONS.npOpen(); return; }
      const el = e.target.closest && e.target.closest('[data-focusable]');
      if (!el || !inLayer(el)) return;
      if (el.closest('#quick-launch, #dock')) {
        // A late click can still target a hidden tuner tile. A modified Enter
        // left to the browser can also send a native keyboard click.
        if (familyOpen() || !isUsable(el) || (e.detail === 0 && (e.altKey || e.ctrlKey || e.metaKey))) return;
      }
      if (el === bookEl() || el.hasAttribute('data-scrollbox')) { setFocus(el, { noScroll: true }); return; }
      setFocus(el, { noScroll: true });
      activate(el, e.isTrusted);
    });
    stage.addEventListener('mousemove', (e) => {
      const x = e.clientX, y = e.clientY;
      if (lastPtrX < 0) { lastPtrX = x; lastPtrY = y; return; }
      const dx = x - lastPtrX, dy = y - lastPtrY;
      if (dx * dx + dy * dy > 64) {
        lastPtrX = x;
        lastPtrY = y;
        const resumePointer = !pointerEnabled;
        pointerEnabled = true;
        if (resumePointer) {
          const el = e.target.closest && e.target.closest('[data-focusable]');
          if (el && el !== Focus.cur && inLayer(el) && isUsable(el)) setFocus(el, { noScroll: true });
        }
        if (RM.open) wakeReadingControls();
        if (ND.open && !DF.open) wakeNightDim();
        if (activeRoom === 'mushaf' && !ND.open) wakeMushafZen();
      }
    });
  }

  /* ══════════════════════════════════════════════════════════ lifecycle */
  let trayBgTimer = null;
  function stopTrayBgTimer() {
    if (trayBgTimer) { clearTimeout(trayBgTimer); trayBgTimer = null; }
  }
  function scheduleTrayBgTick() {
    stopTrayBgTimer();
    if (!paused || !HAS_TAURI) return;
    const now = Date.now();
    let delay = 15000;
    if (P && clock) {
      const cached = cachedPrayerState(now, Math.floor(now / 60000));
      const ps = cached && cached.ps;
      if (ps) {
        dispatchTrayTick(ps, now);
        checkAdhanTrigger(ps, now);
        const untilNext = ps.next ? (ps.next.t - now) : Infinity;
        const sincePrev = ps.prev ? (now - ps.prev.t) : Infinity;
        if ((untilNext >= 0 && untilNext <= 75000) || (sincePrev >= 0 && sincePrev <= 65000)) {
          delay = 1000;
        }
      }
    }
    trayBgTimer = setTimeout(scheduleTrayBgTick, delay);
  }
  function setCovered(covered) {
    covered = !!covered;
    // When previewing the launcher in a desktop/phone browser while the TV itself is covered,
    // keep timers alive as long as the browser tab is visible!
    if (covered && !document.hidden && !/web0s|webos/i.test(navigator.userAgent || '')) return;
    if (covered === paused) return;
    paused = covered;
    stage.classList.toggle('paused', covered);
    if (covered) {
      if (capabilities().isRootedLg && (audioState() || {}).pageSurah) reportRemoteNow(false);
      clearTimeout(tickTimer);
      stopCardTimer();
      // On Desktop Tauri minimized to tray, keep a lightweight prayer countdown + Adhan scheduler alive.
      if (HAS_TAURI) scheduleTrayBgTick();
      // Keep Quran recitation / radio playing under Screen Off & Screensaver.
      // Leaving Home for Live TV / YouTube / another app stops audio via TvBridge
      // and the companion's foreground-app guard.
    } else {
      stopTrayBgTimer();
      invalidatePrayerCache();
      lastTickMinute = null;
      lastClockMin = null;
      scheduleTick();
      if (ND.open && !DF.open) wakeNightDim();
      if (!ND.open) startCardTimer();          // Home rotation, or Reading auto-rotate if it was on
    }
  }
  function goHomeFromSystem() {
    closeAllModals();
    closeDhikrFocus();
    // Glasshouse forwards webOSRelaunch for timer boots and programmatic Home launches.
    // On LG the companion owns the display step. A relaunch is navigation only.
    if (!capabilities().isRootedLg) closeNightDim();
    exitCursor();
    clearMushafZen();
    showRoom('home');
  }
  function applyRemoteSettingsPatch(p, rev, opts) {
    if (!p || typeof p !== 'object') return;
    const silent = !!(opts && opts.silent);
    const prevCity = S.cityId, prevTheme = S.theme, prevLang = S.lang;
    const prevBooks = activeBookIds().join(','), prevFilter = S.cardFilter || '', prevPalette = S.cardPalette;
    const fromStorage = !!(opts && opts.storage);
    const mirrorBefore = lastMirrorSave;
    const merged = Object.assign({}, S, p);
    if (!fromStorage) {
      merged.safePinSet = S.safePinSet;
      merged.safePinHash = S.safePinHash;
      merged.safeMode = S.safeMode;
      if (typeof p.safeMode === 'boolean' && p.safeMode !== S.safeMode) applyRemoteSafeMode(p.safeMode);
    }
    if (S.safeMode && !fromStorage && p.uiMode === 'advanced') merged.uiMode = S.uiMode;
    if (!fromStorage && (p.cityId || p.customLoc)) merged.locationPending = false;
    if (p.scholarProgress && window.ScholarLibraries) window.ScholarLibraries.mergeProgress(p.scholarProgress);
    delete merged.scholarProgress;
    if (!fromStorage && p.khatmah && S.khatmah) {
      // A remote bookmark is not evidence that the earlier pages were read.
      merged.khatmah = { doneJuz: S.khatmah.doneJuz, lastPage: p.khatmah.lastPage || S.khatmah.lastPage || 1 };
    }
    if (p.adhan && S.adhan && !fromStorage && adhanStamp(p.adhan) < adhanStamp(S.adhan)) {
      // A newer choice was made on this TV after the remote patch was sent.
      merged.adhan = S.adhan;
    } else if (p.adhan && S.adhan) {
      merged.adhan = Object.assign({}, S.adhan, p.adhan);
      merged.adhan.prayers = Object.assign({}, S.adhan.prayers, p.adhan.prayers);
      merged.adhan.perPrayer = Object.assign({}, S.adhan.perPrayer, p.adhan.perPrayer);
      Object.keys(p.adhan.prayers || {}).forEach(key => {
        if (!(p.adhan.perPrayer || {})[key]) merged.adhan.perPrayer[key] = p.adhan.prayers[key] ? 'audio' : 'off';
      });
    }
    if (p.iqama && S.iqama) merged.iqama = Object.assign({}, S.iqama, p.iqama);
    S = normalizeSettings(merged);
    if (S.theme !== prevTheme) applyTheme(S.theme);
    if (S.lang !== prevLang) { applyLang(S.lang); setTafsirTab(S.lang !== 'ar' ? 'tr' : 'ar'); }
    applyUiMode(S.uiMode);
    applyLargePrint(S.largePrint);
    if (S.cardPalette !== prevPalette) applyCardPalette();
    updateKhatmahBadge();
    updateSafeBadge();
    if (S.safeMode) closeSettingsIfOpen();
    if (activeBookIds().join(',') !== prevBooks || (S.cardFilter || '') !== prevFilter) {
      ensureBooksLoaded(activeBookIds());
      rebuildPool();
    }
    if (AE && AE.setAutoContinue) AE.setAutoContinue(S.autoContinue);
    applySettings({ cityChanged: S.cityId !== prevCity, prayerOnly: true, digitsChanged: true, storage: fromStorage });
    refitAll();
    if (topModal() === $('#settings-modal')) renderSettings();
    if (rev) {
      // An acknowledged patch is dropped by the companion. If the settings mirror did not
      // take the change (write failed or skipped) the patch would be lost, so keep it pending.
      const ack = () => bridge('reportRemote', { ackRev: rev, room: activeRoom });
      // A failed mirror write is retried a few times instead of waiting for the next reconnect.
      const confirm = (write, tries) => write.then(res => {
        if (res && res.ok) { ack(); return; }
        if (tries > 0) setTimeout(() => confirm(bridge('saveSettingsBackup', companionSettings()), tries - 1), 5000);
      });
      if (!capabilities().isRootedLg || fromStorage) ack();
      else if (lastMirrorSave !== mirrorBefore) confirm(lastMirrorSave, 3);
    }
    if (!silent) toast(T('mobileRemoteTitle') || 'تم التحديث من الهاتف ✓');
  }
  async function applyRemoteSafeMode(enabled) {
    const desired = enabled == null ? !S.safeMode : !!enabled;
    if (desired === S.safeMode) return;
    if (capabilities().isRootedLg) {
      // The companion verifies the parent before accepting a remote unlock.
      const backup = await bridge('getSettingsBackup');
      if (backup && backup.safePinSet && backup.settings && backup.settings.safeMode === desired) {
        const next = Object.assign({}, S, { safeMode: desired, safePinSet: true });
        if (!await saveSettings(true, next)) {
          if (desired) { S.safeMode = S.safePinSet = true; updateSafeBadge(); closeSettingsIfOpen(); }
          toast(T('pinUnavailable'));
          return;
        }
        S = next;
        rememberSettings();
        updateSafeBadge();
        if (desired) closeSettingsIfOpen();
        return;
      }
    }
    if (desired && !S.safePinHash && !S.safePinSet) { toast(T('pinSetPrompt')); return; }
    ACTIONS.toggleSafeMode();
  }
  function replayPendingRemotePatches() {
    while (pendingRemotePatches.length) {
      const item = pendingRemotePatches.shift();
      if (!item) continue;
      if (item.type === 'settings-updated') applyRemoteSettingsPatch(item.patch, item.rev, { silent: item.silent });
      else if (item.type === 'safe-mode') applyRemoteSafeMode(item.enabled);
    }
  }
  function reloadLauncher(rev) {
    // The companion retries on its SSE heartbeat while the revisions differ.
    // Recheck local UI state in case the page was covered while the event travelled.
    if (!capabilities().isRootedLg || !/^[a-f0-9]{20}$/.test(rev) ||
        rev === document.documentElement.dataset.launcherRev || document.hidden || paused ||
        activeRoom !== 'home' || topModal() || familyOpen() || RM.open || MJ.open || DF.open ||
        ND.open || DM.step !== 0 || DM.blackFallback) return;
    const audio = audioState();
    if (audio && (audio.playing || audio.loading || audio.active)) return;
    try {
      const key = 'itv.launcherReload.' + rev;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');
      location.reload();
    } catch (_) { /* Without a persistent loop guard leave refresh to Glasshouse. */ }
  }

  function bindLifecycle() {
    window.addEventListener('storage', siblingSettings);
    const b = window.TvBridge;
    if (b && b.onAdhanEnded) b.onAdhanEnded(ev => {
      finishInterruption(ev, 'companion');
    });
    if (capabilities().isAndroidPhone || window.IslamicAndroid) {
      window.__onNativeMediaEvent = function (ev) {
        if (typeof ev === 'string') { try { ev = JSON.parse(ev); } catch (_) { return; } }
        if (ev && ev.type === 'prev') ev.type = 'previous';
        if (ev && /^adhan-(ended|failed|cancelled|canceled|timeout)$/.test(ev.type)) {
          finishInterruption(ev, 'phone');
          return;
        }
        if (ev && ev.source === 'proxy') {
          if (window.ScholarLibraries && typeof window.ScholarLibraries.handleNativeMediaEvent === 'function' && window.ScholarLibraries.handleNativeMediaEvent(ev)) {
            return;
          }
          if (AE && typeof AE.syncExternalMediaEvent === 'function') AE.syncExternalMediaEvent(ev);
          return;
        }
        if (AE && AE.syncNativeMediaState) AE.syncNativeMediaState(ev);
      };
      const phone = window.IslamicAndroid || window.AndroidRemote;
      if (phone && phone.nativeMediaGetState && AE && AE.restoreNativeMediaState) {
        try { AE.restoreNativeMediaState(phone.nativeMediaGetState(), DATA.radios); } catch (_) {}
      }
      window.addEventListener('focus', () => {
        pushPrayerScheduleToCompanion();
        if (topModal() === $('#settings-modal')) renderSettings();
      });
    }
    if (b && typeof b.onCovered === 'function') { try { b.onCovered(setCovered); } catch (e) { console.warn(e); } }
    if (b && typeof b.onHome === 'function') { try { b.onHome(goHomeFromSystem); } catch (e) { console.warn(e); } }
    if (b && typeof b.onNativeAudioEvent === 'function') {
      try {
        b.onNativeAudioEvent((ev) => {
          if (!ev) return;
          if (ev.type === 'launcher-connected') {
            if ((audioState() || {}).pageSurah) reportRemoteSoon();
          } else if (ev.type === 'reload-launcher') {
            reloadLauncher(ev.launcherRev);
          } else if (ev.type === 'next-room') {
            cycleDockRoom();
          } else if (ev.type === 'display-mode') {
            const step = Number(ev.step) || 0;
            const surface = ev.surface || 'home';
            DM.step = step;
            DM.surface = surface;
            if (step === 1 && surface === 'home') {
              hideBlackFallback();
              openNightDimLocal();
            } else if (step === 0) {
              hideBlackFallback();
              closeNightDimLocal();
            } else if (step === 2) {
              // Keep Night Dim open underneath if open; screen panel turns off via Companion.
            }
          } else if (ev.type === 'sleep-update' || ev.type === 'sleep-ended') {
            updateSleepUi();
          } else if (ev.type === 'custom-updated') {
            syncCustomFromCompanion();
            toast(T('tstPhoneUpdated'));
          } else if (ev.type === 'mushaf-offline') {
            Object.assign(OFFLINE, ev);
            updateOfflineBoxUi();
            if (!ev.running && ev.cachedPages >= ev.totalPages) toast(T('tstDlDone'));
          } else if (ev.type === 'scholars-progress') {
            syncScholarSeries();
          } else if (ev.type === 'adhan-fired') {
            companionFired(ev);
          } else if (ev.type === 'auto-wake') {
            const session = ev.session || ev;
            if (session.nightDim === true && DM.step !== 2) {
              DM.step = 1;
              DM.surface = 'home';
              openNightDimLocal();
            }
          } else if (ev.type === 'suhoor-alarm') {
            showSuhoorControls(ev.alarm);
          } else if (ev.type === 'suhoor-ended') {
            hideSuhoorControls();
          } else if (ev.type === 'settings-updated' && ev.patch && typeof ev.patch === 'object') {
            if (!settingsAuthoritative) {
              pendingRemotePatches.push({ type: 'settings-updated', patch: ev.patch, rev: ev.rev, silent: ev.silent === true });
              return;
            }
            applyRemoteSettingsPatch(ev.patch, ev.rev, { silent: ev.silent === true });
          } else if (ev.type === 'remote-cmd') {
            // Studio input was counted when accepted. An SSE replay is not new input.
            const act = ev.action, pl = ev.payload || {};
            if (act === 'page-control') { handlePageControl(pl); return; }
            const needs = act === 'play-surah' || act === 'play-radio' ? 'audio' : /^mushaf-/.test(act) ? 'mushaf' : act === 'adhkar-open' ? 'adhkar' : '';
            if (needs && hiddenRoom(needs)) {
              // The family hid this section on the TV: the remote does not open it by another way.
            } else if (act === 'room') {
              closeAllModals(); closeNightDim(); closeDhikrFocus();
              if (pl.room === 'masjid') { openMasjid(); }
              else {
                if (MJ.open) closeMasjid();
                // The Studio's channels button means the dish channels, which are in the TV section.
                showRoom(pl.room === 'channels' && SEC.hasTv && !advancedOnly('tv') ? 'tv' : pl.room || 'home');
                // "Open the radios" on the phone or the Studio says "audio, listen view"; the radios are in Live.
                if (pl.room === 'audio' && pl.view === 'listen' && !familyOff('audio')) { showRoom('channels'); focusRadios(); }
                else if (pl.room === 'audio' && pl.view) ACTIONS.audioTab(pl.view);
              }
            } else if (act === 'play-surah') {
              const recId = pl.reciter || S.audioReciter || (DATA.reciters[0] && DATA.reciters[0].id);
              const sNum = clamp(parseInt(pl.surah, 10) || 1, 1, 114);
              AU.reciterId = recId; AU.surah = sNum; S.audioReciter = recId;
              if (!settingsAuthoritative) pendingRemotePatches.push({ type: 'settings-updated', patch: { audioReciter: recId }, silent: true });
              else saveSettings();
              playSurah();
            } else if (act === 'play-radio') {
              let r = radioById(pl.id);
              if (!r && typeof pl.url === 'string' && /^https?:\/\//i.test(pl.url.trim())) {
                const url = pl.url.trim();
                r = { id: pl.id || ('remote-' + Date.now()), name: pl.name || T('liveNow'), subtitle: pl.subtitle || '', url: url, urls: [url] };
              }
              if (r) startRadio(r);
            } else if (act === 'sleep-after-track') {
              if (AE && typeof AE.setSleepEndOfSurah === 'function') AE.setSleepEndOfSurah(true);
              updateSleepUi();
            } else if (act === 'open-qibla' && !hiddenRoom('qibla')) {
              closeAllModals(); closeNightDim(); closeDhikrFocus();
              if (MJ.open) closeMasjid();
              if (window.IslamicQibla && typeof window.IslamicQibla.open === 'function') window.IslamicQibla.open();
              else if (window.QiblaScreen && typeof window.QiblaScreen.open === 'function') window.QiblaScreen.open();
              else if (ACTIONS.openQibla) ACTIONS.openQibla();
            } else if (act === 'pair-request') {
              showPairRequest(pl);
            } else if (act === 'pair-closed') {
              closePairRequest(pl.id);
            } else if (act === 'pair-prompt') {
              const showPin = (p) => { if (p) toast(T('tstPairPin', { pin: p }), 20000); };
              if (pl && pl.pin) showPin(pl.pin);
              else if (hasBridge('getCustom')) {
                syncCustomFromCompanion().then((res) => showPin((res && res.pin) || CUSTOM_INFO.pin)).catch(() => showPin(CUSTOM_INFO.pin));
              } else if (CUSTOM_INFO.pin) {
                showPin(CUSTOM_INFO.pin);
              }
            } else if (act === 'mushaf-jump') {
              closeAllModals(); closeNightDim(); closeDhikrFocus();
              if (MJ.open) closeMasjid();
              if (activeRoom !== 'mushaf') showRoom('mushaf');
              if (pl.delta === 1 || pl.delta === 'next') me('nextSpread');
              else if (pl.delta === -1 || pl.delta === 'prev') me('prevSpread');
              else if (pl.surah) me('goToSurah', clamp(parseInt(pl.surah, 10) || 1, 1, 114));
              else if (pl.juz) me('goToJuz', clamp(parseInt(pl.juz, 10) || 1, 1, 30));
              else if (pl.page) me('goToPage', clamp(parseInt(pl.page, 10) || 1, 1, 604));
            } else if (act === 'mushaf-tafsir') {
              if (activeRoom !== 'mushaf') showRoom('mushaf');
              toggleTafsir(pl.open == null ? undefined : !!pl.open);
            } else if (act === 'mushaf-play') {
              if (activeRoom !== 'mushaf') showRoom('mushaf');
              if (pl.cmd === 'next') me('nextAyah');
              else if (pl.cmd === 'prev') me('prevAyah');
              else if (pl.cmd === 'theme') me('cycleTheme');
              else mPlay();
            } else if (act === 'adhkar-open') {
              closeAllModals(); closeNightDim();
              if (MJ.open) closeMasjid();
              const catMap = { masaa: 'masa', afterPrayer: 'prayer', after: 'prayer' };
              const catId = catMap[pl.cat] || pl.cat || 'sabah';
              if (pl.focus) {
                openDhikrFocus(catId);
              } else {
                showRoom('adhkar');
                if (catId && DATA.adhkar.some((x) => x.id === catId)) { AU.group = catId; renderAdhkar(); }
              }
            } else if (typeof act === 'string' && /^reading[A-Z]/.test(act)) {
              handleReadingRemote(act, pl);
            } else if (act === 'safe-mode') {
              if (!settingsAuthoritative) {
                pendingRemotePatches.push({ type: 'safe-mode', enabled: pl.enabled });
                return;
              }
              applyRemoteSafeMode(pl.enabled);
            }
            reportRemoteNow();
          }
        });
      } catch (e) { console.warn(e); }
    }
    document.addEventListener('visibilitychange', () => setCovered(document.hidden));
    if (AE && AE.setVisibleRadios) AE.setVisibleRadios(() => DATA.radios);
    if (AE && AE.setLabelFormatters) AE.setLabelFormatters({
      radio: (r, program) => ({
        title: radioText(r, 'name'),
        subtitle: program && (S.lang === 'ar' || BASE_DATA.radios.indexOf(r) < 0) ? program.title : radioText(r, 'subtitle')
      }),
      surah: (num, rc) => ({ title: T('lq.surah', { name: surahName(num) }), subtitle: reciterName(rc) })
    });
    if (AE && typeof AE.subscribe === 'function') { try { AE.subscribe(st => {
      renderNowPlaying(st);
      if (st && st.active && st.originRoom === 'suhoor' && !activeSuhoor) showSuhoorControls();
    }); } catch (e) { console.warn(e); } }
    if (ME && typeof ME.subscribe === 'function') {
      try {
        ME.subscribe((st) => {
          if (markingPages) return;
          if (M.inited || activeRoom === 'mushaf') renderMushaf(st);
          if (activeRoom === 'home') refreshQuickLaunch();
          updateNdQuickLaunch();
          if (ND.open) {
            const ast = audioState();
            if (ast && ast.active && ast.mode === 'mushaf') renderNightDimPanel(ast);
          }
        });
      } catch (e) { console.warn(e); }
    }
  }

  /* ══════════════════════════════════════════════════════════ boot */
  const supportedLang = (code) => I18N && I18N.LANGS && I18N.LANGS.some((l) => l.code === code);
  let qp, urlLang, isDemoPreview = false, isWallpaperSurface = false;
  try {
    qp = new URLSearchParams(location.search || '');
    const lang = qp.get('lang');
    if (supportedLang(lang)) urlLang = lang;
    const docMode = (document.documentElement.dataset && document.documentElement.dataset.mode) || '';
    isDemoPreview = qp.get('demo') === '1';
    isWallpaperSurface = qp.get('wallpaper') === '1' || docMode === 'wallpaper';
  } catch (_) {}
  /** The first supported UI language among the browser's preferred languages ('' when none). */
  function detectBrowserLang() {
    let list = [];
    try { list = (navigator.languages && navigator.languages.length) ? Array.prototype.slice.call(navigator.languages) : [navigator.language || '']; } catch (_) { list = []; }
    for (let i = 0; i < list.length; i++) {
      let code = String(list[i] || '').toLowerCase().split(/[-_]/)[0];
      if (code === 'in') code = 'id';
      if (code === 'pes' || code === 'prs') code = 'fa';
      if (code === 'zsm') code = 'ms';
      if (supportedLang(code)) return code;
    }
    return '';
  }
  function applyPreviewQueryParams(target, saved) {
    if (!qp) return;
    try {
      if (urlLang) target.lang = urlLang;
      else if (!(saved && supportedLang(saved.lang))) {
        // No language saved yet (first launch on any surface): follow the device / browser language.
        const browserLang = detectBrowserLang();
        if (browserLang) target.lang = browserLang;
        else if (!IS_TV) target.lang = 'en';
      }
      const qt = qp.get('theme');
      if (qt && VALID_THEMES.has(qt)) {
        // A dark reading card kept from another theme does not belong on a light page.
        if (window.IslamicThemes.get(qt).light && target.theme !== qt && target.cardPalette === 'night') target.cardPalette = 'auto';
        target.theme = qt;
      }
      const qui = qp.get('ui');
      if (!target.safeMode && (qui === 'simple' || qui === 'advanced')) target.uiMode = qui;
      if (qp.get('fs') === 'large') target.largePrint = true;
      if (qp.get('kahf') === '1') PREVIEW_KAHF = true;
      if (qp.get('ramadan') === '1') PREVIEW_RAMADAN = true;
      if (qp.get('eid') === '1') PREVIEW_EID = true;
    } catch (_) {}
  }
  function startLibraryLoad() {
    if (!LOADER || typeof LOADER.init !== 'function') return;
    try {
      LOADER.init().then(() => {
        onLibraryUpdate();
        const first = S.cardFilter && S.cardFilter !== '__favorites__' ? activeBookIds().concat([S.cardFilter]) : activeBookIds();
        return LOADER.loadBooks(first);
      }).then(() => {
        const rest = ALL_BOOK_IDS.filter((id) => !LOADER.isLoaded(id));
        if (!rest.length) return;
        const later = () => { LOADER.loadBooks(rest).catch(() => {}); };
        if (typeof requestIdleCallback === 'function') requestIdleCallback(later, { timeout: 2500 }); else setTimeout(later, 600);
      }).catch((e) => console.warn('[library]', e));
    } catch (e) { console.warn('[library]', e); }
  }
  /** Deep links (index.html#mushaf, #youtube, #audio, #adhkar, #channels, #night, #settings, #books, #wizard, #pin …). */
  function openFromHash(hash) {
    if (!hash) return;
    if (ROOM_ALIAS[hash]) hash = ROOM_ALIAS[hash];
    if (ROOM_ENTER[hash]) showRoom(hash);
    else if (hash === 'night') openNightDim();
    else if (hash === 'settings') { if (!phoneRoute('settings')) openSettings(); }
    else if (hash === 'books') openBooksModal();
    else if (hash === 'wizard') guardSafeMode(openWizard);
    else if (hash === 'pin') whenSettingsReady(() => {
      if (S.safeMode) guardSafeMode(() => true);
      else ACTIONS.toggleSafeMode();
    });
    else if (hash === 'masjid') openMasjid();
    else if (hash === 'khatmah') openKhatmah();
    else if (hash === 'reading') openReading();
    else if (hash === 'qibla' && !hiddenRoom('qibla') && ACTIONS.openQibla) ACTIONS.openQibla(); // lane4: qibla-screen.js
  }
  function boot() {
    hydrateIcons($('#room-home'));
    // Device-neutral copy away from the TV ("Saved automatically on this device")
    platformLabels();
    if (!IS_TV) $$('[data-i18n="settingsSub"]').forEach((el) => el.setAttribute('data-i18n', 'settingsSubDevice'));
    hydrateIcons($('#dock'));
    const idleHydrate = () => hydrateIcons(document);
    if (typeof requestIdleCallback === 'function') requestIdleCallback(idleHydrate, { timeout: 1200 });
    else setTimeout(idleHydrate, 400);
    const pcBodyEl = $('#pc-body');
    if (pcBodyEl) pcBodyEl.addEventListener('click', () => {
      if (!document.body.classList.contains('mode-wallpaper')) openReading();
    });
    cacheHomeRefs();
    fitStage();
    window.addEventListener('resize', fitStage);
    window.addEventListener('orientationchange', fitStage);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) fitStage(); });
    window.addEventListener('pageshow', fitStage);
    if (window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
      window.visualViewport.addEventListener('resize', fitStage);
    }
    if (typeof ResizeObserver === 'function') {
      new ResizeObserver(fitStage).observe(document.documentElement);
    }
    window.addEventListener('resize', scheduleTopbarFit);
    (() => {
      const pills = $('#room-home .tb-pills');
      const side = $('#room-home .tb-left');
      if (!side || typeof MutationObserver !== 'function') return;
      const mo = new MutationObserver(scheduleTopbarFit);
      mo.observe(side, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden'] });
      // The centred Gregorian date is filled in after boot and changes the side columns' width: refit then too.
      const greg = $('#greg-date');
      if (greg) mo.observe(greg, { subtree: true, childList: true, characterData: true });
      if (typeof ResizeObserver === 'function') {
        let lastSideW = 0;
        new ResizeObserver(() => { const w = side.clientWidth; if (w !== lastSideW) { lastSideW = w; scheduleTopbarFit(); } }).observe(side);
      }
      if (pills) scheduleTopbarFit();
      new MutationObserver(scheduleTopbarFit).observe(document.documentElement, { attributes: true, attributeFilter: ['lang', 'dir'] });
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleTopbarFit).catch(() => {});
    })();
    document.addEventListener('keyup', () => { stage.classList.remove('is-repeat'); invalidateFocusCache(); }, true);

    // Resolve settings independently of Mushaf & Adhkar so authoritative Safe Mode/Wizard checks are never blocked
    const settingsP = storeGet('settings', null).catch(() => null);
    const adhkarP = storeGet('adhkarCounts', null).catch(() => null);
    // loadPrefs returns the display bookmark only. Restore the read-page list
    // from the same backing store even on a TV without a local snapshot.
    const mushafPrefP = Promise.all([
      ME && ME.loadPrefs ? Promise.resolve(ME.loadPrefs()).catch(() => null) : null,
      storeGet('mushaf_prefs', null), storeGet('mushafPrefs', null)
    ]).then(([bookmark, prefs, legacy]) => {
      const saved = prefs || legacy;
      return bookmark ? Object.assign({}, saved, bookmark) : saved;
    }).catch(() => null);

    let resolveBootRendered;
    const bootRenderedP = new Promise((r) => { resolveBootRendered = r; });
    bootRenderedPromise = bootRenderedP;
    let resolveSettingsReady;
    settingsReadyPromise = new Promise((r) => { resolveSettingsReady = r; });

    mushafPrefP.then((loadedMushaf) => {
      if (loadedMushaf && typeof loadedMushaf === 'object') {
        savedMushafPrefs = loadedMushaf;
        bootRenderedP.then(() => {
          if (activeRoom === 'home') refreshQuickLaunch();
          syncReadJuz();
          if (topModal() === $('#khatmah-modal')) renderKhatmah();
          else updateKhatmahBadge();
          updateNdQuickLaunch();
        });
      }
    });
    Promise.all([adhkarP, bootRenderedP]).then(([savedAdhkar]) => {
      hydrateAdhkarCounts(savedAdhkar);
    });

    const resolveAuthoritativeSettings = () => settingsP.then(async saved => {
      const rooted = capabilities().isRootedLg;
      let backup = rooted || !saved ? await bridge('getSettingsBackup') : null;
      // Glasshouse storage answers null on a timeout and the companion may still be starting.
      // That is not a first run: retry before falling back to defaults (Adhan off).
      for (let attempt = 0; rooted && !saved && !(backup && backup.ok) && attempt < 3; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 2000));
        saved = await storeGet('settings', null).catch(() => null);
        if (!saved) backup = await bridge('getSettingsBackup');
      }
      const mirrored = backup && backup.ok && backup.settings;
      const raw = saved || mirrored || null;
      let reconciled = false;
      if (raw && saved && mirrored && mirrored.adhan && adhanStamp(mirrored.adhan) > adhanStamp(saved.adhan)) {
        // The companion holds a newer Adhan choice (for example from Studio while Home was closed).
        raw.adhan = Object.assign({}, mirrored.adhan);
        reconciled = true;
      }
      let migrated = false;
      if (raw && rooted && mirrored) {
        raw.safePinSet = !!backup.safePinSet;
        raw.safeMode = !!mirrored.safeMode;
      }
      if (raw && /^\d{4}$/.test(raw.safePin || '')) {
        const candidate = Object.assign({}, raw);
        delete candidate.safePin;
        try {
          if (!raw.safePinSet) candidate.safePinHash = await hashPin(String(raw.safePin));
          if (await storeSet('settings', candidate) !== true) throw new Error('PIN migration write failed');
          Object.assign(raw, candidate);
          delete raw.safePin;
          migrated = true;
        } catch (_) {
          // Leave the original record intact for a retry on next boot.
          legacyProtectionLocked = true;
          toast(T('pinUnavailable'));
        }
      }
      // Refill an empty companion mirror: without it the companion has no Adhan choice and arms no wake.
      const refill = !!(rooted && saved && backup && backup.ok && !backup.settings);
      return { raw, isFirstRun: !raw, restoredFromBackup: migrated || reconciled || refill || !!(!saved && mirrored) };
    });

    // First launch on every installed surface (LG TV, Android TV, Desktop, Extension, PWA, phone, web); the instant
    // ?demo=1 preview and the live wallpaper never block on it. Away from the TV only a true first run (no saved
    // settings yet) opens it, so long-time web users are not interrupted.
    const maybeOpenFirstRunWizard = () => {
      if (isDemoPreview || isWallpaperSurface) return;
      const hash = (location.hash || '').slice(1);
      const hasHashOverlay = !!(ROOM_ENTER[hash] || ROOM_ALIAS[hash] || ['night', 'settings', 'books', 'wizard', 'pin', 'masjid', 'khatmah', 'reading', 'qibla'].indexOf(hash) >= 0);
      const pending = IS_TV ? (!S.wizardDone || S.wizardPending) : (!!S.wizardPending && !S.wizardDone);
      if (!hasHashOverlay && pending && topModal() !== $('#wizard-modal')) openWizard();
    };

    const finishBoot = (effectiveSaved, isFirstRun, fastBoot) => {
      S = normalizeSettings(effectiveSaved);
      if (isFirstRun) {
        S.locationPending = !isDemoPreview && !isWallpaperSurface;
        S.cityId = detectInitialCityId();
        S.wizardPending = !isDemoPreview && !isWallpaperSurface;
      }
      applyPreviewQueryParams(S, effectiveSaved);
      if (!fastBoot) {
        settingsAuthoritative = true;
        rememberSettings();
        try {
          if (S.wizardDone && !legacyProtectionLocked) localStorage.setItem('itv.settings.fast', JSON.stringify(S));
          else localStorage.removeItem('itv.settings.fast');
        } catch (_) {}
      }
      applyTheme(S.theme);
      applyCardPalette();
      applyLang(S.lang, { bootScoped: true });
      applyUiMode(S.uiMode);
      applyLargePrint(S.largePrint);
      M.tafsirTab = (S.lang && S.lang !== 'ar') ? 'tr' : 'ar';
      setTafsirTab(M.tafsirTab);
      updateKhatmahBadge();
      updateSafeBadge();
      if (AE && typeof AE.setAutoContinue === 'function') AE.setAutoContinue(S.autoContinue);
      if (P) initLocation();
      else $('#next-label').textContent = T('tstPrayerCalcFail');
      if (!adhkarHydrated) AU.countsDay = todayKey();
      buildDial();
      buildPrayerList();
      buildCards();
      fillCard({ skipFit: true });
      window.addEventListener('islamic-library:update', onLibraryUpdate);
      refreshQuickLaunch();
      renderNowPlaying(audioState());
      bindLifecycle();
      bindPointer();
      document.addEventListener('keydown', onKey, true);
      scheduleTick();
      setInterval(() => { if (!paused) refreshWeather(); }, 30 * 60000);
      setFocus(defaultFocus());
      startCardTimer();
      bootRendered = true;
      resolveBootRendered(true);
      // Preview deep links: index.html#mushaf, #youtube, #audio, #adhkar, #channels, #night, #settings, #books, #wizard, #pin
      openFromHash((location.hash || '').slice(1));
      window.addEventListener('hashchange', () => {
        const hash = location.hash.slice(1);
        // A manually followed fragment already created its own entry.
        if (!HIST_OFF && hash && hash !== 'home' && (ROOM_ENTER[hash] || ROOM_ALIAS[hash])) {
          history.replaceState({ itvLayer: 1 }, '');
          HIST.armed = true;
        }
        openFromHash(hash);
      });
      requestAnimationFrame(() => {
        stage.classList.remove('is-booting');
        buildMihrab();
        fitCard();
        // v5: defer 851-entry library load & non-critical companion fetches until after first paint
        setTimeout(startLibraryLoad, 120);
        setTimeout(() => {
          syncPowerConfig();
          syncCustomFromCompanion();
          syncScholarSeries();
          pushPrayerScheduleToCompanion();
          refreshWeather();
          if (hasBridge('getDisplayStatus')) {
            bridge('getDisplayStatus').then((ds) => {
              if (!ds || ds.ok === false) return;
              DM.step = Number(ds.step) || 0;
              DM.surface = ds.surface || 'home';
              if (DM.step === 1 && DM.surface === 'home') openNightDimLocal();
            });
          }
        }, 350);
      });
      setTimeout(() => { syncOfflineStatus(); reportRemoteNow(true); }, 1400);
      const fontsReady = CL && typeof CL.ready === 'function' ? CL.ready() : (document.fonts && document.fonts.ready ? document.fonts.ready : null);
      if (fontsReady && typeof fontsReady.then === 'function') fontsReady.then(() => refitAll()).catch(() => {});
      // Background idle pre-warm so switching to YouTube or Channels is instant.
      setTimeout(() => {
        if (paused || isWallpaperSurface || document.body.classList.contains('mode-wallpaper')) return;
        if (capabilities().hasSatellite) {
          bridge('getCatalogue');
          bridge('getChannels').then((res) => {
            const arr = Array.isArray(res) ? res : (res && Array.isArray(res.channels) ? res.channels : []);
            const tvList = arr.filter((c) => c && !c.radio).map((c) => ({ number: c.number != null ? c.number : c.channelNumber, name: c.name || c.title || '' })).filter((c) => c.name);
            if (tvList.length) bridge('syncTvChannels', tvList);
          });
        }
        // Without a companion the list comes from the internet, so it waits until Scholars is opened.
        if (!YT.cache.all && reachableCompanionBase()) {
          bridge('fetchYouTubeFeed', null, 36).then((res) => {
            if (YT.cache.all || !res || res.ok === false || !Array.isArray(res.videos)) return;
            const videos = res.videos.map(normVideo).filter((v) => v.id && v.sheikh);
            if (!videos.length) return;
            YT.cache.all = { videos: videos, note: res.fromCache ? 'ytCachedNote' : '', at: Date.now() };
          });
        }
      }, 1800);
    };

    let fastLocal = null;
    try { fastLocal = JSON.parse(localStorage.getItem('itv.settings.fast') || 'null'); } catch (_) {}
    const canFastBoot = !!(fastLocal && typeof fastLocal === 'object' && fastLocal.wizardDone === true);
    if (canFastBoot) {
      // Use fastLocal strictly for visual first paint; authoritative settings reconcile independently below
      finishBoot(fastLocal, false, true);
      resolveAuthoritativeSettings().then(({ raw, isFirstRun, restoredFromBackup }) => {
        const candidate = normalizeSettings(raw);
        if (isFirstRun) {
          candidate.locationPending = !isDemoPreview && !isWallpaperSurface;
          candidate.cityId = detectInitialCityId();
          candidate.wizardPending = !isDemoPreview && !isWallpaperSurface;
        }
        applyPreviewQueryParams(candidate, raw);
        const changed = JSON.stringify(candidate) !== JSON.stringify(S);
        const prevCity = S.cityId, prevTheme = S.theme, prevLang = S.lang;
        const prevBooks = activeBookIds().join(','), prevFilter = S.cardFilter || '', prevPalette = S.cardPalette;
        const prevDigits = S.digits, prevLarge = S.largePrint;
        S = candidate;
        settingsAuthoritative = true;
        rememberSettings();
        try {
          if (S.wizardDone && !legacyProtectionLocked) localStorage.setItem('itv.settings.fast', JSON.stringify(S));
          else localStorage.removeItem('itv.settings.fast');
        } catch (_) {}
        if (restoredFromBackup) saveSettings();
        if (changed) {
          if (S.theme !== prevTheme) applyTheme(S.theme);
          if (S.lang !== prevLang) { applyLang(S.lang); setTafsirTab(S.lang !== 'ar' ? 'tr' : 'ar'); }
          applyUiMode(S.uiMode);
          if (S.largePrint !== prevLarge) applyLargePrint(S.largePrint);
          if (S.cardPalette !== prevPalette) applyCardPalette();
          updateKhatmahBadge();
          if (AE && typeof AE.setAutoContinue === 'function') AE.setAutoContinue(S.autoContinue);
          if (activeBookIds().join(',') !== prevBooks || (S.cardFilter || '') !== prevFilter) {
            ensureBooksLoaded(activeBookIds());
            rebuildPool();
          }
          if (P) {
            initLocation();
            lastTickMinute = null; lastClockMin = null; lastPrayerSig = '';
            if (S.digits !== prevDigits) buildDial();
            scheduleTick();
          }
          pushPrayerScheduleToCompanion();
          if (S.cityId !== prevCity) refreshWeather();
          refitAll();
        }
        updateSafeBadge();
        if (S.safeMode) closeSettingsIfOpen();
        else if (changed && topModal() === $('#settings-modal')) renderSettings();
        replayPendingRemotePatches();
        if (S.safeMode) closeSettingsIfOpen();
        maybeOpenFirstRunWizard();
        resolveSettingsReady(true);
      });
    } else {
      resolveAuthoritativeSettings().then(({ raw, isFirstRun, restoredFromBackup }) => {
        finishBoot(raw, isFirstRun, false);
        if (restoredFromBackup) saveSettings();
        replayPendingRemotePatches();
        if (S.safeMode) closeSettingsIfOpen();
        maybeOpenFirstRunWizard();
        resolveSettingsReady(true);
      });
    }
  }

  function getFamilySnapshot() {
    const libs = window.ScholarLibraries;
    return {
      mode: S.uiMode, safe: S.safeMode ? 1 : 0, lang: S.lang, theme: S.theme, cityId: S.cityId,
      hiddenTabs: S.hiddenTabs.slice(), hiddenBooks: ALL_BOOK_IDS.filter(id => S.books.indexOf(id) < 0),
      hiddenScholars: libs && libs.prefs ? libs.prefs().hidden : [],
      adhanEnabled: S.adhan.enabled ? 1 : 0, iqama: Object.assign({}, S.iqama),
      method: S.method || '', madhab: S.madhab || '', adjust: S.adjust.slice(), hijriAdjust: S.hijriAdjust | 0,
      tzAdjustHr: S.tzAdjustHr | 0
    };
  }
  function applyFamilySync(raw) {
    if (!settingsAuthoritative || !raw || !window.FamilySync || legacyProtectionLocked) return Promise.resolve(false);
    const cfg = window.FamilySync.sanitizeConfig(raw);
    // A list the code does not carry leaves this device's own, so an incomplete code can never lift a restriction.
    const books = cfg.hiddenBooks ? ALL_BOOK_IDS.filter(id => cfg.hiddenBooks.indexOf(id) < 0) : S.books.slice();
    if (!window.FamilySync.complete(raw) || !books.length || !supportedLang(raw.lang) || !VALID_THEMES.has(raw.theme) ||
        !P || !P.CITIES.some(c => c.id === raw.cityId) || !['simple', 'advanced'].includes(raw.mode)) {
      toast(T('fs.invalid'));
      return Promise.resolve(false);
    }
    const protectionChange = !!cfg.safe !== S.safeMode;
    const enabling = !!cfg.safe && !S.safeMode;
    const setting = enabling && !S.safePinSet && !S.safePinHash;
    // Only what the code carries: an older code, or a method this version does not know, leaves this device's own.
    const times = {};
    ['madhab', 'adjust', 'hijriAdjust', 'tzAdjustHr'].forEach(k => { if (cfg[k] !== undefined) times[k] = cfg[k]; });
    if (cfg.method === '' || P.METHODS.indexOf(cfg.method) >= 0) times.method = cfg.method;
    const commit = async pin => {
      const next = normalizeSettings(Object.assign({}, S, times, {
        uiMode: cfg.mode, lang: cfg.lang, theme: cfg.theme, cityId: cfg.cityId,
        customLoc: cfg.cityId === S.cityId ? S.customLoc : null, locationPending: false,
        hiddenTabs: cfg.hiddenTabs || S.hiddenTabs, books, iqama: cfg.iqama || S.iqama,
        cardFilter: cfg.hiddenBooks && cfg.hiddenBooks.indexOf(S.cardFilter) >= 0 ? '' : S.cardFilter,
        adhan: Object.assign({}, S.adhan, { enabled: !!cfg.adhanEnabled })
      }));
      if (next.lang !== S.lang) next.digits = languageDigits(next.lang);
      if (!!cfg.safe !== S.safeMode) {
        await setProtection(!!cfg.safe, setting ? pin : '', setting ? '' : pin, next);
      } else if (!await saveSettings(true, next)) {
        toast(T('pcSaveError'));
        return false;
      }
      applyRemoteSettingsPatch(next, null, { storage: true, silent: true });
      rememberSettings();
      if (window.ScholarLibraries && cfg.hiddenScholars) window.ScholarLibraries.setHidden(cfg.hiddenScholars);
      if (capabilities().isRootedLg && !protectionChange) bridge('saveSettingsBackup', companionSettings());
      return true;
    };
    if (!enabling) return guardSafeMode(commit, T('safeModeLabel'));
    return new Promise(resolve => {
      openPinModal(setting ? 'set' : 'verify', T(setting ? 'pinSetPrompt' : 'safeModeLabel'), pin =>
        commit(pin).then(resolve, () => { toast(T('pinUnavailable')); resolve(false); }));
      PIN.onCancel = () => resolve(false);
    });
  }

  window.__ISLAMIC_APP__ = {
    getFamilySnapshot, applyFamilySync, whenFamilyReady: whenBootAndSettingsReady,
    setTheme: (id) => {
      if (!VALID_THEMES.has(id)) return;
      whenSettingsReady(() => {
        S.theme = id;
        applyTheme(id);
        saveSettings();
        refitAll();
      });
    },
    setLang: (code) => {
      if (!supportedLang(code)) return;
      whenSettingsReady(() => {
        S.lang = code;
        applyLang(code);
        setTafsirTab(code && code !== 'ar' ? 'tr' : 'ar');
        updateKhatmahBadge();
        applySettings({ digitsChanged: true });
        if (nativeAlarms()) pushPrayerScheduleToCompanion();
        refitAll();
      });
    },
    setCity: (query) => {
      if (!query) return;
      whenBootAndSettingsReady(() => {
        if (!P || !P.CITIES) return;
        const raw = String(query).trim();
        const q = raw.toLowerCase();
        const exactMatch = (c) => {
          const en = c.en ? c.en.toLowerCase() : '';
          const cEn = c.countryEn ? c.countryEn.toLowerCase() : '';
          const ar = c.ar || '';
          const cAr = c.countryAr || '';
          return (c.id && c.id.toLowerCase() === q) ||
            (en && en === q) ||
            (ar && ar === raw) ||
            (c.nameEn && c.nameEn.toLowerCase() === q) ||
            (c.nameAr && c.nameAr === raw) ||
            (en && cEn && (en + ', ' + cEn) === q) ||
            (ar && cAr && ((ar + '، ' + cAr) === raw || (ar + ', ' + cAr) === raw));
        };
        const subMatch = (c) =>
          (c.en && c.en.toLowerCase().indexOf(q) >= 0) ||
          (c.ar && c.ar.indexOf(raw) >= 0) ||
          (c.nameEn && c.nameEn.toLowerCase().indexOf(q) >= 0) ||
          (c.nameAr && c.nameAr.indexOf(raw) >= 0);
        const found = P.CITIES.find(exactMatch) || P.CITIES.find(subMatch);
        if (!found) return;
        S.locationPending = false;
        S.cityId = found.id;
        S.customLoc = null;
        S.method = '';
        S.madhab = '';
        applySettings({ cityChanged: true });
      });
    },
    setNightDim: (on) => {
      const want = !!on;
      whenBootAndSettingsReady(() => {
        if (want !== !!ND.open) {
          if (want) openNightDim(); else closeNightDim();
        }
      });
    },
    testAdhan: () => playAdhanAudio((S.adhan && S.adhan.muezzin) || 'makkah', T('tstAdhanTest'), true),
    toast: (msg) => toast(msg),
    getState: () => ({ theme: S.theme, lang: S.lang, cityId: S.cityId }),
    /** Live wallpaper package only (tools/wallpaper/wallpaper-sky.js): raw times for the sky, and the card controls. */
    wallpaper: {
      prayer: () => {
        if (!P || !clock) return null;
        const ps = cachedPrayerState(Date.now()).ps;
        return { times: ps.d.T0.slice(0, 6), progress: ps.progress, lat: city ? city.lat : 0 };
      },
      /** Days left to Ramadan 1, or during Ramadan to Eid al-Fitr, on the app's own Hijri calendar. */
      ramadan: () => {
        if (!P || !clock) return null;
        const now = daySchedule(Date.now()).T0[2], inside = hijriOf(now).month === 8, want = inside ? 9 : 8; // from Dhuhr: Maghrib drifts, so evenings slipped a day
        let days = 0;
        while (days < 400 && hijriOf(now + days * 86400000).month !== want) days++;
        let text = String(days);
        try { text = new Intl.NumberFormat(S.lang + '-u-nu-latn', { style: 'unit', unit: 'day', unitDisplay: 'long' }).format(days); } catch (_) {}
        return days && days < 400 ? { days, text: N(text), eid: inside ? T('eidFitr') : '' } : null;
      },
      fit: (fn) => { wallpaperFit = fn || null; fitStage(); fitTopbar(); refitAll(); },
      cities: () => (P && P.CITIES ? P.CITIES : []),
      place: () => (city ? (isRtlLang() ? city.ar : city.en || city.ar) : ''),
      /** What decides the times on screen. The desktop app hands its own to its wallpaper, so the two always agree. */
      times: () => {
        if (!settingsAuthoritative) return null;
        const out = { lang: S.lang, digits: S.digits };
        TIME_KEYS.forEach((k) => { out[k] = S[k]; });
        return out;
      },
      follow: (from) => whenBootAndSettingsReady(() => {
        const next = Object.assign({}, S, { locationPending: false });
        TIME_KEYS.forEach((k) => { if (from[k] !== undefined) next[k] = from[k]; });
        if (!P || !P.CITIES.some((c) => c.id === next.cityId)) next.cityId = S.cityId;
        if (from.digits && from.lang === S.lang) next.digits = from.digits; // another language has its own digits
        S = normalizeSettings(next);
        applySettings({ cityChanged: true, digitsChanged: true });
      }),
      step: (dir) => cycleCard(dir < 0 ? -1 : 1),
      hold: (on) => { wallpaperHold = !!on; startCardTimer(); },
      every: (sec) => { wallpaperEverySec = clamp(sec | 0, 15, 86400); startCardTimer(); },
      show: (kind) => {
        S.books = ALL_BOOK_IDS.filter((id) => kind === 'all' || (id === 'ayah') === (kind === 'quran'));
        S.cardFilter = '';
        saveSettings();
        ensureBooksLoaded(S.books);
        rebuildPool({ keepIndex: false, start: true });
        startCardTimer();
      }
    },
    getBaseData: () => ({
      sheikhs: BASE_DATA.sheikhs.map((s) => ({ id: s.id, name: s.name, specialty: s.specialty || '', img: s.avatar || '', accent: s.accentColor || '' })),
      radios: BASE_DATA.radios.map((r) => ({ id: r.id, name: radioText(r, 'name'), subtitle: radioText(r, 'subtitle'), img: r.art || '' })),
      channels: BASE_DATA.channels.filter((c) => liveFromDish() || canOpenLive(c)).map((c) => ({ id: c.id, name: channelText(c, 'name'), subtitle: channelText(c, 'subtitle'), img: c.art || '' }))
    }),
    applyLocalCustom: (customObj) => {
      lastCustomSig = null;
      applyCustomPayload({ ok: true, custom: customObj || {} });
    },
    /**
     * v5.3 module API for local-quran.js and ramadan-mode.js (loaded after app.js, deferred). Read-mostly: the
     * modules never touch S directly except through the named setters, and every call is safe before boot ends.
     */
    v53: {
      version: APP_VERSION,
      registerActions: (map) => {
        if (!map || typeof map !== 'object') return;
        Object.keys(map).forEach((k) => { if (typeof map[k] === 'function' && !ACTIONS[k]) ACTIONS[k] = map[k]; });
        // Settings rows depend on registered actions (for example openTvStudio from desktop-modes.js), so an
        // already-open Settings panel must redraw once the deferred module registers.
        if (topModal() === $('#settings-modal')) renderSettings();
      },
      t: (key, vars, fallback) => T(key, vars, fallback),
      n: (v) => N(v),
      esc: (s) => esc(s),
      lang: () => S.lang || 'ar',
      isRtl: () => isRtlLang(),
      icon: (name, cls) => ic(name, cls),
      hydrateIcons: (root) => hydrateIcons(root),
      toast: (msg, ms) => toast(msg, ms),
      invalidateFocus: () => invalidateFocusCache(),
      focusIfLost: () => { if (!Focus.cur || !isUsable(Focus.cur) || !inLayer(Focus.cur)) setFocus(defaultFocus(), { noScroll: true }); },
      isSimple: () => S.uiMode === 'simple',
      ready: () => !!(P && clock),
      ramadanSettings: () => Object.assign({}, S.ramadan || DEFAULTS.ramadan),
      isRamadanPreview: () => isRamadanPreview(),
      /** Hijri date {day, month (0 = Muharram), year} of the local calendar day of ms (+ plusDays), Settings' ±days applied. */
      hijri: (ms, plusDays) => {
        if (!P || !clock) return null;
        const w = displayWall(ms);
        return P.hijriOf(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + (S.hijriAdjust | 0) + (plusDays | 0));
      },
      /** Today's times (T0), tomorrow's (T1) and yesterday's (Tm) as UTC ms: Fajr, Sunrise, Dhuhr, Asr, Maghrib, Isha. */
      schedule: (ms) => {
        if (!P || !clock) return null;
        const d = daySchedule(ms != null ? ms : Date.now());
        return { key: d.key, T0: d.T0.slice(), T1: d.T1.slice(), Tm: d.Tm.slice() };
      },
      dayKey: (ms) => todayKey(ms),
      fmtTime: (ms) => { if (!clock) return ''; const t = hm(ms); return t.text + (t.suf ? ' ' + t.suf : ''); },
      khatmah: () => {
        const kh = S.khatmah || { doneJuz: [], lastPage: 1 };
        return { lastPage: kh.lastPage || 1, doneJuz: (kh.doneJuz || []).slice() };
      },
      juzStartPage: (n) => (DATA.juz && DATA.juz[(n | 0) - 1]) || 1,
      surahName: (n) => surahName(n),
      defaultReciter: () => reciterById(S.audioReciter) || reciterById(AU.reciterId) || DATA.reciters[0] || null,
      audioState: () => audioState(),
      openJuz: (n) => {
        const j = clamp(n | 0, 1, 30);
        closeAllModals();
        closeDhikrFocus();
        closeNightDim();
        closeMasjid();
        showRoom('mushaf');
        setTimeout(() => me('goToJuz', j), 80);
      },
      /** lane4 · Qibla screen (qibla-screen.js): bearing for the configured city, plus its coordinates and label. */
      qibla: () => { const q = qiblaData(); return q && city ? Object.assign({}, q, { lat: city.lat, lng: city.lng, city: cityLabel(city) }) : null; },
      refreshSpecialPills: () => refreshSpecialPills()
    },
    /**
     * v5.4 module API for scholar-libraries.js and desktop-modes.js: D-pad focus, Back/sub-view hooks, the shared
     * modal stack, the YouTube launch path (TvBridge on TV, a new tab elsewhere) and AudioEngine radio playback.
     */
    v54: {
      version: APP_VERSION,
      isTv: () => IS_TV,
      activeRoom: () => activeRoom,
      showRoom: (name) => showRoom(name),
      setFocus: (el, opts) => { if (el && isUsable(el)) setFocus(el, opts || {}); },
      focused: () => Focus.cur || null,
      isUsable: (el) => isUsable(el),
      focusDefault: () => setFocus(defaultFocus(), { noScroll: true }),
      syncHistory,
      registerBack: (fn) => { if (typeof fn === 'function') EXT.back.push(fn); },
      registerFocus: (fn) => { if (typeof fn === 'function') EXT.focus.push(fn); },
      registerLayer: (fn) => { if (typeof fn === 'function') EXT.layer.push(fn); },
      openModal: (el) => { if (el) openModal(el); },
      closeModal: (el) => { if (!el || topModal() === el) closeModal(); },
      topModal: () => topModal(),
      openVideo: (id) => openVideo(id),
      guardSafeMode: (fn, label) => guardSafeMode(fn, label),
      ytFilter: () => YT.filter,
      /** The page with all the videos (scholar-libraries.js): it opens on every scholar. */
      loadFeed: (fresh) => {
        if (S.uiMode === 'simple') return;
        if (fresh && YT.filtersBuilt && DATA.sheikhs.length && YT.filter !== 'all') loadYt('all');
        else enterYouTube();
        if (fresh) $('#yt-scroll').scrollTop = 0;
      },
      hasVideos: () => S.uiMode !== 'simple' && DATA.sheikhs.length > 0,
      latestVideos,
      loadLatest: () => fetchYt('all'),
      videoSkeletons: (n) => skeletons(n),
      sheikh: (id) => sheikhById(id),
      playRadio: (r, options) => {
        if (!r) return;
        const known = DATA.radios.find((x) => x.id === r.id) || r;
        if (isRadioActive(known, audioState())) {
          transport('stop');
          toast(T('tstRadioStopped', null, 'تم إيقاف الإذاعة'));
          return;
        }
        startRadio(known, options || { originRoom: 'scholars' });
      },
      stopAudio: () => {
        transport('stop');
        toast(T('tstAudioStopped', null, 'تم إيقاف الصوت'));
      },
      audioState: () => audioState()
    },
    /**
     * v6.4 phone-native shell (phone-shell.js). Read-mostly snapshots plus named commands; only the phone layout
     * calls these, so the TV, desktop and wallpaper paths never run them.
     */
    phone: {
      ready: () => !!(P && clock && bootRendered),
      settingsReady: () => settingsAuthoritative,
      t: (key, vars, fallback) => T(key, vars, fallback),
      n: (v) => N(v),
      state: () => {
        if (!P || !clock) return null;
        const now = Date.now();
        const ps = cachedPrayerState(now).ps;
        const fmt = (ms) => { const t = hm(ms); return { time: t.text, suf: t.suf }; };
        const nameOf = (key) => (key === 'third' ? T('lastThirdNight', null, 'الثلث الأخير من الليل') : rowName(key, now));
        const w = displayWall(now);
        const a = S.adhan || {};
        return {
          now,
          rows: ps.rows.map((r) => Object.assign({ key: r.key, name: nameOf(r.key), ms: r.t, next: r.next, past: r.past }, fmt(r.t))),
          next: Object.assign({ key: ps.next.key, name: nameOf(ps.next.key), ms: ps.next.t }, fmt(ps.next.t)),
          prev: Object.assign({ key: ps.prev.key, name: nameOf(ps.prev.key), ms: ps.prev.t }, fmt(ps.prev.t)),
          progress: ps.progress, isIqama: !!ps.isIqama, iqamaRemMs: ps.iqamaRemMs || 0,
          hijri: hijriText(now), greg: gregText(w, true), city: cityLabel(city),
          cityName: city ? (isRtlLang() ? city.ar : (city.en || city.ar)) : '',
          locationPending: !!S.locationPending,
          adhan: { enabled: !!a.enabled, prayers: Object.assign({}, a.prayers), perPrayer: Object.assign({}, a.perPrayer), muezzin: a.muezzin },
          nativeAlarms: nativeAlarms(),
          theme: S.theme, lang: S.lang, uiMode: S.uiMode, hiddenTabs: S.hiddenTabs.slice(), largePrint: !!S.largePrint,
          clock24: !!S.clock24, safeMode: !!S.safeMode,
          khatmah: { lastPage: (S.khatmah && S.khatmah.lastPage) || 1, doneJuz: ((S.khatmah && S.khatmah.doneJuz) || []).slice() },
          lastPage: (() => {
            const ms = mushafState();
            return (ms && ms.rightPage > 1) ? ms.rightPage : (ms && ms.savedPage > 1) ? ms.savedPage
              : (savedMushafPrefs && savedMushafPrefs.page > 1 ? savedMushafPrefs.page : 0);
          })(),
          methodLabel: city ? (S.method ? methodName(S.method) : T('methodAuto', { name: methodName(city.method) })) : ''
        };
      },
      themes: () => THEMES.map((t) => ({ id: t.id, name: themeLabel(t) })),
      langs: () => (I18N && I18N.LANGS ? I18N.LANGS.map((l) => ({ code: l.code, name: l.nativeName || l.name })) : []),
      qibla: () => { const q = qiblaData(); return q && city ? Object.assign({}, q, { lat: city.lat, lng: city.lng, city: cityLabel(city) }) : null; },
      qiblaAt: (lat, lng) => { try { return P && typeof P.qiblaInfo === 'function' ? P.qiblaInfo(+lat, +lng) : null; } catch (e) { return null; } },
      act: (name, arg) => { if (typeof ACTIONS[name] === 'function') { ACTIONS[name](arg); return true; } return false; },
      hasAction: (name) => typeof ACTIONS[name] === 'function',
      closeModals: () => { if (topModal()) closeAllModals(); },
      topModal: () => !!topModal(),
      openFullSettings: () => openSettings(),
      showRoom: (name) => showRoom(name),
      activeRoom: () => activeRoom,
      hiddenRoom: (name) => hiddenRoom(name) || advancedOnly(name),
      /** Family "hidden sections" only (mushaf, adhkar, youtube, audio, channels, qibla, library). */
      familyHidden: (name) => familyOff(name),
      /** Safe Mode: runs fn after the parent PIN (or straight away when Safe Mode is off), once settings are loaded. */
      guard: (fn, label) => guardSafeMode(fn, label || T('safeVerifySettings')),
      /**
       * What one prayer's adhan really does at `at`: `set` is the stored choice (audio | visual | off, with the master
       * switch off counting as off) and `mode` is prayerMode() after the global on-screen mode, "silence until
       * morning" and quiet hours. `why` names the global rule that keeps a set adhan silent.
       */
      adhanInfo: (key, at) => {
        const a = S.adhan;
        if (!PRAYER_KEYS[key]) return { set: 'off', mode: 'off', why: '' };
        const set = !a.enabled || !a.prayers[key] ? 'off' : ((a.perPrayer || {})[key] || 'audio');
        const mode = prayerMode(key, at);
        let why = '';
        if (set === 'audio' && mode !== 'audio') why = S.adhanMode === 'visual' ? 'visual' : a.silenceUntilMorning > at ? 'silence' : 'quiet';
        return { set, mode, why };
      },
      /**
       * One prayer's bell. With the master switch off every bell reads "off", so turning one on enables the master
       * switch for that prayer only: the other prayers are switched off (their stored audio/visual policy is kept).
       */
      setPrayerAdhan: (key, on) => {
        if (!PRAYER_KEYS[key]) return;
        const a = S.adhan;
        if (on && !a.enabled) {
          Object.keys(PRAYER_KEYS).forEach((k) => { if (k !== key) a.prayers[k] = false; });
          a.enabled = true;
        }
        a.perPrayer[key] = on ? 'audio' : 'off';
        a.prayers[key] = !!on;
        saveAdhanPolicy();
      },
      /** Master switch. Turning it on with no prayer chosen turns all five on (sound), as on a first run. */
      setAdhanEnabled: (on) => {
        const a = S.adhan;
        a.enabled = !!on;
        if (on && !Object.keys(PRAYER_KEYS).some((k) => a.prayers[k] && (a.perPrayer[k] || 'audio') !== 'off')) {
          Object.keys(PRAYER_KEYS).forEach((k) => { a.prayers[k] = true; a.perPrayer[k] = 'audio'; });
        }
        saveAdhanPolicy();
      },
      /** Android exact-alarm access: true, false, or null where the platform has no such permission. */
      exactAlarms: () => {
        const ia = capabilities().isAndroidPhone && window.IslamicAndroid;
        try { return ia && typeof ia.canScheduleExactAlarms === 'function' ? !!ia.canScheduleExactAlarms() : null; } catch (e) { return null; }
      },
      cards: (count) => {
        const n = Math.max(1, Math.min(count | 0 || 1, cards.length));
        const out = [];
        for (let k = 0; k < n; k++) {
          const i = (cardIdx + k) % cards.length, c = cards[i];
          if (c) out.push({ index: i, id: c.id, kind: c.kind, badge: badgeText(c), intro: introFor(c), text: c.text, source: c.source || '', benefit: c.benefit || '' });
        }
        return out;
      },
      openCard: (index) => {
        if (!cards.length) return;
        cardIdx = clamp(index | 0, 0, cards.length - 1);
        renderCard(false);
        openReading();
      },
      surahs: () => DATA.surahs.map((s) => ({ num: +s.num, name: surahName(s.num), ar: s.name, ayahs: s.ayahs, page: s.startPage, medinan: s.type === 'مدنية' })),
      juzPages: () => DATA.juz.slice(),
      openSurah: (n) => { closeAllModals(); showRoom('mushaf'); setTimeout(() => me('goToSurah', clamp(n | 0, 1, 114)), 80); },
      openPage: (p) => { closeAllModals(); showRoom('mushaf'); setTimeout(() => me('goToPage', clamp(p | 0, 1, 604)), 80); },
      adhkar: () => DATA.adhkar.map((g) => {
        const counts = AU.counts[g.id] || {};
        const done = g.items.filter((it, k) => (counts[k] | 0) >= Math.max(1, it.count | 0)).length;
        return { id: g.id, title: dataText('adhkar', g, 'title', RAW.ADHKAR_GROUPS), subtitle: dataText('adhkar', g, 'subtitle', RAW.ADHKAR_GROUPS), count: g.items.length, done };
      }),
      openAdhkar: (id) => {
        if (!DATA.adhkar.some((g) => g.id === id)) return;
        closeAllModals();
        AU.manualGroup = true;
        AU.group = id;
        openDhikrFocus(id);
      },
      hadith: () => { const g = adhkarGroups().filter((x) => x.id === 'hadith')[0]; return { title: g.title, count: DATA.hadiths.length }; },
      openHadith: () => { closeAllModals(); AU.manualGroup = true; AU.group = 'hadith'; showRoom('adhkar'); },
      radios: () => {
        const st = audioState();
        return DATA.radios.map((r) => ({ id: r.id, name: radioText(r, 'name'), subtitle: radioText(r, 'subtitle'), category: r.category || '', art: r.art || '', active: isRadioActive(r, st) }));
      },
      channels: () => DATA.channels.map((c) => ({ id: c.id, name: channelText(c, 'name'), subtitle: channelText(c, 'subtitle'), art: c.art || '',
        web: canOpenLive(c) })).filter((c) => c.web),
      playRadio: (id) => ACTIONS.playRadio(id),
      openChannel: (id) => openLive(channelById(id)),
      audio: () => audioState(),
      registerBack: (fn) => { if (typeof fn === 'function') EXT.back.push(fn); },
      registerLayer: (fn) => { if (typeof fn === 'function') EXT.layer.push(fn); },
      syncHistory: () => syncHistory()
    }
  };

  boot();
})();
