/* ════════════════════════════════════════════════════════════════════════
   Islamic TV OS · scholar-libraries.js (v6.0)
   «مكتبات المشايخ»: the multi-scholar library engine inside the Scholars room (#room-youtube).
   - Index:    assets/library/scholars/index.json { v, remoteBase, scholars: [...] }; when it is missing, a
               one-scholar index is synthesised from assets/library/heweny-library.json.
   - Catalogs: IndexedDB cache → bundled assets/library/scholars/<catalog> → companion /api/scholars/catalog?id=
               → index.remoteBase + catalog (HTTPS only). sha256 verified with crypto.subtle when available.
   - Progress: localStorage itv.scholars.progress.v1 (legacy itv.heweny.progress.v1 migrated once into
               scholars.huwayni) + companion GET/POST /api/scholars/progress (falls back to /api/heweny/progress).
   - Prefs:    localStorage itv.scholars.prefs.v1 { hidden, pinned, langFilter } (hidden/pinned synced).
   - Views:    Scholars hub (continue-watching rail, language pills, cross-scholar search, customise modal,
               scholar cards, the latest videos → the page with all of them) → a scholar's library (hero, category chips from THAT catalog, search, series grid)
               → series detail (episodes with Play + Watched). D-pad, mouse, touch, keyboard.
   Chromium 68 safe: ES5 only, no optional chaining / nullish coalescing / Object.fromEntries / flex gap on TV rows.
   ════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var INDEX_URL = 'assets/library/scholars/index.json';
  var SCHOLARS_DIR = 'assets/library/scholars/';
  var LEGACY_CATALOG = 'assets/library/heweny-library.json';
  var PROGRESS_KEY = 'itv.scholars.progress.v1';
  var LEGACY_PROGRESS_KEY = 'itv.heweny.progress.v1';
  var MIGRATED_KEY = 'itv.scholars.migrated.v1';
  var PREFS_KEY = 'itv.scholars.prefs.v1';
  var INDEX_CACHE_KEY = 'itv.scholars.index.v1';
  var LEGACY_ID = 'huwayni';
  var VALID_VID = /^[A-Za-z0-9_-]{6,20}$/;
  var VALID_SID = /^[a-z0-9-]{2,40}$/;
  var SYNC_VID = /^[A-Za-z0-9_-]{11}$/;     // the companion only stores canonical 11-character YouTube IDs
  var VALID_CATALOG = /^[A-Za-z0-9_\-\/.]{1,160}\.json$/;
  var VALID_ACCENT = /^#[0-9A-Fa-f]{3,8}$/;
  var VALID_PORTRAIT = /^(assets\/img\/scholars\/[a-z0-9-]{2,40}\.(webp|png|jpe?g)|https:\/\/[A-Za-z0-9.\-]+\/[A-Za-z0-9_\-\/.]{1,200}\.(webp|png|jpe?g))$/;
  var FALLBACK_ART = 'assets/img/cards/art-library.webp';
  var FRESH_KEY = 'itv.scholars.freshAt.v1';
  var FRESH_COOLDOWN = 6 * 3600 * 1000;
  var REMOTE_INDEX_KEY = 'index:remote';
  var FEATURED_MAX = 12;
  var BATCH = 40;
  var limits = { series: 20, lessons: 20, grid: BATCH, detail: BATCH, rail: BATCH };
  function moreButton(group, count) {
    if (count <= limits[group]) return '';
    return btn('hlib-act', 'slMore', group, 'more:' + group,
      esc(T('mushaf.more', null, 'المزيد')) + ' (' + esc(N(count - limits[group])) + ')');
  }

  var H = {
    index: null, scholars: [], byId: {}, indexLoading: null, indexFailed: false, remoteBase: '',
    cat: {},                       // per-scholar catalog state { data, lists, byId, cats, total, loading, failed, offline }
    sub: 'libraries',              // 'youtube' while the page with all the videos is open
    view: 'hub', sid: '', listId: '', direct: false,
    hubReturn: '', gridReturn: '', gridFilters: null, retry: null, detailStart: 0,
    catFilter: 'all', status: 'all', query: '', tokens: [],
    hubQuery: '', hubTokens: [], searchingAll: false,
    progress: null, prefs: loadPrefs(),
    cards: {}, pushTimer: null, pulling: false, legacyCompanion: false, qr: false,
    focusCustomize: false, rendered: false, booted: false
  };
  H.progress = loadProgress();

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
  function has(key) {
    var I = window.IslamicI18n;
    if (!I || typeof I.t !== 'function') return false;
    var v = I.t(key);
    return !!v && v !== key;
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
  function lang() {
    var a = v53();
    var l = a && typeof a.lang === 'function' ? a.lang() : (document.documentElement.lang || 'ar');
    return String(l || 'ar').slice(0, 2);
  }
  function N(v) { var a = v53(); return a && typeof a.n === 'function' ? a.n(v) : String(v); }
  function icon(name) { var a = v53(); return a && typeof a.icon === 'function' ? a.icon(name) : ''; }
  function toast(msg) { var a = v53(); if (a && typeof a.toast === 'function') a.toast(msg); }
  function isTv() { var a = v54(); return !!(a && a.isTv()); }
  function isSimple() { var a = v53(); return !!(a && typeof a.isSimple === 'function' && a.isSimple()); }
  function invalidate() { var a = v53(); if (a && typeof a.invalidateFocus === 'function') a.invalidateFocus(); }
  function focusEl(el, opts) { var a = v54(); if (a && el) a.setFocus(el, opts); }
  function focusedEl() { var a = v54(); return a ? a.focused() : null; }
  function usable(el) { var a = v54(); return !!(a && el && a.isUsable(el)); }
  function now() { return Date.now(); }
  function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
  /** Localised value of an {ar, en, …} object (or a plain string). */
  function pick(v) {
    if (v == null) return '';
    if (typeof v !== 'object') return String(v);
    var l = lang();
    return String(v[l] || (l !== 'ar' ? v.en : '') || v.ar || v.en || '');
  }

  /** Arabic-aware search folding: no tashkeel / tatweel, unified alef, ta marbuta, alef maqsura, hamza seats. */
  function fold(s) {
    return String(s || '').toLowerCase()
      .replace(/[٠-٩۰-۹]/g, function (n) { return String(n.charCodeAt(0) & 15); })
      .replace(/[\u0640\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed]/g, '')
      .replace(/[أإآٱ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/[ىی]/g, 'ي')
      .replace(/ک/g, 'ك')
      .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/[،؛؟.,:;!?|()[\]{}«»"“”/\\–—_-]+/g, ' ')
      .replace(/ؤ/g, 'و')
      .replace(/ئ/g, 'ي')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function tokensOf(q) { var f = fold(q); return f ? f.split(' ').filter(Boolean) : []; }
  function matches(folded, tokens) {
    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];
      if (/^\d+$/.test(token)) {
        if (!(folded.match(/\d+/g) || []).some(function (n) { return Number(n) === Number(token); })) return false;
      } else if (folded.indexOf(token) < 0) return false;
    }
    return true;
  }

  /* ─────────────────────────────────────────────── prefs */
  function loadPrefs() {
    var p = { hidden: [], pinned: [], langFilter: '', dirty: false, synced: '' };
    try {
      var raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        if (Array.isArray(raw.hidden)) p.hidden = raw.hidden.filter(function (x) { return VALID_SID.test(String(x)); });
        if (Array.isArray(raw.pinned)) p.pinned = raw.pinned.filter(function (x) { return VALID_SID.test(String(x)); });
        if (raw.langFilter === 'all' || raw.langFilter === 'ar' || raw.langFilter === 'en') p.langFilter = raw.langFilter;
        p.dirty = !!raw.dirty;
        p.synced = typeof raw.synced === 'string' ? raw.synced : '';
      }
    } catch (_) { /* private mode / corrupt value */ }
    return p;
  }
  function prefsSig(hidden, pinned) { return JSON.stringify([hidden, pinned]); }
  function savePrefs(syncedField) {
    if (syncedField) H.prefs.dirty = true;
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(H.prefs)); } catch (_) {}
    if (syncedField) schedulePush();
  }
  function isHidden(id) { return H.prefs.hidden.indexOf(id) >= 0; }
  function isPinned(id) { return H.prefs.pinned.indexOf(id) >= 0; }
  function langFilter() {
    var f = H.prefs.langFilter;
    // A lone language has no switch. Do not strand the family on a hidden filter.
    if (Object.keys(langsInUse()).length < 2) return 'all';
    if (f === 'all' || f === 'ar' || f === 'en') return f;
    return lang() === 'ar' ? 'ar' : 'all';
  }

  /* ─────────────────────────────────────────────── progress (local first, companion sync) */
  function emptyProgress() { return { v: 1, updatedAt: 0, scholars: {}, lastGlobal: null }; }
  function cleanLast(l, sid) {
    if (!l || typeof l !== 'object') return null;
    var vid = String(l.vid || l.videoId || '');
    var s = String(l.scholarId || sid || '');
    if (!VALID_VID.test(vid) || !VALID_SID.test(s)) return null;
    return {
      scholarId: s, listId: String(l.listId || l.playlistId || '').slice(0, 128), vid: vid,
      t: String(l.t || l.title || '').slice(0, 512), listTitle: String(l.listTitle || '').slice(0, 512),
      idx: typeof l.idx === 'number' ? l.idx : -1, at: +l.at || +l.updatedAt || +l.ts || 0,
      updatedAt: +l.at || +l.updatedAt || +l.ts || 0
    };
  }
  function cleanMap(m) {
    var out = {};
    m = obj(m);
    Object.keys(m).forEach(function (k) { var ts = +m[k] || 0; if (VALID_VID.test(k) && ts > 0) out[k] = ts; });
    return out;
  }
  function addSeries(progress, last) {
    if (!last || !last.listId) return false;
    if (!progress.bySeries) progress.bySeries = Object.create(null);
    var old = progress.bySeries[last.listId];
    if (old && old.at >= last.at) return false;
    progress.bySeries[last.listId] = last;
    return true;
  }
  function normProgress(raw) {
    var p = emptyProgress();
    raw = obj(raw);
    p.updatedAt = +raw.updatedAt || 0;
    var sc = obj(raw.scholars);
    Object.keys(sc).forEach(function (id) {
      if (!VALID_SID.test(id)) return;
      var s = obj(sc[id]);
      p.scholars[id] = { watched: cleanMap(s.watched), deleted: cleanMap(s.deleted), last: cleanLast(s.last, id) };
      var target = p.scholars[id];
      addSeries(target, target.last);
      Object.keys(obj(s.bySeries)).forEach(function (key) {
        var last = cleanLast(s.bySeries[key], id);
        if (!last || last.scholarId !== id || last.listId !== key) return;
        addSeries(target, last);
        if (!target.last || target.last.at < last.at) target.last = last;
      });
    });
    p.lastGlobal = cleanLast(raw.lastGlobal);
    return p;
  }
  function loadProgress() {
    var p = null;
    try {
      var raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || 'null');
      if (raw && typeof raw === 'object') p = normProgress(raw);
    } catch (_) {}
    if (!p) p = emptyProgress();
    // One-time migration of the v5.4 single-scholar progress into scholars.huwayni.
    var migrated = false;
    try { migrated = localStorage.getItem(MIGRATED_KEY) === '1'; } catch (_) { migrated = true; }
    if (!migrated) {
      try {
        var old = JSON.parse(localStorage.getItem(LEGACY_PROGRESS_KEY) || 'null');
        if (old && typeof old === 'object') {
          var s = p.scholars[LEGACY_ID] || (p.scholars[LEGACY_ID] = { watched: {}, deleted: {}, last: null });
          var w = cleanMap(old.watched), d = cleanMap(old.removed);
          Object.keys(w).forEach(function (k) { if (!s.watched[k] && !(s.deleted[k] >= w[k])) s.watched[k] = w[k]; });
          Object.keys(d).forEach(function (k) { if (!s.deleted[k] && !s.watched[k]) s.deleted[k] = d[k]; });
          var ol = old.last && old.last.videoId ? cleanLast({ scholarId: LEGACY_ID, listId: old.last.listId, vid: old.last.videoId, t: old.last.title, at: old.last.ts }) : null;
          if (ol && (!s.last || ol.at > s.last.at)) s.last = ol;
          addSeries(s, ol);
          if (ol && (!p.lastGlobal || ol.at > p.lastGlobal.at)) p.lastGlobal = ol;
          p.updatedAt = now();
          try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(p)); } catch (_) {}
        }
        localStorage.setItem(MIGRATED_KEY, '1');
      } catch (_) {}
    }
    return p;
  }
  function saveProgress(sync) {
    H.progress.updatedAt = now();
    try { localStorage.setItem(PROGRESS_KEY, JSON.stringify(H.progress)); } catch (_) {}
    if (sync !== false) schedulePush();
  }
  function ps(sid) {
    var s = H.progress.scholars[sid];
    if (!s) s = H.progress.scholars[sid] = { watched: {}, deleted: {}, last: null };
    return s;
  }
  function isWatched(sid, vid) { var s = H.progress.scholars[sid]; return !!(s && s.watched[vid]); }
  function setWatched(sid, vid, on) {
    if (!VALID_VID.test(vid)) return;
    var s = ps(sid);
    if (on) {
      if (!s.watched[vid]) s.watched[vid] = now();
      delete s.deleted[vid];
    } else {
      delete s.watched[vid];
      s.deleted[vid] = now();
    }
  }
  function watchedCount(sid) {
    var s = H.progress.scholars[sid];
    return s ? Object.keys(s.watched).length : 0;
  }

  /* companion */
  function companionBase() {
    var b = window.TvBridge;
    if (!b || !b.companionBaseUrl) return '';
    try {
      if (typeof b.isCompanionDown === 'function' && b.isCompanionDown()) return '';
      if (typeof b.isCompanionReachable === 'function' && !b.isCompanionReachable()) return '';
    } catch (_) { return ''; }
    return String(b.companionBaseUrl);
  }
  /** Resolves { status, json } (status 0 on network failure). */
  function companionReq(path, method, body) {
    var base = companionBase();
    if (!base || typeof fetch !== 'function') return Promise.resolve({ status: 0, json: null });
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 7000) : null;
    var opts = { method: method, cache: 'no-store' };
    if (ctrl) opts.signal = ctrl.signal;
    if (body) { opts.headers = { 'Content-Type': 'application/json' }; opts.body = JSON.stringify(body); }
    return fetch(base + path, opts)
      .then(function (r) {
        var st = r.status;
        if (!r.ok) return { status: st, json: null };
        return r.json().then(function (j) { return { status: st, json: j }; }, function () { return { status: st, json: null }; });
      })
      .catch(function () { return { status: 0, json: null }; })
      .then(function (v) { if (timer) clearTimeout(timer); return v; });
  }
  /** Last-writer-wins per video: the newest of watched[vid] / deleted[vid] across both sides decides. */
  function mergeScholar(local, remote) {
    var changed = false, behind = false;
    var keys = {};
    [local.watched, local.deleted, remote.watched, remote.deleted].forEach(function (m) { Object.keys(m).forEach(function (k) { keys[k] = 1; }); });
    Object.keys(keys).forEach(function (vid) {
      var lw = local.watched[vid] || 0, ld = local.deleted[vid] || 0, rw = remote.watched[vid] || 0, rd = remote.deleted[vid] || 0;
      var w = Math.max(lw, rw), d = Math.max(ld, rd);
      if (w > d) {
        if (local.watched[vid] !== w) { local.watched[vid] = w; changed = true; }
        if (local.deleted[vid]) { delete local.deleted[vid]; changed = true; }
      } else if (d) {
        if (local.deleted[vid] !== d) { local.deleted[vid] = d; changed = true; }
        if (local.watched[vid]) { delete local.watched[vid]; changed = true; }
      }
      if (lw !== rw || ld !== rd) {
        if ((w > d ? rw !== w : rd !== d)) behind = true;
      }
    });
    Object.keys(remote.bySeries || {}).forEach(function (key) {
      if (addSeries(local, remote.bySeries[key])) changed = true;
    });
    if (addSeries(local, remote.last)) changed = true;
    var rl = remote.last;
    if (rl && (!local.last || rl.at > local.last.at)) { local.last = rl; changed = true; }
    else if (local.last && (!rl || local.last.at > rl.at)) behind = true;
    return { changed: changed, behind: behind };
  }
  function mergeRemote(raw) {
    if (!raw || typeof raw !== 'object') return { changed: false, behind: false };
    var remote = normProgress(raw);
    var changed = false, behind = false;
    var ids = {};
    Object.keys(remote.scholars).forEach(function (k) { ids[k] = 1; });
    Object.keys(H.progress.scholars).forEach(function (k) { ids[k] = 1; });
    Object.keys(ids).forEach(function (id) {
      var r = remote.scholars[id] || { watched: {}, deleted: {}, last: null };
      var m = mergeScholar(ps(id), r);
      if (m.changed) changed = true;
      if (m.behind) behind = true;
    });
    var rg = remote.lastGlobal, lg = H.progress.lastGlobal;
    if (rg && (!lg || rg.at > lg.at)) { H.progress.lastGlobal = rg; changed = true; }
    else if (lg && (!rg || lg.at > rg.at)) behind = true;
    // Prefs carry no timestamps on the companion: a local edit not yet acknowledged wins; otherwise a remote
    // change (made on another device or in the phone Studio) is adopted.
    var rp = obj(raw.prefs);
    if (Array.isArray(rp.hidden) && Array.isArray(rp.pinned)) {
      var rh = rp.hidden.filter(function (x) { return VALID_SID.test(String(x)); });
      var rpn = rp.pinned.filter(function (x) { return VALID_SID.test(String(x)); });
      var sig = prefsSig(rh, rpn);
      if (H.prefs.dirty) {
        if (sig === prefsSig(H.prefs.hidden, H.prefs.pinned)) { H.prefs.dirty = false; H.prefs.synced = sig; savePrefs(false); }
        else behind = true;
      } else if (sig !== H.prefs.synced) {
        var localSig = prefsSig(H.prefs.hidden, H.prefs.pinned);
        H.prefs.hidden = rh;
        H.prefs.pinned = rpn;
        H.prefs.synced = sig;
        savePrefs(false);
        if (localSig !== sig) { changed = true; H.rendered = false; }
      }
    }
    return { changed: changed, behind: behind };
  }
  function mergeLegacy(raw) {
    if (!raw || typeof raw !== 'object') return { changed: false, behind: false };
    var r = {
      watched: cleanMap(raw.watched), deleted: cleanMap(raw.removed),
      last: raw.last && raw.last.videoId ? cleanLast({ scholarId: LEGACY_ID, listId: raw.last.listId, vid: raw.last.videoId, t: raw.last.title, at: raw.last.ts }) : null
    };
    return mergeScholar(ps(LEGACY_ID), r);
  }
  /** A last-opened entry in the companion's strict shape, or null when it cannot be represented there. */
  function syncLast(l, limit) {
    if (!l || !SYNC_VID.test(l.vid) || !VALID_SID.test(l.scholarId) || !String(l.listId || '').trim()) return null;
    return {
      scholarId: l.scholarId, listId: String(l.listId).slice(0, 128), vid: l.vid,
      t: String(l.t || '').slice(0, 512), listTitle: String(l.listTitle || '').slice(0, 512),
      idx: Math.max(0, Math.floor(+l.idx || 0)), at: Math.min(Math.floor(+l.at || now()), limit)
    };
  }
  function pushBody() {
    var limit = now() + 60000, out = { scholars: {} };
    function clip(m) {
      var o = {}, keys = Object.keys(m);
      keys.forEach(function (k) { var ts = Math.floor(+m[k] || 0); if (SYNC_VID.test(k) && ts > 0 && ts <= limit) o[k] = ts; });
      return o;
    }
    Object.keys(H.progress.scholars).forEach(function (id) {
      if (!VALID_SID.test(id)) return;
      var s = H.progress.scholars[id], patch = { watched: clip(s.watched), deleted: clip(s.deleted) };
      var l = syncLast(s.last, limit);
      if (l) patch.last = l;
      if (s.bySeries) patch.bySeries = s.bySeries;
      out.scholars[id] = patch;
    });
    var g = syncLast(H.progress.lastGlobal, limit);
    if (g) out.lastGlobal = g;
    if (H.prefs.dirty) {
      out.prefs = {
        hidden: H.prefs.hidden.filter(function (x) { return VALID_SID.test(x); }).slice(0, 100),
        pinned: H.prefs.pinned.filter(function (x) { return VALID_SID.test(x); }).slice(0, 100)
      };
    }
    return out;
  }
  function legacyBody() {
    var s = H.progress.scholars[LEGACY_ID] || { watched: {}, last: null };
    var body = { watched: {} }, limit = now() + 60000;
    Object.keys(s.watched).forEach(function (k) { var ts = Math.floor(+s.watched[k] || 0); if (ts > 0 && ts <= limit) body.watched[k] = ts; });
    if (s.last && s.last.listId) {
      body.last = { listId: s.last.listId, videoId: s.last.vid, title: s.last.t || '', ts: Math.min(Math.floor(s.last.at || now()), limit) };
    }
    return body;
  }
  // A clipped patch has at most 8,000 ASCII video IDs and timestamps plus one bounded title.
  // Pack whole scholars within the old companion's 256 KiB limit. Send preference edits first.
  function pushBatches(body) {
    var batches = [], batch = { scholars: {} };
    if (body.prefs) batches.push({ prefs: body.prefs });
    if (body.lastGlobal) batch.lastGlobal = body.lastGlobal;
    var size = new Blob([JSON.stringify(batch)]).size;
    Object.keys(body.scholars).forEach(function (id) {
      var patch = body.scholars[id];
      if (!patch.last && !Object.keys(patch.watched).length && !Object.keys(patch.deleted).length) return;
      var bytes = new Blob([JSON.stringify(id) + ':' + JSON.stringify(patch)]).size + 1;
      if (size + bytes > 256 * 1024) {
        batches.push(batch);
        batch = { scholars: {} };
        size = new Blob([JSON.stringify(batch)]).size;
      }
      batch.scholars[id] = patch;
      size += bytes;
    });
    if (batch.lastGlobal || Object.keys(batch.scholars).length) batches.push(batch);
    return batches;
  }
  function pushProgress() {
    var batches = pushBatches(pushBody()), changed = false;
    function next() {
      if (!batches.length) return { changed: changed };
      return companionReq('/api/scholars/progress', 'POST', batches.shift()).then(function (r) {
        if (r.status === 404) { H.legacyCompanion = true; schedulePush(); }
        else if (!r.json || r.json.ok === false) {
          // Keep local state and dirty prefs. A later pull or edit also retries the outstanding changes.
          console.warn('[scholars] progress sync pending', r.status);
          clearTimeout(H.pushTimer);
          H.pushTimer = setTimeout(schedulePush, 30000);
        } else {
          if (mergeRemote(r.json).changed) changed = true;
          return next();
        }
        return { changed: changed };
      });
    }
    return Promise.resolve(next());
  }
  function schedulePush() {
    if (!companionBase()) return;
    clearTimeout(H.pushTimer);
    H.pushTimer = setTimeout(function () {
      H.pushTimer = null;
      var p = H.legacyCompanion
        ? companionReq('/api/heweny/progress', 'POST', legacyBody()).then(function (r) { return r.json ? mergeLegacy(r.json) : null; })
        : pushProgress();
      p.then(function (m) { if (m && m.changed) afterMerge(); });
    }, 1200);
  }
  function afterMerge() {
    saveProgress(false);
    if (!H.rendered && activeHere()) {
      var keep = hkOfFocus();
      ensureView();
      if (keep && H.view === 'hub') restoreFocus(keep, true);
      else afterAsyncRender();
    }
    else refreshAll();
  }
  function pull() {
    if (H.pulling || !companionBase()) return;
    H.pulling = true;
    var done = function (m) {
      H.pulling = false;
      if (!m) return;
      if (m.changed) afterMerge();
      if (m.behind) schedulePush();
    };
    if (H.legacyCompanion) {
      companionReq('/api/heweny/progress', 'GET').then(function (r) { done(r.json ? mergeLegacy(r.json) : null); });
      return;
    }
    companionReq('/api/scholars/progress', 'GET').then(function (r) {
      if (r.status === 404) {
        H.legacyCompanion = true;
        return companionReq('/api/heweny/progress', 'GET').then(function (r2) { done(r2.json ? mergeLegacy(r2.json) : null); });
      }
      done(r.json ? mergeRemote(r.json) : null);
    });
  }

  /* ─────────────────────────────────────────────── transport, cache, integrity */
  function fetchText(url) {
    return new Promise(function (resolve, reject) {
      function viaFetch() {
        if (typeof fetch !== 'function') { reject(new Error('no transport')); return; }
        var controller = typeof AbortController === 'function' ? new AbortController() : null;
        var timeout = setTimeout(function () {
          if (controller) controller.abort();
          reject(new Error('timeout'));
        }, 15000);
        fetch(url, { cache: 'no-cache', signal: controller ? controller.signal : undefined }).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        }).then(function (txt) { clearTimeout(timeout); resolve(txt); },
          function (err) { clearTimeout(timeout); reject(err); });
      }
      if (typeof XMLHttpRequest !== 'function' || /^https?:\/\//i.test(url)) { viaFetch(); return; }
      try {
        var xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.timeout = 15000;
        if (xhr.overrideMimeType) xhr.overrideMimeType('application/json; charset=utf-8');
        xhr.onload = function () {
          // status 0 is a successful read for packaged file:// apps (LG webOS)
          if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)) resolve(xhr.responseText);
          else if (xhr.status === 404) reject(new Error('HTTP 404'));
          else viaFetch();
        };
        xhr.onerror = viaFetch;
        xhr.ontimeout = function () { reject(new Error('timeout')); };
        xhr.send();
      } catch (e) { viaFetch(); }
    });
  }
  function sha256Hex(text) {
    var c = window.crypto && window.crypto.subtle;
    if (!c || typeof c.digest !== 'function' || typeof TextEncoder !== 'function') return Promise.resolve('');
    try {
      return Promise.resolve(c.digest('SHA-256', new TextEncoder().encode(text))).then(function (buf) {
        var a = new Uint8Array(buf), s = '';
        for (var i = 0; i < a.length; i++) s += (a[i] < 16 ? '0' : '') + a[i].toString(16);
        return s;
      }, function () { return ''; });
    } catch (_) { return Promise.resolve(''); }
  }
  /** Resolves 'ok' | 'skip' (cannot verify here: Chromium 68 over plain HTTP) | 'bad'. */
  function verify(text, expected) {
    if (!expected) return Promise.resolve('skip');
    return sha256Hex(text).then(function (h) {
      if (!h) return 'skip';
      return h === String(expected).toLowerCase() ? 'ok' : 'bad';
    });
  }
  var IDB = { p: null };
  function idb() {
    if (IDB.p) return IDB.p;
    IDB.p = new Promise(function (resolve) {
      var settled = false;
      var finish = function (v) { if (!settled) { settled = true; resolve(v); } };
      setTimeout(function () { finish(null); }, 1500);
      try {
        if (!window.indexedDB) { finish(null); return; }
        var rq = window.indexedDB.open('itv-scholars', 1);
        rq.onupgradeneeded = function () { try { rq.result.createObjectStore('catalogs'); } catch (_) {} };
        rq.onsuccess = function () { finish(rq.result); };
        rq.onerror = function () { finish(null); };
        rq.onblocked = function () { finish(null); };
      } catch (_) { finish(null); }
    });
    return IDB.p;
  }
  function idbGet(key) {
    return idb().then(function (db) {
      if (!db) return null;
      return new Promise(function (resolve) {
        try {
          var rq = db.transaction('catalogs', 'readonly').objectStore('catalogs').get(key);
          rq.onsuccess = function () { resolve(rq.result || null); };
          rq.onerror = function () { resolve(null); };
        } catch (_) { resolve(null); }
      });
    });
  }
  function idbSet(key, val) {
    return idb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction('catalogs', 'readwrite');
          tx.objectStore('catalogs').put(val, key);
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (_) { resolve(false); }
      });
    });
  }

  /* ─────────────────────────────────────────────── index */
  function normScholar(s, i) {
    s = obj(s);
    var id = String(s.id || '');
    if (!VALID_SID.test(id)) return null;
    var catalog = typeof s.catalog === 'string' && VALID_CATALOG.test(s.catalog) && s.catalog.indexOf('..') < 0 ? s.catalog : '';
    var langs = Array.isArray(s.langs) ? s.langs.map(function (x) { return String(x).slice(0, 2); }) : [];
    var l = String(s.lang || langs[0] || 'ar').slice(0, 2);
    if (langs.indexOf(l) < 0) langs.unshift(l);
    var counts = obj(s.counts);
    var portrait = typeof s.portrait === 'string' && VALID_PORTRAIT.test(s.portrait) && s.portrait.indexOf('..') < 0 ? s.portrait : '';
    var featured = (Array.isArray(s.featured) ? s.featured : []).map(function (f) {
      f = obj(f);
      var fid = String(f.id || ''), tv = String(f.thumbVid || '');
      if (!fid || fid.length > 128 || !f.t) return null;
      return { id: fid, t: f.t, c: String(f.c || ''), n: Math.max(0, +f.n || 0), thumbVid: SYNC_VID.test(tv) ? tv : '' };
    }).filter(Boolean).slice(0, 6);
    return {
      id: id, order: i, lang: l, langs: langs,
      portrait: portrait, portraitStyle: s.portraitStyle === 'emblem' ? 'emblem' : 'photo', featured: featured,
      name: s.name || id, deceased: s.deceased === true, title: s.title || '', specialty: s.specialty || '',
      accent: VALID_ACCENT.test(String(s.accent || '')) ? s.accent : '',
      topics: Array.isArray(s.topics) ? s.topics.slice(0, 40) : [],
      counts: { lists: +counts.lists || 0, episodes: +counts.episodes || 0 },
      revision: Number.isSafeInteger(s.revision) && s.revision > 0 ? s.revision : 0,
      bundled: s.bundled !== false, catalog: catalog, url: s._url === LEGACY_CATALOG ? LEGACY_CATALOG : '',
      sha256: typeof s.sha256 === 'string' && /^[0-9a-fA-F]{64}$/.test(s.sha256) ? s.sha256.toLowerCase() : '',
      radio: s.radio && typeof s.radio === 'object' && s.radio.url ? s.radio : null,
      books: s.books && typeof s.books === 'object' && s.books.url ? s.books : null
    };
  }
  function fallbackIndex() {
    return {
      v: 1, remoteBase: '', synthetic: true,
      scholars: [{
        id: LEGACY_ID, lang: 'ar', langs: ['ar'],
        name: { ar: 'الشيخ أبو إسحاق الحويني', en: 'Sheikh Abu Ishaq Al-Heweny' },
        title: { ar: 'محدّث الديار المصرية', en: 'Hadith scholar of Egypt' },
        specialty: { ar: 'الحديث وعلومه', en: 'Hadith sciences' },
        accent: '#D4AF37', topics: ['hadith'], counts: { lists: 0, episodes: 0 },
        bundled: true, deceased: true, _url: LEGACY_CATALOG
      }]
    };
  }
  function applyIndex(raw) {
    var list = Array.isArray(raw.scholars) ? raw.scholars : [];
    var out = [], byId = {};
    list.forEach(function (s, i) {
      var n = normScholar(s, i);
      if (n && !byId[n.id]) { byId[n.id] = n; out.push(n); }
    });
    if (!out.length) return false;
    H.index = raw;
    H.scholars = out;
    H.byId = byId;
    var rb = String(raw.remoteBase || '');
    H.remoteBase = /^https:\/\//i.test(rb) ? (rb.charAt(rb.length - 1) === '/' ? rb : rb + '/') : '';
    return true;
  }
  function loadIndex() {
    if (H.index) return Promise.resolve(H.index);
    if (H.indexLoading) return H.indexLoading;
    H.indexFailed = false;
    H.indexLoading = fetchText(INDEX_URL).then(function (txt) {
      var raw = JSON.parse(txt);
      if (!applyIndex(obj(raw))) throw new Error('empty index');
      try { localStorage.setItem(INDEX_CACHE_KEY, txt); } catch (_) {}
      return H.index;
    }).catch(function () {
      if (!companionBase()) throw new Error('no companion');
      return companionReq('/api/scholars/catalog?id=index', 'GET').then(function (r) {
        if (!r.json || !applyIndex(obj(r.json))) throw new Error('no index');
        return H.index;
      });
    }).catch(function () {
      var cached = null;
      try { cached = JSON.parse(localStorage.getItem(INDEX_CACHE_KEY) || 'null'); } catch (_) {}
      if (cached && applyIndex(obj(cached))) return H.index;
      applyIndex(fallbackIndex());
      return H.index;
    }).then(function (ix) {
      // A newer index fetched earlier from GitHub Pages (weekly refresh) upgrades catalog hashes for this launch.
      return idbGet(REMOTE_INDEX_KEY).then(function (c) {
        if (c && c.text) { try { mergeRemoteIndex(JSON.parse(c.text), c.packaged || {}); } catch (_) {} }
        return ix;
      }, function () { return ix; });
    }).then(function (ix) { H.indexLoading = null; return ix; });
    return H.indexLoading;
  }
  function remoteRoot() { return H.remoteBase.replace(/assets\/library\/scholars\/$/, ''); }
  /**
   * Adopt newer revisions, including corrections. The original unversioned manifests can also
   * update metadata at the same size. Already open catalogs stay stable until the next launch.
   * Returns the ids that changed.
   */
  function mergeRemoteIndex(raw, packaged) {
    var list = Array.isArray(obj(raw).scholars) ? raw.scholars : [];
    var changed = [];
    list.forEach(function (rs, i) {
      var n = normScholar(rs, 1000 + i);
      if (!n || !n.sha256 || !n.catalog) return;
      var cur = H.byId[n.id];
      if (!cur) {
        if (H.index && H.index.synthetic) return;
        if (n.portrait && n.portrait.indexOf('assets/') === 0 && H.remoteBase) n.portrait = remoteRoot() + n.portrait;
        n.bundled = false;
        n.remoteFresh = true;
        n.order = H.scholars.length;
        H.byId[n.id] = n;
        H.scholars.push(n);
        changed.push(n.id);
        return;
      }
      if (cur.sha256 === n.sha256) {
        cur.revision = Math.max(cur.revision, n.revision);
        return;
      }
      if (n.revision || cur.revision) {
        if (n.revision <= cur.revision) return;
      } else {
        var ne = n.counts.episodes, ce = cur.counts.episodes;
        if (ne < ce || (ne === ce && n.counts.lists < cur.counts.lists)) return;
        // Do not replay an old equal-size correction over a newer installed package.
        if (packaged && ne === ce && n.counts.lists === cur.counts.lists && packaged[n.id] !== cur.sha256) return;
      }
      var st = H.cat[cur.id];
      if (st && (st.data || st.loading)) return;
      cur.sha256 = n.sha256;
      cur.revision = n.revision;
      cur.catalog = n.catalog;
      cur.url = '';
      cur.remoteFresh = true;
      cur.counts = n.counts;
      if (n.featured.length) cur.featured = n.featured;
      if (n.topics.length) cur.topics = n.topics;
      cur._f = '';
      changed.push(cur.id);
    });
    return changed;
  }
  function isOfflineOrWallpaper() {
    var ds = document.documentElement && document.documentElement.dataset;
    return !!(ds && (ds.mode === 'wallpaper' || ds.offline === '1')) ||
      !!(document.body && document.body.classList.contains('mode-wallpaper'));
  }
  function isExtensionOrNewTab() {
    var proto = (typeof location !== 'undefined' && location.protocol) || '';
    var ds = document.documentElement && document.documentElement.dataset;
    return proto === 'chrome-extension:' || proto === 'moz-extension:' || !!(ds && ds.mode === 'newtab');
  }
  /**
   * Quiet weekly-refresh pickup: away from GitHub Pages itself (desktop app, extension, APK, LG TV), fetch the
   * published index at most every 6 hours; a changed sha256 is stored in IndexedDB so the next open of that scholar
   * pulls the newest episodes. Always silent when offline or on any failure.
   */
  function freshnessCheck() {
    if (isOfflineOrWallpaper()) return;
    if (!H.remoteBase || typeof fetch !== 'function' || (H.index && H.index.synthetic)) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (String(location.hostname || '').toLowerCase() === 'islamicdevcoder.github.io') return;
    var last = 0;
    try { last = +localStorage.getItem(FRESH_KEY) || 0; } catch (_) { return; }
    if (last && last <= now() && now() - last < FRESH_COOLDOWN) return;
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 12000) : null;
    var opts = { cache: 'no-store', credentials: 'omit' };
    if (ctrl) opts.signal = ctrl.signal;
    fetch(H.remoteBase + 'index.json', opts).then(function (r) { return r.ok ? r.text() : ''; }).then(function (txt) {
      if (timer) clearTimeout(timer);
      if (!txt || txt.length > 1024 * 1024) return;
      var raw = JSON.parse(txt);
      if (!raw || !Array.isArray(raw.scholars) || !raw.scholars.length) return;
      try { localStorage.setItem(FRESH_KEY, String(now())); } catch (_) {}
      var packaged = {};
      H.index.scholars.forEach(function (s) { if (s && VALID_SID.test(s.id)) packaged[s.id] = s.sha256; });
      idbSet(REMOTE_INDEX_KEY, { text: txt, packaged: packaged, at: now() });
      var changed = mergeRemoteIndex(raw);
      if (changed.length && H.view === 'hub' && H.rendered && !H.hubTokens.length && activeHere()) {
        var keep = hkOfFocus();
        renderResults();
        if (keep) restoreFocus(keep);
      }
    }).catch(function () { if (timer) clearTimeout(timer); });
  }

  /* ─────────────────────────────────────────────── catalogs */
  function catState(sid) {
    var st = H.cat[sid];
    if (!st) st = H.cat[sid] = { data: null, lists: [], byId: {}, cats: [], catMap: {}, total: 0, loading: null, failed: false, offline: false };
    return st;
  }
  function parseCatalog(sid, txt) {
    var raw = typeof txt === 'string' ? JSON.parse(txt) : txt;
    var st = catState(sid);
    var lists = (raw.lists || []).map(function (l) {
      return { id: String(l.id), t: String(l.t || ''), c: String(l.c || ''), n: l.n, e: Array.isArray(l.e) ? l.e : [], kind: 'list' };
    });
    (raw.videos || []).forEach(function (v) {
      lists.push({ id: String(v.id), t: String(v.t || ''), c: String(v.c || ''), n: 1, e: [{ id: v.id, t: v.t }], kind: 'video' });
    });
    var byId = {}, uniq = {}, used = {};
    lists.forEach(function (l) {
      byId[l.id] = l;
      l.f = fold(l.t);
      used[l.c] = (used[l.c] || 0) + 1;
      l.positions = Object.create(null);
      l.e.forEach(function (ep, index) { uniq[ep.id] = 1; l.positions[ep.id] = index; });
    });
    // Category chips come strictly from THIS catalog: its own cats (in order) that have series, then any orphan ids.
    var cats = [], catMap = {};
    (Array.isArray(raw.cats) ? raw.cats : []).forEach(function (c) {
      var id = typeof c === 'string' ? c : (c && c.id ? String(c.id) : '');
      if (!id || catMap[id]) return;
      catMap[id] = typeof c === 'string' ? { id: id } : c;
      if (used[id]) cats.push(id);
    });
    Object.keys(used).forEach(function (id) { if (id && !catMap[id]) { catMap[id] = { id: id }; cats.push(id); } });
    st.data = raw;
    st.lists = lists;
    st.byId = byId;
    st.cats = cats;
    st.catMap = catMap;
    st.total = Object.keys(uniq).length;
    var sc = H.byId[sid];
    if (sc) {
      // The index's counts stay authoritative (hub card and library header show the same numbers).
      if (!sc.counts.lists) sc.counts.lists = lists.length;
      if (!sc.counts.episodes) sc.counts.episodes = st.total;
      if (!sc.radio && raw.radio && raw.radio.url) sc.radio = raw.radio;
      if (!sc.books && raw.books && raw.books.url) sc.books = raw.books;
    }
    return st;
  }
  function catalogSources(sc) {
    // Packaged file first (a quick 404 when a build ships only the index), then the TV companion's cache, then HTTPS.
    // A hash adopted from the remote index means the packaged file is older: try HTTPS first, packaged file last.
    var out = [];
    var local = sc.url ? { url: sc.url, local: true } : (sc.catalog ? { url: SCHOLARS_DIR + sc.catalog, local: true } : null);
    if (local && !sc.remoteFresh) out.push(local);
    if (sc.remoteFresh && sc.catalog && H.remoteBase) out.push({ url: H.remoteBase + sc.catalog, local: false });
    var cb = companionBase();
    if (cb) out.push({ url: cb + '/api/scholars/catalog?id=' + encodeURIComponent(sc.id), local: false });
    if (!sc.remoteFresh && sc.catalog && H.remoteBase) out.push({ url: H.remoteBase + sc.catalog, local: false });
    if (local && sc.remoteFresh) out.push(local);
    return out;
  }
  function fetchCatalogNetwork(sc) {
    var srcs = catalogSources(sc), soft = null;
    function next(i) {
      if (i >= srcs.length) return soft ? Promise.resolve(soft) : Promise.reject(new Error('unavailable'));
      return fetchText(srcs[i].url).then(function (txt) {
        var parsed = JSON.parse(txt);
        return verify(txt, sc.sha256).then(function (res) {
          if (res !== 'bad') return { text: txt, parsed: parsed, verified: res === 'ok' };
          // A packaged file with a stale index hash is still the app's own content; remote content must match.
          if (srcs[i].local && !soft) soft = { text: txt, parsed: parsed, verified: false };
          return next(i + 1);
        });
      }).catch(function () { return next(i + 1); });
    }
    return next(0);
  }
  function ensureCatalog(sid) {
    var sc = H.byId[sid];
    if (!sc) return Promise.reject(new Error('unknown scholar'));
    var st = catState(sid);
    if (st.data) return Promise.resolve(st);
    if (st.loading) return st.loading;
    st.failed = false;
    var key = 'cat:' + sid;
    st.loading = idbGet(key).then(function (cached) {
      // Older clients stamped failed checks with the expected hash. Only trust explicitly verified hits.
      var valid = cached && cached.text && cached.verified === true;
      var fresh = valid && sc.sha256 && cached.sha === sc.sha256;
      if (fresh) { parseCatalog(sid, cached.text); st.offline = true; return st; }
      return fetchCatalogNetwork(sc).then(function (res) {
        if (!res.verified && valid) { parseCatalog(sid, cached.text); st.offline = true; return st; }
        parseCatalog(sid, res.parsed);
        if (res.text.length < 6 * 1024 * 1024) {
          idbSet(key, { text: res.text, sha: res.verified ? sc.sha256 : '', verified: res.verified, at: now() }).then(function (ok) {
            if (ok) { st.offline = true; if (H.view !== 'hub' && H.sid === sid) refreshHero(); }
          });
        }
        return st;
      }, function (err) {
        if (cached && cached.text) { parseCatalog(sid, cached.text); st.offline = true; return st; }
        throw err;
      });
    }).then(function (v) { st.loading = null; return v; }, function (err) {
      st.loading = null;
      st.failed = true;
      throw err;
    });
    return st.loading;
  }

  /* ─────────────────────────────────────────────── scholars: visibility, order, labels */
  function visibleScholars() { return H.scholars.filter(function (s) { return !isHidden(s.id); }); }
  function speaks(s, l) { return s.lang === l || s.langs.indexOf(l) >= 0; }
  function orderedScholars(list) {
    var lf = langFilter(), ui = lang();
    var arr = list.filter(function (s) { return lf === 'all' || speaks(s, lf); });
    arr.sort(function (a, b) {
      var pa = H.prefs.pinned.indexOf(a.id), pb = H.prefs.pinned.indexOf(b.id);
      if (pa >= 0 || pb >= 0) {
        if (pa < 0) return 1;
        if (pb < 0) return -1;
        return pa - pb;
      }
      if (lf === 'all' && ui !== 'ar') {
        var ea = speaks(a, ui) ? 0 : (speaks(a, 'en') ? 1 : 2), eb = speaks(b, ui) ? 0 : (speaks(b, 'en') ? 1 : 2);
        if (ea !== eb) return ea - eb;
      }
      return a.order - b.order;
    });
    return arr;
  }
  function langsInUse() {
    var seen = {};
    visibleScholars().forEach(function (s) { s.langs.forEach(function (l) { seen[l] = 1; }); });
    return seen;
  }
  /** Late scholars get a localized «رحمه الله» after the name (opus-014). */
  function scHonor(s) { return s && s.deceased ? T('sl.rahimahullah', null, 'رحمه الله') : ''; }
  function scBareName(s) { return pick(s.name) || s.id; }
  function scName(s) { var h = scHonor(s); return scBareName(s) + (h ? ' ' + h : ''); }
  function langLabel(l) {
    if (l === 'ar') return T('sl.langAr', null, 'العربية');
    if (l === 'en') return T('sl.langEn', null, 'English');
    return l.toUpperCase();
  }
  function initials(s) {
    // Drop a «— Centre» suffix and honorifics, then the definite article of each word: «عثمان الخميس» → «ع خ».
    var n = scBareName(s).split(/\s+[—–-]\s+/)[0]
      .replace(/^((الشيخ|الإمام|العلامة|المفتي|د\.|الدكتور|Sheikh|Shaykh|Imam|Mufti|Dr\.?)\s+)+/i, '')
      .replace(/\s+(رحمه الله|حفظه الله)$/, '').trim();
    var parts = n.split(/\s+/).filter(function (w) { return w && !/^(ibn|bin|bint|al|el|abu|ابن|بن|بنت|أبو|ابو|أبي|[—–-])$/i.test(w); }).slice(0, 2);
    var letters = parts.map(function (w) {
      w = w.replace(/^(al|el)-/i, '');
      if (/^ال[ء-ي]{2,}/.test(w)) w = w.slice(2);
      return w.charAt(0).toUpperCase();
    });
    // Arabic letters would join into a ligature without a space; Latin initials read better tight ("TH").
    return letters.join(/[\u0600-\u06FF]/.test(letters.join('')) ? ' ' : '');
  }
  function scSearchText(s) {
    if (s._f) return s._f;
    var bits = [s.id];
    [s.name, s.title, s.specialty].forEach(function (v) {
      if (v && typeof v === 'object') Object.keys(v).forEach(function (k) { bits.push(v[k]); });
      else if (v) bits.push(v);
    });
    s.topics.forEach(function (t) { bits.push(typeof t === 'object' ? pick(t) : t); });
    s._f = fold(bits.join(' '));
    return s._f;
  }
  function scholarCounts(s) {
    var hasIndexLists = !!(s && s.counts && s.counts.lists);
    var hasIndexEps = !!(s && s.counts && s.counts.episodes);
    if (hasIndexLists && hasIndexEps) {
      return { lists: s.counts.lists, episodes: s.counts.episodes };
    }
    var st = s && s.id ? H.cat[s.id] : null;
    if (st && st.data) {
      return {
        lists: hasIndexLists ? s.counts.lists : st.lists.length,
        episodes: hasIndexEps ? s.counts.episodes : (st.total || 0)
      };
    }
    return {
      lists: hasIndexLists ? s.counts.lists : 0,
      episodes: hasIndexEps ? s.counts.episodes : 0
    };
  }
  function scSummary(s) {
    var c = scholarCounts(s);
    if (!c.lists && !c.episodes) return '';
    return T('sl.summary', { s: N(c.lists), v: N(c.episodes) }, '{s} سلسلة · {v} درس');
  }
  /** Category label: the catalog's own words when they are in the UI language, else the app's translation. */
  function catLabel(sid, cid) {
    var st = catState(sid), c = st.catMap[cid] || {}, sc = H.byId[sid] || {};
    var ui = lang(), catLang = String((st.data && st.data.lang) || sc.lang || 'ar').slice(0, 2);
    var key = 'heweny.cat.' + cid;
    if (c.t && typeof c.t === 'object') return pick(c.t);
    if (catLang === ui && typeof c.t === 'string' && c.t) return c.t;
    if (c[ui]) return String(c[ui]);
    if (has(key)) return T(key);
    if (ui !== 'ar' && c.en) return String(c.en);
    if (typeof c.t === 'string' && c.t) return c.t;
    return c.ar ? String(c.ar) : (cid || T('sl.catOther', null, 'متفرقات'));
  }
  function accentStyle(s) { return s.accent ? ' style="--sl-accent:' + esc(s.accent) + '"' : ''; }
  /** Portrait medallion: official photo (cover) or calligraphic emblem on ivory parchment; initials beneath as fallback. */
  function medalHtml(s, cls) {
    var img = s.portrait ? ' has-img ' + (s.portraitStyle === 'emblem' ? 'is-emblem' : 'is-photo') : '';
    return '<span class="sl-medal' + img + (cls ? ' ' + cls : '') + '" aria-hidden="true"><span class="sl-medal-ini">' + esc(initials(s)) + '</span>' +
      (s.portrait ? '<img alt="" decoding="async" width="160" height="160" src="' + esc(s.portrait) + '">' : '') + '</span>';
  }
  /** Soft blurred ambient layer behind a card (portrait for photos, the accent glow for emblems). */
  function ambHtml(s) {
    var bg = s.portrait && s.portraitStyle !== 'emblem' ? ' style="background-image:url(\'' + esc(s.portrait) + '\')"' : '';
    return '<span class="sl-amb' + (bg ? '' : ' is-glow') + '" aria-hidden="true"' + bg + '></span><span class="sl-amb-veil" aria-hidden="true"></span>';
  }
  var TOPIC_FB = {
    books: ['الكتب والمتون', 'Books & texts'], youth: ['الشباب', 'Youth'], family: ['الأسرة', 'Family'],
    dawah: ['الدعوة', "Da'wah"]
  };
  function topicLabel(t) {
    var id = String(t || '');
    if (has('sl.topic.' + id)) return T('sl.topic.' + id);
    if (has('heweny.cat.' + id)) return T('heweny.cat.' + id);
    var fb = TOPIC_FB[id];
    return fb ? (lang() === 'ar' ? fb[0] : fb[1]) : '';
  }
  function topicChips(s, max) {
    var out = [];
    for (var i = 0; i < s.topics.length && out.length < max; i++) {
      var l = typeof s.topics[i] === 'object' ? pick(s.topics[i]) : topicLabel(s.topics[i]);
      if (l && out.indexOf(l) < 0) out.push(l);
    }
    return out.map(function (l) { return '<span class="sl-topic">' + esc(l) + '</span>'; }).join('');
  }
  function liveBadge(s) {
    return s.radio ? '<span class="sl-live">' + esc(T('sl.liveRadio', null, 'إذاعة مباشرة')) + '</span>' : '';
  }
  /** Large 16:9 thumbnail (hqdefault) with an offline fallback to the library artwork. */
  function bigThumb(id) {
    var b = window.TvBridge;
    if (isTv() && b && b.companionBaseUrl && companionBase()) return b.companionBaseUrl + '/api/youtube/thumb/' + id;
    return 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg';
  }
  function thumbImg(id, w, h) {
    return '<img alt="" decoding="async" loading="lazy" width="' + w + '" height="' + h + '" src="' + esc(bigThumb(id)) + '" data-fb="' + FALLBACK_ART + '">';
  }

  /* catalog helpers (per scholar) */
  function epFold(ep) { if (ep.f === undefined) ep.f = fold(ep.t); return ep.f; }
  function seriesStats(sid, l) {
    var w = 0;
    for (var i = 0; i < l.e.length; i++) if (isWatched(sid, l.e[i].id)) w++;
    return { watched: w, total: l.e.length };
  }
  function filterEpisodes(sid, l) {
    var tokens = H.tokens, titleHit = !tokens.length || matches(l.f, tokens);
    var out = [];
    for (var i = 0; i < l.e.length; i++) {
      var ep = l.e[i];
      if (!titleHit && !matches(epFold(ep), tokens)) continue;
      if (H.status === 'watched' && !isWatched(sid, ep.id)) continue;
      if (H.status === 'unwatched' && isWatched(sid, ep.id)) continue;
      out.push(ep);
    }
    return { eps: out, titleHit: titleHit };
  }
  function thumb(id) {
    var b = window.TvBridge;
    if (isTv() && b && b.companionBaseUrl && companionBase()) return b.companionBaseUrl + '/api/youtube/thumb/' + id;
    return 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
  }
  function epIndex(l, id) {
    if (l.positions) return l.positions[id] == null ? -1 : l.positions[id];
    for (var i = 0; i < l.e.length; i++) if (l.e[i].id === id) return i;
    return -1;
  }
  function nextEpisode(sid, l, afterId) {
    var start = afterId ? epIndex(l, afterId) + 1 : 0;
    for (var k = 0; k < l.e.length; k++) {
      var ep = l.e[(start + k) % l.e.length];
      if (!isWatched(sid, ep.id) && ep.id !== afterId) return ep;
    }
    return null;
  }
  function getNextEpisode(sid, listId) {
    var list = catState(sid).byId[listId];
    if (!list) return null;
    var last = ((H.progress.scholars[sid] || {}).bySeries || {})[listId];
    return nextEpisode(sid, list, last && last.vid) || nextEpisode(sid, list, '');
  }
  function findList(sid, listId, vid) {
    var st = catState(sid);
    if (listId && st.byId[listId]) return st.byId[listId];
    for (var i = 0; i < st.lists.length; i++) if (epIndex(st.lists[i], vid) >= 0) return st.lists[i];
    return null;
  }

  /* ─────────────────────────────────────────────── DOM primitives */
  function root() { return document.getElementById('slib'); }
  function room() { return document.getElementById('room-youtube'); }
  function btn(cls, action, arg, hk, inner, extra) {
    return '<button type="button" class="' + cls + '" data-focusable data-zone="slib" data-action="' + action + '"' +
      (arg != null ? ' data-arg="' + esc(arg) + '"' : '') + ' data-hk="' + esc(hk) + '"' + (extra || '') + '>' + inner + '</button>';
  }
  function bar(pct, cls) {
    return '<span class="hlib-bar' + (cls ? ' ' + cls : '') + '"><span style="width:' + Math.round(pct * 100) + '%"></span></span>';
  }
  function pctOf(st) { return st.total ? st.watched / st.total : 0; }
  function bindImages(scope) {
    $$('img', scope).forEach(function (img) {
      if (img._slBound) return;
      img._slBound = true;
      img.addEventListener('error', function () {
        var src = img.getAttribute('src') || '';
        var m = src.match(/\/api\/youtube\/thumb\/([A-Za-z0-9_-]+)/);
        if (m) { img.src = 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg'; return; }
        var p = img.parentNode;
        if (p && p.classList && p.classList.contains('sl-medal')) { p.classList.remove('has-img', 'is-photo', 'is-emblem'); p.removeChild(img); return; }
        var fb = img.getAttribute('data-fb') || (!img.classList.contains('is-fb') ? FALLBACK_ART : '');
        if (fb && src !== fb) { img.removeAttribute('data-fb'); img.classList.add('is-fb'); img.src = fb; return; }
        img.style.visibility = 'hidden';
      });
    });
  }
  function hkOfFocus() {
    var f = focusedEl(), r = root();
    return f && r && r.contains(f) ? (f.getAttribute('data-hk') || '') : '';
  }
  // On phones the room scrolls with the document. The shared TV focus manager
  // only scrolls the nested data-scroll panels, which have no overflow here.
  function phoneRoom(anyPage) {
    return document.documentElement.classList.contains('is-mobile-portrait') && (anyPage || activeHere()) && !v54().topModal();
  }
  function revealTarget(el) {
    if (!el || !phoneRoom()) return;
    var top = $('.sl-top', root()), nav = document.getElementById('pn-nav');
    var above = (top && !top.contains(el) ? top.offsetHeight : 0) + 8;
    var mini = document.getElementById('pn-mini');
    var below = window.innerHeight - (nav ? nav.offsetHeight : 0) - (mini ? mini.offsetHeight : 0) - 12;
    var rect = el.getBoundingClientRect();
    if (rect.top < above || rect.bottom > below) {
      window.scrollBy(0, rect.top - above - Math.max(0, (below - above - rect.height) / 2));
    }
  }
  function focusResult(el) {
    focusEl(el);
    revealTarget(el);
  }
  function restoreFocus(key, reveal) {
    var r = root();
    if (!r || !activeHere() || v54().topModal()) return;
    var el = null;
    if (key) el = $$('[data-hk]', r).filter(function (n) { return n.getAttribute('data-hk') === key; })[0] || null;
    if (!usable(el) && key && key.indexOf('card:') === 0) el = $('.hlib-card, [data-hk="clear"]', r);
    if (!usable(el)) el = defaultTarget();
    if (el) focusEl(el, { noScroll: false });
    if (reveal && el && phoneRoom()) {
      revealTarget(el);
      // Browser Back may restore the document's old scroll offset after popstate.
      window.requestAnimationFrame(function () {
        if (el.isConnected && focusedEl() === el) revealTarget(el);
      });
    }
  }
  function activeHere() {
    var a = v54();
    return !!(a && a.activeRoom() === 'youtube' && effectiveSub() === 'libraries');
  }
  function defaultTarget() {
    var r = root();
    if (!r) return null;
    if (H.focusCustomize) {
      var a54 = v54();
      if (!a54 || !a54.topModal()) {
        H.focusCustomize = false;
        var cb = $('[data-hk="customize"]', r);
        if (usable(cb)) return cb;
      }
    }
    var picks = H.view === 'detail'
      ? ['[data-hk="d:next"]', '.hlib-ep-play', '[data-hk="clear"]', '[data-hk="d:markall"]', '.hlib-back']
      : H.view === 'grid'
        ? ['.sl-hero [data-focusable]', '[data-hk="resume:play"]', '.hlib-chip.is-on', '.hlib-card:not([hidden])', '.hlib-back', '[data-hk="customize"]']
        : ['.sl-rail-card', '.sl-card', '.sl-row', '[data-hk="restore"]', '[data-hk="customize"]', '[data-hk="hubsearch"]'];
    for (var i = 0; i < picks.length; i++) {
      var el = $(picks[i], r);
      if (usable(el)) return el;
    }
    return null;
  }

  /* ─────────────────────────────────────────────── the libraries, and the page with all the videos */
  function effectiveSub() { return isSimple() ? 'libraries' : H.sub; }
  function applySub() {
    var rm = room(), sub = effectiveSub();
    if (rm) {
      rm.setAttribute('data-sub', sub);
      rm.classList.toggle('sl-inlib', sub === 'youtube' || (H.view !== 'hub' && !H.direct));
    }
    var top = document.getElementById('yt-top');
    if (top) {
      var html = sub !== 'youtube' ? '' :
        btn('hlib-back', 'slSub', 'libraries', 'videos:back', icon('back') + '<span>' + esc(T('sl.back', null, 'العودة إلى المشايخ')) + '</span>') +
        '<div class="hlib-top-text"><h2>' + esc(T('sl.latest', null, 'آخر الفيديوهات')) + '</h2></div>';
      if (top._html !== html) { top._html = html; top.innerHTML = html; }
      top.className = html ? 'hlib-top sl-top' : '';
    }
    invalidate();
    return sub;
  }
  function setSubView(sub) {
    sub = sub === 'youtube' ? 'youtube' : 'libraries';
    if (H.sub === sub && room() && room().getAttribute('data-sub') === sub) return;
    H.sub = sub;
    applySub();
    var a = v54();
    if (sub === 'youtube') {
      if (!a || typeof a.loadFeed !== 'function') return;
      a.loadFeed(true);
      focusEl($('#yt-grid .yt-card:not(.sk)') || $('#yt-top .hlib-back'), { noScroll: true });
      if (phoneRoom(true)) window.scrollTo(0, 0);
    } else {
      ensureView();
      restoreFocus('videos', true);
    }
  }
  function onRoomEnter() {
    var sub = applySub();
    if (sub === 'youtube') return false;
    ensureView();
    if (isExtensionOrNewTab() && !isOfflineOrWallpaper() && H.index) freshnessCheck();
    return true;
  }

  /* ─────────────────────────────────────────────── view orchestration */
  function ensureView() {
    var r = root();
    if (!r) return;
    if (!H.index) {
      if (!H.rendered) {
        r.innerHTML = '<div class="sl-scroll" data-scroll><p class="hlib-empty sl-loading">' + esc(T('sl.loading', null, 'جارٍ تحميل المكتبات…')) + '</p></div>';
        invalidate();
      }
      loadIndex().then(function () {
        if (!H.rendered) { ensureView(); afterAsyncRender(); } // already drawn meanwhile: again would drop the chosen control
        if (isExtensionOrNewTab() && !isOfflineOrWallpaper() && activeHere()) freshnessCheck();
      });
      return;
    }
    var vis = visibleScholars();
    var direct = vis.length === 1;
    if (direct && (!H.direct || H.sid !== vis[0].id || H.view === 'hub')) {
      H.direct = true;
      openScholar(vis[0].id, { keepFocus: true });
      pull();
      return;
    }
    if (!direct && H.direct) { H.direct = false; H.view = 'hub'; H.rendered = false; }
    if (H.view !== 'hub' && H.sid && (isHidden(H.sid) || !H.byId[H.sid])) { H.view = 'hub'; H.rendered = false; }
    if (!H.rendered) {
      if (H.view === 'hub') renderHub();
      else openScholar(H.sid, { keepFocus: true });
    } else if (H.view === 'hub') {
      refreshRail();
      loadLatest();
    } else {
      refreshAll();
    }
    applySub();
    pull();
  }
  /** After an async render while the room is showing: only move focus when it was lost (never steal it from the dock). */
  function afterAsyncRender() {
    if (!activeHere()) return;
    var a = v53();
    if (a && typeof a.focusIfLost === 'function') a.focusIfLost();
  }

  /* ─────────────────────────────────────────────── hub */
  function railItems() {
    var items = [];
    visibleScholars().forEach(function (s) {
      var p = H.progress.scholars[s.id];
      if (p && p.bySeries) Object.keys(p.bySeries).forEach(function (id) {
        items.push({ s: s, last: p.bySeries[id] });
      });
      else if (p && p.last && p.last.vid) items.push({ s: s, last: p.last });
    });
    items.sort(function (a, b) { return (b.last.at || 0) - (a.last.at || 0); });
    return items;
  }
  function railHtml() {
    var items = railItems();
    if (!items.length) return '';
    var cards = items.slice(0, limits.rail).map(function (it) {
      var l = it.last, s = it.s;
      var sub = scName(s) + (l.listTitle ? ' · ' + l.listTitle : '');
      return btn('sl-rail-card', 'slResume', s.id + '|' + l.listId, 'rail:' + s.id + ':' + l.listId,
        '<span class="sl-rail-cover"><img alt="" decoding="async" width="240" height="135" src="' + esc(thumb(l.vid)) + '" data-fb="' + FALLBACK_ART + '">' +
          '<span class="sl-rail-play">' + icon('play') + '</span></span>' +
        '<span class="sl-rail-text"><b><bdi>' + esc(l.t || scName(s)) + '</bdi></b><small><bdi>' + esc(sub) + '</bdi></small></span>',
        accentStyle(s));
    }).join('');
    return '<section class="sl-rail" aria-label="' + esc(T('sl.continue', null, 'متابعة المشاهدة')) + '">' +
      '<h3 class="sl-sec">' + esc(T('sl.continue', null, 'متابعة المشاهدة')) + '</h3><div class="sl-rail-row">' + cards + moreButton('rail', items.length) + '</div></section>';
  }
  function hubToolsHtml() {
    var seen = langsInUse(), lf = langFilter();
    var langs = Object.keys(seen);
    var pills = '';
    if (langs.length > 1) {
      pills = '<div class="seg sl-langs" role="group" aria-label="' + esc(T('sl.language', null, 'اللغة')) + '">' +
        ['all', 'ar', 'en'].filter(function (l) { return l === 'all' || seen[l]; }).map(function (l) {
          return btn('seg-btn sl-lang' + (lf === l ? ' is-on' : ''), 'slLang', l, 'lang:' + l,
            '<span>' + esc(l === 'all' ? T('sl.all', null, 'الكل') : langLabel(l)) + '</span>', ' aria-pressed="' + (lf === l) + '"');
        }).join('') + '</div>';
    }
    return '<div class="sl-tools">' +
      '<label class="hlib-search sl-search" data-focusable data-zone="slib" data-action="slFocusInput" data-hk="hubsearch">' + icon('search') +
        '<input id="sl-q" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" dir="auto" value="' + esc(H.hubQuery) + '"' +
        ' placeholder="' + esc(T('sl.searchPh', null, 'ابحث عن شيخ أو سلسلة أو درس…')) + '" aria-label="' + esc(T('sl.searchPh', null, 'ابحث عن شيخ أو سلسلة أو درس…')) + '"></label>' +
      pills +
      btn('sl-custom-btn', 'slCustomize', null, 'customize', icon('sliders') + '<span>' + esc(T('sl.customize', null, 'إخفاء وإظهار المشايخ')) + '</span>') +
    '</div>';
  }
  function scholarCard(s) {
    var pinned = isPinned(s.id);
    var summary = scSummary(s);
    var spec = pick(s.specialty) || pick(s.title);
    var honor = scHonor(s);
    var chips = topicChips(s, 3);
    return btn('sl-card' + (pinned ? ' is-pinned' : '') + (s.radio ? ' has-live' : ''), 'slOpen', s.id, 'sc:' + s.id,
      ambHtml(s) +
      (pinned ? '<span class="sl-star" title="' + esc(T('sl.pinned', null, 'مثبّت')) + '">' + icon('star') + '</span>' : '') +
      liveBadge(s) +
      medalHtml(s) +
      '<span class="sl-card-body"><b class="sl-card-name"><bdi>' + esc(scBareName(s)) + '</bdi></b>' +
        (honor ? '<span class="sl-card-honor"><bdi>' + esc(honor) + '</bdi></span>' : '') +
        (spec ? '<small class="sl-card-spec"><bdi>' + esc(spec) + '</bdi></small>' : '') +
        (chips ? '<span class="sl-topics">' + chips + '</span>' : '') +
        '<span class="sl-card-meta"><span class="sl-lbadge">' + esc(langLabel(s.lang)) + '</span>' +
          (summary ? '<span class="sl-card-sum">' + esc(summary) + '</span>' : '') +
          (s.radio ? liveBadge(s).replace('class="sl-live"', 'class="sl-live is-inline"') : '') + '</span></span>',
      accentStyle(s));
  }
  /** Curated flagship series of the visible scholars (language pill + hidden respected), interleaved per scholar. */
  function featuredItems() {
    var list = orderedScholars(visibleScholars()), rounds = [], out = [];
    list.forEach(function (s) { s.featured.forEach(function (f, i) { (rounds[i] = rounds[i] || []).push({ s: s, f: f }); }); });
    rounds.forEach(function (r) { out = out.concat(r); });
    var n = out.length;
    if (n > 4 && n % 4 && n % 3) n = Math.floor(n / 4) * 4;
    return out.slice(0, Math.min(n, FEATURED_MAX));
  }
  function featuredHtml() {
    var items = featuredItems();
    if (!items.length) return '';
    var cols = items.length % 4 === 0 || items.length < 4 ? 4 : (items.length % 3 === 0 ? 3 : 4);
    return '<section class="sl-feats" aria-label="' + esc(T('sl.featured', null, 'سلاسل مختارة للبداية')) + '">' +
      '<div class="sl-sec-row"><h3 class="sl-sec">' + esc(T('sl.featured', null, 'سلاسل مختارة للبداية')) + '</h3>' +
        '<small class="sl-sec-sub">' + esc(T('sl.featuredSub', null, 'ابدأ بأشهر سلاسل المشايخ ثم تابع من حيث توقفت')) + '</small></div>' +
      '<div class="sl-feat-row is-c' + cols + '">' + items.map(function (x) {
        var s = x.s, f = x.f, vid = f.thumbVid;
        return btn('sl-feat', 'slFeat', s.id + '|' + f.id + '|' + vid, 'feat:' + s.id + ':' + f.id,
          '<span class="sl-feat-cover">' + (vid ? thumbImg(vid, 480, 270) : '<img alt="" decoding="async" src="' + FALLBACK_ART + '">') +
            '<span class="sl-feat-scrim"></span>' +
            '<span class="sl-feat-play">' + icon('play') + '</span>' +
            (f.n ? '<span class="sl-feat-n">' + esc(T('heweny.episodes', { n: N(f.n) }, '{n} حلقة')) + '</span>' : '') +
          '</span>' +
          '<span class="sl-feat-body"><span class="sl-feat-by">' + medalHtml(s, 'is-xs') + '<bdi>' + esc(scName(s)) + '</bdi></span>' +
            '<b class="sl-feat-t"><bdi>' + esc(pick(f.t)) + '</bdi></b></span>',
          accentStyle(s));
      }).join('') + '</div></section>';
  }
  /* ─────────────────────────────────────────────── the latest videos, under the scholars */
  var LATEST = 4;
  // The videos and the libraries use their own ids. A library the family hid also leaves this row.
  var VIDEO_IDS = { huwayni: 'huwayni', 'ahmed-elsayed': 'ahmad-sayed', 'mohammed-khairy': 'khairy', 'othman-alkhamis': 'khamis' };
  function latestInner() {
    var a = v54();
    if (!a || typeof a.hasVideos !== 'function' || !a.hasVideos()) return '';
    var got = a.latestVideos(LATEST, H.prefs.hidden.map(function (id) { return VIDEO_IDS[id] || ''; }).filter(Boolean));
    if (got && !got.html) return '';
    return '<div class="sl-sec-row"><h3 class="sl-sec">' +
        esc(got && got.selected ? T('sl.picked', null, 'فيديوهات مختارة') : T('sl.latest', null, 'آخر الفيديوهات')) + '</h3>' +
        btn('hlib-act sl-all', 'slSub', 'youtube', 'videos', '<span>' + esc(T('sl.showAll', null, 'عرض الكل')) + '</span>') + '</div>' +
      '<div class="sl-latest-row">' + (got ? got.html : a.videoSkeletons(LATEST)) + '</div>';
  }
  function latestHtml() {
    return '<section class="sl-latest" id="sl-latest">' + latestInner() + '</section>';
  }
  function loadLatest() {
    var a = v54();
    if (!activeHere() || H.view !== 'hub' || typeof a.hasVideos !== 'function' || !a.hasVideos()) return;
    a.loadLatest().then(function () {
      var box = document.getElementById('sl-latest'), html = box ? latestInner() : '';
      if (!box || box._html === html) return;
      var keep = box.contains(focusedEl()) ? hkOfFocus() : '';
      box._html = html;
      box.innerHTML = html;
      bindImages(box);
      invalidate();
      if (keep) restoreFocus($('[data-hk="' + keep + '"]', box) ? keep : 'videos');
    }).catch(function () {});
  }
  function gridHtml() {
    var vis = visibleScholars();
    if (!vis.length) {
      return '<div class="sl-empty"><b>' + esc(T('sl.none', null, 'لا يوجد مشايخ ظاهرون')) + '</b>' +
        '<p>' + esc(T('sl.noneSub', null, 'كل المشايخ مخفيون الآن، ويمكنك إظهارهم في أي وقت.')) + '</p>' +
        btn('hlib-act is-primary', 'slRestore', null, 'restore', icon('refresh') + '<span>' + esc(T('sl.restore', null, 'إظهار المشايخ المخفيين')) + '</span>') + '</div>' + latestHtml();
    }
    var list = orderedScholars(vis);
    if (!list.length) {
      return '<p class="hlib-empty">' + esc(T('heweny.noResults', null, 'لا توجد نتائج مطابقة')) + ' ' +
        btn('hlib-link', 'slLang', 'all', 'lang:clear', esc(T('sl.all', null, 'الكل'))) + '</p>' + latestHtml();
    }
    var n = list.length;
    var cls = n <= 8 ? ' is-row is-n' + n : ' is-many';
    return '<h3 class="sl-sec">' + esc(T('sl.pick', null, 'اختر الشيخ لتصفّح مكتبته الكاملة')) + '</h3>' +
      '<div class="sl-grid' + cls + '">' + list.map(scholarCard).join('') + '</div>' + latestHtml() + featuredHtml();
  }
  function renderHub(focusKey) {
    var r = root();
    if (!r) return;
    H.view = 'hub';
    H.rendered = true;
    r.classList.toggle('is-tv', isTv());
    r.innerHTML = '<div class="sl-scroll" id="sl-scroll" data-scroll><div class="sl-hub">' + hubToolsHtml() +
      '<div id="sl-rail-wrap">' + railHtml() + '</div><div id="sl-results"></div></div></div>';
    renderResults();
    bindHubSearch();
    bindImages(r);
    applySub();
    invalidate();
    if (focusKey) restoreFocus(focusKey, true);
  }
  function refreshRail() {
    var w = document.getElementById('sl-rail-wrap');
    if (!w) return;
    var keep = hkOfFocus();
    var html = railHtml();
    if (w._html === html) return;
    w._html = html;
    w.innerHTML = html;
    bindImages(w);
    invalidate();
    if (keep && (keep.indexOf('rail:') === 0 || keep === 'more:rail')) restoreFocus(keep);
  }
  function rankedMatches(tokens, scholars) {
    var vis = scholars || visibleScholars(), query = tokens.join(' ');
    function rank(title) {
      if (title === query) return 0;
      if (title.indexOf(query) === 0) return 1;
      return title.indexOf(query) > 0 ? 2 : 3;
    }
    function byRank(a, b) { return a.rank - b.rank || a.index - b.index; }
    var hitsS = vis.filter(function (s) { return matches(scSearchText(s), tokens); });
    var series = [], eps = [], unloaded = 0;
    vis.forEach(function (s) {
      var st = catState(s.id);
      if (!st.data) { unloaded++; return; }
      st.lists.forEach(function (l) {
        if (matches(l.f, tokens)) series.push({ s: s, l: l, rank: rank(l.f), index: series.length });
        for (var i = 0; i < l.e.length; i++) {
          var title = epFold(l.e[i]);
          if (matches(title, tokens)) eps.push({ s: s, l: l, ep: l.e[i], idx: i, rank: rank(title), index: eps.length });
        }
      });
    });
    return { scholars: hitsS, series: series.sort(byRank), episodes: eps.sort(byRank), unloaded: unloaded };
  }
  function searchAllCatalogs(query) {
    var tokens = tokensOf(query);
    return loadIndex().then(function () {
      return Promise.all(visibleScholars().map(function (s) { return ensureCatalog(s.id).catch(function () {}); }));
    }).then(function () { return rankedMatches(tokens); });
  }
  function renderResults() {
    var box = document.getElementById('sl-results');
    if (!box) return;
    var rail = document.getElementById('sl-rail-wrap');
    if (rail) rail.hidden = !!H.hubTokens.length;
    if (!H.hubTokens.length || !visibleScholars().length) { box.innerHTML = gridHtml(); bindImages(box); invalidate(); loadLatest(); return; }
    var scholars = orderedScholars(visibleScholars());
    var result = rankedMatches(H.hubTokens, scholars), hitsS = result.scholars, series = result.series,
      eps = result.episodes, unloaded = result.unloaded;
    var html = '';
    if (hitsS.length) html += '<h3 class="sl-sec">' + esc(T('sl.secScholars', null, 'المشايخ')) + '</h3><div class="sl-grid is-many">' + hitsS.map(scholarCard).join('') + '</div>';
    if (series.length) {
      html += '<h3 class="sl-sec">' + esc(T('sl.secSeries', null, 'السلاسل')) + '</h3><div class="sl-rows">' + series.slice(0, limits.series).map(function (x) {
        var first = x.l.e[0] ? x.l.e[0].id : x.l.id;
        return btn('sl-row', 'slOpenSeries', x.s.id + '|' + x.l.id, 'ser:' + x.s.id + ':' + x.l.id,
          '<span class="sl-row-cover"><img alt="" decoding="async" width="160" height="90" src="' + esc(thumb(first)) + '" data-fb="' + FALLBACK_ART + '"></span>' +
          '<span class="sl-row-text"><b><bdi>' + esc(x.l.t) + '</bdi></b><small><bdi>' + esc(scName(x.s)) + '</bdi> · ' +
          esc(x.l.kind === 'video' ? T('heweny.single', null, 'درس مفرد') : T('heweny.episodes', { n: N(x.l.e.length) }, '{n} حلقة')) + '</small></span>',
          accentStyle(x.s));
      }).join('') + moreButton('series', series.length) + '</div>';
    }
    if (eps.length) {
      html += '<h3 class="sl-sec">' + esc(T('sl.secLessons', null, 'الدروس')) + '</h3><div class="sl-rows">' + eps.slice(0, limits.lessons).map(function (x) {
        var w = isWatched(x.s.id, x.ep.id);
        return btn('sl-row' + (w ? ' is-watched' : ''), 'slPlay', x.ep.id, 'ep:' + x.s.id + ':' + x.ep.id,
          '<span class="sl-row-cover"><img alt="" decoding="async" width="160" height="90" src="' + esc(thumb(x.ep.id)) + '" data-fb="' + FALLBACK_ART + '"><span class="sl-rail-play">' + icon('play') + '</span></span>' +
          '<span class="sl-row-text"><b><bdi>' + esc(x.ep.t) + '</bdi></b><small><bdi>' + esc(scName(x.s)) + '</bdi> · <bdi>' + esc(x.l.t) + '</bdi>' +
          (w ? ' · ' + esc(T('heweny.watched', null, 'تمت المشاهدة')) : '') + '</small></span>',
          ' data-sid="' + esc(x.s.id) + '" data-list="' + esc(x.l.id) + '"' + accentStyle(x.s));
      }).join('') + moreButton('lessons', eps.length) + '</div>';
    }
    var failed = scholars.some(function (s) { return catState(s.id).failed; });
    if (unloaded) {
      var message = H.searchingAll ? T('sl.searching', null, 'جارٍ البحث…')
        : failed ? T('heweny.loadFail', null, 'تعذّر تحميل المكتبة') : '';
      html += '<p class="sl-searchall">' +
        (message ? '<span class="sl-muted">' + esc(message) + '</span>' : '') +
        (H.searchingAll ? '' : btn('hlib-act', 'slSearchAll', null, 'searchall',
          icon(failed ? 'refresh' : 'search') + '<span>' + esc(failed ? T('heweny.retry', null, 'إعادة المحاولة') : T('sl.searchAll', null, 'البحث داخل كل المكتبات')) + '</span>')) +
        '</p>';
    }
    if (!hitsS.length && !series.length && !eps.length && !H.searchingAll && (!unloaded || failed)) {
      html += '<p class="hlib-empty">' + (unloaded ? '' : esc(T('heweny.noResults', null, 'لا توجد نتائج مطابقة')) + ' ') +
        btn('hlib-link', 'slHubClear', null, 'hubclear', esc(T('heweny.clearFilters', null, 'مسح التصفية'))) + '</p>';
    }
    box.innerHTML = html;
    bindImages(box);
    invalidate();
  }
  function setHubQuery(q) {
    if (q === H.hubQuery) return;
    limits.series = limits.lessons = 20;
    H.hubQuery = q;
    H.hubTokens = tokensOf(q);
    renderResults();
  }
  function searchAll() {
    if (H.searchingAll) return;
    var pending = orderedScholars(visibleScholars()).filter(function (s) { return !catState(s.id).data; });
    if (!pending.length) return;
    var query = H.hubQuery, language = langFilter();
    H.searchingAll = true;
    if (hkOfFocus() === 'searchall') restoreFocus('hubsearch', true);
    renderResults();
    var i = 0;
    (function step() {
      if (i >= pending.length) {
        H.searchingAll = false;
        if (H.view === 'hub' && H.hubTokens.length) {
          var keep = hkOfFocus(), field = document.getElementById('sl-q');
          var inResults = $('#sl-results', root()).contains(focusedEl());
          renderResults();
          if (!activeHere() || v54().topModal() || document.activeElement === field) return;
          if (inResults) restoreFocus(keep, true);
          else if (keep === 'hubsearch' && H.hubQuery === query && langFilter() === language) {
            focusResult($('#sl-results [data-focusable]', root()) || field.parentNode);
          }
        }
        return;
      }
      var s = pending[i++];
      if (isHidden(s.id)) { step(); return; }
      ensureCatalog(s.id).then(step, step);
    })();
  }
  function bindSearchInput(input, onChange, onLeave) {
    if (!input) return;
    var timer = null;
    input.addEventListener('input', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (input.isConnected) onChange(input.value); }, 200);
    });
    input.addEventListener('keydown', function (e) {
      if (e.isComposing) return;
      var k = e.keyCode;
      // The app's D-pad handler ignores keys typed into inputs; only these leave the field.
      if (k === 13 || k === 27 || k === 461 || k === 40 || k === 38) {
        e.preventDefault();
        e.stopPropagation();
        clearTimeout(timer);
        onChange(input.value);
        input.blur();
        onLeave(k, input.parentNode);
      }
    });
    input.addEventListener('focus', function () {
      var label = input.parentNode;
      if (label && focusedEl() !== label) focusEl(label, { noScroll: true });
    });
  }
  function bindHubSearch() {
    bindSearchInput(document.getElementById('sl-q'), setHubQuery, function (k, label) {
      if (k === 13 && H.hubTokens.length) searchAll();
      var target = label;
      if (k === 13 || k === 40) target = $('#sl-results [data-focusable]', root()) || label;
      focusResult(target);
    });
  }

  /* ─────────────────────────────────────────────── customise modal (show / hide / pin / reset) */
  var CM = { el: null };
  function ensureModal() {
    if (CM.el && document.body.contains(CM.el)) return CM.el;
    var anchor = document.getElementById('settings-modal');
    var parent = anchor ? anchor.parentNode : document.getElementById('stage');
    if (!parent) return null;
    var m = document.createElement('div');
    m.id = 'sl-custom-modal';
    m.className = 'modal sl-cm';
    m.setAttribute('aria-hidden', 'true');
    m.innerHTML =
      '<div class="modal-scrim"></div>' +
      '<div class="modal-card sl-cm-card" role="dialog" aria-modal="true" aria-labelledby="sl-cm-title">' +
        '<header class="modal-head"><div><h2 id="sl-cm-title"></h2><p id="sl-cm-sub"></p></div>' +
          '<button type="button" class="m-icon-btn" data-focusable data-zone="mhead" data-action="closeModal" id="sl-cm-close">' + icon('close') + '</button></header>' +
        '<div class="modal-body" data-scroll><div id="sl-cm-body"></div></div>' +
      '</div>';
    parent.appendChild(m);
    CM.el = m;
    return m;
  }
  function cmBtn(cls, action, arg, hk, label, pressed) {
    return '<button type="button" class="set-btn sl-cm-btn ' + cls + (pressed ? ' is-on' : '') + '" data-focusable data-zone="slcm" data-action="' + action + '"' +
      (arg != null ? ' data-arg="' + esc(arg) + '"' : '') + ' data-hk="' + esc(hk) + '" aria-pressed="' + (pressed ? 'true' : 'false') + '">' + label + '</button>';
  }
  function renderModal(focusKey) {
    var m = ensureModal();
    if (!m) return;
    document.getElementById('sl-cm-title').textContent = T('sl.customize', null, 'إخفاء وإظهار المشايخ');
    document.getElementById('sl-cm-sub').textContent = T('sl.customizeSub', null, 'اختر المشايخ الظاهرين وثبّت المفضّلين في المقدمة');
    var close = document.getElementById('sl-cm-close');
    close.setAttribute('aria-label', T('tvClose', null, 'إغلاق'));
    var rows = H.scholars.map(function (s) {
      var hidden = isHidden(s.id), pinned = isPinned(s.id);
      var spec = pick(s.specialty) || pick(s.title);
      return '<div class="sl-cm-row' + (hidden ? ' is-hidden' : '') + '"' + accentStyle(s) + '>' +
        medalHtml(s, 'is-sm') +
        '<span class="sl-cm-text"><b><bdi>' + esc(scName(s)) + '</bdi></b><small><span class="sl-lbadge">' + esc(langLabel(s.lang)) + '</span>' +
          (hidden ? ' <span class="sl-tag">' + esc(T('sl.hidden', null, 'مخفي')) + '</span>' : '') +
          (spec ? ' <bdi>' + esc(spec) + '</bdi>' : '') + '</small></span>' +
        '<span class="sl-cm-acts">' +
          cmBtn('sl-cm-vis', 'slToggleHide', s.id, 'vis:' + s.id, icon(hidden ? 'check' : 'close') + '<span>' + esc(hidden ? T('sl.show', null, 'إظهار') : T('sl.hide', null, 'إخفاء')) + '</span>', false) +
          cmBtn('sl-cm-pin', 'slTogglePin', s.id, 'pin:' + s.id, icon('star') + '<span>' + esc(pinned ? T('sl.unpin', null, 'إلغاء التثبيت') : T('sl.pin', null, 'تثبيت')) + '</span>', pinned) +
        '</span></div>';
    }).join('');
    var body = document.getElementById('sl-cm-body');
    body.innerHTML = '<div class="sl-cm-list">' + rows + '</div>' +
      '<div class="sl-cm-foot">' +
        cmBtn('sl-cm-reset', 'slResetPrefs', null, 'reset', icon('refresh') + '<span>' + esc(T('sl.reset', null, 'استعادة الافتراضي')) + '</span>', false) +
        '<button type="button" class="set-btn is-on sl-cm-done" data-focusable data-zone="slcm" data-action="closeModal" data-hk="done">' + esc(T('sl.done', null, 'تم')) + '</button>' +
      '</div>';
    bindImages(body);
    var a = v53();
    if (a && typeof a.invalidateFocus === 'function') a.invalidateFocus();
    if (focusKey) {
      var el = $$('[data-hk]', body).filter(function (n) { return n.getAttribute('data-hk') === focusKey; })[0];
      if (el) focusEl(el, { noScroll: false });
    }
  }
  function openCustomize() {
    // On a computer the same choices live on the content page of Settings (desktop-modes.js).
    if (window.DesktopTabs && window.DesktopTabs.openContent) { window.DesktopTabs.openContent('libs'); return; }
    var a = v54(), m = ensureModal();
    if (!a || !m || !H.index) return;
    renderModal();
    a.openModal(m);
  }
  function prefsChanged(focusKey, fromStudio) {
    savePrefs(true);
    if (CM.el && CM.el.classList.contains('is-open')) renderModal(focusKey);
    H.rendered = false;
    if (!fromStudio) H.focusCustomize = true;
    if (activeHereOrIdle()) ensureView();
    try { window.dispatchEvent(new CustomEvent('itv:scholars-prefs', { detail: { hidden: H.prefs.hidden.slice(), pinned: H.prefs.pinned.slice() } })); } catch (_) {}
  }
  function activeHereOrIdle() { var a = v54(); return !!(a && a.activeRoom() === 'youtube'); }

  /* ─────────────────────────────────────────────── scholar library */
  function openScholar(sid, opts) {
    var sc = H.byId[sid];
    var r = root();
    if (!sc || !r || isHidden(sid)) return;
    opts = opts || {};
    if (!opts.keepFocus) H.hubReturn = opts.from || ('sc:' + sid);
    H.retry = opts;
    if (!opts.keepFocus || H.sid !== sid) { H.gridReturn = ''; H.gridFilters = null; }
    if (H.sid !== sid) limits.grid = BATCH;
    if (H.sid !== sid) { H.catFilter = 'all'; H.status = 'all'; H.query = ''; H.tokens = []; H.qr = false; H.listId = ''; }
    H.sid = sid;
    var wantDetail = opts.listId || (H.view === 'detail' && H.listId && opts.keepFocus);
    H.view = 'grid';
    H.rendered = true;
    renderLibShell();
    applySub();
    var body = document.getElementById('sl-lib-body');
    var st = catState(sid);
    if (!st.data) {
      setTop(scName(sc), '');
      body.innerHTML = '<p class="hlib-empty">' + esc(T('heweny.loading', null, 'جارٍ تحميل المكتبة…')) + '</p>';
      invalidate();
      if (!opts.keepFocus) {
        restoreFocus('back');
        if (phoneRoom()) window.scrollTo(0, 0);
      }
    }
    ensureCatalog(sid).then(function () {
      if (document.getElementById('sl-lib-body') !== body || H.sid !== sid || isHidden(sid)) return;
      H.retry = null;
      var lid = opts.listId || (wantDetail ? H.listId : '');
      if (lid && !catState(sid).byId[lid] && opts.vid) {
        var byVid = findList(sid, '', opts.vid);
        if (byVid) lid = byVid.id;
      }
      if (lid && catState(sid).byId[lid]) {
        if (opts.listId) { H.catFilter = H.status = 'all'; H.query = ''; H.tokens = []; }
        renderDetail(lid, opts.keepFocus ? null : opts.focus);
      }
      else renderGrid(opts.keepFocus ? null : (opts.focus || ''));
      if (opts.keepFocus) afterAsyncRender();
      pull();
    }).catch(function () {
      if (document.getElementById('sl-lib-body') !== body || H.sid !== sid || isHidden(sid)) return;
      body.innerHTML = '<p class="hlib-empty">' + esc(T('heweny.loadFail', null, 'تعذّر تحميل المكتبة')) + '</p>' +
        '<p class="hlib-empty">' + btn('hlib-act', 'slRetry', sid, 'retry', icon('refresh') + '<span>' + esc(T('heweny.retry', null, 'إعادة المحاولة')) + '</span>') + '</p>';
      invalidate();
      if (activeHere()) restoreFocus('retry', true);
    });
  }
  function renderLibShell() {
    var r = root();
    if (!r) return;
    // A family that shows one scholar has no list of scholars, so the videos open from here.
    var videos = H.direct && v54() && v54().hasVideos && v54().hasVideos();
    r.innerHTML =
      '<div class="hlib-top sl-top' + (videos ? ' has-videos' : '') + '">' + libraryLead() +
        '<div class="hlib-top-text"><h2 id="sl-top-title"></h2><p id="sl-top-sub"></p></div>' +
        (videos ? btn('hlib-act sl-all', 'slSub', 'youtube', 'videos', '<span>' + esc(T('sl.latest', null, 'آخر الفيديوهات')) + '</span>') : '') +
      '</div>' +
      '<div class="hlib-scroll sl-lib-scroll" id="sl-lib-scroll" data-scroll><div class="hlib-body" id="sl-lib-body"></div></div>';
    H.cards = {};
  }
  function libraryLead() {
    if (H.direct && H.view !== 'detail') {
      return btn('hlib-back sl-chip-custom', 'slCustomize', null, 'customize', icon('sliders') + '<span>' + esc(T('sl.customize', null, 'إخفاء وإظهار المشايخ')) + '</span>', ' data-view="grid"');
    }
    var label = H.view === 'detail' && H.gridReturn
      ? T('sl.backSeries', null, 'العودة إلى السلاسل') : T('sl.back', null, 'العودة إلى المشايخ');
    return btn('hlib-back', 'slBack', null, 'back', icon('back') + '<span>' + esc(label) + '</span>', ' data-view="' + H.view + '"');
  }
  function setTop(title, sub) {
    var t = document.getElementById('sl-top-title'), s = document.getElementById('sl-top-sub');
    if (t) t.innerHTML = '<bdi>' + esc(title) + '</bdi>';
    if (s) s.textContent = sub || '';
    var lead = $('.sl-top .hlib-back', root());
    if (lead && lead.getAttribute('data-view') !== H.view) lead.outerHTML = libraryLead();
  }
  function watchLabel(st) {
    return st.watched ? T('heweny.watchedOf', { x: N(st.watched), y: N(st.total) }, 'شاهدت {x} من {y}')
      : T('sl.notStarted', null, 'لم تبدأ بعد');
  }
  function libStats(sid) {
    var sc = H.byId[sid] || { id: sid, counts: {} };
    var c = scholarCounts(sc);
    if (!watchedCount(sid)) return scSummary(sc);
    return T('heweny.stats', { s: N(c.lists), v: N(c.episodes), w: N(watchedCount(sid)) }, '{s} سلسلة · {v} درس · شاهدت {w}');
  }
  function radioIsOn(sc) {
    var a = v54(), st = a ? a.audioState() : null, r = sc.radio;
    var id = r && (r.id || sc.id + '-radio');
    return !!(r && st && st.active && st.mode === 'radio' && (st.radioId === id || st.id === id));
  }
  function heroHtml(sc) {
    var spec = pick(sc.specialty), ttl = pick(sc.title);
    var st = catState(sc.id);
    var chips = topicChips(sc, 4);
    var cnt = scholarCounts(sc);
    var intro = '<div class="sl-intro"' + accentStyle(sc) + '>' + ambHtml(sc) + medalHtml(sc, 'is-hero') +
      '<span class="sl-intro-text"><b><bdi>' + esc(scBareName(sc)) + '</bdi></b>' +
        (spec || ttl || scHonor(sc) ? '<small><bdi>' + esc([scHonor(sc), spec || ttl].filter(Boolean).join(' · ')) + '</bdi></small>' : '') +
        (chips ? '<span class="sl-topics">' + chips + '</span>' : '') +
        '<span class="sl-intro-meta"><span class="sl-lbadge">' + esc(langLabel(sc.lang)) + '</span>' + liveBadge(sc) +
          (cnt.lists ? '<span class="sl-statpill">' + esc(scSummary(sc)) + '</span>' : '') +
          (st.offline ? '<span class="sl-offline" id="sl-offline">' + icon('check') + '<span>' + esc(T('sl.offlineCatalog', null, lang() === 'ar' ? 'الفهرس متاح دون اتصال · الفيديو يحتاج إلى الإنترنت' : 'Catalog available offline · Videos require internet')) + '</span></span>' : '') +
        '</span></span></div>';
    var side = '';
    if (sc.radio) {
      var on = radioIsOn(sc);
      side += btn('hlib-radio sl-radio' + (on ? ' is-live' : ''), 'slRadio', sc.id, 'radio',
        '<span class="hlib-radio-ic">' + icon('radio') + '<span class="hlib-eq"><i></i><i></i><i></i></span></span>' +
        '<span class="hlib-radio-text"><b>' + esc(pick(sc.radio.name) || (lang() === 'ar' ? sc.radio.ar : sc.radio.en) || sc.radio.ar || T('sl.radio', null, 'البث المباشر')) + '</b>' +
        '<small>' + esc(T('sl.radio', null, 'البث المباشر')) + '</small></span>' +
        '<span class="hlib-radio-go' + (on ? ' is-stop' : '') + '">' + icon(on ? 'stop' : 'play') + '<span>' + esc(on ? T('stop', null, lang() === 'ar' ? 'إيقاف' : 'Stop') : T('heweny.radioPlay', null, 'استمع الآن')) + '</span></span>');
    }
    if (sc.books) {
      side += btn('hlib-books sl-books', 'slBooks', sc.id, 'books',
        icon('book') + '<span class="hlib-books-text"><b>' + esc(T('sl.books', null, 'الكتب والمؤلفات')) + '</b>' +
        '<small>' + esc((sc.books.t && typeof sc.books.t === 'object') ? pick(sc.books.t)
          : (lang() === 'ar' && sc.books.t ? sc.books.t : T('sl.booksSub', null, 'فتح مكتبة كتب الشيخ'))) + '</small></span>');
      if (H.qr && window.QrSvg && typeof window.QrSvg.toSvg === 'function') {
        var svg = window.QrSvg.toSvg(sc.books.url);
        side += '<div class="hlib-qr">' + (svg ? '<div class="hlib-qr-code">' + svg + '</div><p>' +
          esc(T('heweny.booksScan', null, 'امسح الرمز بهاتفك لفتح مكتبة الكتب')) : '<p>' + esc(sc.books.url)) + '</p></div>';
      }
    }
    return '<section class="sl-hero' + (side ? '' : ' is-solo') + '" id="sl-hero">' + intro + (side ? '<div class="sl-hero-side">' + side + '</div>' : '') + '</section>';
  }
  function refreshHero() {
    var h = document.getElementById('sl-hero'), sc = H.byId[H.sid];
    if (!h || !sc || H.view !== 'grid') return;
    var keep = hkOfFocus();
    h.outerHTML = heroHtml(sc);
    bindImages(document.getElementById('sl-hero'));
    invalidate();
    if (keep === 'radio' || keep === 'books') restoreFocus(keep);
  }
  function resumeHtml(sid) {
    var last = (H.progress.scholars[sid] || {}).last;
    var l = last ? findList(sid, last.listId, last.vid) : null;
    if (!last || !l) return '';
    var ep = l.e[epIndex(l, last.vid)] || { id: last.vid, t: last.t };
    var st = seriesStats(sid, l), w = isWatched(sid, ep.id), nx = getNextEpisode(sid, l.id);
    return '<section class="hlib-resume">' +
      '<span class="hlib-resume-cover"><img alt="" decoding="async" width="240" height="135" src="' + esc(thumb(ep.id)) + '" data-fb="' + FALLBACK_ART + '"></span>' +
      '<div class="hlib-resume-text"><span class="hlib-kicker">' + esc(T('sl.continue', null, 'متابعة المشاهدة')) + '</span>' +
        '<b><bdi>' + esc(ep.t || last.t) + '</bdi></b>' +
        '<small><bdi>' + esc(l.t) + '</bdi> · ' + esc(watchLabel(st)) + '</small>' +
        bar(pctOf(st)) +
      '</div>' +
      '<div class="hlib-resume-actions">' +
        btn('hlib-act is-primary', 'slResume', sid, 'resume:play', icon('play') + '<span>' + esc(T('heweny.resume', null, 'استئناف')) + '</span>') +
        btn('hlib-act hlib-wbtn' + (w ? ' is-on' : ''), 'slToggle', ep.id, 'resume:w', icon('check') + '<span>' + esc(w ? T('heweny.watched', null, 'تمت المشاهدة') : T('heweny.markWatched', null, 'علّم كمُشاهَد')) + '</span>', ' aria-pressed="' + w + '"') +
        (nx ? btn('hlib-act', 'slPlay', nx.id, 'resume:next', icon('skip-l') + '<span>' + esc(T('heweny.nextEp', null, 'الحلقة التالية')) + '</span>', ' data-sid="' + esc(sid) + '" data-list="' + esc(l.id) + '"') : '') +
        btn('hlib-act', 'slCard', l.id, 'resume:open', icon('list') + '<span>' + esc(T('heweny.openSeries', null, 'فتح السلسلة')) + '</span>') +
      '</div></section>';
  }
  function statusSeg() {
    return ['all', 'unwatched', 'watched'].map(function (s) {
      var key = s === 'all' ? 'heweny.stAll' : s === 'unwatched' ? 'heweny.stUnwatched' : 'heweny.stWatched';
      var fb = s === 'all' ? 'الكل' : s === 'unwatched' ? 'لم أشاهده' : 'شاهدته';
      return btn('seg-btn hlib-st' + (H.status === s ? ' is-on' : ''), 'slStatus', s, 'st:' + s,
        '<span>' + esc(T(key, null, fb)) + '</span>', ' aria-pressed="' + (H.status === s) + '"');
    }).join('');
  }
  function toolsHtml(sid) {
    var st = catState(sid);
    var chips = st.cats.length > 1 ? ['all'].concat(st.cats).map(function (c) {
      return btn('chip hlib-chip' + (H.catFilter === c ? ' is-on' : ''), 'slCat', c, 'cat:' + c,
        esc(c === 'all' ? T('heweny.all', null, 'الكل') : catLabel(sid, c)), ' aria-pressed="' + (H.catFilter === c) + '"');
    }).join('') : '';
    return '<div class="hlib-tools">' +
      (chips ? '<div class="hlib-cats" id="sl-cats" role="group">' + chips + '</div>' : '') +
      '<div class="hlib-filterbar">' +
        '<label class="hlib-search" data-focusable data-zone="slib" data-action="slFocusInput" data-hk="search">' + icon('search') +
          '<input id="sl-lq" type="search" autocomplete="off" spellcheck="false" enterkeyhint="search" dir="auto" value="' + esc(H.query) + '"' +
          ' placeholder="' + esc(T('heweny.searchPh', null, 'ابحث في السلاسل والدروس…')) + '" aria-label="' + esc(T('heweny.searchPh', null, 'ابحث في السلاسل والدروس…')) + '"></label>' +
        '<div class="seg hlib-status" role="group">' + statusSeg() + '</div>' +
      '</div></div>';
  }
  function renderGrid(focusKey) {
    var body = document.getElementById('sl-lib-body'), sc = H.byId[H.sid];
    if (!body || !sc) return;
    H.view = 'grid';
    if (H.catFilter !== 'all' && catState(sc.id).cats.indexOf(H.catFilter) < 0) H.catFilter = 'all';
    setTop(scName(sc), libStats(sc.id));
    body.innerHTML = heroHtml(sc) + '<div id="sl-resume-wrap">' + resumeHtml(sc.id) + '</div>' + toolsHtml(sc.id) +
      '<p class="hlib-count" id="sl-count"></p><div class="hlib-grid" id="sl-grid"></div>';
    bindSearchInput(document.getElementById('sl-lq'), setQuery, function (k, label) {
      var target = label;
      if (k === 13 || k === 40) target = $('#sl-grid .hlib-card:not([hidden])', root()) || $('#sl-count .hlib-link', root()) || label;
      else if (k === 38) target = $('.hlib-chip.is-on', root()) || label;
      focusResult(target);
    });
    applyFilters();
    bindImages(body);
    applySub();
    invalidate();
    if (focusKey !== null && activeHere()) restoreFocus(focusKey || '', !!focusKey);
    if (!focusKey) {
      document.getElementById('sl-lib-scroll').scrollTop = 0;
      if (phoneRoom()) window.scrollTo(0, 0);
    }
  }
  function cardInner(sid, l, st, match) {
    var first = l.e[0] ? l.e[0].id : l.id;
    return '<span class="hlib-cover">' + thumbImg(first, 480, 270) +
        '<span class="hlib-badge">' + esc(catLabel(sid, l.c)) + '</span>' +
        '<span class="hlib-count-pill">' + esc(l.kind === 'video' ? T('heweny.single', null, 'درس مفرد') : T('heweny.episodes', { n: N(l.e.length) }, '{n} حلقة')) + '</span></span>' +
      '<span class="hlib-card-body"><span class="hlib-card-title"><bdi>' + esc(l.t) + '</bdi></span>' +
        '<span class="hlib-card-meta"><span class="hlib-wof">' + esc(watchLabel(st)) + '</span>' +
        '<span class="hlib-match">' + esc(match) + '</span></span>' + bar(pctOf(st)) + '</span>';
  }
  function buildGrid(sid, filtered, start) {
    var grid = document.getElementById('sl-grid');
    if (!grid) return;
    var html = filtered.slice(start, limits.grid).map(function (l) {
      var st = seriesStats(sid, l);
      var info = H.tokens.length ? filterEpisodes(sid, l) : null;
      var match = info && !info.titleHit ? T('heweny.matches', { n: N(info.eps.length) }, '{n} حلقة تطابق البحث') : '';
      var cls = (st.watched ? ' is-started' : '') + (st.total && st.watched === st.total ? ' is-done' : '');
      return btn('hlib-card' + cls, 'slCard', l.id, 'card:' + l.id, cardInner(sid, l, st, match));
    }).join('') + moreButton('grid', filtered.length);
    var more = start && $('[data-action="slMore"]', grid);
    if (more) more.outerHTML = html;
    else { grid.innerHTML = html; H.cards = {}; }
    $$('.hlib-card', grid).slice(start).forEach(function (el) { H.cards[el.getAttribute('data-arg')] = el; });
    bindImages(grid);
  }
  function updateCard(sid, l) {
    var el = H.cards[l.id];
    if (!el) return;
    var st = seriesStats(sid, l);
    var w = el.querySelector('.hlib-wof');
    if (w) w.textContent = watchLabel(st);
    var fill = el.querySelector('.hlib-bar > span');
    if (fill) fill.style.width = Math.round(pctOf(st) * 100) + '%';
    el.classList.toggle('is-done', st.total > 0 && st.watched === st.total);
    el.classList.toggle('is-started', st.watched > 0);
  }
  function applyFilters(start) {
    var sid = H.sid, singles = 0;
    var filtered = catState(sid).lists.filter(function (l) {
      if (H.catFilter !== 'all' && l.c !== H.catFilter) return false;
      if ((H.tokens.length || H.status !== 'all') && !filterEpisodes(sid, l).eps.length) return false;
      if (l.kind === 'video') singles++;
      return true;
    });
    buildGrid(sid, filtered, start || 0);
    var series = filtered.length - singles, counts = [];
    if (series) counts.push(T('heweny.countSeries', { n: N(series) }, '{n} سلسلة'));
    if (singles) counts.push(singles === 1 ? T('heweny.single', null, 'درس مفرد') : T('sl.secLessons', null, 'الدروس') + ' ' + N(singles));
    var c = document.getElementById('sl-count');
    if (c) {
      c.innerHTML = counts.length ? esc(counts.join(' · '))
        : esc(T('heweny.noResults', null, 'لا توجد نتائج مطابقة')) + ' ' + btn('hlib-link', 'slClear', null, 'clear', esc(T('heweny.clearFilters', null, 'مسح التصفية')));
    }
    invalidate();
  }
  function setQuery(q) {
    if (q === H.query) return;
    limits.grid = BATCH;
    H.query = q;
    H.tokens = tokensOf(q);
    if (H.view === 'grid') applyFilters();
  }
  function selectFilter(selector, value) {
    $$(selector, root()).forEach(function (el) {
      var on = el.getAttribute('data-arg') === value;
      el.classList.toggle('is-on', on);
      el.setAttribute('aria-pressed', String(on));
    });
    limits.grid = BATCH;
    applyFilters();
  }
  function episodeRows(sid, l, eps) {
    var last = ((H.progress.scholars[sid] || {}).bySeries || {})[l.id];
    return eps.map(function (ep) {
      var w = isWatched(sid, ep.id), idx = epIndex(l, ep.id) + 1, isLast = !!(last && last.vid === ep.id);
      var th = thumb(ep.id);
      return '<li class="hlib-ep' + (w ? ' is-watched' : '') + (isLast ? ' is-last' : '') + '" data-vid="' + esc(ep.id) + '">' +
        '<button type="button" class="hlib-ep-thumb" data-action="slPlay" data-arg="' + esc(ep.id) + '" data-sid="' + esc(sid) + '" data-list="' + esc(l.id) + '" tabindex="-1" aria-label="' + esc(ep.t) + '">' +
          '<img src="' + esc(th) + '" data-fb="' + FALLBACK_ART + '" alt="" loading="lazy" decoding="async" width="160" height="90">' +
          '<span class="hlib-ep-no-badge">' + esc(N(idx)) + '</span>' +
          '<span class="hlib-ep-tplay" aria-hidden="true">' + icon('play') + '</span>' +
        '</button>' +
        '<span class="hlib-ep-text"><span class="hlib-ep-title"><bdi>' + esc(ep.t) + '</bdi></span>' +
          (isLast ? '<small class="hlib-ep-tag">' + esc(T('heweny.lastOpened', null, 'آخر ما فتحته')) + '</small>' : '') + '</span>' +
        btn('hlib-ep-play', 'slPlay', ep.id, 'ep:p:' + ep.id, icon('play') + '<span>' + esc(T('heweny.play', null, 'تشغيل')) + '</span>', ' data-sid="' + esc(sid) + '" data-list="' + esc(l.id) + '"') +
        btn('hlib-ep-w hlib-wbtn' + (w ? ' is-on' : ''), 'slToggle', ep.id, 'ep:w:' + ep.id,
          icon('check') + '<span>' + esc(w ? T('heweny.watched', null, 'تمت المشاهدة') : T('heweny.markWatched', null, 'علّم كمُشاهَد')) + '</span>',
          ' aria-pressed="' + w + '"') +
        '</li>';
    }).join('');
  }
  function earlierButton() {
    return H.detailStart ? btn('hlib-act', 'slEarlier', null, 'earlier',
      icon('chev-d') + '<span>' + esc(T('mushaf.more', null, 'المزيد')) + ' (' + esc(N(H.detailStart)) + ')</span>') : '';
  }
  // Keep the loaded rows and their images intact as a long list grows.
  function extendEpisodes(earlier) {
    var ol = $('.hlib-eps', root()), l = catState(H.sid).byId[H.listId];
    var button = $(earlier ? '[data-hk="earlier"]' : '[data-hk="more:detail"]', root());
    if (!ol || !button || !l) return;
    var eps = filterEpisodes(H.sid, l).eps;
    var start = earlier ? Math.max(0, H.detailStart - BATCH) : limits.detail;
    var end = earlier ? H.detailStart : Math.min(eps.length, start + BATCH);
    var rows = episodeRows(H.sid, l, eps.slice(start, end));
    ol.insertAdjacentHTML(earlier ? 'afterbegin' : 'beforeend', rows);
    if (earlier) H.detailStart = start;
    else limits.detail = end;
    button.outerHTML = earlier ? earlierButton() : moreButton('detail', eps.length);
    bindImages(ol);
    invalidate();
    var target = ol.children[(earlier ? end - 1 : start) - H.detailStart];
    if (target) focusResult($('.hlib-ep-play', target));
  }
  function renderDetail(listId, focusKey, start) {
    var sid = H.sid, st0 = catState(sid), l = st0.byId[listId];
    var body = document.getElementById('sl-lib-body');
    if (!l || !body) return;
    if (H.listId !== listId || H.view !== 'detail' || start != null) {
      H.detailStart = start || 0;
      limits.detail = H.detailStart + BATCH;
    }
    H.view = 'detail';
    H.listId = listId;
    var st = seriesStats(sid, l), info = filterEpisodes(sid, l);
    var filtered = info.eps.length !== l.e.length;
    // Restore the same action in the same row when a watched toggle removes it.
    if (focusKey && /^ep:[wp]:/.test(focusKey)) {
      var oldRows = $$('.hlib-ep', body), oldIndex = oldRows.indexOf(focusedEl() && focusedEl().closest('.hlib-ep'));
      var pos = info.eps.findIndex(function (ep) { return ep.id === focusKey.slice(5); });
      if (pos < 0 && oldIndex >= 0) {
        pos = Math.min(H.detailStart + oldIndex, info.eps.length - 1);
        focusKey = pos < 0 ? 'clear' : focusKey.slice(0, 5) + info.eps[pos].id;
      }
      if (pos >= 0) {
        H.detailStart = Math.min(H.detailStart, pos);
        limits.detail = Math.max(limits.detail, pos + 1);
      }
    }
    if (H.detailStart >= info.eps.length) H.detailStart = 0;
    var allDone = st.total > 0 && st.watched === st.total;
    var canAdvance = !allDone && (!filtered || info.eps.indexOf(getNextEpisode(sid, listId)) >= 0);
    setTop(l.t, scName(H.byId[sid]) + ' · ' + catLabel(sid, l.c) + ' · ' + T('heweny.episodes', { n: N(l.e.length) }, '{n} حلقة'));
    var rows = episodeRows(sid, l, info.eps.slice(H.detailStart, limits.detail));
    body.innerHTML =
      '<section class="hlib-dhead">' +
        '<div class="hlib-dinfo"><span class="hlib-badge">' + esc(catLabel(sid, l.c)) + '</span>' +
          '<b class="hlib-dprog" id="sl-dprog">' + esc(watchLabel(st)) + '</b>' +
          bar(pctOf(st), 'is-big') + '</div>' +
        '<div class="hlib-dactions">' +
          (!canAdvance ? '' : btn('hlib-act is-primary', 'slNext', l.id, 'd:next', icon('play') + '<span>' + esc(T('heweny.playNext', null, 'تشغيل الحلقة التالية')) + '</span>')) +
          (!canAdvance ? '' : btn('hlib-act', 'slMarkNext', l.id, 'd:marknext', icon('check') + '<span>' + esc(T('heweny.markNext', null, 'علّم الحلقة التالية كمُشاهَدة')) + '</span>')) +
          btn('hlib-act', 'slMarkAll', l.id, 'd:markall', icon(allDone ? 'refresh' : 'layers') + '<span>' + esc(allDone ? T('heweny.unmarkAll', null, 'إلغاء تحديد السلسلة') : T('heweny.markAll', null, 'علّم السلسلة كلها')) + '</span>') +
        '</div>' +
      '</section>' +
      '<div class="hlib-dfilter"><div class="seg hlib-status" role="group">' + statusSeg() + '</div>' +
        (filtered ? '<span class="hlib-showing">' + esc(T('heweny.showing', { x: N(info.eps.length), y: N(l.e.length) }, 'عرض {x} من {y}')) + '</span>' +
          btn('hlib-link', 'slClear', null, 'clear', esc(T('heweny.clearFilters', null, 'مسح التصفية'))) : '') +
      '</div>' +
      earlierButton() + (rows ? '<ol class="hlib-eps">' + rows + '</ol>' + moreButton('detail', info.eps.length) : '<p class="hlib-empty">' + esc(T('heweny.noResults', null, 'لا توجد نتائج مطابقة')) + '</p>');
    var sc = document.getElementById('sl-lib-scroll');
    if (sc && !focusKey) sc.scrollTop = 0;
    if (!focusKey && phoneRoom()) window.scrollTo(0, 0);
    // The stage dispatches only [data-focusable] actions. Forward thumbnail taps
    // to the existing guarded action without adding a second D-pad stop.
    var episodes = $('.hlib-eps', body);
    if (episodes) episodes.addEventListener('click', function (e) {
      var thumbButton = e.target.closest('.hlib-ep-thumb');
      if (thumbButton) $('.hlib-ep-play', thumbButton.parentNode).click();
    });
    bindImages(body);
    applySub();
    invalidate();
    if (focusKey !== null && activeHere()) restoreFocus(focusKey, !!focusKey);
  }
  /** In-place refresh after a watched toggle / remote merge: rows, cards, resume and headers keep their focus. */
  function refreshAll(focusKey) {
    if (!root()) return;
    var keep = focusKey || hkOfFocus();
    if (H.view === 'hub') {
      refreshRail();
      if (H.hubTokens.length) { renderResults(); if (keep) restoreFocus(keep); }
      return;
    }
    var sid = H.sid, st0 = catState(sid);
    if (!st0.data) return;
    if (H.view === 'detail') {
      var l = st0.byId[H.listId];
      if (!l) return;
      var st = seriesStats(sid, l);
      if (H.status !== 'all' || H.tokens.length) { renderDetail(l.id, keep || null); return; }
      var last = ((H.progress.scholars[sid] || {}).bySeries || {})[l.id];
      $$('.hlib-ep', root()).forEach(function (row) {
        var id = row.getAttribute('data-vid'), w = isWatched(sid, id);
        updateLastTag(row, last && last.vid);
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
      var dp = document.getElementById('sl-dprog');
      if (dp) dp.textContent = watchLabel(st);
      var fill = $('.hlib-dhead .hlib-bar > span', root());
      if (fill) fill.style.width = Math.round(pctOf(st) * 100) + '%';
      updateCard(sid, l);
    } else {
      var wrap = document.getElementById('sl-resume-wrap');
      if (wrap) { wrap.innerHTML = resumeHtml(sid); bindImages(wrap); }
      if (H.status !== 'all') applyFilters();
      else st0.lists.forEach(function (x) { updateCard(sid, x); });
      setTop(scName(H.byId[sid]), libStats(sid));
      var hero = document.getElementById('sl-hero');
      if (hero) { hero.outerHTML = heroHtml(H.byId[sid]); bindImages(document.getElementById('sl-hero')); }
      invalidate();
      if (keep && activeHere()) restoreFocus(keep);
    }
  }
  function openCard(id, el) {
    var list = catState(H.sid).byId[id];
    if (!list) return;
    H.gridReturn = (el && el.getAttribute('data-hk')) || ('card:' + id);
    H.gridFilters = { category: H.catFilter, status: H.status, query: H.query };
    // The resume panel is independent of the filtered cards below it.
    if (H.gridReturn === 'resume:open') {
      H.status = 'all'; H.query = ''; H.tokens = [];
      var last = (H.progress.scholars[H.sid] || {}).last;
      var idx = last ? epIndex(list, last.vid) : -1;
      if (idx >= 0) {
        // Jump straight into a bounded batch even for a 600-lesson series.
        renderDetail(id, 'ep:p:' + last.vid, Math.floor(idx / BATCH) * BATCH);
        return;
      }
    }
    renderDetail(id);
  }
  function backFromDetail() {
    if (!H.gridReturn && !H.direct) { backToHub(); return; }
    var from = H.gridReturn || ('card:' + H.listId);
    if (H.gridFilters) {
      H.catFilter = H.gridFilters.category; H.status = H.gridFilters.status;
      H.query = H.gridFilters.query; H.tokens = tokensOf(H.query);
    }
    H.gridReturn = ''; H.gridFilters = null;
    renderGrid(from);
  }
  function backToHub() {
    var from = H.hubReturn || ('sc:' + H.sid);
    H.gridReturn = ''; H.gridFilters = null; H.hubReturn = ''; H.retry = null;
    renderHub(from);
  }

  /* ─────────────────────────────────────────────── in-app scholar audio/video player (non-TV) */
  var YT_API_STATE = { loaded: false, loading: false, queue: [], timer: null };
  var SP = {
    active: false, minimized: false, audioOnly: false,
    sid: '', vid: '', listId: '', idx: -1,
    title: '', scholarName: '', listTitle: '', portrait: '',
    playing: false, loading: false, error: '',
    positionSec: 0, durationSec: 0,
    sessionId: '', playToken: 0, endedToken: -1,
    yt: null, ytReady: false, pendingVid: '', pendingStart: 0,
    el: null, tickTimer: null, playIntent: false, startedToken: -1,
    lastProxySig: '', lastMetaSig: '', lastPosAt: 0
  };
  var SP_SEQ = 0;

  function canUseInAppPlayer() {
    if (isTv() || isOfflineOrWallpaper() || isExtensionOrNewTab() || window.__TAURI__ || window.__TAURI_INTERNALS__) return false;
    var b = window.TvBridge;
    if (b && typeof b.getPlatformCapabilities === 'function') {
      try {
        var caps = b.getPlatformCapabilities();
        if (caps && (caps.isRootedLg || caps.isNonRootedLg || caps.isAndroidTv || caps.isWallpaper || caps.isExtension)) return false;
      } catch (_) {}
    }
    return true;
  }
  function isAutoContinueOn() {
    if (window.AudioEngine && typeof window.AudioEngine.getAutoContinue === 'function') {
      return !!window.AudioEngine.getAutoContinue();
    }
    return true;
  }
  function spList() {
    return SP.sid ? findList(SP.sid, SP.listId, SP.vid) : null;
  }
  function spCanSkip() {
    var l = spList();
    return !!(l && l.e && l.e.length > 1);
  }
  function spResolveUrl(rel) {
    if (!rel) return '';
    if (/^https?:\/\//i.test(rel)) return rel;
    try {
      var proto = window.location && window.location.protocol;
      if (proto === 'http:' || proto === 'https:') return new URL(rel, window.location.href).href;
    } catch (_) {}
    return '';
  }
  function spSetMsHandler(ms, action, fn) {
    try { ms.setActionHandler(action, fn); } catch (_) {}
  }
  function spClearMediaSession() {
    SP.lastMetaSig = '';
    var ms = typeof navigator !== 'undefined' && navigator.mediaSession ? navigator.mediaSession : null;
    if (!ms) return;
    try { ms.playbackState = 'none'; } catch (_) {}
    spSetMsHandler(ms, 'play', null);
    spSetMsHandler(ms, 'pause', null);
    spSetMsHandler(ms, 'previoustrack', null);
    spSetMsHandler(ms, 'nexttrack', null);
    spSetMsHandler(ms, 'stop', null);
    spSetMsHandler(ms, 'seekto', null);
  }
  function spSyncMediaSession() {
    var ms = typeof navigator !== 'undefined' && navigator.mediaSession ? navigator.mediaSession : null;
    if (!ms) return;
    if (!SP.active) { spClearMediaSession(); return; }
    var thumbUrl = SYNC_VID.test(SP.vid) ? ('https://i.ytimg.com/vi/' + SP.vid + '/hqdefault.jpg') : '';
    var portraitUrl = spResolveUrl(SP.portrait);
    var album = SP.listTitle || 'Islamic TV OS';
    var metaSig = [SP.vid, SP.title, SP.scholarName, album, thumbUrl, portraitUrl].join('|');
    if (metaSig !== SP.lastMetaSig && typeof window.MediaMetadata === 'function') {
      SP.lastMetaSig = metaSig;
      try {
        var art = [];
        if (thumbUrl) art.push({ src: thumbUrl, sizes: '480x360', type: 'image/jpeg' });
        if (portraitUrl) art.push({ src: portraitUrl, sizes: '160x160', type: 'image/webp' });
        var meta = { title: SP.title || SP.scholarName || 'Islamic TV OS', artist: SP.scholarName || 'Islamic TV OS', album: album };
        if (art.length) meta.artwork = art;
        ms.metadata = new window.MediaMetadata(meta);
      } catch (_) {}
    }
    try { ms.playbackState = SP.playing ? 'playing' : 'paused'; } catch (_) {}
    var skippable = spCanSkip();
    spSetMsHandler(ms, 'play', function () {
      if (SP.active && !SP.playing) spResume();
    });
    spSetMsHandler(ms, 'pause', function () {
      if (SP.active && (SP.playing || SP.loading)) spPause();
    });
    spSetMsHandler(ms, 'stop', function () { stopScholarPlayer(); });
    spSetMsHandler(ms, 'previoustrack', skippable ? function () { stepScholarEpisode(-1); } : null);
    spSetMsHandler(ms, 'nexttrack', skippable ? function () { stepScholarEpisode(1); } : null);
    spSetMsHandler(ms, 'seekto', function (details) {
      if (!SP.active || !SP.yt || !details || !isFinite(details.seekTime)) return;
      try {
        SP.yt.seekTo(Math.max(0, details.seekTime), true);
        SP.positionSec = Math.max(0, details.seekTime);
        spPushPositionState(true);
      } catch (_) {}
    });
  }
  function spPushPositionState(force) {
    if (!SP.active || SP.durationSec <= 0) return;
    var ms = typeof navigator !== 'undefined' && navigator.mediaSession ? navigator.mediaSession : null;
    if (!ms || typeof ms.setPositionState !== 'function') return;
    var t = now();
    if (!force && t - SP.lastPosAt < 2000) return;
    SP.lastPosAt = t;
    try {
      ms.setPositionState({
        duration: SP.durationSec,
        playbackRate: 1,
        position: Math.max(0, Math.min(SP.durationSec, SP.positionSec))
      });
    } catch (_) {}
  }
  function spSyncAndroidProxy(force) {
    var phone = window.IslamicAndroid;
    if (!phone || typeof phone.nativeMediaUpdateExternal !== 'function') return;
    if (!SP.active) {
      if (SP.sessionId && typeof phone.nativeMediaStopExternal === 'function') {
        try { phone.nativeMediaStopExternal(SP.sessionId); } catch (_) {}
      } else if (typeof phone.setBackgroundAudioActive === 'function') {
        try { phone.setBackgroundAudioActive(false); } catch (_) {}
      }
      SP.lastProxySig = '';
      return;
    }
    var payload = {
      active: true,
      kind: 'scholar',
      sessionId: SP.sessionId,
      title: SP.title || SP.scholarName || 'Islamic TV OS',
      subtitle: SP.scholarName || 'Islamic TV OS',
      playing: !!SP.playing,
      buffering: !!SP.loading,
      canSkip: spCanSkip(),
      positionMs: Math.round(Math.max(0, SP.positionSec) * 1000),
      durationMs: Math.round(Math.max(0, SP.durationSec) * 1000)
    };
    var sig = [payload.sessionId, payload.title, payload.subtitle, payload.playing, payload.buffering, payload.canSkip, Math.floor(SP.durationSec)].join('|');
    if (!force && sig === SP.lastProxySig) return;
    SP.lastProxySig = sig;
    try { phone.nativeMediaUpdateExternal(JSON.stringify(payload)); } catch (_) {}
  }
  function spSyncExternalState(skipAudioEngine) {
    if (!skipAudioEngine && window.AudioEngine && typeof window.AudioEngine.setExternalState === 'function') {
      if (SP.active) {
        window.AudioEngine.setExternalState({
          active: true,
          mode: 'scholar',
          originRoom: 'scholars',
          playing: !!SP.playing,
          loading: !!SP.loading,
          title: SP.title || SP.scholarName || '',
          subtitle: SP.scholarName || '',
          error: SP.error || null
        });
      } else if (window.AudioEngine.getState && window.AudioEngine.getState().mode === 'scholar') {
        window.AudioEngine.setExternalState({
          active: false,
          mode: null,
          originRoom: '',
          playing: false,
          loading: false,
          title: '',
          subtitle: '',
          error: null
        });
      }
    }
    spSyncMediaSession();
    spSyncAndroidProxy(false);
    spRenderUi();
  }
  function spStartTick() {
    if (SP.tickTimer) return;
    SP.tickTimer = setInterval(function () {
      if (!SP.active || !SP.yt || !SP.ytReady) return;
      try {
        var cur = Number(SP.yt.getCurrentTime && SP.yt.getCurrentTime());
        var dur = Number(SP.yt.getDuration && SP.yt.getDuration());
        var durChanged = false;
        if (isFinite(cur) && cur >= 0) SP.positionSec = cur;
        if (isFinite(dur) && dur > 0) {
          if (Math.abs(dur - SP.durationSec) >= 2) durChanged = true;
          SP.durationSec = dur;
        }
        if (SP.playing) spPushPositionState(false);
        if (durChanged) spSyncAndroidProxy(true);
      } catch (_) {}
    }, 2000);
  }
  function spStopTick() {
    if (SP.tickTimer) { clearInterval(SP.tickTimer); SP.tickTimer = null; }
  }
  function ensureYtApi(cb) {
    if (window.YT && typeof window.YT.Player === 'function') {
      YT_API_STATE.loaded = true;
      cb(true);
      return;
    }
    YT_API_STATE.queue.push(cb);
    if (YT_API_STATE.loading) return;
    YT_API_STATE.loaded = false;
    YT_API_STATE.loading = true;
    var prevReady = window.onYouTubeIframeAPIReady;
    var done = false;
    var finish = function (ok) {
      if (done) return;
      done = true;
      window.onYouTubeIframeAPIReady = prevReady;
      if (YT_API_STATE.timer) { clearTimeout(YT_API_STATE.timer); YT_API_STATE.timer = null; }
      YT_API_STATE.loading = false;
      YT_API_STATE.loaded = !!ok;
      var list = YT_API_STATE.queue.slice();
      YT_API_STATE.queue = [];
      for (var i = 0; i < list.length; i++) {
        try { list[i](ok); } catch (_) {}
      }
    };
    window.onYouTubeIframeAPIReady = function () {
      if (typeof prevReady === 'function') { try { prevReady(); } catch (_) {} }
      finish(true);
    };
    YT_API_STATE.timer = setTimeout(function () { finish(false); }, 12000);
    try {
      var s = document.createElement('script');
      s.src = 'https://www.youtube.com/iframe_api';
      s.async = true;
      s.onerror = function () { finish(false); };
      (document.head || document.documentElement).appendChild(s);
    } catch (_) {
      finish(false);
    }
  }
  function ensurePlayerDom() {
    if (SP.el && document.body.contains(SP.el)) return SP.el;
    var el = document.createElement('div');
    el.id = 'sl-player';
    el.className = 'sl-player';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', T('nav.scholars', null, 'المشايخ'));
    el.hidden = true;
    el.innerHTML =
      '<div class="slp-sheet">' +
        '<div class="slp-head">' +
          '<div class="slp-meta">' +
            '<span class="slp-kicker" id="slp-kicker"></span>' +
            '<b class="slp-title" id="slp-title"></b>' +
            '<small class="slp-sub" id="slp-sub"></small>' +
          '</div>' +
          '<div class="slp-head-acts">' +
            '<button type="button" class="slp-ibtn" id="slp-mode" aria-pressed="false"></button>' +
            '<button type="button" class="slp-ibtn" id="slp-min" aria-label="Minimize"></button>' +
            '<button type="button" class="slp-ibtn is-close" id="slp-close" aria-label="Stop"></button>' +
          '</div>' +
        '</div>' +
        '<div class="slp-stage" id="slp-stage">' +
          '<div class="slp-audio-cover" id="slp-audio-cover">' +
            '<span class="slp-eq" id="slp-eq"><i></i><i></i><i></i><i></i></span>' +
            '<span class="slp-cover-note" id="slp-cover-note"></span>' +
          '</div>' +
          '<div class="slp-frame-wrap" id="slp-frame-wrap"><div id="slp-yt-host"></div></div>' +
        '</div>' +
        '<p class="slp-err" id="slp-err" hidden></p>' +
        '<div class="slp-controls">' +
          '<button type="button" class="slp-cbtn" id="slp-prev"></button>' +
          '<button type="button" class="slp-cbtn is-main" id="slp-play"></button>' +
          '<button type="button" class="slp-cbtn" id="slp-next"></button>' +
          '<button type="button" class="slp-pill" id="slp-auto" aria-pressed="true"></button>' +
          '<button type="button" class="slp-pill" id="slp-ext"></button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(el);
    SP.el = el;
    document.getElementById('slp-play').addEventListener('click', function () { toggleScholarPlay(); });
    document.getElementById('slp-prev').addEventListener('click', function () { stepScholarEpisode(-1); });
    document.getElementById('slp-next').addEventListener('click', function () { stepScholarEpisode(1); });
    document.getElementById('slp-min').addEventListener('click', function () { minimizeScholarPlayer(true); });
    document.getElementById('slp-close').addEventListener('click', function () { stopScholarPlayer(); });
    document.getElementById('slp-mode').addEventListener('click', function () {
      SP.audioOnly = !SP.audioOnly;
      spRenderUi();
    });
    document.getElementById('slp-auto').addEventListener('click', function () {
      var next = !isAutoContinueOn();
      if (window.AudioEngine && typeof window.AudioEngine.setAutoContinue === 'function') {
        window.AudioEngine.setAutoContinue(next);
      }
      spRenderUi();
    });
    document.getElementById('slp-ext').addEventListener('click', function () {
      var vid = SP.vid;
      var a = v54();
      stopScholarPlayer();
      if (vid && a && typeof a.openVideo === 'function') a.openVideo(vid);
    });
    return el;
  }
  function spRenderUi() {
    if (!SP.el) return;
    SP.el.hidden = !SP.active;
    if (!SP.active) return;
    SP.el.classList.toggle('is-mini', !!SP.minimized);
    SP.el.classList.toggle('is-audio-only', !!SP.audioOnly);
    SP.el.classList.toggle('is-playing', !!SP.playing && !SP.loading);
    var ar = lang() === 'ar';
    var l = spList();
    var posLabel = l && l.e && l.e.length > 1 && SP.idx >= 0
      ? (ar ? ('الحلقة ' + N(SP.idx + 1) + ' من ' + N(l.e.length)) : ('Episode ' + N(SP.idx + 1) + ' of ' + N(l.e.length)))
      : (ar ? 'درس علمي' : 'Scholar lesson');
    var kicker = document.getElementById('slp-kicker');
    if (kicker) kicker.textContent = SP.loading ? (ar ? 'جارٍ التشغيل…' : 'Loading…') : posLabel;
    var titleEl = document.getElementById('slp-title');
    if (titleEl) titleEl.textContent = SP.title || SP.scholarName || '';
    var subEl = document.getElementById('slp-sub');
    if (subEl) subEl.textContent = [SP.scholarName, SP.listTitle].filter(Boolean).join(' · ');
    var noteEl = document.getElementById('slp-cover-note');
    if (noteEl) noteEl.textContent = ar ? 'قد يتوقف الصوت عند قفل الشاشة حسب المتصفح' : 'Playback may pause when you lock the screen, depending on your browser.';
    var modeBtn = document.getElementById('slp-mode');
    if (modeBtn) {
      modeBtn.setAttribute('aria-pressed', SP.audioOnly ? 'true' : 'false');
      modeBtn.textContent = SP.audioOnly ? (ar ? 'فيديو' : 'Video') : (ar ? 'صوت فقط' : 'Audio');
    }
    var minBtn = document.getElementById('slp-min');
    if (minBtn) minBtn.textContent = ar ? 'تصغير' : 'Hide';
    var closeBtn = document.getElementById('slp-close');
    if (closeBtn) closeBtn.textContent = '✕';
    var prevBtn = document.getElementById('slp-prev');
    var nextBtn = document.getElementById('slp-next');
    var playBtn = document.getElementById('slp-play');
    var canSkip = spCanSkip();
    if (prevBtn) { prevBtn.disabled = !canSkip; prevBtn.textContent = ar ? 'السابق' : 'Prev'; }
    if (nextBtn) { nextBtn.disabled = !canSkip; nextBtn.textContent = ar ? 'التالي' : 'Next'; }
    if (playBtn) playBtn.textContent = SP.playIntent && !SP.error ? (ar ? 'إيقاف مؤقت' : 'Pause') : (ar ? 'تشغيل' : 'Play');
    var autoBtn = document.getElementById('slp-auto');
    if (autoBtn) {
      var ac = isAutoContinueOn();
      autoBtn.classList.toggle('is-on', ac);
      autoBtn.setAttribute('aria-pressed', ac ? 'true' : 'false');
      autoBtn.textContent = ar ? (ac ? 'تلقائي: مفعّل' : 'تلقائي: متوقف') : (ac ? 'Auto-next: On' : 'Auto-next: Off');
    }
    var extBtn = document.getElementById('slp-ext');
    if (extBtn) extBtn.textContent = 'YouTube ↗';
    var errEl = document.getElementById('slp-err');
    if (errEl) {
      errEl.hidden = !SP.error;
      errEl.textContent = SP.error || '';
    }
  }
  function spConfigureIframe() {
    try {
      var iframe = SP.yt && typeof SP.yt.getIframe === 'function' ? SP.yt.getIframe() : null;
      if (iframe) {
        iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
        iframe.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
      }
    } catch (_) {}
  }
  function handleScholarEnded(token, videoId) {
    if (!SP.active || SP.vid !== videoId || !SP.playIntent || token !== SP.startedToken || token !== SP.playToken || token === SP.endedToken) return;
    SP.endedToken = token;
    SP.playIntent = false;
    var sid = SP.sid, vid = SP.vid;
    var l = spList();
    if (sid && VALID_VID.test(vid)) {
      setWatched(sid, vid, true);
      saveProgress();
      refreshAll();
    }
    if (isAutoContinueOn() && l && l.e && SP.idx >= 0 && SP.idx + 1 < l.e.length) {
      var nextEp = l.e[SP.idx + 1];
      if (nextEp && SYNC_VID.test(nextEp.id)) {
        loadEpisodeInPlayer(sid, nextEp.id, l.id, 0);
        return;
      }
    }
    SP.playing = false;
    SP.loading = false;
    spStopTick();
    if (l && l.e && SP.idx >= 0 && SP.idx + 1 >= l.e.length) {
      toast(T('heweny.tstAllDone', null, 'أكملت هذه السلسلة، بارك الله فيك'));
    }
    spSyncExternalState(false);
  }
  // The iframe's own Play bypasses our button. Keep it unmounted until
  // Android returns the pending Play, including a change of episode.
  function waitForPhoneAdhan() {
    var ae = window.AudioEngine;
    if (!ae || !ae.nativeAdhanPlaying || !ae.nativeAdhanPlaying()) return false;
    if (SP.yt) {
      try { SP.yt.destroy(); } catch (_) {}
      SP.yt = null;
      SP.ytReady = false;
    }
    return true;
  }
  function mountYtPlayer(vid, startSec, token) {
    ensurePlayerDom();
    if (waitForPhoneAdhan()) { spRenderUi(); return; }
    // A fresh iframe binds every callback to one episode, including late ENDED events.
    function current(ev) {
      if (!SP.active || token !== SP.playToken || vid !== SP.vid || !ev || ev.target !== SP.yt) return false;
      try {
        var data = ev.target.getVideoData && ev.target.getVideoData();
        return !data || !data.video_id || data.video_id === vid;
      } catch (_) { return false; }
    }
    SP.pendingVid = vid;
    SP.pendingStart = startSec || 0;
    ensureYtApi(function (ok) {
      if (!SP.active || token !== SP.playToken || waitForPhoneAdhan()) return;
      if (!ok || !window.YT || typeof window.YT.Player !== 'function') {
        SP.loading = false;
        SP.playing = false;
        SP.error = lang() === 'ar'
          ? 'تعذر تحميل مشغّل يوتيوب. تأكد من الاتصال بالإنترنت أو افتح الدرس في يوتيوب.'
          : 'Could not load YouTube player. Check internet connection or open in YouTube.';
        spSyncExternalState(false);
        return;
      }
      if (SP.yt) {
        try { SP.yt.destroy(); } catch (_) {}
        SP.yt = null;
        SP.ytReady = false;
      }
      var wrap = document.getElementById('slp-frame-wrap');
      if (wrap) wrap.innerHTML = '<div id="slp-yt-host"></div>';
      var vars = { autoplay: 0, playsinline: 1, rel: 0, modestbranding: 1, enablejsapi: 1, iv_load_policy: 3 };
      if (SP.pendingStart > 0) vars.start = Math.floor(SP.pendingStart);
      try {
        if (window.location && /^https?:$/i.test(window.location.protocol) && window.location.origin) {
          vars.origin = window.location.origin;
        }
      } catch (_) {}
      try {
        SP.yt = new window.YT.Player('slp-yt-host', {
          width: '100%',
          height: '100%',
          videoId: SP.pendingVid,
          playerVars: vars,
          events: {
            onReady: function (ev) {
              if (!current(ev) || waitForPhoneAdhan()) return;
              SP.ytReady = true;
              spConfigureIframe();
              try { if (SP.playIntent) ev.target.playVideo(); else ev.target.pauseVideo(); } catch (_) {}
            },
            onStateChange: function (ev) {
              if (!current(ev) || token === SP.endedToken) return;
              var st = ev.data;
              if (st === 1) {
                if (!SP.playIntent) { spPause(); return; }
                if (SP.startedToken !== token) {
                  SP.startedToken = token;
                  if (SP.listId) confirmEpisodeStarted(SP.sid, SP.listId, vid);
                  else recordLast(SP.sid, vid, '');
                }
                SP.playing = true;
                SP.loading = false;
                SP.error = '';
                try {
                  var d = Number(SP.yt.getDuration && SP.yt.getDuration());
                  if (isFinite(d) && d > 0) SP.durationSec = d;
                  var c = Number(SP.yt.getCurrentTime && SP.yt.getCurrentTime());
                  if (isFinite(c) && c >= 0) SP.positionSec = c;
                } catch (_) {}
                spStartTick();
                spSyncExternalState(false);
                spPushPositionState(true);
              } else if (st === 2) {
                SP.playIntent = false;
                SP.playing = false;
                SP.loading = false;
                spSyncExternalState(false);
              } else if (SP.playIntent && (st === 3 || st === -1)) {
                SP.playing = false;
                SP.loading = true;
                spSyncExternalState(false);
              } else if (st === 0) {
                handleScholarEnded(token, vid);
              }
            },
            onError: function (ev) {
              if (!current(ev)) return;
              SP.playIntent = false;
              var code = ev && ev.data;
              SP.playing = false;
              SP.loading = false;
              spStopTick();
              SP.error = (code === 101 || code === 150 || code === 153)
                ? (lang() === 'ar' ? 'صاحب القناة منع التشغيل المضمّن — اضغط YouTube ↗ للفتح' : 'Embedding disabled for this video — tap YouTube ↗ to watch')
                : (lang() === 'ar' ? 'تعذر تشغيل الدرس — تحقق من الإنترنت أو اضغط YouTube ↗' : 'Could not play lesson — check connection or tap YouTube ↗');
              spSyncExternalState(false);
            }
          }
        });
      } catch (_) {
        SP.loading = false;
        SP.error = lang() === 'ar' ? 'تعذر تشغيل المشغّل المضمّن' : 'Could not start embedded player';
        spSyncExternalState(false);
      }
    });
  }
  function loadEpisodeInPlayer(sid, vid, listId, startSec) {
    var sc = H.byId[sid];
    var l = findList(sid, listId, vid);
    var idx = l ? epIndex(l, vid) : -1;
    var ep = l && idx >= 0 ? l.e[idx] : null;
    if (window.AudioEngine && typeof window.AudioEngine.stopAllPlayback === 'function') {
      try { window.AudioEngine.stopAllPlayback({ replacing: true, keepScholar: true }); } catch (_) {}
    }
    if (window.AudioEngine && typeof window.AudioEngine.claimPlayback === 'function') {
      try { window.AudioEngine.claimPlayback(); } catch (_) {}
    }
    spStopTick();
    SP.playIntent = true;
    SP.active = true;
    SP.sid = sid;
    SP.vid = vid;
    SP.listId = l ? l.id : (listId || '');
    SP.idx = idx;
    SP.title = ep ? String(ep.t || '') : (l ? l.t : (sc ? scName(sc) : ''));
    SP.scholarName = sc ? scName(sc) : '';
    SP.listTitle = l ? l.t : '';
    SP.portrait = sc && sc.portrait ? sc.portrait : '';
    SP.playing = false;
    SP.loading = true;
    SP.error = '';
    SP.positionSec = Math.max(0, Number(startSec) || 0);
    SP.durationSec = 0;
    SP.playToken += 1;
    SP.endedToken = -1;
    if (!SP.sessionId) SP.sessionId = 'sp:' + now() + ':' + (++SP_SEQ);
    SP.lastProxySig = '';
    spSyncExternalState(false);
    mountYtPlayer(vid, SP.positionSec, SP.playToken);
  }
  function startScholarPlayer(sid, vid, listId, startSec) {
    SP.minimized = false;
    var request = ++SP_SEQ;
    var go = function () { if (request === SP_SEQ) loadEpisodeInPlayer(sid, vid, listId, startSec || 0); };
    var st = catState(sid);
    if (st && st.data) go();
    else ensureCatalog(sid).then(go, go);
  }
  function spPause() {
    SP_SEQ++;
    if (!SP.active) return;
    SP.playIntent = false;
    SP.playing = false;
    SP.loading = false;
    try { if (!waitForPhoneAdhan() && SP.yt && SP.ytReady && typeof SP.yt.pauseVideo === 'function') SP.yt.pauseVideo(); } catch (_) {}
    spSyncExternalState(false);
  }
  function spResume() {
    if (!SP.active || (SP.playIntent && !SP.error)) return;
    if (window.AudioEngine && window.AudioEngine.claimPlayback) window.AudioEngine.claimPlayback();
    SP.playIntent = true;
    if (SP.endedToken === SP.playToken || SP.error) {
      loadEpisodeInPlayer(SP.sid, SP.vid, SP.listId, SP.error ? SP.positionSec : 0);
      return;
    }
    SP.loading = true;
    SP.error = '';
    if (waitForPhoneAdhan()) { spSyncExternalState(false); return; }
    try {
      if (SP.yt && SP.ytReady && typeof SP.yt.playVideo === 'function') SP.yt.playVideo();
      else if (!SP.yt) mountYtPlayer(SP.vid, SP.positionSec, ++SP.playToken);
    } catch (_) {}
    spSyncExternalState(false);
  }
  function toggleScholarPlay() {
    if (!SP.active) return false;
    if (SP.playing || SP.loading) spPause();
    else spResume();
    return true;
  }
  function stepScholarEpisode(delta) {
    if (!SP.active) return false;
    var l = spList();
    if (!l || !l.e || !l.e.length) return false;
    var cur = SP.idx >= 0 ? SP.idx : epIndex(l, SP.vid);
    var nextIdx = cur + (Number(delta) >= 0 ? 1 : -1);
    if (nextIdx < 0) {
      try {
        if (SP.yt && SP.ytReady && typeof SP.yt.seekTo === 'function') {
          SP.yt.seekTo(0, true);
          SP.positionSec = 0;
          spPushPositionState(true);
        }
      } catch (_) {}
      return true;
    }
    if (nextIdx >= l.e.length) {
      toast(T('heweny.tstAllDone', null, lang() === 'ar' ? 'نهاية السلسلة' : 'End of series'));
      return false;
    }
    var target = l.e[nextIdx];
    if (!target || !SYNC_VID.test(target.id)) return false;
    loadEpisodeInPlayer(SP.sid, target.id, l.id, 0);
    return true;
  }
  function minimizeScholarPlayer(mini) {
    if (!SP.active) return;
    SP.minimized = !!mini;
    spRenderUi();
  }
  function openScholarPlayer() {
    if (!SP.active) return false;
    SP.minimized = false;
    spRenderUi();
    return true;
  }
  function stopScholarPlayer(opts) {
    SP_SEQ++;
    opts = opts || {};
    var wasActive = SP.active;
    var prevSession = SP.sessionId;
    spStopTick();
    SP.playIntent = false;
    SP.active = false;
    SP.minimized = false;
    SP.playing = false;
    SP.loading = false;
    SP.error = '';
    SP.playToken += 1;
    SP.sessionId = '';
    SP.lastProxySig = '';
    if (SP.yt) {
      try { if (typeof SP.yt.stopVideo === 'function') SP.yt.stopVideo(); } catch (_) {}
      try { if (typeof SP.yt.destroy === 'function') SP.yt.destroy(); } catch (_) {}
      SP.yt = null;
      SP.ytReady = false;
    }
    var wrap = document.getElementById('slp-frame-wrap');
    if (wrap) wrap.innerHTML = '<div id="slp-yt-host"></div>';
    if (SP.el) SP.el.hidden = true;
    if (wasActive || prevSession) {
      var phone = window.IslamicAndroid;
      if (phone && typeof phone.nativeMediaStopExternal === 'function') {
        try { phone.nativeMediaStopExternal(prevSession || ''); } catch (_) {}
      } else if (phone && typeof phone.setBackgroundAudioActive === 'function') {
        try { phone.setBackgroundAudioActive(false); } catch (_) {}
      }
    }
    spClearMediaSession();
    if (wasActive && !opts.keepAudioState) {
      spSyncExternalState(false);
    }
    return wasActive;
  }
  function handleScholarNativeMediaEvent(ev) {
    if (!ev || ev.source !== 'proxy' || !SP.active) return false;
    if (ev.sessionId && SP.sessionId && String(ev.sessionId) !== String(SP.sessionId)) return false;
    if (ev.type === 'remote-play') { spResume(); return true; }
    if (ev.type === 'remote-pause') { spPause(); return true; }
    if (ev.type === 'remote-stop') { stopScholarPlayer(); return true; }
    if (ev.type === 'next') { stepScholarEpisode(1); return true; }
    if (ev.type === 'prev' || ev.type === 'previous') { stepScholarEpisode(-1); return true; }
    if (ev.type === 'remote-seek' && isFinite(ev.positionMs)) {
      try {
        if (SP.yt && SP.ytReady && typeof SP.yt.seekTo === 'function') {
          var sec = Math.max(0, Number(ev.positionMs) / 1000);
          SP.yt.seekTo(sec, true);
          SP.positionSec = sec;
          spPushPositionState(true);
        }
      } catch (_) {}
      return true;
    }
    return false;
  }
  function getScholarPlaybackSnapshot() {
    if (!SP.active || !SP.sid || !SP.vid) return null;
    try {
      if (SP.yt && SP.ytReady && SP.yt.getCurrentTime) {
        var position = Number(SP.yt.getCurrentTime());
        if (isFinite(position) && position >= 0) SP.positionSec = position;
      }
    } catch (_) {}
    return { sid: SP.sid, vid: SP.vid, listId: SP.listId, positionSec: SP.positionSec, audioOnly: SP.audioOnly, minimized: SP.minimized };
  }
  function resumeScholarFromSnapshot(snap) {
    if (!canUseInAppPlayer() || !snap || !snap.sid || !SYNC_VID.test(snap.vid || '')) return false;
    SP.audioOnly = !!snap.audioOnly;
    SP.minimized = !!snap.minimized;
    loadEpisodeInPlayer(snap.sid, snap.vid, snap.listId || '', snap.positionSec || 0);
    return true;
  }

  /* ─────────────────────────────────────────────── actions */
  function recordLast(sid, vid, listId) {
    var l = findList(sid, listId, vid);
    var ep = l ? l.e[epIndex(l, vid)] : null;
    var history = H.progress.scholars[sid] || {};
    var prev = (history.bySeries || {})[listId] || history.last;
    var entry = {
      scholarId: sid, listId: l ? l.id : (listId || (prev && prev.vid === vid ? prev.listId : '')), vid: vid,
      t: ep ? String(ep.t || '') : (prev && prev.vid === vid ? prev.t : ''),
      listTitle: l ? l.t : (prev && prev.vid === vid ? prev.listTitle : ''),
      idx: l ? epIndex(l, vid) : -1, at: Math.max(now(), ((H.progress.lastGlobal || {}).at || 0) + 1)
    };
    entry.updatedAt = entry.at;
    addSeries(ps(sid), entry);
    ps(sid).last = entry;
    H.progress.lastGlobal = entry;
    saveProgress();
  }
  function play(sid, vid, listId) {
    if (!H.byId[sid] || !VALID_VID.test(vid || '')) return;
    var a = v54();
    if (canUseInAppPlayer() && SYNC_VID.test(vid)) {
      var launch = function () { startScholarPlayer(sid, vid, listId || '', 0); };
      if (a && typeof a.guardSafeMode === 'function') {
        a.guardSafeMode(launch, T('tstOpeningLesson', null, 'فتح الدرس'));
      } else {
        launch();
      }
      return;
    }
    if (!a || typeof a.openVideo !== 'function') return;
    Promise.resolve(a.openVideo(vid)).then(function (result) {
      if (result === true || (result && result.ok === true)) confirmEpisodeStarted(sid, listId, vid);
    }).catch(function () {});
  }
  function updateLastTag(row, vid) {
    var isLast = row.getAttribute('data-vid') === vid;
    if (row.classList.contains('is-last') === isLast) return;
    row.classList.toggle('is-last', isLast);
    var txt = row.querySelector('.hlib-ep-text'), tag = row.querySelector('.hlib-ep-tag');
    if (isLast && !tag && txt) txt.insertAdjacentHTML('beforeend', '<small class="hlib-ep-tag">' + esc(T('heweny.lastOpened', null, 'آخر ما فتحته')) + '</small>');
    if (!isLast && tag) tag.parentNode.removeChild(tag);
  }
  function confirmEpisodeStarted(sid, listId, vid) {
    if (!VALID_SID.test(sid) || !VALID_VID.test(vid || '') || !/^[\w-]{1,128}$/.test(listId || '')) return false;
    recordLast(sid, vid, String(listId));
    setTimeout(function () {
      if (!activeHere()) return;
      if (H.view === 'detail' && H.sid === sid && H.listId === listId) {
        $$('.hlib-ep', root()).forEach(function (row) {
          updateLastTag(row, vid);
        });
      } else refreshAll();
    }, 60);
    return true;
  }
  function resume(sid, listId) {
    var p = H.progress.scholars[sid] || {};
    var last = listId ? (p.bySeries || {})[listId] : p.last;
    if (last) play(sid, last.vid, last.listId);
  }
  function toggle(sid, vid) {
    var on = !isWatched(sid, vid);
    setWatched(sid, vid, on);
    saveProgress();
    var l = H.view === 'detail' ? catState(sid).byId[H.listId] : findList(sid, ((H.progress.scholars[sid] || {}).last || {}).listId, vid);
    if (on && l) {
      var st = seriesStats(sid, l);
      toast(st.watched === st.total ? T('heweny.tstAllDone', null, 'أكملت هذه السلسلة، بارك الله فيك') : T('heweny.tstMarked', null, 'تمت المشاهدة ✓'));
    } else if (!on) toast(T('heweny.tstUnmarked', null, 'أُلغي التحديد'));
    refreshAll();
  }
  function getRadioStations() {
    return visibleScholars().filter(function (sc) { return !!sc.radio; }).map(function (sc) {
      var r = sc.radio;
      var name = pick(r.name) || (lang() === 'ar' ? r.ar : (r.en || r.ar)) || scName(sc);
      var urls = [r.url].concat(Array.isArray(r.urls) ? r.urls : []).filter(function (u, i, arr) {
        return u && arr.indexOf(u) === i;
      });
      return { id: r.id || (sc.id + '-radio'), name: name, subtitle: T('sl.radio', null, 'البث المباشر'),
        url: r.url, urls: urls, originRoom: 'scholars' };
    });
  }
  function playRadio(sc) {
    var a = v54(), r = sc && sc.radio;
    if (!a || !r) return;
    if (radioIsOn(sc) && typeof a.stopAudio === 'function') {
      a.stopAudio();
      setTimeout(function () { if (activeHere() && H.view === 'grid' && H.sid === sc.id) refreshHero(); }, 120);
      return;
    }
    var queue = getRadioStations();
    var station = queue.find(function (item) { return item.id === (r.id || sc.id + '-radio'); });
    if (station) a.playRadio(station, { originRoom: 'scholars', queue: queue });
    setTimeout(function () { if (activeHere() && H.view === 'grid' && H.sid === sc.id) refreshHero(); }, 350);
  }
  window.addEventListener('itv:audio-state', function () {
    if (activeHere() && H.view === 'grid' && H.sid && H.byId[H.sid] && H.byId[H.sid].radio) refreshHero();
  });

  function registerActions() {
    var a = v53();
    if (!a || typeof a.registerActions !== 'function') return false;
    a.registerActions({
      slSub: function (sub) { setSubView(sub); },
      slOpen: function (sid) { if (H.byId[sid]) { H.direct = false; openScholar(sid); } },
      slBack: function () { if (H.view === 'detail') backFromDetail(); else backToHub(); },
      slRetry: function (sid) { if (H.byId[sid || H.sid]) openScholar(sid || H.sid, H.retry); },
      slCustomize: function () { openCustomize(); },
      slRestore: function () { H.prefs.hidden = []; prefsChanged(''); toast(T('sl.tstRestored', null, 'عاد كل المشايخ إلى الظهور')); },
      slLang: function (l) {
        // A tap can beat the input debounce. Keep the text when rebuilding the toolbar.
        var field = document.getElementById('sl-q');
        if (field) { H.hubQuery = field.value; H.hubTokens = tokensOf(field.value); }
        H.prefs.langFilter = l === 'ar' || l === 'en' ? l : 'all';
        savePrefs(false);
        limits.series = limits.lessons = 20;
        if (H.view === 'hub') renderHub('lang:' + H.prefs.langFilter);
      },
      slFocusInput: function (_, el) {
        var input = el && el.querySelector('input');
        if (input) { try { input.focus(); } catch (_) {} }
      },
      slHubClear: function () {
        var field = document.getElementById('sl-q');
        if (field) field.value = '';
        setHubQuery('');
        restoreFocus('hubsearch', true);
      },
      slSearchAll: function () { searchAll(); },
      slEarlier: function () { extendEpisodes(true); },
      slMore: function (group) {
        if (!Object.prototype.hasOwnProperty.call(limits, group)) return;
        if (group === 'detail') { extendEpisodes(false); return; }
        var first = limits[group];
        limits[group] += BATCH;
        if (group === 'grid') applyFilters(first);
        else if (group === 'rail') renderHub('more:rail');
        else renderResults();
        var selector = { grid: '.hlib-card', rail: '.sl-rail-card',
          series: '#sl-results [data-action="slOpenSeries"]', lessons: '#sl-results [data-action="slPlay"]' }[group];
        var added = $$(selector, root())[first];
        if (added) focusResult(added);
      },
      slOpenSeries: function (arg, el) {
        var parts = String(arg || '').split('|');
        if (H.byId[parts[0]]) { H.direct = visibleScholars().length === 1; openScholar(parts[0], { listId: parts[1], from: el.getAttribute('data-hk') }); }
      },
      slFeat: function (arg, el) {
        var p = String(arg || '').split('|');
        if (!H.byId[p[0]]) return;
        H.direct = visibleScholars().length === 1;
        openScholar(p[0], { listId: p[1] || '', from: el.getAttribute('data-hk'), vid: VALID_VID.test(p[2] || '') ? p[2] : '' });
      },
      slResume: function (arg) { var parts = String(arg || H.sid).split('|'); resume(parts[0], parts[1]); },
      slPlay: function (vid, el) {
        var sid = (el && el.getAttribute('data-sid')) || H.sid;
        play(sid, vid, (el && el.getAttribute('data-list')) || (H.view === 'detail' ? H.listId : ''));
      },
      slToggle: function (vid) { if (VALID_VID.test(vid || '') && H.sid) toggle(H.sid, vid); },
      slRadio: function (sid) { playRadio(H.byId[sid || H.sid]); },
      slBooks: function (sid) {
        var sc = H.byId[sid || H.sid], url = sc && sc.books && sc.books.url;
        if (!url || !/^https?:\/\//i.test(url)) return;
        if (isTv()) { H.qr = !H.qr; refreshHero(); return; }
        var doOpen = function () {
          if (window.TvBridge && typeof window.TvBridge.openExternalUrl === 'function') {
            window.TvBridge.openExternalUrl(url);
            return;
          }
          try { window.open(url, '_blank', 'noopener'); } catch (_) {}
        };
        var a = v54();
        if (a && typeof a.guardSafeMode === 'function') {
          a.guardSafeMode(doOpen, T('sl.books', null, 'الكتب والمؤلفات'));
        } else {
          doOpen();
        }
      },
      slCat: function (c) {
        H.catFilter = c || 'all';
        selectFilter('.hlib-chip', H.catFilter);
      },
      slStatus: function (s) {
        H.status = s || 'all';
        if (H.view === 'detail') { renderDetail(H.listId, 'st:' + H.status, 0); return; }
        selectFilter('.hlib-st', H.status);
      },
      slClear: function () {
        H.catFilter = H.status = 'all'; H.query = ''; H.tokens = []; limits.grid = BATCH;
        if (H.view === 'detail') renderDetail(H.listId, 'st:all', 0);
        else renderGrid('search');
      },
      slCard: openCard,
      slNext: function (listId) {
        var sid = H.sid, l = catState(sid).byId[listId], ep = getNextEpisode(sid, listId);
        if (ep) play(sid, ep.id, l.id);
      },
      slMarkNext: function (listId) {
        var sid = H.sid, l = catState(sid).byId[listId];
        var ep = getNextEpisode(sid, listId);
        if (!ep) return;
        setWatched(sid, ep.id, true);
        saveProgress();
        var st = seriesStats(sid, l);
        toast(st.watched === st.total ? T('heweny.tstAllDone', null, 'أكملت هذه السلسلة، بارك الله فيك')
          : T('heweny.tstMarkedEp', { t: ep.t }, 'تمت المشاهدة: {t}'));
        refreshAll();
      },
      slMarkAll: function (listId) {
        var sid = H.sid, l = catState(sid).byId[listId];
        if (!l) return;
        var st = seriesStats(sid, l), all = st.watched === st.total;
        l.e.forEach(function (ep) { setWatched(sid, ep.id, !all); });
        saveProgress();
        toast(all ? T('heweny.tstSeriesUnmarked', null, 'أُلغي تحديد السلسلة') : T('heweny.tstSeriesMarked', null, 'تم تحديد السلسلة كلها كمُشاهَدة'));
        renderDetail(l.id, 'd:markall');
      },
      slToggleHide: function (sid) {
        if (!H.byId[sid]) return;
        var i = H.prefs.hidden.indexOf(sid);
        if (i >= 0) H.prefs.hidden.splice(i, 1);
        else {
          H.prefs.hidden.push(sid);
          H.prefs.pinned = H.prefs.pinned.filter(function (id) { return id !== sid; });
        }
        prefsChanged('vis:' + sid);
      },
      slTogglePin: function (sid) {
        if (!H.byId[sid]) return;
        var i = H.prefs.pinned.indexOf(sid);
        if (i >= 0) H.prefs.pinned.splice(i, 1);
        else { H.prefs.pinned.push(sid); var h = H.prefs.hidden.indexOf(sid); if (h >= 0) H.prefs.hidden.splice(h, 1); }
        prefsChanged('pin:' + sid);
      },
      slResetPrefs: function () {
        H.prefs.hidden = []; H.prefs.pinned = []; H.prefs.langFilter = '';
        prefsChanged('reset');
        toast(T('sl.tstReset', null, 'أُعيدت قائمة المشايخ إلى الوضع الافتراضي'));
      }
    });
    var b = v54();
    if (b) {
      b.registerBack(function (activeRoom) {
        if (SP.active && !SP.minimized) {
          minimizeScholarPlayer(true);
          return true;
        }
        if (activeRoom !== 'youtube') return false;
        if (effectiveSub() === 'youtube') { setSubView('libraries'); return true; }
        var ae = document.activeElement;
        if (ae && (ae.id === 'sl-q' || ae.id === 'sl-lq')) { ae.blur(); focusEl(ae.parentNode); return true; }
        if (H.view === 'detail') { backFromDetail(); return true; }
        if (H.view === 'grid' && !H.direct) { backToHub(); return true; }
        if (H.view === 'hub' && H.hubTokens.length) { H.hubQuery = ''; H.hubTokens = []; renderHub('hubsearch'); return true; }
        // TV remote: the room's last Back step lands on the dock (Scholars tab); the next Back goes Home.
        if (isTv()) {
          var f = focusedEl(), dock = document.getElementById('dock');
          if (dock && f && !dock.contains(f)) {
            var tab = $('#dock .dock-tab.is-active', dock);
            if (usable(tab)) { focusEl(tab); return true; }
          }
        }
        return false;
      });
      b.registerFocus(function (activeRoom) {
        if (activeRoom !== 'youtube' || effectiveSub() !== 'libraries') return null;
        return defaultTarget();
      });
    }
    return true;
  }

  function onLangChange() {
    H.scholars.forEach(function (s) { s._f = ''; });
    applySub();
    if (!H.rendered || !root()) return;
    var keep = hkOfFocus() || null;
    if (H.view === 'hub') renderHub(keep);
    else if (catState(H.sid).data) {
      var wasDetail = H.view === 'detail';
      renderLibShell();
      if (wasDetail) renderDetail(H.listId, keep); else renderGrid(keep);
    }
    if (CM.el && CM.el.classList.contains('is-open')) renderModal(hkOfModal());
    if (SP.active) spRenderUi();
  }
  function hkOfModal() {
    var f = focusedEl();
    return f && CM.el && CM.el.contains(f) ? (f.getAttribute('data-hk') || '') : '';
  }

  function boot() {
    if (H.booted) return;
    if (!registerActions()) { setTimeout(boot, 120); return; }
    H.booted = true;
    applySub();
    // Back from YouTube on the TV / tab switch on PC: pick up progress recorded elsewhere.
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) return;
      if (activeHere()) { pull(); refreshAll(); }
    });
    window.addEventListener('itv:room', function (e) {
      var r = e && e.detail ? e.detail.room : '';
      if (r !== 'youtube') { if (H.sub === 'youtube') { H.sub = 'libraries'; applySub(); } return; }
      if (effectiveSub() === 'libraries' && H.rendered && H.view === 'hub') refreshRail();
    });
    if (typeof MutationObserver === 'function') {
      new MutationObserver(onLangChange).observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    }
    if (window.TvBridge && typeof window.TvBridge.onNativeAudioEvent === 'function') {
      window.TvBridge.onNativeAudioEvent(function (ev) {
        if (ev && ev.type === 'scholars-progress') pull();
      });
    }
    // Warm the index while the app is idle so the room opens instantly.
    var warm = function () {
      loadIndex().then(function () {
        if (!H.rendered && activeHereOrIdle() && effectiveSub() === 'libraries') { ensureView(); afterAsyncRender(); }
        if (!isOfflineOrWallpaper() && !isExtensionOrNewTab()) setTimeout(freshnessCheck, 5000);
      });
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: 2500 });
    else setTimeout(warm, 1200);
  }

  var PUBLIC = {
    onRoomEnter: onRoomEnter,
    subView: effectiveSub,
    setSubView: setSubView,
    open: function (sid) {
      var go = function () {
        var a = v54();
        if (a && a.activeRoom() !== 'youtube') a.showRoom('youtube');
        if (effectiveSub() !== 'libraries') setSubView('libraries');
        if (H.byId[sid] && !isHidden(sid)) { H.direct = visibleScholars().length === 1; openScholar(sid); }
      };
      if (H.index) go(); else loadIndex().then(go);
    },
    openHub: function () { if (H.view !== 'hub' && !H.direct) backToHub(); },
    view: function () { return H.view; },
    scholars: function () { return H.scholars.map(function (s) { return { id: s.id, hidden: isHidden(s.id), pinned: isPinned(s.id) }; }); },
    /** Rich rows for the Local Content Studio (desktop-modes.js). */
    list: function () {
      return H.scholars.map(function (s) {
        return {
          id: s.id, name: scName(s), spec: pick(s.specialty) || pick(s.title), lang: s.lang, langLabel: langLabel(s.lang),
          portrait: s.portrait, portraitStyle: s.portraitStyle, accent: s.accent, initials: initials(s),
          summary: scSummary(s), radio: !!s.radio, hidden: isHidden(s.id), pinned: isPinned(s.id)
        };
      });
    },
    setHidden: function (sid, on) {
      // Keep the Studio single-item API and persist a family import in one update.
      if (Array.isArray(sid)) {
        H.prefs.hidden = sid.filter(function (id, i) {
          return typeof id === 'string' && VALID_SID.test(id) && sid.indexOf(id) === i;
        }).slice(0, 80);
        H.prefs.pinned = H.prefs.pinned.filter(function (id) { return !isHidden(id); });
        prefsChanged('', true);
        return true;
      }
      if (!H.byId[sid]) return false;
      var i = H.prefs.hidden.indexOf(sid);
      if (on && i < 0) { H.prefs.hidden.push(sid); var p = H.prefs.pinned.indexOf(sid); if (p >= 0) H.prefs.pinned.splice(p, 1); }
      else if (!on && i >= 0) H.prefs.hidden.splice(i, 1);
      else return true;
      prefsChanged('', true);
      return true;
    },
    setPinned: function (sid, on) {
      if (!H.byId[sid]) return false;
      var i = H.prefs.pinned.indexOf(sid);
      if (on && i < 0) { H.prefs.pinned.push(sid); var h = H.prefs.hidden.indexOf(sid); if (h >= 0) H.prefs.hidden.splice(h, 1); }
      else if (!on && i >= 0) H.prefs.pinned.splice(i, 1);
      else return true;
      prefsChanged('', true);
      return true;
    },
    getRadioStations: getRadioStations,
    isPlaying: function () { return !!SP.active; },
    pausePlayer: spPause,
    resumePlayer: spResume,
    togglePlay: toggleScholarPlay,
    stepEpisode: stepScholarEpisode,
    openPlayer: openScholarPlayer,
    stopPlayer: stopScholarPlayer,
    handleNativeMediaEvent: handleScholarNativeMediaEvent,
    getPlaybackSnapshot: getScholarPlaybackSnapshot,
    resumeFromSnapshot: resumeScholarFromSnapshot,
    normalizeSearch: fold, searchAll: searchAllCatalogs, confirmEpisodeStarted: confirmEpisodeStarted,
    getNextEpisode: getNextEpisode,
    exportProgress: function () { return JSON.parse(JSON.stringify(H.progress)); },
    mergeProgress: function (remote) {
      var result = mergeRemote(remote);
      if (result.changed) afterMerge();
      return result;
    },
    progress: function () { return JSON.parse(JSON.stringify(H.progress)); },
    prefs: function () { return JSON.parse(JSON.stringify(H.prefs)); },
    ready: function () { return loadIndex().then(function () { return { scholars: H.scholars.length, synthetic: !!(H.index && H.index.synthetic) }; }); }
  };
  window.ScholarLibraries = PUBLIC;
  // v5.4 compatibility shim: the single-scholar API now opens that scholar inside the multi-scholar engine.
  window.HewenyLibrary = window.HewenyLib = {
    open: function () { PUBLIC.open(LEGACY_ID); },
    close: function () { PUBLIC.openHub(); },
    isOpen: function () { return H.view !== 'hub' && H.sid === LEGACY_ID && activeHere(); },
    view: function () { return H.view === 'hub' ? 'grid' : H.view; },
    progress: function () { return JSON.parse(JSON.stringify(H.progress.scholars[LEGACY_ID] || { watched: {}, deleted: {}, last: null })); },
    ready: function () {
      return loadIndex().then(function () { return ensureCatalog(H.byId[LEGACY_ID] ? LEGACY_ID : H.scholars[0].id); })
        .then(function (st) { return { lists: st.lists.length, videos: st.total }; });
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
