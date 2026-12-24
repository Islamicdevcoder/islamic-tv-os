/* Islamic TV OS · The live wallpaper behind the desktop icons (desktop app only, see desktop-app/src-tauri/src/backdrop.rs).
   The app sends the settings; nobody can click here, so the controls never show. */
(function () {
  'use strict';
  var core = window.__TAURI__ && window.__TAURI__.core, last = {};
  document.documentElement.classList.add('wp-live');
  window.ItvWallpaper = function (values) {
    Object.keys(values).forEach(function (name) {
      var now = JSON.stringify(values[name]); // `home` is an object: the app's own city and calculation
      if (last[name] === now) return;
      last[name] = now;
      window.WallpaperSky.host(name, values[name]);
    });
  };
  // Shown only once the first card has faded in. The app starts over if this never comes.
  function drawn() {
    if (!Object.keys(last).length || !document.querySelector('#wp')) return false;
    if (document.documentElement.classList.contains('wp-tv-on')) return !!document.querySelector('#pc-text').textContent;
    var card = document.querySelector('#wp .wp-card');
    return !!document.querySelector('#wp .wp-strip li') && !!document.querySelector('#wp .wp-text').textContent &&
      !card.classList.contains('is-out') && getComputedStyle(card).opacity > .99;
  }
  function ready() {
    if (!drawn()) { setTimeout(ready, 100); return; }
    document.fonts.ready.then(function () { setTimeout(function () { if (drawn()) core.invoke('backdrop_drawn'); else ready(); }, 300); });
  }
  if (core) ready();
})();
