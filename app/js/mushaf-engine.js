(function () {
  'use strict';
  const data = window.IslamicData;
  const tv = window.TvBridge;
  const player = window.AudioEngine;
  const listeners = new Set();
  const pages = new Map();
  const decodedImages = new Map();
  const RETRY_DELAYS = [350, 700, 1200];
  const PAGE_CACHE_LIMIT = 12;
  const IMAGE_CACHE_LIMIT = 4;
  const SPREAD_DEBOUNCE_MS = 120;

  const VALID_THEMES = ['auto', 'day', 'lamp', 'night'];

  function isPhoneTextRenderer() {
    return !!(window.__PHONE_TEXT_MUSHAF__ || typeof window.renderPhonePage === 'function');
  }

  function isSinglePage() {
    return isPhoneTextRenderer() || (typeof document !== 'undefined' && document.documentElement && document.documentElement.classList.contains('is-mobile-portrait'));
  }

  const state = {
    rightPage:1, leftPage:isSinglePage() ? null : 2, rightData:null, leftData:null, loading:false, playing:false,
    reciterId:'husary', activeAyah:null, playingAyah:null, repeatMode:'off', hifzRange:null,
    themePreference:'auto', theme:'day', night:false, nightMode:false, tafsirOpen:false,
    surahLabel:'الفاتحة', juzNumber:1, savedPage:1, savedSurah:0, savedAyah:0, error:null, pageError:null, playbackError:null, pendingTarget:null
  };

  let initTask, prefsTask = null, hasLoadedTrack = false, lastWarmedUrl = null, lastWarmedTafsirKey = '';
  let retryTimer = null, navigation = 0, session = 0, repetitions = 0;
  let spreadDebounceTimer = null, pendingSpreadPage = null, pendingSpreadDir = 1, lastSpreadTurnAt = 0;
  let pendingSelection = null;
  let nativeToken = 0, nativeSequence = 0, nativePaused = false, activeTrackRef = null;
  let playingBasmala = false, basmalaTargetRef = null;
  let pendingPrefs = null, savingPrefs = false;
  let lastTrackPage = 0, playingPageEnd = 0;

  function copyRef(r) { return r ? Object.assign({}, r) : null; }

  function isRefOnSpread(ref, rp, lp) {
    if (!ref) return false;
    const r = rp != null ? rp : state.rightPage;
    const l = lp !== undefined ? lp : state.leftPage;
    if (ref.page != null) return ref.page === r || (l != null && ref.page === l);
    return verses().some(v => v.verseId === ref.verseId);
  }

  function resolveAutoTheme(now, times) {
    const ms = now == null ? Date.now() : +now;
    const api = window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.v53;
    if (!times && api && api.schedule) times = api.schedule(ms);
    const day = times && (times.T0 || times);
    if (!day) {
      const hour = new Date(ms).getHours();
      return hour < 6 || hour >= 20 ? 'night' : hour === 6 || hour >= 17 ? 'lamp' : 'day';
    }
    const at = (index, key) => +(day[index] == null ? day[key] : day[index]);
    const fajr = at(0, 'fajr'), sunrise = at(1, 'sunrise'), sunset = at(4, 'maghrib'), isha = at(5, 'isha');
    if (ms >= isha) return 'night';
    if (Math.abs(ms - fajr) <= 15 * 60000) return 'lamp';
    if (ms < sunrise) return 'night';
    return ms >= sunset - 30 * 60000 ? 'lamp' : 'day';
  }
  function applyTheme(t) {
    state.themePreference = VALID_THEMES.includes(t) ? t : 'auto';
    const valid = state.themePreference === 'auto' ? resolveAutoTheme() : state.themePreference;
    state.theme = valid;
    state.night = valid === 'night';
    state.nightMode = valid === 'night';
  }

  function surahLabelForPage(pageNum) {
    const list = data && data.SURAHS;
    if (!Array.isArray(list) || !list.length) return '';
    let found = list[0];
    for (let i = 0; i < list.length; i++) {
      if (list[i].startPage <= pageNum) found = list[i];
      else break;
    }
    return found ? found.name : '';
  }

  function useNative() {
    return !!(tv && typeof tv.hasNativeAudio === 'function' && tv.hasNativeAudio());
  }

  function nextNativeToken() {
    return (tv && typeof tv.nextAudioToken === 'function') ? tv.nextAudioToken() : (++nativeSequence);
  }

  function notify() { listeners.forEach(fn => fn(Object.assign({}, state))); }

  let warmTimer = null, imageGeneration = 0;
  const readPages = new Set();
  function getKhatmahStats() {
    return { readCount: readPages.size, total: 604, pct: Math.floor(readPages.size * 100 / 604),
      currentPage: (state.activeAyah && state.activeAyah.page) || state.savedPage };
  }
  function markPageRead(page, read) {
    page = Number(page);
    if (!Number.isInteger(page) || page < 1 || page > 604) return getKhatmahStats();
    if (read === false) readPages.delete(page);
    else readPages.add(page);
    save();
    notify();
    return getKhatmahStats();
  }
  function markPagesReadUpTo(page) {
    for (let p = 1; p <= Math.min(604, Number(page) || 0); p++) readPages.add(p);
    save();
    notify();
    return getKhatmahStats();
  }
  function save(ref) {
    if (ref && ref.surah && ref.ayah) {
      state.savedSurah = Number(ref.surah);
      state.savedAyah = Number(ref.ayah);
      state.savedPage = ref.page || state.rightPage;
    }
    const prefs = {
      page: state.savedPage, surah: state.savedSurah, ayah: state.savedAyah, updatedAt: Date.now(),
      lastSurah: state.savedSurah, lastAyah: state.savedAyah, reciterId: state.reciterId,
      theme: state.themePreference, nightMode: state.nightMode, night: state.night,
      readPages: Array.from(readPages).sort((a, b) => a - b)
    };
    // Keep a synchronous snapshot even if the TV suspends before its storage bridge completes.
    try { localStorage.setItem('itv.mushaf.position', JSON.stringify(prefs)); } catch (_) {}
    // Each snapshot is complete. A slow TV bridge needs at most one pending
    // update, even during a long run of verse or Khatmah changes.
    pendingPrefs = prefs;
    if (!savingPrefs) flushPrefs();
  }
  async function flushPrefs() {
    savingPrefs = true;
    while (pendingPrefs) {
      const prefs = pendingPrefs;
      pendingPrefs = null;
      try { await tv.storageSet('mushaf_prefs', prefs); } catch (_) {}
    }
    savingPrefs = false;
  }

  function reciter() {
    const r = data.RECITERS.find(x => x.id === state.reciterId && x.everyayahFolder);
    return r || data.RECITERS.find(x => x.everyayahFolder) || data.RECITERS[0];
  }

  function urlFor(ref) {
    return 'https://everyayah.com/data/' + reciter().everyayahFolder + '/' +
      String(ref.surah).padStart(3, '0') + String(ref.ayah).padStart(3, '0') + '.mp3';
  }

  function predecodeImage(url) {
    if (!url || isPhoneTextRenderer()) return;
    if (decodedImages.has(url)) {
      const existing = decodedImages.get(url);
      decodedImages.delete(url);
      decodedImages.set(url, existing);
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    if (typeof img.decode === 'function') img.decode().catch(() => {});
    decodedImages.set(url, img);
    if (decodedImages.size > IMAGE_CACHE_LIMIT) {
      const oldest = decodedImages.keys().next().value;
      try { decodedImages.get(oldest).src = ''; } catch (_) {}
      decodedImages.delete(oldest);
    }
  }

  function clearImageCache() {
    ++imageGeneration;
    if (warmTimer) { clearTimeout(warmTimer); warmTimer = null; }
    decodedImages.forEach(img => {
      try { img.src = ''; } catch (_) {}
    });
    decodedImages.clear();
    for (const k of Array.from(pages.keys())) {
      if (k !== state.rightPage && k !== state.leftPage) pages.delete(k);
    }
  }

  function getPage(p) {
    if (pages.has(p)) {
      const entry = pages.get(p);
      pages.delete(p);
      pages.set(p, entry);
      return entry.promise;
    }
    const entry = { promise: null, value: null };
    entry.promise = tv.fetchMushafPage(p).then(result => {
      if (!result || !result.ok || result.page !== p || !Array.isArray(result.verses) || !result.verses.length ||
          result.verses.some((v, i, rows) => !v || !v.verseId || data.surahAyahToVerseId(v.surah, v.ayah) !== v.verseId ||
            (i > 0 && rows[i - 1].verseId + 1 !== v.verseId))) {
        throw new Error(loadText('mushaf.errPage', 'تعذر تحميل آيات الصفحة', "Couldn't load the ayahs of this page"));
      }
      entry.value = result;
      return result;
    }).catch(err => {
      if (pages.get(p) === entry) pages.delete(p);
      throw err;
    });
    pages.set(p, entry);
    if (pages.size > PAGE_CACHE_LIMIT) pages.delete(pages.keys().next().value);
    return entry.promise;
  }

  function getCachedPage(p) {
    const entry = pages.get(p);
    if (!entry || !entry.value) return null;
    pages.delete(p);
    pages.set(p, entry);
    return entry.value;
  }

  function warmSpread(right, dir) {
    if (warmTimer) { clearTimeout(warmTimer); warmTimer = null; }
    const generation = imageGeneration, seq = navigation;
    const single = isSinglePage();
    const textOnly = isPhoneTextRenderer();
    const targets = [];
    const metaOnly = [];
    if (single) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false && !textOnly) return;
      const nextP = dir < 0 ? right - 1 : right + 1;
      const backP = dir < 0 ? right + 1 : right - 1;
      if (nextP >= 1 && nextP <= 604) {
        if (textOnly) metaOnly.push(nextP);
        else targets.push(nextP);
      }
      if (!textOnly && backP >= 1 && backP <= 604) metaOnly.push(backP);
    } else {
      if (dir < 0) {
        if (right - 2 >= 1) targets.push(right - 2, right - 1);
        if (right + 2 <= 603) metaOnly.push(right + 2, right + 3);
      } else {
        if (right + 2 <= 603) targets.push(right + 2, right + 3);
        if (right - 2 >= 1) metaOnly.push(right - 2, right - 1);
      }
    }
    if (!targets.length && !metaOnly.length) return;
    warmTimer = setTimeout(() => {
      warmTimer = null;
      if (seq !== navigation || generation !== imageGeneration) return;
      for (const n of targets) {
        getPage(n).then(v => {
          if (seq === navigation && generation === imageGeneration && !textOnly) predecodeImage(v.imageUrl);
        }).catch(() => {});
      }
      for (const n of metaOnly) {
        if (!getCachedPage(n)) getPage(n).catch(() => {});
      }
    }, 320);
  }

  function verses(right = state.rightData, left = state.leftData) {
    const rows = [];
    for (const p of [right, left]) {
      if (p) for (const v of p.verses) rows.push(Object.assign({}, v, {page:p.page}));
    }
    return rows;
  }

  function warmTafsir(ref) {
    if (!state.tafsirOpen || !ref || !tv || typeof tv.fetchTafsir !== 'function') return;
    const rows = verses();
    const vid = ref.verseId || data.surahAyahToVerseId(ref.surah, ref.ayah);
    const idx = rows.findIndex(v => v.verseId === vid);
    const next = (idx >= 0 && idx + 1 < rows.length) ? rows[idx + 1] : null;
    if (!next) return;
    const key = next.surah + ':' + next.ayah;
    if (key === lastWarmedTafsirKey) return;
    lastWarmedTafsirKey = key;
    tv.fetchTafsir(next.surah, next.ayah).then(result => {
      if ((!result || !result.text) && lastWarmedTafsirKey === key) lastWarmedTafsirKey = '';
    }, () => { if (lastWarmedTafsirKey === key) lastWarmedTafsirKey = ''; });
  }

  function select(ref) {
    state.activeAyah = ref || null;
    if (ref) {
      state.surahLabel = ref.surahName;
      state.juzNumber = data.JUZ_START_VERSE_IDS.filter(id => id <= ref.verseId).length;
      save(ref);
      warmTafsir(ref);
    }
  }

  function cancelPendingSpread() {
    // A slow turn can leave the previous spread interactive. Choosing a visible
    // ayah must also invalidate the response already on its way from the bridge.
    if (state.loading) {
      ++navigation;
      state.loading = false;
    }
    if (spreadDebounceTimer) {
      clearTimeout(spreadDebounceTimer);
      spreadDebounceTimer = null;
    }
    pendingSpreadPage = null;
    pendingSelection = null;
    state.pendingTarget = null;
    if (state.pageError) {
      if (state.error === state.pageError) state.error = null;
      state.pageError = null;
    }
  }

  function clearRetryTimer() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  }

  function detachHandlers(el) {
    if (!el) return;
    el.onloadedmetadata = el.ontimeupdate = el.onstalled = el.onended = el.onerror = el.onplaying = el.onwaiting = el.onpause = null;
  }

  function external(loading = false, error = null) {
    const ref = state.playingAyah || activeTrackRef || (retryTrackInfo ? retryTrackInfo.ref : state.activeAyah);
    player.setExternalState({
      retryCount: trackRetries, retryAt: trackRetryAt,
      active:true, mode:'mushaf', playing:state.playing, loading, error,
      title:ref ? loadText('lq.surah', 'سورة {name}', 'Surah {name}', { name: ref.surahName }) + ' · ' + loadText('mushaf.ayahN', 'الآية {n}', 'Ayah {n}', { n: ref.ayah }) : loadText('nav.quran', 'القرآن', 'Quran'),
      subtitle:reciter().name
    });
  }

  function stopInternal(opts) {
    ++session;
    if (state.loading && pendingSelection && pendingSelection.audioTurn) cancelPendingSpread();
    resetTrackRetry();
    nativeToken = 0;
    nativePaused = false;
    activeTrackRef = null;
    playingBasmala = false;
    basmalaTargetRef = null;
    state.playingAyah = null;
    state.playbackError = null;
    clearRetryTimer();
    const keepElement = !!(opts && opts.keepElement);
    const wasMushaf = hasLoadedTrack || player.getState().mode === 'mushaf';
    hasLoadedTrack = false;
    lastWarmedUrl = null;
    state.playing = false;
    repetitions = 0;
    if (wasMushaf) {
      if (!keepElement) {
        player.releaseElement();
      } else {
        detachHandlers(player.getElement());
      }
      if (!keepElement && player.getState().mode === 'mushaf') {
        player.setExternalState({active:false,mode:null,playing:false,loading:false,title:'',subtitle:'',error:null});
      }
    }
  }

  function stop(opts) {
    stopInternal(opts);
    notify();
  }

  function cancelAudioLookup() {
    // A superseded page/verse lookup may never settle. Release the pending
    // transport immediately, but leave a playing or paused track alone.
    const bar = player.getState();
    if (bar.mode !== 'mushaf') return;
    if ((!hasLoadedTrack && bar.loading) || (state.loading && pendingSelection && pendingSelection.audioTurn)) {
      stopInternal();
    }
  }

  async function own() {
    const token = ++session;
    nativeToken = 0;
    nativePaused = false;
    hasLoadedTrack = false;
    activeTrackRef = state.playingAyah = null;
    state.playbackError = null;
    playingBasmala = false;
    basmalaTargetRef = null;
    clearRetryTimer();
    resetTrackRetry();
    if (player.claimPlayback) player.claimPlayback();
    const stopped = player.stopAllPlayback ? player.stopAllPlayback({ keepMushaf: true }) : player.releaseElement();
    const el = player.claim('mushaf');
    detachHandlers(el);
    state.playing = false;
    external(true);
    if (await stopped === false && token === session) {
      playError('تعذر إيقاف الصوت');
      return -1;
    }
    return token;
  }

  async function spread(page, opts = {}, continuation) {
    if (state.themePreference === 'auto') applyTheme('auto');
    const single = isSinglePage();
    const n = Math.min(604, Math.max(1, Math.trunc(Number(page)) || 1));
    const right = single ? n : (n % 2 ? n : n - 1);
    const left = single ? null : (right + 1);
    const wasLoading = state.loading;
    if (!continuation && !opts.silent) cancelAudioLookup();
    if (!continuation) cancelPendingSpread();
    const seq = continuation || ++navigation, generation = imageGeneration, owner = session;
    const { force, silent, keepWhileLoading, pick, pausedStep, bookmarkId } = opts;
    const selection = { pick, pausedStep, bookmarkId, audioTurn: silent && keepWhileLoading };

    const alreadyLoaded = single
      ? (state.rightPage === right && state.leftPage === null && state.rightData && state.rightData.page === right && state.leftData === null)
      : (state.rightPage === right && state.leftPage === left && state.rightData && state.leftData &&
         state.rightData.page === right && state.leftData.page === left);

    const same = !force && alreadyLoaded;
    let r = same ? state.rightData : getCachedPage(right);
    let l = same ? state.leftData : single ? null : getCachedPage(left);
    try {
      if (force || !r || (!single && !l)) {
        pendingSelection = selection;
        if (keepWhileLoading) pendingSpreadPage = right;
        else Object.assign(state, {
          rightPage:right, leftPage:left, rightData:null, leftData:null, activeAyah:null,
          surahLabel:'', juzNumber:data.JUZ_PAGES.filter(p => p <= n).length
        });
        Object.assign(state, { loading:true, error:null, pageError:null, pendingTarget:n });
        notify();
        [r, l] = await Promise.all([getPage(right), single ? null : getPage(left)]);
        if (seq !== navigation) return false;
      }
      // Validate the selection before committing either page or saving a bookmark.
      // A partial response must never substitute a different surah on a shared page.
      const rows = verses(r, l);
      const selected = pick ? pick(rows) : (same && state.activeAyah) || rows.find(v => v.page === n);
      if (!selected && bookmarkId) {
        // Older clients could save the previous page after offline auto-advance.
        // Correct that page only if the exact bookmarked verse can be located.
        const saved = data.verseIdToSurahAyah(bookmarkId);
        const actual = saved && await locate(saved.surah, saved.ayah, owner).catch(() => null);
        if (seq !== navigation) return false;
        if (actual && actual !== n) return spread(actual, Object.assign({}, opts, { bookmarkId: null }), seq);
      }
      if (!selected) {
        pages.delete(n);
        throw new Error(loadText('mushaf.errFind', 'تعذر العثور على الآية في الصفحة', "Couldn't find the ayah on this page"));
      }
      pendingSpreadPage = null;
      pendingSelection = null;
      Object.assign(state, {
        rightPage:right, leftPage:left, rightData:r, leftData:l,
        loading:false, error:null, pageError:null, pendingTarget:null
      });
      if (!same || pick) select(selected);
      if (pausedStep === session) finishPausedStep();
      else if (!silent || owner !== session || (same && wasLoading)) notify();
      if (same || generation !== imageGeneration || seq !== navigation) return true;
      if (!isPhoneTextRenderer()) {
        predecodeImage(r.imageUrl);
        if (l) predecodeImage(l.imageUrl);
      }
      warmSpread(right, opts.dir < 0 ? -1 : 1);
      return true;
    } catch (err) {
      if (seq !== navigation) return false;
      if (pendingSpreadPage === right) pendingSpreadPage = null;
      pendingSelection = selection;
      state.loading = false;
      state.pageError = err && err.message || loadText('mushaf.errPage', 'تعذر تحميل آيات الصفحة', "Couldn't load the ayahs of this page");
      state.error = state.pageError;
      // A normal turn leaves the previous pages visible. Retry needs the requested page.
      state.pendingTarget = n;
      notify();
      return false;
    }
  }

  function syncPageMode() {
    // fitStage updates the root class after resize, including visual viewport changes.
    if (!navigation || isSinglePage() === (state.leftPage === null)) return;
    const ref = state.activeAyah;
    const target = state.pendingTarget || (ref && ref.page) || state.rightPage;
    const pick = !state.pendingTarget && ref && (rows => rows.find(v => v.verseId === ref.verseId));
    spread(target, pendingSelection || { pick });
  }

  async function goToPage(n) {
    const target = Math.min(604, Math.max(1, Math.trunc(Number(n)) || 1));
    await spread(target, { pick: rows => rows.find(v => v.page === target) });
  }

  function stepSpread(delta) {
    const single = isSinglePage();
    const maxPage = single ? 604 : 603;
    const now = Date.now();
    const rapid = !!spreadDebounceTimer || (now - lastSpreadTurnAt < 180);
    lastSpreadTurnAt = now;
    const baseRight = pendingSpreadPage != null ? pendingSpreadPage : state.rightPage;
    const target = Math.min(maxPage, Math.max(1, baseRight + delta));
    if (target === baseRight && !spreadDebounceTimer) return;
    if (spreadDebounceTimer) {
      clearTimeout(spreadDebounceTimer);
      spreadDebounceTimer = null;
    }
    if (!rapid) {
      pendingSpreadPage = null;
      const previous = state.rightData && state.rightPage;
      spread(target, { dir: delta, keepWhileLoading: true, pick: rows => rows.find(v => v.page === target) }).then(ok => {
        // Only a deliberate forward turn from a loaded page counts. Jumps and rapid browsing never fill gaps.
        if (!ok || !previous || delta < 0 || previous !== baseRight || state.rightPage !== target) return;
        for (let p = previous; p < target; p++) readPages.add(p);
        save();
        notify();
      });
      return;
    }
    // Rapid turn: invalidate any in-flight spread immediately and debounce 120ms
    ++navigation;
    pendingSelection = null;
    pendingSpreadPage = target;
    pendingSpreadDir = delta;
    Object.assign(state, {
      rightPage: target, leftPage: single ? null : target + 1, rightData: null, leftData: null, activeAyah: null,
      surahLabel: '', juzNumber: data.JUZ_PAGES.filter(p => p <= target).length, loading: true, error: null, pageError: null, pendingTarget: target
    });
    notify();
    spreadDebounceTimer = setTimeout(() => {
      const dest = pendingSpreadPage, dir = pendingSpreadDir;
      spreadDebounceTimer = null;
      pendingSpreadPage = null;
      if (dest != null) spread(dest, { dir, pick: rows => rows.find(v => v.page === dest) });
    }, SPREAD_DEBOUNCE_MS);
  }

  function loadPrefs() {
    if (!prefsTask) prefsTask = (async () => {
      let prefs = null;
      if (tv && typeof tv.storageGet === 'function') {
        const pair = await Promise.all([
          tv.storageGet('mushaf_prefs', null).catch(() => null),
          tv.storageGet('mushafPrefs', null).catch(() => null)
        ]);
        prefs = pair[0] || pair[1];
      }
      prefs = prefs && typeof prefs === 'object' ? prefs : {};
      try {
        const recent = JSON.parse(localStorage.getItem('itv.mushaf.position'));
        if (recent && recent.updatedAt > (prefs.updatedAt || 0)) prefs = recent;
      } catch (_) {}
      // Legacy page numbers identify a bookmark only. Earlier pages need explicit confirmation.
      if (Array.isArray(prefs.readPages)) prefs.readPages.forEach(p => {
        if (Number.isInteger(p) && p > 0 && p <= 604) readPages.add(p);
      });
      if (data.RECITERS.some(r => r.id === prefs.reciterId && r.everyayahFolder)) state.reciterId = prefs.reciterId;
      if (VALID_THEMES.includes(prefs.theme)) applyTheme(prefs.theme);
      else if (prefs.nightMode === true || prefs.night === true) applyTheme('night');
      else applyTheme('auto');
      const saved = Math.min(604, Math.max(1, Math.trunc(Number(prefs.page)) || 1));
      const lastSurah = Number(prefs.surah || prefs.lastSurah) || 0;
      const lastAyah = Number(prefs.ayah || prefs.lastAyah) || 0;
      state.savedPage = saved;
      state.savedSurah = lastSurah;
      state.savedAyah = lastAyah;
      if (!state.rightData && navigation === 0) {
        const single = isSinglePage();
        const right = single ? saved : (saved % 2 ? saved : saved - 1);
        state.rightPage = right;
        state.leftPage = single ? null : (right + 1);
        state.surahLabel = surahLabelForPage(saved) || state.surahLabel;
        state.juzNumber = data.JUZ_PAGES.filter(p => p <= saved).length || 1;
      }
      notify();
      return { page: saved, lastSurah, lastAyah, reciterId: state.reciterId, theme: state.theme, surahLabel: state.surahLabel };
    })();
    return prefsTask.then(() => ({page: state.savedPage, lastSurah: state.savedSurah, lastAyah: state.savedAyah,
      reciterId: state.reciterId, theme: state.theme, themePreference: state.themePreference, surahLabel: state.surahLabel}));
  }

  function init() {
    if (!initTask) initTask = (async () => {
      const seq = navigation;
      const prefs = await loadPrefs();
      if (seq !== navigation) return;
      const id = data.surahAyahToVerseId(prefs.lastSurah, prefs.lastAyah);
      await spread(prefs.page, { bookmarkId: id, pick: id ? rows => rows.find(v => v.verseId === id) : null });
    })();
    return initTask;
  }

  let repeatRows = [];
  function freezeRepeat(ref) {
    repeatRows = [];
    state.repeatRange = null;
    if (!ref || (state.repeatMode !== 'page' && state.repeatMode !== 'spread')) return;
    repeatRows = verses().filter(v => state.repeatMode === 'spread' || v.page === ref.page).map(copyRef);
    if (!repeatRows.length) return;
    const first = repeatRows[0], last = repeatRows[repeatRows.length - 1];
    state.repeatRange = { startAyahKey: first.surah + ':' + first.ayah, endAyahKey: last.surah + ':' + last.ayah };
  }
  function nextRepeated(ref) {
    if (!repeatRows.length || !['page', 'spread'].includes(state.repeatMode)) return null;
    const i = repeatRows.findIndex(v => v.verseId === ref.verseId);
    return i < 0 ? null : repeatRows[(i + 1) % repeatRows.length];
  }

  function nextForPreload(ref) {
    if (!ref) return null;
    if (state.repeatMode === 'ayahInf' || (state.repeatMode === 'ayah3' && repetitions < 2)) return ref;
    const rows = verses();
    const vid = ref.verseId || data.surahAyahToVerseId(ref.surah, ref.ayah);
    if (state.repeatMode === 'range' && state.hifzRange && vid >= state.hifzRange.endVid) return state.hifzRange.startRef;
    const repeated = nextRepeated(ref);
    if (repeated) return repeated;
    const idx = rows.findIndex(v => v.verseId === vid);
    if (idx >= 0 && idx + 1 < rows.length) return rows[idx + 1];
    return vid ? data.verseIdToSurahAyah(vid + 1) : null;
  }

  function nextUrlForPreload(ref) {
    const next = nextForPreload(ref);
    if (!next) return null;
    const isRepeatSame = ref && next.surah === ref.surah && next.ayah === ref.ayah;
    if (!isRepeatSame && next.ayah === 1 && next.surah !== 1 && next.surah !== 9) {
      return urlFor({ surah: 1, ayah: 1 });
    }
    return urlFor(next);
  }

  function warmAudio(ref, overrideUrl) {
    const src = overrideUrl || nextUrlForPreload(ref);
    if (!src || src === lastWarmedUrl) return;
    lastWarmedUrl = src;
    if (typeof fetch === 'function') fetch(src, { mode: 'no-cors' }).catch(() => {});
  }

  let trackRetries = 0, trackRetryAt = 0, trackWatch = null, retryTrackInfo = null, retryOffset = 0;
  // Where the reader was when the recitation failed. -1 after a Pause or an Adhan.
  let retryNavigation = -1;
  function holdRetry() { retryNavigation = -1; }
  /** The network returned: repeat the failed ayah once, unless the reader paused or moved on. */
  function networkRetry() {
    if (retryNavigation !== navigation || !retryTrackInfo || !(trackRetryAt || state.playbackError)) return false;
    return retryNow();
  }
  function resetTrackRetry() {
    retryNavigation = -1;
    clearTimeout(trackWatch);
    trackWatch = null;
    trackRetries = trackRetryAt = retryOffset = 0;
    retryTrackInfo = null;
  }
  function retryNow(automatic) {
    if (!retryTrackInfo || player.getState().mode !== 'mushaf') return false;
    const { ref, basmala, restart } = retryTrackInfo;
    retryTrackInfo = null;
    clearRetryTimer();
    trackRetryAt = 0;
    if (!automatic) trackRetries = 0;
    if (restart) restart();
    else start(ref, session, { retry: true, skipBasmala: !basmala, background: !isRefOnSpread(ref) });
    return true;
  }
  function retryTrack(ref, token) {
    if (token !== session || trackRetryAt || !hasLoadedTrack) return;
    clearTimeout(trackWatch);
    clearRetryTimer();
    if (!useNative()) {
      const el = player.getElement();
      retryOffset = el.currentTime || retryOffset;
      detachHandlers(el);
      el.pause();
    }
    nativeToken = 0;
    // Exhausting automatic recovery releases the player. Manual Retry still
    // needs the failed clip, including the opening basmala before the ayah.
    retryTrackInfo = { ref, basmala: playingBasmala };
    retryNavigation = navigation;
    state.playing = false;
    if (trackRetries >= 8) { playError(); return; }
    const delay = [5000, 15000, 30000, 60000][Math.min(trackRetries++, 3)];
    trackRetryAt = Date.now() + delay;
    retryTimer = setTimeout(() => retryNow(true), delay);
    external(true);
    notify();
  }
  function watchTrack(el, ref, token) {
    clearTimeout(trackWatch);
    const position = el.currentTime, handler = el.onplaying;
    trackWatch = setTimeout(() => {
      if (token !== session || !hasLoadedTrack || el.onplaying !== handler || el.ended || trackRetryAt) return;
      if (el.currentTime > position) watchTrack(el, ref, token);
      else retryTrack(ref, token);
    }, 15000);
  }

  function playError(err) {
    clearTimeout(trackWatch);
    clearRetryTimer();
    const hadNative = useNative() && (nativeToken !== 0 || hasLoadedTrack);
    nativeToken = 0;
    nativePaused = false;
    activeTrackRef = null;
    playingBasmala = false;
    basmalaTargetRef = null;
    state.playingAyah = null;
    const el = player.getElement();
    if (el) {
      detachHandlers(el);
      el.pause();
    }
    if (hadNative && tv && typeof tv.audioStop === 'function') {
      tv.audioStop().catch(() => {});
    }
    hasLoadedTrack = false;
    state.playing = false;
    const msg = err || loadText('mushaf.errPlay', 'تعذر تشغيل تلاوة الآية', "Couldn't play this ayah's recitation");
    state.playbackError = msg;
    external(false, msg);
    const app = window.__ISLAMIC_APP__;
    if (app && typeof app.toast === 'function') app.toast(msg);
    notify();
  }

  function attemptPlay(el, ref, token, retryIdx) {
    // An error event can detach this load and schedule recovery before its
    // play() promise rejects. Never let the rejection cancel that timer.
    const handler = el.onplaying;
    const current = () => token === session && hasLoadedTrack && el.onplaying === handler;
    if (!current()) return;
    const failed = err => {
      if (!current() || state.playing) return;
      const mediaErr = el.error;
      console.warn('[MushafEngine] play() failed:', {
        name: err && err.name,
        message: err && err.message,
        code: mediaErr && mediaErr.code,
        src: el.src,
        surah: ref.surah,
        ayah: ref.ayah,
        retry: retryIdx
      });
      const retryable = !err || err.name === 'AbortError' || err.name === 'NotAllowedError';
      if (retryable && retryIdx < RETRY_DELAYS.length) {
        clearRetryTimer();
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (current()) attemptPlay(el, ref, token, retryIdx + 1);
        }, RETRY_DELAYS[retryIdx]);
        return;
      }
      retryTrack(ref, token);
    };
    // external(true) has told Android about this pending Play. Let the
    // proxy return it after the Adhan before Chromium can take audio focus.
    if (player.nativeAdhanPlaying()) return;
    try { Promise.resolve(el.play()).catch(failed); }
    catch (err) { failed(err); }
  }

  // A reader jump can supersede a pending audio lookup without claiming the
  // player. Only release our own loading state, never a newer audio source.
  function currentRequest(token, seq) {
    if (token !== session) return false;
    if (seq === navigation) return true;
    if (player.getState().mode === 'mushaf') stop();
    return false;
  }

  async function playPage(page, token, verseId, opts = {}) {
    if (token == null) {
      const seq = navigation;
      token = await own();
      if (!currentRequest(token, seq)) return;
    }
    const pick = opts.pick || (rows => rows.find(v => verseId ? v.verseId === verseId : v.page === page));
    const pending = spread(page, { silent: true, pick, keepWhileLoading: !!state.rightData, bookmarkId: opts.bookmarkId });
    const seq = navigation;
    const ok = await pending;
    if (!currentRequest(token, seq)) return;
    if (!ok) {
      // The audio Retry action is independent of the reader's visual Retry.
      // It can fail before any element or native track exists.
      retryTrackInfo = {
        ref: data.verseIdToSurahAyah(verseId),
        restart: () => playPage(page, null, verseId, opts)
      };
      retryNavigation = navigation;
      playError(state.pageError || state.error);
      return;
    }
    start(state.activeAyah, token, opts);
  }

  async function advanceRecitation(ref, token) {
    if (token !== session || !ref) return;
    const wasOnPlayingSpread = isRefOnSpread(ref, state.rightPage, state.leftPage);
    const vid = ref.verseId || data.surahAyahToVerseId(ref.surah, ref.ayah);
    if (!vid) { stop(); return; }
    const nextSA = data.verseIdToSurahAyah(vid + 1);
    if (!nextSA) { stop(); return; }

    if (wasOnPlayingSpread && !state.pendingTarget) {
      const rows = verses();
      const inSpread = rows.find(v => v.verseId === vid + 1);
      if (inSpread) {
        start(inSpread, token, { fromAutoAdvance: true });
        return;
      }
      const single = isSinglePage();
      const target = state.rightPage + (single ? 1 : 2);
      if (target > (single ? 604 : 603)) { stop(); return; }
      return playPage(target, token, vid + 1, { fromAutoAdvance: true });
    }

    // User browsed away from the reciting spread: advance in background without yanking viewed spread.
    let nextRef = null;
    const tryPage = async (p) => {
      if (!p || p < 1 || p > 604) return null;
      try {
        const pg = getCachedPage(p) || await getPage(p);
        if (!pg || !pg.verses) return null;
        const hit = pg.verses.find(v => v.verseId === vid + 1);
        return hit ? Object.assign({}, hit, { page: p }) : null;
      } catch (_) {
        return null;
      }
    };
    // Keep the playing page number and last ID when images and rows are evicted.
    // This distinguishes the next ayah on this page from the first on the next.
    const knownPage = nextSA.ayah === 1 ? data.getSurahByNumber(nextSA.surah).startPage
      : ref.page && playingPageEnd ? ref.page + (vid === playingPageEnd ? 1 : 0) : null;
    // After an outage the last page is a lookup hint, never a guessed bookmark.
    const probe = knownPage || ref.page || lastTrackPage;
    if (probe) {
      nextRef = await tryPage(probe);
      if (token !== session) return;
      if (!nextRef && !knownPage && probe < 604) {
        nextRef = await tryPage(probe + 1);
        if (token !== session) return;
      }
    }
    if (!nextRef) nextRef = Object.assign({ verseId: vid + 1, page: knownPage }, nextSA);
    if (token !== session) return;
    const nowOnSpread = !state.pendingTarget && isRefOnSpread(nextRef, state.rightPage, state.leftPage);
    start(nextRef, token, { fromAutoAdvance: true, background: !nowOnSpread });
  }

  function handleTrackEnded(ref, token, el) {
    if (token !== session || !hasLoadedTrack) return;
    // Consume this load exactly once, including while the next page is pending.
    if (el) detachHandlers(el);
    else nativeToken = 0;
    resetTrackRetry();
    if (playingBasmala) {
      playingBasmala = false;
      const target = basmalaTargetRef || ref;
      basmalaTargetRef = null;
      const bg = !isRefOnSpread(target, state.rightPage, state.leftPage);
      start(target, token, { skipBasmala: true, background: bg });
      return;
    }
    if (state.repeatMode === 'ayahInf' || (state.repeatMode === 'ayah3' && ++repetitions < 3)) {
      const bg = !isRefOnSpread(ref, state.rightPage, state.leftPage);
      if (el && el.src === urlFor(ref) && !el.error) {
        el.currentTime = 0;
        playTrack(ref, token);
      } else {
        start(ref, token, { skipBasmala: true, isRepeat: true, background: bg });
      }
      return;
    }
    repetitions = 0;
    if (state.repeatMode === 'range' && state.hifzRange && ref.verseId >= state.hifzRange.endVid) {
      const target = state.hifzRange.startRef, startVid = state.hifzRange.startVid;
      if (target) {
        if (!isRefOnSpread(target, state.rightPage, state.leftPage)) {
          const seq = navigation;
          Promise.resolve(target.page || locate(target.surah, target.ayah, token)).then(startPage => {
            if (!currentRequest(token, seq)) return;
            if (!startPage) { start(target, token, { fromAutoAdvance: true, skipBasmala: true }); return; }
            return playPage(startPage, token, startVid, { fromAutoAdvance: true, skipBasmala: true });
          }).catch(() => {
            if (token === session) playError();
          });
          return;
        }
        start(target, token, { fromAutoAdvance: true, skipBasmala: true });
        return;
      }
    }
    const repeated = nextRepeated(ref);
    if (repeated) {
      start(repeated, token, { fromAutoAdvance: true, background: !isRefOnSpread(repeated) });
      return;
    }
    advanceRecitation(ref, token);
  }

  function handleNativeEvent(ev) {
    if (!ev || !nativeToken || ev.token !== nativeToken) return;
    if (ev.type === 'stopped') {
      resetTrackRetry();
      clearRetryTimer();
      nativeToken = 0;
      nativePaused = false;
      activeTrackRef = null;
      playingBasmala = false;
      basmalaTargetRef = null;
      state.playingAyah = null;
      hasLoadedTrack = false;
      state.playing = false;
      external();
      notify();
      return;
    }
    if (!hasLoadedTrack) return;
    const ref = activeTrackRef || state.playingAyah || state.activeAyah;
    if (!ref) return;
    if (ev.type === 'playing') {
      clearTimeout(trackWatch);
      clearRetryTimer();
      nativePaused = false;
      state.playing = true;
      state.playbackError = null;
      external();
      notify();
    } else if (ev.type === 'paused') {
      nativePaused = true;
      state.playing = false;
      external();
      notify();
    } else if (ev.type === 'ended') {
      if (nativePaused) return;
      handleTrackEnded(ref, session, null);
    } else if (ev.type === 'error') {
      if (nativePaused) return;
      console.warn('[MushafEngine] native audio error:', {
        error: ev.error,
        url: ev.url,
        surah: ref.surah,
        ayah: ref.ayah
      });
      retryTrack(ref, session);
    }
  }

  if (tv && typeof tv.onNativeAudioEvent === 'function') {
    tv.onNativeAudioEvent(handleNativeEvent);
  }

  function start(ref, token, opts) {
    if (token !== session || !ref) return;
    if (!ref.page) ref = verses().find(v => v.verseId === ref.verseId) || ref;
    opts = opts || {};
    if (!opts.retry) resetTrackRetry();
    if (!opts.fromAutoAdvance && !opts.retry && !opts.skipBasmala && !opts.isRepeat) freezeRepeat(ref);
    const background = !!opts.background;
    if (ref.page || !activeTrackRef) lastTrackPage = ref.page || 0;
    const page = getCachedPage(ref.page) || (ref.page === state.rightPage ? state.rightData :
      ref.page === state.leftPage ? state.leftData : null);
    if (page) playingPageEnd = page.verses[page.verses.length - 1].verseId;
    else if (!activeTrackRef || activeTrackRef.page !== ref.page) playingPageEnd = 0;
    state.playingAyah = copyRef(ref);
    if (!background && isRefOnSpread(ref, state.rightPage, state.leftPage)) {
      select(ref);
    } else if (ref.page) save(ref);
    state.playbackError = null;
    const shouldBasmala = !opts.skipBasmala && ref.ayah === 1 && ref.surah !== 1 && ref.surah !== 9 &&
      (opts.fromAutoAdvance || !opts.isRepeat);
    const ayahUrl = urlFor(ref);
    const src = shouldBasmala ? urlFor({ surah: 1, ayah: 1 }) : ayahUrl;
    playingBasmala = shouldBasmala;
    basmalaTargetRef = shouldBasmala ? ref : null;

    const el = player.claim('mushaf');
    clearRetryTimer();
    detachHandlers(el);
    el.pause();
    activeTrackRef = ref;
    hasLoadedTrack = true;
    if (useNative()) {
      nativePaused = false;
      state.playing = false;
      const nTok = nextNativeToken();
      nativeToken = nTok;
      external(true);
      notify();
      // A loading-state listener can synchronously cancel or replace this track.
      if (nativeToken !== nTok || token !== session) return;
      const nextUrl = shouldBasmala ? ayahUrl : nextUrlForPreload(ref);
      trackWatch = setTimeout(() => {
        if (nativeToken === nTok && !state.playing && !nativePaused) retryTrack(ref, token);
      }, 15000);
      tv.audioPlay([src], nTok, false, nextUrl).catch(err => {
        if (token !== session || nativeToken !== nTok || !hasLoadedTrack || state.playing || nativePaused) return;
        console.warn('[MushafEngine] native audioPlay failed:', {
          message: err && err.message,
          src,
          surah: ref.surah,
          ayah: ref.ayah
        });
        retryTrack(ref, token);
      });
      return;
    }
    el.preload = 'auto';
    el.src = src;
    playTrack(ref, token, shouldBasmala ? ayahUrl : null, opts.retry ? retryOffset : 0);
  }

  function playTrack(ref, token, warmOverrideUrl, offset) {
    const el = player.getElement();
    // Repeats, retries and consecutive ayahs share both element and session.
    // Handler identity distinguishes the individual media loads.
    const current = () => token === session && hasLoadedTrack && el.onplaying === playing;
    state.playing = false;
    const playing = el.onplaying = () => {
      if (!current()) return;
      clearRetryTimer();
      watchTrack(el, ref, token);
      state.playing = true;
      external();
      notify();
    };
    if (offset > 0) {
      const restoreOffset = () => {
        if (!current()) return;
        try { el.currentTime = offset; } catch (_) {}
        if (el.currentTime === offset) el.onloadedmetadata = null;
      };
      el.onloadedmetadata = restoreOffset;
      restoreOffset();
    }
    watchTrack(el, ref, token);
    el.onwaiting = el.onstalled = () => { if (current()) external(true); };
    // WebView itself can pause on another app's focus gain. This is
    // not a stalled connection. A retry would take focus back.
    el.onpause = () => {
      if (!current() || !el.paused || el.ended || el.error) return;
      clearTimeout(trackWatch);
      clearRetryTimer();
      state.playing = false;
      external();
      notify();
    };
    el.onerror = () => {
      if (!current()) return;
      clearRetryTimer();
      const mediaErr = el.error;
      console.warn('[MushafEngine] element error:', {
        code: mediaErr && mediaErr.code,
        message: mediaErr && mediaErr.message,
        src: el.src,
        surah: ref.surah,
        ayah: ref.ayah
      });
      retryTrack(ref, token);
    };
    el.onended = () => {
      if (!current()) return;
      handleTrackEnded(ref, token, el);
    };
    external(true);
    notify();
    attemptPlay(el, ref, token, 0);
    warmAudio(ref, warmOverrideUrl);
  }

  function finishPausedStep(ref) {
    // Resume and the next skip must both use the new selection, even if the
    // paused track was on a different spread.
    clearRetryTimer();
    resetTrackRetry();
    playingBasmala = false;
    basmalaTargetRef = null;
    activeTrackRef = null;
    state.playingAyah = null;
    state.playbackError = null;
    if (hasLoadedTrack) {
      if (useNative()) {
        nativeToken = 0;
        nativePaused = false;
        if (tv && typeof tv.audioStop === 'function') tv.audioStop().catch(() => {});
      } else {
        const el = player.getElement();
        detachHandlers(el);
        el.pause();
      }
      hasLoadedTrack = false;
    }
    state.playing = false;
    if (ref) select(ref);
    if (player.getState().mode === 'mushaf') external();
    notify();
  }

  async function step(direction, play, fromEnd) {
    // Keep a debounced page turn or its Retry target until we have a replacement.
    // An off-screen recitation may need a page lookup that fails while offline.
    const anchor = !fromEnd ? (state.playingAyah || activeTrackRef || state.activeAyah) : (state.activeAyah || state.playingAyah);
    const rows = verses();
    const anchorVid = anchor ? (anchor.verseId || data.surahAyahToVerseId(anchor.surah, anchor.ayah)) : 0;
    const index = anchorVid ? rows.findIndex(v => v.verseId === anchorVid) : -1;

    // If reciting ayah is off the viewed spread (or spread not loaded yet), step by global verseId.
    if (anchorVid && (index < 0 || !rows.length)) {
      const nextSA = data.verseIdToSurahAyah(anchorVid + direction);
      if (!nextSA) { if (play) stop(); return; }
      if (play) {
        await playFromAyah(nextSA.surah, nextSA.ayah);
      } else {
        const token = ++session, seq = navigation;
        const p = await locate(nextSA.surah, nextSA.ayah, token).catch(() => null);
        if (token !== session || seq !== navigation) return;
        if (!p) {
          const app = window.__ISLAMIC_APP__;
          if (app && app.toast) app.toast(loadText('mushaf.errAyahPage', 'تعذر تحميل صفحة الآية', "Couldn't load the page of this ayah"));
          return;
        }
        await spread(p, {
          pausedStep: token,
          pick: r => r.find(v => v.surah === nextSA.surah && v.ayah === nextSA.ayah)
        });
      }
      return;
    }

    if (!rows.length) return;
    cancelPendingSpread();
    const ref = index >= 0 ? rows[index + direction] : rows[direction > 0 ? 0 : rows.length - 1];
    const single = isSinglePage();
    const target = state.rightPage + (single ? 1 : 2) * direction;
    repetitions = 0;
    if (!ref && (target < 1 || target > (single ? 604 : 603))) { if (play) stop(); return; }
    const seq = navigation, token = play ? await own() : ++session;
    if (!currentRequest(token, seq)) return;
    if (!ref) {
      const dest = direction < 0 && !single ? target + 1 : target;
      if (play) return playPage(dest, token, anchorVid + direction);
      const pick = rows => rows.find(v => v.verseId === anchorVid + direction);
      await spread(dest, { pausedStep: token, pick });
      return;
    }
    if (play) {
      playingBasmala = false;
      basmalaTargetRef = null;
      start(ref, token);
    } else finishPausedStep(ref);
  }

  async function locate(s, a, token) {
    const id = data.surahAyahToVerseId(s, a), seq = navigation;
    const chapter = data.getSurahByNumber(s);
    if (!id || !chapter) return null;
    if (+a === 1) return chapter.startPage;
    for (const [p, entry] of pages) {
      if (entry.value && entry.value.verses.some(v => v.verseId === id)) return p;
    }
    let lo = chapter.startPage;
    const next = data.getSurahByNumber(chapter.num + 1);
    let hi = next ? next.startPage : 604;
    while (lo <= hi && token === session && seq === navigation) {
      const p = Math.floor((lo + hi) / 2);
      const v = (await getPage(p)).verses;
      if (id < v[0].verseId) hi = p - 1;
      else if (id > v[v.length - 1].verseId) lo = p + 1;
      else return v.some(row => row.verseId === id) ? p : null;
    }
    return null;
  }

  async function playFromAyah(s, a, page) {
    const id = data.surahAyahToVerseId(s, a);
    if (!id) return;
    const seq = navigation, token = await own();
    if (!currentRequest(token, seq)) return;
    repetitions = 0;
    try {
      const ref = verses().find(v => v.verseId === id);
      if (!ref) {
        const p = page || await locate(s, a, token);
        if (!currentRequest(token, seq)) return;
        if (!p) throw new Error(loadText('mushaf.errAyahPage', 'تعذر تحميل صفحة الآية', "Couldn't load the page of this ayah"));
        return playPage(p, token, id);
      }
      cancelPendingSpread();
      start(ref, token);
    } catch (err) {
      if (!currentRequest(token, seq)) return;
      retryTrackInfo = { ref: data.verseIdToSurahAyah(id), restart: () => playFromAyah(s, a, page) };
      playError(err && err.message);
    }
  }

  /** Changes whenever the reader moves to another page or ayah. */
  function readerPlace() { return navigation; }
  /** Recite this ayah without moving the book, as when someone browses on during a recitation. */
  async function playInBackground(ref) {
    const token = await own();
    if (token !== session) return;
    repetitions = 0;
    start(ref, token, { background: !isRefOnSpread(ref) });
  }

  function playCurrentSpread() {
    const selected = !state.pendingTarget && state.repeatMode === 'page' && state.activeAyah;
    const target = state.pendingTarget || (selected && selected.page) || state.rightPage;
    repetitions = 0;
    return playPage(target, null, selected && selected.verseId, { pick: pendingSelection && pendingSelection.pick });
  }

  async function resumeAudio() {
    // Claim the session before storage resolves, so Stop or a new source wins.
    const seq = navigation;
    const [token] = await Promise.all([own(), loadPrefs()]);
    if (!currentRequest(token, seq)) return;
    const savedPage = state.savedPage || 1;
    const id = data.surahAyahToVerseId(state.savedSurah, state.savedAyah);
    repetitions = 0;
    return playPage(savedPage, token, id, { bookmarkId: id });
  }

  async function returnToRecitation() {
    const ref = state.playingAyah || activeTrackRef;
    if (!ref) return;
    const token = session, seq = navigation;
    const p = ref.page || await locate(ref.surah, ref.ayah, token).catch(() => null);
    if (!p || token !== session || seq !== navigation) return;
    await spread(p, {
      pick: rows => rows.find(v => v.surah === ref.surah && v.ayah === ref.ayah)
    });
  }

  function wantsPlay() {
    const bar = player.getState();
    return bar.mode === 'mushaf' && (bar.playing || bar.loading);
  }

  function isPaused() {
    return hasLoadedTrack && !state.playing && player.getState().mode === 'mushaf' && (useNative() ? nativePaused : true);
  }

  function togglePlay(command) {
    const resumeRef = state.playingAyah || activeTrackRef;
    if (!wantsPlay() && player.claimPlayback) player.claimPlayback();
    if (trackRetryAt) { stop(); return; }
    if (state.playbackError && state.pendingTarget && retryTrackInfo && retryTrackInfo.restart) return retryNow();
    if (useNative()) {
      if (wantsPlay()) {
        if (!state.playing) {
          // The LG decoder has not confirmed playback yet. Only an explicit
          // Pause should cancel the load. Ignore duplicate toggle presses.
          if (command === 'pause') stop();
          return;
        }
        clearRetryTimer();
        if (nativeToken) {
          nativePaused = true;
          state.playing = false;
          external();
          notify();
          tv.audioPause().catch(() => {});
        } else {
          ++session;
          nativeToken = 0;
          nativePaused = false;
          activeTrackRef = null;
          playingBasmala = false;
          basmalaTargetRef = null;
          state.playingAyah = null;
          hasLoadedTrack = false;
          state.playing = false;
          external();
          notify();
          tv.audioStop().catch(() => {});
        }
      } else if (hasLoadedTrack && nativePaused && nativeToken && resumeRef &&
        player.getState().mode === 'mushaf') {
        const curTok = nativeToken;
        const ref = resumeRef;
        nativePaused = false;
        external(true);
        notify();
        if (nativeToken !== curTok || nativePaused) return;
        tv.audioResume().catch(() => {
          if (nativeToken === curTok && hasLoadedTrack && !nativePaused && !state.playing) playFromAyah(ref.surah, ref.ayah, ref.page);
        });
      } else if (state.activeAyah) {
        const ref = state.activeAyah;
        playFromAyah(ref.surah, ref.ayah, ref.page);
      } else {
        playCurrentSpread();
      }
      return;
    }
    if (wantsPlay()) {
      ++session;
      clearRetryTimer();
      const el = player.getElement();
      if (hasLoadedTrack && el) el.pause();
      state.playing = false;
      external();
      notify();
    } else if (hasLoadedTrack && resumeRef) {
      const el = player.getElement();
      const expectedSrc = playingBasmala ? urlFor({ surah: 1, ayah: 1 }) : urlFor(resumeRef);
      if (el && !el.error && !el.ended && el.src === expectedSrc && player.getState().mode === 'mushaf') {
        const token = ++session;
        playTrack(resumeRef, token, playingBasmala ? urlFor(resumeRef) : null);
      } else {
        playFromAyah(resumeRef.surah, resumeRef.ayah, resumeRef.page);
      }
    } else if (state.activeAyah) {
      const ref = state.activeAyah;
      playFromAyah(ref.surah, ref.ayah, ref.page);
    } else {
      playCurrentSpread();
    }
  }

  function setTheme(t) {
    applyTheme(t);
    save();
    notify();
  }

  function cycleTheme() {
    const idx = VALID_THEMES.indexOf(state.themePreference);
    setTheme(VALID_THEMES[(idx + 1) % VALID_THEMES.length]);
  }

  // One validated chapter per entry. An interrupted download can resume at any missing chapter.
  const packName = 'itv-tafsir-v1';
  const coverage = Object.create(null);
  let packTask = null, packGeneration = 0, lastEdition = 'tafsir';
  try {
    const previous = localStorage.getItem(packName + ':selected');
    if (previous) lastEdition = editionCode(previous);
  } catch (_) {}
  function editionCode(edition) {
    const value = String(edition || 'tafsir').toLowerCase();
    if (['ar', '16', 'ar-tafsir-muyassar', 'muyassar', 'tafsir'].includes(value)) return 'tafsir';
    if (!/^[a-z]{2}$/.test(value) || !tv.getTranslationSpec || !tv.getTranslationSpec(value)) throw new Error('Unknown edition');
    return value;
  }
  function packKey(code, surah) {
    return 'https://api.quran.com/itv-cache/' + packName + '/' + code + '/' + surah;
  }
  function getOfflineTafsirStatus(edition) {
    const code = editionCode(edition || lastEdition);
    if (!coverage[code]) {
      let stored;
      try { stored = JSON.parse(localStorage.getItem(packName + ':' + code)); } catch (_) {}
      coverage[code] = new Set(Array.isArray(stored) ? stored.filter(n => Number.isInteger(n) && n >= 1 && n <= 114) : []);
    }
    const completed = coverage[code].size;
    return { edition: code, completed, total: 114, pct: Math.floor(completed * 100 / 114),
      complete: completed === 114, downloading: !!packTask && packTask.code === code };
  }
  function setCoverage(code, surah, present) {
    if (present) coverage[code].add(surah);
    else coverage[code].delete(surah);
    try { localStorage.setItem(packName + ':' + code, JSON.stringify(Array.from(coverage[code]))); } catch (_) {}
  }
  async function storedChapter(code, surah) {
    const key = packKey(code, surah);
    let rows;
    try { rows = JSON.parse(localStorage.getItem(key)); } catch (_) {}
    if (!rows && window.caches) {
      try {
        const response = await (await window.caches.open(packName)).match(key);
        if (response) rows = await response.json();
      } catch (_) {}
    }
    return Array.isArray(rows) && rows.length === data.getSurahByNumber(surah).ayahs ? rows : null;
  }
  async function lookupOfflineTafsir(edition, s, a) {
    let code;
    try { code = editionCode(edition); } catch (_) { return null; }
    getOfflineTafsirStatus(code);
    // Cache Storage can outlive a cleared or quota-limited localStorage manifest.
    if (!coverage[code].has(+s) && !window.caches) return null;
    const rows = await storedChapter(code, +s);
    if (!rows || !rows[a - 1]) {
      if (coverage[code].has(+s)) setCoverage(code, +s, false);
      return null;
    }
    if (!coverage[code].has(+s)) setCoverage(code, +s, true);
    const spec = code !== 'tafsir' && tv.getTranslationSpec(code);
    return { ok: true, offline: true, surah: +s, ayah: +a, text: rows[a - 1], lang: spec ? code : 'ar',
      dir: spec ? spec.dir : 'rtl', source: spec ? spec.name : 'التفسير الميسر' };
  }
  async function fetchChapter(code, s) {
    const tafsir = code === 'tafsir';
    const route = tafsir ? 'tafsirs/16/by_chapter/' + s + '?' :
      'verses/by_chapter/' + s + '?translations=' + tv.getTranslationSpec(code).id + '&';
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 30000);
    try {
      const response = await fetch('https://api.quran.com/api/v4/' + route + 'per_page=300', { signal: ctrl.signal });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const body = await response.json(), rows = [];
      (tafsir ? body.tafsirs : body.verses).forEach(row => {
        const key = String(row.verse_key).split(':');
        const text = tafsir ? row.text : row.translations[0].text;
        if (+key[0] === s && text) rows[+key[1] - 1] = text.replace(/<sup[^>]*>.*?<\/sup>/gi, '').replace(/<[^>]*>/g, ' ').trim();
      });
      const count = data.getSurahByNumber(s).ayahs;
      if (rows.length !== count || rows.filter(Boolean).length !== count) throw new Error('Incomplete chapter ' + s);
      return rows;
    } finally { clearTimeout(timeout); }
  }
  async function downloadOfflineTafsirPack(edition, onProgress) {
    const code = editionCode(edition);
    if (packTask) {
      if (packTask.code === code) { await packTask.promise; return getOfflineTafsirStatus(code); }
      throw new Error('Another edition is downloading');
    }
    lastEdition = code;
    try { localStorage.setItem(packName + ':selected', code); } catch (_) {}
    getOfflineTafsirStatus(code);
    const generation = packGeneration;
    const task = packTask = { code };
    task.promise = (async () => {
      let cache;
      try { if (window.caches) cache = await window.caches.open(packName); } catch (_) {}
      for (let s = 1; s <= 114; s++) {
        if (generation !== packGeneration) break;
        const key = packKey(code, s);
        if (!await storedChapter(code, s)) {
          setCoverage(code, s, false);
          const rows = await fetchChapter(code, s);
          if (generation !== packGeneration) break;
          const raw = JSON.stringify(rows);
          let saved = false;
          if (cache) {
            try { await cache.put(key, new Response(raw)); saved = true; } catch (_) {}
          }
          if (!saved) localStorage.setItem(key, raw);
        }
        setCoverage(code, s, true);
        if (onProgress) onProgress(getOfflineTafsirStatus(code));
      }
    })();
    try { await task.promise; } finally { packTask = null; }
    return getOfflineTafsirStatus(code);
  }
  async function clearOfflineTafsirPack(edition) {
    const code = editionCode(edition || lastEdition);
    if (packTask && packTask.code === code) {
      ++packGeneration;
      await packTask.promise.catch(() => {});
    }
    let cache;
    try { if (window.caches) cache = await window.caches.open(packName); } catch (_) {}
    for (let s = 1; s <= 114; s++) {
      const key = packKey(code, s);
      if (cache) await cache.delete(key);
      try { localStorage.removeItem(key); } catch (_) {}
    }
    coverage[code] = new Set();
    try { localStorage.removeItem(packName + ':' + code); } catch (_) {}
    return getOfflineTafsirStatus(code);
  }

  window.MushafEngine = {
    getKhatmahStats, markPageRead, markPagesReadUpTo, resolveAutoTheme, retryNow, networkRetry, holdRetry,
    downloadOfflineTafsirPack, getOfflineTafsirStatus, clearOfflineTafsirPack, lookupOfflineTafsir,
    init,
    loadPrefs,
    getState: () => Object.assign({}, state),
    isPaused,
    clearImageCache,
    setTafsirOpen(open) {
      state.tafsirOpen = !!open;
      if (state.tafsirOpen && state.activeAyah) warmTafsir(state.activeAyah);
    },
    goToPage,
    retrySpread,
    notifyPageReady: () => syncLoadState(),
    selectAyah(s, a, page) {
      const ref = verses().find(v => v.surah === +s && v.ayah === +a && (!page || v.page === +page)) ||
        verses().find(v => v.surah === +s && v.ayah === +a);
      if (!ref) return false;
      cancelAudioLookup();
      ++navigation;
      cancelPendingSpread();
      select(ref);
      notify();
      return true;
    },
    nextSpread: () => stepSpread(isSinglePage() ? 1 : 2),
    prevSpread: () => stepSpread(isSinglePage() ? -1 : -2),
    returnToRecitation,
    async goToSurah(n) {
      const chapter = data.getSurahByNumber(n);
      if (!chapter) return;
      await spread(chapter.startPage, {
        pick: rows => rows.find(row => row.surah === chapter.num && row.ayah === 1)
      });
    },
    async goToJuz(n) {
      const page = data.JUZ_PAGES[n - 1];
      if (!page) return;
      await spread(page, {
        pick: rows => rows.find(v => v.verseId === data.JUZ_START_VERSE_IDS[n - 1])
      });
    },
    setReciter(id) {
      if (id === state.reciterId || !data.RECITERS.some(r => r.id === id && r.everyayahFolder)) return;
      const resume = wantsPlay();
      const ref = state.playingAyah || state.activeAyah;
      state.reciterId = id;
      if (resume && ref) {
        stopInternal({ keepElement: true });
        save();
        playFromAyah(ref.surah, ref.ayah, ref.page);
      } else {
        stop();
        save();
      }
    },
    setRepeatMode(mode) {
      if (!['off', 'ayah3', 'ayahInf', 'page', 'spread', 'range'].includes(mode)) return;
      state.repeatMode = mode;
      if (mode !== 'range') state.hifzRange = null;
      repetitions = 0;
      lastWarmedUrl = null;
      const ref = state.playingAyah || state.activeAyah;
      freezeRepeat(ref);
      if (hasLoadedTrack && ref) warmAudio(ref);
      notify();
    },
    setHifzRange(startRef, endRef) {
      if (!startRef || !endRef) { state.hifzRange = null; if (state.repeatMode === 'range') state.repeatMode = 'off'; notify(); return; }
      const sv = startRef.verseId || data.surahAyahToVerseId(startRef.surah, startRef.ayah);
      const ev = endRef.verseId || data.surahAyahToVerseId(endRef.surah, endRef.ayah);
      if (!sv || !ev || ev < sv) return;
      state.hifzRange = { startVid: sv, endVid: ev, startRef: copyRef(startRef), endRef: copyRef(endRef) };
      state.repeatMode = 'range';
      repetitions = 0;
      lastWarmedUrl = null;
      notify();
      playFromAyah(startRef.surah, startRef.ayah, startRef.page);
    },
    clearHifzRange() {
      state.hifzRange = null;
      if (state.repeatMode === 'range') state.repeatMode = 'off';
      notify();
    },
    setTheme,
    cycleTheme,
    toggleNightMode() { setTheme(state.theme === 'night' ? 'day' : 'night'); },
    playFromAyah, playInBackground, readerPlace,
    playCurrentSpread,
    resumeAudio,
    togglePlay,
    stop,
    nextAyah: (play) => step(1, play != null ? !!play : wantsPlay(), false),
    prevAyah: (play) => step(-1, play != null ? !!play : wantsPlay(), false),
    subscribe(fn) {
      listeners.add(fn);
      fn(Object.assign({}, state));
      return () => listeners.delete(fn);
    }
  };
  /* ── v6.1 · Page loader, timeout error state and Retry (visual state only) ──────────────────────────
     The book used to stay as two blank cream pages while page data or images were slow or unreachable.
     #m-loadstate (index.html) now says so, and after LOAD_TIMEOUT_MS offers a Retry button. */
  const LOAD_TIMEOUT_MS = 10000;
  let loadTimer = null, loadMode = '', loadNavigation = 0;
  /** UI text in the current language; ar/en are fallbacks when i18n.js is not loaded. */
  function loadText(key, ar, en, vars) {
    const i18n = window.IslamicI18n;
    const v = i18n && typeof i18n.t === 'function' ? i18n.t(key, vars) : '';
    if (v && v !== key) return v;
    const text = (document.documentElement.lang || 'ar') === 'ar' ? ar : en;
    return vars ? text.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : text;
  }
  function showLoadState(mode) {
    const box = document.getElementById('m-loadstate');
    const book = document.getElementById('book');
    if (!box || !book) return;
    if (mode !== 'loading' && loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
    if (mode === loadMode) return;
    loadMode = mode;
    box.hidden = !mode;
    box.dataset.state = mode;
    book.classList.toggle('is-waiting', mode === 'loading');
    book.classList.toggle('is-failed', mode === 'error');
    const retry = document.getElementById('mls-retry');
    if (retry) retry.hidden = mode !== 'error';
    const app = window.__ISLAMIC_APP__;
    if (mode) {
      const title = document.getElementById('mls-title'), sub = document.getElementById('mls-sub'), txt = document.getElementById('mls-retry-txt');
      if (title) title.textContent = mode === 'error'
        ? loadText('mushaf.loadError', 'تعذّر تحميل صفحات المصحف', 'The Mushaf pages could not be loaded')
        : loadText('mushaf.loading', 'جارٍ تحميل صفحات المصحف…', 'Loading the Mushaf pages…');
      if (sub) sub.textContent = mode === 'error'
        ? loadText('mushaf.loadErrorSub', 'تحقّق من اتصال الإنترنت ثم أعد المحاولة', 'Check the internet connection, then try again')
        : loadText('mushaf.loadingSub', 'قد يستغرق ذلك لحظات مع الاتصال البطيء', 'This can take a moment on a slow connection');
      if (txt) txt.textContent = loadText('mushaf.retry', 'إعادة المحاولة', 'Try again');
      if (app && app.v53 && retry && !retry._icons) { app.v53.hydrateIcons(box); retry._icons = true; }
    }
    if (app && app.v53) app.v53.invalidateFocus();
    if (mode === 'error' && app && app.v54 && retry) {
      const cur = app.v54.focused();
      if (!cur || cur === book) app.v54.setFocus(retry, { noScroll: true });
    } else if (app && app.v54 && retry && app.v54.focused() === retry) {
      app.v54.setFocus(book, { noScroll: true });
    }
  }
  function syncLoadState() {
    const room = document.getElementById('room-mushaf');
    if (!room || !room.classList.contains('is-active')) { showLoadState(''); return; }
    if (loadNavigation !== navigation) {
      loadNavigation = navigation;
      if (loadTimer) { clearTimeout(loadTimer); loadTimer = null; }
      if (loadMode === 'error' && !state.pageError) showLoadState('');
    }
    if (isPhoneTextRenderer()) {
      const hasTextPage = !!room.querySelector('#page-right .phone-page .ayah-poly');
      if (!state.loading && state.pageError) { showLoadState('error'); return; }
      if (hasTextPage && state.rightData && !state.loading) { showLoadState(''); return; }
      if (loadMode === 'error') return;
      const box = document.getElementById('m-loadstate');
      if (box) box.classList.toggle('is-soft', hasTextPage || !room.querySelector('#book .page.is-loading'));
      showLoadState('loading');
      if (!loadTimer) loadTimer = setTimeout(() => { loadTimer = null; if (loadMode === 'loading') showLoadState('error'); }, LOAD_TIMEOUT_MS);
      return;
    }
    let pending = false;
    room.querySelectorAll('#book .page img').forEach(img => {
      if (img.getAttribute('src') && !img.classList.contains('is-ready')) pending = true;
    });
    if (!state.loading && state.pageError) { showLoadState('error'); return; }
    if (!state.loading && !pending) { showLoadState(''); return; }
    if (loadMode === 'error') return;                       // stays until Retry or until the pages arrive
    // A page turn keeps the previous spread readable while the next one loads: hold the card back longer then (CSS).
    const box = document.getElementById('m-loadstate');
    if (box) box.classList.toggle('is-soft', !pending && !room.querySelector('#book .page.is-loading'));
    showLoadState('loading');
    if (!loadTimer) loadTimer = setTimeout(() => { loadTimer = null; if (loadMode === 'loading') showLoadState('error'); }, LOAD_TIMEOUT_MS);
  }
  function retrySpread() {
    const target = state.pendingTarget || state.rightPage || state.savedPage || 1;
    const ref = state.pendingTarget ? null : state.activeAyah;
    const selection = pendingSelection || { pick: ref ? rows => rows.find(v => v.verseId === ref.verseId) : null };
    const single = isSinglePage();
    const right = single || target % 2 ? target : target - 1;
    // Images can fail after both pages have been committed. Keep their metadata,
    // selection and bookmark even if the bridge has since gone offline.
    if (!state.pendingTarget && state.rightData && !isPhoneTextRenderer()) {
      document.querySelectorAll('#book .page img').forEach(img => {
        const src = img.getAttribute('src');
        if (src && !img.classList.contains('is-ready')) {
          const page = [state.rightData, state.leftData].find(p => p && p.fallbackImageUrl === src);
          img.dataset.fb = '';
          img.src = page && page.imageUrl || src;
        }
      });
      showLoadState('');
      syncLoadState();
      return Promise.resolve(true);
    }
    // Replace timed-out promises, but retain the successful half of a spread.
    if (!getCachedPage(right)) pages.delete(right);
    if (!single && !getCachedPage(right + 1)) pages.delete(right + 1);
    state.error = null;
    showLoadState('');
    const opts = Object.assign({}, selection, { force: true, keepWhileLoading: !!state.rightData && !isPhoneTextRenderer() });
    return spread(target, opts).then(ok => { syncLoadState(); return ok; });
  }
  function initLoadStateUi() {
    if (typeof MutationObserver === 'function') {
      const modeObserver = new MutationObserver(syncPageMode);
      modeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    } else if (window.addEventListener) {
      window.addEventListener('resize', () => setTimeout(syncPageMode, 0));
    }
    const room = document.getElementById('room-mushaf'), book = document.getElementById('book');
    if (!room || !book || typeof MutationObserver !== 'function') return;
    listeners.add(syncLoadState);
    const obs = new MutationObserver(syncLoadState);
    obs.observe(book, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    obs.observe(room, { attributes: true, attributeFilter: ['class'] });
    let tries = 0;
    (function register() {
      const app = window.__ISLAMIC_APP__;
      if (app && app.v53) app.v53.registerActions({ mushafRetry: () => { retrySpread(); } });
      else if (++tries < 80) setTimeout(register, 250);
    })();
    syncLoadState();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initLoadStateUi);
  else initLoadStateUi();
})();
