'use strict';
// Offline only. Execute the shared scripts and isolated controllers in fresh realms.
// No companion bootstrap, media devices, network, real timers or persisted settings.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
const app = read('app/js/app.js'), server = read('server/companion.js');
const P = require('../app/js/prayer.js');
const minute = 60000;
const keys = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
const noop = () => {};
function section(src, start, stop) {
  const a = src.indexOf(start), b = src.indexOf(stop, a + start.length);
  assert.ok(a >= 0 && b > a, start);
  return src.slice(a, b);
}
function fixedDate(time) {
  return class extends Date {
    constructor(...args) { super(...(args.length ? args : [time.now])); }
    static now() { return time.now; }
  };
}
function browserPrayer() {
  const ctx = vm.createContext({});
  vm.runInContext(read('app/js/adhan.js'), ctx);
  vm.runInContext(read('app/js/prayer.js'), ctx);
  return ctx.Prayer;
}
const page = browserPrayer();
const cityClock = (id, lib = P) => new lib.Clock(lib.cityById(id), false);

test('browser and CommonJS agree on the bundled cities and all methods, with minute adjustments', () => {
  function compare(id, at, pref) {
    const actual = Array.from(page.timesFor(pref, cityClock(id, page), at));
    assert.deepEqual(actual, P.timesFor(pref, cityClock(id), at), id);
    assert.equal(actual.length, 6);
    assert.ok(actual.every((ms, i) => Number.isFinite(ms) && ms % minute === 0 && (!i || ms > actual[i-1])), id);
  }
  for (const c of P.CITIES) {
    for (const month of [5, 11]) compare(c.id, Date.UTC(2026, month, 21, 9), { madhab: c.madhab });
  }
  for (const method of P.METHODS) compare('cairo', Date.UTC(2026, 1, 22), {
    method, adjust: [1, -2, 0, 4, 3, -1], hijriAdjust: 1
  });
});

test('city clocks change at the UTC boundary and keep the intended calculation date', () => {
  for (const [id, instant, before, after] of [
    ['cairo', '2026-04-23T22:00Z', 120, 180], ['cairo', '2026-10-29T21:00Z', 180, 120],
    ['london', '2026-03-29T01:00Z', 0, 60], ['london', '2026-10-25T01:00Z', 60, 0],
    ['newyork', '2026-03-08T07:00Z', -300, -240], ['newyork', '2026-11-01T06:00Z', -240, -300],
    ['sydney', '2026-04-04T16:00Z', 660, 600], ['sydney', '2026-10-03T16:00Z', 600, 660],
    ['auckland', '2026-09-26T14:00Z', 720, 780], ['vancouver', '2026-11-01T09:00Z', -420, -420]
  ]) {
    const c = cityClock(id), ms = Date.parse(instant);
    assert.equal(c.offset(ms - 1), before, id);
    assert.equal(c.offset(ms), after, id);
    for (const t of [ms - 1, ms]) {
      const w = c.wall(t);
      for (const shift of [-1, 0, 1]) {
        const expected = new Date(+w + shift * 86400000).toISOString().slice(0, 10);
        const times = P.timesFor({}, c, t, shift);
        assert.equal(c.wall(times[0]).toISOString().slice(0, 10), expected, id);
        assert.equal(c.wall(times[5]).toISOString().slice(0, 10), expected, id);
      }
    }
  }
});

function launcher(id, time, extra = {}) {
  const S = { adhan: { enabled: true, prayers: Object.fromEntries(keys.map(k => [k, true])),
    muezzin: 'makkah', fajrSpecial: true, volume: 20, fajrVolume: 12 } };
  const ctx = vm.createContext({ S, P: page, city: page.cityById(id), clock: cityClock(id, page),
    Date: fixedDate(time), dayCache: {}, I18N: null, settingsAuthoritative: true,
    clamp: (v, a, b) => Math.max(a, Math.min(v, b)), ...extra });
  vm.runInContext(section(app, '  const ROWS = [', '  const CLOCK_RING_C') +
    section(app, '  const prayerParams =', '  const psCache =') +
    section(app, '  function prayerMode(', '  function updatePowerConfig('), ctx);
  return ctx;
}

