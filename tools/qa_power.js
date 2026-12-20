'use strict';
// Offline only. Exercise the production controllers with a virtual clock, in-memory
// journals and fake Luna replies. No HTTP listener, real filesystem writes or devices.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8').replace(/\r\n/g, '\n');
const server = read('server/companion.js'), app = read('app/js/app.js'), bridge = read('app/js/tv-bridge.js');
const home = 'com.webos.app.home';
const minute = 60000;
const flush = () => new Promise(resolve => setImmediate(resolve));

function section(source, begin, end) {
  const start = source.indexOf(begin), stop = source.indexOf(end, start + begin.length);
  assert.ok(start >= 0 && stop > start, begin);
  return source.slice(start, stop);
}

function rig({ wake = true, mode = 'immediate', reason = 'onTimer', saved = {}, key = 'fajr' } = {}) {
  let now = Date.UTC(2026, 11, 20, 3, 8), id = 0;
  const timers = new Map();
  function schedule(fn, ms, repeat) {
    const timer = { id: ++id, at: now + ms, fn, repeat, unref() {} };
    timers.set(timer, timer);
    return timer;
  }
  async function advance(ms) {
    await flush();
    const end = now + ms;
    for (;;) {
      const t = [...timers.values()].filter(t => t.at <= end).sort((a,b) => a.at - b.at || a.id - b.id)[0];
      if (!t) break;
      now = t.at;
      if (t.repeat) t.at += t.repeat;
      else timers.delete(t);
      t.fn();
      await flush();
    }
    now = end;
    await flush();
  }
  const prayerTimeMs = now + 5 * minute, occurrenceId = key + ':' + prayerTimeMs;
  const files = new Map([
    ['power-config.json', JSON.stringify({ prayerWake: wake, wakeBeforeMin: 5, afterAdhanOff: mode, ...saved })],
    ['prayers-schedule.json', JSON.stringify([{ key, name: key, timeMs: prayerTimeMs },
      { key: 'dhuhr', name: 'dhuhr', timeMs: now + 400 * minute }])],
    ['auto-wake.json', JSON.stringify(wake ? { occurrenceId, prayerKey: key, prayerTimeMs, armedAt: now - minute,
      wakeAt: now, armed: true, nightDim: true, afterAdhanOff: mode } : null)]
  ]);
  const audio = {}, logs = [], calls = [], off = [], screens = [];
  const tv = { fg: home, power: 'Active', backlight: 100, reason };
  const get = file => {
    if (!files.has(file)) throw Object.assign(Error('missing'), { code: 'ENOENT' });
    return files.get(file);
  };
  const listeners = {}, listen = (type, fn) => { (listeners[type] ||= []).push(fn); };
  const context = vm.createContext({
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } },
    setTimeout: (fn, ms) => schedule(fn, ms), setInterval: (fn, ms) => schedule(fn, ms, ms),
    clearTimeout: t => timers.delete(t), clearInterval: t => timers.delete(t),
    delay: ms => new Promise(resolve => schedule(resolve, ms)),
    path: path.posix, process: { pid: 123 }, storageDir: '', cacheDir: '', hasLuna: true,
    fs: { existsSync: name => files.has(name), readFileSync: get, mkdirSync() {} },
    fsp: { stat: async file => get(file), readFile: async file => get(file),
      writeFile: async (file, value) => files.set(file, value), unlink: async file => files.delete(file),
      rename: async (from, to) => { files.set(to, get(from)); files.delete(from); } },
    persist: async (file, value) => files.set(file, value),
    readStored: (file, fallback) => files.has(file) ? JSON.parse(get(file)) : fallback,
    console: { log: s => logs.push(s), warn: s => logs.push(s) },
    cachedBacklight: null, cachedBacklightAt: 0, FG_URI: 'fg',
    FgApp: { get: async () => ({ appId: tv.fg }) },
    lunaCall: async (uri, payload) => {
      const op = uri.split('/').pop();
      calls.push(op);
      if (tv.hook) tv.hook(op, payload);
      if (op === 'getPowerOnReason') return { reason: tv.reason };
      if (op === 'getPowerState') return { state: tv.power };
      if (op === 'getSystemSettings') return { settings: { backlight: tv.backlight } };
      if (op === 'setSystemSettings' && payload.category === 'picture') tv.backlight = Number(payload.settings.backlight);
      if (op === 'fg') return tv.failProbe ? null : { appId: tv.fg };
      if (op === 'powerOff') { off.push(payload.reason); return { returnValue: !tv.rejectOff }; }
      return { returnValue: true };
    },
    screen: async on => screens.push(on),
    ScreenSaverVeto: { enable() {}, disable() {} }, SleepCtrl: { set() {} },
    RemoteCtrl: { settings: () => ({ iqama: { fajr: 20 } }) },
    TvMedia: { status: () => ({ state: audio }), emitEvent() {}, handleStop() {} },
    AdhanCtrl: { restoreVolume: async () => {} }, restoreVolume: async () => {},
    session: { occurrenceId, prayerKey: key }, lastEnded: null,
    authorizeAction() {}, stripSecrets: v => v, objectBody: v => v, BLOCKED_AUDIO_RE: /never-match/,
    capabilities: () => ({ isRootedLg: true }), hasBridge: () => true, window: { addEventListener: listen }, base: '',
    stage: { addEventListener: listen, classList: { toggle() {} } }, document: { hidden: false, addEventListener: listen },
    paused: false, HAS_TAURI: false, tickTimer: null, lastTickMinute: null, lastClockMin: null, AE: null, ME: null,
    RM: {}, DF: {}, activeRoom: 'home', wakeNightDim() {}, stopCardTimer() {}, startCardTimer() {}, scheduleTick() {},
    invalidatePrayerCache() {}, siblingSettings() {}, hideBlackFallback() {}, openNightDimLocal() {}, familyOpen: () => true,
    listeners,
    getPlatformCapabilities: () => ({ isRootedLg: true }), hasNativeAudio: () => false,
    ND: { open: true }, DM: { step: 1 }, closeNightDimLocal() {}, closeDhikrFocus() {}, closeAllModals() {},
    exitCursor() {}, clearMushafZen() {}, showRoom() {}, readBody: async req => req
  });
  const activity = section(server, "route === '/api/power/activity') {", 'result = { ok: true };').split('\n').slice(1).join('\n');
  const controllers = section(server, 'const DisplayCtrl =', '// Companion-side Sleep Timer')
    .replace('return { setStep, cycleAppsKey,', 'return { acceptPowerState, setStep, cycleAppsKey,');
  const hooks = [
    controllers,
    section(server, '  function completed() {', '  function noteVolume('),
    section(server, '  async function action(body, req)', '  async function update(body)'),
    section(app, '  let pointerEnabled =', '  function applyRemoteSettingsPatch'),
    section(app, '  function bindLifecycle()', '  const supportedLang ='),
    section(app, '  function closeNightDim()', '  function goScreenOff()'),
    section(bridge, '  let _lastActivityReportMs', '  let _audioTokenSeq'),
    section(bridge, '  function stopBeforeLeave()', '  window.TvBridge ='),
    'async function request(req) { ' + activity + ' }',
    'window.FamilySync = { onKey() {} };',
    'window.TvBridge = { reportActivity, onHome(fn) { listeners.home = fn; }, onNativeAudioEvent(fn) { listeners.sse = fn; } };',
    'bindLifecycle(); bindPointer();',
    'function companionFetch(url, opts) { return request(JSON.parse(opts.body)); }',
    'function bridge(name, step) { return DisplayCtrl.setStep(step); }',
    '({ p: PowerSaverCtrl, d: DisplayCtrl, request, action, completed, goHomeFromSystem, onKey, stopBeforeLeave })'
  ];
  const api = vm.runInContext(hooks.join('\n'), context);
  const power = state => { tv.power = state; api.d.acceptPowerState({ state }); };
  const active = () => api.p.getConfig().autoWakeSession;
  api.p.start();
  return { ...api, advance, active, tv, calls, logs, off, screens, audio, power, occurrenceId, listeners,
    stored: () => JSON.parse(get('power-config.json')), document: context.document };
}

