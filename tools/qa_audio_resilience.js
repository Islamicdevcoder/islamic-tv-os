// Exercise the production engine with a virtual clock and silent, in-memory transports.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const filename = path.resolve(__dirname, '../app/js/audio-engine.js');
const engine = fs.readFileSync(filename, 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));

function player({ urls = ['A'], bridge, phone, fetch } = {}) {
  const start = 100000;
  let now = start, serial = 0;
  const tasks = new Map(), listeners = {}, store = new Map(), calls = [], actions = {};
  const station = { id: 'station', name: 'Station', urls };
  const reciter = { id: 'reciter', name: 'Reciter', mp3quranBase: 'fixture:' };
  const media = {
    isConnected: true, paused: true, currentTime: 0, duration: 180, src: '',
    play() {
      this.paused = false;
      calls.push([now - start, this.src]);
      return this.playResult;
    },
    pause() { this.paused = true; },
    removeAttribute(key) { if (key === 'src') this.src = ''; },
    load() { this.currentTime = 0; }
  };
  function schedule(fn, delay, interval) {
    tasks.set(++serial, { fn, at: now + delay, interval });
    return serial;
  }
  function advance(ms) {
    const end = now + ms;
    for (;;) {
      const task = [...tasks].filter(([, t]) => t.at <= end)
        .sort(([a, x], [b, y]) => x.at - y.at || a - b)[0];
      if (!task) break;
      const [id, t] = task;
      now = t.at;
      if (t.interval) t.at += t.interval;
      else tasks.delete(id);
      t.fn();
    }
    now = end;
  }
  class Clock extends Date {
    constructor() { super(now); }
    static now() { return now; }
  }
  const window = {
    addEventListener(name, fn) { listeners[name] = fn; },
    TvBridge: bridge, IslamicAndroid: phone,
    IslamicData: { QURAN_RADIOS: [station], RECITERS: [reciter], getSurahByNumber: num => ({ num, name: String(num) }) }
  };
  vm.runInNewContext(engine, {
    window, fetch, Date: Clock, document: { getElementById: () => media }, console: { warn() {} },
    navigator: { mediaSession: { setActionHandler: (name, fn) => { actions[name] = fn; } } },
    localStorage: { getItem: key => store.get(key), setItem: (key, value) => store.set(key, value) },
    setTimeout: (fn, ms) => schedule(fn, ms), clearTimeout: id => tasks.delete(id),
    setInterval: (fn, ms) => schedule(fn, ms, ms), clearInterval: id => tasks.delete(id)
  }, { filename });
  const audio = window.AudioEngine;
  return { audio, media, calls, advance, listeners, actions, station, reciter, state: audio.getState,
    radio: opts => audio.playRadio(station, opts), surah: opts => audio.playSurah(reciter, 2, opts) };
}

test('a returning network tries once at once, a flapping one cannot start a storm', () => {
  const f = player();
  f.radio();
  f.listeners.online();
  assert.equal(f.calls.length, 1, 'a load already in flight is left alone');
  f.media.onerror();
  for (let i = 0; i < 49; i++) {
    f.advance(100);
    f.listeners.online();
    if (f.media.onerror) f.media.onerror();
  }
  assert.deepEqual(f.calls, [[0, 'A'], [100, 'A']]);
  f.advance(200);
  assert.deepEqual(f.calls[2], [5100, 'A'], 'the normal backoff still runs');
  f.media.onerror();
  assert.equal(f.state().retryCount, 2);
  assert.equal(f.audio.retryNow(), true);
  assert.deepEqual(f.calls[3], [5100, 'A']);
  assert.equal(f.state().retryCount, 0);
});

test('a long backoff ends as soon as the network returns', () => {
  const f = player();
  f.radio();
  for (const ms of [5000, 15000, 30000]) { f.media.onerror(); f.advance(ms); }
  f.media.onerror();
  assert.equal(f.state().retryAt - 100000, 110000);
  f.advance(1000);
  f.listeners.online();
  assert.deepEqual(f.calls[4], [51000, 'A']);
  f.media.onplaying();
  assert.equal(f.state().playing, true);
});

test('the two-source outage retains all eight backoffs, then waits for the network or a manual retry', () => {
  const f = player({ urls: ['A', 'B'] });
  f.radio();
  const times = [0, 5000, 20000, 50000, 110000, 170000, 230000, 290000, 350000];
  for (const [index, ms] of times.entries()) {
    if (index) f.advance(ms - times[index - 1]);
    f.media.onerror();
    f.media.onerror();
  }
  assert.ok(f.state().error);
  f.advance(60000);
  assert.deepEqual(f.calls, times.flatMap(t => [[t, 'A'], [t, 'B']]));
  for (let i = 0; i < 30; i++) f.listeners.online();
  assert.equal(f.calls.length, 19);
  assert.deepEqual(f.calls[18], [410000, 'A']);
  f.media.onplaying();
  assert.equal(f.state().playing, true);
});

