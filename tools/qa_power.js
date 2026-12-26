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

function rig({ wake = true, mode = 'immediate', reason = 'onTimer', saved = {}, key = 'fajr', extra = {} } = {}) {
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
      wakeAt: now, armed: true, nightDim: true, afterAdhanOff: mode } : null)],
    ...Object.entries(extra)
  ]);
  const audio = {}, logs = [], calls = [], off = [], screens = [];
  const tv = { uptime: 60, fg: home, power: 'Active', backlight: 100, reason, silent: new Set(),
    timer: { onTimerEnable: 'off', onTimerHour: '0', onTimerMinute: '0' } };
  const get = file => {
    if (!files.has(file)) throw Object.assign(Error('missing'), { code: 'ENOENT' });
    return files.get(file);
  };
  const page = { family: true, posts: [], reloads: 0, rev: 'a'.repeat(20), audio: {} };
  const storage = new Map();
  const listeners = {}, listen = (type, fn) => { (listeners[type] ||= []).push(fn); };
  const context = vm.createContext({
    Date: class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } },
    setTimeout: (fn, ms) => schedule(fn, ms), setInterval: (fn, ms) => schedule(fn, ms, ms),
    clearTimeout: t => timers.delete(t), clearInterval: t => timers.delete(t),
    delay: ms => new Promise(resolve => schedule(resolve, ms)),
    path: path.posix, os: { uptime: () => tv.uptime }, process: { pid: 123 }, storageDir: '', cacheDir: '', hasLuna: true,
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
      if (op === 'getSystemSettings' && payload.category === 'time') return tv.timerUnreadable ? null : { returnValue: true, settings: { ...tv.timer } };
      if (op === 'getSystemSettings') return { settings: { backlight: tv.backlight } };
      if (op === 'setSystemSettings' && payload.category === 'picture') tv.backlight = Number(payload.settings.backlight);
      if (op === 'setSystemSettings' && payload.category === 'time') {
        if (tv.failTimerWrite && tv.failTimerWrite(payload.settings)) return { returnValue: false };
        Object.assign(tv.timer, payload.settings);
      }
      if (op === 'fg') return tv.failProbe ? null : { appId: tv.fg };
      // Real LG behaviour (22 Dec): powerOn without a reason is an invalid call.
      if (op === 'powerOn' && !(payload && payload.reason)) return { returnValue: false, errorText: "'reason' is needed, invalid param" };
      if (op === 'powerOff') { off.push(payload.reason); return { returnValue: !tv.rejectOff }; }
      return { returnValue: true };
    },
    screen: async on => screens.push(on),
    ScreenSaverVeto: { enable() {}, disable() {} }, SleepCtrl: { set() {}, resetPageReport() {} },
    RemoteCtrl: { settings: () => ({ iqama: { fajr: 20 } }) },
    TvMedia: { status: () => ({ state: audio }), emitEvent() {}, handleStop() {} },
    AdhanCtrl: { restoreVolume: async () => {}, announces: key => !tv.silent.has(key) }, restoreVolume: async () => {},
    session: { occurrenceId, prayerKey: key }, lastEnded: null,
    authorizeAction() {}, stripSecrets: v => v, objectBody: v => v, BLOCKED_AUDIO_RE: /never-match/,
    capabilities: () => ({ isRootedLg: true }), hasBridge: () => true, window: { addEventListener: listen }, base: '',
    stage: { addEventListener: listen, classList: { toggle() {} } },
    document: { hidden: false, addEventListener: listen, documentElement: { dataset: { launcherRev: page.rev } },
      body: { classList: { contains: () => false } } },
    $: () => ({ classList: { contains: () => false } }), DIRS: {},
    sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) },
    location: { reload() { page.reloads++; } }, audioState: () => page.audio, topModal: () => page.modal,
    CustomCtrl: { isLoopbackReq: req => !req.external }, page, MJ: {},
    EventSource: class { constructor(url) { page.stream = this; this.url = url; } },
    paused: false, HAS_TAURI: false, IS_TV: true, tickTimer: null, lastTickMinute: null, lastClockMin: null, AE: null, ME: null,
    RM: {}, DF: {}, activeRoom: 'home', wakeNightDim() {}, stopCardTimer() {}, startCardTimer() {}, scheduleTick() {},
    invalidateFocusCache() {}, invalidatePrayerCache() {}, siblingSettings() {}, hideBlackFallback() {}, familyOpen: () => page.family,
    listeners,
    getPlatformCapabilities: () => ({ isRootedLg: true }), hasNativeAudio: () => false,
    ND: { open: false }, DM: { step: 0 }, closeDhikrFocus() {}, closeAllModals() {},
    exitCursor() {}, clearMushafZen() {}, showRoom() {}, readBody: async req => req
  });
  const activity = section(server, "route === '/api/power/activity') {", 'result = { ok: true };').split('\n').slice(1).join('\n');
  const display = section(server, "route === '/api/display/mode') {", "\n    }").split('\n').slice(1).join('\n');
  const controllers = section(server, 'const DisplayCtrl =', '// Companion-side Sleep Timer')
    .replace('return { setStep, cycleAppsKey,', 'return { acceptPowerState, setStep, cycleAppsKey,');
  const hooks = [
    controllers,
    section(server, '  function completed() {', '  function noteVolume('),
    section(server, '  async function action(body, req)', '  async function update(body)'),
    section(app, '  let pointerEnabled =', '  function applyRemoteSettingsPatch'),
    section(app, '  function reloadLauncher(', '  const supportedLang ='),
    section(app, '  function closeNightDim(user)', '  function goScreenOff()'),
    section(bridge, '  function setDisplayMode(', '  function getDisplayStatus('),
    'function openNightDimLocal() { ND.open = true; } function closeNightDimLocal() { ND.open = false; }',
    'async function postDisplay(req) { let result; ' + display + ' return result; }',
    'function api(url, method, body) { page.posts.push(body); return postDisplay(body); }',
    section(bridge, '  let _lastActivityReportMs', '  let _audioTokenSeq'),
    section(bridge, '  function stopBeforeLeave()', '  window.TvBridge ='),
    'async function request(req) { ' + activity + ' }',
    'window.FamilySync = { onKey() {} };',
    'window.TvBridge = { reportActivity, onHome(fn) { listeners.home = fn; }, onNativeAudioEvent(fn) { listeners.sse = fn; } };',
    'bindLifecycle(); bindPointer();',
    'function companionFetch(url, opts) { return request(JSON.parse(opts.body)); }',
    'function bridge(name, step, user) { return setDisplayMode(step, user); }',
    '({ p: PowerSaverCtrl, d: DisplayCtrl, request, action, completed, goHomeFromSystem, onKey, stopBeforeLeave,',
    '   postDisplay, ND, DM })'
  ];
  const api = vm.runInContext(hooks.join('\n'), context);
  const power = state => { tv.power = state; api.d.acceptPowerState({ state }); };
  const active = () => api.p.getConfig().autoWakeSession;
  api.p.start();
  return { ...api, advance, active, tv, calls, logs, off, screens, audio, power, occurrenceId, listeners,
    page, context, files,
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
      r.listeners.mousemove[0]({ isTrusted: true, target: { closest: () => null }, clientX: hidden ? 0 : 500, clientY: 100 });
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

test('Dhuhr ignores stale local resets before verification, during journaling and after dimming', async () => {
  const r = rig({ key: 'dhuhr' });
  await r.postDisplay({ step: 0 });
  let duringDim;
  r.tv.hook = op => {
    if (op === 'getSystemSettings' && r.active() && !duringDim) {
      assert.equal(r.d.getStatus().step, 0);
      duringDim = r.postDisplay({ step: 0 });
    }
  };
  await r.advance(4000);
  assert.ok(duringDim);
  await duringDim;
  for (const user of [undefined, false, 'true']) await r.postDisplay({ step: 0, user });
  assert.ok(r.active(), r.logs.join('\n'));
  assert.equal(r.tv.backlight, 0);
  assert.equal(r.d.getStatus().step, 1);
  assert.ok(r.logs.some(line => line.includes('ignored implicit Home reset during auto-wake (step=0)')));
  assert.deepEqual(r.screens, []);
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey']);
  assert.equal(r.tv.backlight, 100);
});

test('auto-wake SSE then Home relaunch preserves local dim without posting display changes', async () => {
  const r = await boot();
  r.listeners.sse({ type: 'auto-wake', session: r.active() });
  r.listeners.home();
  assert.equal(r.ND.open, true);
  assert.equal(r.DM.step, 1);
  r.listeners.sse({ type: 'display-mode', step: 0, surface: 'home' });
  r.listeners.home();
  assert.equal(r.ND.open, false);
  assert.equal(r.DM.step, 0);
  assert.deepEqual(r.page.posts, []);
});

test('explicit display exits and Studio restore dim or Screen Off and veto shutdown', async () => {
  for (const input of ['launcher', 'studio', 'external', 'screen']) {
    const r = await boot();
    if (input === 'launcher') {
      r.listeners.sse({ type: 'auto-wake', session: r.active() });
      r.page.family = false;
      r.onKey({ keyCode: 403, isTrusted: true, preventDefault() {} });
      assert.equal(r.page.posts[0].user, true);
    } else if (input === 'studio') await r.action({ action: 'display', step: 0 });
    else if (input === 'external') await r.postDisplay({ step: 0, external: true });
    else {
      r.power('Screen Off');
      await r.postDisplay({ step: 0, user: true });
      assert.deepEqual(r.screens, [true]);
    }
    await flush();
    assert.equal(r.active(), null);
    assert.equal(r.tv.backlight, 100);
    assert.equal(r.d.getStatus().step, 0);
    r.completed();
    await r.advance(10 * minute);
    assert.deepEqual(r.off, []);
  }
});

test('explicit reset while timer dim is pending still cancels and legacy manual exits still work', async () => {
  const r = rig();
  r.tv.hook = op => {
    if (op === 'getSystemSettings' && r.active()) r.postDisplay({ step: 0, user: true });
  };
  await r.advance(4000);
  assert.equal(r.active(), null);
  assert.equal(r.tv.backlight, 100);
  assert.ok(r.logs.some(line => line.includes('cancelled by activity (source=display-mode)')));
  await r.postDisplay({ step: 1 });
  assert.equal(r.tv.backlight, 0);
  await r.postDisplay({ step: 0 });
  assert.equal(r.tv.backlight, 100);
});

// Wire the real SSE handshake, heartbeat and bridge dispatch together without a socket.
function connectLauncher(r) {
  const { page, context } = r;
  page.family = false;
  context.cur = r.audio;
  context.RemoteCtrl.pendingEvent = () => null;
  const handle = vm.runInContext([
    section(server, '  const MAX_SSE_CLIENTS =', '  async function sendCommand('),
    section(server, '  async function checkLauncher(', '  function logAudio('),
    section(server, '  function eventLine(', '  function emitAudio('),
    section(server, '  function handleEvents(req, res, role,', '  function shutdown()'),
    'function currentStateEvent() { return null; }',
    'let _audioES, _audioReconnectTimer;',
    'function adhanTerminal() { return false; }',
    section(bridge, '  let _audioTokenSeq', '  function enqueueAudio('),
    'hasNativeAudio = () => true; onNativeAudioEvent(listeners.sse); handleEvents'
  ].join('\n'), context);
  const query = new URL(page.stream.url, 'http://localhost').searchParams;
  assert.equal(query.get('launcherRev'), page.rev);
  const events = [];
  handle({}, {
    on() {}, writeHead() {}, write(line) {
      if (line.startsWith('data: ')) {
        const data = line.slice(6);
        events.push(JSON.parse(data));
        page.stream.onmessage({ data });
      }
      return true;
    }
  }, query.get('client'), query.get('launcherRev'));
  return events;
}

const marker = '/var/lib/tvweb/home-launcher/apps/own/launcher-rev.txt';
test('launcher retries after upload, skips matching builds and reloads at most once per revision', async () => {
  const r = rig({ wake: false });
  await r.advance(7000);
  r.files.set(marker, r.page.rev);
  const events = connectLauncher(r);
  await r.advance(25000);
  assert.equal(events.some(e => e.type === 'reload-launcher'), false);
  r.files.set(marker, 'b'.repeat(20));
  r.page.audio.playing = true;
  await r.advance(25000);
  assert.equal(r.page.reloads, 0);
  assert.equal(events.at(-1).type, 'reload-launcher');
  r.page.audio.playing = false;
  r.page.modal = true;
  await r.advance(25000);
  r.page.modal = false;
  r.document.hidden = true;
  await r.advance(25000);
  assert.equal(r.page.reloads, 0);
  r.document.hidden = false;
  await r.advance(75000);
  assert.equal(r.page.reloads, 1);
  r.files.set(marker, 'c'.repeat(20));
  await r.advance(25000);
  assert.equal(r.page.reloads, 2);
  for (const launcherRev of [r.page.rev, 'b'.repeat(20), 'invalid']) {
    r.listeners.sse({ type: 'reload-launcher', launcherRev });
  }
  assert.equal(r.page.reloads, 2);
});

test('OTA revision already installed when Home reconnects triggers one safe reload', async () => {
  const r = rig({ wake: false });
  await r.advance(7000);
  r.files.set(marker, 'd'.repeat(20));
  connectLauncher(r);
  await flush();
  assert.equal(r.page.reloads, 1);
  await r.advance(25000);
  assert.equal(r.page.reloads, 1);
});

test('launcher refresh fails closed during standby, other apps, audio, timer wake or lost storage', async () => {
  const r = rig({ wake: false });
  await r.advance(7000);
  r.files.set(marker, 'c'.repeat(20));
  r.tv.power = 'Active Standby';
  const events = connectLauncher(r);
  await flush();
  r.tv.power = 'Active';
  r.tv.fg = 'external';
  await r.advance(25000);
  r.tv.fg = home;
  r.tv.failProbe = true;
  await r.advance(25000);
  r.tv.failProbe = false;
  r.audio.playing = true;
  await r.advance(25000);
  assert.equal(events.some(e => e.type === 'reload-launcher'), false);
  assert.equal(r.calls.includes('launch'), false);
  assert.deepEqual(r.screens, []);
  r.audio.playing = false;
  r.context.sessionStorage.setItem = () => { throw Error('unavailable'); };
  await r.advance(25000);
  assert.equal(events.at(-1).type, 'reload-launcher');
  assert.equal(r.page.reloads, 0);
  const wake = await boot();
  wake.files.set(marker, 'c'.repeat(20));
  const waking = connectLauncher(wake);
  await wake.advance(25000);
  assert.equal(waking.some(e => e.type === 'reload-launcher'), false);
});

for (const [source, input] of [
  ['remote-key', r => r.p.markActivity('remote-key')],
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
  assert.ok(r.logs.some(line => line.includes('cancelled by activity (source=' + source + ')')), r.logs.join('\n'));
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
    await r.advance(3 * minute);                   // a failed probe is retried 3 times, 30 s apart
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

const journal = '/var/lib/islamic-tv/display-journal.json', good = '/var/lib/islamic-tv/display-good-backlight.json';

test('prayer auto-wake arms only for prayers whose Adhan will play or show, and re-arms on change', async () => {
  const r = rig({ reason: 'remoteKey' });
  const timer = [];
  r.tv.hook = (op, payload) => { if (op === 'setSystemSettings' && payload.category === 'time') timer.push(JSON.parse(JSON.stringify(payload.settings))); };
  r.tv.silent.add('dhuhr');
  await r.advance(4000);
  assert.equal(r.active(), null);
  assert.equal(r.p.getConfig().nextWake, null);
  assert.deepEqual(timer, [{ onTimerEnable: 'off' }]);
  assert.equal(r.files.get('auto-wake.json'), 'null');
  r.tv.silent.clear();
  await r.p.adhanChanged();
  assert.equal(r.p.getConfig().nextWake.key, 'dhuhr');
  assert.deepEqual(timer.at(-1), { onTimerEnable: 'on' });
  r.tv.silent.add('dhuhr');
  await r.p.adhanChanged();
  assert.equal(r.p.getConfig().nextWake, null);
  assert.deepEqual(timer.at(-1), { onTimerEnable: 'off' });
  await r.advance(5 * minute);
  assert.deepEqual(timer.at(-1), { onTimerEnable: 'off' });
});

test('a zero backlight read right after an On-Timer wake is retried, never journaled', async () => {
  const r = rig();
  r.tv.backlight = 0;
  let reads = 0;
  r.tv.hook = op => { if (op === 'getSystemSettings' && ++reads === 2) r.tv.backlight = 100; };
  await r.advance(4000);
  await r.advance(2000);
  assert.ok(r.active(), r.logs.join('\n'));
  assert.equal(JSON.parse(r.files.get(journal)).value, 100);
  assert.ok(r.logs.some(line => line.includes('backlight read 0 looks wrong; retrying')));
  assert.equal(JSON.parse(r.files.get(good)).value, 100);
  r.p.markActivity('remote-key');
  await r.advance(1000);
  assert.equal(r.tv.backlight, 100);
});

test('a backlight that stays at the night level journals the last good daytime value', async () => {
  for (const [stored, expected] of [[{ value: 70, user: false }, 70], [null, 80]]) {
    const r = rig({ extra: stored ? { [good]: JSON.stringify(stored) } : {} });
    r.tv.backlight = 0;
    await r.advance(10000);
    assert.ok(r.active());
    assert.equal(JSON.parse(r.files.get(journal)).value, expected);
    assert.ok(r.logs.some(line => line.includes('refusing to journal backlight=0 as original; using ' + expected)));
    r.p.markActivity('remote-key');
    await r.advance(1000);
    assert.equal(r.tv.backlight, expected);
  }
});

test('an old journal holding 0 restores the last good backlight, not a black screen', async () => {
  const r = rig({ wake: false, extra: { [journal]: JSON.stringify({ value: 0 }), [good]: JSON.stringify({ value: 65 }) } });
  r.tv.backlight = 0;
  await r.postDisplay({ step: 0, user: true });
  assert.equal(r.tv.backlight, 65);
  assert.equal(r.files.has(journal), false);
  assert.ok(r.logs.some(line => line.includes('journal held backlight=0; restoring 65 instead')));
});

test('a low backlight the user chose in Studio is kept through night dim', async () => {
  const r = rig({ wake: false });
  await r.action({ action: 'backlight', value: 5 });
  assert.equal(r.tv.backlight, 5);
  await r.postDisplay({ step: 1 });
  assert.equal(JSON.parse(r.files.get(journal)).value, 5);
  await r.postDisplay({ step: 0 });
  assert.equal(r.tv.backlight, 5);
});

// The settings mirror, remote patches and fleet sync, with an in-memory state dir.
function settingsRig(mirror, pendingFile) {
  const files = new Map([['app-settings.json', JSON.stringify(mirror)]]);
  if (pendingFile) files.set('remote-pending.json', JSON.stringify(pendingFile));
  const logs = [], events = [], rearms = [];
  const missing = () => Object.assign(Error('missing'), { code: 'ENOENT' });
  const context = vm.createContext({
    Date, Buffer, JSON, console: { log: s => logs.push(s), warn: s => logs.push(s) },
    path: path.posix, storageDir: '', crypto: require('node:crypto'),
    fs: { readFileSync: name => { if (!files.has(name)) throw missing(); return files.get(name); } },
    readStored: (name, fallback) => files.has(name) ? JSON.parse(files.get(name)) : fallback,
    persist: async (name, value) => { files.set(name, value); },
    stripSecrets: v => JSON.parse(JSON.stringify(v)), objectBody: v => v || {},
    fail: (status, message) => { throw Object.assign(new Error(message), { status }); },
    validParentPin: () => false, encodePin: () => '', pinMatches: async () => false,
    requireParent: async () => {}, parentError() {}, BLOCKED_AUDIO_RE: /never-match/, qiblaFor: () => null,
    ScholarProgress: { mergeProgress: async () => {}, preferences: async () => ({}) },
    CustomCtrl: { localLanIp: () => '192.0.2.10', get: () => ({}), save: async () => {} },
    SleepCtrl: { notePageReport() {}, pageRef: () => null, remoteStatus: () => ({ mode: 'off' }) },
    getNetIdentity: () => ({ ip: '', mac: '' }),
    PowerSaverCtrl: { refreshPrayers() {}, adhanChanged() { rearms.push(Date.now()); }, schedule: () => [],
      markActivity() {}, getConfig: () => ({}) },
    AdhanCtrl: { scheduleInstant() {} }, TvMedia: { emitEvent: e => events.push(e), launcherCount: () => 1 }
  });
  const api = vm.runInContext([
    section(server, '// What the user chose:', 'const RemoteCtrl = (() => {'),
    section(server, 'const SettingsMirrorCtrl = (() => {', 'function isValidThumb('),
    section(server, 'const RemoteCtrl = (() => {', 'const mobileAssetCache'),
    '({ M: SettingsMirrorCtrl, R: RemoteCtrl })'
  ].join('\n'), context);
  const stored = () => JSON.parse(files.get('app-settings.json'));
  return { ...api, files, logs, events, rearms, stored };
}
const modes = mode => ({ fajr: mode, dhuhr: mode, asr: mode, maghrib: mode, isha: mode });
const legacyOn = { wizardDone: true, theme: 'madinah-emerald', adhan: { enabled: true, muezzin: 'makkah', perPrayer: modes('audio') } };
// A save from a launcher page of this release (it marks that it stamps Adhan changes).
const tvSave = (t, body) => t.M.save(Object.assign({ adhanStampAware: true }, body));

test('a stale or defaults launcher save cannot switch the Adhan off; a stamped user change can', async () => {
  const t = settingsRig(legacyOn);
  // What the launcher sends after falling back to DEFAULT_ADHAN, or from a page loaded before the change.
  const res = await tvSave(t, { wizardDone: true, theme: 'royal-navy', adhan: { enabled: false, updatedAt: 0, perPrayer: modes('audio') } });
  assert.equal(res.adhanKept, true);
  assert.equal(t.stored().adhan.enabled, true);
  assert.equal(t.stored().theme, 'royal-navy');
  assert.equal('adhanStampAware' in t.stored(), false);
  assert.deepEqual(t.events.map(e => [e.type, e.silent, e.patch.adhan.enabled]), [['settings-updated', true, true]]);
  // The correction carries the normalised record, so an old-format mirror sends every prayer's mode.
  assert.equal(t.events[0].patch.adhan.perPrayer.isha, 'audio');
  assert.ok(t.logs.some(line => line.includes('kept adhan on:audio,audio,audio,audio,audio; ignored stale off:')));
  assert.deepEqual(t.rearms, []);
  // The user turns it off on the TV: the front-end stamps the change.
  const at = Date.now();
  await tvSave(t, { adhan: { enabled: false, perPrayer: modes('audio'), updatedAt: at } });
  assert.equal(t.stored().adhan.enabled, false);
  assert.ok(t.logs.some(line => line === '[settings] adhan on:audio,audio,audio,audio,audio -> off:audio,audio,audio,audio,audio (source=tv-launcher)'));
  assert.equal(t.rearms.length, 1);
  // A page holding an older stamp cannot switch it back, and a prayer-mode change follows the same rule.
  await tvSave(t, { adhan: { enabled: true, perPrayer: modes('audio'), updatedAt: at - 1 } });
  await tvSave(t, { adhan: { enabled: false, perPrayer: modes('off'), updatedAt: at } });
  assert.equal(t.stored().adhan.enabled, false);
  assert.equal(t.stored().adhan.perPrayer.fajr, 'audio');
  // Volume and muezzin are not the on/off choice and still save from any page. A page that sends
  // updatedAt 0 (no stamp of its own) does not reset the stored stamp.
  await tvSave(t, { adhan: { enabled: false, perPrayer: modes('audio'), muezzin: 'egypt', volume: 20, updatedAt: 0 } });
  assert.equal(t.stored().adhan.muezzin, 'egypt');
  assert.equal(t.stored().adhan.updatedAt, at);
  await tvSave(t, { adhan: { enabled: true, perPrayer: modes('audio'), updatedAt: at - 5000 } });
  assert.equal(t.stored().adhan.enabled, false);
});

test('Studio Adhan patches are stamped, logged and survive a stale launcher save before the ack', async () => {
  const t = settingsRig({ wizardDone: true, adhan: { enabled: false, perPrayer: modes('audio') } });
  await t.R.update({ patch: { adhan: { enabled: true } } });
  const pending = JSON.parse(t.files.get('remote-pending.json'));
  assert.ok(pending.patch.adhan.updatedAt >= Date.now() - 5000);
  assert.ok(t.logs.some(line => line.endsWith('-> on:audio,audio,audio,audio,audio (source=studio-or-phone)')));
  assert.equal(t.rearms.length, 1);
  const res = await tvSave(t, { wizardDone: true, adhan: { enabled: false, perPrayer: modes('audio') } });
  assert.equal(t.stored().adhan.enabled, true);
  // Not stale, just not applied yet: logged as such, and no correction event.
  assert.equal(res.adhanKept, false);
  assert.ok(t.logs.some(line => line.includes('from a remote patch the launcher has not applied yet')));
  assert.equal(t.events.some(e => e.type === 'settings-updated' && e.silent), false);
  await tvSave(t, { wizardDone: true, adhan: pending.patch.adhan });
  await t.R.report({ ackRev: pending.rev });
  assert.equal(t.R.settings().adhan.enabled, true);
  assert.equal(t.rearms.length, 1);
  assert.equal(t.logs.some(line => line.includes('source=launcher-ack')), false);
});

test('an unstamped pending patch from an older companion is still accepted from the launcher', async () => {
  const t = settingsRig({ wizardDone: true, adhan: { enabled: false, perPrayer: modes('audio') } },
    { rev: 1, patch: { adhan: { enabled: true, perPrayer: modes('audio') } } });
  const res = await tvSave(t, { wizardDone: true, adhan: { enabled: true, perPrayer: modes('audio') } });
  assert.equal(res.adhanKept, false);
  assert.equal(t.stored().adhan.enabled, true);
});

test('fleet sync of the Adhan group is logged with its source and can be undone', async () => {
  const t = settingsRig(legacyOn);
  const body = { groups: { 5: { adhan: { enabled: false, perPrayer: modes('audio') } } }, includeAdhan: true };
  const preview = await t.R.importSync(Object.assign({ preview: true }, body));
  await t.R.importSync(Object.assign({ revision: preview.revision }, body));
  assert.equal(t.R.settings().adhan.enabled, false);
  assert.ok(t.logs.some(line => line.endsWith('(source=fleet-sync)')));
  await t.R.importSync({ undo: true });
  assert.equal(t.R.settings().adhan.enabled, true);
  assert.ok(t.logs.some(line => line.endsWith('(source=fleet-undo)')));
});

test('the TV front-end stamps only a real change of the Adhan choice', () => {
  const context = vm.createContext({ Date, settingsBaseline: null });
  const stamp = vm.runInContext(section(app, '  function adhanStamp(a) {', '  function normalizeSettings(raw) {') +
    '; (base, target) => { settingsBaseline = base; stampAdhanChange(target); return target.adhan.updatedAt; }', context);
  const on = { enabled: true, perPrayer: modes('audio'), updatedAt: 0 };
  assert.equal(stamp({ adhan: on }, { adhan: Object.assign({}, on, { volume: 30 }) }), 0);
  assert.ok(stamp({ adhan: on }, { adhan: Object.assign({}, on, { enabled: false }) }) >= Date.now() - 5000);
  assert.equal(stamp({ adhan: on }, { adhan: Object.assign({}, on, { enabled: false, updatedAt: 7e12 }) }), 7e12);
  assert.ok(stamp({ adhan: Object.assign({}, on, { updatedAt: 8e12 }) }, { adhan: Object.assign({}, on, { perPrayer: modes('off'), updatedAt: 8e12 }) }) > 8e12);
  assert.match(app, /updatedAt: adhanStamp\(ad\),/);
});

test('a newer Adhan choice made on the TV wins over an older remote patch still pending', async () => {
  const t = settingsRig({ wizardDone: true, adhan: { enabled: true, perPrayer: modes('audio'), updatedAt: 1000 } });
  await t.R.update({ patch: { adhan: { enabled: false } } });
  const sent = JSON.parse(t.files.get('remote-pending.json')).patch.adhan.updatedAt;
  assert.equal(t.R.settings().adhan.enabled, false);
  // The launcher's save of that patch failed, so it was never acknowledged. The user turns it back on at the TV.
  const res = await tvSave(t, { wizardDone: true, adhan: { enabled: true, perPrayer: modes('audio'), updatedAt: sent + 1 } });
  assert.equal(res.adhanKept, false);
  assert.equal(t.R.settings().adhan.enabled, true);
  assert.equal(JSON.parse(t.files.get('remote-pending.json')).patch.adhan, undefined);
  assert.equal(t.R.pendingEvent(), null);
  assert.ok(t.logs.some(line => line.includes('dropped remote adhan patch off:') && line.includes('a newer choice was made on the TV')));
  assert.ok(t.logs.some(line => line.endsWith('-> on:audio,audio,audio,audio,audio (source=tv-launcher)')));
  assert.equal(t.rearms.length, 2);
  // An older TV stamp does not drop a newer pending patch.
  await t.R.update({ patch: { adhan: { enabled: false } } });
  await tvSave(t, { wizardDone: true, adhan: { enabled: true, perPrayer: modes('audio'), updatedAt: sent + 1 } });
  assert.equal(t.R.settings().adhan.enabled, false);
});

test('a launcher page loaded before the upgrade can still change the Adhan, and it is logged', async () => {
  const t = settingsRig({ wizardDone: true, adhan: { enabled: false, perPrayer: modes('audio'), updatedAt: 5000 } });
  // Old pages send no marker and no stamp.
  const res = await t.M.save({ wizardDone: true, adhan: { enabled: true, perPrayer: modes('audio') } });
  assert.equal(res.adhanKept, false);
  assert.equal(t.stored().adhan.enabled, true);
  assert.ok(t.stored().adhan.updatedAt > 5000);
  assert.ok(t.logs.some(line => line.includes('accepted unstamped adhan on:audio,audio,audio,audio,audio from a launcher page loaded before the upgrade')));
  assert.equal(t.rearms.length, 1);
  assert.deepEqual(t.events, []);
});

test('fleet sync ignores the Adhan stamp when comparing and exporting', async () => {
  const t = settingsRig({ wizardDone: true, adhan: { enabled: true, muezzin: 'makkah', fajrVolume: 12, perPrayer: modes('audio'),
    prayers: { fajr: true, dhuhr: true, asr: true, maghrib: true, isha: true }, silenceUntilMorning: 0, updatedAt: 1000 } });
  const exported = await t.R.exportSync('5');
  assert.equal('updatedAt' in exported.groups[5].adhan, false);
  const same = Object.assign({}, exported.groups[5].adhan, { updatedAt: 99999 });
  const preview = await t.R.importSync({ preview: true, includeAdhan: true, groups: { 5: { adhan: same } } });
  assert.deepEqual(JSON.parse(JSON.stringify(preview.diff)), { 5: [] });
});

test('a low backlight set in LG\'s own menu is kept when not just after a wake, without a retry delay', async () => {
  for (const [saved, level] of [[{}, 8], [{ nightBacklight: 15 }, 15]]) {
    const r = rig({ wake: false, saved });
    await r.advance(2 * minute);
    r.tv.backlight = level;
    const before = r.calls.filter(op => op === 'getSystemSettings').length;
    await r.postDisplay({ step: 1 });
    assert.equal(r.calls.filter(op => op === 'getSystemSettings').length - before, 1);
    const j = JSON.parse(r.files.get(journal));
    assert.deepEqual([j.value, j.trusted], [level, true]);
    assert.equal(r.logs.some(line => line.includes('looks wrong')), false);
    await r.postDisplay({ step: 0 });
    assert.equal(r.tv.backlight, level);
    assert.deepEqual(JSON.parse(r.files.get(good)).value, level);
  }
});

test('a low read just after a power-on is still doubted and retried', async () => {
  const r = rig({ wake: false });
  await r.advance(2 * minute);
  r.power('Active Standby');
  r.power('Active');
  r.tv.backlight = 0;
  let reads = 0;
  r.tv.hook = op => { if (op === 'getSystemSettings' && ++reads === 2) r.tv.backlight = 90; };
  const dim = r.postDisplay({ step: 1 });
  await r.advance(2000);
  await dim;
  assert.equal(JSON.parse(r.files.get(journal)).value, 90);
  assert.ok(r.logs.some(line => line.includes('backlight read 0 looks wrong; retrying')));
});

test('a failed On Timer disarm keeps the armed record and is retried', async () => {
  const r = rig({ reason: 'remoteKey' });
  r.tv.silent.add('dhuhr');
  let fail = true;
  r.tv.hook = (op, payload) => {
    if (fail && op === 'setSystemSettings' && payload.category === 'time') throw new Error('luna busy');
  };
  await r.advance(4000);
  assert.ok(r.logs.some(line => String(line).includes('disarm On Timer failed')), r.logs.join('\n'));
  assert.notEqual(r.files.get('auto-wake.json'), 'null');
  fail = false;
  await r.advance(31000);
  assert.equal(r.files.get('auto-wake.json'), 'null');
});

test('the persistent log never outgrows its cap and keeps the last lines on exit', () => {
  const disk = new Map(), file = '/s/logs/companion.log';
  let exit, tick, land, renameFails = false, truncated = 0;
  const fsFake = {
    mkdirSync() {},
    statSync: f => { if (!disk.has(f)) throw Object.assign(Error('missing'), { code: 'ENOENT' }); return { size: disk.get(f).length }; },
    renameSync: (a, b) => { if (renameFails) throw Error('EBUSY'); disk.set(b, disk.get(a) || ''); disk.delete(a); },
    truncateSync: f => { truncated++; disk.set(f, ''); },
    appendFile: (f, text, opts, cb) => { land = () => { disk.set(f, (disk.get(f) || '') + text); cb(); }; },
    appendFileSync: (f, text) => disk.set(f, (disk.get(f) || '') + text)
  };
  const out = [];
  const context = vm.createContext({ require, fs: fsFake, path: path.posix, storageDir: '/s', Buffer, Date,
    process: { env: {}, on: (event, fn) => { exit = fn; } },
    console: { log: s => out.push(s), info: s => out.push(s), warn: s => out.push(s), error: s => out.push(s) },
    setTimeout: fn => { tick = fn; return { unref() {} }; } });
  vm.runInContext(section(server, '// Every console line gets a local timestamp', 'function readStored('), context);
  context.console.log('first %s', 'line');
  assert.match(out[0], /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d first line$/);
  tick();                 // the append is now in flight and never lands
  context.console.warn('second');
  exit();
  assert.match(disk.get(file), / first line\n.* second\n$/);
  land();                 // the abandoned append finally completes (a duplicate line at most)
  // Rotation that cannot rename truncates instead of growing past the cap.
  renameFails = true;
  context.console.log('x'.repeat(200 * 1024));
  tick(); land();
  context.console.log('y'.repeat(100 * 1024));
  tick(); land();
  assert.equal(truncated, 1);
  assert.ok(disk.get(file).length < 256 * 1024, String(disk.get(file).length));
});

// ---- On Timer kept alive through standby, missed-wake recovery, and key events the TV sends by itself ----

const pickTimer = t => ({ onTimerEnable: t.onTimerEnable, onTimerHour: t.onTimerHour, onTimerMinute: t.onTimerMinute });
const armedFor = r => { const w = r.p.getConfig().nextWake; return { onTimerEnable: 'on', onTimerHour: String(w.hour), onTimerMinute: String(w.minute) }; };
const logged = (r, text) => r.logs.filter(l => String(l).includes(text)).length;
const timerWrites = r => { const w = []; r.tv.hook = (op, p) => { if (op === 'setSystemSettings' && p.category === 'time') w.push({ ...p.settings }); }; return w; };
const clock = r => r.context.Date.now();

async function toStandby(opts) {
  const r = await boot(opts);
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey']);
  r.power('Active Standby');
  await flush();
  assert.equal(r.p.getConfig().nextWake.key, 'dhuhr');
  return r;
}

test('the next prayer is armed when the wake is verified, so nothing is written just before the power-off', async () => {
  const r = await boot();
  assert.ok(r.logs.some(l => String(l).includes('armed On Timer for dhuhr')), r.logs.join('\n'));
  const writes = timerWrites(r);
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey']);
  assert.deepEqual(writes, []);
});

test('a timer LG lost is repaired once standby settles, without ever writing "off"', async () => {
  const r = await toStandby();
  const want = armedFor(r);
  r.tv.timer = { onTimerEnable: 'off', onTimerHour: '0', onTimerMinute: '0' };
  const writes = timerWrites(r);
  await r.advance(2 * minute);
  assert.deepEqual(pickTimer(r.tv.timer), want, r.logs.join('\n'));
  assert.ok(!writes.some(w => w.onTimerEnable === 'off'), JSON.stringify(writes));
  assert.equal(logged(r, 'On Timer repaired (standby settled)'), 1);
});

test('a correct timer is only read in standby, never re-written, and "checked" is logged once per phase', async () => {
  const r = await toStandby();
  const writes = timerWrites(r);
  await r.advance(6 * 60 * minute);
  assert.deepEqual(writes, []);
  assert.equal(logged(r, 'On Timer checked (before power-off)'), 1, r.logs.join('\n'));
  assert.equal(logged(r, 'On Timer checked'), 2, r.logs.join('\n'));      // and once in standby
});

test('an unreadable timer is never written, and that is logged once', async () => {
  const r = await toStandby();
  r.tv.timerUnreadable = true;
  const writes = timerWrites(r);
  await r.advance(6 * 60 * minute);
  assert.deepEqual(writes, []);
  assert.equal(logged(r, 'On Timer unreadable'), 1);
});

test('a failed repair is retried within its bound, and a timer that was off is never written off', async () => {
  // Wrong and on: the full re-arm is allowed. A failed time write is retried on the next tick.
  const r = await toStandby();
  r.tv.timer = { onTimerEnable: 'on', onTimerHour: '1', onTimerMinute: '1' };
  let failures = 1;
  r.tv.failTimerWrite = s => s.onTimerHour !== undefined && failures-- > 0;
  await r.advance(3 * minute);
  assert.deepEqual(pickTimer(r.tv.timer), armedFor(r), r.logs.join('\n'));
  assert.equal(logged(r, 'On Timer repaired (retry)'), 1);
  // Right time but off, and "on" keeps failing: three attempts, no "off" write, then it stops.
  const q = await toStandby();
  q.tv.timer = { ...armedFor(q), onTimerEnable: 'off' };
  q.tv.failTimerWrite = s => s.onTimerEnable === 'on';
  const writes = timerWrites(q);
  await q.advance(30 * minute);
  assert.equal(writes.filter(w => w.onTimerEnable === 'on').length, 3, JSON.stringify(writes));
  assert.ok(!writes.some(w => w.onTimerEnable === 'off' || w.onTimerHour !== undefined));
});

test('the timer is never written in the last four minutes before the wake', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs - clock(r) - 3.5 * minute);
  r.tv.timer.onTimerEnable = 'off';
  const writes = timerWrites(r);
  assert.equal(await r.p.verifyOnTimer('test'), false);
  await r.advance(3 * minute);
  assert.deepEqual(writes, []);
  assert.ok(logged(r, 'too close to the wake to touch') >= 1, r.logs.join('\n'));
});

test('a wake LG never fires is recovered: the companion powers the TV on and the wake is verified', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs - clock(r) + 95 * 1000);
  assert.ok(r.calls.includes('powerOn'), r.logs.join('\n'));
  assert.equal(logged(r, 'On Timer did not wake the TV for dhuhr'), 1);
  r.tv.reason = 'remoteKey';                       // not a timer reason: the companion's own power-on
  r.power('Active');
  await r.advance(4000);
  assert.equal(r.active() && r.active().prayerKey, 'dhuhr', r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('auto-wake verified for dhuhr (reason=companion')));
  r.p.onAdhanEnded(r.active().occurrenceId);
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey', 'remoteKey']);
  await r.advance(10 * minute);
  assert.equal(r.calls.filter(c => c === 'powerOn').length, 1);
});

