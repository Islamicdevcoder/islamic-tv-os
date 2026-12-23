/* Islamic TV OS · Desktop app: the button that opens the live wallpaper's settings (added by tools/build_desktop.py). */
(function () {
  'use strict';
  var core = window.__TAURI__ && window.__TAURI__.core, root = document.documentElement;
  if (!core) return;
  function label() { var I = window.IslamicI18n; return I && I.t ? I.t('dtWallpaper') : 'Wallpaper settings'; }
  function name(btn) {
    btn.title = label();
    btn.setAttribute('aria-label', btn.title);
    btn.querySelector('.tip').textContent = btn.title;
  }
  function sync() {
    var before = document.getElementById('dt-tray-btn');
    if (!before) { setTimeout(sync, 120); return; } // desktop-modes.js draws its buttons first
    core.invoke('wallpaper_ready').then(function (ready) {
      var btn = document.getElementById('dt-wall-btn');
      if (btn) { btn.hidden = !ready; return; }
      if (!ready) return;
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'dt-wall-btn';
      btn.className = 'pill-btn dt-pill';
      btn.setAttribute('data-focusable', '');
      btn.setAttribute('data-zone', 'header');
      btn.setAttribute('data-action', 'dtWallpaper');
      btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"></rect><path d="M3 14l5-4.500 4 3.500 3-2.500 6 4.500M9 21h6M12 17v4"></path></svg><span class="tip"></span>';
      before.parentNode.insertBefore(btn, before);
      name(btn);
      var v53 = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53, open = function () { core.invoke('open_wallpaper_settings', { title: label() }).catch(function () {}); };
      if (v53 && v53.registerActions) { v53.registerActions({ dtWallpaper: open }); v53.invalidateFocus(); } else btn.addEventListener('click', open);
    }).catch(function () {});
  }
  sync();
  window.addEventListener('focus', sync);
  new MutationObserver(function () { var b = document.getElementById('dt-wall-btn'); if (b) name(b); }).observe(root, { attributes: true, attributeFilter: ['lang'] });
})();
