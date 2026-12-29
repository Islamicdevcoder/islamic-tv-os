#!/usr/bin/env node
// Offline regression checks. Only page boundaries and verse references are used.
// The VM has no network, media pipeline, desktop APIs, or access to user storage.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const data = require('../app/js/data.js');
const boundaries = require('../android-app/offline/pages.json');
const scripts = ['audio-engine', 'mushaf-engine', 'local-quran'].map(name => {
  const file = path.join(__dirname, '../app/js/', name + '.js');
  return new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file });
});
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }
function deferred() {
  let resolve, reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
const settle = () => new Promise(resolve => setImmediate(resolve));
function page(n) {
  const from = boundaries[n - 1], to = boundaries[n];
  const verses = Array.from({ length: to - from }, (_, i) => {
    const verseId = from + i + 1;
    return { verseId, ...data.verseIdToSurahAyah(verseId) };
  });
  return { ok: true, page: n, verses, imageUrl: 'mock:page/' + n };
}
function position(ref, p, s, a) {
  assert.deepEqual(ref && [ref.page, ref.surah, ref.ayah], [p, s, a]);
}
function file(name, folder = 'A') {
  return { name, webkitRelativePath: folder + '/' + name, size: 123, lastModified: 456 };
}
function setup(options = {}) {
  const events = {}, actions = {}, nativeEvents = [], native = [], images = [], requests = [], revoked = [];
  const storage = new Map(), timers = new Map(), elements = {};
  let timerId = 0, objectId = 0, audioId = 0, portrait = !!options.single, observeRoot;
  const mock = {
    read: page, prefs: options.prefs, usb: () => [], images, native, requests, revoked, storage, actions, elements,
    emit(type, info) { for (const fn of events[type] || []) fn(info); },
    audio(type, token = native[native.length - 1].token) { nativeEvents.forEach(fn => fn({ token, type })); },
    rotate() { portrait = !portrait; observeRoot(); },
    fire(delay) {
      const list = [...timers].filter(([, t]) => t.delay === delay);
      assert.ok(list.length, 'no timer with delay ' + delay);
      for (const [id, t] of list) if (timers.delete(id)) t.fn();
    }
  };
  const el = elements.tvAudio = {
    isConnected: true, paused: true, ended: false, currentTime: 0, src: '', starts: 0,
    play() { this.starts++; this.paused = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    load() { this.currentTime = 0; this.ended = false; },
    removeAttribute(key) { this[key] = ''; }
  };
  const root = { lang: 'en', classList: { contains: key => key === 'is-mobile-portrait' && portrait } };
  const bridge = {
    storageGet: async key => key === 'mushaf_prefs' ? mock.prefs : null,
    storageSet: async (key, value) => storage.set(key, value),
    fetchMushafPage: async n => { requests.push(n); return mock.read(n); },
    companionBaseUrl: 'https://fixture.invalid',
    hasNativeAudio: () => !!options.native,
    nextAudioToken: () => ++audioId,
    onNativeAudioEvent: fn => nativeEvents.push(fn),
    audioPlay: async ([src], token) => { native.push({ src, token }); },
    audioStop: async () => true, audioResume: async () => true, audioPause: async () => true
  };
  const api = {
    lang: () => 'en', n: String, t: key => key, toast() {},
    surahName: n => data.getSurahByNumber(n).en,
    hydrateIcons() {}, invalidateFocus() {},
    registerActions: map => Object.assign(actions, map)
  };
  if (options.ui) {
    function element() {
      return { dataset: {}, classList: { contains: key => key === 'is-active', toggle() {} },
        querySelector: () => null, querySelectorAll: () => mock.bookImages || [] };
    }
    for (const id of ['room-mushaf', 'book', 'm-loadstate', 'mls-retry']) elements[id] = element();
  }
  const context = vm.createContext({
    IslamicData: data, TvBridge: bridge, __ISLAMIC_APP__: { v53: api },
    __PHONE_TEXT_MUSHAF__: options.text, navigator: {}, console: { warn() {} },
    addEventListener(name, fn) { (events[name] || (events[name] = [])).push(fn); },
    setTimeout(fn, delay) { timers.set(++timerId, { fn, delay }); return timerId; },
    clearTimeout: id => timers.delete(id), setInterval() {}, clearInterval() {},
    localStorage: {
      getItem: k => storage.get(k) || null, setItem: (k, v) => storage.set(k, v), removeItem: k => storage.delete(k)
    },
    document: {
      documentElement: root, getElementById: id => elements[id] || null,
      createElement: () => ({}), querySelectorAll: () => mock.bookImages || []
    },
    MutationObserver: class {
      constructor(fn) { this.fn = fn; }
      observe(node) { if (node === root) observeRoot = this.fn; }
    },
    Image: class { constructor() { images.push(this); } },
    URL: { createObjectURL: () => 'blob:fixture/' + ++objectId, revokeObjectURL: url => revoked.push(url) },
    fetch: async url => String(url).endsWith('/api/usb-quran')
      ? { ok: true, json: async () => mock.usb() } : { ok: true }
  });
  context.window = context;
  scripts.forEach(script => script.runInContext(context));
  return Object.assign(mock, {
    M: context.MushafEngine, A: context.AudioEngine, L: context.LocalQuran, el, bridge, ctx: context,
    st: context.MushafEngine.getState
  });
}

test('two-page and phone text navigation cover all chapter and juz starts', async () => {
  for (const text of [false, true]) {
    const { M, st, images } = setup({ text });
    for (const ch of data.SURAHS) {
      await M.goToSurah(ch.num);
      position(st().activeAyah, ch.startPage, ch.num, 1);
    }
    for (const [index, p] of data.JUZ_PAGES.entries()) {
      await M.goToJuz(index + 1);
      assert.equal(st().activeAyah.verseId, data.JUZ_START_VERSE_IDS[index]);
      assert.equal(st().savedPage, p);
    }
    if (text) assert.equal(images.length, 0);
  }
});
test('every page selects its own first verse, and eviction releases decoded images', async () => {
  for (const options of [{}, { single: true }, { text: true }]) {
    const h = setup(options);
    for (let n = 1; n <= 604; n++) {
      await h.M.goToPage(n);
      assert.equal(h.st().savedPage, n);
      assert.equal(h.st().activeAyah.verseId, boundaries[n - 1] + 1);
    }
    assert.equal(h.requests.length, 604);
    assert.ok(h.images.filter(img => img.src).length <= 4);
    h.M.clearImageCache();
    assert.ok(h.images.every(img => !img.src));
  }
});
test('out-of-order or incomplete verse rows cannot silently skip an ayah', async () => {
  const h = setup();
  await h.M.goToPage(1);
  h.M.selectAyah(1, 3);
  h.read = n => {
    const result = page(n);
    if (n === 3) result.verses.splice(1, 1);
    return result;
  };
  await h.M.goToPage(3);
  assert.ok(h.st().pageError);
  assert.deepEqual([h.st().savedPage, h.st().savedSurah, h.st().savedAyah], [1, 1, 3]);
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 3, 2, 6);
});
test('failed chapter jump survives rotation and Retry on a shared page', async () => {
  const h = setup();
  h.read = () => { throw Error('offline'); };
  await h.M.goToSurah(114);
  h.rotate();
  await settle();
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 604, 114, 1);
});
test('pending page turn survives rotation without reverting to the old verse', async () => {
  const h = setup(), gate = deferred();
  await h.M.goToPage(1);
  h.read = n => n === 3 ? gate.promise : page(n);
  h.M.nextSpread();
  h.rotate();
  gate.resolve(page(3));
  await settle();
  assert.equal(h.st().rightPage, 3);
  assert.equal(h.st().leftPage, null);
});
test('new verse selection cancels a slow turn without marking pages read', async () => {
  const h = setup(), gate = deferred();
  await h.M.goToPage(1);
  h.read = n => n === 3 ? gate.promise : page(n);
  h.M.nextSpread();
  assert.ok(h.M.selectAyah(2, 4));
  gate.resolve(page(3));
  await settle();
  position(h.st().activeAyah, 2, 2, 4);
  assert.equal(h.st().loading, false);
  assert.equal(h.M.getKhatmahStats().readCount, 0);
});
test('Retry reuses the successful half of an otherwise offline spread', async () => {
  const h = setup();
  h.read = n => { if (n === 604) throw Error('offline'); return page(n); };
  await h.M.goToSurah(114);
  h.read = n => { if (n === 603) throw Error('no longer available'); return page(n); };
  assert.equal(await h.M.retrySpread(), true);
  position(h.st().activeAyah, 604, 114, 1);
  assert.deepEqual(h.requests, [603, 604, 604]);
});
test('image retry does not discard a loaded verse or refetch metadata offline', async () => {
  const h = setup();
  await h.M.goToPage(2);
  h.M.selectAyah(2, 4);
  h.bookImages = [{ dataset: {}, getAttribute: () => 'mock:page/2', classList: { contains: () => false } }];
  h.read = () => { throw Error('offline'); };
  await h.M.retrySpread();
  position(h.st().activeAyah, 2, 2, 4);
  assert.equal(h.bookImages[0].src, 'mock:page/2');
  assert.deepEqual(h.requests, [1, 2]);
});
test('previous verse Retry picks the last verse of the preceding page', async () => {
  const h = setup({ text: true });
  await h.M.goToPage(3);
  h.read = () => { throw Error('offline'); };
  await h.M.prevAyah(false);
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 2, 2, 5);
});
test('audio page retry restores the requested ayah without starting playback', async () => {
  const h = setup();
  await h.M.goToPage(1);
  h.read = () => { throw Error('offline'); };
  await h.M.playFromAyah(114, 4, 604);
  assert.ok(h.st().playbackError);
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 604, 114, 4);
  assert.equal(h.el.starts, 0);
});
test('wrong page and missing requested chapter cannot overwrite a valid bookmark', async () => {
  const h = setup();
  await h.M.goToPage(2);
  h.M.selectAyah(2, 4);
  h.read = n => n === 604 ? page(603) : page(n);
  await h.M.goToSurah(114);
  assert.ok(h.st().pageError);
  h.read = n => {
    const result = page(n);
    if (n === 604) result.verses = result.verses.filter(v => v.surah !== 114);
    return result;
  };
  assert.equal(await h.M.retrySpread(), false);
  assert.deepEqual([h.st().savedPage, h.st().savedSurah, h.st().savedAyah], [2, 2, 4]);
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 604, 114, 1);
});
test('a late superseded page cannot clobber the current selection', async () => {
  const h = setup(), gate = deferred();
  h.read = n => n === 604 ? gate.promise : page(n);
  const old = h.M.goToSurah(114);
  await h.M.goToSurah(2);
  gate.reject(Error('offline'));
  await old;
  position(h.st().activeAyah, 2, 2, 1);
  assert.equal(h.st().pageError, null);
});
test('leaving the reader releases images even when prefetch completes later', async () => {
  const h = setup(), gate = deferred();
  await h.M.goToPage(1);
  h.read = async n => { await gate.promise; return page(n); };
  h.fire(320);
  h.M.clearImageCache();
  gate.resolve();
  await settle();
  assert.ok(h.images.every(img => !img.src));
});

