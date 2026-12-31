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

test('Morocco stays on GMT all year, whatever time-zone data the device has', () => {
  const old = vm.createContext({ Intl: { DateTimeFormat: class {
    formatToParts(d) { return [{ type: 'hour', value: String((d.getUTCHours() + 1) % 24) }, { type: 'minute', value: String(d.getUTCMinutes()) }]; }
  } } });
  vm.runInContext(read('app/js/adhan.js'), old);
  vm.runInContext(read('app/js/prayer.js'), old);
  for (const lib of [P, page, old.Prayer]) for (const day of ['2026-12-31', '2027-02-20', '2027-04-15', '2028-07-01']) {
    assert.equal(cityClock('casablanca', lib).offset(Date.parse(day)), 0, day);
  }
});

test('where the sun does not rise or set, the countdown goes to the times that exist', () => {
  const lat = 69.6492, lng = 18.9553; // Tromso
  for (const day of ['2027-06-21', '2027-12-21', '2027-03-21']) for (let hour = 0; hour < 24; hour += 3) {
    const time = { now: Date.parse(day) + hour * 3600000 }, told = [];
    const city = Object.assign({}, page.cityById('stpetersburg'), { lat, lng });
    const h = launcher('stpetersburg', time, { city, clock: new page.Clock(city, false), toast: () => told.push(1), iqamaOf: () => 0 });
    vm.runInContext(section(app, '  function prayerState(', '  const psCache =') + 'this.result = prayerState(' + time.now + ');', h);
    const { next, prev, rows, progress } = h.result, polar = day !== '2027-03-21';
    assert.ok(next.t > time.now && prev.t <= time.now && progress >= 0 && progress <= 1, day + ' ' + hour);
    assert.equal(rows.some(r => !Number.isFinite(r.t)), polar, day);
    assert.equal(told.length, polar ? 1 : 0, day);
  }
});