test('no recovery when the TV was on or used around the wake, and none after the window', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs - clock(r) - minute);
  r.tv.reason = 'remoteKey';
  r.power('Active');                               // a person switched it on just before the wake
  await r.advance(30000);
  r.power('Active Standby');                       // and off again
  await r.advance(5 * minute);
  assert.equal(r.calls.includes('powerOn'), false, r.logs.join('\n'));
  // A recovery power-on that LG refuses is retried on the next ticks, only inside the window.
  const q = await toStandby();
  const v = q.p.getConfig().nextWake;
  const orig = q.context.lunaCall;
  q.context.lunaCall = async (uri, payload) => uri.endsWith('/powerOn') ? (orig(uri, payload), { returnValue: false }) : orig(uri, payload);
  await q.advance(v.wakeMs - clock(q) + 30 * minute);
  const tries = q.calls.filter(c => c === 'powerOn').length;
  assert.ok(tries >= 2 && tries <= 6, String(tries));
  assert.ok(q.logs.some(l => String(l).includes('was refused; will retry')));
});

test('a phantom key before the wake is verified does not keep the TV on, warm or cold', async () => {
  for (const warm of [false, true]) {
    const r = rig();
    if (warm) { r.power('Active Standby'); r.power('Active'); }
    await r.advance(2000);
    r.onKey({ isTrusted: true, keyCode: 1537 });
    await r.advance(3000);
    assert.ok(r.active(), (warm ? 'warm ' : 'cold ') + r.logs.join('\n'));
    r.completed();
    await r.advance(20250);
    assert.deepEqual(r.off, ['remoteKey'], warm ? 'warm' : 'cold');
  }
});

