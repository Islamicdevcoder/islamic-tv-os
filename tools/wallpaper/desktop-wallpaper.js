/* Islamic TV OS · Desktop app on Windows: the live wallpaper's button in the top bar and its switch in Settings
   (added by tools/build_desktop.py). */
(function () {
  'use strict';
  var core = window.__TAURI__ && window.__TAURI__.core, events = window.__TAURI__ && window.__TAURI__.event;
  var root = document.documentElement, state = null, busy = false;
  if (!core) return;
  function T(key, other) { var I = window.IslamicI18n, v = I && I.t ? I.t(key) : ''; return v && v !== key ? v : other; }
  function app() { return window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53; }
  function label() { return T('dtWallpaper', 'Wallpaper settings'); }
  function open() { core.invoke('open_wallpaper_settings', { title: label() }).catch(function () {}); }
  function name(btn) {
    btn.title = label();
    btn.setAttribute('aria-label', btn.title);
    btn.querySelector('.tip').textContent = btn.title;
  }

  function addButton() {
    var before = document.getElementById('dt-tray-btn');
    if (!before) { setTimeout(addButton, 120); return; } // desktop-modes.js draws its buttons first
    if (document.getElementById('dt-wall-btn')) return;
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'dt-wall-btn';
    btn.className = 'pill-btn dt-pill';
    btn.setAttribute('data-focusable', '');
    btn.setAttribute('data-zone', 'header');
    btn.setAttribute('data-action', 'dtWallpaper');
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"></rect><path d="M3 14l5-4.500 4 3.500 3-2.500 6 4.500M9 21h6M12 17v4"></path></svg><span class="tip"></span>';
    before.parentNode.insertBefore(btn, before);
    name(btn);
    if (app()) { app().registerActions({ dtWallpaper: open, dtLiveWallpaper: toggle }); app().invalidateFocus(); } else btn.addEventListener('click', open);
    home();
  }

  /* The switch beside the other desktop choices. Settings redraws its rows, so it is put back each time. */
  function addSwitch() {
    var list = document.getElementById('set-desktop'), btn = document.getElementById('set-live-wallpaper');
    if (!list || list.contains(btn)) return;
    btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'set-live-wallpaper';
    btn.className = 'set-btn';
    btn.setAttribute('data-focusable', '');
    btn.setAttribute('data-zone', 'set');
    btn.setAttribute('data-action', 'dtLiveWallpaper');
    btn.setAttribute('role', 'switch');
    btn.appendChild(document.createElement('span'));
    btn.appendChild(document.createElement('small'));
    list.insertBefore(btn, list.querySelector('[data-action="dtKeyboardHelp"]'));
    draw();
    if (app()) app().invalidateFocus();
  }
  function draw() {
    var btn = document.getElementById('set-live-wallpaper');
    if (!btn || !state) return;
    var text = window.WallpaperLive(state);
    btn.disabled = busy;
    btn.title = text.note;
    btn.classList.toggle('is-on', state.on);
    btn.setAttribute('aria-checked', String(state.on));
    btn.firstChild.textContent = text.label;
    btn.lastChild.textContent = state.on ? T('dtEnabled', 'On') : T('offState', 'Off');
  }
  function toggle() {
    if (busy || !state) return;
    busy = true; draw();
    core.invoke('show_wallpaper', { on: !state.on }).then(function (now) { state = now; }, function () {
      if (app() && app().toast) app().toast(T('dtSaveError', 'Could not save the desktop preference.'), 5000);
    }).then(function () { busy = false; draw(); });
  }
  /* The wallpaper follows the app's city and prayer calculation, and starts in its language. */
  var told = '';
  function home() {
    var a = window.__ISLAMIC_APP__, times = a && a.wallpaper && a.wallpaper.times(), text = JSON.stringify(times);
    if (!times || text === told) return;
    told = text;
    core.invoke('wallpaper_home', { times: times }).catch(function () { told = ''; }); // tried again at the next change or focus
  }
  function refresh() {
    return core.invoke('wallpaper_state').then(function (now) { state = now; draw(); return now; });
  }

  refresh().then(function (now) {
    if (!now.supported) return;
    addButton();
    addSwitch();
    (function start() { // the saved settings are read after this script runs
      var a = window.__ISLAMIC_APP__;
      if (a && a.whenFamilyReady) a.whenFamilyReady(home); else setTimeout(start, 120);
    })();
    window.addEventListener('itv:saved', function () { setTimeout(home, 0); });
    new MutationObserver(addSwitch).observe(document.getElementById('settings-body') || document.body, { childList: true, subtree: true });
    new MutationObserver(function () { var b = document.getElementById('dt-wall-btn'); if (b) name(b); draw(); home(); }).observe(root, { attributes: true, attributeFilter: ['lang'] });
    window.addEventListener('focus', function () { home(); refresh().catch(function () {}); });
    window.addEventListener('blur', home);
    if (events) events.listen('desktop:prefs-changed', function () { refresh().catch(function () {}); }).catch(function () {}); // the tray menu
  }).catch(function () {});
})();
