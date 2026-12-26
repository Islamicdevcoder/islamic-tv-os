/* Islamic TV OS · Desktop app on Windows: the live wallpaper's button in the top bar and its switch in Settings
   (added by tools/build_desktop.py). */
(function () {
  'use strict';
  var core = window.__TAURI__ && window.__TAURI__.core, events = window.__TAURI__ && window.__TAURI__.event;
  var root = document.documentElement, state = null, busy = false, options, revision = 0;
  if (!core) return;
  function T(key, other) { var I = window.IslamicI18n, v = I && I.t ? I.t(key) : ''; return v && v !== key ? v : other; }
  function app() { return window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53; }
  function label() { return T('dtWallpaper', 'Wallpaper settings'); }
  function open() { options.open(document.getElementById('dt-wall-btn')); }
  function tray() {
    core.invoke('take_wallpaper_request').then(function (requested) { if (requested) options.open(); }).catch(function () {});
  }
  function name(btn) {
    btn.title = label();
    btn.setAttribute('aria-label', btn.title);
    btn.setAttribute('aria-haspopup', 'dialog');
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
    app().registerActions({
      dtWallpaper: open,
      dtLiveWallpaper: toggle,
      dtWallpaperOptions: function () { options.open(document.getElementById('set-wall-options')); }
    });
    app().invalidateFocus();
    home();
  }

  /* The switch beside the other desktop choices. Settings redraws its rows, so it is put back each time. */
  function addSwitch() {
    var list = document.getElementById('set-desktop'), btn = document.getElementById('set-live-wallpaper');
    if (!list) return;
    if (!list.querySelector('#set-wall-options')) {
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.id = 'set-wall-options';
      edit.className = 'set-btn';
      edit.setAttribute('data-focusable', '');
      edit.setAttribute('data-zone', 'set');
      edit.setAttribute('data-action', 'dtWallpaperOptions');
      edit.setAttribute('aria-haspopup', 'dialog');
      edit.textContent = label();
      list.insertBefore(edit, list.contains(btn) ? btn : list.querySelector('[data-action="dtKeyboardHelp"]'));
      if (app()) app().invalidateFocus();
    }
    if (list.contains(btn)) return;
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
  function show(on) {
    if (busy) return Promise.reject();
    busy = true; revision++; draw();
    return core.invoke('show_wallpaper', { on: on }).then(function (now) {
      state = now;
      busy = false; draw();
    }, function (error) { busy = false; draw(); throw error; });
  }
  function toggle() {
    if (busy || !state) return;
    show(!state.on).catch(function () {
      if (app() && app().toast) app().toast(T('dtSaveError', 'Could not save the desktop preference.'), 5000);
    });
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
    if (busy) return Promise.resolve(state);
    var id = ++revision;
    return core.invoke('wallpaper_state').then(function (now) {
      if (id !== revision) return state;
      var changed = JSON.stringify(now) !== JSON.stringify(state);
      state = now;
      if (changed) draw();
      if (options) options.update(changed);
      return now;
    });
  }
  function check() {
    refresh().catch(function () {});
  }

  refresh().then(function (now) {
    if (!now.supported) return;
    options = window.WallpaperOptions({
      invoke: function (command, args) { return core.invoke(command, args); },
      state: function () { return state; }, show: show, refresh: check
    });
    addButton();
    addSwitch();
    (function start() { // the saved settings are read after this script runs
      var a = window.__ISLAMIC_APP__;
      if (a && a.whenFamilyReady) a.whenFamilyReady(home); else setTimeout(start, 120);
    })();
    window.addEventListener('itv:saved', function () { setTimeout(home, 0); });
    new MutationObserver(addSwitch).observe(document.getElementById('settings-body') || document.body, { childList: true, subtree: true });
    new MutationObserver(function () {
      var b = document.getElementById('dt-wall-btn'), edit = document.getElementById('set-wall-options');
      if (b) name(b);
      if (edit) edit.textContent = label();
      draw(); home(); options.update(true);
    }).observe(root, { attributes: true, attributeFilter: ['lang'] });
    window.addEventListener('focus', function () { home(); check(); });
    window.addEventListener('blur', home);
    if (events) {
      events.listen('desktop:prefs-changed', check).catch(function () {});
      events.listen('desktop:wallpaper-settings', tray).then(tray, tray);
    }
  }).catch(function () {});
})();
