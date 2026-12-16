(function () {
  'use strict';
  let sleepMinutes = 0;
  let sleepEndsAt = 0;
  let sleepRemainingSec = 0;
  let sleepTimeout = null;
  let sleepInterval = null;
  let sleepEndOfSurah = false;
  let currentReciter = null;
  let currentSurahNum = 0;
  let currentRadioId = '';
  let labelFormatters = {};
  let currentRadio = null;
  let autoContinue = true;
  // v5.3: local Quran tracks ({provider, key}); provider = { resolve(key), step(key, delta, wrap) } from local-quran.js
  let currentLocal = null;
  // v5.3: page-only URLs (blob:) can't be handed to the native player, so such a session plays in the <audio> element
  let forceElement = false;
  /** v5.4: extra fields for the native /api/audio/play of this session (a USB track's id), or null. */
  let nativeExtra = null;
  // v5.3: gentle fade-in (Suhoor alarm); armed by setNextFadeIn() and applied by the next start()
  let pendingFadeMs = 0;
  let fadeTimer = null;
  const FADE_FLOOR = 0.04;
  // v5.3: "End of surah" browser fallback — one end per playback, even when both 'ended' and the watchdog see it
  let endTimer = null;
  let endHandledToken = -1;
  let endArmedAt = 0;
  const END_EPSILON_SEC = 0.35;
  const END_GRACE_MS = 4000;

  const idle = () => ({active:false,playing:false,loading:false,mode:null,title:'',subtitle:'',error:null,radioId:'',surahNum:0,localKey:'',sleepRemainingSec,sleepEndOfSurah});
  const RETRY_DELAYS = [350, 700, 1200];
  const STALL_TIMEOUT_MS = 18000;
  const RADIO_BACKOFF_MS = [5000, 15000, 30000, 60000];
  const RADIO_MAX_RETRIES = 8;
  const RADIO_STABLE_MS = 20000;
  const NATIVE_LOADING_WATCHDOG_MS = 20000;

  let state = idle();
  let sharedEl = null;
  let owner = null;
  let attempt = 0;
  let activeUrls = [];
  let urlIndex = 0;
  let retryTimer = null;
  let stallTimer = null;
  let radioReconnectTimer = null;
  let radioStableTimer = null;
  let radioRetryCount = 0;
  let nativeLoadingTimer = null;
  let stallReconnected = false;
  let nativeToken = 0;
  let nativePaused = false;
  const listeners = new Set();

  function useNative() {
    return !!(window.TvBridge && typeof window.TvBridge.hasNativeAudio === 'function' && window.TvBridge.hasNativeAudio());
  }
  /** Whether this playback session goes through the native player (never for page-only blob: URLs). */
  function sessionNative() {
    return !forceElement && useNative();
  }

  function cancelFade(restore) {
    if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = null; }
    if (restore) {
      const el = sharedEl || document.getElementById('tvAudio');
      if (el) { try { el.volume = 1; } catch (_) {} }
    }
  }
  function beginFade(el, ms) {
    cancelFade(false);
    const startAt = Date.now();
    const dur = Math.max(1000, ms | 0);
    try { el.volume = FADE_FLOOR; } catch (_) {}
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (Date.now() - startAt) / dur);
      // ease-in: very soft at first, full volume at the end of the ramp
      const v = FADE_FLOOR + (1 - FADE_FLOOR) * k * k;
      try { el.volume = Math.max(0, Math.min(1, v)); } catch (_) {}
      if (k >= 1) cancelFade(false);
    }, 250);
  }

  function nextNativeToken() {
    return (window.TvBridge && typeof window.TvBridge.nextAudioToken === 'function')
      ? window.TvBridge.nextAudioToken()
      : ++attempt;
  }

  function publish(change) {
    state = Object.assign({}, state, change);
    listeners.forEach(fn => fn(Object.assign({}, state)));
  }

  function getElement() {
    if (sharedEl && sharedEl.isConnected) return sharedEl;
    sharedEl = document.getElementById('tvAudio');
    if (!sharedEl) {
      sharedEl = document.createElement('audio');
      sharedEl.id = 'tvAudio';
      sharedEl.preload = 'none';
      sharedEl.setAttribute('playsinline', '');
      if (document.body) document.body.appendChild(sharedEl);
    }
    return sharedEl;
  }

  function clearTimers() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
    if (radioReconnectTimer) { clearTimeout(radioReconnectTimer); radioReconnectTimer = null; }
    if (radioStableTimer) { clearTimeout(radioStableTimer); radioStableTimer = null; }
    if (nativeLoadingTimer) { clearTimeout(nativeLoadingTimer); nativeLoadingTimer = null; }
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
  }

  function detachHandlers(el) {
    if (!el) return;
    el.onplaying = el.onwaiting = el.onended = el.onerror = el.onpause = el.ontimeupdate = null;
  }

  function claim(newOwner) {
    ++attempt;
    nativeToken = 0;
    nativePaused = false;
    radioRetryCount = 0;
    clearTimers();
    cancelFade(true);
    forceElement = false;
    currentLocal = null;
    const el = getElement();
    detachHandlers(el);
    owner = newOwner || 'external';
    activeUrls = [];
    urlIndex = 0;
    stallReconnected = false;
    el.pause();
    return el;
  }

  function releaseElement() {
    const shouldStopNative = useNative() && !!(owner || nativeToken || state.active);
    ++attempt;
    nativeToken = 0;
    nativePaused = false;
    radioRetryCount = 0;
    clearTimers();
    cancelFade(true);
    forceElement = false;
    const el = getElement();
    detachHandlers(el);
    owner = null;
    activeUrls = [];
    urlIndex = 0;
    stallReconnected = false;
    el.pause();
    el.removeAttribute('src');
    el.load();
    if (shouldStopNative && window.TvBridge && typeof window.TvBridge.audioStop === 'function') {
      window.TvBridge.audioStop().catch(() => {});
    }
  }

  function normalizeUrls(urlList) {
    const raw = Array.isArray(urlList) ? urlList : [urlList];
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const u = typeof raw[i] === 'string' ? raw[i].trim() : '';
      if (u && out.indexOf(u) === -1) out.push(u);
    }
    return out;
  }

  function armStallWatchdog(token) {
    if (stallTimer) { clearTimeout(stallTimer); stallTimer = null; }
    if (state.mode !== 'radio' || owner !== 'audio') return;
    stallTimer = setTimeout(() => {
      stallTimer = null;
      if (token !== attempt || owner !== 'audio') return;
      const el = getElement();
      if (!el.paused && state.playing && !state.loading) return;
      console.warn('[AudioEngine] live radio stall timeout (18s):', {
        url: activeUrls[urlIndex],
        readyState: el.readyState,
        networkState: el.networkState
      });
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      if (urlIndex + 1 < activeUrls.length) {
        urlIndex++;
        stallReconnected = false;
        console.warn('[AudioEngine] advancing to fallback URL:', activeUrls[urlIndex]);
        loadCurrentUrl(token);
      } else if (!stallReconnected) {
        stallReconnected = true;
        console.warn('[AudioEngine] reconnecting stalled radio once:', activeUrls[urlIndex]);
        loadCurrentUrl(token);
      } else {
        publish({playing:false,loading:false,error:'تعذر تحميل البث المباشر'});
      }
    }, STALL_TIMEOUT_MS);
  }

  function fallbackOrFail(token, message, allowReconnectOnce) {
    if (token !== attempt || owner !== 'audio') return;
    clearTimers();
    if (urlIndex + 1 < activeUrls.length) {
      urlIndex++;
      stallReconnected = false;
      console.warn('[AudioEngine] advancing to fallback URL:', activeUrls[urlIndex]);
      loadCurrentUrl(token);
    } else if (state.mode === 'radio' && scheduleRadioReconnect(token, false)) {
      return;
    } else if (allowReconnectOnce && !stallReconnected) {
      stallReconnected = true;
      console.warn('[AudioEngine] reconnecting stream once:', activeUrls[urlIndex]);
      loadCurrentUrl(token);
    } else if (state.mode === 'surah' && sleepEndOfSurah) {
      // "End of surah" is armed and the surah can't go on: treat it as the end, so the household still gets
      // its quiet screen instead of a stuck error with the timer silently armed for the next recitation.
      console.warn('[AudioEngine] surah failed while "end of surah" was armed; ending now');
      triggerSleepEnd();
    } else {
      publish({playing:false,loading:false,error:message});
    }
  }

  /**
   * Single place a finished surah goes (element 'ended', the end watchdog, or the native player's 'ended'):
   * "End of surah" sleep first, then auto-continue (local tracks or the reciter's next surah), else stop.
   */
  function handleSurahEnded(token) {
    if (token === endHandledToken) return;
    endHandledToken = token;
    if (endTimer) { clearTimeout(endTimer); endTimer = null; }
    if (sleepEndOfSurah) {
      triggerSleepEnd();
      return;
    }
    if (autoContinue && currentLocal && currentLocal.provider) {
      const nextKey = safeStep(currentLocal.provider, currentLocal.key, 1, false);
      if (nextKey != null) { playLocal(currentLocal.provider, nextKey); return; }
      stop();
      return;
    }
    if (autoContinue && currentReciter && currentSurahNum) {
      const rec = currentReciter;
      const nextNum = currentSurahNum < 114 ? currentSurahNum + 1 : 1;
      playSurah(rec, nextNum);
      return;
    }
    stop();
  }

  /**
   * Browser fallback for "End of surah" (Android TV APK, Desktop, Extension, PWA — no companion): some
   * WebViews never fire 'ended' after a network hiccup at the tail, or stall a few hundred ms before the end.
   * While "End of surah" is armed we watch currentTime and keep a timer for the remaining duration, so the
   * stop happens cleanly at the end of this surah either way.
   */
  function watchSurahEnd(el, token) {
    if (!sleepEndOfSurah || state.mode !== 'surah' || token !== attempt || owner !== 'audio') return;
    const dur = el.duration;
    if (!isFinite(dur) || dur <= 0) return;
    const cur = el.currentTime || 0;
    if (el.ended || cur >= dur - END_EPSILON_SEC) {
      handleSurahEnded(token);
      return;
    }
    if (el.paused) return;
    const now = Date.now();
    if (endTimer && now - endArmedAt < 1000) return;
    endArmedAt = now;
    if (endTimer) clearTimeout(endTimer);
    const rate = el.playbackRate > 0 ? el.playbackRate : 1;
    const remainingMs = Math.max(0, (dur - cur) / rate * 1000);
    endTimer = setTimeout(() => {
      endTimer = null;
      if (token !== attempt || owner !== 'audio' || state.mode !== 'surah' || !sleepEndOfSurah) return;
      const d = el.duration;
      if (el.ended || (isFinite(d) && (el.currentTime || 0) >= d - 1.5)) handleSurahEnded(token);
    }, remainingMs + END_GRACE_MS);
  }

  function safeStep(provider, key, delta, wrap) {
    try {
      const k = provider && typeof provider.step === 'function' ? provider.step(key, delta, !!wrap) : null;
      return k == null || k === '' ? null : k;
    } catch (e) {
      console.warn('[AudioEngine] local step failed:', e);
      return null;
    }
  }

  function attachHandlers(el, token) {
    el.onplaying = () => {
      if (token !== attempt || owner !== 'audio') return;
      clearTimers();
      stallReconnected = false;
      publish({playing:true,loading:false,error:null});
      armRadioStableTimer(token);
    };
    el.onwaiting = () => {
      if (token !== attempt || owner !== 'audio' || el.paused) return;
      publish({loading:true});
      if (state.mode === 'radio') armStallWatchdog(token);
    };
    el.onpause = () => {
      if (token !== attempt || owner !== 'audio' || retryTimer) return;
      clearTimers();
      publish({playing:false,loading:false});
    };
    el.onerror = () => {
      if (token !== attempt || owner !== 'audio') return;
      const mediaErr = el.error;
      console.warn('[AudioEngine] element error:', {
        code: mediaErr && mediaErr.code,
        message: mediaErr && mediaErr.message,
        url: activeUrls[urlIndex]
      });
      fallbackOrFail(token, 'تعذر تحميل الصوت', false);
    };
    el.onended = () => {
      if (token !== attempt || owner !== 'audio') return;
      if (state.mode === 'radio') {
        console.warn('[AudioEngine] live radio stream ended:', { url: activeUrls[urlIndex] });
        fallbackOrFail(token, 'تعذر تحميل البث المباشر', true);
        return;
      }
      if (state.mode === 'surah') {
        handleSurahEnded(token);
        return;
      }
      stop();
    };
    el.ontimeupdate = () => {
      if (token !== attempt || owner !== 'audio' || state.mode !== 'surah' || !sleepEndOfSurah) return;
      watchSurahEnd(el, token);
    };
  }

  function tryPlay(el, token, retryIdx) {
    if (token !== attempt || owner !== 'audio') return;
    publish({loading:true,error:null});
    if (state.mode === 'radio') armStallWatchdog(token);
    const sourceIndex = urlIndex;
    Promise.resolve(el.play()).catch(err => {
      // An error event may already have moved this attempt to its fallback URL.
      if (token !== attempt || owner !== 'audio' || sourceIndex !== urlIndex) return;
      const mediaErr = el.error;
      console.warn('[AudioEngine] play() failed:', {
        name: err && err.name,
        message: err && err.message,
        code: mediaErr && mediaErr.code,
        url: activeUrls[urlIndex],
        retry: retryIdx
      });
      const retryable = !err || err.name === 'AbortError' || err.name === 'NotAllowedError';
      if (retryable && retryIdx < RETRY_DELAYS.length) {
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (token === attempt && owner === 'audio') tryPlay(el, token, retryIdx + 1);
        }, RETRY_DELAYS[retryIdx]);
        return;
      }
      fallbackOrFail(token, 'تعذر تشغيل الصوت', false);
    });
  }

  function loadCurrentUrl(token) {
    if (token !== attempt || owner !== 'audio') return;
    const url = activeUrls[urlIndex];
    if (!url) return;
    const el = getElement();
    clearTimers();
    detachHandlers(el);
    el.pause();
    el.preload = 'auto';
    // A looping element never fires 'ended' (the special-audio paths may have set it): surahs must end.
    el.loop = false;
    el.src = url;
    attachHandlers(el, token);
    tryPlay(el, token, 0);
  }

  function armRadioStableTimer(token) {
    if (radioStableTimer) { clearTimeout(radioStableTimer); radioStableTimer = null; }
    if (state.mode !== 'radio' || radioRetryCount === 0) return;
    radioStableTimer = setTimeout(() => {
      radioStableTimer = null;
      if (token === attempt && owner === 'audio' && state.playing && state.mode === 'radio') {
        radioRetryCount = 0;
      }
    }, RADIO_STABLE_MS);
  }

  function scheduleRadioReconnect(token, isNative) {
    if (token !== attempt || owner !== 'audio' || state.mode !== 'radio' || nativePaused || !activeUrls.length) return false;
    if (radioRetryCount >= RADIO_MAX_RETRIES) return false;
    const delay = RADIO_BACKOFF_MS[Math.min(radioRetryCount, RADIO_BACKOFF_MS.length - 1)];
    radioRetryCount++;
    clearTimers();
    console.warn('[AudioEngine] scheduling live radio reconnect #' + radioRetryCount + ' in ' + delay + 'ms');
    publish({playing:false,loading:true,error:null});
    radioReconnectTimer = setTimeout(() => {
      radioReconnectTimer = null;
      if (token !== attempt || owner !== 'audio' || state.mode !== 'radio' || nativePaused) return;
      if (isNative) {
        startNative(token);
      } else {
        urlIndex = 0;
        stallReconnected = false;
        loadCurrentUrl(token);
      }
    }, delay);
    return true;
  }

  function armNativeLoadingWatchdog(token, nTok) {
    if (nativeLoadingTimer) { clearTimeout(nativeLoadingTimer); nativeLoadingTimer = null; }
    if (!sessionNative() || owner !== 'audio') return;
    const base = window.TvBridge && window.TvBridge.companionBaseUrl;
    if (!base || typeof fetch !== 'function') return;
    nativeLoadingTimer = setTimeout(() => {
      nativeLoadingTimer = null;
      if (token !== attempt || owner !== 'audio' || nativeToken !== nTok || !state.loading) return;
      fetch(base + '/api/audio/status')
        .then(r => r.ok ? r.json() : null)
        .then(res => {
          if (token !== attempt || owner !== 'audio' || nativeToken !== nTok || !state.loading) return;
          const st = res && res.state;
          if (!st) return;
          if (st.token && st.token !== nTok) return;
          if (st.playing) {
            handleNativeEvent({ type: 'playing', token: nTok, url: st.url });
          } else if (st.paused) {
            handleNativeEvent({ type: 'paused', token: nTok, url: st.url });
          } else if (st.ended) {
            handleNativeEvent({ type: 'ended', token: nTok, url: st.url });
          } else if (st.error) {
            handleNativeEvent({ type: 'error', token: nTok, url: st.url, error: st.error });
          } else if (!st.token || st.stopped || (!st.loading && !st.playing && !st.paused)) {
            handleNativeEvent({ type: 'stopped', token: nTok });
          }
        })
        .catch(() => {});
    }, NATIVE_LOADING_WATCHDOG_MS);
  }

  function startNative(token) {
    if (token !== attempt || owner !== 'audio' || !activeUrls.length) return;
    clearTimers();
    nativePaused = false;
    const nTok = nextNativeToken();
    nativeToken = nTok;
    publish({loading:true,error:null});
    armNativeLoadingWatchdog(token, nTok);
    window.TvBridge.audioPlay(activeUrls, nTok, state.mode === 'radio', undefined, nativeExtra).catch(err => {
      if (token !== attempt || owner !== 'audio' || nativeToken !== nTok) return;
      console.warn('[AudioEngine] native audioPlay failed:', {
        message: err && err.message,
        urls: activeUrls
      });
      if (canFallBackToElement()) { nativeToElement(token); return; }
      if (state.mode === 'radio' && !nativePaused && scheduleRadioReconnect(token, true)) return;
      clearTimers();
      publish({
        playing:false,
        loading:false,
        error:state.mode === 'radio' ? 'تعذر تحميل البث المباشر' : 'تعذر تشغيل الصوت'
      });
    });
  }

  /** A local / USB track whose native playback failed can still play in the page's own <audio> element. */
  function canFallBackToElement() {
    return state.mode === 'surah' && !!currentLocal && !forceElement && activeUrls.length > 0;
  }
  /**
   * v5.4: native playback of a local / USB track failed (companion error, 415 for a non-MP3, network): quiet the
   * native player and continue the same track in the page's <audio> element instead of failing silently.
   */
  function nativeToElement(token) {
    if (token !== attempt || owner !== 'audio') return;
    console.warn('[AudioEngine] native playback failed for a local track; continuing in the page player');
    clearTimers();
    const hadNative = !!nativeToken;
    nativeToken = 0;
    nativePaused = false;
    forceElement = true;
    nativeExtra = null;
    if (hadNative && window.TvBridge && typeof window.TvBridge.audioStop === 'function') {
      window.TvBridge.audioStop().catch(() => {});
    }
    urlIndex = 0;
    stallReconnected = false;
    publish({ loading: true, error: null });
    loadCurrentUrl(token);
  }

  function handleNativeEvent(ev) {
    if (!ev) return;
    if (ev.type === 'sleep-ended') {
      sleepEndOfSurah = false;
      clearSleepTimer(true);
      publish({ sleepRemainingSec: 0, sleepEndOfSurah: false });
      return;
    }
    if (ev.type === 'sleep-update') {
      if (!sleepEndOfSurah && ev.remainingSec === 0 && sleepEndsAt > 0) {
        clearSleepTimer(true);
        publish({ sleepRemainingSec: 0 });
      }
      return;
    }
    if (owner !== 'audio' || !nativeToken || ev.token !== nativeToken) return;
    if (ev.type === 'playing') {
      clearTimers();
      stallReconnected = false;
      nativePaused = false;
      publish({playing:true,loading:false,error:null});
      armRadioStableTimer(attempt);
    } else if (ev.type === 'paused') {
      clearTimers();
      nativePaused = true;
      publish({playing:false,loading:false});
    } else if (ev.type === 'stopped') {
      clearTimers();
      nativeToken = 0;
      nativePaused = false;
      owner = null;
      activeUrls = [];
      urlIndex = 0;
      stallReconnected = false;
      radioRetryCount = 0;
      currentReciter = null;
      currentSurahNum = 0;
      currentRadioId = '';
      currentLocal = null;
      publish(idle());
    } else if (ev.type === 'ended') {
      if (state.mode === 'radio') {
        console.warn('[AudioEngine] native live radio stream ended:', { url: ev.url });
        if (!nativePaused && scheduleRadioReconnect(attempt, true)) return;
        clearTimers();
        publish({playing:false,loading:false,error:'تعذر تحميل البث المباشر'});
        return;
      }
      if (state.mode === 'surah') {
        handleSurahEnded(attempt);
        return;
      }
      stop();
    } else if (ev.type === 'error') {
      console.warn('[AudioEngine] native audio error:', ev);
      if (state.mode === 'radio' && !nativePaused && scheduleRadioReconnect(attempt, true)) return;
      if (canFallBackToElement()) { nativeToElement(attempt); return; }
      if (state.mode === 'surah' && sleepEndOfSurah) {
        triggerSleepEnd();
        return;
      }
      clearTimers();
      nativePaused = false;
      publish({
        playing:false,
        loading:false,
        error:state.mode === 'radio' ? 'تعذر تحميل البث المباشر' : 'تعذر تشغيل الصوت'
      });
    }
  }

  if (window.TvBridge && typeof window.TvBridge.onNativeAudioEvent === 'function') {
    window.TvBridge.onNativeAudioEvent(handleNativeEvent);
  }

  function stop() {
    currentRadio = null;
    currentReciter = null;
    currentSurahNum = 0;
    currentRadioId = '';
    currentLocal = null;
    if (state.mode === 'mushaf' && window.MushafEngine) return window.MushafEngine.stop();
    if (!state.active && !owner && !nativeToken) return;
    releaseElement();
    publish(idle());
  }

  function triggerSleepEnd() {
    sleepEndOfSurah = false;
    clearSleepTimer(true);
    publish({ sleepRemainingSec: 0, sleepEndOfSurah: false });
    stop();
    if (window.TvBridge && typeof window.TvBridge.setDisplayMode === 'function') {
      try { Promise.resolve(window.TvBridge.setDisplayMode(2)).catch(() => {}); } catch (_) {}
    } else if (window.TvBridge && typeof window.TvBridge.turnOffScreen === 'function') {
      try { Promise.resolve(window.TvBridge.turnOffScreen()).catch(() => {}); } catch (_) {}
    }
  }

  function clearSleepTimer(silent) {
    if (sleepTimeout) { clearTimeout(sleepTimeout); sleepTimeout = null; }
    if (sleepInterval) { clearInterval(sleepInterval); sleepInterval = null; }
    sleepMinutes = 0;
    sleepEndsAt = 0;
    sleepRemainingSec = 0;
    if (!silent) publish({ sleepRemainingSec: 0, sleepEndOfSurah });
  }

  function getSleepTimer() {
    if (sleepEndsAt > 0) {
      sleepRemainingSec = Math.max(0, Math.ceil((sleepEndsAt - Date.now()) / 1000));
    }
    return { minutes: sleepMinutes, remainingSec: sleepRemainingSec, endsAt: sleepEndsAt, endOfSurah: sleepEndOfSurah };
  }

  function getSleepMode() {
    const info = getSleepTimer();
    if (sleepEndOfSurah) {
      return { mode: 'surah', minutes: 0, remainingSec: 0, endOfSurah: true };
    }
    if (info.remainingSec > 0) {
      return { mode: 'minutes', minutes: info.minutes, remainingSec: info.remainingSec, endOfSurah: false };
    }
    return { mode: 'off', minutes: 0, remainingSec: 0, endOfSurah: false };
  }

  function setSleepEndOfSurah(enabled) {
    sleepEndOfSurah = !!enabled;
    if (sleepEndOfSurah) {
      clearSleepTimer(true);
      if (useNative() && window.TvBridge && typeof window.TvBridge.setSleepTimer === 'function') {
        try { Promise.resolve(window.TvBridge.setSleepTimer(0)).catch(() => {}); } catch (_) {}
      }
      publish({ sleepRemainingSec: 0, sleepEndOfSurah: true });
    } else {
      publish({ sleepEndOfSurah: false });
    }
    return getSleepMode();
  }

  function setSleepTimer(minutes) {
    const mins = Math.max(0, Math.trunc(Number(minutes) || 0));
    sleepEndOfSurah = false;
    if (useNative() && window.TvBridge && typeof window.TvBridge.setSleepTimer === 'function') {
      try { Promise.resolve(window.TvBridge.setSleepTimer(mins)).catch(() => {}); } catch (_) {}
    }
    if (!mins) {
      clearSleepTimer(false);
      return getSleepTimer();
    }
    if (sleepTimeout) { clearTimeout(sleepTimeout); sleepTimeout = null; }
    if (sleepInterval) { clearInterval(sleepInterval); sleepInterval = null; }
    sleepMinutes = mins;
    const durationMs = mins * 60000;
    sleepEndsAt = Date.now() + durationMs;
    sleepRemainingSec = Math.max(0, Math.ceil((sleepEndsAt - Date.now()) / 1000));
    publish({ sleepRemainingSec, sleepEndOfSurah: false });
    sleepTimeout = setTimeout(() => {
      sleepTimeout = null;
      triggerSleepEnd();
    }, durationMs);
    sleepInterval = setInterval(() => {
      const now = Date.now();
      const rem = Math.max(0, Math.ceil((sleepEndsAt - now) / 1000));
      sleepRemainingSec = rem;
      state.sleepRemainingSec = rem;
      if (now >= sleepEndsAt || rem <= 0) {
        triggerSleepEnd();
        return;
      }
      publish({ sleepRemainingSec: rem });
    }, 15000);
    return getSleepTimer();
  }

  function playSurah(reciter, num) {
    const surah = window.IslamicData.getSurahByNumber(num);
    if (surah && reciter) {
      currentLocal = null;
      currentReciter = reciter;
      currentSurahNum = Number(surah.num) || Number(num) || 0;
      currentRadioId = '';
      const labels = labelFormatters.surah ? labelFormatters.surah(currentSurahNum, reciter)
        : { title: 'سورة ' + surah.name, subtitle: reciter.name };
      start('surah', labels.title, labels.subtitle, reciter.mp3quranBase + String(surah.num).padStart(3, '0') + '.mp3');
    }
  }

  /**
   * v5.3: plays a local Quran track (folder / files / USB) as a 'surah', so the sleep timer, "End of surah",
   * pause/resume, Night Dim transport and auto-continue all behave exactly as for an online reciter.
   * provider.resolve(key) → { url, title, subtitle, surahNum, pageOnly, usbTrackId? }; page-only URLs (blob:, and
   * non-MP3 USB files) never go native; a USB MP3 goes native with its usbTrackId and falls back to the page player.
   */
  function playLocal(provider, key) {
    if (!provider || typeof provider.resolve !== 'function') return false;
    let tr = null;
    try { tr = provider.resolve(key); } catch (e) { console.warn('[AudioEngine] local resolve failed:', e); }
    if (!tr || !tr.url) return false;
    currentReciter = null;
    currentSurahNum = Number(tr.surahNum) || 0;
    currentRadioId = '';
    currentLocal = { provider: provider, key: key };
    start('surah', tr.title || '', tr.subtitle || '', tr.url, { forceElement: !!tr.pageOnly || /^blob:/i.test(tr.url), usbTrackId: tr.usbTrackId || '' });
    return true;
  }

  function stepSurah(delta) {
    const d = Number(delta) >= 0 ? 1 : -1;
    if (currentLocal && currentLocal.provider) {
      const k = safeStep(currentLocal.provider, currentLocal.key, d, true);
      if (k != null) playLocal(currentLocal.provider, k);
      return;
    }
    const rec = currentReciter || (window.IslamicData && window.IslamicData.RECITERS && window.IslamicData.RECITERS[0]);
    if (!rec) return;
    const base = currentSurahNum || 1;
    const nextNum = ((base - 1 + d + 114) % 114) + 1;
    playSurah(rec, nextNum);
  }

  function playRadio(radio) {
    if (!radio) return;
    const hour = new Date().getHours();
    const program = (radio.programs || []).filter(p => p.startHour <= hour).pop();
    const urls = (program && (program.urls || program.url)) || radio.urls || radio.url;
    if (!urls || (Array.isArray(urls) && !urls.length)) return;
    currentRadioId = radio.id || '';
    currentRadio = { radio, program };
    const labels = labelFormatters.radio ? labelFormatters.radio(radio, program)
      : { title: radio.name, subtitle: program ? program.title : radio.subtitle };
    start('radio', labels.title, labels.subtitle, urls);
  }

  // Refresh metadata without reloading the stream, changing the tuned programme, or resuming a paused track.
  function refreshLabels() {
    if (!state.active) return;
    if (state.mode === 'radio' && currentRadio && labelFormatters.radio) {
      publish(labelFormatters.radio(currentRadio.radio, currentRadio.program));
    } else if (state.mode === 'surah' && !currentLocal && labelFormatters.surah) {
      publish(labelFormatters.surah(currentSurahNum, currentReciter));
    }
  }

  function stepRadio(delta, stations) {
    const list = stations || (window.IslamicData && window.IslamicData.QURAN_RADIOS) || [];
    if (!list.length) return;
    const d = Number(delta) >= 0 ? 1 : -1;
    const curIdx = currentRadioId ? list.findIndex(r => r.id === currentRadioId) : -1;
    const nextIdx = curIdx >= 0 ? (curIdx + d + list.length) % list.length : (d >= 0 ? 0 : list.length - 1);
    playRadio(list[nextIdx]);
  }

  function start(mode, title, subtitle, urlList, opts) {
    const urls = normalizeUrls(urlList);
    if (!urls.length) return;
    if (state.mode === 'mushaf' && window.MushafEngine) {
      window.MushafEngine.stop({ keepElement: true });
    }
    const wasNativeSession = sessionNative() && !!(owner === 'audio' && (nativeToken || state.active));
    const token = ++attempt;
    nativeToken = 0;
    nativePaused = false;
    radioRetryCount = 0;
    clearTimers();
    const el = getElement();
    detachHandlers(el);
    el.pause();
    owner = 'audio';
    activeUrls = urls;
    urlIndex = 0;
    stallReconnected = false;
    forceElement = !!(opts && opts.forceElement);
    nativeExtra = (opts && opts.usbTrackId) ? { usbTrackId: String(opts.usbTrackId) } : null;
    // Leaving a native session for an element-only one (a local file): the native player must go quiet first.
    if (wasNativeSession && forceElement && window.TvBridge && typeof window.TvBridge.audioStop === 'function') {
      window.TvBridge.audioStop().catch(() => {});
    }
    if (mode !== 'surah') {
      currentReciter = null;
      currentSurahNum = 0;
      currentLocal = null;
      if (sleepEndOfSurah) sleepEndOfSurah = false;
    }
    if (mode !== 'radio') {
      currentRadio = null;
      currentRadioId = '';
    }
    const fadeMs = pendingFadeMs;
    pendingFadeMs = 0;
    cancelFade(false);
    try { el.volume = 1; } catch (_) {}
    publish({active:true,mode,title,subtitle,playing:false,loading:true,error:null,radioId:currentRadioId,surahNum:currentSurahNum,localKey:currentLocal ? String(currentLocal.key) : '',sleepRemainingSec,sleepEndOfSurah});
    if (sessionNative()) startNative(token);
    else {
      if (fadeMs > 0) beginFade(el, fadeMs);
      loadCurrentUrl(token);
    }
  }

  function togglePlay() {
    if (state.mode === 'mushaf' && window.MushafEngine) return window.MushafEngine.togglePlay();
    if (owner !== 'audio' || !activeUrls.length) return;
    if (sessionNative()) {
      if (state.playing) {
        clearTimers();
        radioRetryCount = 0;
        nativePaused = true;
        if (state.mode === 'radio') {
          nativeToken = 0;
          publish({playing:false,loading:false});
          window.TvBridge.audioStop().catch(() => {});
        } else {
          publish({playing:false,loading:false});
          window.TvBridge.audioPause().catch(() => {});
        }
      } else if (state.loading) {
        if (radioReconnectTimer) {
          clearTimers();
          radioRetryCount = 0;
          nativePaused = true;
          nativeToken = 0;
          publish({playing:false,loading:false,error:null});
          return;
        }
        // Ignore duplicate OK/Play presses while stream is still starting.
        return;
      } else if (state.mode === 'radio') {
        clearTimers();
        radioRetryCount = 0;
        stallReconnected = false;
        startNative(++attempt);
      } else if (nativePaused && nativeToken && !state.error) {
        const curTok = nativeToken;
        publish({loading:true,error:null});
        armNativeLoadingWatchdog(attempt, curTok);
        window.TvBridge.audioResume().catch(() => {
          if (owner === 'audio' && nativeToken === curTok) {
            stallReconnected = false;
            startNative(++attempt);
          }
        });
      } else {
        stallReconnected = false;
        startNative(++attempt);
      }
      return;
    }
    const el = getElement();
    if (state.playing || state.loading) {
      ++attempt;
      radioRetryCount = 0;
      nativePaused = true;
      clearTimers();
      // A paused fade-in resumes at full volume rather than staying whisper-quiet.
      cancelFade(true);
      el.pause();
      publish({playing:false,loading:false});
    } else {
      const token = ++attempt;
      radioRetryCount = 0;
      nativePaused = false;
      if (el.error || !el.src || state.mode === 'radio') {
        stallReconnected = false;
        loadCurrentUrl(token);
      } else {
        attachHandlers(el, token);
        tryPlay(el, token, 0);
      }
    }
  }

  window.AudioEngine = {
    getElement,
    claim,
    releaseElement,
    playRadio,
    setLabelFormatters(formatters) { labelFormatters = formatters; },
    refreshLabels,
    playAdhan(title, urls, mode) { start(mode, title, '', urls, { forceElement: true }); },
    playSurah,
    playLocal,
    stepSurah,
    stepRadio,
    setAutoContinue(bool) { autoContinue = !!bool; },
    getAutoContinue() { return autoContinue; },
    setSleepTimer,
    getSleepTimer,
    setSleepEndOfSurah,
    getSleepMode,
    togglePlay,
    stop,
    /** v5.3: the next start() fades in from near-silence over ms (element playback; native plays at its volume). */
    setNextFadeIn(ms) { pendingFadeMs = Math.max(0, Math.min(120000, Number(ms) || 0)); },
    /** v5.3: the local-track provider now playing (or null), so local-quran.js can stop before revoking URLs. */
    getLocalProvider() { return currentLocal ? currentLocal.provider : null; },
    getState: () => Object.assign({}, state, {
      radioId: currentRadioId,
      surahNum: currentSurahNum,
      localKey: currentLocal ? String(currentLocal.key) : '',
      sleepRemainingSec: getSleepTimer().remainingSec,
      sleepEndOfSurah
    }),
    setExternalState(change) {
      if (owner === 'audio') {
        ++attempt;
        nativeToken = 0;
        nativePaused = false;
        radioRetryCount = 0;
        clearTimers();
        cancelFade(true);
        detachHandlers(getElement());
        activeUrls = [];
        urlIndex = 0;
        stallReconnected = false;
        forceElement = false;
      }
      if (change && change.mode !== 'radio') currentRadioId = '';
      if (change && change.mode !== 'surah') {
        currentReciter = null;
        currentSurahNum = 0;
        currentLocal = null;
        if (change.active && sleepEndOfSurah) sleepEndOfSurah = false;
      }
      if (change && !change.active && !change.mode) owner = null;
      else if (change && change.mode) owner = change.mode;
      publish(Object.assign({ radioId: currentRadioId, surahNum: currentSurahNum, sleepEndOfSurah }, change));
    },
    subscribe(fn) {
      listeners.add(fn);
      fn(Object.assign({}, state));
      return () => listeners.delete(fn);
    }
  };
})();
