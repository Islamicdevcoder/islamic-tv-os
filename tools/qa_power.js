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
  const tv = { fg: home, power: 'Active', backlight: 100, reason, silent: new Set(),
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
      if (op === 'getSystemSettings' && payload.category === 'time') return tv.timerUnreadable ? null : { returnValue: true, settings: { ...tv.timer } };
      if (op === 'getSystemSettings') return { settings: { backlight: tv.backlight } };
      if (op === 'setSystemSettings' && payload.category === 'picture') tv.backlight = Number(payload.settings.backlight);
      if (op === 'setSystemSettings' && payload.category === 'time') Object.assign(tv.timer, payload.settings);
      if (op === 'fg') return tv.failProbe ? null : { appId: tv.fg };
      if (op === 'powerOff') { off.push(payload.reason); return { returnValue: !tv.rejectOff }; }
      return { returnValue: true };
    },
    screen: async on => screens.push(on),
    ScreenSaverVeto: { enable() {}, disable() {} }, SleepCtrl: { set() {} },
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
    paused: false, HAS_TAURI: false, tickTimer: null, lastTickMinute: null, lastClockMin: null, AE: null, ME: null,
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
  const tag = source === 'launcher-key' ? source + ':13' : source;
  assert.ok(r.logs.some(line => line.includes('cancelled by activity (source=' + tag + ')')), r.logs.join('\n'));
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

// ---- On Timer kept alive through standby, and key events the TV sends by itself ----

const pickTimer = t => ({ onTimerEnable: t.onTimerEnable, onTimerHour: t.onTimerHour, onTimerMinute: t.onTimerMinute });
const armedFor = r => { const w = r.p.getConfig().nextWake; return { onTimerEnable: 'on', onTimerHour: String(w.hour), onTimerMinute: String(w.minute) }; };
async function toStandby() {
  const r = await boot();
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey']);
  r.power('Active Standby');
  await flush();
  assert.equal(r.p.getConfig().nextWake.key, 'dhuhr');
  return r;
}

test('a timer LG dropped during the power-off is found and re-armed once standby settles', async () => {
  const r = await toStandby();
  const want = armedFor(r);
  r.tv.timer = { onTimerEnable: 'off', onTimerHour: '0', onTimerMinute: '0' };   // LG lost the write
  await r.advance(2 * minute);
  assert.deepEqual(pickTimer(r.tv.timer), want, r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('On Timer wrong (standby settled)')), r.logs.join('\n'));
  assert.ok(r.logs.some(l => String(l).includes('On Timer re-armed (standby settled)')));
});

test('a correct timer is re-written once after Always Ready, then only read', async () => {
  const r = await toStandby();
  const writes = [];
  r.tv.hook = (op, p) => { if (op === 'setSystemSettings' && p.category === 'time') writes.push(p.settings); };
  await r.advance(2 * minute);
  assert.deepEqual(writes, [], 'settle check reads only when the timer is right');
  assert.ok(r.logs.some(l => String(l).includes('On Timer checked (standby settled)')));
  await r.advance(5 * minute);
  assert.equal(writes.length, 3, JSON.stringify(writes));            // off, hour/minute, on
  assert.deepEqual(pickTimer(r.tv.timer), armedFor(r));
  assert.ok(r.logs.some(l => String(l).includes('On Timer refreshed (after standby)')));
  writes.length = 0;
  await r.advance(60 * minute);
  assert.deepEqual(writes, [], 'periodic checks never re-write a correct timer');
  assert.ok(r.logs.some(l => String(l).includes('On Timer checked (periodic)')));
});

test('the timer is never touched in the last three minutes before the wake', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  const writes = [];
  r.tv.hook = (op, p) => { if (op === 'setSystemSettings' && p.category === 'time') writes.push({ at: r.context.Date.now(), ...p.settings }); };
  r.tv.timer.onTimerEnable = 'off';
  // Jump to just before the wake: the settle/refresh checks fall inside the no-touch window.
  await r.advance(w.wakeMs - r.context.Date.now() - 2.5 * minute);
  writes.length = 0;
  r.p.noteStandby();
  r.tv.timer.onTimerEnable = 'off';
  await r.advance(2 * minute);
  assert.deepEqual(writes, []);
});

test('a wake that never came is logged with the TV timer, once', async () => {
  const r = await toStandby();
  const w = r.p.getConfig().nextWake;
  await r.advance(w.wakeMs + 2 * minute - r.context.Date.now() + 30000);
  const hits = r.logs.filter(l => String(l).includes('On Timer did not wake the TV for dhuhr'));
  assert.equal(hits.length, 1, r.logs.join('\n'));
  assert.match(String(hits[0]), /power=Active Standby, TV timer on \d\d:\d\d/);
  await r.advance(3 * minute);
  assert.equal(r.logs.filter(l => String(l).includes('did not wake the TV')).length, 1);
});

test('going to standby does not re-write a timer that is already armed for the same wake', async () => {
  const r = await boot();
  const writes = [];
  r.tv.hook = (op, p) => { if (op === 'setSystemSettings' && p.category === 'time') writes.push(p.settings); };
  r.completed();
  await r.advance(20250);
  assert.deepEqual(r.off, ['remoteKey']);
  assert.deepEqual(writes, [], JSON.stringify(writes));
});

test('key events the TV sends by itself never cancel an unattended wake; remote buttons do', async () => {
  for (const code of [1536, 1537, 229, 409, 447, 448, 449]) {
    const r = await boot();
    r.onKey({ isTrusted: true, keyCode: code });
    await flush();
    assert.ok(r.active(), 'key ' + code + ' cancelled the session');
    assert.ok(r.logs.some(l => String(l).includes('launcher key ' + code + ' ignored during auto-wake')));
    r.completed();
    await r.advance(20250);
    assert.deepEqual(r.off, ['remoteKey'], 'key ' + code + ' kept the TV on');
  }
  for (const code of [13, 37, 461, 49, 403]) {
    const r = await boot();
    r.onKey({ isTrusted: true, keyCode: code, preventDefault() {} });
    await flush();
    assert.equal(r.active(), null, 'key ' + code + ' did not cancel');
  }
  // A launcher from before the upgrade sends no key code: still treated as a person.
  const r = await boot();
  await r.request({ source: 'launcher-key' });
  assert.equal(r.active(), null);
  // Junk key values are dropped, never logged.
  const j = await boot();
  await j.request({ source: 'launcher-key', key: 'x'.repeat(40) });
  assert.equal(j.active(), null);
  assert.ok(!j.logs.join(' ').includes('xxxx'));
});

test('a TV key event right before a real press does not swallow the press', async () => {
  const r = await boot();
  r.onKey({ isTrusted: true, keyCode: 1537 });
  r.onKey({ isTrusted: true, keyCode: 13, preventDefault() {} });
  await flush(); await flush();
  assert.equal(r.active(), null, r.logs.join('\n'));
});

test('outside an auto-wake every launcher key still counts as activity for the idle timer', async () => {
  const r = rig({ wake: false });
  await r.advance(4000);
  const before = r.p.getConfig();
  r.onKey({ isTrusted: true, keyCode: 1537 });
  await flush();
  assert.equal(r.logs.some(l => String(l).includes('ignored during auto-wake')), false);
  assert.ok(before);
});
