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
  let autoContinue = true;

  const idle = () => ({active:false,playing:false,loading:false,mode:null,title:'',subtitle:'',error:null,radioId:'',surahNum:0,sleepRemainingSec,sleepEndOfSurah});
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
  }

  function detachHandlers(el) {
    if (!el) return;
    el.onplaying = el.onwaiting = el.onended = el.onerror = el.onpause = null;
  }

  function claim(newOwner) {
    ++attempt;
    nativeToken = 0;
    nativePaused = false;
    radioRetryCount = 0;
    clearTimers();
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
    } else {
      publish({playing:false,loading:false,error:message});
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
      if (state.mode === 'surah' && sleepEndOfSurah) {
        triggerSleepEnd();
        return;
      }
      if (state.mode === 'surah' && autoContinue && currentReciter && currentSurahNum) {
        const rec = currentReciter;
        const nextNum = currentSurahNum < 114 ? currentSurahNum + 1 : 1;
        playSurah(rec, nextNum);
        return;
      }
      stop();
    };
  }

  function tryPlay(el, token, retryIdx) {
    if (token !== attempt || owner !== 'audio') return;
    publish({loading:true,error:null});
    if (state.mode === 'radio') armStallWatchdog(token);
    Promise.resolve(el.play()).catch(err => {
      if (token !== attempt || owner !== 'audio') return;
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
    if (!useNative() || owner !== 'audio') return;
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
    window.TvBridge.audioPlay(activeUrls, nTok, state.mode === 'radio').catch(err => {
      if (token !== attempt || owner !== 'audio' || nativeToken !== nTok) return;
      console.warn('[AudioEngine] native audioPlay failed:', {
        message: err && err.message,
        urls: activeUrls
      });
      if (state.mode === 'radio' && !nativePaused && scheduleRadioReconnect(token, true)) return;
      clearTimers();
      publish({
        playing:false,
        loading:false,
        error:state.mode === 'radio' ? 'تعذر تحميل البث المباشر' : 'تعذر تشغيل الصوت'
      });
    });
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
      publish(idle());
    } else if (ev.type === 'ended') {
      if (state.mode === 'radio') {
        console.warn('[AudioEngine] native live radio stream ended:', { url: ev.url });
        if (!nativePaused && scheduleRadioReconnect(attempt, true)) return;
        clearTimers();
        publish({playing:false,loading:false,error:'تعذر تحميل البث المباشر'});
        return;
      }
      if (state.mode === 'surah' && sleepEndOfSurah) {
        triggerSleepEnd();
        return;
      }
      if (state.mode === 'surah' && autoContinue && currentReciter && currentSurahNum) {
        const rec = currentReciter;
        const nextNum = currentSurahNum < 114 ? currentSurahNum + 1 : 1;
        playSurah(rec, nextNum);
        return;
      }
      stop();
    } else if (ev.type === 'error') {
      console.warn('[AudioEngine] native audio error:', ev);
      if (state.mode === 'radio' && !nativePaused && scheduleRadioReconnect(attempt, true)) return;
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
    currentReciter = null;
    currentSurahNum = 0;
    currentRadioId = '';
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
      currentReciter = reciter;
      currentSurahNum = Number(surah.num) || Number(num) || 0;
      currentRadioId = '';
      start('surah', 'سورة ' + surah.name, reciter.name, reciter.mp3quranBase + String(surah.num).padStart(3, '0') + '.mp3');
    }
  }

  function stepSurah(delta) {
    const d = Number(delta) >= 0 ? 1 : -1;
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
    start('radio', radio.name, program ? program.title : radio.subtitle, urls);
  }

  function stepRadio(delta) {
    const list = (window.IslamicData && window.IslamicData.QURAN_RADIOS) || [];
    if (!list.length) return;
    const d = Number(delta) >= 0 ? 1 : -1;
    const curIdx = currentRadioId ? list.findIndex(r => r.id === currentRadioId) : -1;
    const nextIdx = curIdx >= 0 ? (curIdx + d + list.length) % list.length : (d >= 0 ? 0 : list.length - 1);
    playRadio(list[nextIdx]);
  }

  function start(mode, title, subtitle, urlList) {
    const urls = normalizeUrls(urlList);
    if (!urls.length) return;
    if (state.mode === 'mushaf' && window.MushafEngine) {
      window.MushafEngine.stop({ keepElement: true });
    }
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
    if (mode !== 'surah') {
      currentReciter = null;
      currentSurahNum = 0;
      if (sleepEndOfSurah) sleepEndOfSurah = false;
    }
    if (mode !== 'radio') {
      currentRadioId = '';
    }
    publish({active:true,mode,title,subtitle,playing:false,loading:true,error:null,radioId:currentRadioId,surahNum:currentSurahNum,sleepRemainingSec,sleepEndOfSurah});
    if (useNative()) startNative(token);
    else loadCurrentUrl(token);
  }

  function togglePlay() {
    if (state.mode === 'mushaf' && window.MushafEngine) return window.MushafEngine.togglePlay();
    if (owner !== 'audio' || !activeUrls.length) return;
    if (useNative()) {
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
    playSurah,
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
    getState: () => Object.assign({}, state, {
      radioId: currentRadioId,
      surahNum: currentSurahNum,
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
        detachHandlers(getElement());
        activeUrls = [];
        urlIndex = 0;
        stallReconnected = false;
      }
      if (change && change.mode !== 'radio') currentRadioId = '';
      if (change && change.mode !== 'surah') {
        currentReciter = null;
        currentSurahNum = 0;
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