test('an ordinary launcher key keeps the TV on, then standby 15 min after the last one', async () => {
  // Before verification (cold) and during the session alike.
  const r = rig();
  await r.advance(2000);
  r.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} });
  await r.advance(3000);
  assert.ok(r.active(), r.logs.join('\n'));
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, []);
  await r.advance(15 * minute);
  assert.deepEqual(r.off, ['remoteKey'], r.logs.join('\n'));
  const q = await boot();
  q.onKey({ isTrusted: true, keyCode: 38, preventDefault() {} });
  await flush();
  assert.ok(q.active());
  assert.equal(logged(q, 'auto-wake kept on by launcher input (source=launcher-key:38)'), 1);
  q.completed();
  await q.advance(10 * minute);
  q.onKey({ isTrusted: true, keyCode: 40, preventDefault() {} });
  await q.advance(14 * minute);
  assert.deepEqual(q.off, []);
  await q.advance(2 * minute);
  assert.deepEqual(q.off, ['remoteKey']);
  // A physical button from LG's own log still cancels at once.
  q.power('Active');
  const p = await boot();
  p.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} });
  p.p.markActivity('remote-key');
  assert.equal(p.active(), null);
});

test('key events the TV sends by itself are ignored and logged at most once per code', async () => {
  const r = await boot();
  for (let i = 0; i < 10; i++) r.onKey({ isTrusted: true, keyCode: i % 2 ? 1536 : 1537 });
  for (const code of [229, 409, 447, 448, 449]) r.onKey({ isTrusted: true, keyCode: code });
  await flush(); await flush();
  assert.ok(r.active());
  assert.equal(logged(r, 'ignored during auto-wake'), 7, r.logs.join('\n'));
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey']);
  for (const code of [176, 177, 179]) {
    const q = await boot();
    q.onKey({ isTrusted: true, keyCode: code, preventDefault() {} });
    await flush();
    assert.equal(logged(q, 'kept on by launcher input (source=launcher-key:' + code + ')'), 1, 'media key ' + code);
  }
  // A launcher page from before the upgrade sends no code: kept on, never ignored.
  const old = await boot();
  await old.request({ source: 'launcher-key' });
  assert.equal(logged(old, 'kept on by launcher input (source=launcher-key)'), 1);
  // Junk key values are dropped, never logged.
  const j = await boot();
  await j.request({ source: 'launcher-key', key: 'x'.repeat(40) });
  assert.ok(!j.logs.join(' ').includes('xxxx'));
});