test('an explicit Pause after the last retry keeps a returning network quiet', () => {
  const f = player();
  f.radio();
  for (const ms of [5000, 15000, 30000, 60000, 60000, 60000, 60000, 60000]) { f.media.onerror(); f.advance(ms); }
  f.media.onerror();
  assert.ok(f.state().error);
  f.audio.togglePlay('pause');
  f.listeners.online();
  f.advance(60000);
  assert.equal(f.calls.length, 9);
});

test('Play or Retry after a Pause lets the network help again', () => {
  for (const again of ['play', 'retry']) {
    const f = player();
    const drain = () => {
      for (const ms of [5000, 15000, 30000, 60000, 60000, 60000, 60000, 60000]) { f.media.onerror(); f.advance(ms); }
      f.media.onerror();
      assert.ok(f.state().error);
    };
    f.radio();
    drain();
    f.audio.togglePlay('pause');
    if (again === 'play') f.audio.togglePlay('play'); else f.audio.retryNow();
    drain();
    const before = f.calls.length;
    f.listeners.online();
    assert.equal(f.calls.length, before + 1, again);
  }
});

test('a paused Adhan resumes at its own volume, and the next source starts at full volume', () => {
  const f = player();
  f.audio.playAdhan('Fixture', ['alert'], 'adhan', 25);
  f.media.onplaying();
  f.advance(3000);
  assert.equal(f.media.volume, 0.125);
  f.audio.togglePlay('pause');
  assert.equal(f.media.volume, 0.125);
  f.audio.togglePlay('play');
  assert.equal(f.media.volume, 0.125);
  f.radio();
  assert.equal(f.media.volume, 1);
});

test('a sleep timer that ends during a page Adhan lets it finish and keeps the rest off', () => {
  const f = player();
  f.surah();
  f.media.onplaying();
  f.audio.setSleepTimer(1);
  f.audio.suspendForAdhan();
  f.audio.playAdhan('Fixture', ['alert'], 'adhan');
  f.media.onplaying();
  for (let i = 0; i < 7; i++) { f.media.currentTime += 10; f.advance(10000); }
  assert.equal(f.state().playing, true);
  assert.equal(f.state().mode, 'adhan');
  f.media.onended();
  assert.equal(f.audio.resumeAfterAdhan(), false);
  assert.equal(f.state().active, false);
});

test('a page Adhan paused by the system before it sounds is retried, a paused one is not', async () => {
  for (const user of [false, true]) {
    const f = player();
    f.media.playResult = Promise.reject(Object.assign(new Error('interrupted'), { name: 'AbortError' }));
    f.audio.playAdhan('Fixture', ['alert'], 'adhan');
    const paused = f.media.onpause;
    if (user) f.audio.togglePlay('pause');
    else f.media.paused = true;
    if (paused) paused();
    f.media.playResult = undefined;
    await flush();
    f.advance(5000);
    assert.equal(f.calls.length, user ? 1 : 2);
    if (!user) {
      f.media.onplaying();
      assert.equal(f.state().playing, true);
    }
  }
});

test('an Adhan whose browser reports a pause just before the end still finishes', () => {
  const f = player();
  f.radio();
  f.media.onplaying();
  f.audio.suspendForAdhan();
  f.audio.playAdhan('Fixture', ['alert'], 'adhan');
  f.media.onplaying();
  f.media.paused = true;
  f.media.onpause();
  f.media.onended();
  assert.equal(f.state().active, false);
  assert.equal(f.audio.resumeAfterAdhan(), true);
  assert.deepEqual(f.calls.map(c => c[1]), ['A', 'alert', 'A']);
});

test('callbacks from the failed source cannot confirm, end or fail its replacement', () => {
  const f = player({ urls: ['A', 'B'] });
  f.radio();
  const { onplaying, onended, onerror } = f.media;
  f.media.onerror();
  onplaying();
  assert.equal(f.state().playing, false);
  onended();
  onerror();
  assert.equal(f.state().retryAt, 0);
  f.media.onplaying();
  assert.equal(f.state().playing, true);
  assert.deepEqual(f.calls, [[0, 'A'], [0, 'B']]);
});

test('a late rejected play promise cannot retry a new pass at the same URL', async () => {
  const f = player();
  let reject;
  f.media.playResult = new Promise((_, fail) => { reject = fail; });
  f.radio();
  f.media.playResult = undefined;
  f.media.onerror();
  f.advance(5000);
  reject({ name: 'AbortError' });
  await flush();
  f.advance(350);
  assert.equal(f.calls.length, 2);
  assert.equal(f.state().retryAt, 0);
});

test('repeated playing events cannot keep a frozen stream alive indefinitely', () => {
  const f = player({ urls: ['A', 'B'] });
  f.radio();
  f.media.onplaying();
  const duplicate = f.media.onplaying;
  for (let i = 0; i < 9; i++) {
    f.advance(5000);
    duplicate();
  }
  assert.deepEqual(f.calls, [[0, 'A'], [15000, 'B'], [35000, 'A']]);
  assert.equal(f.state().playing, false);
});