test('Play after a failed jump honors the requested chapter on the left page', async () => {
  const h = setup();
  h.read = () => { throw Error('offline'); };
  await h.M.goToSurah(114);
  h.read = page;
  await h.M.playCurrentSpread();
  position(h.st().playingAyah, 604, 114, 1);
  assert.match(h.el.src, /001001\.mp3$/);
  h.el.onended();
  assert.match(h.el.src, /114001\.mp3$/);
});
test('failed resume does not substitute a collocated verse or lose the bookmark on Retry', async () => {
  const h = setup({ prefs: { page: 604, surah: 114, ayah: 4 } });
  h.read = n => {
    const result = page(n);
    if (n === 604) result.verses = result.verses.filter(v => v.surah !== 114);
    return result;
  };
  await h.M.resumeAudio();
  assert.equal(h.el.starts, 0);
  assert.ok(h.st().playbackError);
  assert.deepEqual([h.st().savedPage, h.st().savedSurah, h.st().savedAyah], [604, 114, 4]);
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 604, 114, 4);
});
test('late preference load cannot start audio after Stop', async () => {
  const gate = deferred(), h = setup({ prefs: gate.promise });
  const resume = h.M.resumeAudio();
  h.M.stop();
  gate.resolve({ page: 604, surah: 114, ayah: 4 });
  await resume;
  assert.equal(h.el.starts, 0);
  assert.equal(h.A.getState().active, false);
});
test('a newer local playback owns the element even if resume preferences arrive late', async () => {
  const gate = deferred(), h = setup({ prefs: gate.promise });
  const resume = h.M.resumeAudio();
  h.L.loadFiles([file('002.mp3')]);
  h.L.play('s2');
  gate.resolve({ page: 604, surah: 114, ayah: 4 });
  await resume;
  assert.equal(h.A.getState().localKey, 's2');
  assert.match(h.el.src, /^blob:/);
});
test('a slow ayah lookup cannot replace a later deliberate navigation', async () => {
  const gate = deferred(), h = setup();
  h.read = async n => { if (n !== 1 && n !== 2) await gate.promise; return page(n); };
  const old = h.M.playFromAyah(2, 255);
  await settle();
  await h.M.goToSurah(1);
  assert.equal(h.A.getState().loading, false, 'the bridge may never answer');
  gate.resolve();
  await old;
  position(h.st().activeAyah, 1, 1, 1);
  assert.equal(h.A.getState().loading, false);
  assert.equal(h.el.starts, 0);
});
test('companion Adhan cancels a pending replacement ayah without stopping the Adhan or resuming the old ayah', async () => {
  const h = setup({ native: true }), gate = deferred();
  await h.M.playFromAyah(1, 2, 1);
  h.audio('playing');
  h.read = async n => { await gate.promise; return page(n); };
  const pending = h.M.playFromAyah(114, 4, 604);
  await settle();
  assert.ok(h.st().loading);
  let stops = 0;
  h.bridge.audioStop = async () => { ++stops; return true; };
  assert.equal(h.A.suspendForAdhan({ companionAdhan: true }), null);
  gate.resolve();
  await pending;
  assert.equal(h.native.length, 1);
  assert.equal(stops, 0);
  assert.equal(h.A.getState().active, false);
  assert.equal(h.A.resumeAfterAdhan(), false);
  position(h.st().activeAyah, 1, 1, 2);
});
test('confirmed LG recitation resumes the interrupted ayah exactly once after Adhan', async () => {
  const h = setup({ native: true });
  await h.M.playFromAyah(1, 3, 1);
  h.audio('playing');
  h.A.suspendForAdhan({ companionAdhan: true });
  assert.equal(h.native.length, 1);
  assert.equal(h.A.resumeAfterAdhan(), true);
  assert.equal(h.A.resumeAfterAdhan(), false);
  await settle();
  assert.equal(h.native.length, 2);
  assert.equal(h.native[1].src, h.native[0].src);
});
test('recitation returning after the Adhan leaves a page turned during the dua in place', async () => {
  for (const moved of [false, true]) {
    const h = setup();
    await h.M.playFromAyah(1, 3, 1);
    h.el.onplaying();
    h.A.suspendForAdhan();
    if (moved) await h.M.goToPage(3);
    const at = h.st().rightPage;
    assert.equal(h.A.resumeAfterAdhan(), true);
    await settle();
    await settle();
    assert.equal(h.st().rightPage, at);
    position(h.st().playingAyah, 1, 1, 3);
    assert.match(h.el.src, /001003\.mp3$/);
    assert.equal(h.el.starts, 2);
  }
});
test('an ayah another app silenced stays paused until Play', async () => {
  const h = setup();
  await h.M.playFromAyah(2, 5, 2);
  h.el.onplaying();
  h.el.paused = true; // Chromium pauses the element when another app takes the sound
  h.el.onpause();
  assert.equal(h.A.getState().playing, false);
  assert.throws(() => h.fire(15000), /no timer/, 'a stall check would take the sound back');
  assert.equal(h.el.starts, 1);
  h.A.togglePlay('play');
  await settle();
  assert.equal(h.el.starts, 2);
  position(h.st().playingAyah, 2, 2, 5);
});
test('reconnect cannot undo Pause and a new reading selection after a failed ayah lookup', async () => {
  const h = setup();
  await h.M.goToPage(1);
  h.read = () => { throw Error('offline'); };
  await h.M.playFromAyah(114, 4, 604);
  assert.ok(h.st().playbackError);
  h.A.togglePlay('pause');
  h.read = page;
  await h.M.goToPage(42);
  const requests = h.requests.length;
  h.emit('online');
  await settle();
  assert.equal(h.st().rightPage, 41);
  assert.equal(h.requests.length, requests);
  assert.equal(h.el.starts, 0);
});
test('stale HTML callbacks from the previous verse cannot interrupt the current one', async () => {
  const h = setup();
  await h.M.playFromAyah(1, 2, 1);
  h.el.onplaying();
  const ended = h.el.onended, error = h.el.onerror;
  ended();
  h.el.onplaying();
  ended();
  error();
  position(h.st().playingAyah, 1, 1, 3);
  assert.equal(h.A.getState().retryAt, 0);
  assert.equal(h.el.starts, 2);
  assert.equal(h.st().playing, true);
});
test('late play rejection and stale playing event cannot cancel scheduled recovery', async () => {
  const h = setup(), gate = deferred();
  h.el.play = () => gate.promise;
  await h.M.playFromAyah(1, 2, 1);
  const playing = h.el.onplaying;
  h.el.onerror();
  gate.reject({ name: 'AbortError' });
  playing();
  await settle();
  assert.ok(h.A.getState().retryAt > 0);
  assert.equal(h.st().playing, false);
  h.fire(5000);
  assert.match(h.el.src, /001002\.mp3$/);
  assert.equal(typeof h.el.onplaying, 'function');
});
test('retry restores the previous media offset when early seeking is unavailable', async () => {
  const h = setup();
  let current = 0, metadata = true;
  Object.defineProperty(h.el, 'currentTime', {
    get: () => current,
    set: n => { if (!metadata) throw Error('not ready'); current = n; }
  });
  await h.M.playFromAyah(1, 2, 1);
  h.el.onplaying();
  current = 3.75;
  h.el.onerror();
  current = 0;
  metadata = false;
  h.A.retryNow();
  metadata = true;
  if (h.el.onloadedmetadata) h.el.onloadedmetadata();
  assert.equal(current, 3.75);
});
for (const native of [false, true]) {
  test((native ? 'LG' : 'HTML') + ' manual retry after exhaustion preserves the basmala and exact target', async () => {
    const h = setup({ native });
    const src = () => native ? h.native[h.native.length - 1].src : h.el.src;
    await h.M.playFromAyah(114, 1, 604);
    const original = src();
    assert.match(original, /001001\.mp3$/);
    for (let attempt = 0; attempt <= 8; attempt++) {
      if (native) h.audio('error'); else h.el.onerror();
      if (attempt < 8) h.fire([5000, 15000, 30000, 60000][Math.min(attempt, 3)]);
    }
    assert.ok(h.st().playbackError);
    h.A.togglePlay('pause');
    h.emit('online');
    await settle();
    assert.equal(native ? h.native.length : h.el.starts, 9);
    assert.equal(h.A.getState().retryCount, 8);
    assert.equal(h.A.retryNow(), true);
    assert.equal(src(), original);
    if (native) h.audio('ended'); else h.el.onended();
    assert.match(src(), /114001\.mp3$/);
    position(h.st().playingAyah, 604, 114, 1);
  });
}
test('LG explicit Pause cancels a loading ayah while duplicate Play and toggle leave it alone', async () => {
  const h = setup({ native: true });
  await h.M.playFromAyah(1, 2, 1);
  let stops = 0;
  h.bridge.audioStop = async () => { ++stops; return true; };
  h.A.togglePlay('play');
  h.M.togglePlay();
  assert.equal(stops, 0);
  assert.equal(h.A.getState().loading, true);
  h.A.togglePlay('pause');
  h.audio('playing');
  h.audio('ended');
  assert.equal(stops, 1);
  assert.equal(h.native.length, 1);
  assert.equal(h.A.getState().active, false);
  assert.equal(h.st().playing, false);
  position(h.st().activeAyah, 1, 1, 2);
});
test('LG cannot send Play or Resume after a loading-state listener has already cancelled the ayah', async () => {
  for (const resume of [false, true]) {
    const h = setup({ native: true });
    let resumes = 0;
    h.bridge.audioResume = async () => { ++resumes; return true; };
    if (resume) {
      await h.M.playFromAyah(1, 2, 1);
      h.audio('playing');
      h.A.togglePlay('pause');
    }
    h.A.subscribe(bar => {
      if (bar.mode === 'mushaf' && bar.loading && h.st().playingAyah) h.A.togglePlay('pause');
    });
    if (resume) h.A.togglePlay('play');
    else await h.M.playFromAyah(1, 2, 1);
    assert.equal(h.A.getState().active, false);
    assert.equal(h.native.length, resume ? 1 : 0);
    assert.equal(resumes, 0);
  }
});
test('LG hardware Pause during a loading verse passes through the launcher exactly once', async () => {
  const h = setup({ native: true });
  const app = fs.readFileSync(path.join(__dirname, '../app/js/app.js'), 'utf8');
  const start = app.indexOf('  function transport(cmd)');
  const end = app.indexOf('  function updateNdQuickLaunch()', start);
  assert.ok(start >= 0 && end > start);
  const transport = vm.runInNewContext(app.slice(start, end) + '\ntransport', {
    window: h.ctx, AE: h.A, ME: h.M, audioState: h.A.getState, activeRoom: 'mushaf',
    ae: (name, ...args) => h.A[name](...args), me: (name, ...args) => h.M[name](...args)
  });
  await h.M.playFromAyah(1, 2, 1);
  let stops = 0;
  h.bridge.audioStop = async () => { ++stops; return true; };
  transport('play');
  transport('toggle');
  assert.equal(stops, 0);
  assert.equal(h.A.getState().loading, true);
  transport('pause');
  h.audio('playing');
  assert.equal(stops, 1);
  assert.equal(h.native.length, 1);
  assert.equal(h.A.getState().active, false);
});