test('a TV key event right before a real press does not swallow the press', async () => {
  const r = await boot();
  r.onKey({ isTrusted: true, keyCode: 1537 });
  r.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} });
  await flush(); await flush();
  assert.equal(logged(r, 'kept on by launcher input (source=launcher-key:13)'), 1, r.logs.join('\n'));
});

test('outside an auto-wake every launcher key still resets the idle timer', async () => {
  const r = rig({ wake: false });
  await r.p.updateConfig({ idleAction: 'standby', idleMinutes: 15 });
  await r.advance(14 * minute);
  r.onKey({ isTrusted: true, keyCode: 1537 });
  await r.advance(2 * minute);
  assert.deepEqual(r.off, []);                     // the key reset the 15-minute idle deadline
  await r.advance(14 * minute);
  assert.equal(r.off[0], 'remoteKey');             // the rig's TV never really sleeps, so it may repeat
});

test('after a restart the saved timer is kept without a write when LG still holds it', async () => {
  // Close to the wake (under 10 min) a timer LG still holds is kept; far from it, it is written as before.
  const start = Date.UTC(2026, 11, 20, 3, 8), prayer = start + 12 * minute, wakeAt = prayer - 5 * minute;
  const record = { occurrenceId: 'dhuhr:' + prayer, prayerKey: 'dhuhr', prayerTimeMs: prayer, armedAt: start - minute,
    wakeAt, armed: true, nightDim: true, afterAdhanOff: 'immediate' };
  const extra = { 'auto-wake.json': JSON.stringify(record),
    'prayers-schedule.json': JSON.stringify([{ key: 'dhuhr', name: 'dhuhr', timeMs: prayer }, { key: 'asr', name: 'asr', timeMs: prayer + 180 * minute }]) };
  const r = rig({ reason: 'remoteKey', extra });
  const d = new r.context.Date(wakeAt);
  r.tv.timer = { onTimerEnable: 'on', onTimerHour: String(d.getHours()), onTimerMinute: String(d.getMinutes()) };
  const writes = timerWrites(r);
  await r.advance(5000);
  assert.deepEqual(writes, [], r.logs.join('\n'));
  assert.equal(logged(r, 'kept On Timer for dhuhr'), 1);
  // The same restart with the timer gone re-arms it.
  const q = rig({ reason: 'remoteKey', extra });
  const qw = timerWrites(q);
  await q.advance(5000);
  assert.deepEqual(qw.at(-1), { onTimerEnable: 'on' });
});