test('moving playback clears retry history only after 20 stable seconds', () => {
  const f = player();
  f.radio();
  f.media.onerror();
  f.advance(5000);
  f.media.onplaying();
  f.media.currentTime = 10;
  f.advance(10000);
  f.media.onplaying();
  f.advance(9999);
  assert.equal(f.state().retryCount, 1);
  f.advance(1);
  assert.equal(f.state().retryCount, 0);
});

test('explicit Pause during Adhan or dua cancels the saved intent, even on the idle engine', () => {
  for (const command of ['pause', 'stop']) {
    const f = player();
    f.radio();
    f.media.onplaying();
    f.audio.suspendForAdhan();
    assert.equal(f.state().active, false);
    if (command === 'stop') f.audio.stop();
    else f.audio.togglePlay(command);
    assert.equal(f.audio.resumeAfterAdhan(), false);
    f.advance(60000);
    assert.equal(f.calls.length, 1);
  }
});

test('duplicate suspension around an Adhan preserves a pending retry and its absolute deadline', () => {
  const f = player();
  f.radio();
  f.media.onerror();
  f.advance(5000);
  f.media.onerror();
  const deadline = f.state().retryAt;
  f.advance(1000);
  f.audio.suspendForAdhan();
  f.audio.playAdhan('Fixture', ['alert'], 'adhan');
  f.advance(7000);
  f.media.onended();
  assert.equal(f.audio.resumeAfterAdhan(), true);
  assert.equal(f.audio.resumeAfterAdhan(), false);
  assert.equal(f.state().retryAt, deadline);
  assert.equal(f.state().retryCount, 2);
  f.advance(6999);
  assert.equal(f.calls.length, 3);
  f.advance(1);
  f.media.onerror();
  assert.deepEqual(f.calls, [[0, 'A'], [5000, 'A'], [6000, 'alert'], [20000, 'A']]);
  assert.equal(f.state().retryCount, 3);
  assert.equal(f.state().retryAt, deadline + 30000);
});

test('an overdue retry waits through the interruption, then tries once with its remaining budget', () => {
  const f = player();
  f.radio();
  f.media.onerror();
  f.audio.suspendForAdhan();
  f.advance(75000);
  assert.equal(f.calls.length, 1);
  assert.equal(f.audio.resumeAfterAdhan(), true);
  assert.deepEqual(f.calls, [[0, 'A'], [75000, 'A']]);
  assert.equal(f.state().retryAt, 0);
  f.media.onerror();
  assert.equal(f.state().retryCount, 2);
  f.audio.togglePlay('pause');
  f.listeners.online();
  f.advance(60000);
  assert.equal(f.calls.length, 2);
  assert.equal(f.state().retryAt, 0);
});

test('a waiting local retry retains its bookmark and sleep choice, and refuses a replaced file', () => {
  for (const replaced of [false, true]) {
    const f = player();
    let identity = 'one';
    const provider = {
      describe: () => ({ identity }),
      resolve: () => ({ title: 'Local', url: 'blob:local', surahNum: 1 })
    };
    f.audio.playLocal(provider, 's1');
    f.media.onplaying();
    f.media.currentTime = 42;
    f.audio.setSleepEndOfSurah(true);
    f.media.onerror();
    f.audio.suspendForAdhan();
    if (replaced) identity = 'two';
    assert.equal(f.audio.resumeAfterAdhan(), !replaced);
    f.advance(5000);
    assert.equal(f.calls.length, replaced ? 1 : 2);
    if (replaced) continue;
    f.media.onloadedmetadata();
    f.media.onplaying();
    assert.equal(f.media.currentTime, 42);
    assert.equal(f.state().sleepEndOfSurah, true);
    f.media.onended();
    assert.equal(f.state().active, false);
  }
});

test('the launcher forwards an explicit Pause during Adhan even when playback is already quiet', () => {
  const app = fs.readFileSync(path.resolve(__dirname, '../app/js/app.js'), 'utf8');
  const start = app.indexOf('  function transport(cmd)');
  const end = app.indexOf('  function updateNdQuickLaunch()', start);
  assert.ok(start >= 0 && end > start);
  for (const cancel of [false, true]) {
    const f = player();
    const transport = vm.runInNewContext(app.slice(start, end) + '\ntransport', {
      AE: f.audio, audioState: f.state, ae: (name, ...args) => f.audio[name](...args),
      activeRoom: 'home', window: {}
    });
    transport('pause');
    assert.equal(f.calls.length, 0);
    f.surah({ offset: 31 });
    f.media.onplaying();
    f.audio.suspendForAdhan();
    if (cancel) transport('pause');
    assert.equal(f.audio.resumeAfterAdhan(), !cancel);
    assert.equal(f.calls.length, cancel ? 1 : 2);
  }
});

test('initial loading survives interruption, but manual pause, expired sleep and a new choice win', () => {
  for (const action of ['resume', 'pause', 'expire', 'replace']) {
    const f = player();
    f.surah({ offset: 21 });
    if (action === 'pause') f.audio.togglePlay('pause');
    if (action === 'expire') f.audio.setSleepTimer(1);
    f.audio.suspendForAdhan();
    if (action === 'expire') f.advance(60001);
    if (action === 'replace') f.radio();
    assert.equal(f.audio.resumeAfterAdhan(), action === 'resume');
    if (action === 'resume') {
      f.media.onloadedmetadata();
      assert.equal(f.media.currentTime, 21);
    } else if (action === 'replace') assert.equal(f.media.src, 'A');
    else assert.equal(f.calls.length, 1);
  }
});