function launcher(id, time, extra = {}, source = app) {
  const S = { adhan: { enabled: true, prayers: Object.fromEntries(keys.map(k => [k, true])),
    muezzin: 'makkah', fajrSpecial: true, volume: 20, fajrVolume: 12 } };
  const ctx = vm.createContext({ S, P: page, city: page.cityById(id), clock: cityClock(id, page),
    Date: fixedDate(time), dayCache: {}, I18N: null, settingsAuthoritative: true,
    clamp: (v, a, b) => Math.max(a, Math.min(v, b)), ...extra });
  vm.runInContext(section(source, '  const ROWS = [', '  const CLOCK_RING_C') +
    section(source, '  const prayerParams =', '  const psCache =') +
    section(source, '  function prayerMode(', '  function updatePowerConfig('), ctx);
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

// Exercise the actual phone packaging substitutions, including the alarm horizon,
// duePrayers and permission row, without a Python/Gradle build or a Java bridge.
function androidSource() {
  const edits = section(read('tools/build_android_apk.py'),
    '    patch("app.js", "nativeAlarms()', '    patch("app.js", "const ch =');
  let source = app;
  let count = 0;
  for (const [, marker, block, line] of edits.matchAll(/patch\("app\.js", "([^"]+)",\s*(?:"""([\s\S]*?)"""|"([^"]+)")\)/g)) {
    assert.equal(source.split(marker).length, 2, marker);
    source = source.replace(marker, block || line);
    count++;
  }
  assert.equal(count, 7, 'review phone build substitutions');
  return source;
}

function phoneRig() {
  const time = { now: Date.parse('2026-04-23T19:00Z') };
  const source = androidSource(), buttons = new Map();
  let saved, payload;
  const ui = launcher('cairo', time, {
    DEFAULT_THEME: 'royal-navy', VALID_THEMES: new Set(['royal-navy']), ALL_BOOK_IDS: [], DATA: null,
    capabilities: () => ({ isAndroidPhone: true }), nativeAlarms: () => true,
    todayKey: () => 'day', lastPrayerSyncDay: '', STANDALONE_ADHAN_URLS: {}, cityLabel: String,
    window: { IslamicAndroid: { scheduleNativeAdhans(json) { payload = JSON.parse(json); } } },
    localStorage: { getItem: () => saved, setItem: noop }, emitV53: noop,
    storeSet(key, value) { assert.equal(key, 'settings'); saved = JSON.stringify(value); },
    T: String, N: String, $: noop, topModal: () => null, setRow: () => '',
    setBtn(action, key, label, icon, on) {
      if (action === 'prayerPolicy') buttons.set(key, { label, on });
      return '';
    }
  }, source);
  vm.runInContext(section(source, '  const DEFAULT_IQAMA =', '  let S =') +
    section(source, '  const familyTabs =', '  let lastMirrorSave =') +
    section(source, '  function saveAdhanPolicy()', '  function renderSettings()') +
    'S = normalizeSettings({wizardDone: true}); rememberSettings();\n' +
    'var actions = {' + section(source, '      adhanInfo: (key, at)', '      /** Android exact-alarm') +
    section(source, '    prayerPolicy: key =>', '    quietHours: () =>') + '};', ui);
  function reload() {
    ui.S = ui.normalizeSettings(JSON.parse(saved));
    ui.rememberSettings();
    payload = null;
    ui.pushPrayerScheduleToCompanion();
  }
  function checkAlarms(expected) {
    const { items, duePrayers, enabled } = payload;
    assert.equal(enabled, ui.S.adhan.enabled);
    assert.deepEqual(Object.keys(duePrayers).sort(), [...keys].sort());
    assert.deepEqual(keys.filter(k => duePrayers[k]), expected);
    const schedule = P.buildPrayerSchedule({}, cityClock('cairo'), time.now, 900000, 31)
      .filter(p => expected.includes(p.key) && p.timeMs <= time.now + 30 * 86400000);
    assert.deepEqual(items.map(p => p.occurrenceId), schedule.map(p => p.key + ':' + p.timeMs));
    assert.ok(items.every(p => expected.includes(p.prayer) && p.occurrenceId === p.prayer + ':' + p.timeMs));
    if (expected.length) assert.ok(items.at(-1).timeMs > time.now + 28 * 86400000);
  }
  function checkButton(key, mode) {
    buttons.clear();
    ui.adhanPolicyRows();
    assert.equal(buttons.size, 5);
    assert.equal(ui.actions.adhanInfo(key, time.now).set, mode);
    const button = buttons.get(key);
    assert.equal(button.on, mode === 'audio');
    assert.ok(button.label.endsWith({ audio: 'onCheck', visual: 'visualOnly', off: 'offState' }[mode]), button.label);
  }
  return { ui, actions: ui.actions, reload, checkAlarms, checkButton };
}

test('Android keeps only selected bells across save, reload and master switch changes', () => {
  const { actions, reload, checkAlarms } = phoneRig();
  actions.setPrayerAdhan('maghrib', true);
  checkAlarms(['maghrib']);
  reload();
  checkAlarms(['maghrib']);
  actions.setPrayerAdhan('isha', true);
  reload();
  checkAlarms(['maghrib', 'isha']);
  actions.setAdhanEnabled(false);
  reload();
  checkAlarms([]);
  actions.setAdhanEnabled(true);
  reload();
  checkAlarms(['maghrib', 'isha']);
});

test('Android full settings and phone bells agree on disabled preferences and the next tap', () => {
  const { ui, actions, reload, checkButton, checkAlarms } = phoneRig();
  actions.prayerPolicy('dhuhr'); // visual preference before choosing the first bell
  actions.setPrayerAdhan('asr', true);
  checkButton('fajr', 'off');
  checkButton('dhuhr', 'off');
  checkButton('asr', 'audio');
  reload();
  assert.equal(ui.S.adhan.perPrayer.dhuhr, 'visual');
  assert.equal(ui.S.adhan.perPrayer.fajr, 'audio');
  checkAlarms(['asr']);
  for (const mode of ['audio', 'visual', 'off']) {
    actions.prayerPolicy('dhuhr');
    reload();
    checkButton('dhuhr', mode);
    checkAlarms(mode === 'audio' ? ['dhuhr', 'asr'] : ['asr']);
  }
});

function remoteRig(id, instant) {
  const time = { now: Date.parse(instant) };
  const ui = launcher(id, time, { $: noop, pad: n => String(n).padStart(2, '0'),
    T: key => key === 'clockAm' ? 'ص' : 'م' });
  Object.assign(ui.S, { cityId: id, digits: 'latn', clock24: true });
  vm.runInContext(section(app, '  const AR_DIGITS =', '  function hms(') +
    'function report(lastPrayerSnapshot) {\n' + section(app, '    let prayersSummary =', '    const payload = {') +
    'return prayersSummary; }', ui);
  const html = read('server/customize.html');
  const ctx = vm.createContext({ Date: fixedDate(time), remoteLang: 'en', remote: {},
    PrayerLib: { ...P, clockFor: city => new P.Clock(city, false) } });
  vm.runInContext(contextSrc + section(server, '  const HIJRI_MONTHS_AR =', '  function refreshBacklightBg(') +
    section(html, '  const AR_DIGITS =', '  function finiteNumber(') +
    section(html, '  const normDigits =', '  const stripAr =') +
    section(html, '  const PRAYERS =', '\n') + '\n' +
    section(html, '  const PR_KEYS = PRAYERS', '  function fmtCountdown('), ctx);
  const report = () => JSON.parse(JSON.stringify(ui.report(ui.prayerState(time.now))));
  return { ctx, time, settings: ui.S, report };
}

test('Remote translates all five launcher clocks between Arabic, Persian and Latin digits', () => {
  const { ctx, settings, report } = remoteRig('cairo', '2026-04-23T19:00Z');
  const periods = new Set(Array.from(read('app/js/i18n.js').matchAll(/"clock(?:Am|Pm)"\s*:\s*"([^"]+)"/g), m => m[1]));
  assert.ok(periods.has('ص') && periods.has('PM'));
  settings.clock24 = false;
  const latin = report().rows.filter(r => keys.includes(r.key)).map(r => r.time.split(' ')[0]);
  assert.equal(latin.length, 5);
  for (const [lang, digits] of [['en', '0123456789'], ['ar', '٠١٢٣٤٥٦٧٨٩'], ['fa', '۰۱۲۳۴۵۶۷۸۹']]) {
    ctx.remoteLang = lang;
    const convert = s => s.replace(/\d/g, d => digits[d]);
    for (const input of ['ar', 'fa', 'latn']) {
      settings.digits = input;
      const rows = report().rows.filter(r => keys.includes(r.key));
      assert.deepEqual(rows.map(r => ctx.shortTime(r.time)), latin.map(convert), input + ' to ' + lang);
    }
    for (const period of periods) assert.equal(ctx.shortTime('۰۴:۱۵ ' + period), convert('4:15'), period);
    assert.equal(ctx.shortTime('04:15PM'), convert('4:15'));
    assert.equal(ctx.shortTime('٢٣:٥٩'), convert('23:59'));
  }
  for (const bad of [null, '', '24:00', '١:٦٠', '1:30:45', 'not a time']) assert.equal(ctx.shortTime(bad), '--:--');
});

test('Friday Dhuhr keeps the launcher row name after sunrise', () => {
  const { ctx, report } = remoteRig('cairo', '2026-04-24T07:00Z');
  const p = ctx.remote.prayers = report();
  assert.equal(p.nextKey, 'dhuhr');
  assert.deepEqual({ ...ctx.nextPrayer() }, { key: 'dhuhr', name: 'الجمعة', t: p.nextTime });
});

test('Remote counts down to the next displayed prayer after Isha and before sunrise', () => {
  for (const [instant, event, key, name] of [
    ['2026-04-23T19:00Z', 'third', 'fajr', 'الفجر'],
    ['2026-04-24T02:30Z', 'sunrise', 'dhuhr', 'الجمعة']
  ]) {
    const { ctx, time, report } = remoteRig('cairo', instant);
    const p = ctx.remote.prayers = report();
    assert.equal(p.nextKey, event);
    const upcoming = p.rows.find(r => r.key === key);
    assert.ok(upcoming.ms > p.nextTime && p.nextTime > time.now);
    const expected = { key, name, t: upcoming.ms };
    assert.deepEqual({ ...ctx.nextPrayer() }, expected);
    p.rows.reverse();
    delete p.nextKey;
    assert.deepEqual({ ...ctx.nextPrayer() }, expected);
  }
});

test('a connected but idle launcher cannot leave the Remote without tomorrow’s Fajr', () => {
  for (const instant of ['2026-04-23T03:00Z', '2026-04-23T17:49Z']) {
    const { ctx, time, settings, report } = remoteRig('cairo', instant);
    ctx.launcher = { prayers: report() };
    ctx.TvMedia = { launcherCount: () => 1 };
    ctx.currentSettings = settings;
    vm.runInContext('function statePrayers() {\n' +
      section(server, '    const qiblaDeg = qiblaFor(currentSettings);', '    const prayersNow =') +
      'return prayers; }', ctx);
    assert.equal(ctx.statePrayers().rows.length, 7);
    time.now = Date.parse('2026-04-23T19:05Z');
    ctx.remote.prayers = ctx.statePrayers();
    const fajr = report().rows.find(r => r.key === 'fajr');
    assert.deepEqual({ ...ctx.nextPrayer() }, { key: 'fajr', name: fajr.name, t: fajr.ms });
    assert.equal(ctx.remote.prayers.rows.find(r => r.key === 'fajr').time, fajr.time);
  }
});

test('Remote fallback highlights the actual upcoming Fajr across DST and yesterday’s post-midnight Isha', () => {
  for (const [id, instant, key] of [
    ['cairo', '2026-04-23T19:00Z', 'fajr'],
    ['urumqi', '2026-06-21T16:01Z', 'isha']
  ]) {
    const { ctx, time, settings, report } = remoteRig(id, instant);
    const fallback = ctx.computeLocalPrayers(settings);
    const tv = report().rows.find(r => r.key === key);
    assert.equal(fallback.nextKey, key);
    assert.ok(fallback.nextTime > time.now);
    assert.equal(fallback.nextTime, tv.ms);
    const highlighted = Array.from(fallback.rows).filter(r => r.next);
    assert.deepEqual(highlighted.map(r => [r.key, r.ms, r.time, r.past]), [[key, tv.ms, tv.time, false]]);
  }
});

test('Remote fallback applies the TV clock correction to labels without moving prayer instants', () => {
  const { ctx, settings, report } = remoteRig('cairo', '2026-04-23T19:00Z');
  const base = ctx.computeLocalPrayers(settings);
  for (const shift of [-1, 1]) {
    settings.tzAdjustHr = shift;
    const fallback = ctx.computeLocalPrayers(settings);
    assert.equal(fallback.nextTime, base.nextTime);
    assert.deepEqual(fallback.rows.map(r => r.ms), base.rows.map(r => r.ms));
    const rows = report().rows.filter(r => keys.includes(r.key));
    assert.deepEqual(Array.from(fallback.rows, r => r.time), rows.map(r => r.time));
    assert.notEqual(fallback.rows[1].time, base.rows[1].time);
  }
});

test('every engine agrees on the Umm al-Qura date, Ramadan and the Eid eve Isha, with or without its own calendar', () => {
  // The LG service runs on a Node without Islamic calendars. Load the same file as it does there.
  const box = vm.createContext({});
  vm.runInContext('delete globalThis.Intl;', box);
  vm.runInContext(read('app/js/adhan.js'), box);
  vm.runInContext(read('app/js/prayer.js'), box);
  const bare = box.Prayer, day = 86400000;
  const calendar = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { timeZone: 'UTC', day: 'numeric', month: 'numeric', year: 'numeric' });
  const plain = h => [h.year, h.month + 1, h.day].join('-');
  for (let t = Date.UTC(2024, 6, 7, 12); t < Date.UTC(2077, 10, 17); t += day) {
    const at = new Date(t), ymd = [at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()], o = {};
    for (const p of calendar.formatToParts(at)) o[p.type] = parseInt(p.value, 10);
    const want = [o.year, o.month, o.day].join('-');
    assert.equal(plain(bare.hijriOf(...ymd)), want, at.toISOString());
    assert.equal(plain(P.hijriOf(...ymd)), want);
  }
  // Published by ummulqura.org.sa: 1 Ramadan 1448 = 8 February 2027, 1 Shawwal = 9 March 2027.
  assert.equal(plain(bare.hijriOf(2027, 1, 8)), '1448-9-1');
  assert.equal(plain(bare.hijriOf(2027, 2, 9)), '1448-10-1');
  for (const id of ['makkah', 'riyadh', 'madinah']) {
    const times = [P, bare].map(lib => Array.from(lib.timesFor({}, new lib.Clock(lib.cityById(id), false), Date.UTC(2027, 2, 8, 9))));
    assert.deepEqual(times[0], times[1], id);
    assert.equal((times[1][5] - times[1][4]) / minute, 90, id + ' Eid eve');
  }
  // Outside the built-in years both older paths still answer.
  assert.equal(P.hijriOf(2020, 3, 24).month, 8);
  assert.ok(Math.abs(bare.hijriOf(2020, 3, 26).day - 3) <= 2);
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
  return { tv, ctrl, files, time, due, ctx };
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

// Keep the actual stop, sleep and Adhan controllers and their event order. Replace
// only the decoder/device boundary with an inert buffer and a virtual track end.
function nativeMedia({ ctx, tv }) {
  const cur = { token: 0, rev: 0, runId: 0 };
  Object.assign(ctx, { cur, Buffer, prefetch: {}, teardownMedia: noop, logAudio: noop,
    emitAudio: ctx.TvMedia.emitEvent, fail: (_, message) => { throw Error(message); },
    loadCurrent(runId, token) {
      assert.equal(runId, cur.runId);
      cur.playing = true;
      ctx.emitAudio({ type: 'playing', token, rev: ++cur.rev });
      cur.pcmStartup.resolve({ ok: true });
      cur.pcmStartup = null;
    } });
  const sleep = vm.runInContext(
    section(server, '  function handleStop(internal, replacing', '  function status() {') +
    section(server, '  function playBuffer(', '  function notifyPairPrompt(') +
    'function endTrack(token, url) {\n' +
    section(server, '        if (!cur.isLive && !cur.url.startsWith(', '      };\n      if (code === 0') + '}\n' +
    section(server, 'const SleepCtrl =', 'function studioWords(') + '\nSleepCtrl', ctx);
  Object.assign(ctx.TvMedia, { handleStop: ctx.handleStop, status: () => ({ state: cur }),
    playBuffer: (_, ...args) => ctx.playBuffer(Buffer.alloc(128), ...args) });
  tv.source = 'com.webos.app.home';
  return { sleep, end: () => ctx.endTrack(cur.token, cur.url) };
}

function audioLauncher({ time, ctx, tv, ctrl }, sleep) {
  const src = read('app/js/tv-bridge.js'), steps = [], timers = new Set(), dua = { hidden: true };
  const audio = { isConnected: true, currentTime: 0, volume: 1, plays: 0, async play() { this.plays++; }, pause: noop,
    load: noop, removeAttribute: noop, addEventListener: noop, removeEventListener: noop };
  const bridge = vm.createContext({ Date: fixedDate(time), _nativeAudio: true, connectAudioEvents: noop,
    getPlatformCapabilities: () => ({ hasCompanion: true }), console: { warn: assert.fail },
    audioStop: async () => ctx.handleStop(), setDisplayMode: async step => steps.push(step),
    setSleepTimer: async arg => sleep.set(typeof arg === 'object' ? arg : { minutes: arg }),
    replaceSleepMinutes: async (endsAt, track) => sleep.replaceMinutes({ endsAt, track, requestedAt: time.now }),
    audioPlay: async (_, token) => {
      Object.assign(ctx.cur, { token, playing: true, isLive: false, isAdhan: false });
      ctx.emitAudio({ type: 'playing', token, rev: ++ctx.cur.rev });
    } });
  vm.runInContext(section(src, '  function adhanTerminal(', '  function getSettingsBackup(') +
    section(src, '  let _audioTokenSeq =', '  function reconcileAudioStatus(') +
    section(src, '  let adhanSubscribers =', '  function enqueueAudio('), bridge);
  const window = { addEventListener: noop, TvBridge: bridge,
    IslamicData: { getSurahByNumber: num => ({ name: 'test', num }), QURAN_RADIOS: [] } };
  vm.runInNewContext(read('app/js/audio-engine.js'), { window, document: { getElementById: () => audio },
    Date: fixedDate(time), setTimeout: () => 1, setInterval: () => 2, clearTimeout: noop, clearInterval: noop });
  const engine = window.AudioEngine;
  const ui = launcher('cairo', time, { window, ae: (op, ...args) => engine[op](...args),
    localStorage: { getItem: noop, setItem: noop }, $: () => dua, pauseReadingAuto: noop,
    capabilities: () => ({ isRootedLg: true }), hasBridge: () => true,
    bridge(action, id) { assert.equal(action, 'playAdhan'); return ctrl.launcherPlay(id); },
    companionPreview: false, previewGeneration: 0,
    setTimeout(fn, ms) { const timer = { fn, ms }; timers.add(timer); return timer; },
    clearTimeout: t => timers.delete(t) });
  vm.runInContext(section(app, '  const firedStorage =', '  let PREVIEW_RAMADAN') +
    section(app, '  let pendingPostAdhan =', '  let lastIqama ='), ui);
  bridge.onAdhanEnded(ev => ui.finishInterruption(ev, 'companion'));
  bridge.onNativeAudioEvent(ev => { if (ev.type === 'adhan-fired') ui.companionFired(ev); });
  function deliver() {
    const events = tv.events.splice(0);
    for (const event of events) bridge.emitToListeners(JSON.parse(JSON.stringify(event)));
    return events.map(e => e.type);
  }
  return { audio, engine, steps, timers, dua, deliver, ui };
}

async function interruptSurah(replyFirst, duringAdhan) {
  const rig = adhanRig(), { time, ctrl } = rig;
  const { sleep, end } = nativeMedia(rig);
  const { audio, engine, steps, timers, dua, deliver, ui } = audioLauncher(rig, sleep);
  const flush = () => new Promise(resolve => setImmediate(resolve));
  time.now -= 20000;
  engine.playSurah({ id: 'test', name: 'fixture', mp3quranBase: 'mock:/' }, 2);
  await flush();
  assert.deepEqual(deliver(), ['playing']);
  assert.equal(engine.getState().playing, true);
  time.now += 20000;
  engine.setSleepEndOfSurah(true);
  assert.deepEqual(deliver(), ['sleep-update']);
  assert.equal(sleep.status().mode, 'surah');
  assert.equal(engine.getSleepMode().mode, 'surah');

  // A successful launcher request may complete before the same occurrence
  // arrives over SSE. The scheduler can also fire with no page tick at all.
  if (replyFirst) await ui.checkAdhanTrigger({ prev: { key: 'fajr', t: time.now } }, time.now);
  else await ctrl.launcherPlay('fajr');
  const events = deliver();
  assert.equal(events.at(-1), 'adhan-fired');
  assert.equal(sleep.status().mode, 'off');
  assert.equal(engine.getState().active, false);
  if (duringAdhan) await duringAdhan({ rig, engine, sleep, deliver });
  time.now += 2 * minute;
  end();
  assert.deepEqual(deliver(), ['ended', 'adhan-ended']);
  assert.equal(dua.hidden, false);
  assert.equal(engine.getState().active, false);
  assert.equal(timers.size, 1);
  const [resume] = timers;
  assert.equal(resume.ms, 45000);
  return { rig, resume, engine, audio, steps, deliver, dua, flush, sleep };
}

async function resumePage({ rig, resume, engine, audio, steps, dua, flush }, expected = 'surah') {
  rig.time.now += resume.ms;
  resume.fn();
  await flush();
  assert.equal(dua.hidden, true);
  assert.equal(engine.getState().surahNum, 2);
  assert.equal(engine.getSleepMode().mode, expected);
  assert.equal(engine.getAutoContinue(), true);
  // An offset resumes on the page element. The companion no longer owns the track.
  assert.equal(audio.plays, 1);
  audio.onloadedmetadata();
  audio.onplaying();
  assert.equal(engine.getState().playing, true);
  assert.equal(audio.currentTime, 20);
  assert.deepEqual(steps, []);
}

async function checkSurahRestore(replyFirst) {
  const f = await interruptSurah(replyFirst);
  await resumePage(f);
  const { engine, audio, steps, flush } = f;
  assert.equal(engine.getSleepMode().mode, 'surah');
  audio.onended();
  await flush();
  assert.deepEqual(steps, [2]);
  assert.equal(engine.getState().active, false);
  assert.equal(engine.getSleepMode().mode, 'off');
}

test('scheduled LG Adhan restores the surah offset and sleep after the dua, ahead of auto-continue',
  () => checkSurahRestore(false));

test('a play reply preceding the Adhan events resumes the interrupted surah only once',
  () => checkSurahRestore(true));

function remoteSleepRig({ rig, engine }) {
  const { ctx, time, tv } = rig, html = read('server/customize.html');
  const report = vm.createContext({ Date: fixedDate(time), hasBridge: () => true, audioState: () => engine.getState(),
    AE: engine, hiddenRoom: () => false, setTimeout: () => 1, clearTimeout: noop,
    lastPrayerSnapshot: null, M: {}, ME: null, MJ: {}, activeRoom: 'home', readingSummary: noop,
    paused: false, document: { hidden: false },
    bridge(name, value) { assert.equal(name, 'reportRemote'); report.body = JSON.parse(JSON.stringify(value)); } });
  vm.runInContext(section(app, '  function reportRemoteNow(', '  /** v5.5 room aliases:'), report);
  const offline = { status: () => ({}) };
  Object.assign(ctx, { launcher: {}, settings: () => ({}), qiblaFor: noop, computeLocalPrayers: noop,
    getBacklightCached: noop, getFreeDiskMBAsync: noop, OfflineMushafCtrl: offline, OfflineTafsirCtrl: offline,
    os: { totalmem: noop, freemem: noop, uptime: noop }, fleet: {}, self: () => ({}),
    CustomCtrl: { getDeviceId: noop }, COMPANION_VERSION: '', SettingsMirrorCtrl: { hasPin: noop },
    setTimeout: () => 1, authorizeAction: noop, objectBody: v => v });
  ctx.PowerSaverCtrl.getConfig = ctx.PowerSaverCtrl.markActivity = noop;
  ctx.TvMedia.launcherCount = () => 1;
  vm.runInContext(section(server, 'function stripSecrets(obj)', 'let netIdCache') +
    section(server, 'const BLOCKED_AUDIO_RE =', '\n') +
    section(server, '  async function report(body)', '  const HIJRI_MONTHS_AR') +
    section(server, '  async function state() {', '  const ALLOWED_KEYS =') +
    section(server, 'function publicAudioField(', 'function allowedOrigin(') +
    section(server, '  function eventLine(', '  function emitAudio(') +
    section(server, '  async function action(body, req)', "      case 'volume': {") + '}}', ctx);
  const client = vm.createContext({ remote: {}, calls: [], refreshSoon: noop,
    remoteAction: async body => { client.calls.push(body); } });
  vm.runInContext(section(html, '  function sleepCur()', '  function renderSleep()') +
    'function tap(sm) {\n' + section(html, '    if (sm) {\n      const v = sm.dataset.min;', '    const src = t.closest(') + '}', client);
  async function publish() {
    time.now += 250;
    report.reportRemoteNow(false);
    await ctx.report(report.body);
    const event = tv.events.pop();
    assert.equal(event.type, 'remote-state');
    assert.deepEqual(JSON.parse(ctx.eventLine(event, false).slice(6)), { type: 'remote-state' });
    return event;
  }
  async function chip() {
    client.remote.sleep = JSON.parse(JSON.stringify((await ctx.state()).sleep));
    return client.sleepCur();
  }
  // Deliver only loopback command events. A generic queued command would wake
  // the launcher and is deliberately absent from this test transport.
  async function receive(step) {
    await new Promise(resolve => setImmediate(resolve));
    const index = tv.events.findIndex(e => e.type === 'remote-cmd');
    assert.notEqual(index, -1);
    const [event] = tv.events.splice(index, 1);
    assert.equal(event.action, 'page-control');
    time.now += 10;
    const ack = report.handlePageControl(JSON.parse(JSON.stringify(event.payload)));
    if (step) await step(event);
    await ack;
    assert.equal(report.body.pageReply.id, event.payload.id);
    await ctx.report(report.body);
    return event;
  }
  return { report, publish, chip, client, receive, change: minutes => ctx.action({ action: 'sleep', minutes }) };
}

test('Remote pauses, resumes and stops only the reported page surah, with a real play acknowledgement', async () => {
  const f = await interruptSurah(false), remote = remoteSleepRig(f);
  const { ctx, tv } = f.rig;
  await resumePage(f);
  await remote.publish();
  const { pageRef } = await ctx.state();
  const token = ctx.cur.token;
  assert.ok(Number.isSafeInteger(pageRef));
  assert.equal('pageSurah' in (await ctx.state()).nowPlaying, false);
  const pause = ctx.action({ action: 'pause', pageRef });
  const event = await remote.receive();
  assert.equal((await pause).paused, true);
  assert.equal(f.engine.getState().playing, false);
  assert.equal((await ctx.state()).pageRef, pageRef);
  let settled = false;
  const resume = ctx.action({ action: 'resume', pageRef }).then(result => { settled = true; return result; });
  await remote.receive(async () => {
    await f.flush();
    assert.equal(settled, false);
    assert.equal(f.audio.plays, 2);
    f.audio.onplaying();
  });
  assert.equal((await resume).playing, true);
  await remote.report.handlePageControl(event.payload);
  assert.equal(f.engine.getState().playing, true, 'an older Pause cannot replay');
  const stop = ctx.action({ action: 'stop', pageRef });
  await remote.receive();
  assert.equal((await stop).playing, false);
  assert.equal(f.engine.getState().active, false);
  assert.equal((await ctx.state()).pageRef, null);
  assert.equal(ctx.cur.token, token);
  assert.deepEqual(f.steps, []);
  assert.equal(tv.events.some(e => e.type === 'remote-cmd' || e.type === 'stopped'), false);
});

for (const minutes of [0, 15]) {
  test('Remote selects end of a page surah after ' + minutes + ' minutes, without arming PCM', async () => {
    const f = await interruptSurah(true), remote = remoteSleepRig(f);
    const { ctx } = f.rig;
    await resumePage(f);
    await remote.publish();
    await remote.change(minutes);
    f.deliver();
    await remote.publish();
    const { pageRef } = await ctx.state();
    const change = ctx.action({ action: 'end_of_surah', pageRef });
    await remote.receive();
    assert.equal((await change).owner, 'launcher');
    assert.equal(f.engine.getSleepMode().mode, 'surah');
    assert.equal(f.sleep.status().mode, 'off');
    assert.equal(await remote.chip(), 'surah');
    assert.throws(() => f.sleep.set({ endOfSurah: true }), /No active finite track/);
    f.audio.onended();
    await f.flush();
    assert.deepEqual(f.steps, [2]);
  });
}

test('expired, hidden, family-hidden, changed and disconnected players do not execute a page command', async () => {
  for (const reason of ['expired', 'hidden', 'family', 'replaced', 'offline', 'ambiguous', 'native', 'reconnect']) {
    const f = await interruptSurah(false), remote = remoteSleepRig(f);
    const { ctx, time, tv } = f.rig;
    await resumePage(f);
    await remote.publish();
    const { pageRef } = await ctx.state();
    if (reason === 'offline') ctx.TvMedia.launcherCount = () => 0;
    if (reason === 'ambiguous') ctx.TvMedia.launcherCount = () => 2;
    if (reason === 'native') ctx.cur.isAdhan = true;
    if (reason === 'reconnect') f.sleep.resetPageReport();
    const done = assert.rejects(ctx.action({ action: 'stop', pageRef }), /Playback changed/);
    if (['expired', 'hidden', 'family', 'replaced'].includes(reason)) {
      await f.flush();
      if (reason === 'expired') time.now += 3001;
      if (reason === 'hidden') remote.report.document.hidden = true;
      if (reason === 'family') remote.report.hiddenRoom = () => true;
      if (reason === 'replaced') {
        f.engine.playSurah({ id: 'test', name: 'fixture', mp3quranBase: 'mock:/' }, 7, { offset: 20 });
        await f.flush();
        f.audio.onloadedmetadata(); f.audio.onplaying();
      }
      await remote.receive();
    }
    await done;
    assert.equal(f.engine.getState().playing, true, reason);
    assert.equal(f.engine.getState().surahNum, reason === 'replaced' ? 7 : 2);
    assert.equal(tv.events.some(e => e.type === 'remote-cmd'), false);
    assert.deepEqual(f.steps, []);
  }
});

test('a page command needs a matching reply, rejects concurrent requests and expires without a wake', async () => {
  const f = await interruptSurah(false), remote = remoteSleepRig(f);
  const { ctx, tv } = f.rig;
  await resumePage(f);
  await remote.publish();
  const { pageRef } = await ctx.state();
  let timeout;
  ctx.setTimeout = (fn, ms) => { if (ms === 4000) timeout = fn; return 1; };
  const failed = assert.rejects(ctx.action({ action: 'pause', pageRef }), /Playback changed/);
  await f.flush();
  await assert.rejects(ctx.action({ action: 'stop', pageRef }), /Playback changed/);
  assert.equal(tv.events.filter(e => e.type === 'remote-cmd').length, 1);
  await ctx.report({ ...remote.report.body, pageReply: { id: -1, ok: true } });
  timeout();
  await failed;
  assert.equal(f.engine.getState().playing, true);
  assert.deepEqual(f.steps, []);
});

test('Remote shows active page sleep after dua without arming the native decoder', async () => {
  const f = await interruptSurah(false), remote = remoteSleepRig(f);
  let arms = 0;
  const set = f.sleep.set;
  f.sleep.set = (body, ...args) => { if (body.endOfSurah) arms++; return set(body, ...args); };
  await resumePage(f);
  const event = await remote.publish();
  assert.equal(await remote.chip(), 'surah');
  assert.equal(event.sleep.owner, 'launcher');
  remote.client.tap({ dataset: { min: 'surah' } });
  assert.equal(remote.client.calls.length, 0);
  remote.client.tap({ dataset: { min: '0' } });
  remote.client.tap({ dataset: { min: '15' } });
  assert.deepEqual(remote.client.calls.map(b => [b.action, b.minutes]), [['sleep', 0], ['sleep', 15]]);
  f.engine.togglePlay();
  await remote.publish();
  assert.equal(f.engine.getState().playing, false);
  assert.equal(await remote.chip(), 'surah');
  f.engine.togglePlay();
  f.audio.onplaying();
  assert.equal(arms, 0);
  assert.equal(f.sleep.status().mode, 'off');
  assert.equal(f.sleep.finishTrack(f.rig.ctx.cur.token), false);
  assert.throws(() => f.sleep.set({ endOfSurah: true }), /No active finite track/);
  f.audio.onended();
  await f.flush();
  await remote.publish();
  assert.equal(await remote.chip(), '0');
  assert.deepEqual(f.steps, [2]);
});

test('stale, background, displaced and disconnected reports cannot claim sleep', async () => {
  const f = await interruptSurah(true), remote = remoteSleepRig(f);
  const { ctx, time } = f.rig;
  await resumePage(f);
  await remote.publish();
  assert.equal(await remote.chip(), 'surah');
  const old = remote.report.body;
  time.now += 60000;
  await remote.publish();
  time.now += 31000;
  assert.equal(await remote.chip(), 'surah');
  time.now += 60000;
  assert.equal(await remote.chip(), '0');
  await remote.publish();
  ctx.TvMedia.launcherCount = () => 0;
  assert.equal(await remote.chip(), '0');
  ctx.TvMedia.launcherCount = () => 1;
  f.sleep.resetPageReport();
  assert.equal(await remote.chip(), '0');
  await remote.publish();
  assert.equal(await remote.chip(), 'surah');
  remote.report.document.hidden = true;
  await remote.publish();
  await ctx.report(old);
  assert.equal(await remote.chip(), '0');
  await ctx.report({ ...old, sleepReportedAt: time.now + 1 });
  assert.equal(await remote.chip(), '0');
  remote.report.document.hidden = false;
  await remote.publish();
  await ctx.report({ nowPlaying: null });
  assert.equal(await remote.chip(), '0');
  await remote.publish();
  for (const flag of ['playing', 'paused', 'loading', 'isLive', 'isAdhan', 'error', 'ended']) {
    ctx.cur[flag] = true;
    assert.equal(await remote.chip(), '0');
    ctx.cur[flag] = false;
  }
  ctx.cur.token++;
  assert.equal(await remote.chip(), '0');
  ctx.cur.playing = true;
  const token = f.sleep.set({ endOfSurah: true }).trackToken;
  await remote.publish();
  assert.equal((await ctx.state()).sleep.trackToken, token);
  assert.equal((await ctx.state()).sleep.owner, undefined);
});

for (const minutes of [0, 15]) {
  test('Remote selects ' + minutes + ' minutes after page resume without stopping playback', async () => {
    const f = await interruptSurah(false), remote = remoteSleepRig(f);
    await resumePage(f);
    await remote.publish();
    const previous = remote.report.body;
    const cur = f.rig.ctx.cur, token = cur.token;
    await remote.change(minutes);
    const line = f.rig.ctx.eventLine(f.rig.tv.events[0], false);
    assert.equal('userChoice' in JSON.parse(line.slice(6)), false);
    assert.deepEqual(f.deliver(), ['sleep-update']);
    await f.rig.ctx.report(previous);
    assert.equal(await remote.chip(), String(minutes));
    assert.equal(f.engine.getSleepMode().mode, minutes ? 'minutes' : 'off');
    assert.equal(f.audio.plays, 1);
    assert.equal(f.engine.getState().playing, true);
    assert.equal(cur.token, token);
    assert.deepEqual(f.steps, []);
    f.audio.onended();
    await f.flush();
    assert.equal(f.engine.getState().surahNum, 3);
    assert.deepEqual(f.steps, []);
  });

  test('explicit ' + minutes + ' minutes during dua supersedes saved end-of-surah once', async () => {
    const f = await interruptSurah(true), remote = remoteSleepRig(f);
    await remote.change(minutes);
    assert.deepEqual(f.deliver(), ['sleep-update']);
    await resumePage(f, minutes ? 'minutes' : 'off');
    assert.equal(f.engine.getSleepMode().mode, minutes ? 'minutes' : 'off');
    assert.equal(f.engine.getSleepTimer().remainingSec, minutes ? 855 : 0);
    await remote.publish();
    assert.equal(await remote.chip(), String(minutes));
    assert.equal(f.audio.plays, 1);
    assert.deepEqual(f.steps, []);
  });
}

test('a delayed native end-of-track update cannot arm a different page-owned session', async () => {
  const f = await interruptSurah(false), remote = remoteSleepRig(f);
  await resumePage(f);
  await remote.change(0);
  f.deliver();
  f.rig.tv.events.push({ type: 'sleep-update', endOfSurah: true, trackToken: 42, remainingSec: 0 });
  f.deliver();
  assert.equal(f.engine.getSleepMode().mode, 'off');
  assert.equal(f.engine.getState().playing, true);
  assert.deepEqual(f.steps, []);
});

test('Night Dim replaces the companion countdown once when the resumed page owns the surah', async () => {
  const f = await interruptSurah(false), remote = remoteSleepRig(f);
  await resumePage(f);
  await remote.publish();
  await remote.change(90);
  f.rig.time.now += 726; // a delayed event must still name the exact running deadline
  f.deliver();
  assert.equal(f.engine.getSleepTimer().endsAt, f.sleep.status().endsAt);
  const cleared = [];
  f.rig.ctx.clearTimeout = id => cleared.push(id);
  assert.equal(await f.engine.requestSleepEndOfSurah(), true);
  assert.deepEqual(cleared, [1]);
  assert.equal(f.sleep.status().mode, 'off');
  assert.equal(f.engine.getSleepMode().mode, 'surah');
  assert.deepEqual(f.deliver(), ['remote-state']);
  await remote.publish();
  assert.equal(await remote.chip(), 'surah');
  f.audio.onended();
  await f.flush();
  assert.equal(f.audio.plays, 1);
  assert.deepEqual(f.steps, [2]);
});

test('an old page choice cannot cancel a new timer, interrupt Adhan or control a replacement player', async () => {
  const f = await interruptSurah(false), remote = remoteSleepRig(f);
  await resumePage(f);
  await remote.publish();
  await remote.change(90);
  f.deliver();
  const { time, ctx } = f.rig;
  const old = { endsAt: f.sleep.status().endsAt, track: f.engine.getState().pageSurah, requestedAt: time.now };
  time.now += 3001;
  assert.throws(() => f.sleep.replaceMinutes(old), /timer changed/);
  ctx.cur.isAdhan = true;
  assert.equal(await f.engine.requestSleepEndOfSurah(), false);
  ctx.cur.isAdhan = false;
  await remote.change(30);
  assert.equal(await f.engine.requestSleepEndOfSurah(), false);
  assert.equal(f.sleep.status().minutes, 30);
  f.deliver();
  assert.equal(f.engine.getSleepMode().minutes, 30);
  const pending = f.engine.requestSleepEndOfSurah();
  f.engine.stop();
  assert.equal(await pending, false);
  assert.equal(f.engine.getSleepMode().mode, 'off');
  assert.deepEqual(f.steps, []);
});

for (const mins of [0, 15]) {
  test('local ' + mins + ' minutes during dua wins even if the companion reply is delayed', async () => {
    const f = await interruptSurah(false);
    f.rig.ctx.setTimeout = () => 1;
    f.engine.setSleepTimer(mins);
    assert.equal(f.sleep.status().minutes, mins);
    // No SSE delivery until after the recitation has restarted.
    await resumePage(f, mins ? 'minutes' : 'off');
    assert.equal(f.engine.getSleepTimer().remainingSec, mins ? 855 : 0);
    assert.deepEqual(f.deliver(), ['sleep-update']);
    assert.equal(f.engine.getSleepMode().mode, mins ? 'minutes' : 'off');
    assert.equal(f.engine.getSleepTimer().remainingSec, mins ? 855 : 0);
    assert.equal(f.audio.plays, 1);
    assert.deepEqual(f.steps, []);
  });
}

test('explicit Off while waiting for the previous decoder to stop wins over queued restore', async () => {
  const f = await interruptSurah(false), remote = remoteSleepRig(f);
  f.rig.time.now += f.resume.ms;
  f.resume.fn();
  // Deliver the explicit event before the pending audioStop promise resolves.
  f.sleep.set({ minutes: 0 }, true);
  f.deliver();
  await f.flush();
  f.audio.onloadedmetadata();
  f.audio.onplaying();
  assert.equal(f.audio.currentTime, 20);
  assert.equal(f.engine.getSleepMode().mode, 'off');
  await remote.publish();
  assert.equal(await remote.chip(), '0');
  assert.deepEqual(f.steps, []);
});

test('Off during Adhan respects its audio session and cancels only the saved sleep choice', async () => {
  const f = await interruptSurah(false, async active => {
    const remote = remoteSleepRig(active), { ctx, tv } = active.rig;
    const token = ctx.cur.token, volume = tv.volume;
    assert.equal(ctx.cur.isAdhan, true);
    await assert.rejects(ctx.action({ action: 'end_of_surah' }), /No active finite track/);
    await remote.change(0);
    assert.deepEqual(active.deliver(), ['sleep-update']);
    assert.equal(ctx.cur.token, token);
    assert.equal(ctx.cur.playing, true);
    assert.equal(tv.volume, volume);
    assert.equal(active.engine.getState().active, false);
  });
  await resumePage(f, 'off');
  assert.equal(f.audio.plays, 1);
});

// Extensions to tools/qa_prayer_continuity.js. State transitions only, no timers or transport.
async function beforePrayer(lead = 15000) {
  const rig = adhanRig(), {time, ctx, due} = rig;
  const native = nativeMedia(rig);
  const f = {rig, ...native, ...audioLauncher(rig, native.sleep), flush: () => new Promise(r=>setImmediate(r))};
  const remote = remoteSleepRig(f);
  time.now = due - lead;
  f.engine.playSurah({ id: 'test', name: 'fixture', mp3quranBase: 'mock:/' }, 2, {offset:20});
  await f.flush();
  f.audio.onloadedmetadata(); f.audio.onplaying();
  await remote.publish();
  const {pageRef} = await ctx.state();
  assert.ok(pageRef);
  return {...f, remote, pageRef};
}
test('remotely armed page end while scheduled Adhan is starting preserves native prayer', async () => {
  const f = await beforePrayer();
  const {ctx, time, due, ctrl, tv} = f.rig;
  const armed = ctx.action({action:'end_of_surah', pageRef:f.pageRef});
  await f.remote.receive();
  assert.equal((await armed).owner, 'launcher');
  f.deliver();
  time.now = due;
  await ctrl.launcherPlay('fajr');
  assert.ok(ctx.cur.isAdhan && ctx.cur.playing);
  assert.equal(tv.events.at(-1).type,'adhan-fired'); // not yet delivered to the launcher
  const token = ctx.cur.token;
  f.audio.onended();
  await f.flush();
  assert.equal(ctx.cur.token,token);
  assert.equal(ctx.cur.isAdhan,true);
  assert.equal(ctx.cur.playing,true);
  assert.equal(tv.volume,12);
  assert.equal(f.engine.getState().active,false);
  f.deliver(); f.end();
  assert.deepEqual(f.deliver().slice(-2), ['ended','adhan-ended']);
  assert.equal(f.dua.hidden,false);
});

test('minute expiry partway into scheduled Adhan keeps it playing and suppresses later resume', async () => {
  const f = await beforePrayer(14 * minute + 15000);
  const {ctx, time, due, ctrl, tv} = f.rig;
  const displays = [];
  ctx.DisplayCtrl.setStep = async s => displays.push(s);
  let expire;
  ctx.setTimeout = (fn,ms) => { if (ms === 15 * minute) expire = fn; return 1; };
  const timer = await f.remote.change(15);
  f.deliver();
  time.now = due;
  await ctrl.launcherPlay('fajr');
  f.deliver();
  assert.ok(ctx.cur.isAdhan && ctx.cur.playing);
  const token = ctx.cur.token;
  time.now = timer.endsAt;
  expire();
  const events = f.deliver();
  await f.flush();
  assert.equal(ctx.cur.token,token);
  assert.equal(ctx.cur.playing,true);
  assert.equal(tv.volume,12);
  assert.equal(f.sleep.status().mode,'off');
  time.now = due + 2 * minute;
  f.end();
  assert.deepEqual(f.deliver().slice(-2), ['ended','adhan-ended']);
  assert.equal(f.dua.hidden,false);
  for(const timer of f.timers) if (timer.ms===45000) timer.fn();
  await f.flush();
  assert.equal(f.engine.getState().active,false);
});

test('a timed-out remote Resume does not start the element later', async () => {
  const f = await beforePrayer();
  const {ctx, time} = f.rig;
  const pause = ctx.action({action:'pause',pageRef:f.pageRef});
  await f.remote.receive(); await pause;
  let fire;
  f.remote.report.setTimeout=(fn,ms)=> {fire=()=>{time.now+=ms+1;fn()}; return 2};
  const failed = assert.rejects(ctx.action({action:'resume',pageRef:f.pageRef}), /Playback changed/);
  await f.remote.receive(async()=>{await f.flush(); assert.equal(f.engine.getState().loading,true); fire()});
  await failed;
  time.now+=1700;
  if(f.audio.onplaying) f.audio.onplaying();
  assert.equal(f.engine.getState().playing,false);
  assert.equal(f.engine.getState().loading,false);
});

test('old minute handoff cannot consume the countdown after the launcher changes surah', async () => {
  const f = await beforePrayer();
  const {ctx, time} = f.rig;
  const timer = await f.remote.change(15); f.deliver();
  const bridge = f.ui.window.TvBridge;
  let release;
  const replace = bridge.replaceSleepMinutes;
  bridge.replaceSleepMinutes = (...args) => new Promise((resolve,reject)=>{release=()=>replace(...args).then(resolve,reject)});
  const pending = f.engine.requestSleepEndOfSurah();
  f.engine.playSurah({id:'test',name:'fixture',mp3quranBase:'mock:/'}, 7, {offset:10});
  await f.flush();
  f.audio.onloadedmetadata(); f.audio.onplaying();
  await f.remote.publish();
  assert.notEqual((await ctx.state()).pageRef,f.pageRef);
  release();
  assert.equal(await pending,false);
  assert.equal(f.sleep.status().endsAt,timer.endsAt);
  assert.equal(f.engine.getSleepMode().mode,'minutes');
});

test('sleep expiry delivered after the start of Adhan does not send stop back to PCM',async()=>{
  const f = await beforePrayer(15 * minute + 250);
  const {ctx,time,due,ctrl,tv} = f.rig;
  let expire;
  ctx.DisplayCtrl.setStep = async () => {};
  ctx.setTimeout = (fn,ms) => {if (ms === 15 * minute) expire = fn; return 1};
  await f.remote.change(15);
  f.deliver();
  time.now = due;
  expire();
  await ctrl.launcherPlay('fajr');
  const token = ctx.cur.token;
  assert.ok(ctx.cur.isAdhan && ctx.cur.playing);
  f.deliver();
  await f.flush();
  assert.equal(ctx.cur.token, token);
  assert.equal(ctx.cur.isAdhan,true);
  assert.equal(ctx.cur.playing,true);
  assert.equal(tv.volume,12);
  assert.equal(f.engine.getState().active,false);
});

test('an expired remote Resume must not cancel a later local attempt on the same surah', async()=>{
  const f = await beforePrayer();
  const {ctx,time} = f.rig;
  const pause = ctx.action({action:'pause',pageRef:f.pageRef});
  await f.remote.receive(); await pause;
  let fire;
  f.remote.report.setTimeout = (fn,ms) => {fire = () => {time.now+=ms+1;fn()};return 2};
  const failed = assert.rejects(ctx.action({action:'resume',pageRef:f.pageRef}),/Playback changed/);
  await f.remote.receive(async()=>{
    await f.flush();
    f.engine.togglePlay('pause');
    f.engine.togglePlay('play');
    fire();
  });
  await failed;
  f.audio.onplaying();
  assert.equal(f.engine.getState().playing,true);
});

test('a disconnected launcher cannot release its old countdown after reconnection', async()=>{
  const f=await beforePrayer();
  const {ctx}=f.rig;
  const timer=await f.remote.change(15);f.deliver();
  const bridge = f.ui.window.TvBridge;
  let release;
  const replace = bridge.replaceSleepMinutes;
  bridge.replaceSleepMinutes = (...args) => new Promise((resolve,reject)=>{release=()=>replace(...args).then(resolve,reject)});
  const pending = f.engine.requestSleepEndOfSurah();
  f.sleep.resetPageReport();
  release();
  const accepted=await pending;
  assert.equal(accepted,false);
  assert.equal(f.sleep.status().endsAt,timer.endsAt);
});

test('restoring cached page playback cannot send an unscoped Stop before the first state refresh', async()=>{
  const f=await beforePrayer(), {ctx,time,due,ctrl}=f.rig;
  const html=read('server/customize.html'), store=new Map(), calls=[], nodes={};
  const tv={id:'test',base:'fixture'};
  const el=id=>nodes[id]||(nodes[id]={setAttribute:noop,addEventListener(name,cb){this[name]=cb;}});
  const ui=vm.createContext({
    Date:fixedDate(time),activeTv:()=>tv,tv,THEME_BG:{},$:el,setHTML:noop,esc:v=>v,refreshSoon:noop,
    lsGet:k=>store.get(k), lsSet:(k,v)=>store.set(k,v), lsDel:k=>store.delete(k),
    remoteAction:async body=>{calls.push(JSON.parse(JSON.stringify(body)));},
    current:await ctx.state(), restoringTv:tv
  });
  vm.runInContext(section(html,'  function freshRemote()', '  async function refreshRemote(')+
    section(html,'  function renderNowPlaying() {','  let volumeHudTimer')+
    section(html,'  let playBusy = false;', '  function setDisplay(step) {')+
    'let remote = freshRemote(); remote.np=npFrom(current.nowPlaying); remote.np.pageRef=current.pageRef;'+
    'saveStateSnap(tv); remote=freshRemote(); hydrateStateSnap(tv);renderNowPlaying();this.restored=remote;',ui);
  assert.ok(ui.restored.np.title && ui.restored.np.active && !ui.restored.loaded);
  assert.equal(ui.restored.np.pageRef,undefined);
  time.now=due;
  await ctrl.launcherPlay('fajr');
  assert.equal(ctx.cur.isAdhan,true);
  if(!el('btn-stop').disabled) el('btn-stop').click();
  for(const call of calls) await ctx.action(call);
  assert.equal(ctx.cur.isAdhan,true);
  assert.deepEqual(calls,[]);
  assert.equal(el('btn-play').disabled,true);
  vm.runInContext('remote.loaded=true;remote.np=npFrom(current.nowPlaying);remote.np.pageRef=current.pageRef;renderNowPlaying()',ui);
  assert.equal(el('btn-stop').disabled,false);
  assert.equal(el('btn-play').disabled,false);
});

test('the reciter on a resumed online surah survives the launcher and Remote mapping',async()=>{
  const f=await interruptSurah(false), remote=remoteSleepRig(f);
  await resumePage(f);
  await remote.publish();
  const {nowPlaying}=await f.rig.ctx.state();
  const npFrom=vm.runInNewContext(section(read('server/customize.html'),'  function npFrom(np)', '  async function refreshRemote(')+'\nnpFrom');
  assert.equal(f.engine.getState().subtitle,'fixture');
  assert.equal(npFrom(nowPlaying).sub,'fixture');
});

test('a live launcher resends the current page track promptly after SSE reconnect',async()=>{
  const f=await beforePrayer(), {ctx,time}=f.rig;
  const src=read('app/js/tv-bridge.js');
  const bridge=vm.createContext({ Date:fixedDate(time), _nativeAudio:true, _audioES:null, _audioReconnectTimer:null,
    getPlatformCapabilities:()=>({hasCompanion:true}), document:{documentElement:{dataset:{}}}, base:'mock:',
    adhanTerminal:()=>false, console:{warn:assert.fail}, EventSource:class { constructor(){bridge.es=this;} },
    reconcileAudioStatus:noop, adhanSubscribers:0 });
  vm.runInContext(section(src,'  let _audioTokenSeq =','  function reconcileAudioStatus(')+
    section(src,'  function connectAudioEvents()','  let adhanSubscribers =')+
    section(src,'  function onNativeAudioEvent(cb)','  function enqueueAudio('),bridge);
  const page=f.remote.report;
  let refresh;
  Object.assign(page,{b:bridge, setTimeout(fn,ms){refresh=()=>{time.now+=ms;fn()};return 1;}});
  vm.runInContext(section(app,'  let remoteSoonTimer =','  function handleReadingRemote(')+
    section(app, '        b.onNativeAudioEvent((ev) => {','      } catch (e) { console.warn(e); }'),page);
  assert.ok(bridge.es);
  time.now+=1000;
  f.sleep.resetPageReport();
  assert.equal((await ctx.state()).pageRef,null);
  bridge.es.onopen();
  if(refresh){refresh();await ctx.report(page.body);}
  const newRef=(await ctx.state()).pageRef;
  assert.ok(newRef && newRef!==f.pageRef);
  await assert.rejects(ctx.action({action:'stop',pageRef:f.pageRef}),/Playback changed/);
  assert.equal(f.engine.getState().playing,true);
});

test('a lost page player never supplies the title or transport of a replacement track', async () => {
  const f = await beforePrayer();
  const { ctx, time, due, ctrl } = f.rig;
  const prior = await ctx.state();
  assert.ok(prior.nowPlaying.title);
  f.sleep.resetPageReport();
  const disconnected = await ctx.state();
  assert.equal(disconnected.pageRef, null);
  assert.equal(disconnected.nowPlaying, null);
  assert.equal(disconnected.launcher.nowPlaying, null);
  const event = await f.remote.publish();
  assert.equal(event.pageRef, (await ctx.state()).pageRef);
  assert.ok(event.pageRef && event.pageRef !== prior.pageRef);
  time.now = due;
  await ctrl.launcherPlay('fajr');
  assert.equal(ctx.cur.isAdhan, true);
  const prayer = await ctx.state();
  assert.equal(prayer.pageRef, null);
  assert.equal(prayer.launcher.nowPlaying, null);
  assert.ok(!prayer.nowPlaying || prayer.nowPlaying.title !== prior.nowPlaying.title);
  await assert.rejects(ctx.action({ action: 'stop', pageRef: event.pageRef }), /Playback changed/);
  assert.equal(ctx.cur.isAdhan, true);
});

test('a hidden or expired page title cannot turn into a generic native Stop', async () => {
  const f = await beforePrayer();
  const { ctx, time } = f.rig;
  time.now += 90001;
  assert.equal((await ctx.state()).nowPlaying, null);
  await f.remote.publish();
  assert.ok((await ctx.state()).nowPlaying);
  f.remote.report.document.hidden = true;
  const event = await f.remote.publish();
  assert.equal(event.nowPlaying, null);
  assert.equal((await ctx.state()).nowPlaying, null);
  assert.equal(f.engine.getState().playing, true);
});