test('a wake being removed after a failed disarm is never re-armed by the checks', async () => {
  const r = await toStandby();
  r.tv.failTimerWrite = s => s.onTimerEnable === 'off';
  await r.p.updateConfig({ prayerWake: false });
  const writes = timerWrites(r);
  r.tv.timer.onTimerEnable = 'off';
  await r.advance(2 * minute);
  assert.ok(!writes.some(w => w.onTimerEnable === 'on'), JSON.stringify(writes));
});

test('LG\'s extra standby states do not restart the checks; a new standby does', async () => {
  const r = await toStandby();
  let reads = 0;
  r.tv.hook = (op, p) => { if (op === 'getSystemSettings' && p.category === 'time') reads++; };
  await r.advance(2 * minute);
  assert.ok(reads >= 1);
  reads = 0;
  r.power('Always Ready');
  await r.advance(2 * minute);
  assert.equal(reads, 0);
  r.power('Active');
  await r.advance(5000);
  r.power('Active Standby');
  await r.advance(2 * minute);
  assert.ok(reads >= 1, r.logs.join('\n'));
});

test('a launcher key during the power-off checks stops that power-off and keeps the session', async () => {
  const r = await boot();
  let once = true;
  r.tv.hook = op => {
    if (op === 'fg' && once && r.active() && r.active().adhanEnded) { once = false; r.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} }); }
  };
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, [], r.logs.join('\n'));
  assert.ok(r.active());
  await r.advance(15 * minute);
  assert.deepEqual(r.off, ['remoteKey']);
});