test('LG pause wins over a late ended event for the same token', async () => {
  const h = setup({ native: true });
  await h.M.playFromAyah(1, 2, 1);
  h.audio('playing');
  h.M.togglePlay();
  h.audio('ended');
  assert.equal(h.native.length, 1);
  assert.equal(h.M.isPaused(), true);
  h.M.togglePlay();
  h.audio('playing');
  h.audio('ended');
  assert.equal(h.native.length, 2);
  position(h.st().playingAyah, 1, 1, 3);
});
test('LG duplicate terminal events do not restart a completed verse while a page loads', async () => {
  const h = setup({ native: true }), gate = deferred();
  await h.M.playFromAyah(2, 5, 2);
  h.audio('playing');
  h.read = async n => { await gate.promise; return page(n); };
  h.audio('ended');
  h.audio('error');
  assert.equal(h.A.getState().retryAt, 0);
  gate.resolve();
  await settle();
  position(h.st().playingAyah, 3, 2, 6);
  assert.equal(h.native.length, 2);
});
test('three repeats, pause, successive skips and Stop still work', async () => {
  const h = setup();
  await h.M.playFromAyah(1, 2, 1);
  h.el.onplaying();
  h.M.setRepeatMode('ayah3');
  for (let n = 1; n <= 3; n++) {
    h.el.onended();
    h.el.onplaying();
    position(h.st().playingAyah, 1, 1, n < 3 ? 2 : 3);
  }
  h.M.togglePlay();
  await h.M.nextAyah();
  await h.M.nextAyah();
  position(h.st().activeAyah, 1, 1, 5);
  assert.equal(h.st().playing, false);
  h.M.stop();
  assert.equal(h.A.getState().active, false);
});