async function boot(options) {
  const r = rig(options);
  await r.advance(4000);
  assert.ok(r.active());
  assert.equal(r.d.getStatus().step, 1);
  return r;
}

test('warm Home relaunch while dimming and cold Home after boot both preserve timer ownership', async () => {
  for (const key of ['isha', 'fajr']) {
    const r = rig({ key });
    r.tv.hook = (op, payload) => {
      if (key === 'isha' && op === 'setSystemSettings' && payload.category === 'picture' && payload.settings.backlight === '0') r.listeners.home();
    };
    if (key === 'isha') {
      r.power('Active Standby');
      r.power('Active');
    }
    await r.advance(4000);
    r.listeners.home();
    r.onKey({ isTrusted: false, keyCode: 13 });
    r.onKey({ isTrusted: true, keyCode: 0, key: 'Unidentified' });
    for (const hidden of [true, false]) {
      r.document.hidden = hidden;
      r.listeners.visibilitychange[0]();
      r.listeners.mousemove[0]({ isTrusted: true, clientX: hidden ? 0 : 500, clientY: 100 });
      r.listeners.sse({ type: 'display-mode', step: 1, surface: 'home' });
      r.listeners.sse({ type: 'auto-wake', session: r.active() });
    }
    for (const source of ['mousemove', 'pointermove', 'heartbeat', 'focus', 'visibilitychange', 'sse', 'private-data']) {
      await r.request({ source });
    }
    assert.ok(r.active(), r.logs.join('\n'));
    assert.equal(r.calls.includes('launch'), false);
    assert.equal(r.tv.backlight, 0);
    await r.advance(5 * minute);
    Object.assign(r.audio, { isAdhan: true, playing: true });
    r.p.onAdhanEnded('other');
    await r.advance(minute);
    assert.equal(r.off.length, 0);
    r.audio.playing = false;
    r.completed();
    await r.advance(19999);
    assert.equal(r.off.length, 0);
    await r.advance(251);
    assert.deepEqual(r.off, ['remoteKey']);
    assert.equal(r.tv.backlight, 100);
    assert.equal(r.p.getConfig().nextWake.key, 'dhuhr');
    assert.ok(!r.logs.join(' ').includes('private-data'));
  }
});

