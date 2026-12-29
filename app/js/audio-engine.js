(function () {
  'use strict';
  // Shared by the player, local file/USB library and Desktop Studio.
  const BLOCKED_AUDIO_RE = /(?:\u0061\u006c?\u0061\u0066\u0061\u0073\u0079|\u0061\u0066\u0061\u0073[\u0069\u0079]|\u006d\u0069\u0073\u0068\u0061\u0072[\u0069\u0079]|\u0645\u0634\u0627\u0631\u064a|\u0627\u0644\u0639\u0641\u0627\u0633\u064a)/i;
  function isBlockedAudio(value) {
    let text;
    try { text = typeof value === 'string' ? value : JSON.stringify(value); }
    catch (_) { return true; }
    if (BLOCKED_AUDIO_RE.test(text)) return true;
    if (!text || text.indexOf('%') < 0) return false;
    // A literal percent in a title must not disable decoding of a separate URL.
    return BLOCKED_AUDIO_RE.test(text.replace(/(?:%[0-9a-f]{2})+/gi, part => {
      try { return decodeURIComponent(part); }
      catch (_) { return part; }
    }));
  }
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
  let visibleRadios = null; // () => the app's stations that are not hidden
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
  let pendingVolume = 1;
  let sourceVolume = 1; // what this source plays at once its fade ends (the Adhan has its own)
  let fadeTimer = null;
  const FADE_FLOOR = 0.04;
  // v5.3: "End of surah" browser fallback — one end per playback, even when both 'ended' and the watchdog see it
  let endTimer = null;
  let endHandledToken = -1;
  let endArmedAt = 0;
  const END_EPSILON_SEC = 0.35;
  const END_GRACE_MS = 4000;

  const idle = () => ({originRoom:'',nextItem:null,retryCount:0,retryAt:0,active:false,playing:false,loading:false,mode:null,title:'',subtitle:'',error:null,radioId:'',surahNum:0,localKey:'',sleepRemainingSec,sleepEndOfSurah});
  const RETRY_DELAYS = [350, 700, 1200];
  const STALL_TIMEOUT_MS = 15000;
  const RADIO_BACKOFF_MS = [5000, 15000, 30000, 60000];
  const RADIO_MAX_RETRIES = 8;
  const ONLINE_RETRY_GAP_MS = 5000;
  const ONLINE_ERROR_MS = 30000; // Android can report the lost stream this long after the network is back
  let lastOnlineAt = -Infinity;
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
  let nativeToken = 0;
  let nativeTrack = 0;
  let nativeRevision = 0;
  let nativePaused = false;
  const listeners = new Set();
  let suspended = null, session = null, sleepSession = null, sessionSeq = 0;
  const pageStartedAt = Date.now().toString(36);
  let recentStop = null, listeningOwner = false;
  let pendingStop = null;
  let resumeOffset = 0, lastWrite = 0, singleTimer = null, androidSession = 0;
  let externalProxyId = '', lastProxySig = '', lastMediaMetaSig = '', lastPosPush = 0;
  let proxyPause = '';
  const listeningKey = 'itv.lastListening';
  const ownershipKey = 'islamic-tv-audio';
  let channel, lastClaim = 0;
  const tabId = Math.random().toString(36).slice(2);
  function claimPlayback() {
    listeningOwner = true;
    recentStop = null;
    const message = { id: tabId, time: Math.max(Date.now(), lastClaim + 1) };
    lastClaim = message.time;
    try {
      if (channel) channel.postMessage(message);
      else localStorage.setItem(ownershipKey, JSON.stringify(message));
    } catch (_) {}
  }
  function otherPlayback(message) {
    if (!message || message.id === tabId || message.time < lastClaim ||
        (message.time === lastClaim && message.id < tabId)) return;
    lastClaim = message.time;
    listeningOwner = false;
    suspended = recentStop = null;
    if (state.mode === 'scholar' && window.ScholarLibraries && window.ScholarLibraries.pausePlayer) {
      window.ScholarLibraries.pausePlayer();
      return;
    }
    if (externalProxyId && proxyPause === 'focus') togglePlay('pause');
    if (!state.active || (!state.playing && !state.loading)) return;
    if (state.loading || state.mode === 'adhan') stop();
    else togglePlay();
  }
  try {
    if (typeof window.BroadcastChannel === 'function') {
      channel = new window.BroadcastChannel(ownershipKey);
      channel.onmessage = event => otherPlayback(event.data);
    }
  } catch (_) {}
  if (window.addEventListener) {
    window.addEventListener('storage', event => {
      if (event.key === ownershipKey) try { otherPlayback(JSON.parse(event.newValue)); } catch (_) {}
    });
    window.addEventListener('pagehide', () => remember(true));
    // The network is back: try now instead of waiting out a backoff or a spent
    // retry budget. An explicit Pause, a load already in flight and an unconfirmed
    // native stop are left alone, and a flapping connection gets one try per gap.
    let lastOnlineRetry = -Infinity;
    window.addEventListener('online', () => {
      lastOnlineAt = Date.now();
      if (!listeningOwner || Date.now() - lastOnlineRetry < ONLINE_RETRY_GAP_MS) return;
      let retried = false;
      if (state.mode === 'mushaf') {
        const mushaf = window.MushafEngine;
        retried = !!(mushaf && mushaf.networkRetry && mushaf.networkRetry());
      } else if (session && !session.pauseRequested && !session.retryStop && !nativePaused &&
          (radioReconnectTimer || (state.error && !state.loading))) {
        retried = retryNow();
      }
      if (retried) lastOnlineRetry = Date.now();
    });
    // Native LG playback has no HTML timeupdate event.
    setInterval(() => { if (nativeToken && state.playing) remember(false); }, 10000);
  }

  function offset() {
    if (!session || session.mode !== 'surah') return 0;
    if (androidSession || nativeToken) return session.position + (session.since ? (Date.now() - session.since) / 1000 : 0);
    return Math.max(0, resumeOffset || Number(getElement().currentTime) || 0);
  }
  function remember(force) {
    if (!listeningOwner) return;
    if (!session || !session.started || session.options.singleTrack || (!force && Date.now() - lastWrite < 5000)) return;
    const s = session;
    lastWrite = Date.now();
    try {
      localStorage.setItem(listeningKey, JSON.stringify({ source: s.local ? 'local' : s.mode,
        reciter: s.reciter ? s.reciter.id : '', surah: s.surah, offset: offset(),
        stationId: s.radio ? s.radio.id : '', title: s.title, originRoom: s.originRoom,
        localKey: s.local && s.local.key, identity: s.local && s.local.identity, updatedAt: lastWrite }));
    } catch (_) {}
  }
  function getLastListening() {
    try { return JSON.parse(localStorage.getItem(listeningKey) || 'null'); } catch (_) { return null; }
  }
  function resumeLastListening(stations) {
    const last = getLastListening(), data = window.IslamicData;
    if (!last) return false;
    const options = { originRoom: last.originRoom, offset: last.offset, queue: stations, nativeMedia: canDelegateNativeMedia() };
    if (last.source === 'local') {
      const provider = window.LocalQuran && window.LocalQuran.provider;
      const track = provider && provider.describe && provider.describe(last.localKey);
      return !!(track && track.identity && track.identity === last.identity && playLocal(provider, last.localKey, options));
    }
    if (last.source === 'radio') {
      if (last.originRoom === 'scholars' && window.ScholarLibraries && window.ScholarLibraries.getRadioStations) {
        options.queue = window.ScholarLibraries.getRadioStations();
      }
      const station = (options.queue || data.QURAN_RADIOS).find(r => r.id === last.stationId);
      if (station) playRadio(station, options);
      return !!station;
    }
    const reciter = data.RECITERS.find(r => r.id === last.reciter);
    if (!reciter || !data.getSurahByNumber(last.surah)) return false;
    playSurah(reciter, last.surah, options);
    return true;
  }
  /**
   * The stations Next and Previous go through: the list playback started with, less those hidden since. The station
   * playing now keeps its place, and a scholar's radio (its own list) is never dropped.
   */
  function radioQueue(stations) {
    const list = (session && session.options.queue) || stations || (session && session.queue) || [];
    if (!visibleRadios) return list;
    const shown = new Set(visibleRadios().map(r => r.id));
    return list.filter(r => r.originRoom === 'scholars' || r.id === currentRadioId || shown.has(r.id));
  }
  function nextItem() {
    if (!session || session.options.singleTrack) return null;
    if (session.local) {
      const p = session.local.provider, key = safeStep(p, session.local.key, 1, false);
      if (key == null) return null;
      try {
        const tr = p.describe ? p.describe(key) : p.resolve(key);
        return tr && { key, title: tr.title, surahNum: tr.surahNum };
      } catch (_) { return null; }
    }
    if (session.radio) {
      const list = radioQueue(), i = list.findIndex(r => r.id === session.radio.id);
      if (i < 0 || list.length < 2) return null;
      const station = list[(i + 1) % list.length];
      return { stationId: station.id, title: station.name };
    }
    const num = session.surah % 114 + 1;
    return { surahNum: num, title: window.IslamicData.getSurahByNumber(num).name };
  }

  function interruptionSnapshot() {
    if (state.mode === 'scholar' && window.ScholarLibraries && typeof window.ScholarLibraries.getPlaybackSnapshot === 'function') {
      const sp = window.ScholarLibraries.getPlaybackSnapshot();
      if (sp) return { mode: 'scholar', wasPlaying: !!(state.playing || state.loading), scholar: sp, sleepEndsAt };
    }
    const ref = state.mode === 'mushaf' && window.MushafEngine && window.MushafEngine.getState().playingAyah;
    if ((!ref && !session) || (session && session.options.singleTrack)) return null;
    // A loading stream still has a pending Play, including between attempts.
    // Leave Mushaf and scholar recovery to their own players.
    return { mode: state.mode, reciter: currentReciter, surah: currentSurahNum,
      time: offset(), stationId: currentRadioId, wasPlaying: state.playing || !!(session && state.loading), ref,
      place: ref && window.MushafEngine.readerPlace ? window.MushafEngine.readerPlace() : null,
      resumeRetry: radioRetryCount ? { count: radioRetryCount, at: state.retryAt } : null,
      session, sleepEndsAt, endOfSurah: sleepEndOfSurah || !!(session && session.pendingEndOfSurah) };
  }
  function suspendForAdhan(opts) {
    // The Android service already waits for its own Adhan. Reopening the
    // page after focus loss must not turn its temporary pause into Stop.
    if (opts && opts.phoneAdhan && (androidSession || externalProxyId || state.mode === 'scholar')) return null;
    if (opts && opts.companionAdhan && recentStop && Date.now() - recentStop.at < 10000 && !suspended) {
      suspended = recentStop.snapshot;
      recentStop = null;
    }
    if (suspended) return suspended;
    suspended = interruptionSnapshot();
    // A failed ayah must not retry over the Adhan when the network returns.
    if (state.mode === 'mushaf' && window.MushafEngine && window.MushafEngine.holdRetry) window.MushafEngine.holdRetry();
    // A pending ayah lookup has no track to resume, but must still be
    // cancelled before its late response can start playback over Adhan.
    if (!suspended && !(state.mode === 'mushaf' && state.loading)) return null;
    stopAllPlayback({ keepSuspended: true, companionAdhan: !!(opts && opts.companionAdhan) });
    return suspended;
  }
  // Explicit timer changes supersede a saved choice, without stopping Adhan or its resumed track.
  function replacePendingSleep(endsAt) {
    const saved = suspended || (recentStop && recentStop.snapshot);
    if (saved) {
      saved.endOfSurah = false;
      saved.sleepEndsAt = endsAt;
    }
    if (session) session.pendingEndOfSurah = false;
  }
  function resumeAfterAdhan() {
    // A page Adhan releases the element before the launcher runs its dua timer.
    // An earlier completion from a different interruption has no claim on it.
    if (state.mode === 'adhan' && (state.playing || state.loading)) return false;
    const saved = suspended;
    suspended = null;
    if (!saved || !saved.wasPlaying || (saved.sleepEndsAt && saved.sleepEndsAt <= Date.now())) return false;
    if (saved.mode === 'scholar' && saved.scholar && window.ScholarLibraries && typeof window.ScholarLibraries.resumeFromSnapshot === 'function') {
      return !!window.ScholarLibraries.resumeFromSnapshot(saved.scholar);
    }
    const s = saved.session;
    // Someone who turned the page during the dua keeps it, and the recitation continues behind it.
    if (saved.ref && saved.place != null && window.MushafEngine.readerPlace() !== saved.place) window.MushafEngine.playInBackground(saved.ref);
    else if (saved.ref) window.MushafEngine.playFromAyah(saved.ref.surah, saved.ref.ayah, saved.ref.page);
    else {
      const options = Object.assign({}, s.options, {
        offset: saved.time, endOfSurah: saved.endOfSurah, resumeRetry: saved.resumeRetry
      });
      if (s.local) {
        const info = s.local.provider.describe && s.local.provider.describe(s.local.key);
        if (s.local.identity && (!info || info.identity !== s.local.identity)) return false;
        return playLocal(s.local.provider, s.local.key, options);
      }
      if (s.radio) playRadio(s.radio, options);
      else playSurah(s.reciter, s.surah, options);
    }
    return true;
  }
  function stopAllPlayback(opts) {
    opts = opts || {};
    recentStop = null;
    if (!opts.keepSuspended) suspended = null;
    remember(true);
    if (singleTimer) { clearTimeout(singleTimer); singleTimer = null; }
    if (!opts.keepMushaf && window.MushafEngine && (owner === 'mushaf' || state.mode === 'mushaf')) {
      window.MushafEngine.stop({ keepElement: true });
    }
    if (!opts.keepScholar && window.ScholarLibraries && typeof window.ScholarLibraries.stopPlayer === 'function') {
      if (owner === 'scholar' || state.mode === 'scholar' || (typeof window.ScholarLibraries.isPlaying === 'function' && window.ScholarLibraries.isPlaying())) {
        try { window.ScholarLibraries.stopPlayer({ keepAudioState: true }); } catch (_) {}
      }
    }
    if (androidSession) {
      androidSession = 0;
      try { androidBridge().nativeMediaStop(); } catch (_) {}
    }
    stopAndroidExternalProxy();
    session = sleepSession = null;
    sleepEndOfSurah = false;
    resumeOffset = 0;
    const stopped = releaseElement(opts.companionAdhan || opts.pageOnly);
    if (!opts.replacing) {
      currentRadio = currentReciter = currentLocal = null;
      currentRadioId = '';
      currentSurahNum = 0;
      publish(idle());
    }
    return stopped;
  }
  function androidBridge() {
    const phone = window.IslamicAndroid;
    return phone && (phone.nativeMediaPlaySession || phone.nativeMediaPlay) ? phone : window.AndroidRemote;
  }
  function canDelegateNativeMedia() {
    const bridge = androidBridge();
    return !!bridge && (typeof bridge.nativeMediaPlaySession === 'function' || typeof bridge.nativeMediaPlay === 'function');
  }
  function canSkipCurrent() {
    if (!state.active) return false;
    if (state.mode === 'mushaf') return true;
    if (state.mode === 'radio') {
      return radioQueue().length > 1;
    }
    if (state.mode === 'surah') {
      if (session && session.options && session.options.singleTrack) return false;
      return true;
    }
    return false;
  }
  function resolveMediaArt(relPath) {
    try {
      const proto = window.location && window.location.protocol;
      if (proto === 'http:' || proto === 'https:') {
        return new URL(relPath, window.location.href).href;
      }
    } catch (_) {}
    return '';
  }
  function setMediaHandler(ms, action, fn) {
    const token = attempt;
    try {
      ms.setActionHandler(action, fn && (details => {
        if (token === attempt && state.active) fn(details);
      }));
    } catch (_) {}
  }
  function syncBrowserMediaSession() {
    if (state.mode === 'scholar') return;
    const ms = typeof navigator !== 'undefined' && navigator.mediaSession ? navigator.mediaSession : null;
    if (!ms) return;
    const eligible = !!(state.active && (state.mode === 'surah' || state.mode === 'radio' || state.mode === 'mushaf'));
    if (!eligible) {
      if (lastMediaMetaSig) {
        lastMediaMetaSig = '';
        try { ms.playbackState = 'none'; } catch (_) {}
        setMediaHandler(ms, 'play', null);
        setMediaHandler(ms, 'pause', null);
        setMediaHandler(ms, 'previoustrack', null);
        setMediaHandler(ms, 'nexttrack', null);
        setMediaHandler(ms, 'stop', null);
        setMediaHandler(ms, 'seekto', null);
      }
      return;
    }
    const title = state.title || 'القرآن الكريم';
    const artist = state.subtitle || 'Islamic TV OS';
    const album = state.mode === 'mushaf' ? 'مصحف الحفظ · Islamic TV OS'
      : state.mode === 'radio' ? 'إذاعات القرآن · Islamic TV OS'
      : 'القرآن الكريم · Islamic TV OS';
    const artRel = state.mode === 'mushaf' ? 'assets/img/cards/art-mushaf.webp' : 'assets/img/cards/art-reciter-majed.webp';
    const artSrc = resolveMediaArt(artRel);
    const metaSig = [state.mode, title, artist, album, artSrc].join('|');
    if (metaSig !== lastMediaMetaSig && typeof window.MediaMetadata === 'function') {
      try {
        const meta = { title: title, artist: artist, album: album };
        if (artSrc) meta.artwork = [{ src: artSrc, sizes: '512x512', type: 'image/webp' }];
        ms.metadata = new window.MediaMetadata(meta);
      } catch (_) {}
    }
    lastMediaMetaSig = metaSig;
    try { ms.playbackState = state.playing ? 'playing' : 'paused'; } catch (_) {}
    const skippable = canSkipCurrent();
    setMediaHandler(ms, 'play', () => togglePlay('play'));
    setMediaHandler(ms, 'pause', () => togglePlay('pause'));
    setMediaHandler(ms, 'stop', () => { stop(); });
    setMediaHandler(ms, 'previoustrack', skippable ? () => {
      if (state.mode === 'mushaf' && window.MushafEngine && typeof window.MushafEngine.prevAyah === 'function') {
        window.MushafEngine.prevAyah();
      } else if (state.mode === 'radio') {
        stepRadio(-1);
      } else if (state.mode === 'surah') {
        stepSurah(-1);
      }
    } : null);
    setMediaHandler(ms, 'nexttrack', skippable ? () => {
      if (state.mode === 'mushaf' && window.MushafEngine && typeof window.MushafEngine.nextAyah === 'function') {
        window.MushafEngine.nextAyah();
      } else if (state.mode === 'radio') {
        stepRadio(1);
      } else if (state.mode === 'surah') {
        stepSurah(1);
      }
    } : null);
    setMediaHandler(ms, 'seekto', state.mode === 'surah' && !androidSession && !sessionNative() ? (details) => {
      if (!details || !Number.isFinite(details.seekTime)) return;
      const el = getElement();
      if (el && Number.isFinite(el.duration) && el.duration > 0) {
        try { el.currentTime = Math.max(0, Math.min(el.duration, details.seekTime)); } catch (_) {}
        pushBrowserPositionState(el, true);
      }
    } : null);
  }
  function pushBrowserPositionState(el, force) {
    if (state.mode !== 'surah' || !el) return;
    const ms = typeof navigator !== 'undefined' && navigator.mediaSession ? navigator.mediaSession : null;
    if (!ms || typeof ms.setPositionState !== 'function') return;
    const now = Date.now();
    if (!force && now - lastPosPush < 2000) return;
    const dur = Number(el.duration);
    const pos = Number(el.currentTime) || 0;
    if (!Number.isFinite(dur) || dur <= 0) return;
    lastPosPush = now;
    try {
      ms.setPositionState({
        duration: dur,
        playbackRate: el.playbackRate > 0 ? el.playbackRate : 1,
        position: Math.max(0, Math.min(dur, pos))
      });
    } catch (_) {}
  }
  function stopAndroidExternalProxy() {
    if (!externalProxyId) return;
    const id = externalProxyId;
    externalProxyId = '';
    lastProxySig = '';
    const phone = window.IslamicAndroid;
    if (phone && typeof phone.nativeMediaStopExternal === 'function') {
      try { phone.nativeMediaStopExternal(id); } catch (_) {}
    }
  }
  function syncAndroidExternalProxy() {
    if (state.mode === 'scholar') return;
    const phone = window.IslamicAndroid;
    if (!phone || typeof phone.nativeMediaUpdateExternal !== 'function') return;
    // Online surah & radio use QuranMediaService's native MediaPlayer directly (androidSession).
    // Local files and Mushaf ayah recitations play in WebView <audio>, so mirror them via proxy mode.
    const needsProxy = !!(state.active && !androidSession && (state.mode === 'mushaf' || (state.mode === 'surah' && currentLocal)));
    if (!needsProxy) {
      stopAndroidExternalProxy();
      return;
    }
    if (!externalProxyId || state.playing || state.loading) proxyPause = '';
    if (!externalProxyId) externalProxyId = 'ae:' + tabId + ':' + (++sessionSeq);
    const el = sharedEl || document.getElementById('tvAudio');
    const posMs = el && Number.isFinite(el.currentTime) ? Math.round(Math.max(0, el.currentTime) * 1000) : 0;
    const durMs = el && Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : 0;
    const payload = {
      active: true,
      kind: state.mode === 'mushaf' ? 'mushaf' : 'local',
      sessionId: externalProxyId,
      title: state.title || 'القرآن الكريم',
      subtitle: state.subtitle || 'Islamic TV OS',
      playing: !!state.playing,
      buffering: !!state.loading,
      userPaused: proxyPause === 'user',
      canSkip: canSkipCurrent(),
      positionMs: posMs,
      durationMs: durMs
    };
    const sig = [payload.sessionId, payload.kind, payload.title, payload.subtitle, payload.playing, payload.buffering, payload.userPaused, payload.canSkip, Math.floor(durMs / 1000)].join('|');
    if (sig === lastProxySig) return;
    lastProxySig = sig;
    try { phone.nativeMediaUpdateExternal(JSON.stringify(payload)); } catch (_) {}
  }
  function syncExternalMediaEvent(ev) {
    if (!ev || ev.source !== 'proxy') return false;
    if (!externalProxyId || ev.sessionId !== externalProxyId) return false;
    if (!state.active || state.mode === 'scholar') return false;
    if (ev.type === 'remote-play') {
      // Only a transient pause from this proxy authorizes its automatic gain.
      if (ev.reason === 'focus-gain' && proxyPause !== 'focus') {
        // The service enters buffering before sending Play. Reconfirm Pause
        // if the command crossed a user decision on its way to the WebView.
        if (proxyPause === 'user') { lastProxySig = ''; syncAndroidExternalProxy(); }
        return false;
      }
      togglePlay('play');
      return true;
    }
    if (ev.type === 'remote-pause') {
      togglePlay('pause', ev.reason === 'focus-transient');
      return true;
    }
    if (ev.type === 'remote-stop') {
      externalProxyId = '';
      lastProxySig = '';
      stop();
      return true;
    }
    if (ev.type === 'next' || ev.type === 'prev' || ev.type === 'previous') {
      const delta = ev.type === 'next' ? 1 : -1;
      if (state.mode === 'mushaf' && window.MushafEngine) {
        if (delta > 0 && typeof window.MushafEngine.nextAyah === 'function') window.MushafEngine.nextAyah();
        else if (delta < 0 && typeof window.MushafEngine.prevAyah === 'function') window.MushafEngine.prevAyah();
      } else if (state.mode === 'radio') {
        stepRadio(delta);
      } else if (state.mode === 'surah') {
        stepSurah(delta);
      }
      return true;
    }
    if (ev.type === 'remote-seek' && Number.isFinite(ev.positionMs) && state.mode === 'surah') {
      const el = getElement();
      if (el && Number.isFinite(el.duration) && el.duration > 0) {
        try { el.currentTime = Math.max(0, Math.min(el.duration, ev.positionMs / 1000)); } catch (_) {}
      }
      return true;
    }
    return false;
  }
  function startAndroidMedia() {
    if (!session || currentLocal || !session.options.nativeMedia || !canDelegateNativeMedia()) return false;
    const bridge = androidBridge(), startMs = Math.round(resumeOffset * 1000);
    session.pauseRequested = false;
    try {
      if (typeof bridge.nativeMediaPlaySession === 'function') {
        const androidSessionId = tabId + ':' + attempt;
        androidSession = androidSessionId;
        bridge.nativeMediaPlaySession(JSON.stringify(activeUrls), state.title, state.subtitle, !!state.nextItem, startMs, androidSessionId);
      } else {
        androidSession = session.id;
        bridge.nativeMediaPlay(activeUrls[0], state.title, state.subtitle, !!state.nextItem, startMs);
      }
      return true;
    } catch (_) { androidSession = 0; return false; }
  }
  // Reattach to the service after WebView recreation without restarting its stream.
  function restoreNativeMediaState(event, radios) {
    if (typeof event === 'string') try { event = JSON.parse(event); } catch (_) { return false; }
    if (!event || event.source === 'proxy' || state.active || !event.sessionId || !event.url ||
        !/^(playing|buffering|paused)$/.test(event.state || event.type) || isBlockedAudio(event)) return false;
    const data = window.IslamicData || {}, last = getLastListening() || {};
    const queue = radios || data.QURAN_RADIOS || [];
    const station = queue.find(r => normalizeUrls(r.urls || r.url).indexOf(event.url) >= 0);
    const reciter = (data.RECITERS || []).find(r => r.mp3quranBase && event.url.indexOf(r.mp3quranBase) === 0);
    const match = reciter && event.url.match(/(\d{3})\.mp3(?:[?#]|$)/i);
    const mode = match ? 'surah' : 'radio';
    if (isBlockedAudio(station || reciter) || (match && (Number(match[1]) < 1 || Number(match[1]) > 114))) return false;
    owner = 'audio';
    activeUrls = [event.url];
    androidSession = String(event.sessionId);
    currentRadioId = station ? station.id : '';
    currentRadio = station ? { radio: station } : null;
    currentReciter = match ? reciter : null;
    currentSurahNum = match ? Number(match[1]) : 0;
    const originRoom = last.title === event.title && last.originRoom || 'audio';
    session = { id: ++sessionSeq, mode, title: event.title, reciter: currentReciter, surah: currentSurahNum,
      radio: station || (mode === 'radio' ? { id: '', name: event.title, url: event.url } : null), queue,
      options: { nativeMedia: true, queue }, originRoom, position: 0, since: 0, started: true };
    claimPlayback();
    publish({ active: true, mode, title: event.title || '', subtitle: event.subtitle || '', originRoom,
      radioId: currentRadioId, surahNum: currentSurahNum, nextItem: nextItem(), error: null });
    return syncNativeMediaState(Object.assign({}, event, { type: event.state || event.type }));
  }
  function syncNativeMediaState(event) {
    if (typeof event === 'string') try { event = JSON.parse(event); } catch (_) { return false; }
    if (!event || !session || !androidSession || owner !== 'audio') return false;
    if (typeof androidSession === 'string' || event.sessionId != null) {
      if (String(event.sessionId) !== String(androidSession)) return false;
    } else if (event.token != null ? Number(event.token) !== androidSession : event.url !== activeUrls[0]) return false;
    if (Number.isFinite(event.positionMs)) event.position = event.positionMs / 1000;
    if (event.type === 'state') event.type = event.state;
    // Android commands are asynchronous. Status queued before Pause must not
    // re-arm a deferred resume while the service is acknowledging the command.
    if (session.pauseRequested && (event.type === 'playing' || event.type === 'buffering')) return false;
    if (event.type === 'paused') session.pauseRequested = false;
    if (event.type === 'next' || event.type === 'previous' || event.type === 'prev') {
      const delta = event.type === 'next' ? 1 : -1;
      if (session.radio) stepRadio(delta);
      else stepSurah(delta);
      return true;
    }
    if (Number.isFinite(event.position)) { session.position = event.position; session.since = state.playing ? Date.now() : 0; }
    if (event.type === 'ended') {
      if (state.mode === 'surah' && (state.playing || state.loading)) handleSurahEnded(attempt);
      else stop();
    } else if (event.type === 'error' || event.type === 'stopped') {
      resumeOffset = offset();
      if (!state.playing && !state.loading) session.pauseRequested = true;
      androidSession = 0;
      publish({ playing:false, loading:false, error:event.type === 'error' ? 'تعذر تشغيل الصوت' : null });
      if (event.type === 'error' && session && !session.pauseRequested && Date.now() - lastOnlineAt < ONLINE_ERROR_MS) {
        // The network returned before this error arrived. Spend that hint on one retry.
        const lost = session;
        lastOnlineAt = -Infinity;
        setTimeout(() => {
          if (session === lost && owner === 'audio' && state.error && !state.loading && !lost.pauseRequested) retryNow();
        }, 1000);
      }
    } else if (event.type === 'buffering') publish({ playing:false, loading:true, error:null });
    else if (event.type === 'playing' || event.type === 'paused') publish({ playing:event.type === 'playing', loading:false, error:null });
    else remember(false);
    return true;
  }
  function retryNow() {
    if (state.mode === 'mushaf' && window.MushafEngine) return window.MushafEngine.retryNow();
    if (owner !== 'audio' || !session || session.waitingForStop || nativePaused || androidSession) return false;
    if (session.retryStop) {
      afterNativeStop(attempt, stopNative(), session.retryStop);
      publish({loading:true,error:null});
      return true;
    }
    session.pauseRequested = false;
    resumeOffset = offset();
    radioRetryCount = urlIndex = 0;
    clearTimers();
    const token = ++attempt;
    publish({retryCount:0,retryAt:0,playing:false,loading:true,error:null});
    if (token !== attempt || nativePaused) return false;
    if (startAndroidMedia()) return true;
    if (sessionNative()) startNative(token);
    else loadCurrentUrl(token);
    return true;
  }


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
      if (el) { try { el.volume = sourceVolume; } catch (_) {} }
    }
  }
  function beginFade(el, ms, targetVol) {
    cancelFade(false);
    const startAt = Date.now();
    const dur = Math.max(1000, ms | 0);
    const ceil = typeof targetVol === 'number' && Number.isFinite(targetVol) ? Math.max(0.05, Math.min(1, targetVol)) : 1;
    const floor = Math.min(FADE_FLOOR, ceil * 0.25);
    try { el.volume = floor; } catch (_) {}
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (Date.now() - startAt) / dur);
      // ease-in: very soft at first, target volume at the end of the ramp
      const v = floor + (ceil - floor) * k * k;
      try { el.volume = Math.max(0, Math.min(1, v)); } catch (_) {}
      if (k >= 1) cancelFade(false);
    }, 250);
  }

  let fallbackNativeToken = 0;
  function nextNativeToken() {
    return (window.TvBridge && typeof window.TvBridge.nextAudioToken === 'function')
      ? window.TvBridge.nextAudioToken()
      : ++fallbackNativeToken;
  }

  function publish(change) {
    if (session && change.playing != null) {
      if (change.playing) {
        session.started = true;
        if (!session.since) session.since = Date.now();
      } else if (session.since) {
        session.position = offset();
        session.since = 0;
      }
      remember(true);
    }
    state = Object.assign({}, state, change);
    syncBrowserMediaSession();
    syncAndroidExternalProxy();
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
    el.onloadedmetadata = el.onstalled = el.onplaying = el.onwaiting = el.onended = el.onerror = el.onpause = el.ontimeupdate = null;
  }

  function claim(newOwner) {
    ++attempt;
    nativeToken = 0;
    nativePaused = false;
    radioRetryCount = 0;
    clearTimers();
    sourceVolume = 1;
    cancelFade(true);
    forceElement = false;
    currentLocal = null;
    const el = getElement();
    detachHandlers(el);
    owner = newOwner || 'external';
    activeUrls = [];
    urlIndex = 0;
    el.pause();
    return el;
  }

  function releaseElement(skipNative) {
    const shouldStopNative = useNative() && !skipNative;
    ++attempt;
    nativeToken = 0;
    nativePaused = false;
    radioRetryCount = 0;
    clearTimers();
    sourceVolume = 1;
    cancelFade(true);
    forceElement = false;
    const el = getElement();
    detachHandlers(el);
    owner = null;
    activeUrls = [];
    urlIndex = 0;
    el.pause();
    el.removeAttribute('src');
    el.load();
    if (shouldStopNative && window.TvBridge && typeof window.TvBridge.audioStop === 'function') return stopNative();
    return skipNative ? Promise.resolve(true) : pendingStop || Promise.resolve(true);
  }

  function stopNative() {
    const task = Promise.resolve(window.TvBridge.audioStop()).then(result => result !== false, () => false);
    pendingStop = task;
    task.then(() => { if (pendingStop === task) pendingStop = null; });
    return task;
  }

  // Both the initial launch and USB fallback must wait for native release.
  // If it fails, a manual Retry must repeat that stop before opening the page.
  function afterNativeStop(token, stopped, launch) {
    if (token !== attempt || owner !== 'audio') return;
    if (session) session.waitingForStop = true;
    stopped.then(ok => {
      if (token !== attempt || owner !== 'audio') return;
      if (session) {
        session.waitingForStop = false;
        session.retryStop = ok ? null : launch;
      }
      if (!ok) { publish({loading:false,retryAt:0,error:'تعذر إيقاف الصوت'}); return; }
      launch();
    });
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
    if (token !== attempt || stallTimer || owner !== 'audio' || nativePaused || radioReconnectTimer) return;
    if (!session && state.mode !== 'adhan' && state.mode !== 'adhanPreview') return;
    const el = getElement(), previous = el.currentTime;
    stallTimer = setTimeout(() => {
      stallTimer = null;
      if (token !== attempt || owner !== 'audio' || nativePaused || el.ended) return;
      // A listener can also seek backwards within the current window.
      if (Number.isFinite(el.currentTime) && el.currentTime !== previous) { armStallWatchdog(token); return; }
      fallbackOrFail(token, 'تعذر تحميل الصوت');
    }, STALL_TIMEOUT_MS);
  }

  function fallbackOrFail(token, message) {
    if (token !== attempt || owner !== 'audio') return;
    if (radioReconnectTimer) return;
    resumeOffset = offset();
    clearTimers();
    detachHandlers(getElement());
    getElement().pause();
    if (urlIndex + 1 < activeUrls.length) {
      urlIndex++;
      console.warn('[AudioEngine] advancing to fallback stream', urlIndex);
      loadCurrentUrl(token);
    } else if (scheduleRadioReconnect(token, false)) {
      return;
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
    if (session && session.options.singleTrack) { stop(); return; }
    if (sleepEndOfSurah && session === sleepSession) {
      triggerSleepEnd();
      return;
    }
    if (autoContinue && currentLocal && currentLocal.provider) {
      const nextKey = safeStep(currentLocal.provider, currentLocal.key, 1, false);
      if (nextKey != null) { playLocal(currentLocal.provider, nextKey, { originRoom: session.originRoom }); return; }
      stop();
      return;
    }
    if (autoContinue && currentReciter && currentSurahNum) {
      const rec = currentReciter;
      const nextNum = currentSurahNum < 114 ? currentSurahNum + 1 : 1;
      // A locked Android phone refuses to start the service again. Let the finished
      // session go without a Stop, so the next surah reuses the service still running.
      androidSession = 0;
      playSurah(rec, nextNum, { originRoom: session.originRoom, nativeMedia: session.options.nativeMedia });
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
      console.warn('[AudioEngine] local step failed:');
      return null;
    }
  }

  function attachHandlers(el, token) {
    let started = false;
    // One Play request can try several URLs, or the same URL again. Retire
    // callbacks per attachment while keeping the request cancellable throughout.
    const current = () => token === attempt && owner === 'audio' && el.onplaying === playing;
    function playing() {
      if (!current() || el.paused || (state.playing && !state.loading)) return;
      // Give the first start its full stall window. Repeated playing/waiting
      // events cannot extend it. The watchdog checks for actual movement.
      if (!started) { clearTimers(); started = true; }
      publish({playing:true,loading:false,error:null,retryAt:0});
      if (!current()) return;
      armStallWatchdog(token);
      armRadioStableTimer(token);
    }
    el.onplaying = playing;
    el.onwaiting = el.onstalled = () => {
      if (!current() || el.paused) return;
      if (radioStableTimer) { clearTimeout(radioStableTimer); radioStableTimer = null; }
      publish({loading:true});
      armStallWatchdog(token);
    };
    el.onpause = () => {
      if (!current() || retryTimer || radioReconnectTimer || !el.paused || el.ended || el.error) return;
      // The system paused an Adhan that has not sounded yet. play() rejects next
      // and its retries need the pending state. A user's Pause retires this attempt.
      if (state.mode === 'adhan' && state.loading && !started) return;
      clearTimers();
      publish({playing:false,loading:false});
    };
    el.onerror = () => {
      if (!current() || (!state.playing && !state.loading)) return;
      const mediaErr = el.error;
      console.warn('[AudioEngine] element error', mediaErr && mediaErr.code);
      fallbackOrFail(token, 'تعذر تحميل الصوت');
    };
    el.onended = () => {
      // Some TV browsers report a pause just before the end. The Adhan still has
      // to finish, so that the dua and the interrupted recitation follow it.
      if (!current() || (!state.playing && !state.loading && state.mode !== 'adhan')) return;
      if (state.mode === 'radio') {
        console.warn('[AudioEngine] live radio stream ended:');
        fallbackOrFail(token, 'تعذر تحميل البث المباشر');
        return;
      }
      if (state.mode === 'surah') {
        handleSurahEnded(token);
        return;
      }
      if (state.mode === 'adhan') {
        const title = state.title;
        stopAllPlayback({ keepSuspended: true });
        try { window.dispatchEvent(new CustomEvent('itv:adhan-ended', { detail: { title } })); } catch (_) {}
        return;
      }
      stop();
    };
    el.ontimeupdate = () => {
      if (!current()) return;
      remember(false);
      pushBrowserPositionState(el, false);
      watchSurahEnd(el, token);
    };
  }

  /** The phone's own Adhan is sounding. Page audio would take the speaker from it. */
  function nativeAdhanPlaying() {
    const phone = window.IslamicAndroid;
    try { return !!(phone && typeof phone.isNativeAdhanPlaying === 'function' && phone.isNativeAdhanPlaying()); } catch (_) { return false; }
  }

  function tryPlay(el, token, retryIdx) {
    if (token !== attempt || owner !== 'audio') return;
    const handler = el.onplaying;
    const current = () => token === attempt && owner === 'audio' && el.onplaying === handler;
    publish({playing:false,loading:true,error:null});
    if (!current()) return;
    armStallWatchdog(token);
    // The service has heard of this Play and returns it after the Adhan. Without
    // the service, the watchdog and the usual retries bring it back.
    if (nativeAdhanPlaying() && !/^(adhan|eid)/.test(state.mode)) return;
    Promise.resolve(el.play()).catch(err => {
      if (!current() || state.playing || !state.loading) return;
      const mediaErr = el.error;
      console.warn('[AudioEngine] play() failed:', {
        name: err && err.name,
        code: mediaErr && mediaErr.code,
        retry: retryIdx
      });
      const retryable = !err || err.name === 'AbortError' || err.name === 'NotAllowedError';
      if (retryable && retryIdx < RETRY_DELAYS.length) {
        if (retryTimer) clearTimeout(retryTimer);
        retryTimer = setTimeout(() => {
          retryTimer = null;
          if (current()) tryPlay(el, token, retryIdx + 1);
        }, RETRY_DELAYS[retryIdx]);
        return;
      }
      fallbackOrFail(token, 'تعذر تشغيل الصوت');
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
    if (resumeOffset > 0 && state.mode === 'surah') {
      // Pause changes the attempt, but the pending seek still belongs to this source.
      // Replacing or releasing the source detaches this handler.
      el.onloadedmetadata = function seekOnLoad() {
        if (el.onloadedmetadata !== seekOnLoad) return;
        el.onloadedmetadata = null;
        try { el.currentTime = resumeOffset; } catch (_) {}
        resumeOffset = 0;
      };
    }
    tryPlay(el, token, 0);
  }

  function armRadioStableTimer(token) {
    if (radioStableTimer) { clearTimeout(radioStableTimer); radioStableTimer = null; }
    if (!session || radioRetryCount === 0) return;
    radioStableTimer = setTimeout(() => {
      radioStableTimer = null;
      if (token === attempt && owner === 'audio' && state.playing && !state.loading) {
        radioRetryCount = 0;
        publish({retryCount:0,retryAt:0});
      }
    }, RADIO_STABLE_MS);
  }

  function scheduleRadioReconnect(token, isNative, retryAt) {
    if (token !== attempt || owner !== 'audio' || !session || nativePaused || !activeUrls.length) return false;
    if (radioReconnectTimer) return true;
    // Re-arming after Adhan spends no additional retry and keeps the original deadline.
    if (!retryAt) {
      if (radioRetryCount >= RADIO_MAX_RETRIES) return false;
      retryAt = Date.now() + RADIO_BACKOFF_MS[Math.min(radioRetryCount, RADIO_BACKOFF_MS.length - 1)];
      radioRetryCount++;
    }
    clearTimers();
    radioReconnectTimer = setTimeout(() => {
      radioReconnectTimer = null;
      if (token !== attempt || owner !== 'audio' || !session || nativePaused) return;
      publish({ retryAt:0 });
      if (token !== attempt || owner !== 'audio' || nativePaused) return;
      if (isNative) {
        startNative(token);
      } else {
        urlIndex = 0;
        loadCurrentUrl(token);
      }
    }, Math.max(0, retryAt - Date.now()));
    publish({playing:false,loading:true,error:null,retryCount:radioRetryCount,retryAt});
    return true;
  }

  function armNativeLoadingWatchdog(token, nTok) {
    if (nativeLoadingTimer) { clearTimeout(nativeLoadingTimer); nativeLoadingTimer = null; }
    if (!sessionNative() || owner !== 'audio') return;
    const base = window.TvBridge && window.TvBridge.companionBaseUrl;
    const current = () => token === attempt && owner === 'audio' && nativeToken === nTok && state.loading && !radioReconnectTimer;
    const recover = () => { if (current()) handleNativeEvent({ type: 'error', token: nTok }); };
    nativeLoadingTimer = setTimeout(() => {
      nativeLoadingTimer = null;
      if (!current()) return;
      if (!base || typeof fetch !== 'function') { recover(); return; }
      nativeLoadingTimer = setTimeout(recover, 5000);
      fetch(base + '/api/audio/status')
        .then(r => r.ok ? r.json() : null)
        .then(res => {
          if (!current()) return;
          const st = res && res.state;
          if (!st || (st.token && st.token !== nTok)) { recover(); return; }
          const type = st.playing ? 'playing' : st.paused ? 'paused' : st.ended ? 'ended' : st.error ? 'error' : '';
          if (type) handleNativeEvent({ type, token: nTok, trackToken: st.trackToken, rev: st.rev, url: st.url, error: st.error });
          else if (!st.token || st.stopped || !st.loading) recover();
        })
        .catch(recover);
    }, NATIVE_LOADING_WATCHDOG_MS);
  }

  function startNative(token) {
    if (token !== attempt || owner !== 'audio' || !activeUrls.length) return;
    clearTimers();
    nativePaused = false;
    const nTok = nextNativeToken();
    nativeToken = nTok;
    nativeTrack = nTok;
    nativeRevision = 0;
    publish({loading:true,error:null});
    if (token !== attempt || nativeToken !== nTok) return;
    armNativeLoadingWatchdog(token, nTok);
    const extra = Object.assign({}, nativeExtra, { offset: offset() });
    window.TvBridge.audioPlay(activeUrls, nTok, state.mode === 'radio', undefined, extra).catch(err => {
      if (token !== attempt || owner !== 'audio' || nativeToken !== nTok || !state.loading || radioReconnectTimer) return;
      console.warn('[AudioEngine] native audioPlay failed', err && err.name);
      if (canFallBackToElement()) { nativeToElement(token); return; }
      if (!nativePaused && scheduleRadioReconnect(token, true)) return;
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
    resumeOffset = offset();
    nativeToken = 0;
    nativePaused = false;
    forceElement = true;
    nativeExtra = null;
    urlIndex = 0;
    afterNativeStop(token, stopNative(), () => {
      if (!nativePaused) loadCurrentUrl(token);
    });
    publish({ playing: false, loading: true, error: null });
  }

  function handleNativeEvent(ev) {
    if (!ev) return;
    // A status fetch can finish after a newer SSE event for the same decoder.
    if (nativeToken && /^(playing|paused|stopped|ended|error)$/.test(ev.type)) {
      if (ev.token == null) ev = Object.assign({}, ev, { token: ev.trackToken });
      if (ev.token !== nativeToken) return;
      const trackToken = Number.isFinite(ev.trackToken) ? ev.trackToken : ev.token;
      if (trackToken < nativeTrack) return;
      if (trackToken !== nativeTrack) nativeRevision = 0;
      if (nativeRevision && Number.isFinite(ev.rev) && ev.rev <= nativeRevision) return;
      nativeTrack = trackToken;
      if (Number.isFinite(ev.rev)) nativeRevision = ev.rev;
    }
    // The launcher owns occurrence deduplication and calls suspendForAdhan once.
    if (ev.type === 'stopped' && (state.mode === 'mushaf' || (nativeToken && ev.token === nativeToken))) {
      const snapshot = interruptionSnapshot();
      if (snapshot && snapshot.wasPlaying) recentStop = { snapshot, at: Date.now() };
    }
    if (ev.type === 'sleep-ended') {
      suspended = recentStop = null;
      if (state.active && state.mode !== 'adhan') stopAllPlayback({ pageOnly: true });
      sleepEndOfSurah = false;
      clearSleepTimer(true);
      publish({ sleepRemainingSec: 0, sleepEndOfSurah: false });
      return;
    }
    if (ev.type === 'sleep-update') {
      if (ev.endOfSurah === true) {
        if (forceElement && ev.trackToken != null) return;
        if (!session || session.mode !== 'surah' || session.options.singleTrack) return;
        sleepSession = session;
        clearSleepTimer(true);
        sleepEndOfSurah = true;
        publish({ sleepRemainingSec: 0, sleepEndOfSurah: true });
      } else if (Number.isFinite(ev.remainingSec) && ev.remainingSec > 0) {
        sleepEndOfSurah = false;
        const remSec = Math.max(1, Math.ceil(Number(ev.remainingSec)));
        const mins = Number.isFinite(ev.minutes) && ev.minutes > 0 ? Math.trunc(ev.minutes) : Math.max(1, Math.ceil(remSec / 60));
        if (sleepTimeout) { clearTimeout(sleepTimeout); sleepTimeout = null; }
        if (sleepInterval) { clearInterval(sleepInterval); sleepInterval = null; }
        sleepMinutes = mins;
        // The LG launcher and its companion use the same clock. Retain the exact
        // deadline so a later change can only replace this particular timer.
        sleepEndsAt = useNative() && Number.isSafeInteger(ev.endsAt) && ev.endsAt > Date.now()
          ? ev.endsAt : Date.now() + remSec * 1000;
        replacePendingSleep(sleepEndsAt);
        sleepRemainingSec = remSec;
        publish({ sleepRemainingSec: remSec, sleepEndOfSurah: false });
        sleepInterval = setInterval(() => {
          const now = Date.now();
          const rem = Math.max(0, Math.ceil((sleepEndsAt - now) / 1000));
          sleepRemainingSec = rem;
          state.sleepRemainingSec = rem;
          if (now >= sleepEndsAt || rem <= 0) {
            clearSleepTimer(true);
            publish({ sleepRemainingSec: 0, sleepEndOfSurah: false });
            return;
          }
          publish({ sleepRemainingSec: rem });
        }, 15000);
      } else if (ev.remainingSec === 0 && (ev.endOfSurah === false || (!sleepEndOfSurah && sleepEndsAt > 0))) {
        if (ev.endOfSurah === false) sleepEndOfSurah = false;
        if (ev.userChoice === true) replacePendingSleep(0);
        clearSleepTimer(true);
        publish({ sleepRemainingSec: 0, sleepEndOfSurah });
      }
      return;
    }
    if (owner !== 'audio' || !nativeToken || ev.token !== nativeToken) return;
    if (radioReconnectTimer && ev.type !== 'stopped') return;
    if (nativePaused && !state.loading && (ev.type === 'ended' || ev.type === 'error')) return;
    if (ev.type === 'playing') {
      if (state.playing && !state.loading) return;
      clearTimers();
      nativePaused = false;
      publish({playing:true,loading:false,error:null,retryAt:0});
      armRadioStableTimer(attempt);
    } else if (ev.type === 'paused') {
      clearTimers();
      nativePaused = true;
      publish({playing:false,loading:false});
    } else if (ev.type === 'stopped') {
      remember(true);
      session = sleepSession = null;
      sleepEndOfSurah = false;
      clearTimers();
      nativeToken = 0;
      nativePaused = false;
      owner = null;
      activeUrls = [];
      urlIndex = 0;
      radioRetryCount = 0;
      currentReciter = null;
      currentSurahNum = 0;
      currentRadioId = '';
      currentLocal = null;
      publish(idle());
    } else if (ev.type === 'ended') {
      if (state.mode === 'radio') {
        console.warn('[AudioEngine] native live radio stream ended:');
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
      console.warn('[AudioEngine] native audio error:', ev.code);
      if (!nativePaused && scheduleRadioReconnect(attempt, true)) return;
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
    suspended = recentStop = null;
    if (!state.active && !owner && !nativeToken) return;
    return stopAllPlayback();
  }

  function triggerSleepEnd() {
    sleepEndOfSurah = false;
    clearSleepTimer(true);
    publish({ sleepRemainingSec: 0, sleepEndOfSurah: false });
    // A scheduled Adhan may already own PCM before its start event arrives.
    if (forceElement && useNative()) stopAllPlayback({ pageOnly: true });
    // A page Adhan finishes. Only what it interrupted stays off.
    else if (state.mode === 'adhan' && (state.playing || state.loading)) suspended = recentStop = null;
    else stop();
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

  // A resumed LG track may be seekable only in the launcher. Never substitute
  // the decoder's current track, a live station, or a scheduled one-off clip.
  function pageSurah() {
    return owner === 'audio' && forceElement && !androidSession && useNative() &&
      session && session.started && session.mode === 'surah' && !session.options.singleTrack &&
      state.active && !state.error ? pageStartedAt + '.' + session.id : '';
  }

  async function requestSleepEndOfSurah(stillCurrent) {
    if (!session || session.mode !== 'surah' || session.options.singleTrack) return false;
    if (forceElement && useNative() && sleepEndsAt) {
      const track = pageSurah(), deadline = sleepEndsAt;
      if (!track || !window.TvBridge.replaceSleepMinutes) return false;
      let released;
      try { released = await window.TvBridge.replaceSleepMinutes(deadline, track); } catch (_) { return false; }
      if (!released || !released.replaced || deadline !== sleepEndsAt) return false;
      if (track !== pageSurah() || (stillCurrent && !stillCurrent())) {
        replacePendingSleep(0);
        clearSleepTimer(false);
        return false;
      }
    }
    return setSleepEndOfSurah(true).endOfSurah;
  }

  function setSleepEndOfSurah(enabled) {
    sleepEndOfSurah = !!(enabled && session && session.mode === 'surah' && !session.options.singleTrack);
    sleepSession = sleepEndOfSurah ? session : null;
    if (sleepEndOfSurah) {
      clearSleepTimer(true);
      if (sessionNative() && window.TvBridge && typeof window.TvBridge.setSleepTimer === 'function') {
        try { Promise.resolve(window.TvBridge.setSleepTimer({ endOfSurah: true })).catch(() => {}); } catch (_) {}
      }
      publish({ sleepRemainingSec: 0, sleepEndOfSurah: true });
    } else {
      if (!enabled && useNative() && window.TvBridge.setSleepTimer) Promise.resolve(window.TvBridge.setSleepTimer(0)).catch(() => {});
      publish({ sleepEndOfSurah: false });
    }
    return getSleepMode();
  }

  function setSleepTimer(minutes) {
    const mins = Math.max(0, Math.trunc(Number(minutes) || 0));
    sleepSession = null;
    sleepEndOfSurah = false;
    if (useNative() && window.TvBridge && typeof window.TvBridge.setSleepTimer === 'function') {
      try { Promise.resolve(window.TvBridge.setSleepTimer(mins)).catch(() => {}); } catch (_) {}
    }
    if (!mins) {
      replacePendingSleep(0);
      clearSleepTimer(false);
      return getSleepTimer();
    }
    if (sleepTimeout) { clearTimeout(sleepTimeout); sleepTimeout = null; }
    if (sleepInterval) { clearInterval(sleepInterval); sleepInterval = null; }
    sleepMinutes = mins;
    const durationMs = mins * 60000;
    sleepEndsAt = Date.now() + durationMs;
    replacePendingSleep(sleepEndsAt);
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

  function playSurah(reciter, num, opts) {
    const surah = window.IslamicData.getSurahByNumber(num);
    if (surah && reciter && !isBlockedAudio(reciter)) {
      currentLocal = null;
      currentReciter = reciter;
      currentSurahNum = Number(surah.num) || Number(num) || 0;
      currentRadioId = '';
      const labels = labelFormatters.surah ? labelFormatters.surah(currentSurahNum, reciter)
        : { title: 'سورة ' + surah.name, subtitle: reciter.name };
      start('surah', labels.title, labels.subtitle, reciter.mp3quranBase + String(surah.num).padStart(3, '0') + '.mp3', opts);
    }
  }

  /**
   * v5.3: plays a local Quran track (folder / files / USB) as a 'surah', so the sleep timer, "End of surah",
   * pause/resume, Night Dim transport and auto-continue all behave exactly as for an online reciter.
   * provider.resolve(key) → { url, title, subtitle, surahNum, pageOnly, usbTrackId? }; page-only URLs (blob:, and
   * non-MP3 USB files) never go native; a USB MP3 goes native with its usbTrackId and falls back to the page player.
   */
  function playLocal(provider, key, opts) {
    if (!provider || typeof provider.resolve !== 'function') return false;
    let tr = null;
    try { tr = provider.resolve(key); } catch (e) { console.warn('[AudioEngine] local resolve failed:'); }
    if (!tr || !tr.url || isBlockedAudio(tr)) return false;
    currentReciter = null;
    currentSurahNum = Number(tr.surahNum) || 0;
    currentRadioId = '';
    const info = provider.describe && provider.describe(key);
    currentLocal = { provider, key, identity: info && info.identity };
    start('surah', tr.title || '', tr.subtitle || '', tr.url, Object.assign({}, opts, {
      forceElement: !!tr.pageOnly || /^blob:/i.test(tr.url), usbTrackId: tr.usbTrackId || '' }));
    return true;
  }

  function stepSurah(delta) {
    const d = Number(delta) >= 0 ? 1 : -1;
    if (currentLocal && currentLocal.provider) {
      const k = safeStep(currentLocal.provider, currentLocal.key, d, true);
      if (k != null) playLocal(currentLocal.provider, k, { originRoom: state.originRoom });
      return;
    }
    const rec = currentReciter || (window.IslamicData && window.IslamicData.RECITERS && window.IslamicData.RECITERS[0]);
    if (!rec) return;
    const base = currentSurahNum || 1;
    const nextNum = ((base - 1 + d + 114) % 114) + 1;
    playSurah(rec, nextNum, { originRoom: state.originRoom, nativeMedia: session && session.options.nativeMedia });
  }

  function playRadio(radio, opts) {
    if (!radio || isBlockedAudio(radio)) return;
    const hour = new Date().getHours();
    const program = (radio.programs || []).filter(p => p.startHour <= hour).pop();
    const urls = (program && (program.urls || program.url)) || radio.urls || radio.url;
    if (!urls || (Array.isArray(urls) && !urls.length)) return;
    currentRadioId = radio.id || '';
    currentRadio = { radio, program };
    const labels = labelFormatters.radio ? labelFormatters.radio(radio, program)
      : { title: radio.name, subtitle: program ? program.title : radio.subtitle };
    opts = Object.assign({ originRoom: radio.originRoom }, opts);
    if (opts.originRoom === 'scholars' && !opts.queue && window.ScholarLibraries && window.ScholarLibraries.getRadioStations) {
      opts.queue = window.ScholarLibraries.getRadioStations();
    }
    start('radio', labels.title, labels.subtitle, urls, opts);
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
    const list = radioQueue(stations);
    if (!list.length) return;
    const d = Number(delta) >= 0 ? 1 : -1;
    const curIdx = currentRadioId ? list.findIndex(r => r.id === currentRadioId) : -1;
    if (curIdx < 0 || list.length < 2) return;
    playRadio(list[(curIdx + d + list.length) % list.length], { originRoom: state.originRoom, queue: list, nativeMedia: session && session.options.nativeMedia });
  }

  function start(mode, title, subtitle, urlList, opts) {
    if (isBlockedAudio([title, subtitle, urlList])) return false;
    const urls = normalizeUrls(urlList);
    if (!urls.length) return;
    opts = opts || {};
    const waitForNative = useNative() || !!pendingStop;
    const stopped = stopAllPlayback({ replacing: true, keepSuspended: mode === 'adhan', companionAdhan: mode === 'adhan' });
    claimPlayback();
    const token = ++attempt;
    nativeToken = 0;
    nativePaused = false;
    const retry = opts.resumeRetry;
    radioRetryCount = retry ? retry.count : 0;
    clearTimers();
    const el = getElement();
    detachHandlers(el);
    el.pause();
    owner = 'audio';
    activeUrls = urls;
    urlIndex = 0;
    forceElement = !!(opts && opts.forceElement);
    nativeExtra = (opts && opts.usbTrackId) ? { usbTrackId: String(opts.usbTrackId) } : null;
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
    const fadeMs = opts.fadeMs > 0 ? Math.min(120000, opts.fadeMs) : pendingFadeMs;
    const targetVol = sourceVolume = pendingVolume;
    pendingFadeMs = 0;
    pendingVolume = 1;
    cancelFade(false);
    try { el.volume = targetVol; } catch (_) {}
    const originRoom = opts.originRoom || 'audio';
    resumeOffset = Math.max(0, Number(opts.offset) || 0);
    // The LG PCM endpoint starts at byte zero. Seek saved recordings through HTML media instead.
    if (resumeOffset > 0 && mode === 'surah') forceElement = true;
    if (mode === 'radio' || mode === 'surah') {
      session = { id: ++sessionSeq, mode, title, reciter: currentReciter, surah: currentSurahNum, local: currentLocal,
        radio: currentRadio && currentRadio.radio, queue: opts.queue || window.IslamicData.QURAN_RADIOS || [],
        options: opts, originRoom, position: resumeOffset, since: 0, started: false,
        waitingForStop: waitForNative, pendingEndOfSurah: !!opts.endOfSurah };
    }
    if (fadeMs) nativeExtra = Object.assign({}, nativeExtra, { fadeMs });
    if (opts.suhoorOccurrenceId) nativeExtra = Object.assign({}, nativeExtra, { suhoorOccurrenceId: opts.suhoorOccurrenceId });
    if (opts.maxDurationMs > 0) {
      const alarm = session;
      singleTimer = setTimeout(() => { if (session === alarm) stop(); }, opts.maxDurationMs);
    }
    publish({active:true,mode,title,subtitle,playing:false,loading:true,error:null,radioId:currentRadioId,
      surahNum:currentSurahNum,localKey:currentLocal ? String(currentLocal.key) : '',sleepRemainingSec,sleepEndOfSurah,
      originRoom, nextItem:nextItem(),retryCount:radioRetryCount,retryAt:retry && retry.at > Date.now() ? retry.at : 0});
    function launch() {
      if (token !== attempt || owner !== 'audio') return;
      if (session && session.pendingEndOfSurah) {
        session.pendingEndOfSurah = false;
        setSleepEndOfSurah(true);
      }
      if (token !== attempt || nativePaused) return;
      if (session && state.retryAt && scheduleRadioReconnect(token, sessionNative(), state.retryAt)) return;
      if (startAndroidMedia()) return;
      if (sessionNative()) startNative(token);
      else {
        if (fadeMs > 0) beginFade(el, fadeMs, targetVol);
        loadCurrentUrl(token);
      }
    }
    if (waitForNative) afterNativeStop(token, stopped, launch);
    else launch();
  }

  function togglePlay(command, focusLoss) {
    const busy = state.playing || state.loading;
    if (command === 'play' && busy) return;
    // During an interruption the transport can already be idle. A user's
    // Pause still cancels the deferred resume, including an LG stop snapshot.
    suspended = recentStop = null;
    // Play after an earlier Pause is a new wish: the network may help it again.
    if (session && !busy && command !== 'pause') session.pauseRequested = false;
    if (command === 'pause' && !busy) {
      // A second Pause while temporarily quiet is still a change of intent.
      if (session && state.error) session.pauseRequested = true;
      if (state.mode === 'mushaf' && window.MushafEngine && window.MushafEngine.holdRetry) window.MushafEngine.holdRetry();
      if (androidSession) androidBridge().nativeMediaPause();
      if (externalProxyId && !focusLoss && proxyPause !== 'user') {
        proxyPause = 'user';
        syncAndroidExternalProxy();
      }
      return;
    }
    if (externalProxyId) proxyPause = focusLoss ? 'focus' : (busy ? 'user' : '');
    if (!busy && state.active) claimPlayback();
    if (androidSession) {
      const id = androidSession;
      session.pauseRequested = busy;
      publish({playing:false,loading:!busy});
      if (id !== androidSession || session.pauseRequested !== busy) return;
      if (busy) androidBridge().nativeMediaPause();
      else androidBridge().nativeMediaResume();
      return;
    }
    if (state.mode === 'mushaf' && window.MushafEngine) return window.MushafEngine.togglePlay(command);
    if (owner !== 'audio' || !activeUrls.length) return;
    // The previous native track may still be stopping. Remember explicit Pause
    // and Play here, but let launch() start the new source only once, in order.
    if (session && session.waitingForStop) {
      if (state.loading && sessionNative() && command !== 'pause') return;
      nativePaused = state.loading;
      radioRetryCount = 0;
      publish({playing:false,loading:!nativePaused,retryCount:0,retryAt:0});
      return;
    }
    if (session && session.retryStop) {
      nativePaused = false;
      return retryNow();
    }
    // A bridge that rejected the original start left a resumable page player.
    if (!busy && !nativePaused && session && session.options.nativeMedia && !currentLocal && canDelegateNativeMedia()) return retryNow();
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
        if (radioReconnectTimer || command === 'pause') {
          if (nativeToken && command === 'pause') window.TvBridge.audioStop().catch(() => {});
          clearTimers();
          radioRetryCount = 0;
          nativePaused = true;
          nativeToken = 0;
          publish({playing:false,loading:false,error:null,retryCount:0,retryAt:0});
          return;
        }
        // Ignore duplicate OK/Play presses while stream is still starting.
        return;
      } else if (state.mode === 'radio') {
        clearTimers();
        radioRetryCount = 0;
        startNative(++attempt);
      } else if (nativePaused && nativeToken && !state.error) {
        const curTok = nativeToken, token = ++attempt;
        publish({loading:true,error:null});
        if (token !== attempt || nativeToken !== curTok) return;
        armNativeLoadingWatchdog(token, curTok);
        window.TvBridge.audioResume().catch(() => {
          if (token === attempt && owner === 'audio' && nativeToken === curTok && state.loading && !radioReconnectTimer) {
            startNative(++attempt);
          }
        });
      } else {
        startNative(++attempt);
      }
      return;
    }
    const el = getElement();
    if (busy) {
      ++attempt;
      radioRetryCount = 0;
      nativePaused = true;
      clearTimers();
      // A paused fade-in resumes at the source's own volume rather than staying whisper-quiet.
      cancelFade(true);
      el.pause();
      publish({playing:false,loading:false,retryCount:0,retryAt:0});
    } else {
      const token = ++attempt;
      radioRetryCount = 0;
      nativePaused = false;
      if (el.error || !el.src || state.mode === 'radio' || (resumeOffset > 0 && !el.onloadedmetadata)) {
        loadCurrentUrl(token);
      } else {
        attachHandlers(el, token);
        tryPlay(el, token, 0);
      }
      // Only the request that started this attempt may cancel it on timeout.
      if (command === 'play' && pageSurah()) return () => {
        if (token === attempt && pageSurah()) togglePlay('pause');
      };
    }
  }

  window.AudioEngine = {
    stopAllPlayback, suspendForAdhan, resumeAfterAdhan, getLastListening, resumeLastListening,
    isBlockedAudio, restoreNativeMediaState,
    retryNow, claimPlayback, nativeAdhanPlaying, canDelegateNativeMedia, syncNativeMediaState, syncExternalMediaEvent,
    getElement,
    claim,
    releaseElement,
    playRadio,
    setLabelFormatters(formatters) { labelFormatters = formatters; },
    setVisibleRadios(fn) { visibleRadios = fn; },
    refreshLabels,
    playAdhan(title, urls, mode, volumePct) {
      if (mode === 'adhan') suspendForAdhan();
      const pct = volumePct != null && Number.isFinite(Number(volumePct)) ? Math.max(15, Math.min(100, Number(volumePct))) : 35;
      pendingVolume = Math.pow(pct / 100, 1.5);
      pendingFadeMs = 2500;
      start(mode, title, '', urls, { forceElement: true });
    },
    playSurah,
    playLocal,
    stepSurah,
    stepRadio,
    setAutoContinue(bool) { autoContinue = !!bool; },
    getAutoContinue() { return autoContinue; },
    setSleepTimer,
    getSleepTimer,
    setSleepEndOfSurah,
    requestSleepEndOfSurah,
    getSleepMode,
    togglePlay,
    stopPageSurah(track) {
      if (!track || track !== pageSurah()) return false;
      stopAllPlayback({ pageOnly: true });
      return true;
    },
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
      pageSurah: pageSurah(),
      pageSleepEndOfSurah: !!(sleepEndOfSurah && session === sleepSession && pageSurah()),
      sleepEndOfSurah
    }),
    setExternalState(change) {
      if (owner === 'audio') {
        ++attempt;
        nativeToken = 0;
        nativePaused = false;
        radioRetryCount = 0;
        clearTimers();
        sourceVolume = 1;
        cancelFade(true);
        detachHandlers(getElement());
        activeUrls = [];
        urlIndex = 0;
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
      const fallbackOrigin = change && change.originRoom ? change.originRoom : (change && change.mode === 'mushaf' ? 'mushaf' : (change && change.mode === 'scholar' ? 'scholars' : ''));
      publish(Object.assign({ radioId: currentRadioId, surahNum: currentSurahNum, sleepEndOfSurah,
        originRoom: fallbackOrigin, nextItem:null, retryCount:0, retryAt:0 }, change));
    },
    subscribe(fn) {
      listeners.add(fn);
      fn(Object.assign({}, state));
      return () => listeners.delete(fn);
    }
  };
})();