test('a retry countdown cannot outlive a subscriber cancelling it synchronously', () => {
  const f = player();
  f.audio.subscribe(state => { if (state.retryAt) f.audio.togglePlay('pause'); });
  f.radio();
  f.media.onerror();
  f.audio.togglePlay('play');
  f.media.onerror();
  f.advance(10000);
  assert.equal(f.calls.length, 2);
  assert.equal(f.state().loading, false);
});

test('expired LG remote Play still cancels its own reconnect after a page error', async () => {
  const f = player({ bridge: { hasNativeAudio: () => true, audioStop: async () => true } });
  f.surah({ offset: 42 });
  await flush();
  f.media.onloadedmetadata();
  f.media.onplaying();
  f.audio.togglePlay('pause');
  const cancel = f.audio.togglePlay('play');
  f.media.onerror();
  f.advance(3000);
  cancel();
  f.advance(5000);
  assert.equal(f.calls.length, 2);
  assert.equal(f.state().retryAt, 0);
  assert.equal(f.state().loading, false);
});

test('retired browser media actions cannot pause, skip, seek or stop a replacement track', () => {
  const f = player();
  f.surah();
  const old = { ...f.actions };
  f.audio.playSurah(f.reciter, 7);
  f.media.onplaying();
  old.pause();
  old.seekto({ seekTime: 54 });
  old.nexttrack();
  old.stop();
  assert.equal(f.state().surahNum, 7);
  assert.equal(f.state().playing, true);
  assert.equal(f.media.currentTime, 0);
  assert.equal(f.calls.length, 2);
  f.actions.pause();
  assert.equal(f.state().playing, false);
  f.actions.play();
  assert.equal(f.calls.length, 3);
});

function localPhone() {
  const updates = [];
  const f = player({ phone: {
    nativeMediaUpdateExternal(json) { updates.push(JSON.parse(json)); },
    nativeMediaStopExternal() {}
  } });
  const local = key => f.audio.playLocal({ resolve: () => ({ title: 'Local', url: 'blob:' + key }) }, key);
  local('one');
  f.media.onplaying();
  const proxy = () => updates.at(-1);
  const send = (type, reason, sessionId = proxy().sessionId) => f.audio.syncExternalMediaEvent({
    type, reason, sessionId, kind: 'local', source: 'proxy'
  });
  return { ...f, proxy, send, local };
}

test('Android transient focus may resume once, but user pause and permanent loss supersede it', () => {
  for (const action of ['resume', 'pause', 'phone', 'browser', 'noisy', 'focus-loss', 'other-tab']) {
    const f = localPhone();
    f.send('remote-pause', 'focus-transient');
    assert.equal(f.state().playing, false);
    assert.equal(!!f.proxy().userPaused, false);
    if (action === 'pause') f.audio.togglePlay('pause');
    if (action === 'phone') f.send('remote-pause', 'user');
    if (action === 'browser') f.actions.pause();
    if (action === 'other-tab') f.listeners.storage({ key: 'islamic-tv-audio',
      newValue: JSON.stringify({ id: 'other', time: 100001 }) });
    if (action === 'noisy' || action === 'focus-loss') f.send('remote-pause', action);
    if (action !== 'resume') assert.equal(f.proxy().userPaused, true, action);
    f.send('remote-play', 'focus-gain');
    f.send('remote-play', 'focus-gain');
    assert.equal(f.calls.length, action === 'resume' ? 2 : 1, action);
    if (action !== 'resume') f.send('remote-play', 'user');
    assert.equal(f.calls.length, 2);
    assert.equal(!!f.proxy().userPaused, false);
  }
});

test('manual pause cannot be replaced by a stale or unmatched focus event', () => {
  const f = localPhone();
  f.audio.togglePlay('pause');
  f.send('remote-pause', 'focus-transient');
  f.send('remote-play', 'focus-gain');
  assert.equal(f.calls.length, 1);
  f.send('remote-play', 'user');
  f.media.onplaying();
  f.send('remote-pause', 'focus-transient');
  f.send('remote-play', 'focus-gain', '');
  assert.equal(f.calls.length, 2);
  const old = f.proxy().sessionId;
  f.local('two');
  f.media.onplaying();
  f.send('remote-pause', 'focus-transient');
  f.send('remote-play', 'focus-gain', old);
  assert.equal(f.calls.length, 3);
  f.send('remote-play', 'focus-gain');
  assert.equal(f.calls.length, 4);
});

test('an Adhan overlapping transient Android focus retires the old proxy and cannot force playback', () => {
  for (const focusFirst of [true, false]) {
    const f = localPhone();
    const id = f.proxy().sessionId;
    if (focusFirst) f.send('remote-pause', 'focus-transient', id);
    f.audio.suspendForAdhan();
    f.send('remote-play', 'focus-gain', id);
    assert.equal(f.calls.length, 1);
    assert.equal(f.audio.resumeAfterAdhan(), !focusFirst);
    f.send('remote-play', 'focus-gain', id);
    assert.equal(f.calls.length, focusFirst ? 1 : 2);
  }
});

