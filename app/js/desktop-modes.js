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
  // Chrome Web Store & Firefox AMO policy: the New Tab stays single-purpose with permissions: [] and no custom
  // search box; the browser's own Omnibox is the search. body.mode-newtab only adapts the layout (desktop-modes.css).

  /* ═════════════════════════════════ 1b. ALL-PLATFORMS PILL (standalone web demo only) */
  /**
   * On the standalone web demo (?demo=1 in a normal browser tab — not the TV, the extension New Tab, the wallpaper
   * or the desktop app) a quiet, localized "All platforms" pill links to ./get.html so visitors find every installer.
   */
  function initPlatformsPill() {
    if (!qp || qp.get('demo') !== '1' || isNewTab || isWallpaper || isDesktop) return;
    if (/^(chrome|moz|edge|safari-web)-extension:$/i.test(location.protocol || '')) return;
    if (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()) return;
    var pills = document.querySelector('#room-home .tb-pills');
    if (!pills || document.getElementById('platforms-pill')) return;
    var a = document.createElement('a');
    a.id = 'platforms-pill';
    a.className = 'kahf-pill platforms-pill';
    a.href = './get.html';
    a.setAttribute('data-focusable', '');
    a.setAttribute('data-zone', 'header');
    a.setAttribute('data-action', 'openPlatforms');
    a.setAttribute('data-i18n-aria', 'allPlatformsAria');
    a.setAttribute('aria-label', i18nText('allPlatformsAria', 'All platforms'));
    var ic = document.createElement('i');
    ic.setAttribute('data-icon', 'globe');
    var label = document.createElement('span');
    label.setAttribute('data-i18n', 'allPlatforms');
    label.textContent = i18nText('allPlatforms', 'All platforms');
    a.appendChild(ic);
    a.appendChild(label);
    pills.insertBefore(a, pills.firstChild);
    var app = window.__ISLAMIC_APP__;
    var v53 = app && app.v53;
    if (v53 && typeof v53.registerActions === 'function') {
      v53.registerActions({ openPlatforms: function () { location.href = './get.html'; } });
    }
    if (v53 && typeof v53.hydrateIcons === 'function') v53.hydrateIcons(a);
    if (v53 && typeof v53.invalidateFocus === 'function') v53.invalidateFocus();
  }

  /** A UI string from i18n.js in the current language, or the fallback. */
  function i18nText(key, fallback) {
    var I = window.IslamicI18n;
    var v = I && typeof I.t === 'function' ? I.t(key) : '';
    return v && v !== key ? v : fallback;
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
  /** LG / Android TV screens (TvBridge) never show desktop TV-control entries. */
  function isTvScreen() {
    try { return !!(window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()); } catch (_) { return false; }
  }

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

      // v5.4: TV Remote & Studio (native LAN discovery + Studio window). Never on the live wallpaper or a TV screen.
      var tvBtn = isWallpaper || isTvScreen() ? null : document.createElement('button');
      if (tvBtn) {
      tvBtn.type = 'button';
      tvBtn.id = 'dt-tv-btn';
      tvBtn.className = 'pill-btn dt-pill';
      tvBtn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="18" height="12" rx="2"></rect><path d="M8.5 3 12 6.5 15.5 3M8 21.5h8"></path></svg>' +
        '<span class="tip" data-i18n="tvRemoteBtn">' + i18nText('tvRemoteBtn', 'TV Remote & Studio') + '</span>';
      tvBtn.setAttribute('aria-label', i18nText('tvRemoteBtn', 'TV Remote & Studio'));
      tvBtn.addEventListener('click', function () { openTvPicker(true); });
      }

      if (tvBtn) pills.insertBefore(tvBtn, pills.firstChild);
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

  /**
   * Away from the TV the Live TV tile and the Channels room are about online streams: their labels switch to the
   * pc* keys of i18n.js (all 15 languages). data-i18n stays on every node, so a language change re-translates them.
   */
  function setI18nKey(el, key) {
    if (!el) return;
    if (el.getAttribute('data-i18n') !== key) el.setAttribute('data-i18n', key);
    var v = i18nText(key, '');
    if (v && el.textContent !== v) el.textContent = v;
  }
  function syncPcLabels() {
    if (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()) return;
    var ql = document.getElementById('ql-livetv');
    if (ql) {
      setI18nKey(ql.querySelector('.ql-text b'), 'pcLiveTitle');
      setI18nKey(document.getElementById('ql-livetv-sub'), 'pcLiveSub');
    }
    var chRoom = document.getElementById('room-channels');
    if (chRoom) {
      setI18nKey(chRoom.querySelector('.rh-title h1'), 'pcChTitle');
      setI18nKey(chRoom.querySelector('.rh-title p'), 'pcChSub');
      var secs = chRoom.querySelectorAll('.sec-title');
      if (secs[0]) {
        setI18nKey(secs[0].querySelector('span'), 'pcStreams');
        setI18nKey(secs[0].querySelector('small'), 'pcStreamsSub');
      }
    }
  }

  function initPcHub() {
    if (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()) return;
    document.body.classList.add('is-pc-mode');
    // Standalone Live TV opens Channels. In Simple mode offer the Scholars hub in its place.
    var live = document.getElementById('ql-livetv');
    var scholars = document.querySelector('#quick-launch [data-arg="youtube"]');
    if (live) live.setAttribute('data-adv', '');
    if (scholars) scholars.removeAttribute('data-adv');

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

    /* ── v6.0 Local Content Studio: 4 tabs (Scholar Libraries · YouTube sheikhs · Radios · Live channels), live
       search, thumbnails, tactile show/hide switches with instant toasts, pin stars and a tidy collapsible Add bar.
       ── LG TV card: per platform (Desktop app auto-discovery + Wake-on-LAN, Android app remote + QR, honest web). */
    var TAB_KEY = 'itv.pc.studioTab';
    var TABS = ['libs', 'sheikhs', 'radios', 'channels'];
    var ST = { tab: 'libs', q: '', addOpen: false, found: {}, scanning: false, scanMsg: '' };
    try { var savedTab = localStorage.getItem(TAB_KEY); if (TABS.indexOf(savedTab) >= 0) ST.tab = savedTab; } catch (_) {}

    var studioCard = document.createElement('section');
    studioCard.className = 'pc-hub-card pc-studio';
    var tvCard = document.createElement('section');
    tvCard.className = 'pc-hub-card pc-tvcard';
    wrap.appendChild(studioCard);
    wrap.appendChild(tvCard);

    function isAr() { return (document.documentElement.lang || 'ar').slice(0, 2) === 'ar'; }
    // Every other language looks up i18n key 'pcs.' + the English text (all 15 languages, see i18n.js ADD61);
    // a missing translation falls back to English.
    function L(ar, en) { return isAr() ? ar : i18nText('pcs.' + en, en); }
    function el(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }
    function svg(name) {
      var P = {
        search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
        star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
        library: '<path d="M4 19V5M8 19V5M12 19l4-14M18 19l3-12"/><path d="M3 19.5h18"/>',
        youtube: '<rect x="2.5" y="5.5" width="19" height="13" rx="4"/><path d="M10 9.2v5.6l4.8-2.8z"/>',
        radio: '<rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M7 8l10-4"/><circle cx="15.5" cy="14" r="2.5"/><path d="M6.5 12.5h4M6.5 15.5h4"/>',
        tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
        wifi: '<path d="M2.5 9a14 14 0 0119 0M5.5 12.5a9.5 9.5 0 0113 0M8.7 15.8a5 5 0 016.6 0"/><circle cx="12" cy="19" r="1.2"/>',
        power: '<path d="M12 3v8"/><path d="M6.4 6.6a8 8 0 1011.2 0"/>',
        qr: '<rect x="3.5" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="14" y="3.5" width="6.5" height="6.5" rx="1"/><rect x="3.5" y="14" width="6.5" height="6.5" rx="1"/><path d="M14 14h2.5v2.5H14zM18 18h2.5v2.5H18zM14 18.5h1.5M18.5 14h2"/>',
        remote: '<rect x="7" y="2.5" width="10" height="19" rx="3"/><circle cx="12" cy="8" r="2"/><path d="M10 13h.01M14 13h.01M10 16.5h.01M14 16.5h.01"/>',
        info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.01"/>',
        download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
        check: '<path d="M5 12.5l4.2 4.2L19 7"/>'
      };
      return '<svg viewBox="0 0 24 24" aria-hidden="true" class="pc-ic">' + (P[name] || '') + '</svg>';
    }
    function toastMsg(msg) {
      var app = window.__ISLAMIC_APP__;
      if (app && typeof app.toast === 'function') app.toast(msg);
    }
    function fold(s) {
      return String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
    }
    function stopKeys(input) {
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') { input.blur(); return; }
        ev.stopPropagation();
      }, false);
    }
    function lib() {
      var S = window.ScholarLibraries;
      return S && typeof S.list === 'function' ? S : null;
    }

    /* ---------- Studio data per tab ---------- */
    function tabRows() {
      var rows = [];
      if (ST.tab === 'libs') {
        var S = lib();
        (S ? S.list() : []).forEach(function (s) {
          rows.push({
            id: s.id, kind: 'lib', name: s.name, sub: [s.spec, s.langLabel, s.summary].filter(Boolean).join(' · '),
            img: s.portrait, round: true, emblem: s.portraitStyle === 'emblem', initials: s.initials,
            hidden: s.hidden, pinned: s.pinned, live: s.radio
          });
        });
        return rows;
      }
      var custom = loadPcCustom();
      var base = (window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.getBaseData)
        ? window.__ISLAMIC_APP__.getBaseData()
        : { sheikhs: [], radios: [], channels: [] };
      var customKey = ST.tab === 'sheikhs' ? 'customSheikhs' : ST.tab === 'radios' ? 'customRadios' : 'customChannels';
      var hiddenKey = ST.tab === 'sheikhs' ? 'hiddenSheikhs' : ST.tab === 'radios' ? 'hiddenRadios' : 'hiddenChannels';
      var hidden = custom[hiddenKey] || [];
      (custom[customKey] || []).forEach(function (item) {
        rows.push({
          id: item.id, kind: 'custom', name: item.name || '', sub: item.subtitle || L('مضاف محلياً على هذا الجهاز', 'Added on this device'),
          img: '', round: ST.tab === 'sheikhs', hidden: false, customKey: customKey
        });
      });
      (base[ST.tab] || []).forEach(function (item) {
        rows.push({
          id: item.id, kind: 'base', name: item.name || '', sub: item.specialty || item.subtitle || '',
          img: item.img || '', round: ST.tab === 'sheikhs', hidden: hidden.indexOf(item.id) >= 0, hiddenKey: hiddenKey
        });
      });
      return rows;
    }
    function tabIcon(tab) { return tab === 'libs' ? 'library' : tab === 'sheikhs' ? 'youtube' : tab === 'radios' ? 'radio' : 'tv'; }
    function tabLabel(tab) {
      if (tab === 'libs') return i18nText('sl.libsTab', L('مكتبات المشايخ', 'Scholar Libraries'));
      if (tab === 'sheikhs') return L('قنوات يوتيوب', 'YouTube Sheikhs');
      if (tab === 'radios') return L('الإذاعات', 'Radios');
      return L('القنوات', 'Live Channels');
    }

    /* ---------- Studio render ---------- */
    function renderStudio(keepScroll) {
      var oldList = studioCard.querySelector('.pc-list');
      var scrollTop = keepScroll && oldList ? oldList.scrollTop : 0;
      var rows = tabRows();
      var shown = rows.filter(function (r) { return !r.hidden; }).length;
      var hiddenN = rows.length - shown;
      studioCard.innerHTML = '';

      var head = el('div', 'pc-hub-head pc-studio-head');
      var headText = el('div', 'pc-head-text');
      headText.appendChild(el('h3', '', L('استوديو المحتوى المحلي', 'Local Content Studio')));
      headText.appendChild(el('p', '', L('اختر ما يظهر في التطبيق على هذا الجهاز: مكتبات المشايخ وقنوات يوتيوب والإذاعات والقنوات المباشرة — والتغيير فوري.',
        'Choose what appears on this device: scholar libraries, YouTube sheikhs, radios and live channels — changes apply instantly.')));
      head.appendChild(headText);
      var counts = el('div', 'pc-counts');
      counts.innerHTML = '<span class="pc-count is-on"><i></i>' + L('ظاهر', 'Shown') + ' <b class="pc-count-n" data-k="on"></b></span>' +
        '<span class="pc-count is-off"><i></i>' + L('مخفي', 'Hidden') + ' <b class="pc-count-n" data-k="off"></b></span>';
      counts.querySelector('[data-k="on"]').textContent = String(shown);
      counts.querySelector('[data-k="off"]').textContent = String(hiddenN);
      head.appendChild(counts);
      studioCard.appendChild(head);

      var tabs = el('div', 'pc-tabs pc-studio-tabs');
      tabs.setAttribute('role', 'tablist');
      TABS.forEach(function (t) {
        var b = el('button', 'pc-tab' + (ST.tab === t ? ' is-on' : ''));
        b.type = 'button';
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-selected', ST.tab === t ? 'true' : 'false');
        b.innerHTML = svg(tabIcon(t)) + '<span></span>';
        b.querySelector('span').textContent = tabLabel(t);
        b.addEventListener('click', function () {
          if (ST.tab === t) return;
          ST.tab = t; ST.q = ''; ST.addOpen = false;
          try { localStorage.setItem(TAB_KEY, t); } catch (_) {}
          renderStudio();
        });
        tabs.appendChild(b);
      });
      studioCard.appendChild(tabs);

      // Toolbar: live search + Add toggle
      var bar = el('div', 'pc-toolbar');
      var search = el('label', 'pc-search');
      search.innerHTML = svg('search');
      var sIn = el('input', 'pc-search-input');
      sIn.type = 'search';
      sIn.autocomplete = 'off';
      sIn.spellcheck = false;
      sIn.placeholder = L('ابحث في القائمة…', 'Filter this list…');
      sIn.setAttribute('aria-label', sIn.placeholder);
      sIn.value = ST.q;
      stopKeys(sIn);
      search.appendChild(sIn);
      bar.appendChild(search);
      if (ST.tab !== 'libs') {
        var addT = el('button', 'pc-btn-ghost pc-add-toggle' + (ST.addOpen ? ' is-on' : ''));
        addT.type = 'button';
        addT.setAttribute('aria-expanded', ST.addOpen ? 'true' : 'false');
        addT.innerHTML = svg('plus') + '<span></span>';
        addT.querySelector('span').textContent = ST.tab === 'sheikhs' ? L('إضافة قناة', 'Add channel') : ST.tab === 'radios' ? L('إضافة إذاعة', 'Add radio') : L('إضافة بث', 'Add stream');
        addT.addEventListener('click', function () {
          ST.addOpen = !ST.addOpen;
          renderStudio(true);
          if (ST.addOpen) { var f = studioCard.querySelector('.pc-addform .pc-input'); if (f) f.focus(); }
        });
        bar.appendChild(addT);
      }
      studioCard.appendChild(bar);

      if (ST.tab !== 'libs' && ST.addOpen) studioCard.appendChild(addForm());
      if (ST.tab === 'libs') {
        var note = el('p', 'pc-note');
        note.innerHTML = svg('info') + '<span></span>';
        note.querySelector('span').textContent = L('المكتبات المخفية تختفي من غرفة المشايخ فوراً، والمثبّتة بالنجمة تظهر أولاً. تصل المكتبات والحلقات الجديدة تلقائياً مع التحديثات.',
          'Hidden libraries leave the Scholars room instantly; starred ones come first. New libraries and episodes arrive automatically with updates.');
        studioCard.appendChild(note);
      }

      var list = el('div', 'pc-list');
      list.setAttribute('role', 'list');
      if (!rows.length) {
        var waiting = ST.tab === 'libs' && lib() && typeof lib().ready === 'function';
        list.appendChild(emptyRow(waiting ? L('جارٍ تحميل المكتبات…', 'Loading libraries…') : L('لا توجد عناصر بعد', 'Nothing here yet')));
        if (waiting) lib().ready().then(function (r) { if (r && r.scholars && ST.tab === 'libs') renderStudio(); }, function () {});
      }
      rows.forEach(function (r) { list.appendChild(rowEl(r)); });
      var none = emptyRow(L('لا توجد نتائج مطابقة', 'No matching items'));
      none.classList.add('pc-nores');
      none.hidden = true;
      list.appendChild(none);
      studioCard.appendChild(list);
      applyFilter();
      if (scrollTop) list.scrollTop = scrollTop;

      sIn.addEventListener('input', function () { ST.q = sIn.value; applyFilter(); });
    }
    function emptyRow(text) {
      var e = el('div', 'pc-item pc-empty');
      e.appendChild(el('div', 'pc-item-meta')).appendChild(el('b', '', text));
      return e;
    }
    function applyFilter() {
      var list = studioCard.querySelector('.pc-list');
      if (!list) return;
      var q = fold(ST.q).trim(), any = false, items = list.querySelectorAll('.pc-item[data-q]');
      for (var i = 0; i < items.length; i++) {
        var ok = !q || items[i].getAttribute('data-q').indexOf(q) >= 0;
        items[i].hidden = !ok;
        if (ok) any = true;
      }
      var nr = list.querySelector('.pc-nores');
      if (nr) nr.hidden = any || !items.length;
    }
    function updateCounts() {
      var items = studioCard.querySelectorAll('.pc-item[data-q]'), off = 0;
      for (var i = 0; i < items.length; i++) if (items[i].classList.contains('is-hidden')) off++;
      var on = studioCard.querySelector('.pc-count-n[data-k="on"]'), of = studioCard.querySelector('.pc-count-n[data-k="off"]');
      if (on) on.textContent = String(items.length - off);
      if (of) of.textContent = String(off);
    }
    function thumbEl(r) {
      var t = el('span', 'pc-thumb' + (r.round ? ' is-round' : '') + (r.emblem ? ' is-emblem' : ''));
      t.setAttribute('aria-hidden', 'true');
      var fallback = function () {
        t.classList.add('is-fallback');
        t.classList.remove('is-emblem');
        t.innerHTML = r.initials ? '' : svg(r.kind === 'lib' ? 'library' : tabIcon(ST.tab));
        if (r.initials) t.textContent = r.initials;
      };
      if (r.img) {
        var img = document.createElement('img');
        img.alt = '';
        img.decoding = 'async';
        img.loading = 'lazy';
        img.width = 72;
        img.height = 72;
        img.addEventListener('error', fallback, { once: true });
        img.src = r.img;
        t.appendChild(img);
      } else fallback();
      return t;
    }
    function switchEl(r) {
      var sw = el('button', 'pc-switch' + (r.hidden ? '' : ' is-on'));
      sw.type = 'button';
      sw.setAttribute('role', 'switch');
      sw.setAttribute('aria-checked', r.hidden ? 'false' : 'true');
      sw.setAttribute('aria-label', (r.hidden ? L('إظهار ', 'Show ') : L('إخفاء ', 'Hide ')) + r.name);
      sw.title = r.hidden ? L('مخفي — اضغط للإظهار', 'Hidden — click to show') : L('ظاهر — اضغط للإخفاء', 'Shown — click to hide');
      sw.innerHTML = '<span class="pc-switch-knob"></span>';
      return sw;
    }
    function setRowHidden(row, sw, hidden, name) {
      row.classList.toggle('is-hidden', hidden);
      sw.classList.toggle('is-on', !hidden);
      sw.setAttribute('aria-checked', hidden ? 'false' : 'true');
      sw.setAttribute('aria-label', (hidden ? L('إظهار ', 'Show ') : L('إخفاء ', 'Hide ')) + name);
      sw.title = hidden ? L('مخفي — اضغط للإظهار', 'Hidden — click to show') : L('ظاهر — اضغط للإخفاء', 'Shown — click to hide');
      var badge = row.querySelector('.pcs-badge-hidden');
      if (badge) badge.hidden = !hidden;
      row.classList.add('is-flash');
      setTimeout(function () { row.classList.remove('is-flash'); }, 650);
      updateCounts();
    }
    function rowEl(r) {
      var row = el('div', 'pc-item' + (r.hidden ? ' is-hidden' : '') + (r.kind === 'custom' ? ' is-custom' : ''));
      row.setAttribute('role', 'listitem');
      row.setAttribute('data-q', fold(r.name + ' ' + r.sub));
      row.appendChild(thumbEl(r));

      var meta = el('div', 'pc-item-meta');
      var title = el('div', 'pc-item-title');
      var b = el('b', '', r.name);
      b.dir = 'auto';
      title.appendChild(b);
      if (r.live) title.appendChild(el('span', 'pcs-badge is-radio', i18nText('sl.liveRadio', L('إذاعة مباشرة', 'Live Radio'))));
      if (r.kind === 'custom') title.appendChild(el('span', 'pcs-badge is-custom', L('مخصّص', 'Custom')));
      var hb = el('span', 'pcs-badge pcs-badge-hidden', L('مخفي', 'Hidden'));
      hb.hidden = !r.hidden;
      title.appendChild(hb);
      meta.appendChild(title);
      if (r.sub) { var sm = el('small', '', r.sub); sm.dir = 'auto'; meta.appendChild(sm); }
      row.appendChild(meta);

      var act = el('div', 'pc-item-actions');
      if (r.kind === 'lib') {
        var pin = el('button', 'pc-icon-btn pc-pin' + (r.pinned ? ' is-on' : ''));
        pin.type = 'button';
        pin.innerHTML = svg('star');
        pin.setAttribute('aria-pressed', r.pinned ? 'true' : 'false');
        pin.title = r.pinned ? L('إلغاء التثبيت', 'Unpin') : L('تثبيت في المقدمة', 'Pin to the front');
        pin.setAttribute('aria-label', pin.title + ' — ' + r.name);
        pin.addEventListener('click', function () {
          var S = lib();
          if (!S) return;
          var on = !pin.classList.contains('is-on');
          S.setPinned(r.id, on);
          toastMsg(i18nText(on ? 'sl.tstPinned' : 'sl.tstUnpinned', on ? L('ثُبّتت مكتبة {n} في المقدمة', '{n} library pinned to the front') : L('أُلغي تثبيت مكتبة {n}', '{n} library unpinned')).split('{n}').join(r.name));
          renderStudio(true);
        });
        act.appendChild(pin);
      }
      if (r.kind === 'custom') {
        var del = el('button', 'pc-icon-btn pc-del');
        del.type = 'button';
        del.innerHTML = svg('trash');
        del.title = L('حذف', 'Remove');
        del.setAttribute('aria-label', del.title + ' — ' + r.name);
        del.addEventListener('click', function () {
          var next = loadPcCustom();
          next[r.customKey] = (next[r.customKey] || []).filter(function (x) { return x.id !== r.id; });
          savePcCustom(next);
          toastMsg(L('حُذف: ', 'Removed: ') + r.name);
          renderStudio(true);
        });
        act.appendChild(del);
      } else {
        var sw = switchEl(r);
        sw.addEventListener('click', function () {
          var hide = sw.classList.contains('is-on');
          if (r.kind === 'lib') {
            var S = lib();
            if (!S || !S.setHidden(r.id, hide)) return;
            if (hide) { var p = row.querySelector('.pc-pin'); if (p) { p.classList.remove('is-on'); p.setAttribute('aria-pressed', 'false'); } }
            toastMsg(i18nText(hide ? 'sl.tstHidden' : 'sl.tstShown', hide ? L('أُخفيت مكتبة {n}', '{n} library is now hidden') : L('ظهرت مكتبة {n}', '{n} library is now shown')).split('{n}').join(r.name));
          } else {
            var next = loadPcCustom();
            var set = (next[r.hiddenKey] || []).filter(function (x) { return x !== r.id; });
            if (hide) set.push(r.id);
            next[r.hiddenKey] = set;
            savePcCustom(next);
            toastMsg((hide ? L('أُخفي: ', 'Hidden: ') : L('ظهر من جديد: ', 'Shown again: ')) + r.name);
          }
          setRowHidden(row, sw, hide, r.name);
        });
        act.appendChild(sw);
      }
      row.appendChild(act);
      return row;
    }
    function addForm() {
      var form = el('form', 'pc-form pc-addform');
      var nameIn = el('input', 'pc-input');
      nameIn.placeholder = ST.tab === 'sheikhs' ? L('اسم الشيخ أو القناة…', 'Scholar or channel name…')
        : ST.tab === 'radios' ? L('اسم الإذاعة…', 'Radio name…') : L('اسم القناة…', 'Channel name…');
      nameIn.setAttribute('aria-label', nameIn.placeholder);
      var urlIn = el('input', 'pc-input');
      urlIn.dir = 'ltr';
      urlIn.placeholder = ST.tab === 'sheikhs' ? L('رابط قناة يوتيوب أو @handle…', 'YouTube URL or @handle…')
        : ST.tab === 'radios' ? L('رابط البث الصوتي (https://…)', 'Audio stream URL (https://…)') : L('رابط البث المباشر (YouTube / Web)…', 'Live stream URL (https://…)');
      urlIn.setAttribute('aria-label', urlIn.placeholder);
      var addBtn = el('button', 'pc-btn');
      addBtn.type = 'submit';
      addBtn.innerHTML = svg('plus') + '<span></span>';
      addBtn.querySelector('span').textContent = L('إضافة', 'Add');
      stopKeys(nameIn);
      stopKeys(urlIn);
      form.appendChild(nameIn);
      form.appendChild(urlIn);
      form.appendChild(addBtn);
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var nm = (nameIn.value || '').trim();
        var u = (urlIn.value || '').trim();
        if (!nm || !u) { (nm ? urlIn : nameIn).focus(); return; }
        var next = loadPcCustom();
        var uid = 'pc-' + Date.now();
        if (ST.tab === 'sheikhs') {
          var webU = normalizeYouTubeUrl(u);
          next.customSheikhs.push({
            id: uid, name: nm, title: L('قناة مضافة محلياً', 'Custom added channel'), specialty: L('مخصّص', 'Custom'),
            accentColor: '#D4AF37', initials: nm.slice(0, 2), channelId: uid,
            featuredVideos: [{ id: webU, title: L('افتح قناة ', 'Open channel: ') + nm, duration: 'YouTube' }]
          });
        } else if (ST.tab === 'radios') {
          if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
          next.customRadios.push({
            id: uid, name: nm, subtitle: L('إذاعة مضافة محلياً', 'Custom radio stream'),
            url: u, urls: [u], category: L('مخصّص', 'Custom'), art: 'assets/img/cards/art-library.webp'
          });
        } else {
          if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
          next.customChannels.push({
            id: uid, name: nm, subtitle: L('بث مضاف محلياً', 'Custom live stream'),
            webUrl: u, art: 'assets/img/cards/art-makkah.webp', badge: 'Web'
          });
        }
        savePcCustom(next);
        toastMsg(L('تمت الإضافة: ', 'Added: ') + nm);
        ST.addOpen = false;
        renderStudio();
      });
      return form;
    }
    window.addEventListener('itv:scholars-prefs', function () { if (ST.tab === 'libs') renderStudio(true); });

    /* ---------- LG TV card ---------- */
    function androidRemote() {
      var tr = window.TvRemote, ab = window.AndroidBridge, ia = window.IslamicAndroid;
      if (ia && typeof ia.openTvMode === 'function') return { tr: tr || null, ab: ab || null, ia: ia };
      if (tr && typeof tr === 'object') return { tr: tr, ab: ab || null, ia: null };
      if (ab && typeof ab.isNative === 'function') return { tr: null, ab: ab, ia: null };
      return null;
    }
    function callFirst(obj, names, args) {
      if (!obj) return false;
      for (var i = 0; i < names.length; i++) {
        if (typeof obj[names[i]] === 'function') {
          try { obj[names[i]].apply(obj, args || []); return true; } catch (_) {}
        }
      }
      return false;
    }
    function actionBtn(cls, icon, label) {
      var b = el('button', cls);
      b.type = 'button';
      b.innerHTML = svg(icon) + '<span></span>';
      b.querySelector('span').textContent = label;
      return b;
    }
    function mergeDiscovered(foundList) {
      if (!Array.isArray(foundList) || !foundList.length) return 0;
      var byIp = {}, order = [];
      loadSavedTvs().forEach(function (t) { if (!byIp[t.ip]) order.push(t.ip); byIp[t.ip] = t; });
      foundList.forEach(function (tv) {
        if (!tv || !tv.ip) return;
        var prev = byIp[tv.ip];
        if (!prev) order.unshift(tv.ip);
        byIp[tv.ip] = { name: tv.name || (prev && prev.name) || ('LG TV (' + tv.ip + ')'), ip: tv.ip, mac: tv.mac || (prev && prev.mac) || '' };
        ST.found[tv.ip] = 1;
      });
      saveSavedTvs(order.map(function (k) { return byIp[k]; }).slice(0, 12));
      return foundList.length;
    }
    function runAutoDiscover(silent) {
      if (!hasTauri || ST.scanning) return;
      ST.scanning = true;
      ST.scanMsg = L('جارٍ البحث في الشبكة المنزلية…', 'Scanning your home network…');
      renderTv();
      discoverNativeTvs().then(function (list) {
        ST.scanning = false;
        var n = mergeDiscovered(list || []);
        ST.scanMsg = n ? L('تم العثور على تلفاز في الشبكة ✓', 'Found TVs on your network ✓')
          : (silent ? '' : L('لم يُعثر على تلفاز يعمل الآن — شغّله أو أدخل عنوانه يدوياً', 'No active TV found — wake it or enter its address below'));
        renderTv();
      }, function () { ST.scanning = false; ST.scanMsg = ''; renderTv(); });
    }
    function wakeSaved(tv) {
      if (!cleanMac(tv.mac)) {
        toastMsg(L('أضف عنوان MAC للتلفاز في الحقل أدناه أولاً لتفعيل الإيقاظ', 'Add the TV MAC address in the form below to enable Wake'));
        var m = tvCard.querySelector('.pc-mac');
        if (m) m.focus();
        return;
      }
      wakeTv(tv.ip);
    }
    function renderTv() {
      var tvs = loadSavedTvs();
      var android = !hasTauri ? androidRemote() : null;
      // Keep the live form attached during discovery, including its caret and IME state.
      var draft = tvCard.querySelector('.pc-tvform');
      if (draft && draft.lang !== document.documentElement.lang) draft = null;
      Array.from(tvCard.children).forEach(function (child) {
        if (child !== draft) child.remove();
      });
      var head = el('div', 'pc-hub-head');
      head.appendChild(el('h3', '', L('ربط تلفاز LG والتحكم عن بُعد', 'Connect to LG TV · Remote & Studio')));
      head.appendChild(el('p', '', hasTauri
        ? L('ابحث عن تلفازك في الشبكة المنزلية بضغطة، ثم افتح الريموت والاستوديو أو أيقظ التلفاز.', 'Find your TV on the home network in one click, then open its Remote & Studio or wake it up.')
        : android
          ? L('تطبيق الهاتف يتصل بالتلفاز مباشرة: افتح الريموت أو امسح رمز QR الظاهر على الشاشة.', 'The phone app connects straight to your TV: open the Remote or scan the QR code shown on screen.')
          : L('اختياري: افتح ريموت تلفاز LG واستوديو المحتوى من هذا الجهاز.', 'Optional: open your LG TV Remote & Content Studio from this device.')));
      tvCard.insertBefore(head, draft);

      if (hasTauri) {
        var scanBox = el('div', 'pc-tv-primary');
        var scan = actionBtn('pc-btn pc-btn-lg pc-scan', 'wifi', i18nText('discoverTvsAuto', L('اكتشاف تلقائي على الشبكة', 'Auto-Discover TVs')));
        scan.id = 'pc-scan-tv-btn';
        if (ST.scanning) { scan.disabled = true; scan.classList.add('is-busy'); }
        scan.addEventListener('click', function () { runAutoDiscover(false); });
        scanBox.appendChild(scan);
        if (ST.scanMsg) scanBox.appendChild(el('small', 'pc-tv-status', ST.scanMsg));
        tvCard.insertBefore(scanBox, draft);
      } else if (android) {
        var row2 = el('div', 'pc-tv-primary is-pair');
        var openR = actionBtn('pc-btn pc-btn-lg', 'remote', L('فتح الريموت والاستوديو', 'Open TV Remote'));
        openR.addEventListener('click', function () {
          if (!callFirst(android.ia, ['openTvMode']) && !callFirst(android.tr, ['openRemote', 'open', 'show']) && !callFirst(android.ab, ['rescanLan'])) {
            toastMsg(L('تعذّر فتح الريموت الآن', "Couldn't open the remote right now"));
          }
        });
        var qrB = actionBtn('pc-btn-ghost pc-btn-lg', 'qr', L('مسح QR', 'Scan QR'));
        qrB.addEventListener('click', function () {
          if (!callFirst(android.tr, ['scanQr', 'scanQR']) && !callFirst(android.ab, ['scanQr']) && !callFirst(android.ia, ['openTvMode'])) {
            toastMsg(L('مسح QR غير متاح على هذا الجهاز', 'QR scanning is not available here'));
          }
        });
        row2.appendChild(openR);
        row2.appendChild(qrB);
        tvCard.insertBefore(row2, draft);
      } else {
        var note = el('p', 'pc-note');
        note.innerHTML = svg('info') + '<span></span>';
        note.querySelector('span').textContent = L('المتصفحات تمنع البحث التلقائي في الشبكة المحلية من صفحات HTTPS؛ أدخل عنوان التلفاز يدوياً، أو استخدم تطبيق سطح المكتب أو أندرويد للاكتشاف التلقائي والريموت المدمج.',
          'Browsers block automatic local-network scanning from HTTPS pages: enter your TV address below, or use the Desktop or Android app for auto-discovery and a built-in remote.');
        tvCard.insertBefore(note, draft);
        var get = el('a', 'pc-pill-link');
        get.href = './get.html';
        get.target = '_blank';
        get.rel = 'noopener';
        get.innerHTML = svg('download') + '<span></span>';
        get.querySelector('span').textContent = L('تطبيق سطح المكتب أو أندرويد', 'Get the Desktop or Android app');
        tvCard.insertBefore(get, draft);
      }

      // Saved & discovered TVs
      if (tvs.length) {
        var list = el('div', 'pc-list pc-tv-list');
        tvs.forEach(function (tv) {
          var row = el('div', 'pc-item pc-tv-item');
          var th = el('span', 'pc-thumb is-tv');
          th.innerHTML = svg('tv');
          row.appendChild(th);
          var meta = el('div', 'pc-item-meta');
          var title = el('div', 'pc-item-title');
          var b = el('b', '', tv.name || ('LG TV (' + tv.ip + ')'));
          b.dir = 'auto';
          title.appendChild(b);
          if (ST.found[tv.ip]) title.appendChild(el('span', 'pcs-badge is-found', L('في الشبكة الآن', 'On your network')));
          meta.appendChild(title);
          var sm = el('small', '', tv.ip + (tv.mac ? '  ·  ' + tv.mac : ''));
          sm.dir = 'ltr';
          meta.appendChild(sm);
          row.appendChild(meta);
          var act = el('div', 'pc-item-actions');
          var openB = actionBtn('pc-btn pc-btn-sm', 'remote', L('فتح الريموت والاستوديو', 'Open Remote & Studio'));
          openB.addEventListener('click', function () {
            if (!launchTvStudio(tv.ip, tv.name, tv.mac)) toastMsg(L('عنوان IP غير صالح', 'Invalid IP address'));
          });
          act.appendChild(openB);
          if (hasTauri) {
            var wake = actionBtn('pc-btn-ghost pc-btn-sm', 'power', i18nText('wakeTv', L('إيقاظ التلفاز', 'Wake TV')));
            wake.title = L('إيقاظ التلفاز (Wake-on-LAN)', 'Wake TV (Wake-on-LAN)');
            wake.addEventListener('click', function () { wakeSaved(tv); });
            act.appendChild(wake);
          }
          var del = el('button', 'pc-icon-btn pc-del');
          del.type = 'button';
          del.innerHTML = svg('trash');
          del.title = L('حذف', 'Remove');
          del.setAttribute('aria-label', del.title + ' — ' + (tv.name || tv.ip));
          del.addEventListener('click', function () {
            saveSavedTvs(loadSavedTvs().filter(function (x) { return x.ip !== tv.ip; }));
            delete ST.found[tv.ip];
            renderTv();
            refreshHomeTvPill();
          });
          act.appendChild(del);
          row.appendChild(act);
          list.appendChild(row);
        });
        tvCard.insertBefore(list, draft);
      }

      // Manual address (name + IP, and MAC for Wake-on-LAN in the desktop app)
      var form = el('form', 'pc-form pc-tvform' + (hasTauri ? ' has-mac' : ''));
      var lab = el('span', 'pc-form-label', tvs.length ? L('إضافة تلفاز آخر يدوياً', 'Add another TV manually') : L('أدخل عنوان التلفاز يدوياً', 'Enter your TV address'));
      if (draft) {
        draft.querySelector('.pc-form-label').textContent = lab.textContent;
        return;
      }
      form.lang = document.documentElement.lang;
      form.appendChild(lab);
      var nmIn = el('input', 'pc-input');
      nmIn.placeholder = L('اسم التلفاز (مثلاً: الصالة)', 'TV name (e.g. Living Room)');
      nmIn.setAttribute('aria-label', nmIn.placeholder);
      var ipIn = el('input', 'pc-input');
      ipIn.dir = 'ltr';
      ipIn.inputMode = 'decimal';
      ipIn.placeholder = '192.168.1.x';
      ipIn.setAttribute('aria-label', L('عنوان IP للتلفاز', 'TV IP address'));
      stopKeys(nmIn);
      stopKeys(ipIn);
      form.appendChild(nmIn);
      form.appendChild(ipIn);
      var macIn = null;
      if (hasTauri) {
        macIn = el('input', 'pc-input pc-mac');
        macIn.dir = 'ltr';
        macIn.placeholder = 'MAC (AA:BB:CC:DD:EE:FF)';
        macIn.setAttribute('aria-label', i18nText('tvMacLabel', L('عنوان MAC للتلفاز (اختياري، للإيقاظ)', 'TV MAC address (optional, for Wake TV)')));
        stopKeys(macIn);
        form.appendChild(macIn);
      }
      var go = actionBtn('pc-btn', 'check', L('حفظ وفتح', 'Save & Open'));
      go.type = 'submit';
      form.appendChild(go);
      var err = el('small', 'pc-form-err');
      form.appendChild(err);
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var ip = cleanTvIp(ipIn.value);
        if (!ip) { err.textContent = i18nText('tvInvalidIp', L('أدخل عنوان IPv4 محلياً صحيحاً', 'Enter a valid local IPv4 address')); ipIn.focus(); return; }
        err.textContent = '';
        var nm = (nmIn.value || '').trim() || ('LG TV (' + ip + ')');
        launchTvStudio(ip, nm, macIn ? macIn.value : '');
        form.reset();
        toastMsg(L('حُفظ التلفاز: ', 'TV saved: ') + nm);
        renderTv();
      });
      tvCard.appendChild(form);
    }

    function renderPcHub() {
      renderStudio(true);
      renderTv();
      // The delayed boot render can replace the last focused control in an empty Channels room.
      var app = window.__ISLAMIC_APP__;
      if (app && app.v54 && app.v54.activeRoom() === 'channels') app.v53.focusIfLost();
    }
    if (hasTauri && !window.__ISLAMIC_AUTO_SCANNED__) {
      window.__ISLAMIC_AUTO_SCANNED__ = true;
      setTimeout(function () { runAutoDiscover(true); }, 800);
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
    // Another tab (or the phone Studio through the companion) changed the custom lists or saved TVs.
    window.addEventListener('storage', function (e) {
      if (!e || e.key === PC_CUSTOM_KEY) renderStudio(true);
      if (!e || e.key === PC_TVS_KEY) renderTv();
    });
  }

  /* ═══════════════ 7. TV REMOTE & STUDIO PICKER (desktop app + browser extension, v5.4) */
  // Desktop (Tauri): invoke('discover_tvs') → [{ ip, name, version }], then invoke('open_tv_studio', { ip, title }).
  // Extension / web: zero permissions — the preferred TV IP is kept in localStorage and
  // http://<TV_IP>:8085/customize opens in a normal browser tab.
  var TV_IP_KEY = 'itv.tvStudio.ip';
  var isExtension = /^(chrome|moz|edge|safari-web)-extension:$/i.test(location.protocol || '');
  var tvPicker = { el: null, found: [], scanning: false, status: '' };

  function discoverNativeTvs() {
    return invokeTauri('discover_tvs').then(function (list) {
      return Array.isArray(list) ? list : invokeTauri('discover_lan_tvs');
    }).then(function (list) {
      return Array.isArray(list) ? list.filter(function (t) { return t && t.ip; }) : [];
    });
  }
  function cleanTvIp(v) {
    var s = String(v || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '');
    var m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/);
    if (!m) return '';
    for (var i = 1; i <= 4; i++) if (+m[i] > 255) return '';
    if (m[5] && (+m[5] < 1 || +m[5] > 65535)) return '';
    return s;
  }
  function preferredTvIp() {
    try { return localStorage.getItem(TV_IP_KEY) || ''; } catch (_) { return ''; }
  }
  function cleanMac(v) {
    var s = String(v || '').trim().toUpperCase().replace(/-/g, ':');
    if (/^[0-9A-F]{12}$/.test(s)) s = s.match(/.{2}/g).join(':');
    return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(s) ? s : '';
  }
  function savedTv(ip) { return loadSavedTvs().filter(function (x) { return x.ip === ip; })[0] || null; }
  function rememberTv(ip, name, mac) {
    try { localStorage.setItem(TV_IP_KEY, ip); } catch (_) {}
    var prev = savedTv(ip);
    var list = loadSavedTvs().filter(function (x) { return x.ip !== ip; });
    list.unshift({ name: name || (prev && prev.name) || ('LG TV (' + ip + ')'), ip: ip, mac: cleanMac(mac) || (prev && prev.mac) || '' });
    saveSavedTvs(list.slice(0, 12));
    refreshHomeTvPill();
  }
  /** Wake-on-LAN through the desktop app (Tauri `wake_tv`); browsers have no way to send it. */
  function wakeTv(ip) {
    var tv = savedTv(ip) || tvPicker.found.filter(function (t) { return t.ip === ip; })[0];
    var mac = tv && cleanMac(tv.mac);
    if (!hasTauri || !mac) return;
    var host = String(ip || '').split(':')[0];
    var parts = host.split('.');
    var args = { mac: mac };
    if (parts.length === 4) args.broadcastIp = parts[0] + '.' + parts[1] + '.' + parts[2] + '.255';
    invokeTauri('wake_tv', args).then(function (res) {
      var v53 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53;
      var msg = typeof res === 'string' ? i18nText('wakeSent', 'Wake signal sent to the TV') : i18nText('wakeFail', "Couldn't send the wake signal");
      if (v53 && typeof v53.toast === 'function') v53.toast(msg);
    });
  }

  /*
   * Quiet Home TV Control (browser extension New Tab & web): no pill at all until a TV address has been saved once
   * (Settings → Open TV Studio, or the Channels hub). Then a single pill opens http://<ip>:8085/customize in its own
   * tab (noopener), never inside the New Tab. The desktop app keeps its own #dt-tv-btn; wallpaper and TVs show none.
   */
  function homeTvIp() {
    var ip = cleanTvIp(preferredTvIp());
    if (ip) return ip;
    var first = loadSavedTvs()[0];
    return first ? cleanTvIp(first.ip) : '';
  }
  function refreshHomeTvPill() {
    if (isDesktop || hasTauri || isWallpaper || isTvScreen()) return;
    var pills = document.querySelector('#room-home .tb-pills');
    if (!pills) return;
    var ip = homeTvIp();
    var pill = document.getElementById('home-tv-pill');
    if (!ip) { if (pill && pill.parentNode) pill.parentNode.removeChild(pill); return; }
    var label = i18nText('homeTvControl', 'Home TV Control');
    if (!pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.id = 'home-tv-pill';
      pill.className = 'pill-btn dt-pill home-tv-pill';
      pill.setAttribute('data-focusable', '');
      pill.setAttribute('data-zone', 'header');
      pill.setAttribute('data-action', 'openHomeTv');
      pill.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="18" height="12" rx="2"></rect><path d="M8.5 3 12 6.5 15.5 3M8 21.5h8"></path></svg><span class="tip"></span>';
      pills.insertBefore(pill, pills.firstChild);
      var v53 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53;
      if (v53 && typeof v53.invalidateFocus === 'function') v53.invalidateFocus();
    }
    pill.querySelector('.tip').textContent = label;
    pill.setAttribute('aria-label', label);
    pill.title = label;
  }
  function openHomeTv() {
    var ip = homeTvIp();
    if (!ip) return;
    var host = ip.indexOf(':') >= 0 ? ip : (ip + ':8085');
    try { window.open('http://' + host + '/customize', '_blank', 'noopener'); } catch (_) {}
  }
  function launchTvStudio(ip, name, mac) {
    var clean = cleanTvIp(ip);
    if (!clean) return false;
    rememberTv(clean, name, mac);
    var host = clean.indexOf(':') >= 0 ? clean : (clean + ':8085');
    var url = 'http://' + host + '/customize';
    var viaTab = function () { try { window.open(url, '_blank', 'noopener'); } catch (_) {} };
    if (hasTauri && clean.indexOf(':') < 0) {
      invokeTauri('open_tv_studio', { ip: clean, title: name || ('LG TV (' + clean + ')') }).then(function (res) {
        if (res !== true) viaTab();
      });
    } else {
      viaTab();
    }
    return true;
  }

  function ensureTvPicker() {
    if (tvPicker.el && document.body.contains(tvPicker.el)) return tvPicker.el;
    var anchor = document.getElementById('settings-modal');
    var parent = anchor ? anchor.parentNode : document.getElementById('stage');
    if (!parent) return null;
    var m = document.createElement('div');
    m.id = 'tv-picker-modal';
    m.className = 'modal';
    m.setAttribute('aria-hidden', 'true');
    m.innerHTML =
      '<div class="modal-scrim"></div>' +
      '<div class="modal-card tvp-card" role="dialog" aria-modal="true" aria-labelledby="tvp-title">' +
        '<header class="modal-head"><div><h2 id="tvp-title"></h2><p id="tvp-sub"></p></div>' +
          '<button type="button" class="m-icon-btn" data-focusable data-zone="mhead" data-action="closeModal" id="tvp-close" aria-label="إغلاق" data-i18n-aria="close">' +
          '<i data-icon="close"></i></button></header>' +
        '<div class="modal-body" data-scroll><div id="tvp-body"></div></div>' +
      '</div>';
    parent.appendChild(m);
    tvPicker.el = m;
    return m;
  }
  function tvpButton(cls, action, arg, label, sub) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.setAttribute('data-focusable', '');
    b.setAttribute('data-zone', 'tvp');
    b.setAttribute('data-action', action);
    if (arg != null) b.setAttribute('data-arg', arg);
    var t = document.createElement('b');
    t.textContent = label;
    b.appendChild(t);
    if (sub) {
      var s = document.createElement('small');
      s.textContent = sub;
      s.dir = 'ltr';
      b.appendChild(s);
    }
    return b;
  }
  function renderTvPicker() {
    var m = ensureTvPicker();
    if (!m) return;
    var title = document.getElementById('tvp-title');
    var sub = document.getElementById('tvp-sub');
    var close = document.getElementById('tvp-close');
    title.textContent = hasTauri ? i18nText('tvRemoteBtn', 'TV Remote & Studio') : i18nText('openTvStudio', 'Open TV Studio');
    sub.textContent = i18nText('tvStudioHint', 'Open your LG TV remote and studio from this device');
    close.setAttribute('aria-label', i18nText('tvClose', 'Close'));
    var body = document.getElementById('tvp-body');
    body.innerHTML = '';

    if (hasTauri) {
      var scanRow = document.createElement('div');
      scanRow.className = 'tvp-scan';
      var scan = tvpButton('set-btn tvp-scan-btn', 'tvpScan', null, i18nText('discoverTvs', 'Discover TVs'));
      if (tvPicker.scanning) scan.disabled = true;
      scanRow.appendChild(scan);
      var st = document.createElement('small');
      st.className = 'tvp-status';
      st.textContent = tvPicker.status;
      scanRow.appendChild(st);
      body.appendChild(scanRow);
    }

    var seen = {};
    var rows = [];
    tvPicker.found.forEach(function (tv) { if (!seen[tv.ip]) { seen[tv.ip] = 1; rows.push(tv); } });
    loadSavedTvs().forEach(function (tv) { if (!seen[tv.ip]) { seen[tv.ip] = 1; rows.push(tv); } });
    var pref = preferredTvIp();
    if (rows.length) {
      var list = document.createElement('div');
      list.className = 'tvp-list';
      rows.forEach(function (tv) {
        var label = (tv.name || ('LG TV (' + tv.ip + ')')) + (tv.ip === pref ? '  ★' : '');
        var meta = tv.ip + (tv.version ? '  ·  v' + tv.version : '');
        var mac = cleanMac(tv.mac || ((savedTv(tv.ip) || {}).mac));
        if (!(hasTauri && mac)) { list.appendChild(tvpButton('tvp-tv', 'tvpOpen', tv.ip, label, meta)); return; }
        var row = document.createElement('div');
        row.className = 'tvp-row';
        row.appendChild(tvpButton('tvp-tv', 'tvpOpen', tv.ip, label, meta));
        row.appendChild(tvpButton('set-btn tvp-wake', 'tvpWake', tv.ip, i18nText('wakeTv', 'Wake TV')));
        list.appendChild(row);
      });
      body.appendChild(list);
    }
    // (v6.1) an empty list shows one input label below, not the same instruction twice

    var form = document.createElement('form');
    form.className = 'tvp-manual' + (hasTauri ? ' has-mac' : '');
    var lab = document.createElement('label');
    lab.className = 'tvp-label';
    lab.setAttribute('for', 'tvp-ip');
    lab.textContent = (rows.length || hasTauri)
      ? i18nText('tvManualLabel', 'Or enter the address manually')
      : i18nText('tvManualOnly', document.documentElement.lang === 'ar' ? 'أدخل عنوان التلفاز يدوياً' : 'Enter the TV address manually');
    var input = document.createElement('input');
    input.id = 'tvp-ip';
    input.className = 'pc-input tvp-input';
    input.dir = 'ltr';
    input.inputMode = 'decimal';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = i18nText('tvIpPh', 'TV IP address (192.168.1.x)');
    input.value = pref;
    input.setAttribute('data-focusable', '');
    input.setAttribute('data-zone', 'tvp');
    input.setAttribute('data-action', 'tvpFocusInput');
    var go = tvpButton('set-btn is-on tvp-go', 'tvpManual', null, i18nText('tvOpen', 'Open'));
    form.appendChild(lab);
    form.appendChild(input);
    if (hasTauri) {
      // Optional MAC so the desktop app can wake a TV that is fully off (Wake-on-LAN).
      var macIn = document.createElement('input');
      macIn.id = 'tvp-mac';
      macIn.className = 'pc-input tvp-input tvp-mac';
      macIn.dir = 'ltr';
      macIn.autocomplete = 'off';
      macIn.spellcheck = false;
      macIn.placeholder = 'AA:BB:CC:DD:EE:FF';
      macIn.setAttribute('aria-label', i18nText('tvMacLabel', 'TV MAC address (optional, for Wake TV)'));
      macIn.title = i18nText('tvMacLabel', 'TV MAC address (optional, for Wake TV)');
      macIn.value = ((pref && savedTv(pref)) || {}).mac || '';
      macIn.setAttribute('data-focusable', '');
      macIn.setAttribute('data-zone', 'tvp');
      macIn.setAttribute('data-action', 'tvpFocusInput');
      macIn.addEventListener('keydown', function (ev) {
        var k = ev.keyCode;
        if (k === 13) { ev.preventDefault(); submitManual(); return; }
        if (k === 27 || k === 461 || k === 40 || k === 38) {
          ev.preventDefault();
          ev.stopPropagation();
          macIn.blur();
          var app2 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
          if (app2) app2.setFocus(k === 40 ? go : macIn);
        }
      });
      form.appendChild(macIn);
    }
    form.appendChild(go);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); submitManual(); });
    input.addEventListener('keydown', function (ev) {
      var k = ev.keyCode;
      if (k === 13) { ev.preventDefault(); submitManual(); return; }
      if (k === 27 || k === 461 || k === 40 || k === 38) {
        ev.preventDefault();
        ev.stopPropagation();
        input.blur();
        var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
        if (app) app.setFocus(k === 40 ? go : input);
      }
    });
    body.appendChild(form);
    var err = document.createElement('small');
    err.className = 'tvp-err';
    err.id = 'tvp-err';
    body.appendChild(err);

    var v53 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53;
    if (v53 && typeof v53.invalidateFocus === 'function') v53.invalidateFocus();
  }
  function submitManual() {
    var input = document.getElementById('tvp-ip');
    var err = document.getElementById('tvp-err');
    var ip = cleanTvIp(input ? input.value : '');
    if (!ip) {
      if (err) err.textContent = i18nText('tvInvalidIp', 'Enter a valid local IPv4 address');
      return;
    }
    if (err) err.textContent = '';
    var macEl = document.getElementById('tvp-mac');
    launchTvStudio(ip, '', macEl ? macEl.value : '');
    closeTvPicker();
  }
  function closeTvPicker() {
    var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
    if (app && tvPicker.el) app.closeModal(tvPicker.el);
  }
  function scanTvs() {
    if (!hasTauri || tvPicker.scanning) return;
    tvPicker.scanning = true;
    tvPicker.status = i18nText('tvScanning', 'Scanning your network…');
    renderTvPicker();
    discoverNativeTvs().then(function (list) {
      tvPicker.scanning = false;
      tvPicker.found = list;
      tvPicker.status = list.length
        ? i18nText('tvFound', 'Found {n} TV(s)').split('{n}').join(String(list.length))
        : i18nText('tvNoneFound', 'No TV found — enter its address manually');
      if (tvPicker.el && tvPicker.el.classList.contains('is-open')) {
        renderTvPicker();
        var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
        var first = tvPicker.el.querySelector('.tvp-tv') || document.getElementById('tvp-ip');
        if (app && first) app.setFocus(first);
      }
    });
  }
  function openTvPicker(autoScan) {
    var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
    var m = ensureTvPicker();
    if (!app || !m) return;
    renderTvPicker();
    app.openModal(m);
    if (autoScan && hasTauri && !tvPicker.found.length) scanTvs();
  }
  function initTvStudioAccess() {
    if (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()) return;
    var app = window.__ISLAMIC_APP__;
    var v53 = app && app.v53;
    if (!v53 || typeof v53.registerActions !== 'function') return;
    v53.registerActions({
      openTvStudio: function () { openTvPicker(hasTauri); },
      tvpScan: function () { scanTvs(); },
      tvpOpen: function (ip) {
        var tv = tvPicker.found.concat(loadSavedTvs()).filter(function (t) { return t.ip === ip; })[0];
        if (launchTvStudio(ip, tv && tv.name)) closeTvPicker();
      },
      tvpManual: function () { submitManual(); },
      tvpWake: function (ip) { wakeTv(ip); },
      openHomeTv: function () { openHomeTv(); },
      tvpFocusInput: function (_, el) { if (el && typeof el.focus === 'function') el.focus(); }
    });
    // Re-translate an open picker on language change.
    new MutationObserver(function () {
      if (tvPicker.el && tvPicker.el.classList.contains('is-open')) renderTvPicker();
      var tip = document.querySelector('#dt-tv-btn .tip');
      if (tip) tip.textContent = i18nText('tvRemoteBtn', 'TV Remote & Studio');
      refreshHomeTvPill();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
  window.__ISLAMIC_TV_STUDIO__ = { open: function () { openTvPicker(hasTauri); }, isExtension: isExtension };

  function bootDesktopModes() {
    initTvStudioAccess();
    refreshHomeTvPill();
    // A TV address saved in another tab (e.g. Settings in a second New Tab) shows the pill here too.
    window.addEventListener('storage', function (e) { if (!e || e.key === TV_IP_KEY || e.key === PC_TVS_KEY) refreshHomeTvPill(); });
    initPlatformsPill();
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
