/*
 * Islamic TV · local-quran.js (v5.3) — offline Quran recitations from the viewer's own files.
 *
 * Sources, all optional and all offline:
 *   1. A folder   — <input type="file" webkitdirectory multiple accept="audio/*"> (Desktop, Extension, PWA, Chrome)
 *   2. Files      — a plain multi-file picker, for browsers / WebViews without webkitdirectory (Android TV APK)
 *   3. USB stick  — through the optional companion endpoint GET /api/usb-quran
 *                   → { files: [{ id, name, size, surah, url: '/api/usb-quran/stream?f=<id>' }] }
 *                   (silently skipped when the companion is absent or answers 404 / anything unexpected).
 *                   MP3 tracks play natively through POST /api/audio/play { usbTrackId }; M4A / OGG / WAV … always
 *                   play in the page's <audio> element (the native player is MP3-only and answers 415 otherwise).
 *
 * File names map to Surah 1…114 ("001.mp3", "1.mp3", "001_Al-Fatiha.mp3", "018-Kahf.m4a", "114.ogg",
 * "سورة الكهف.mp3", "Surah Yaseen.mp3"); anything else that is audio stays playable as a custom local track.
 * Playback goes through AudioEngine.playLocal(), so the sleep timer, "End of surah", pause/resume, Night Dim
 * transport and auto-continue behave exactly as for an online reciter. Clearing revokes every object URL.
 *
 * Page code on Chromium 68 (LG webOS): no optional chaining, no nullish coalescing, no Array.prototype.flat.
 */