function lg(fetch) {
  let notify, token = 0;
  const plays = [], bridge = {
    hasNativeAudio: () => true,
    onNativeAudioEvent(fn) { notify = fn; },
    nextAudioToken: () => ++token,
    audioStop: async () => true,
    audioPlay(urls, id, live, next, extra) {
      plays.push({ urls: [...urls], id, live, extra });
      return Promise.resolve();
    },
    audioPause: async () => {},
    audioResume: async () => {}
  };
  return { ...player({ bridge, fetch, urls: ['A', 'B'] }), bridge, plays,
    emit: (type, rev, id = token) => notify({ type, rev, token: id }) };
}

test('LG rejects superseded revisions and accepts a newer remote resume', async () => {
  const f = lg();
  f.surah();
  await flush();
  f.emit('playing', 6);
  f.audio.togglePlay('pause');
  f.emit('playing', 6);
  assert.equal(f.state().playing, false);
  f.emit('paused', 7);
  f.emit('playing', 6);
  f.emit('ended', 5);
  assert.equal(f.state().surahNum, 2);
  assert.equal(f.state().playing, false);
  f.emit('playing', 8);
  f.emit('paused', 7);
  f.emit('error', 6);
  assert.equal(f.state().playing, true);
  assert.equal(f.state().retryCount, 0);
});

test('LG keeps one retry owner, full native URL list and deadline across Adhan', async () => {
  const f = lg();
  f.radio();
  await flush();
  f.emit('playing', 1);
  f.emit('error', 2);
  const due = f.state().retryAt;
  f.emit('playing', 1);
  f.emit('paused', 1);
  assert.equal(f.state().retryAt, due);
  f.advance(2000);
  f.audio.suspendForAdhan({ companionAdhan: true });
  f.advance(1000);
  assert.equal(f.audio.resumeAfterAdhan(), true);
  await flush();
  f.advance(1999);
  assert.equal(f.plays.length, 1);
  f.advance(1);
  assert.deepEqual(f.plays.map(p => [p.urls, p.live]), [[['A', 'B'], true], [['A', 'B'], true]]);
  f.emit('playing', 3, f.plays[0].id);
  assert.equal(f.state().playing, false);
  f.emit('playing', 4);
  f.advance(12000);
  f.emit('playing', 5);
  f.advance(8000);
  assert.equal(f.state().retryCount, 0);
  assert.equal(f.calls.length, 0);
});

test('a late LG play or resume rejection cannot restart confirmed or manually paused playback', async () => {
  for (const command of ['audioPlay', 'audioResume']) {
    const f = lg();
    let reject;
    f.bridge[command] = () => new Promise((_, fail) => { reject = fail; });
    f.surah();
    await flush();
    f.emit('playing', 1);
    if (command === 'audioResume') {
      f.audio.togglePlay('pause');
      f.emit('paused', 2);
      f.audio.togglePlay('play');
      f.emit('playing', 3);
      f.audio.togglePlay('pause');
    }
    reject(new Error('late rejection'));
    await flush();
    assert.equal(f.state().loading, false);
    assert.equal(f.state().playing, command === 'audioPlay');
    assert.equal(f.state().retryAt, 0);
  }
});

test('LG Pause in the gap between a native stop and Adhan cancels restoration', async () => {
  const f = lg();
  f.surah();
  await flush();
  f.emit('playing', 1);
  f.advance(23000);
  f.emit('stopped', 2);
  f.audio.togglePlay('pause');
  f.audio.suspendForAdhan({ companionAdhan: true });
  assert.equal(f.audio.resumeAfterAdhan(), false);
  await flush();
  assert.equal(f.plays.length, 1);
  assert.equal(f.calls.length, 0);
});

test('native USB fallback respects the pending decoder stop even across Pause and Play', async () => {
  const f = lg();
  let release;
  f.bridge.audioPlay = async (urls, token, live, next, extra) => {
    f.plays.push({ extra });
    f.bridge.audioStop = () => new Promise(resolve => { release = resolve; });
    throw new Error('unsupported');
  };
  f.audio.playLocal({ resolve: () => ({ title: 'USB', url: 'fixture:usb', usbTrackId: 'track' }) }, 'key');
  await flush();
  assert.equal(f.plays[0].extra.usbTrackId, 'track');
  f.audio.togglePlay('pause');
  f.audio.togglePlay('play');
  assert.equal(f.calls.length, 0);
  assert.equal(f.audio.retryNow(), false);
  release(true);
  await flush();
  assert.deepEqual(f.calls, [[0, 'fixture:usb']]);
  f.media.onplaying();
  assert.equal(f.state().localKey, 'key');
});

