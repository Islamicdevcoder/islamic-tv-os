/* ════════════════════════════════════════════════════════════════════════
   Islamic TV OS · heweny-library.js (v5.4)
   «مكتبة الشيخ الكاملة»: the complete, curated library of Sheikh Abu Ishaq Al-Heweny inside the Sheikhs room.
   - Catalog: assets/library/heweny-library.json (series → episodes [{id, t}], loaded on first open).
   - Full-screen sub-view of #room-youtube: live radio, Continue Watching, category chips, search, status filter,
     series grid and a series detail with Play + Watched per episode. D-pad, mouse, touch, keyboard.
   - Watched state is keyed by YouTube video ID, so a video shared by several series counts in all of them.
   - Progress: localStorage itv.heweny.progress.v1 = { watched: {id: ts}, last: {listId, videoId, title, ts},
     updatedAt, removed: {id: ts} } and, on the TV, GET/POST {companion}/api/heweny/progress (union merge).
   Chromium 68 safe: no optional chaining, no Object.fromEntries, no flex gap on TV-critical rows.
   ════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var CATALOG_URL = 'assets/library/heweny-library.json';
  var PROGRESS_KEY = 'itv.heweny.progress.v1';
  var SCHOLAR_ID = 'huwayni';
  var CATS = ['quran', 'lectures', 'hadith', 'seerah', 'scholars', 'heart', 'fiqh', 'belief'];
  var VALID_ID = /^[A-Za-z0-9_-]{6,20}$/;

  var H = {
    data: null, lists: [], byId: {}, loading: null, failed: false,
    open: false, view: 'grid', listId: '', cat: 'all', status: 'all', query: '', tokens: [],
    progress: loadProgress(), cards: {}, gridBuilt: false, pushTimer: null, pulling: false, opener: null, qr: false
  };

  /* ─────────────────────────────────────────────── helpers */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function api() { return window.__ISLAMIC_APP__ || null; }
  function v53() { var a = api(); return a && a.v53 ? a.v53 : null; }
  function v54() { var a = api(); return a && a.v54 ? a.v54 : null; }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function T(key, vars, fb) {
    var I = window.IslamicI18n;
    var v = I && typeof I.t === 'function' ? I.t(key, vars) : '';
    if (!v || v === key) {
      v = fb || key;
      if (vars) Object.keys(vars).forEach(function (k) { v = v.split('{' + k + '}').join(vars[k]); });
    }
    return v;
  }
  function N(v) { var a = v53(); return a && typeof a.n === 'function' ? a.n(v) : String(v); }
  function icon(name) { var a = v53(); return a && typeof a.icon === 'function' ? a.icon(name) : ''; }
  function toast(msg) { var a = v53(); if (a && typeof a.toast === 'function') a.toast(msg); }
  function isTv() { var a = v54(); return !!(a && a.isTv()); }
  function invalidate() { var a = v53(); if (a && typeof a.invalidateFocus === 'function') a.invalidateFocus(); }
  function focusEl(el, opts) { var a = v54(); if (a && el) a.setFocus(el, opts); }
  function focusedEl() { var a = v54(); return a ? a.focused() : null; }
  function usable(el) { var a = v54(); return !!(a && el && a.isUsable(el)); }
  function now() { return Date.now(); }

  /** Arabic-aware search folding: no tashkeel / tatweel, unified alef, ta marbuta, alef maqsura, hamza seats. */
  function fold(s) {
    return String(s || '').toLowerCase()
      .replace(/[ً-ٰٟـ]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/ى/g, 'ي')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function matches(folded, tokens) {
    for (var i = 0; i < tokens.length; i++) if (folded.indexOf(tokens[i]) < 0) return false;
    return true;
  }

  /* ─────────────────────────────────────────────── progress (local first, companion sync) */
  function emptyProgress() { return { watched: {}, last: null, updatedAt: 0, removed: {} }; }
  function loadProgress() {
    try {
      var raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        return {
          watched: raw.watched && typeof raw.watched === 'object' ? raw.watched : {},
          last: raw.last && raw.last.videoId ? raw.last : null,
          updatedAt: +raw.updatedAt || 0,
          removed: raw.removed && typeof raw.removed === 'object' ? raw.removed : {}
        };
      }
    } catch (_) { /* private mode / corrupt value */ }
    return emptyProgress();
  }
  function saveProgress(sync) {
    H.progress.updatedAt = now();
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(H.progress)); } catch (_) {}
    if (sync !== false) schedulePush();
  }
  function isWatched(id) { return !!H.progress.watched[id]; }
  function setWatched(id, on) {
    if (!VALID_ID.test(id)) return;
    if (on) {
      if (!H.progress.watched[id]) H.progress.watched[id] = now();
      delete H.progress.removed[id];
    } else {
      delete H.progress.watched[id];
      H.progress.removed[id] = now();
    }
  }

  function companionBase() {
    var b = window.TvBridge;
    if (!b || !b.companionBaseUrl) return '';
    try {
      if (typeof b.isCompanionDown === 'function' && b.isCompanionDown()) return '';
      if (typeof b.isCompanionReachable === 'function' && !b.isCompanionReachable()) return '';
    } catch (_) { return ''; }
    return b.companionBaseUrl;
  }
  function companionJson(method, body) {
    var base = companionBase();
    if (!base || typeof fetch !== 'function') return Promise.resolve(null);
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 7000) : null;
    var opts = { method: method, cache: 'no-store' };
    if (ctrl) opts.signal = ctrl.signal;
    if (body) { opts.headers = { 'Content-Type': 'application/json' }; opts.body = JSON.stringify(body); }
    return fetch(base + '/api/heweny/progress', opts)
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (v) { if (timer) clearTimeout(timer); return v; });
  }
  /** Union of watched IDs (a local unwatch wins over an older remote watch) and the newest `last` entry. */
  function mergeRemote(remote) {
    if (!remote || typeof remote !== 'object') return { changed: false, behind: false };
    var p = H.progress, changed = false, behind = false;
    var rw = remote.watched && typeof remote.watched === 'object' ? remote.watched : {};
    Object.keys(rw).forEach(function (id) {
      var ts = +rw[id] || 0;
      if (!VALID_ID.test(id) || !ts) return;
      if (p.watched[id]) return;
      if (p.removed[id] && p.removed[id] >= ts) return;
      p.watched[id] = ts;
      delete p.removed[id];
      changed = true;
    });
    Object.keys(p.watched).forEach(function (id) { if (!rw[id]) behind = true; });
    var rl = remote.last;
    if (rl && rl.videoId && VALID_ID.test(rl.videoId) && (!p.last || (+rl.ts || 0) > (+p.last.ts || 0))) {
      p.last = { listId: String(rl.listId || ''), videoId: rl.videoId, title: String(rl.title || ''), ts: +rl.ts || 0 };
      changed = true;
    } else if (p.last && (!rl || (+p.last.ts || 0) > (+rl.ts || 0))) {
      behind = true;
    }
    return { changed: changed, behind: behind };
  }
  function pushBody() {
    var w = {}, p = H.progress, limit = now() + 60000;
    Object.keys(p.watched).forEach(function (id) {
      var ts = Math.floor(+p.watched[id] || 0);
      if (VALID_ID.test(id) && ts > 0 && ts <= limit) w[id] = ts;
    });
    var body = { watched: w };
    if (p.last && VALID_ID.test(p.last.videoId) && p.last.listId) {
      body.last = {
        listId: String(p.last.listId).slice(0, 128), videoId: p.last.videoId,
        title: String(p.last.title || '').slice(0, 512), ts: Math.min(Math.floor(+p.last.ts || now()), limit)
      };
    }
    return body;
  }
  function schedulePush() {
    if (!companionBase()) return;
    clearTimeout(H.pushTimer);
    H.pushTimer = setTimeout(function () {
      H.pushTimer = null;
      companionJson('POST', pushBody()).then(function (res) {
        if (res && mergeRemote(res).changed) { saveProgress(false); refreshAll(); }
      });
    }, 1200);
  }
  function pull() {
    if (H.pulling || !companionBase()) return;
    H.pulling = true;
    companionJson('GET').then(function (res) {
      H.pulling = false;
      if (!res) return;
      var m = mergeRemote(res);
      if (m.changed) { saveProgress(false); refreshAll(); }
      if (m.behind) schedulePush();
    });
  }

  /* ─────────────────────────────────────────────── catalog */
  function fetchText(url) {
    return new Promise(function (resolve, reject) {
      function viaFetch() {
        if (typeof fetch !== 'function') { reject(new Error('no transport')); return; }
        fetch(url, { cache: 'no-cache' }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        }).then(resolve, reject);
      }
      if (typeof XMLHttpRequest !== 'function') { viaFetch(); return; }
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.timeout = 15000;
        if (xhr.overrideMimeType) xhr.overrideMimeType('application/json; charset=utf-8');
        xhr.onload = function () {
          // status 0 is a successful read for packaged file:// apps (LG webOS)
          if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)) resolve(xhr.responseText);
          else viaFetch();
        };
        xhr.onerror = viaFetch;
        xhr.ontimeout = function () { reject(new Error('timeout')); };
        xhr.send();
      } catch (e) { viaFetch(); }
    });
  }
  function ensureCatalog() {
    if (H.data) return Promise.resolve(H.data);
    if (H.loading) return H.loading;
    H.failed = false;
    H.loading = fetchText(CATALOG_URL).then(function (txt) {
      var raw = JSON.parse(txt);
      var lists = (raw.lists || []).map(function (l) {
        return { id: l.id, t: l.t, c: l.c, n: l.n, e: l.e || [], kind: 'list' };
      });
      (raw.videos || []).forEach(function (v) {
        lists.push({ id: v.id, t: v.t, c: v.c, n: 1, e: [{ id: v.id, t: v.t }], kind: 'video' });
      });
      var byId = {}, uniq = {};
      lists.forEach(function (l) {
        byId[l.id] = l;
        l.f = fold(l.t);
        l.e.forEach(function (ep) { uniq[ep.id] = 1; });
      });
      H.lists = lists;
      H.byId = byId;
      H.totalVideos = Object.keys(uniq).length;
      H.data = raw;
      H.loading = null;
      return raw;
    }).catch(function (err) {
      H.loading = null;
      H.failed = true;
      throw err;
    });
    return H.loading;
  }
  function epFold(ep) { if (ep.f === undefined) ep.f = fold(ep.t); return ep.f; }
  function seriesStats(l) {
    var w = 0;
    for (var i = 0; i < l.e.length; i++) if (isWatched(l.e[i].id)) w++;
    return { watched: w, total: l.e.length };
  }
  /** Episodes of l that pass the search and status filters, plus whether the title itself matched. */
  function filterEpisodes(l) {
    var tokens = H.tokens, titleHit = !tokens.length || matches(l.f, tokens);
    var out = [];
    for (var i = 0; i < l.e.length; i++) {
      var ep = l.e[i];
      if (!titleHit && !matches(epFold(ep), tokens)) continue;
      if (H.status === 'watched' && !isWatched(ep.id)) continue;
      if (H.status === 'unwatched' && isWatched(ep.id)) continue;
      out.push(ep);
    }
    return { eps: out, titleHit: titleHit };
  }
  function catLabel(c) { return T('heweny.cat.' + c, null, c); }
  function thumb(id) {
    var b = window.TvBridge;
    if (isTv() && b && b.companionBaseUrl) return b.companionBaseUrl + '/api/youtube/thumb/' + id;
    return 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
  }
  function epIndex(l, id) {
    for (var i = 0; i < l.e.length; i++) if (l.e[i].id === id) return i;
    return -1;
  }
  /** The next episode to watch: first unwatched after `afterId` (wrapping), else the first unwatched. */
  function nextEpisode(l, afterId) {
    var start = afterId ? epIndex(l, afterId) + 1 : 0;
    for (var k = 0; k < l.e.length; k++) {
      var ep = l.e[(start + k) % l.e.length];
      if (!isWatched(ep.id) && ep.id !== afterId) return ep;
    }
    return null;
  }
  function findList(listId, videoId) {
    if (listId && H.byId[listId]) return H.byId[listId];
    for (var i = 0; i < H.lists.length; i++) if (epIndex(H.lists[i], videoId) >= 0) return H.lists[i];
    return null;
  }

  /* ─────────────────────────────────────────────── DOM */
  function root() { return document.getElementById('hlib'); }
  function room() { return document.getElementById('room-youtube'); }
  function btn(cls, action, arg, hk, inner, extra) {
    return '<button type="button" class="' + cls + '" data-focusable data-zone="hlib" data-action="' + action + '"' +
      (arg != null ? ' data-arg="' + esc(arg) + '"' : '') + ' data-hk="' + esc(hk) + '"' + (extra || '') + '>' + inner + '</button>';
  }
  function bar(pct, cls) {
    return '<span class="hlib-bar' + (cls ? ' ' + cls : '') + '"><span style="width:' + Math.round(pct * 100) + '%"></span></span>';
  }
  function pctOf(st) { return st.total ? st.watched / st.total : 0; }

  function renderShell() {
    var r = root();
    if (!r) return;
    r.innerHTML =
      '<div class="hlib-top">' +
        btn('hlib-back', 'hlibBack', null, 'back', icon('back') + '<span>' + esc(T('heweny.back', null, 'رجوع')) + '</span>') +
        '<div class="hlib-top-text"><h2 id="hlib-top-title"></h2><p id="hlib-top-sub"></p></div>' +
      '</div>' +
      '<div class="hlib-scroll" id="hlib-scroll" data-scroll><div class="hlib-body" id="hlib-body"></div></div>';
    H.gridBuilt = false;
    H.cards = {};
  }
  function setTop(title, sub) {
    var t = document.getElementById('hlib-top-title'), s = document.getElementById('hlib-top-sub');
    if (t) t.innerHTML = '<bdi>' + esc(title) + '</bdi>';
    if (s) s.textContent = sub || '';
  }
  function libStats() {
    var w = Object.keys(H.progress.watched).filter(function (id) { return !!H.progress.watched[id]; }).length;
    return T('heweny.stats', { s: N(H.lists.length), v: N(H.totalVideos || 0), w: N(w) }, '{s} سلسلة · {v} درس · شاهدت {w}');
  }

  function radioIsOn() {
    var a = v54(), st = a ? a.audioState() : null;
    return !!(st && st.active && st.mode === 'radio' &&
      (st.radioId === 'alhuwayni-radio' || st.id === 'alhuwayni-radio' || st.title === 'إذاعة الشيخ أبي إسحاق الحويني'));
  }
  function heroHtml() {
    var on = radioIsOn();
    var radio = btn('hlib-radio' + (on ? ' is-live' : ''), 'hlibRadio', null, 'radio',
      '<span class="hlib-radio-ic">' + icon('radio') + '<span class="hlib-eq"><i></i><i></i><i></i></span></span>' +
      '<span class="hlib-radio-text"><b>' + esc(T('heweny.radioTitle', null, 'إذاعة الشيخ أبي إسحاق الحويني المباشرة')) + '</b>' +
      '<small>' + esc(T('heweny.radioSub', null, 'بث مباشر من الموقع الرسمي للشيخ')) + '</small></span>' +
      '<span class="hlib-radio-go">' + icon('play') + '<span>' + esc(on ? T('heweny.radioOn', null, 'يُبث الآن') : T('heweny.radioPlay', null, 'استمع الآن')) + '</span></span>');
    var books = btn('hlib-books', 'hlibBooks', null, 'books',
      icon('book') + '<span class="hlib-books-text"><b>' + esc(T('heweny.booksTitle', null, 'كتب الشيخ ومؤلفاته (PDF)')) + '</b>' +
      '<small>' + esc(T('heweny.booksSub', null, 'مجموعة الكتب على مكتبة نور')) + '</small></span>');
    var qr = '';
    if (H.qr && H.data && H.data.books && window.QrSvg && typeof window.QrSvg.toSvg === 'function') {
      qr = '<div class="hlib-qr"><div class="hlib-qr-code">' + window.QrSvg.toSvg(H.data.books.url) + '</div><p>' +
        esc(T('heweny.booksScan', null, 'امسح الرمز بهاتفك لفتح مكتبة الكتب')) + '</p></div>';
    }
    return '<section class="hlib-hero" id="hlib-hero">' + radio + '<div class="hlib-hero-side">' + books + qr + '</div></section>';
  }
  function resumeHtml() {
    var last = H.progress.last;
    var l = last ? findList(last.listId, last.videoId) : null;
    if (!last || !l) return '';
    var ep = l.e[epIndex(l, last.videoId)] || { id: last.videoId, t: last.title };
    var st = seriesStats(l), w = isWatched(ep.id), nx = nextEpisode(l, ep.id);
    return '<section class="hlib-resume">' +
      '<span class="hlib-resume-cover"><img alt="" decoding="async" width="240" height="135" src="' + esc(thumb(ep.id)) + '"></span>' +
      '<div class="hlib-resume-text"><span class="hlib-kicker">' + esc(T('heweny.resumeTitle', null, 'متابعة المشاهدة')) + '</span>' +
        '<b><bdi>' + esc(ep.t || last.title) + '</bdi></b>' +
        '<small><bdi>' + esc(l.t) + '</bdi> · ' + esc(T('heweny.watchedOf', { x: N(st.watched), y: N(st.total) }, 'شاهدت {x} من {y}')) + '</small>' +
        bar(pctOf(st)) +
      '</div>' +
      '<div class="hlib-resume-actions">' +
        btn('hlib-act is-primary', 'hlibResume', null, 'resume:play', icon('play') + '<span>' + esc(T('heweny.resume', null, 'استئناف')) + '</span>') +
        btn('hlib-act hlib-wbtn' + (w ? ' is-on' : ''), 'hlibToggle', ep.id, 'resume:w', icon('check') + '<span>' + esc(w ? T('heweny.watched', null, 'تمت المشاهدة') : T('heweny.markWatched', null, 'علّم كمُشاهَد')) + '</span>', ' aria-pressed="' + w + '"') +
        (nx ? btn('hlib-act', 'hlibPlay', nx.id, 'resume:next', icon('skip-l') + '<span>' + esc(T('heweny.nextEp', null, 'الحلقة التالية')) + '</span>', ' data-list="' + esc(l.id) + '"') : '') +
        btn('hlib-act', 'hlibCard', l.id, 'resume:open', icon('list') + '<span>' + esc(T('heweny.openSeries', null, 'فتح السلسلة')) + '</span>') +
      '</div></section>';
  }
  function toolsHtml() {
    var chips = ['all'].concat(CATS).map(function (c) {
      return btn('chip hlib-chip' + (H.cat === c ? ' is-on' : ''), 'hlibCat', c, 'cat:' + c,
        esc(c === 'all' ? T('heweny.all', null, 'الكل') : catLabel(c)));
    }).join('');
    var seg = ['all', 'unwatched', 'watched'].map(function (s) {
      var key = s === 'all' ? 'heweny.stAll' : s === 'unwatched' ? 'heweny.stUnwatched' : 'heweny.stWatched';
      var fb = s === 'all' ? 'الكل' : s === 'unwatched' ? 'لم أشاهده' : 'شاهدته';
      return btn('seg-btn hlib-st' + (H.status === s ? ' is-on' : ''), 'hlibStatus', s, 'st:' + s, '<span>' + esc(T(key, null, fb)) + '</span>');
    }).join('');
    return '<div class="hlib-tools">' +
      '<div class="hlib-cats" id="hlib-cats" role="group">' + chips + '</div>' +
      '<div class="hlib-filterbar">' +
        '<label class="hlib-search" data-focusable data-zone="hlib" data-action="hlibSearch" data-hk="search">' + icon('scroll') +
          '<input id="hlib-q" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" dir="auto" value="' + esc(H.query) + '"' +
          ' placeholder="' + esc(T('heweny.searchPh', null, 'ابحث في السلاسل والدروس…')) + '" aria-label="' + esc(T('heweny.searchPh', null, 'ابحث في السلاسل والدروس…')) + '"></label>' +
        '<div class="seg hlib-status" id="hlib-status" role="group">' + seg + '</div>' +
      '</div></div>';
  }

  function renderGridView(focusKey) {
    var body = document.getElementById('hlib-body');
    if (!body) return;
    H.view = 'grid';
    setTop(T('heweny.title', null, 'مكتبة الشيخ أبي إسحاق الحويني'), libStats());
    body.innerHTML = heroHtml() + '<div id="hlib-resume-wrap">' + resumeHtml() + '</div>' + toolsHtml() +
      '<p class="hlib-count" id="hlib-count"></p><div class="hlib-grid" id="hlib-grid"></div>';
    bindSearch();
    buildGrid();
    applyFilters();
    bindImages(body);
    invalidate();
    restoreFocus(focusKey);
  }
  function cardInner(l) {
    var st = seriesStats(l);
    var first = l.e[0] ? l.e[0].id : l.id;
    return '<span class="hlib-cover"><img alt="" decoding="async" width="320" height="180" src="' + esc(thumb(first)) + '">' +
        '<span class="hlib-badge">' + esc(catLabel(l.c)) + '</span>' +
        '<span class="hlib-count-pill">' + esc(l.kind === 'video' ? T('heweny.single', null, 'درس مفرد') : T('heweny.episodes', { n: N(l.e.length) }, '{n} حلقة')) + '</span></span>' +
      '<span class="hlib-card-body"><span class="hlib-card-title"><bdi>' + esc(l.t) + '</bdi></span>' +
        '<span class="hlib-card-meta"><span class="hlib-wof">' + esc(T('heweny.watchedOf', { x: N(st.watched), y: N(st.total) }, 'شاهدت {x} من {y}')) + '</span>' +
        '<span class="hlib-match"></span></span>' + bar(pctOf(st)) + '</span>';
  }
  function buildGrid() {
    var grid = document.getElementById('hlib-grid');
    if (!grid) return;
    var html = H.lists.map(function (l) {
      return btn('hlib-card' + (seriesStats(l).watched && seriesStats(l).watched === l.e.length ? ' is-done' : ''), 'hlibCard', l.id, 'card:' + l.id, cardInner(l));
    }).join('');
    grid.innerHTML = html;
    H.cards = {};
    $$('.hlib-card', grid).forEach(function (el) { H.cards[el.getAttribute('data-arg')] = el; });
    H.gridBuilt = true;
  }
  function updateCard(l) {
    var el = H.cards[l.id];
    if (!el) return;
    var st = seriesStats(l);
    var w = el.querySelector('.hlib-wof');
    if (w) w.textContent = T('heweny.watchedOf', { x: N(st.watched), y: N(st.total) }, 'شاهدت {x} من {y}');
    var fill = el.querySelector('.hlib-bar > span');
    if (fill) fill.style.width = Math.round(pctOf(st) * 100) + '%';
    el.classList.toggle('is-done', st.total > 0 && st.watched === st.total);
    el.classList.toggle('is-started', st.watched > 0);
  }
  function applyFilters() {
    var shown = 0;
    H.lists.forEach(function (l) {
      var el = H.cards[l.id];
      if (!el) return;
      var ok = H.cat === 'all' || l.c === H.cat;
      var info = null;
      if (ok) {
        info = filterEpisodes(l);
        ok = info.eps.length > 0 || (!H.tokens.length && H.status === 'all');
      }
      el.hidden = !ok;
      var m = el.querySelector('.hlib-match');
      if (m) m.textContent = ok && H.tokens.length && !info.titleHit ? T('heweny.matches', { n: N(info.eps.length) }, '{n} حلقة تطابق البحث') : '';
      updateCard(l);
      if (ok) shown++;
    });
    var c = document.getElementById('hlib-count');
    if (c) {
      c.innerHTML = shown
        ? esc(T('heweny.countSeries', { n: N(shown) }, '{n} سلسلة'))
        : esc(T('heweny.noResults', null, 'لا توجد نتائج مطابقة')) + ' ' +
          btn('hlib-link', 'hlibClear', null, 'clear', esc(T('heweny.clearFilters', null, 'مسح التصفية')));
    }
    invalidate();
  }

  function renderDetail(listId, focusKey) {
    var l = H.byId[listId];
    var body = document.getElementById('hlib-body');
    if (!l || !body) return;
    H.view = 'detail';
    H.listId = listId;
    var st = seriesStats(l);
    var info = filterEpisodes(l);
    var filtered = info.eps.length !== l.e.length;
    var last = H.progress.last;
    var allDone = st.total > 0 && st.watched === st.total;
    setTop(l.t, catLabel(l.c) + ' · ' + T('heweny.episodes', { n: N(l.e.length) }, '{n} حلقة'));
    var seg = ['all', 'unwatched', 'watched'].map(function (s) {
      var key = s === 'all' ? 'heweny.stAll' : s === 'unwatched' ? 'heweny.stUnwatched' : 'heweny.stWatched';
      var fb = s === 'all' ? 'الكل' : s === 'unwatched' ? 'لم أشاهده' : 'شاهدته';
      return btn('seg-btn hlib-st' + (H.status === s ? ' is-on' : ''), 'hlibStatus', s, 'st:' + s, '<span>' + esc(T(key, null, fb)) + '</span>');
    }).join('');
    var rows = info.eps.map(function (ep) {
      var w = isWatched(ep.id), idx = epIndex(l, ep.id) + 1, isLast = !!(last && last.videoId === ep.id);
      return '<li class="hlib-ep' + (w ? ' is-watched' : '') + (isLast ? ' is-last' : '') + '" data-vid="' + esc(ep.id) + '">' +
        '<span class="hlib-ep-no">' + esc(N(idx)) + '</span>' +
        '<span class="hlib-ep-text"><span class="hlib-ep-title"><bdi>' + esc(ep.t) + '</bdi></span>' +
          (isLast ? '<small class="hlib-ep-tag">' + esc(T('heweny.lastOpened', null, 'آخر ما فتحته')) + '</small>' : '') + '</span>' +
        btn('hlib-ep-play', 'hlibPlay', ep.id, 'ep:p:' + ep.id, icon('play') + '<span>' + esc(T('heweny.play', null, 'تشغيل')) + '</span>', ' data-list="' + esc(l.id) + '"') +
        btn('hlib-ep-w hlib-wbtn' + (w ? ' is-on' : ''), 'hlibToggle', ep.id, 'ep:w:' + ep.id,
          icon('check') + '<span>' + esc(w ? T('heweny.watched', null, 'تمت المشاهدة') : T('heweny.markWatched', null, 'علّم كمُشاهَد')) + '</span>',
          ' aria-pressed="' + w + '"') +
        '</li>';
    }).join('');
    body.innerHTML =
      '<section class="hlib-dhead">' +
        '<div class="hlib-dinfo"><span class="hlib-badge">' + esc(catLabel(l.c)) + '</span>' +
          '<b class="hlib-dprog" id="hlib-dprog">' + esc(T('heweny.watchedOf', { x: N(st.watched), y: N(st.total) }, 'شاهدت {x} من {y}')) + '</b>' +
          bar(pctOf(st), 'is-big') + '</div>' +
        '<div class="hlib-dactions">' +
          (allDone ? '' : btn('hlib-act is-primary', 'hlibNext', l.id, 'd:next', icon('play') + '<span>' + esc(T('heweny.playNext', null, 'تشغيل الحلقة التالية')) + '</span>')) +
          (allDone ? '' : btn('hlib-act', 'hlibMarkNext', l.id, 'd:marknext', icon('check') + '<span>' + esc(T('heweny.markNext', null, 'علّم الحلقة التالية كمُشاهَدة')) + '</span>')) +
          btn('hlib-act', 'hlibMarkAll', l.id, 'd:markall', icon(allDone ? 'refresh' : 'layers') + '<span>' + esc(allDone ? T('heweny.unmarkAll', null, 'إلغاء تحديد السلسلة') : T('heweny.markAll', null, 'علّم السلسلة كلها')) + '</span>') +
        '</div>' +
      '</section>' +
      '<div class="hlib-dfilter"><div class="seg hlib-status" role="group">' + seg + '</div>' +
        (filtered ? '<span class="hlib-showing">' + esc(T('heweny.showing', { x: N(info.eps.length), y: N(l.e.length) }, 'عرض {x} من {y}')) + '</span>' +
          btn('hlib-link', 'hlibClear', null, 'clear', esc(T('heweny.clearFilters', null, 'مسح التصفية'))) : '') +
      '</div>' +
      (rows ? '<ol class="hlib-eps">' + rows + '</ol>' : '<p class="hlib-empty">' + esc(T('heweny.noResults', null, 'لا توجد نتائج مطابقة')) + '</p>');
    var sc = document.getElementById('hlib-scroll');
    if (sc && !focusKey) sc.scrollTop = 0;
    invalidate();
    restoreFocus(focusKey);
  }

  function restoreFocus(key, fallbackIdx) {
    var r = root();
    if (!r || !H.open) return;
    var el = null;
    if (key) {
      el = $$('[data-hk]', r).filter(function (n) { return n.getAttribute('data-hk') === key; })[0] || null;
    }
    if (!usable(el)) el = defaultTarget();
    if (el) focusEl(el, { noScroll: false });
  }
  function defaultTarget() {
    var r = root();
    if (!r) return null;
    var picks = H.view === 'detail'
      ? ['[data-hk="d:next"]', '.hlib-ep-play', '[data-hk="d:markall"]', '.hlib-back']
      : ['[data-hk="resume:play"]', '.hlib-card:not([hidden])', '.hlib-chip.is-on', '.hlib-back'];
    for (var i = 0; i < picks.length; i++) {
      var el = $(picks[i], r);
      if (usable(el)) return el;
    }
    return null;
  }

  /** In-place refresh after a watched toggle: rows, cards, resume card and headers keep their focus. */
  function refreshAll(focusKey) {
    if (!H.open || !H.data) return;
    var keep = focusKey || (focusedEl() && root() && root().contains(focusedEl()) ? focusedEl().getAttribute('data-hk') : '');
    if (H.view === 'detail') {
      var l = H.byId[H.listId];
      if (!l) return;
      var st = seriesStats(l);
      $$('.hlib-ep', root()).forEach(function (row) {
        var id = row.getAttribute('data-vid'), w = isWatched(id);
        row.classList.toggle('is-watched', w);
        var b = row.querySelector('.hlib-ep-w');
        if (b) {
          b.classList.toggle('is-on', w);
          b.setAttribute('aria-pressed', String(w));
          var s = b.querySelector('span');
          if (s) s.textContent = w ? T('heweny.watched', null, 'تمت المشاهدة') : T('heweny.markWatched', null, 'علّم كمُشاهَد');
        }
      });
      var allDone = st.total > 0 && st.watched === st.total;
      var hasNext = !!$('[data-hk="d:next"]', root());
      if (allDone === hasNext) { renderDetail(l.id, keep && keep !== 'd:next' && keep !== 'd:marknext' ? keep : 'd:markall'); return; }
      var dp = document.getElementById('hlib-dprog');
      if (dp) dp.textContent = T('heweny.watchedOf', { x: N(st.watched), y: N(st.total) }, 'شاهدت {x} من {y}');
      var fill = $('.hlib-dhead .hlib-bar > span', root());
      if (fill) fill.style.width = Math.round(pctOf(st) * 100) + '%';
      updateCard(l);
    } else {
      var wrap = document.getElementById('hlib-resume-wrap');
      if (wrap) { wrap.innerHTML = resumeHtml(); bindImages(wrap); }
      H.lists.forEach(updateCard);
      setTop(T('heweny.title', null, 'مكتبة الشيخ أبي إسحاق الحويني'), libStats());
      var hero = document.getElementById('hlib-hero');
      if (hero) { hero.outerHTML = heroHtml(); }
      invalidate();
      if (keep) restoreFocus(keep);
    }
  }

  function bindImages(scope) {
    $$('img', scope).forEach(function (img) {
      if (img._hlibBound) return;
      img._hlibBound = true;
      img.addEventListener('error', function () {
        var src = img.getAttribute('src') || '';
        var m = src.match(/\/api\/youtube\/thumb\/([A-Za-z0-9_-]+)/);
        if (m) { img.src = 'https://i.ytimg.com/vi/' + m[1] + '/mqdefault.jpg'; return; }
        img.style.visibility = 'hidden';
      });
    });
  }

  /* ─────────────────────────────────────────────── search box (keyboard-safe on TV, desktop, phone) */
  var searchTimer = null;
  function setQuery(q) {
    H.query = q;
    var f = fold(q);
    H.tokens = f ? f.split(' ').filter(Boolean) : [];
    if (H.view === 'grid') applyFilters();
  }
  function bindSearch() {
    var input = document.getElementById('hlib-q');
    if (!input) return;
    input.addEventListener('input', function () {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () { setQuery(input.value); }, 180);
    });
    input.addEventListener('keydown', function (e) {
      var k = e.keyCode;
      var label = input.parentNode;
      // The app's D-pad handler ignores keys typed into inputs; only these leave the field.
      if (k === 13 || k === 27 || k === 461 || k === 40 || k === 38) {
        e.preventDefault();
        e.stopPropagation();
        clearTimeout(searchTimer);
        setQuery(input.value);
        input.blur();
        var target = label;
        if (k === 13 || k === 40) target = $('.hlib-card:not([hidden])', root()) || $('#hlib-count .hlib-link', root()) || label;
        else if (k === 38) target = $('.hlib-chip.is-on', root()) || label;
        focusEl(target);
      }
    });
    input.addEventListener('focus', function () { if (label() && focusedEl() !== label()) focusEl(label(), { noScroll: true }); });
    function label() { return input.parentNode; }
  }

  /* ─────────────────────────────────────────────── open / close */
  function setEntryVisible(filter) {
    var e = document.getElementById('hlib-entry');
    if (e) e.hidden = filter !== SCHOLAR_ID;
    invalidate();
  }
  function open() {
    var r = root(), rm = room();
    if (!r || !rm) return;
    var a = v54();
    if (a && a.activeRoom() !== 'youtube') a.showRoom('youtube');
    H.opener = focusedEl();
    H.open = true;
    rm.classList.add('hlib-open');
    r.hidden = false;
    renderShell();
    var body = document.getElementById('hlib-body');
    if (!H.data) {
      setTop(T('heweny.title', null, 'مكتبة الشيخ أبي إسحاق الحويني'), '');
      if (body) body.innerHTML = '<p class="hlib-empty">' + esc(T('heweny.loading', null, 'جارٍ تحميل المكتبة…')) + '</p>';
      invalidate();
      restoreFocus('back');
    }
    ensureCatalog().then(function () {
      if (!H.open) return;
      if (H.view === 'detail' && H.byId[H.listId]) renderDetail(H.listId);
      else renderGridView();
      pull();
    }).catch(function () {
      if (!H.open || !body) return;
      body.innerHTML = '<p class="hlib-empty">' + esc(T('heweny.loadFail', null, 'تعذّر تحميل المكتبة')) + '</p>' +
        '<p class="hlib-empty">' + btn('hlib-act', 'hlibRetry', null, 'retry', icon('refresh') + '<span>' + esc(T('heweny.retry', null, 'إعادة المحاولة')) + '</span>') + '</p>';
      invalidate();
      restoreFocus('retry');
    });
  }
  function close() {
    var r = root(), rm = room();
    H.open = false;
    H.view = 'grid';
    if (rm) rm.classList.remove('hlib-open');
    if (r) { r.hidden = true; r.innerHTML = ''; }
    H.cards = {};
    H.gridBuilt = false;
    invalidate();
    var back = H.opener && document.body.contains(H.opener) && usable(H.opener) ? H.opener
      : (usable(document.getElementById('hlib-entry-btn')) ? document.getElementById('hlib-entry-btn') : document.getElementById('hlib-head-btn'));
    if (usable(back)) focusEl(back);
    else { var a = v54(); if (a) a.focusDefault(); }
  }
  function backFromDetail() {
    var from = H.listId;
    renderGridView('card:' + from);
    var card = H.cards[from];
    if (card && card.hidden) restoreFocus('');
  }

  /* ─────────────────────────────────────────────── actions */
  function play(videoId, listId) {
    var l = findList(listId, videoId);
    if (!l || !VALID_ID.test(videoId)) return;
    var ep = l.e[epIndex(l, videoId)];
    H.progress.last = { listId: l.id, videoId: videoId, title: ep ? ep.t : l.t, ts: now() };
    saveProgress();
    var a = v54();
    if (a) a.openVideo(videoId);
    // Reflect «last opened» once the launch has been handed off.
    setTimeout(function () {
      if (!H.open) return;
      if (H.view === 'detail' && H.listId === l.id) {
        $$('.hlib-ep', root()).forEach(function (row) {
          var isLast = row.getAttribute('data-vid') === videoId;
          if (row.classList.contains('is-last') === isLast) return;
          row.classList.toggle('is-last', isLast);
          var txt = row.querySelector('.hlib-ep-text'), tag = row.querySelector('.hlib-ep-tag');
          if (isLast && !tag && txt) txt.insertAdjacentHTML('beforeend', '<small class="hlib-ep-tag">' + esc(T('heweny.lastOpened', null, 'آخر ما فتحته')) + '</small>');
          if (!isLast && tag) tag.parentNode.removeChild(tag);
        });
      } else if (H.view === 'grid') refreshAll();
    }, 60);
  }
  function toggle(videoId) {
    var on = !isWatched(videoId);
    setWatched(videoId, on);
    saveProgress();
    var l = H.view === 'detail' ? H.byId[H.listId] : findList(H.progress.last && H.progress.last.listId, videoId);
    if (on && l) {
      var st = seriesStats(l);
      toast(st.watched === st.total ? T('heweny.tstAllDone', null, 'أكملت هذه السلسلة، بارك الله فيك') : T('heweny.tstMarked', null, 'تمت المشاهدة ✓'));
    } else if (!on) toast(T('heweny.tstUnmarked', null, 'أُلغي التحديد'));
    refreshAll();
  }

  function registerActions() {
    var a = v53();
    if (!a || typeof a.registerActions !== 'function') return false;
    a.registerActions({
      hlibOpen: function () { open(); },
      hlibBack: function () { if (H.view === 'detail') backFromDetail(); else close(); },
      hlibRetry: function () { open(); },
      hlibRadio: function () {
        var a54 = v54(), r = H.data && H.data.radio;
        if (!a54) return;
        a54.playRadio({
          id: 'alhuwayni-radio', name: (r && r.ar) || 'إذاعة الشيخ أبي إسحاق الحويني', subtitle: T('heweny.radioSub', null, 'بث مباشر من الموقع الرسمي للشيخ'),
          url: (r && r.url) || 'https://www.alhuwayni.com/radio/stream.php?channel=alhuwayni',
          urls: [(r && r.url) || 'https://www.alhuwayni.com/radio/stream.php?channel=alhuwayni', 'https://radio.alhuwayni.com/listen/alhuwayni/radio.mp3']
        });
        setTimeout(function () { if (H.open && H.view === 'grid') refreshAll('radio'); }, 700);
      },
      hlibBooks: function () {
        var url = H.data && H.data.books && H.data.books.url;
        if (!url) return;
        if (isTv()) { H.qr = !H.qr; refreshAll('books'); return; }
        try { window.open(url, '_blank', 'noopener'); } catch (_) {}
      },
      hlibCat: function (c) {
        H.cat = c || 'all';
        $$('.hlib-chip', root()).forEach(function (el) { el.classList.toggle('is-on', el.getAttribute('data-arg') === H.cat); });
        applyFilters();
      },
      hlibStatus: function (s) {
        H.status = s || 'all';
        if (H.view === 'detail') { renderDetail(H.listId, 'st:' + H.status); return; }
        $$('.hlib-st', root()).forEach(function (el) { el.classList.toggle('is-on', el.getAttribute('data-arg') === H.status); });
        applyFilters();
      },
      hlibSearch: function (_, el) {
        var input = el && el.querySelector('input');
        if (input) { try { input.focus(); } catch (_) {} }
      },
      hlibClear: function () {
        H.cat = 'all'; H.status = 'all'; setQuery('');
        if (H.view === 'detail') renderDetail(H.listId, 'st:all');
        else renderGridView('search');
      },
      hlibCard: function (id) { if (H.byId[id]) renderDetail(id); },
      hlibPlay: function (id, el) { play(id, (el && el.getAttribute('data-list')) || (H.view === 'detail' ? H.listId : '')); },
      hlibToggle: function (id) { if (VALID_ID.test(id || '')) toggle(id); },
      hlibResume: function () {
        var last = H.progress.last;
        if (last) play(last.videoId, last.listId);
      },
      hlibNext: function (listId) {
        var l = H.byId[listId], last = H.progress.last;
        if (!l) return;
        var ep = nextEpisode(l, last && last.listId === l.id ? last.videoId : '') || nextEpisode(l, '');
        if (ep) play(ep.id, l.id);
      },
      hlibMarkNext: function (listId) {
        var l = H.byId[listId];
        var ep = l ? nextEpisode(l, '') : null;
        if (!ep) return;
        setWatched(ep.id, true);
        saveProgress();
        var st = seriesStats(l);
        toast(st.watched === st.total ? T('heweny.tstAllDone', null, 'أكملت هذه السلسلة، بارك الله فيك')
          : T('heweny.tstMarkedEp', { t: ep.t }, 'تمت المشاهدة: {t}'));
        refreshAll();
      },
      hlibMarkAll: function (listId) {
        var l = H.byId[listId];
        if (!l) return;
        var st = seriesStats(l), all = st.watched === st.total;
        l.e.forEach(function (ep) { setWatched(ep.id, !all); });
        saveProgress();
        toast(all ? T('heweny.tstSeriesUnmarked', null, 'أُلغي تحديد السلسلة') : T('heweny.tstSeriesMarked', null, 'تم تحديد السلسلة كلها كمُشاهَدة'));
        renderDetail(l.id, 'd:markall');
      }
    });
    var b = v54();
    if (b) {
      b.registerBack(function (activeRoom) {
        if (activeRoom !== 'youtube' || !H.open) return false;
        var input = document.getElementById('hlib-q');
        if (input && document.activeElement === input) { input.blur(); return true; }
        if (H.view === 'detail') backFromDetail(); else close();
        return true;
      });
      b.registerFocus(function (activeRoom) {
        if (activeRoom !== 'youtube' || !H.open) return null;
        return defaultTarget();
      });
      setEntryVisible(b.ytFilter());
    }
    var h = a.hydrateIcons;
    if (typeof h === 'function') {
      h(document.getElementById('hlib-entry'));
      h(document.getElementById('hlib-head-btn'));
    }
    return true;
  }

  function boot() {
    if (!registerActions()) { setTimeout(boot, 120); return; }
    window.addEventListener('itv:ytFilter', function (e) { setEntryVisible(e && e.detail ? e.detail.filter : ''); });
    // Back from YouTube on the TV / tab switch on PC: pick up progress recorded elsewhere.
    document.addEventListener('visibilitychange', function () { if (!document.hidden && H.open) pull(); });
    // Language switch: re-render the open view in the new language.
    if (typeof MutationObserver === 'function') {
      new MutationObserver(function () {
        if (!H.open || !H.data) return;
        var keep = focusedEl() && root().contains(focusedEl()) ? focusedEl().getAttribute('data-hk') : '';
        var hadDetail = H.view === 'detail';
        renderShell();
        if (hadDetail) renderDetail(H.listId, keep); else renderGridView(keep);
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
  }

  window.HewenyLibrary = {
    open: open,
    close: close,
    isOpen: function () { return H.open; },
    view: function () { return H.view; },
    progress: function () { return JSON.parse(JSON.stringify(H.progress)); },
    ready: function () { return ensureCatalog().then(function () { return { lists: H.lists.length, videos: H.totalVideos }; }); }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