(function () {
  'use strict';

  var APP = window.__ISLAMIC_APP__ || null;
  var API = APP && APP.v53 ? APP.v53 : null;
  var AE = window.AudioEngine || null;

  var AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm|mp4)$/i;
  var NON_SURAH_HINT = /(juz|juzz|jozz|para|parah|part|hizb|hezb|page|صفحة|جزء|حزب|ربع)/i;

  /* ── strings: i18n.js carries lq.* in all 15 languages; this Arabic + English table is the offline fallback ── */
  var STR = {
    ar: {
      title: 'تلاواتي المحلية · بدون إنترنت',
      // Latin file names are wrapped in bidi isolates (LRI … PDI) so RTL text never scrambles them
      sub: 'مجلد أو ملفات من جهازك أو ذاكرة USB، مثل \u2066001.mp3 … 114.mp3\u2069',
      subLocal: 'مجلد أو ملفات من جهازك، مثل \u2066001.mp3 … 114.mp3\u2069',
      pickFolder: 'اختيار مجلد',
      pickFiles: 'اختيار ملفات',
      usb: 'ذاكرة USB',
      usbN: 'ذاكرة USB ({n})',
      clear: 'إزالة الملفات',
      empty: 'لم تُحمَّل ملفات بعد. اختر مجلداً فيه ملفات مثل \u2066001.mp3 … 114.mp3\u2069',
      loaded: '{n} سورة من {total} جاهزة للتشغيل',
      // Arabic: a comma, never " · ", next to Arabic-Indic digits (the dot reads as the digit zero ٠)
      loadedCustom: '{n} سورة من {total}، و{c} ملف إضافي',
      onlyCustom: '{c} ملف صوتي محلي',
      fromUsb: '، من ذاكرة USB',
      noAudio: 'لم يُعثر على ملفات صوتية في هذا الاختيار',
      cleared: 'أُزيلت التلاوات المحلية',
      reading: 'جارٍ قراءة الملفات…',
      localSub: 'تلاوة محلية',
      usbSub: 'تلاوة من ذاكرة USB',
      surah: 'سورة {name}',
      playing: '{title} · تلاوة محلية',
      noFolder: 'هذا المتصفح لا يدعم اختيار مجلد · اختر الملفات مباشرة',
      usbNone: 'لم تُعثر على تلاوات في ذاكرة USB',
      usbError: 'تعذّر الاتصال بخدمة USB. أعد المحاولة.',
      customTag: 'ملف',
      rescan: 'إعادة فحص USB',
      scanning: 'جارٍ البحث عن ذاكرة USB…'
    },
    en: {
      title: 'My local recitations · offline',
      sub: 'A folder or files from this device or a USB stick · e.g. 001.mp3 … 114.mp3',
      subLocal: 'A folder or files from this device · e.g. 001.mp3 … 114.mp3',
      pickFolder: 'Choose folder',
      pickFiles: 'Choose files',
      usb: 'USB stick',
      usbN: 'USB stick · {n}',
      clear: 'Remove files',
      empty: 'No files loaded yet · choose a folder with files like 001.mp3 … 114.mp3',
      loaded: '{n} of {total} surahs ready to play',
      loadedCustom: '{n} of {total} surahs · {c} extra files',
      onlyCustom: '{c} local audio files',
      fromUsb: ' · from USB',
      noAudio: 'No audio files found in that selection',
      cleared: 'Local recitations removed',
      reading: 'Reading files…',
      localSub: 'Local recitation',
      usbSub: 'Recitation from USB',
      surah: 'Surah {name}',
      playing: '{title} · local recitation',
      noFolder: 'This browser cannot pick a folder · choose the files instead',
      usbNone: 'No recitations found on the USB stick',
      usbError: 'USB scan unavailable. Check the connection and try again.',
      customTag: 'File',
      rescan: 'Rescan USB',
      scanning: 'Looking for a USB stick…'
    }
  };
  function lang() { return API ? API.lang() : 'ar'; }
  function s(key, vars) {
    var lg = lang();
    // i18n.js may later carry "lq.<key>" in any of its languages; use it when it does.
    var ext = API ? API.t('lq.' + key) : '';
    var str = (ext && ext !== 'lq.' + key) ? ext : ((STR[lg] && STR[lg][key]) || STR.en[key] || key);
    if (vars) {
      Object.keys(vars).forEach(function (k) { str = str.split('{' + k + '}').join(String(vars[k])); });
    }
    return str;
  }
  function num(v) { return API ? API.n(v) : String(v); }
  function esc(v) { return API ? API.esc(v) : String(v == null ? '' : v).replace(/[&<>"']/g, ''); }
  function $(id) { return document.getElementById(id); }

  /* ── surah name tables for files without a number ── */
  // Common Latin transliterations (normalized by normLatin): index = surah - 1.
  var LATIN = ('fatiha|baqara|imran|nisa|maida|anam|araf|anfal|tawba|yunus|hud|yusuf|rad|ibrahim|hijr|nahl|isra|' +
    'kahf|maryam|taha|anbiya|haj|muminun|nur|furqan|shuara|naml|qasas|ankabut|rum|luqman|sajda|ahzab|saba|fatir|' +
    'yasin|safat|sad|zumar|ghafir|fusilat|shura|zukhruf|dukhan|jathiya|ahqaf|muhamad|fath|hujurat|qaf|dhariyat|' +
    'tur|najm|qamar|rahman|waqia|hadid|mujadila|hashr|mumtahana|saf|jumua|munafiqun|taghabun|talaq|tahrim|mulk|' +
    'qalam|haqa|maarij|nuh|jin|muzamil|mudathir|qiyama|insan|mursalat|naba|naziat|abasa|takwir|infitar|mutafifin|' +
    'inshiqaq|buruj|tariq|ala|ghashiya|fajr|balad|shams|layl|duha|sharh|tin|alaq|qadr|bayina|zalzala|adiyat|' +
    'qaria|takathur|asr|humaza|fil|quraysh|maun|kawthar|kafirun|nasr|masad|ikhlas|falaq|nas').split('|');
  // A few frequent alternative spellings (already normalized) → surah number.
  var LATIN_ALT = { yasin: 36, yaasin: 36, ysin: 36, imraan: 3, alimran: 3, tauba: 9, taubah: 9, bara: 9, baraa: 9,
    mumin: 40, ghafir: 40, hamim: 41, fusilat: 41, insaan: 76, dahr: 76, lail: 92, inshirah: 94, sharh: 94, lahab: 111,
    tabbat: 111, kausar: 108, kauthar: 108, kausr: 108, kafirun: 109, kafiroon: 109, fil: 105, quraish: 106, qurais: 106,
    bani: 17, israil: 17, muzzamil: 73, muddathir: 74, mudathir: 74, muddaththir: 74, mutaffifin: 83, tatfif: 83 };
  function normLatin(w) {
    return String(w || '').toLowerCase()
      .replace(/[^a-z]/g, '')
      .replace(/e/g, 'i').replace(/o/g, 'u')
      .replace(/(.)\1+/g, '$1')
      .replace(/h$/, '');
  }
  var LATIN_MAP = null;
  function latinMap() {
    if (LATIN_MAP) return LATIN_MAP;
    LATIN_MAP = {};
    LATIN.forEach(function (n, i) { LATIN_MAP[normLatin(n)] = i + 1; });
    Object.keys(LATIN_ALT).forEach(function (k) { var nk = normLatin(k); if (!LATIN_MAP[nk]) LATIN_MAP[nk] = LATIN_ALT[k]; });
    return LATIN_MAP;
  }
  function normArabic(t) {
    return String(t || '')
      .replace(/[ؐ-ًؚ-ٰٟۖ-ۭـ]/g, '')
      .replace(/[إأآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
      .replace(/[_\-.()\[\]]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  var ARABIC_NAMES = null;
  function arabicNames() {
    if (ARABIC_NAMES) return ARABIC_NAMES;
    ARABIC_NAMES = [];
    // The display helper returns Latin transliterations in many UI languages.
    var data = window.IslamicData;
    for (var i = 1; i <= 114; i++) {
      var chapter = data && data.getSurahByNumber && data.getSurahByNumber(i);
      var nm = chapter && chapter.name || surahNameOf(i);
      if (!nm) continue;
      var full = normArabic(nm);
      ARABIC_NAMES.push({ n: i, s: full });
      if (full.indexOf('ال') === 0 && full.length > 3) ARABIC_NAMES.push({ n: i, s: full.slice(2) });
    }
    // longest names first, so "آل عمران" wins over shorter partial words
    ARABIC_NAMES.sort(function (a, b) { return b.s.length - a.s.length; });
    return ARABIC_NAMES;
  }
  function surahNameOf(n) {
    if (API) { var a = API.surahName(n); if (a) return a; }
    var D = window.IslamicData;
    var row = D && typeof D.getSurahByNumber === 'function' ? D.getSurahByNumber(n) : null;
    if (!row) return '';
    return row.name || (Array.isArray(row) ? row[0] : '') || '';
  }

  /**
    * Ignore dates and audio metadata before matching a number or Arabic/Latin name.
   */
  function surahFromName(fileName) {
    var base = String(fileName || '').replace(/^.*[\\/]/, '').replace(/\.[a-z0-9]{1,5}$/i, '');
    base = base.replace(/[٠-٩۰-۹]/g, function (digit) { return String(digit.charCodeAt(0) & 15); })
      .replace(/(^|\D)\d{2,4}\s*k(?:b(?:it)?(?:\/?s|ps)?)?(?![a-z])/gi, '$1 ')
      .replace(/(^|\D)(?:1[34]\d{2}|19\d{2}|20\d{2})(?!\d)/g, '$1 ');
    if (!base) return 0;
    if (NON_SURAH_HINT.test(base)) return 0;
    var m = base.match(/\d+/);
    if (m) {
      if (m[0].length <= 3) {
        var n = parseInt(m[0], 10);
        return n >= 1 && n <= 114 ? n : 0;
      }
      return 0;
    }
    // Arabic surah names
    if (/[؀-ۿ]/.test(base)) {
      var normalized = normArabic(base);
      var hay = ' ' + normalized + ' ';
      var title = normalized.replace(/^سوره\s+/, '');
      var names = arabicNames();
      for (var i = 0; i < names.length; i++) {
        // Single-letter titles are unambiguous only as a whole title.
        if (title === names[i].s) return names[i].n;
        if (names[i].s.length >= 2 && hay.indexOf(' ' + names[i].s + ' ') >= 0) return names[i].n;
      }
    }
    // Latin transliterations: whole words (raw first, then with a fused "al"/"an"/"ash"… article stripped) and
    // adjacent-word joins ("Aal Imran", "Ta Ha"). The longest matching name wins, so a reciter's name such as
    // "Saad" never beats "Kahf" in "Saad_Al-Ghamdi_Kahf".
    var STOP = ['al', 'an', 'ar', 'as', 'ash', 'at', 'ad', 'surah', 'sura', 'surat', 'sourate', 'suresi', 'quran', 'quraan'];
    var words = base.toLowerCase().split(/[^a-z']+/).filter(function (w) { return w && STOP.indexOf(w) < 0; });
    var map = latinMap();
    var best = 0, bestLen = 0;
    function consider(w) {
      var k = normLatin(w);
      if (k.length >= 2 && map[k] && k.length > bestLen) { best = map[k]; bestLen = k.length; }
    }
    for (var j = 0; j < words.length; j++) {
      consider(words[j]);
      var stripped = words[j].replace(/^(al|an|ar|as|ash|at|ad|adh|az|ath)'?(?=[a-z]{3,})/, '');
      if (stripped !== words[j]) consider(stripped);
      if (j + 1 < words.length) consider(words[j] + words[j + 1]);
    }
    return best;
  }

  function isAudioFile(f) {
    if (!f || f.size === 0 || !AE || AE.isBlockedAudio([f.name, f.webkitRelativePath])) return false;
    var name = String(f.name || '');
    if (/^\./.test(name)) return false; // macOS "._001.mp3" resource forks and hidden files
    if (f.type && /^audio\//i.test(f.type)) return true;
    return AUDIO_EXT.test(name);
  }

  /* ── state ── */
  var LQ = {
    source: '',          // '' | 'files' | 'usb'
    surahs: {},          // num → track
    custom: [],          // tracks without a surah
    order: [],           // play order of keys: 's<num>' …, then 'c<i>' …
    urls: [],            // every object URL created (revoked on clear)
    usbTracks: null,     // last USB listing (array) or null when none / not probed
    usbProbed: false,
    usbEndpoint: false,  // the companion answered GET /api/usb-quran at least once (so a rescan makes sense)
    probing: null,       // one automatic/manual scan shared by all callers
    lastProbeAt: 0,
    built: false
  };
  // track: { key, num, name, file?, url?, remote?, id? (companion USB track id) }

  function trackOf(key) {
    var k = String(key || '');
    return LQ.byKey && LQ.byKey[k] || null;
  }
  function urlOf(tr) {
    if (!tr || !AE || AE.isBlockedAudio([tr.name, tr.folder, tr.url, tr.id])) return '';
    if (tr.url) return tr.url;
    if (tr.file && window.URL && typeof URL.createObjectURL === 'function') {
      tr.url = URL.createObjectURL(tr.file);
      LQ.urls.push(tr.url);
      return tr.url;
    }
    return '';
  }
  function titleOf(tr) {
    if (!tr) return '';
    if (tr.num) return s('surah', { name: surahNameOf(tr.num) || num(tr.num) });
    return tr.name.replace(/\.[a-z0-9]{1,5}$/i, '');
  }

  /** The AudioEngine provider for the loaded tracks (identity matters: getLocalProvider() === PROVIDER). */
  var PROVIDER = {
    id: 'local-quran',
    describe: function (key) {
      var tr = trackOf(key);
      return tr && { key: tr.key, title: titleOf(tr), surahNum: tr.num, folder: tr.folder, identity: tr.identity };
    },
    resolve: function (key) {
      var tr = trackOf(key);
      if (!tr) return null;
      var url = urlOf(tr);
      if (!url) return null;
      return {
        url: url,
        title: titleOf(tr),
        subtitle: tr.folder || (LQ.source === 'usb' ? s('usbSub') : s('localSub')),
        surahNum: tr.num || 0,
        // the companion's native player is MP3-only: M4A / OGG / WAV … (and every blob:) stay in the page's <audio>
        pageOnly: !tr.remote || !/\.mp3$/i.test(tr.name),
        usbTrackId: tr.remote && tr.id ? tr.id : ''
      };
    },
    step: function (key, delta, wrap) {
      if (!LQ.order.length) return null;
      var i = LQ.order.indexOf(String(key));
      var d = delta >= 0 ? 1 : -1;
      var j = i < 0 ? (d > 0 ? 0 : LQ.order.length - 1) : i + d;
      if (j < 0 || j >= LQ.order.length) {
        if (!wrap) return null;
        j = (j + LQ.order.length) % LQ.order.length;
      }
      return LQ.order[j];
    }
  };

  function revokeAll() {
    for (var i = 0; i < LQ.urls.length; i++) {
      try { URL.revokeObjectURL(LQ.urls[i]); } catch (_) {}
    }
    LQ.urls = [];
    Object.keys(LQ.byKey || {}).forEach(function (k) {
      var tr = LQ.byKey[k];
      if (tr && !tr.remote) tr.url = null;
    });
  }
  /** Stops our own playback first (a revoked URL mid-play would error), then frees every object URL. */
  function unload(silent) {
    if (AE && typeof AE.getLocalProvider === 'function' && AE.getLocalProvider() === PROVIDER) {
      try { AE.stop(); } catch (_) {}
    }
    revokeAll();
    // A directory input retains its entire FileList independently of the queue.
    ['lq-input-dir', 'lq-input-files'].forEach(function (id) {
      var input = $(id);
      if (input) try { input.value = ''; } catch (_) {}
    });
    LQ.surahs = {};
    LQ.byKey = Object.create(null);
    LQ.classified = [];
    LQ.custom = [];
    LQ.order = [];
    LQ.source = '';
    LQ.usbSignature = '';
    render();
    if (!silent && API) API.toast(s('cleared'));
  }

  function addTrack(tr, path) {
    if (!AE || AE.isBlockedAudio([path, tr.name, tr.id, tr.url])) return;
    var parts = String(path || '').split(/[\\/]/).filter(Boolean);
    tr.folder = parts.slice(-2, -1)[0] || '';
    // Avoid persisting raw file paths in listening history. This fingerprint only detects changed media.
    var descriptor = [tr.remote ? 'usb' : 'files', tr.id || '', parts.join('/'), tr.file ? tr.file.size : '',
      tr.file ? tr.file.lastModified : ''].join('|');
    var fingerprint = 2166136261;
    for (var i = 0; i < descriptor.length; i++) fingerprint = Math.imul(fingerprint ^ descriptor.charCodeAt(i), 16777619);
    tr.identity = (fingerprint >>> 0).toString(36);
    tr.key = tr.num ? 's' + tr.num : 'c' + LQ.custom.length;
    if (tr.num) {
      if (!LQ.surahs[tr.num]) LQ.surahs[tr.num] = tr;
      else tr.key += '-' + LQ.classified.length;
      LQ.classified.push(tr);
    } else LQ.custom.push(tr);
    LQ.byKey[tr.key] = tr;
  }

  /** Builds the library from File objects (folder or files picker). */
  function loadFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []).filter(isAudioFile);
    if (!files.length) {
      if (API) API.toast(s('noAudio'));
      return;
    }
    unload(true);
    files.sort(function (a, b) {
      var pa = String(a.webkitRelativePath || a.name), pb = String(b.webkitRelativePath || b.name);
      return pa < pb ? -1 : (pa > pb ? 1 : 0);
    });
    files.forEach(function (f) {
      var n = surahFromName(f.name);
      addTrack({ num: n, name: f.name, file: f, url: '', remote: false }, f.webkitRelativePath || f.name);
    });
    LQ.source = 'files';
    rebuildOrder();
    render();
    announceLoaded();
  }

  function usbSignature(list) {
    // Equal filenames in different folders can arrive in either order. Keep
    // the original queue and its duplicate keys when the recordings are unchanged.
    return list.map(function (tr) { return JSON.stringify(tr); }).sort().join('\n');
  }

  /** Builds the library from the companion's USB listing (remote http URLs; no object URLs to revoke). */
  function loadUsb(list, manual) {
    if (!Array.isArray(list) || !list.length) {
      if (API) API.toast(s('usbNone'));
      return;
    }
    var signature = usbSignature(list);
    if (LQ.source === 'usb' && LQ.usbSignature === signature) {
      render();
      if (manual) announceLoaded();
      return;
    }
    unload(true);
    list.forEach(function (it) {
      var n = surahFromName(it.name);
      addTrack({ num: n, name: it.name, url: it.url, remote: true, id: String(it.id || '') }, it.path || it.name);
    });
    LQ.source = 'usb';
    LQ.usbSignature = signature;
    rebuildOrder();
    render();
    announceLoaded();
  }

  function rebuildOrder() {
    var keys = LQ.classified.sort(function (a, b) {
      return a.folder.localeCompare(b.folder) || a.num - b.num;
    }).map(function (tr) { return tr.key; });
    for (var i = 0; i < LQ.custom.length; i++) keys.push('c' + i);
    LQ.order = keys;
  }
  function surahCount() { return Object.keys(LQ.surahs).length; }

  function statusText() {
    var n = surahCount(), c = LQ.custom.length;
    if (!n && !c) return s('empty');
    var t = n
      ? (c ? s('loadedCustom', { n: num(n), total: num(114), c: num(c) }) : s('loaded', { n: num(n), total: num(114) }))
      : s('onlyCustom', { c: num(c) });
    return t + (LQ.source === 'usb' ? s('fromUsb') : '');
  }
  function announceLoaded() { if (API) API.toast(statusText(), 3600); }

  /* ── companion USB endpoint (rooted LG webOS) ── */
  function isRootedLg() {
    var b = window.TvBridge;
    return !!(b && b.getPlatformCapabilities && b.getPlatformCapabilities().isRootedLg);
  }
  function companionBase() {
    var b = window.TvBridge && window.TvBridge.companionBaseUrl;
    return typeof b === 'string' && /^https?:\/\//i.test(b) ? b.replace(/\/+$/, '') : '';
  }
  /** Whether the companion answered (tv-bridge's /api/health probe, or our own USB endpoint earlier). */
  function companionReachable() {
    if (LQ.usbEndpoint) return true;
    var tb = window.TvBridge;
    try { return !!(tb && typeof tb.isCompanionReachable === 'function' && tb.isCompanionReachable()); } catch (_) { return false; }
  }
  /**
   * GET /api/usb-quran → { files|tracks: [{ id, name, size, surah, url|path }] } or a bare array. 404, network
   * errors, a missing companion or an unexpected body all resolve to null without a word in the UI.
   */
  function probeUsb() {
    var base = companionBase();
    if (!base || typeof fetch !== 'function') return Promise.resolve(null);
    var tb = window.TvBridge;
    // away from the TV, tv-bridge knows after one /api/health miss that no companion runs: no repeated failing fetches
    try { if (tb && typeof tb.isCompanionDown === 'function' && tb.isCompanionDown()) return Promise.resolve(null); } catch (_) {}
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, 6000) : null;
    return fetch(base + '/api/usb-quran', ctrl ? { signal: ctrl.signal, cache: 'no-store' } : { cache: 'no-store' })
      .then(function (r) {
        if (!r || !r.ok) return null;
        LQ.usbEndpoint = true;
        return r.json().catch(function () { return null; });
      })
      .then(function (body) {
        var arr = Array.isArray(body) ? body : (body && (Array.isArray(body.files) ? body.files : (Array.isArray(body.tracks) ? body.tracks : null)));
        // The companion can return a partial listing with a read error count.
        // Only a successful empty scan confirms that a stick was removed.
        if (!arr || body.ok === false || (body.errors > 0 && (LQ.order.length || !arr.length))) return null;
        var out = [];
        arr.forEach(function (it) {
          if (!it || !AE || AE.isBlockedAudio(it)) return;
          var name = String(it.name || it.file || it.path || '').replace(/^.*[\\/]/, '');
          var id = it.id != null ? String(it.id) : '';
          var u = String(it.url || it.href || '');
          if (!u && id) u = '/api/usb-quran/stream?f=' + encodeURIComponent(id);
          if (!u && it.path) u = '/api/usb-quran/file?path=' + encodeURIComponent(String(it.path));
          if (!u || !name || !AUDIO_EXT.test(name)) return;
          // only the companion's own origin or relative paths: never an arbitrary remote URL
          if (/^https?:\/\//i.test(u)) { if (u.indexOf(base + '/') !== 0) return; }
          else u = base + (u.charAt(0) === '/' ? '' : '/') + u;
          var path = it.relativePath || it.path || ((it.folder || it.reciter || '') + '/' + (it.name || it.file || name));
          out.push({ id: id, name: name, url: u, path: path });
        });
        return arr.length && !out.length ? null : out;
      })
      .catch(function () { return null; })
      .then(function (res) { if (timer) clearTimeout(timer); return res; });
  }
  /**
   * Probes the USB endpoint again (entering the Audio room, or "Rescan USB"): a stick plugged in after startup,
   * or an earlier probe that timed out / came back empty, is picked up. manual: the user asked, so say the result.
   */
  function refreshUsb(autoLoad, manual) {
    if (LQ.probing) {
      if (manual) {
        LQ.probing.manual = true;
        LQ.probing.order = LQ.order;
      }
      return LQ.probing.promise;
    }
    // A picker selection or Clear replaces this array. A scan that started
    // earlier can still update the USB button, but must not replace that choice.
    var scan = LQ.probing = { order: LQ.order, manual: manual };
    LQ.lastProbeAt = Date.now();
    if (manual && API) API.toast(s('scanning'), 2000);
    scan.promise = probeUsb().then(function (list) {
      LQ.probing = null;
      LQ.usbProbed = true;
      LQ.scanStatus = list === null ? 'error' : list.length ? 'ready' : 'empty';
      LQ.usbTracks = list;
      var current = scan.order === LQ.order;
      if (current && list && !list.length && LQ.source === 'usb') unload(true);
      if (current && list && list.length &&
          (scan.manual || (autoLoad && !LQ.order.length) || LQ.source === 'usb')) loadUsb(list, scan.manual);
      else {
        render();
        if (current && scan.manual && API) API.toast(s(list ? 'usbNone' : 'usbError'));
      }
      return LQ.scanStatus;
    });
    return scan.promise;
  }

  /* ── pickers ── */
  var supportsDir = (function () {
    if (window.IslamicAndroid) return false;
    try {
      var i = document.createElement('input');
      return typeof i.webkitdirectory !== 'undefined' || typeof i.directory !== 'undefined';
    } catch (_) { return false; }
  })();
  function openInput(id) {
    var inp = $(id);
    if (!inp) return;
    try { inp.value = ''; } catch (_) {}
    try { inp.click(); } catch (e) { console.warn('[LocalQuran] picker', e); }
  }
  function bindInputs() {
    var dir = $('lq-input-dir'), files = $('lq-input-files');
    if (dir && !dir._lqBound) {
      dir._lqBound = true;
      dir.addEventListener('change', function () { if (dir.files && dir.files.length) loadFiles(dir.files); });
    }
    if (files && !files._lqBound) {
      files._lqBound = true;
      files.addEventListener('change', function () { if (files.files && files.files.length) loadFiles(files.files); });
    }
  }

  /* ── UI ── */
  function setText(id, text) { var el = $(id); if (el && el.textContent !== text) el.textContent = text; }
  var lastGridSig = '';
  var marked = { key: '', playing: false, el: null };
  function render() {
    if (!$('local-quran')) return;
    setText('lq-title-txt', s('title'));
    setText('lq-title-sub', s(isRootedLg() ? 'sub' : 'subLocal')); // only the rooted LG reads a USB stick
    setText('lq-pick-folder-txt', s('pickFolder'));
    setText('lq-pick-files-txt', s('pickFiles'));
    setText('lq-clear-txt', s('clear'));
    setText('lq-status', statusText());
    var usbBtn = $('lq-usb');
    var hasUsb = !!(LQ.usbTracks && LQ.usbTracks.length);
    setText('lq-usb-txt', hasUsb ? s('usbN', { n: num(LQ.usbTracks.length) }) : s('usb'));
    var changed = false;
    if (usbBtn && usbBtn.hidden !== !hasUsb) { usbBtn.hidden = !hasUsb; changed = true; }
    var rescanBtn = $('lq-rescan');
    var canRescan = companionReachable();
    setText('lq-rescan-txt', s('rescan'));
    if (rescanBtn && rescanBtn.hidden !== !canRescan) { rescanBtn.hidden = !canRescan; changed = true; }
    var folderBtn = $('lq-pick-folder');
    var showFolder = supportsDir && !window.IslamicAndroid;
    if (folderBtn && folderBtn.hidden !== !showFolder) { folderBtn.hidden = !showFolder; changed = true; }
    var clearBtn = $('lq-clear');
    var any = LQ.order.length > 0;
    if (clearBtn && clearBtn.hidden !== !any) { clearBtn.hidden = !any; changed = true; }
    var panel = $('local-quran');
    if (panel) panel.classList.toggle('has-tracks', any);
    var grid = $('lq-grid');
    if (grid) {
      var sig = lang() + '|' + LQ.source + '|' + LQ.order.join(',');
      if (sig !== lastGridSig) {
        lastGridSig = sig;
        grid.innerHTML = LQ.order.map(function (key) {
          var tr = trackOf(key);
          if (!tr) return '';
          var label = tr.num
            ? '<span class="lq-num">' + esc(num(tr.num)) + '</span><b>' + esc(surahNameOf(tr.num) || titleOf(tr)) + '</b>'
            : '<span class="lq-num lq-num-file">' + esc(s('customTag')) + '</span><b dir="auto">' + esc(titleOf(tr)) + '</b>';
          var section = key === 'c0' ? '<strong style="grid-column:1/-1">' + esc(lang() === 'ar' ? 'ملفات أخرى' : 'Other tracks') + '</strong>' : '';
          if (tr.folder) label += '<small dir="auto">' + esc(tr.folder) + '</small>';
          return section + '<button class="chip lq-track" data-focusable data-zone="lqgrid" data-action="lqPlay" data-arg="' + esc(key) + '">' + label + '</button>';
        }).join('');
        marked = { key: '', playing: false, el: null };
        changed = true;
      }
    }
    markPlaying(AE && AE.getState ? AE.getState() : null);
    if (changed && API) { API.hydrateIcons(panel); API.invalidateFocus(); API.focusIfLost(); }
  }
  function localKey(st) {
    return st && st.active && st.mode === 'surah' && AE && AE.getLocalProvider && AE.getLocalProvider() === PROVIDER
      ? String(st.localKey || '') : '';
  }
  /** Only update the previous and current track buttons per event. */
  function markPlaying(st) {
    var grid = $('lq-grid');
    if (!grid) return;
    var cur = localKey(st);
    var playing = !!(cur && st.playing);
    if (marked.el && !marked.el.isConnected) marked = { key: '', playing: false, el: null };
    if (cur === marked.key && playing === marked.playing && (!cur || marked.el)) return;
    if (marked.el && marked.key !== cur) {
      marked.el.classList.remove('is-on');
      marked.el.classList.remove('is-playing');
      marked.el.querySelector('.lq-num').textContent = marked.label;
    }
    var el = null;
    // Duplicate recordings have keys such as s1-1. Removing the dash would mark surah 11.
    if (cur && trackOf(cur)) el = (marked.el && marked.key === cur) ? marked.el : grid.querySelector('[data-arg="' + cur + '"]');
    var label = el && marked.el === el ? marked.label : '';
    if (el) {
      var badge = el.querySelector('.lq-num');
      if (marked.el !== el) label = badge.textContent;
      badge.textContent = API.t('stop');
      if (!el.classList.contains('is-on')) el.classList.add('is-on');
      el.classList.toggle('is-playing', playing);
    }
    marked = { key: cur, playing: playing, el: el, label: label };
  }

  function play(key) {
    if (!AE || typeof AE.playLocal !== 'function') return false;
    var st = typeof AE.getState === 'function' ? AE.getState() : null;
    if (key && localKey(st) === String(key)) {
      if (typeof AE.stop === 'function') AE.stop();
      if (API && typeof API.toast === 'function') API.toast(API.t('tstAudioStopped', null, 'تم إيقاف الصوت'));
      return true;
    }
    var ok = AE.playLocal(PROVIDER, key);
    if (ok && API) API.toast(s('playing', { title: titleOf(trackOf(key)) }));
    return ok;
  }

  /** For ramadan-mode.js: a calm surah from the local library (Al-Muzzammil, Al-Mulk, Al-Fatiha …) or null. */
  function pickGentle() {
    var prefs = [73, 67, 1, 36, 55, 112];
    for (var i = 0; i < prefs.length; i++) if (LQ.surahs[prefs[i]]) return { provider: PROVIDER, key: 's' + prefs[i] };
    if (LQ.order.length) return { provider: PROVIDER, key: LQ.order[0] };
    return null;
  }

  function onEnterAudio() {
    bindInputs();
    render();
    // every visit re-probes (a few seconds apart), so a stick plugged in later or a timed-out probe recovers
    if (!LQ.probing && (!LQ.usbProbed || Date.now() - LQ.lastProbeAt > 4000)) refreshUsb(true);
  }

  /* ── wiring ── */
  if (API) {
    API.registerActions({
      lqPickFolder: function () {
        if (!supportsDir) { if (API) API.toast(s('noFolder')); openInput('lq-input-files'); return; }
        openInput('lq-input-dir');
      },
      lqPickFiles: function () { openInput('lq-input-files'); },
      lqUsb: function () {
        if (!LQ.probing && LQ.usbTracks && LQ.usbTracks.length) loadUsb(LQ.usbTracks, true);
        else refreshUsb(true, true);
      },
      lqRescan: function () { refreshUsb(true, true); },
      lqClear: function () { unload(false); },
      lqPlay: function (key) { play(key); }
    });
  }
  if (AE && typeof AE.subscribe === 'function') AE.subscribe(markPlaying);
  window.addEventListener('itv:room', function (e) {
    if (e && e.detail && e.detail.room === 'audio') onEnterAudio();
  });
  // The audio room may already be open (deep link #audio) before this deferred script ran.
  if (document.readyState !== 'loading') setTimeout(function () {
    var room = $('room-audio');
    if (room && room.classList.contains('is-active')) onEnterAudio();
    else { bindInputs(); render(); }
  }, 0);
  window.addEventListener('pagehide', function (e) {
    if (e && e.persisted) return;
    revokeAll();
  });

  window.LocalQuran = {
    surahFromName: surahFromName,
    loadFiles: loadFiles,
    unload: function () { unload(true); },
    play: play,
    pickGentle: pickGentle,
    hasTracks: function () { return LQ.order.length > 0; },
    count: function () { return { surahs: surahCount(), custom: LQ.custom.length, source: LQ.source }; },
    provider: PROVIDER,
    refresh: render,
    getUsbScanStatus: function () { return LQ.probing ? 'scanning' : LQ.scanStatus || 'idle'; },
    rescanUsb: function () { return refreshUsb(true, true); }
  };
})();