test('timeout Retry replaces a hung request and ignores its later failure', async () => {
  const h = setup({ ui: true }), gate = deferred();
  h.read = n => n === 604 ? gate.promise : page(n);
  const old = h.M.goToSurah(114);
  await settle();
  h.fire(10000);
  assert.equal(h.elements['mls-retry'].hidden, false);
  h.read = page;
  h.actions.mushafRetry();
  await settle();
  gate.reject(Error('late'));
  await old;
  assert.equal(h.elements['m-loadstate'].hidden, true);
  position(h.st().activeAyah, 604, 114, 1);
  assert.deepEqual(h.requests, [603, 604, 604]);
});
test('a fresh page request replaces an old failure card while it loads', async () => {
  const h = setup({ ui: true }), gate = deferred();
  h.read = () => { throw Error('offline'); };
  await h.M.goToSurah(114);
  h.read = async n => { await gate.promise; return page(n); };
  const next = h.M.goToPage(19);
  assert.equal(h.elements['m-loadstate'].dataset.state, 'loading');
  assert.equal(h.elements['mls-retry'].hidden, true);
  gate.resolve();
  await next;
  assert.equal(h.elements['m-loadstate'].hidden, true);
});
test('retry after both image sources failed tries the original local image again', async () => {
  const h = setup({ ui: true });
  h.read = n => ({ ...page(n), fallbackImageUrl: 'mock:remote/' + n });
  await h.M.goToPage(2);
  const img = { dataset: { fb: '1' }, getAttribute: () => 'mock:remote/2', classList: { contains: () => false } };
  h.bookImages = [img];
  await h.M.retrySpread();
  assert.equal(img.src, 'mock:page/2');
  assert.equal(img.dataset.fb, '');
});
test('rapid turns and an offline paused skip preserve the pending page retry', async () => {
  const h = setup();
  await h.M.playFromAyah(1, 2, 1);
  h.el.onplaying();
  h.M.togglePlay();
  h.M.clearImageCache();
  h.read = () => { throw Error('offline'); };
  h.M.nextSpread();
  h.M.nextSpread();
  h.M.clearImageCache();
  await h.M.nextAyah(false);
  h.fire(120);
  await settle();
  assert.ok(h.st().pageError);
  assert.equal(h.st().pendingTarget, 5);
  await h.M.nextAyah(true);
  assert.ok(h.st().playbackError);
  assert.equal(h.st().pendingTarget, 5);
  h.M.stop();
  h.read = page;
  await h.M.retrySpread();
  assert.equal(h.st().rightData.page, 5);
});
test('background advance preserves the page across an offline boundary and cache release', async () => {
  const h = setup();
  await h.M.playFromAyah(2, 5, 2);
  h.el.onplaying();
  await h.M.goToPage(604);
  h.M.clearImageCache();
  h.read = () => { throw Error('offline'); };
  h.el.onended();
  await settle();
  position(h.st().playingAyah, 3, 2, 6);
  assert.equal(h.st().activeAyah.page, 604);
  assert.equal(h.st().savedPage, 3);
  assert.match(h.el.src, /002006\.mp3$/);
  // Neither the old page nor a guessed number should be saved when the page
  // bounds are unavailable. The next successful lookup repairs the reference.
  h.el.onended();
  await settle();
  assert.equal(h.st().playingAyah.ayah, 7);
  assert.equal(h.st().savedAyah, 6);
  h.read = page;
  h.el.onended();
  await settle();
  position(h.st().playingAyah, 3, 2, 8);
  await h.M.returnToRecitation();
  position(h.st().activeAyah, 3, 2, 8);
});
test('stop cancels a delayed audio page request without moving the existing bookmark', async () => {
  const h = setup(), gate = deferred();
  await h.M.goToPage(1);
  h.M.selectAyah(1, 4);
  h.read = async n => { await gate.promise; return page(n); };
  const old = h.M.playFromAyah(114, 3, 604);
  await settle();
  h.M.stop();
  gate.resolve();
  await old;
  assert.equal(h.el.starts, 0);
  assert.equal(h.st().loading, false);
  position(h.st().activeAyah, 1, 1, 4);
  assert.deepEqual([h.st().savedPage, h.st().savedSurah, h.st().savedAyah], [1, 1, 4]);
});
test('a slow storage bridge only drains the current and most recent complete snapshots', async () => {
  const h = setup(), gate = deferred(), writes = [];
  h.bridge.storageSet = async (key, value) => { writes.push(value); await gate.promise; };
  await h.M.goToPage(1);
  await settle();
  for (let i = 1; i <= 64; i++) h.M.markPageRead(i);
  h.M.selectAyah(2, 4);
  const saved = JSON.parse(h.storage.get('itv.mushaf.position'));
  assert.deepEqual([saved.page, saved.surah, saved.ayah, saved.readPages.length], [2, 2, 4, 64]);
  gate.resolve();
  await settle();
  assert.equal(writes.length, 2);
  assert.deepEqual(JSON.parse(JSON.stringify(writes[1])), saved);
});

