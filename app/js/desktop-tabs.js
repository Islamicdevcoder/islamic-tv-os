/* ═══════════════════════════════════════════════════════════════════════
   Islamic TV OS · desktop tabs
   Runs only in the desktop app. It regroups the shared rooms into Home, Quran, Adhkar, Scholars and Live before
   app.js starts, and tells app.js (window.DesktopTabs) which tab a room belongs to. Every other platform keeps the
   page exactly as index.html ships it.

     Tab       Rooms                Moved here
     quran     mushaf + audio       the full-surah player and local recitations stay in "audio"
     adhkar    adhkar (new room)    #audio-adhkar, out of "audio"
     scholars  youtube              –
     live      channels             the radios, out of "audio"

   Content customisation lives in Settings and the TV link behind the top bar's TV button (desktop-modes.js).
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var caps = window.TvBridge && window.TvBridge.getPlatformCapabilities ? window.TvBridge.getPlatformCapabilities() : {};
  if (!caps.isDesktop || caps.isAndroidPhone || caps.isAndroidTv || caps.isWallpaper || caps.isExtension) return;

  var TABS = [
    { id: 'home', rooms: ['home'], icon: 'home', label: 'pn.tabHome' },
    { id: 'quran', rooms: ['mushaf', 'audio'], icon: 'mushaf', label: 'pn.tabQuran' },
    { id: 'adhkar', rooms: ['adhkar'], icon: 'beads', label: 'pn.tabAdhkar' },
    { id: 'scholars', rooms: ['youtube'], icon: 'scholar', label: 'pn.tabScholars' },
    { id: 'live', rooms: ['channels'], icon: 'live', label: 'dt.tabLive' }
  ];
  // The Quran tab opens the view it was left on.
  var last = { quran: 'mushaf' };
  var off = [];

  function $(sel, ctx) { return (ctx || document).querySelector(sel); }
  function T(key) { var i = window.IslamicI18n; return i ? i.t(key) : key; }
  function attr(el, map) { Object.keys(map).forEach(function (k) { el.setAttribute(k, map[k]); }); return el; }
  function label(el, key) { if (el) { el.setAttribute('data-i18n', key); el.textContent = T(key); el.hidden = false; } }
  function icon(el, name) { if (el) { el.setAttribute('data-icon', name); el.removeAttribute('data-drawn'); el.textContent = ''; } }
  function button(cls, zone, action, arg, ic, key) {
    var b = attr(document.createElement('button'), { type: 'button', 'class': cls, 'data-focusable': '', 'data-zone': zone, 'data-action': action, 'data-arg': arg });
    b.appendChild(attr(document.createElement('i'), { 'data-icon': ic }));
    label(b.appendChild(document.createElement('span')), key);
    return b;
  }
  function tab(id) { return TABS.filter(function (t) { return t.id === id; })[0]; }
  function tabOf(room) {
    var t = TABS.filter(function (x) { return x.rooms.indexOf(room) >= 0; })[0];
    return t ? t.id : 'home';
  }

  /* ── what family settings hide ───────────────────────────────────── */
  function isOff(section) { return off.indexOf(section) >= 0; }
  /** Live holds the channels and the radios ("audio"), so it closes only when both sections are hidden. */
  function closed(room) { return room === 'channels' ? isOff('channels') && isOff('audio') : room !== 'home' && isOff(room); }
  function roomFor(id) {
    var t = tab(id), open = t ? t.rooms.filter(function (r) { return !closed(r); }) : [];
    return open.indexOf(last[id]) >= 0 ? last[id] : open[0] || 'home';
  }
  function hide(sections) {
    off = (sections || []).slice();
    TABS.forEach(function (t) {
      var shut = t.rooms.every(closed);
      [$('#dock [data-arg="' + t.id + '"]'), $('#quick-launch [data-arg="' + t.id + '"]')].forEach(function (b) { if (b) b.hidden = shut; });
    });
    $('#quick-launch [data-arg="mushaf"]').hidden = isOff('mushaf');
    var segs = document.querySelectorAll('.dt-seg');
    for (var i = 0; i < segs.length; i++) segs[i].hidden = isOff('mushaf') || isOff('audio');
    $('#dt-live-tv').hidden = isOff('channels');
    $('#dt-live-radio').hidden = isOff('audio');
  }

  /* ── page ────────────────────────────────────────────────────────── */
  function heading(room, ic, title, sub) {
    icon($('.rh-emblem i', room), ic);
    label($('.rh-title h1', room), title);
    if (sub) label($('.rh-title p', room), sub);
  }
  function quranSwitch(current, id) {
    var seg = attr(document.createElement('div'), { 'class': 'seg dt-seg', role: 'tablist' });
    if (id) seg.id = id;
    [['mushaf', 'mushaf', 'mushaf'], ['audio', 'headphones', 'npRecitations']].forEach(function (v) {
      var on = v[0] === current, b = button('seg-btn' + (on ? ' is-on' : ''), 'dtseg', 'dtView', v[0], v[1], v[2]);
      seg.appendChild(attr(b, { role: 'tab', 'aria-selected': String(on) }));
    });
    return seg;
  }
  function part(id, nodes) {
    var box = document.createElement('div');
    box.id = id;
    nodes.forEach(function (n) { box.appendChild(n); });
    return box;
  }

  var dock = $('#dock');
  dock.textContent = '';
  TABS.forEach(function (t) {
    dock.appendChild(button('dock-tab' + (t.id === 'home' ? ' is-active' : ''), 'dock', 'dtTab', t.id, t.icon, t.label));
  });

  var audio = $('#room-audio'), live = $('#room-channels');
  // Adhkar: a room of its own with the audio room's header.
  var adhkar = attr(document.createElement('section'), { id: 'room-adhkar', 'class': 'room room-generic', 'data-room': 'adhkar' });
  adhkar.appendChild($('.room-bg', audio).cloneNode(true));
  adhkar.appendChild($('.room-head', live).cloneNode(true));
  adhkar.appendChild($('#audio-adhkar'));
  $('#audio-adhkar', adhkar).hidden = false;
  audio.parentNode.insertBefore(adhkar, live);
  heading(adhkar, 'beads', 'pn.tabAdhkar', 'dt.adhkarSub');

  // Quran: the Mushaf and the recitations share one switch at the same end of their headers.
  audio.setAttribute('data-tab', 'listen');
  heading(audio, 'mushaf', 'pn.tabQuran', 'dt.quranSub');
  audio.querySelector('.room-head').replaceChild(quranSwitch('audio', 'audio-tabs'), $('#audio-tabs'));
  // With the radios gone the page has room for the surah index itself (app.js renderPlayer fills it).
  var index = document.createElement('h2');
  index.className = 'sec-title';
  label(index.appendChild(document.createElement('span')), 'surahIndex');
  $('#audio-listen').appendChild(index);
  $('#audio-listen').appendChild(attr(document.createElement('div'), { id: 'pl-all', 'class': 'pl-all' }));
  $('#room-mushaf .m-topbar').appendChild(quranSwitch('mushaf'));
  var name = document.createElement('h1');
  name.className = 'dt-sr';
  label(name, 'pn.tabQuran');
  $('#room-mushaf .m-topbar').insertBefore(name, $('#room-mushaf .m-title'));

  // Live: the channels, then the radios (after the TV-only sections, which stay hidden on a computer).
  heading(live, 'live', 'dt.tabLive', 'dt.liveSub');
  var scroll = $('#ch-scroll'), radios = $('#radio-grid'), channels = $('#ch-fav');
  scroll.insertBefore(part('dt-live-tv', [channels.previousElementSibling, channels]), scroll.firstChild);
  scroll.appendChild(part('dt-live-radio', [radios.previousElementSibling, $('#audio-retry'), radios]));

  heading($('#room-youtube'), 'scholar', 'pn.tabScholars');

  // Home tiles: the same four places, in the order and with the names of the tabs.
  var tiles = $('#quick-launch');
  [['quran', '[data-arg="mushaf"]'], ['adhkar', '[data-arg="audio"]', 'art-lantern'], ['scholars', '[data-arg="youtube"]'], ['live', '#ql-livetv']].forEach(function (t) {
    var tile = $(t[1], tiles);
    // "Continue from page …" always opens the Mushaf itself.
    attr(tile, { 'data-action': t[0] === 'quran' ? 'dtView' : 'dtTab', 'data-arg': t[0] === 'quran' ? 'mushaf' : t[0] });
    tile.removeAttribute('data-adv');
    label($('.ql-text b', tile), tab(t[0]).label);
    if (t[2]) {
      $('.ql-art-bg', tile).style.backgroundImage = "url('assets/img/cards/" + t[2] + ".webp')";
      $('img', tile).src = 'assets/img/cards/' + t[2] + '.webp';
    }
    tiles.appendChild(tile);
  });

  window.DesktopTabs = {
    ids: TABS.map(function (t) { return t.id; }),
    labelOf: function (id) { return (tab(id) || TABS[0]).label; },
    tabOf: tabOf,
    roomFor: roomFor,
    closed: closed,
    hide: hide,
    entered: function (room) { var id = tabOf(room); if (last[id]) last[id] = room; },
    /** "Continue listening" sits with what it continues: a station in Live, a recitation in the Quran tab. */
    placeResume: function (btn, source) {
      var host = source === 'radio' ? $('#dt-live-radio') : $('#audio-listen');
      var before = source === 'radio' ? radios : host.firstChild;
      if (btn.parentNode !== host) host.insertBefore(btn, before);
    }
  };
})();
