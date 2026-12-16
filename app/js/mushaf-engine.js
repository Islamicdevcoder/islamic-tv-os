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

  const VALID_THEMES = ['day', 'lamp', 'night'];

  const state = {
    rightPage:1, leftPage:2, rightData:null, leftData:null, loading:false, playing:false,
    reciterId:'husary', activeAyah:null, playingAyah:null, repeatMode:'off', hifzRange:null,
    theme:'day', night:false, nightMode:false, tafsirOpen:false,
    surahLabel:'الفاتحة', juzNumber:1, savedPage:1, savedSurah:0, savedAyah:0, error:null, pendingTarget:null
  };

  let initTask, prefsTask = null, hasLoadedTrack = false, lastWarmedUrl = null, lastWarmedTafsirKey = '';
  let retryTimer = null, navigation = 0, session = 0, repetitions = 0;
  let spreadDebounceTimer = null, pendingSpreadPage = null, pendingSpreadDir = 1, lastSpreadTurnAt = 0;
  let nativeToken = 0, nativePaused = false, activeTrackRef = null;
  let playingBasmala = false, basmalaTargetRef = null;
  let saves = Promise.resolve();

  function copyRef(r) { return r ? Object.assign({}, r) : null; }

  function isRefOnSpread(ref, rp, lp) {
    if (!ref) return false;
    const r = rp != null ? rp : state.rightPage;
    const l = lp != null ? lp : state.leftPage;
    if (ref.page != null) return ref.page === r || ref.page === l;
    return verses().some(v => v.verseId === ref.verseId);
  }

  function applyTheme(t) {
    const valid = VALID_THEMES.includes(t) ? t : 'day';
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
    return (tv && typeof tv.nextAudioToken === 'function') ? tv.nextAudioToken() : (++session);
  }

  function notify() { listeners.forEach(fn => fn(Object.assign({}, state))); }

  let saveTimer = null, warmTimer = null;
  function flushSave() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    const ref = state.playingAyah || activeTrackRef;
    if (ref && ref.surah && ref.ayah) {
      state.savedSurah = Number(ref.surah) || 0;
      state.savedAyah = Number(ref.ayah) || 0;
      state.savedPage = ref.page || state.rightPage;
    } else {
      state.savedPage = state.rightPage;
    }
    const prefs = {
      page: state.savedPage,
      lastSurah: state.savedSurah || 0,
      lastAyah: state.savedAyah || 0,
      reciterId: state.reciterId,
      theme: state.theme,
      nightMode: state.nightMode,
      night: state.night
    };
    saves = saves.then(() => tv.storageSet('mushaf_prefs', prefs)).catch(() => {});
  }
  function save(immediate) {
    if (immediate) { flushSave(); return; }
    if (saveTimer) return;
    saveTimer = setTimeout(flushSave, 10000);
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.hidden && saveTimer) flushSave(); });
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
    if (!url) return;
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
      decodedImages.delete(decodedImages.keys().next().value);
    }
  }

  function clearImageCache() {
    if (warmTimer) { clearTimeout(warmTimer); warmTimer = null; }
    if (saveTimer) flushSave();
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
      if (!result.ok || !result.verses.length) throw new Error(loadText('mushaf.errPage', 'تعذر تحميل آيات الصفحة', "Couldn't load the ayahs of this page"));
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
    const targets = [];
    const metaOnly = [];
    if (dir < 0) {
      if (right - 2 >= 1) targets.push(right - 2, right - 1);
      if (right + 2 <= 603) metaOnly.push(right + 2, right + 3);
    } else {
      if (right + 2 <= 603) targets.push(right + 2, right + 3);
      if (right - 2 >= 1) metaOnly.push(right - 2, right - 1);
    }
    if (!targets.length && !metaOnly.length) return;
    warmTimer = setTimeout(() => {
      warmTimer = null;
      for (const n of targets) {
        getPage(n).then(v => {
          if (v && v.imageUrl) predecodeImage(v.imageUrl);
        }).catch(() => {});
      }
      for (const n of metaOnly) {
        if (!getCachedPage(n)) getPage(n).catch(() => {});
      }
    }, 320);
  }

  function verses() {
    const rows = [];
    for (const p of [state.rightData, state.leftData]) {
      if (p) for (const v of p.verses) rows.push(Object.assign({page:p.page}, v));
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
    tv.fetchTafsir(next.surah, next.ayah).catch(() => {});
  }

  function select(ref) {
    state.activeAyah = ref || null;
    if (ref) {
      state.surahLabel = ref.surahName;
      state.juzNumber = data.JUZ_START_VERSE_IDS.filter(id => id <= ref.verseId).length;
      warmTafsir(ref);
    }
  }

  function cancelPendingSpread() {
    if (spreadDebounceTimer) {
      clearTimeout(spreadDebounceTimer);
      spreadDebounceTimer = null;
    }
    pendingSpreadPage = null;
    state.pendingTarget = null;
  }

  function clearRetryTimer() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
  }

  function detachHandlers(el) {
    if (!el) return;
    el.onended = el.onerror = el.onplaying = el.onwaiting = el.onpause = null;
  }

  function external(loading = false, error = null) {
    const ref = state.playingAyah || activeTrackRef || state.activeAyah;
    player.setExternalState({
      active:true, mode:'mushaf', playing:state.playing, loading, error,
      title:ref ? loadText('lq.surah', 'سورة {name}', 'Surah {name}', { name: ref.surahName }) + ' · ' + loadText('mushaf.ayahN', 'الآية {n}', 'Ayah {n}', { n: ref.ayah }) : loadText('mushafTitle', 'مصحف الحفظ الميسر', 'Easy Memorization Mushaf'),
      subtitle:reciter().name
    });
  }

  function stopInternal(opts) {
    ++session;
    nativeToken = 0;
    nativePaused = false;
    activeTrackRef = null;
    playingBasmala = false;
    basmalaTargetRef = null;
    state.playingAyah = null;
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

  function own() {
    const token = ++session;
    nativeToken = 0;
    nativePaused = false;
    clearRetryTimer();
    const prev = player.getState();
    if (prev && prev.active && prev.mode !== 'mushaf') {
      player.releaseElement();
    }
    const el = player.claim('mushaf');
    detachHandlers(el);
    state.playing = false;
    external(true);
    return token;
  }

  async function spread(page, opts) {
    const n = Math.min(604, Math.max(1, Math.trunc(Number(page)) || 1));
    const right = n % 2 ? n : n - 1;
    const left = right + 1;
    const seq = ++navigation;
    const force = opts === true || !!(opts && opts.force);
    const silent = !!(opts && opts.silent);
    const keepWhileLoading = !!(opts && opts.keepWhileLoading);
    const pick = opts && typeof opts.pick === 'function' ? opts.pick : null;

    if (!force && state.rightPage === right && state.rightData && state.leftData &&
        state.rightData.page === right && state.leftData.page === left) {
      const wasLoading = state.loading;
      cancelPendingSpread();
      state.loading = false;
      state.error = null;
      state.pendingTarget = null;
      if (pick) {
        const rows = verses();
        select(pick(rows) || rows[0]);
      }
      if (!silent || wasLoading) notify();
      return true;
    }

    const cachedR = !force ? getCachedPage(right) : null;
    const cachedL = !force ? getCachedPage(left) : null;
    if (cachedR && cachedL) {
      cancelPendingSpread();
      Object.assign(state, {
        rightPage:right, leftPage:left, rightData:cachedR, leftData:cachedL,
        juzNumber:data.JUZ_PAGES.filter(p => p <= n).length, loading:false, error:null, pendingTarget:null
      });
      const rows = verses();
      select((pick && pick(rows)) || rows.find(v => v.page === n) || rows[0]);
      save();
      if (!silent) notify();
      predecodeImage(cachedR.imageUrl);
      predecodeImage(cachedL.imageUrl);
      warmSpread(right, opts && opts.dir < 0 ? -1 : 1);
      return true;
    }

    if (keepWhileLoading) {
      pendingSpreadPage = right;
      state.pendingTarget = right;
      state.loading = true;
      state.error = null;
      notify();
    } else {
      pendingSpreadPage = null;
      Object.assign(state, {
        rightPage:right, leftPage:left, rightData:null, leftData:null, activeAyah:null,
        surahLabel:'', juzNumber:data.JUZ_PAGES.filter(p => p <= n).length, loading:true, error:null, pendingTarget:right
      });
      notify();
    }

    try {
      const [r, l] = await Promise.all([getPage(right), getPage(left)]);
      if (seq !== navigation) return false;
      if (pendingSpreadPage === right) pendingSpreadPage = null;
      Object.assign(state, {
        rightPage:right, leftPage:left, rightData:r, leftData:l,
        juzNumber:data.JUZ_PAGES.filter(p => p <= n).length, loading:false, error:null, pendingTarget:null
      });
      const rows = verses();
      select((pick && pick(rows)) || rows.find(v => v.page === n) || rows[0]);
      save();
      if (!silent) notify();
      predecodeImage(r.imageUrl);
      predecodeImage(l.imageUrl);
      warmSpread(right, opts && opts.dir < 0 ? -1 : 1);
      return true;
    } catch (err) {
      if (seq !== navigation) return false;
      if (pendingSpreadPage === right) pendingSpreadPage = null;
      state.loading = false;
      state.error = err.message;
      state.pendingTarget = null;
      notify();
      return false;
    }
  }

  async function goToPage(n) {
    cancelPendingSpread();
    const target = Math.min(604, Math.max(1, Math.trunc(Number(n)) || 1));
    await spread(target, { pick: rows => rows.find(v => v.page === target) || rows[0] });
  }

  function stepSpread(delta) {
    const now = Date.now();
    const rapid = !!spreadDebounceTimer || (now - lastSpreadTurnAt < 180);
    lastSpreadTurnAt = now;
    const baseRight = pendingSpreadPage != null ? pendingSpreadPage : state.rightPage;
    const target = Math.min(603, Math.max(1, baseRight + delta));
    if (target === baseRight && !spreadDebounceTimer) return;
    if (spreadDebounceTimer) {
      clearTimeout(spreadDebounceTimer);
      spreadDebounceTimer = null;
    }
    if (!rapid) {
      pendingSpreadPage = null;
      spread(target, { dir: delta, keepWhileLoading: true, pick: rows => rows.find(v => v.page === target) || rows[0] });
      return;
    }
    // Rapid turn: invalidate any in-flight spread immediately and debounce 120ms
    ++navigation;
    pendingSpreadPage = target;
    pendingSpreadDir = delta;
    Object.assign(state, {
      rightPage: target, leftPage: target + 1, rightData: null, leftData: null, activeAyah: null,
      surahLabel: '', juzNumber: data.JUZ_PAGES.filter(p => p <= target).length, loading: true, error: null, pendingTarget: target
    });
    notify();
    spreadDebounceTimer = setTimeout(() => {
      const dest = pendingSpreadPage, dir = pendingSpreadDir;
      spreadDebounceTimer = null;
      pendingSpreadPage = null;
      if (dest != null) spread(dest, { dir, pick: rows => rows.find(v => v.page === dest) || rows[0] });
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
      if (data.RECITERS.some(r => r.id === prefs.reciterId && r.everyayahFolder)) state.reciterId = prefs.reciterId;
      if (VALID_THEMES.includes(prefs.theme)) applyTheme(prefs.theme);
      else if (prefs.nightMode === true || prefs.night === true) applyTheme('night');
      else applyTheme('day');
      const saved = Math.min(604, Math.max(1, Math.trunc(Number(prefs.page)) || 1));
      const lastSurah = Math.max(0, Math.trunc(Number(prefs.lastSurah)) || 0);
      const lastAyah = Math.max(0, Math.trunc(Number(prefs.lastAyah)) || 0);
      state.savedPage = saved;
      state.savedSurah = lastSurah;
      state.savedAyah = lastAyah;
      if (!state.rightData && navigation === 0) {
        const right = saved % 2 ? saved : saved - 1;
        state.rightPage = right;
        state.leftPage = right + 1;
        state.surahLabel = surahLabelForPage(saved) || state.surahLabel;
        state.juzNumber = data.JUZ_PAGES.filter(p => p <= saved).length || 1;
      }
      notify();
      return { page: saved, lastSurah, lastAyah, reciterId: state.reciterId, theme: state.theme, surahLabel: state.surahLabel };
    })();
    return prefsTask;
  }

  function init() {
    if (!initTask) initTask = (async () => {
      const seq = navigation;
      const prefs = await loadPrefs();
      if (seq !== navigation) return;
      await goToPage((prefs && prefs.page) || state.savedPage || 1);
    })();
    return initTask;
  }

  function nextForPreload(ref) {
    if (!ref) return null;
    if (state.repeatMode === 'ayahInf' || (state.repeatMode === 'ayah3' && repetitions < 2)) return ref;
    const rows = verses();
    const vid = ref.verseId || data.surahAyahToVerseId(ref.surah, ref.ayah);
    if (state.repeatMode === 'range' && state.hifzRange && vid >= state.hifzRange.endVid) return state.hifzRange.startRef;
    if (state.repeatMode === 'page' && rows.length && vid === rows[rows.length - 1].verseId) return rows[0];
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

  function playError(err) {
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
    state.error = err || loadText('mushaf.errPlay', 'تعذر تشغيل تلاوة الآية', "Couldn't play this ayah's recitation");
    external(false, state.error);
    notify();
  }

  function attemptPlay(el, ref, token, retryIdx) {
    const current = () => token === session && hasLoadedTrack;
    if (!current()) return;
    Promise.resolve(el.play()).catch(err => {
      if (!current()) return;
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
      playError();
    });
  }

  async function advanceRecitation(ref, token) {
    if (token !== session || !ref) return;
    const wasOnPlayingSpread = isRefOnSpread(ref, state.rightPage, state.leftPage);
    const vid = ref.verseId || data.surahAyahToVerseId(ref.surah, ref.ayah);
    if (!vid) { stop(); return; }
    const nextSA = data.verseIdToSurahAyah(vid + 1);
    if (!nextSA) { stop(); return; }

    if (wasOnPlayingSpread) {
      const rows = verses();
      const inSpread = rows.find(v => v.verseId === vid + 1);
      if (inSpread) {
        start(inSpread, token, { fromAutoAdvance: true });
        return;
      }
      const target = state.rightPage + 2;
      if (target > 603) { stop(); return; }
      if (!await spread(target, { silent: true }) || token !== session) {
        if (token === session) playError(state.error);
        return;
      }
      const nextRows = verses();
      const nextRef = nextRows.find(v => v.verseId === vid + 1) || nextRows[0];
      if (nextRef) start(nextRef, token, { fromAutoAdvance: true });
      else stop();
      return;
    }

    // User browsed away from the reciting spread: advance in background without yanking viewed spread.
    let nextRef = null;
    const tryPage = async (p) => {
      if (!p || p < 1 || p > 604) return null;
      try {
        const pg = getCachedPage(p) || await getPage(p);
        if (!pg || !pg.verses) return null;
        const hit = pg.verses.find(v => v.verseId === vid + 1);
        return hit ? Object.assign({ page: p }, hit) : null;
      } catch (_) {
        return null;
      }
    };
    if (ref.page) {
      nextRef = await tryPage(ref.page);
      if (token !== session) return;
      if (!nextRef && ref.page < 604) {
        nextRef = await tryPage(ref.page + 1);
        if (token !== session) return;
      }
    }
    if (!nextRef) {
      const ch = data.getSurahByNumber(nextSA.surah);
      nextRef = {
        surah: nextSA.surah,
        ayah: nextSA.ayah,
        surahName: ch ? ch.name : '',
        verseId: vid + 1,
        page: ref.page || (ch ? ch.startPage : 1)
      };
    }
    if (token !== session) return;
    const nowOnSpread = isRefOnSpread(nextRef, state.rightPage, state.leftPage);
    start(nextRef, token, { fromAutoAdvance: true, background: !nowOnSpread });
  }

  function handleTrackEnded(ref, token, el) {
    if (token !== session || !hasLoadedTrack) return;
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
    const rows = verses();
    const onSpread = isRefOnSpread(ref, state.rightPage, state.leftPage);
    if (state.repeatMode === 'range' && state.hifzRange && ref.verseId >= state.hifzRange.endVid) {
      const target = state.hifzRange.startRef;
      if (target) { start(target, token, { fromAutoAdvance: true, skipBasmala: true }); return; }
    }
    if (state.repeatMode === 'page' && onSpread && rows.length && ref.verseId === rows[rows.length - 1].verseId) {
      start(rows[0], token, { fromAutoAdvance: true });
      return;
    }
    advanceRecitation(ref, token);
  }

  function handleNativeEvent(ev) {
    if (!ev || !nativeToken || ev.token !== nativeToken) return;
    if (ev.type === 'stopped') {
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
      clearRetryTimer();
      nativePaused = false;
      state.playing = true;
      state.error = null;
      external();
      notify();
    } else if (ev.type === 'paused') {
      nativePaused = true;
      state.playing = false;
      external();
      notify();
    } else if (ev.type === 'ended') {
      nativePaused = false;
      handleTrackEnded(ref, session, null);
    } else if (ev.type === 'error') {
      nativePaused = false;
      console.warn('[MushafEngine] native audio error:', {
        error: ev.error,
        url: ev.url,
        surah: ref.surah,
        ayah: ref.ayah
      });
      playError();
    }
  }

  if (tv && typeof tv.onNativeAudioEvent === 'function') {
    tv.onNativeAudioEvent(handleNativeEvent);
  }

  function start(ref, token, opts) {
    if (token !== session || !ref) return;
    opts = opts || {};
    const background = !!opts.background;
    state.playingAyah = copyRef(ref);
    if (ref.surah && ref.ayah) {
      state.savedSurah = Number(ref.surah) || 0;
      state.savedAyah = Number(ref.ayah) || 0;
      if (ref.page) state.savedPage = ref.page;
    }
    if (!background && isRefOnSpread(ref, state.rightPage, state.leftPage)) {
      select(ref);
    }
    save();
    state.error = null;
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
      const nextUrl = shouldBasmala ? ayahUrl : nextUrlForPreload(ref);
      tv.audioPlay([src], nTok, false, nextUrl).catch(err => {
        if (token !== session || nativeToken !== nTok || !hasLoadedTrack) return;
        console.warn('[MushafEngine] native audioPlay failed:', {
          message: err && err.message,
          src,
          surah: ref.surah,
          ayah: ref.ayah
        });
        playError();
      });
      return;
    }
    el.preload = 'auto';
    el.src = src;
    playTrack(ref, token, shouldBasmala ? ayahUrl : null);
  }

  function playTrack(ref, token, warmOverrideUrl) {
    const el = player.getElement();
    const current = () => token === session && hasLoadedTrack;
    state.playing = false;
    el.onplaying = () => {
      if (!current()) return;
      clearRetryTimer();
      state.playing = true;
      external();
      notify();
    };
    el.onwaiting = () => { if (current()) external(true); };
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
      playError();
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

  async function step(direction, play, fromEnd) {
    cancelPendingSpread();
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
        const token = ++session;
        const p = await locate(nextSA.surah, nextSA.ayah, token);
        if (token !== session || !p) return;
        await spread(p, {
          pick: r => r.find(v => v.surah === nextSA.surah && v.ayah === nextSA.ayah) || r[0]
        });
      }
      return;
    }

    if (!rows.length) return;
    let ref = index >= 0 ? rows[index + direction] : rows[direction > 0 ? 0 : rows.length - 1];
    const target = state.rightPage + 2 * direction;
    repetitions = 0;
    if (!ref && (target < 1 || target > 603)) { if (play) stop(); return; }
    const token = play ? own() : ++session;
    if (!ref) {
      if (!await spread(target, { silent: true }) || token !== session) {
        if (token === session && play) playError(state.error);
        return;
      }
      const next = verses();
      ref = direction > 0 ? next[0] : next[next.length - 1];
    }
    if (play) {
      playingBasmala = false;
      basmalaTargetRef = null;
      start(ref, token);
    } else {
      clearRetryTimer();
      playingBasmala = false;
      basmalaTargetRef = null;
      if (hasLoadedTrack) {
        if (useNative()) {
          nativeToken = 0;
          nativePaused = false;
          activeTrackRef = null;
          state.playingAyah = null;
          if (tv && typeof tv.audioStop === 'function') tv.audioStop().catch(() => {});
        } else {
          const el = player.getElement();
          detachHandlers(el);
          el.pause();
          state.playingAyah = null;
        }
        hasLoadedTrack = false;
      }
      state.playing = false;
      select(ref);
      if (player.getState().mode === 'mushaf') external();
      notify();
    }
  }

  async function locate(s, a, token) {
    const id = data.surahAyahToVerseId(s, a);
    const chapter = data.getSurahByNumber(s);
    let lo = chapter.startPage;
    const next = data.getSurahByNumber(chapter.num + 1);
    let hi = next ? next.startPage : 604;
    while (lo <= hi && token === session) {
      const p = Math.floor((lo + hi) / 2);
      const v = (await getPage(p)).verses;
      if (id < v[0].verseId) hi = p - 1;
      else if (id > v[v.length - 1].verseId) lo = p + 1;
      else return p;
    }
    return null;
  }

  async function playFromAyah(s, a, page) {
    cancelPendingSpread();
    const id = data.surahAyahToVerseId(s, a);
    if (!id) return;
    playingBasmala = false;
    basmalaTargetRef = null;
    const token = own();
    repetitions = 0;
    try {
      let ref = verses().find(v => v.verseId === id);
      if (!ref) {
        const p = page || await locate(s, a, token);
        if (token !== session) return;
        if (!p || !await spread(p, { silent: true })) throw new Error(loadText('mushaf.errAyahPage', 'تعذر تحميل صفحة الآية', "Couldn't load the page of this ayah"));
        if (token !== session) return;
        ref = verses().find(v => v.verseId === id);
      }
      if (!ref) throw new Error(loadText('mushaf.errFind', 'تعذر العثور على الآية في الصفحة', "Couldn't find the ayah on this page"));
      start(ref, token);
    } catch (err) {
      if (token === session) playError(err.message);
    }
  }

  async function playCurrentSpread() {
    playingBasmala = false;
    basmalaTargetRef = null;
    const token = own();
    repetitions = 0;
    if (!await spread(state.rightPage, { silent: true }) || token !== session) {
      if (token === session) playError(state.error);
      return;
    }
    start(verses()[0], token);
  }

  async function resumeAudio() {
    cancelPendingSpread();
    const prefs = await loadPrefs();
    const savedPage = (prefs && prefs.page) || state.savedPage || 1;
    const savedSurah = (prefs && prefs.lastSurah) || state.savedSurah || 0;
    const savedAyah = (prefs && prefs.lastAyah) || state.savedAyah || 0;
    playingBasmala = false;
    basmalaTargetRef = null;
    const token = own();
    repetitions = 0;
    try {
      if (savedSurah && savedAyah && data.surahAyahToVerseId(savedSurah, savedAyah)) {
        const ok = await spread(savedPage, { silent: true });
        if (token !== session) return;
        let ref = ok ? verses().find(v => v.surah === savedSurah && v.ayah === savedAyah) : null;
        if (!ref) {
          const p = await locate(savedSurah, savedAyah, token);
          if (token !== session) return;
          if (p && await spread(p, { silent: true })) {
            if (token !== session) return;
            ref = verses().find(v => v.surah === savedSurah && v.ayah === savedAyah);
          }
        }
        if (ref) {
          start(ref, token);
          return;
        }
      }
      const ok = await spread(savedPage, { silent: true });
      if (token !== session) return;
      if (!ok) throw new Error(state.error || loadText('mushaf.errMushaf', 'تعذر تحميل صفحة المصحف', "Couldn't load the Mushaf page"));
      const rows = verses();
      const first = rows.find(v => v.page === savedPage) || rows[0];
      if (!first) throw new Error(loadText('mushaf.errPage', 'تعذر تحميل آيات الصفحة', "Couldn't load the ayahs of this page"));
      start(first, token);
    } catch (err) {
      if (token === session) playError(err.message);
    }
  }

  async function returnToRecitation() {
    const ref = state.playingAyah || activeTrackRef;
    if (!ref) return;
    cancelPendingSpread();
    const p = ref.page || await locate(ref.surah, ref.ayah, session);
    if (!p) return;
    await spread(p, {
      pick: rows => rows.find(v => v.verseId === ref.verseId) ||
        rows.find(v => v.surah === ref.surah && v.ayah === ref.ayah) || rows[0]
    });
    const onSpread = verses().find(v => v.verseId === ref.verseId || (v.surah === ref.surah && v.ayah === ref.ayah));
    if (onSpread) {
      state.playingAyah = copyRef(onSpread);
      select(onSpread);
    }
    notify();
  }

  function wantsPlay() {
    const bar = player.getState();
    return bar.mode === 'mushaf' && (bar.playing || bar.loading);
  }

  function isPaused() {
    return hasLoadedTrack && !state.playing && player.getState().mode === 'mushaf' && (useNative() ? nativePaused : true);
  }

  function togglePlay() {
    const resumeRef = state.playingAyah || activeTrackRef;
    if (useNative()) {
      if (wantsPlay()) {
        if (!state.playing) return;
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
        external(true);
        notify();
        tv.audioResume().catch(() => {
          if (nativeToken === curTok && hasLoadedTrack) playFromAyah(ref.surah, ref.ayah, ref.page);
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
    const idx = VALID_THEMES.indexOf(state.theme);
    setTheme(VALID_THEMES[(idx + 1) % VALID_THEMES.length]);
  }

  window.MushafEngine = {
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
    nextSpread: () => stepSpread(2),
    prevSpread: () => stepSpread(-2),
    returnToRecitation,
    async goToSurah(n) {
      cancelPendingSpread();
      const chapter = data.getSurahByNumber(n);
      if (!chapter) return;
      await spread(chapter.startPage, {
        pick: rows => rows.find(row => row.surah === chapter.num && row.ayah === 1) ||
          rows.find(v => v.page === chapter.startPage) || rows[0]
      });
    },
    async goToJuz(n) {
      cancelPendingSpread();
      const page = data.JUZ_PAGES[n - 1];
      if (!page) return;
      await spread(page, {
        pick: rows => rows.find(v => v.verseId === data.JUZ_START_VERSE_IDS[n - 1]) ||
          rows.find(v => v.page === page) || rows[0]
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
      if (!['off', 'ayah3', 'ayahInf', 'page', 'range'].includes(mode)) return;
      state.repeatMode = mode;
      if (mode !== 'range') state.hifzRange = null;
      repetitions = 0;
      lastWarmedUrl = null;
      const ref = state.playingAyah || state.activeAyah;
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
    playFromAyah,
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
  let loadTimer = null, loadMode = '';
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
    } else if (!mode && app && app.v54 && retry && app.v54.focused() === retry) {
      app.v54.setFocus(book, { noScroll: true });
    }
  }
  function syncLoadState() {
    const room = document.getElementById('room-mushaf');
    if (!room || !room.classList.contains('is-active')) { showLoadState(''); return; }
    let pending = false;
    room.querySelectorAll('#book .page img').forEach(img => { if (!img.classList.contains('is-ready')) pending = true; });
    if (!state.loading && state.error) { showLoadState('error'); return; }
    if (!state.loading && !pending) { showLoadState(''); return; }
    if (loadMode === 'error') return;                       // stays until Retry or until the pages arrive
    // A page turn keeps the previous spread readable while the next one loads: hold the card back longer then (CSS).
    const box = document.getElementById('m-loadstate');
    if (box) box.classList.toggle('is-soft', !pending && !room.querySelector('#book .page.is-loading'));
    showLoadState('loading');
    if (!loadTimer) loadTimer = setTimeout(() => { loadTimer = null; if (loadMode === 'loading') showLoadState('error'); }, LOAD_TIMEOUT_MS);
  }
  function retrySpread() {
    const right = state.pendingTarget || state.rightPage || state.savedPage || 1;
    pages.delete(right);
    pages.delete(right + 1);
    document.querySelectorAll('#book .page img').forEach(img => {
      const src = img.getAttribute('src');
      if (src && !img.classList.contains('is-ready')) { img.dataset.fb = ''; img.src = src; }   // restart a failed image load
    });
    state.error = null;
    loadMode = '';
    syncLoadState();
    return spread(right, { force: true }).then(ok => { syncLoadState(); return ok; });
  }
  function initLoadStateUi() {
    const room = document.getElementById('room-mushaf'), book = document.getElementById('book');
    if (!room || !book || typeof MutationObserver !== 'function') return;
    listeners.add(syncLoadState);
    const obs = new MutationObserver(syncLoadState);
    obs.observe(book, { subtree: true, attributes: true, attributeFilter: ['class'] });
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