test('the audio Retry button repeats a failed page lookup with the original reciter and ayah', async () => {
  const h = setup();
  await h.M.goToPage(1);
  h.M.setReciter('minshawi');
  h.read = () => { throw Error('offline'); };
  await h.M.playFromAyah(114, 4, 604);
  assert.ok(h.st().playbackError);
  assert.ok(h.A.getState().title.includes(data.getSurahByNumber(114).name));
  assert.match(h.A.getState().title, /Ayah 4$/);
  h.read = page;
  assert.equal(h.M.retryNow(), true);
  await settle();
  position(h.st().playingAyah, 604, 114, 4);
  const folder = data.RECITERS.find(r => r.id === 'minshawi').everyayahFolder;
  assert.ok(h.el.src.endsWith('/' + folder + '/114004.mp3'));
  assert.equal(h.el.starts, 1);
});
for (const native of [false, true]) {
  test((native ? 'LG' : 'HTML') + ' a returning network resumes the exact ayah once after retries ran out', async () => {
    for (const block of ['', 'pause', 'adhan', 'moved']) {
      const h = setup({ native });
      const starts = () => native ? h.native.length : h.el.starts;
      const src = () => native ? h.native[h.native.length - 1].src : h.el.src;
      await h.M.playFromAyah(114, 4, 604);
      for (let attempt = 0; attempt <= 8; attempt++) {
        if (native) h.audio('error'); else h.el.onerror();
        if (attempt < 8) h.fire([5000, 15000, 30000, 60000][Math.min(attempt, 3)]);
      }
      assert.ok(h.st().playbackError);
      if (block === 'pause') h.A.togglePlay('pause');
      if (block === 'adhan') h.A.suspendForAdhan({ companionAdhan: true });
      if (block === 'moved') await h.M.goToPage(42);
      const before = starts();
      for (let i = 0; i < 5; i++) h.emit('online');
      await settle();
      assert.equal(starts() - before, block ? 0 : 1, block || 'network return');
      if (!block) assert.match(src(), /114004\.mp3$/);
      else if (block !== 'moved') assert.equal(h.M.retryNow(), true, 'Retry still works after ' + block);
    }
  });
}
test('a failed audio search retries its ayah even with an unrelated reader retry pending', async () => {
  const h = setup();
  h.read = () => { throw Error('offline'); };
  await h.M.goToPage(19);
  await h.M.playFromAyah(2, 255);
  assert.equal(h.st().pendingTarget, 19);
  h.read = page;
  assert.equal(h.M.retryNow(), true);
  await settle();
  position(h.st().playingAyah, 42, 2, 255);
  assert.match(h.el.src, /002255\.mp3$/);
});
test('Stop disarms the audio Retry button without clearing the reader target', async () => {
  const h = setup();
  h.read = () => { throw Error('offline'); };
  await h.M.playFromAyah(114, 2, 604);
  h.M.stop();
  assert.equal(h.M.retryNow(), false);
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 604, 114, 2);
  assert.equal(h.el.starts, 0);
});
test('late audio search respects a new selection on the existing visible spread', async () => {
  const h = setup(), gate = deferred();
  await h.M.goToPage(1);
  h.read = async n => { await gate.promise; return page(n); };
  const old = h.M.playFromAyah(2, 255);
  await settle();
  h.M.selectAyah(2, 4);
  assert.equal(h.A.getState().loading, false);
  gate.resolve();
  await old;
  position(h.st().activeAyah, 2, 2, 4);
  assert.equal(h.el.starts, 0);
});
test('visual retry settles an abandoned audio request even if its bridge promise never resolves', async () => {
  const h = setup({ ui: true }), gate = deferred();
  await h.M.goToPage(1);
  h.read = n => n === 604 ? gate.promise : page(n);
  const old = h.M.playFromAyah(114, 4, 604);
  await settle();
  h.fire(10000);
  h.read = page;
  await h.M.retrySpread();
  position(h.st().activeAyah, 604, 114, 4);
  assert.equal(h.A.getState().loading, false);
  gate.resolve(page(604));
  await old;
  assert.equal(h.el.starts, 0);
});
test('page repeat, Hifz wrap, and the last ayah preserve their original bounds', async () => {
  const h = setup();
  h.M.setRepeatMode('page');
  await h.M.playFromAyah(2, 5, 2);
  h.el.onended();
  position(h.st().playingAyah, 2, 2, 1);
  assert.match(h.el.src, /001001\.mp3$/);
  h.el.onended();
  assert.match(h.el.src, /002001\.mp3$/);
  h.M.setHifzRange({ ...page(2).verses[3], page: 2 }, { ...page(2).verses[4], page: 2 });
  await settle();
  h.el.onended();
  position(h.st().playingAyah, 2, 2, 5);
  h.el.onended();
  position(h.st().playingAyah, 2, 2, 4);
  h.M.clearHifzRange();
  await h.M.playFromAyah(114, 6, 604);
  h.el.onended();
  assert.equal(h.A.getState().active, false);
  assert.equal(h.st().playingAyah, null);
});
test('a late native request rejection cannot undo a confirmed playing event', async () => {
  const h = setup({ native: true }), gate = deferred();
  h.bridge.audioPlay = ([src], token) => { h.native.push({ src, token }); return gate.promise; };
  await h.M.playFromAyah(1, 3, 1);
  h.audio('playing');
  gate.reject(Error('late'));
  await settle();
  assert.equal(h.st().playing, true);
  assert.equal(h.A.getState().retryAt, 0);
});
test('a late HTML play rejection cannot undo a confirmed playing event', async () => {
  const h = setup(), gate = deferred();
  h.el.play = () => gate.promise;
  await h.M.playFromAyah(1, 3, 1);
  h.el.onplaying();
  gate.reject(Error('late'));
  await settle();
  assert.equal(h.st().playing, true);
  assert.equal(h.A.getState().retryAt, 0);
});
for (const native of [false, true]) {
  test((native ? 'LG' : 'HTML') + ' successful visual Retry of a paused skip also moves Resume', async () => {
    const h = setup({ native });
    await h.M.playFromAyah(2, 6, 3);
    if (native) h.audio('playing'); else h.el.onplaying();
    h.M.togglePlay();
    h.read = () => { throw Error('offline'); };
    await h.M.prevAyah();
    assert.ok(h.st().pageError);
    h.read = page;
    await h.M.retrySpread();
    position(h.st().activeAyah, 2, 2, 5);
    assert.equal(h.st().playing, false);
    h.M.togglePlay();
    await settle();
    position(h.st().playingAyah, 2, 2, 5);
    assert.match(native ? h.native[h.native.length - 1].src : h.el.src, /002005\.mp3$/);
  });
}
test('a legacy bookmark pointing at the prior page is recovered by exact verse', async () => {
  for (const audio of [true, false]) {
    const h = setup({ prefs: { page: 2, surah: 2, ayah: 6 } });
    if (audio) await h.M.resumeAudio();
    else await h.M.init();
    position(h.st().activeAyah, 3, 2, 6);
    assert.equal(h.st().savedPage, 3);
    assert.equal(h.st().pageError, null);
    if (audio) assert.match(h.el.src, /002006\.mp3$/);
  }
});
test('local chapter matching is independent of the display language', () => {
  const { L } = setup();
  for (const ch of data.SURAHS) {
    assert.equal(L.surahFromName(ch.name + '.mp3'), ch.num);
    assert.equal(L.surahFromName('سورة ' + ch.name + '.ogg'), ch.num);
    assert.equal(L.surahFromName(ch.en + '.m4a'), ch.num);
  }
  assert.equal(L.surahFromName('٠١٨_Kahf.mp3'), 18);
  assert.equal(L.surahFromName('۱۱۴.ogg'), 114);
  assert.equal(L.surahFromName('Juz 20.mp3'), 0);
  assert.equal(L.surahFromName('page_001.mp3'), 0);
});
test('an unusable file selection leaves the current recording intact', () => {
  const h = setup();
  h.L.loadFiles([file('002.mp3')]);
  h.L.play('s2');
  const src = h.el.src;
  h.L.loadFiles([{ ...file('001.mp3'), size: 0 }]);
  assert.equal(h.A.getState().localKey, 's2');
  assert.equal(h.el.src, src);
  assert.equal(h.revoked.length, 0);
});
test('unload releases picker references, duplicate recordings and object URLs exactly once', () => {
  const h = setup();
  h.L.loadFiles([file('001.mp3'), file('001.mp3', 'B'), file('011.mp3', 'C'), file('bonus.m4a')]);
  const provider = h.L.provider;
  assert.equal(provider.step('s1', 1), 's1-1');
  const urls = ['s1', 's1-1', 's11', 'c0'].map(k => provider.resolve(k).url);
  assert.equal(new Set(urls).size, 4);
  h.elements['lq-input-dir'] = { value: 'picked' };
  h.elements['lq-input-files'] = { value: 'picked' };
  h.L.unload();
  h.L.unload();
  assert.deepEqual(h.revoked, urls);
  assert.equal(h.elements['lq-input-dir'].value, '');
  assert.equal(h.elements['lq-input-files'].value, '');
  assert.equal(provider.resolve('s1-1'), null);
});
test('a discarded duplicate blob is never reused on a subsequent resolve', () => {
  const h = setup();
  h.L.loadFiles([file('001.mp3'), file('001.mp3', 'B')]);
  const url = h.L.provider.resolve('s1-1').url;
  h.emit('pagehide', { persisted: true });
  assert.deepEqual(h.revoked, []);
  h.emit('pagehide', { persisted: false });
  assert.deepEqual(h.revoked, [url]);
  assert.notEqual(h.L.provider.resolve('s1-1').url, url);
});
const usbFiles = [
  { id: 'one', name: '001.mp3', folder: 'A' },
  { id: 'other', name: '001.mp3', folder: 'B' },
  { id: 'two', name: '002.m4a', folder: 'A' }
];
test('manual USB refresh shares a pending automatic scan and honors the explicit choice', async () => {
  const h = setup(), gate = deferred();
  let calls = 0;
  h.usb = () => { ++calls; return gate.promise; };
  h.L.loadFiles([file('003.mp3')]);
  h.emit('itv:room', { detail: { room: 'audio' } });
  const pending = h.L.rescanUsb();
  gate.resolve(usbFiles);
  assert.equal(await pending, 'ready');
  assert.equal(h.L.count().source, 'usb');
  assert.equal(calls, 1);
});
test('USB selection during a failed rescan cannot load the previous listing', async () => {
  const h = setup(), gate = deferred();
  h.usb = () => usbFiles;
  await h.L.rescanUsb();
  h.L.loadFiles([file('003.mp3')]);
  h.L.play('s3');
  h.usb = () => gate.promise;
  const pending = h.L.rescanUsb();
  h.actions.lqUsb();
  gate.resolve(null);
  assert.equal(await pending, 'error');
  assert.equal(h.A.getState().localKey, 's3');
  assert.equal(h.L.count().source, 'files');
});
test('a reordered USB listing or repeat selection keeps the exact duplicate playing', async () => {
  const h = setup();
  h.usb = () => usbFiles;
  await h.L.rescanUsb();
  const provider = h.L.provider;
  assert.equal(provider.resolve('s1-1').usbTrackId, 'other');
  assert.equal(provider.resolve('s1-1').pageOnly, false);
  assert.equal(provider.resolve('s2').pageOnly, true);
  h.L.play('s1-1');
  h.el.onplaying();
  h.usb = () => [...usbFiles].reverse();
  await h.L.rescanUsb();
  h.actions.lqUsb();
  assert.equal(h.A.getState().localKey, 's1-1');
  assert.equal(provider.resolve('s1-1').usbTrackId, 'other');
  assert.equal(h.A.getState().playing, true);
});
test('a failed or partial USB rescan cannot remove a working library', async () => {
  const h = setup();
  h.usb = () => usbFiles;
  await h.L.rescanUsb();
  h.L.play('s1-1');
  const src = h.el.src;
  for (const bad of [{ ok: false, files: [] }, [null], { errors: 1, files: [usbFiles[0]] }]) {
    h.usb = () => bad;
    assert.equal(await h.L.rescanUsb(), 'error');
    assert.equal(h.A.getState().localKey, 's1-1');
    assert.equal(h.el.src, src);
  }
  h.usb = () => ({ ok: true, files: [] });
  assert.equal(await h.L.rescanUsb(), 'empty');
  assert.equal(h.L.hasTracks(), false);
});
test('a stale USB button cannot evict a newer local recording after a failed probe', async () => {
  const h = setup();
  h.usb = () => usbFiles;
  await h.L.rescanUsb();
  h.L.loadFiles([file('003.mp3')]);
  h.L.play('s3');
  h.usb = () => { throw Error('offline'); };
  assert.equal(await h.L.rescanUsb(), 'error');
  h.actions.lqUsb();
  await settle();
  assert.equal(h.A.getState().localKey, 's3');
  assert.equal(h.L.count().source, 'files');
});
test('newer picker selection and Clear survive a delayed USB result', async () => {
  const h = setup();
  for (const clear of [false, true]) {
    const gate = deferred();
    h.usb = () => gate.promise;
    const pending = h.L.rescanUsb();
    if (clear) h.L.unload();
    else {
      h.L.loadFiles([file('003.mp3')]);
      h.L.play('s3');
    }
    gate.resolve(usbFiles);
    await pending;
    assert.equal(h.L.count().source, clear ? '' : 'files');
    assert.equal(h.A.getState().localKey, clear ? '' : 's3');
  }
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try { await fn(); console.log('PASS', name); }
    catch (err) { ++failed; console.error('FAIL', name, '\n' + err.stack); }
  }
  console.log((tests.length - failed) + '/' + tests.length + ' passed');
  if (failed) process.exitCode = 1;
})();
