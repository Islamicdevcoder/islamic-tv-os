'use strict';
// Offline. Boots server/companion.js on 127.0.0.1 with a temporary state dir and checks the PIN brute-force
// guards and the anti-DNS-rebinding Host check. LAN clients are simulated by binding the client socket to other
// 127.0.0.x loopback addresses (the server sees them as non-loopback peers). No X-Forwarded-For, no real network.
const assert = require('node:assert/strict');
const { test, after } = require('node:test');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
// Ask the OS for a free loopback port so a parallel release gate always talks
// to its own temporary companion. Keep a fixed override for local debugging.
let PORT = Number(process.env.QA_COMPANION_AUTH_PORT || 0);
const PAIR_PIN = '4321';
const PARENT_PIN = '2468';
const BACKOFF_MS = 500;
const FREEZE_MS = 1500;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const stateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'itv-auth-'));
fs.writeFileSync(path.join(stateDir, 'studio-pin.txt'), PAIR_PIN);
const salt = crypto.randomBytes(16).toString('hex');
fs.writeFileSync(path.join(stateDir, 'app-settings.json'), JSON.stringify({
  safeMode: true, safePinHash: salt + '.' + crypto.scryptSync(PARENT_PIN, salt, 32).toString('hex')
}));

let child = null;
let logs = '';
const ready = new Promise((resolve, reject) => {
  child = spawn(process.execPath, [path.join(ROOT, 'server', 'companion.js')], {
    cwd: ROOT,
    windowsHide: true,
    env: Object.assign({}, process.env, {
      PORT: String(PORT), ITV_BIND_HOST: '127.0.0.1', ITV_STATE_DIR: stateDir,
      ITV_PIN_BACKOFF_MS: String(BACKOFF_MS), ITV_PIN_FREEZE_MS: String(FREEZE_MS)
    }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  const timer = setTimeout(() => reject(new Error('companion did not start:\n' + logs)), 15000);
  const onData = chunk => {
    logs += chunk;
    const started = logs.match(/companion on port (\d+)\r?\n/);
    if (started) { PORT = Number(started[1]); clearTimeout(timer); resolve(); }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('exit', code => { clearTimeout(timer); reject(new Error('companion exited ' + code + ':\n' + logs)); });
});

after(() => {
  if (child && child.exitCode === null) child.kill();
  try { fs.rmSync(stateDir, { recursive: true, force: true }); } catch (_) {}
});

function request(route, { from = '127.0.0.1', host, pin, parent, method = 'GET', body: payload } = {}) {
  return new Promise((resolve, reject) => {
    const headers = { Host: host || ('127.0.0.1:' + PORT) };
    if (pin) headers['X-Studio-Pin'] = pin;
    if (parent) headers['X-Parent-Pin'] = parent;
    if (method === 'POST') { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(JSON.stringify(payload || {})); }
    const req = http.request({ host: '127.0.0.1', port: PORT, localAddress: from, path: route, method, headers, agent: false }, res => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', c => { body += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(body); } catch (_) {}
        resolve({ status: res.statusCode, retryAfter: res.headers['retry-after'], json });
      });
    });
    req.on('error', reject);
    req.setTimeout(8000, () => req.destroy(new Error('timeout ' + route)));
    req.end(method === 'POST' ? JSON.stringify(payload || {}) : undefined);
  });
}
const lan = n => '127.0.0.' + n;
const state = (from, pin) => request('/api/remote/settings', { from, pin });
let globalFails = 0;
async function wrong(from, pin) {
  const r = await state(from, pin);
  assert.equal(r.status, 401, 'wrong PIN from ' + from + ' should be 401, got ' + r.status);
  globalFails++;
  return r;
}

test('source: constant-time pairing compare and async parent-PIN scrypt', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server', 'companion.js'), 'utf8');
  const requirePin = src.slice(src.indexOf('  function requirePin(req)'), src.indexOf('  function cleanStr('));
  assert.match(requirePin, /safeEqualStr\(provided, studioPin\)/);
  assert.doesNotMatch(requirePin, /provided !== studioPin/);
  const matches = src.slice(src.indexOf('function pinMatches('), src.indexOf('function parentError('));
  assert.match(matches, /crypto\.scrypt\(/);
  assert.doesNotMatch(matches, /scryptSync/);
});

test('Host header: rebinding names get 403, loopback, IP literals and LAN names pass', async () => {
  await ready;
  for (const host of ['evil.example.com', 'lgwebostv.attacker.com:' + PORT, 'rebind.127.0.0.1.nip.io'])
    assert.equal((await request('/api/health', { host })).status, 403, host);
  for (const host of ['localhost:' + PORT, '127.0.0.1:' + PORT, '[::1]:' + PORT, '203.0.113.50:8085',
    'lgwebostv', 'tv.lan:8085', 'LGwebOSTV.local', os.hostname()])
    assert.equal((await request('/api/health', { host })).status, 200, host);
  // The loopback launcher still bypasses the pairing PIN.
  assert.equal((await state('127.0.0.1')).status, 200);
  // A LAN peer still needs the PIN.
  assert.equal((await state(lan(2))).status, 401);
});

test('per-IP exponential back-off, and a repeated stale PIN is not a new guess', async () => {
  await ready;
  const ip = lan(3);
  await wrong(ip, '1111');
  await wrong(ip, '1112');
  await wrong(ip, '1113');                          // 3rd distinct failure: 1x back-off
  let r = await state(ip, PAIR_PIN);
  assert.equal(r.status, 429, 'correct PIN is refused during back-off');
  assert.ok(Number(r.retryAfter) >= 1, 'Retry-After header');
  await sleep(BACKOFF_MS + 120);
  await wrong(ip, '1114');                          // 4th: back-off doubles
  await sleep(BACKOFF_MS + 120);
  r = await state(ip, PAIR_PIN);
  assert.equal(r.status, 429, 'back-off doubled after the next failure');
  await sleep(BACKOFF_MS + 200);
  assert.equal((await state(ip, PAIR_PIN)).status, 200, 'correct PIN works once back-off ends');

  const stale = lan(4);
  await wrong(stale, '9999');
  for (let i = 0; i < 4; i++) assert.equal((await state(stale, '9999')).status, 401, 'stale PIN repeat ' + i);
  assert.equal((await state(stale, PAIR_PIN)).status, 200, 'repeating one stale PIN does not trigger back-off');
});

test('parent PIN uses the same guard and still verifies', async () => {
  await ready;
  const ip = lan(5);
  let r = await request('/api/parent/verify', { from: ip, method: 'POST', pin: PAIR_PIN, parent: '0000' });
  assert.equal(r.status, 403);
  assert.equal(r.json && r.json.code, 'PARENT_PIN_INVALID');
  globalFails++;
  r = await request('/api/parent/verify', { from: ip, method: 'POST', pin: PAIR_PIN, parent: PARENT_PIN });
  assert.equal(r.status, 200, JSON.stringify(r.json));
});

test('global freeze across source addresses, then the correct PIN works again', async () => {
  await ready;
  assert.ok(globalFails < 10, 'earlier tests left room before the freeze');
  let n = 10;
  while (globalFails < 9) await wrong(lan(n++), String(5000 + n));
  // The 10th network-wide failure freezes every PIN check, from any address.
  await wrong(lan(n++), '6000');
  assert.match(logs, /\[pin\] 10 wrong PINs/, 'freeze is logged');
  const fresh = lan(40);
  let r = await state(fresh, PAIR_PIN);
  assert.equal(r.status, 429, 'correct PIN from a new address is refused while frozen');
  assert.ok(Number(r.retryAfter) >= 1 && Number(r.retryAfter) <= Math.ceil(FREEZE_MS / 1000));
  r = await request('/api/parent/verify', { from: lan(41), method: 'POST', pin: PAIR_PIN, parent: PARENT_PIN });
  assert.equal(r.status, 429, 'parent PIN checks are frozen too');
  assert.equal((await state('127.0.0.1')).status, 200, 'the TV itself is never frozen');
  r = await request('/api/parent/verify', { method: 'POST', parent: PARENT_PIN });
  assert.equal(r.status, 200, 'loopback parent PIN still verifies during the freeze');
  await sleep(FREEZE_MS + 200);
  assert.equal((await state(lan(42), PAIR_PIN)).status, 200, 'correct PIN works after the freeze ends');
  assert.equal((await state(fresh, PAIR_PIN)).status, 200);
});

// ── One-tap pairing ──
function launcherEvents() {
  // The launcher's own event stream, from the TV itself.
  const seen = [];
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: '/api/audio/events?client=launcher&launcherRev=' + 'a'.repeat(20), headers: { Host: '127.0.0.1:' + PORT }, agent: false }, res => {
      let buf = '';
      res.setEncoding('utf8');
      res.on('data', c => {
        buf += c;
        for (let i; (i = buf.indexOf('\n\n')) >= 0; buf = buf.slice(i + 2)) {
          const m = /^data: (.*)$/m.exec(buf.slice(0, i));
          if (m) { try { seen.push(JSON.parse(m[1])); } catch (_) {} }
        }
      });
      resolve({ seen, close: () => req.destroy(), wait: async act => { for (let t = 0; t < 40; t++) { const e = seen.filter(x => x.action === act).pop(); if (e) return e.payload; await sleep(50); } return null; } });
    });
    req.on('error', reject); req.end();
  });
}
const ask = (from, name) => request('/api/pair/request', { from, method: 'POST', body: { name } });
const answer = (from, ticket) => request('/api/pair/status?ticket=' + ticket, { from });
const proofFor = (key, nonce, id, ip) => crypto.createHmac('sha256', key).update('itv-pair-1|' + nonce + '|' + id + '|' + ip).digest('hex');

