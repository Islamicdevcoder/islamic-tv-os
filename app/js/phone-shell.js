/* ═══════════════════════════════════════════════════════════════════════
   Islamic TV OS · phone-native shell (v6.4)
   Runs only while mobile-ux.js has the touch layout on (html[data-mobile-ux]); it then sets html.pn-on and
   draws an app bar, five tabs, sheets and a Settings route over the existing engines (prayer times, Mushaf,
   adhkar, radio, scholar libraries). TV, desktop, wallpaper and the TV preview never activate it.
   Everything it changes goes through window.__ISLAMIC_APP__.phone (app.js).
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var root = document.documentElement;
  var stage = document.getElementById('stage');
  if (!stage) return;
  var body = document.body;

  /* ── helpers ─────────────────────────────────────────────────────── */
  function app() { var a = window.__ISLAMIC_APP__; return a && a.phone ? a.phone : null; }
  function T(key, vars) {
    var a = app();
    if (a) return a.t(key, vars);
    var i = window.IslamicI18n;
    return i ? i.t(key, vars) : key;
  }
  function N(v) { var a = app(); return a ? a.n(String(v)) : String(v); }
  /* Grouped number in the reader's language (4,794 · 4.794 · 4 794), digits then follow the app's digit setting. */
  function NF(n) {
    try { return N(new Intl.NumberFormat(root.lang || 'en', { numberingSystem: 'latn', maximumFractionDigits: 0 }).format(n)); }
    catch (e) { return N(String(n)); }
  }
  /*
   * Counted strings. A translation may hold plural forms separated by "|" in CLDR order zero|one|two|few|many|other
   * (Arabic needs all six: "دقيقة واحدة", "دقيقتين", "٣ دقائق", "١١ دقيقة"); strings without "|" are used as they are.
   */
  var PLURAL_CATS = ['zero', 'one', 'two', 'few', 'many', 'other'], pluralRules = {};
  function TN(key, n, vars) {
    var s = String(T(key, vars));
    if (s.indexOf('|') < 0) return s;
    var forms = s.split('|'), lang = root.lang || 'en', cat = 'other';
    try { cat = (pluralRules[lang] = pluralRules[lang] || new Intl.PluralRules(lang)).select(n); } catch (e) { cat = 'other'; }
    var f = forms[PLURAL_CATS.indexOf(cat)];
    return f ? f : forms[forms.length - 1];
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function $$(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode: keep the default */ } }
  function buzz(ms) { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (e) { /* no vibrator */ } }
  function toast(msg) {
    var a = window.__ISLAMIC_APP__;
    if (a && a.v53 && typeof a.v53.toast === 'function') a.v53.toast(msg);
  }

  var ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V21h14V9.5"/><path d="M10 21v-6h4v6"/>',
    book: '<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>',
    beads: '<circle cx="12" cy="4.5" r="1.9"/><circle cx="6.6" cy="6.8" r="1.9"/><circle cx="17.4" cy="6.8" r="1.9"/><circle cx="4.6" cy="12.2" r="1.9"/><circle cx="19.4" cy="12.2" r="1.9"/><circle cx="7.4" cy="17" r="1.9"/><circle cx="16.6" cy="17" r="1.9"/><path d="M12 17.5v4.5M10.2 22h3.6"/>',
    cap: '<path d="M22 9.5 12 5 2 9.5 12 14l10-4.5z"/><path d="M6 11.5V16c3.2 2.7 8.8 2.7 12 0v-4.5"/><path d="M22 9.5V15"/>',
    radio: '<circle cx="12" cy="12" r="2"/><path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M19.07 4.93a10 10 0 0 1 0 14.14M4.93 19.07a10 10 0 0 1 0-14.14"/>',
    tv: '<rect x="2" y="7" width="20" height="14" rx="2.5"/><path d="m17 2-5 5-5-5"/>',
    more: '<circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none"/><circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    belloff: '<path d="M8.7 3.6A6 6 0 0 1 18 8c0 3.3.7 5.4 1.5 6.8M17 17H3s3-2 3-9c0-.5.1-1 .2-1.5"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m2 2 20 20"/>',
    bellmute: '<path d="M15.6 4.1A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-1.4-.9-2.3-3.6"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/><path d="m17.5 6 4 4M21.5 6l-4 4"/>',
    compass: '<circle cx="12" cy="12" r="10"/><path d="m16.24 7.76-2.12 6.36-6.36 2.12 2.12-6.36z"/>',
    chev: '<path d="m9 18 6-6-6-6"/>',
    chevdown: '<path d="m6 9 6 6 6-6"/>',
    back: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    play: '<path d="M7 4.5v15l12.5-7.5z" fill="currentColor" stroke="none"/>',
    stop: '<rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none"/>',
    pause: '<rect x="6" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1" fill="currentColor" stroke="none"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
    moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/>',
    sunrise: '<path d="M12 2v6"/><path d="m4.93 10.93 1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2"/><path d="m8 6 4-4 4 4"/><path d="M16 18a4 4 0 0 0-8 0"/>',
    sunset: '<path d="M12 10V2"/><path d="m4.93 10.93 1.41 1.41M2 18h2M20 18h2M19.07 10.93l-1.41 1.41M22 22H2"/><path d="m16 6-4 4-4-4"/><path d="M16 18a4 4 0 0 0-8 0"/>',
    dawn: '<path d="M17 18a5 5 0 0 0-10 0"/><path d="M12 9V2M4.22 10.22l1.42 1.42M1 18h2M21 18h2M18.36 11.64l1.42-1.42M23 22H1"/>',
    stars: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/><path d="M19 3v4M17 5h4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>',
    headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    type: '<path d="M4 7V4h16v3M9 20h6M12 4v16"/>',
    mosque: '<path d="M12 3c-3 2-5 4-5 7h10c0-3-2-5-5-7Z"/><path d="M4 21v-9M20 21v-9M2.5 21h19M7 10v11M17 10v11M10 21v-4a2 2 0 0 1 4 0v4"/>',
    star8: '<path d="M12 2.5 14.6 5.9 18.7 5.3 18.1 9.4 21.5 12 18.1 14.6 18.7 18.7 14.6 18.1 12 21.5 9.4 18.1 5.3 18.7 5.9 14.6 2.5 12 5.9 9.4 5.3 5.3 9.4 5.9z"/>',
    library: '<path d="m16 6 4 14M12 6v14M8 8v12M4 4v16"/>',
    remote: '<rect x="6" y="2" width="12" height="20" rx="3"/><circle cx="12" cy="8.5" r="2.5"/><path d="M10 14.5h4M10 17.5h4"/>',
    gps: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>'
  };
  function ic(name, cls) { return '<svg class="i' + (cls ? ' ' + cls : '') + '" aria-hidden="true" focusable="false"><use href="#pni-' + name + '"/></svg>'; }
  function sprite() {
    return '<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">' + Object.keys(ICONS).map(function (k) {
      return '<symbol id="pni-' + k + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">' + ICONS[k] + '</symbol>';
    }).join('') + '</svg>';
  }

  /* ── state ───────────────────────────────────────────────────────── */
  /* The phone's tabs are the shared sections (sections.js), with this shell's own icons. */
  var SEC = window.Sections;
  var TABS = SEC.LIST.map(function (t) { return { id: t.id, icon: t.phoneIcon, label: t.label }; });
  var BELL_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  var SIMPLE_KEY = 'itv.phone.tabs';
  var PRAYER_ICONS = { fajr: 'dawn', sunrise: 'sunrise', dhuhr: 'sun', asr: 'sun', maghrib: 'sunset', isha: 'moon', third: 'stars' };
  var MUSHAF_ART = { def: 'assets/img/mushaf-desk.webp', 'madinah-emerald': 'assets/img/mushaf-desk-emerald.webp', 'makkah-kiswah': 'assets/img/mushaf-desk-kiswah.webp', 'damascus-teal': 'assets/img/mushaf-desk-teal.webp' };
  var ADHKAR_ICON = { sabah: 'sunrise', masa: 'sunset', prayer: 'mosque', sleep: 'stars', ruqyah: 'book' };
  var ADHKAR_ART = { sabah: 'adhkar-sabah', masa: 'adhkar-masa', prayer: 'adhkar-prayer', sleep: 'adhkar-sleep' };
  var CATS = { 'الحرمين': 'haramain', 'إذاعات': 'stations', 'القراء': 'reciters', 'التفسير والسيرة': 'study' };
  var ST = { active: false, built: false, view: 'shell', tab: 'home', route: null, sheet: null, menu: false,
    pendingRoute: null, quranSeg: 'surah', lastSig: '', pinOk: false, opener: null,
    routeOrigin: null, roomOrigin: null, radioOrigin: null, dhikrOrigin: null, surahQuery: '' };
  var el = {};

  /* ── family hidden sections and Safe Mode ────────────────────────── */
  function hidden(id) { var a = app(); return !!(a && a.familyHidden(id)); }
  function tabHidden(t) { return t.id !== 'home' && !SEC.openRooms(t.id).length; }
  /** Quran holds the surahs and juz' of the Mushaf; the surah player has its own row. The radios are in Live. */
  function quranSegs() { return hidden('mushaf') ? [] : ['surah', 'juz']; }
  function safeOn() { var a = app(), st = a && a.state(); return !!(st && st.safeMode); }
  /**
   * Anything that changes settings asks for the parent PIN in Safe Mode, exactly like the app's Settings dialog.
   * Inside the Settings route and the bells sheet (entered with the PIN) it runs straight away. Always waits until
   * settings are loaded.
   */
  function guarded(fn) {
    var a = app();
    if ((ST.route === 'settings' || ST.sheet === 'bells') && ST.pinOk) { fn(); return; }
    a.guard(function () { fn(); return true; });
  }

  function simpleTabs() {
    var list = null;
    try { list = JSON.parse(lsGet(SIMPLE_KEY) || 'null'); } catch (e) { list = null; }
    if (!Array.isArray(list)) list = ['quran', 'adhkar'];
    var ids = TABS.filter(function (t) { return t.id !== 'home' && list.indexOf(t.id) >= 0; }).map(function (t) { return t.id; });
    if (!ids.length) ids = ['quran'];
    return ['home'].concat(ids);
  }
  function visibleTabs() {
    var a = app(), st = a && a.state();
    var chosen = st && st.uiMode === 'simple' ? simpleTabs() : TABS.map(function (t) { return t.id; });
    return TABS.filter(function (t) { return chosen.indexOf(t.id) >= 0 && !tabHidden(t); });
  }
  function tabForRoom(room) { return SEC.of(room); }

  /* ── activation ──────────────────────────────────────────────────── */
  function wanted() { return root.hasAttribute('data-mobile-ux') && !body.classList.contains('force-tv-view'); }
  function wouldActivate() {
    if (wanted()) return true;
    try {
      var layout = window.__ITV_LAYOUT__;
      if (!layout || layout.isTvPlatform()) return false;
      return !!layout.isTouchLayout() && !/(?:^|[?&])(?:desktop|wallpaper)=1/.test(location.search) && !body.classList.contains('force-tv-view');
    } catch (e) { return false; }
  }
  function sync() {
    var a = app();
    var want = !!(wanted() && a && a.ready());
    if (want && !ST.active) activate();
    else if (!want && ST.active) deactivate();
  }
  function activate() {
    build();
    ST.active = true;
    // The app's one history entry represents many phone screens. Native scroll restoration
    // would overwrite the list position just restored by the shell's Back handler.
    if ('scrollRestoration' in history) {
      ST.scrollRestoration = history.scrollRestoration;
      history.scrollRestoration = 'manual';
    }
    root.classList.add('pn-on');
    applyFontScale();
    el.pn.hidden = false;
    syncView();
    renderCurrent();
    if (ST.pendingRoute) { var r = ST.pendingRoute; ST.pendingRoute = null; route(r); }
    startTicker();
    startModalPoll();
  }
  function deactivate() {
    ST.active = false;
    if (ST.scrollRestoration) history.scrollRestoration = ST.scrollRestoration;
    closeOverlays(true);
    root.classList.remove('pn-on');
    root.removeAttribute('data-pn-view');
    root.removeAttribute('data-pn-screen');
    clearHome();
    root.removeAttribute('data-pn-mini');
    root.style.removeProperty('--pn-fs');
    root.style.removeProperty('--pn-home-zoom');
    root.removeAttribute('data-pn-big');
    root.removeAttribute('data-pn-small');
    releaseDhikr();
    if (el.pn) el.pn.hidden = true;
    root.removeAttribute('data-pn-nonav');
    stopSensor();
    stopTicker();
    stopModalPoll();
  }

  function build() {
    if (ST.built) return;
    ST.built = true;
    var pn = document.createElement('div');
    pn.id = 'pn';
    pn.hidden = true;
    pn.innerHTML = sprite() +
      '<div id="pn-canvas" aria-hidden="true"></div>' +
      '<main id="pn-screens">' +
        '<section class="pn-screen" id="pn-quran" data-screen="quran" hidden></section>' +
        '<section class="pn-screen" id="pn-adhkar" data-screen="adhkar" hidden></section>' +
        '<section class="pn-screen" id="pn-live" data-screen="live" hidden></section>' +
        '<section class="pn-screen" id="pn-settings" data-screen="settings" hidden></section>' +
      '</main>' +
      '<div id="pn-mini" hidden></div>' +
      '<nav id="pn-nav"></nav>' +
      '<div id="pn-scrim"></div>' +
      '<div id="pn-menu" role="menu"></div>' +
      '<section class="pn-sheet" id="pn-sheet" role="dialog" aria-modal="true"></section>';
    stage.insertBefore(pn, stage.firstChild);
    el.pn = pn;
    el.screens = $('#pn-screens', pn);
    el.nav = $('#pn-nav', pn);
    el.mini = $('#pn-mini', pn);
    el.scrim = $('#pn-scrim', pn);
    el.menu = $('#pn-menu', pn);
    el.sheet = $('#pn-sheet', pn);
    pn.addEventListener('click', onClick);
    el.home = document.getElementById('room-home');
    el.dhikr = document.getElementById('dhikr-focus');
    if (el.dhikr) new MutationObserver(onDhikrClose).observe(el.dhikr, { attributes: true, attributeFilter: ['hidden'] });
    el.home.addEventListener('click', function (e) {
      if (!ST.active) return;
      // The city picker changes settings, so it asks for the parent PIN here too.
      if (e.target.closest('[data-action="setCity"]')) { e.stopPropagation(); e.preventDefault(); guarded(function () { app().act('setCity'); }); return; }
      onClick(e);
    });
    pn.addEventListener('input', onInput);
    el.scrim.addEventListener('click', function () { closeOverlays(); });
    bindSheetDrag();
    var a = app();
    a.registerLayer(function () { return ST.active && !!(ST.sheet || ST.menu || ST.route || (ST.view === 'shell' && ST.tab !== 'home')); });
    a.registerBack(function () {
      if (!ST.active) return false;
      if (ST.sheet || ST.menu) { closeOverlays(); return true; }
      if (ST.route) { closeRoute(); return true; }
      if (ST.view === 'shell' && ST.tab === 'live' && ST.radioOrigin) {
        var from = ST.radioOrigin;
        goTab(from.tab);
        returnToList(from);
        return true;
      }
      if (ST.view === 'shell' && ST.tab !== 'home') { goTab('home'); return true; }
      return false;
    });
  }

  /* ── view / tab / route ──────────────────────────────────────────── */
  // Rendering replaces the buttons. Match within the original screen, not a
  // duplicate action in a sheet, a hidden screen or the suggested Adhkar card.
  function rememberControl(node) {
    if (!node || !node.closest) return null;
    var button = node.closest('[data-pn]');
    if (!button) return null;
    var scope = button.closest('.pn-screen, #room-home, #pn-nav, #pn-menu, #pn-sheet, #pn-mini');
    return scope && { scope: scope, action: button.dataset.pn, arg: button.dataset.arg, feature: !!button.closest('.pn-feature') };
  }
  function restoreControl(saved) {
    if (!saved || app().topModal()) return;
    if (saved.node) {
      if (saved.node.isConnected && !saved.node.closest('[inert]')) saved.node.focus({ preventScroll: true });
      return;
    }
    if (saved.scope.closest('[inert]')) return;
    var button = $$('[data-pn]', saved.scope).find(function (b) {
      // Continue reading is still the same button after the reader advances.
      return b.dataset.pn === saved.action && (saved.action === 'openPage' || b.dataset.arg === saved.arg) &&
        !!b.closest('.pn-feature') === saved.feature;
    });
    if (!button || button.disabled || !button.offsetParent) return;
    if (button !== document.activeElement) button.focus({ preventScroll: true });
    return button;
  }
  function listLayout() {
    return [window.innerWidth, window.innerHeight, window.getComputedStyle(root).fontSize].join('|');
  }
  function origin(control) {
    return { tab: ST.tab, y: window.scrollY, layout: listLayout(), control: control };
  }
  function returnToList(from) {
    var same = from && !ST.route && from.tab === ST.tab;
    window.scrollTo(0, same ? from.y : 0);
    var button = same && restoreControl(from.control);
    // After rotation or a text size change the same pixel can show another row.
    if (button && from.layout !== listLayout() && button.closest('.pn-section')) {
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  function syncView() {
    var a = app();
    if (!a) return;
    var room = a.activeRoom();
    var returning = room === 'home' && ST.view === 'room';
    if (room === 'home') {
      ST.view = 'shell';
      // The mini player can open the audio room from another tab.
      if (returning && ST.roomOrigin && !ST.route) ST.tab = ST.roomOrigin.tab;
      // The Simple Mode choice is about the bar only: a Home tile still opens a section that is not in it.
      if (ST.tab === 'scholars' || !TABS.some(function (t) { return t.id === ST.tab && !tabHidden(t); })) ST.tab = 'home';
    } else {
      ST.view = 'room';
      ST.route = null;
      ST.pinOk = false;
      ST.tab = tabForRoom(room);
      if (ST.sheet || ST.menu) closeOverlays(true);
    }
    root.setAttribute('data-pn-view', ST.view);
    showScreen();
    if (returning) {
      // A shortcut or deep link may have opened the reader before its tab was ever built.
      // Rebuild even on repeat visits so Continue reading reflects the page just left.
      renderScreen(ST.route || ST.tab);
    }
    renderNav();
    renderMini();
    if (returning) {
      returnToList(ST.roomOrigin);
      ST.roomOrigin = null;
    }
    a.syncHistory();
  }
  function showScreen() {
    var id = ST.route || ST.tab;
    root.setAttribute('data-pn-screen', id);
    $$('.pn-screen', el.screens).forEach(function (s) { s.hidden = s.dataset.screen !== id; });
  }
  function goTab(id) {
    var a = app();
    if (!a) return;
    var tab = TABS.filter(function (t) { return t.id === id; })[0];
    if (!tab || tabHidden(tab)) id = 'home';
    ST.roomOrigin = null;
    ST.routeOrigin = null;
    ST.radioOrigin = null;
    closeOverlays(true);
    ST.route = null;
    ST.pinOk = false;
    if (id === 'scholars') {
      a.closeModals();
      if (a.activeRoom() !== 'youtube') a.showRoom('youtube');
      window.scrollTo(0, 0);
      return;
    }
    ST.tab = id;
    if (a.activeRoom() !== 'home') a.showRoom('home');
    if (ST.view === 'shell') renderScreen(id);
    syncView();
    // Reselecting a long tab is also a way back to its controls.
    window.scrollTo(0, 0);
  }
  /* Settings always passes the Safe Mode PIN first (the app's guardSafeMode), like the Settings dialog on TV. */
  function route(name, trigger) {
    if (name === 'settings') {
      var a = app();
      var opener = ST.opener || rememberControl(trigger || document.activeElement);
      closeOverlays(true);
      a.guard(function () {
        if (!ST.active) return false;
        a.closeModals();
        if (a.activeRoom() !== 'home') a.showRoom('home');
        if (!ST.route) ST.routeOrigin = ST.view === 'shell' ? origin(opener) : null;
        ST.route = 'settings';
        ST.pinOk = safeOn() ? 'pin' : 'open';
        renderSettings();
        syncView();
        window.scrollTo(0, 0);
        var back = $('#pn-settings [data-pn="back"]');
        if (back) back.focus({ preventScroll: true });
        return true;
      });
      return true;
    }
    // A hidden Qibla stays closed, but the call counts as handled so the legacy screen does not open either.
    if (name === 'qibla') { if (!hidden('qibla')) openSheet('qibla', trigger); return true; }
    return false;
  }
  function closeRoute() {
    ST.route = null;
    ST.pinOk = false;
    renderScreen(ST.tab);
    syncView();
    returnToList(ST.routeOrigin);
    ST.routeOrigin = null;
  }

  /* ── overlays: one sheet or the menu at a time ───────────────────── */
  /* While the menu or a sheet is open the rest of the shell is inert, and focus goes back to the opener on close. */
  function setInert(on) {
    [el.screens, el.home, el.nav, el.mini].forEach(function (n) { if (n) n.toggleAttribute('inert', !!on); });
  }
  function openMenu(opener) {
    var a = app();
    a.closeModals();
    closeOverlays(true);
    ST.opener = rememberControl(opener || document.activeElement);
    renderMenu();
    ST.menu = true;
    setInert(true);
    el.menu.removeAttribute('inert');
    el.menu.scrollTop = 0;
    el.menu.classList.add('open');
    el.scrim.classList.add('open');
    $$('[data-pn="menu"]', stage).forEach(function (b) { b.setAttribute('aria-expanded', 'true'); });
    var first = $('button', el.menu);
    if (first) first.focus({ preventScroll: true });
    a.syncHistory();
  }
  function openSheet(id, opener) {
    var a = app();
    a.closeModals();
    // The compass can also open from a shared app button, and GPS updates
    // rebuild the sheet. Retain its original launcher across both paths.
    var node = opener || document.activeElement;
    var back = ST.menu || ST.sheet ? ST.opener : rememberControl(node) || (node && node !== body && { node: node });
    closeOverlays(true);
    ST.opener = back;
    ST.sheet = id;
    setInert(true);
    el.sheet.removeAttribute('inert');
    el.sheet.innerHTML = '<div class="handle" aria-hidden="true"></div>' + sheetHtml(id);
    var h = $('h2', el.sheet);
    el.sheet.setAttribute('aria-label', h ? h.textContent : '');
    el.sheet.style.transform = '';
    el.sheet.scrollTop = 0;
    el.sheet.classList.add('open');
    el.scrim.classList.add('open');
    if (id === 'qibla') startQibla();
    var close = $('[data-pn="close"]', el.sheet);
    if (close) close.focus({ preventScroll: true });
    a.syncHistory();
  }
  function closeOverlays(silent) {
    var had = !!(ST.sheet || ST.menu);
    if (ST.sheet === 'qibla') stopSensor();
    if (ST.sheet === 'bells') ST.pinOk = false;
    ST.sheet = null;
    ST.menu = false;
    if (!el.pn) return;
    // Visibility transitions continue to paint closed actions for up to 320 ms.
    el.sheet.setAttribute('inert', '');
    el.menu.setAttribute('inert', '');
    el.sheet.classList.remove('open');
    el.sheet.style.transform = '';
    el.menu.classList.remove('open');
    el.scrim.classList.remove('open');
    $$('[data-pn="menu"][aria-expanded="true"]', stage).forEach(function (b) { b.setAttribute('aria-expanded', 'false'); });
    setInert(false);
    var opener = ST.opener;
    ST.opener = null;
    var a = app();
    if (had && a && !silent) {
      a.syncHistory();
      var ae = document.activeElement;
      if (!ae || ae === body || !ae.isConnected || el.sheet.contains(ae) || el.menu.contains(ae)) restoreControl(opener);
    }
  }
  /* Move through choices without activating one or moving the shared TV cursor. */
  function onChoiceKey(e) {
    var items = ST.menu ? $$('[role="menuitem"]', el.menu) : $$('[data-pn="lang"]', el.sheet);
    var i = items.indexOf(document.activeElement), n = items.length;
    if (!n) return;
    var to = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowDown' ? (i + 1) % n : (i < 0 ? n - 1 : (i - 1 + n) % n);
    e.preventDefault();
    items[to].focus();
  }
  function cycleDialogFocus(e, dialog) {
    var controls = $$('button:not(:disabled), .df-body', dialog).filter(function (b) {
      return b.offsetParent && b.tabIndex >= 0 && (!b.classList.contains('df-body') || b.scrollHeight > b.clientHeight);
    });
    if (!controls.length) return;
    var i = controls.indexOf(document.activeElement);
    if (i < 0 && e.shiftKey) i = 0;
    e.stopPropagation();
    e.preventDefault();
    controls[(i + (e.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
  }
  function bindSheetDrag() {
    var y0 = null, pointer = null;
    el.sheet.addEventListener('pointerdown', function (e) {
      if (!ST.sheet || !e.isPrimary || e.button !== 0 || !e.target.closest('.handle, .shead') || e.target.closest('button')) return;
      pointer = e.pointerId;
      y0 = e.clientY;
      el.sheet.setPointerCapture(pointer);
      el.sheet.style.transition = 'none';
    });
    el.sheet.addEventListener('pointermove', function (e) {
      if (y0 === null || e.pointerId !== pointer) return;
      el.sheet.style.transform = 'translateY(' + Math.max(0, e.clientY - y0) + 'px)';
    });
    function end(e) {
      if (y0 === null || e.pointerId !== pointer) return;
      var dy = e.clientY - y0;
      y0 = pointer = null;
      el.sheet.style.transition = '';
      el.sheet.style.transform = '';
      if (e.type === 'pointerup' && dy > 90) closeOverlays();
    }
    el.sheet.addEventListener('pointerup', end);
    el.sheet.addEventListener('pointercancel', end);
    el.sheet.addEventListener('lostpointercapture', end);
  }

  /* ── TV hand-off (the TV-served Studio owns pairing, PIN and auth) ─ */
  function tvPaired() {
    var nat = window.IslamicAndroid;
    try { if (nat && typeof nat.hasPairedTv === 'function') return !!nat.hasPairedTv(); } catch (e) { /* bridge gone */ }
    try { var list = JSON.parse(lsGet('itv.pc.tvs.v1') || '[]'); return Array.isArray(list) && list.length > 0; } catch (e) { return false; }
  }
  function callFirst(obj, names, args) {
    if (!obj) return false;
    for (var i = 0; i < names.length; i++) {
      if (typeof obj[names[i]] === 'function') {
        try { obj[names[i]].apply(obj, args || []); return true; } catch (e) { /* try the next one */ }
      }
    }
    return false;
  }
  /**
   * The TV shortcut always takes you to the remote, even after a visit to Studio settings.
   * Theme and Adhan links ask before changing anything. Older apps can still open TV mode.
   * In a plain browser the existing TV Studio picker opens instead (the remembered TV opens straight away).
   */
  function openTv(intent) {
    var ia = window.IslamicAndroid, tr = window.TvRemote, ab = window.AndroidBridge;
    closeOverlays(true);
    intent = intent || 'tab=remote';
    if (callFirst(ia, ['openTvIntent'], [intent])) return;
    if (callFirst(ia, ['openTvMode']) || callFirst(tr, ['openRemote', 'open', 'show']) || callFirst(ab, ['rescanLan'])) return;
    // Browser: the TV Studio opener asks for the Safe Mode PIN, as the app's openTvStudio action always has.
    var a = app();
    var run = function () {
      if (a.hasAction('openTvRemote')) a.act('openTvRemote', intent);
      else if (a.hasAction('openTvStudio')) a.act('openTvStudio');
      else toast(T('pn.tvUnavailable'));
      return true;
    };
    if (ST.route === 'settings' && ST.pinOk) run(); else a.guard(run, T('pinHintEnter'));
  }

  /* The Android WebView keeps textZoom at 100 so older px layouts stay intact; the shell is sized in rem and
     follows the system font size through --pn-fs instead. */
  function applyFontScale() {
    var ia = window.IslamicAndroid, f = 1;
    try { if (ia && typeof ia.fontScale === 'function') f = +ia.fontScale() || 1; } catch (e) { f = 1; }
    f = Math.max(0.85, Math.min(2, f));
    if (f === 1) root.style.removeProperty('--pn-fs'); else root.style.setProperty('--pn-fs', String(f));
    if (f === 1) root.style.removeProperty('--pn-home-zoom'); else root.style.setProperty('--pn-home-zoom', String(Math.min(1.3, f)));
    root.toggleAttribute('data-pn-big', f > 1.1);
    root.toggleAttribute('data-pn-small', f < 1);
  }

  /* ── rendering ───────────────────────────────────────────────────── */
  function renderCurrent() {
    renderScreen(ST.route || ST.tab);
    renderNav();
    renderMini();
    if (ST.menu) renderMenu();
    if (ST.sheet === 'bells') renderBells();
  }
  function renderBells() {
    var st = app().state(), box = $('#pn-prayers', el.sheet);
    if (st && box) {
      box.innerHTML = prayersHtml(st);
      var warn = $('#pn-bell-warning', el.sheet);
      if (warn) warn.innerHTML = permWarn(st, false);
    }
  }
  function renderScreen(id) {
    if (id === 'home') renderHome();
    else if (id === 'quran') renderQuran();
    else if (id === 'adhkar') renderAdhkar();
    else if (id === 'live') renderLive();
    else if (id === 'settings') renderSettings();
  }
  function menuBtn() {
    return '<button type="button" class="pn-iconbtn" data-pn="menu" aria-label="' + esc(T('pn.more')) + '" aria-haspopup="menu" aria-expanded="' + ST.menu + '">' + ic('more') + '</button>';
  }
  function tvChip() {
    return '<button type="button" class="pn-tvchip' + (tvPaired() ? ' is-paired' : '') + '" data-pn="tv" aria-label="' + esc(T('tvRemoteBtn')) + '">' +
      ic('tv') + '<span class="lbl">' + esc(T('nav.tv')) + '</span><i class="dot-live" aria-hidden="true"></i></button>';
  }
  function appbar(title, sub, opts) {
    opts = opts || {};
    return '<header class="pn-appbar' + (opts.back ? ' with-back' : '') + '">' +
      (opts.back ? '<button type="button" class="pn-iconbtn" data-pn="back" aria-label="' + esc(T('pn.back')) + '">' + ic('back', 'flip') + '</button>' : '') +
      '<h1 class="grow">' + esc(title) + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</h1>' +
      (opts.back ? '' : tvChip() + menuBtn()) +
      '</header>';
  }

  function renderNav() {
    var tabs = visibleTabs();
    el.nav.hidden = tabs.length < 2;
    el.nav.setAttribute('aria-label', T('pn.mainNav'));
    var cur = ST.route ? '' : ST.tab;
    var html = tabs.map(function (t) {
      return '<button type="button" data-pn="tab" data-arg="' + t.id + '"' + (t.id === cur ? ' aria-current="page"' : '') + '>' +
        '<span class="pill">' + ic(t.icon) + '</span><span class="lbl">' + esc(T(t.label)) + '</span></button>';
    }).join('');
    if (el.nav.innerHTML !== html) {
      var focused = el.nav.contains(document.activeElement) && rememberControl(document.activeElement);
      el.nav.innerHTML = html;
      restoreControl(focused);
    }
    root.toggleAttribute('data-pn-nonav', el.nav.hidden);
  }

  /* Home */
  function durText(ms) {
    if (ms < 60000) return T('pn.durLess');
    var mins = Math.ceil(ms / 60000), h = Math.floor(mins / 60), m = mins % 60;
    var M = TN('pn.durM', m, { m: N(m) }), H = TN('pn.durH', h, { h: N(h) });
    if (!h) return M;
    if (!m) return H;
    // {H}/{M} are the counted pieces (Arabic joins them: "ساعتين و٥ دقائق"); other languages use {h}/{m}.
    return T('pn.durHM', { h: N(h), m: N(m), H: H, M: M });
  }
  /**
   * A bell shows what the adhan really does at the prayer's next time (app.js prayerMode): "on" only when it will
   * sound. "screen" = this prayer is set to on-screen only; "held" = set to sound, but the global on-screen mode,
   * "silence until morning" or quiet hours keep it silent. Both read as not sounding (aria-checked false).
   */
  function bellInfo(st, key) {
    if (BELL_KEYS.indexOf(key) < 0) return { on: false, state: 'off', why: '' };
    var row = st.rows.filter(function (r) { return r.key === key; })[0];
    var at = row ? (row.past ? row.ms + 86400000 : row.ms) : Date.now();
    var info = app().adhanInfo(key, at);
    var state = info.mode === 'audio' ? 'on' : info.set === 'visual' ? 'screen' : info.set === 'audio' ? 'held' : 'off';
    // Tapping turns the adhan off when it is set to sound (even if silent right now), otherwise on.
    return { on: state === 'on', state: state, why: info.why, next: info.set === 'audio' ? 'off' : 'on' };
  }
  function bellIcon(b) { return b.on ? 'bell' : b.state === 'off' ? 'belloff' : 'bellmute'; }
  function bellLabel(b) {
    return T(b.on ? 'pn.adhanOn' : b.state === 'screen' ? 'pn.bellScreen' : b.state === 'held' ? 'pn.bellHeld' : 'pn.adhanOff');
  }
  function prayersHtml(st) {
    return '<ul class="pn-list pn-card prayers">' + st.rows.map(function (r) {
      var bellable = BELL_KEYS.indexOf(r.key) >= 0, b = bellable ? bellInfo(st, r.key) : null;
      var cls = 'prow' + (r.next ? ' is-next' : r.past ? ' is-past' : '') + (r.key === 'third' ? ' is-foot' : '');
      return '<li class="' + cls + '"><div class="pn-row">' +
        '<span class="p-ic">' + ic(PRAYER_ICONS[r.key] || 'sun') + '</span>' +
        '<span class="t"><b>' + esc(r.name) + '</b>' + (r.next ? '<em>' + esc(T('pn.upNext')) + '</em>' : '') + '</span>' +
        '<span class="p-time num">' + esc(r.time) + (r.suf ? '<small>' + esc(r.suf) + '</small>' : '') + '</span>' +
        (bellable ? '<button type="button" class="pn-iconbtn bell is-' + b.state + '" role="switch" data-pn="bell" data-arg="' + r.key + '" data-next="' + b.next + '" aria-checked="' + b.on + '" aria-label="' + esc(T('pn.adhanFor', { name: r.name }) + (b.state === 'screen' || b.state === 'held' ? ' · ' + bellLabel(b) : '')) + '">' + ic(bellIcon(b)) + '</button>'
          : '<span class="bell-gap" aria-hidden="true"></span>') +
        '</div></li>';
    }).join('') + '</ul>';
  }
  function radioArt(st) {
    if (!st || st.mode !== 'radio') return '';
    var hit = app().radios().filter(function (r) { return r.active; })[0];
    return hit ? hit.art : '';
  }
  /**
   * Home is the app's own Home room (clock, countdown, prayer grid, reading card, picture tiles), which app.js keeps
   * up to date. The shell adds a TV button and the menu to its header, and a bell to each prayer tile.
   */
  function renderHome() {
    var a = app(), st = a.state();
    if (!st || !el.home) return;
    var pills = $('.tb-pills', el.home);
    if (pills && !$('.pn-h-tv', pills)) {
      pills.insertAdjacentHTML('beforeend',
        '<button type="button" class="pn-h-tv" data-pn="tv"></button>' +
        '<button type="button" class="pill-btn pn-h-menu" data-pn="menu" aria-haspopup="menu" aria-expanded="false">' + ic('more') + '</button>');
    }
    if (pills) {
      var tv = $('.pn-h-tv', pills), sig = root.lang + tvPaired();
      if (tv.dataset.sig !== sig) {
        tv.dataset.sig = sig;
        tv.classList.toggle('is-paired', tvPaired());
        tv.setAttribute('aria-label', T('tvRemoteBtn'));
        tv.innerHTML = ic('tv') + '<span class="lbl">' + esc(T('nav.tv')) + '</span>';
        $('.pn-h-menu', pills).setAttribute('aria-label', T('pn.more'));
      }
    }
    st.rows.forEach(function (r) {
      var li = $('.pr-row[data-key="' + r.key + '"]', el.home);
      if (!li || BELL_KEYS.indexOf(r.key) < 0) return;
      var b = bellInfo(st, r.key), btn = $('.pn-tb', li), sig = b.state + r.name + root.lang;
      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.setAttribute('data-pn', 'bells');
        btn.setAttribute('data-arg', r.key);
        li.appendChild(btn);
      }
      if (btn.dataset.sig === sig) return;
      btn.dataset.sig = sig;
      btn.className = 'pn-tb is-' + b.state;
      btn.setAttribute('aria-label', T('pn.adhanFor', { name: r.name }) + ' · ' + bellLabel(b));
      btn.innerHTML = ic(bellIcon(b));
    });
    ST.lastSig = prayerSig(st);
  }
  function clearHome() {
    if (el.home) $$('.pn-h-tv, .pn-h-menu, .pn-tb', el.home).forEach(function (n) { n.remove(); });
  }
  function bellsSheetHtml() {
    var st = app().state();
    return sheetHead(T('pn.phoneAdhan'), T(st.nativeAlarms ? 'pn.phoneAdhanSub' : 'pn.phoneAdhanWebSub')) +
      '<div class="sbody"><div id="pn-prayers">' + prayersHtml(st) + '</div><div id="pn-bell-warning" aria-live="polite">' + permWarn(st, false) + '</div></div>';
  }
  function prayerSig(st) {
    return st.rows.map(function (r) { return r.key + r.time + r.next + r.past + (BELL_KEYS.indexOf(r.key) >= 0 ? bellInfo(st, r.key).state : ''); }).join('|') +
      JSON.stringify(st.adhan) + st.lang + st.city + st.hijri;
  }
  var surahCache = null, surahLang = '';
  function surahList() {
    var a = app(), lang = root.lang;
    if (!surahCache || surahLang !== lang) { surahCache = a.surahs(); surahLang = lang; }
    return surahCache;
  }
  function surahAtPage(p) {
    var list = surahList(), hit = null;
    for (var i = 0; i < list.length; i++) { if (list[i].page <= p) hit = list[i]; else break; }
    return hit;
  }
  function juzAtPage(p) {
    var pages = app().juzPages(), j = 1;
    for (var i = 0; i < pages.length; i++) if (pages[i] <= p) j = i + 1;
    return j;
  }

  /* Quran */
  function pctText(n) { return T('pn.percent', { n: N(n) }); }
  function renderQuran() {
    var a = app(), st = a.state();
    var scr = $('#pn-quran');
    if (!st || !scr) return;
    var input = $('#pn-surah-q', scr);
    // The search field leaves the DOM on the Juz tab.
    if (input) ST.surahQuery = input.value;
    var editing = input && input === document.activeElement;
    var lp = st.lastPage || st.khatmah.lastPage || 1;
    var s = surahAtPage(lp);
    var pct = Math.min(100, Math.round(Math.max(st.khatmah.doneJuz.length / 30, (st.khatmah.lastPage - 1) / 603) * 100));
    var segs = quranSegs();
    if (segs.indexOf(ST.quranSeg) < 0) ST.quranSeg = segs[0] || 'surah';
    var seg = ST.quranSeg, names = { surah: 'pn.surahs', juz: 'pn.juzs' };
    scr.innerHTML = appbar(T('nav.quran'), T('pn.quranSub')) +
      (hidden('mushaf') ? '' : '<section class="pn-section first"><div class="pn-feature" style="' + artVar(MUSHAF_ART[st.theme] || MUSHAF_ART.def) + '">' +
        '<span class="eyebrow">' + esc(T(lp > 1 ? 'pn.continueReading' : 'pn.startReading')) + '</span>' +
        '<b class="f-title">' + esc(s ? s.name : '') + '</b>' +
        '<span class="f-meta num">' + esc(T('pn.pageN', { n: N(lp) }) + ' · ' + T('pn.juzN', { n: N(juzAtPage(lp)) })) + '</span>' +
        '<div class="f-actions"><button type="button" class="pn-btn primary" data-pn="openPage" data-arg="' + lp + '">' + ic('book') + '<span>' + esc(T('pn.openMushaf')) + '</span></button>' +
          (hidden('audio') ? '' : '<button type="button" class="pn-btn tonal" data-pn="listenSurah" data-arg="' + (s ? s.num : 1) + '">' + ic('headphones') + '<span>' + esc(T('pn.listen')) + '</span></button>') + '</div>' +
      '</div></section>' +
      '<section class="pn-section"><div class="pn-card pn-list"><button type="button" class="pn-row" data-pn="khatmah">' +
        '<span class="pn-lead-ic">' + ic('users') + '</span>' +
        '<span class="t"><b>' + esc(T('khatmahTitle')) + '</b><span class="num">' + esc(T('pn.khatmahProg', { p: pctText(pct), page: N(st.khatmah.lastPage) })) + '</span>' +
        '<span class="pn-progress mini"><i style="width:' + pct + '%"></i></span></span>' + ic('chev', 'chev flip') + '</button></div></section>') +
      (hidden('audio') ? '' : '<section class="pn-section' + (hidden('mushaf') ? ' first' : '') + '"><div class="pn-card pn-list"><button type="button" class="pn-row" data-pn="room" data-arg="audio">' +
        '<span class="pn-lead-ic">' + ic('headphones') + '</span><span class="t"><b>' + esc(T('pn.surahPlayer')) + '</b><span>' + esc(T('pn.surahPlayerSub')) + '</span></span>' + ic('chev', 'chev flip') + '</button></div></section>') +
      (segs.length > 1 ? '<section class="pn-section"><div class="pn-seg" role="tablist" aria-label="' + esc(T('nav.quran')) + '">' + segs.map(function (id) {
        return '<button type="button" role="tab" id="pn-seg-' + id + '" aria-controls="pn-quran-list" tabindex="' + (seg === id ? 0 : -1) +
          '" data-pn="quranSeg" data-arg="' + id + '" aria-selected="' + (seg === id) + '">' + esc(T(names[id])) + '</button>';
      }).join('') + '</div></section>' : '') +
      (segs.length ? '<section class="pn-section" id="pn-quran-list" role="tabpanel" aria-labelledby="pn-seg-' + seg + '">' +
        (seg === 'juz' ? juzHtml(st) : surahsHtml()) + '</section>' : '');
    var search = $('#pn-surah-q', scr);
    if (search && ST.surahQuery) {
      search.value = ST.surahQuery;
      filterSurahs(ST.surahQuery);
    }
    if (search && editing) {
      search.focus({ preventScroll: true });
      search.setSelectionRange(input.selectionStart, input.selectionEnd);
    }
  }
  function selectQuranSegment(id, byKey) {
    if (quranSegs().indexOf(id) < 0) return;
    if (ST.quranSeg !== id) {
      ST.radioOrigin = null;
      ST.quranSeg = id;
      renderQuran();
    }
    var selected = $('#pn-quran [role="tab"][aria-selected="true"]');
    if (selected) {
      selected.focus({ preventScroll: true });
      if (byKey) selected.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }
  function onSegmentKey(e) {
    var segs = quranSegs(), i = segs.indexOf(ST.quranSeg);
    if (i < 0 || segs.length < 2) return;
    var next = root.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
    var to = e.key === 'Home' ? 0 : e.key === 'End' ? segs.length - 1 :
      (i + (e.key === next ? 1 : -1) + segs.length) % segs.length;
    e.stopPropagation();
    e.preventDefault();
    selectQuranSegment(segs[to], true);
  }
  // Match the number printed on the row and common Arabic spellings, without changing the displayed name.
  function surahKey(s) {
    return s.trim().toLowerCase().replace(/[٠-٩۰-۹]/g, function (d) { return String(d.charCodeAt(0) & 15); })
      .replace(/[\u0640\u064b-\u065f\u0670]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  }
  function surahsHtml() {
    return '<label class="pn-search">' + ic('search', 'sm') + '<span class="vh">' + esc(T('pn.findSurah')) + '</span>' +
        '<input type="search" id="pn-surah-q" dir="auto" placeholder="' + esc(T('pn.findSurah')) + '" autocomplete="off" enterkeyhint="search"></label>' +
      '<ul class="pn-list pn-card" id="pn-surahs">' + surahList().map(function (s) {
        return '<li data-q="' + esc(surahKey(s.ar + ' ' + s.name + ' ' + s.num)) + '"><button type="button" class="pn-row" data-pn="openSurah" data-arg="' + s.num + '">' +
          '<span class="snum">' + ic('star8') + '<b class="num">' + esc(N(s.num)) + '</b></span>' +
          '<span class="t"><b class="sname">' + esc(s.name) + '</b><span>' + esc(T(s.medinan ? 'pn.medinan' : 'pn.meccan') + ' · ' + TN('pn.ayahsN', s.ayahs, { n: N(s.ayahs) })) + '</span></span>' +
          '<span class="end num">' + esc(T('pn.pageShort', { n: N(s.page) })) + '</span>' +
          '</button></li>';
      }).join('') + '</ul><p class="pn-note" id="pn-surah-empty" role="status" hidden>' + esc(T('heweny.noResults')) + '</p>';
  }
  function juzHtml(st) {
    var pages = app().juzPages();
    var cur = juzAtPage(st.lastPage || st.khatmah.lastPage || 1);
    return '<div class="juz-grid">' + pages.map(function (p, i) {
      var n = i + 1, done = st.khatmah.doneJuz.indexOf(n) >= 0;
      return '<button type="button" class="juz' + (done ? ' done' : '') + (n === cur ? ' cur' : '') + '" data-pn="openJuz" data-arg="' + n + '" aria-label="' + esc(T('pn.juzN', { n: N(n) })) + '">' +
        '<b class="num">' + esc(N(n)) + '</b><span class="num">' + esc(T('pn.pageShort', { n: N(p) })) + '</span></button>';
    }).join('') + '</div>';
  }

  /* Adhkar */
  function openDhikr(button, id) {
    if (hidden('adhkar')) return;
    var from = origin(rememberControl(button));
    app().openAdhkar(id);
    if (!el.dhikr || el.dhikr.hidden) return;
    ST.dhikrOrigin = from;
    el.pn.setAttribute('inert', '');
    el.dhikr.setAttribute('role', 'dialog');
    el.dhikr.setAttribute('aria-modal', 'true');
    el.dhikr.setAttribute('aria-labelledby', 'df-group df-pos');
    var reading = $('.df-body', el.dhikr), progress = $('.df-count-num', el.dhikr);
    var count = $('#df-count-btn', el.dhikr);
    if (reading) reading.tabIndex = 0;
    if (count && progress) {
      progress.id = 'pn-dhikr-progress';
      count.setAttribute('aria-describedby', progress.id);
    }
    if (count) count.focus({ preventScroll: true });
  }
  function releaseDhikr() {
    if (!ST.dhikrOrigin) return;
    ST.dhikrOrigin = null;
    el.pn.removeAttribute('inert');
    el.dhikr.removeAttribute('role');
    el.dhikr.removeAttribute('aria-modal');
    el.dhikr.removeAttribute('aria-labelledby');
    var reading = $('.df-body', el.dhikr), progress = $('.df-count-num', el.dhikr);
    var count = $('#df-count-btn', el.dhikr);
    if (reading) reading.removeAttribute('tabindex');
    if (progress) progress.removeAttribute('id');
    if (count) count.removeAttribute('aria-describedby');
  }
  // The shared reader is a separate overlay, not an app modal or a room.
  // Both the close button and platform Back hide it. Refresh today's counts
  // only on exit so a tap on the counter never moves the reading position.
  function onDhikrClose() {
    if (!el.dhikr.hidden || !ST.dhikrOrigin) return;
    var from = ST.dhikrOrigin;
    releaseDhikr();
    if (ST.active && ST.view === 'shell' && ST.tab === 'adhkar' && !ST.route && !hidden('adhkar')) {
      renderAdhkar();
      returnToList(from);
    }
  }
  function suggestedGroup(st) {
    var now = Date.now(), times = {};
    st.rows.forEach(function (r) { times[r.key] = r.ms; });
    if (BELL_KEYS.indexOf(st.prev.key) >= 0 && now - st.prev.ms < 40 * 60000) return { id: 'prayer', why: T('pn.afterPrayer', { name: st.prev.name }) };
    if (times.fajr && times.dhuhr && now >= times.fajr && now < times.dhuhr) return { id: 'sabah', why: T('pn.morningNow') };
    if (times.asr && times.isha && now >= times.asr && now < times.isha) return { id: 'masa', why: T('pn.eveningNow') };
    return { id: 'sleep', why: T('pn.nightNow') };
  }
  function artVar(path) {
    return esc('--art:url("' + new URL(path, document.baseURI).href + '")');
  }
  function adhkarArt(id) { return 'assets/img/' + (ADHKAR_ART[id] || 'adhkar-hadith') + '.webp'; }
  function renderAdhkar() {
    var a = app(), st = a.state();
    var scr = $('#pn-adhkar');
    if (!st || !scr) return;
    var groups = a.adhkar();
    var sug = suggestedGroup(st);
    var g = groups.filter(function (x) { return x.id === sug.id; })[0] || groups[0];
    scr.innerHTML = appbar(T('nav.adhkar'), T('pn.adhkarSub')) +
      (g ? '<section class="pn-section first"><div class="pn-feature" style="' + artVar(adhkarArt(g.id)) + '">' + ic(ADHKAR_ICON[g.id] || 'beads', 'f-deco') +
        '<span class="eyebrow">' + esc(sug.why) + '</span><b class="f-title">' + esc(g.title) + '</b>' +
        '<span class="f-meta">' + esc(TN('pn.dhikrN', g.count, { n: N(g.count) })) + '</span>' +
        '<div class="f-actions"><button type="button" class="pn-btn primary" data-pn="openAdhkar" data-arg="' + esc(g.id) + '">' + ic('play', 'sm') + '<span>' + esc(T('pn.startNow')) + '</span></button></div>' +
      '</div></section>' : '') +
      '<section class="pn-section"><div class="pn-sechead"><h2>' + esc(T('pn.groups')) + '</h2></div><ul class="pn-list pn-card">' +
      groups.map(function (x) {
        var complete = x.count > 0 && x.done >= x.count;
        return '<li><button type="button" class="pn-row" data-pn="openAdhkar" data-arg="' + esc(x.id) + '">' +
          '<span class="pn-thumb pn-artic" style="' + artVar(adhkarArt(x.id)) + '">' + ic(ADHKAR_ICON[x.id] || 'beads') + '</span>' +
          '<span class="t"><b>' + esc(x.title) + '</b>' + (x.subtitle ? '<span>' + esc(x.subtitle) + '</span>' : '') + '<em class="num">' + esc(complete ? T('pn.doneToday') : x.done ? T('pn.progressN', { d: N(x.done), n: N(x.count) }) : TN('pn.dhikrN', x.count, { n: N(x.count) })) + '</em></span>' +
          (complete ? '<span class="pn-badge done">' + ic('check', 'sm') + '</span>' : '') +
          ic('chev', 'chev flip') + '</button></li>';
      }).join('') + '<li><button type="button" class="pn-row" data-pn="openHadith"><span class="pn-thumb pn-artic" style="' + artVar(adhkarArt('hadith')) + '">' + ic('library') + '</span>' +
        '<span class="t"><b>' + esc(a.hadith().title) + '</b><em class="num">' + esc(N(a.hadith().count)) + '</em></span>' + ic('chev', 'chev flip') + '</button></li></ul></section>';
  }

  /* Radio, a part of the Quran tab */
  function playbackStatus(st) {
    if (st.loading) return T('pn.loading');
    if (st.error) return T(st.retryAt ? 'pn.audioError' : 'playFailed');
    return T(st.playing ? 'pn.playing' : 'pn.paused');
  }
  function radiosHtml() {
    var a = app(), st = a.audio() || {}, status = playbackStatus(st);
    var groups = {}, order = [];
    a.radios().forEach(function (r) {
      var k = CATS[r.category] || 'other';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(r);
    });
    return order.map(function (k) {
      return '<p class="pn-grp">' + esc(T('pn.cat.' + k)) + '</p><ul class="pn-list pn-card">' + groups[k].map(function (r) {
        // The active station stays selected while paused or reconnecting.
        // Tapping its row stops it. Pause and resume live in the mini player.
        var label = r.active ? ' aria-label="' + esc(r.name + ' · ' + status + ' · ' + T('pn.stop')) + '"' : '';
        return '<li><button type="button" class="pn-row' + (r.active ? ' is-playing' : '') + '" data-pn="radio" data-arg="' + esc(r.id) + '" aria-pressed="' + r.active + '"' + label + '>' +
          (r.art ? '<img class="pn-thumb" src="' + esc(r.art) + '" alt="" loading="lazy" decoding="async">' : '<span class="pn-lead-ic">' + ic('radio') + '</span>') +
          '<span class="t"><b>' + esc(r.name) + '</b>' + (r.active ? '<span class="live-l">' + (st.playing && !st.loading && !st.error ? '<i class="dot-live" aria-hidden="true"></i>' : '') + esc(status) + '</span>' : (r.subtitle ? '<span>' + esc(r.subtitle) + '</span>' : '')) + '</span>' +
          '<span class="play-c' + (r.active ? ' on' : '') + '" aria-hidden="true">' + ic(r.active ? 'stop' : 'play', 'sm') + '</span>' +
          '</button></li>';
      }).join('') + '</ul>';
    }).join('');
  }

  /* Live: the channels, then the radios. The family can hide either part. */
  function renderLive() {
    var a = app();
    var scr = $('#pn-live');
    if (!scr) return;
    var list = a.channels().map(function (c) {
      return '<li><button type="button" class="pn-row" data-pn="channel" data-arg="' + esc(c.id) + '">' +
        (c.art ? '<img class="pn-thumb" src="' + esc(c.art) + '" alt="" loading="lazy" decoding="async">' : '<span class="pn-lead-ic">' + ic('tv') + '</span>') +
        '<span class="t"><b>' + esc(c.name) + '</b>' + (c.subtitle ? '<span>' + esc(c.subtitle) + '</span>' : '') + '</span>' + ic('chev', 'chev flip') + '</button></li>';
    }).join('');
    var none = '<p class="pn-note">' + esc(T('dt.noneShown')) + '</p>', tv = !hidden('channels'), radio = !hidden('audio');
    scr.innerHTML = appbar(T('nav.live'), T('sec.liveSub')) + '<section class="pn-section first" id="pn-live-list">' +
      (tv ? (radio ? '<div class="pn-sechead"><h2>' + esc(T('pn.channels')) + '</h2></div>' : '') + (list ? '<ul class="pn-list pn-card">' + list + '</ul>' : none) : '') +
      (radio ? (tv ? '<div class="pn-sechead" id="pn-live-radio"><h2>' + esc(T('pn.radios')) + '</h2></div>' : '') + (radiosHtml() || none) : '') +
      '<ul class="pn-list pn-card pn-gap"><li><button type="button" class="pn-row" data-pn="room" data-arg="channels">' +
        '<span class="pn-lead-ic">' + ic('layers') + '</span><span class="t"><b>' + esc(T('dt.content')) + '</b><span>' + esc(T('dt.contentHint')) + '</span></span>' + ic('chev', 'chev flip') + '</button></li></ul></section>';
  }

  /* Settings route */
  function sw(on, act, arg, label, next) {
    return '<button type="button" class="pn-switch" role="switch" data-pn="' + act + '"' + (arg != null ? ' data-arg="' + esc(arg) + '"' : '') +
      (next ? ' data-next="' + next + '"' : '') + ' aria-checked="' + !!on + '" aria-label="' + esc(label) + '"></button>';
  }
  function navRow(act, arg, icon, label, sub, id) {
    return '<li><button type="button" class="pn-row"' + (id ? ' id="' + id + '"' : '') + ' data-pn="' + act + '"' + (arg ? ' data-arg="' + esc(arg) + '"' : '') + '>' +
      '<span class="pn-lead-ic">' + ic(icon) + '</span><span class="t"><b>' + esc(label) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span>' + ic('chev', 'chev flip') + '</button></li>';
  }
  /* Android: notification and exact-alarm access as AdhanScheduler sees them (null = unknown / not needed). */
  function alarmPerms() {
    var out = { notify: null, exact: null };
    try {
      var raw = window.IslamicAndroid && typeof window.IslamicAndroid.getAdhanStatus === 'function' ? window.IslamicAndroid.getAdhanStatus() : '';
      var s = raw ? JSON.parse(raw) : null;
      if (s && typeof s.canPostNotifications === 'boolean') out.notify = s.canPostNotifications;
      if (s && typeof s.canScheduleExactAlarms === 'boolean') out.exact = s.canScheduleExactAlarms;
    } catch (e) { /* older app: no status */ }
    if (out.exact === null) { var x = app().exactAlarms(); if (x !== null) out.exact = x; }
    return out;
  }
  function anyBellOn(st) { return BELL_KEYS.some(function (k) { return bellInfo(st, k).state !== 'off'; }); }
  /** A one-line warning when an adhan is on but Android will not deliver it on time (or at all). */
  function permissionWarning(st) {
    if (!st.nativeAlarms || !anyBellOn(st)) return '';
    var p = alarmPerms();
    return p.notify === false ? 'pn.notifyWarn' : p.exact === false ? 'pn.exactWarn' : '';
  }
  function permWarn(st, inSettings) {
    var key = permissionWarning(st);
    if (!key) return '';
    var notify = key === 'pn.notifyWarn', act = notify ? 'alarmNotify' : 'alarmAccess';
    return '<p class="pn-note warn" role="note">' + esc(T(key)) + '</p>' +
      (inSettings || !app().hasAction(act) ? '' : '<button type="button" class="pn-btn ghost sm" data-pn="act" data-arg="' + act + '">' + ic('check', 'sm') + '<span>' + esc(T(notify ? 'pn.permNotify' : 'pn.permAlarm')) + '</span></button>');
  }
  function permBtn(act, icon, label, ok) {
    return '<button type="button" class="pn-btn ' + (ok ? 'tonal is-ok' : 'ghost') + ' sm" data-pn="act" data-arg="' + act + '">' +
      ic(ok ? 'check' : icon, 'sm') + '<span>' + esc(label) + (ok ? ' · ' + esc(T('pn.allowed')) : '') + '</span></button>';
  }
  function swRow(icon, label, sub, switchHtml) {
    return '<li class="pn-row static"><span class="pn-lead-ic">' + ic(icon) + '</span><span class="t"><b>' + esc(label) + '</b>' + (sub ? '<span>' + esc(sub) + '</span>' : '') + '</span>' + switchHtml + '</li>';
  }
  function renderSettings() {
    var a = app(), st = a.state();
    var scr = $('#pn-settings');
    if (!st || !scr) return;
    var simple = st.uiMode === 'simple';
    var chosen = simpleTabs();
    var ad = st.adhan;
    var nat = window.IslamicAndroid;
    var lang = (a.langs().filter(function (l) { return l.code === st.lang; })[0] || {}).name || st.lang;
    var native = !!st.nativeAlarms;
    var perms = alarmPerms();
    var html = appbar(T('pn.settings'), '', { back: true }) +
      '<section class="pn-section first"><p class="pn-grp">' + esc(T('pn.secInterface')) + '</p><ul class="pn-list pn-card">' +
        '<li class="pn-row col"><span class="t"><b>' + esc(T('pn.uiMode')) + '</b><span>' + esc(T(simple ? 'pn.simpleSub' : 'pn.advancedSub')) + '</span></span>' +
          '<div class="pn-seg" role="radiogroup" aria-label="' + esc(T('pn.uiMode')) + '">' +
            '<button type="button" role="radio" data-pn="uiMode" data-arg="simple" aria-checked="' + simple + '">' + esc(T('simpleMode')) + '</button>' +
            '<button type="button" role="radio" data-pn="uiMode" data-arg="advanced" aria-checked="' + !simple + '">' + esc(T('advancedMode')) + '</button>' +
          '</div></li>' +
        (simple ? TABS.map(function (t) {
          if (tabHidden(t)) return '';
          if (t.id === 'home') return swRow('home', T(t.label), T('pn.homeAlways'), '');
          return swRow(t.icon, T(t.label), '', sw(chosen.indexOf(t.id) >= 0, 'simpleTab', t.id, T(t.label)));
        }).join('') + '<li class="pn-row static note"><p class="pn-note">' + esc(T('pn.minTabs')) + '</p></li>' : '') +
        '<li><button type="button" class="pn-row" data-pn="langSheet"><span class="pn-lead-ic">' + ic('globe') + '</span><span class="t"><b>' + esc(T('pn.language')) + '</b><span>' + esc(lang) + '</span></span>' + ic('chev', 'chev flip') + '</button></li>' +
      '</ul></section>' +

      '<section class="pn-section"><p class="pn-grp">' + esc(T('pn.secLook')) + '</p><ul class="pn-list pn-card">' +
        '<li class="pn-row col"><span class="t"><b>' + esc(T('themeLabel')) + '</b><span>' + esc(T('pn.themeSub')) + '</span></span>' +
          '<div class="swatches" role="radiogroup" aria-label="' + esc(T('themeLabel')) + '">' + a.themes().map(function (t) {
            var on = t.id === st.theme;
            return '<button type="button" class="swatch" role="radio" aria-checked="' + on + '" data-pn="theme" data-arg="' + t.id + '"><span class="sw sw-' + t.id + '" aria-hidden="true"></span><span class="sw-l">' + esc(t.name) + '</span></button>';
          }).join('') + '</div>' +
          '<button type="button" class="pn-btn tonal block" data-pn="applyTv">' + ic('tv', 'sm') + '<span>' + esc(T('pn.applyTv')) + '</span></button>' +
          '<p class="pn-note">' + esc(T('pn.applyTvSub')) + '</p></li>' +
        swRow('type', T('pn.largeText'), T('pn.largeTextSub'), sw(st.largePrint, 'largeText', null, T('pn.largeText'))) +
      '</ul></section>' +

      '<section class="pn-section"><p class="pn-grp">' + esc(T('pn.secPrayer')) + '</p><ul class="pn-list pn-card">' +
        navRow('city', null, 'pin', T('pn.location'), st.city) +
        navRow('act', 'setMethod', 'layers', T('pn.method'), st.methodLabel) +
      '</ul>' +
      '<p class="pn-grp">' + esc(T('pn.phoneAdhan')) + '</p><ul class="pn-list pn-card">' +
        swRow('bell', T('pn.phoneAdhan'), T(native ? 'pn.phoneAdhanSub' : 'pn.phoneAdhanWebSub'), sw(ad.enabled, 'adhanAll', null, T('pn.phoneAdhan'))) +
        BELL_KEYS.map(function (k) {
          var row = st.rows.filter(function (r) { return r.key === k; })[0] || { name: k };
          var b = bellInfo(st, k);
          b.sub = b.state === 'screen' || b.state === 'held' ? bellLabel(b) : '';
          return swRow(PRAYER_ICONS[k], row.name, b.sub, sw(b.on, 'bell', k, T('pn.adhanFor', { name: row.name }) + (b.sub ? ' · ' + b.sub : ''), b.next));
        }).join('') +
        (native && nat
          ? '<li class="pn-row col"><span class="t"><b>' + esc(T('pn.adhanPerms')) + '</b><span>' + esc(T('pn.adhanPermsSub')) + '</span></span>' +
            permWarn(st, true) +
            '<div class="pn-btnrow">' +
              (a.hasAction('alarmNotify') ? permBtn('alarmNotify', 'bell', T('pn.permNotify'), perms.notify) : '') +
              (a.hasAction('alarmAccess') && perms.exact !== null ? permBtn('alarmAccess', 'check', T('pn.permAlarm'), perms.exact) : '') +
              '<button type="button" class="pn-btn ghost sm" data-pn="act" data-arg="testAdhan">' + ic('play', 'sm') + '<span>' + esc(T('pn.testAdhan')) + '</span></button>' +
            '</div></li>'
          : '<li class="pn-row static note"><p class="pn-note">' + esc(T('pn.adhanWebNote')) + '</p></li>') +
      '</ul>' +
      '<p class="pn-grp">' + esc(T('pn.tvAdhan')) + '</p><ul class="pn-list pn-card">' +
        '<li class="pn-row col"><span class="t"><b>' + esc(T('pn.tvAdhan')) + '</b><span>' + esc(T('pn.tvAdhanSub')) + '</span></span>' +
          '<div class="pn-btnrow"><button type="button" class="pn-btn tonal sm" data-pn="tvAdhan" data-arg="on">' + ic('bell', 'sm') + '<span>' + esc(T('pn.tvAdhanOn')) + '</span></button>' +
          '<button type="button" class="pn-btn ghost sm" data-pn="tvAdhan" data-arg="off">' + ic('belloff', 'sm') + '<span>' + esc(T('pn.tvAdhanOff')) + '</span></button></div></li>' +
      '</ul></section>' +

      '<section class="pn-section"><p class="pn-grp">' + esc(T('pn.secTv')) + '</p><ul class="pn-list pn-card">' +
        navRow('tv', null, 'remote', T(tvPaired() ? 'tvRemoteBtn' : 'pn.pairTv'), T('pn.remoteSub')) +
      '</ul></section>' +

      '<section class="pn-section"><p class="pn-grp">' + esc(T('pn.secMore')) + '</p><ul class="pn-list pn-card">' +
        (hidden('library') ? '' : navRow('act', 'openBooks', 'library', T('pn.bookSources'))) +
        navRow('khatmah', null, 'users', T('khatmahTitle')) +
        (hidden('qibla') ? '' : navRow('qibla', null, 'compass', T('pn.qiblaTitle'))) +
        navRow('allSettings', null, 'gear', T('pn.allSettings'), T('pn.allSettingsSub'), 'pn-all-settings') +
      '</ul></section>';
    scr.innerHTML = html;
  }

  /* Menu */
  function renderMenu() {
    function item(act, icon, label, arg) {
      return '<button type="button" class="pn-row" role="menuitem" data-pn="' + act + '"' + (arg ? ' data-arg="' + arg + '"' : '') + '><span class="pn-lead-ic">' + ic(icon) + '</span><span class="t"><b>' + esc(label) + '</b></span></button>';
    }
    var a = app();
    el.menu.setAttribute('aria-label', T('pn.more'));
    el.menu.innerHTML = item('settings', 'gear', T('pn.settings')) + (hidden('qibla') ? '' : item('qibla', 'compass', T('pn.qiblaTitle'))) +
      item('khatmah', 'users', T('khatmahTitle')) +
      item('night', 'moon', T('nightDim')) +
      (a.hasAction('openMasjid') ? item('act', 'mosque', T('masjidMode'), 'openMasjid') : '') +
      (hidden('library') ? '' : item('act', 'library', T('pn.bookSources'), 'openBooks'));
  }

  /* Mini player */
  function renderMini() {
    var a = app();
    if (!a || !el.mini) return;
    var st = a.audio();
    var room = a.activeRoom();
    var show = !!(st && st.active && st.mode !== 'mushaf' && !(room === 'audio' && ST.view === 'room'));
    if (show) {
      var title = st.title || T('nav.live');
      // The button already shows a pause. Keep the reciter or station line for it.
      var sub = !st.loading && !st.error && st.subtitle || playbackStatus(st);
      var art = radioArt(st);
      var sig = [title, sub, st.playing, art, root.lang].join('|');
      if (el.mini.dataset.sig !== sig) {
        var focused = el.mini.contains(document.activeElement) && rememberControl(document.activeElement);
        el.mini.dataset.sig = sig;
        el.mini.innerHTML = (art ? '<img src="' + esc(art) + '" alt="">' : '<span class="pn-lead-ic">' + ic(st.mode === 'radio' ? 'radio' : 'headphones') + '</span>') +
          '<button type="button" class="t" data-pn="miniOpen"><b>' + esc(title) + '</b><span>' + (st.playing ? '<i class="dot-live" aria-hidden="true"></i>' : '') + '<span class="tx">' + esc(sub) + '</span></span></button>' +
          '<button type="button" class="pn-iconbtn" data-pn="miniStop" aria-label="' + esc(T('pn.stop')) + '">' + ic('x') + '</button>' +
          '<button type="button" class="play" data-pn="miniToggle" aria-label="' + esc(T(st.playing ? 'pn.pause' : 'pn.play')) + '">' + ic(st.playing ? 'pause' : 'play') + '</button>';
        restoreControl(focused);
      }
    }
    if (el.mini.hidden === show) el.mini.hidden = !show;
    root.toggleAttribute('data-pn-mini', show);
  }

  /* Sheets */
  function sheetHead(title, sub) {
    return '<div class="shead"><div class="grow"><h2>' + esc(title) + '</h2>' + (sub ? '<p>' + esc(sub) + '</p>' : '') + '</div>' +
      '<button type="button" class="pn-iconbtn" data-pn="close" aria-label="' + esc(T('pn.close')) + '">' + ic('x') + '</button></div>';
  }
  function sheetHtml(id) {
    var a = app();
    if (id === 'lang') {
      var cur = a.state().lang;
      return sheetHead(T('pn.chooseLang')) + '<div class="sbody"><ul class="pn-list pn-card" role="radiogroup" aria-label="' + esc(T('pn.language')) + '">' + a.langs().map(function (l) {
        return '<li><button type="button" class="pn-row" role="radio" aria-checked="' + (l.code === cur) + '" data-pn="lang" data-arg="' + l.code + '" lang="' + l.code + '"><span class="t"><b>' + esc(l.name) + '</b></span>' + (l.code === cur ? ic('check', 'on') : '') + '</button></li>';
      }).join('') + '</ul></div>';
    }
    if (id === 'qibla') return qiblaSheetHtml();
    if (id === 'bells') return bellsSheetHtml();
    return '';
  }

  /* ── Qibla: live compass from the phone's sensor ─────────────────── */
  var Q = { info: null, gps: null, heading: null, smooth: null, tilted: false, txt: null, lastBuzz: 0, permOk: false,
    sensing: false, raf: 0, seenAbs: false, aligned: false, noSensorTimer: null, gpsBusy: false, gpsTimer: null };
  function qiblaInfo() { return Q.gps || app().qibla(); }
  function dirName(q) {
    var v = T('cmp' + q.idx);
    if (!v || v === 'cmp' + q.idx) v = root.lang === 'ar' ? q.ar : q.en;
    return v || '';
  }
  function compassSvg(q) {
    var ticks = '';
    for (var i = 0; i < 72; i++) {
      var ang = i * 5 * Math.PI / 180, major = i % 6 === 0, r1 = 118, r2 = major ? 106 : 112;
      ticks += '<line x1="' + (r1 * Math.sin(ang)).toFixed(1) + '" y1="' + (-r1 * Math.cos(ang)).toFixed(1) + '" x2="' + (r2 * Math.sin(ang)).toFixed(1) + '" y2="' + (-r2 * Math.cos(ang)).toFixed(1) + '" class="' + (major ? 'tk-l' : 'tk') + '"/>';
    }
    var deg = q.deg, ka = deg * Math.PI / 180, kr = 130;
    return '<div class="compass-wrap"><svg class="compass" id="pn-compass" viewBox="-150 -150 300 300" role="img" aria-label="' + esc(T('pn.fromNorth', { d: N(q.rounded) })) + '">' +
      '<g class="rose" id="pn-rose">' +
        '<circle r="140" class="c-ring"/>' + ticks +
        '<text x="0" y="-86" class="c-lab c-n">' + esc(T('pn.north')) + '</text><text x="88" y="6" class="c-lab">' + esc(T('pn.east')) + '</text>' +
        '<text x="0" y="96" class="c-lab">' + esc(T('pn.south')) + '</text><text x="-88" y="6" class="c-lab">' + esc(T('pn.west')) + '</text>' +
        '<g transform="rotate(' + deg.toFixed(1) + ')"><path d="M0 -104 L11 -40 L0 -48 L-11 -40Z" class="nd"/></g>' +
        '<g transform="translate(' + (kr * Math.sin(ka)).toFixed(1) + ' ' + (-kr * Math.cos(ka)).toFixed(1) + ')"><circle r="15" class="k-bg"/><rect x="-6.5" y="-6.5" width="13" height="13" rx="1.5" class="k-cube"/><rect x="-6.5" y="-3" width="13" height="2.4" class="k-band"/></g>' +
      '</g>' +
      '<circle r="46" class="c-hub"/><text y="4" class="c-deg">' + esc(N(q.rounded)) + '°</text><text y="26" class="c-sub">' + esc(dirName(q)) + '</text>' +
      '<path d="M0 -146 l-9 -0 l9 16 l9 -16z" class="c-heading"/></svg></div>';
  }
  function qiblaSheetHtml() {
    var q = qiblaInfo();
    if (!q) return sheetHead(T('pn.qiblaTitle')) + '<div class="sbody"><p class="pn-note">' + esc(T('pn.qiblaNA')) + '</p></div>';
    var nat = window.IslamicAndroid;
    var canGps = !!((nat && typeof nat.requestSanctuaryGps === 'function') || navigator.geolocation);
    return sheetHead(T('pn.qiblaTitle'), q.city || '') + '<div class="sbody">' +
      (q.nearMakkah ? '<p class="q-live">' + esc(T('pn.inMakkah')) + '</p>' : compassSvg(q) +
        '<p class="q-live off" id="pn-q-live" aria-live="polite"><i class="dot-live" aria-hidden="true"></i><span id="pn-q-live-t">' + esc(T('pn.qiblaStarting')) + '</span></p>' +
        '<button type="button" class="pn-btn tonal block" id="pn-q-enable" data-pn="qiblaEnable" hidden>' + ic('compass', 'sm') + '<span>' + esc(T('pn.qiblaEnable')) + '</span></button>') +
      '<div class="q-stats"><div><span>' + esc(T('pn.qiblaBearing')) + '</span><b class="num">' + esc(T('pn.fromNorth', { d: N(q.rounded) })) + '</b></div>' +
        '<div><span>' + esc(T('pn.distance')) + '</span><b class="num">' + esc(T('pn.km', { n: NF(Math.round(q.distanceKm)) })) + '</b></div></div>' +
      (canGps && !Q.gps ? '<button type="button" class="pn-btn primary block" id="pn-q-gps" data-pn="qiblaGps"' + (Q.gpsBusy ? ' disabled' : '') + '>' + ic('gps', 'sm') + '<span>' + esc(T(Q.gpsBusy ? 'pn.locating' : 'pn.useGps')) + '</span></button>' : '') +
      '<p class="q-foot">' + esc(Q.gps ? T('pn.qiblaGps') : T('pn.qiblaFor', { city: q.city || '' })) + ' ' + esc(T('pn.qiblaCalibrate')) + '</p>' +
      '</div>';
  }
  function startQibla() {
    var q = qiblaInfo();
    Q.info = q;
    Q.aligned = false;
    Q.smooth = null;
    Q.tilted = false;
    Q.txt = { live: T('pn.qiblaLive'), aligned: T('pn.qiblaAligned'), flat: T('pn.qiblaFlat') };
    if (!q || q.nearMakkah) return;
    startSensor(false);
  }
  function screenAngle() {
    try { if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') return window.screen.orientation.angle; } catch (e) { /* old WebView */ }
    return typeof window.orientation === 'number' ? window.orientation : 0;
  }
  function onOrient(e) {
    var h = null;
    var abs = e.absolute === true || e.type === 'deviceorientationabsolute';
    if (typeof e.webkitCompassHeading === 'number' && isFinite(e.webkitCompassHeading)) h = e.webkitCompassHeading + screenAngle();
    else if (abs && typeof e.alpha === 'number' && isFinite(e.alpha)) { Q.seenAbs = true; h = (360 - e.alpha) + screenAngle(); }
    if (h == null) return;
    h = ((h % 360) + 360) % 360;
    // Low-pass on the circle so the rose does not jitter; a big jump (re-calibration) snaps straight through.
    if (Q.smooth == null) Q.smooth = h;
    else {
      var d = ((h - Q.smooth + 540) % 360) - 180;
      Q.smooth = (((Q.smooth + (Math.abs(d) > 60 ? d : d * 0.3)) % 360) + 360) % 360;
    }
    Q.heading = Q.smooth;
    // The alpha-only heading is only right with the phone roughly flat; past ~55° of tilt ask for that.
    if (typeof e.beta === 'number' && typeof e.gamma === 'number') Q.tilted = Math.abs(e.beta) > 55 || Math.abs(e.gamma) > 55;
    if (!Q.raf) Q.raf = requestAnimationFrame(paintHeading);
  }
  function setLive(text, on) {
    var p = document.getElementById('pn-q-live'), t = document.getElementById('pn-q-live-t');
    if (p) p.classList.toggle('off', !on);
    if (t && t.textContent !== text) t.textContent = text;
  }
  function paintHeading() {
    Q.raf = 0;
    var rose = document.getElementById('pn-rose'), svg = document.getElementById('pn-compass');
    if (!rose || Q.heading == null || !Q.info) return;
    clearTimeout(Q.noSensorTimer);
    rose.setAttribute('transform', 'rotate(' + (-Q.heading).toFixed(1) + ')');
    var diff = Math.abs(((Q.info.deg - Q.heading + 540) % 360) - 180);
    // Hysteresis: lock on under 4°, let go only past 7°; one short buzz per lock, at most every 1.5 s.
    var aligned = Q.aligned ? diff <= 7 : diff < 4;
    if (Q.tilted) aligned = false;
    if (aligned !== Q.aligned) {
      Q.aligned = aligned;
      if (svg) svg.classList.toggle('aligned', aligned);
      var now = Date.now();
      if (aligned && now - (Q.lastBuzz || 0) > 1500) { Q.lastBuzz = now; buzz(40); }
    }
    var tx = Q.txt || {};
    setLive(Q.tilted ? tx.flat : aligned ? tx.aligned : tx.live, true);
    var en = document.getElementById('pn-q-enable');
    if (en) en.hidden = true;
  }
  /**
   * Listen straight away everywhere. Only when the platform has requestPermission (iOS, some Chromium builds) and
   * no reading arrives within 1 s does the sheet offer "Enable compass"; the tap asks once and is remembered for
   * the rest of the session (re-opening the sheet or switching to GPS does not ask again).
   */
  function startSensor(fromTap) {
    if (!window.DeviceOrientationEvent) { noSensor(); return; }
    var req = window.DeviceOrientationEvent.requestPermission;
    if (fromTap && typeof req === 'function') {
      try {
        req.call(window.DeviceOrientationEvent).then(function (res) {
          if (res === 'granted') { Q.permOk = true; if (ST.sheet === 'qibla') listen(); } else showEnable(true);
        }, function () { showEnable(true); });
      } catch (e) { showEnable(true); }
      return;
    }
    listen();
  }
  function listen() {
    if (!Q.sensing) {
      Q.sensing = true;
      window.addEventListener('deviceorientationabsolute', onOrient);
      window.addEventListener('deviceorientation', onOrient);
    }
    clearTimeout(Q.noSensorTimer);
    var mayNeedTap = typeof window.DeviceOrientationEvent.requestPermission === 'function' && !Q.permOk;
    Q.noSensorTimer = setTimeout(mayNeedTap ? function () { if (Q.heading == null) showEnable(); } : noSensor, mayNeedTap ? 1000 : 2500);
  }
  function showEnable(denied) {
    var en = document.getElementById('pn-q-enable');
    if (en) en.hidden = !!denied;
    setLive(T(denied ? 'pn.qiblaDenied' : 'pn.qiblaNeedsPermission'), false);
  }
  function noSensor() {
    if (Q.heading != null) return;
    setLive(T('pn.qiblaNoSensor'), false);
  }
  function stopSensor() {
    clearTimeout(Q.noSensorTimer);
    if (Q.raf) { cancelAnimationFrame(Q.raf); Q.raf = 0; }
    Q.heading = null;
    Q.smooth = null;
    if (!Q.sensing) return;
    Q.sensing = false;
    Q.seenAbs = false;
    window.removeEventListener('deviceorientationabsolute', onOrient);
    window.removeEventListener('deviceorientation', onOrient);
  }
  function gpsDone(lat, lng) {
    if (!Q.gpsBusy) return false;
    Q.gpsBusy = false;
    clearTimeout(Q.gpsTimer);
    var info = app().qiblaAt(lat, lng);
    if (!info) { gpsFail(); return true; }
    Q.gps = Object.assign({}, info, { city: T('pn.myLocation') });
    if (ST.sheet === 'qibla') { stopSensor(); openSheet('qibla'); }
    return true;
  }
  function gpsFail() {
    if (!Q.gpsBusy && !Q.gpsTimer) return;
    Q.gpsBusy = false;
    clearTimeout(Q.gpsTimer);
    Q.gpsTimer = null;
    toast(T('pn.gpsFailed'));
    var b = document.getElementById('pn-q-gps');
    if (b) { b.disabled = false; var s = $('span', b); if (s) s.textContent = T('pn.useGps'); }
  }
  function requestGps() {
    if (Q.gpsBusy) return;
    Q.gpsBusy = true;
    var b = document.getElementById('pn-q-gps');
    if (b) { b.disabled = true; var s = $('span', b); if (s) s.textContent = T('pn.locating'); }
    Q.gpsTimer = setTimeout(gpsFail, 20000);
    var nat = window.IslamicAndroid;
    if (nat && typeof nat.requestSanctuaryGps === 'function') {
      // qibla-screen.js owns the native callbacks; put ours in front of them while this request is pending.
      var prevOk = window.__onSanctuaryGps, prevErr = window.__onSanctuaryGpsError;
      var restore = function () { window.__onSanctuaryGps = prevOk; window.__onSanctuaryGpsError = prevErr; };
      window.__onSanctuaryGps = function (lat, lon) { restore(); if (!gpsDone(lat, lon) && typeof prevOk === 'function') prevOk(lat, lon); };
      window.__onSanctuaryGpsError = function (msg) { restore(); if (Q.gpsBusy) gpsFail(); else if (typeof prevErr === 'function') prevErr(msg); };
      try { nat.requestSanctuaryGps(); } catch (e) { restore(); gpsFail(); }
      return;
    }
    try {
      navigator.geolocation.getCurrentPosition(function (p) { gpsDone(p.coords.latitude, p.coords.longitude); }, gpsFail,
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 });
    } catch (e) { gpsFail(); }
  }

  // The player and the content editor follow long lists. Let the room
  // observers complete their normal scroll reset before revealing the tool.
  function revealRoomTool(room) {
    requestAnimationFrame(function () {
      var a = app();
      if (!ST.active || a.activeRoom() !== room || a.topModal()) return;
      var target = room === 'audio' ? $('#audio-listen .sec-title') :
        room === 'channels' ? $('#room-channels .pc-studio') : null;
      if (target && target.offsetHeight) target.scrollIntoView({ block: 'start', behavior: 'instant' });
    });
  }

  /* ── events ──────────────────────────────────────────────────────── */
  function onClick(e) {
    var t = e.target.closest('[data-pn]');
    if (!t || t.disabled || !(el.pn.contains(t) || el.home.contains(t))) return;
    // Exit transitions can still paint the previous menu/sheet for a fraction of a second.
    if (el.menu.contains(t) !== ST.menu || el.sheet.contains(t) !== !!ST.sheet) return;
    var act = t.getAttribute('data-pn'), arg = t.getAttribute('data-arg');
    var a = app();
    if (!a) return;
    if (act === 'openPage' || act === 'openSurah' || act === 'openJuz' || act === 'openHadith' || act === 'room') {
      ST.roomOrigin = origin(rememberControl(t));
    }
    switch (act) {
      case 'tab': goTab(arg); break;
      case 'menu': if (ST.menu) closeOverlays(); else openMenu(t); break;
      case 'close': closeOverlays(); break;
      case 'back': closeRoute(); break;
      case 'settings': route('settings', t); break;
      case 'qibla': route('qibla', t); break;
      case 'khatmah': closeOverlays(true); a.act('openKhatmah'); break;
      case 'tasbih': closeOverlays(true); if (!hidden('adhkar')) a.openAdhkar('prayer'); break;
      case 'night': closeOverlays(true); a.act('nightDim'); break;
      case 'city': closeOverlays(true); guarded(function () { a.act('setCity'); }); break;
      case 'tv': openTv('tab=remote'); break;
      case 'act':
        closeOverlays(true);
        if (arg === 'openBooks' && hidden('library')) break;
        if (arg === 'setMethod') guarded(function () { a.act(arg); }); else a.act(arg);
        break;
      case 'room':
        closeOverlays(true);
        if (hidden(arg)) break;
        a.showRoom(arg);
        revealRoomTool(arg);
        break;
      case 'allSettings': a.openFullSettings(); break;
      case 'bells': guarded(function () { openSheet('bells', t); ST.pinOk = safeOn() ? 'pin' : 'open'; }); break;
      case 'bell': {
        // "On" means the adhan will sound; a silent ("on screen only" / quiet hours) bell counts as off.
        var key = arg, on = t.getAttribute('data-next') ? t.getAttribute('data-next') === 'on' : t.getAttribute('aria-checked') !== 'true';
        guarded(function () { setBell(key, on); });
        break;
      }
      case 'adhanAll': {
        var all = t.getAttribute('aria-checked') !== 'true';
        guarded(function () {
          a.setAdhanEnabled(all);
          if (all) callFirst(window.IslamicAndroid, ['requestNotificationPermission']);
          toast(T(all ? 'pn.adhanAllOn' : 'pn.adhanAllOff'));
          refresh();
        });
        break;
      }
      case 'readCard': a.openCard(+arg); break;
      case 'shareCard': shareCard(+arg); break;
      case 'openPage': a.openPage(+arg || 1); break;
      case 'openSurah': a.openSurah(+arg); break;
      case 'openJuz': { var v = window.__ISLAMIC_APP__.v53; if (v && v.openJuz) v.openJuz(+arg); break; }
      case 'listenSurah': a.act('audioQuick', String(+arg || 1)); setTimeout(refreshAudio, 250); break;
      case 'quranSeg': selectQuranSegment(arg, false); break;
      case 'openAdhkar': openDhikr(t, arg); break;
      case 'openHadith': if (!hidden('adhkar')) a.openHadith(); break;
      case 'radio': if (!hidden('audio')) { a.playRadio(arg); setTimeout(refreshAudio, 250); } break;
      case 'channel': if (!hidden('channels')) a.openChannel(arg); break;
      case 'miniToggle': a.act('npToggle'); setTimeout(refreshAudio, 200); break;
      case 'miniStop': a.act('npStop'); setTimeout(refreshAudio, 200); break;
      case 'miniOpen': {
        var au = a.audio() || {};
        var from = ST.view === 'shell' && !ST.route && origin(rememberControl(t));
        if (au.mode === 'radio') {
          if (hidden('audio')) break;
          // A mini player shortcut is reversible even though radio is a tab,
          // unlike the shared recitation room. Explicit tab changes clear it.
          if (!from || ST.tab !== 'live') {
            goTab('live');
            ST.radioOrigin = from;
          }
          var station = $('#pn-live [data-pn="radio"][aria-pressed="true"]');
          if (station) {
            station.focus({ preventScroll: true });
            station.scrollIntoView({ block: 'center' });
          }
        } else {
          a.act('npOpen');
          if (a.activeRoom() === 'audio') {
            if (from) ST.roomOrigin = from;
            revealRoomTool('audio');
          }
        }
        break;
      }
      case 'uiMode': guarded(function () { a.act('setUiMode', arg); setTimeout(refresh, 80); }); break;
      case 'simpleTab': guarded(function () { toggleSimpleTab(arg); }); break;
      case 'langSheet': openSheet('lang', t); break;
      case 'lang': closeOverlays(); guarded(function () { a.act('setLang', arg); setTimeout(refresh, 30); }); break;
      case 'theme': guarded(function () { a.act('setTheme', arg); setTimeout(refresh, 30); }); break;
      case 'largeText': guarded(function () { a.act('toggleLargePrint'); setTimeout(refresh, 30); }); break;
      case 'applyTv': guarded(function () { openTv('tab=settings&theme=' + a.state().theme); }); break;
      case 'tvAdhan': guarded(function () { openTv('tab=settings&adhan=' + (arg === 'on' ? 'on' : 'off')); }); break;
      case 'qiblaEnable': startSensor(true); break;
      case 'qiblaGps': requestGps(); break;
    }
  }
  /** One bell, with a toast that says what will really happen (sound, silent for now, or off). */
  function setBell(key, on) {
    var a = app();
    a.setPrayerAdhan(key, on);
    buzz(10);
    // Android 13+: the first bell asks for notification permission (a no-op once granted).
    if (on) callFirst(window.IslamicAndroid, ['requestNotificationPermission']);
    var st = a.state(), row = st.rows.filter(function (r) { return r.key === key; })[0];
    var name = row ? row.name : key, b = bellInfo(st, key);
    var warning = on && b.on && permissionWarning(st);
    refresh();
    if (!on) toast(T('pn.adhanSilenced', { name: name }));
    else if (warning) {
      var notice = $('#pn-bell-warning .warn', el.sheet);
      if (ST.sheet !== 'bells' || !notice || notice.getBoundingClientRect().bottom > window.innerHeight) toast(T(warning));
    } else if (b.on) toast(T(st.nativeAlarms ? 'pn.adhanWillSound' : 'pn.adhanWillSoundWeb', { name: name }));
    else toast(T('pn.adhanHeld', { name: name, why: T(b.why === 'visual' ? 'pn.whyVisual' : b.why === 'silence' ? 'pn.whySilence' : 'pn.whyQuiet') }));
  }
  function onInput(e) {
    if (e.target.id !== 'pn-surah-q') return;
    ST.surahQuery = e.target.value;
    filterSurahs(ST.surahQuery);
  }
  function filterSurahs(value) {
    var q = surahKey(value), any = false;
    $$('#pn-surahs > li').forEach(function (li) {
      li.hidden = !!q && li.getAttribute('data-q').indexOf(q) < 0;
      if (!li.hidden) any = true;
    });
    $('#pn-surahs').hidden = !any;
    $('#pn-surah-empty').hidden = any;
  }
  function toggleSimpleTab(id) {
    var list = simpleTabs().filter(function (x) { return x !== 'home'; });
    var i = list.indexOf(id);
    if (i >= 0) {
      // Family-hidden choices stay saved, but cannot count towards the visible minimum.
      if (visibleTabs().length <= 2) { toast(T('pn.minTabs')); refresh(); return; }
      list.splice(i, 1);
    } else list.push(id);
    lsSet(SIMPLE_KEY, JSON.stringify(list));
    refresh();
  }
  function shareCard(index) {
    var c = app().cards(200).filter(function (x) { return x.index === index; })[0];
    if (!c) return;
    var text = c.text + (c.source ? '\n— ' + c.source : '');
    if (navigator.share) { navigator.share({ text: text }).catch(function () { /* dismissed */ }); return; }
    try {
      navigator.clipboard.writeText(text).then(function () { toast(T('pn.copied')); }, function () { toast(T('pn.shareNA')); });
    } catch (e) { toast(T('pn.shareNA')); }
  }

  /* ── live updates ────────────────────────────────────────────────── */
  // Choices made inside the app's own dialogs (city, method, Khatmah) show up when the dialog closes. The poll
  // only runs while the shell is on.
  var modalPoll = null, hadModal = false;
  function startModalPoll() {
    if (modalPoll) return;
    hadModal = false;
    modalPoll = setInterval(function () {
      if (!ST.active) return;
      var open = app().topModal();
      if (hadModal && !open) refresh();
      hadModal = open;
    }, 400);
  }
  function stopModalPoll() { clearInterval(modalPoll); modalPoll = null; }
  var ticker = null;
  function startTicker() { if (!ticker) ticker = setInterval(tick, 1000); }
  function stopTicker() { clearInterval(ticker); ticker = null; }
  function tick() {
    if (!ST.active || document.hidden) return;
    var a = app();
    if (ST.view === 'shell' && !ST.route && ST.tab === 'home') {
      var st = a.state();
      if (st) {
        if (prayerSig(st) !== ST.lastSig) {
          renderHome();
          if (ST.sheet === 'bells') renderBells();
        }
      }
    }
    refreshAudio();
  }
  var lastAudioSig = '';
  function refreshAudio() {
    if (!ST.active) return;
    renderMini();
    var st = app().audio() || {};
    var sig = [st.active, st.mode, st.radioId, st.playing, st.loading, !!st.error, !!st.retryAt].join('|');
    if (sig === lastAudioSig) return;
    lastAudioSig = sig;
    if (ST.view === 'shell' && !ST.route && ST.tab === 'live') {
      var y = window.scrollY;
      var focused = rememberControl(document.activeElement);
      renderScreen(ST.tab);
      window.scrollTo(0, y);
      restoreControl(focused);
    }
  }
  function refresh() {
    if (!ST.active) return;
    var y = window.scrollY;
    var focused = rememberControl(document.activeElement);
    renderCurrent();
    syncView();
    window.scrollTo(0, y);
    restoreControl(focused);
  }

  /* ── wiring ──────────────────────────────────────────────────────── */
  // The TV (webOS / Android TV) and the wallpaper never show the shell: install nothing there, not even observers.
  var offPhone = false;
  try {
    var layout0 = window.__ITV_LAYOUT__;
    offPhone = !!(layout0 && layout0.isTvPlatform()) || /(?:^|[?&])wallpaper=1/.test(location.search);
  } catch (e) { offPhone = false; }
  if (offPhone) {
    window.PhoneShell = { active: function () { return false; }, route: function () { return false; }, tab: function () {}, openTv: function () {} };
    return;
  }
  new MutationObserver(function (list) {
    var layout = list.some(function (m) { return m.attributeName === 'data-mobile-ux'; });
    if (layout) sync();
    else if (ST.active) refresh();
  }).observe(root, { attributes: true, attributeFilter: ['data-mobile-ux', 'lang', 'data-theme', 'data-fs'] });
  new MutationObserver(function () { sync(); }).observe(body, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(function () { if (ST.active) syncView(); }).observe(stage, { attributes: true, attributeFilter: ['data-room'] });
  // Safe Mode, family hidden sections, the UI mode or the content lists changed (family sync, the companion, the Settings dialog).
  document.addEventListener('itv:ui-sync', function () {
    if (!ST.active) return;
    if (ST.route === 'settings' && safeOn() && ST.pinOk !== 'pin') {
      closeOverlays(true);
      ST.route = null;
      ST.pinOk = false;
    }
    if (ST.sheet === 'qibla' && hidden('qibla')) closeOverlays(true);
    if (ST.sheet === 'bells' && safeOn() && ST.pinOk !== 'pin') closeOverlays(true);
    syncView();
    refresh();
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && ST.active) { applyFontScale(); refresh(); } });
  // Run before the shared TV key handler. Its D-pad cursor may still point at a different
  // Home action behind the menu. Leave native button activation and platform Back intact.
  window.addEventListener('keydown', function (e) {
    if (!ST.active || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || app().topModal()) return;
    if (e.key === 'Tab') {
      if (ST.menu) closeOverlays();
      else if (ST.sheet || ST.dhikrOrigin) cycleDialogFocus(e, ST.sheet ? el.sheet : el.dhikr);
      return;
    }
    if (e.key === 'Escape' && (ST.sheet || ST.menu)) {
      e.stopPropagation();
      e.preventDefault();
      if (!e.repeat) closeOverlays();
      return;
    }
    var t = e.target;
    if (!t || !t.closest) return;
    var inDhikr = ST.dhikrOrigin && el.dhikr.contains(t);
    if (!inDhikr && !t.closest('#pn, #room-home [data-pn], #m-more-btn')) return;
    // Leave native scrolling to the focused text instead of moving the TV cursor.
    if (inDhikr && t.closest('.df-body') && /^(ArrowUp|ArrowDown|PageUp|PageDown|Home|End| )$/.test(e.key)) {
      e.stopPropagation();
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      if (t.closest('button')) {
        e.stopPropagation();
        if (e.repeat) e.preventDefault();
      }
    } else if ((ST.menu || ST.sheet) && /^(ArrowUp|ArrowDown|Home|End)$/.test(e.key)) {
      e.stopPropagation();
      if (ST.menu || ST.sheet === 'lang') onChoiceKey(e);
    } else if (inDhikr && t.id === 'df-count-btn' && /^(ArrowLeft|ArrowRight)$/.test(e.key)) {
      // The shared reader's D-pad direction is fixed to the Arabic layout.
      e.stopPropagation();
      e.preventDefault();
      var forward = root.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
      $(e.key === forward ? '#df-next' : '#df-prev', el.dhikr).click();
    } else if (t.closest('[data-pn="quranSeg"]') && /^(ArrowLeft|ArrowRight|Home|End)$/.test(e.key)) {
      onSegmentKey(e);
    }
  }, true);

  (function waitReady() {
    var a = app();
    if (a && a.ready()) { sync(); return; }
    setTimeout(waitReady, 100);
  })();

  window.PhoneShell = {
    active: function () { return ST.active; },
    route: function (name) {
      if (name !== 'settings' && name !== 'qibla') return false;
      if (ST.active) return route(name);
      if (!wouldActivate()) return false;
      ST.pendingRoute = name;
      return true;
    },
    tab: function (id) { if (ST.active) goTab(id); },
    openTv: openTv
  };
})();
