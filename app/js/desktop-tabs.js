/* ═══════════════════════════════════════════════════════════════════════
   Islamic TV OS · computer pages
   Runs in the desktop app, the browser extension and the web version on a computer. The sections themselves come
   from sections.js; this file adds what only a computer's page has room for, and marks the page (window.DesktopTabs)
   so that content customisation lives on a page of Settings (desktop-modes.js) instead of under the channels.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var caps = window.TvBridge && window.TvBridge.getPlatformCapabilities ? window.TvBridge.getPlatformCapabilities() : {};
  var layout = window.__ITV_LAYOUT__;
  if (caps.isRootedLg || caps.isNonRootedLg || caps.isAndroidTv || caps.isAndroidPhone || caps.isWallpaper) return;
  if (layout && (layout.isTvPlatform() || layout.isTouchLayout())) return;

  // Recitations: the whole surah index is on the page (app.js renderPlayer fills it).
  var list = document.getElementById('audio-listen');
  var title = document.createElement('h2'), label = document.createElement('span'), index = document.createElement('div');
  title.className = 'sec-title';
  label.setAttribute('data-i18n', 'surahIndex');
  label.textContent = window.IslamicI18n ? window.IslamicI18n.t('surahIndex') : '';
  title.appendChild(label);
  index.id = 'pl-all';
  index.className = 'pl-all';
  list.appendChild(title);
  list.appendChild(index);

  document.body.classList.add('pc-page');
  window.DesktopTabs = {};
})();