function android() {
  const requests = [], commands = [];
  const phone = {
    nativeMediaPlaySession(urls, title, subtitle, skip, ms, id) {
      requests.push({ urls: JSON.parse(urls), ms, id });
    },
    nativeMediaPause() { commands.push('pause'); },
    nativeMediaResume() { commands.push('resume'); },
    nativeMediaStop() { commands.push('stop'); }
  };
  const f = player({ phone, urls: ['A', 'B'] });
  const emit = (type, positionMs, sessionId = requests.at(-1).id) =>
    f.audio.syncNativeMediaState({ type, positionMs, sessionId });
  return { ...f, requests, commands, emit };
}

test('Android Pause before service acknowledgement wins over buffering and interruption', () => {
  const f = android();
  f.surah({ nativeMedia: true });
  f.emit('playing', 25000);
  f.audio.togglePlay('pause');
  f.emit('buffering');
  f.emit('playing', 25100);
  f.audio.suspendForAdhan();
  assert.equal(f.audio.resumeAfterAdhan(), false);
  assert.deepEqual(f.commands, ['pause', 'stop']);
  assert.equal(f.requests.length, 1);
});

test('Android service retains ownership of selection, resume position and external transport', () => {
  const f = android();
  f.radio({ nativeMedia: true });
  assert.deepEqual(f.requests[0].urls, ['A', 'B']);
  f.surah({ nativeMedia: true });
  f.emit('playing', 25000);
  f.emit('buffering', 31000);
  f.audio.suspendForAdhan();
  f.advance(60000);
  assert.equal(f.audio.resumeAfterAdhan(), true);
  assert.equal(f.requests.length, 3);
  assert.equal(f.requests[2].ms, 31000);
  assert.equal(f.emit('ended', 32000, f.requests[1].id), false);
  f.emit('playing', 33000);
  f.emit('paused', 35000);
  f.audio.togglePlay('pause'); // also cancel service-side resume after transient focus loss
  assert.equal(f.commands.at(-1), 'pause');
  f.emit('playing', 35000);
  assert.equal(f.state().playing, true);
  assert.equal(f.calls.length, 0);
});

test('page audio on a phone waits for the native Adhan, then plays once', () => {
  let sounding = true, id = '';
  const phone = {
    isNativeAdhanPlaying: () => sounding,
    nativeMediaUpdateExternal(json) { id = JSON.parse(json).sessionId; }
  };
  for (const paused of [false, true]) {
    sounding = true;
    const f = player({ phone });
    const send = (type, reason) => f.audio.syncExternalMediaEvent({ source: 'proxy', sessionId: id, type, reason });
    f.audio.playLocal({ resolve: () => ({ title: 'Local', url: 'blob:one' }) }, 'one');
    assert.equal(f.calls.length, 0, 'Play cut the Adhan');
    assert.ok(send('remote-pause', 'focus-transient'));
    f.audio.togglePlay('play');
    assert.equal(f.calls.length, 0, 'a second Play cut the Adhan');
    send('remote-pause', 'focus-transient');
    if (paused) f.audio.togglePlay('pause');
    f.advance(60000);
    sounding = false;
    send('remote-play', 'focus-gain');
    assert.equal(f.calls.length, paused ? 0 : 1);
  }
});

test('reopening the page during a phone Adhan leaves the waiting service alone', () => {
  const f = android();
  f.surah({ nativeMedia: true });
  f.emit('playing', 25000);
  f.emit('paused', 26000);
  assert.equal(f.audio.suspendForAdhan({ phoneAdhan: true }), null);
  assert.deepEqual(f.commands, []);
  assert.equal(f.emit('playing', 26000), true);
  assert.equal(f.audio.resumeAfterAdhan(), false);
  assert.equal(f.requests.length, 1);
});

test('the next surah reuses the running Android service, as a locked phone requires', () => {
  const f = android();
  f.surah({ nativeMedia: true });
  f.emit('playing', 25000);
  f.emit('ended', 60000);
  assert.equal(f.requests.length, 2);
  assert.deepEqual(f.commands, [], 'a Stop here ends the service that a locked phone cannot start again');
  assert.equal(f.emit('playing', 0), true);
  assert.equal(f.state().surahNum, 3);
  assert.equal(f.state().playing, true);
});

test('an Android stream error just after the network returned gets one retry, never after a Pause', () => {
  for (const [wait, pause, expected] of [[8000, false, 2], [8000, true, 1], [40000, false, 1]]) {
    const f = android();
    f.radio({ nativeMedia: true });
    f.emit('playing');
    f.emit('buffering');
    f.listeners.online();
    f.advance(wait);
    f.emit('error');
    if (pause) f.audio.togglePlay('pause');
    f.advance(2000);
    assert.equal(f.requests.length, expected);
    if (expected === 2) {
      f.emit('error');
      f.advance(60000);
      assert.equal(f.requests.length, 2, 'one hint, one retry');
    }
  }
});

test('a backward seek gets a full progress window, but waiting/playing chatter cannot mask a freeze', () => {
  const f = player();
  f.surah();
  f.media.currentTime = 100;
  f.media.onplaying();
  f.advance(5000);
  f.media.onwaiting();
  f.media.currentTime = 10;
  f.media.onplaying();
  f.advance(10000);
  assert.equal(f.state().retryAt, 0);
  for (let i = 0; i < 3; i++) {
    f.media.onwaiting();
    f.media.onplaying();
    f.advance(5000);
  }
  assert.equal(f.state().retryCount, 1);
});