test('Isha after local midnight survives rollover once, with an inclusive 65-second grace period', () => {
  const c = cityClock('urumqi'), noon = Date.UTC(2026, 5, 21, 4);
  const t = P.timesFor({}, c, noon)[5], id = 'isha:' + t;
  assert.equal(c.wall(t).getUTCDate(), 22);
  const ui = launcher('urumqi', { now: t });
  assert.equal(ui.prayerState(t - 1).next.t, t);
  assert.equal(ui.prayerState(t).prev.key, 'isha');
  for (const offset of [-1, 0, 65000, 65001]) {
    const rows = P.buildPrayerSchedule({}, c, t + offset, 65000, 7);
    const ids = rows.map(r => r.key + ':' + r.timeMs);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal(ids.includes(id), offset <= 65000);
    assert.equal(P.isPrayerDue({ timeMs: t }, t + offset, 65000), offset >= 0 && offset <= 65000);
  }
});

const contextSrc = section(server, 'const PRAYER_NAMES_AR =', 'function adhanIntent(');
function companionSchedule(cfg, time) {
  const ctx = vm.createContext({ Date: fixedDate(time), PrayerLib: { ...P, clockFor: city => new P.Clock(city, false) },
    RemoteCtrl: { settings: () => cfg }, AdhanCtrl: { scheduleInstant: noop }, alarm: {}, scheduleAlarm: noop,
    persist: async () => {}, armNextPrayerWake: async () => {}, console: { warn: assert.fail },
    prayers: [], suhoor: [], fail: (_, msg) => assert.fail(msg) });
  vm.runInContext(contextSrc + section(server, '  function sanitizePrayers(', '  function loadFromDisk(') +
    section(server, '  let scheduleKey =', '  function adhanChanged('), ctx);
  ctx.refreshPrayers();
  return ctx;
}

test('the companion week and Android bridge agree on prayer instants, quiet hours and enabled prayers', async () => {
  const time = { now: Date.parse('2026-04-22T20:00Z') };
  let items;
  const ui = launcher('cairo', time, { nativeAlarms: () => true, capabilities: () => ({}),
    todayKey: () => 'day', lastPrayerSyncDay: '', T: String, cityLabel: () => 'city', STANDALONE_ADHAN_URLS: {},
    window: { IslamicAndroid: { scheduleNativeAdhans(json) { items = JSON.parse(json); } } } });
  Object.assign(ui.S, { cityId: 'cairo', adjust: [2, 0, -1, 1, 2, 0], hijriAdjust: -1 });
  const week = companionSchedule(ui.S, time).prayers;
  assert.equal(week.length, 35);
  const future = Array.from(week).filter(r => r.timeMs > time.now);
  await ui.pushPrayerScheduleToCompanion();
  assert.deepEqual(items.slice(0, future.length).map(p => p.occurrenceId), future.map(p => p.key + ':' + p.timeMs));
  assert.equal(items.length, new Set(items.map(p => p.occurrenceId)).size);
  assert.ok(items.every(p => keys.includes(p.prayer)));
  ui.S.adhan.quietHours = { start: '21:00', end: '05:00' };
  ui.S.adhan.perPrayer = { dhuhr: 'visual', asr: 'off' };
  await ui.pushPrayerScheduleToCompanion();
  const audible = future.filter(p => {
    const hh = ui.clock.wall(p.timeMs).getUTCHours();
    return hh >= 5 && hh < 21 && !['dhuhr', 'asr'].includes(p.key);
  });
  assert.deepEqual(items.slice(0, audible.length).map(p => p.timeMs), audible.map(p => p.timeMs));
  ui.S.adhan.enabled = false;
  await ui.pushPrayerScheduleToCompanion();
  assert.deepEqual(items, []);
});

test('Umm al-Qura evening interval and Hijri rollover follow the same adjusted Ramadan boundary', () => {
  const c = cityClock('makkah');
  for (const hijriAdjust of [-1, 0, 1]) {
    const intervals = new Set();
    for (let day = 10; day <= 55; day++) {
      const at = Date.UTC(2026, 1, day, 9);
      const times = P.timesFor({ hijriAdjust }, c, at);
      const sunset = times[4];
      assert.deepEqual(P.getReligiousHijriDate(sunset - 1, times, hijriAdjust), P.hijriOf(2026, 1, day + hijriAdjust));
      const night = P.getReligiousHijriDate(sunset, times, hijriAdjust);
      assert.deepEqual(night, P.hijriOf(2026, 1, day + 1 + hijriAdjust));
      const interval = (times[5] - sunset) / minute;
      assert.equal(interval, night.month === 8 ? 120 : 90);
      intervals.add(interval);
    }
    assert.equal(intervals.size, 2);
  }
});

