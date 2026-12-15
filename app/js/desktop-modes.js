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

      // Auto-discover: native Rust LAN scan in the Desktop App only. Browsers (extension / web) never probe the
      // local network; they keep a manually saved TV address instead.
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
      if (hasTauri) tvCard.appendChild(scanRow);

      function mergeDiscovered(foundList) {
        if (!Array.isArray(foundList) || !foundList.length) return 0;
        var existing = loadSavedTvs();
        var byIp = {};
        existing.forEach(function (t) { byIp[t.ip] = t; });
        var added = 0;
        foundList.forEach(function (tv) {
          if (!tv || !tv.ip) return;
          if (!byIp[tv.ip]) added++;
          var prev = byIp[tv.ip];
          byIp[tv.ip] = { name: tv.name || ('LG TV (' + tv.ip + ')'), ip: tv.ip, mac: tv.mac || (prev && prev.mac) || '' };
        });
        saveSavedTvs(Object.keys(byIp).map(function (k) { return byIp[k]; }));
        return foundList.length;
      }

      function runAutoDiscover(silent) {
        if (!hasTauri) return;
        scanBtn.disabled = true;
        scanStatus.textContent = ar ? 'جارٍ البحث في الشبكة المحلية…' : 'Scanning home Wi-Fi…';
        discoverNativeTvs().then(function (list) {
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
        var clean = cleanTvIp(ip);
        if (clean) rememberTv(clean, nm);
        else {
          var list = loadSavedTvs().filter(function (x) { return x.ip !== ip; });
          list.unshift({ name: nm, ip: ip });
          saveSavedTvs(list);
        }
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
          '<button type="button" class="m-icon-btn" data-focusable data-zone="mhead" data-action="closeModal" id="tvp-close">' +
          '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"></path></svg></button></header>' +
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
    } else if (!hasTauri) {
      var none = document.createElement('p');
      none.className = 'tvp-status';
      none.textContent = i18nText('tvManualLabel', 'Enter the address manually');
      body.appendChild(none);
    }

    var form = document.createElement('form');
    form.className = 'tvp-manual' + (hasTauri ? ' has-mac' : '');
    var lab = document.createElement('label');
    lab.className = 'tvp-label';
    lab.setAttribute('for', 'tvp-ip');
    lab.textContent = i18nText('tvManualLabel', 'Or enter the address manually');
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
