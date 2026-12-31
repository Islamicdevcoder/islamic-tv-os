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
  var caps = window.TvBridge && typeof window.TvBridge.getPlatformCapabilities === 'function'
    ? window.TvBridge.getPlatformCapabilities() : (window.__ISLAMIC_TV_CAPABILITIES__ || {});
  var isAndroidPhone = !caps.isAndroidTv && !!(caps.isAndroidPhone || window.IslamicAndroid || location.hostname === 'appassets.androidplatform.net');
  var hasTauri = isAndroidPhone ? false : !!(window.__TAURI__ && window.__TAURI__.core && typeof window.__TAURI__.core.invoke === 'function');
  var isNewTab = !isAndroidPhone && (caps.isExtension || (qp && qp.get('newtab') === '1') || docMode === 'newtab');
  var isWallpaper = !isAndroidPhone && (caps.isWallpaper || (qp && qp.get('wallpaper') === '1') || docMode === 'wallpaper');
  var isDesktop = !isAndroidPhone && !isWallpaper && (caps.isDesktop || (qp && qp.get('desktop') === '1') || docMode === 'desktop' || hasTauri);

  // A computer's page (desktop-tabs.js: desktop app, extension, web); null on TVs and phones.
  var DT = window.DesktopTabs || null;

  if (isNewTab) document.body.classList.add('mode-newtab');
  if (isWallpaper) document.body.classList.add('mode-wallpaper');
  if (isDesktop) document.body.classList.add('mode-desktop');
  if (isNewTab || isWallpaper || isDesktop) {
    try { window.dispatchEvent(new Event('resize')); } catch (_) {}
  }

  // Register offline Service Worker ONLY on normal http(s) web/PWA origins (never extensions/Tauri/TV/Android WebView)
  function registerPwaServiceWorker() {
    if (isWallpaper || isDesktop || hasTauri) return;
    if (window.IslamicAndroid || location.hostname === 'appassets.androidplatform.net' || location.hostname === 'appassets.islamic.tv') return;
    if (location.protocol !== 'https:' && location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return;
    if (isTvScreen()) return;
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
  if (!isAndroidPhone) {
    document.addEventListener('visibilitychange', syncVisibilityPause);
  }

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
    if (isTvScreen()) return;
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

  /** A number in the digits the user chose. */
  function num(v) {
    var app = window.__ISLAMIC_APP__;
    return app && app.v53 ? app.v53.n(v) : String(v);
  }

  /** A hint for a left-to-right address field: isolated, so Arabic, Urdu and Persian words keep their order,
      and so does the address inside them. */
  function phText(text) {
    return document.documentElement.dir === 'rtl' ? '\u2067' + text.replace(/[\d.]+x/, '\u2066$&\u2069') + '\u2069' : text;
  }

  /** A UI string from i18n.js in the current language, or the fallback. */
  function i18nText(key, fallback) {
    var I = window.IslamicI18n;
    var v = I && typeof I.t === 'function' ? I.t(key) : '';
    return v && v !== key ? v : fallback;
  }

  // Retained forms participate in the same language refresh as static labels.
  function formStatus(el, key, fallback) {
    if (!el) return;
    if (DT) {
      if (key) el.setAttribute('data-i18n', key);
      else el.removeAttribute('data-i18n');
    }
    el.textContent = key ? i18nText(key, fallback) : '';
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
      } else if (key === 'times' && val && api.wallpaper) {
        api.wallpaper.follow(val);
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
    if (caps.isAndroidTv || caps.isNonRootedLg || caps.isRootedLg || location.hostname === 'appassets.islamic.tv') return true;
    if (isDesktop || caps.isExtension || isAndroidPhone) return false;
    try { return !!(window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment()); } catch (_) { return false; }
  }

  function allowedRadio(item) {
    return !!window.AudioEngine && !window.AudioEngine.isBlockedAudio(item);
  }

  function invokeTauri(cmd, args) {
    if (!window.__TAURI__ || !window.__TAURI__.core || typeof window.__TAURI__.core.invoke !== 'function') {
      return Promise.resolve(null);
    }
    try {
      return Promise.resolve(window.__TAURI__.core.invoke(cmd, args || {})).catch(function () { return null; });
    } catch (_) { return Promise.resolve(null); }
  }

  function toastMsg(msg) {
    var app = window.__ISLAMIC_APP__;
    if (app && app.v53 && app.v53.toast) app.v53.toast(msg, 5000);
    else if (app && app.toast) app.toast(msg);
  }

  function syncDesktopPillLabels() {
    var isAr = (document.documentElement.lang || 'ar').slice(0, 2) === 'ar';
    var fsLabel = i18nText('dtFullscreen', isAr ? 'ملء الشاشة (F11)' : 'Fullscreen (F11)');
    var trayLabel = i18nText('dtHideTray', isAr ? 'تصغير لشريط المهام' : 'Minimize to Tray');
    var tvLabel = i18nText('tvRemoteBtn', isAr ? 'ريموت التلفاز' : 'TV Remote');
    var fs = document.getElementById('dt-fs-btn');
    if (fs) {
      fs.setAttribute('aria-label', fsLabel);
      fs.title = fsLabel;
      var fst = fs.querySelector('.tip');
      if (fst) fst.textContent = fsLabel;
    }
    var tr = document.getElementById('dt-tray-btn');
    if (tr) {
      tr.setAttribute('aria-label', trayLabel);
      tr.title = trayLabel;
      var trt = tr.querySelector('.tip');
      if (trt) trt.textContent = trayLabel;
    }
    var tv = document.getElementById('dt-tv-btn');
    if (tv) {
      tv.setAttribute('aria-label', tvLabel);
      tv.title = tvLabel;
      var tvt = tv.querySelector('.tip');
      if (tvt) tvt.textContent = tvLabel;
      var tvName = tv.querySelector('.tv-caption');
      if (tvName) tvName.textContent = i18nText('nav.tv');
    }
  }

  var desktopPrefs = null;
  var savingPrefs = false;
  function syncDesktopPrefs(prefs) {
    if (prefs && typeof prefs.autostart === 'boolean') desktopPrefs = prefs;
    var buttons = document.querySelectorAll('#set-desktop [data-action="dtPreference"]');
    for (var i = 0; i < buttons.length; i++) {
      var btn = buttons[i], on = !!(desktopPrefs && desktopPrefs[btn.dataset.arg]);
      btn.disabled = savingPrefs || !desktopPrefs;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-checked', String(on));
      btn.querySelector('small').textContent = !desktopPrefs ? '…' : on ? i18nText('dtEnabled') : i18nText('offState');
    }
  }
  function toggleDesktopPref(key) {
    if (!desktopPrefs || savingPrefs || (key !== 'autostart' && key !== 'closeToTray')) return Promise.resolve(null);
    savingPrefs = true;
    var args = {};
    args[key] = !desktopPrefs[key];
    syncDesktopPrefs();
    return invokeTauri('set_desktop_prefs', args).then(function (prefs) {
      savingPrefs = false;
      syncDesktopPrefs(prefs);
      if (!prefs) toastMsg(i18nText('dtSaveError'));
      return desktopPrefs[key];
    });
  }
  function showKeyboardHelp() {
    var app = window.__ISLAMIC_APP__;
    var parent = document.getElementById('settings-modal');
    if (!parent || !app || !app.v54) return;
    var modal = document.getElementById('keyboard-help-modal');
    if (modal && app.v54.topModal() === modal) { app.v54.closeModal(modal); return; }
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'keyboard-help-modal';
      modal.className = 'modal';
      modal.innerHTML = '<div class="modal-scrim"></div><div class="modal-card keyboard-help" role="dialog" aria-modal="true" aria-labelledby="keyboard-help-title">' +
        '<header class="modal-head"><h2 id="keyboard-help-title"></h2><button type="button" class="m-icon-btn" data-focusable data-zone="mhead" data-action="closeModal">×</button></header>' +
        '<div class="modal-body" data-scroll></div></div>';
      parent.parentNode.appendChild(modal);
    }
    modal.querySelector('h2').textContent = i18nText('dtShortcuts');
    modal.querySelector('button').setAttribute('aria-label', i18nText('close', 'Close'));
    var body = modal.querySelector('.modal-body');
    body.textContent = '';
    var shortcuts = [
      ['← ↑ ↓ →', i18nText('dtMove')],
      ['Enter', i18nText('dtSelect')],
      ['Esc / Backspace', i18nText('dtBack')],
      ['Space', i18nText('playPause')],
      ['B', i18nText('dtMushaf')],
      ['R', i18nText('dtNight')],
      ['PgUp / PgDn', i18nText('dtPages')],
      ['?', i18nText('dtHelp')]
    ];
    if (hasTauri) shortcuts.push(['F11', i18nText('dtFull')]);
    shortcuts.forEach(function (pair) {
      var row = document.createElement('div'), keys = document.createElement('kbd');
      keys.dir = 'ltr';
      keys.textContent = pair[0];
      row.appendChild(keys);
      row.appendChild(document.createTextNode(pair[1]));
      body.appendChild(row);
    });
    app.v54.openModal(modal);
  }
  function initDesktopSettings() {
    var app = window.__ISLAMIC_APP__, body = document.getElementById('settings-body');
    if (!app || !app.v53 || !body) return;
    app.v53.registerActions({ dtPreference: toggleDesktopPref, dtKeyboardHelp: showKeyboardHelp });
    document.addEventListener('keydown', function (ev) {
      if (ev.key !== '?' || ev.ctrlKey || ev.metaKey || ev.altKey || ev.repeat || ev.defaultPrevented ||
          ev.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName)) return;
      var top = app.v54.topModal();
      if (top && top.id !== 'settings-modal' && top.id !== 'keyboard-help-modal') return;
      ev.preventDefault();
      showKeyboardHelp();
    });
    // Settings replaces its grid whenever the mode, language or settings change.
    function mount() {
      var grid = body.querySelector('.set-grid');
      if (!grid || grid.querySelector('#set-desktop')) return;
      var row = document.createElement('div');
      row.className = 'set-row wide';
      row.innerHTML = '<div class="set-label"></div><div class="set-controls" id="set-desktop"></div>';
      row.firstChild.textContent = hasTauri ? i18nText('dtDesktop') : i18nText('dtKeyboard');
      function control(label, key) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'set-btn';
        btn.setAttribute('data-focusable', '');
        btn.dataset.zone = 'set';
        btn.dataset.action = key ? 'dtPreference' : 'dtKeyboardHelp';
        btn.textContent = label;
        if (key) {
          btn.dataset.arg = key;
          btn.setAttribute('role', 'switch');
          btn.appendChild(document.createElement('small'));
        }
        row.lastChild.appendChild(btn);
      }
      if (hasTauri) {
        control(i18nText('dtMinimize'), 'closeToTray');
        control(i18nText('dtStartup'), 'autostart');
      }
      control(i18nText('dtShortcuts') + ' (?)');
      grid.appendChild(row);
      syncDesktopPrefs();
      app.v53.invalidateFocus();
    }
    // A settings redraw restores its button before MutationObserver runs.
    if (DT) DT.mountSettings = mount;
    new MutationObserver(mount).observe(body, { childList: true });
    mount();
    if (!hasTauri) return;
    var trayLang = '';
    function syncLang() {
      var lang = (document.documentElement.lang || 'ar').split('-')[0];
      if (lang === trayLang) return;
      trayLang = lang;
      invokeTauri('set_tray_language', { lang: lang }).then(syncDesktopPrefs);
    }
    invokeTauri('get_desktop_prefs').then(function (prefs) {
      syncDesktopPrefs(prefs);
      trayLang = prefs && prefs.lang;
      syncLang();
    });
    new MutationObserver(syncLang).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }

  function initDesktop() {
    var pills = document.querySelector('#room-home .tb-pills');
    if (pills && !document.getElementById('dt-tray-btn')) {
      var isAr = (document.documentElement.lang || 'ar').slice(0, 2) === 'ar';
      var fsLabel = i18nText('dtFullscreen', isAr ? 'ملء الشاشة (F11)' : 'Fullscreen (F11)');
      var trayLabel = i18nText('dtHideTray', isAr ? 'تصغير لشريط المهام' : 'Minimize to Tray');
      var tvLabel = i18nText('tvRemoteBtn', isAr ? 'ريموت التلفاز' : 'TV Remote');

      var doToggleFullscreen = function () {
        if (hasTauri) {
          invokeTauri('toggle_fullscreen').then(function (isFs) {
            fsBtn.classList.toggle('is-active', !!isFs);
          });
        } else if (document.fullscreenElement) {
          document.exitFullscreen().catch(function () {});
        } else if (document.documentElement.requestFullscreen) {
          document.documentElement.requestFullscreen().catch(function () {});
        }
      };

      // Fullscreen ambient pill
      var fsBtn = document.createElement('button');
      fsBtn.type = 'button';
      fsBtn.id = 'dt-fs-btn';
      fsBtn.className = 'pill-btn dt-pill';
      fsBtn.setAttribute('data-focusable', '');
      fsBtn.setAttribute('data-zone', 'header');
      fsBtn.setAttribute('data-action', 'dtFullscreen');
      fsBtn.setAttribute('aria-label', fsLabel);
      fsBtn.title = fsLabel;
      fsBtn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line></svg>' +
        '<span class="tip" data-i18n="dtFullscreen">' + fsLabel + '</span>';

      // Hide to system tray pill
      var trayBtn = document.createElement('button');
      trayBtn.type = 'button';
      trayBtn.id = 'dt-tray-btn';
      trayBtn.className = 'pill-btn dt-pill';
      trayBtn.setAttribute('data-focusable', '');
      trayBtn.setAttribute('data-zone', 'header');
      trayBtn.setAttribute('data-action', 'dtHideTray');
      trayBtn.setAttribute('aria-label', trayLabel);
      trayBtn.title = trayLabel;
      trayBtn.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="4 14 12 21 20 14"></polyline><line x1="12" y1="3" x2="12" y2="21"></line></svg>' +
        '<span class="tip" data-i18n="dtHideTray">' + trayLabel + '</span>';

      // TV Remote in the main desktop window. Never on a live wallpaper or TV screen.
      var tvBtn = isWallpaper || isTvScreen() ? null : document.createElement('button');
      if (tvBtn) {
        tvBtn.type = 'button';
        tvBtn.id = 'dt-tv-btn';
        tvBtn.className = 'pill-btn dt-pill';
        tvBtn.setAttribute('data-focusable', '');
        tvBtn.setAttribute('data-zone', 'header');
        tvBtn.setAttribute('data-action', 'dtOpenTv');
        tvBtn.setAttribute('data-i18n-aria', 'tvRemoteBtn');
        tvBtn.setAttribute('aria-label', tvLabel);
        tvBtn.title = tvLabel;
        tvBtn.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="18" height="12" rx="2"></rect><path d="M8.5 3 12 6.5 15.5 3M8 21.5h8"></path></svg>' +
          '<span class="tv-caption" aria-hidden="true">' + i18nText('nav.tv') + '</span>' +
          '<span class="tip" data-i18n="tvRemoteBtn">' + tvLabel + '</span>';
      }

      if (tvBtn) pills.insertBefore(tvBtn, pills.firstChild);
      if (hasTauri) pills.insertBefore(trayBtn, pills.firstChild);
      pills.insertBefore(fsBtn, pills.firstChild);

      var app = window.__ISLAMIC_APP__;
      var v53 = app && app.v53;
      if (v53 && typeof v53.registerActions === 'function') {
        v53.registerActions({
          dtFullscreen: doToggleFullscreen,
          dtHideTray: function () { invokeTauri('hide_to_tray'); },
          dtOpenTv: function () { openTvPicker(true); }
        });
      } else {
        fsBtn.addEventListener('click', doToggleFullscreen);
        trayBtn.addEventListener('click', function () { invokeTauri('hide_to_tray'); });
        if (tvBtn) tvBtn.addEventListener('click', function () { openTvPicker(true); });
      }
      if (v53 && typeof v53.invalidateFocus === 'function') v53.invalidateFocus();
      syncDesktopPillLabels();

      window.__ISLAMIC_DESKTOP__ = {
        toggleAutostart: function () {
          return toggleDesktopPref('autostart');
        },
        toggleFullscreen: function () { return invokeTauri('toggle_fullscreen'); },
        hideToTray: function () { return invokeTauri('hide_to_tray'); }
      };

      // Capture F11 before a Content field stops propagation. Leave IME
      // candidate shortcuts and modified browser shortcuts alone.
      document.addEventListener('keydown', function (ev) {
        if (ev.key !== 'F11' || !hasTauri || ev.defaultPrevented || ev.isComposing || ev.keyCode === 229 ||
            ev.ctrlKey || ev.altKey || ev.metaKey || ev.shiftKey) return;
        ev.preventDefault();
        if (!ev.repeat) doToggleFullscreen();
      }, true);
    }

    // Listen for Tauri tray hide/show events so GPU usage drops to ~0% when hidden
    if (window.__TAURI__ && window.__TAURI__.event && typeof window.__TAURI__.event.listen === 'function') {
      var hintShown = false, pendingHint = '';
      function showTrayHint() {
        if (!pendingHint || window.__ISLAMIC_TRAY_HIDDEN__ || document.hidden) return;
        toastMsg(pendingHint);
        pendingHint = '';
      }
      document.addEventListener('visibilitychange', showTrayHint);
      window.__TAURI__.event.listen('desktop:prefs-changed', function (event) {
        syncDesktopPrefs(event.payload);
      }).catch(function () {});
      window.__TAURI__.event.listen('desktop:minimized-to-tray', function () {
        if (hintShown) return;
        hintShown = true;
        pendingHint = i18nText('dtTray');
        showTrayHint();
      }).catch(function () {});
      window.__TAURI__.event.listen('desktop:tray-hidden', function (event) {
        var hidden = !!(event && event.payload);
        window.__ISLAMIC_TRAY_HIDDEN__ = hidden;
        document.body.classList.toggle('tray-hidden', hidden);
        if (!hidden) showTrayHint();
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
  if (!isAndroidPhone) {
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
  }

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
          customRadios: Array.isArray(raw.customRadios) ? raw.customRadios.filter(allowedRadio) : [],
          hiddenRadios: Array.isArray(raw.hiddenRadios) ? raw.hiddenRadios : [],
          customChannels: Array.isArray(raw.customChannels) ? raw.customChannels : [],
          hiddenChannels: Array.isArray(raw.hiddenChannels) ? raw.hiddenChannels : []
        };
      }
    } catch (_) {}
    return { customSheikhs: [], hiddenSheikhs: [], customRadios: [], hiddenRadios: [], customChannels: [], hiddenChannels: [] };
  }

  function savePcCustom(data) {
    var app = window.__ISLAMIC_APP__;
    try {
      if (!app || typeof app.applyLocalCustom !== 'function') return false;
      localStorage.setItem(PC_CUSTOM_KEY, JSON.stringify(data));
      app.applyLocalCustom(data);
      return true;
    } catch (_) {
      toastMsg(i18nText('pcSaveError'));
      return false;
    }
  }

  function loadSavedTvs() {
    try {
      var arr = JSON.parse(localStorage.getItem(PC_TVS_KEY) || '[]');
      if (Array.isArray(arr)) return arr.filter(function (tv) {
        if (!tv || !tv.ip) return false;
        tv.ip = cleanTvIp(tv.ip);
        tv.mac = cleanMac(tv.mac);
        return !!tv.ip;
      });
    } catch (_) {}
    return [];
  }

  function saveSavedTvs(list) {
    try { localStorage.setItem(PC_TVS_KEY, JSON.stringify(list)); return true; } catch (_) { return false; }
  }

  function webUrl(val) {
    if (!/^https?:\/\/[^/\s]/i.test(val) || /\s/.test(val)) return null;
    try {
      var u = new URL(val);
      return u.hostname && !u.username && !u.password ? u : null;
    } catch (_) { return null; }
  }
  function normalizeYouTubeUrl(val) {
    var v = String(val || '').trim();
    if (/^@[\w.\-\u0600-\u06ff]+$/.test(v)) v = 'youtube.com/' + v;
    if (/^UC[\w-]{22}$/.test(v)) v = 'youtube.com/channel/' + v;
    var u = webUrl(/^https?:\/\//i.test(v) ? v : 'https://' + v);
    if (!u || u.port || !/^(?:(?:www|m|music)\.)?(youtube\.com|youtu\.be)$/.test(u.hostname)) return '';
    var path = u.pathname, video;
    if (/youtu\.be$/.test(u.hostname)) video = path.slice(1).split('/')[0];
    else if (path === '/watch') video = u.searchParams.get('v');
    else if (/^\/(shorts|live|embed)\//.test(path)) video = path.split('/')[2];
    else if (/^\/(@[^/]+|(?:channel|c|user)\/[^/]+)(?:\/(?:live|videos|shorts|streams))?\/?$/.test(path)) {
      return 'https://www.youtube.com' + path;
    }
    return video && /^[\w-]{11}$/.test(video) ? video : '';
  }
  // A media probe works on cross-origin stations that do not implement CORS or HEAD.
  function checkRadioStream(url) {
    return new Promise(function (resolve) {
      var audio = document.createElement('video');
      var timer = setTimeout(function () { finish(false); }, 12000);
      function finish(ok) {
        clearTimeout(timer);
        audio.oncanplay = audio.onerror = null;
        audio.removeAttribute('src');
        audio.load();
        resolve(ok);
      }
      audio.preload = 'auto';
      audio.muted = true;
      audio.oncanplay = function () { finish(!audio.videoWidth && !audio.videoHeight); };
      audio.onerror = function () { finish(false); };
      audio.src = url;
      audio.load();
    });
  }

  // The shared renderer also serves satellite TVs. On standalone devices
  // distinguish a web link, a YouTube search and a playable video.
  function initChannelLabels() {
    var grid = document.getElementById('ch-fav');
    var base = window.IslamicData && window.IslamicData.ISLAMIC_CHANNELS;
    if (!grid || !Array.isArray(base) || caps.hasSatellite || caps.isRootedLg) return;
    function refresh() {
      var custom = isTvScreen() ? null : loadPcCustom();
      var rows = custom ? base.filter(function (ch) {
        return custom.hiddenChannels.indexOf(ch.id) < 0;
      }).concat(custom.customChannels) : base;
      var cards = grid.querySelectorAll('.ch-card');
      if (cards.length !== rows.length) return;
      cards.forEach(function (card) {
        var status = card.querySelector('.ch-status'), ch = rows.filter(function (row) { return String(row.id) === card.dataset.arg; })[0];
        if (!status || !ch) return;
        var url = webUrl(ch.webUrl || ch.fallbackStreamUrl || '');
        var youtube = url && /(^|\.)(youtube\.com|youtu\.be)$/.test(url.hostname);
        var canOpenLink = url && !caps.isNonRootedLg;
        var label;
        if (canOpenLink && youtube && url.pathname === '/results') label = i18nText('pcYtSearch');
        else if ((canOpenLink && youtube) || ch.youtubeLiveId) label = i18nText('pcOpenYt');
        else if (canOpenLink) label = i18nText('pcOpenStream');
        else label = i18nText('pcUnavailable');
        card.disabled = !(canOpenLink || ch.youtubeLiveId);
        status.classList.toggle('is-net', !card.disabled);
        if (status.textContent !== label) status.textContent = label;
      });
    }
    new MutationObserver(refresh).observe(grid, { childList: true });
    new MutationObserver(refresh).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    refresh();
  }

  function initPcHub() {
    if (isTvScreen()) return;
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

    var wrap = document.createElement('div');
    wrap.id = 'pc-hub-wrap';
    wrap.className = 'pc-hub-wrap';
    chScroll.appendChild(wrap);

    /* ── v6.0 Local Content Studio: 4 tabs (Scholar Libraries · YouTube sheikhs · Radios · Live channels), live
       search, thumbnails, tactile show/hide switches with instant toasts, pin stars and a tidy collapsible Add bar.
       ── LG TV card: per platform (Desktop app auto-discovery + Wake-on-LAN, Android app remote + QR, honest web). */
    var TAB_KEY = 'itv.pc.studioTab';
    var TABS = ['libs', 'sheikhs', 'radios', 'channels'];
    var ST = { tab: 'libs', q: '', addOpen: false, scanning: false, scanMsg: '' };
    try { var savedTab = localStorage.getItem(TAB_KEY); if (TABS.indexOf(savedTab) >= 0) ST.tab = savedTab; } catch (_) {}

    var studioCard = document.createElement('section');
    studioCard.className = 'pc-hub-card pc-studio';
    var tvCard = document.createElement('section');
    tvCard.className = 'pc-hub-card pc-tvcard';
    wrap.appendChild(studioCard);
    wrap.appendChild(tvCard);
    // On a computer the Studio is a page of Settings, and the TV Remote window does all the TV card did.
    var page = DT ? contentPage() : null;
    if (page) wrap.remove();

    // Authorize one Studio visit through the same PIN modal as Settings. Recheck on
    // edits too, including after a stream probe or a Safe Mode change in another tab.
    var safeBadge = document.getElementById('safe-badge');
    var authorized = false;
    function safeMode() {
      if (safeBadge && !safeBadge.hidden) return true;
      try {
        var settings = JSON.parse(localStorage.getItem('islamic-tv.settings') || localStorage.getItem('itv.settings.fast') ||
          localStorage.getItem('itv.settings') || '{}');
        return !!settings.safeMode;
      } catch (_) { return false; }
    }
    function locked() { return !authorized && safeMode(); }
    function lockStudio() {
      authorized = false;
      // Revoking a visit must still clear protected content and cancel a pending save.
      // On an unprotected computer, switching tabs to copy a URL keeps the unfinished edit.
      var submit = studioCard.querySelector('.pc-addform button');
      if (page && page.classList.contains('is-open') && !locked() && !(submit && submit.disabled) &&
          (ST.addOpen || ST.q || document.activeElement === studioCard.querySelector('.pc-search-input'))) return;
      ST.q = '';
      ST.addOpen = false;
      renderStudio();
    }
    function unlockStudio() {
      var api = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
      if (!api || !api.guardSafeMode) return;
      api.guardSafeMode(function () {
        if (safeBadge && safeBadge.hidden && safeMode()) {
          toastMsg(i18nText('pcSafetyChanged'));
          return;
        }
        if ((page ? !page.classList.contains('is-open') : api.activeRoom() !== 'channels') || document.hidden) return;
        authorized = true;
        renderStudio();
        api.setFocus(studioCard.querySelector('.pc-tab.is-on'));
      }, i18nText('dt.content'));
    }
    function guardEdit(ev) {
      if (!locked() || ev.target.closest('.pc-unlock')) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      lockStudio();
    }
    studioCard.addEventListener('click', guardEdit, true);
    studioCard.addEventListener('submit', guardEdit, true);
    window.addEventListener('itv:room', function (e) {
      if (!page && authorized && e.detail.room !== 'channels') lockStudio();
    });
    /** The Studio as its own page: opened from Settings, the Scholars page and emptied lists; Back returns there. */
    function contentPage() {
      var m = document.createElement('div'), settings = document.getElementById('settings-modal'), fromScholars = false;
      m.id = 'content-modal';
      m.className = 'modal';
      m.setAttribute('aria-hidden', 'true');
      m.innerHTML = '<div class="modal-scrim"></div>' +
        '<div class="modal-card settings-card content-card" role="dialog" aria-modal="true" aria-labelledby="content-title">' +
          '<header class="modal-head"><button type="button" class="m-icon-btn content-back" data-focusable data-zone="mhead" data-action="closeModal" data-i18n-aria="back"><i data-icon="back" class="flip-ltr"></i></button>' +
          '<div><h2 id="content-title" data-i18n="dt.content"></h2><p id="content-sub"></p></div></header><div class="modal-body"></div></div>';
      m.querySelector('.modal-body').appendChild(studioCard);
      settings.parentNode.insertBefore(m, settings.nextSibling);
      // Runs after the parent PIN, or from Settings, which asked for it already.
      function open(tab) {
        var api = window.__ISLAMIC_APP__.v54;
        if (TABS.indexOf(tab) >= 0) ST.tab = tab;
        ST.q = '';
        ST.addOpen = false;
        authorized = true;
        fromScholars = api.activeRoom() === 'youtube' && !api.topModal();
        renderStudio();
        api.openModal(m);
      }
      new MutationObserver(function () {
        if (m.getAttribute('aria-hidden') !== 'true') return;
        lockStudio();
        if (fromScholars) setTimeout(function () {
          var api = window.__ISLAMIC_APP__.v54, back = document.querySelector('#slib [data-hk="customize"]');
          if (back && api.activeRoom() === 'youtube' && !api.topModal()) api.setFocus(back); // the list was drawn again meanwhile
        }, 60);
      }).observe(m, { attributes: true, attributeFilter: ['aria-hidden'] });
      DT.openContent = open;
      window.__ISLAMIC_APP__.v53.registerActions({
        dtContent: function (tab) {
          var api = window.__ISLAMIC_APP__.v54;
          if (api.topModal() === settings) open(tab);
          else api.guardSafeMode(function () { open(tab); });
        }
      });
      return m;
    }
    document.addEventListener('visibilitychange', function () {
      if (document.hidden && (authorized || (page && ST.addOpen))) lockStudio();
    });
    if (safeBadge) new MutationObserver(function () {
      if (authorized || locked() !== !!studioCard.querySelector('.pc-unlock')) lockStudio();
    }).observe(safeBadge, { attributes: true, attributeFilter: ['hidden'] });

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
    function fold(s) {
      if (lib() && lib().normalizeSearch) return lib().normalizeSearch(s);
      return String(s || '').toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/[ىئ]/g, 'ي');
    }
    function stopKeys(input) {
      input.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' && !ev.isComposing && ev.keyCode !== 229) { input.blur(); return; }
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
          id: item.id, kind: 'custom', name: item.name || '', sub: ST.tab === 'sheikhs' ? i18nText('pcBookmarkHint') :
            item.subtitle || L('مضاف محلياً على هذا الجهاز', 'Added on this device'),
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
      if (tab === 'sheikhs') return i18nText('pcBookmarks');
      if (tab === 'radios') return L('الإذاعات', 'Radios');
      return L('القنوات', 'Live Channels');
    }

    /* ---------- Studio render ---------- */
    /** The list also draws itself again on its own, so the chosen control is found again in the new one. */
    function renderStudio(keepScroll) {
      var api = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54, cur = api && api.focused && api.focused();
      if (!cur || !studioCard.contains(cur) || !cur.classList.length || cur.matches('input')) { drawStudio(keepScroll); return; }
      var kind = '.' + cur.classList[0], row = cur.closest('.pc-item'), key = row && row.dataset.item;
      var place = [].indexOf.call(studioCard.querySelectorAll(kind), cur);
      drawStudio(keepScroll);
      // The app cursor can still point at the last button while a native input owns the caret.
      if (page && (cur.isConnected || api.topModal() !== page || studioCard.contains(document.activeElement))) return;
      if (row) {
        row = [].filter.call(studioCard.querySelectorAll('.pc-item'), function (r) { return r.dataset.item === key; })[0];
        cur = row && row.querySelector(kind);
      } else cur = studioCard.querySelectorAll(kind)[place];
      if (page && !api.isUsable(cur)) cur = studioCard.querySelector('.pc-tab.is-on, .pc-unlock');
      if (cur) api.setFocus(cur, { noScroll: !page || !row });
    }
    function drawStudio(keepScroll) {
      if (locked()) {
        studioCard.textContent = '';
        var intro = el('div', 'pc-hub-head');
        intro.appendChild(el('h3', '', i18nText('dt.content')));
        intro.appendChild(el('p', '', i18nText('pcParentPin')));
        if (page) document.getElementById('content-sub').textContent = intro.lastChild.textContent;
        else studioCard.appendChild(intro);
        var unlock = actionBtn('pc-btn pc-unlock', 'check', i18nText('pcUnlock'));
        unlock.addEventListener('click', unlockStudio);
        studioCard.appendChild(unlock);
        return;
      }
      var oldList = studioCard.querySelector('.pc-list');
      var scrollTop = keepScroll && oldList ? oldList.scrollTop : 0;
      var rows = tabRows();
      var shown = rows.filter(function (r) { return !r.hidden; }).length;
      var hiddenN = rows.length - shown;
      // On a same-tab refresh leave the editor attached. Moving an input even
      // briefly cancels composition, loses its caret and interrupts a stream check.
      var bar = page && keepScroll ? studioCard.querySelector('.pc-toolbar') : null;
      var form = bar && ST.addOpen ? studioCard.querySelector('.pc-addform') : null;
      if (bar) {
        Array.from(studioCard.children).forEach(function (child) {
          if (child !== bar && child !== form) child.remove();
        });
      } else studioCard.innerHTML = '';

      var head = el('div', 'pc-hub-head pc-studio-head');
      var headText = el('div', 'pc-head-text');
      headText.appendChild(el('h3', '', i18nText('dt.content')));
      headText.appendChild(el('p', '', ST.tab === 'sheikhs'
        ? i18nText('pcBookmarkInfo')
        : i18nText('pcChoose')));
      if (page) document.getElementById('content-sub').textContent = headText.lastChild.textContent; // the page has its own title
      else head.appendChild(headText);
      var counts = el('div', 'pc-counts');
      counts.innerHTML = '<span class="pc-count is-on"><i></i>' + L('ظاهر', 'Shown') + ' <b class="pc-count-n" data-k="on"></b></span>' +
        '<span class="pc-count is-off"><i></i>' + L('مخفي', 'Hidden') + ' <b class="pc-count-n" data-k="off"></b></span>';
      counts.querySelector('[data-k="on"]').textContent = num(shown);
      counts.querySelector('[data-k="off"]').textContent = num(hiddenN);
      head.appendChild(counts);
      if (!page) studioCard.appendChild(head);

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
      studioCard.insertBefore(tabs, bar);
      if (!bar) bar = studioCard.appendChild(studioToolbar());
      var sIn = bar.querySelector('.pc-search-input');
      sIn.placeholder = L('ابحث في القائمة…', 'Filter this list…');
      sIn.setAttribute('aria-label', sIn.placeholder);
      if (ST.tab !== 'libs') {
        var addT = bar.querySelector('.pc-add-toggle');
        addT.classList.toggle('is-on', ST.addOpen);
        addT.setAttribute('aria-expanded', ST.addOpen ? 'true' : 'false');
        addT.querySelector('span').textContent = ST.tab === 'sheikhs' ? i18nText('pcAddBookmark') : ST.tab === 'radios' ? L('إضافة إذاعة', 'Add radio') : i18nText('pcAddLink');
        if (ST.addOpen) labelAddForm(form || studioCard.appendChild(addForm()));
      }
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
        if (waiting) lib().ready().then(function (r) {
          if (r && r.scholars && ST.tab === 'libs' && list.isConnected) renderStudio(true);
        }, function () {});
      }
      rows.forEach(function (r) { list.appendChild(rowEl(r)); });
      var none = emptyRow(L('لا توجد نتائج مطابقة', 'No matching items'));
      none.classList.add('pc-nores');
      none.hidden = true;
      list.appendChild(none);
      studioCard.appendChild(list);
      var recovery = el('div', 'pc-recovery');
      var restore = actionBtn('pc-btn-ghost', 'check', i18nText('pcRestore'));
      restore.addEventListener('click', function () {
        var data = loadPcCustom();
        data.hiddenSheikhs = [];
        data.hiddenRadios = [];
        data.hiddenChannels = [];
        if (!savePcCustom(data)) return;
        var library = lib();
        if (library) library.list().forEach(function (s) { if (s.hidden) library.setHidden(s.id, false); });
        renderStudio(true);
        toastMsg(i18nText('pcRestored'));
      });
      recovery.appendChild(restore);
      var clear = actionBtn('pc-btn-ghost', 'trash', i18nText('pcClear'));
      clear.addEventListener('click', function () {
        if (!window.confirm(i18nText('pcClearConfirm'))) return;
        var data = loadPcCustom();
        data.customSheikhs = [];
        data.customRadios = [];
        data.customChannels = [];
        if (!savePcCustom(data)) return;
        renderStudio(true);
        toastMsg(i18nText('pcCleared'));
      });
      recovery.appendChild(clear);
      if (page && ST.tab === 'libs') {
        // The Scholars page's own dialog could also drop every pin at once.
        var reset = actionBtn('pc-btn-ghost', 'star', i18nText('sl.reset'));
        reset.addEventListener('click', function () { window.__ISLAMIC_APP__.phone.act('slResetPrefs'); });
        recovery.appendChild(reset);
      }
      studioCard.appendChild(recovery);
      if (page) recovery.insertBefore(counts, recovery.firstChild);
      applyFilter();
      if (scrollTop) list.scrollTop = scrollTop;
    }
    function studioToolbar() {
      var bar = el('div', 'pc-toolbar');
      var search = el('label', 'pc-search');
      search.innerHTML = svg('search');
      var sIn = el('input', 'pc-search-input');
      sIn.type = 'search';
      sIn.dir = 'auto';
      sIn.autocomplete = 'off';
      sIn.spellcheck = false;
      sIn.value = ST.q;
      stopKeys(sIn);
      sIn.addEventListener('input', function () { ST.q = sIn.value; applyFilter(); });
      search.appendChild(sIn);
      bar.appendChild(search);
      if (ST.tab !== 'libs') {
        var addT = el('button', 'pc-btn-ghost pc-add-toggle');
        addT.type = 'button';
        addT.innerHTML = svg('plus') + '<span></span>';
        addT.addEventListener('click', function () {
          ST.addOpen = !ST.addOpen;
          renderStudio(true);
          if (ST.addOpen) { var f = studioCard.querySelector('.pc-addform .pc-input'); if (f) f.focus(); }
        });
        bar.appendChild(addT);
      }
      return bar;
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
      if (on) on.textContent = num(items.length - off);
      if (of) of.textContent = num(off);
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
      row.dataset.item = r.kind + ':' + r.id;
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
          if (!savePcCustom(next)) return;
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
            if (!savePcCustom(next)) return;
            toastMsg((hide ? L('أُخفي: ', 'Hidden: ') : L('ظهر من جديد: ', 'Shown again: ')) + r.name);
          }
          setRowHidden(row, sw, hide, r.name);
        });
        act.appendChild(sw);
      }
      row.appendChild(act);
      return row;
    }
    function labelAddForm(form) {
      var fields = form.querySelectorAll('input'), nameIn = fields[0], urlIn = fields[1];
      nameIn.placeholder = ST.tab === 'sheikhs' ? L('اسم الشيخ أو القناة…', 'Scholar or channel name…')
        : ST.tab === 'radios' ? L('اسم الإذاعة…', 'Radio name…') : L('اسم القناة…', 'Channel name…');
      nameIn.setAttribute('aria-label', nameIn.placeholder);
      urlIn.placeholder = ST.tab === 'sheikhs' ? L('رابط قناة يوتيوب أو @handle…', 'YouTube URL or @handle…')
        : ST.tab === 'radios' ? L('رابط البث الصوتي (https://…)', 'Audio stream URL (https://…)') : L('رابط البث المباشر (YouTube / Web)…', 'Live stream URL (https://…)');
      urlIn.setAttribute('aria-label', urlIn.placeholder);
      form.querySelector('button span').textContent = L('إضافة', 'Add');
    }
    function addForm() {
      var form = el('form', 'pc-form pc-addform');
      var nameIn = el('input', 'pc-input'), urlIn = el('input', 'pc-input');
      urlIn.dir = 'ltr';
      var addBtn = el('button', 'pc-btn');
      addBtn.type = 'submit';
      addBtn.innerHTML = svg('plus') + '<span></span>';
      stopKeys(nameIn);
      stopKeys(urlIn);
      form.appendChild(nameIn);
      form.appendChild(urlIn);
      form.appendChild(addBtn);
      var status = el('small', 'pc-form-err');
      status.setAttribute('role', 'status');
      form.appendChild(status);
      if (page) {
        status.id = 'pc-add-status';
        urlIn.setAttribute('aria-describedby', status.id);
        urlIn.addEventListener('input', function () {
          urlIn.removeAttribute('aria-invalid');
          formStatus(status);
        });
      }
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        if (addBtn.disabled || locked()) return;
        var nm = nameIn.value.trim(), u = urlIn.value.trim(), tab = ST.tab;
        if (!nm || !u) { (nm ? urlIn : nameIn).focus(); return; }
        function error(key) {
          formStatus(status, key);
          urlIn.setAttribute('aria-invalid', 'true');
          urlIn.focus();
        }
        function save(url) {
          if (!studioCard.contains(form) || tab !== ST.tab || locked()) return;
          var next = loadPcCustom(), uid = 'pc-' + Date.now();
          if (tab === 'sheikhs') {
            var bookmark = i18nText('pcBookmark');
            next.customSheikhs.push({
              id: uid, name: nm, title: bookmark, specialty: bookmark, initials: nm.slice(0, 2), channelId: uid,
              featuredVideos: [{ id: url, title: i18nText('pcOpenYt') + ' · ' + nm, duration: 'YouTube' }]
            });
          } else if (tab === 'radios') {
            next.customRadios.push({
              id: uid, name: nm, subtitle: L('إذاعة مضافة محلياً', 'Custom radio stream'),
              url: url, urls: [url], category: L('مخصّص', 'Custom'), art: 'assets/img/cards/art-library.webp'
            });
          } else {
            next.customChannels.push({
              id: uid, name: nm, subtitle: i18nText('pcOpenStream'),
              webUrl: url, art: 'assets/img/cards/art-makkah.webp', badge: 'Web'
            });
          }
          if (!savePcCustom(next)) {
            formStatus(status, 'pcStorageError');
            return;
          }
          toastMsg((tab === 'radios' ? i18nText('pcAddedAudio') + ' · ' : L('تمت الإضافة: ', 'Added: ')) + nm);
          ST.addOpen = false;
          ST.q = '';
          renderStudio();
        }
        urlIn.removeAttribute('aria-invalid');
        if (tab === 'sheikhs') {
          var bookmark = normalizeYouTubeUrl(u);
          if (!bookmark) return error('pcYoutubeUrl');
          return save(bookmark);
        }
        var parsed = webUrl(u);
        if (!parsed) return error('pcFullUrl');
        if (tab !== 'radios') return save(parsed.href);
        if (!allowedRadio([nm, u, parsed.href])) return error('pcStreamError');
        formStatus(status, 'pcChecking');
        nameIn.readOnly = urlIn.readOnly = addBtn.disabled = true;
        checkRadioStream(parsed.href).then(function (ok) {
          if (!studioCard.contains(form)) return;
          nameIn.readOnly = urlIn.readOnly = addBtn.disabled = false;
          if (ok) save(parsed.href);
          else error('pcStreamError');
        });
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
    function updateTvList() {
      renderTv();
      if (tvPicker.el && tvPicker.el.classList.contains('is-open') && !tvPicker.scanning &&
          (page || !tvPicker.el.contains(document.activeElement))) {
        renderTvPicker();
        var app = window.__ISLAMIC_APP__;
        if (page && app.v54.topModal() === tvPicker.el && document.activeElement.tagName !== 'INPUT') app.v53.focusIfLost();
      }
    }
    if (hasTauri) {
      window.addEventListener('itv:tvs-updated', updateTvList);
      invokeTauri('get_saved_tvs').then(function (list) {
        if (Array.isArray(list)) mergeNativeTvs(list, false);
      });
    }
    function runAutoDiscover(silent) {
      if (!hasTauri || ST.scanning) return;
      ST.scanning = true;
      ST.scanMsg = L('جارٍ البحث في الشبكة المنزلية…', 'Scanning your home network…');
      renderTv();
      discoverNativeTvs().then(function (list) {
        ST.scanning = false;
        var n = list.length;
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
      if (page) return;
      if (isAndroidPhone) {
        tvCard.innerHTML = '';
        var pHead = el('div', 'pc-hub-head');
        pHead.appendChild(el('h3', '', i18nText('pn.pairTv')));
        pHead.appendChild(el('p', '', L('تطبيق الهاتف يتصل بالتلفاز مباشرة: افتح الريموت أو امسح رمز QR الظاهر على الشاشة.', 'The phone app connects straight to your TV: open the Remote or scan the QR code shown on screen.')));
        tvCard.appendChild(pHead);
        var pRow = el('div', 'pc-tv-primary');
        var pBtn = actionBtn('pc-btn pc-btn-lg', 'remote', i18nText('tvRemoteBtn'));
        pBtn.addEventListener('click', function () {
          if (window.IslamicAndroid && typeof window.IslamicAndroid.openTvMode === 'function') {
            window.IslamicAndroid.openTvMode();
          } else {
            toastMsg(L('تعذّر فتح الريموت الآن', "Couldn't open the remote right now"));
          }
        });
        pRow.appendChild(pBtn);
        tvCard.appendChild(pRow);
        return;
      }
      var tvs = loadSavedTvs();
      var android = !hasTauri ? androidRemote() : null;
      // Keep the live form attached during discovery, including its caret and IME state.
      var draft = tvCard.querySelector('.pc-tvform');
      if (draft && draft.lang !== document.documentElement.lang) draft = null;
      Array.from(tvCard.children).forEach(function (child) {
        if (child !== draft) child.remove();
      });
      var head = el('div', 'pc-hub-head');
      head.appendChild(el('h3', '', i18nText('pn.pairTv')));
      head.appendChild(el('p', '', android
        ? L('تطبيق الهاتف يتصل بالتلفاز مباشرة: افتح الريموت أو امسح رمز QR الظاهر على الشاشة.', 'The phone app connects straight to your TV: open the Remote or scan the QR code shown on screen.')
        : i18nText('tvStudioHint')));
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
        var openR = actionBtn('pc-btn pc-btn-lg', 'remote', i18nText('tvRemoteBtn'));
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
        get.href = (isExtension || isNewTab) ? 'https://islamicdevcoder.github.io/islamic-tv-os/get.html' : './get.html';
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
          if (tvPicker.found.some(function (t) { return t.ip === tv.ip; })) title.appendChild(el('span', 'pcs-badge is-found', L('في الشبكة الآن', 'On your network')));
          meta.appendChild(title);
          var sm = el('small', '', tv.ip + (tv.mac ? '  ·  ' + tv.mac : ''));
          sm.dir = 'ltr';
          meta.appendChild(sm);
          row.appendChild(meta);
          var act = el('div', 'pc-item-actions');
          var openB = actionBtn('pc-btn pc-btn-sm', 'remote', i18nText('tvRemoteBtn'));
          openB.addEventListener('click', function () {
            if (!launchTvStudio(tv.ip, tv.name, tv.mac)) toastMsg(L('عنوان IP غير صالح', 'Invalid IP address'));
          });
          act.appendChild(openB);
          if (hasTauri) {
            var wake = actionBtn('pc-btn-ghost pc-btn-sm', 'power', i18nText('wakeTv', L('إيقاظ التلفاز', 'Wake TV')));
            wake.title = L('إيقاظ التلفاز (Wake-on-LAN)', 'Wake TV (Wake-on-LAN)');
            setWakeState(wake, tv.ip);
            wake.addEventListener('click', function () { wakeSaved(tv); });
            act.appendChild(wake);
          }
          var del = el('button', 'pc-icon-btn pc-del');
          del.type = 'button';
          del.innerHTML = svg('trash');
          del.title = L('حذف', 'Remove');
          del.setAttribute('aria-label', del.title + ' — ' + (tv.name || tv.ip));
          del.addEventListener('click', function () {
            forgetTv(tv.ip);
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
        if (macIn && macIn.value.trim() && !cleanMac(macIn.value)) {
          err.textContent = i18nText('tvMacError');
          macIn.focus();
          return;
        }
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
      if (app && app.v54 && app.v54.activeRoom() === 'channels' && (!page || !app.v54.topModal())) app.v53.focusIfLost();
    }
    if (hasTauri && !window.__ISLAMIC_AUTO_SCANNED__) {
      window.__ISLAMIC_AUTO_SCANNED__ = true;
      setTimeout(function () { runAutoDiscover(true); }, 800);
    }

    setTimeout(function () {
      renderPcHub();
    }, 450);
    var langObs2 = new MutationObserver(function () {
      renderPcHub();
    });
    langObs2.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    // Another tab (or the phone Studio through the companion) changed the custom lists or saved TVs.
    window.addEventListener('storage', function (e) {
      if (!e || !e.key || e.key === 'itv.settings.fast' || e.key === 'itv.settings' || e.key === 'islamic-tv.settings') lockStudio();
      if (!e || !e.key || e.key === PC_CUSTOM_KEY) {
        var app = window.__ISLAMIC_APP__;
        if (app && app.applyLocalCustom) app.applyLocalCustom(loadPcCustom());
        renderStudio(true);
      }
      if (page && (!e || !e.key || e.key === PC_TVS_KEY || e.key === TV_IP_KEY)) updateTvList();
      else if (!page && (!e || e.key === PC_TVS_KEY)) renderTv();
    });
  }

  /* ═══════════════ 7. TV REMOTE & STUDIO PICKER (desktop app + browser extension, v5.4) */
  // Desktop (Tauri): local discovery and a TV view in the main app, under its own Back button.
  // Extension / web: zero permissions — the preferred TV IP is kept in localStorage and
  // http://<TV_IP>:8085/customize opens in a normal browser tab.
  var TV_IP_KEY = 'itv.tvStudio.ip';
  var isExtension = caps.isExtension || /^(chrome|moz|edge|safari-web)-extension:$/i.test(location.protocol || '');
  var tvPicker = { el: null, found: [], scanning: false, scanCount: null };
  var waking = {};

  // Respect local removals across saved caches and automatic discovery until the TV
  // is explicitly re-added by the user.
  function markForgotten(ip, removed) {
    var key = PC_TVS_KEY + '.forgotten.' + ip;
    try {
      if (removed) localStorage.setItem(key, '1');
      else if (removed === false) localStorage.removeItem(key);
      return localStorage.getItem(key) === '1';
    } catch (_) { return false; }
  }
  function persistTv(tv) {
    if (!hasTauri || !cleanMac(tv.mac)) return;
    invokeTauri('save_tv_mac', { host: tv.ip.split(':')[0], name: tv.name, mac: cleanMac(tv.mac) });
  }
  function mergeNativeTvs(records, discovered) {
    // Resolve all leases against the same snapshot. In a two-room swap the first
    // result must not overwrite the identity needed to match the second result.
    var saved = loadSavedTvs(), pref = preferredTvIp(), fresh = [], replacements = [];
    var claimed = {}, moved = {}, additions = [];
    records.forEach(function (r) {
      var ip = r && cleanTvIp(r.host || r.ip);
      if (!ip || markForgotten(ip) || claimed[ip]) return;
      var mac = cleanMac(r.mac);
      if (mac && moved[mac]) return;
      // The native cache can arrive after a live search. It must never undo it.
      if (!discovered && tvPicker.found.some(function (tv) { return tv.ip === ip || (mac && tv.mac === mac); })) return;
      var idx = mac ? saved.findIndex(function (tv) { return tv.mac === mac; }) : -1;
      if (idx < 0) idx = saved.findIndex(function (tv) {
        return tv.ip === ip && (!mac || !tv.mac);
      });
      var prev = saved[idx] || {};
      // The TV's own room name (set in its Studio) wins: addresses move between TVs, and early versions saved only "LG TV (address)".
      var own = discovered && r.name && !/^LG TV \(/.test(r.name) ? r.name : '';
      var prevName = prev.name && !/^LG TV \(/.test(prev.name) ? prev.name : '';
      var tv = { ip: ip, name: own || prevName || r.name || ('LG TV (' + ip + ')'), mac: mac || cleanMac(prev.mac) };
      claimed[ip] = true;
      if (mac) moved[mac] = true;
      if (idx < 0) additions.push(tv);
      else replacements[idx] = tv;
      if (discovered) {
        fresh.push(Object.assign({ version: r.version }, tv));
        if (mac) persistTv(tv);
      }
    });
    if (discovered) tvPicker.found = fresh;
    var result = [];
    saved.forEach(function (tv, i) {
      var next = replacements[i];
      if (!next && !claimed[tv.ip] && !(tv.mac && moved[tv.mac])) next = tv;
      if (next) result.push(next);
      if (tv.ip === pref && (!next || next.ip !== pref)) {
        try {
          if (next) localStorage.setItem(TV_IP_KEY, next.ip);
          else localStorage.removeItem(TV_IP_KEY);
        } catch (_) {}
      }
    });
    saveSavedTvs(result.concat(additions).slice(0, 12));
    window.dispatchEvent(new Event('itv:tvs-updated'));
    return fresh;
  }

  var discoveryPromise = null;
  function discoverNativeTvs() {
    if (discoveryPromise) return discoveryPromise;
    discoveryPromise = invokeTauri('discover_tvs').then(function (list) {
      return Array.isArray(list) ? list : invokeTauri('discover_lan_tvs');
    }).then(function (list) {
      return mergeNativeTvs(Array.isArray(list) ? list : [], true);
    });
    function resetDiscovery() { discoveryPromise = null; }
    discoveryPromise.then(resetDiscovery, resetDiscovery);
    return discoveryPromise;
  }
  function cleanTvIp(v) {
    var s = String(v || '').trim().replace(/[٠-٩۰-۹]/g, function (d) { return String(d.charCodeAt(0) & 15); })
      .replace(/٫/g, '.').replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '');
    var m = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})(?::(\d{1,5}))?$/);
    if (!m) return '';
    for (var i = 1; i <= 4; i++) if (+m[i] > 255) return '';
    if (m[5] && (+m[5] < 1 || +m[5] > 65535 || (hasTauri && +m[5] !== 8085))) return '';
    if (!(+m[1] === 10 || (+m[1] === 192 && +m[2] === 168) ||
        (+m[1] === 172 && +m[2] >= 16 && +m[2] <= 31))) return '';
    return [+m[1], +m[2], +m[3], +m[4]].join('.') + (m[5] && +m[5] !== 8085 ? ':' + (+m[5]) : '');
  }
  function preferredTvIp() {
    try { return cleanTvIp(localStorage.getItem(TV_IP_KEY)); } catch (_) { return ''; }
  }
  function cleanMac(v) {
    var s = String(v || '').trim().toUpperCase().replace(/-/g, ':');
    if (/^[0-9A-F]{12}$/.test(s)) s = s.match(/.{2}/g).join(':');
    if (/^(?:(?:00:){5}00|(?:FF:){5}FF)$/.test(s)) return '';
    return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(s) ? s : '';
  }
  function forgetTv(ip) {
    saveSavedTvs(loadSavedTvs().filter(function (x) { return x.ip !== ip; }));
    if (hasTauri) {
      markForgotten(ip, true);
      invokeTauri('forget_saved_tv', { host: ip.split(':')[0] });
    }
    tvPicker.found = tvPicker.found.filter(function (t) { return t.ip !== ip; });
    if (preferredTvIp() === ip) {
      try { localStorage.removeItem(TV_IP_KEY); } catch (_) {}
    }
  }
  function savedTv(ip) { return loadSavedTvs().filter(function (x) { return x.ip === ip; })[0] || null; }
  function rememberTv(ip, name, mac) {
    var prev = savedTv(ip);
    var address = cleanMac(mac) || (prev && prev.mac) || '';
    var list = loadSavedTvs().filter(function (x) { return x.ip !== ip && (!address || x.mac !== address); });
    var tv = { name: name || (prev && prev.name) || ('LG TV (' + ip + ')'), ip: ip, mac: address };
    list.unshift(tv);
    var stored = saveSavedTvs(list.slice(0, 12));
    if (stored) {
      try { localStorage.setItem(TV_IP_KEY, ip); } catch (_) {}
    } else toastMsg(i18nText('pcSaveError'));
    if (hasTauri) {
      tvPicker.found = tvPicker.found.filter(function (item) {
        if (item.ip === ip) { item.name = tv.name; item.mac = tv.mac; return true; }
        return !address || item.mac !== address;
      });
      markForgotten(ip, false);
      persistTv(tv);
    }
    window.dispatchEvent(new Event('itv:tvs-updated'));
    refreshHomeTvPill();
    return tv;
  }
  /** Wake-on-LAN through the desktop app (Tauri `wake_tv`); browsers have no way to send it. */
  function setWakeState(button, ip) {
    var busy = !!waking[ip];
    button.dataset.wakeIp = ip;
    button.disabled = busy;
    button.setAttribute('aria-busy', String(busy));
    button.querySelector('b,span').textContent = busy
      ? i18nText('tvWaking') : i18nText('wakeTv');
  }
  function syncWakeButtons(ip) {
    document.querySelectorAll('[data-wake-ip]').forEach(function (button) {
      if (button.dataset.wakeIp === ip) setWakeState(button, ip);
    });
  }
  function wakeTv(ip, selectedMac) {
    if (!hasTauri || !cleanTvIp(ip)) return Promise.resolve(null);
    if (waking[ip]) return waking[ip];
    var found = tvPicker.found.find(function (tv) { return tv.ip === ip; });
    var mac = cleanMac(selectedMac) || cleanMac(found && found.mac) || cleanMac((savedTv(ip) || {}).mac);
    if (!mac) { toastMsg(i18nText('tvMacFirst')); return Promise.resolve(null); }
    var host = ip.split(':')[0];
    // The native command normally returns within 20s. Bound a stalled IPC call too.
    var timer;
    var deadline = new Promise(function (resolve) {
      timer = setTimeout(function () { resolve({ timedOut: true }); }, 22000);
    });
    var request = invokeTauri('wake_tv', { host: host, mac: mac });
    waking[ip] = Promise.race([request, deadline]).then(function (res) {
      clearTimeout(timer);
      delete waking[ip];
      syncWakeButtons(ip);
      if (selectedMac) return res;
      if (res && res.reachable) {
        toastMsg(res.woken ? i18nText('tvWoke') : i18nText('tvOnline'));
      } else if (res && res.timedOut) {
        toastMsg(i18nText('tvWakeTimeout'));
      } else {
        toastMsg(i18nText('tvWakeError'));
      }
      return res;
    });
    syncWakeButtons(ip);
    return waking[ip];
  }

  /*
   * The computer's New Tab has a visible path to the TV before first pairing.
   * Browsers use the TV's own page in a regular tab without extension permissions.
   * The desktop app keeps #dt-tv-btn. Touch layouts already have their own shortcut.
   */
  function homeTvIp() {
    var ip = cleanTvIp(preferredTvIp());
    if (ip) return ip;
    var first = loadSavedTvs()[0];
    return first ? cleanTvIp(first.ip) : '';
  }
  function refreshHomeTvPill() {
    if (isAndroidPhone || isDesktop || hasTauri || isWallpaper || isTvScreen()) return;
    var pills = document.querySelector('#room-home .tb-pills');
    if (!pills) return;
    var pill = document.getElementById('home-tv-pill');
    if (!DT) {
      if (pill && pill.parentNode) pill.parentNode.removeChild(pill);
      return;
    }
    var label = i18nText('tvRemoteBtn', 'TV Remote');
    if (!pill) {
      pill = document.createElement('button');
      pill.type = 'button';
      pill.id = 'home-tv-pill';
      pill.className = 'pill-btn dt-pill home-tv-pill';
      pill.setAttribute('data-focusable', '');
      pill.setAttribute('data-zone', 'header');
      pill.setAttribute('data-action', 'openHomeTv');
      pill.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6.5" width="18" height="12" rx="2"></rect><path d="M8.5 3 12 6.5 15.5 3M8 21.5h8"></path></svg><span class="tv-caption" aria-hidden="true"></span><span class="tip"></span>';
      pills.insertBefore(pill, pills.firstChild);
      var v53 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53;
      if (v53 && typeof v53.invalidateFocus === 'function') v53.invalidateFocus();
    }
    pill.querySelector('.tip').textContent = label;
    pill.querySelector('.tv-caption').textContent = i18nText('nav.tv');
    pill.setAttribute('aria-label', label);
    pill.title = label;
  }
  function openHomeTv() {
    tvPicker.intent = '';
    var ip = homeTvIp();
    if (!ip || loadSavedTvs().length > 1) { openTvPicker(false); return; }
    launchTvStudio(ip, (savedTv(ip) || {}).name);
  }
  function launchTvStudio(ip, name, mac) {
    var clean = cleanTvIp(ip);
    if (!clean) return false;
    var native = hasTauri || !!window.__TAURI_INTERNALS__;
    if (native && (!window.IslamicTvPane || !window.IslamicTvPane.open)) {
      toastMsg(i18nText("pcs.Couldn't open the remote right now"));
      return false;
    }
    var target = rememberTv(clean, name, mac);
    var host = clean.indexOf(':') >= 0 ? clean : (clean + ':8085');
    // v6.4 phone shell: an intent such as "tab=remote" opens the Studio on that tab (it asks before any change).
    var intent = tvPicker.intent || '';
    // Only the picker opened for this intent (or the direct open) may use it: a dismissed picker's intent never
    // rides along with a later, unrelated open.
    if (intent && !tvPicker.intentNow && !(tvPicker.el && tvPicker.el.classList.contains('is-open'))) intent = '';
    tvPicker.intent = '';
    tvPicker.intentNow = false;
    if (native) {
      window.IslamicTvPane.open({
        ip: clean, name: target.name, mac: target.mac,
        wake: function () { return wakeTv(clean, target.mac); },
        choose: function (moved) {
          tvPicker.intent = '';
          if (moved) tvPicker.found = [];
          openTvPicker(true);
        }
      });
    } else {
      var url = 'http://' + host + '/customize#' + (intent || 'tab=remote');
      try { window.open(url, '_blank', 'noopener'); }
      catch (_) { toastMsg(i18nText("pcs.Couldn't open the remote right now")); return false; }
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
  /** The list also draws itself again when a saved TV or a search arrives, so the chosen button is found again. */
  function renderTvPicker() {
    var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54, cur = app && app.focused && app.focused();
    var action = cur && cur.closest('#tvp-body') && cur.dataset.action, arg = action && cur.dataset.arg;
    var row = action && cur.closest('.tvp-row'), mac = row && row.dataset.mac;
    var nativeFocus = cur && cur === document.activeElement;
    var rowIndex = DT && row && nativeFocus ? [].indexOf.call(row.parentNode.children, row) : -1;
    drawTvPicker();
    if (!action || (DT && app.topModal() !== tvPicker.el)) return;
    if (cur.isConnected) {
      // Search results can insert several rows above the live address form.
      if (DT && nativeFocus && app.isUsable(cur)) app.setFocus(cur);
      return;
    }
    var again = Array.from(document.querySelectorAll('#tvp-body [data-action="' + action + '"]')).find(function (b) {
      var group = b.closest('.tvp-row');
      return mac && group ? group.dataset.mac === mac : b.dataset.arg === arg;
    });
    // If a row disappeared, stay nearby without priming another Remove action.
    if (!again && rowIndex >= 0) {
      var remaining = tvPicker.el.querySelectorAll('.tvp-tv');
      again = remaining[Math.min(rowIndex, remaining.length - 1)] || document.getElementById('tvp-name');
    }
    if (again && app.isUsable(again)) {
      app.setFocus(again, { noScroll: !DT || !nativeFocus });
      if (nativeFocus) again.focus({ preventScroll: true });
    }
  }
  function drawTvPicker() {
    var m = ensureTvPicker();
    if (!m) return;
    var title = document.getElementById('tvp-title');
    var sub = document.getElementById('tvp-sub');
    var close = document.getElementById('tvp-close');
    title.textContent = i18nText('tvRemoteBtn', 'TV Remote');
    sub.textContent = i18nText(hasTauri ? 'tvStudioHint' : 'tvAddressHint');
    close.setAttribute('aria-label', i18nText('tvClose', 'Close'));
    var body = document.getElementById('tvp-body');
    // Desktop: a search that ends while someone types keeps the form they are in, caret and all.
    var draft = DT ? body.querySelector('.tvp-manual') : null;
    // An untouched form steps aside once the search has found a TV.
    if (draft && !tvPicker.manual && (tvPicker.found.length || loadSavedTvs().length) && !draft.contains(document.activeElement) &&
        Array.from(draft.querySelectorAll('input')).every(function (n) { return !n.value; })) draft = null;
    Array.from(body.children).forEach(function (n) { if (!draft || (n !== draft && n.id !== 'tvp-err')) n.remove(); });

    if (hasTauri) {
      var scanRow = document.createElement('div');
      scanRow.className = 'tvp-scan';
      var scan = tvpButton('set-btn tvp-scan-btn', 'tvpScan', null, i18nText('discoverTvs', 'Discover TVs'));
      if (tvPicker.scanning) scan.disabled = true;
      scanRow.appendChild(scan);
      var st = document.createElement('small');
      st.className = 'tvp-status';
      st.setAttribute('role', 'status');
      if (tvPicker.scanning) st.textContent = i18nText('tvScanning', 'Scanning your network…');
      else if (tvPicker.scanCount !== null) st.textContent = tvPicker.scanCount
        ? i18nText('tvFound', 'Found {n} TV(s)').split('{n}').join(num(tvPicker.scanCount))
        : i18nText('tvNoneFound', 'No TV found — enter its address manually');
      scanRow.appendChild(st);
      body.insertBefore(scanRow, draft);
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
        if (DT) { list.appendChild(tvRow(tv, label, meta)); return; }
        if (!(hasTauri && mac)) { list.appendChild(tvpButton('tvp-tv', 'tvpOpen', tv.ip, label, meta)); return; }
        var row = document.createElement('div');
        row.className = 'tvp-row';
        row.appendChild(tvpButton('tvp-tv', 'tvpOpen', tv.ip, label, meta));
        var wake = tvpButton('set-btn tvp-wake', 'tvpWake', tv.ip, i18nText('wakeTv', 'Wake TV'));
        setWakeState(wake, tv.ip);
        row.appendChild(wake);
        list.appendChild(row);
      });
      body.insertBefore(list, draft);
    }
    // (v6.1) an empty list shows one input label below, not the same instruction twice
    if (DT) {
      // With a TV in the list, typing an address is the exception: it waits behind one button.
      if (rows.length && !draft && !tvPicker.manual) {
        body.appendChild(tvpButton('set-btn tvp-add', 'tvpAdd', null, i18nText('pcs.Add another TV manually')));
        var add53 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53;
        if (add53) add53.invalidateFocus();
        return;
      }
      if (!draft) body.appendChild(tvForm());
      labelTvForm(draft || body.querySelector('.tvp-full'));
      body.querySelector('.tvp-label').textContent = i18nText(rows.length ? 'pcs.Add another TV manually' : 'pcs.Enter your TV address');
      var app53 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53;
      if (app53) app53.invalidateFocus();
      return;
    }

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
    input.placeholder = phText(i18nText('tvIpPh', 'TV IP address (192.168.1.x)'));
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
      input.addEventListener('input', function () { macIn.value = (savedTv(cleanTvIp(input.value)) || {}).mac || ''; });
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
  /* On a computer this window is the only TV screen, so it also names, wakes and forgets TVs. */
  function tvRow(tv, label, meta) {
    var row = document.createElement('div');
    row.className = 'tvp-row';
    row.dataset.mac = cleanMac(tv.mac);
    var open = tvpButton('tvp-tv', 'tvpOpen', tv.ip, label, meta);
    open.title = i18nText('tvRemoteBtn');
    if (tvPicker.found.some(function (t) { return t.ip === tv.ip; })) {
      var badge = document.createElement('span');
      badge.className = 'pcs-badge is-found';
      badge.textContent = i18nText('pcs.On your network');
      open.insertBefore(badge, open.lastChild);
    }
    var cue = document.createElement('span');
    cue.className = 'tvp-cue';
    cue.textContent = i18nText('pn.open');
    open.appendChild(cue);
    row.appendChild(open);
    if (hasTauri) {
      var wake = tvpButton('set-btn tvp-wake', 'tvpWake', tv.ip, i18nText('wakeTv'));
      setWakeState(wake, tv.ip);
      row.appendChild(wake);
    }
    var del = tvpButton('set-btn tvp-forget', 'tvpForget', tv.ip, i18nText('pcs.Remove'));
    del.setAttribute('aria-label', i18nText('pcs.Remove') + ' — ' + (tv.name || tv.ip));
    row.appendChild(del);
    return row;
  }
  function labelTvForm(form) {
    form.lang = document.documentElement.lang;
    var labels = [i18nText('pcs.TV name (e.g. Living Room)'), i18nText('pcs.TV IP address'),
      i18nText('tvMacLabel', 'TV MAC address (optional, for Wake TV)')];
    form.querySelectorAll('.tvp-field span').forEach(function (span, i) { span.textContent = labels[i]; });
    form.querySelector('.tvp-go b').textContent = i18nText('pcs.Save & Open');
  }
  function tvForm() {
    var box = document.createDocumentFragment(), form = document.createElement('form'), lab = document.createElement('p');
    form.className = 'tvp-manual tvp-full' + (hasTauri ? ' has-mac' : '');
    lab.className = 'tvp-label';
    form.appendChild(lab);
    var go = tvpButton('set-btn is-on tvp-go', 'tvpManual', null, '');
    var fields = [['tvp-name'], ['tvp-ip', '192.168.1.x']];
    // MAC: optional, lets the app wake a TV that is fully off (Wake-on-LAN).
    if (hasTauri) fields.push(['tvp-mac', 'AA:BB:CC:DD:EE:FF']);
    fields = fields.map(function (f) {
      var box = document.createElement('label'), input = document.createElement('input');
      box.className = 'tvp-field';
      box.appendChild(document.createElement('span'));
      input.id = f[0];
      input.className = 'pc-input tvp-input';
      if (f[1]) { input.placeholder = f[1]; input.dir = 'ltr'; }
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('data-focusable', '');
      input.setAttribute('data-zone', 'tvp');
      input.setAttribute('data-action', 'tvpFocusInput');
      box.appendChild(input);
      form.appendChild(box);
      return input;
    });
    fields[1].inputMode = 'decimal';
    // Never carry a suggested room or wake address to a different TV.
    [fields[0], fields[2]].forEach(function (field) {
      if (field) field.addEventListener('input', function () { delete field.dataset.suggestion; });
    });
    fields[1].addEventListener('input', function () {
      var known = savedTv(cleanTvIp(fields[1].value)) || {};
      [fields[0], fields[2]].forEach(function (field, i) {
        if (!field || (field.value && field.value !== field.dataset.suggestion)) return;
        field.value = field.dataset.suggestion = (i ? known.mac : known.name) || '';
      });
    });
    fields.forEach(function (input, i) {
      if (i) {
        input.setAttribute('aria-describedby', 'tvp-err');
        input.addEventListener('input', function () {
          if (input.hasAttribute('aria-invalid')) tvFormError();
        });
      }
      input.addEventListener('keydown', function (ev) {
        var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
        if (ev.isComposing || ev.keyCode === 229) return;
        if (ev.key === 'Enter') { ev.preventDefault(); submitManual(); return; }
        if (['Escape', 'ArrowDown', 'ArrowUp'].indexOf(ev.key) < 0 || !app) return;
        ev.preventDefault();
        ev.stopPropagation();
        input.blur();
        if (ev.key === 'Escape') {
          if (ev.repeat) return;
          closeTvPicker();
          return;
        }
        var next = ev.key === 'ArrowDown' ? fields[i + 1] || go : fields[i - 1] || document.getElementById('tvp-close');
        app.setFocus(next);
        next.focus({ preventScroll: true });
      });
    });
    form.appendChild(go);
    form.addEventListener('submit', function (ev) { ev.preventDefault(); submitManual(); });
    box.appendChild(form);
    var err = document.createElement('small');
    err.className = 'tvp-err';
    err.id = 'tvp-err';
    err.setAttribute('role', 'status');
    box.appendChild(err);
    return box;
  }
  /** Wake needs the TV's MAC: without one, open the form on that TV with the caret in the missing field. */
  function askMac(ip) {
    if (!document.getElementById('tvp-name')) { tvPicker.manual = true; renderTvPicker(); }
    tvFormError();
    var tv = savedTv(ip) || tvPicker.found.filter(function (t) { return t.ip === ip; })[0] || {};
    var label = document.getElementById('tvp-name');
    label.value = label.dataset.suggestion = tv.name || '';
    document.getElementById('tvp-ip').value = ip;
    var mac = document.getElementById('tvp-mac');
    mac.value = '';
    mac.focus();
    toastMsg(i18nText('pcs.Add the TV MAC address in the form below to enable Wake'));
  }
  function tvFormError(input, key) {
    if (DT) {
      var old = document.querySelector('#tvp-body [aria-invalid]');
      if (old) old.removeAttribute('aria-invalid');
      if (input) input.setAttribute('aria-invalid', 'true');
    }
    formStatus(document.getElementById('tvp-err'), key, key === 'tvInvalidIp' ? 'Enter a valid local IPv4 address' : '');
    if (input) input.focus();
  }
  function submitManual() {
    var input = document.getElementById('tvp-ip');
    var ip = cleanTvIp(input ? input.value : '');
    if (!ip) return tvFormError(input, 'tvInvalidIp');
    var macEl = document.getElementById('tvp-mac');
    if (macEl && macEl.value.trim() && !cleanMac(macEl.value)) return tvFormError(macEl, 'tvMacError');
    tvFormError();
    var nameEl = document.getElementById('tvp-name');
    if (!launchTvStudio(ip, nameEl ? nameEl.value.trim() : '', macEl ? macEl.value : '')) return;
    var saved = savedTv(ip);
    if (nameEl && saved && !hasTauri) toastMsg(i18nText('pcs.TV saved: ', 'TV saved: ') + saved.name);
    closeTvPicker();
  }
  function closeTvPicker() {
    var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
    if (app && tvPicker.el) app.closeModal(tvPicker.el);
  }
  function scanTvs() {
    if (!hasTauri || tvPicker.scanning) return;
    tvPicker.scanning = true;
    renderTvPicker();
    discoverNativeTvs().then(function (list) {
      tvPicker.scanning = false;
      tvPicker.found = list;
      tvPicker.scanCount = list.length;
      if (tvPicker.el && tvPicker.el.classList.contains('is-open')) {
        renderTvPicker();
        var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
        if (DT && (!app || app.topModal() !== tvPicker.el ||
            (tvPicker.el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT'))) return;
        var cur = app && app.focused();
        if (cur && tvPicker.el.contains(cur) && cur.dataset.action !== 'tvpScan' && app.isUsable(cur)) return;
        var first = tvPicker.el.querySelector('.tvp-tv') || document.getElementById('tvp-ip');
        if (app && first) {
          app.setFocus(first);
          if (DT) first.focus({ preventScroll: true });
        }
      }
    });
  }
  function openTvPicker(autoScan) {
    var app = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v54;
    var m = ensureTvPicker();
    if (!app || !m) return;
    if (DT) { document.getElementById('tvp-body').textContent = ''; tvPicker.manual = false; } // a new visit starts with an empty form
    renderTvPicker();
    app.openModal(m);
    if (autoScan && hasTauri && !tvPicker.found.length) scanTvs();
    // Follow the modal's first frame. In an extension the browser otherwise
    // keeps typing into the previous page, even with the field highlighted.
    if (DT) requestAnimationFrame(function () {
      if (app.topModal() !== m || m.contains(document.activeElement)) return;
      var first = app.focused();
      if (first && m.contains(first) && app.isUsable(first)) first.focus({ preventScroll: true });
    });
  }
  function initTvStudioAccess() {
    if (isTvScreen()) return;
    var app = window.__ISLAMIC_APP__;
    var v53 = app && app.v53;
    if (!v53 || typeof v53.registerActions !== 'function') return;
    v53.registerActions({
      openTvStudio: function () { tvPicker.intent = ''; openTvPicker(hasTauri); },
      // One tap from the phone shell: the remembered TV opens straight away, otherwise the picker asks once.
      openTvRemote: function (intent) {
        intent = String(intent || '');
        tvPicker.intent = /^[a-z0-9=&_-]{1,80}$/.test(intent) ? intent : 'tab=remote';
        var known = hasTauri ? '' : preferredTvIp();
        tvPicker.intentNow = !!known;
        if (known && launchTvStudio(known, (savedTv(known) || {}).name)) return;
        tvPicker.intentNow = false;
        openTvPicker(hasTauri);
      },
      tvpScan: function () { scanTvs(); },
      tvpOpen: function (ip) {
        var tv = tvPicker.found.concat(loadSavedTvs()).filter(function (t) { return t.ip === ip; })[0];
        if (launchTvStudio(ip, tv && tv.name, tv && tv.mac)) closeTvPicker();
      },
      tvpManual: function () { submitManual(); },
      tvpWake: function (ip) {
        var found = tvPicker.found.filter(function (t) { return t.ip === ip; })[0];
        if (DT && !cleanMac(found && found.mac) && !cleanMac((savedTv(ip) || {}).mac)) askMac(ip);
        else wakeTv(ip);
      },
      tvpAdd: function () {
        tvPicker.manual = true;
        renderTvPicker();
        document.getElementById('tvp-name').focus();
      },
      tvpForget: function (ip) {
        var name = (savedTv(ip) || {}).name || ip;
        forgetTv(ip);
        renderTvPicker();
        toastMsg(i18nText('pcs.Removed: ', 'Removed: ') + name);
        app.v53.focusIfLost();
      },
      openHomeTv: function () { openHomeTv(); },
      tvpFocusInput: function (_, el) { if (el && typeof el.focus === 'function') el.focus(); }
    });
    // Re-translate an open picker and desktop header pills on language change.
    new MutationObserver(function () {
      if (tvPicker.el && tvPicker.el.classList.contains('is-open')) renderTvPicker();
      syncDesktopPillLabels();
      refreshHomeTvPill();
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  }
  if (!isAndroidPhone && !isTvScreen() && !isWallpaper) {
    window.__ISLAMIC_TV_STUDIO__ = { open: function () { openTvPicker(hasTauri); }, isExtension: isExtension };
  }

  function bootDesktopModes() {
    // The transport precedes the book, so Chromium 68 cannot select it from
    // #book.is-hifz-hidden with a sibling or parent selector.
    var book = document.getElementById('book'), room = document.getElementById('room-mushaf');
    if (book && room) {
      var syncMask = function () { room.classList.toggle('hifz-mask-active', book.classList.contains('is-hifz-hidden')); };
      new MutationObserver(syncMask).observe(book, { attributes: true, attributeFilter: ['class'] });
      syncMask();
    }
    initChannelLabels();
    if (isTvScreen()) return;
    if (isWallpaper) { initWallpaper(); return; }
    if (isAndroidPhone) {
      initPcHub();
      return;
    }
    initTvStudioAccess();
    refreshHomeTvPill();
    // A TV address saved in another tab (e.g. Settings in a second New Tab) shows the pill here too.
    window.addEventListener('storage', function (e) { if (!e || e.key === TV_IP_KEY || e.key === PC_TVS_KEY) refreshHomeTvPill(); });
    initPlatformsPill();
    initDesktopSettings();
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
