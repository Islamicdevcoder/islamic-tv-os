/* Islamic TV OS v5 «سَكِينَة» · library-loader.js
 *
 * Lazy loader for the per-book JSON library in assets/library/.
 *   assets/library/manifest.json      → { version, total, kinds, books:[{ id, title, subtitle, emblem,
 *                                         count, file, defaultEnabled, kind, badge }] }
 *   assets/library/<book>.json        → [{ id, bookId, kind, badge, text, source, benefit, topics,
 *                                         intro?, narrator?, ref?, surahRef?, category?, legacyIds? }]
 *
 * Boot stays fast: nothing is fetched until init()/loadBook() is called, every book is fetched
 * once and cached in memory, and concurrent requests for the same book share one promise.
 * If fetching is impossible (file:// preview, offline package, missing file) the loader falls
 * back to the inline legacy library (window.IslamicLibrary from js/library.js) when present.
 *
 * Public API (window.IslamicLibraryLoader):
 *   init()                              → Promise<manifest>
 *   getManifest()                       → manifest | null
 *   loadBook(bookId)                    → Promise<entry[]>
 *   loadBooks(bookIds)                  → Promise<entry[]>   (flattened, manifest order)
 *   getAllLoaded()                      → entry[]
 *   getEntriesForBooks(bookIds, topic?) → entry[]  (loaded books only; topic = slug | slug[] | fn)
 *   getEntryById(id)                    → entry | null  (also resolves legacyIds such as 'hadith-6')
 *   getIntroForKind(kind, lang?)        → string
 *   getIntro(entry, lang?)              → string  (entry.intro override, else kind intro)
 *   getStats()                          → { books, loadedBooks, total, loaded, byKind, byBook, source }
 *   isLoaded(bookId)                    → boolean
 *   setBase(url)                        → set the library folder (default 'assets/library/')
 *
 * Backward compatibility: window.IslamicLibrary keeps its legacy shape
 *   { BOOKS, ENTRIES, getBook(id), getEntries(bookId), getEnabledEntries(ids) }
 * and is updated in place as books load (the app keeps a reference to the same object), with
 * legacy fields mapped: intro, narrator, source (= citation without narrator), category, and
 * for ayah books also ayah / surahRef / meaning / theme.
 * A 'islamic-library:update' event is dispatched on window after each successful load.
 */