// ---- Review 5b (Opus): recovery and soft-input edge cases ----

test('no recovery power-on after a person switches the TV off around the wake time', async () => {
  for (const offAt of [-30 * 1000, 45 * 1000, 200 * 1000]) {
    const r = await toStandby();
    const w = r.p.getConfig().nextWake;
    await r.advance(w.wakeMs - clock(r) - 30 * minute);
    r.tv.reason = 'remoteKey';
    r.power('Active');                             // watching TV for half an hour before the wake
    await r.advance(w.wakeMs - clock(r) + offAt);
    r.power('Active Standby');                     // switched off with the power button
    await r.advance(6 * minute);
    assert.equal(r.calls.includes('powerOn'), false, 'off at ' + offAt + '\n' + r.logs.join('\n'));
  }
});

test('a slow recovery power-on still becomes a verified wake that ends in standby', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  const orig = r.context.lunaCall;
  r.context.lunaCall = async (uri, payload) => uri.endsWith('/powerOn') ? (orig(uri, payload), null) : orig(uri, payload);
  await r.advance(w.wakeMs - clock(r) + 95 * 1000);
  assert.ok(r.logs.some(l => String(l).includes('did not answer clearly; waiting for the TV')), r.logs.join('\n'));
  await r.advance(60 * 1000);                     // the TV comes up a minute later
  r.tv.reason = 'remoteKey';
  r.power('Active');
  await r.advance(4000);
  assert.equal(r.active() && r.active().prayerKey, 'dhuhr', r.logs.join('\n'));
  r.p.onAdhanEnded(r.active().occurrenceId);
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey', 'remoteKey']);
});

