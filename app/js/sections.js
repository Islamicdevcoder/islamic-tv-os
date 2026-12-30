/* ═══════════════════════════════════════════════════════════════════════
   Islamic TV OS · main sections
   The one list of the main sections. The dock (TV, desktop, extension, web), the phone's tab bar (phone-shell.js)
   and the Home tiles all read it, so every edition has the same sections, in the same order, with the same names.

     Section   Rooms            Holds
     home      home             prayer times and the reading card
     quran     mushaf + audio   the Mushaf; recitations and local files
     adhkar    adhkar           adhkar, hadith and the dhikr counter
     scholars  youtube          scholar libraries
     live      channels         the Islamic channels (from the dish on a TV with a tuner, live streams elsewhere),
                                then the radios
     tv        tv               the whole tuner, installed apps and inputs (only a TV that has them)

   Room ids stay as they are: saved state, deep links and the companion use them.
   ═══════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  /* `off` names the family "hidden section" (family-sync.js) that closes a room; "channels" closes TV and the channels in Live,
     "audio" the recitations and the radios in Live. Live itself closes when both are hidden.
     `adv`: Simple Mode leaves the section out. `phoneIcon` is phone-shell.js's own icon set. */
  var ROOMS = {
    mushaf: 'mushaf', audio: 'audio', adhkar: 'adhkar', youtube: 'youtube', channels: 'channels', tv: 'channels'
  };
  var ALL = [
    { id: 'home', rooms: ['home'], label: 'nav.home', icon: 'home', phoneIcon: 'home' },
    { id: 'quran', rooms: ['mushaf', 'audio'], label: 'nav.quran', icon: 'mushaf', phoneIcon: 'book' },
    { id: 'adhkar', rooms: ['adhkar'], label: 'nav.adhkar', icon: 'beads', phoneIcon: 'beads' },
    { id: 'scholars', rooms: ['youtube'], label: 'nav.scholars', icon: 'scholar', phoneIcon: 'cap' },
    { id: 'live', rooms: ['channels'], label: 'nav.live', icon: 'live', phoneIcon: 'radio' },
    { id: 'tv', rooms: ['tv'], label: 'nav.tv', icon: 'tv', phoneIcon: 'tv', adv: true }
  ];

  var caps = window.TvBridge && window.TvBridge.getPlatformCapabilities ? window.TvBridge.getPlatformCapabilities() : {};
  var hasTv = !!(caps.hasSatellite || caps.hasLgApps || caps.isAndroidTv);
  var LIST = ALL.filter(function (s) { return s.id !== 'tv' || hasTv; });
  // The Quran section opens the room it was left on.
  var last = { quran: 'mushaf' };
  var off = [];

  function $(sel) { return document.querySelector(sel); }
  function T(key) { var i = window.IslamicI18n; return i ? i.t(key) : key; }
  function get(id) { return LIST.filter(function (s) { return s.id === id; })[0]; }
  function of(room) {
    var s = LIST.filter(function (x) { return x.rooms.indexOf(room) >= 0; })[0];
    return s ? s.id : 'home';
  }
  function isOff(name) { return off.indexOf(name) >= 0; }
  /** A room the family settings hide, or one this device does not have. */
  function closed(room) {
    if (room === 'tv' && !hasTv) return true;
    if (room === 'channels') return isOff('channels') && isOff('audio');
    return room !== 'home' && isOff(ROOMS[room] || room);
  }
  function openRooms(id) { var s = get(id); return s ? s.rooms.filter(function (r) { return !closed(r); }) : []; }
  function roomFor(id) {
    var open = openRooms(id);
    return open.indexOf(last[id]) >= 0 ? last[id] : open[0] || 'home';
  }
  function hide(sections) {
    off = (sections || []).slice();
    LIST.forEach(function (s) {
      var shut = !openRooms(s.id).length;
      [$('#dock [data-arg="' + s.id + '"]'), $('#quick-launch [data-arg="' + s.id + '"]')].forEach(function (b) { if (b) b.hidden = shut; });
    });
    [['#live-tv', 'channels'], ['#live-radio', 'audio']].forEach(function (p) { var part = $(p[0]); if (part) part.hidden = isOff(p[1]); });
    // "Continue from page …" always opens the Mushaf itself.
    $('#ql-quran').hidden = closed('mushaf');
    var segs = document.querySelectorAll('.dt-seg');
    for (var i = 0; i < segs.length; i++) segs[i].hidden = openRooms('quran').length < 2;
  }

  /* ── page ────────────────────────────────────────────────────────── */
  function attr(el, map) { Object.keys(map).forEach(function (k) { el.setAttribute(k, map[k]); }); return el; }
  var dock = $('#dock');
  dock.textContent = '';
  LIST.forEach(function (s) {
    var b = attr(document.createElement('button'), {
      type: 'button', 'class': 'dock-tab' + (s.id === 'home' ? ' is-active' : ''), 'data-focusable': '', 'data-zone': 'dock',
      'data-action': 'section', 'data-arg': s.id
    });
    if (s.adv) b.setAttribute('data-adv', '');
    b.appendChild(attr(document.createElement('i'), { 'data-icon': s.icon }));
    b.appendChild(attr(document.createElement('span'), { 'data-i18n': s.label })).textContent = T(s.label);
    dock.appendChild(b);
  });
  var tile = $('#ql-tv');
  tile.hidden = !hasTv;
  // Five tiles share the row: styled for it in home.css.
  if (hasTv) $('#quick-launch').classList.add('has-tv');
  // With a tuner the tile goes straight to it, one press from Home, in Simple Mode too. The section is in the dock.
  if (caps.hasSatellite) {
    tile.setAttribute('data-action', 'openLiveTv');
    tile.removeAttribute('data-adv');
    var name = tile.querySelector('b'), sub = tile.querySelector('small');
    name.setAttribute('data-i18n', 'liveTv');
    name.textContent = T('liveTv');
    sub.setAttribute('data-i18n', 'ql.tunerSub');
    sub.textContent = T('ql.tunerSub');
  }

  window.Sections = {
    LIST: LIST,
    ids: LIST.map(function (s) { return s.id; }),
    get: get,
    of: of,
    labelOf: function (id) { return (get(id) || LIST[0]).label; },
    openRooms: openRooms,
    roomFor: roomFor,
    closed: closed,
    isOff: isOff,
    hide: hide,
    hasTv: hasTv,
    entered: function (room) { var id = of(room); if (last[id]) last[id] = room; }
  };
})();