function ramadan(ui, time, storage, notices) {
  const card = { hidden: true, classList: { toggle: noop, remove: noop } };
  const api = { ready: () => true, registerActions: noop, lang: () => 'en', n: String, t: noop,
    ramadanSettings: () => ui.S.ramadan, isRamadanPreview: () => false, khatmah: () => ({}),
    schedule: ui.daySchedule, dayKey: ms => String(ui.clock.dayStart(ms)), fmtTime: String,
    hijri(ms, days) {
      const w = ui.clock.wall(ms);
      return page.hijriOf(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + days + ui.S.hijriAdjust);
    },
    audioState: () => ({ active: true, playing: true }), toast: txt => notices.push(txt),
    invalidateFocus: noop, focusIfLost: noop, hydrateIcons: noop };
  const window = { __ISLAMIC_APP__: { v53: api }, addEventListener: noop };
  vm.runInNewContext(read('app/js/ramadan-mode.js'), { window, Date: fixedDate(time),
    document: { getElementById: id => id === 'iftar-dua' ? card : null, addEventListener: noop },
    localStorage: { setItem: (k, v) => storage.set(k, v), getItem: k => storage.get(k) },
    setInterval: noop, clearInterval: noop });
  return window.RamadanMode;
}

test('Suhoor matches the companion, stays quiet over existing playback and does not repeat on reload', () => {
  const time = { now: Date.parse('2026-02-24T21:00Z') }, notices = [], storage = new Map();
  const ui = launcher('makkah', time);
  Object.assign(ui.S, { cityId: 'makkah', hijriAdjust: -1, ramadan: { suhoor: true, suhoorMin: 45 } });
  const rm = ramadan(ui, time, storage, notices);
  const alarm = rm.getSuhoorWakePayload(time.now);
  assert.equal(alarm.timeMs, alarm.fajrMs - 55 * minute);
  assert.equal(alarm.occurrenceId, companionSchedule(ui.S, time).suhoor.find(p => p.timeMs > time.now).occurrenceId);
  time.now = alarm.timeMs - 1;
  rm.refresh();
  assert.equal(notices.length, 0);
  time.now++;
  rm.refresh();
  rm.refresh();
  assert.equal(notices.length, 1);
  assert.ok(ramadan(ui, time, storage, notices).getNextSuhoorAlarm(time.now) > alarm.fajrMs);
  assert.equal(notices.length, 1);
  ui.S.ramadan.suhoor = false;
  assert.equal(rm.getNextSuhoorAlarm(time.now), null);
});

test('Iftar card has a bounded window, survives dismissal and returns next day', () => {
  const time = { now: Date.parse('2026-02-23T12:00Z') }, storage = new Map();
  const ui = launcher('makkah', time);
  Object.assign(ui.S, { hijriAdjust: 0, ramadan: {} });
  const { T0, T1 } = ui.daySchedule(time.now);
  const rm = ramadan(ui, time, storage, []);
  function visible(at) { time.now = at; rm.refresh(); return rm.status().iftarCard; }
  assert.equal(visible(T0[4] - 5 * minute - 1), false);
  assert.equal(visible(T0[4] - 5 * minute), true);
  assert.equal(rm.handleBack(), true);
  assert.equal(ramadan(ui, time, storage, []).status().iftarCard, false);
  assert.equal(visible(T1[4] + 10 * minute - 1), true);
  assert.equal(visible(T1[4] + 10 * minute), false);
});