(function () {
  'use strict';

  const KINDS = ['ayah', 'hadith', 'hadith_qudsi', 'dhikr', 'dua', 'athar', 'scholar_quote'];
  const INTROS = {
    ar: {
      ayah: 'قال تعالى :',
      hadith: 'قال رسول الله ﷺ :',
      hadith_qudsi: 'قال الله تعالى في الحديث القدسي :',
      dhikr: 'من الأذكار المأثورة :',
      dua: 'من الدعاء المأثور :',
      athar: 'من آثار السلف :',
      scholar_quote: 'من فوائد العلماء :'
    },
    en: {
      ayah: 'Allah the Exalted says:',
      hadith: 'The Messenger of Allah ﷺ said:',
      hadith_qudsi: 'Allah the Exalted says in a hadith qudsi:',
      dhikr: 'From the transmitted adhkar:',
      dua: 'From the transmitted supplications:',
      athar: 'From the sayings of the Salaf:',
      scholar_quote: 'From the insights of the scholars:'
    }
  };
  const LEGACY_PROPHET = 'قال رسول الله ﷺ :';
  const LEGACY_DHIKR = 'من الأذكار والدعوات الصحيحة :';
  const FETCH_TIMEOUT_MS = 8000;

  let base = 'assets/library/';
  let manifest = null;
  let manifestPromise = null;
  let dataSource = 'none';               // 'json' | 'inline' | 'none'
  const books = new Map();               // bookId -> entry[]
  const pending = new Map();             // bookId -> Promise<entry[]>
  const pendingSilent = new Set();       // bookIds currently loading inside a batch
  const byId = new Map();                // id / legacyId -> entry

  const inline = (typeof window !== 'undefined' && window.IslamicLibrary &&
    Array.isArray(window.IslamicLibrary.ENTRIES)) ? window.IslamicLibrary : null;
  const inlineEntries = inline ? inline.ENTRIES.filter((e) =>
    e && nonEmpty(e.id) && nonEmpty(e.bookId) && nonEmpty(e.ayah || e.text)
  ).map((e) => {
    const intro = e.intro;
    if (!intro || intro === LEGACY_PROPHET || intro === LEGACY_DHIKR || intro === INTROS.ar[kindFromLegacy(e)] ||
        intro === 'قال رسول الله ﷺ: يقول الله تعالى :') return e;
    return Object.assign({}, e, { customIntro: intro });
  }) : [];
  const inlineBooks = inline && Array.isArray(inline.BOOKS) ? inline.BOOKS.slice() : [];

  /* ── transport: XHR first (works for packaged file:// apps on webOS), fetch as backup ── */
  function getJSON(url) {
    return new Promise((resolve, reject) => {
      let done = false, timer = null;
      const finish = (err, val) => {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        err ? reject(err) : resolve(val);
      };
      const parse = (txt) => { try { finish(null, JSON.parse(txt)); } catch (e) { finish(e); } };
      const viaFetch = () => {
        if (done || timer) return;
        if (typeof fetch !== 'function') { finish(new Error('No transport for ' + url)); return; }
        // XHR's timeout does not cover this fallback. Old WebViews may also lack
        // AbortController, so always settle the shared request on the deadline.
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        timer = setTimeout(() => {
          finish(new Error('Timeout ' + url));
          if (ctrl) ctrl.abort();
        }, FETCH_TIMEOUT_MS);
        const options = { cache: 'no-cache' };
        if (ctrl) options.signal = ctrl.signal;
        fetch(url, options)
          .then((r) => (r.ok ? r.text() : Promise.reject(new Error('HTTP ' + r.status + ' ' + url))))
          .then(text => { if (!done) parse(text); }, (e) => finish(e));
      };
      if (typeof XMLHttpRequest !== 'function') { viaFetch(); return; }
      try {
        const xhr = new XMLHttpRequest();
        xhr.open('GET', url, true);
        xhr.timeout = FETCH_TIMEOUT_MS;
        if (xhr.overrideMimeType) xhr.overrideMimeType('application/json; charset=utf-8');
        xhr.onload = () => {
          // status 0 is a successful read for file:// URLs
          if ((xhr.status >= 200 && xhr.status < 300) || (xhr.status === 0 && xhr.responseText)) parse(xhr.responseText);
          else viaFetch();
        };
        xhr.onerror = viaFetch;
        xhr.ontimeout = () => finish(new Error('Timeout ' + url));
        xhr.send();
      } catch (e) { viaFetch(); }
    });
  }

  /* ── legacy inline entries → v5 entry shape ── */
  function kindFromLegacy(e) {
    if (e.kind && KINDS.indexOf(e.kind) >= 0 && e.kind !== 'hadith') return e.kind;
    if (e.bookId === 'ayah' || e.ayah) return 'ayah';
    const intro = e.intro || '';
    if (/عن ربه|يقول الله تعالى/.test(intro)) return 'hadith_qudsi';
    if (intro === LEGACY_DHIKR) return /^(اللَّهُمَّ|رَبِّ|رَبَّنَا|يَا مُقَلِّبَ)/.test(e.text || '') ? 'dua' : 'dhikr';
    return 'hadith';
  }
  function fromLegacy(e) {
    const kind = kindFromLegacy(e);
    const out = {
      id: e.id, bookId: e.bookId, kind, badge: e.badge || '',
      text: e.ayah || e.text || '', benefit: e.benefit || e.meaning || '',
      topics: [], category: e.category || e.theme || ''
    };
    if (kind === 'ayah') {
      out.surahRef = e.surahRef || e.source || '';
      out.source = out.surahRef;
    } else {
      out.narrator = e.narrator || '';
      out.ref = e.source || '';
      out.source = [out.narrator, out.ref].filter(Boolean).join(' · ');
    }
    if (e.customIntro) out.intro = out.customIntro = e.customIntro;
    return out;
  }

  /* ── v5 entry → legacy shape for window.IslamicLibrary consumers ── */
  function toLegacy(e) {
    const customIntro = e.intro || '';
    const intro = customIntro || INTROS.ar[e.kind] || LEGACY_PROPHET;
    const out = {
      id: e.id, bookId: e.bookId, kind: e.kind, badge: e.badge, intro, customIntro,
      text: e.text, benefit: e.benefit, category: e.category || '', topics: e.topics || []
    };
    if (e.kind === 'ayah') {
      const ref = e.surahRef || e.source || '';
      out.source = ref;
      out.ayah = e.text; out.surahRef = ref; out.meaning = e.benefit; out.theme = out.category;
    } else {
      out.narrator = e.narrator || '';
      // legacy consumers render [narrator, source].join(' · '), so source excludes the narrator
      out.source = e.ref || (out.narrator && e.source && e.source.indexOf(out.narrator + ' · ') === 0
        ? e.source.slice(out.narrator.length + 3) : (e.source || ''));
    }
    return out;
  }

  function index(list) {
    list.forEach((e) => {
      byId.set(e.id, e);
      if (Array.isArray(e.legacyIds)) e.legacyIds.forEach((lid) => { if (!byId.has(lid)) byId.set(lid, e); });
    });
  }

  function manifestFromInline() {
    const counts = {};
    inlineEntries.forEach((e) => { counts[e.bookId] = (counts[e.bookId] || 0) + 1; });
    return {
      version: 'inline', total: inlineEntries.length, kinds: INTROS.ar,
      books: inlineBooks.map((b) => ({
        id: b.id, title: b.title, subtitle: b.author || '', badge: b.badge || b.title,
        emblem: 'assets/img/books/emblem-' + b.id + '.webp', count: counts[b.id] || b.count || 0,
        file: null, defaultEnabled: b.defaultOn !== false, kind: b.id === 'ayah' ? 'ayah' : 'hadith'
      }))
    };
  }

  function inlineBook(bookId) {
    const list = inlineEntries.filter((e) => e.bookId === bookId).map(fromLegacy);
    return list.length ? list : null;
  }

  function bookMeta(bookId) {
    return manifest && manifest.books ? manifest.books.find((b) => b.id === bookId) || null : null;
  }

  function getBookCount(bookId) {
    if (books.has(bookId)) return books.get(bookId).length;
    const meta = bookMeta(bookId);
    return meta ? (meta.count || 0) : 0;
  }

  function orderedIds(ids) {
    const order = manifest && manifest.books ? manifest.books.map((b) => b.id) : [];
    return ids.slice().sort((a, b) => {
      const ia = order.indexOf(a), ib = order.indexOf(b);
      return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
    });
  }

  function nonEmpty(value) {
    return typeof value === 'string' && value.trim().length > 0;
  }

  function validateManifest(m) {
    const ids = new Set();
    if (!m || !Array.isArray(m.books) || !m.books.length) throw new Error('Empty manifest');
    m.books.forEach((b) => {
      if (!b || !nonEmpty(b.id) || ids.has(b.id) || !nonEmpty(b.file) ||
          (b.count !== undefined && (!Number.isInteger(b.count) || b.count < 1))) {
        throw new Error('Bad manifest book');
      }
      ids.add(b.id);
    });
    return m;
  }

  function validateBook(list, meta) {
    if (!Array.isArray(list) || !list.length || (meta.count !== undefined && list.length !== meta.count)) {
      throw new Error('Bad book count for ' + meta.id);
    }
    const ids = new Set();
    list.forEach((e) => {
      if (!e || e.bookId !== meta.id || !nonEmpty(e.id) || ids.has(e.id) ||
          KINDS.indexOf(e.kind) < 0 || !nonEmpty(e.text) || !nonEmpty(e.source) || !nonEmpty(e.benefit) ||
          (e.topics !== undefined && (!Array.isArray(e.topics) || !e.topics.every(nonEmpty))) ||
          (e.legacyIds !== undefined && (!Array.isArray(e.legacyIds) || !e.legacyIds.every(nonEmpty)))) {
        throw new Error('Bad entry in ' + meta.id);
      }
      ids.add(e.id);
    });
  }

  /* ── public API ── */
  function init() {
    if (manifestPromise) return manifestPromise;
    const isExt = typeof location !== 'undefined' &&
      (location.protocol === 'chrome-extension:' || location.protocol === 'moz-extension:');
    const primary = isExt ? 'catalog.json' : 'manifest.json';
    const secondary = isExt ? 'manifest.json' : 'catalog.json';
    const fetchManifest = (file) => getJSON(base + file).then(validateManifest);
    manifestPromise = fetchManifest(primary).catch(() => fetchManifest(secondary)).then((m) => {
      manifest = m;
      dataSource = 'json';
      // books the JSON library does not ship but the inline library has (e.g. custom builds)
      inlineBooks.forEach((b) => {
        if (!manifest.books.some((x) => x.id === b.id)) {
          const fallback = manifestFromInline().books.find((x) => x.id === b.id);
          if (fallback) manifest.books.push(fallback);
        }
      });
      syncLegacy();
      return manifest;
    }).catch(() => {
      manifest = manifestFromInline();
      dataSource = inlineEntries.length ? 'inline' : 'none';
      syncLegacy();
      return manifest;
    });
    return manifestPromise;
  }

  function loadBook(bookId, opts) {
    const silent = !!(opts && opts.silent);
    if (books.has(bookId)) return Promise.resolve(books.get(bookId));
    if (pending.has(bookId)) {
      if (!silent) pendingSilent.delete(bookId);
      return pending.get(bookId);
    }
    if (silent) pendingSilent.add(bookId);
    const p = init().then(() => {
      const meta = bookMeta(bookId);
      if (!meta) return null;
      if (!meta.file) return inlineBook(bookId);
      return getJSON(base + meta.file).then((list) => {
        validateBook(list, meta);
        list.forEach((e) => { if (e.intro) e.customIntro = e.intro; });
        return list;
      }).catch(() => inlineBook(bookId));
    }).then((list) => {
      const wasSilent = pendingSilent.delete(bookId);
      pending.delete(bookId);
      // A failed request without inline entries must remain eligible for retry.
      if (!list) return [];
      books.set(bookId, list);
      index(list);
      if (!wasSilent) {
        syncLegacy();
        notify(bookId);
      }
      return list;
    }, (err) => {
      pendingSilent.delete(bookId);
      pending.delete(bookId);
      throw err;
    });
    pending.set(bookId, p);
    return p;
  }

  function loadBooks(bookIds) {
    return init().then(() => {
      const ids = Array.isArray(bookIds) && bookIds.length ? bookIds
        : manifest.books.filter((b) => b.defaultEnabled !== false).map((b) => b.id);
      const toFetch = ids.filter((id) => !books.has(id));
      if (!toFetch.length) return getEntriesForBooks(ids);
      return Promise.all(ids.map((id) => loadBook(id, { silent: true }))).then(() => {
        if (toFetch.some((id) => books.has(id))) {
          syncLegacy();
          notify(null);
        }
        return getEntriesForBooks(ids);
      });
    });
  }

  function getAllLoaded() {
    return getEntriesForBooks(Array.from(books.keys()));
  }

  function topicPredicate(filter) {
    if (!filter) return null;
    if (typeof filter === 'function') return filter;
    const want = Array.isArray(filter) ? filter : [filter];
    return (e) => Array.isArray(e.topics) && e.topics.some((t) => want.indexOf(t) >= 0);
  }

  function getEntriesForBooks(bookIds, topicFilter) {
    const ids = orderedIds(Array.isArray(bookIds) ? bookIds : Array.from(books.keys()));
    const pred = topicPredicate(topicFilter);
    const out = [];
    ids.forEach((id) => {
      const list = books.get(id);
      if (!list) return;
      for (let i = 0; i < list.length; i++) if (!pred || pred(list[i])) out.push(list[i]);
    });
    return out;
  }

  function getEntryById(id) {
    if (byId.has(id)) return byId.get(id);
    // not loaded yet: look in the inline library so pins/bookmarks still resolve at boot
    const hit = inlineEntries.find((e) => e.id === id);
    return hit ? fromLegacy(hit) : null;
  }

  function getIntroForKind(kind, lang) {
    const table = INTROS[lang] || INTROS.ar;
    return table[kind] || INTROS.ar[kind] || INTROS.ar.hadith;
  }

  function getIntro(entry, lang) {
    if (!entry) return '';
    // Legacy entries also have a generated Arabic intro. Only translate defaults.
    const custom = entry.customIntro === undefined ? entry.intro : entry.customIntro;
    return custom || getIntroForKind(entry.kind, lang);
  }

  function getStats() {
    const byKind = {}, byBook = {};
    let loaded = 0;
    books.forEach((list, id) => {
      byBook[id] = list.length;
      loaded += list.length;
      list.forEach((e) => { byKind[e.kind] = (byKind[e.kind] || 0) + 1; });
    });
    const total = manifest ? (manifest.total || manifest.books.reduce((s, b) => s + (b.count || 0), 0)) : 0;
    return {
      books: manifest ? manifest.books.length : 0,
      loadedBooks: books.size,
      total, loaded, byKind, byBook, source: dataSource
    };
  }

  /* ── keep window.IslamicLibrary (legacy contract) in sync, mutating the same object ── */
  const legacy = inline || {};
  function syncLegacy() {
    if (!manifest) return;
    const legacyBooks = manifest.books.map((b) => ({
      id: b.id, title: b.title, author: b.subtitle || '', badge: b.badge || b.title,
      defaultOn: b.defaultEnabled !== false,
      count: books.has(b.id) ? books.get(b.id).length : (b.count || 0)
    }));
    const legacyEntries = [];
    legacyBooks.forEach((b) => {
      const list = books.get(b.id);
      if (list) list.forEach((e) => legacyEntries.push(toLegacy(e)));
      else inlineEntries.forEach((e) => { if (e.bookId === b.id) legacyEntries.push(e); });
    });
    legacy.BOOKS = legacyBooks;
    legacy.ENTRIES = legacyEntries;
    legacy.getBook = (id) => legacyBooks.find((b) => b.id === id) || null;
    legacy.getEntries = (bookId) => legacyEntries.filter((e) => e.bookId === bookId);
    legacy.getEnabledEntries = (enabledIds) => {
      const on = new Set(enabledIds || legacyBooks.filter((b) => b.defaultOn).map((b) => b.id));
      return legacyEntries.filter((e) => on.has(e.bookId));
    };
    legacy.loader = api;
  }

  function notify(bookId) {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return;
    try {
      window.dispatchEvent(new CustomEvent('islamic-library:update', { detail: { bookId, stats: getStats() } }));
    } catch (e) { /* very old engines without CustomEvent constructor */ }
  }

  const api = {
    KINDS: KINDS.slice(),
    INTROS,
    init, getManifest: () => manifest, loadBook, loadBooks, getAllLoaded,
    getEntriesForBooks, getEntryById, getBookCount, getIntroForKind, getIntro, getStats,
    isLoaded: (bookId) => books.has(bookId),
    setBase(url) { base = String(url || '').replace(/\/?$/, '/'); },
    toLegacy
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') {
    window.IslamicLibraryLoader = api;
    if (!inline) window.IslamicLibrary = legacy;
  }
})();