for (const [source, input] of [
  ['remote-key', r => r.p.markActivity('remote-key')],
  ['launcher-key', r => r.onKey({ isTrusted: true, keyCode: 13 })],
  ['launcher-click', r => r.listeners.click[0]({ isTrusted: true })],
  ['launcher-launch', r => r.stopBeforeLeave()],
  ['foreground-app', r => r.p.foregroundChanged(home, 'external')],
  ['studio-command', r => r.action({ action: 'stop' })],
  ['power-config', r => r.p.updateConfig({ nightBacklight: 5 })]
]) test(source + ' cancels, restores and prevents later shutdown', async () => {
  const r = await boot();
  await input(r);
  await flush();
  assert.equal(r.active(), null);
  assert.equal(r.tv.backlight, 100);
  assert.equal(r.d.getStatus().step, 0);
  assert.ok(r.logs.some(line => line.includes('cancelled by activity (source=' + source + ')')));
  r.completed();
  await r.advance(65 * minute);
  assert.deepEqual(r.off, []);
});

test('veto during a queued dim, safety check, or localKey retry leaves brightness restored', async () => {
  for (const stage of ['dim', 'probe', 'retry']) {
    const r = rig();
    r.tv.hook = (op, payload) => {
      if ((stage === 'dim' && op === 'setSystemSettings' && payload.category === 'picture') ||
          (stage === 'probe' && op === 'getPowerState')) r.p.markActivity('remote-key');
    };
    await r.advance(4000);
    r.tv.rejectOff = true;
    r.completed();
    await r.advance(20300);
    if (stage === 'retry') r.p.markActivity('remote-key');
    await r.advance(1000);
    assert.deepEqual(r.off, stage === 'retry' ? ['remoteKey'] : []);
    assert.equal(r.tv.backlight, 100);
  }
});

test('fallback, timed and iqama deadlines, including a delayed Adhan completion', async () => {
  for (const [mode, mins] of [['immediate', 6], ['5m', 5], ['iqama', 22]]) {
    const r = await boot({ mode });
    if (mode !== 'immediate') r.completed();
    await r.advance((5 + mins) * minute - 4001);
    assert.deepEqual(r.off, []);
    await r.advance(251);
    assert.deepEqual(r.off, ['remoteKey']);
  }
  const r = await boot();
  Object.assign(r.audio, { playing: true, isAdhan: true });
  await r.advance(11 * minute);
  assert.deepEqual(r.off, []);
  r.audio.playing = false;
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey']);
});