function adhanRig(files = new Map()) {
  const due = Date.UTC(2026, 11, 20, 3, 13), time = { now: due };
  const tv = { volume: 22, power: 'Active', source: 'com.webos.app.hdmi1', mute: false, plays: 0, events: [] };
  const ctx = vm.createContext({ Date: fixedDate(time), hasPcmAudio: true, hasLuna: true,
    cacheDir: '', storageDir: '', path: path.posix, FG_URI: 'foreground', delay: async () => {},
    readStored: (k, fallback) => files.has(k) ? JSON.parse(files.get(k)) : fallback,
    setInterval: () => ({ unref: noop }), clearInterval: noop, clearTimeout: noop,
    fs: { mkdirSync: noop, existsSync: () => true, readFileSync: k => files.get(k) || '' },
    fsp: { unlink: async k => files.delete(k) }, persist: async (k, v) => files.set(k, v),
    TvMedia: { status: () => ({ state: {} }), emitEvent: e => tv.events.push(e),
      playBuffer: async () => { tv.plays++; return { ok: true }; } },
    RemoteCtrl: { settings: () => ({ adhan: { enabled: true, fajrVolume: 12 } }) },
    PowerSaverCtrl: { schedule: () => [{ key: 'fajr', timeMs: due }], onAdhanEnded: noop, refreshPrayers: noop },
    DisplayCtrl: { getStatus: () => ({ powerState: tv.power }) },
    getVolume: async () => ({ volume: tv.volume, muteStatus: tv.mute }),
    setVolume: async v => { tv.volume = v.level; }, audioCall: async () => ({}),
    lunaCall: async (uri, data) => {
      if (uri === 'foreground') return { appId: tv.source };
      assert.equal(uri.split('/').pop(), 'launch');
      tv.source = data.id;
      return { returnValue: true };
    }
  });
  // Replace the entire cache/download boundary with an inert object.
  const code = section(server, 'const AdhanCtrl =', '  const preparing =') +
    'async function ensureAudio() { return {}; }\n' + section(server, '  function catalog() {', '// Pairing identifies');
  const ctrl = vm.runInContext(code + '\nAdhanCtrl', ctx);
  return { tv, ctrl, files, time, due };
}

test('concurrent Adhan claims share one play, restore HDMI and volume, and stay claimed after restart', async () => {
  const { tv, ctrl, files, due } = adhanRig();
  const results = await Promise.all([ctrl.launcherPlay('fajr'), ctrl.launcherPlay('fajr')]);
  assert.equal(tv.plays, 1);
  assert.equal(tv.events.length, 1);
  assert.equal(tv.source, 'com.webos.app.home');
  assert.equal(tv.volume, 12);
  assert.ok(results.every(r => r.occurrenceId === 'fajr:' + due));
  ctrl.completed();
  await ctrl.restoreVolume();
  assert.equal(tv.source, 'com.webos.app.hdmi1');
  assert.equal(tv.volume, 22);
  assert.equal(files.has('adhan-vol-journal.json'), false);
  assert.equal((await ctrl.launcherPlay('fajr')).alreadyFired, true);
  const reboot = adhanRig(files);
  assert.equal((await reboot.ctrl.launcherPlay('fajr')).alreadyFired, true);
  assert.equal(reboot.tv.plays, 0);
});

test('standby, mute and manual input keep their ownership of audio and display', async () => {
  const { tv, ctrl, time, due } = adhanRig();
  tv.power = 'Standby';
  assert.equal((await ctrl.launcherPlay('fajr')).standby, true);
  tv.power = 'Active';
  time.now = due + 65000;
  await ctrl.launcherPlay('fajr');
  assert.equal(tv.plays, 1);
  tv.source = 'com.webos.app.livetv';
  tv.volume = 9;
  ctrl.noteVolume(9);
  await ctrl.cancel();
  assert.equal(tv.volume, 9);
  assert.equal(tv.source, 'com.webos.app.livetv');
  time.now++;
  assert.equal(ctrl.launcherPlay('fajr').notDue, true);
  const muted = adhanRig();
  muted.tv.mute = true;
  assert.equal((await muted.ctrl.launcherPlay('fajr')).muted, true);
  assert.equal(muted.tv.plays, 0);
  assert.equal(muted.tv.events[0].mode, 'visual');
  assert.equal(muted.tv.volume, 22);
});

test('restart during an Adhan recovers the journal once without replaying over the current source', async () => {
  const first = adhanRig();
  await first.ctrl.launcherPlay('fajr');
  assert.ok(first.files.has('adhan-vol-journal.json'));
  const reboot = adhanRig(first.files);
  reboot.tv.volume = first.tv.volume;
  reboot.tv.source = first.tv.source;
  reboot.ctrl.startScheduler();
  await reboot.ctrl.stopScheduler();
  assert.equal(reboot.tv.plays, 0);
  assert.equal(reboot.tv.volume, 22);
  assert.equal(reboot.tv.source, 'com.webos.app.hdmi1');
  assert.equal(first.files.has('adhan-vol-journal.json'), false);
});

