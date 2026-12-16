(function () {
  'use strict';
  const kit = window.Glasshouse;
  const rawHost = window.location.hostname || '127.0.0.1';
  const hostname = (rawHost === 'localhost' || rawHost === '[::1]' || rawHost === '::1') ? '127.0.0.1' : rawHost;
  const base = 'http://' + hostname + ':8085';
  /*
   * Companion reachability. On the LG TV the companion ships with the install, so calls are never gated. On every
   * other surface one /api/health miss marks it down and every companion call fails fast (no request, no console
   * noise) until a backoff window passes (1 → 2 → 4 … 15 min, re-probed lazily by the next call). Surfaces where a
   * companion cannot exist — the ?demo=1 preview, the wallpaper, the extension New Tab, https / Tauri origins —
   * never probe at all.
   */
  const IS_TV_ENV = !!(kit || window.PalmServiceBridge);
  const COMP = { state: IS_TV_ENV ? 'up' : 'unknown', probe: null, retryAt: 0, backoff: 60000 };
  (function () {
    if (IS_TV_ENV) return;
    let q = null;
    try { q = new URLSearchParams(window.location.search || ''); } catch (_) { q = null; }
    const mode = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.mode) || '';
    const proto = window.location.protocol || '';
    const preview = !!(q && (q.get('demo') === '1' || q.get('wallpaper') === '1' || q.get('newtab') === '1')) || mode === 'wallpaper' || mode === 'newtab';
    if (preview || (proto !== 'http:' && proto !== 'file:')) { COMP.state = 'never'; }
  })();
  function markCompanionDown() {
    if (IS_TV_ENV || COMP.state === 'never') return;
    COMP.state = 'down';
    COMP.retryAt = Date.now() + COMP.backoff;
    COMP.backoff = Math.min(COMP.backoff * 2, 15 * 60000);
  }
  function probeCompanion() {
    if (COMP.state === 'never') return Promise.resolve(false);
    if (COMP.probe) return COMP.probe;
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => { try { ctrl.abort(); } catch (_) {} }, IS_TV_ENV ? 8000 : 2500) : null;
    const p = fetch(base + '/api/health', ctrl ? { signal: ctrl.signal, cache: 'no-store' } : { cache: 'no-store' })
      .then(r => (r && r.ok ? r.json().catch(() => ({})) : null))
      .catch(() => null)
      .then(h => {
        if (timer) clearTimeout(timer);
        COMP.probe = null;
        if (h) {
          COMP.state = 'up';
          COMP.backoff = 60000;
          COMP.retryAt = 0;
          if (typeof h.tv === 'boolean') onHealth(h);
        } else {
          markCompanionDown();
        }
        return COMP.state === 'up';
      });
    COMP.probe = p;
    return p;
  }
  function companionGate() {
    if (COMP.state === 'up') return Promise.resolve(true);
    if (COMP.state === 'never') return Promise.resolve(false);
    if (COMP.state === 'down' && Date.now() < COMP.retryAt) return Promise.resolve(false);
    return probeCompanion();
  }
  /** fetch() for companion routes: rejects at once (without a request) while the companion is known to be absent. */
  async function companionFetch(url, opts) {
    if (!(await companionGate())) { var off = new Error('companion offline'); off.companionOffline = true; throw off; }
    try {
      return await fetch(url, opts);
    } catch (err) {
      if (!(err && err.name === 'AbortError')) { markCompanionDown(); try { err.companionOffline = true; } catch (e) {} }
      throw err;
    }
  }
  const data = window.IslamicData;
  // Snapshot of the TV's catalogue in Glasshouse Home order, for desktop preview.
  const appRows = [
    ["com.webos.app.discovery", "Apps"],
    ["com.iptvsmarters.app", "IPTVSmartersPro"],
    ["com.espritsolutions.mp3quran", "Mp3Quran"],
    ["co.learn-quran.tv-mushaf", "مصحف القرآن (Quran Mushaf)"],
    ["com.webos.app.sportsteamsettings", "الألعاب الرياضية", true],
    ["com.webos.app.homeconnect", "موزع الصفحة الرئيسية"],
    ["com.webos.app.lifeonscreen", "LG Gallery+", true],
    ["com.webos.app.browser", "متصفح الويب"],
    ["com.webos.app.mediadiscovery", "مشغّل الوسائط"],
    ["com.webos.app.camera", "الكاميرا", true],
    ["com.disney.disneyplus-prod", "Disney+"],
    ["net.mbc.shahid-lgapp", "شاهد  MBC"],
    ["amazon", "Prime Video"],
    ["netflix", "Netflix"],
    ["org.webosbrew.hbchannel", "Homebrew Channel"],
    ["com.tvweb.dashboard", "Glasshouse"],
    ["tv.afnon.launcher", "Afnon LG"],
    ["youtube.leanback.v4", "YouTube AdFree"],
    ["com.webos.app.notificationcenter", "إشعارات"],
    ["com.webos.app.voice", "البحث"],
    ["airplay", "AirPlay"]
  ];
  const inputs = [['tv','TV'],['hdmi1','HDMI 1'],['hdmi2','HDMI 2'],['hdmi3','HDMI 3'],
    ['airplay','AirPlay'],['screenshare','مشاركة الشاشة'],['allinputs','جميع المدخلات']];
  const stationRows = [
    [2,'Misr Quran Kareem'],[4,'SAUDI CH For Quran HD'],[7,'SAUDI CH For Sunnah HD'],[15,'AL Resala'],
    [16,'AL RAHMA'],[25,'AL NADA TV'],[319,'Sharjah Quran TV'],[852,'Majd Kids TV HD'],[856,'Al-Majd3']
  ];
  function call(obj, method, ...args) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error('Glasshouse ' + method + ' timed out'));
      }, 8000);
      try {
        obj[method](...args, (err, value) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          if (err) reject(err);
          else resolve(value);
        });
      } catch (err) {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(err);
        }
      }
    });
  }
  async function action(method, ...args) {
    if (!kit) return true;
    try { await call(kit,method,...args); return true; } catch (_) { return false; }
  }
  async function api(route, method = 'GET', body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(),18000);
    try {
      const opts = {method,signal:controller.signal};
      if (body !== undefined) {
        opts.headers = {'Content-Type':'application/json'};
        opts.body = JSON.stringify(body);
      }
      const response = await companionFetch(base + route, opts);
      const value = await response.json();
      if (!response.ok || !value.ok) throw new Error(value.error || 'HTTP ' + response.status);
      return value;
    } finally { clearTimeout(timer); }
  }
  const CACHE_TTL = 5 * 60000;
  const mem = {
    catalogue: { value: null, at: 0, inflight: null },
    channels: { value: null, at: 0, inflight: null }
  };
  function invalidateCache() {
    mem.catalogue.value = null; mem.catalogue.at = 0; mem.catalogue.inflight = null;
    mem.channels.value = null; mem.channels.at = 0; mem.channels.inflight = null;
  }
  if (kit && typeof kit.onChanged === 'function') {
    try { kit.onChanged(invalidateCache); } catch (_) {}
  }
  function memoized(slot, loader) {
    const now = Date.now();
    if (slot.value && now - slot.at < CACHE_TTL) return Promise.resolve(slot.value);
    if (slot.inflight) return slot.inflight;
    const p = Promise.resolve().then(loader).then(
      value => {
        if (slot.inflight === p) {
          slot.value = value;
          slot.at = Date.now();
          slot.inflight = null;
        }
        return value;
      },
      err => {
        if (slot.inflight === p) slot.inflight = null;
        throw err;
      }
    );
    slot.inflight = p;
    return p;
  }
  function getCatalogue() {
    return memoized(mem.catalogue, () => {
      if (kit) return call(kit,'catalogue');
      return {
        apps:appRows.map(([id,title,hidden = false]) => ({id,title,icon:null,hidden,folder:false})),
        inputs:inputs.map(([id,title]) => ({id,title,tuner:id === 'tv',port:Number(id.replace('hdmi','')) || 0,unused:id.startsWith('hdmi'),hidden:false}))
      };
    });
  }
  function getChannels() {
    return memoized(mem.channels, async () => {
      const list = kit ? await call(kit,'channels') : stationRows.map(([number,title]) => ({id:'preview-' + number,number,title,radio:false}));
      return list.map(ch => Object.assign({},ch,{name:ch.title || ch.name, title:ch.title || ch.name}));
    });
  }
  const normalize = s => String(s || '').toLowerCase().replace(/[\s_-]+/g,' ').trim();
  async function findSatelliteChannel(keywords) {
    const list = (await getChannels()).filter(ch => !ch.radio);
    for (const term of keywords || []) {
      const name = normalize(term);
      if (!name) continue;
      const match = list.find(ch => normalize(ch.name) === name) || list.find(ch => normalize(ch.name).includes(name));
      if (match) return match;
    }
    return null;
  }
  function videoId(value) {
    if (/^[\w-]{11}$/.test(value)) return value;
    try {
      const u = new URL(value);
      let id;
      if (u.hostname === 'youtu.be') id = u.pathname.slice(1);
      if (['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)) {
        id = u.pathname === '/watch' ? u.searchParams.get('v') : (u.pathname.match(/^\/(?:live|shorts|embed)\/([\w-]{11})\/?$/) || [])[1];
      }
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    } catch (_) { return null; }
  }
  async function openYouTube(value) {
    const id = videoId(value);
    if (!id) return false;
    const contentTarget = 'v=' + id;
    if (hasNativeAudio() || kit || window.PalmServiceBridge) {
      try {
        const res = await api('/api/youtube/open', 'POST', { id });
        if (res && res.ok) return true;
      } catch (_) {}
    }
    if (window.PalmServiceBridge) {
      return new Promise(resolve => {
        const bridge = new window.PalmServiceBridge();
        const timeout = setTimeout(() => { if (bridge.cancel) bridge.cancel(); resolve(false); },5500);
        bridge.onservicecallback = raw => {
          clearTimeout(timeout);
          try { resolve(JSON.parse(raw).returnValue === true); } catch (_) { resolve(false); }
        };
        try {
          bridge.call('luna://com.webos.applicationManager/launch',JSON.stringify({id:'youtube.leanback.v4',params:{contentTarget}}));
        } catch (_) { clearTimeout(timeout); resolve(false); }
      });
    }
    // Desktop preview fallback only (never open web browser on TV).
    if (kit) return false;
    const tab = window.open('https://www.youtube.com/watch?v=' + id,'_blank');
    if (tab) tab.opener = null;
    return !!tab;
  }
  async function storageGet(key,defaultValue) {
    try {
      const value = kit ? await call(kit.storage,'get',key) : JSON.parse(localStorage.getItem('islamic-tv.'+key));
      return value == null ? defaultValue : value;
    } catch (_) { return defaultValue; }
  }
  async function storageSet(key,value) {
    try {
      if (kit) await call(kit.storage,'set',key,value);
      else if (value == null) localStorage.removeItem('islamic-tv.'+key);
      else localStorage.setItem('islamic-tv.'+key,JSON.stringify(value));
      return true;
    } catch (_) { return false; }
  }
  async function fetchYouTubeFeed(channelId,limit = 36) {
    const q = new URLSearchParams({limit:String(limit)});
    if (channelId) q.set('channelId',channelId);
    try { return await api('/api/youtube/feed?'+q); }
    catch (_) {
      const videos = [];
      for (const s of data.SHEIKHS) {
        if (channelId && channelId !== s.channelId && channelId !== s.legacyChannelId) continue;
        for (const v of s.featuredVideos) videos.push(Object.assign({},v,{channelId:s.channelId,sheikhName:s.name,
          category:s.specialty,published:null,thumbnail:'https://i.ytimg.com/vi/'+v.id+'/hqdefault.jpg',url:'https://www.youtube.com/watch?v='+v.id}));
      }
      return {ok:videos.length > 0,videos:videos.slice(0,limit),fromCache:true};
    }
  }
  const STANDALONE_TR = {
    en: { id: 20,  name: 'Saheeh International',  dir: 'ltr' },
    fr: { id: 31,  name: 'Muhammad Hamidullah',   dir: 'ltr' },
    tr: { id: 77,  name: 'Diyanet İşleri',        dir: 'ltr' },
    ur: { id: 234, name: 'فتح محمد جالندھری',      dir: 'rtl' },
    id: { id: 33,  name: 'Kemenag RI',            dir: 'ltr' },
    bn: { id: 161, name: 'Taisirul Quran',        dir: 'ltr' },
    ms: { id: 39,  name: 'Abdullah Basmeih',      dir: 'ltr' },
    ru: { id: 45,  name: 'Эльмир Кулиев',         dir: 'ltr' },
    de: { id: 27,  name: 'Bubenheim & Elyas',     dir: 'ltr' },
    zh: { id: 56,  name: '马坚 · Ma Jian',         dir: 'ltr' },
    es: { id: 83,  name: 'Sheikh Isa García',     dir: 'ltr' },
    fa: { id: 135, name: 'ترجمه فارسی',           dir: 'rtl' },
    hi: { id: 122, name: 'अज़ीज़ुल हक़ उमरी',       dir: 'ltr' },
    sw: { id: 49,  name: 'Ali Muhsin Al-Barwani', dir: 'ltr' }
  };
  const UPSTREAM_MUSHAF = 'https://newapi.hefzmoyaser.net';
  function stripHtml(s) {
    return String(s || '').replace(/<sup[^>]*>.*?<\/sup>/gi, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function parsePolygons(coords) {
    const shape = typeof coords === 'string' ? JSON.parse(coords) : coords;
    function collect(node) {
      if (!Array.isArray(node) || !node.length) return [];
      if (node.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))) {
        return node.length >= 3 ? [node.map(p => p.join(',')).join(' ')] : [];
      }
      return [].concat.apply([], node.map(collect));
    }
    return collect(shape);
  }
  async function fetchMushafPage(page) {
    try {
      const value = await api('/api/mushaf/page/'+encodeURIComponent(page));
      return Object.assign({},value,{imageUrl:base+value.imageUrl,fallbackImageUrl:value.remoteImageUrl});
    } catch (_) {
      // Non-rooted standalone fallback directly against public Quran APIs
      const p = Math.max(1, Math.min(604, Number(page) || 1));
      const imgUrl = UPSTREAM_MUSHAF + '/storage/mushaf_images/hafs/' + p + '.webp';
      try {
        const [vr, cr] = await Promise.all([
          fetch(UPSTREAM_MUSHAF + '/api/verses?page=' + p).then(r => r.json()),
          fetch(UPSTREAM_MUSHAF + '/api/page/coordinates?page=' + p).then(r => r.json())
        ]);
        const cList = Array.isArray(cr && cr.data) ? cr.data : [];
        const verses = (Array.isArray(vr && vr.data) ? vr.data : []).map((row, idx) => {
          const verseId = Number(row.verse_id);
          const ref = data.verseIdToSurahAyah(verseId) || { surah: 1, ayah: Number(row.verse_number) || 1 };
          const c = cList.find(x => Number(x.verse_id) === verseId) || cList[idx] || null;
          const shapes = c && c.coords ? parsePolygons(c.coords) : [];
          return Object.assign({ verseId, text: row.text || '', polygons: shapes, points: shapes[0] || '' }, ref);
        });
        if (verses.length) return { ok: true, page: p, viewBox: { w: 1447, h: 2297 }, imageUrl: imgUrl, fallbackImageUrl: imgUrl, verses };
      } catch (_) {}
      // Secondary CORS-guaranteed fallback via Quran.com v4
      const qRes = await fetch('https://api.quran.com/api/v4/verses/by_page/' + p + '?fields=text_uthmani').then(r => r.json());
      const verses = (qRes && Array.isArray(qRes.verses) ? qRes.verses : []).map(v => {
        const parts = String(v.verse_key || '1:1').split(':');
        const surah = Number(parts[0]) || 1, ayah = Number(parts[1]) || 1;
        const verseId = data.surahAyahToVerseId(surah, ayah) || 1;
        return { verseId, surah, ayah, surahName: (data.getSurahByNumber(surah) || {}).name || String(surah), text: v.text_uthmani || '', polygons: [], points: '' };
      });
      return { ok: verses.length > 0, page: p, viewBox: { w: 1447, h: 2297 }, imageUrl: imgUrl, fallbackImageUrl: imgUrl, verses };
    }
  }
  async function fetchWeather(lat = 30.0444, lng = 31.2357) {
    try { return await api('/api/weather?' + new URLSearchParams({ lat, lng })); }
    catch (_) {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=' + encodeURIComponent(lat) + '&longitude=' + encodeURIComponent(lng) + '&current=temperature_2m,weather_code,is_day');
      const j = await r.json();
      const cur = j && j.current ? j.current : {};
      return { ok: true, tempC: Math.round(Number(cur.temperature_2m) || 24), code: Number(cur.weather_code) || 0, isDay: !!cur.is_day, standalone: true };
    }
  }
  const TAFSIR_CACHE_LIMIT = 80;
  const tafsirCache = new Map();
  const tafsirInflight = new Map();
  const translationCache = new Map();
  const translationInflight = new Map();
  function lruGet(map, key) {
    if (!map.has(key)) return undefined;
    const val = map.get(key);
    map.delete(key);
    map.set(key, val);
    return val;
  }
  function lruSet(map, key, val) {
    if (map.has(key)) map.delete(key);
    map.set(key, val);
    if (map.size > TAFSIR_CACHE_LIMIT) map.delete(map.keys().next().value);
  }
  function hasCachedTafsir(s, a) {
    return tafsirCache.has(Number(s) + ':' + Number(a));
  }
  function hasCachedTranslation(s, a, lang = 'en') {
    const code = String(lang || 'en').toLowerCase().slice(0, 2);
    return translationCache.has(Number(s) + ':' + Number(a) + ':' + code);
  }
  function fetchTafsir(s, a) {
    const key = Number(s) + ':' + Number(a);
    const cached = lruGet(tafsirCache, key);
    if (cached) return Promise.resolve(cached);
    if (tafsirInflight.has(key)) return tafsirInflight.get(key);
    const run = async () => {
      let res;
      try {
        res = await api('/api/mushaf/tafsir/' + encodeURIComponent(s) + '/' + encodeURIComponent(a));
      } catch (_) {
        const r = await fetch('https://api.quran.com/api/v4/tafsirs/16/by_ayah/' + encodeURIComponent(s + ':' + a));
        const j = await r.json();
        const text = stripHtml(j && j.tafsir && j.tafsir.text);
        res = { ok: !!text, surah: Number(s), ayah: Number(a), text, source: 'التفسير الميسر' };
      }
      if (res && res.ok !== false && res.text) lruSet(tafsirCache, key, res);
      return res;
    };
    const p = run().then(
      v => { if (tafsirInflight.get(key) === p) tafsirInflight.delete(key); return v; },
      e => { if (tafsirInflight.get(key) === p) tafsirInflight.delete(key); throw e; }
    );
    tafsirInflight.set(key, p);
    return p;
  }
  function fetchTranslation(s, a, lang = 'en') {
    const code = String(lang || 'en').toLowerCase().slice(0, 2);
    const key = Number(s) + ':' + Number(a) + ':' + code;
    const cached = lruGet(translationCache, key);
    if (cached) return Promise.resolve(cached);
    if (translationInflight.has(key)) return translationInflight.get(key);
    const run = async () => {
      let res;
      try {
        res = await api('/api/mushaf/translation/' + encodeURIComponent(s) + '/' + encodeURIComponent(a) + '/' + encodeURIComponent(code));
      } catch (_) {
        const spec = STANDALONE_TR[code] || STANDALONE_TR.en;
        const r = await fetch('https://api.quran.com/api/v4/verses/by_key/' + encodeURIComponent(s + ':' + a) + '?translations=' + spec.id);
        const j = await r.json();
        const row = j && j.verse && Array.isArray(j.verse.translations) && j.verse.translations[0];
        const text = stripHtml(row && row.text);
        res = { ok: !!text, surah: Number(s), ayah: Number(a), lang: code, dir: spec.dir, text, source: spec.name };
      }
      if (res && res.ok !== false && res.text) lruSet(translationCache, key, res);
      return res;
    };
    const p = run().then(
      v => { if (translationInflight.get(key) === p) translationInflight.delete(key); return v; },
      e => { if (translationInflight.get(key) === p) translationInflight.delete(key); throw e; }
    );
    translationInflight.set(key, p);
    return p;
  }
  const panel = async state => {
    try { return (await api('/api/screen/'+state,'POST')).ok; } catch (_) { return false; }
  };
  function setDisplayMode(step) {
    return api('/api/display/mode', 'POST', { step: Number(step) || 0 });
  }
  function getDisplayStatus() {
    return api('/api/display/status');
  }
  function setSleepTimer(minutes) {
    return api('/api/sleep/set', 'POST', { minutes: Math.max(0, Math.trunc(Number(minutes) || 0)) });
  }
  function getSleepStatus() {
    return api('/api/sleep/status');
  }
  function getPowerConfig() {
    return api('/api/power/config');
  }
  function setPowerConfig(patch) {
    return api('/api/power/config', 'POST', patch || {});
  }
  function syncPrayerSchedule(prayers) {
    return api('/api/power/prayers', 'POST', { prayers: Array.isArray(prayers) ? prayers : [] });
  }
  function getCustom() {
    return api('/api/custom');
  }
  function saveCustom(custom) {
    return api('/api/custom', 'POST', custom || {});
  }
  function syncTvChannels(channels) {
    return companionFetch(base + '/api/custom/tv-channels', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ channels: Array.isArray(channels) ? channels : [] })
    }).catch(() => {});
  }
  function getOfflineMushafStatus() {
    return api('/api/mushaf/offline-status');
  }
  function startOfflineMushafDownload() {
    return api('/api/mushaf/download-all', 'POST', {});
  }
  function cancelOfflineMushafDownload() {
    return api('/api/mushaf/download-cancel', 'POST', {});
  }
  function getOfflineTafsirStatus() {
    return api('/api/offline/tafsir/status');
  }
  function startOfflineTafsirDownload() {
    return api('/api/offline/tafsir/start', 'POST', {});
  }
  function cancelOfflineTafsirDownload() {
    return api('/api/offline/tafsir/cancel', 'POST', {});
  }
  function reportRemote(payload) {
    return companionFetch(base + '/api/remote/report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload || {})
    }).catch(() => {});
  }
  function getAdhanCatalog() {
    return api('/api/adhan/catalog');
  }
  function prefetchAdhan(ids) {
    return api('/api/adhan/prefetch', 'POST', { ids });
  }
  function playAdhan(id) {
    return api('/api/adhan/play', 'POST', { id });
  }
  function getSettingsBackup() {
    return api('/api/settings');
  }
  function saveSettingsBackup(settings) {
    return companionFetch(base + '/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(settings || {})
    }).catch(() => {});
  }
  let _lastActivityReportMs = 0;
  function reportActivity() {
    const now = Date.now();
    if (now - _lastActivityReportMs < 15000) return;
    _lastActivityReportMs = now;
    companionFetch(base + '/api/power/activity', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    }).catch(() => {});
  }

  let _nativeAudio = !!(kit || window.PalmServiceBridge);
  let _audioTokenSeq = 0;
  let _lastAudioRev = 0;
  let _lastAudioToken = 0;
  let _audioQueue = Promise.resolve();
  const _audioListeners = new Set();
  let _audioES = null;
  let _audioReconnectTimer = null;
  let _audioReconnectMs = 2500;

  function hasNativeAudio() {
    return !!_nativeAudio;
  }
  function nextAudioToken() {
    return ++_audioTokenSeq;
  }
  function emitToListeners(parsed) {
    if (parsed && (parsed.type === 'next-room' || parsed.type === 'display-mode' || parsed.type === 'sleep-update' || parsed.type === 'sleep-ended' || parsed.type === 'custom-updated' || parsed.type === 'mushaf-offline' || parsed.type === 'remote-cmd' || parsed.type === 'settings-updated' || parsed.type === 'adhan-fired' || parsed.type === 'offline-tafsir')) {
      _audioListeners.forEach(fn => {
        try { fn(parsed); } catch (err) { console.warn('[TvBridge.audioEvent]', err); }
      });
      return;
    }
    if (parsed && Number.isFinite(parsed.rev)) {
      const rev = parsed.rev;
      const tok = Number.isFinite(parsed.token) ? parsed.token : 0;
      if (_lastAudioToken && tok && tok < _lastAudioToken) return;
      if (rev <= 1 && _lastAudioRev > 1) _lastAudioRev = 0;
      if (rev < _lastAudioRev) return;
      if (rev === _lastAudioRev && tok === _lastAudioToken && rev > 0) return;
      _lastAudioRev = rev;
      if (tok > _lastAudioToken) _lastAudioToken = tok;
    }
    _audioListeners.forEach(fn => {
      try { fn(parsed); } catch (err) { console.warn('[TvBridge.audioEvent]', err); }
    });
  }
  function reconcileAudioStatus() {
    if (!hasNativeAudio() || !_audioListeners.size) return;
    companionFetch(base + '/api/audio/status')
      .then(r => r.ok ? r.json() : null)
      .then(res => {
        const st = res && res.state;
        if (!st || !st.token) return;
        if (st.playing) emitToListeners({ type: 'playing', token: st.token, url: st.url, rev: st.rev });
        else if (st.paused) emitToListeners({ type: 'paused', token: st.token, url: st.url, rev: st.rev });
        else if (st.ended) emitToListeners({ type: 'ended', token: st.token, url: st.url, rev: st.rev });
        else if (st.error) emitToListeners({ type: 'error', token: st.token, url: st.url, error: st.error, rev: st.rev });
      })
      .catch(() => {});
  }
  function connectAudioEvents() {
    if (_audioES || !_audioListeners.size || typeof EventSource === 'undefined') return;
    if (_audioReconnectTimer) { clearTimeout(_audioReconnectTimer); _audioReconnectTimer = null; }
    try {
      const es = new EventSource(base + '/api/audio/events?client=launcher');
      _audioES = es;
      es.onopen = () => {
        _audioReconnectMs = 2500;
        if (_audioES === es) reconcileAudioStatus();
      };
      es.onmessage = ev => {
        if (!ev || !ev.data) return;
        let parsed;
        try { parsed = JSON.parse(ev.data); } catch (_) { return; }
        emitToListeners(parsed);
      };
      es.onerror = () => {
        if (_audioES !== es) return;
        try { es.close(); } catch (_) {}
        _audioES = null;
        if (_audioListeners.size && hasNativeAudio() && !_audioReconnectTimer) {
          const wait = _audioReconnectMs;
          _audioReconnectMs = Math.min(30000, Math.round(_audioReconnectMs * 1.6));
          _audioReconnectTimer = setTimeout(() => {
            _audioReconnectTimer = null;
            if (_audioListeners.size && hasNativeAudio()) connectAudioEvents();
          }, wait);
        }
      };
    } catch (_) {
      _audioES = null;
    }
  }
  function onNativeAudioEvent(cb) {
    if (typeof cb !== 'function') return () => {};
    _audioListeners.add(cb);
    if (hasNativeAudio()) connectAudioEvents();
    return () => {
      _audioListeners.delete(cb);
      if (!_audioListeners.size) {
        if (_audioReconnectTimer) { clearTimeout(_audioReconnectTimer); _audioReconnectTimer = null; }
        if (_audioES) { try { _audioES.close(); } catch (_) {} _audioES = null; }
      }
    };
  }
  function enqueueAudio(fn) {
    const run = _audioQueue.then(fn, fn);
    _audioQueue = run.catch(() => {});
    return run;
  }
  /** extra: { usbTrackId } — a companion USB track (GET /api/usb-quran id), played natively by the companion. */
  function audioPlay(urls, token, live, nextUrl, extra) {
    const list = Array.isArray(urls) ? urls : (urls ? [urls] : []);
    if (Number.isFinite(token) && token !== _lastAudioToken) {
      _lastAudioToken = token;
      _lastAudioRev = 0;
    }
    if (_audioListeners.size) connectAudioEvents();
    const payload = { urls: list, token, live: !!live };
    if (typeof nextUrl === 'string' && nextUrl.trim()) payload.nextUrl = nextUrl.trim();
    if (extra && typeof extra.usbTrackId === 'string' && extra.usbTrackId) payload.usbTrackId = extra.usbTrackId;
    return enqueueAudio(() => api('/api/audio/play', 'POST', payload));
  }
  function audioPause() {
    return enqueueAudio(() => api('/api/audio/pause', 'POST', {}));
  }
  function audioResume() {
    return enqueueAudio(() => api('/api/audio/resume', 'POST', {}));
  }
  function audioStop() {
    return enqueueAudio(() => api('/api/audio/stop', 'POST', {}));
  }
  function onHealth(h) {
    _nativeAudio = h.tv;
    if (_nativeAudio && _audioListeners.size) connectAudioEvents();
  }
  probeCompanion();

  function stopBeforeLeave() {
    if (window.AudioEngine && typeof window.AudioEngine.stop === 'function') {
      try { window.AudioEngine.stop(); } catch (_) {}
    } else if (hasNativeAudio()) {
      audioStop().catch(() => {});
    }
  }

  window.TvBridge = {
    companionBaseUrl:base,isTvEnvironment:() => !!(kit || window.PalmServiceBridge),
    /** true once /api/health answered; isCompanionDown: known absent right now (no request would be made). */
    isCompanionReachable:() => COMP.state === 'up',
    isCompanionDown:() => COMP.state === 'never' || (COMP.state === 'down' && Date.now() < COMP.retryAt),
    isStandaloneMode:() => !kit && !hasNativeAudio(),
    hasNativeAudio,nextAudioToken,audioPlay,audioPause,audioResume,audioStop,onNativeAudioEvent,
    getCatalogue,getChannels,findSatelliteChannel,invalidateCache,
    openApp:id => { stopBeforeLeave(); return action('open','app',id); },
    openInput:id => { stopBeforeLeave(); return action('open','input',id); },
    openChannel:id => { stopBeforeLeave(); return action('open','channel',id); },
    openYouTube:v => { stopBeforeLeave(); return openYouTube(v); },
    openLgHome:() => { stopBeforeLeave(); return action('lgHome'); },
    turnOffScreen:() => panel('off'),turnOnScreen:() => panel('on'),
    setDisplayMode,getDisplayStatus,setSleepTimer,getSleepStatus,
    getPowerConfig,setPowerConfig,syncPrayerSchedule,reportActivity,
    getCustom,saveCustom,syncTvChannels,
    getOfflineMushafStatus,startOfflineMushafDownload,cancelOfflineMushafDownload,
    getOfflineTafsirStatus,startOfflineTafsirDownload,cancelOfflineTafsirDownload,
    reportRemote,
    getAdhanCatalog,prefetchAdhan,playAdhan,getSettingsBackup,saveSettingsBackup,
    storageGet,storageSet,fetchWeather,
    fetchYouTubeFeed,fetchMushafPage,fetchTafsir,fetchTranslation,hasCachedTafsir,hasCachedTranslation,
    onCovered:fn => kit ? kit.onCovered(fn) : document.addEventListener('visibilitychange',() => fn(document.hidden)),
    onHome:fn => kit ? kit.onHome(fn) : document.addEventListener('webOSRelaunch',fn)
  };
})();

