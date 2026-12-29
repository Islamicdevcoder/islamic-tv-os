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

  // Focus moves between tabs before Enter opens one. Announce the open
  // section independently of the keyboard cursor, including Quran's two views.
  function markCurrentSection() {
    var current = document.querySelector('#dock [aria-current]');
    var active = document.querySelector('#dock .dock-tab.is-active');
    if (current === active) return;
    if (current) current.removeAttribute('aria-current');
    if (active) active.setAttribute('aria-current', 'page');
  }
  markCurrentSection();
  window.addEventListener('itv:room', markCurrentSection);

  // Enter uses the app's spatial cursor. Keep it in step with native Tab focus,
  // including when a keyboard user comes in from the browser's address bar.
  function navigation() {
    var app = window.__ISLAMIC_APP__;
    if (!app || !app.v54 || document.documentElement.classList.contains('is-mobile-portrait') ||
        (window.FamilySync && window.FamilySync.isOpen())) return null;
    return app.v54;
  }
  function dialog(nav) {
    return nav.topModal() || document.querySelector('#masjid-overlay.is-open, #dhikr-focus.is-open') ||
      document.querySelector('#night-dim-overlay.is-open');
  }
  function inPage(el, layer) {
    return layer ? layer.contains(el) : !!el.closest('.room.is-active, #dock, #global-np, #iftar-dua');
  }
  document.addEventListener('focusin', function (event) {
    var el = event.target, nav = navigation();
    if (!nav || !el.matches || !el.matches('[data-focusable]') || el === nav.focused()) return;
    if (inPage(el, dialog(nav)) && nav.isUsable(el)) nav.setFocus(el, { noScroll: true });
  });

  // Keep horizontal navigation inside the Content tablist. The spatial
  // search can otherwise jump to Back or a list action at either end.
  document.addEventListener('keydown', function (event) {
    if (!/^(ArrowLeft|ArrowRight|Home|End)$/.test(event.key) || event.defaultPrevented ||
        event.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    var tab = event.target;
    if (!tab.matches || !tab.matches('#content-modal .pc-tab')) return;
    var nav = navigation(), layer = nav && nav.topModal();
    if (!layer || !layer.contains(tab)) return;
    var tabs = Array.prototype.filter.call(layer.querySelectorAll('.pc-tab'), nav.isUsable);
    var pos = tabs.indexOf(tab);
    if (pos < 0) return;
    var forward = (event.key === 'ArrowRight') !== (document.documentElement.dir === 'rtl');
    var next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 :
      (pos + (forward ? 1 : -1) + tabs.length) % tabs.length;
    event.preventDefault();
    nav.setFocus(tabs[next]); // Enter still chooses the tab.
  }, true);

  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Tab' || event.defaultPrevented || event.isComposing || event.keyCode === 229 ||
        event.altKey || event.ctrlKey || event.metaKey) return;
    var nav = navigation();
    if (!nav) return;
    var layer = dialog(nav), cur = nav.focused(), active = document.activeElement;
    var editing = active.matches('input, textarea, select') || active.isContentEditable;
    if (!layer) {
      // After arrow navigation, start from the highlighted button. Let the browser
      // handle both ends of the page so Tab can still leave a New Tab extension.
      if (!editing && cur && cur !== active && inPage(cur, null) && nav.isUsable(cur) && cur.tabIndex >= 0) {
        cur.focus({ preventScroll: true });
      }
      return;
    }

    // A second dialog can cover a still visible Settings page. Traverse only
    // the top one, keeping native inputs and the content editor in DOM order.
    event.preventDefault();
    var controls = Array.prototype.filter.call(layer.querySelectorAll('button, input, textarea, select, a[href], [tabindex]'), function (el) {
      return el.tabIndex >= 0 && nav.isUsable(el) && getComputedStyle(el).visibility === 'visible';
    });
    if (!controls.length) return;
    var pos = controls.indexOf(editing ? active : cur);
    if (pos < 0) pos = controls.indexOf(active);
    if (pos < 0 && event.shiftKey) pos = 0;
    var next = controls[(pos + (event.shiftKey ? -1 : 1) + controls.length) % controls.length];
    if (next.matches('[data-focusable]')) nav.setFocus(next);
    next.focus({ preventScroll: next.hasAttribute('data-focusable') });
  }, true);

  // Run after the app's key handler. A dialog may have closed, or Settings
  // may have replaced the focused button. Never pull focus out of a field.
  document.addEventListener('keydown', function (event) {
    if (event.isComposing || !/^(Arrow(Up|Down|Left|Right)|Enter|Escape|Backspace)$/.test(event.key)) return;
    var nav = navigation();
    if (!nav) return;
    var layer = dialog(nav), cur = nav.focused(), active = document.activeElement;
    if (active.matches('input, textarea, select') || active.isContentEditable) return;
    // Escape from an editor input blurs it. Its original trigger may have
    // been replaced when the form opened.
    if (event.key === 'Escape' && layer && layer.contains(event.target) && event.target.matches('#content-modal input')) {
      var trigger = layer.querySelector(event.target.closest('.pc-addform') ? '.pc-add-toggle' : '.pc-tab.is-on');
      if (trigger) nav.setFocus(trigger);
    } else if (event.defaultPrevented && cur && cur !== active && cur.matches('button[data-focusable]') &&
        inPage(cur, layer) && nav.isUsable(cur)) {
      cur.focus({ preventScroll: true });
    }
  });
})();