test('launcher deduplicates page ticks, checks a lost reply and remembers across a page reload', async () => {
  const { time, due, ctrl, tv } = adhanRig();
  const storage = new Map(), calls = [], operations = [];
  const occurrenceId = 'fajr:' + due;
  function load() {
    const ctx = launcher('cairo', time, {
      capabilities: () => ({ isRootedLg: true }), hasBridge: () => true,
      localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
      async bridge(action, id) {
        calls.push(action);
        if (action === 'playAdhan') { await ctrl.launcherPlay(id); return null; }
        assert.equal(action, 'adhanStatus');
        return ctrl.status();
      },
      $: () => ({}), pauseReadingAuto: noop, ae: op => operations.push(op),
      setTimeout: () => 1, clearTimeout: noop, companionPreview: false, previewGeneration: 0,
      window: { addEventListener: noop }, playAdhanAudio: () => assert.fail('duplicate local playback')
    });
    vm.runInContext(section(app, '  const firedStorage =', '  let PREVIEW_RAMADAN') +
      section(app, '  let pendingPostAdhan =', '  let lastIqama ='), ctx);
    return ctx;
  }
  const ui = load(), ps = { prev: { key: 'fajr', t: due } };
  await Promise.all([ui.checkAdhanTrigger(ps, due), ui.checkAdhanTrigger(ps, due)]);
  ui.companionFired({ prayer: 'fajr', occurrenceId, mode: 'audio' });
  await load().checkAdhanTrigger(ps, due);
  assert.deepEqual(calls, ['playAdhan', 'adhanStatus']);
  assert.deepEqual(operations, ['suspendForAdhan']);
  assert.equal(tv.plays, 1);
});

function sleepRig() {
  const time = { now: Date.UTC(2026, 11, 20) }, timers = new Set(), events = [], steps = [];
  const state = { playing: true, token: 42 };
  const ctx = vm.createContext({ Date: fixedDate(time), console: { log: noop }, hasPcmAudio: true,
    setTimeout: (fn, ms) => { const t = { fn, ms }; timers.add(t); return t; },
    clearTimeout: t => timers.delete(t), fail: (_, msg) => { throw Error(msg); },
    TvMedia: { status: () => ({ state }), emitEvent: e => events.push(e), handleStop: () => { state.playing = false; } },
    DisplayCtrl: { setStep: async step => steps.push(step) } });
  const ctrl = vm.runInContext(section(server, 'const SleepCtrl =', 'function studioWords(') + '\nSleepCtrl', ctx);
  return { time, timers, events, steps, state, ctrl };
}

test('end-of-surah sleep replaces minutes, binds to its track once, rejects live audio and Adhan', () => {
  const { timers, events, steps, state, ctrl } = sleepRig();
  ctrl.set({ minutes: 30 });
  assert.equal(ctrl.set({ endOfSurah: true }).trackToken, 42);
  assert.equal(timers.size, 0);
  assert.equal(ctrl.finishTrack(41), false);
  assert.equal(ctrl.finishTrack(42), true);
  assert.equal(ctrl.finishTrack(42), false);
  assert.deepEqual(steps, [2]);
  assert.equal(events.filter(e => e.type === 'sleep-ended').length, 1);
  state.playing = true;
  for (const flag of ['isLive', 'isAdhan']) {
    state[flag] = true;
    assert.throws(() => ctrl.set({ mode: 'surah' }), /No active finite track/);
    state[flag] = false;
  }
});

test('timed sleep cancels cleanly, then expires once on the replacement deadline', () => {
  const { time, timers, steps, state, ctrl } = sleepRig();
  ctrl.set({ minutes: 15 });
  ctrl.set({ minutes: 0 });
  assert.equal(timers.size, 0);
  assert.equal(state.playing, true);
  ctrl.set({ minutes: 5 });
  const [timer] = timers;
  assert.equal(timer.ms, 5 * minute);
  time.now += timer.ms - 1;
  assert.equal(ctrl.status().remainingSec, 1);
  time.now++;
  timer.fn();
  assert.equal(state.playing, false);
  assert.equal(ctrl.status().mode, 'off');
  assert.deepEqual(steps, [2]);
});