test('a browser pause followed by a media error cannot reconnect or auto-advance', () => {
  for (const late of ['onerror', 'onended']) {
    const f = player();
    f.surah();
    f.media.onplaying();
    f.media.pause();
    f.media.onpause();
    f.media[late]();
    f.advance(5000);
    assert.equal(f.calls.length, 1, late);
    assert.equal(f.state().surahNum, 2);
    f.actions.play();
    assert.equal(f.calls.length, 2);
  }
});

test('failed native stop requires confirmation before either Play or Retry can open the page', async () => {
  for (const action of ['play', 'retry']) {
    const f = lg();
    let stops = 0;
    f.bridge.audioStop = async () => ++stops === 2;
    f.surah({ offset: 14, endOfSurah: true });
    await flush();
    assert.ok(f.state().error);
    f.listeners.online();
    assert.equal(f.calls.length, 0);
    assert.equal(stops, 1);
    if (action === 'retry') assert.equal(f.audio.retryNow(), true);
    else f.audio.togglePlay('play');
    assert.equal(f.calls.length, 0);
    await flush();
    assert.equal(stops, 2);
    assert.equal(f.calls.length, 1);
    f.media.onloadedmetadata();
    assert.equal(f.media.currentTime, 14);
    assert.equal(f.state().sleepEndOfSurah, true);
  }
});

test('late watchdog status cannot cancel the pending LG retry, even on a legacy token provider', async () => {
  let resolveStatus;
  const f = lg(() => new Promise(resolve => { resolveStatus = resolve; }));
  delete f.bridge.nextAudioToken;
  f.bridge.companionBaseUrl = 'fixture:';
  f.radio();
  await flush();
  f.advance(20000);
  f.advance(5000);
  assert.equal(f.state().retryCount, 1);
  resolveStatus({ ok: true, json: async () => ({ state: { playing: true, token: f.plays[0].id, rev: 3 } }) });
  await flush();
  assert.equal(f.state().playing, false);
  f.advance(5000);
  assert.equal(f.plays.length, 2);
  assert.notEqual(f.plays[0].id, f.plays[1].id);
});

test('Android error during Pause cannot reopen on a network hint, explicit Play still works', () => {
  const f = android();
  f.surah({ nativeMedia: true });
  f.emit('playing', 16000);
  f.audio.togglePlay('pause');
  f.emit('error', 16000);
  f.listeners.online();
  assert.equal(f.requests.length, 1);
  f.audio.togglePlay('play');
  assert.equal(f.requests.length, 2);
  assert.equal(f.requests[1].ms, 16000);
  assert.equal(f.emit('playing', 16000), true);
  assert.equal(f.state().playing, true);
});

test('no unsolicited audio during an idle hour, an advancing radio hour or a paused hour', async () => {
  const f = player();
  f.advance(3600000);
  assert.deepEqual(f.calls, []);
  f.radio();
  f.media.onplaying();
  for (let i = 0; i < 360; i++) {
    f.media.currentTime += 10;
    f.media.ontimeupdate();
    f.advance(10000);
  }
  assert.equal(f.state().playing, true);
  f.audio.togglePlay('pause');
  f.advance(3600000);
  assert.deepEqual(f.calls, [[3600000, 'A']]);
  const native = lg();
  native.radio();
  await flush();
  native.emit('playing', 1);
  native.advance(3600000);
  assert.equal(native.plays.length, 1);
  assert.equal(native.calls.length, 0);
});

test('an early release cannot cut off a page Adhan or consume the later valid resume', () => {
  const f = player();
  f.radio();
  f.media.onplaying();
  const stale = f.media.onended;
  f.audio.suspendForAdhan();
  f.audio.playAdhan('Fixture', ['alert'], 'adhan');
  f.media.onplaying();
  stale();
  assert.equal(f.audio.resumeAfterAdhan(), false);
  assert.equal(f.state().mode, 'adhan');
  f.media.onended();
  assert.equal(f.audio.resumeAfterAdhan(), true);
  assert.equal(f.audio.resumeAfterAdhan(), false);
  assert.deepEqual(f.calls, [[0, 'A'], [0, 'alert'], [0, 'A']]);
});

test('two interruptions while LG is handing off a page surah retain only the latest sleep choice', async () => {
  for (const cancel of [false, true]) {
    const f = lg();
    f.surah({ offset: 32, endOfSurah: true });
    await flush();
    f.media.onloadedmetadata();
    f.media.onplaying();
    f.audio.suspendForAdhan({ companionAdhan: true });
    assert.equal(f.audio.resumeAfterAdhan(), true);
    if (cancel) f.audio.setSleepTimer(0);
    f.audio.suspendForAdhan({ companionAdhan: true });
    assert.equal(f.audio.resumeAfterAdhan(), true);
    await flush();
    f.media.onloadedmetadata();
    assert.equal(f.media.currentTime, 32);
    assert.equal(f.state().sleepEndOfSurah, !cancel);
    assert.equal(f.calls.length, 2);
  }
});