test('non-timer power reasons, external foreground and failed probes never authorize standby', async () => {
  for (const reason of ['remoteKey', 'HDMI_CEC', '']) {
    const r = rig({ reason });
    await r.advance(12 * minute);
    assert.equal(r.active(), null);
    assert.deepEqual(r.off, []);
  }
  for (const override of [{ fg: 'external' }, { failProbe: true }]) {
    const r = await boot();
    Object.assign(r.tv, override);
    r.completed();
    await r.advance(minute);
    assert.deepEqual(r.off, []);
    assert.equal(r.tv.backlight, 100);
  }
});

test('explicit 15-minute off request persists as standby, with real input resetting the deadline', async () => {
  const r = rig({ wake: false });
  await r.p.updateConfig({ idleAction: 'off', idleMinutes: 15 });
  assert.equal(r.p.getConfig().idleAction, 'standby');
  const restart = rig({ wake: false, saved: r.stored() });
  await restart.advance(15 * minute + 250);
  assert.deepEqual(restart.off, ['remoteKey']);
  await r.advance(14 * minute);
  await r.request({ source: 'launcher-key' });
  await r.advance(14 * minute);
  await r.request({ source: 'heartbeat' });
  r.goHomeFromSystem();
  await r.advance(minute - 1);
  assert.deepEqual(r.off, []);
  await r.advance(251);
  assert.deepEqual(r.off, ['remoteKey']);
});

test('disabled legacy idle settings, sleeping TV, audio, app use and transient probe failures', async () => {
  const r = rig({ wake: false, saved: { idleAction: 'off', idleMinutes: 15 } });
  await r.advance(65 * minute);
  assert.deepEqual(r.off, []);
  await r.p.updateConfig({ idleAction: 'standby' });
  r.power('Active Standby');
  await r.advance(65 * minute);
  assert.deepEqual(r.off, []);
  r.power('Active');
  await r.advance(14 * minute);
  r.audio.loading = true;
  await r.advance(minute);
  r.audio.loading = false;
  r.audio.playing = true;
  await r.advance(minute);
  r.audio.playing = false;
  r.tv.fg = 'external';
  await r.advance(minute);
  r.tv.fg = home;
  r.tv.failProbe = true;
  await r.advance(minute);
  assert.deepEqual(r.off, []);
  r.tv.failProbe = false;
  await r.advance(30250);
  assert.deepEqual(r.off, ['remoteKey']);
});

test('late cold-boot reason is retried, with manual input vetoing verification', async () => {
  for (const input of [true, false]) {
    const r = rig({ reason: '' });
    await r.advance(4000);
    assert.equal(r.active(), null);
    r.tv.reason = 'onTimer';
    if (input) r.p.markActivity('remote-key');
    await r.advance(2500);
    assert.equal(Boolean(r.active()), !input);
    assert.equal(r.tv.backlight, input ? 100 : 0);
  }
});

test('Studio selects standby or disables idle explicitly without a reboot changing the choice', async () => {
  const html = read('server/customize.html');
  const choose = section(html, "    const idleMode = t.closest('[data-idle-action]');", "    const bl = t.closest('[data-bl]')");
  const r = rig({ wake: false });
  const select = vm.runInNewContext('(t => {' + choose + '})', {
    remote: { power: r.p.getConfig() }, setPower: patch => r.p.updateConfig(patch)
  });
  for (const idleAction of ['standby', 'screen_off', 'off']) {
    await select({ closest: selector => selector === '[data-idle-action]' && { dataset: { idleAction } } });
    const restart = rig({ wake: false, saved: r.stored() });
    await restart.advance(15 * minute + 1000);
    assert.equal(restart.off.length, idleAction === 'standby' ? 1 : 0);
    assert.equal(restart.screens.length, idleAction === 'screen_off' ? 1 : 0);
  }
});

test('screen-only idle checks for new input after the display queue delay', async () => {
  const r = rig({ wake: false, saved: { idleAction: 'screen_off', idleMinutes: 1 } });
  await r.advance(minute + 100);
  r.p.markActivity('remote-key');
  await r.advance(500);
  assert.deepEqual(r.screens, []);
  await r.advance(2 * minute);
  assert.deepEqual(r.screens, [false]);
  assert.deepEqual(r.off, []);
});