test('an app LG brings back after the recovery power-on does not cancel the wake', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs - clock(r) + 95 * 1000);
  r.tv.reason = 'remoteKey';
  r.power('Active');
  await r.advance(4000);
  assert.ok(r.active());
  r.p.foregroundChanged(home, 'youtube.leanback.v4');
  assert.ok(r.active(), r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('came up after the recovery power-on')));
  await r.advance(40000);
  r.p.foregroundChanged(home, 'youtube.leanback.v4');   // later, a person opening an app still cancels
  assert.equal(r.active(), null);
});

test('launcher input that runs into the next prayer keeps the TV on through that Adhan', async () => {
  const start = Date.UTC(2026, 11, 20, 3, 8);
  const sched = [{ key: 'fajr', name: 'fajr', timeMs: start + 5 * minute }, { key: 'dhuhr', name: 'dhuhr', timeMs: start + 30 * minute },
    { key: 'asr', name: 'asr', timeMs: start + 300 * minute }];
  const r = rig({ extra: { 'prayers-schedule.json': JSON.stringify(sched) } });
  await r.advance(4000);
  assert.ok(r.active());
  r.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} });
  r.completed();
  await r.advance(12 * minute);
  r.onKey({ isTrusted: true, keyCode: 38, preventDefault() {} });   // soft until about +27 min; Dhuhr wakes at +25
  await r.advance(20 * minute);                                      // now about +32 min, Dhuhr at +30
  assert.deepEqual(r.off, [], r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('staying on for the dhuhr Adhan')));
  await r.advance(6 * minute);                                       // Dhuhr + 6 min
  assert.deepEqual(r.off, ['remoteKey']);
  assert.equal(r.p.getConfig().nextWake.key, 'asr');
});

test('LG reporting weekday or app in another form never re-writes a good timer', async () => {
  const r = await toStandby();
  Object.assign(r.tv.timer, { onTimerWeekday: '', onTimerAppId: '' });
  const writes = timerWrites(r);
  await r.advance(2 * 60 * minute);
  assert.deepEqual(writes, []);
  assert.equal(logged(r, 'On Timer fields: weekday='), 1);
});

test('an ordinary launcher key restores the night-dimmed picture and keeps the session', async () => {
  const r = await boot();
  assert.equal(r.tv.backlight, 0);
  r.onKey({ isTrusted: true, keyCode: 38, preventDefault() {} });
  await r.advance(1000);
  assert.ok(r.active());
  assert.equal(r.tv.backlight, 100);
  // A key the TV sends by itself leaves the dim alone.
  const q = await boot();
  q.onKey({ isTrusted: true, keyCode: 1537 });
  await q.advance(1000);
  assert.equal(q.tv.backlight, 0);
});

test('launcher input alone keeps an unattended wake on for at most about two hours', async () => {
  const r = await boot();
  r.completed();
  for (let i = 0; i < 20 && !r.off.length; i++) {
    r.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} });
    await r.advance(12 * minute);
  }
  assert.deepEqual(r.off, ['remoteKey'], r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('launcher input for 2 h')));
});

test('one failed safety probe at the end of a wake is retried, not left on for good', async () => {
  const r = await boot();
  let fails = 1;
  r.tv.hook = op => { if (op === 'fg' && r.active() && r.active().adhanEnded && fails > 0) { fails--; r.tv.failProbe = true; } else if (op === 'fg') r.tv.failProbe = false; };
  r.completed();
  await r.advance(2 * minute);
  assert.deepEqual(r.off, ['remoteKey'], r.logs.join('\n'));
});

// ---- Review 5b (Astra) ----

test('a launcher key during the last safety probe stops that power-off too', async () => {
  const r = await boot();
  let fgCalls = 0;
  r.tv.hook = op => {
    if (op === 'fg' && r.active() && r.active().adhanEnded && ++fgCalls === 2) r.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} });
  };
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, [], r.logs.join('\n'));
  assert.ok(r.active());
  await r.advance(16 * minute);
  assert.deepEqual(r.off, ['remoteKey']);
});

test('a refused recovery power-on drops a wake a person started meanwhile', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  const orig = r.context.lunaCall;
  r.context.lunaCall = async (uri, payload) => {
    if (!uri.endsWith('/powerOn')) return orig(uri, payload);
    orig(uri, payload);
    return new Promise(resolve => r.context.setTimeout(() => resolve({ returnValue: false }), 3000));
  };
  await r.advance(w.wakeMs - clock(r) + 90 * 1000);
  r.tv.reason = 'remoteKey';
  r.power('Active');                               // a person, not our call
  await r.advance(10000);
  assert.equal(r.active(), null, r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('switched on by someone else')));
  await r.advance(30 * minute);
  assert.deepEqual(r.off, ['remoteKey'], 'the person keeps the TV');
});

test('a recovery power-on that cannot be verified puts the TV back to standby', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs - clock(r) + 90 * 1000);
  assert.ok(r.calls.includes('powerOn'));
  r.tv.silent.add('dhuhr');
  await r.p.adhanChanged();                        // the owner moves on while the TV starts
  r.tv.reason = 'remoteKey';
  r.power('Active');
  await r.advance(60 * 1000);
  assert.ok(r.logs.some(l => String(l).includes('could not be verified')), r.logs.join('\n'));
  assert.deepEqual(r.off, ['remoteKey', 'remoteKey']);
});

test('an On Timer firing a few seconds early never re-arms the prayer it just woke for', async () => {
  const start = Date.UTC(2026, 11, 20, 3, 8), prayer = start + 6 * minute;
  const record = { occurrenceId: 'fajr:' + prayer, prayerKey: 'fajr', prayerTimeMs: prayer, armedAt: start - minute,
    wakeAt: start + minute, armed: true, nightDim: true, afterAdhanOff: 'immediate' };
  const sched = [{ key: 'fajr', name: 'fajr', timeMs: prayer }, { key: 'dhuhr', name: 'dhuhr', timeMs: start + 400 * minute }];
  const r = rig({ extra: { 'auto-wake.json': JSON.stringify(record), 'prayers-schedule.json': JSON.stringify(sched) } });
  await r.advance(4000);                           // verified at T-56 s
  assert.ok(r.active(), r.logs.join('\n'));
  assert.equal(r.logs.some(l => String(l).includes('armed On Timer for fajr')), false, r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('armed On Timer for dhuhr')));
});

