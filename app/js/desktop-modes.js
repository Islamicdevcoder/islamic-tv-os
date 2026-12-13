/* ════════════════════════════════════════════════════════════════════════
   Islamic TV OS · desktop-modes.js
   Powers 3 desktop/browser experiences from the single shared app core:
     1. Browser New Tab Extension (?newtab=1 or html[data-mode="newtab"])
     2. Live Desktop Wallpaper (?wallpaper=1 or html[data-mode="wallpaper"])
        with native Lively Wallpaper & Wallpaper Engine property listeners
     3. Native Desktop App (?desktop=1 or window.__TAURI__)
        with System Tray status, native OS prayer notifications & autostart
   ════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var qp;
  try {
    qp = new URLSearchParams(location.search || '');
  } catch (_) {
    qp = null;
  }

  var docMode = (document.documentElement.dataset && document.documentElement.dataset.mode) || '';
  var hasTauri = !!(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function');
  var isNewTab = (qp && qp.get('newtab') === '1') || docMode === 'newtab';
  var isWallpaper = (qp && qp.get('wallpaper') === '1') || docMode === 'wallpaper';
  var isDesktop = (qp && qp.get('desktop') === '1') || docMode === 'desktop' || hasTauri;

  if (isNewTab) document.body.classList.add('mode-newtab');
  if (isWallpaper) document.body.classList.add('mode-wallpaper');
  if (isDesktop) document.body.classList.add('mode-desktop');

  // Register offline Service Worker ONLY on normal http(s) web/PWA origins (never extensions/Tauri/TV)
  function registerPwaServiceWorker() {
    if (isWallpaper || isDesktop || hasTauri) return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    if (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()) return;
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    });
  }
  registerPwaServiceWorker();

  // Pause non-essential CSS animations when hidden or minimized to tray
  function syncVisibilityPause() {
    if (document.hidden) {
      document.body.classList.add('tray-hidden');
    } else if (!window.__ISLAMIC_TRAY_HIDDEN__) {
      document.body.classList.remove('tray-hidden');
    }
  }
  document.addEventListener('visibilitychange', syncVisibilityPause);

  /* ══════════════════════════════════════════════════ 1. NEW TAB MODE */
  var SEARCH_ENGINES = [
    { id: 'google', label: 'Google', url: 'https://www.google.com/search?q=' },
    { id: 'ddg', label: 'DuckDuckGo', url: 'https://duckduckgo.com/?q=' },
    { id: 'bing', label: 'Bing', url: 'https://www.bing.com/search?q=' },
    { id: 'startpage', label: 'Startpage', url: 'https://www.startpage.com/do/search?q=' }
  ];

  var SEARCH_PLACEHOLDERS = {
    ar: 'ابحث في الويب أو اكتب رابطاً…',
    en: 'Search the web or enter a URL…',
    fr: 'Rechercher sur le web…',
    tr: 'Web’de arayın…',
    ur: 'ویب پر تلاش کریں…',
    id: 'Cari di web…',
    bn: 'ওয়েবে খুঁজুন…',
    ms: 'Cari di web…',
    ru: 'Поиск в интернете…',
    de: 'Im Web suchen…',
    zh: '搜索网页…',
    es: 'Buscar en la web…',
    fa: 'جستجو در وب…',
    hi: 'वेब पर खोजें…',
    sw: 'Tafuta mtandaoni…'
  };

  function getSearchPlaceholder() {
    var lang = (document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
    return SEARCH_PLACEHOLDERS[lang] || SEARCH_PLACEHOLDERS.en;
  }

  function initNewTab() {
    // Chrome Web Store & Firefox AMO policy: keep New Tab single-purpose with permissions: []
    // and rely on the browser's native Omnibox instead of custom search engine forms.
    return;
    var showcase = document.querySelector('#room-home .showcase');
    var parchment = document.getElementById('showcase-card');
    if (!showcase || !parchment || document.getElementById('nt-search-bar')) return;

    var engineIdx = 0;
    try {
      var saved = localStorage.getItem('itv.newtab.engine');
      var found = SEARCH_ENGINES.findIndex(function (e) { return e.id === saved; });
      if (found >= 0) engineIdx = found;
    } catch (_) {}

    var form = document.createElement('form');
    form.id = 'nt-search-bar';
    form.className = 'nt-search-wrap';
    form.setAttribute('role', 'search');
    form.autocomplete = 'off';

    var engBtn = document.createElement('button');
    engBtn.type = 'button';
    engBtn.className = 'nt-engine-btn';
    engBtn.setAttribute('aria-label', 'Switch search engine');
    engBtn.textContent = SEARCH_ENGINES[engineIdx].label;

    var input = document.createElement('input');
    input.type = 'search';
    input.className = 'nt-search-input';
    input.id = 'nt-search-input';
    input.placeholder = getSearchPlaceholder();
    input.setAttribute('aria-label', input.placeholder);

    var kbd = document.createElement('span');
    kbd.className = 'nt-kbd';
    kbd.setAttribute('aria-hidden', 'true');
    kbd.textContent = '/';

    var submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'nt-submit-btn';
    submitBtn.setAttribute('aria-label', 'Search');
    submitBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><line x1="20" y1="20" x2="16.2" y2="16.2"></line></svg>';

    form.appendChild(engBtn);
    form.appendChild(input);
    form.appendChild(kbd);
    form.appendChild(submitBtn);
    showcase.insertBefore(form, parchment);

    engBtn.addEventListener('click', function () {
      engineIdx = (engineIdx + 1) % SEARCH_ENGINES.length;
      engBtn.textContent = SEARCH_ENGINES[engineIdx].label;
      try { localStorage.setItem('itv.newtab.engine', SEARCH_ENGINES[engineIdx].id); } catch (_) {}
      input.focus();
    });

    form.addEventListener('submit', function (ev) {
      ev.preventDefault();
      var q = (input.value || '').trim();
      if (!q) return;
      var targetUrl = null;
      if (q.indexOf(' ') < 0) {
        if (/^https?:\/\//i.test(q)) {
          try {
            var u = new URL(q);
            if (u.protocol === 'http:' || u.protocol === 'https:') targetUrl = u.href;
          } catch (_) {}
        } else if (/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(:\d{1,5})?(\/.*)?$/i.test(q)) {
          try {
            var u2 = new URL('https://' + q);
            targetUrl = u2.href;
          } catch (_) {}
        }
      }
      if (targetUrl) {
        location.href = targetUrl;
      } else {
        location.href = SEARCH_ENGINES[engineIdx].url + encodeURIComponent(q);
      }
    });

    // Keep TV keyboard navigation from hijacking typing inside the search bar
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        input.blur();
        return;
      }
      ev.stopPropagation();
    }, false);

    // Quick `/` shortcut anywhere on Home focuses the search bar
    document.addEventListener('keydown', function (ev) {
      if (ev.key === '/' && document.activeElement !== input && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        var tag = (document.activeElement && document.activeElement.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        var stage = document.getElementById('stage');
        if (stage && stage.dataset.room === 'home') {
          ev.preventDefault();
          ev.stopPropagation();
          input.focus();
        }
      }
    }, true);

    // Update search placeholder if user switches language in Settings
    var obs = new MutationObserver(function () {
      var ph = getSearchPlaceholder();
      input.placeholder = ph;
      input.setAttribute('aria-label', ph);
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });

    // Refit parchment card typography now that the search pill occupies 86px above it
    setTimeout(function () {
      window.dispatchEvent(new Event('resize'));
    }, 120);
  }

  /* ════════════════════════════════════════════════ 2. WALLPAPER MODE */
  var WALLPAPER_THEMES = ['damascus-teal', 'royal-navy', 'madinah-emerald', 'makkah-kiswah', 'andalus-sand'];
  var WALLPAPER_LANGS = ['ar', 'en', 'fr', 'tr', 'ur', 'id', 'bn', 'ms', 'ru', 'de', 'zh', 'es', 'fa', 'hi', 'sw'];
  var pendingWallpaperProps = [];

  function applyWallpaperSetting(key, val) {
    var api = window.__ISLAMIC_APP__;
    if (!api) {
      pendingWallpaperProps.push([key, val]);
      return;
    }
    try {
      if (key === 'theme') {
        var th = typeof val === 'number' ? WALLPAPER_THEMES[val] : String(val || '');
        if (th && typeof api.setTheme === 'function') api.setTheme(th);
      } else if (key === 'language' || key === 'lang') {
        var lg = typeof val === 'number' ? WALLPAPER_LANGS[val] : String(val || '');
        if (lg && typeof api.setLang === 'function') api.setLang(lg);
      } else if (key === 'city' && val && typeof api.setCity === 'function') {
        api.setCity(String(val));
      } else if (key === 'nightDim' && typeof api.setNightDim === 'function') {
        api.setNightDim(!!val);
      }
    } catch (_) {}
  }

  function flushPendingWallpaperProps() {
    if (!window.__ISLAMIC_APP__ || !pendingWallpaperProps.length) return;
    var q = pendingWallpaperProps.splice(0, pendingWallpaperProps.length);
    for (var i = 0; i < q.length; i++) applyWallpaperSetting(q[i][0], q[i][1]);
  }

  // Register Lively & Wallpaper Engine callbacks immediately so early boot calls are never lost
  if (isWallpaper) {
    window.livelyPropertyListener = function (name, val) {
      applyWallpaperSetting(name, val);
    };
    window.wallpaperPropertyListener = {
      applyUserProperties: function (props) {
        if (!props) return;
        if (props.theme && props.theme.value !== undefined) applyWallpaperSetting('theme', props.theme.value);
        if (props.language && props.language.value !== undefined) applyWallpaperSetting('language', props.language.value);
        if (props.city && props.city.value) applyWallpaperSetting('city', props.city.value);
        if (props.nightdim && props.nightdim.value !== undefined) applyWallpaperSetting('nightDim', props.nightdim.value);
      }
    };
  }

  function initWallpaper() {
    flushPendingWallpaperProps();
    setTimeout(function () {
      flushPendingWallpaperProps();
      window.dispatchEvent(new Event('resize'));
    }, 250);
  }

  /* ══════════════════════════════════════════════ 3. NATIVE DESKTOP APP */
  function invokeTauri(cmd, args) {
    if (!window.__TAURI__ || !window.__TAURI__.core || typeof window.__TAURI__.core.invoke !== 'function') {
      return Promise.resolve(null);
    }
    return window.__TAURI__.core.invoke(cmd, args || {}).catch(function () { return null; });
  }

  function initDesktop() {
    var pills = document.querySelector('#room-home .tb-pills');
    if (pills && !document.getElementById('dt-tray-btn')) {
      var isAr = (document.documentElement.lang || 'ar').slice(0, 2) === 'ar';

      // Fullscreen ambient pill
      var fsBtn = document.createElement('button');
      fsBtn.type = 'button';
      fsBtn.id = 'dt-fs-btn';
      fsBtn.className = 'pill-btn dt-pill';
      fsBtn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>' +
        '<span class="tip">' + (isAr ? 'ملء الشاشة (F11)' : 'Fullscreen (F11)') + '</span>';

      // Hide to system tray pill
      var trayBtn = document.createElement('button');
      trayBtn.type = 'button';
      trayBtn.id = 'dt-tray-btn';
      trayBtn.className = 'pill-btn dt-pill';
      trayBtn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="4 14 12 21 20 14"></polyline><line x1="12" y1="3" x2="12" y2="21"></line></svg>' +
        '<span class="tip">' + (isAr ? 'تصغير لشريط المهام' : 'Minimize to Tray') + '</span>';

      pills.insertBefore(trayBtn, pills.firstChild);
      pills.insertBefore(fsBtn, pills.firstChild);

      // Keep Launch at Startup accessible from the native System Tray menu
      // (and expose a clean toggle on window.__ISLAMIC_DESKTOP__ if needed)
      var autoEnabled = false;
      invokeTauri('get_autostart').then(function (enabled) {
        autoEnabled = !!enabled;
      });
      window.__ISLAMIC_DESKTOP__ = {
        toggleAutostart: function () {
          return invokeTauri('set_autostart', { enabled: !autoEnabled }).then(function (res) {
            if (typeof res === 'boolean') {
              autoEnabled = res;
              return autoEnabled;
            }
            return invokeTauri('get_autostart').then(function (cur) {
              if (typeof cur === 'boolean') autoEnabled = cur;
              return autoEnabled;
            });
          });
        },
        toggleFullscreen: function () { return invokeTauri('toggle_fullscreen'); },
        hideToTray: function () { return invokeTauri('hide_to_tray'); }
      };

      fsBtn.addEventListener('click', function () {
        if (hasTauri) {
          invokeTauri('toggle_fullscreen').then(function (isFs) {
            fsBtn.classList.toggle('is-active', !!isFs);
          });
        } else if (document.fullscreenElement) {
          document.exitFullscreen().catch(function () {});
        } else if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(function () {});
        }
      });

      trayBtn.addEventListener('click', function () {
        invokeTauri('hide_to_tray');
      });

      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'F11' && hasTauri) {
          ev.preventDefault();
          invokeTauri('toggle_fullscreen').then(function (isFs) {
            fsBtn.classList.toggle('is-active', !!isFs);
          });
        }
      });
    }

    // Listen for Tauri tray hide/show events so GPU usage drops to ~0% when hidden
    if (window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === 'function') {
      window.__TAURI__.event.listen('desktop:tray-hidden', function (event) {
        var hidden = !!(event && event.payload);
        window.__ISLAMIC_TRAY_HIDDEN__ = hidden;
        document.body.classList.toggle('tray-hidden', hidden);
      }).catch(function () {});
    }

    // Keep system tray tooltip & menu updated with next prayer countdown
    var lastTrayText = '';
    window.addEventListener('islamic:prayer-tick', function (ev) {
      var d = ev && ev.detail;
      if (!d || !d.nextName) return;
      var line = d.nextName + (d.remainingText ? (' (' + d.remainingText + ')') : '');
      if (line === lastTrayText) return;
      lastTrayText = line;
      invokeTauri('update_tray_status', { nextPrayer: line });
    });
  }

  /* ══════════════════════════════════ 4. ADHAN NOTIFICATIONS (ALL MODES) */
  window.addEventListener('islamic:adhan', function (ev) {
    var d = (ev && ev.detail) || {};
    var title = 'Islamic TV OS';
    var body = d.label || 'Prayer time has arrived';
    if (hasTauri) {
      invokeTauri('send_prayer_notification', { title: title, body: body });
    } else if ((isNewTab || !isWallpaper) && 'Notification' in window && Notification.permission === 'granted') {
      try { new Notification(title, { body: body, icon: 'assets/img/app-icon-192.png' }); } catch (_) {}
    }
  });

  function syncPointerHints() {
    // Home card now uses a clean dedicated button (#pc-read) with data-i18n="readingMode"
    // inside the bottom .pc-controls row (zero yellow overlay box).
  }

  /* ══════════════════ 6. CLEAN PC HUB (LOCAL STUDIO + CONNECT TO TV) */
  var PC_CUSTOM_KEY = 'itv.pc.custom.v1';
  var PC_TVS_KEY = 'itv.pc.tvs.v1';

  function loadPcCustom() {
    try {
      var raw = JSON.parse(localStorage.getItem(PC_CUSTOM_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        return {
          customSheikhs: Array.isArray(raw.customSheikhs) ? raw.customSheikhs : [],
          hiddenSheikhs: Array.isArray(raw.hiddenSheikhs) ? raw.hiddenSheikhs : [],
          customRadios: Array.isArray(raw.customRadios) ? raw.customRadios : [],
          hiddenRadios: Array.isArray(raw.hiddenRadios) ? raw.hiddenRadios : [],
          customChannels: Array.isArray(raw.customChannels) ? raw.customChannels : [],
          hiddenChannels: Array.isArray(raw.hiddenChannels) ? raw.hiddenChannels : []
        };
      }
    } catch (_) {}
    return { customSheikhs: [], hiddenSheikhs: [], customRadios: [], hiddenRadios: [], customChannels: [], hiddenChannels: [] };
  }

  function savePcCustom(data) {
    try { localStorage.setItem(PC_CUSTOM_KEY, JSON.stringify(data)); } catch (_) {}
    if (window.__ISLAMIC_APP__ && typeof window.__ISLAMIC_APP__.applyLocalCustom === 'function') {
      window.__ISLAMIC_APP__.applyLocalCustom(data);
    }
  }

  function loadSavedTvs() {
    try {
      var arr = JSON.parse(localStorage.getItem(PC_TVS_KEY) || '[]');
      if (Array.isArray(arr)) return arr.filter(function (x) { return x && x.ip; });
    } catch (_) {}
    return [];
  }

  function saveSavedTvs(list) {
    try { localStorage.setItem(PC_TVS_KEY, JSON.stringify(list)); } catch (_) {}
  }

  function normalizeYouTubeUrl(val) {
    var v = String(val || '').trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (v.charAt(0) === '@') return 'https://www.youtube.com/' + v;
    if (/^UC[\w-]{18,}$/.test(v)) return 'https://www.youtube.com/channel/' + v;
    return 'https://www.youtube.com/@' + v.replace(/^\/+/, '');
  }

  function syncPcLabels() {
    if (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()) return;
    var ar = (document.documentElement.lang || 'ar').slice(0, 2) === 'ar';
    var ql = document.getElementById('ql-livetv');
    if (ql) {
      var b = ql.querySelector('.ql-text b');
      var sm = document.getElementById('ql-livetv-sub');
      if (b) { b.removeAttribute('data-i18n'); b.textContent = ar ? 'البث المباشر والربط' : 'Live Streams & Hub'; }
      if (sm) { sm.removeAttribute('data-i18n'); sm.textContent = ar ? 'بث الحرمين · تخصيص المحتوى وربط التلفاز' : 'Haramain live · LG TV setup'; }
    }
    var chRoom = document.getElementById('room-channels');
    if (chRoom) {
      var h1 = chRoom.querySelector('.rh-title h1');
      var p = chRoom.querySelector('.rh-title p');
      if (h1) h1.textContent = ar ? 'البث المباشر ومركز التحكم' : 'Live Streams & PC Hub';
      if (p) p.textContent = ar ? 'البث المباشر عبر الإنترنت · تخصيص الشيوخ والإذاعات محلياً · ربط تلفاز LG' : 'Online Islamic streams · local content studio · optional LG webOS TV remote';
      var secs = chRoom.querySelectorAll('.sec-title');
      if (secs[0]) {
        var s0 = secs[0].querySelector('span');
        var sm0 = secs[0].querySelector('small');
        if (s0) s0.textContent = ar ? 'القنوات الإسلامية (بث مباشر)' : 'Islamic Live Streams';
        if (sm0) sm0.textContent = ar ? 'تُفتح مباشرة في المتصفح' : 'Opens live in your browser';
      }
    }
  }

  function initPcHub() {
    if (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()) return;
    document.body.classList.add('is-pc-mode');

    // Apply saved local PC customizations on boot without overwriting newer edits
    setTimeout(function () {
      var latestCustom = loadPcCustom();
      var hasAnyCustom = latestCustom.customSheikhs.length || latestCustom.hiddenSheikhs.length ||
        latestCustom.customRadios.length || latestCustom.hiddenRadios.length ||
        latestCustom.customChannels.length || latestCustom.hiddenChannels.length;
      if (hasAnyCustom && window.__ISLAMIC_APP__ && typeof window.__ISLAMIC_APP__.applyLocalCustom === 'function') {
        window.__ISLAMIC_APP__.applyLocalCustom(latestCustom);
      }
    }, 350);

    var chScroll = document.getElementById('ch-scroll');
    if (!chScroll || document.getElementById('pc-hub-wrap')) return;

    // Mark TV-only satellite & LG app sections so CSS hides them cleanly on PC
    var appsRow = document.getElementById('apps-row');
    var satTools = chScroll.querySelector('.sat-tools');
    var satGrid = document.getElementById('sat-grid');
    var secs = chScroll.querySelectorAll('.sec-title');
    if (secs[1]) secs[1].classList.add('pc-tv-only');
    if (secs[2]) secs[2].classList.add('pc-tv-only');
    if (appsRow) appsRow.classList.add('pc-tv-only');
    if (satTools) satTools.classList.add('pc-tv-only');
    if (satGrid) satGrid.classList.add('pc-tv-only');

    var wrap = document.createElement('div');
    wrap.id = 'pc-hub-wrap';
    wrap.className = 'pc-hub-wrap';
    chScroll.appendChild(wrap);

    var studioTab = 'sheikhs';

    function stopKeys(el) {
      el.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { el.blur(); return; }
        ev.stopPropagation();
      }, false);
    }

    function renderPcHub() {
      var ar = (document.documentElement.lang || 'ar').slice(0, 2) === 'ar';
      var custom = loadPcCustom();
      var base = (window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.getBaseData)
        ? window.__ISLAMIC_APP__.getBaseData()
        : { sheikhs: [], radios: [], channels: [] };
      var tvs = loadSavedTvs();

      wrap.innerHTML = '';

      // 1. Local Content Studio Card
      var studioCard = document.createElement('section');
      studioCard.className = 'pc-hub-card';

      var stHead = document.createElement('div');
      stHead.className = 'pc-hub-head';
      stHead.innerHTML = '<h3>' + (ar ? 'استوديو المحتوى المحلي' : 'Local Content Studio') + '</h3>' +
        '<p>' + (ar ? 'أضف شيوخك وإذاعات القرآن والقنوات المباشرة على هذا الجهاز بدون الحاجة لتلفاز' : 'Add your own YouTube scholars, Quran radios, and live streams locally on this PC') + '</p>';
      studioCard.appendChild(stHead);

      var tabs = document.createElement('div');
      tabs.className = 'pc-tabs';
      [
        ['sheikhs', ar ? 'الشيوخ' : 'Scholars'],
        ['radios', ar ? 'الإذاعات' : 'Quran Radios'],
        ['channels', ar ? 'القنوات' : 'Live Streams']
      ].forEach(function (pair) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'pc-tab' + (studioTab === pair[0] ? ' is-on' : '');
        b.textContent = pair[1];
        b.addEventListener('click', function () { studioTab = pair[0]; renderPcHub(); });
        tabs.appendChild(b);
      });
      studioCard.appendChild(tabs);

      var form = document.createElement('form');
      form.className = 'pc-form';
      var nameIn = document.createElement('input');
      nameIn.className = 'pc-input';
      nameIn.placeholder = studioTab === 'sheikhs'
        ? (ar ? 'اسم الشيخ…' : 'Scholar name…')
        : studioTab === 'radios'
          ? (ar ? 'اسم الإذاعة…' : 'Radio name…')
          : (ar ? 'اسم القناة…' : 'Channel name…');
      var urlIn = document.createElement('input');
      urlIn.className = 'pc-input';
      urlIn.dir = 'ltr';
      urlIn.placeholder = studioTab === 'sheikhs'
        ? (ar ? 'رابط قناة يوتيوب أو @handle…' : 'YouTube URL or @handle…')
        : studioTab === 'radios'
          ? (ar ? 'رابط البث الصوتي (MP3 / HTTPS)…' : 'Audio stream URL (https://…)…')
          : (ar ? 'رابط البث المباشر (YouTube / Web)…' : 'Live stream URL (https://…)…');
      var addBtn = document.createElement('button');
      addBtn.type = 'submit';
      addBtn.className = 'pc-btn';
      addBtn.textContent = ar ? '+ إضافة' : '+ Add';
      stopKeys(nameIn);
      stopKeys(urlIn);
      form.appendChild(nameIn);
      form.appendChild(urlIn);
      form.appendChild(addBtn);

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var nm = (nameIn.value || '').trim();
        var u = (urlIn.value || '').trim();
        if (!nm || !u) return;
        var next = loadPcCustom();
        var uid = 'pc-' + Date.now();
        if (studioTab === 'sheikhs') {
          var webU = normalizeYouTubeUrl(u);
          next.customSheikhs.push({
            id: uid,
            name: nm,
            title: ar ? 'قناة مضافة محلياً' : 'Custom added channel',
            specialty: ar ? 'مخصّص' : 'Custom',
            accentColor: '#D4AF37',
            initials: nm.slice(0, 2),
            channelId: uid,
            featuredVideos: [{ id: webU, title: (ar ? 'افتح قناة ' : 'Open channel: ') + nm, duration: 'YouTube' }]
          });
        } else if (studioTab === 'radios') {
          if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
          next.customRadios.push({
            id: uid, name: nm, subtitle: ar ? 'إذاعة مضافة محلياً' : 'Custom radio stream',
            url: u, urls: [u], category: ar ? 'مخصّص' : 'Custom', art: 'assets/img/cards/art-library.webp'
          });
        } else {
          if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
          next.customChannels.push({
            id: uid, name: nm, subtitle: ar ? 'بث مضاف محلياً' : 'Custom live stream',
            webUrl: u, art: 'assets/img/cards/art-makkah.webp', badge: 'Web'
          });
        }
        savePcCustom(next);
        if (window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.toast) {
          window.__ISLAMIC_APP__.toast((ar ? 'تمت الإضافة: ' : 'Added: ') + nm);
        }
        renderPcHub();
      });
      studioCard.appendChild(form);

      var listEl = document.createElement('div');
      listEl.className = 'pc-list';

      var customArr = studioTab === 'sheikhs' ? custom.customSheikhs : studioTab === 'radios' ? custom.customRadios : custom.customChannels;
      var hiddenKey = studioTab === 'sheikhs' ? 'hiddenSheikhs' : studioTab === 'radios' ? 'hiddenRadios' : 'hiddenChannels';
      var customKey = studioTab === 'sheikhs' ? 'customSheikhs' : studioTab === 'radios' ? 'customRadios' : 'customChannels';
      var hiddenSet = new Set(custom[hiddenKey] || []);
      var baseArr = base[studioTab] || [];

      customArr.forEach(function (item) {
        var row = document.createElement('div');
        row.className = 'pc-item';
        var meta = document.createElement('div');
        meta.className = 'pc-item-meta';
        var b = document.createElement('b');
        b.textContent = item.name;
        var sm = document.createElement('small');
        sm.textContent = ar ? 'مضاف محلياً' : 'Custom';
        meta.appendChild(b);
        meta.appendChild(sm);
        var act = document.createElement('div');
        act.className = 'pc-item-actions';
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'pc-btn-ghost pc-btn-danger';
        del.textContent = ar ? 'حذف' : 'Remove';
        del.addEventListener('click', function () {
          var next = loadPcCustom();
          next[customKey] = (next[customKey] || []).filter(function (x) { return x.id !== item.id; });
          savePcCustom(next);
          renderPcHub();
        });
        act.appendChild(del);
        row.appendChild(meta);
        row.appendChild(act);
        listEl.appendChild(row);
      });

      baseArr.forEach(function (item) {
        var isHidden = hiddenSet.has(item.id);
        var row = document.createElement('div');
        row.className = 'pc-item';
        if (isHidden) row.style.opacity = '0.55';
        var meta = document.createElement('div');
        meta.className = 'pc-item-meta';
        var b = document.createElement('b');
        b.textContent = item.name;
        var sm = document.createElement('small');
        sm.textContent = item.specialty || item.subtitle || '';
        meta.appendChild(b);
        meta.appendChild(sm);
        var act = document.createElement('div');
        act.className = 'pc-item-actions';
        var tog = document.createElement('button');
        tog.type = 'button';
        tog.className = 'pc-btn-ghost';
        tog.textContent = isHidden ? (ar ? 'إظهار' : 'Show') : (ar ? 'إخفاء' : 'Hide');
        tog.addEventListener('click', function () {
          var next = loadPcCustom();
          var set = new Set(next[hiddenKey] || []);
          if (set.has(item.id)) set.delete(item.id); else set.add(item.id);
          next[hiddenKey] = Array.from(set);
          savePcCustom(next);
          renderPcHub();
        });
        act.appendChild(tog);
        row.appendChild(meta);
        row.appendChild(act);
        listEl.appendChild(row);
      });

      studioCard.appendChild(listEl);
      wrap.appendChild(studioCard);

      // 2. Connect to LG webOS TV Card (Optional Remote & Multi-TV Studio)
      var tvCard = document.createElement('section');
      tvCard.className = 'pc-hub-card';

      var tvHead = document.createElement('div');
      tvHead.className = 'pc-hub-head';
      tvHead.innerHTML = '<h3>' + (ar ? 'ربط تلفاز LG والتحكم عن بُعد' : 'Connect to LG TV (Remote & Sync)') + '</h3>' +
        '<p>' + (ar ? 'اختياري: أدخل عنوان IP لتلفاز LG على شبكتك المنزلية لفتح نفس الريموت واستوديو التحكم الموجود في تطبيق الموبايل' : 'Optional: enter your LG webOS TV LAN IP to open the full Remote, Content Studio, and Multi-TV Sync UI') + '</p>';
      tvCard.appendChild(tvHead);

      var tvForm = document.createElement('form');
      tvForm.className = 'pc-form';
      var tvNameIn = document.createElement('input');
      tvNameIn.className = 'pc-input';
      tvNameIn.placeholder = ar ? 'اسم التلفاز (مثلاً: الصالة)' : 'TV name (e.g. Living Room)';
      var tvIpIn = document.createElement('input');
      tvIpIn.className = 'pc-input';
      tvIpIn.dir = 'ltr';
      tvIpIn.placeholder = '192.168.1.x';
      var tvAddBtn = document.createElement('button');
      tvAddBtn.type = 'submit';
      tvAddBtn.className = 'pc-btn';
      tvAddBtn.textContent = ar ? 'حفظ وفتح' : 'Save & Open';
      stopKeys(tvNameIn);
      stopKeys(tvIpIn);
      tvForm.appendChild(tvNameIn);
      tvForm.appendChild(tvIpIn);
      tvForm.appendChild(tvAddBtn);

      function openTvStudio(ip, name) {
        var clean = String(ip || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
        if (!clean) return;
        if (hasTauri) {
          invokeTauri('open_tv_studio', { ip: clean, title: name || ('LG TV (' + clean + ')') }).then(function (res) {
            if (res === true) return;
            var host = clean.indexOf(':') >= 0 ? clean : (clean + ':8085');
            try { window.open('http://' + host + '/customize', '_blank', 'noopener'); } catch (_) {}
          });
          return;
        }
        var host = clean.indexOf(':') >= 0 ? clean : (clean + ':8085');
        var url = 'http://' + host + '/customize';
        try { window.open(url, '_blank', 'noopener'); } catch (_) {}
      }

      // Auto-discover button (native Rust LAN scan in Desktop App; subnet probe in Extension/HTTP)
      var scanRow = document.createElement('div');
      scanRow.className = 'pc-tabs';
      var scanBtn = document.createElement('button');
      scanBtn.type = 'button';
      scanBtn.className = 'pc-btn';
      scanBtn.id = 'pc-scan-tv-btn';
      scanBtn.textContent = ar ? 'بحث تلقائي عن تلفاز LG في الشبكة' : 'Auto-Discover LG TVs on Wi-Fi';
      var scanStatus = document.createElement('small');
      scanStatus.style.alignSelf = 'center';
      scanStatus.style.fontSize = '16px';
      scanStatus.style.opacity = '0.8';
      scanRow.appendChild(scanBtn);
      scanRow.appendChild(scanStatus);
      tvCard.appendChild(scanRow);

      function mergeDiscovered(foundList) {
        if (!Array.isArray(foundList) || !foundList.length) return 0;
        var existing = loadSavedTvs();
        var byIp = {};
        existing.forEach(function (t) { byIp[t.ip] = t; });
        var added = 0;
        foundList.forEach(function (tv) {
          if (!tv || !tv.ip) return;
          if (!byIp[tv.ip]) added++;
          byIp[tv.ip] = { name: tv.name || ('LG TV (' + tv.ip + ')'), ip: tv.ip };
        });
        saveSavedTvs(Object.keys(byIp).map(function (k) { return byIp[k]; }));
        return foundList.length;
      }

      function browserSubnetProbe(prefix) {
        var found = [];
        var ips = [];
        for (var d = 1; d <= 254; d++) ips.push(prefix + '.' + d);
        var idx = 0;
        function worker() {
          if (idx >= ips.length) return Promise.resolve();
          var ip = ips[idx++];
          var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
          var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 320) : null;
          return fetch('http://' + ip + ':8085/api/health', ctrl ? { signal: ctrl.signal } : {})
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (j) {
              if (j && j.ok && (j.audioBackend || j.uiVersion || j.roomName)) {
                found.push({ ip: ip, name: j.roomName || ('LG TV (' + ip + ')') });
              }
            })
            .catch(function () {})
            .finally(function () { if (timer) clearTimeout(timer); return worker(); });
        }
        var pool = [];
        for (var w = 0; w < 24; w++) pool.push(worker());
        return Promise.all(pool).then(function () { return found; });
      }

      function runAutoDiscover(silent) {
        scanBtn.disabled = true;
        scanStatus.textContent = ar ? 'جارٍ البحث في الشبكة المحلية…' : 'Scanning home Wi-Fi…';
        if (hasTauri) {
          invokeTauri('discover_lan_tvs').then(function (list) {
            scanBtn.disabled = false;
            var count = mergeDiscovered(list || []);
            if (count > 0) {
              scanStatus.textContent = ar ? ('تم العثور على ' + count + ' تلفاز ✓') : ('Found ' + count + ' TV(s) ✓');
              renderPcHub();
            } else if (!silent) {
              scanStatus.textContent = ar ? 'لم يُعثر على تلفاز يعمل الآن — تأكد من تشغيله أو أدخل IP يدوياً' : 'No active TV found — wake your TV or enter its IP below';
            } else {
              scanStatus.textContent = '';
            }
          });
          return;
        }
        if (location.protocol === 'https:') {
          scanBtn.disabled = false;
          scanStatus.textContent = ar
            ? 'المتصفح يمنع المسح التلقائي من HTTPS — أدخل IP التلفاز بالأسفل أو استخدم تطبيق الديسكتوب للبحث التلقائي'
            : 'HTTPS browsers block LAN scans — enter TV IP below, or use the Desktop App for auto-discovery';
          return;
        }
        browserSubnetProbe('192.168.1').then(function (list) {
          return list.length ? list : browserSubnetProbe('192.168.0');
        }).then(function (list) {
          scanBtn.disabled = false;
          var count = mergeDiscovered(list || []);
          if (count > 0) {
            scanStatus.textContent = ar ? ('تم العثور على ' + count + ' تلفاز ✓') : ('Found ' + count + ' TV(s) ✓');
            renderPcHub();
          } else if (!silent) {
            scanStatus.textContent = ar ? 'لم يُعثر على تلفاز على 192.168.1.x — أدخل IP يدوياً بالأسفل' : 'No TV found on 192.168.1.x / 0.x — enter IP manually below';
          }
        });
      }

      scanBtn.addEventListener('click', function () { runAutoDiscover(false); });
      if (hasTauri && !window.__ISLAMIC_AUTO_SCANNED__) {
        window.__ISLAMIC_AUTO_SCANNED__ = true;
        setTimeout(function () { runAutoDiscover(true); }, 800);
      }

      tvForm.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var ip = (tvIpIn.value || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
        if (!ip) return;
        var nm = (tvNameIn.value || '').trim() || ('LG TV (' + ip + ')');
        var list = loadSavedTvs().filter(function (x) { return x.ip !== ip; });
        list.unshift({ name: nm, ip: ip });
        saveSavedTvs(list);
        openTvStudio(ip, nm);
        renderPcHub();
      });
      tvCard.appendChild(tvForm);

      var tvList = document.createElement('div');
      tvList.className = 'pc-list';
      if (!tvs.length) {
        var empty = document.createElement('div');
        empty.className = 'pc-item';
        empty.innerHTML = '<div class="pc-item-meta"><b>' + (ar ? 'لا يوجد تلفاز مربوط بعد' : 'No TV linked yet') + '</b>' +
          '<small>' + (ar ? 'أدخل عنوان IP الظاهر في إعدادات التلفاز لفتح الريموت الكامل من الحاسوب' : 'Enter the LAN IP shown in your TV Settings to control and customize it from your PC') + '</small></div>';
        tvList.appendChild(empty);
      } else {
        tvs.forEach(function (tv) {
          var row = document.createElement('div');
          row.className = 'pc-item';
          var meta = document.createElement('div');
          meta.className = 'pc-item-meta';
          var b = document.createElement('b');
          b.textContent = tv.name;
          var sm = document.createElement('small');
          sm.dir = 'ltr';
          sm.textContent = 'http://' + (tv.ip.indexOf(':') >= 0 ? tv.ip : (tv.ip + ':8085')) + '/customize';
          meta.appendChild(b);
          meta.appendChild(sm);
          var act = document.createElement('div');
          act.className = 'pc-item-actions';
          var openBtn = document.createElement('button');
          openBtn.type = 'button';
          openBtn.className = 'pc-btn-ghost';
          openBtn.textContent = ar ? 'فتح الريموت' : 'Open Remote';
          openBtn.addEventListener('click', function () { openTvStudio(tv.ip, tv.name); });
          var delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'pc-btn-ghost pc-btn-danger';
          delBtn.textContent = ar ? 'حذف' : 'Remove';
          delBtn.addEventListener('click', function () {
            saveSavedTvs(loadSavedTvs().filter(function (x) { return x.ip !== tv.ip; }));
            renderPcHub();
          });
          act.appendChild(openBtn);
          act.appendChild(delBtn);
          row.appendChild(meta);
          row.appendChild(act);
          tvList.appendChild(row);
        });
      }
      tvCard.appendChild(tvList);
      wrap.appendChild(tvCard);
    }

    syncPcLabels();
    setTimeout(function () {
      syncPcLabels();
      renderPcHub();
    }, 450);
    var langObs2 = new MutationObserver(function () {
      syncPcLabels();
      renderPcHub();
    });
    langObs2.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }

  function bootDesktopModes() {
    if (isNewTab) initNewTab();
    if (isWallpaper) initWallpaper();
    if (isDesktop) initDesktop();
    initPcHub();
    syncPointerHints();
    setTimeout(syncPointerHints, 450);
    var langObs = new MutationObserver(syncPointerHints);
    langObs.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootDesktopModes);
  } else {
    bootDesktopModes();
  }
})();