test('one-tap pairing: only the TV approves, only the phone that asked gets the PIN, once', async () => {
  await ready; await sleep(FREEZE_MS + 200);
  const tv = await launcherEvents();
  try {
    assert.equal((await ask('127.0.0.1', 'x')).status, 403, 'the TV cannot ask itself');
    const a = await ask(lan(60), 'Galaxy <b>S24</b>');
    assert.equal(a.status, 200); assert.equal(a.json.awake, true); assert.equal(a.json.approve, true);
    assert.match(a.json.ticket, /^[a-f0-9]{32}$/);
    const shown = await tv.wait('pair-request');
    assert.ok(shown && shown.id !== a.json.ticket, 'the dialog must not carry the ticket');
    assert.equal(shown.name, 'Galaxy bS24b');
    assert.ok(!JSON.stringify(tv.seen).includes(PAIR_PIN), 'the PIN must not travel in events');
    assert.equal((await answer(lan(60), a.json.ticket)).json.state, 'pending');
    // Another phone cannot jump in, answer, or use the ticket.
    assert.equal((await ask(lan(61), 'other')).status, 409);
    assert.equal((await request('/api/pair/decide', { from: lan(60), method: 'POST', body: { id: shown.id, allow: true } })).status, 403);
    assert.equal((await answer(lan(61), a.json.ticket)).json.state, 'expired');
    assert.equal((await request('/api/pair/decide', { method: 'POST', body: { id: 'f'.repeat(16), allow: true } })).status, 410);
    assert.equal((await request('/api/pair/decide', { method: 'POST', body: { id: shown.id, allow: true } })).status, 200);
    assert.equal((await answer(lan(61), a.json.ticket)).json.pin, undefined, 'another address never gets the PIN');
    const ok = await answer(lan(60), a.json.ticket);
    assert.equal(ok.json.state, 'approved'); assert.equal(ok.json.pin, PAIR_PIN); assert.match(ok.json.key, /^[a-f0-9]{32}$/);
    assert.equal((await answer(lan(60), a.json.ticket)).json.state, 'expired', 'handed over once');
  } finally { tv.close(); }
});