test('idle standby never sleeps through a prayer wake that is due', async () => {
  const start = Date.UTC(2026, 11, 20, 3, 8);
  const sched = [{ key: 'fajr', name: 'fajr', timeMs: start + 5 * minute }, { key: 'dhuhr', name: 'dhuhr', timeMs: start + 21 * minute }];
  const r = rig({ reason: 'remoteKey', saved: { idleAction: 'standby', idleMinutes: 15 },
    extra: { 'prayers-schedule.json': JSON.stringify(sched) } });
  await r.advance(5000);
  assert.equal(r.p.getConfig().nextWake.key, 'dhuhr', r.logs.join('\n'));
  await r.advance(21 * minute);                    // idle since the start; Dhuhr wake at +16, Adhan at +21
  assert.deepEqual(r.off, [], r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('standby skipped: the dhuhr wake is due')));
});

test('a timer field that is null or empty is unknown, never read as 0', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  r.tv.timer = { onTimerEnable: 'on', onTimerHour: String(w.hour), onTimerMinute: null };
  const writes = timerWrites(r);
  await r.advance(2 * 60 * minute);
  assert.deepEqual(writes, []);
  assert.equal(logged(r, 'On Timer unreadable'), 1);
});

test('changing only the after-Adhan choice updates the record without touching LG\'s timer', async () => {
  const r = await toStandby();
  const writes = timerWrites(r);
  await r.p.updateConfig({ afterAdhanOff: '5m' });
  await flush();
  assert.deepEqual(writes, []);
  assert.equal(JSON.parse(r.files.get('auto-wake.json')).afterAdhanOff, '5m');
});

test('no recovery for a prayer silenced meanwhile, and none once the Adhan time has passed', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs - clock(r) + 30 * 1000);
  r.tv.silent.add('dhuhr');                        // changed, re-arm not yet run
  await r.advance(60 * 1000);
  assert.equal(r.calls.includes('powerOn'), false, r.logs.join('\n'));
  // Short lead: LG refuses, retries stop once the Adhan is more than 30 s old.
  const q = await toStandby();
  await q.p.updateConfig({ wakeBeforeMin: 2 });
  const v = q.p.getConfig().nextWake;
  const orig = q.context.lunaCall;
  q.context.lunaCall = async (uri, payload) => uri.endsWith('/powerOn') ? (orig(uri, payload), { returnValue: false }) : orig(uri, payload);
  await q.advance(v.wakeMs - clock(q) + 4 * minute);
  assert.ok(q.calls.includes('powerOn'), q.logs.join('\n'));
  assert.ok(q.logs.some(l => String(l).includes('no recovery: too late for the Adhan')), q.logs.join('\n'));
});

test('the back-to-standby fail-safe after an unverified own power-on retries past a busy moment', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs - clock(r) + 90 * 1000);
  r.tv.silent.add('dhuhr');
  await r.p.adhanChanged();
  r.tv.reason = 'remoteKey';
  r.tv.fg = 'com.webos.app.hdmi1';                 // LG resumed the last input for a moment
  r.power('Active');
  await r.advance(60 * 1000);
  assert.deepEqual(r.off, ['remoteKey'], r.logs.join('\n'));
  r.tv.fg = home;
  await r.advance(60 * 1000);
  assert.deepEqual(r.off, ['remoteKey', 'remoteKey'], r.logs.join('\n'));
});

// ---- Maghrib, 22 Dec: what the real TVs did ----

test('the recovery power-on carries the reason LG requires', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  const sent = [];
  r.tv.hook = (op, p) => { if (op === 'powerOn') sent.push(p && p.reason); };
  await r.advance(w.wakeMs - clock(r) + 95 * 1000);
  assert.deepEqual(sent, ['remoteKey'], r.logs.join('\n'));
  assert.equal(logged(r, 'was refused'), 0);
  assert.ok(!/power\/powerOn', \{\}/.test(server), 'no caller may omit the reason');
});

test('a timer LG switched off after firing is repaired before the power-off, then given time to settle', async () => {
  const r = await boot();
  const want = armedFor(r);
  r.tv.timer.onTimerEnable = 'off';                // LG ends its one-shot timer just after our early arm
  let wroteAt = 0, offAt = 0;
  r.tv.hook = (op, p) => {
    if (op === 'setSystemSettings' && p.category === 'time') wroteAt = clock(r);
    if (op === 'powerOff' && !offAt) offAt = clock(r);
  };
  r.completed();
  await r.advance(26 * 1000);
  assert.deepEqual(r.off, ['remoteKey'], r.logs.join('\n'));
  assert.deepEqual(pickTimer(r.tv.timer), want);
  assert.equal(logged(r, 'On Timer repaired (before power-off)'), 1);
  assert.ok(wroteAt && offAt - wroteAt >= 5000, String(offAt - wroteAt));
});

test('a companion restart keeps a working timer far from the wake; an LG reboot writes it again', async () => {
  const start = Date.UTC(2026, 11, 20, 3, 8), prayer = start + 400 * minute, wakeAt = prayer - 5 * minute;
  const record = { occurrenceId: 'dhuhr:' + prayer, prayerKey: 'dhuhr', prayerTimeMs: prayer, armedAt: start - minute,
    wakeAt, armed: true, nightDim: true, afterAdhanOff: 'immediate' };
  for (const [uptime, writesExpected] of [[6 * 3600, 0], [60, 3]]) {
    const r = rig({ reason: 'remoteKey', extra: { 'auto-wake.json': JSON.stringify(record),
      'prayers-schedule.json': JSON.stringify([{ key: 'dhuhr', name: 'dhuhr', timeMs: prayer }]) } });
    r.tv.uptime = uptime;
    const d = new r.context.Date(wakeAt);
    r.tv.timer = { onTimerEnable: 'on', onTimerHour: String(d.getHours()), onTimerMinute: String(d.getMinutes()) };
    const writes = timerWrites(r);
    await r.advance(5000);
    assert.equal(writes.length, writesExpected, 'uptime ' + uptime + '\n' + r.logs.join('\n'));
  }
});

test("every remote button in LG's own log counts; volume only delays the standby", async () => {
  const code = section(server, 'function remoteButton(line)', 'let remoteWatchTimer');
  const { remoteButton, remoteSource } = vm.runInNewContext(code + ';({ remoteButton, remoteSource })');
  const line = (tag, key) => '2026-12-22T19:17:57.352020Z [37155.161091518] user.info lginput2 [] lginput2 ' + tag +
    ' {"remote_type":"LGE MR25GA","button_type":"' + key + '"} ';
  // Real lines from a webOS 25 TV: arrows, OK and channels use the NON_LIST tag.
  for (const key of ['KEY_OK', 'KEY_LEFT', 'KEY_CHANNELUP', 'KEY_PREVIOUS']) {
    assert.equal(remoteButton(line('NL_NON_LIST_BUTTON_CLICK', key)), key);
    assert.equal(remoteSource(key), 'remote-key');
  }
  assert.equal(remoteButton(line('NL_BUTTON_CLICK', 'KEY_APPS')), 'KEY_APPS');
  assert.equal(remoteButton('lginput2 NL_BUTTON_CLICK {}'), '');
  assert.equal(remoteSource(''), 'remote-key');
  for (const other of ['', 'lginput2 NL_POINTER_MOVE {}', 'x XNL_BUTTON_CLICKED {"button_type":"KEY_OK"}']) assert.equal(remoteButton(other), null);
  for (const key of ['KEY_VOLUMEUP', 'KEY_VOLUMEDOWN', 'KEY_MUTE']) assert.equal(remoteSource(key), 'remote-volume');

  const ok = await boot();
  ok.p.markActivity(remoteSource('KEY_OK'));
  assert.equal(ok.active(), null);
  const vol = await boot();
  vol.p.markActivity(remoteSource('KEY_VOLUMEDOWN'));
  assert.ok(vol.active());
  vol.completed();
  await vol.advance(14 * minute);
  assert.deepEqual(vol.off, []);
  await vol.advance(2 * minute);
  assert.deepEqual(vol.off, ['remoteKey'], vol.logs.join('\n'));
});

test('the log watcher uses the same button parser', () => {
  const watch = section(server, 'function watchRemoteKeys() {', 'function objectBody');
  assert.match(watch, /const button = remoteButton\(lines\[i\]\)/);
  assert.match(watch, /markActivity\(remoteSource\(button\)\)/);
  assert.doesNotMatch(watch, /NL_BUTTON_CLICK/);
});