test('transient play failures use the original short retries before normal stream backoff', async () => {
  const f = player();
  f.media.playResult = Promise.reject({ name: 'AbortError' });
  f.radio();
  await flush();
  for (const ms of [350, 700, 1200]) {
    f.advance(ms);
    await flush();
  }
  assert.deepEqual(f.calls, [[0, 'A'], [350, 'A'], [1050, 'A'], [2250, 'A']]);
  assert.equal(f.state().retryAt, 107250);
  f.audio.stop();
  f.advance(60000);
  assert.equal(f.calls.length, 4);
});

test('a one-off alarm never becomes a resumable queue item after the Adhan', () => {
  const f = player();
  f.surah({ singleTrack: true, maxDurationMs: 60000, fadeMs: 30000 });
  f.media.onplaying();
  assert.equal(f.audio.suspendForAdhan(), null);
  f.audio.playAdhan('Fixture', ['alert'], 'adhan');
  f.media.onended();
  assert.equal(f.audio.resumeAfterAdhan(), false);
  f.advance(60000);
  assert.equal(f.calls.length, 2);
  assert.equal(f.state().active, false);
});

test('Android bridge failure leaves the page player resumable at the paused position', () => {
  let nativeRequests = 0;
  const f = player({ phone: { nativeMediaPlaySession() { nativeRequests++; throw new Error('unsupported'); } } });
  f.surah({ nativeMedia: true });
  f.media.onplaying();
  f.media.currentTime = 47;
  f.audio.togglePlay('pause');
  f.audio.togglePlay('play');
  assert.equal(f.calls.length, 2);
  assert.equal(nativeRequests, 1);
  f.media.onplaying();
  assert.equal(f.audio.getLastListening().offset, 47);
});

test('Android Play after a confirmed pause survives interruption before service acknowledgement', () => {
  const f = android();
  f.surah({ nativeMedia: true });
  f.emit('playing', 12000);
  f.audio.togglePlay('pause');
  f.emit('paused', 13000);
  f.audio.togglePlay('play');
  f.audio.suspendForAdhan();
  assert.equal(f.audio.resumeAfterAdhan(), true);
  assert.deepEqual(f.commands, ['pause', 'resume', 'stop']);
  assert.equal(f.requests[1].ms, 13000);
});

test('legacy Android URL callbacks and reattachment retain native ownership without another open', () => {
  const opened = [], commands = [];
  const phone = {
    nativeMediaPlay(url) { opened.push(url); },
    nativeMediaPause() { commands.push('pause'); },
    nativeMediaResume() { commands.push('resume'); },
    nativeMediaStop() { commands.push('stop'); }
  };
  const f = player({ phone });
  f.radio({ nativeMedia: true });
  assert.equal(f.audio.syncNativeMediaState({ type: 'playing', url: 'old' }), false);
  assert.equal(f.audio.syncNativeMediaState({ type: 'playing', url: 'A' }), true);
  assert.equal(f.state().playing, true);
  const restored = player({ phone });
  assert.equal(restored.audio.restoreNativeMediaState({
    state: 'paused', url: 'fixture:002.mp3', title: '2', positionMs: 24000, sessionId: 'existing'
  }), true);
  assert.equal(restored.state().surahNum, 2);
  restored.audio.togglePlay('play');
  assert.equal(restored.audio.syncNativeMediaState({ type: 'playing', sessionId: 'existing', positionMs: 25000 }), true);
  assert.deepEqual(opened, ['A']);
  assert.deepEqual(commands, ['resume']);
  assert.equal(restored.calls.length, 0);
});

test('a page-only USB track keeps its page route, identity and bookmark through an interruption', async () => {
  const f = lg();
  const provider = {
    describe: () => ({ identity: 'usb-ogg' }),
    resolve: () => ({ url: 'fixture:local.ogg', title: 'Local', pageOnly: true, usbTrackId: 'ogg' })
  };
  f.audio.playLocal(provider, 'track');
  await flush();
  f.media.onplaying();
  f.media.currentTime = 38;
  f.audio.suspendForAdhan({ companionAdhan: true });
  assert.equal(f.audio.resumeAfterAdhan(), true);
  await flush();
  f.media.onloadedmetadata();
  f.media.onplaying();
  assert.equal(f.media.currentTime, 38);
  assert.equal(f.audio.getLocalProvider(), provider);
  assert.equal(f.plays.length, 0);
  assert.equal(f.calls.length, 2);
});

test('the eighth retry survives interruption without adding a ninth', () => {
  const f = player();
  f.radio();
  for (const ms of [5000, 15000, 30000, 60000, 60000, 60000, 60000]) {
    f.media.onerror();
    f.advance(ms);
  }
  f.media.onerror();
  assert.equal(f.state().retryCount, 8);
  f.audio.suspendForAdhan();
  f.advance(45000);
  f.audio.resumeAfterAdhan();
  f.advance(15000);
  assert.equal(f.calls.length, 9);
  f.media.onerror();
  f.advance(60000);
  assert.equal(f.calls.length, 9);
  assert.ok(f.state().error);
});