test('one-tap pairing: a declined phone waits, the others do not', async () => {
  const tv = await launcherEvents();
  try {
    const a = await ask(lan(62), 'A');
    const shown = await tv.wait('pair-request');
    await request('/api/pair/decide', { method: 'POST', body: { id: shown.id, allow: false } });
    const r = await answer(lan(62), a.json.ticket);
    assert.equal(r.json.state, 'denied'); assert.equal(r.json.pin, undefined);
    assert.equal((await ask(lan(62), 'A')).status, 429);
    assert.equal((await ask(lan(63), 'B')).status, 200);
  } finally { tv.close(); }
});

test('the TV Remote page, its words and its fonts are served apart, compressed and cacheable', async () => {
  const get = (route, headers = {}) => new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: PORT, path: route, headers, agent: false }, res => {
      const parts = [];
      res.on('data', c => parts.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts) }));
    }).on('error', reject);
  });
  const gunzip = require('node:zlib').gunzipSync, zip = { 'Accept-Encoding': 'gzip' };
  const page = await get('/customize', zip), html = gunzip(page.body).toString();
  assert.ok(page.body.length < 135000, 'the page is ' + page.body.length + ' bytes compressed');
  const base = /id="words" data-src="(\/customize\/words\/[0-9a-f]{12}\/)"><\/script>/.exec(html)[1];
  assert.ok(!html.includes('font/woff2;base64'));
  const rows = /id="words">\r?\n([\s\S]*?)<\/script>/.exec(fs.readFileSync(path.join(ROOT, 'server/customize.html'), 'utf8'))[1].trim().split(/\r?\n/);
  const langs = ['ar', 'en', 'fr', 'tr', 'ur', 'id', 'bn', 'ms', 'ru', 'de', 'zh', 'es', 'fa', 'hi', 'sw'];
  await Promise.all(langs.slice(1).map(async (lang, i) => {
    const r = await get(base + lang + '.js', zip);
    assert.equal(r.status, 200); assert.match(r.headers['cache-control'], /immutable/); assert.match(r.headers['content-type'], /^text\/javascript/);
    let got;
    new Function('itvWords', gunzip(r.body).toString())((code, text) => { got = [code, text]; });
    assert.deepEqual(got, [lang, rows.map(l => l.split('|')).map(c => c[0] + '|' + c[i + 1]).join('\n')]);
  }));
  const plain = await get(base + 'en.js');
  assert.equal(plain.headers['content-encoding'], undefined);
  assert.equal((await get(base + 'en.js', { 'If-None-Match': plain.headers.etag })).status, 304);
  const old = await get('/customize/words/000000000000/en.js');
  assert.equal(old.headers['cache-control'], 'no-cache', 'a page from before an update gets words, but does not keep them');
  assert.deepEqual(old.body, plain.body);
  assert.equal((await get(base + 'xx.js')).status, 404);
  const fonts = html.match(/\/customize\/assets\/[\w-]+\.woff2/g);
  assert.equal(new Set(fonts).size, 5);
  for (const f of new Set(fonts)) {
    const r = await get(f);
    assert.equal(r.status, 200); assert.equal(r.headers['content-type'], 'font/woff2'); assert.equal(r.body.toString('latin1', 0, 4), 'wOF2');
  }
  assert.equal((await get('/customize/assets/..%2fcompanion.js')).status, 404);
});

