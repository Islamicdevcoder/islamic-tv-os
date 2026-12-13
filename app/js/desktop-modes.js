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
      var isUrl = /^(https?:\/\/|[a-z0-9-]+(\.[a-z]{2,})(\/.*)?)$/i.test(q) && q.indexOf(' ') < 0;
      if (isUrl) {
        location.href = /^https?:\/\//i.test(q) ? q : ('https://' + q);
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

  function applyWallpaperSetting(key, val) {
    var api = window.__ISLAMIC_APP__;
    if (!api) return;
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

  function initWallpaper() {
    // Official Lively Wallpaper live customization callback
    window.livelyPropertyListener = function (name, val) {
      applyWallpaperSetting(name, val);
    };

    // Official Wallpaper Engine live customization callback
    window.wallpaperPropertyListener = {
      applyUserProperties: function (props) {
        if (!props) return;
        if (props.theme && props.theme.value !== undefined) applyWallpaperSetting('theme', props.theme.value);
        if (props.language && props.language.value !== undefined) applyWallpaperSetting('language', props.language.value);
        if (props.city && props.city.value) applyWallpaperSetting('city', props.city.value);
        if (props.nightdim && props.nightdim.value !== undefined) applyWallpaperSetting('nightDim', props.nightdim.value);
      }
    };

    // Refit parchment typography to take advantage of the expanded wallpaper canvas
    setTimeout(function () {
      window.dispatchEvent(new Event('resize'));
    }, 150);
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
            if (typeof res === 'boolean') autoEnabled = res;
            else autoEnabled = !autoEnabled;
            return autoEnabled;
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

  function bootDesktopModes() {
    if (isNewTab) initNewTab();
    if (isWallpaper) initWallpaper();
    if (isDesktop) initDesktop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootDesktopModes);
  } else {
    bootDesktopModes();
  }
})();