test('a TV proves itself with the pairing key, which needs the PIN; the proof covers the address', async () => {
  assert.equal((await request('/api/pair/key', { from: lan(64) })).status, 401);
  const key = (await request('/api/pair/key', { from: lan(64), pin: PAIR_PIN })).json.key;
  const nonce = crypto.randomBytes(16).toString('hex');
  const p = (await request('/api/pair/prove?nonce=' + nonce, { from: lan(64) })).json;
  assert.equal(p.proof, proofFor(key, nonce, p.deviceId, '127.0.0.1'));
  assert.notEqual(p.proof, proofFor(key, nonce, p.deviceId, '192.0.2.9'), 'relayed from another address');
  assert.equal((await request('/api/pair/prove?nonce=short', { from: lan(64) })).status, 400);
  const h = (await request('/api/health', { from: lan(64) })).json;
  assert.equal(h.pair, 1); assert.equal(typeof h.name, 'string'); assert.ok(!JSON.stringify(h).includes(key));
});

test('pairing without asking is off by default, needs the PIN to change, and stays inside the home network', async () => {
  const quiet = from => request('/api/pair/request', { from, method: 'POST', body: { name: 'A', silent: true } });
  const off = await quiet(lan(70));
  assert.deepEqual(off.json, { ok: true, state: 'ask' }, 'off: no PIN, no ticket, no dialog');
  assert.equal((await request('/api/pair/auto', { from: lan(70), method: 'POST', body: { auto: true } })).status, 401);
  assert.equal((await request('/api/pair/auto', { from: lan(70), pin: PAIR_PIN, method: 'POST', body: { auto: true } })).status, 403, 'Safe Mode needs the parent PIN');
  assert.equal((await quiet(lan(70))).json.pin, undefined);
  const on = await request('/api/pair/auto', { from: lan(70), pin: PAIR_PIN, parent: PARENT_PIN, method: 'POST', body: { auto: true } });
  assert.deepEqual(on.json, { ok: true, auto: true });
  const r = await quiet(lan(71));
  assert.equal(r.json.state, 'approved'); assert.equal(r.json.pin, PAIR_PIN); assert.match(r.json.key, /^[a-f0-9]{32}$/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(stateDir, 'pair-auto.json'), 'utf8')).auto, true, 'kept after a restart');
  const src = fs.readFileSync(path.join(ROOT, 'server', 'companion.js'), 'utf8');
  const home = eval('(' + /const homeAddress = (ip => [^;]+);/.exec(src)[1] + ')');
  assert.ok(home('192.0.2.1') === false && home('172.32.0.1') === false && home('172.' + '20.0.1') && home('fe80::1'));
  await request('/api/pair/auto', { from: lan(70), pin: PAIR_PIN, parent: PARENT_PIN, method: 'POST', body: { auto: false } });
  assert.equal((await quiet(lan(71))).json.state, 'ask');
});
