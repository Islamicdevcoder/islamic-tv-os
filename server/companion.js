'use strict';

// webOS 5 (Node v8.12) compatibility layer — activates only on Node < 10.
(function initNodeCompat() {
  var nodeMajor = Number(String(process.versions && process.versions.node || '0').split('.')[0]) || 0;
  var utilMod = require('util');
  var fsMod = require('fs');
  var pathMod = require('path');
  var urlMod = require('url');
  var httpMod = require('http');
  var httpsMod = require('https');
  if (typeof global.URL === 'undefined' && urlMod.URL) global.URL = urlMod.URL;
  if (typeof global.URLSearchParams === 'undefined' && urlMod.URLSearchParams) global.URLSearchParams = urlMod.URLSearchParams;
  if (typeof Object.fromEntries !== 'function') {
    Object.fromEntries = function fromEntries(entries) {
      var obj = {};
      for (var pair of entries) obj[pair[0]] = pair[1];
      return obj;
    };
  }
  if (typeof Promise.allSettled !== 'function') {
    Promise.allSettled = function allSettled(promises) {
      return Promise.all(Array.from(promises).map(function (p) {
        return Promise.resolve(p).then(
          function (value) { return { status: 'fulfilled', value: value }; },
          function (reason) { return { status: 'rejected', reason: reason }; }
        );
      }));
    };
  }
  if (nodeMajor > 0 && nodeMajor < 10) {
    var origMkdirSync = fsMod.mkdirSync;
    var mkdirpSync = function (dir, mode) {
      try { origMkdirSync(dir, mode); } catch (err) {
        if (err && err.code === 'EEXIST') return;
        if (err && err.code === 'ENOENT') {
          var parent = pathMod.dirname(dir);
          if (parent && parent !== dir) {
            mkdirpSync(parent, mode);
            origMkdirSync(dir, mode);
            return;
          }
        }
        throw err;
      }
    };
    fsMod.mkdirSync = function mkdirSyncCompat(target, opts) {
      if (opts && typeof opts === 'object') {
        return opts.recursive ? mkdirpSync(target, opts.mode) : origMkdirSync(target, opts.mode);
      }
      return origMkdirSync(target, opts);
    };
    [httpMod, httpsMod].forEach(function (mod) {
      ['request', 'get'].forEach(function (fn) {
        var orig = mod[fn];
        mod[fn] = function compatHttpCall(a, b, c) {
          if ((typeof a === 'string' || (a && typeof a.href === 'string')) && b && typeof b === 'object') {
            var parsed = urlMod.parse(typeof a === 'string' ? a : a.href);
            var merged = Object.assign({
              protocol: parsed.protocol,
              hostname: parsed.hostname,
              port: parsed.port,
              path: parsed.path,
              auth: parsed.auth
            }, b);
            return orig.call(mod, merged, c);
          }
          return orig.apply(mod, arguments);
        };
      });
    });
  }
  if (!fsMod.promises) {
    var pOpen = utilMod.promisify(fsMod.open);
    var pClose = utilMod.promisify(fsMod.close);
    var pFstat = utilMod.promisify(fsMod.fstat);
    var pFsync = utilMod.promisify(fsMod.fsync);
    var pWrite = utilMod.promisify(fsMod.write);
    var pRead = utilMod.promisify(fsMod.read);
    var pReaddir = utilMod.promisify(fsMod.readdir);
    var pLstat = utilMod.promisify(fsMod.lstat);
    fsMod.promises = {
      access: utilMod.promisify(fsMod.access),
      copyFile: utilMod.promisify(fsMod.copyFile),
      lstat: pLstat,
      stat: utilMod.promisify(fsMod.stat),
      readFile: utilMod.promisify(fsMod.readFile),
      writeFile: utilMod.promisify(fsMod.writeFile),
      rename: utilMod.promisify(fsMod.rename),
      rmdir: utilMod.promisify(fsMod.rmdir),
      unlink: utilMod.promisify(fsMod.unlink),
      chmod: utilMod.promisify(fsMod.chmod),
      mkdir: function mkdirCompat(target, opts) {
        return new Promise(function (resolve, reject) {
          try { fsMod.mkdirSync(target, opts); resolve(); } catch (err) { reject(err); }
        });
      },
      readdir: function readdirCompat(target, opts) {
        if (opts && opts.withFileTypes) {
          return pReaddir(target).then(function (names) {
            return Promise.all(names.map(function (name) {
              return pLstat(pathMod.join(target, name)).then(function (st) {
                return {
                  name: name,
                  isDirectory: function () { return st.isDirectory(); },
                  isFile: function () { return st.isFile(); },
                  isSymbolicLink: function () { return st.isSymbolicLink(); }
                };
              }, function () {
                return {
                  name: name,
                  isDirectory: function () { return false; },
                  isFile: function () { return false; },
                  isSymbolicLink: function () { return false; }
                };
              });
            }));
          });
        }
        return pReaddir(target, opts);
      },
      open: function openCompat(target, flags, mode) {
        return pOpen(target, flags, mode).then(function (fd) {
          return {
            fd: fd,
            stat: function () { return pFstat(fd); },
            sync: function () { return pFsync(fd); },
            close: function () { return pClose(fd); },
            read: function (buf, off, len, pos) { return pRead(fd, buf, off, len, pos); },
            writeFile: function (data) {
              var buf = Buffer.isBuffer(data) ? data : Buffer.from(String(data));
              var pos = 0;
              var next = function () {
                if (pos >= buf.length) return Promise.resolve();
                return pWrite(fd, buf, pos, buf.length - pos, null).then(function (res) {
                  pos += (typeof res === 'number' ? res : res.bytesWritten);
                  return next();
                });
              };
              return next();
            }
          };
        });
      }
    };
  }
})();

const http = require('http');
const https = require('https');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const path = require('path');
const dgram = require('dgram');
const net = require('net');
const dns = require('dns');
const zlib = require('zlib');
const crypto = require('crypto');
const { execFile, execFileSync, spawn } = require('child_process');
const { URL, URLSearchParams } = require('url');
const data = require(fs.existsSync(path.join(__dirname, 'data.js')) ? './data.js' : '../app/js/data.js');
let PrayerLib = null;
try { PrayerLib = require(fs.existsSync(path.join(__dirname, 'prayer.js')) ? './prayer.js' : '../app/js/prayer.js'); } catch (_) {}
let createSmartHome = null;
try { createSmartHome = require('./smarthome.js'); } catch (_) {}
let OtaCtrl = null;
try { OtaCtrl = require('./ota.js'); } catch (_) {}
const COMPANION_VERSION = '6.7.3';
let SmartHomeCtrl = null;

function gzipAsync(buf, level) {
  return new Promise((resolve, reject) => {
    zlib.gzip(buf, { level: level == null ? 6 : level }, (err, out) => err ? reject(err) : resolve(out));
  });
}
function acceptsGzip(req) {
  const ae = req && req.headers && req.headers['accept-encoding'];
  if (typeof ae !== 'string' || !ae) return false;
  let foundGzip = false;
  let maxQ = 0;
  let explicitlyForbidden = false;
  const parts = ae.split(',');
  for (let i = 0; i < parts.length; i++) {
    const raw = parts[i].trim();
    if (!raw) continue;
    const segs = raw.split(';');
    const coding = segs[0].trim().toLowerCase();
    if (coding !== 'gzip') continue;
    foundGzip = true;
    let q = 1;
    for (let j = 1; j < segs.length; j++) {
      const param = segs[j].trim();
      const eq = param.indexOf('=');
      if (eq === -1) continue;
      if (param.slice(0, eq).trim().toLowerCase() === 'q') {
        const valStr = param.slice(eq + 1).trim();
        const val = Number(valStr);
        q = (valStr !== '' && Number.isFinite(val) && val >= 0 && val <= 1) ? val : 0;
      }
    }
    if (q === 0) explicitlyForbidden = true;
    else if (q > maxQ) maxQ = q;
  }
  return foundGzip && !explicitlyForbidden && maxQ > 0;
}
function etagMatches(req, etag) {
  const inm = req && req.headers && req.headers['if-none-match'];
  if (!inm || !etag) return false;
  const clean = String(etag).replace(/^W\//, '');
  return String(inm).split(',').some(part => {
    const t = part.trim();
    return t === '*' || t === etag || t.replace(/^W\//, '') === clean;
  });
}
function sha1Etag(buf) {
  return '"' + crypto.createHash('sha1').update(buf).digest('base64').replace(/[+/=]/g, '').slice(0, 16) + '"';
}
function stripSecrets(obj) {
  return JSON.parse(JSON.stringify(obj, (key, value) =>
    ['safePin', 'safePinHash', 'pinHash', 'parentPin', '__proto__', 'constructor', 'prototype'].includes(key) ? undefined : value));
}

let netIdCache = null;
let netIdAt = 0;
function getNetIdentity() {
  const now = Date.now();
  if (netIdCache && now - netIdAt < 30000) return netIdCache;
  let ip = '';
  let mac = '';
  try {
    const ifaces = os.networkInterfaces();
    const candidates = [];
    for (const list of Object.values(ifaces)) {
      if (!Array.isArray(list)) continue;
      for (const addr of list) {
        if (addr && addr.family === 'IPv4' && !addr.internal && addr.address) {
          candidates.push(addr);
        }
      }
    }
    const preferred = candidates.find(a => a.address.startsWith('192.168.') || a.address.startsWith('10.') || a.address.startsWith('172.'));
    const chosen = preferred || candidates[0] || null;
    if (chosen) {
      ip = chosen.address;
      if (chosen.mac && chosen.mac !== '00:00:00:00:00:00') mac = chosen.mac.toLowerCase();
    }
    if (!mac) {
      for (const list of Object.values(ifaces)) {
        for (const iface of list || []) {
          if (iface && !iface.internal && iface.mac && iface.mac !== '00:00:00:00:00:00') {
            mac = iface.mac.toLowerCase();
            break;
          }
        }
        if (mac) break;
      }
    }
  } catch (_) {}
  netIdCache = { ip, mac };
  netIdAt = now;
  return netIdCache;
}

// ITV_STATE_DIR keeps all state in one folder (used by tools/qa_companion_auth.js on a temporary directory).
const STATE_DIR_OVERRIDE = process.env.ITV_STATE_DIR ? path.resolve(process.env.ITV_STATE_DIR) : '';
let cacheDir = STATE_DIR_OVERRIDE ? path.join(STATE_DIR_OVERRIDE, 'cache')
  : process.platform === 'win32' ? path.join(__dirname, '..', '.cache') : '/tmp/islamic-tv-cache';
if (!STATE_DIR_OVERRIDE && process.platform !== 'win32') {
  try {
    fs.mkdirSync('/var/lib/islamic-tv/cache', { recursive: true });
    cacheDir = '/var/lib/islamic-tv/cache';
  } catch (_) {
    cacheDir = '/tmp/islamic-tv-cache';
  }
}
const storageDir = STATE_DIR_OVERRIDE ? STATE_DIR_OVERRIDE
  : process.platform !== 'win32' && fs.existsSync('/var/lib/islamic-tv') ? '/var/lib/islamic-tv' : cacheDir;
if (STATE_DIR_OVERRIDE) { try { fs.mkdirSync(cacheDir, { recursive: true }); } catch (_) {} }

// Every console line gets a local timestamp and is also kept under the state dir
// (two files of about 256 KB), because the /tmp log is lost on every reboot.
const CompanionLog = (() => {
  const util = require('util');
  const MAX_BYTES = 256 * 1024;
  const file = path.join(storageDir, 'logs', 'companion.log');
  let ready = false, size = 0, buffer = [], flushing = false, timer = null;
  if (process.env.ITV_LOG_FILE !== '0') {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      ready = true;
      size = fs.statSync(file).size;
    } catch (err) {
      if (!err || err.code !== 'ENOENT') ready = false;
    }
  }
  const pad = n => String(n).padStart(2, '0');
  function stamp(d = new Date()) {
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  let inFlight = '';
  function take() {
    const text = buffer.join('');
    buffer = [];
    const bytes = Buffer.byteLength(text);
    if (size + bytes > MAX_BYTES) {
      try { fs.renameSync(file, file + '.1'); }
      catch (_) { try { fs.truncateSync(file, 0); } catch (__) {} }  // never grow past the cap
      size = 0;
    }
    size += bytes;
    return text;
  }
  function flush() {
    timer = null;
    if (flushing || !buffer.length) return;
    flushing = true;
    inFlight = take();
    fs.appendFile(file, inFlight, { mode: 0o600 }, () => {
      flushing = false;
      inFlight = '';
      if (buffer.length) schedule();
    });
  }
  function schedule() {
    if (timer) return;
    timer = setTimeout(flush, 250);
    if (timer.unref) timer.unref();
  }
  // On exit an async append may never land: write it again (a duplicate beats a lost line).
  function flushSync() {
    if (!ready || (!buffer.length && !inFlight)) return;
    const text = inFlight + (buffer.length ? take() : '');
    inFlight = '';
    try { fs.appendFileSync(file, text, { mode: 0o600 }); } catch (_) {}
  }
  for (const level of ['log', 'info', 'warn', 'error']) {
    const original = console[level].bind(console);
    console[level] = (...args) => {
      const line = stamp() + ' ' + util.format(...args);
      original(line);
      if (!ready) return;
      buffer.push(line + '\n');
      if (buffer.length > 4000) buffer.splice(0, buffer.length - 4000);
      schedule();
    };
  }
  process.on('exit', flushSync);
  return { file, stamp, flushSync };
})();

function readStored(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(storageDir, name), 'utf8')); }
  catch (err) { if (err.code === 'ENOENT') return fallback; throw err; }
}

const pendingPersistMap = new Map();
let persistSeq = 0;
function persist(name, value) {
  const prev = pendingPersistMap.get(name) || Promise.resolve();
  const job = prev.then(async () => {
    const file = path.join(storageDir, name);
    const tmp = file + '.' + process.pid + '.' + (++persistSeq) + '.tmp';
    try {
      await fsp.writeFile(tmp, value, { mode: 0o600 });
      await fsp.rename(tmp, file);
    } catch (err) {
      await fsp.unlink(tmp).catch(() => {});
      throw err;
    }
  });
  const settled = job.catch(err => {
    console.warn('[persist] failed ' + name + ':', err && err.message);
  });
  pendingPersistMap.set(name, settled);
  settled.then(() => {
    if (pendingPersistMap.get(name) === settled) pendingPersistMap.delete(name);
  });
  return job;
}
async function drainPersists(timeoutMs) {
  const ms = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : 3000;
  const deadline = Date.now() + ms;
  while (pendingPersistMap.size > 0) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    const pendingNow = Array.from(pendingPersistMap.values());
    let timer = null;
    await Promise.race([
      Promise.allSettled(pendingNow),
      new Promise(resolve => {
        timer = setTimeout(resolve, remaining);
        if (timer.unref) timer.unref();
      })
    ]);
    if (timer) clearTimeout(timer);
  }
}

function getFreeDiskMB(dir) {
  if (process.platform === 'win32') return 2048;
  try {
    const out = execFileSync('/bin/df', ['-k', dir], { encoding: 'utf8', timeout: 2000 });
    const lines = out.trim().split('\n');
    const parts = (lines[lines.length - 1] || '').trim().split(/\s+/);
    const availKb = Number(parts[3]);
    if (Number.isFinite(availKb) && availKb > 0) return Math.floor(availKb / 1024);
  } catch (_) {}
  return 250;
}
const initialFreeMB = getFreeDiskMB(cacheDir);
let cachedFreeMB = initialFreeMB;
let cachedFreeAt = Date.now();
let freeDiskPending = null;
function refreshFreeDiskMB(dir) {
  if (freeDiskPending) return freeDiskPending;
  if (process.platform === 'win32') {
    cachedFreeMB = 2048;
    cachedFreeAt = Date.now();
    return Promise.resolve(2048);
  }
  freeDiskPending = (async () => {
    if (typeof fsp.statfs === 'function') {
      try {
        const stat = await fsp.statfs(dir);
        const mb = Math.floor((stat.bavail * stat.bsize) / 1048576);
        if (Number.isFinite(mb) && mb >= 0) {
          cachedFreeMB = mb;
          cachedFreeAt = Date.now();
          return cachedFreeMB;
        }
      } catch (_) {}
    }
    return new Promise(resolve => {
      execFile('/bin/df', ['-k', dir], { encoding: 'utf8', timeout: 2000 }, (err, out) => {
        if (!err && out) {
          const lines = out.trim().split('\n');
          const parts = (lines[lines.length - 1] || '').trim().split(/\s+/);
          const availKb = Number(parts[3]);
          if (Number.isFinite(availKb) && availKb > 0) {
            cachedFreeMB = Math.floor(availKb / 1024);
            cachedFreeAt = Date.now();
          }
        }
        resolve(cachedFreeMB);
      });
    });
  })();
  freeDiskPending.then(
    () => { freeDiskPending = null; },
    () => { freeDiskPending = null; }
  );
  return freeDiskPending;
}
function getFreeDiskMBAsync(dir) {
  const now = Date.now();
  if (now - cachedFreeAt < 60000) return Promise.resolve(cachedFreeMB);
  if (process.platform === 'win32') { cachedFreeMB = 2048; cachedFreeAt = now; return Promise.resolve(2048); }
  refreshFreeDiskMB(dir).catch(() => {});
  return Promise.resolve(cachedFreeMB);
}
// Existing cache bytes are already excluded from free space at startup.
const budget = 220 * 1000 * 1000;
const FREE_RESERVE = 110 * 1024 * 1024;
const OFFLINE_PREFIX = 'itv-offline-';
const MEM_BUDGET = 6 * 1024 * 1024;
const PRUNE_INTERVAL_MS = 30000;
const COLD_FAIL_BACKOFF_MS = 60000;
// Preserve case-insensitive substring and spelling variants without literal names.
const BLOCKED_AUDIO_RE = /(?:\u0061\u006c?\u0061\u0066\u0061\u0073\u0079|\u0061\u0066\u0061\u0073[\u0069\u0079]|\u006d\u0069\u0073\u0068\u0061\u0072[\u0069\u0079]|\u0645\u0634\u0627\u0631\u064a|\u0627\u0644\u0639\u0641\u0627\u0633\u064a)/i;
const week = 7 * 24 * 60 * 60 * 1000;
const yearMs = 365 * 24 * 60 * 60 * 1000;
const upstream = 'https://newapi.hefzmoyaser.net';
const luna = '/usr/bin/luna-send';
const hasLuna = fs.existsSync(luna);

let cachedBacklight = null;
let cachedBacklightAt = 0;
let backlightRefreshPending = null;

const httpAgent = new http.Agent({ keepAlive: true, maxSockets: 12, keepAliveMsecs: 15000 });
const httpsAgent = new https.Agent({ keepAlive: true, maxSockets: 12, keepAliveMsecs: 15000 });

const pending = new Map();
const coldFailUntil = new Map();
const memCache = new Map();
let memBytes = 0;

const diskFileSizes = new Map();
let diskBytes = 0;
let lastPruneAt = 0;
let pruneRunning = null;
let writeSeq = 0;

let offlineMushafCachedPages = 0;
const offlineTafsirAyahCounts = new Int16Array(115);
const offlineTafsirCompleted = new Set();

function recomputeOfflineCountersFromDisk() {
  let mPages = 0;
  for (let p = 1; p <= 604; p++) {
    if (diskFileSizes.has(OFFLINE_PREFIX + 'image-' + p) && diskFileSizes.has(OFFLINE_PREFIX + 'page-v2-' + p)) mPages++;
  }
  offlineMushafCachedPages = mPages;
  offlineTafsirAyahCounts.fill(0);
  offlineTafsirCompleted.clear();
  const tafsirPrefix = OFFLINE_PREFIX + 'tafsir-';
  for (const name of diskFileSizes.keys()) {
    if (!name.startsWith(tafsirPrefix)) continue;
    const rest = name.slice(tafsirPrefix.length);
    const dash = rest.indexOf('-');
    if (dash <= 0) continue;
    const s = Number(rest.slice(0, dash));
    const a = Number(rest.slice(dash + 1));
    const surah = Number.isInteger(s) && s >= 1 && s <= 114 ? data.getSurahByNumber(s) : null;
    if (surah && Number.isInteger(a) && a >= 1 && a <= surah.ayahs) {
      offlineTafsirAyahCounts[s]++;
    }
  }
  for (let s = 1; s <= 114; s++) {
    const surah = data.getSurahByNumber(s);
    if (surah && offlineTafsirAyahCounts[s] >= surah.ayahs) offlineTafsirCompleted.add(s);
  }
}

function onOfflineFileRecorded(name) {
  const imgPrefix = OFFLINE_PREFIX + 'image-';
  const pagePrefix = OFFLINE_PREFIX + 'page-v2-';
  const tafsirPrefix = OFFLINE_PREFIX + 'tafsir-';
  if (name.startsWith(imgPrefix)) {
    const p = Number(name.slice(imgPrefix.length));
    if (Number.isInteger(p) && p >= 1 && p <= 604 && diskFileSizes.has(pagePrefix + p)) {
      offlineMushafCachedPages++;
    }
  } else if (name.startsWith(pagePrefix)) {
    const p = Number(name.slice(pagePrefix.length));
    if (Number.isInteger(p) && p >= 1 && p <= 604 && diskFileSizes.has(imgPrefix + p)) {
      offlineMushafCachedPages++;
    }
  } else if (name.startsWith(tafsirPrefix)) {
    const rest = name.slice(tafsirPrefix.length);
    const dash = rest.indexOf('-');
    if (dash > 0) {
      const s = Number(rest.slice(0, dash));
      const a = Number(rest.slice(dash + 1));
      const surah = Number.isInteger(s) && s >= 1 && s <= 114 ? data.getSurahByNumber(s) : null;
      if (surah && Number.isInteger(a) && a >= 1 && a <= surah.ayahs) {
        offlineTafsirAyahCounts[s]++;
        if (offlineTafsirAyahCounts[s] >= surah.ayahs) offlineTafsirCompleted.add(s);
      }
    }
  }
}

fs.mkdirSync(cacheDir, { recursive: true });

function memGet(key) {
  const entry = memCache.get(key);
  if (!entry) return null;
  memCache.delete(key);
  memCache.set(key, entry);
  return entry;
}

function memSet(key, value, bytes, at, ttl) {
  const prev = memCache.get(key);
  if (prev) {
    memBytes -= prev.bytes;
    memCache.delete(key);
  }
  if (bytes > MEM_BUDGET) return;
  memCache.set(key, { value, bytes, at, ttl, nextRetry: 0 });
  memBytes += bytes;
  while (memBytes > MEM_BUDGET && memCache.size > 0) {
    const oldestKey = memCache.keys().next().value;
    const oldest = memCache.get(oldestKey);
    memCache.delete(oldestKey);
    memBytes -= oldest.bytes;
  }
}

async function prune(bytesNeeded) {
  if (pruneRunning) return pruneRunning;
  pruneRunning = (async () => {
    try {
      const names = await fsp.readdir(cacheDir);
      const eligible = [];
      for (const name of names) {
        if (!name.startsWith('itv-') || name.endsWith('.part')) continue;
        eligible.push(name);
      }
      const files = [];
      let cursor = 0;
      const concurrency = Math.min(16, eligible.length);
      const workers = [];
      for (let w = 0; w < concurrency; w++) {
        workers.push((async () => {
          while (cursor < eligible.length) {
            const name = eligible[cursor++];
            const file = path.join(cacheDir, name);
            try {
              const stat = await fsp.lstat(file);
              if (stat.isFile()) {
                files.push({ name, file, size: stat.size, age: stat.mtimeMs });
              }
            } catch (_) { /* File disappeared concurrently. */ }
          }
        })());
      }
      await Promise.all(workers);
      files.sort((a, b) => a.age - b.age);
      diskFileSizes.clear();
      let used = 0;
      for (const item of files) {
        diskFileSizes.set(item.name, item.size);
        used += item.size;
      }
      let projected = used + (bytesNeeded || 0);
      for (const item of files) {
        if (projected <= budget) break;
        // Never prune explicitly downloaded Offline Mushaf pages/images during ordinary cache cleanup.
        if (item.name.startsWith(OFFLINE_PREFIX)) continue;
        try {
          await fsp.unlink(item.file);
          diskFileSizes.delete(item.name);
          used -= item.size;
          projected -= item.size;
        } catch (_) {}
      }
      const wasInitialPrune = !lastPruneAt;
      diskBytes = used;
      recomputeOfflineCountersFromDisk();
      lastPruneAt = Date.now();
      if (wasInitialPrune && typeof TvMedia !== 'undefined' && TvMedia && TvMedia.emitEvent) {
        TvMedia.emitEvent({ type: 'offline-ready', ts: Date.now() });
      }
    } catch (err) {
      console.warn('Cache prune:', err.message);
    } finally {
      pruneRunning = null;
    }
  })();
  return pruneRunning;
}

// Network requests run in parallel. One writer holds the disk reservation from
// the budget check through rename, so workers cannot spend the same free bytes.
let diskQueue = prune(0);
async function waitForInitialPrune(timeoutMs) {
  if (lastPruneAt) return;
  let timer = null;
  await Promise.race([
    diskQueue,
    new Promise(resolve => {
      timer = setTimeout(resolve, timeoutMs || 1500);
      if (timer.unref) timer.unref();
    })
  ]);
  if (timer) clearTimeout(timer);
}
async function freeBytes() {
  if (typeof fsp.statfs === 'function') {
    const stat = await fsp.statfs(cacheDir);
    return stat.bavail * stat.bsize;
  }
  return new Promise((resolve, reject) => {
    execFile('/bin/df', ['-Pk', cacheDir], { encoding: 'utf8', timeout: 2000 }, (err, out) => {
      if (err) return reject(err);
      const kb = Number(out.trim().split('\n').pop().trim().split(/\s+/)[3]);
      if (!Number.isFinite(kb)) return reject(new Error('Unable to check free space'));
      resolve(kb * 1024);
    });
  });
}

function writeCacheFile(key, buf, offline) {
  const job = diskQueue.then(async () => {
    const pinned = OFFLINE_PREFIX + key;
    const casual = 'itv-' + key;
    if (diskFileSizes.has(pinned)) return;
    const name = offline ? pinned : casual;
    const file = path.join(cacheDir, name);
    const tmp = file + '.' + process.pid + '.' + (++writeSeq) + '.part';
    const projected = () => diskBytes - (diskFileSizes.get(name) || 0) + buf.length;
    if (projected() > budget) await prune(buf.length + 1024 * 1024);
    else if (Date.now() - lastPruneAt >= PRUNE_INTERVAL_MS && projected() > budget * 0.9) await prune(0);
    const full = () => Object.assign(new Error('Cache budget or free-space reserve reached'), { code: 'ENOSPC' });
    if (projected() > budget || (await freeBytes()) < FREE_RESERVE + buf.length) throw full();
    try {
      const handle = await fsp.open(tmp, 'wx', 0o600);
      try {
        await handle.writeFile(buf);
        if (offline) await handle.sync();
      } finally { await handle.close(); }
      // Include filesystem block rounding and unrelated writes during the download.
      const remaining = await freeBytes();
      if (remaining < FREE_RESERVE) throw full();
      await fsp.rename(tmp, file);
      if (offline && process.platform !== 'win32') {
        const directory = await fsp.open(cacheDir, 'r');
        try { await directory.sync(); } finally { await directory.close(); }
      }
      cachedFreeMB = Math.floor(remaining / 1048576);
      cachedFreeAt = Date.now();
      const wasPresent = diskFileSizes.has(name);
      diskBytes = projected();
      diskFileSizes.set(name, buf.length);
      if (offline && !wasPresent) onOfflineFileRecorded(name);
      if (offline && diskFileSizes.has(casual)) {
        try {
          await fsp.unlink(path.join(cacheDir, casual));
          diskBytes -= diskFileSizes.get(casual);
          diskFileSizes.delete(casual);
        } catch (_) { /* The ordinary copy remains eligible for pruning. */ }
      }
    } catch (err) {
      await fsp.unlink(tmp).catch(() => {});
      throw err;
    }
  });
  diskQueue = job.catch(() => {});
  return job;
}

function refresh(key, ttl, loader, binary, fallback, noMem) {
  if (pending.has(key)) return pending.get(key);
  if (fallback === undefined) {
    const until = coldFailUntil.get(key);
    if (until) {
      if (Date.now() < until) return Promise.reject(new Error('Upstream backoff active'));
      coldFailUntil.delete(key);
    }
  }
  const work = (async () => {
    let value;
    try {
      value = await loader();
      coldFailUntil.delete(key);
    } catch (err) {
      if (fallback !== undefined) {
        const cur = memCache.get(key);
        if (cur && cur.value === fallback) cur.nextRetry = Date.now() + 30000;
        return fallback;
      }
      const now = Date.now();
      if (coldFailUntil.size > 500) {
        for (const [k, exp] of coldFailUntil) {
          if (exp <= now) coldFailUntil.delete(k);
        }
        while (coldFailUntil.size > 1000) coldFailUntil.delete(coldFailUntil.keys().next().value);
      }
      coldFailUntil.set(key, now + COLD_FAIL_BACKOFF_MS);
      throw err;
    }
    const buf = binary ? value : Buffer.from(JSON.stringify(value));
    if (!noMem) memSet(key, value, buf.length, Date.now(), ttl);
    if (buf.length <= budget) {
      writeCacheFile(key, buf, false).catch(err => console.warn('Cache write:', err.message));
    }
    return value;
  })();
  pending.set(key, work);
  work.then(
    () => pending.delete(key),
    () => pending.delete(key)
  );
  return work;
}

// 2-tier cache: 6 MB RAM LRU in front of async disk cache, with Stale-While-Revalidate (SWR).
async function cached(key, ttl, loader, binary, noMem, offline) {
  const pinned = OFFLINE_PREFIX + key;
  const casual = 'itv-' + key;
  if (offline) {
    if (!lastPruneAt) await diskQueue;
    const isPinned = diskFileSizes.has(pinned);
    if (isPinned) return;
    const file = path.join(cacheDir, casual);
    // Promote an existing cached copy, but never treat a RAM hit as a completed write.
    let value;
    try {
      const raw = await fsp.readFile(file);
      value = binary ? raw : JSON.parse(raw.toString());
    } catch (_) {
      value = await (pending.get(key) || loader());
    }
    await writeCacheFile(key, binary ? value : Buffer.from(JSON.stringify(value)), true);
    return;
  }
  let isPinned = lastPruneAt ? diskFileSizes.has(pinned) : false;
  const now = Date.now();

  // 1. RAM hit (<1ms, zero disk I/O, zero JSON.parse)
  if (!noMem) {
    const hit = memGet(key);
    if (hit) {
      if (!isPinned && now - hit.at >= ttl && (!hit.nextRetry || now >= hit.nextRetry) && !pending.has(key)) {
        refresh(key, ttl, loader, binary, hit.value, false).catch(() => {});
      }
      return hit.value;
    }
  }

  // 2. Deduplicate concurrent cold fetches
  if (pending.has(key)) return pending.get(key);

  // 3. Non-blocking disk lookup (never waits for cold-boot prune(0))
  try {
    let file;
    let stat;
    if (lastPruneAt) {
      file = path.join(cacheDir, isPinned ? pinned : casual);
      stat = await fsp.stat(file);
    } else {
      const pinnedPath = path.join(cacheDir, pinned);
      try {
        stat = await fsp.stat(pinnedPath);
        file = pinnedPath;
        isPinned = true;
      } catch (_) {
        file = path.join(cacheDir, casual);
        stat = await fsp.stat(file);
      }
    }
    const raw = await fsp.readFile(file);
    const stale = binary ? raw : JSON.parse(raw.toString());
    if (!noMem) memSet(key, stale, raw.length, stat.mtimeMs, ttl);
    if (!isPinned && Date.now() - stat.mtimeMs >= ttl && !pending.has(key)) {
      refresh(key, ttl, loader, binary, stale, noMem).catch(() => {});
    }
    return stale;
  } catch (_) { /* First use, eviction, or an interrupted older cache entry. */ }

  // 4. True cold miss
  if (pending.has(key)) return pending.get(key);
  return refresh(key, ttl, loader, binary, undefined, noMem);
}

function privateAddress(address) {
  if (net.isIPv4(address)) {
    const [a,b] = address.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  if (!net.isIPv6(address) || address.includes('%')) return true;
  const ip = new URL('http://[' + address + ']/').hostname.slice(1, -1);
  const mapped = /^::ffff:([a-f0-9]+):([a-f0-9]+)$/.exec(ip);
  if (mapped) {
    const hi = parseInt(mapped[1], 16), lo = parseInt(mapped[2], 16);
    return privateAddress([hi >> 8, hi & 255, lo >> 8, lo & 255].join('.'));
  }
  return /^(?:::|f[cd]|fe[89ab]|ff|64:ff9b:)/.test(ip);
}

function publicHost(url) {
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!['https:', 'http:'].includes(url.protocol) || !host || url.username || url.password ||
      (!net.isIP(host) && !/^[a-z0-9._-]+$/i.test(host)) ||
      /(?:^|\.)(?:localhost|local)\.?$/.test(host) || (net.isIP(host) && privateAddress(host)))
    throw new Error('Blocked stream destination');
  return host;
}

// Pass checked results directly to the socket, never perform a second DNS lookup.
function publicLookup(host, options, done) {
  dns.lookup(host, { all: true, family: options.family || 0 }, (err, records) => {
    if (err) return done(err);
    if (!records.length || records.some(r => privateAddress(r.address))) return done(new Error('Blocked stream address'));
    if (options.all) return done(null, records);
    const first = records.find(r => r.family === 4) || records[0];
    done(null, first.address, first.family);
  });
}

function download(address, accept, timeoutMs, redirects, limits = {}) {
  return new Promise((resolve, reject) => {
    const ms = timeoutMs || 14000;
    const urlObj = typeof address === 'string' ? new URL(address) : address;
    publicHost(urlObj);
    const isHttps = urlObj.protocol === 'https:';
    const transport = isHttps ? https : http;
    const agent = isHttps ? httpsAgent : httpAgent;
    let settled = false;
    let timer;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(val);
    };
    const req = transport.get(urlObj, { agent, lookup: publicLookup, headers: { 'User-Agent': 'Mozilla/5.0', Accept: accept } }, res => {
      if (!limits.noRedirect && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && (redirects || 0) < 4) {
        res.resume();
        let next;
        try { next = new URL(res.headers.location, urlObj); }
        catch (_) { return finish(new Error('Invalid redirect')); }
        if (next.protocol !== 'https:') return finish(new Error('Invalid redirect'));
        clearTimeout(timer);
        settled = true;
        return download(next, accept, ms, (redirects || 0) + 1, limits).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return finish(new Error('Upstream HTTP ' + res.statusCode));
      }
      const parts = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > (limits.maxBytes || 6 * 1024 * 1024)) {
          const error = new Error('Upstream response too large');
          finish(error);
          req.destroy(error);
          return;
        }
        parts.push(chunk);
      });
      res.on('end', () => finish(null, Buffer.concat(parts)));
      res.on('aborted', () => finish(new Error('Incomplete upstream response')));
      res.on('error', err => finish(err));
    });
    timer = setTimeout(() => {
      const err = new Error('Upstream timed out');
      req.destroy(err);
      finish(err);
    }, ms);
    req.on('close', () => clearTimeout(timer));
    req.on('error', err => finish(err));
  });
}
async function json(address, timeoutMs) {
  return JSON.parse((await download(address, 'application/json', timeoutMs || 10000)).toString());
}

function condition(code, day) {
  if (code === 0 || code === 1) return [code === 0 ? 'صافي' : 'صافي غالبًا', day ? 'sun' : 'moon'];
  if (code === 2) return ['غائم جزئياً', day ? 'cloud-sun' : 'cloud'];
  if (code === 3) return ['غائم', 'cloud'];
  if ([45,48].includes(code)) return ['ضباب', 'fog'];
  if ([51,53,55,56,57].includes(code)) return ['رذاذ', 'rain'];
  if ([61,80].includes(code)) return ['أمطار خفيفة', 'rain'];
  if ([63,66,67,81].includes(code)) return ['أمطار', 'rain'];
  if ([65,82].includes(code)) return ['أمطار غزيرة', 'rain'];
  if ([71,73,75,77,85,86].includes(code)) return ['ثلوج', 'cloud'];
  if ([95,96,99].includes(code)) return ['عواصف رعدية', 'storm'];
  return ['حالة غير معروفة', 'cloud'];
}
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function coord(params, key, fallback, max) {
  const raw = params.get(key);
  const n = raw === null ? fallback : Number(raw);
  if (raw !== null && !raw.trim() || !Number.isFinite(n) || Math.abs(n) > max) fail(400, 'Invalid ' + key);
  return Number(n.toFixed(4));
}
function weather(params) {
  const lat = coord(params, 'lat', 30.0444, 90);
  const lng = coord(params, 'lng', 31.2357, 180);
  return cached('weather-' + lat + '_' + lng, 1800000, async () => {
    const result = await json('https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lng +
      '&current=temperature_2m,weather_code,is_day&timezone=auto', 8000);
    const c = result.current;
    if (!c || !Number.isFinite(c.temperature_2m)) throw new Error('Missing weather observation');
    const [conditionAr, icon] = condition(c.weather_code, c.is_day);
    return {ok:true, tempC:c.temperature_2m, conditionAr, icon};
  });
}

function decode(text) {
  const entities = {amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
  return text.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (all, name) => {
    if (name[0] !== '#') return entities[name.toLowerCase()];
    const hex = name[1].toLowerCase() === 'x';
    const code = parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : '\ufffd';
  });
}
function tag(xml, name) {
  const m = xml.match(new RegExp('<' + name + '>([\\s\\S]*?)</' + name + '>'));
  return m ? decode(m[1].trim()) : '';
}
function channelVideos(sheikh) {
  return cached('feed-' + sheikh.channelId, 1200000, async () => {
    const feed = (await download('https://www.youtube.com/feeds/videos.xml?channel_id=' + sheikh.channelId, 'application/atom+xml', 5500)).toString();
    if (!feed.includes('<feed ')) throw new Error('Invalid YouTube feed');
    // Like tools/build_latest_videos.py: no Shorts unless a channel has nothing else, and no all-day broadcast.
    const shorts = new Set();
    const rows = (feed.match(/<entry>[\s\S]*?<\/entry>/g) || []).map(entry => {
      const id = tag(entry, 'yt:videoId');
      const published = tag(entry, 'published');
      if (/<link [^>]*href="[^"]*\/shorts\//.test(entry)) shorts.add(id);
      return { id, title:tag(entry,'title'), channelId:sheikh.channelId, sheikhName:sheikh.name,
        category:sheikh.specialty, published, publishedMs: Date.parse(published) || 0,
        thumbnail:'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg', url:'https://www.youtube.com/watch?v=' + id };
    }).filter(v => /^[A-Za-z0-9_-]{11}$/.test(v.id) && v.title && !v.title.includes('البث المباشر لقناة'));
    const lessons = rows.filter(v => !shorts.has(v.id));
    return lessons.length ? lessons : rows;
  });
}
const feedMemo = new Map();
function videoPublishedMs(v) {
  if (typeof v.publishedMs === 'number') return v.publishedMs;
  const ms = Date.parse(v.published) || 0;
  v.publishedMs = ms;
  return ms;
}
async function feed(params) {
  const id = params.get('channelId');
  const activeSheikhs = CustomCtrl.getActiveSheikhs();
  const channels = id ? activeSheikhs.filter(s => s.channelId === id || s.legacyChannelId === id) : activeSheikhs;
  if (!channels.length) fail(400, 'Unknown channel');
  const limit = Number(params.get('limit') || 36);
  if (!Number.isInteger(limit) || limit < 1) fail(400, 'Invalid limit');
  const lists = new Array(channels.length).fill(null);
  let nextCh = 0;
  const runWorker = async () => {
    while (nextCh < channels.length) {
      const i = nextCh++;
      lists[i] = await channelVideos(channels[i]).catch(() => null);
    }
  };
  await Promise.all([runWorker(), runWorker(), runWorker()]);
  if (lists.every(list => !list)) throw new Error('YouTube feeds unavailable');
  let maxChannelAt = 0;
  let okMask = '';
  const chIds = [];
  for (let i = 0; i < channels.length; i++) {
    chIds.push(channels[i].channelId);
    if (lists[i]) {
      okMask += '1';
      const entry = memCache.get('feed-' + channels[i].channelId);
      if (entry && entry.at > maxChannelAt) maxChannelAt = entry.at;
    } else {
      okMask += '0';
    }
  }
  const effLimit = Math.min(165, limit);
  const memoKey = chIds.join(',') + '|' + (id || '') + '|' + effLimit + '|' + maxChannelAt + '|' + okMask;
  const memoHit = feedMemo.get(memoKey);
  if (memoHit) return memoHit;
  let videos;
  if (id) {
    videos = [].concat.apply([], lists.filter(Boolean)).sort((a,b) => videoPublishedMs(b) - videoPublishedMs(a));
  } else {
    // Round-robin newest videos across all favorite Sheikhs so high-frequency channels do not drown out others
    const sorted = lists.filter(l => Array.isArray(l) && l.length).map(l => l.slice().sort((a,b) => videoPublishedMs(b) - videoPublishedMs(a)));
    videos = [];
    const seen = new Set();
    let idx = 0, added = true;
    while (added && videos.length < 165) {
      added = false;
      for (const bucket of sorted) {
        if (idx < bucket.length) {
          const item = bucket[idx];
          if (!seen.has(item.id)) { seen.add(item.id); videos.push(item); }
          added = true;
        }
      }
      idx++;
    }
  }
  const result = { ok: true, videos: videos.slice(0, effLimit) };
  if (feedMemo.size >= 24) feedMemo.delete(feedMemo.keys().next().value);
  feedMemo.set(memoKey, result);
  return result;
}
function polygons(coords) {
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
function normVerseText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}
function stripDiacritics(s) {
  return normVerseText(s).replace(/[\u064B-\u065F\u0670]/g, '');
}
function remoteImage(p) { return upstream + '/storage/mushaf_images/hafs/' + p + '.webp'; }
function mushaf(p, offline) {
  return cached('page-v2-' + p, yearMs, async () => {
    const [v,c] = await Promise.all([json(upstream+'/api/verses?page='+p, 12000), json(upstream+'/api/page/coordinates?page='+p, 12000)]);
    if (!Array.isArray(v.data) || !v.data.length || !Array.isArray(c.data)) throw new Error('Incomplete page');
    // On multi-surah pages, c.data may be ordered by verse_number rather than surah order.
    // Match by verse_id when present, otherwise require both verse_number and normalized text equality,
    // tracking used coordinate indices so two ayahs never claim the same polygon.
    const used = new Set();
    const coordMeta = c.data.map(item => ({
      item,
      verseId: item && item.verse_id != null ? Number(item.verse_id) : null,
      verseNumber: item ? Number(item.verse_number) : NaN,
      normText: item ? normVerseText(item.text) : '',
      plainText: item ? stripDiacritics(item.text) : ''
    }));
    const claim = idx => {
      if (idx < 0 || used.has(idx)) return null;
      used.add(idx);
      return coordMeta[idx].item;
    };
    const verses = v.data.map((row,i) => {
      const verseId = Number(row.verse_id);
      const ref = data.verseIdToSurahAyah(verseId);
      if (!ref || ref.ayah !== Number(row.verse_number)) throw new Error('Invalid verse reference');
      const normText = normVerseText(row.text);
      const plainText = stripDiacritics(row.text);
      let coords = null;
      const byId = coordMeta.findIndex((m, idx) => !used.has(idx) && m.verseId !== null && m.verseId === verseId);
      if (byId !== -1) coords = claim(byId);
      if (!coords && i < coordMeta.length && !used.has(i) && coordMeta[i].verseNumber === ref.ayah && coordMeta[i].normText === normText) {
        coords = claim(i);
      }
      if (!coords) {
        const byExact = coordMeta.findIndex((m, idx) => !used.has(idx) && m.verseNumber === ref.ayah && m.normText === normText);
        if (byExact !== -1) coords = claim(byExact);
      }
      if (!coords) {
        const byPlain = coordMeta.findIndex((m, idx) => !used.has(idx) && m.verseNumber === ref.ayah && m.plainText === plainText);
        if (byPlain !== -1) coords = claim(byPlain);
      }
      const shapes = coords ? polygons(coords.coords) : [];
      return Object.assign({verseId, text:row.text, polygons:shapes, points:shapes[0] || ''}, ref);
    });
    return {ok:true, page:p, viewBox:{w:1447,h:2297}, imageUrl:'/api/mushaf/image/'+p, remoteImageUrl:remoteImage(p), verses};
  }, false, false, offline);
}
function tafsir(s,a) {
  if (!data.surahAyahToVerseId(s,a)) fail(400, 'Invalid ayah');
  return cached('tafsir-' + s + '-' + a, week * 4, async () => {
    const result = await json('https://api.quran.com/api/v4/tafsirs/16/by_ayah/' + s + ':' + a, 10000);
    const text = decode(result.tafsir.text.replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
    if (!text) throw new Error('Empty tafsir');
    return {ok:true,surah:s,ayah:a,text,source:'التفسير الميسر'};
  });
}
const TRANSLATIONS = {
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
function translation(s, a, lang) {
  if (!data.surahAyahToVerseId(s, a)) fail(400, 'Invalid ayah');
  const code = String(lang || 'en').toLowerCase().slice(0, 2);
  const spec = TRANSLATIONS[code] || TRANSLATIONS.en;
  return cached('tr-' + code + '-' + s + '-' + a, week * 4, async () => {
    const result = await json('https://api.quran.com/api/v4/verses/by_key/' + s + ':' + a + '?translations=' + spec.id, 10000);
    const row = result && result.verse && Array.isArray(result.verse.translations) && result.verse.translations[0];
    const raw = row && row.text ? row.text : '';
    const text = decode(raw.replace(/<sup[^>]*>.*?<\/sup>/gi, '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
    if (!text) throw new Error('Empty translation');
    return { ok: true, surah: s, ayah: a, lang: code, dir: spec.dir, text, source: spec.name };
  });
}
function screen(on) {
  if (!hasLuna) return {ok:true, simulated:true};
  const uri = 'luna://com.webos.service.tvpower/power/' + (on ? 'turnOnScreen' : 'turnOffScreen');
  return new Promise((resolve,reject) => {
    execFile(luna, ['-n','1',uri, on ? '{}' : '{"standbyMode":"active"}'], {timeout:5000}, (err,out) => {
      if (err) return reject(err);
      try {
        if (JSON.parse(out).returnValue !== true) throw new Error('TV power service rejected request');
        resolve({ok:true});
      } catch (e) { reject(e); }
    });
  });
}

function readBody(req, maxBytes) {
  const limit = Number.isFinite(maxBytes) && maxBytes > 0 ? maxBytes : 8192;
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let done = false;
    req.on('data', chunk => {
      if (done) return;
      size += chunk.length;
      if (size > limit) {
        done = true;
        reject(Object.assign(new Error('Body too large'), { status: 413 }));
        // Drain the request so the caller receives the HTTP 413 response.
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (done) return;
      done = true;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') {
          return reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
        }
        resolve(parsed);
      } catch (_) {
        reject(Object.assign(new Error('Invalid JSON body'), { status: 400 }));
      }
    });
    req.on('error', err => {
      if (done) return;
      done = true;
      reject(err);
    });
  });
}

function delay(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function lunaCall(uri, payload, maxBuffer = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    execFile(luna, ['-n', '1', uri, JSON.stringify(payload || {})], { timeout: 4000, maxBuffer }, (err, out) => {
      if (err) return reject(err);
      try {
        resolve(JSON.parse(String(out || '').trim() || '{}'));
      } catch (_) {
        resolve({ raw: String(out || '') });
      }
    });
  });
}

function createJsonStreamParser(onMessage) {
  let buf = '';
  let depth = 0;
  let start = -1;
  let inStr = false;
  let escaped = false;
  return function push(chunk) {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    const offset = buf.length;
    buf += text;
    for (let i = offset; i < buf.length; i++) {
      const ch = buf[i];
      if (inStr) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inStr = false;
        continue;
      }
      if (ch === '"') { inStr = true; continue; }
      if (ch === '{') {
        if (depth === 0) start = i;
        depth++;
      } else if (ch === '}') {
        if (depth > 0) {
          depth--;
          if (depth === 0 && start !== -1) {
            const slice = buf.slice(start, i + 1);
            start = -1;
            try { onMessage(JSON.parse(slice)); } catch (_) {}
          }
        }
      }
    }
    if (depth === 0) {
      buf = '';
      start = -1;
    } else if (start > 0) {
      buf = buf.slice(start);
      start = 0;
    }
    if (buf.length > 128 * 1024) {
      buf = ''; depth = 0; start = -1; inStr = false; escaped = false;
    }
  };
}

// Shared persistent foreground-app subscription (replaces 14,400/night luna-send forks with 1).
const FG_URI = 'luna://com.webos.applicationManager/getForegroundAppInfo';
const FgApp = (() => {
  const VERIFY_MS = 60000;
  let proc = null, appId = null, freshMs = 0, restartTimer = null, stopped = false;
  function start() {
    if (!hasLuna || proc || stopped) return;
    const child = spawn(luna, ['-i', FG_URI, JSON.stringify({ subscribe: true })],
      { stdio: ['ignore', 'pipe', 'ignore'] });
    proc = child;
    const parse = createJsonStreamParser(msg => {
      if (proc !== child || !msg || msg.returnValue === false || typeof msg.appId !== 'string') return;
      const previous = appId;
      appId = msg.appId;
      freshMs = Date.now();
      if (previous && appId && previous !== appId) PowerSaverCtrl.foregroundChanged(previous, appId);
    });
    if (child.stdout) child.stdout.on('data', parse);
    const gone = () => {
      if (proc !== child) return;
      proc = null;
      appId = null;
      if (stopped || restartTimer) return;
      restartTimer = setTimeout(() => { restartTimer = null; start(); }, 5000);
      if (restartTimer.unref) restartTimer.unref();
    };
    child.on('error', gone);
    child.on('exit', gone);
  }
  function get() {
    if (proc && appId !== null && Date.now() - freshMs < VERIFY_MS) return Promise.resolve({ appId });
    return lunaCall(FG_URI, {}).then(res => {
      if (proc && appId !== null && res && typeof res.appId === 'string') {
        if (res.appId === appId) freshMs = Date.now();
        else { try { proc.kill('SIGTERM'); } catch (_) {} }
      }
      return res;
    });
  }
  function shutdown() {
    stopped = true;
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    if (proc) { try { proc.kill('SIGTERM'); } catch (_) {} }
  }
  return { start, get, shutdown };
})();

// Shared persistent audio volume subscription (eliminates luna-send forks on /api/remote/state & volume ticks).
const VOL_URI = 'luna://com.webos.audio/getVolume';
const VolSub = (() => {
  const VERIFY_MS = 60000;
  let proc = null, current = null, freshMs = 0, restartTimer = null, stopped = false, backoffMs = 5000;
  function extract(msg) {
    if (!msg || msg.returnValue === false) return null;
    const src = (Number.isFinite(msg.volume) && typeof msg.muteStatus === 'boolean')
      ? msg
      : (msg.volumeStatus && Number.isFinite(msg.volumeStatus.volume) && typeof msg.volumeStatus.muteStatus === 'boolean' ? msg.volumeStatus : null);
    if (!src) return null;
    return { volume: src.volume, muteStatus: src.muteStatus };
  }
  function start() {
    if (!hasLuna || proc || stopped) return;
    const child = spawn(luna, ['-i', VOL_URI, JSON.stringify({ subscribe: true })],
      { stdio: ['ignore', 'pipe', 'ignore'] });
    proc = child;
    const parse = createJsonStreamParser(msg => {
      if (proc !== child) return;
      const v = extract(msg);
      if (!v) return;
      const prev = current;
      const changed = !prev || prev.volume !== v.volume || prev.muteStatus !== v.muteStatus;
      current = v;
      freshMs = Date.now();
      backoffMs = 5000;
      if (changed && typeof TvMedia !== 'undefined' && TvMedia && TvMedia.emitEvent) {
        AdhanCtrl.noteVolume(v.volume);
        TvMedia.emitEvent({ type: 'volume', volume: v.volume, level: v.volume, muted: v.muteStatus, ts: Date.now() });
      }
    });
    if (child.stdout) child.stdout.on('data', parse);
    const gone = () => {
      if (proc !== child) return;
      proc = null;
      if (stopped || restartTimer) return;
      const wait = backoffMs;
      backoffMs = Math.min(60000, backoffMs * 2);
      restartTimer = setTimeout(() => { restartTimer = null; start(); }, wait);
      if (restartTimer.unref) restartTimer.unref();
    };
    child.on('error', gone);
    child.on('exit', gone);
  }
  function getCached() {
    if (proc && current && Date.now() - freshMs < VERIFY_MS) {
      return { volume: current.volume, muteStatus: current.muteStatus };
    }
    return null;
  }
  function getLastKnown() {
    return current ? { volume: current.volume, muteStatus: current.muteStatus } : null;
  }
  function updateOptimistic(patch) {
    if (!current) current = { volume: 25, muteStatus: false };
    if (Number.isFinite(patch.volume)) current.volume = patch.volume;
    if (typeof patch.muteStatus === 'boolean') current.muteStatus = patch.muteStatus;
    freshMs = Date.now();
  }
  function recordFresh(v) {
    const prev = current;
    const changed = !!prev && (prev.volume !== v.volume || prev.muteStatus !== v.muteStatus);
    current = { volume: v.volume, muteStatus: v.muteStatus };
    freshMs = Date.now();
    if (changed && typeof TvMedia !== 'undefined' && TvMedia && TvMedia.emitEvent) {
      TvMedia.emitEvent({ type: 'volume', volume: v.volume, level: v.volume, muted: v.muteStatus, ts: Date.now() });
    }
  }
  function invalidate() {
    freshMs = 0;
  }
  function shutdown() {
    stopped = true;
    if (restartTimer) { clearTimeout(restartTimer); restartTimer = null; }
    if (proc) { try { proc.kill('SIGTERM'); } catch (_) {} proc = null; }
  }
  return { start, extract, getCached, getLastKnown, updateOptimistic, recordFresh, invalidate, shutdown };
})();

// Native TV PCM audio controller using PulseAudio (pcm_output -> ALSA hw:0,6 -> TV speaker).
// Bypasses LG webOS 25 com.webos.app.home audiooutputd routing lock where umediaserver decodes
// MP3s with sourceSinkInfo: [] (silent). Active only on LG TV where curl+mpg123+paplay exist.
const hasPcmAudio = hasLuna &&
  fs.existsSync('/usr/bin/curl') &&
  fs.existsSync('/usr/bin/mpg123') &&
  fs.existsSync('/usr/bin/paplay');

const TvMedia = (() => {
  const PREFETCH_MAX_BYTES = 2 * 1024 * 1024;
  const MAX_SSE_CLIENTS = 24;
  const sseClients = new Set();
  function disconnect(client) {
    sseClients.delete(client);
    client.destroy();
  }

  function writeEvent(client, line) {
    try {
      if (!client.destroyed && client.write(line)) return true;
    } catch (_) {}
    // EventSource reconnects and receives a fresh snapshot. Never queue a stalled writer.
    disconnect(client);
    return false;
  }

  const queuedCommands = [];
  function launcherCount() {
    let n = 0;
    for (const client of sseClients) if (client.isLauncher) n++;
    return n;
  }
  async function sendCommand(action, payload) {
    const event = action === 'next-room' ? { type: 'next-room', ts: Date.now() } : { type: 'remote-cmd', action, payload };
    if (launcherCount()) {
      emitAudio(event);
      return { ok: true, delivered: true };
    }
    // Enqueue before waking Home. Its EventSource may open while Luna is responding.
    if (queuedCommands.length >= 100) fail(429, 'Launcher command queue full');
    queuedCommands.push(event);
    if (hasLuna) {
      if (DisplayCtrl.getStatus().powerState === 'Screen Off') await DisplayCtrl.setStep(0);
      const reply = await lunaCall('luna://com.webos.applicationManager/launch', { id: 'com.webos.app.home' });
      if (reply.returnValue === false) fail(502, 'Unable to launch Home');
    }
    const queued = queuedCommands.includes(event);
    return { ok: true, delivered: !queued, queued };
  }
  const prefetch = { url: '', buf: null, promise: null };
  const cur = {
    runId: 0,
    token: 0,
    rev: 0,
    urls: [],
    idx: 0,
    url: '',
    nextUrl: '',
    isLive: false,
    isAdhan: false,
    adhanPrayer: '',
    pcmGain: 1,
    pcmFadeMs: 0,
    pcmStartup: null,
    curlProc: null,
    mpgProc: null,
    paProc: null,
    playing: false,
    paused: false,
    loading: false,
    ended: false,
    error: null,
    stallTimer: null,
    fgTimer: null,
    fgMissCount: 0
  };
  const FG_WHITELIST = new Set(['com.webos.app.home', 'com.webos.app.screensaver', 'com.webos.app.notificationcenter', '']);

  // Glasshouse swaps apps/own after upload. Deploy restarts us before that
  // swap, OTA after it. Recheck on the existing heartbeat as well as reconnect.
  async function checkLauncher(client) {
    if (!hasLuna || !client.isLauncher || !client.launcherRev) return;
    const rev = await fsp.readFile('/var/lib/tvweb/home-launcher/apps/own/launcher-rev.txt', 'utf8');
    if (!/^[a-f0-9]{20}$/.test(rev) || client.launcherRev === rev) return;
    function idleHome() {
      const dm = DisplayCtrl.getStatus();
      return sseClients.has(client) && dm.powerState === 'Active' && dm.step === 0 &&
        !cur.playing && !cur.loading && !cur.paused && !PowerSaverCtrl.wakeBusy();
    }
    if (!idleHome()) return;
    // Never launch, close or activate Home. Fail closed on either stale/failed probe.
    const [power, fg] = await Promise.all([
      lunaCall('luna://com.webos.service.tvpower/power/getPowerState', {}),
      lunaCall(FG_URI, {})
    ]);
    if (!power || power.returnValue === false || power.state !== 'Active' ||
        !fg || fg.returnValue === false || fg.appId !== 'com.webos.app.home' || !idleHome()) return;
    writeEvent(client, eventLine({ type: 'reload-launcher', launcherRev: rev }, true));
  }

  const pingTimer = setInterval(() => {
    for (const client of sseClients) {
      if (writeEvent(client, ': ping\n\n')) checkLauncher(client).catch(() => {});
    }
  }, 25000);
  if (pingTimer.unref) pingTimer.unref();

  function logAudio(msg) {
    if (process.env.ITV_DEBUG || /error|fail|stop/i.test(msg)) console.log('[audio] ' + msg);
  }

  // Public EventSource clients cannot attach a pairing header. Use invalidation
  // events for private state. Studio refreshes those through the paired API.
  function eventLine(event, trusted) {
    if (!trusted) {
      if (['settings-updated','remote-state','power-config'].includes(event.type)) event = { type: event.type };
      else if (['playing','paused','stopped','ended','error','loading'].includes(event.type))
        event = { type: event.type, token: event.token, rev: event.rev };
    }
    return 'data: ' + JSON.stringify(event, trusted ? undefined : publicAudioField) + '\n\n';
  }

  function emitAudio(eventObj) {
    if (SmartHomeCtrl && typeof SmartHomeCtrl.handleEvent === 'function') {
      try { SmartHomeCtrl.handleEvent(eventObj); } catch (_) {}
    }
    if (!sseClients.size) return;
    const line = eventLine(eventObj, true), publicLine = eventLine(eventObj, false);
    for (const client of Array.from(sseClients)) {
      if ((eventObj.type === 'remote-cmd' || eventObj.type === 'next-room') && !client.isLauncher) continue;
      writeEvent(client, client.trusted ? line : publicLine);
    }
  }

  function killProc(proc, force) {
    if (!proc) return;
    try { proc.kill('SIGCONT'); } catch (_) {}
    try { proc.kill(force ? 'SIGKILL' : 'SIGTERM'); } catch (_) {}
    if (!force) {
      const ref = proc;
      const t = setTimeout(() => {
        if (ref.exitCode === null && ref.signalCode === null) {
          try { ref.kill('SIGKILL'); } catch (_) {}
        }
      }, 350);
      if (t.unref) t.unref();
    }
  }

  function stopFgWatch() {
    if (cur.fgTimer) { clearInterval(cur.fgTimer); cur.fgTimer = null; }
    cur.fgMissCount = 0;
  }

  function startFgWatch() {
    if (cur.isAdhan || cur.fgTimer || !hasLuna) return;
    let checking = false;
    cur.fgMissCount = 0;
    cur.fgTimer = setInterval(() => {
      if (checking) return;
      if (!cur.playing && !cur.loading && !cur.paused) {
        stopFgWatch();
        return;
      }
      checking = true;
      const watchRunId = cur.runId;
      FgApp.get()
        .then(res => {
          checking = false;
          if (cur.runId !== watchRunId) return;
          const appId = res && typeof res.appId === 'string' ? res.appId : '';
          if (FG_WHITELIST.has(appId)) {
            cur.fgMissCount = 0;
            return;
          }
          if (cur.playing || cur.loading || cur.paused) {
            cur.fgMissCount++;
            if (cur.fgMissCount >= 2) {
              cur.fgMissCount = 0;
              logAudio('auto-stop: foreground switched to ' + appId);
              handleStop();
            }
          }
        })
        .catch(() => { checking = false; });
    }, 2000);
    if (cur.fgTimer.unref) cur.fgTimer.unref();
  }

  function teardownMedia(force) {
    if (cur.pcmStartup) {
      cur.pcmStartup.reject(new Error('Adhan stopped before PCM startup'));
      cur.pcmStartup = null;
    }
    if (cur.stallTimer) { clearTimeout(cur.stallTimer); cur.stallTimer = null; }
    stopFgWatch();
    const prevPa = cur.paProc;
    const prevMpg = cur.mpgProc;
    const prevCurl = cur.curlProc;
    cur.paProc = null;
    cur.mpgProc = null;
    cur.curlProc = null;
    if (prevCurl && prevCurl.stdout) { try { prevCurl.stdout.destroy(); } catch (_) {} }
    if (prevMpg && prevMpg.stdin) { try { prevMpg.stdin.destroy(); } catch (_) {} }
    if (prevMpg && prevMpg.stdout) { try { prevMpg.stdout.destroy(); } catch (_) {} }
    if (prevPa && prevPa.stdin) { try { prevPa.stdin.destroy(); } catch (_) {} }
    killProc(prevPa, force);
    killProc(prevMpg, force);
    killProc(prevCurl, force);
  }

  function validUrl(raw) {
    if (typeof raw !== 'string') return '';
    const trimmed = raw.trim();
    if (!trimmed) return '';
    try {
      const parsed = new URL(trimmed);
      publicHost(parsed);
      return parsed.href;
    } catch (_) {}
    return '';
  }

  function validUrls(body) {
    const raw = Array.isArray(body.urls) ? body.urls : (typeof body.url === 'string' ? [body.url] : []);
    const out = [];
    for (const item of raw) {
      const clean = validUrl(item);
      if (clean && out.indexOf(clean) === -1) out.push(clean);
    }
    return out;
  }

  function triggerPrefetch(targetUrl) {
    if (!targetUrl) return;
    if (prefetch.url === targetUrl && (prefetch.buf || prefetch.promise)) return;
    prefetch.url = targetUrl;
    prefetch.buf = null;
    const work = download(targetUrl, 'audio/mpeg', 12000)
      .then(buf => {
        if (prefetch.url !== targetUrl) return;
        prefetch.promise = null;
        if (Buffer.isBuffer(buf) && buf.length > 0 && buf.length <= PREFETCH_MAX_BYTES) {
          prefetch.buf = buf;
        }
      })
      .catch(() => {
        if (prefetch.url === targetUrl) {
          prefetch.promise = null;
          prefetch.buf = null;
        }
      });
    prefetch.promise = work;
  }

  function currentStateEvent() {
    if (!(cur.token > 0)) return null;
    if (cur.playing) return { type: 'playing', token: cur.token, url: cur.url, rev: cur.rev };
    if (cur.paused) return { type: 'paused', token: cur.token, url: cur.url, rev: cur.rev };
    if (cur.ended) return { type: 'ended', token: cur.token, url: cur.url, rev: cur.rev };
    if (cur.error) return { type: 'error', token: cur.token, url: cur.url, error: cur.error, rev: cur.rev };
    return null;
  }

  function loadCurrent(runId, token, usbFd) {
    if (cur.runId !== runId) return;
    const url = cur.urls[cur.idx];
    if (!url) return;
    const prefetchedBuf = (!cur.isLive && prefetch.url === url && Buffer.isBuffer(prefetch.buf)) ? prefetch.buf : null;
    cur.url = url;
    cur.playing = false;
    cur.paused = false;
    cur.loading = true;
    cur.ended = false;
    cur.error = null;
    logAudio('play token=' + token + ' live=' + cur.isLive + (prefetchedBuf ? ' prefetched=1' : '') + ' url=' + url);

    let attemptDone = false;
    let sawPcm = false;
    let curlFailed = false;
    let mpgFailed = false;
    let curlExitCode = prefetchedBuf ? 0 : null;
    let mpgExitCode = null;
    let pcmSamples = 0;
    let pcmCarry = null;
    const pcmGain = cur.pcmGain;
    const fadeSamples = Math.round(cur.pcmFadeMs * 44100 * 2 / 1000);

    const failAttempt = (reason) => {
      if (attemptDone || cur.runId !== runId || cur.ended) return;
      attemptDone = true;
      if (cur.stallTimer) { clearTimeout(cur.stallTimer); cur.stallTimer = null; }
      logAudio('error token=' + token + ' url=' + url + ' reason=' + reason);
      teardownMedia(false);
      if (cur.idx + 1 < cur.urls.length) {
        cur.idx++;
        cur.url = cur.urls[cur.idx];
        cur.playing = false;
        cur.paused = false;
        cur.loading = true;
        cur.error = null;
        setTimeout(() => {
          if (cur.runId === runId) loadCurrent(runId, token);
        }, 80);
        return;
      }
      cur.playing = false;
      cur.paused = false;
      cur.loading = false;
      cur.error = String(reason || 'Audio playback failed');
      if (SleepCtrl.status().trackToken === token) SleepCtrl.set({ minutes: 0 });
      if (cur.isAdhan) AdhanCtrl.restoreVolume().catch(() => {});
      emitAudio({ type: 'error', token, url, error: cur.error, rev: ++cur.rev });
    };

    const stallMs = cur.isLive ? 18000 : 12000;
    cur.stallTimer = setTimeout(() => {
      cur.stallTimer = null;
      if (cur.runId !== runId || !cur.loading || cur.playing) return;
      failAttempt('Audio stream timed out');
    }, stallMs);

    let curlProc = null;
    const mpgProc = spawn('/usr/bin/mpg123', ['-q', '-s', '--stereo', '-r', '44100', '-e', 's16', '-'], {
      // spawn duplicates the verified descriptor. No path lookup, shell or HTTP round trip.
      stdio: [usbFd == null ? 'pipe' : usbFd, 'pipe', 'pipe']
    });
    const paProc = spawn('/usr/bin/paplay', [
      '--raw', '--rate=44100', '--channels=2', '--format=s16le',
      '--device=pcm_output', '--property=media.role=music', '--stream-name=IslamicTV'
    ], { stdio: ['pipe', 'ignore', 'pipe'] });

    cur.curlProc = curlProc;
    cur.mpgProc = mpgProc;
    cur.paProc = paProc;
    startFgWatch();

    let curlErr = '';
    let mpgErr = '';
    let paErr = '';

    mpgProc.stderr.on('data', d => { if (mpgErr.length < 240) mpgErr += d.toString('utf8'); });
    paProc.stderr.on('data', d => { if (paErr.length < 240) paErr += d.toString('utf8'); });

    if (mpgProc.stdin) mpgProc.stdin.on('error', () => {});
    paProc.stdin.on('error', err => {
      if (cur.paProc === paProc && cur.pcmStartup) failAttempt(err.message);
    });
    if (prefetchedBuf) {
      mpgProc.stdin.end(prefetchedBuf);
    } else if (usbFd == null) {
      startStream(url, 0).catch(err => failAttempt(err.message));
    }

    // Read one response at a time. curl must never follow a Location or
    // resolve the name again after the destination has been checked.
    async function startStream(raw, redirects) {
      const target = new URL(raw);
      const host = publicHost(target);
      const args = ['--disable', '--globoff', '--proto', '=http,https', '--noproxy', '*',
        '-fsSi', '--connect-timeout', '8', '--speed-limit', '100', '--speed-time', '15', '-A', 'IslamicTV/2.0'];
      if (!net.isIP(host)) {
        const address = await new Promise((resolve, reject) => publicLookup(host, {}, (err, ip) =>
          err ? reject(err) : resolve(ip)));
        const port = target.port || (target.protocol === 'https:' ? '443' : '80');
        args.push('--resolve', host + ':' + port + ':' + (net.isIPv6(address) ? '[' + address + ']' : address));
      }
      if (attemptDone || cur.runId !== runId || cur.mpgProc !== mpgProc) return;
      const child = spawn('/usr/bin/curl', args.concat('--', target.href), { stdio: ['ignore', 'pipe', 'pipe'] });
      cur.curlProc = curlProc = child;
      let header = Buffer.alloc(0), streaming = false;
      const active = () => !attemptDone && cur.runId === runId && cur.curlProc === child;
      child.stderr.on('data', d => { if (curlErr.length < 240) curlErr += d.toString('utf8'); });
      child.on('error', err => { if (active()) failAttempt('curl error: ' + err.message); });
      child.on('close', (code, signal) => {
        if (!active()) return;
        curlExitCode = code;
        if (!streaming || code !== 0 || signal) {
          curlFailed = true;
          if (!sawPcm) failAttempt(curlErr.trim() || 'Audio stream unavailable');
        }
      });
      child.stdout.on('data', function readHeader(chunk) {
        if (!active()) return;
        header = Buffer.concat([header, chunk]);
        for (;;) {
          const end = header.indexOf('\r\n\r\n');
          if (end > 32768 || (end < 0 && header.length > 32768)) return failAttempt('Invalid stream headers');
          if (end < 0) return;
          const lines = header.toString('latin1', 0, end);
          header = header.slice(end + 4);
          const status = Number((/^HTTP\/[\d.]+ (\d{3})/.exec(lines) || [])[1]);
          if (status >= 100 && status < 200) continue;
          child.stdout.pause();
          child.stdout.removeListener('data', readHeader);
          if (status >= 300 && status < 400 && redirects < 4) {
            const location = /^location:[ \t]*([^\r\n]+)/im.exec(lines);
            if (!location) return failAttempt('Missing redirect destination');
            cur.curlProc = null;
            killProc(child, true);
            let next;
            try { next = new URL(location[1].trim(), target); }
            catch (_) { return failAttempt('Invalid stream redirect'); }
            startStream(next.href, redirects + 1).catch(err => failAttempt(err.message));
            return;
          }
          if (!(status >= 200 && status < 300)) return failAttempt('Invalid stream response');
          streaming = true;
          if (header.length) child.stdout.unshift(header);
          child.stdout.pipe(mpgProc.stdin);
          return;
        }
      });
    }

    mpgProc.stdout.on('data', chunk => {
      if (cur.runId !== runId || cur.paProc !== paProc || attemptDone) return;
      if (!paProc.stdin || paProc.stdin.destroyed || !paProc.stdin.writable) {
        failAttempt('PCM output closed');
        return;
      }
      if (!sawPcm && chunk && chunk.length > 0) {
        sawPcm = true;
        if (cur.stallTimer) { clearTimeout(cur.stallTimer); cur.stallTimer = null; }
        cur.playing = true;
        cur.loading = false;
        cur.paused = false;
        cur.error = null;
        logAudio('playing token=' + token + ' url=' + url);
        emitAudio({ type: 'playing', token, url, rev: ++cur.rev });
        if (cur.nextUrl && !cur.isLive) triggerPrefetch(cur.nextUrl);
      }
      let outChunk = chunk;
      if ((pcmGain < 0.999 || fadeSamples) && chunk && chunk.length > 0) {
        const srcBuf = pcmCarry ? Buffer.concat([pcmCarry, chunk]) : chunk;
        const evenLen = srcBuf.length & ~1;
        pcmCarry = srcBuf.length > evenLen ? srcBuf.slice(evenLen) : null;
        if (evenLen > 0) {
          outChunk = Buffer.allocUnsafe(evenLen);
          for (let off = 0; off < evenLen; off += 2) {
            let g = pcmGain;
            if (pcmSamples < fadeSamples) {
              g = pcmGain * (0.08 + 0.92 * (pcmSamples / fadeSamples));
            }
            let v = Math.round(srcBuf.readInt16LE(off) * g);
            if (v > 32767) v = 32767;
            else if (v < -32768) v = -32768;
            outChunk.writeInt16LE(v, off);
            pcmSamples++;
          }
        } else {
          outChunk = null;
        }
      }
      const startup = cur.pcmStartup;
      const ok = !outChunk ? true : paProc.stdin.write(outChunk, startup ? err => {
        if (cur.pcmStartup !== startup || cur.paProc !== paProc) return;
        if (err) return failAttempt(err.message);
        cur.pcmStartup = null;
        startup.resolve({ ok: true, token, offline: true });
      } : undefined);
      if (!ok) {
        mpgProc.stdout.pause();
        paProc.stdin.once('drain', () => {
          if (cur.runId === runId && cur.mpgProc === mpgProc && !cur.paused) {
            mpgProc.stdout.resume();
          }
        });
      }
    });

    mpgProc.stdout.on('end', () => {
      if (cur.runId !== runId || cur.paProc !== paProc) return;
      if (paProc.stdin && !paProc.stdin.destroyed) {
        try { paProc.stdin.end(); } catch (_) {}
      }
    });

    mpgProc.on('error', err => {
      if (cur.runId === runId) failAttempt('mpg123 error: ' + (err && err.message));
    });
    paProc.on('error', err => {
      if (cur.runId === runId) failAttempt('paplay error: ' + (err && err.message));
    });

    mpgProc.on('exit', (code, signal) => {
      if (cur.runId !== runId || cur.mpgProc !== mpgProc || attemptDone) return;
      mpgExitCode = code;
      if (code !== 0 || signal) {
        mpgFailed = true;
        if (!sawPcm) failAttempt(mpgErr.trim() || ('mpg123 exited ' + (code != null ? code : signal)));
      }
    });

    paProc.on('exit', (code, signal) => {
      if (cur.runId !== runId || cur.paProc !== paProc || attemptDone) return;
      const finalizePaExit = () => {
        if (cur.runId !== runId || cur.paProc !== paProc || attemptDone) return;
        const curlBad = curlFailed || (curlProc && curlExitCode !== null && curlExitCode !== 0);
        const mpgBad = mpgFailed || (mpgExitCode !== null && mpgExitCode !== 0);
        if (!sawPcm || code !== 0 || signal || curlBad || mpgBad) {
          failAttempt(
            paErr.trim() ||
            curlErr.trim() ||
            mpgErr.trim() ||
            (curlBad ? ('curl exited ' + curlExitCode) :
             mpgBad ? ('mpg123 exited ' + mpgExitCode) :
             ('paplay exited ' + (code != null ? code : signal)))
          );
          return;
        }
        attemptDone = true;
        // Suppress "ended" so the launcher cannot auto-advance to another surah.
        if (!cur.isLive && !cur.url.startsWith('offline://') && SleepCtrl.finishTrack(token)) return;
        const wasAdhan = cur.isAdhan;
        cur.ended = true;
        cur.playing = false;
        cur.loading = false;
        cur.paused = false;
        teardownMedia(false);
        logAudio('ended token=' + token + ' url=' + url);
        emitAudio({ type: 'ended', token, url, rev: ++cur.rev });
        if (wasAdhan) AdhanCtrl.completed();
      };
      if (code === 0 && !signal && ((curlProc && curlExitCode === null) || mpgExitCode === null)) {
        const settleTimer = setTimeout(finalizePaExit, 60);
        if (settleTimer.unref) settleTimer.unref();
      } else {
        finalizePaExit();
      }
    });
  }

  async function playNative(urls, token, isLive, nextUrl, fadeMs, usbFd) {
    if (cur.playing || cur.loading || cur.paused) handleStop(true, true);
    const expected = cur.runId;
    await AdhanCtrl.cancel();
    if (cur.runId !== expected) fail(409, 'Playback superseded');
    const runId = ++cur.runId;
    teardownMedia(false);
    cur.fgMissCount = 0;
    cur.token = token;
    cur.urls = urls;
    cur.idx = 0;
    cur.url = urls[0];
    cur.nextUrl = isLive ? '' : (nextUrl || '');
    cur.isAdhan = false;
    cur.adhanPrayer = '';
    cur.pcmGain = 1;
    cur.pcmFadeMs = fadeMs;
    cur.isLive = !!isLive;
    cur.playing = false;
    cur.paused = false;
    cur.loading = true;
    cur.ended = false;
    cur.error = null;
    loadCurrent(runId, token, usbFd);
  }

  function isBlockedText(v) {
    return BLOCKED_AUDIO_RE.test(String(v || ''));
  }

  async function handlePlay(body) {
    const rawTok = body && body.token;
    const token = Number.isFinite(Number(rawTok)) ? Number(rawTok) : (cur.token + 1);
    const fadeMs = body && Number.isFinite(body.fadeMs) && body.fadeMs > 0 ? body.fadeMs
      : body && body.suhoorOccurrenceId ? 30000 : 0;
    if (body && body.suhoorOccurrenceId) {
      const alarm = PowerSaverCtrl.getConfig().activeAlarm;
      if (!alarm || alarm.occurrenceId !== body.suhoorOccurrenceId || cur.playing || cur.paused || cur.loading)
        fail(409, 'Suhoor alarm expired or audio already active');
    }
    if (body && Object.prototype.hasOwnProperty.call(body, 'usbTrackId')) {
      const item = usbTrack(body.usbTrackId);
      if (item.mime !== 'audio/mpeg') fail(415, 'Use browser audio for this USB format');
      if (!hasPcmAudio) return { ok: false, useBrowserAudio: true };
      const previousRun = cur.runId;
      const handle = await openUsbTrack(item);
      try {
        if (cur.runId !== previousRun) fail(409, 'Playback superseded');
        // Status and events are public. Do not expose the bearer URL or filename.
        await playNative(['usb://track'], token, false, null, fadeMs, handle.fd);
        return { ok: true, token };
      } finally {
        await handle.close();
      }
    }
    if (!hasPcmAudio) return { ok: false, useBrowserAudio: true };
    const urls = validUrls(body || {});
    if (!urls.length) fail(400, 'Invalid audio URL');
    if (urls.some(isBlockedText)) fail(403, 'Blocked audio source');
    const rawNext = validUrl(body && body.nextUrl);
    const nextUrl = rawNext && !isBlockedText(rawNext) ? rawNext : null;
    await playNative(urls, token, !!(body && body.live), nextUrl, fadeMs);
    return { ok: true, token };
  }

  async function handlePause() {
    if (!hasPcmAudio) return { ok: false, useBrowserAudio: true };
    if (cur.isAdhan && (cur.playing || cur.loading)) return handleStop();
    if (cur.playing && cur.mpgProc && !cur.paused) {
      if (cur.stallTimer) { clearTimeout(cur.stallTimer); cur.stallTimer = null; }
      try { if (cur.mpgProc.stdout) cur.mpgProc.stdout.pause(); } catch (_) {}
      try { if (cur.curlProc) cur.curlProc.kill('SIGSTOP'); } catch (_) {}
      try { cur.mpgProc.kill('SIGSTOP'); } catch (_) {}
      cur.playing = false;
      cur.loading = false;
      cur.paused = true;
      logAudio('paused token=' + cur.token);
      emitAudio({ type: 'paused', token: cur.token, url: cur.url, rev: ++cur.rev });
    }
    return { ok: true };
  }

  async function handleResume() {
    if (!hasPcmAudio) return { ok: false, useBrowserAudio: true };
    if (!cur.paused || !cur.mpgProc || !cur.paProc) {
      if (cur.playing && cur.mpgProc && cur.paProc) return { ok: true, token: cur.token };
      return { ok: false, error: 'No active media' };
    }
    cur.paused = false;
    cur.playing = true;
    cur.loading = false;
    cur.error = null;
    try { if (cur.curlProc) cur.curlProc.kill('SIGCONT'); } catch (_) {}
    try { cur.mpgProc.kill('SIGCONT'); } catch (_) {}
    try { if (cur.mpgProc.stdout) cur.mpgProc.stdout.resume(); } catch (_) {}
    logAudio('resumed token=' + cur.token);
    emitAudio({ type: 'playing', token: cur.token, url: cur.url, rev: ++cur.rev });
    return { ok: true, token: cur.token };
  }

  function handleStop(internal, replacing, forAdhan) {
    if (!internal) AdhanCtrl.cancel().catch(() => {});
    // Let the launcher snapshot end-of-surah sleep on 'stopped' before clearing the native track.
    const deferSleepReset = forAdhan && hasPcmAudio && SleepCtrl.status().endOfSurah;
    if (!deferSleepReset && SleepCtrl.status().endOfSurah) SleepCtrl.set({ minutes: 0 });
    if (!hasPcmAudio) return { ok: false, useBrowserAudio: true };
    const hadActive = cur.playing || cur.loading || cur.paused || !!cur.paProc;
    cur.runId++;
    const stoppedToken = cur.token;
    if (!replacing) cur.token++;
    teardownMedia(true);
    cur.urls = [];
    cur.idx = 0;
    cur.url = '';
    cur.nextUrl = '';
    cur.isLive = false;
    cur.isAdhan = false;
    cur.adhanPrayer = '';
    cur.pcmGain = 1;
    cur.pcmFadeMs = 0;
    cur.playing = false;
    cur.paused = false;
    cur.loading = false;
    cur.ended = false;
    cur.error = null;
    if (hadActive) logAudio('stopped token=' + stoppedToken);
    if (hadActive && !replacing) emitAudio({ type: 'stopped', token: stoppedToken, rev: ++cur.rev });
    if (deferSleepReset) SleepCtrl.set({ minutes: 0 });
    return { ok: true };
  }

  function status() {
    return {
      ok: true,
      tv: hasPcmAudio,
      backend: hasPcmAudio ? 'pulse-pcm' : 'browser',
      state: {
        token: cur.token,
        rev: cur.rev,
        url: cur.url,
        playing: cur.playing,
        isLive: cur.isLive,
        isAdhan: cur.isAdhan,
        paused: cur.paused,
        loading: cur.loading,
        ended: cur.ended,
        error: cur.error
      }
    };
  }

  function handleEvents(req, res, role, launcherRev) {
    res.trusted = CustomCtrl.isLoopbackReq(req);
    res.isLauncher = role === 'launcher' && res.trusted;
    if (sseClients.size >= MAX_SSE_CLIENTS) {
      const peer = res.isLauncher && Array.from(sseClients).find(client => !client.isLauncher);
      if (!peer) fail(429, 'Too many event subscribers');
      disconnect(peer);
    }
    const cleanup = () => { sseClients.delete(res); };
    res.on('close', cleanup);
    res.on('error', cleanup);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive'
    });
    const send = event => writeEvent(res, eventLine(event, res.trusted));
    if (!writeEvent(res, ': connected\n\n')) return;
    const snap = currentStateEvent();
    if (snap && !send(snap)) return;
    try {
      const dm = DisplayCtrl.getStatus();
      if (!send({ type: 'display-mode', step: dm.step, surface: dm.surface })) return;
    } catch (_) {}
    try {
      const sl = SleepCtrl.status();
      if (sl && (sl.remainingSec > 0 || sl.endOfSurah) &&
          !send(Object.assign({ type: 'sleep-update' }, sl))) return;
    } catch (_) {}
    const power = PowerSaverCtrl.getConfig();
    if (power.activeAlarm && !send({ type: 'suhoor-alarm', alarm: power.activeAlarm, endsAt: power.activeAlarm.endsAt })) return;
    if (power.autoWakeSession && !send({ type: 'auto-wake', session: power.autoWakeSession })) return;
    const settingsEvent = RemoteCtrl.pendingEvent();
    if (settingsEvent && !send(settingsEvent)) return;
    if (res.isLauncher) {
      while (queuedCommands.length) {
        if (!send(queuedCommands[0])) return;
        queuedCommands.shift();
      }
    }
    sseClients.add(res);
    if (res.isLauncher) {
      SleepCtrl.resetPageReport();
      // A page delivered by a pre-stamp OTA can still support the protocol.
      // Legacy pages omit the parameter and rely on Glasshouse's own heartbeat.
      res.launcherRev = launcherRev === '' ? 'unstamped' : /^[a-f0-9]{20}$/.test(launcherRev) ? launcherRev : '';
      console.log('[launcher] connected rev=' + (res.launcherRev || 'legacy'));
      checkLauncher(res).catch(() => {});
    }
  }

  function shutdown() {
    clearInterval(pingTimer);
    cur.runId++;
    prefetch.url = '';
    prefetch.buf = null;
    prefetch.promise = null;
    teardownMedia(true);
    for (const client of Array.from(sseClients)) {
      try { client.end(); } catch (_) {}
    }
    sseClients.clear();
  }

  function playBuffer(buf, label, scheduledAdhan, opts) {
    if (!hasPcmAudio) return { ok: true, simulated: true, label };
    if (!Buffer.isBuffer(buf) || buf.length < 128) fail(400, 'Invalid audio buffer');
    if (cur.token > 0 && (cur.playing || cur.loading || cur.paused)) {
      emitAudio({ type: 'stopped', token: cur.token, url: cur.url, rev: ++cur.rev });
    }
    const runId = ++cur.runId;
    const token = Math.floor(Date.now() % 100000000);
    teardownMedia(true);
    cur.token = token;
    cur.urls = ['offline://' + (label || 'adhan')];
    cur.idx = 0;
    cur.isLive = false;
    cur.isAdhan = true; // previews also own audio focus and a volume session
    cur.adhanPrayer = (opts && typeof opts.prayer === 'string') ? opts.prayer : '';
    cur.pcmGain = opts && typeof opts.gain === 'number' && Number.isFinite(opts.gain) ? Math.max(0.05, Math.min(1, opts.gain)) : 1;
    cur.pcmFadeMs = opts && opts.fadeIn ? 2500 : 0;
    cur.nextUrl = '';
    cur.url = cur.urls[0];
    prefetch.url = cur.url;
    prefetch.buf = buf;
    prefetch.promise = null;
    if (scheduledAdhan || (opts && opts.preview)) {
      return new Promise((resolve, reject) => {
        cur.pcmStartup = { resolve, reject };
        loadCurrent(runId, token);
      });
    }
    loadCurrent(runId, token);
    return { ok: true, token, offline: true };
  }

  function notifyPairPrompt() {
    if (!launcherCount()) return false;
    // The launcher reads the PIN locally from /api/custom.
    emitAudio({ type: 'remote-cmd', action: 'pair-prompt', act: 'pair-prompt' });
    return true;
  }
  return { launcherCount, sendCommand, notifyPairPrompt, handlePlay, handlePause, handleResume, handleStop, playBuffer, status, handleEvents, emitEvent: emitAudio, shutdown };
})();

// LG webOS 25 Screensaver Manager (Neon + Fable fix):
// tvpowerd rejects luna-send responseScreenSaverRequest NACKs because register (-i) and
// reply (-n 1) use separate LS2 bus connections. Instead, use tvpowerd's built-in LCD
// setting (general.screenSaverEnabled="off"), backing up the original value for uninstall.
const ScreenSaverVeto = (() => {
  let active = false;
  let origPath = path.join(cacheDir, 'screensaver-orig.json');
  if (process.platform !== 'win32') {
    try {
      fs.mkdirSync('/var/lib/islamic-tv', { recursive: true });
      origPath = '/var/lib/islamic-tv/screensaver-orig.json';
    } catch (_) {}
  }

  async function applyOff() {
    if (!hasLuna) return;
    try {
      let hasOrig = false;
      try { await fsp.stat(origPath); hasOrig = true; } catch (_) {}
      if (!hasOrig) {
        const cur = await lunaCall('luna://com.webos.settingsservice/getSystemSettings', {
          category: 'general',
          keys: ['screenSaverEnabled']
        }).catch(() => null);
        const prev = cur && cur.settings && cur.settings.screenSaverEnabled ? String(cur.settings.screenSaverEnabled) : 'on';
        try {
          await fsp.writeFile(origPath, JSON.stringify({ screenSaverEnabled: prev, savedAt: Date.now() }), { mode: 0o600 });
        } catch (_) {}
      }
      const res = await lunaCall('luna://com.webos.settingsservice/setSystemSettings', {
        category: 'general',
        settings: { screenSaverEnabled: 'off' }
      });
      console.log('[saver] general.screenSaverEnabled=off returnValue=' + !!(res && res.returnValue));
    } catch (err) {
      console.warn('[saver] failed to set screenSaverEnabled=off:', err && err.message || err);
    }
  }

  function enable() {
    active = true;
    applyOff();
  }

  // Do NOT restore "on" during normal companion shutdown/restart so LG's stock saver
  // doesn't return when companion reloads. Restore only on explicit uninstall.
  function disable() {
    active = false;
  }

  async function restore() {
    active = false;
    if (!hasLuna) return;
    let prev = 'on';
    try {
      const saved = JSON.parse(await fsp.readFile(origPath, 'utf8'));
      if (saved && saved.screenSaverEnabled) prev = String(saved.screenSaverEnabled);
    } catch (_) {}
    await lunaCall('luna://com.webos.settingsservice/setSystemSettings', {
      category: 'general',
      settings: { screenSaverEnabled: prev }
    }).catch(() => {});
  }

  return { enable, disable, restore, isActive: () => active };
})();

// Universal 3-State Display Controller (0=normal, 1=dim, 2=screen off).
const DisplayCtrl = (() => {
  let journalPath = path.join(cacheDir, 'display-journal.json');
  if (hasLuna) {
    try {
      fs.mkdirSync('/var/lib/islamic-tv', { recursive: true });
      journalPath = '/var/lib/islamic-tv/display-journal.json';
    } catch (_) {
      journalPath = path.join(cacheDir, 'display-journal.json');
    }
  }

  const state = {
    step: 0,
    surface: 'home',
    powerState: 'Active',
    lastWakeMs: 0,
    dimSinceMs: 0
  };
  let queue = Promise.resolve();
  let powerProc = null, powerRetry = null, retryMs = 1000, powerRevision = 0;
  let gapTimer = null;
  let bootTimer = null;

  function enqueue(fn) {
    const p = queue.then(fn, fn);
    queue = p.catch(() => {});
    return p;
  }

  async function readBacklight() {
    if (!hasLuna) return { value: cachedBacklight != null ? cachedBacklight : 80, dimension: null, simulated: true };
    const r = await lunaCall('luna://com.webos.service.settings/getSystemSettings', {
      category: 'picture',
      keys: ['backlight']
    });
    const raw = r && r.settings && r.settings.backlight;
    const val = typeof raw === 'number' || (typeof raw === 'string' && raw.trim()) ? Number(raw) : NaN;
    if (!r || r.returnValue === false || !validBacklight(val)) throw new Error('Unable to read backlight');
    cachedBacklight = Math.max(0, Math.min(100, Math.round(val)));
    cachedBacklightAt = Date.now();
    return {
      value: val,
      dimension: (r && r.dimension) || null
    };
  }

  async function writeBacklight(val, dimension) {
    const num = Math.max(0, Math.min(100, Math.round(Number(val))));
    if (!hasLuna) {
      if (Number.isFinite(num)) { cachedBacklight = num; cachedBacklightAt = Date.now(); }
      return { ok: true, simulated: true };
    }
    const payload = Object.assign(
      { category: 'picture', settings: { backlight: String(val) } },
      dimension ? { dimension } : {}
    );
    const result = await lunaCall('luna://com.webos.service.settings/setSystemSettings', payload);
    if (!result || result.returnValue !== true) throw new Error('TV rejected backlight change');
    if (Number.isFinite(num)) { cachedBacklight = num; cachedBacklightAt = Date.now(); }
    return result;
  }

  function validBacklight(value) {
    return Number.isFinite(value) && value >= 0 && value <= 100;
  }

  // The last daytime backlight seen while the panel was not dimmed by us. A read at
  // or below the night level (an On-Timer wake has reported 0) is never trusted as the
  // value to restore. Only an explicit user choice may make a value below 10 good.
  const MIN_RESTORE = 10, FALLBACK_BACKLIGHT = 80;
  const goodPath = path.join(path.dirname(journalPath), 'display-good-backlight.json');
  let lastGood = null;
  try {
    const saved = JSON.parse(fs.readFileSync(goodPath, 'utf8'));
    if (saved && validBacklight(saved.value) && (saved.value >= MIN_RESTORE || saved.user === true)) lastGood = saved;
  } catch (_) {}
  let goodWrite = Promise.resolve();
  function rememberGood(value, user) {
    const v = Math.round(Number(value));
    if (!validBacklight(v) || (v < MIN_RESTORE && !user)) return;
    if (lastGood && lastGood.value === v && !!lastGood.user === !!user) return;
    lastGood = { value: v, user: !!user, at: Date.now() };
    const payload = JSON.stringify(lastGood);
    goodWrite = goodWrite.then(async () => {
      const tmp = goodPath + '.' + process.pid + '.tmp';
      try {
        await fsp.writeFile(tmp, payload, { mode: 0o600 });
        await fsp.rename(tmp, goodPath);
      } catch (err) {
        await fsp.unlink(tmp).catch(() => {});
      }
    });
    return goodWrite;
  }
  function userLow(value) {
    return !!(lastGood && lastGood.user && lastGood.value === value);
  }
  function lowRead(value) {
    return value < MIN_RESTORE || value <= PowerSaverCtrl.resolveNightBacklight();
  }
  // A low read is doubted only where the evidence points: shortly after a wake or power
  // change (an On-Timer wake read 0), or when it is the level we wrote for a dim that was
  // never restored. Anywhere else a low value is the user's own picture setting.
  const WAKE_WINDOW_MS = 60000, startedAt = Date.now();
  let lastDimValue = null;
  function doubtful(value) {
    if (!lowRead(value) || userLow(value)) return false;
    return Date.now() - Math.max(state.lastWakeMs, startedAt) < WAKE_WINDOW_MS ||
      (lastDimValue !== null && value === lastDimValue);
  }
  function safeOriginal() {
    return lastGood && lastGood.value >= MIN_RESTORE ? lastGood.value : FALLBACK_BACKLIGHT;
  }
  // Observed with the panel at its normal level (not dimmed, no journal pending).
  function noteBacklight(value, user) {
    if (user) return rememberGood(value, true);
    if (state.step !== 0 || state.powerState !== 'Active') return;
    fsp.stat(journalPath).then(() => {}, () => rememberGood(value, false));
  }

  // Read the value to journal. Only a doubtful first read is retried once the panel settles;
  // if it stays low it is marked bogus and the last good value is journaled instead.
  async function readOriginal() {
    let info = await readBacklight();
    const first = Math.round(Number(info.value));
    if (doubtful(first)) {
      try { await fsp.stat(journalPath); return info; } catch (_) {}
      for (let attempt = 0; attempt < 2 && lowRead(Math.round(Number(info.value))); attempt++) {
        console.log('[display] backlight read ' + info.value + ' looks wrong; retrying');
        await delay(1500);
        info = await readBacklight();
      }
      const value = Math.round(Number(info.value));
      if (lowRead(value) && !userLow(value)) return Object.assign({}, info, { bogus: true });
    }
    const value = Math.round(Number(info.value));
    // A low value outside a wake is the user's own setting: keep it as good.
    try { await fsp.stat(journalPath); } catch (_) { rememberGood(value, lowRead(value)); }
    return info;
  }

  async function saveJournalIfNeeded(info) {
    if (!info || !validBacklight(info.value)) throw new Error('Invalid original backlight');
    try { await fsp.stat(journalPath); return false; } catch (_) {}
    let value = Math.round(Number(info.value));
    if (info.bogus) {
      const replacement = safeOriginal();
      console.warn('[display] refusing to journal backlight=' + value + ' as original; using ' + replacement);
      value = replacement;
    }
    const payload = JSON.stringify({
      value,
      dimension: info.dimension || null,
      trusted: !info.bogus,
      savedAt: Date.now()
    });
    const tmp = journalPath + '.' + process.pid + '.tmp';
    try {
      await fsp.writeFile(tmp, payload, { mode: 0o600 });
      await fsp.rename(tmp, journalPath);
      console.log('[display] journaled backlight=' + value);
      return true;
    } catch (err) {
      await fsp.unlink(tmp).catch(() => {});
      throw err;
    }
  }

  async function restoreFromJournal() {
    let raw;
    try {
      raw = await fsp.readFile(journalPath, 'utf8');
    } catch (err) {
      if (err && err.code === 'ENOENT') return false;
      throw err;
    }
    const j = JSON.parse(raw);
    if (!j || !validBacklight(j.value)) throw new Error('Invalid backlight journal');
    let value = Math.round(j.value);
    // Journals from before this release carry no trust mark; a low value there is not restored.
    if (value < MIN_RESTORE && j.trusted !== true && !userLow(value)) {
      const replacement = safeOriginal();
      console.warn('[display] journal held backlight=' + value + '; restoring ' + replacement + ' instead');
      value = replacement;
    }
    await writeBacklight(value, j.dimension || null);
    lastDimValue = null;
    await fsp.unlink(journalPath);
    console.log('[display] restored backlight=' + value + ' from journal');
    return true;
  }

  function commitStep(step, surface) {
    state.step = step;
    state.surface = surface;
    state.dimSinceMs = step === 1 ? Date.now() : 0;
    TvMedia.emitEvent({ type: 'display-mode', step, surface });
  }

  async function reconcilePower() {
    if (!hasLuna) return;
    const result = await lunaCall('luna://com.webos.service.tvpower/power/getPowerState', {});
    if (!result || !result.state || result.returnValue === false) return;
    if (isStandbyState(result.state)) return acceptPowerState(result);
    state.powerState = result.state;
    if (result.state === 'Screen Off' && state.step !== 2) commitStep(2, state.surface);
    if (result.state === 'Active' && state.step === 2) {
      let hasJournal = false;
      try { await fsp.stat(journalPath); hasJournal = true; } catch (_) {}
      if (hasJournal) commitStep(1, state.surface);
      else commitStep(0, 'home');
    }
  }

  function getStatus() {
    return {
      ok: true,
      step: state.step,
      mode: ['active', 'night_dim', 'screen_off'][state.step],
      surface: state.surface,
      powerState: state.powerState,
      lastWakeMs: state.lastWakeMs,
      dimSinceMs: state.dimSinceMs
    };
  }

  function setStep(targetStep, opts) {
    const target = Number(targetStep);
    if (target !== 0 && target !== 1 && target !== 2) {
      return Promise.reject(Object.assign(new Error('Invalid display step'), { status: 400 }));
    }
    // Old Home pages POST a reset on webOSRelaunch. Drop it before both
    // markActivity and enqueue: an in-flight timer dim still reports step 0,
    // and a queued restore would undo it even without cancelling the timer.
    if (target === 0 && opts && opts.implicitLauncher) {
      if (PowerSaverCtrl.hasAutoWake()) {
        console.log('[display] ignored implicit Home reset during auto-wake (step=' + state.step + ')');
        return Promise.resolve(getStatus());
      }
      if (state.step === 0) return Promise.resolve(getStatus());
    }
    if (!(opts && opts.internal)) PowerSaverCtrl.markActivity('display-mode');
    return enqueue(async () => {
      try {
        if (target !== 2 && (state.powerState === 'Screen Off' || state.step === 2)) {
          await screen(true);
          state.powerState = 'Active';
        }
        if (target === 1) {
          const fg = hasLuna ? await FgApp.get().catch(() => null) : null;
          const appId = fg && fg.appId;
          const home = !appId || appId === 'com.webos.app.home' || appId === 'com.webos.app.screensaver';
          const nightBl = PowerSaverCtrl.resolveNightBacklight();
          const info = await readOriginal();
          await saveJournalIfNeeded(info);
          await writeBacklight(home ? nightBl : Math.min(5, nightBl), info.dimension);
          lastDimValue = home ? nightBl : Math.min(5, nightBl);
          commitStep(1, home ? 'home' : 'external');
          if (home) ScreenSaverVeto.enable();
          else if (hasLuna) {
            lunaCall('luna://com.webos.notification/createToast', {
              message: 'تعتيم ليلي: اضغط Apps مرة أخرى لإطفاء الشاشة'
            }).catch(() => {});
          }
        } else if (target === 2) {
          await delay(260);
          if (opts && opts.stillIdle && !opts.stillIdle()) return getStatus();
          await screen(false);
          state.powerState = 'Screen Off';
          commitStep(2, state.surface);
          await delay(450);
          await restoreFromJournal();
        } else {
          await restoreFromJournal();
          ScreenSaverVeto.enable();
          commitStep(0, 'home');
        }
        return getStatus();
      } catch (err) {
        await reconcilePower().catch(e => console.warn('[display] power query failed:', e.message));
        throw err;
      }
    });
  }

  function cycleAppsKey() {
    if (Date.now() - state.lastWakeMs < 1500 && state.step === 0) return Promise.resolve(getStatus());
    if (state.step === 0) return setStep(1);
    if (state.step === 1) return setStep(2);
    return setStep(0);
  }

  function isStandbyState(s) {
    return s === 'Active Standby' || s === 'Suspend' || s === 'Power Off' || s === 'Always Ready' || s === 'Standby';
  }

  function handleSuspendOrOff(reason) {
    console.log('[power] reset due to ' + reason);
    PowerSaverCtrl.noteStandby();
    SleepCtrl.set({ minutes: 0 });
    PowerSaverCtrl.clearAutoWake();
    TvMedia.handleStop();
    ScreenSaverVeto.disable();
    enqueue(async () => {
      await restoreFromJournal();
      commitStep(0, 'home');
    }).catch(err => console.warn('[display] suspend restore failed:', err.message));
  }

  function startWatchers() {
    // Boot restore: if TV was powered off while dimmed, always restore normal backlight.
    bootTimer = setTimeout(() => {
      bootTimer = null;
      enqueue(() => state.step !== 1 && restoreFromJournal())
        .catch(err => console.warn('[display] boot restore failed:', err.message));
    }, 1000);
    if (bootTimer.unref) bootTimer.unref();

    // Suspend-gap detector (Quick Start+ resume).
    let lastTick = Date.now();
    gapTimer = setInterval(() => {
      const now = Date.now();
      const gap = now - lastTick;
      lastTick = now;
      if (!hasLuna || gap <= 30000 || now - state.lastWakeMs < 15000) return;
      const revision = powerRevision;
      lunaCall('luna://com.webos.service.tvpower/power/getPowerState', {}).then(msg => {
        if (gapTimer && revision === powerRevision) acceptPowerState(msg);
      }).catch(() => {});
    }, 5000);
    if (gapTimer.unref) gapTimer.unref();
    if (hasLuna) subscribePower();
  }

  function subscribePower() {
    powerRetry = null;
    const child = spawn(luna, [
      '-i', 'luna://com.webos.service.tvpower/power/getPowerState',
      JSON.stringify({ subscribe: true })
    ], { stdio: ['ignore', 'pipe', 'ignore'] });
    powerProc = child;
    const started = Date.now();
    function reconnect() {
      if (powerProc !== child) return;
      powerProc = null;
      if (Date.now() - started >= 60000) retryMs = 1000;
      powerRetry = setTimeout(subscribePower, retryMs);
      powerRetry.unref();
      retryMs = Math.min(30000, retryMs * 2);
    }
    child.once('error', reconnect);
    child.once('exit', reconnect);
    if (child.stdout) child.stdout.on('data', createJsonStreamParser(msg => {
      if (powerProc === child) acceptPowerState(msg);
    }));
  }

  function acceptPowerState(msg) {
    if (!msg || msg.returnValue === false) return;
    powerRevision++;
    const next = msg && typeof msg.state === 'string' ? msg.state : '';
    if (!next) return;
    const prev = state.powerState;
    state.powerState = next;
    if (prev !== next) console.log('[power] state ' + prev + ' -> ' + next);
    if (next === 'Screen Off' && state.step !== 2) {
      commitStep(2, state.surface);
    } else if (prev === 'Screen Off' && next === 'Active') {
      state.lastWakeMs = Date.now();
      PowerSaverCtrl.noteWake();
      if (state.step === 2) {
        setStep(0, { internal: true }).catch(() => {});
      } else {
        enqueue(() => state.step !== 1 && restoreFromJournal()).catch(() => {});
      }
    } else if (isStandbyState(prev) && next === 'Active') {
      state.lastWakeMs = Date.now();
      PowerSaverCtrl.noteWake();
      ScreenSaverVeto.enable();
      PowerSaverCtrl.checkPrayerWakeOnBoot().then(matched => {
        if (!matched) {
          const t = setTimeout(() => PowerSaverCtrl.checkPrayerWakeOnBoot().catch(() => {}), 2500);
          if (t.unref) t.unref();
        }
      }).catch(() => {});
    } else if (prev !== next && isStandbyState(next)) {
      handleSuspendOrOff('powerState=' + next);
    }
  }

  function shutdown() {
    clearTimeout(powerRetry);
    if (bootTimer) { clearTimeout(bootTimer); bootTimer = null; }
    if (gapTimer) { clearInterval(gapTimer); gapTimer = null; }
    const child = powerProc;
    powerProc = null;
    if (child) {
      try { child.kill('SIGTERM'); } catch (_) {}
      try { child.kill('SIGKILL'); } catch (_) {}
    }
    ScreenSaverVeto.disable();
  }

  function applyNightBacklight() {
    return enqueue(async () => {
      if (state.step !== 1 || state.surface !== 'home') return false;
      if (!hasLuna) return true;
      try {
        const info = await readOriginal();
        await saveJournalIfNeeded(info);
        const nightBl = PowerSaverCtrl.resolveNightBacklight();
        await writeBacklight(nightBl, info.dimension);
        lastDimValue = nightBl;
        return true;
      } catch (err) {
        console.warn('[display] apply night backlight:', err.message);
        return false;
      }
    });
  }

  function restoreBacklight() {
    return enqueue(async () => {
      await restoreFromJournal();
      if (state.step === 1) commitStep(0, 'home');
    });
  }

  return { setStep, cycleAppsKey, getStatus, applyNightBacklight, restoreBacklight, startWatchers, shutdown, noteBacklight };
})();

// Power Optimization, Idle Auto-Off & Prayer-Window Auto-Wake (LG Hardware On Timer).
const PowerSaverCtrl = (() => {
  const DEFAULTS = {
    nightBacklight: 'auto',
    idleAction: 'off',
    idleMinutes: 15,
    prayerWake: false,
    wakeBeforeMin: 5,
    afterAdhanOff: '5m',
    stayAfterMin: 5,
    fajrNightDim: true
  };
  const VALID_IDLE_ACTIONS = new Set(['off', 'screen_off', 'standby']);
  const VALID_AFTER_ADHAN_OFF = new Set(['immediate', '5m', 'iqama', '30m']);
  const configPath = path.join(storageDir, 'power-config.json');
  const prayersPath = path.join(storageDir, 'prayers-schedule.json');

  let cfg = Object.assign({}, DEFAULTS);
  let prayers = [];
  let nextWake = null;
  const bootStartedAt = Date.now();
  let lastActivityMs = bootStartedAt, activityGen = 0;
  let lastManualInputAt = 0;
  let lastStandbyAt = 0;
  let autoWakeSession = null;
  let armedWake = null, alarm = {}, suhoor = [], alarmTimer = null, alarmStop = null;
  let alarmToken = null;
  let checkingBoot = true;
  try { armedWake = readStored('auto-wake.json', null); } catch (_) {}
  try { alarm = readStored('suhoor.json', {}) || {}; } catch (_) {}
  let lastBootCheckMs = 0, pendingReason = false;
  let standbyInFlight = false, lastProbeFailed = false;
  let idleTimer = null;
  let bootWakeTimer = null;
  let postAdhanStandbyTimer = null;
  let timerQueue = Promise.resolve();
  let powerConfigQueue = Promise.resolve();
  let disarmPending = false;

  function enqueueConfigOp(fn) {
    const p = powerConfigQueue.then(fn, fn);
    powerConfigQueue = p.catch(() => {});
    return p;
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function sanitizeConfigPatch(raw, strict) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      if (strict) fail(400, 'Invalid power config');
      return {};
    }
    const out = {};
    if (Object.prototype.hasOwnProperty.call(raw, 'nightBacklight')) {
      const v = raw.nightBacklight;
      if (v === 'auto') {
        out.nightBacklight = 'auto';
      } else {
        const n = typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN;
        if (Number.isFinite(n) && n >= 0 && n <= 20) out.nightBacklight = Math.round(n);
        else if (strict) fail(400, 'Invalid nightBacklight');
      }
    }
    if (Object.prototype.hasOwnProperty.call(raw, 'idleAction')) {
      const v = raw.idleAction;
      if (typeof v === 'string' && VALID_IDLE_ACTIONS.has(v)) out.idleAction = v;
      else if (strict) fail(400, 'Invalid idleAction');
    }
    if (Object.prototype.hasOwnProperty.call(raw, 'idleDimMin')) {
      const n = Number(raw.idleDimMin);
      if (Number.isInteger(n) && n >= 0 && n <= 240) {
        if (n) out.idleMinutes = n;
        if (!n) out.idleAction = 'off';
        else if (!raw.idleAction && cfg.idleAction === 'off') out.idleAction = 'screen_off';
      } else if (strict) fail(400, 'Invalid idleDimMin');
    } else if (Object.prototype.hasOwnProperty.call(raw, 'idleMinutes')) {
      const n = Number(raw.idleMinutes);
      if (Number.isInteger(n) && n >= 1 && n <= 240) {
        out.idleMinutes = n;
        // An explicit timed power-off request means standby. Old saved configs
        // always included the remembered duration, even when idle was disabled.
        if (strict && raw.idleAction === 'off') out.idleAction = 'standby';
      } else if (strict) fail(400, 'Invalid idleMinutes');
    }
    if (typeof raw.fajrNightDim === 'boolean') out.fajrNightDim = raw.fajrNightDim;
    if (Object.prototype.hasOwnProperty.call(raw, 'prayerWake')) {
      if (typeof raw.prayerWake === 'boolean') out.prayerWake = raw.prayerWake;
      else if (strict) fail(400, 'Invalid prayerWake');
    }
    if (Object.prototype.hasOwnProperty.call(raw, 'wakeBeforeMin')) {
      const n = Number(raw.wakeBeforeMin);
      if (Number.isInteger(n) && n >= 1 && n <= 60) out.wakeBeforeMin = n;
      else if (strict) fail(400, 'Invalid wakeBeforeMin');
    }
    if (Object.prototype.hasOwnProperty.call(raw, 'stayAfterMin')) {
      const n = Number(raw.stayAfterMin);
      if (Number.isInteger(n) && n >= 5 && n <= 180) out.stayAfterMin = n;
      else if (strict) fail(400, 'Invalid stayAfterMin');
    }
    if (Object.prototype.hasOwnProperty.call(raw, 'afterAdhanOff')) {
      const v = raw.afterAdhanOff === '0m' ? 'immediate' : raw.afterAdhanOff;
      if (typeof v === 'string' && (VALID_AFTER_ADHAN_OFF.has(v) || (/^\d+m$/.test(v) && parseInt(v,10) >= 5 && parseInt(v,10) <= 180))) out.afterAdhanOff = v;
      else if (strict) fail(400, 'Invalid afterAdhanOff');
    }
    if (out.stayAfterMin && !out.afterAdhanOff) out.afterAdhanOff = out.stayAfterMin + 'm';
    if (out.afterAdhanOff && out.afterAdhanOff !== 'iqama' && out.afterAdhanOff !== 'immediate') out.stayAfterMin = parseInt(out.afterAdhanOff, 10);
    return out;
  }

  function sanitizePrayers(list, strict) {
    if (!Array.isArray(list)) {
      if (strict) fail(400, 'Invalid prayers list');
      return [];
    }
    if (strict && (list.length < 5 || list.length > 40)) {
      fail(400, 'Prayers list must contain 5 to 40 entries');
    }
    const clean = [];
    for (const item of list) {
      if (!item || typeof item !== 'object') {
        if (strict) fail(400, 'Invalid prayer entry');
        continue;
      }
      const key = typeof item.key === 'string' ? item.key.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      const timeMs = Number(item.timeMs);
      if (!key || !name || !Number.isFinite(timeMs) || timeMs <= 0) {
        if (strict) fail(400, 'Invalid prayer entry');
        continue;
      }
      clean.push({ key, name, timeMs: Math.trunc(timeMs) });
    }
    clean.sort((a, b) => a.timeMs - b.timeMs);
    return clean;
  }

  function loadFromDisk() {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        cfg = Object.assign({}, DEFAULTS, sanitizeConfigPatch(parsed, false));
      }
    } catch (err) {
      console.warn('[power] config load failed:', err.message);
    }
    try {
      if (fs.existsSync(prayersPath)) {
        const parsed = JSON.parse(fs.readFileSync(prayersPath, 'utf8'));
        prayers = sanitizePrayers(Array.isArray(parsed) ? parsed : (parsed && parsed.prayers), false);
      }
    } catch (err) {
      console.warn('[power] prayers load failed:', err.message);
    }
  }

  function enqueueTimerOp(fn) {
    const p = timerQueue.then(fn, fn);
    timerQueue = p.catch(() => {});
    return p;
  }

  function resolveNightBacklight() {
    if (cfg.nightBacklight === 'auto') {
      const h = new Date().getHours();
      return (h >= 18 || h < 6) ? 0 : 10;
    }
    const n = Number(cfg.nightBacklight);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(20, Math.round(n)));
  }

  async function setTimerSettings(settings) {
    if (!hasLuna) return { ok: true, simulated: true };
    timerWriteSeq++;
    let result;
    try {
      result = await lunaCall('luna://com.webos.service.settings/setSystemSettings', { category: 'time', settings });
    } finally {
      lastTimerWriteAt = Date.now();
    }
    if (!result || result.returnValue !== true) throw new Error('TV rejected prayer wake timer');
    return result;
  }

  async function armOnTimer(hour, minute) {
    await disarmOnTimer();
    await setTimerSettings({
      onTimerHour: String(hour), onTimerMinute: String(minute),
      onTimerWeekday: '0', onTimerAppId: 'com.webos.app.home'
    });
    return setTimerSettings({ onTimerEnable: 'on' });
  }

  function disarmOnTimer() {
    return setTimerSettings({ onTimerEnable: 'off' });
  }

  // The On Timer is LG's own. One bedroom Asr wake never fired although the same writes worked on the
  // other TV, so the cause is unknown. Three safeguards, none of which can make a good timer worse:
  // 1. Read it back in standby (90 s after, every 20 min, ~5 min before the wake). Repair only a definite
  //    mismatch, never pass through "off" unless the timer is already wrong and on, and never write in
  //    the last 4 min (LG reserves the wake ~60 s ahead). An unreadable timer is "unknown": read-only.
  // 2. If the TV is still asleep 60 s after the wake time, power it on ourselves and verify that wake.
  // 3. Log every wake that did not come, with the TV's own setting.
  const TIMER_SETTLE_MS = 90 * 1000, TIMER_PERIODIC_MS = 20 * 60000, TIMER_PREWAKE_MS = 6 * 60000;
  const TIMER_WRITE_LEAD_MS = 4 * 60000, TIMER_MAX_REPAIRS = 3;
  const RECOVER_AFTER_MS = 60 * 1000, RECOVER_UNTIL_MS = 4 * 60000, COMPANION_WAKE_GRACE_MS = 5 * 60000;
  const SOFT_MAX_MS = 2 * 60 * 60000, OWN_WAKE_SETTLE_MS = 30 * 1000;
  let timerChecks = { settle: false, preWake: '', missed: '', repairs: {}, retryAt: 0, good: '', unknownLogged: false };
  let lastTimerCheckAt = 0, timerCheckInFlight = false, standbyEpisode = false, lastWakeAt = 0;
  let timerWriteSeq = 0, lastTimerWriteAt = 0, companionWake = null;

  async function readOnTimer() {
    const res = await lunaCall('luna://com.webos.service.settings/getSystemSettings', { category: 'time',
      keys: ['onTimerEnable', 'onTimerHour', 'onTimerMinute', 'onTimerWeekday', 'onTimerAppId'] }).catch(() => null);
    const s = res && res.returnValue !== false && res.settings;
    return s && typeof s === 'object' ? s : null;
  }

  function describeTimer(t) {
    if (!t) return 'unreadable';
    return String(t.onTimerEnable) + ' ' + pad2(Number(t.onTimerHour)) + ':' + pad2(Number(t.onTimerMinute));
  }

  function wakeKey(w) { return w.occurrenceId + '@' + w.wakeMs; }

  // 'ok', 'wrong' or 'unknown' (missing or partial read: never a reason to write).
  // Only a plain 0-23 / 0-59 number counts. null, '' or other forms are "unknown", never 0.
  function timerNum(v, max) {
    const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d{1,2}\s*$/.test(v) ? Number(v) : NaN;
    return Number.isInteger(n) && n >= 0 && n <= max ? n : NaN;
  }
  function classifyTimer(t, w) {
    if (!t || (t.onTimerEnable !== 'on' && t.onTimerEnable !== 'off') ||
        Number.isNaN(timerNum(t.onTimerHour, 23)) || Number.isNaN(timerNum(t.onTimerMinute, 59))) return 'unknown';
    return t.onTimerEnable === 'on' && timerTargetOk(t, w) ? 'ok' : 'wrong';
  }

  // Only enable, hour and minute decide. How LG reports weekday and app is unknown, so they are logged
  // once (noteTimerExtras) rather than compared: a mismatch there must not re-write a good timer.
  let timerExtrasLogged = false;
  function timerTargetOk(t, w) {
    return timerNum(t.onTimerHour, 23) === w.hour && timerNum(t.onTimerMinute, 59) === w.minute;
  }
  function noteTimerExtras(t) {
    if (timerExtrasLogged || !t) return;
    timerExtrasLogged = true;
    console.log('[power] On Timer fields: weekday=' + JSON.stringify(t.onTimerWeekday) + ' app=' + JSON.stringify(t.onTimerAppId));
  }

  // A timer that is off only needs its time (if wrong) and "on": a failed write leaves it no worse.
  // A timer that is on at the wrong time is already useless, so the full off/set/on is safe there.
  async function repairOnTimer(w, t) {
    if (t.onTimerEnable === 'on') return armOnTimer(w.hour, w.minute);
    if (!timerTargetOk(t, w)) {
      await setTimerSettings({ onTimerHour: String(w.hour), onTimerMinute: String(w.minute),
        onTimerWeekday: '0', onTimerAppId: 'com.webos.app.home' });
    }
    return setTimerSettings({ onTimerEnable: 'on' });
  }

  function inStandby() {
    const ps = DisplayCtrl.getStatus().powerState;
    return ps === 'Active Standby' || ps === 'Suspend' || ps === 'Power Off' || ps === 'Always Ready' || ps === 'Standby';
  }

  // Still the wake we armed, and still wanted by the current settings (a change may be queued behind us).
  function timerOwned(w) {
    if (!w || w !== nextWake || !w.armed || !armedWake || !armedWake.armed || disarmPending ||
        armedWake.occurrenceId !== w.occurrenceId || armedWake.wakeAt !== w.wakeMs) return false;
    if (w.key === 'suhoor') { const a = nextAlarm(); return !!a && a.key + ':' + a.timeMs === w.occurrenceId; }
    return !!cfg.prayerWake && AdhanCtrl.announces(w.key, armedWake.prayerTimeMs);
  }

  // Not a missed wake if the TV was on, switched off, or used around the wake time; and only while the
  // Adhan can still be heard. Suhoor alarms are not recovered (their own alarm logic owns that time).
  function recoveryBlocked(w, now) {
    const since = w.wakeMs - 90000;
    if (w.key === 'suhoor') return 'suhoor alarm';
    if (lastWakeAt >= since || lastStandbyAt >= since || lastManualInputAt >= since || lastSoftInputAt >= since) {
      return 'the TV was in use around the wake time';
    }
    if (now >= armedWake.prayerTimeMs + 30000) return 'too late for the Adhan';
    return '';
  }

  // LG switches the one-shot timer off after it fires, which can undo an arm made in the first seconds of
  // a wake (living room, 22 Dec: "TV has off 18:18"). beforeOff: check and repair while still Active, since
  // a timer written later, in Always Ready, is stored but does not wake the TV (bedroom, 22 Dec).
  function verifyOnTimer(why, beforeOff) {
    lastTimerCheckAt = Date.now();
    return enqueueTimerOp(async () => {
      const w = nextWake;
      if (!hasLuna || !timerOwned(w) || (!beforeOff && !inStandby())) return null;
      const want = pad2(w.hour) + ':' + pad2(w.minute);
      const t = await readOnTimer();
      if (!timerOwned(w) || (!beforeOff && !inStandby())) return null;
      noteTimerExtras(t);
      const state = classifyTimer(t, w);
      if (state === 'unknown') {
        if (!timerChecks.unknownLogged) {
          timerChecks.unknownLogged = true;
          console.warn('[power] On Timer unreadable (' + why + '); checks stay read-only');
        }
        return null;
      }
      if (state === 'ok') {
        if (timerChecks.good !== wakeKey(w)) {
          timerChecks.good = wakeKey(w);
          console.log('[power] On Timer checked (' + why + '): on ' + want + ' for ' + w.key);
        }
        return true;
      }
      timerChecks.good = '';
      const k = wakeKey(w), tries = timerChecks.repairs[k] || 0;
      if (tries >= TIMER_MAX_REPAIRS) return false;
      if (w.wakeMs - Date.now() < TIMER_WRITE_LEAD_MS + 20000) {
        console.warn('[power] On Timer wrong (' + why + '): TV has ' + describeTimer(t) + ', too close to the wake to touch');
        timerChecks.repairs[k] = TIMER_MAX_REPAIRS;
        return false;
      }
      timerChecks.repairs[k] = tries + 1;
      console.warn('[power] On Timer wrong (' + why + '): expected on ' + want + ', TV has ' + describeTimer(t) + '; repairing');
      let good = false;
      try {
        await repairOnTimer(w, t);
        good = classifyTimer(await readOnTimer(), w) === 'ok';
      } catch (err) {
        console.warn('[power] On Timer repair failed (' + why + '):', err && err.message);
      }
      if (good) console.log('[power] On Timer repaired (' + why + '): on ' + want + ' for ' + w.key);
      else timerChecks.retryAt = Date.now() + 25000;
      return good;
    });
  }

  async function recoverMissedWake(w) {
    const t = await readOnTimer();
    const now = Date.now();
    const blocked = !timerOwned(w) ? 'the wake changed' : !inStandby() ? 'the TV is on' : autoWakeSession ? 'a wake is running' :
      recoveryBlocked(w, now);
    console.warn('[power] On Timer did not wake the TV for ' + w.key + ' at ' + pad2(w.hour) + ':' + pad2(w.minute) +
      ' (power=' + DisplayCtrl.getStatus().powerState + ', TV timer ' + describeTimer(t) + ')' +
      (blocked ? '; no recovery: ' + blocked : '; powering on'));
    if (blocked) return;
    companionWake = { occurrenceId: w.occurrenceId, at: now };
    // LG rejects the call without a reason ("'reason' is needed, invalid param"): seen at Maghrib, 22 Dec.
    const res = await lunaCall('luna://com.webos.service.tvpower/power/powerOn', { reason: 'remoteKey' }).catch(() => null);
    if (res && res.returnValue === false) {
      console.warn('[power] power-on for the missed ' + w.key + ' wake was refused; will retry (' +
        String(res.errorText || res.errorCode || 'no error text').slice(0, 120) + ')');
      companionWake = null;
      timerChecks.missed = '';
      // The TV came on meanwhile, but not because of us: it is a person's, not an unattended wake.
      const s = autoWakeSession;
      if (s && s.ownWakeAt && s.occurrenceId === w.occurrenceId) {
        clearAutoWake();
        console.log('[power] auto-wake for ' + w.key + ' dropped: the TV was switched on by someone else');
        if (s.nightDim) DisplayCtrl.restoreBacklight().catch(() => {});
      }
    } else if (!res || res.returnValue !== true) {
      console.warn('[power] power-on for the missed ' + w.key + ' wake did not answer clearly; waiting for the TV');
    }
  }

  // Our own power-on that never became a verified wake (the wake changed, or no answer): do not leave the
  // TV on. Expire a pending power-on that never brought the TV up.
  function checkCompanionWake(now) {
    const c = companionWake;
    if (!c || autoWakeSession) return;
    const ps = DisplayCtrl.getStatus().powerState;
    if (ps === 'Active' && lastWakeAt >= c.at && now - lastWakeAt > 20000) {
      // Someone is using it now, or we have tried for 10 min: leave it to them.
      if (lastManualInputAt >= c.at || lastSoftInputAt >= c.at || (c.tries || 0) >= 20) { companionWake = null; return; }
      if (!c.tries) console.warn('[power] recovery power-on could not be verified as the ' + c.occurrenceId.split(':')[0] + ' wake; back to standby');
      c.tries = (c.tries || 0) + 1;
      // Retried on each tick: a probe can fail, or another app can be in front for a moment.
      goStandby(activityGen, null, { ignoreDue: true }).catch(err => console.warn('[power] standby:', err.message));
    } else if (ps !== 'Active' && c.tries) {
      companionWake = null;
    } else if (!c.tries && now - c.at > COMPANION_WAKE_GRACE_MS) {
      companionWake = null;
      console.warn('[power] recovery power-on did not bring the TV up');
    }
  }

  function checkOnTimerTick(now) {
    if (!hasLuna) return;
    checkCompanionWake(now);
    if (timerCheckInFlight) return;
    const w = nextWake;
    let job = null;
    if (timerOwned(w) && !autoWakeSession && inStandby() && now >= w.wakeMs + RECOVER_AFTER_MS &&
        now < w.wakeMs + RECOVER_UNTIL_MS && timerChecks.missed !== wakeKey(w)) {
      timerChecks.missed = wakeKey(w);
      timerCheckInFlight = true;
      recoverMissedWake(w).catch(() => {}).finally(() => { timerCheckInFlight = false; });
      return;
    }
    if (!inStandby() || !standbyEpisode) return;
    const since = now - lastStandbyAt;
    if (!timerChecks.settle && since >= TIMER_SETTLE_MS) { timerChecks.settle = true; job = 'standby settled'; }
    else if (timerChecks.retryAt && now >= timerChecks.retryAt) { timerChecks.retryAt = 0; job = 'retry'; }
    else if (w && timerChecks.preWake !== wakeKey(w) && w.wakeMs - now <= TIMER_PREWAKE_MS &&
      w.wakeMs - now >= TIMER_WRITE_LEAD_MS) { timerChecks.preWake = wakeKey(w); job = 'before wake'; }
    else if (now - lastTimerCheckAt >= TIMER_PERIODIC_MS || now < lastTimerCheckAt) job = 'periodic';
    if (!job) return;
    timerCheckInFlight = true;
    verifyOnTimer(job).catch(() => {}).finally(() => { timerCheckInFlight = false; });
  }

  function armNextPrayerWake(opts) {
    const forceDisarm = !!(opts && opts.forceDisarm);
    return enqueueTimerOp(async () => {
      // Startup must consume the previously armed timer before replacing it.
      if (checkingBoot && armedWake) return nextWake;
      const now = Date.now();
      // Wake only for a prayer whose Adhan will play or show. Suhoor alarms stay independent.
      const candidates = (cfg.prayerWake ? prayers.filter(p => AdhanCtrl.announces(p.key, p.timeMs)) : [])
        .concat(nextAlarm() || []);
      // Never re-select the prayer that is waking the TV right now (LG can fire a few seconds early).
      const current = autoWakeSession ? autoWakeSession.occurrenceId : '';
      const chosen = candidates.map(p => Object.assign({}, p, {
        wakeAt: Math.floor((p.timeMs - (p.key === 'suhoor' ? 0 : cfg.wakeBeforeMin * 60000)) / 60000) * 60000
      })).filter(p => p.wakeAt > now && p.key + ':' + p.timeMs !== current).sort((a,b) => a.wakeAt - b.wakeAt)[0];
      if (!chosen) {
        if (forceDisarm || nextWake || armedWake || disarmPending) {
          try {
            await disarmOnTimer();
          } catch (err) {
            // Keep the armed record so a wake is still verified (and ends in standby); retry on the next tick.
            disarmPending = true;
            console.warn('[power] disarm On Timer failed:', err && err.message);
            return null;
          }
          disarmPending = false;
          await persist('auto-wake.json', 'null');
        }
        armedWake = nextWake = null;
        return null;
      }
      const chosenWakeMs = chosen.wakeAt;
      const occurrenceId = chosen.key + ':' + chosen.timeMs;
      const nightDim = chosen.key !== 'fajr' || cfg.fajrNightDim;
      const d = new Date(chosenWakeMs);
      const hour = d.getHours();
      const minute = d.getMinutes();
      const sameTimer = !!armedWake && armedWake.armed && !disarmPending && armedWake.occurrenceId === occurrenceId &&
        armedWake.prayerKey === chosen.key && armedWake.prayerTimeMs === chosen.timeMs && armedWake.wakeAt === chosenWakeMs;
      // Only the after-Adhan choice or Fajr dimming changed: update the record, leave LG's timer alone.
      if (sameTimer && nextWake && nextWake.armed && nextWake.occurrenceId === occurrenceId && nextWake.hour === hour &&
          nextWake.minute === minute && (armedWake.afterAdhanOff !== cfg.afterAdhanOff || armedWake.nightDim !== nightDim)) {
        Object.assign(armedWake, { afterAdhanOff: cfg.afterAdhanOff, nightDim });
        nextWake.nightDim = nightDim;
        await persist('auto-wake.json', JSON.stringify(armedWake));
        return nextWake;
      }
      const sameRecord = sameTimer && armedWake.afterAdhanOff === cfg.afterAdhanOff && armedWake.nightDim === nightDim;
      // Already armed for this exact wake: don't write it again (e.g. just before a power-off).
      // The standby checks read it back and repair it if LG lost it.
      if (sameRecord && nextWake && nextWake.armed && nextWake.occurrenceId === occurrenceId &&
          nextWake.wakeMs === chosenWakeMs && nextWake.hour === hour && nextWake.minute === minute) {
        return nextWake;
      }
      // After a restart (LG reboots daily): the saved record matches and LG still holds that timer.
      // After an LG reboot, far from the wake, write it as before (both Dhuhr wakes of 22 Dec fired from such
      // timers). Close to the wake, or when only the companion restarted, keep what LG holds: a re-write in
      // Always Ready would replace a timer that works with one that does not.
      if (sameRecord && !nextWake && hasLuna && (chosenWakeMs - now < 10 * 60000 || os.uptime() > 15 * 60)) {
        const kept = { key: chosen.key, occurrenceId, nightDim, name: chosen.name, wakeMs: chosenWakeMs, hour, minute, armed: true };
        const st = classifyTimer(await readOnTimer(), kept);
        if (st !== 'wrong') {
          nextWake = kept;
          console.log('[power] kept On Timer for ' + chosen.name + ' at ' + pad2(hour) + ':' + pad2(minute) +
            (st === 'ok' ? ' (already set)' : ' (unreadable; not touched this close to the wake)'));
          return nextWake;
        }
      }
      const owned = { occurrenceId, prayerKey: chosen.key,
        prayerTimeMs: chosen.timeMs, armedAt: now, wakeAt: chosenWakeMs, afterAdhanOff: cfg.afterAdhanOff,
        nightDim, armed: false };
      let armed = true;
      try {
        await persist('auto-wake.json', JSON.stringify(owned));
        armedWake = owned;
        await armOnTimer(hour, minute);
        owned.armed = true;
        disarmPending = false;
        await persist('auto-wake.json', JSON.stringify(owned));
        console.log('[power] armed On Timer for ' + chosen.name + ' at ' + pad2(hour) + ':' + pad2(minute));
      } catch (err) {
        armed = owned.armed = false;
        console.warn('[power] arm On Timer failed:', err && err.message);
      }
      nextWake = {
        key: chosen.key, occurrenceId: owned.occurrenceId, nightDim: owned.nightDim,
        name: chosen.name,
        wakeMs: chosenWakeMs,
        hour,
        minute,
        armed
      };
      return nextWake;
    });
  }

  async function safeToStandby(gen) {
    if (gen !== activityGen || !hasLuna) return false;
    // Launcher input arrived during this unattended wake: wait for it to stop (see markActivity).
    if (autoWakeSession && (autoWakeSession.softUntil || 0) > Date.now()) return false;
    // Bypass foreground cache. Either failed probe cancels unattended shutdown.
    const [fg, power] = await Promise.all([
      lunaCall(FG_URI, {}).catch(() => null),
      lunaCall('luna://com.webos.service.tvpower/power/getPowerState', {}).catch(() => null)
    ]);
    if (gen !== activityGen) return false;
    if (autoWakeSession && (autoWakeSession.softUntil || 0) > Date.now()) return false;
    if (!fg || fg.returnValue === false || !fg.appId || !power || power.returnValue === false) {
      lastProbeFailed = true;
      console.warn('[power] standby skipped (source=probe-failed)');
      return false;
    }
    if (fg.appId !== 'com.webos.app.home' || (power.state !== 'Active' && power.state !== 'Screen Off')) {
      if (autoWakeSession) console.log('[power] standby skipped (source=foreground-or-power)');
      return false;
    }
    return true;
  }

  async function goStandby(gen = activityGen, stillIdle, opts) {
    if (standbyInFlight) return;
    standbyInFlight = true;
    try {
      // Never sleep through a prayer wake that is due now (idle standby, or a session that ran long).
      const due = armedWake, now = Date.now();
      if (!(opts && opts.ignoreDue) && due && due.armed && (!autoWakeSession || due.occurrenceId !== autoWakeSession.occurrenceId) &&
          due.wakeAt - now < 2 * 60000 && now < due.prayerTimeMs + 6 * 60000) {
        console.log('[power] standby skipped: the ' + due.prayerKey + ' wake is due');
        return;
      }
      if (!await safeToStandby(gen) || gen !== activityGen || (stillIdle && !stillIdle())) return;
      console.log('[power] entering safe standby');
      TvMedia.handleStop();
      await AdhanCtrl.restoreVolume().catch(() => {});
      if (gen !== activityGen) return;
      await DisplayCtrl.restoreBacklight().catch(err => console.warn('[display] standby restore failed:', err.message));
      await delay(250);
      if (gen !== activityGen) return;
      if (cfg.prayerWake || nextAlarm()) {
        await armNextPrayerWake().catch(() => {});
        await verifyOnTimer('before power-off', true).catch(() => {});
        await timerQueue;
        // A timer written in the last few seconds (by anyone) gets time to settle before the power-off.
        const settle = lastTimerWriteAt + 5000 - Date.now();
        if (settle > 0) {
          await delay(settle);
          if (gen !== activityGen) return;
        }
      }
      if (hasLuna) {
        let res = null;
        try {
          if (!await safeToStandby(gen) || gen !== activityGen || (stillIdle && !stillIdle())) return;
          res = await lunaCall('luna://com.webos.service.tvpower/power/powerOff', { reason: 'remoteKey' });
        } catch (err) {
          console.warn('[power] powerOff remoteKey failed:', err && err.message);
        }
        if (!res || res.returnValue !== true) {
          await delay(600);
          try {
            if (!await safeToStandby(gen) || gen !== activityGen || (stillIdle && !stillIdle())) return;
            res = await lunaCall('luna://com.webos.service.tvpower/power/powerOff', { reason: 'localKey' });
            if (!res || res.returnValue !== true) console.warn('[power] powerOff rejected');
          } catch (err) {
            console.warn('[power] powerOff localKey failed:', err && err.message);
          }
        }
      }
    } finally {
      standbyInFlight = false;
    }
  }

  function noteStandby() {
    activityGen++;
    // Count from the first standby state; LG may report further standby states (e.g. Always Ready).
    if (!standbyEpisode) {
      standbyEpisode = true;
      lastStandbyAt = lastTimerCheckAt = Date.now();
      timerChecks.settle = false;
      timerChecks.good = '';
      timerChecks.retryAt = 0;
    }
  }

  function clearAutoWake() {
    autoWakeSession = null;
    clearTimeout(postAdhanStandbyTimer);
    postAdhanStandbyTimer = null;
  }

  function armStandbyTimer(s) {
    clearTimeout(postAdhanStandbyTimer);
    const expire = () => {
      if (autoWakeSession !== s) return;
      const left = Math.max(s.shutdownAt, s.softUntil || 0) - Date.now();
      if (left > 0) { postAdhanStandbyTimer = setTimeout(expire, left); if (postAdhanStandbyTimer.unref) postAdhanStandbyTimer.unref(); return; }
      const now = Date.now();
      // The next prayer's wake is due (a long session or launcher input ran into it): stay on through its
      // Adhan rather than sleep through it, then finish 6 min after that prayer.
      const next = armedWake;
      if (next && next.armed && next.occurrenceId !== s.occurrenceId && next.wakeAt - now < 2 * 60000 &&
          now < next.prayerTimeMs + 6 * 60000) {
        s.shutdownAt = next.prayerTimeMs + 6 * 60000;
        s.followPrayerTimeMs = next.prayerTimeMs;
        console.log('[power] staying on for the ' + next.prayerKey + ' Adhan before standby');
        return armStandbyTimer(s);
      }
      // A long Adhan may still be playing at the six-minute fallback.
      const audio = TvMedia.status().state;
      if ((s.afterAdhanOff === 'immediate' || s.followPrayerTimeMs) && audio.isAdhan && (audio.loading || audio.playing) &&
          now < Math.max(s.prayerTimeMs, s.followPrayerTimeMs || 0) + 10 * 60000) {
        s.shutdownAt = now + 5000;
        return armStandbyTimer(s);
      }
      lastProbeFailed = false;
      // Keep ownership through both safety probes, including the localKey retry.
      goStandby().catch(err => console.warn('[power] standby:', err.message)).finally(() => {
        if (autoWakeSession !== s) return;
        // Launcher input during the attempt: keep the session and try again when it stops.
        if ((s.softUntil || 0) > Date.now() && DisplayCtrl.getStatus().powerState === 'Active') return armStandbyTimer(s);
        // A failed probe on a loaded TV is not a reason to stay on for good: try again a few times.
        if (lastProbeFailed && (s.probeRetries || 0) < 3 && DisplayCtrl.getStatus().powerState === 'Active') {
          s.probeRetries = (s.probeRetries || 0) + 1;
          s.shutdownAt = Date.now() + 30000;
          return armStandbyTimer(s);
        }
        clearAutoWake();
        if (s.nightDim && DisplayCtrl.getStatus().step === 1) {
          DisplayCtrl.restoreBacklight().catch(err => console.warn('[display] standby cleanup:', err.message));
        }
      });
    };
    postAdhanStandbyTimer = setTimeout(expire, Math.max(0, s.shutdownAt - Date.now()));
    if (postAdhanStandbyTimer.unref) postAdhanStandbyTimer.unref();
  }

  function scheduleShutdown(s) {
    const iq = Number((RemoteCtrl.settings().iqama || {})[s.prayerKey]);
    const mins = s.prayerKey === 'suhoor' ? 5
      : s.afterAdhanOff === 'immediate' ? 6
      : s.afterAdhanOff === 'iqama' ? (Number.isFinite(iq) && iq >= 0 && iq <= 60 ? iq : 15) + 2
      : (parseInt(s.afterAdhanOff, 10) || 5);
    s.shutdownAt = s.prayerTimeMs + mins * 60000;
    armStandbyTimer(s);
  }

  function onAdhanEnded(occurrenceId) {
    const s = autoWakeSession;
    if (!s || s.prayerKey === 'suhoor') return;
    if (occurrenceId !== s.occurrenceId || s.adhanEnded || s.afterAdhanOff !== 'immediate') return;
    s.adhanEnded = true;
    s.shutdownAt = Date.now() + 20000;
    console.log('[power] Adhan finished during auto-wake (' + s.prayerKey + ') — entering standby in ' + Math.round((s.shutdownAt - Date.now()) / 1000) + 's');
    armStandbyTimer(s);
    TvMedia.emitEvent({ type: 'auto-wake', session: s });
  }

  function noteWake() {
    // Sleep is not idle time. A power transition alone is not a manual veto.
    activityGen++;
    lastActivityMs = lastWakeAt = Date.now();
    standbyEpisode = false;
  }

  function foregroundChanged(previous, current) {
    if (DisplayCtrl.getStatus().powerState !== 'Active') return;
    const s = autoWakeSession;
    // After the companion's own power-on, LG may bring back the last app once: go Home, keep the session.
    if (s && s.ownWakeAt && Date.now() - s.ownWakeAt < OWN_WAKE_SETTLE_MS && previous === 'com.webos.app.home' &&
        current !== 'com.webos.app.home' && current !== 'com.webos.app.screensaver') {
      console.log('[power] ' + current + ' came up after the recovery power-on; back to Home');
      lunaCall('luna://com.webos.applicationManager/launch', { id: 'com.webos.app.home' }).catch(() => {});
      return;
    }
    if (previous === 'com.webos.app.home' && current !== 'com.webos.app.screensaver') {
      markActivity('foreground-app');
    } else if (current === 'com.webos.app.home' && previous !== 'com.webos.app.screensaver') {
      lastActivityMs = Date.now();
    }
  }

  // Remote buttons a person presses to use the launcher. Other key events reach the page without anyone
  // touching the remote (pointer show/hide 1536/1537, IME 229, key 0, power and volume echoes).
  // Seen on a real TV: an Asr wake was cancelled by a launcher key with nobody in the room.
  const HUMAN_LAUNCHER_KEYS = new Set([8, 13, 19, 27, 33, 34, 37, 38, 39, 40, 176, 177, 178, 179,
    403, 404, 405, 406, 412, 413, 415, 417, 457, 458, 461, 10252]);
  for (let k = 48; k <= 57; k++) HUMAN_LAUNCHER_KEYS.add(k);
  for (let k = 96; k <= 105; k++) HUMAN_LAUNCHER_KEYS.add(k);
  const SOFT_INPUT_MS = 15 * 60000;
  let ignoredKeys = new Set(), ignoredKeysFor = '', lastSoftInputAt = 0;

  // From 90 s before an armed wake until the session ends (or 5 min after the wake without one).
  function wakeWindowOpen(now) {
    if (autoWakeSession) return true;
    const w = armedWake;
    return !!w && w.armed && now >= w.wakeAt - 90000 && now <= w.wakeAt + 300000;
  }

  function markActivity(source, detail) {
    const now = Date.now();
    const key = detail && Number.isInteger(detail.key) ? detail.key : null;
    if ((source === 'launcher-key' || source === 'launcher-wheel' || source === 'legacy-launcher' || source === 'remote-volume') &&
        wakeWindowOpen(now)) {
      lastActivityMs = now;
      if (source === 'launcher-key' && key !== null && !HUMAN_LAUNCHER_KEYS.has(key)) {
        const tag = autoWakeSession ? autoWakeSession.occurrenceId : armedWake.occurrenceId;
        if (ignoredKeysFor !== tag) { ignoredKeysFor = tag; ignoredKeys = new Set(); }
        if (!ignoredKeys.has(key) && ignoredKeys.size < 8) {
          ignoredKeys.add(key);
          console.log('[power] launcher key ' + key + ' ignored during auto-wake (not a remote button)');
        }
        return;
      }
      // A launcher key alone cannot prove a person: HDMI-CEC devices and pages from before an upgrade
      // send ordinary codes. Keep the TV on while such input continues and finish the unattended wake
      // 15 min after the last one. A physical button in LG's own log (remote-key, all but volume), a click,
      // an app, audio and the phone still cancel at once.
      lastSoftInputAt = now;
      const s = autoWakeSession;
      if (s) {
        if (!s.softUntil) {
          s.softSince = now;
          console.log('[power] auto-wake kept on by launcher input (source=' + source + (key !== null ? ':' + key : '') +
            '); standby 15 min after the last input');
          // Someone may be watching: undo the night dim, keep the session.
          if (s.nightDim) DisplayCtrl.restoreBacklight().catch(err => console.warn('[display] soft input restore failed:', err.message));
        }
        if (now - (s.softSince || now) < SOFT_MAX_MS) s.softUntil = now + SOFT_INPUT_MS;
        else if (!s.softCapped) {
          s.softCapped = true;
          console.log('[power] launcher input for 2 h without a button, click or app; letting the wake finish');
        }
      }
      return;
    }
    activityGen++;
    lastManualInputAt = lastActivityMs = now;
    if (autoWakeSession) {
      const dimmed = autoWakeSession.nightDim;
      clearAutoWake();
      console.log('[power] auto-wake session cancelled by activity (source=' + source + (key !== null ? ':' + key : '') + ')');
      // Queue behind even an in-flight dim, without lighting a sleeping panel.
      if (dimmed) DisplayCtrl.restoreBacklight().catch(err => console.warn('[display] activity restore failed:', err.message));
    }
  }

  async function checkPrayerWakeOnBoot() {
    const s = armedWake, now = Date.now(), activity = activityGen;
    if (!hasLuna || !s || !s.armed || autoWakeSession || DisplayCtrl.getStatus().powerState !== 'Active' ||
        now - lastBootCheckMs < 1500 ||
        s.armedAt >= s.wakeAt || now < s.wakeAt - 90000 || now - s.wakeAt > 300000 ||
        s.occurrenceId !== s.prayerKey + ':' + s.prayerTimeMs) return false;
    const manualCutoff = checkingBoot ? bootStartedAt : Math.max(lastStandbyAt, s.wakeAt - 90000);
    if (lastManualInputAt && lastManualInputAt >= manualCutoff) {
      console.log('[power] wake check skipped for ' + s.prayerKey + ' (reason=manual-input)');
      return false;
    }
    const expected = Math.floor((s.prayerTimeMs - (s.prayerKey === 'suhoor' ? 0 : cfg.wakeBeforeMin * 60000)) / 60000) * 60000;
    if (s.wakeAt !== expected) return false;
    const candidates = s.prayerKey === 'suhoor' ? suhoor : cfg.prayerWake ? prayers : [];
    if (!candidates.some(p => p.key === s.prayerKey && p.timeMs === s.prayerTimeMs)) return false;
    lastBootCheckMs = now;
    // The companion powered the TV on itself because the On Timer did not (recoverMissedWake).
    const ours = !!companionWake && companionWake.occurrenceId === s.occurrenceId && now - companionWake.at <= COMPANION_WAKE_GRACE_MS;
    let reason = 'companion';
    if (ours) {
      lunaCall('luna://com.webos.service.tvpower/power/getPowerOnReason', {}).then(res => {
        console.log('[power] recovery power-on reported by LG as ' + JSON.stringify(res && (res.reason || res.powerOnReason || res.powerOnType) || null));
      }).catch(() => {});
    } else {
      pendingReason = true;
      const res = await lunaCall('luna://com.webos.service.tvpower/power/getPowerOnReason', {}).catch(() => null);
      reason = String(res && (res.reason || res.powerOnReason || res.powerOnType) || '').replace(/[\s_-]/g, '');
      pendingReason = !reason || res.returnValue === false;
    }
    if ((!ours && (pendingReason || !/^(?:timer|ontimer|timeron|wakeuptimer|rtcalarm|rtc|rtctimer|powerontimer)$/i.test(reason))) ||
        activity !== activityGen || s !== armedWake) {
      const why = activity !== activityGen ? 'activity' : s !== armedWake ? 'timer-changed' :
        pendingReason ? 'unavailable' : 'non-timer';
      console.log('[power] wake check skipped for ' + s.prayerKey + ' (reason=' + why + ')');
      return false;
    }
    await persist('auto-wake.json', 'null');
    if (activity !== activityGen || s !== armedWake) return false;
    armedWake = null;
    companionWake = null;
    autoWakeSession = s;
    if (ours) s.ownWakeAt = now;
    if (lastSoftInputAt >= s.wakeAt - 90000) { s.softUntil = lastSoftInputAt + SOFT_INPUT_MS; s.softSince = lastSoftInputAt; }
    scheduleShutdown(s);
    console.log('[power] auto-wake verified for ' + s.prayerKey + ' (reason=' + reason + ', afterAdhanOff=' + s.afterAdhanOff + ')' +
      (s.softUntil ? '; launcher input seen, standby 15 min after the last' : ''));
    // Arm the next prayer now, while the TV is on, not seconds before the power-off.
    if (cfg.prayerWake || nextAlarm()) armNextPrayerWake().catch(() => {});
    if (s.nightDim) await DisplayCtrl.setStep(1, { internal: true }).catch(() => {});
    if (autoWakeSession === s) {
      const fg = await lunaCall(FG_URI, {}).catch(() => null);
      if (autoWakeSession !== s) return true;
      if (!fg || fg.appId !== 'com.webos.app.home') {
        lunaCall('luna://com.webos.applicationManager/launch', { id: 'com.webos.app.home' }).catch(() => {});
      }
      TvMedia.emitEvent({ type: 'auto-wake', session: s });
    }
    return true;
  }

  function nextAlarm() {
    const now = Date.now();
    return suhoor.find(p => p.timeMs >= now - 90000 && p.occurrenceId !== alarm.fired) || null;
  }
  function scheduleAlarm() {
    clearTimeout(alarmTimer);
    const p = nextAlarm();
    if (!p) return;
    alarmTimer = setTimeout(() => {
      if (Date.now() < p.timeMs || nextAlarm() !== p) return scheduleAlarm();
      alarm = { fired: p.occurrenceId, active: p, endsAt: Date.now() + 180000 };
      persist('suhoor.json', JSON.stringify(alarm)).catch(() => {});
      TvMedia.emitEvent({ type: 'suhoor-alarm', alarm: p, endsAt: alarm.endsAt });
      clearTimeout(alarmStop);
      alarmStop = setTimeout(() => controlAlarm({ action: 'dismiss', occurrenceId: p.occurrenceId }, true).catch(() => {}), 180000);
      alarmStop.unref();
      scheduleAlarm();
    }, Math.max(0, p.timeMs - Date.now()));
    alarmTimer.unref();
  }
  function bindAlarmAudio(occurrenceId, token) {
    if (!alarm.active || alarm.active.occurrenceId !== occurrenceId || Date.now() >= alarm.endsAt) {
      if (TvMedia.status().state.token === token) TvMedia.handleStop();
      return;
    }
    alarmToken = token;
  }
  async function controlAlarm(body, expiring) {
    if (!['dismiss','snooze'].includes(body.action)) fail(400, 'Expected snooze or dismiss');
    const p = alarm.active && (expiring || alarm.endsAt > Date.now()) ? alarm.active : nextAlarm();
    if (!p || (body.occurrenceId && body.occurrenceId !== p.occurrenceId)) fail(409, 'Alarm changed');
    const snooze = body.action === 'snooze' ? Date.now() + 300000 : 0;
    if (snooze && snooze >= p.fajrMs - 10 * 60000) fail(409, 'Snooze would reach Imsak');
    // Cancel even if the matching shutdown has already started awaiting Luna.
    if (snooze && (!autoWakeSession || autoWakeSession.occurrenceId === p.occurrenceId)) markActivity('suhoor-snooze');
    clearTimeout(alarmStop);
    if (alarmToken !== null && TvMedia.status().state.token === alarmToken) TvMedia.handleStop();
    alarmToken = null;
    alarm = { fired: p.occurrenceId, fajrMs: p.fajrMs, snooze };
    await persist('suhoor.json', JSON.stringify(alarm));
    TvMedia.emitEvent({ type: 'suhoor-ended', occurrenceId: p.occurrenceId, action: body.action });
    scheduleKey = '';
    refreshPrayers();
    await timerQueue;
    return getConfig();
  }

  function getConfig() {
    const config = Object.assign({}, cfg, { idleDimMin: cfg.idleAction === 'off' ? 0 : cfg.idleMinutes });
    return Object.assign({ ok: true, config, autoWakeSession, nextAlarm: nextAlarm(),
      activeAlarm: alarm.endsAt > Date.now() ? Object.assign({}, alarm.active, { endsAt: alarm.endsAt }) : null, nextWake: nextWake ? Object.assign({}, nextWake) : null }, config);
  }

  function updateConfig(body) {
    return enqueueConfigOp(async () => {
      const patch = sanitizeConfigPatch(body, true);
      if (Object.keys(patch).some(key => patch[key] !== cfg[key])) markActivity('power-config');
      const hadWake = !!cfg.prayerWake;
      const next = Object.assign({}, cfg, patch);
      await persist('power-config.json', JSON.stringify(next));
      cfg = next;
      await armNextPrayerWake({ forceDisarm: hadWake && !cfg.prayerWake });
      const dm = DisplayCtrl.getStatus();
      if (dm.step === 1 && dm.surface === 'home') {
        await DisplayCtrl.applyNightBacklight();
      }
      TvMedia.emitEvent({ type: 'power-config', power: getConfig() });
      return getConfig();
    });
  }

  let scheduleKey = '';
  function refreshPrayers(fallback) {
    const now = Date.now();
    try {
      const cfgNow = RemoteCtrl.settings();
      const { clock, pref } = prayerContext(cfgNow);
      const rm = cfgNow.ramadan || {};
      const key = JSON.stringify([clock.dayStart(now), clock.city, pref, rm, cfgNow.hijriAdjust]);
      if (key === scheduleKey) return;
      const list = [], alarms = [];
      for (let day = -1; day < 7; day++) {
        const times = PrayerLib.timesFor(pref, clock, now, day);
        for (const [key, idx] of PRAYER_INDICES) {
          const timeMs = times[idx];
          const name = key === 'dhuhr' && PrayerLib.isFriday(clock, timeMs) ? 'الجمعة' : PRAYER_NAMES_AR[key];
          if (day >= 0 || timeMs >= now - 65000) list.push({ key, name, timeMs });
          if (key === 'fajr' && rm.suhoor === true) {
            const w = clock.wall(timeMs);
            const h = PrayerLib.hijriOf(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate() + (Number(cfgNow.hijriAdjust) || 0));
            if (!rm.preview && (!h || h.month !== 8)) continue;
            const imsakMs = timeMs - 10 * 60000;
            const original = imsakMs - Math.min(180, Math.max(5, Number(rm.suhoorMin) || 45)) * 60000;
            const at = alarm.fajrMs === timeMs ? alarm.snooze : original;
            if (at) alarms.push({ key: 'suhoor', name: 'السحور', timeMs: at, fajrMs: timeMs, occurrenceId: 'suhoor:' + at });
          }
        }
      }
      const clean = sanitizePrayers(list, true);
      persist('prayers-schedule.json', JSON.stringify({ updatedAt: now, prayers: clean })).catch(() => {});
      prayers = clean;
      suhoor = alarms.sort((a,b) => a.timeMs - b.timeMs);
      scheduleAlarm();
      scheduleKey = key;
      AdhanCtrl.scheduleInstant();
    } catch (err) {
      console.warn('[power] prayer calculation failed:', err.message);
      if (!fallback || (prayers.length >= 35 && prayers[prayers.length - 1].timeMs > now)) return;
      prayers = fallback;
      persist('prayers-schedule.json', JSON.stringify({ updatedAt: now, prayers })).catch(() => {});
    }
    armNextPrayerWake().catch(err => console.warn('[power] prayer wake:', err.message));
  }

  // Adhan settings decide which prayers may wake the TV.
  function adhanChanged() {
    return armNextPrayerWake().catch(err => console.warn('[power] prayer wake:', err.message));
  }

  async function updatePrayers(body) {
    // Older launchers send only today and tomorrow. Never shorten a calculated week.
    refreshPrayers(sanitizePrayers(body && body.prayers, true));
    await timerQueue;
    return { ok: true, nextWake: nextWake ? Object.assign({}, nextWake) : null };
  }

  function start() {
    if (alarm.active && alarm.endsAt > Date.now()) {
      const occurrenceId = alarm.active.occurrenceId;
      alarmStop = setTimeout(() => controlAlarm({ action:'dismiss', occurrenceId }, true).catch(() => {}), alarm.endsAt - Date.now());
      alarmStop.unref();
    }
    if (!idleTimer) {
      idleTimer = setInterval(() => {
        const now = Date.now();
        if (disarmPending || ((cfg.prayerWake || nextAlarm()) && (!nextWake || !nextWake.armed || now > nextWake.wakeMs + 6 * 60000))) {
          armNextPrayerWake().catch(() => {});
        }
        checkOnTimerTick(now);
        const gen = activityGen;
        const stillIdle = () => {
          const dm = DisplayCtrl.getStatus(), audio = TvMedia.status().state;
          return gen === activityGen && !autoWakeSession && !audio.playing && !audio.loading &&
            dm.powerState === 'Active' && dm.step !== 2 && cfg.idleAction !== 'off' &&
            Date.now() - lastActivityMs >= cfg.idleMinutes * 60000;
        };
        if (!hasLuna || standbyInFlight || !stillIdle()) return;
        // Failed probes don't buy another full idle period. Retry on the next tick.
        if (cfg.idleAction === 'standby') {
          goStandby(gen, stillIdle).catch(err => console.warn('[power] idle standby:', err.message));
        } else {
          lunaCall(FG_URI, {}).then(fg => {
            if (!fg || fg.returnValue === false || fg.appId !== 'com.webos.app.home' || !stillIdle()) return;
            return DisplayCtrl.setStep(2, { internal: true, stillIdle });
          }).catch(() => {});
        }
      }, 30000);
      if (idleTimer.unref) idleTimer.unref();
    }
    if (!bootWakeTimer) {
      // Cold boots can expose the power reason late, just like Quick Start+.
      // Do not overwrite the armed occurrence before the second check.
      const verify = async retry => {
        const matched = await checkPrayerWakeOnBoot().catch(() => false);
        if (!bootWakeTimer) return;
        if (!matched && !retry && armedWake && pendingReason) {
          bootWakeTimer = setTimeout(() => verify(true), 2500);
          if (bootWakeTimer.unref) bootWakeTimer.unref();
          return;
        }
        bootWakeTimer = null;
        checkingBoot = false;
        armNextPrayerWake().catch(() => {});
      };
      bootWakeTimer = setTimeout(() => verify(false), 4000);
      if (bootWakeTimer.unref) bootWakeTimer.unref();
    }
  }

  function shutdown() {
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    if (bootWakeTimer) { clearTimeout(bootWakeTimer); bootWakeTimer = null; }
    clearTimeout(alarmTimer); clearTimeout(alarmStop);
    if (postAdhanStandbyTimer) { clearTimeout(postAdhanStandbyTimer); postAdhanStandbyTimer = null; }
  }

  loadFromDisk();

  return {
    resolveNightBacklight,
    armOnTimer,
    disarmOnTimer,
    armNextPrayerWake,
    goStandby,
    noteStandby, noteWake, foregroundChanged,
    clearAutoWake,
    onAdhanEnded,
    controlAlarm, bindAlarmAudio,
    markActivity,
    hasAutoWake: () => !!autoWakeSession,
    wakeBusy: () => checkingBoot || !!autoWakeSession || standbyInFlight || alarm.endsAt > Date.now() ||
      (pendingReason && Date.now() - lastBootCheckMs < 10000),
    checkPrayerWakeOnBoot,
    verifyOnTimer,
    getConfig,
    updateConfig,
    updatePrayers,
    refreshPrayers,
    adhanChanged,
    schedule: () => prayers,
    start,
    shutdown
  };
})();

// Companion-side Sleep Timer (immune to Chromium throttling during Screen Off).
const SleepCtrl = (() => {
  let minutes = 0;
  let endsAt = 0;
  let timer = null;
  let endOfSurah = false;
  let trackToken = null;

  // A seekable page track is separate from the native decoder. Only a visible
  // launcher reports it, over loopback. The Remote receives a transient reference,
  // never the local session id, and has to return it with a control request.
  let pageStamp = 0, page = null, pageRequest = null, nextRef = Date.now();
  function resetPageReport() {
    pageStamp = Date.now();
    page = null;
    if (pageRequest) pageRequest.finish(false);
  }
  function pageEligible(media) {
    return hasPcmAudio && !media.playing && !media.paused && !media.loading && !media.isLive &&
      !media.isAdhan && !media.ended && !media.error && TvMedia.launcherCount() === 1;
  }
  function notePageReport(body) {
    const at = body.sleepReportedAt, np = body.nowPlaying, reply = body.pageReply;
    if (!Number.isSafeInteger(at) || at > Date.now()) return resetPageReport();
    const waiting = pageRequest && reply && reply.id === pageRequest.id ? pageRequest : null;
    if (at < pageStamp || (at === pageStamp && body.pageSleep === true && !waiting)) return false;
    pageStamp = at;
    const media = TvMedia.status().state;
    const track = body.pageSurah;
    if (typeof track === 'string' && /^[a-z0-9]{1,16}\.\d{1,12}$/.test(track) &&
        np && np.mode === 'surah' && typeof np.playing === 'boolean' && pageEligible(media)) {
      const ref = page && page.track === track && page.token === media.token && at - page.at <= 90000
        ? page.ref : ++nextRef;
      page = { at, track, ref, token: media.token, playing: np.playing,
        sleep: body.pageSleep === true && !endsAt && !endOfSurah };
    } else page = null;
    if (waiting) {
      const same = page && page.ref === waiting.ref;
      const applied = waiting.command === 'stop' ? !np && !page :
        same && (waiting.command === 'sleep' ? page.sleep : page.playing === (waiting.command === 'play'));
      waiting.finish(reply.ok === true && applied && at >= waiting.at && Date.now() - waiting.at <= 4000 &&
        media.token === waiting.token && pageEligible(media));
    }
  }
  function pageRef() {
    if (!page) return null;
    const media = TvMedia.status().state, age = Date.now() - page.at;
    return age >= 0 && age <= 90000 && media.token === page.token && pageEligible(media) ? page.ref : null;
  }
  async function controlPage(ref, command) {
    if (!Number.isSafeInteger(ref) || ref !== pageRef() || pageRequest) fail(409, 'Playback changed');
    const id = ++nextRef, at = Date.now(), token = page.token, track = page.track;
    const ok = await new Promise(resolve => {
      function finish(accepted) {
        if (!pageRequest || pageRequest.id !== id) return;
        clearTimeout(timeout);
        pageRequest = null;
        resolve(accepted);
      }
      const timeout = setTimeout(() => finish(false), 4000);
      pageRequest = { id, ref, at, token, command, finish };
      // emitEvent routes remote-cmd only to trusted launchers. Unlike sendCommand
      // it can never queue a stale request, launch Home or wake the screen.
      TvMedia.emitEvent({ type: 'remote-cmd', action: 'page-control', payload: { id, at, track, command } });
    });
    if (!ok) fail(409, 'Playback changed');
    if (command === 'sleep') return remoteStatus();
    return { ok: true, playing: command === 'play', paused: command === 'pause' };
  }
  function remoteStatus() {
    const native = status();
    if (native.mode !== 'off' || !page || !page.sleep || !pageRef()) return native;
    return Object.assign({}, native, { owner: 'launcher', mode: 'surah', endOfSurah: true,
      end_of_surah: true, untilSurahEnd: true });
  }

  function status() {
    const remainingSec = endsAt > 0 ? Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)) : 0;
    if (remainingSec <= 0 && endsAt > 0) {
      minutes = 0;
      endsAt = 0;
    }
    return { ok: true, minutes, remainingSec, endsAt, trackToken, endOfSurah, end_of_surah: endOfSurah, untilSurahEnd: endOfSurah,
      mode: endOfSurah ? 'surah' : (endsAt ? 'minutes' : 'off') };
  }

  function finishTrack(token) {
    if (!endOfSurah || (trackToken != null && trackToken !== token)) return false;
    endOfSurah = false;
    trackToken = null;
    TvMedia.emitEvent(Object.assign({ type: 'sleep-update' }, status()));
    TvMedia.handleStop();
    DisplayCtrl.setStep(2, { internal: true }).catch(() => {});
    TvMedia.emitEvent({ type: 'sleep-ended', ts: Date.now() });
    return true;
  }

  // Only the local player may trade its exact running countdown for page-owned
  // sleep. A normal Off event would also cancel the new choice in that player.
  function replaceMinutes(body) {
    const now = Date.now();
    if (!Number.isSafeInteger(body.requestedAt) || body.requestedAt > now || now - body.requestedAt > 3000 ||
        !timer || endsAt <= now || endsAt !== body.endsAt || endOfSurah || !pageRef() || page.track !== body.track)
      fail(409, 'Sleep timer changed');
    clearTimeout(timer);
    timer = null;
    minutes = endsAt = 0;
    TvMedia.emitEvent({ type: 'remote-state' });
    return { ok: true, replaced: true };
  }

  function set(payload, userChoice) {
    const rawMinutes = payload.minutes;
    const requested = payload.endOfSurah === true || payload.end_of_surah === true ||
      [payload.mode, rawMinutes].some(v => ['surah', 'endOfSurah', 'end_of_surah'].includes(v));
    const state = TvMedia.status().state;
    const finiteTrack = !state.isLive && !state.isAdhan && (state.playing || state.paused || state.loading);
    if (requested && !finiteTrack && (hasPcmAudio || !RemoteCtrl.browserSurahActive())) fail(400, 'No active finite track');
    pageStamp = Date.now();
    if (page) page.sleep = false;
    if (pageRequest && pageRequest.command === 'sleep') pageRequest.finish(false);
    endOfSurah = requested;
    trackToken = endOfSurah && finiteTrack ? state.token : null;
    const mins = endOfSurah ? 0 : Math.min(720, Math.max(0, Math.trunc(Number(rawMinutes) || 0)));
    if (timer) { clearTimeout(timer); timer = null; }
    if (!mins) {
      minutes = 0;
      endsAt = 0;
      TvMedia.emitEvent(Object.assign({ type: 'sleep-update', userChoice: userChoice === true }, status()));
      return status();
    }
    minutes = mins;
    endsAt = Date.now() + mins * 60000;
    timer = setTimeout(() => {
      timer = null;
      minutes = 0;
      endsAt = 0;
      console.log('[sleep] timer expired -> stopping audio & turning off screen');
      // Expire the recitation and its saved resume without cancelling a prayer.
      if (!TvMedia.status().state.isAdhan) TvMedia.handleStop(true);
      DisplayCtrl.setStep(2, { internal: true }).catch(() => {});
      TvMedia.emitEvent({ type: 'sleep-ended', ts: Date.now() });
    }, mins * 60000);
    if (timer.unref) timer.unref();
    TvMedia.emitEvent(Object.assign({ type: 'sleep-update' }, status()));
    return status();
  }

  function shutdown() {
    if (timer) { clearTimeout(timer); timer = null; }
  }

  return { set, status, finishTrack, shutdown, resetPageReport, notePageReport, remoteStatus,
    replaceMinutes, pageRef, controlPage };
})();

// The page holds its words in every language in one table. A TV sends them apart from the page, one file per language
// (Arabic, then that language), so a phone fetches only the one it shows and keeps it until the words change.
function studioWords(html) {
  const table = /<script type="text\/plain" id="words">\r?\n([\s\S]*?)<\/script>/.exec(html);
  const order = /const WORD_LANGS = \[([^\]]+)\]/.exec(html), files = {};
  if (!table || !order) return { html, files, base: '' };
  const rows = table[1].trim().split(/\r?\n/).map(line => line.split('|'));
  (order[1].match(/\w+/g) || []).forEach((lang, col) => {
    if (col) files[lang] = 'itvWords(' + JSON.stringify(lang) + ',' + JSON.stringify(rows.map(r => r[0] + '|' + (r[col] || r[1])).join('\n')) + ');\n';
  });
  const rev = crypto.createHash('sha1').update(JSON.stringify(files)).digest('hex').slice(0, 12);
  const base = '/customize/words/' + rev + '/';
  return { html: html.replace(table[0], () => '<script type="text/plain" id="words" data-src="' + base + '"></script>'), files, base };
}

// Augment the shipped mobile template before computing the cache ETag and gzip.
function studioDashboard(html) {
  const style = `<style>
    .dock [data-tab="satellite"] { display:none }
    #scholar-rows { max-height:45vh; overflow:auto }
    #scholar-rows .row { flex-wrap:wrap; gap:10px; padding:10px 2px }
    #scholar-rows .row-t { min-width:90px; white-space:normal; overflow-wrap:anywhere }
    #scholar-rows label { display:flex; align-items:center; gap:6px; font-size:13px; min-height:44px }
    #scholar-rows input { width:20px; height:20px; accent-color:var(--gold); cursor:pointer }
    #scholar-status { font-size:13px; color:var(--muted) }
    .sat-link { margin-top:14px }
    #p-satellite .btn { white-space:normal; height:auto; min-height:46px; padding:10px 14px }
    #p-satellite .card { display:grid; gap:14px; min-width:0 }
    #p-satellite .card[hidden] { display:none }
    #p-satellite .card-h { margin:0 }
    #p-satellite .sat-pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px }
    #p-satellite .sat-stats { display:grid; grid-template-columns:repeat(auto-fit,minmax(108px,1fr)); gap:8px }
    #p-satellite .stat b { color:var(--gold2); font-size:24px }
    #p-satellite .stat small { font-size:12px }
    #p-satellite select { color:var(--text); background:var(--card); width:100%; min-width:0 }
    #sat-status { font-size:14px; color:var(--muted); overflow-wrap:anywhere }
    #sat-backups { color:var(--gold2); background:var(--goldT); border-radius:14px; padding:8px 12px; font-size:13px }
    #sat-result { scroll-margin-top:86px }
    @media (max-width: 899px) {
      #sat-summary { margin:0 }
      #sat-rows span { max-width:46%; overflow-wrap:anywhere; text-align:right }
      #sat-result { scroll-margin-bottom:calc(76px + var(--safe-b)) }
      #sat-result #sat-rows { max-height:34vh }
    }
    #sat-rows { max-height:44vh; overflow:auto; font-size:14px }
    #sat-rows div { display:flex; justify-content:space-between; gap:12px; padding:10px 4px; border-bottom:1px solid var(--hair) }
    #sat-rows bdi { overflow-wrap:anywhere }
    #sat-rows span { flex:none; color:var(--gold2) }
    @media (min-width: 900px) {
      .app { --rail:clamp(176px,18vw,236px); max-width:1480px; padding:12px calc(var(--rail) + 36px) 54px 20px }
      .app .dock { transform:none; left:auto; right:max(20px,calc(50% - 720px)); top:28px; bottom:auto;
        width:var(--rail); height:auto; max-height:calc(100vh - 56px); overflow:auto;
        grid-template-columns:1fr; gap:8px; padding:12px }
      .app .dock button { display:flex; flex-direction:row; justify-content:flex-start; gap:12px;
        font-size:15px; padding:14px; border-radius:16px }
      .sat-link { display:none }
      .app .top { padding-inline:18px }
      .app main { padding:10px 16px }
      #p-remote { max-width:480px; margin:auto }
      #p-home.on, #p-sync.on, #p-satellite.on, #rooms, .c-pane .list:not(:empty) {
        display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:18px; align-items:start }
      #p-home > *, #p-sync > *, #p-satellite > * { min-width:0; grid-column:1/-1 }
      #p-home > .hero, #p-home > .pray, #p-home > .tiles, #p-home > .card, #p-sync > .card,
      #p-satellite > .sat-half { grid-column:auto; margin-top:0 !important }
      #p-home .tiles { align-self:stretch }
      #p-home .sec-h { margin:8px 0 0 }
      #p-home .qrow { margin:0; padding:4px 0; gap:14px }
      #p-home .qbtn { flex:1 1 auto }
      #rooms .roomc { margin:0 }
      #settings-list { columns:2; column-gap:20px; padding-top:18px }
      #settings-list .group { break-inside:avoid; margin-bottom:20px }
      #settings-list .group-t { margin-top:0; break-after:avoid }
      .c-pane .list:not(:empty) { gap:0 14px }
      .c-pane .list > * { min-width:0 }
      #p-satellite .card { margin:0; padding:22px }
      #p-satellite .sat-stats { grid-template-columns:repeat(5,minmax(0,1fr)); gap:12px }
    }
  </style>`;
  const tab = '<button type="button" data-tab="satellite"><svg class="ic"><use href="#i-sat"/></svg>قنوات الدش</button>';
  const panel = `<section class="panel" id="p-satellite" aria-label="قنوات الدش">
    <div class="sec-h"><h3>قنوات الدش</h3><button class="btn btn-line sm" id="sat-refresh">تحديث</button></div>
    <p id="sat-status" role="status"></p>
    <div class="sat-stats">
      <div class="stat"><small>كل القنوات</small><b id="sat-total">—</b></div>
      <div class="stat"><small>إسلامية</small><b id="sat-islamic">—</b></div>
      <div class="stat"><small>وثائقي وأخبار</small><b id="sat-docs">—</b></div>
      <div class="stat"><small>أطفال</small><b id="sat-kids">—</b></div>
      <div class="stat"><small>معطّلة أو مشفّرة</small><b id="sat-junk">—</b></div>
    </div>
    <article class="card sat-half">
      <div class="card-h"><span class="ic-tile"><svg class="ic"><use href="#i-sat"/></svg></span>
        <div><b>الترتيب الإسلامي العائلي</b><small>نايل سات · القرآن والسنة أولًا، والأطفال في النهاية</small></div></div>
      <label for="sat-junk-mode">القنوات المعطلة والمشفّرة والمكررة</label>
      <select class="field" id="sat-junk-mode"><option value="none">الاحتفاظ بها</option>
        <option value="skip">تخطّيها دون حذف</option><option value="delete">حذف نهائي</option></select>
      <button class="btn btn-gold" id="sat-preview">معاينة الترتيب الإسلامي العائلي</button>
    </article>
    <article class="card sat-half">
      <div class="card-h"><span class="ic-tile"><svg class="ic"><use href="#i-download"/></svg></span>
        <div><b>النسخ الاحتياطي</b><small>يحتفظ التلفاز بآخر خمس نسخ</small></div></div>
      <span id="sat-backups">—</span>
      <button class="btn btn-line" id="sat-backup">إنشاء نسخة احتياطية الآن</button>
    </article>
    <article class="card" id="sat-result" hidden>
      <h3 id="sat-summary"></h3><div id="sat-rows" tabindex="0"></div>
      <button class="btn btn-gold" id="sat-apply">تطبيق مع نسخة احتياطية</button>
    </article>
    <article class="card sat-half"><b>ملف ترتيب القنوات · JSON</b>
      <div class="sat-pair"><button class="btn btn-line" id="sat-export">تصدير الترتيب</button>
        <button class="btn btn-line" id="sat-import">استيراد ومعاينة</button></div>
      <input type="file" id="sat-file" hidden accept=".json,application/json">
    </article>
    <article class="card sat-half">
      <div class="card-h"><span class="ic-tile"><svg class="ic"><use href="#i-sat"/></svg></span>
        <div><b>مسح تردد واحد (آمن)</b><small>يضيف قنوات التردد فقط دون مسح القنوات الحالية</small></div></div>
      <div class="sat-pair">
        <input class="field" id="sat-tp-freq" type="number" min="10700" max="12750" step="1" placeholder="التردد (مثل 11373)" inputmode="numeric">
        <select class="field" id="sat-tp-pol"><option value="H">أفقي (H)</option><option value="V">عمودي (V)</option></select>
      </div>
      <div class="sat-pair">
        <input class="field" id="sat-tp-sr" type="number" min="1000" max="45000" step="1" value="27500" placeholder="معدل الترميز" inputmode="numeric">
        <select class="field" id="sat-tp-sys"><option value="AUTO">تلقائي (DVB-S / S2)</option><option value="DVBS2">DVB-S2 (HD)</option><option value="DVBS">DVB-S</option></select>
      </div>
      <button class="btn btn-gold" id="sat-scan-tp">مسح التردد وإضافة القنوات الجديدة</button>
    </article>
    <article class="card sat-half"><label for="sat-peer">مزامنة الترتيب مع تلفاز مرتبط</label>
      <select class="field" id="sat-peer"></select>
      <button class="btn btn-line" id="sat-sync">معاينة المزامنة على التلفاز الآخر</button>
    </article>
  </section>`;
  // Only insert static source. All channel, device and filename data stays out of HTML.
  return html.replace('</head>', () => style + '</head>')
    .replace('</main>', () => panel + '</main>')
    .replace('</nav>', () => tab + '</nav>')
    .replace('<div id="content-body">', '<button class="sat-link btn btn-line wide" data-tab="satellite">قنوات الدش</button><div id="content-body">')
    .replace('const TAB_TITLES = {', "const TAB_TITLES = { satellite: 'قنوات الدش',")
    .replace("addCard('add-sh',", () => "addCard('scholar-panel', 'مكتبات المشايخ (إخفاء / إظهار)', 'اختر المكتبات الظاهرة وثبّت المفضلة في المقدمة', " +
      "'<div id=\"scholar-rows\"></div><div id=\"scholar-status\" role=\"status\"></div>') + addCard('add-sh',")
    .replace('ensureContent();', 'ensureContent(); bindScholars();')
    .replace('curTab = name;', "curTab = name; if (name === 'satellite') satellite.refresh();")
    .replace('fleet.activeId = id; saveFleet();', "fleet.activeId = id; saveFleet(); if (curTab === 'satellite') satellite.refresh();")
    .replace('  boot();', () => '  const bindScholars = (' + scholarPanel.toString() +
      ')({ $, api, tvSession, isCurrent, itemRow, esc });\n  const satellite = (' + satellitePanel.toString() +
      ')({ $, api, tvSession, isCurrent, sameHost, hasPin, findTv, renderChannelBackups, tr, getFleet: () => fleet.tvs });\n  boot();');
}

// Load on expansion and discard stale results when the household switches TVs.
function scholarPanel({ $, api, tvSession, isCurrent, itemRow, esc }) {
  let session, panel, revision = 0;
  return function bind() {
    if (panel === $('scholar-panel') && session && isCurrent(session)) return;
    panel = $('scholar-panel');
    if (!panel) return;
    session = tvSession();
    const target = session, rows = $('scholar-rows'), status = $('scholar-status');
    const route = '/api/scholars/progress';
    let saving = false, prefs;
    rows.textContent = status.textContent = '';
    panel.ontoggle = async () => {
      if (!panel.open || saving || !isCurrent(target)) return;
      const request = ++revision;
      rows.textContent = '';
      status.textContent = 'جارٍ تحميل المكتبات…';
      try {
        const tv = tvSession().tv; // Pairing may have completed since the section was built.
        const [index, state] = await Promise.all([
          api('/api/scholars/catalog?id=index', 'GET', undefined, tv, 15000),
          api(route, 'GET', undefined, tv, 8000)
        ]);
        if (!isCurrent(target) || request !== revision) return;
        const list = Array.isArray(index) ? index : index.scholars;
        prefs = state.prefs;
        rows.innerHTML = list.filter(s => /^[a-z0-9-]{2,40}$/.test(s.id)).map(s => {
          const name = s.nameAr || (s.name && s.name.ar) || s.name || s.id;
          const toggle = (key, label, checked) => '<label><input type="checkbox" data-pref="' + key +
            '" data-id="' + esc(s.id) + '" aria-label="' + label + ' ' + esc(name) + '"' +
            (checked ? ' checked' : '') + '>' + label + '</label>';
          return itemRow('', name, '', toggle('hidden', 'إظهار', !prefs.hidden.includes(s.id)) +
            toggle('pinned', 'تثبيت', prefs.pinned.includes(s.id)));
        }).join('');
        status.textContent = rows.children.length ? '' : 'لا توجد مكتبات متاحة';
      } catch (_) {
        if (isCurrent(target) && request === revision) status.textContent = 'تعذّر تحميل المكتبات. أغلق القسم وافتحه للمحاولة مجددًا.';
      }
    };
    rows.onchange = async event => {
      const input = event.target, { pref, id } = input.dataset;
      if (!pref || saving || !isCurrent(target)) return;
      const hidden = new Set(prefs.hidden), pinned = new Set(prefs.pinned);
      if (pref === 'hidden') {
        if (!input.checked) { hidden.add(id); pinned.delete(id); }
        else hidden.delete(id);
      } else if (pref === 'pinned') {
        if (input.checked) { pinned.add(id); hidden.delete(id); }
        else pinned.delete(id);
      }
      const nextPrefs = { hidden: Array.from(hidden), pinned: Array.from(pinned) };
      saving = true;
      const controls = rows.querySelectorAll('input');
      controls.forEach(el => { el.disabled = true; });
      status.textContent = 'جارٍ الحفظ…';
      try {
        const saved = await api(route, 'POST', { prefs: nextPrefs }, tvSession().tv, 8000);
        if (!isCurrent(target)) return;
        prefs = saved.prefs;
        rows.querySelectorAll('input[data-pref]').forEach(el => {
          const sid = el.dataset.id;
          el.checked = el.dataset.pref === 'hidden' ? !prefs.hidden.includes(sid) : prefs.pinned.includes(sid);
        });
        status.textContent = 'حُفظت التغييرات على التلفاز';
      } catch (_) {
        if (!isCurrent(target)) return;
        rows.querySelectorAll('input[data-pref]').forEach(el => {
          const sid = el.dataset.id;
          el.checked = el.dataset.pref === 'hidden' ? !prefs.hidden.includes(sid) : prefs.pinned.includes(sid);
        });
        status.textContent = 'تعذّر الحفظ. حاول مجددًا.';
      } finally {
        saving = false;
        controls.forEach(el => { el.disabled = false; });
      }
    };
    if (panel.open) panel.ontoggle();
  };
}

// Runs inside the Studio IIFE, using the existing paired-session API.
function satellitePanel({ $, api, tvSession, isCurrent, sameHost, hasPin, findTv, renderChannelBackups, tr, getFleet }) {
  const base = '/api/tv/channels/';
  const preset = 'islamic-family-nilesat';
  const panel = $('p-satellite'), peer = $('sat-peer'), mode = $('sat-junk-mode');
  const status = msg => { $('sat-status').textContent = msg; };
  const stats = ['total', 'islamic', 'docs', 'kids', 'junk'];
  let pending = null, generation = 0;
  function clearPreview() {
    pending = null;
    $('sat-result').hidden = true;
    $('sat-rows').textContent = '';
  }
  function paired(tv) {
    if (!tv || !hasPin(tv)) return false;
    const octets = tv.ip.split('.');
    if (octets.length !== 4 || !octets.every(s => /^(0|[1-9]\d{0,2})$/.test(s) && Number(s) <= 255)) return false;
    const [a, b] = octets.map(Number);
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  async function run(task) {
    const session = tvSession(), rev = ++generation;
    const valid = () => rev === generation && isCurrent(session);
    const controls = panel.querySelectorAll('button, select, input');
    controls.forEach(el => { el.disabled = true; });
    status('جارٍ تنفيذ الطلب…');
    try { await task(session, valid); }
    catch (err) { if (valid()) status(err.message || 'تعذّر تنفيذ الطلب'); }
    finally {
      if (valid()) {
        controls.forEach(el => { el.disabled = false; });
        $('sat-sync').disabled = !peer.value;
      }
    }
  }
  async function readSummary(session, valid) {
    const list = await api(base + 'backups', 'GET', undefined, session.tv);
    if (!valid()) return;
    const backups = list.backups;
    renderChannelBackups(backups, session, refresh);
    const { counts } = await api(base + 'audit', 'GET', undefined, session.tv);
    if (!valid()) return;
    const locale = document.documentElement.lang || 'ar';
    for (const id of stats) $('sat-' + id).textContent = (counts[id] + (id === 'docs' ? counts.news : 0)).toLocaleString(locale);
  }
  function refresh() {
    clearPreview();
    mode.value = 'none';
    for (const id of stats) $('sat-' + id).textContent = '—';
    $('sat-backups').textContent = '—';
    peer.textContent = '';
    const active = tvSession().tv;
    for (const tv of getFleet()) {
      if (paired(tv) && !sameHost(tv, active)) peer.add(new Option(tv.name, tv.id));
    }
    if (!peer.options.length) peer.add(new Option('أضف تلفازًا مرتبطًا من المزامنة', ''));
    run(async (session, valid) => {
      await readSummary(session, valid);
      if (valid()) status('المعاينة لا تغيّر أي قناة على التلفاز.');
    });
  }
  async function preview(session, valid, body, target = session.tv, action = 'apply-preset') {
    clearPreview();
    const data = await api(base + action, 'POST', { ...body, dryRun: true }, target);
    if (!valid()) return;
    if (!data.dryRun || !data.revision) throw new Error('تعذّرت المعاينة');
    const reasons = { scrambled: tr('مشفّرة'), 'test/shop': tr('تجربة أو تسوّق'), 'SD duplicate': tr('نسخة عادية لها بديل عالي الدقة') };
    const fragment = document.createDocumentFragment();
    for (const row of data.order) {
      const line = document.createElement('div'), name = document.createElement('bdi'), change = document.createElement('span');
      const reason = reasons[row.reason]; // Blank channels already use the translated 'No name' label.
      name.textContent = (row.name || tr('بدون اسم')) + (row.frequency ? ' · ' + row.frequency : '') + (reason ? ' · ' + reason : '');
      change.dir = 'ltr';
      change.textContent = row.from + ' → ' + (row.action === 'delete' ? tr('حذف نهائي') : row.to + (row.action === 'skip' ? ' · ' + tr('تخطّي') : ''));
      line.append(name, change);
      fragment.appendChild(line);
    }
    $('sat-rows').appendChild(fragment);
    $('sat-summary').textContent = tr('معاينة · ', 'Preview · ') + target.name + ' · ' + data.changes.length + tr(' تغيير · حذف ', ' changes · Delete ') +
      data.deleteCount + tr(' · تخطّي ', ' · Skip ') + data.skipCount + (data.excluded.length ? tr(' · خارج الترتيب ', ' · Excluded ') + data.excluded.length : '');
    $('sat-apply').hidden = !data.changes.length;
    $('sat-result').hidden = false;
    // Respect the dock after the translated labels have finished wrapping.
    requestAnimationFrame(() => {
      if (valid() && panel.classList.contains('on') && !$('sat-result').hidden) $('sat-result').scrollIntoView({ block: 'end' });
    });
    pending = { session, target: { ...target }, action, body: { ...body, revision: data.revision }, deletes: data.deleteCount };
    status('راجع الأرقام قبل التأكيد. لم يتغيّر شيء بعد.');
  }
  $('sat-refresh').onclick = refresh;
  mode.onchange = peer.onchange = clearPreview;
  $('sat-preview').onclick = () => run((session, valid) =>
    preview(session, valid, { preset, removeJunk: mode.value }));
  $('sat-backup').onclick = () => run(async (session, valid) => {
    await api(base + 'backup', 'POST', {}, session.tv);
    await readSummary(session, valid);
    if (valid()) status('تم حفظ النسخة الاحتياطية.');
  });
  $('sat-apply').onclick = () => {
    const p = pending;
    if (!p || !isCurrent(p.session) || !sameHost(p.target, findTv(p.target.id))) return refresh();
    if (p.deletes && !confirm(tr('حذف ' + p.deletes + ' قناة نهائيًا من ' + p.target.name + '؟',
      'Permanently delete ' + p.deletes + ' channels from ' + p.target.name + '?'))) return;
    clearPreview();
    run(async (session, valid) => {
      const result = await api(base + p.action, 'POST', { ...p.body, dryRun: false }, p.target);
      if (!valid()) return;
      if (sameHost(session.tv, p.target)) await readSummary(session, valid);
      if (valid()) status('تم التطبيق على ' + p.target.name + ' · النسخة ' + result.backupId);
    });
  };
  const exportMap = session => api(base + 'sync-peer', 'POST', {}, session.tv);
  $('sat-export').onclick = () => run(async (session, valid) => {
    const map = await exportMap(session);
    if (!valid()) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(map, null, 2)], { type: 'application/json' }));
    link.download = 'satellite-order.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
    status('تم تصدير الترتيب الحالي.');
  });
  $('sat-import').onclick = () => $('sat-file').click();
  $('sat-file').onchange = event => {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    clearPreview();
    run(async (session, valid) => {
      if (file.size > 2 * 1024 * 1024) throw new Error('الملف كبير جدًا');
      const map = JSON.parse(await file.text());
      if (!valid()) return;
      if (!map || map.preset !== preset || !Array.isArray(map.customOrder)) throw new Error('ملف ترتيب غير صالح');
      await preview(session, valid, { preset, customOrder: map.customOrder, removeJunk: 'none' });
    });
  };
  $('sat-scan-tp').onclick = () => run(async (session, valid) => {
    const frequency = Number($('sat-tp-freq').value);
    const polarisation = $('sat-tp-pol').value;
    const symbolRate = Number($('sat-tp-sr').value) || 27500;
    const transmissionSystem = $('sat-tp-sys').value;
    if (!Number.isInteger(frequency) || frequency < 10700 || frequency > 12750) {
      throw new Error('أدخل ترددًا صحيحًا بين 10700 و 12750');
    }
    clearPreview();
    status('جارٍ أخذ نسخة احتياطية ومسح التردد ' + frequency + ' ' + polarisation + '…');
    const res = await api(base + 'scan-transponder', 'POST', { frequency, polarisation, symbolRate, transmissionSystem }, session.tv);
    if (!valid()) return;
    await readSummary(session, valid);
    if (!valid()) return;
    const fragment = document.createDocumentFragment();
    for (const row of (res.added || [])) {
      const line = document.createElement('div'), name = document.createElement('bdi'), num = document.createElement('span');
      name.textContent = (row.name || 'بدون اسم') + (row.frequency ? ' · ' + row.frequency : '');
      num.dir = 'ltr';
      num.textContent = '#' + row.number;
      line.append(name, num);
      fragment.appendChild(line);
    }
    $('sat-rows').appendChild(fragment);
    $('sat-summary').textContent = (res.locked ? 'تم قفل الإشارة · ' : 'لم تُقفل الإشارة · ') +
      frequency + ' ' + polarisation + ' · أُضيفت ' + (res.addedCount || 0) + ' قناة جديدة' +
      (res.backupId ? ' · النسخة ' + res.backupId : '');
    $('sat-apply').hidden = true;
    $('sat-result').hidden = false;
    status(res.locked ? 'اكتمل مسح التردد بأمان دون مسح القنوات الحالية.' : 'تعذّر التقاط إشارة على هذا التردد.');
  });
  $('sat-sync').onclick = () => run(async (session, valid) => {
    const tv = findTv(peer.value);
    if (!paired(tv) || sameHost(tv, session.tv)) throw new Error('اختر تلفازًا آخر مرتبطًا');
    const target = { ...tv };
    const { customOrder } = await exportMap(session);
    if (valid() && sameHost(target, findTv(target.id))) await preview(session, valid, { customOrder }, target, 'sync-peer');
  });
  return { refresh };
}

// User Customization Store & Phone/PC Web Studio (/customize).
function channelFlag(value) {
  return value === true || value === 1 || value === '1' || value === 'true';
}
function scrambledChannel(ch) {
  return [ch.scrambled, ch.isScrambled, ch.encrypted, ch.isEncrypted, ch.isScramble].some(channelFlag);
}

// Brute-force guard shared by the pairing PIN and the parent PIN. Per-IP exponential back-off, plus a global
// freeze across every source address so IP aliasing cannot multiply the guess rate. Loopback (the TV itself)
// never counts toward or waits on the global freeze. Repeating one wrong value (a stale saved PIN) is not a new guess.
const PinGuard = (() => {
  const envMs = (name, def) => { const v = Number(process.env[name]); return Number.isFinite(v) && v > 0 ? v : def; };
  const GLOBAL_LIMIT = 10;
  const GLOBAL_WINDOW_MS = envMs('ITV_PIN_GLOBAL_WINDOW_MS', 15 * 60000);
  const FREEZE_MS = envMs('ITV_PIN_FREEZE_MS', 15 * 60000);
  const BACKOFF_BASE_MS = envMs('ITV_PIN_BACKOFF_MS', 2000);
  const BACKOFF_MAX_MS = 15 * 60000;
  const FREE_FAILS = 2;
  const FORGET_MS = 60 * 60000;
  const peers = new Map();
  let globalFails = [];
  let frozenUntil = 0;
  let lastFrozenLog = 0;

  function tooMany(ms, message) {
    throw Object.assign(new Error(message), { status: 429, retryAfter: Math.max(1, Math.ceil(ms / 1000)) });
  }
  function prune(now) {
    globalFails = globalFails.filter(t => t > now - GLOBAL_WINDOW_MS);
    if (peers.size <= 256) return;
    for (const [key, e] of peers) if (e.until <= now && e.last <= now - FORGET_MS) peers.delete(key);
    for (const [key, e] of peers) { if (peers.size <= 512) break; if (e.until <= now) peers.delete(key); }
  }
  function gate(kind, ip, local) {
    const now = Date.now();
    if (!local && frozenUntil > now) {
      if (now - lastFrozenLog > 60000) {
        lastFrozenLog = now;
        console.warn('[pin] rejected ' + kind + ' PIN check from ' + ip + ': PIN checks frozen for ' + Math.ceil((frozenUntil - now) / 1000) + 's');
      }
      tooMany(frozenUntil - now, 'PIN checks are paused after too many wrong attempts');
    }
    const e = peers.get(kind + '|' + ip);
    if (e && e.until > now) tooMany(e.until - now, 'Too many wrong PIN attempts');
  }
  function failed(kind, ip, local, value) {
    // The TV's own screen (loopback) keeps only the older 5-a-minute window, so a child guessing at the TV
    // cannot push the parent's correct PIN into a long back-off.
    if (local) return;
    const now = Date.now();
    const key = kind + '|' + ip;
    const e = peers.get(key) || { fails: 0, until: 0, last: 0, seen: new Set() };
    peers.delete(key);
    peers.set(key, e);
    if (e.last && now - e.last > FORGET_MS && e.until <= now) { e.fails = 0; e.seen.clear(); }
    e.last = now;
    const fp = crypto.createHash('sha256').update(kind + '\0' + String(value)).digest('hex').slice(0, 16);
    if (e.seen.has(fp)) return;
    e.seen.add(fp);
    if (e.seen.size > 64) e.seen.delete(e.seen.values().next().value);
    e.fails++;
    if (e.fails > FREE_FAILS) e.until = now + Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** Math.min(20, e.fails - FREE_FAILS - 1));
    prune(now);
    globalFails.push(now);
    if (globalFails.length >= GLOBAL_LIMIT && frozenUntil <= now) freeze(now);
  }
  function freeze(now) {
    frozenUntil = now + FREEZE_MS;
    globalFails = [];
    lastFrozenLog = now;
    console.warn('[pin] ' + GLOBAL_LIMIT + ' wrong PINs within ' + Math.round(GLOBAL_WINDOW_MS / 60000) +
      ' min from the network: all PIN checks frozen for ' + Math.round(FREEZE_MS / 1000) + 's');
    if (hasLuna) {
      lunaCall('luna://com.webos.notification/createToast', {
        message: 'أُوقف ربط التلفاز مؤقتًا بعد محاولات متكررة برمز خاطئ من الشبكة'
      }).catch(() => null);
    }
  }
  function succeeded(kind, ip) { peers.delete(kind + '|' + ip); }
  function frozen() { return Math.max(0, frozenUntil - Date.now()); }
  return { gate, failed, succeeded, frozen, tooMany };
})();

function safeEqualStr(a, b) {
  const h = v => crypto.createHash('sha256').update(String(v)).digest();
  return crypto.timingSafeEqual(h(a), h(b));
}

const CustomCtrl = (() => {
  const customPath = path.join(storageDir, 'user-custom.json');
  const pinPath = path.join(storageDir, 'studio-pin.txt');
  const deviceIdPath = path.join(storageDir, 'device-id.txt');
  const avatarsDir = path.join(storageDir, 'avatars');
  const EMPTY = {
    hiddenSheikhs: [],
    customSheikhs: [],
    hiddenChannels: [],
    customChannels: [],
    hiddenRadios: [],
    customRadios: []
  };
  const TV_CHANNELS_TTL_MS = 10 * 60000;
  let store = Object.assign({}, EMPTY);
  let customRev = 0;
  let tvChannels = [];
  let tvChannelsAt = 0;
  let tvChannelsEmptyAt = 0;
  let tvChannelsRev = 0;
  let tvChannelsPending = null;
  let tvChannelsNormNames = [];
  let tvChannelsByNum = new Map();
  let matchMemoKey = '';
  let matchMemo = null;
  const avatarSet = new Set();
  let studioPin = String(crypto.randomInt ? crypto.randomInt(1000, 10000) : 1000 + crypto.randomBytes(2).readUInt16BE(0) % 9000);
  let deviceId = crypto.randomBytes(8).toString('hex');
  const pairPromptTimes = new Map();

  try { fs.mkdirSync(avatarsDir, { recursive: true }); } catch (_) {}
  try {
    for (const fn of fs.readdirSync(avatarsDir)) {
      if (fn.endsWith('.img')) avatarSet.add(fn.slice(0, -4));
    }
  } catch (_) {}
  try {
    if (fs.existsSync(pinPath)) {
      const savedPin = fs.readFileSync(pinPath, 'utf8').trim();
      if (/^\d{4}$/.test(savedPin)) studioPin = savedPin;
    } else {
      fs.writeFileSync(pinPath, studioPin, { mode: 0o600 });
    }
  } catch (_) {}
  try {
    if (fs.existsSync(deviceIdPath)) {
      const savedId = fs.readFileSync(deviceIdPath, 'utf8').trim();
      if (/^[a-f0-9]{12,32}$/i.test(savedId)) deviceId = savedId;
    } else {
      fs.writeFileSync(deviceIdPath, deviceId, { mode: 0o600 });
    }
  } catch (_) {}

  // One-tap pairing. A phone asks, the person at the TV presses Allow, and the phone that asked gets the pairing PIN
  // plus a 128-bit key. With the key it can later recognise this TV at a new address (see provePair) without ever
  // sending the PIN to an unknown device.
  const PAIR_TTL_MS = 60000, PAIR_DENY_MS = 60000;
  const pairKeyPath = path.join(storageDir, 'pair-key.txt');
  let pairKey = '';
  try { pairKey = fs.readFileSync(pairKeyPath, 'utf8').trim(); } catch (_) {}
  if (!/^[a-f0-9]{32}$/.test(pairKey)) {
    pairKey = crypto.randomBytes(16).toString('hex');
    try { fs.writeFileSync(pairKeyPath, pairKey, { mode: 0o600 }); } catch (_) {}
  }
  // Off unless the owner turns it on for this TV (Studio > TVs): phones on the home network pair without the question.
  const pairAutoPath = path.join(storageDir, 'pair-auto.json');
  let pairAuto = false;
  try { pairAuto = JSON.parse(fs.readFileSync(pairAutoPath, 'utf8')).auto === true; } catch (_) {}
  async function setPairAuto(body) {
    if (typeof body.auto !== 'boolean') fail(400, 'auto must be true or false');
    await persist('pair-auto.json', JSON.stringify({ auto: body.auto }));
    pairAuto = body.auto;
    console.log('[pair] pairing without asking is ' + (pairAuto ? 'on' : 'off'));
    return { ok: true, auto: pairAuto };
  }
  const homeAddress = ip => /^(?:10\.|127\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|f[cd]|fe[89ab])/i.test(ip);
  let pairReq = null;
  const pairDenied = new Map();
  const peerIp = req => String((req.socket && req.socket.remoteAddress) || '').replace(/^::ffff:/, '');
  function endPairReq(state) {
    if (!pairReq) return;
    if (state) pairReq.state = state;
    TvMedia.emitEvent({ type: 'remote-cmd', action: 'pair-closed', act: 'pair-closed', payload: { id: pairReq.id } });
  }
  async function requestPair(req, body) {
    if (isLoopbackReq(req)) fail(403, 'Ask from the phone');
    const ip = peerIp(req), now = Date.now();
    if (PinGuard.frozen()) PinGuard.tooMany(PinGuard.frozen(), 'Pairing is paused after too many wrong attempts');
    if (pairAuto && homeAddress(ip)) {
      console.log('[pair] ' + ip + ' paired without asking');
      return { ok: true, awake: DisplayCtrl.getStatus().powerState === 'Active', state: 'approved', pin: studioPin, key: pairKey };
    }
    if (body.silent === true) return { ok: true, state: 'ask' }; // the phone only wanted to know whether it may skip the question
    for (const [k, until] of pairDenied) if (until <= now) pairDenied.delete(k);
    if (pairDenied.has(ip)) PinGuard.tooMany(pairDenied.get(ip) - now, 'The TV declined this phone');
    const waiting = pairReq && pairReq.state === 'pending' && pairReq.until > now;
    if (waiting && pairReq.ip !== ip) fail(409, 'Another phone is waiting for approval');
    const awake = DisplayCtrl.getStatus().powerState === 'Active';
    if (!awake) return { ok: true, awake: false, approve: false };
    const name = cleanStr(body.name, 40).replace(/[^A-Za-z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u4E00-\u9FFF\uFB50-\uFDFF\uFE70-\uFEFF ._()'-]/g, '').trim();
    if (!waiting || now - pairReq.at > 3000) {
      if (waiting) endPairReq('replaced');
      pairReq = { id: crypto.randomBytes(8).toString('hex'), secret: crypto.randomBytes(16).toString('hex'), ip, name,
        at: now, until: now + PAIR_TTL_MS, state: 'pending' };
      console.log('[pair] ' + ip + ' asks to pair' + (name ? ' (' + name + ')' : ''));
    }
    const r = pairReq;
    // The Allow dialog lives in the launcher. Over another app only the PIN can be shown, as a notification.
    const fg = hasLuna ? await FgApp.get().catch(() => null) : { appId: 'com.webos.app.home' };
    const approve = TvMedia.launcherCount() > 0 && !!fg && fg.appId === 'com.webos.app.home';
    if (approve) TvMedia.emitEvent({ type: 'remote-cmd', action: 'pair-request', act: 'pair-request',
      payload: { id: r.id, name: r.name, ms: Math.max(1000, r.until - Date.now()) } });
    const pin = approve ? null : await showPinOnTv(req);
    return { ok: true, awake: true, approve, pinShown: !!(pin && (pin.shown || pin.throttled)), ticket: r.secret, expiresIn: Math.ceil((r.until - Date.now()) / 1000) };
  }
  function pairStatus(req, ticket) {
    const r = pairReq;
    if (!r || !/^[a-f0-9]{32}$/.test(String(ticket)) || !safeEqualStr(ticket, r.secret) || peerIp(req) !== r.ip) return { ok: true, state: 'expired' };
    if (r.state === 'pending' && r.until <= Date.now()) { endPairReq('expired'); }
    if (r.state !== 'approved') return { ok: true, state: r.state === 'pending' || r.state === 'denied' ? r.state : 'expired' };
    pairReq = null; // handed over once
    return { ok: true, state: 'approved', pin: studioPin, key: pairKey };
  }
  function decidePair(req, body) {
    if (!isLoopbackReq(req)) fail(403, 'Only the TV can approve');
    const r = pairReq;
    if (!r || r.state !== 'pending' || r.until <= Date.now() || body.id !== r.id) fail(410, 'The request has expired');
    r.until = Date.now() + 30000;
    if (body.allow !== true) pairDenied.set(r.ip, Date.now() + PAIR_DENY_MS);
    endPairReq(body.allow === true ? 'approved' : 'denied');
    console.log('[pair] ' + r.ip + (body.allow === true ? ' allowed' : ' declined') + ' at the TV');
    return { ok: true };
  }
  // Proves this is the TV the phone paired with. The proof covers the address the phone dialled, so another device
  // cannot pass this TV's answer off as its own; the key is random, so the answer reveals nothing about it or the PIN.
  function provePair(req, nonce) {
    if (!/^[a-f0-9]{32}$/.test(String(nonce))) fail(400, 'Invalid nonce');
    const ip = String(req.socket.localAddress || '').replace(/^::ffff:/, '');
    return { ok: true, deviceId, proof: crypto.createHmac('sha256', pairKey).update('itv-pair-1|' + nonce + '|' + deviceId.toLowerCase() + '|' + ip).digest('hex') };
  }

  async function showPinOnTv(req) {
    const ip = String((req && req.socket && req.socket.remoteAddress) || 'unknown');
    const now = Date.now();
    const last = pairPromptTimes.get(ip) || 0;
    if (now - last < 4000) return { ok: true, shown: false, throttled: true };
    pairPromptTimes.set(ip, now);
    if (pairPromptTimes.size > 32) {
      for (const [k, ts] of pairPromptTimes) if (now - ts > 60000) pairPromptTimes.delete(k);
    }
    let shown = TvMedia.notifyPairPrompt();
    if (hasLuna) {
      const toast = await lunaCall('luna://com.webos.notification/createToast', {
        message: 'رمز ربط التلفاز بالهاتف: ' + studioPin
      }).catch(() => null);
      shown = shown || !!(toast && toast.returnValue);
    }
    return { ok: true, shown };
  }

  function isLoopbackReq(req) {
    const ra = String((req && req.socket && req.socket.remoteAddress) || '');
    return ra === '127.0.0.1' || ra === '::1' || ra === '::ffff:127.0.0.1' ||
      (!!ra && ra === req.socket.localAddress);
  }

  function isPrivateUrl(rawUrl) {
    try { publicHost(new URL(rawUrl)); return false; }
    catch (_) { return true; }
  }

  const wrongPins = new Map();
  function requirePin(req) {
    if (isLoopbackReq(req)) return;
    const provided = String((req.headers && req.headers['x-studio-pin']) || '').trim();
    if (!provided) fail(401, 'Pairing PIN required');
    const ip = req.socket.remoteAddress;
    const cutoff = Date.now() - 60000;
    for (const [key, times] of wrongPins) {
      if (times[times.length - 1] <= cutoff) wrongPins.delete(key);
    }
    PinGuard.gate('pair', ip, false);
    const attempts = (wrongPins.get(ip) || []).filter(t => t > cutoff);
    if (attempts.length >= 6) PinGuard.tooMany(attempts[0] - cutoff, 'Too many wrong PIN attempts');
    if (!safeEqualStr(provided, studioPin)) {
      wrongPins.set(ip, attempts.concat(Date.now()));
      PinGuard.failed('pair', ip, false, provided);
      fail(401, 'رمز الربط غير صحيح. انظر الإعدادات في التلفاز');
    }
    PinGuard.succeeded('pair', ip);
  }

  function cleanStr(v, maxLen) {
    return typeof v === 'string' ? v.trim().slice(0, maxLen || 140) : '';
  }

  function cleanIdList(arr) {
    if (!Array.isArray(arr)) return [];
    const seen = new Set();
    const out = [];
    for (const item of arr) {
      const s = cleanStr(item, 80);
      if (s && !seen.has(s)) { seen.add(s); out.push(s); }
    }
    return out.slice(0, 120);
  }

  function isBlockedCustom(...vals) {
    return vals.some(v => BLOCKED_AUDIO_RE.test(String(v || '')));
  }

  function validRadioUrl(value) {
    if (typeof value !== 'string' || value.length > 400 || !/^https?:\/\/[^\s]+$/i.test(value) || isPrivateUrl(value)) return false;
    const u = new URL(value);
    return !u.username && !u.password && /^[\w.-]+\.[a-z\d-]+$/i.test(u.hostname) &&
      !u.hostname.includes('..') && !/\.(?:html?|php\.html|jpg|jpeg|png|gif|pdf)$/i.test(u.pathname);
  }
  function sanitizeCustom(raw) {
    objectBody(raw);
    for (const key of [...Object.keys(EMPTY), 'channels', 'scholars', 'radios']) {
      if (!(key in raw)) continue;
      if (!Array.isArray(raw[key])) fail(400, key + ' must be an array');
      if (!key.startsWith('hidden') && raw[key].length > 500) fail(400, key + ' exceeds the limit of 500 entries');
    }
    const customSheikhs = [];
    const seenSh = new Set();
    if (Array.isArray(raw.customSheikhs)) {
      for (const s of raw.customSheikhs) {
        if (!s || typeof s !== 'object') continue;
        const channelId = cleanStr(s.channelId, 40);
        const name = cleanStr(s.name, 90);
        if (!/^UC[\w-]{20,28}$/.test(channelId) || !name || seenSh.has(channelId)) continue;
        if (isBlockedCustom(name, s.id, s.title, s.specialty)) continue;
        seenSh.add(channelId);
        const id = cleanStr(s.id, 60) || ('custom-' + channelId.slice(-8));
        const specialty = cleanStr(s.specialty, 60) || 'دروس ومحاضرات';
        const title = cleanStr(s.title, 180) || specialty;
        const accentColor = /^#[0-9a-fA-F]{6}$/.test(String(s.accentColor || '')) ? s.accentColor : '#436f71';
        const initials = cleanStr(s.initials, 6) || name.slice(0, 2);
        const hasAvatar = !!s.hasAvatar && avatarSet.has(channelId);
        customSheikhs.push({ id, name, specialty, title, channelId, accentColor, initials, hasAvatar, custom: true });
      }
    }

    const customChannels = [];
    const seenCh = new Set();
    if (Array.isArray(raw.customChannels)) {
      for (const c of raw.customChannels) {
        if (!c || typeof c !== 'object') continue;
        const name = cleanStr(c.name, 90);
        const channelNumber = cleanStr(c.channelNumber, 16).replace(/[^\d.-]/g, '');
        const satKeywords = Array.isArray(c.satKeywords)
          ? c.satKeywords.map(k => cleanStr(k, 80)).filter(Boolean).slice(0, 8)
          : [];
        if (!name || (!satKeywords.length && !channelNumber)) continue;
        const id = cleanStr(c.id, 60) || ('custom-ch-' + customChannels.length);
        if (seenCh.has(id)) continue;
        seenCh.add(id);
        const subtitle = cleanStr(c.subtitle, 90) || 'قناة إسلامية';
        const art = /^assets\/img\/cards\/[\w.-]+\.webp$/.test(String(c.art || ''))
          ? c.art
          : 'assets/img/cards/art-makkah.webp';
        const entry = { id, name, subtitle, satKeywords: satKeywords.length ? satKeywords : [name], art, badge: 'قمر صناعي', custom: true };
        if (channelNumber) entry.channelNumber = channelNumber;
        const grp = cleanStr(c.group, 40);
        if (grp && /^[a-z0-9-]+$/i.test(grp)) entry.group = grp;
        const pid = cleanStr(c.presetId, 50);
        if (pid && /^[a-z0-9-]+$/i.test(pid)) entry.presetId = pid;
        customChannels.push(entry);
      }
    }

    const customRadios = [];
    const seenRad = new Set();
    if (Array.isArray(raw.customRadios)) {
      for (const r of raw.customRadios) {
        if (!r || typeof r !== 'object') continue;
        const name = cleanStr(r.name, 90);
        const urls = Array.isArray(r.urls)
          ? r.urls.map(u => cleanStr(u, 400)).filter(validRadioUrl).slice(0, 4)
          : [];
        if (!name || !urls.length) continue;
        if (isBlockedCustom(name, r.id, r.subtitle, ...urls)) continue;
        const id = cleanStr(r.id, 60) || ('custom-rad-' + customRadios.length);
        if (seenRad.has(id)) continue;
        seenRad.add(id);
        const subtitle = cleanStr(r.subtitle, 90) || 'بث مباشر';
        const category = cleanStr(r.category, 40) || 'إذاعات';
        const art = /^assets\/img\/cards\/[\w.-]+\.webp$/.test(String(r.art || ''))
          ? r.art
          : 'assets/img/cards/art-cairo.webp';
        customRadios.push({ id, name, subtitle, urls, category, art, custom: true });
      }
    }

    const out = {
      hiddenSheikhs: cleanIdList(raw.hiddenSheikhs),
      customSheikhs,
      hiddenChannels: cleanIdList(raw.hiddenChannels),
      customChannels,
      hiddenRadios: cleanIdList(raw.hiddenRadios),
      customRadios
    };
    if (Array.isArray(raw.channelGuideOrder)) {
      const ord = [];
      const seenOrd = new Set();
      for (const item of raw.channelGuideOrder) {
        if (!item || typeof item !== 'object') continue;
        const id = cleanStr(item.id, 64);
        const num = cleanStr(item.number, 16).replace(/[^\d.-]/g, '');
        const key = id || num;
        if (!key || seenOrd.has(key)) continue;
        seenOrd.add(key);
        ord.push({
          id,
          builtinId: cleanStr(item.builtinId, 40),
          group: cleanStr(item.group, 40),
          number: num,
          name: cleanStr(item.name, 90)
        });
        if (ord.length >= 200) break;
      }
      if (ord.length) out.channelGuideOrder = ord;
    }
    if (Array.isArray(raw.skippedChannelNumbers)) {
      out.skippedChannelNumbers = cleanIdList(
        raw.skippedChannelNumbers.map(v => String(v || '').replace(/[^\d.-]/g, '')).filter(Boolean)
      );
    }
    if (raw.activePreset && typeof raw.activePreset === 'object') {
      const apId = cleanStr(raw.activePreset.id, 60);
      if (apId && /^[a-z0-9-]+$/i.test(apId)) {
        out.activePreset = {
          id: apId,
          nameAr: cleanStr(raw.activePreset.nameAr, 100),
          nameEn: cleanStr(raw.activePreset.nameEn, 100),
          appliedAt: Number(raw.activePreset.appliedAt) || 0,
          ...(raw.activePreset.backupId ? { backupId: cleanStr(raw.activePreset.backupId, 40) } : {}),
          matchedCount: Math.max(0, Math.min(500, Number(raw.activePreset.matchedCount) || 0))
        };
      }
    }
    return out;
  }

  function load() {
    try {
      if (fs.existsSync(customPath)) {
        store = sanitizeCustom(JSON.parse(fs.readFileSync(customPath, 'utf8')));
      }
    } catch (err) {
      console.warn('[custom] load failed:', err.message);
      store = Object.assign({}, EMPTY);
    }
    customRev++;
  }

  let customWrites = Promise.resolve();
  function transaction(work) {
    const job = customWrites.then(() => work(writeCustom));
    customWrites = job.catch(() => {});
    return job;
  }
  function save(next) { return transaction(write => write(next)); }

  async function writeCustom(next) {
    const clean = sanitizeCustom(next);
    if (Array.isArray(next.customRadios)) {
      const index = next.customRadios.findIndex(r => !r || !Array.isArray(r.urls) || !r.urls.length ||
        r.urls.length > 4 || r.urls.some(u => !validRadioUrl(u)));
      if (index !== -1 || clean.customRadios.length !== next.customRadios.length) {
        throw Object.assign(new Error('Enter a unique station with a valid public HTTP or HTTPS audio stream.'),
          { status: 422, code: 'INVALID_RADIO', field: 'customRadios', index });
      }
    }
    await persist('user-custom.json', JSON.stringify(clean, null, 2));
    store = clean;
    customRev++;
    matchMemoKey = '';
    matchMemo = null;
    TvMedia.emitEvent({ type: 'custom-updated', ts: Date.now() });
    return store;
  }

  function getLanIp(req) {
    const { ip } = getNetIdentity();
    if (ip) return ip;
    const hostHdr = req && req.headers && req.headers.host ? String(req.headers.host).split(':')[0] : '';
    return hostHdr || '127.0.0.1';
  }

  function getActiveSheikhs() {
    const hidden = new Set(store.hiddenSheikhs || []);
    const baseList = data.SHEIKHS.filter(s => !hidden.has(s.id));
    const extras = (store.customSheikhs || []).map(s => Object.assign({}, s, {
      avatar: s.hasAvatar ? ('/api/custom/avatar/' + encodeURIComponent(s.channelId)) : '',
      featuredVideos: []
    }));
    return baseList.concat(extras);
  }

  function normChStr(s) {
    return String(s || '').toLowerCase()
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[^A-Za-z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u4E00-\u9FFF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, ' ').trim();
  }

  function commitTvChannels(out, ts, sourceRev) {
    if (sourceRev !== undefined && sourceRev < tvChannelsRev) {
      return false;
    }
    tvChannelsRev++;
    tvChannels = out;
    tvChannelsAt = ts || Date.now();
    tvChannelsNormNames = new Array(out.length);
    tvChannelsByNum = new Map();
    for (let i = 0; i < out.length; i++) {
      const ch = out[i];
      tvChannelsNormNames[i] = normChStr(ch.name);
      const num = String(ch.number || '').trim();
      if (num && !tvChannelsByNum.has(num)) tvChannelsByNum.set(num, ch);
    }
    matchMemoKey = '';
    matchMemo = null;
    return true;
  }

  function scanChannel(ch, number, name, id) {
    const entry = { number, name, id };
    for (const key of ['hd','isHD','sd','isSD','scrambled','isScrambled','encrypted','isEncrypted',
      'isScramble','serviceType','serviceId','serviceID','sid','channelType','channelTypeName',
      'resolution','radio','isRadio','skipped','isSkipped','skip']) {
      const value = ch[key];
      if (typeof value === 'boolean' || Number.isFinite(value)) entry[key] = value;
      else if (typeof value === 'string') entry[key] = value.slice(0, 80);
    }
    return entry;
  }

  function doFetchLiveTvChannels() {
    if (tvChannelsPending) return tvChannelsPending;
    const startRev = tvChannelsRev;
    tvChannelsPending = (async () => {
      try {
        const r = await lunaCall('luna://com.webos.service.apiadapter/tv/getChannelList', {});
        const raw = r && Array.isArray(r.channelList) ? r.channelList : [];
        if (raw.length) {
          const out = [];
          const seen = new Set();
          for (const ch of raw) {
            if (!ch || [ch.skipped, ch.skip, ch.isSkipped].some(channelFlag)) continue;
            const typeStr = String(ch.channelType || '').toLowerCase();
            if (typeStr.includes('radio') || channelFlag(ch.radio) || channelFlag(ch.isRadio)) continue;
            const name = cleanStr(ch.channelName || ch.name || '', 100);
            const number = ch.channelNumber != null ? String(ch.channelNumber).trim() : (ch.majorNumber != null ? String(ch.majorNumber) : '');
            const id = cleanStr(ch.channelId || '', 120);
            if (!name && !number) continue;
            const key = (number + '|' + name.toLowerCase());
            if (seen.has(key)) continue;
            seen.add(key);
            out.push(scanChannel(ch, number, name, id));
            if (out.length >= 2000) break;
          }
          if (out.length) {
            commitTvChannels(out, Date.now(), startRev);
            tvChannelsEmptyAt = 0;
          } else {
            tvChannelsEmptyAt = Date.now();
          }
        } else {
          tvChannelsEmptyAt = Date.now();
        }
      } catch (_) {
        tvChannelsEmptyAt = Date.now();
      }
      return tvChannels;
    })();
    tvChannelsPending.then(
      () => { tvChannelsPending = null; },
      () => { tvChannelsPending = null; }
    );
    return tvChannelsPending;
  }

  async function fetchLiveTvChannels(force, opts) {
    if (!hasLuna) return tvChannels;
    const now = Date.now();
    const requireFresh = !!(opts && opts.requireFresh);
    if (force) return doFetchLiveTvChannels();
    if (tvChannels.length) {
      if (now - tvChannelsAt >= TV_CHANNELS_TTL_MS) {
        if (requireFresh) return doFetchLiveTvChannels();
        doFetchLiveTvChannels().catch(() => {});
      }
      return tvChannels;
    }
    if (!requireFresh && tvChannelsEmptyAt && (now - tvChannelsEmptyAt) < 60000) {
      return tvChannels;
    }
    return doFetchLiveTvChannels();
  }

  function matchTvChannel(list, keywords, channelNumber) {
    if (!Array.isArray(list) || !list.length) return null;
    const useIndex = list === tvChannels && tvChannelsNormNames.length === list.length;
    if (channelNumber) {
      const want = String(channelNumber).trim();
      const exact = useIndex
        ? tvChannelsByNum.get(want)
        : list.find(c => String(c.number || '').trim() === want);
      if (exact) return exact;
    }
    const kws = Array.isArray(keywords) ? keywords : [];
    for (let i = 0; i < kws.length; i++) {
      const term = normChStr(kws[i]);
      if (!term) continue;
      let partial = null;
      for (let j = 0; j < list.length; j++) {
        const cn = useIndex ? tvChannelsNormNames[j] : normChStr(list[j].name);
        if (!cn) continue;
        if (cn === term) return list[j];
        if (!partial && cn.indexOf(term) >= 0) partial = list[j];
      }
      if (partial) return partial;
    }
    return null;
  }

  const BUILTIN_SHEIKHS = data.SHEIKHS.map(s => ({
    id: s.id, name: s.name, specialty: s.specialty, channelId: s.channelId,
    accentColor: s.accentColor, initials: s.initials
  }));
  const BUILTIN_RADIOS = data.QURAN_RADIOS.map(r => ({
    id: r.id, name: r.name, subtitle: r.subtitle
  }));

  function getMatchedChannelsMemo() {
    const key = tvChannelsRev + ':' + customRev;
    if (matchMemo && matchMemoKey === key) return matchMemo;
    const enrichedCustom = Object.assign({}, store, {
      customChannels: (store.customChannels || []).map(c => {
        const m = matchTvChannel(tvChannels, c.satKeywords || [c.name], c.channelNumber);
        return Object.assign({}, c, m ? { matchedNumber: m.number, matchedName: m.name, matchedId: m.id || '' } : {});
      })
    });
    const builtinChannels = data.ISLAMIC_CHANNELS.map(c => {
      const m = matchTvChannel(tvChannels, c.satKeywords || [c.name], c.channelNumber);
      return Object.assign({ id: c.id, name: c.name, subtitle: c.subtitle, satKeywords: c.satKeywords || [] },
        m ? { matchedNumber: m.number, matchedName: m.name, matchedId: m.id || '' } : {});
    });
    matchMemo = { enrichedCustom, builtinChannels };
    matchMemoKey = key;
    return matchMemo;
  }

  async function getPayload(req, forceCh) {
    const lanIp = getLanIp(req);
    const port = Number(process.env.PORT || 8085);
    const loopback = isLoopbackReq(req);
    await fetchLiveTvChannels(!!forceCh);
    const memo = getMatchedChannelsMemo();
    return Object.assign({
      ok: true,
      deviceId,
      lanIp,
      roomName: RemoteCtrl.getRoomName(),
      customizeUrl: 'http://' + lanIp + ':' + port + '/customize',
      pinRequired: !loopback,
      custom: memo.enrichedCustom,
      tvChannels,
      builtins: {
        sheikhs: BUILTIN_SHEIKHS,
        channels: memo.builtinChannels,
        radios: BUILTIN_RADIOS
      }
    }, loopback ? { pin: studioPin } : {});
  }

  function setTvChannels(list) {
    if (!Array.isArray(list)) fail(400, 'Invalid channels list');
    const out = [];
    const seen = new Set();
    for (const ch of list) {
      if (!ch || typeof ch !== 'object' || channelFlag(ch.radio) || channelFlag(ch.isRadio)) continue;
      const name = cleanStr(ch.name || ch.title, 100);
      const number = ch.number != null ? String(ch.number).trim() : '';
      const id = cleanStr(ch.id || ch.channelId || '', 120);
      if (!name && !number) continue;
      const key = number + '|' + name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      // The launcher may send only names and numbers after a richer Luna scan.
      const prior = tvChannelsByNum.get(number);
      const same = prior && prior.name === name && (!id || !prior.id || id === prior.id);
      out.push(Object.assign({}, same ? prior : null, scanChannel(ch, number, name, id || (same ? prior.id : ''))));
      if (out.length >= 2000) break;
    }
    commitTvChannels(out, Date.now());
    return { ok: true, count: tvChannels.length };
  }

  function isValidAvatar(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 16 || buf.length > 1024 * 1024) return false;
    const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
    const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isWebp = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    return isJpeg || isPng || isWebp;
  }

  async function resolveYouTube(rawInput) {
    const text = cleanStr(rawInput, 300);
    if (!text) fail(400, 'Missing YouTube channel input');
    if (isBlockedCustom(text)) fail(403, 'هذه القناة محظورة حسب إعدادات البرنامج');
    let targetUrl = '';
    let directId = '';
    if (/^UC[\w-]{20,28}$/.test(text)) {
      directId = text;
      targetUrl = 'https://www.youtube.com/channel/' + text;
    } else if (/^@[\w.-]{2,80}$/.test(text)) {
      targetUrl = 'https://www.youtube.com/' + text;
    } else {
      let u;
      try {
        u = new URL(text.startsWith('http') ? text : ('https://' + text));
      } catch (_) {
        fail(400, 'رابط يوتيوب غير صالح');
      }
      if (!/^(?:www\.|m\.)?youtube\.com$/i.test(u.hostname)) fail(400, 'الرجاء إدخال رابط youtube.com صحيح');
      const cm = u.pathname.match(/^\/channel\/(UC[\w-]{20,28})/);
      if (cm) directId = cm[1];
      targetUrl = 'https://www.youtube.com' + u.pathname;
    }

    let channelId = directId;
    let name = '';
    let avatarUrl = '';
    try {
      const htmlBuf = await download(targetUrl, 'text/html,application/xhtml+xml', 9500);
      const html = htmlBuf.toString('utf8');
      if (!channelId) {
        const mId = html.match(/<link\s+rel="canonical"\s+href="https:\/\/www\.youtube\.com\/channel\/(UC[\w-]{20,28})"/i)
          || html.match(/"externalId"\s*:\s*"(UC[\w-]{20,28})"/)
          || html.match(/"channelId"\s*:\s*"(UC[\w-]{20,28})"/)
          || html.match(/<meta\s+itemprop="identifier"\s+content="(UC[\w-]{20,28})"/i);
        if (mId) channelId = mId[1];
      }
      const mOgTitle = html.match(/<meta\s+property="og:title"\s+content="([^"]+)"/i)
        || html.match(/<title>([^<]+)<\/title>/i);
      if (mOgTitle) name = decode(mOgTitle[1]).replace(/\s*-\s*YouTube\s*$/i, '').trim();
      const mOgImg = html.match(/<meta\s+property="og:image"\s+content="(https:\/\/yt3\.[^"]+)"/i);
      if (mOgImg) avatarUrl = decode(mOgImg[1]);
    } catch (err) {
      if (!channelId) fail(502, 'تعذّر الوصول إلى صفحة القناة: ' + err.message);
    }

    if (!channelId || !/^UC[\w-]{20,28}$/.test(channelId)) {
      fail(404, 'لم نتمكن من استخراج معرّف القناة (UC...) من هذا الرابط');
    }

    if (!name) {
      try {
        const rss = (await download('https://www.youtube.com/feeds/videos.xml?channel_id=' + channelId, 'application/atom+xml', 6000)).toString('utf8');
        const t = tag(rss, 'title');
        if (t) name = t;
      } catch (_) {}
    }
    if (isBlockedCustom(name, targetUrl)) fail(403, 'هذه القناة محظورة حسب إعدادات البرنامج');

    let hasAvatar = false;
    if (avatarUrl && /^https:\/\/yt3\./i.test(avatarUrl)) {
      try {
        const img = await download(avatarUrl, 'image/*', 8000);
        if (isValidAvatar(img)) {
          const avFile = path.join(avatarsDir, channelId + '.img');
          const tmp = avFile + '.' + process.pid + '.tmp';
          await fsp.writeFile(tmp, img, { mode: 0o600 });
          await fsp.rename(tmp, avFile);
          avatarSet.add(channelId);
          hasAvatar = true;
        }
      } catch (_) {}
    } else {
      try {
        await fsp.stat(path.join(avatarsDir, channelId + '.img'));
        avatarSet.add(channelId);
        hasAvatar = true;
      } catch (_) {}
    }

    return { ok: true, channelId, name: name || channelId, hasAvatar };
  }

  async function readAvatar(channelId) {
    if (!/^UC[\w-]{20,28}$/.test(channelId)) fail(400, 'Invalid channel ID');
    const avFile = path.join(avatarsDir, channelId + '.img');
    let bytes;
    try {
      bytes = await fsp.readFile(avFile);
    } catch (err) {
      if (err && err.code === 'ENOENT') fail(404, 'Avatar not found');
      throw err;
    }
    avatarSet.add(channelId);
    let contentType = 'image/jpeg';
    if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') contentType = 'image/webp';
    else if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50) contentType = 'image/png';
    return { bytes, contentType, etag: sha1Etag(bytes) };
  }

  const studioHtmlPath = path.join(__dirname, 'customize.html');
  const FALLBACK_STUDIO_HTML = Buffer.from('<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><body>customize.html missing</body></html>');
  let studioCache = null;
  let studioRefreshing = null;
  let studioForcePending = false;
  let studioWatcher = null;
  let studioWatchDebounce = null;
  let studioLastStatMs = 0;

  async function refreshStudioHtml(force) {
    if (studioRefreshing) {
      if (force) studioForcePending = true;
      return studioRefreshing;
    }
    studioRefreshing = (async () => {
      try {
        const st = await fsp.stat(studioHtmlPath);
        if (studioCache && !force && studioCache.ino === st.ino && studioCache.mtimeMs === st.mtimeMs && studioCache.size === st.size) {
          return studioCache;
        }
        const page = studioWords(studioDashboard(await fsp.readFile(studioHtmlPath, 'utf8')));
        // Keep the source readable without sending the stylesheet notes on each first load.
        // Only whole comment lines in the bundled styles qualify. Preserve license banners.
        const raw = Buffer.from(page.html.replace(/<style>[\s\S]*?<\/style>/g, css =>
          css.replace(/^[\t ]*\/\*(?!!)(?:(?!\*\/)[\s\S])*\*\/[\t ]*\r?$/gm, '')));
        const gz = await gzipAsync(raw, 9);
        const etag = sha1Etag(raw);
        const words = {};
        for (const lang of Object.keys(page.files)) {
          const text = Buffer.from(page.files[lang]);
          words[page.base + lang + '.js'] = { raw: text, gz: await gzipAsync(text, 9), etag: sha1Etag(text) };
        }
        studioCache = { raw, gz, etag, words, ino: st.ino, mtimeMs: st.mtimeMs, size: st.size };
        return studioCache;
      } catch (_) {
        if (!studioCache) {
          const gz = await gzipAsync(FALLBACK_STUDIO_HTML, 6).catch(() => null);
          studioCache = { raw: FALLBACK_STUDIO_HTML, gz, etag: sha1Etag(FALLBACK_STUDIO_HTML), ino: 0, mtimeMs: 0, size: FALLBACK_STUDIO_HTML.length };
        }
        return studioCache;
      }
    })();
    studioRefreshing.then(
      () => {
        studioRefreshing = null;
        if (studioForcePending) {
          studioForcePending = false;
          refreshStudioHtml(true).catch(() => {});
        }
      },
      () => {
        studioRefreshing = null;
        if (studioForcePending) {
          studioForcePending = false;
          refreshStudioHtml(true).catch(() => {});
        }
      }
    );
    return studioRefreshing;
  }

  function startStudioWatch() {
    refreshStudioHtml(true).catch(() => {});
    try {
      studioWatcher = fs.watch(__dirname, { persistent: false }, (_evt, filename) => {
        if (filename && String(filename) !== 'customize.html') return;
        if (studioWatchDebounce) clearTimeout(studioWatchDebounce);
        studioWatchDebounce = setTimeout(() => {
          studioWatchDebounce = null;
          refreshStudioHtml(true).catch(() => {});
        }, 80);
        if (studioWatchDebounce.unref) studioWatchDebounce.unref();
      });
      studioWatcher.on('error', () => {});
    } catch (_) {}
  }

  async function getStudioHtml() {
    if (studioCache) {
      const now = Date.now();
      if (now - studioLastStatMs > 2000) {
        studioLastStatMs = now;
        refreshStudioHtml(false).catch(() => {});
      }
      return studioCache;
    }
    return refreshStudioHtml(true);
  }

  // Words asked for by a page from before an update get today's file, which that page must not keep.
  async function getStudioWords(route) {
    const words = (await getStudioHtml()).words || {};
    if (words[route]) return Object.assign({ current: true }, words[route]);
    const lang = path.basename(route), key = Object.keys(words).find(k => path.basename(k) === lang);
    return key ? words[key] : null;
  }

  function readStudioHtml() {
    return studioCache ? studioCache.raw : FALLBACK_STUDIO_HTML;
  }

  function shutdown() {
    if (studioWatchDebounce) { clearTimeout(studioWatchDebounce); studioWatchDebounce = null; }
    if (studioWatcher) { try { studioWatcher.close(); } catch (_) {} studioWatcher = null; }
  }

  load();
  startStudioWatch();

  return {
    get: () => store,
    favoriteChannel(channelId, favorites) {
      if (!channelId || !Array.isArray(favorites)) return false;
      const memo = getMatchedChannelsMemo();
      return memo.builtinChannels.concat(memo.enrichedCustom.customChannels).some(ch =>
        ch.matchedId === channelId && favorites.includes(ch.id) && !store.hiddenChannels.includes(ch.id));
    },
    localLanIp: getLanIp,
    getActiveSheikhs,
    getPayload,
    save, transaction,
    setTvChannels,
    getTvChannels: () => tvChannels,
    fetchLiveTvChannels,
    matchTvChannel,
    resolveYouTube,
    readAvatar,
    getStudioHtml, getStudioWords,
    readStudioHtml,
    requirePin,
    pairAuto: () => pairAuto, setPairAuto,
    requestPair, pairStatus, decidePair, provePair, pairKey: () => pairKey,
    showPinOnTv,
    getDeviceId: () => deviceId,
    isLoopbackReq,
    isPrivateUrl,
    shutdown
  };
})();

function scholarId(id) {
  if (typeof id !== 'string' || !/^[a-z0-9-]{2,40}$/.test(id)) fail(400, 'Invalid scholar ID');
  return id;
}

// Serialize migration and the entire read/merge/write across both API versions.
const ScholarProgress = (() => {
  const file = 'scholars-progress.json';
  const legacyId = 'huwayni';
  const empty = () => ({ watched: {}, deleted: {}, last: null, lastByList: {} });
  const validTime = ts => Number.isSafeInteger(ts) && ts > 0 && ts <= Date.now() + 300000;
  const validVideo = (vid, legacy) => typeof vid === 'string' &&
    (legacy ? /^[A-Za-z0-9_-]{6,20}$/ : /^[A-Za-z0-9_-]{11}$/).test(vid);
  let current = null, pending = Promise.resolve();

  function lastVideo(value, id, legacy) {
    const last = objectBody(value);
    const { listId, listTitle = '', idx = 0 } = last;
    const vid = legacy ? last.videoId : last.vid;
    const t = legacy ? last.title : last.t;
    const at = legacy ? last.ts : last.at;
    if ((!legacy && last.scholarId !== undefined && last.scholarId !== id) ||
        !validVideo(vid, legacy) || !validTime(at) || typeof listId !== 'string' ||
        !listId.trim() || listId.length > 128 || typeof t !== 'string' || t.length > 512 ||
        typeof listTitle !== 'string' || listTitle.length > 512 || !Number.isSafeInteger(idx) || idx < 0) {
      fail(400, 'Invalid last video');
    }
    return { scholarId: id, listId, vid, t, listTitle, idx, at };
  }

  function mergeScholar(state, id, patch, legacy) {
    scholarId(id);
    objectBody(patch);
    if (!legacy && patch.scholarId !== undefined && patch.scholarId !== id) fail(400, 'Conflicting scholar IDs');
    const prev = state.scholars[id] || empty();
    const watched = Object.assign(Object.create(null), prev.watched);
    const deleted = Object.assign(Object.create(null), prev.deleted);
    for (const [changes, dest] of [[patch.watched, watched], [legacy ? patch.removed : patch.deleted, deleted]]) {
      if (changes === undefined) continue;
      const entries = Object.entries(objectBody(changes));
      if (!legacy && entries.length > 15000) fail(400, 'Too many video IDs');
      for (const [vid, ts] of entries) {
        if (!validVideo(vid, legacy) || !validTime(ts)) fail(400, 'Invalid video ID or timestamp');
        // The original endpoint records the first watch. Modern clients send the latest action.
        if (legacy && dest === watched && dest[vid]) dest[vid] = Math.min(dest[vid], ts);
        else if (ts > (dest[vid] || 0)) dest[vid] = ts;
      }
    }
    // An unwatch wins a tie. Stale watches cannot resurrect a removed episode.
    for (const vid of Object.keys(deleted)) {
      if (watched[vid] > deleted[vid]) delete deleted[vid];
      else delete watched[vid];
    }
    let last = prev.last;
    const lastByList = Object.assign(Object.create(null), prev.lastByList);
    if (last) lastByList[last.listId] = last;
    const series = !legacy && patch.lastByList !== undefined ? Object.entries(objectBody(patch.lastByList)) : [];
    if (patch.last != null) series.push([null, patch.last]);
    for (const [key, value] of series) {
      const video = lastVideo(value, id, legacy);
      if (key !== null && key !== video.listId) fail(400, 'Conflicting playlist ID');
      if (!lastByList[video.listId] || video.at > lastByList[video.listId].at) lastByList[video.listId] = video;
      if (!last || video.at > last.at) last = video;
      if (!state.lastGlobal || video.at > state.lastGlobal.at) state.lastGlobal = video;
    }
    if (Object.keys(lastByList).length > 2000 || Object.keys(watched).length + Object.keys(deleted).length > 20000)
      fail(413, 'Scholar progress limit reached');
    const next = { watched, deleted, last, lastByList };
    if (JSON.stringify(prev) === JSON.stringify(next)) return false;
    state.scholars[id] = next;
    if (Object.keys(state.scholars).length > 30) fail(400, 'Too many scholars');
    return true;
  }

  async function load() {
    const saved = readStored(file, null);
    if (saved) return saved;
    const state = { v: 1, updatedAt: 0, scholars: Object.create(null), lastGlobal: null, prefs: { hidden: [], pinned: [] } };
    const old = readStored('heweny-progress.json', null);
    if (old) {
      mergeScholar(state, legacyId, old, true);
      if (!state.scholars[legacyId]) state.scholars[legacyId] = empty();
      state.updatedAt = old.updatedAt || Date.now();
      await persist(file, JSON.stringify(state));
    }
    return state;
  }

  async function update(body, legacy, scope) {
    const state = Object.assign({}, current, {
      scholars: Object.assign(Object.create(null), current.scholars),
      prefs: Object.assign({}, current.prefs)
    });
    let changed = false;
    if (legacy) {
      changed = mergeScholar(state, legacyId, body, true);
    } else {
      const id = body.scholarId === undefined ? scope : scholarId(body.scholarId);
      if (scope && id !== scope) fail(400, 'Conflicting scholar IDs');
      if (body.scholars !== undefined) {
        const entries = Object.entries(objectBody(body.scholars));
        if (entries.length > 30) fail(400, 'Too many scholars');
        for (const [key, patch] of entries) {
          if (scope && key !== scope) fail(400, 'Conflicting scholar IDs');
          if (mergeScholar(state, key, patch, false)) changed = true;
        }
      }
      if (body.watched !== undefined || body.deleted !== undefined || body.last !== undefined || body.lastByList !== undefined) {
        if (mergeScholar(state, id, body, false)) changed = true;
      }
      if (body.lastGlobal != null) {
        const key = scholarId(objectBody(body.lastGlobal).scholarId);
        if (scope && key !== scope) fail(400, 'Conflicting scholar IDs');
        if (mergeScholar(state, key, { last: body.lastGlobal }, false)) changed = true;
      }
      if (body.prefs !== undefined) {
        const prefs = objectBody(body.prefs);
        for (const name of ['hidden', 'pinned', 'hiddenPlaylists', 'pinnedPlaylists']) {
          if (prefs[name] === undefined) continue;
          if (!Array.isArray(prefs[name]) || prefs[name].length > 100) fail(400, 'Invalid scholar preferences');
          const list = Array.from(new Set(prefs[name].map(value => {
            if (!name.endsWith('Playlists')) return scholarId(value);
            if (typeof value !== 'string' || !/^[\w:.-]{1,128}$/.test(value)) fail(400, 'Invalid playlist ID');
            return value;
          })));
          if (JSON.stringify(list) !== JSON.stringify(state.prefs[name])) {
            state.prefs[name] = list;
            changed = true;
          }
        }
        const hiddenSet = new Set(state.prefs.hidden || []);
        const pinnedSet = new Set(state.prefs.pinned || []);
        if (prefs.pinned !== undefined && prefs.hidden === undefined) {
          const nextHidden = (state.prefs.hidden || []).filter(sid => !pinnedSet.has(sid));
          if (nextHidden.length !== (state.prefs.hidden || []).length) { state.prefs.hidden = nextHidden; changed = true; }
        } else if (hiddenSet.size) {
          const nextPinned = (state.prefs.pinned || []).filter(sid => !hiddenSet.has(sid));
          if (nextPinned.length !== (state.prefs.pinned || []).length) { state.prefs.pinned = nextPinned; changed = true; }
        }
      }
    }
    if (!changed) return;
    state.updatedAt = Math.max(Date.now(), current.updatedAt + 1);
    await persist(file, JSON.stringify(state));
    const legacyChanged = current.scholars[legacyId] !== state.scholars[legacyId];
    current = state;
    // The SSE stream is public. Only announce a revision, never a viewing history.
    TvMedia.emitEvent({ type: 'scholars-progress', updatedAt: state.updatedAt });
    if (legacyChanged) TvMedia.emitEvent({ type: 'heweny-progress', updatedAt: state.updatedAt });
  }

  function view(legacy, scope) {
    const { updatedAt, scholars, prefs, lastGlobal } = current;
    if (legacy) {
      const { watched, last } = scholars[legacyId] || empty();
      return { ok: true, watched, updatedAt, last: last && {
        listId: last.listId, videoId: last.vid, title: last.t, ts: last.at
      } };
    }
    if (scope) return Object.assign({ ok: true, v: 1, updatedAt, scholarId: scope, prefs, lastGlobal },
      Object.prototype.hasOwnProperty.call(scholars, scope) ? scholars[scope] : empty());
    return Object.assign({ ok: true }, current);
  }

  async function handle(req, legacy, query) {
    const scope = !legacy && query !== null ? scholarId(query) : null;
    if (req.method !== 'POST' && req.method !== 'GET') fail(405, 'Method not allowed');
    // Older multi-scholar clients can send three large watched maps together (~318 KiB).
    // New clients also batch their updates for the previous 256 KiB limit.
    const body = req.method === 'POST' ? objectBody(await readBody(req, (legacy ? 256 : 512) * 1024)) : null;
    if (body && body.prefs !== undefined) await requireParent(req);
    return transact(body, legacy, scope);
  }
  function transact(body, legacy, scope) {
    const job = pending.then(async () => {
      if (!current) current = await load();
      if (body) await update(body, legacy, scope);
      return view(legacy, scope);
    });
    pending = job.then(() => {}, () => {});
    return job;
  }
  handle.mergeProgress = body => transact(body, false, null);
  handle.resume = async () => {
    const state = await transact(null, false, null);
    return { lastGlobal: state.lastGlobal, scholars: Object.fromEntries(Object.entries(state.scholars).map(([id, row]) =>
      [id, { last: row.last, lastByList: row.lastByList || (row.last ? { [row.last.listId]: row.last } : {}) }])) };
  };
  handle.preferences = async prefs => (await transact(prefs ? { prefs } : null, false, null)).prefs;
  return handle;
})();

const ScholarCatalog = (() => {
  const { TextDecoder } = require('util');
  const bundledDirs = [
    path.join(__dirname, 'scholars'),
    path.join(__dirname, '../app/assets/library/scholars')
  ];
  const dir = path.join(storageDir, 'scholars-cache');
  const origin = 'https://islamicdevcoder.github.io/islamic-tv-os/assets/library/scholars/';
  const maxBytes = 2 * 1024 * 1024, budget = 20 * 1024 * 1024, ttl = 7 * 86400000;
  const inflight = new Map();
  let writes = Promise.resolve();

  function parse(bytes) {
    if (bytes.length > maxBytes) fail(502, 'Scholar catalog too large');
    try {
      const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      if (data && typeof data === 'object') return data;
    } catch (_) {}
    fail(502, 'Invalid scholar catalog');
  }

  async function cache(name, bytes) {
    await fsp.mkdir(dir, { recursive: true });
    let total = bytes.length;
    const files = [];
    for (const entry of await fsp.readdir(dir)) {
      if (entry === name || !/^[a-z0-9-]{2,40}\.json$/.test(entry)) continue;
      const file = path.join(dir, entry);
      const stat = await fsp.lstat(file);
      if (!stat.isFile()) continue;
      if (Date.now() - stat.mtimeMs >= ttl || stat.size > maxBytes) {
        await fsp.unlink(file);
      } else {
        total += stat.size;
        files.push({ file, size: stat.size, time: stat.mtimeMs });
      }
    }
    for (const entry of files.sort((a, b) => a.time - b.time)) {
      if (total <= budget) break;
      await fsp.unlink(entry.file);
      total -= entry.size;
    }
    await persist(path.join('scholars-cache', name), bytes);
  }

  async function load(name) {
    for (const bdir of bundledDirs) {
      try {
        const file = path.join(bdir, name);
        const stat = await fsp.stat(file);
        if (stat.isFile() && stat.size <= maxBytes) return parse(await fsp.readFile(file));
      } catch (err) { if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR') throw err; }
    }
    try {
      const file = path.join(dir, name);
      const stat = await fsp.lstat(file);
      if (stat.isFile() && stat.size <= maxBytes && Date.now() - stat.mtimeMs < ttl) {
        return parse(await fsp.readFile(file));
      }
    } catch (_) { /* Missing or corrupt cache entries are replaced after validation. */ }
    const bytes = await download(origin + name, 'application/json', 12000, 0, { noRedirect: true, maxBytes });
    const catalog = parse(bytes);
    // Serialize eviction and atomic replacement, even for simultaneous cache misses.
    writes = writes.then(() => cache(name, bytes)).catch(() => {
      console.warn('[scholars] Could not cache catalog');
    });
    await writes;
    return catalog;
  }

  return function get(id) {
    const name = scholarId(id) + '.json';
    if (inflight.has(name)) return inflight.get(name);
    if (inflight.size >= 6) fail(429, 'Too many catalog requests');
    const job = load(name).finally(() => inflight.delete(name));
    inflight.set(name, job);
    return job;
  };
})();

const Satellite = (() => {
  const preset = 'islamic-family-nilesat';
  const backupRoot = path.join(storageDir, 'channel-backups');
  const categories = ['islamic', 'docs', 'news', 'educational', 'general', 'junk', 'kids'];
  const key = name => name.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه')
    .replace(/\b(?:full hd|uhd|hd|sd|4k)\b/g, '').replace(/[^A-Za-z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u4E00-\u9FFF\uFB50-\uFDFF\uFE70-\uFEFF]/g, '');
  const priority = [
    ['Misr Quran Kareem', 'مصر قرآن كريم', 'مصر للقرآن الكريم'],
    ['SAUDI Quran', 'Saudi Quran Kareem', 'السعودية قرآن كريم', 'القرآن الكريم السعودية'],
    ['SAUDI Sunnah', 'Saudi Sunna', 'السعودية السنة النبوية', 'السنة النبوية'],
    ['Al-Majd3', 'Al Magd 3', 'المجد للقرآن الكريم'], ['Sharjah Quran', 'الشارقة للقرآن الكريم'],
    ['Al Nas', 'Al Nass', 'الناس'], ['Al Rahma', 'الرحمة'], ['Al Nada', 'الندى'],
    ['Bin Othaimeen', 'Ibn Othaimeen', 'ابن عثيمين'], ['Zad TV', 'زاد'],
    ['Al Resala', 'Al Risala', 'الرسالة'], ['Al Basira', 'البصيرة'], ['Iqraa', 'اقرأ'],
    ['Sunnah TV', 'السنة'], ['Makkah TV', 'مكة'], ['Almajd General', 'المجد العامة'], ['Huda TV', 'هدى']
  ];
  const rank = new Map();
  priority.forEach((names, index) => names.forEach(name => rank.set(key(name), index)));
  const kids = new Set(['Baraem', 'براعم', 'Majid Kids', 'ماجد', 'طيور الجنة', 'Toyor Al Janah',
    'كراميش', 'Karameesh', 'Space Toon', 'سبيستون', 'Jeem TV', 'جيم', 'YAMAN KIDS', 'يمان كيدز', '5 KIDS'].map(key));
  const text = value => value == null ? '' : String(value).trim();
  const pick = (...values) => text(values.find(v => v != null && v !== ''));
  function normalize(ch) {
    const name = pick(ch.channelName, ch.name);
    const frequency = pick(ch.frequency, ch.freq, ch.transponderFrequency, ch.satelliteFrequency);
    const n = Number(frequency);
    return {
      id: pick(ch.channelId, ch.id), name,
      number: Number(pick(ch.channelNumber, ch.majorNumber, ch.number)),
      frequency: n >= 1e9 ? String(Math.round(n / 1e6)) : n >= 1e6 ? String(Math.round(n / 1000)) : frequency,
      sid: pick(ch.serviceId, ch.serviceID, ch.sid),
      skipped: [ch.skipped, ch.skip, ch.isSkipped].some(channelFlag),
      scrambled: scrambledChannel(ch),
      hd: channelFlag(ch.isHD) || channelFlag(ch.hd) || /\b(?:hd|uhd|4k)\b/i.test(name + ' ' + text(ch.resolution)),
      sd: channelFlag(ch.isSD) || ch.isHD === false || /\bsd\b/i.test(name + ' ' + text(ch.resolution))
    };
  }

  function junkReason(ch) {
    if (ch.scrambled) return 'scrambled';
    if (!ch.name) return 'blank';
    if (/\b(?:test\d*|ota|spare\d*|eutelsat|shopping)\b|تجريبية|تسوق/i.test(ch.name)) return 'test/shop';
    return '';
  }

  function classify(ch, hdNames) {
    const k = key(ch.name);
    // Leave lookalikes in their existing slots. They do not participate in the preset.
    if (/^(alfath|الفـ?تح|almagdtv|qurantv|aleman|hodhod|taha|sat7|koogi|هدهد|طه|كوجي)/.test(k)) {
      ch.excluded = true;
      return 'general';
    }
    ch.reason = junkReason(ch);
    if (!ch.reason && ch.sd && !ch.hd && hdNames.has(k)) ch.reason = 'SD duplicate';
    if (ch.reason) return 'junk';
    if (rank.has(k)) return 'islamic';
    if (kids.has(k)) return 'kids';
    if (/document|nat(?:ional)?\s*geo|discovery|وثائق|ناشيونال/i.test(ch.name)) return 'docs';
    if (/\b(?:news|al ?jazeera|al ?arabiya|bbc|cnn|al ?hadath)\b|اخبار|أخبار|الجزيرة|العربية|الحدث/i.test(ch.name)) return 'news';
    if (/educat|madras|school|learn|تعليم|مدرستنا|المعرفة/i.test(ch.name)) return 'educational';
    return 'general';
  }

  async function snapshot() {
    for (const uri of ['luna://com.webos.service.tv.channel/getChannelList',
      'luna://com.webos.service.apiadapter/tv/getChannelList']) {
      const reply = await lunaCall(uri, {}, 16 * 1024 * 1024).catch(() => null);
      const raw = reply && (reply.channelList || reply.channels);
      if (!Array.isArray(raw) || reply.returnValue === false) continue;
      if (reply.hasMore || Number(reply.totalCount) > raw.length) continue;
      const channels = raw.filter(ch => ch && !channelFlag(ch.radio) && !channelFlag(ch.isRadio) &&
        ch.isSatellite !== false && !/radio|cable|terrestrial|antenna|dvb[-_ ]?[ct]|analog|iptv|atsc|isdb[-_ ]?t/i.test(
          [ch.channelType, ch.channelTypeName, ch.signalType, ch.sourceType, ch.source, ch.inputSource].join(' ')))
        .map(normalize).sort((a, b) => a.number - b.number);
      const hdNames = new Set(channels.filter(ch => ch.hd && !junkReason(ch)).map(ch => key(ch.name)));
      const lists = Object.fromEntries(categories.map(k => [k, []]));
      for (const ch of channels) {
        ch.category = classify(ch, hdNames);
        lists[ch.category].push(ch);
      }
      const counts = { total: channels.length };
      for (const k of categories) counts[k] = lists[k].length;
      const revision = crypto.createHash('sha256').update(JSON.stringify(channels)).digest('hex');
      return { raw, channels, audit: { ok: true, revision, counts, lists } };
    }
    fail(503, 'Complete webOS channel list unavailable');
  }

  const sources = ['/mnt/lg/cmn_data/iepg/db/channel.sql', '/mnt/lg/cmn_data/iepg/db/channel.sql-wal',
    '/mnt/lg/cmn_data/simplified_chlist.json'];
  async function backups() {
    const items = [];
    const dirs = await fsp.readdir(backupRoot, { withFileTypes: true }).catch(err => {
      if (err.code === 'ENOENT') return [];
      throw err;
    });
    for (const dir of dirs) {
      if (!dir.isDirectory() || !/^\d{13}-[a-f0-9]{8}$/.test(dir.name)) continue;
      const meta = JSON.parse(await fsp.readFile(path.join(backupRoot, dir.name, 'meta.json'), 'utf8'));
      items.push({ backupId: dir.name, createdAt: meta.createdAt, count: meta.count });
    }
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }
  async function removeBackup(dir) {
    for (const name of ['meta.json', 'channels.json', ...sources.map(p => path.basename(p))]) {
      await fsp.unlink(path.join(dir, name)).catch(err => { if (err.code !== 'ENOENT') throw err; });
    }
    await fsp.rmdir(dir);
  }
  async function backup(snap) {
    if (!snap.channels.length) fail(409, 'No satellite channels to back up');
    const createdAt = Date.now();
    const backupId = createdAt + '-' + crypto.randomBytes(4).toString('hex');
    const meta = { ok: true, backupId, createdAt, count: snap.channels.length };
    const staging = path.join(backupRoot, '.' + backupId);
    await fsp.mkdir(backupRoot, { recursive: true, mode: 0o700 });
    await fsp.mkdir(staging, { mode: 0o700 });
    try {
      for (const src of sources) {
        try { await fsp.copyFile(src, path.join(staging, path.basename(src)), fs.constants.COPYFILE_EXCL); }
        catch (err) { if (err.code !== 'ENOENT') throw err; }
      }
      await fsp.writeFile(path.join(staging, 'channels.json'), JSON.stringify(snap.raw), { mode: 0o600 });
      await fsp.writeFile(path.join(staging, 'meta.json'), JSON.stringify(meta), { mode: 0o600 });
      await fsp.rename(staging, path.join(backupRoot, backupId));
    } catch (err) {
      await removeBackup(staging).catch(() => {});
      fail(503, 'Channel backup failed. No changes made.');
    }
    for (const old of (await backups()).slice(5)) await removeBackup(path.join(backupRoot, old.backupId));
    return meta;
  }

  // A peer has its own LG channel IDs. Match only unique tuner identities.
  function identity({ name, frequency, sid }) {
    return JSON.stringify([text(name).toLowerCase(), text(frequency), text(sid)]);
  }
  function orderByMap(channels, custom) {
    if (!Array.isArray(custom) || !custom.length || custom.length > 10000) fail(400, 'Invalid custom order');
    const byName = new Map(), byIdentity = new Map();
    for (const ch of channels) {
      for (const [map, id] of [[byIdentity, identity(ch)], [byName, ch.name.toLowerCase()]]) {
        map.set(id, map.has(id) ? null : ch);
      }
    }
    const selected = new Set();
    for (const item of custom) {
      const entry = typeof item === 'string' ? { name: item } : objectBody(item);
      if (typeof entry.name !== 'string' || entry.name.length > 256 ||
          [entry.frequency, entry.sid].some(v => v != null && typeof v !== 'string' && !Number.isSafeInteger(v))) {
        fail(400, 'Invalid channel identity');
      }
      const ch = text(entry.frequency) || text(entry.sid)
        ? byIdentity.get(identity(entry)) : byName.get(entry.name.trim().toLowerCase());
      if (ch) selected.add(ch);
    }
    if (!selected.size) fail(409, 'No unique matching channels');
    return [...selected, ...channels.filter(ch => !selected.has(ch))];
  }

  function plan(snap, body) {
    const { channels, audit } = snap;
    const { removeJunk = 'none', dryRun = true, customOrder } = body;
    if (body.preset !== preset || !['none', 'skip', 'delete'].includes(removeJunk) || typeof dryRun !== 'boolean') {
      fail(400, 'Invalid satellite preset options');
    }
    if (body.revision !== undefined && body.revision !== audit.revision) fail(409, 'Channels changed. Preview again.');
    const { islamic, docs, news, educational, general, kids, junk } = audit.lists;
    const islamicRank = ch => rank.get(key(ch.name));
    const kidsRank = ch => Number(key(ch.name) === '5kids');
    const slots = customOrder === undefined ? channels.filter(ch => !ch.excluded) : channels;
    const sorted = customOrder === undefined ? [
      ...islamic.slice().sort((a, b) => islamicRank(a) - islamicRank(b)),
      ...docs, ...news, ...educational, ...general.filter(ch => !ch.excluded),
      ...(removeJunk === 'none' ? junk : []),
      ...kids.slice().sort((a, b) => kidsRank(a) - kidsRank(b))
    ] : orderByMap(channels, customOrder);
    const ordered = removeJunk === 'none' ? sorted : [...sorted.filter(ch => ch.category !== 'junk'), ...junk];
    const rows = ordered.map((ch, i) => {
      const action = ch.category === 'junk' ? removeJunk : 'none';
      return { id: ch.id, name: ch.name, frequency: ch.frequency, sid: ch.sid, category: ch.category,
        from: ch.number, to: action === 'delete' ? null : slots[i].number,
        action: action === 'skip' && ch.skipped ? 'none' : action, reason: ch.reason };
    });
    const changes = rows.filter(row => row.from !== row.to || row.action !== 'none');
    return { ok: true, preset, revision: audit.revision, dryRun, removeJunk, counts: audit.counts,
      excluded: customOrder === undefined ? general.filter(ch => ch.excluded) : [],
      order: rows, changes, deleteCount: rows.filter(r => r.action === 'delete').length,
      skipCount: rows.filter(r => r.action === 'skip').length };
  }

  async function mutate(method, args) {
    const response = await lunaCall('luna://com.webos.service.iepg/' + method, args);
    if (response.returnValue === true) return;
    if (method === 'changeChannelNumber' && /unknown method|method not found|no such method/i.test(response.errorText || '')) {
      return mutate('moveChannel', { channelId: args.channelId, channelNumber: args.channelNumber });
    }
    fail(502, 'LG rejected ' + method);
  }

  async function verify(plan, afterDelete) {
    const fresh = await snapshot();
    const index = new Map(fresh.channels.map(ch => [ch.id, ch]));
    if (index.size !== plan.counts.total - (afterDelete ? plan.deleteCount : 0)) fail(409, 'Channel count changed');
    for (const prev of plan.excluded) {
      const ch = index.get(prev.id);
      if (!ch || ch.number !== prev.number || identity(ch) !== identity(prev)) fail(409, 'Excluded channel changed');
    }
    for (const row of plan.order) {
      const ch = index.get(row.id);
      if (afterDelete && row.action === 'delete' && !ch) continue;
      if (!ch || identity(ch) !== identity(row) || (row.to !== null && ch.number !== row.to) ||
          (row.action === 'skip' && !ch.skipped) || (row.action === 'delete' && ch.category !== 'junk')) {
        fail(409, 'Channel verification failed');
      }
    }
  }
  async function apply(snap, body) {
    const preview = plan(snap, body);
    if (preview.dryRun || !preview.changes.length) return preview;
    const rows = preview.order;
    const all = snap.channels;
    if (all.some(ch => !ch.id || !Number.isSafeInteger(ch.number) || ch.number <= 0) ||
        new Set(all.map(ch => ch.id)).size !== all.length || new Set(all.map(ch => ch.number)).size !== all.length) {
      fail(409, 'Missing or ambiguous channel IDs or numbers');
    }
    const saved = await backup(snap);
    if ((await snapshot()).audit.revision !== preview.revision) fail(409, 'Channels changed. Preview again.');
    // LG exposes individual operations, not a cross-method transaction. Verify the
    // reversible phase before any delete. Never retry an ambiguous write.
    let completed = 0;
    try {
      for (const row of preview.changes) {
        if (row.to !== null && row.to !== row.from) {
          await mutate('changeChannelNumber', { channelId: row.id, channelNumber: row.to });
          completed++;
        }
        if (row.action === 'skip') {
          await mutate('setChannelSkip', { channelId: [row.id] });
          completed++;
        }
      }
      await verify(preview, false);
      if (preview.deleteCount) {
        for (const row of rows) if (row.action === 'delete') {
          await mutate('deleteChannel', { channelId: row.id });
          completed++;
        }
        await verify(preview, true);
      }
      return Object.assign(preview, { backupId: saved.backupId, completed });
    } catch (_) {
      fail(502, 'Stopped after ' + completed + ' acknowledged operations. Check TV before retrying. Backup: ' + saved.backupId);
    } finally {
      CustomCtrl.fetchLiveTvChannels(true).catch(() => {});
    }
  }

  async function scanOneTransponder(configurationId, transponder) {
    return new Promise((resolve, reject) => {
      let settled = false, bid = null, sub = null, timer = null, saved = false;
      const opener = spawn(luna, ['-i', 'luna://com.webos.service.utp.broadcast/open',
        JSON.stringify({ options: { appId: 'com.webos.app.channelsetting', windowId: '', purpose: 'SCAN' } })]);
      const finish = async (result, err) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        try { if (sub) sub.kill(); } catch (_) {}
        if (bid) await lunaCall('luna://com.webos.service.utp.broadcast/close', { broadcastId: bid }).catch(() => {});
        try { opener.kill(); } catch (_) {}
        if (err) reject(err); else resolve(result);
      };
      const parseOpen = createJsonStreamParser(async msg => {
        if (bid || !msg || !msg.broadcastId) return;
        bid = msg.broadcastId;
        sub = spawn(luna, ['-i', 'luna://com.webos.service.utp.channel/scan/getDvbSatelliteTuningStatus',
          JSON.stringify({ broadcastId: bid, subscribe: true })]);
        const parseStatus = createJsonStreamParser(async ev => {
          const tf = ev && ev.tuneFullInfo;
          const st = tf && tf.tuneState;
          if (st === 'TUNE_LOCK' && !saved) {
            saved = true;
            const saveRes = await lunaCall('luna://com.webos.service.utp.channel/scan/saveDvbSatelliteManualTuning',
              { broadcastId: bid, configurationId, transponder }, 1024 * 1024).catch(() => ({ returnValue: false }));
            if (saveRes && saveRes.returnValue === false && saveRes.errorCode === 'CHANNEL_SCAN_ERROR_1002') {
              finish(null, Object.assign(new Error('TV channel storage is full'), { status: 409 }));
            }
          } else if (st === 'TUNE_COMPLETED') {
            let signal = null;
            try { signal = (await lunaCall('luna://com.webos.service.utp.broadcast/getSignalStatus', { broadcastId: bid })).signal || null; } catch (_) {}
            await delay(1000);
            finish({ locked: true, saved: true, signal, serviceTypeInfoList: tf.serviceTypeInfoList || [] });
          }
        });
        sub.stdout.on('data', parseStatus);
        try {
          const setRes = await lunaCall('luna://com.webos.service.utp.channel/scan/setDvbSatelliteManualTuning',
            { broadcastId: bid, configurationId, transponder });
          if (setRes && setRes.returnValue === false) {
            return finish(null, Object.assign(new Error('LG rejected manual tuning setup'), { status: 502 }));
          }
        } catch (err) {
          return finish(null, err);
        }
        timer = setTimeout(async () => {
          let signal = null;
          try { signal = (await lunaCall('luna://com.webos.service.utp.broadcast/getSignalStatus', { broadcastId: bid })).signal || null; } catch (_) {}
          finish({ locked: !!(signal && signal.locked), saved, signal, timedOut: true });
        }, 14000);
      });
      opener.stdout.on('data', parseOpen);
      opener.on('error', err => finish(null, err));
      setTimeout(() => { if (!bid) finish(null, Object.assign(new Error('Could not open satellite scan pipeline'), { status: 503 })); }, 8000);
    });
  }

  async function scanTransponder(snap, body) {
    const frequency = Number(body.frequency);
    const polRaw = String(body.polarisation || 'H').trim().toUpperCase();
    const polarisation = polRaw === 'V' || polRaw === 'VERTICAL_POLARISATION' ? 'VERTICAL_POLARISATION'
      : (polRaw === 'H' || polRaw === 'HORIZONTAL_POLARISATION' ? 'HORIZONTAL_POLARISATION' : '');
    const symbolRate = body.symbolRate == null ? 27500 : Number(body.symbolRate);
    const sysRaw = String(body.transmissionSystem || 'AUTO').trim().toUpperCase();
    const configurationId = body.configurationId == null ? 0 : Number(body.configurationId);
    if (!Number.isInteger(frequency) || frequency < 10700 || frequency > 12750) fail(400, 'Invalid frequency (10700-12750 MHz)');
    if (!polarisation) fail(400, 'Invalid polarisation (H or V)');
    if (!Number.isInteger(symbolRate) || symbolRate < 1000 || symbolRate > 45000) fail(400, 'Invalid symbol rate');
    if (!['AUTO', 'DVBS', 'DVBS2', 'TRANSMISSIONSYSTEM_DVBS', 'TRANSMISSIONSYSTEM_DVBS2'].includes(sysRaw)) fail(400, 'Invalid transmission system');
    if (!Number.isInteger(configurationId) || configurationId < 0 || configurationId > 16) fail(400, 'Invalid configurationId');

    const cfgReply = await lunaCall('luna://com.webos.service.utp.channel/scan/getDvbSatelliteConfigurationList', {});
    const cfg = Array.isArray(cfgReply.configurationList)
      ? (cfgReply.configurationList.find(c => c.configurationId === configurationId) || cfgReply.configurationList[0])
      : null;
    if (!cfg || !cfg.scanOption || !cfg.satelliteInfo || !cfg.scanInfo) fail(503, 'Satellite configuration unavailable');

    const saved = await backup(snap);
    const beforeIds = new Set(snap.channels.map(ch => ch.id));
    const tpReply = await lunaCall('luna://com.webos.service.utp.channel/scan/getDvbSatelliteTransponderList', {
      satelliteId: cfg.satelliteInfo.satelliteId,
      lnbFrequency: cfg.scanInfo.lnbFrequency
    }, 4 * 1024 * 1024).catch(() => ({ transponderInfoList: [] }));
    const existingTp = (tpReply.transponderInfoList || []).find(t => t.frequency === frequency && t.polarisation === polarisation);
    const primarySys = sysRaw === 'DVBS' || sysRaw === 'TRANSMISSIONSYSTEM_DVBS' ? 'TRANSMISSIONSYSTEM_DVBS'
      : (sysRaw === 'DVBS2' || sysRaw === 'TRANSMISSIONSYSTEM_DVBS2' ? 'TRANSMISSIONSYSTEM_DVBS2'
        : (existingTp && existingTp.transmissionSystem) || 'TRANSMISSIONSYSTEM_DVBS2');
    const makeTp = sys => Object.assign({
      transponderId: existingTp ? existingTp.transponderId : 24575,
      frequency, polarisation, symbolRate, transmissionSystem: sys,
      homeTp: false, tkgsPid: 0, isScanned: false
    }, existingTp ? { transponderId: existingTp.transponderId, frequency, polarisation, symbolRate, transmissionSystem: sys } : {});

    const origOpt = Object.assign({}, cfg.scanOption);
    const safeOpt = Object.assign({}, origOpt, { networkSearch: false, blindSearch: false });
    await lunaCall('luna://com.webos.service.utp.channel/scan/setDvbSatelliteScanOption',
      { configurationId: cfg.configurationId, scanOption: safeOpt });
    let usedSys = primarySys;
    let res;
    try {
      res = await scanOneTransponder(cfg.configurationId, makeTp(primarySys));
      if (!res.locked && !res.saved && sysRaw === 'AUTO') {
        usedSys = primarySys === 'TRANSMISSIONSYSTEM_DVBS2' ? 'TRANSMISSIONSYSTEM_DVBS' : 'TRANSMISSIONSYSTEM_DVBS2';
        res = await scanOneTransponder(cfg.configurationId, makeTp(usedSys));
      }
    } finally {
      await lunaCall('luna://com.webos.service.utp.channel/scan/setDvbSatelliteScanOption',
        { configurationId: cfg.configurationId, scanOption: origOpt }).catch(() => {});
      CustomCtrl.fetchLiveTvChannels(true).catch(() => {});
    }
    const fresh = await snapshot();
    const added = fresh.channels.filter(ch => !beforeIds.has(ch.id))
      .map(({ id, name, number, frequency: freq, scrambled, hd }) => ({ id, name, number, frequency: freq, scrambled, hd }));
    return {
      ok: true, backupId: saved.backupId,
      frequency, polarisation: polarisation === 'HORIZONTAL_POLARISATION' ? 'H' : 'V',
      symbolRate, transmissionSystem: usedSys === 'TRANSMISSIONSYSTEM_DVBS2' ? 'DVBS2' : 'DVBS',
      locked: !!res.locked, signal: res.signal || null,
      addedCount: added.length, added
    };
  }

  let busy = false;
  async function handle(req, action) {
    if (req.method === 'GET' && action === 'backups') return { ok: true, backups: await backups() };
    if (busy) fail(409, 'Channel operation in progress');
    if (req.method === 'GET' && action === 'audit') return (await snapshot()).audit;
    if (req.method !== 'POST' || !['backup', 'restore', 'apply-preset', 'sync-peer', 'scan-transponder'].includes(action)) fail(404, 'Unknown channel operation');
    const body = objectBody(await readBody(req, 2 * 1024 * 1024));
    if (busy) fail(409, 'Channel operation in progress');
    busy = true;
    try {
      const snap = await snapshot();
      if (action === 'backup') return await backup(snap);
      if (action === 'restore') {
        if (!(await backups()).some(b => b.backupId === body.backupId)) fail(404, 'Unknown backup');
        const raw = JSON.parse(await fsp.readFile(path.join(backupRoot, body.backupId, 'channels.json'), 'utf8'));
        const target = new Map(raw.map(normalize).map(ch => [ch.id, ch]));
        const rows = snap.channels.map(ch => {
          const old = target.get(ch.id);
          if (!ch.id || !old || identity(ch) !== identity(old) || !Number.isSafeInteger(old.number) || old.number < 1)
            fail(409, 'Channel lineup changed. Rescan missing channels first.');
          return old;
        });
        const meta = (await backups()).find(b => b.backupId === body.backupId);
        if (!meta || rows.length !== meta.count || new Set(rows.map(ch => ch.number)).size !== rows.length)
          fail(409, 'Channel lineup changed. Rescan missing channels first.');
        const saved = await backup(snap);
        if ((await snapshot()).audit.revision !== snap.audit.revision) fail(409, 'Channel list changed');
        for (let i = 0; i < rows.length; i++) {
          const old = rows[i], ch = snap.channels[i];
          if (ch.number !== old.number) await mutate('changeChannelNumber', { channelId: old.id, channelNumber: old.number });
          if (ch.skipped !== old.skipped) await mutate(old.skipped ? 'setChannelSkip' : 'unsetChannelSkip', { channelId: [old.id] });
        }
        const fresh = await snapshot();
        if (fresh.channels.length !== rows.length || fresh.channels.some(ch => !target.has(ch.id) ||
            target.get(ch.id).number !== ch.number || target.get(ch.id).skipped !== ch.skipped))
          fail(502, 'Restore incomplete. Check the TV channel list.');
        return { ok: true, restored: rows.length, backupId: saved.backupId };
      }
      if (action === 'scan-transponder') return await scanTransponder(snap, body);
      if (action === 'sync-peer') {
        // Studio relays the map to the paired destination using its own PIN.
        // This avoids giving the source TV another TV's credentials or a proxy API.
        if (body.customOrder === undefined) {
          return { ok: true, preset, customOrder: snap.channels.map(({ name, frequency, sid }) => ({ name, frequency, sid })) };
        }
        return await apply(snap, Object.assign({}, body, { preset, removeJunk: 'none' }));
      }
      return await apply(snap, body);
    } finally { busy = false; }
  }
  return { handle };
})();

// Shareable LG Nilesat Islamic & Family Channel Preset Pack (safe, non-destructive TV guide ordering + backups).
const ChannelPresetCtrl = (() => {
  const PRESET_PATHS = [
    path.join(__dirname, '../app/assets/presets/nilesat-family.json'),
    path.join(__dirname, 'presets/nilesat-family.json'),
    '/var/lib/islamic-tv/presets/nilesat-family.json'
  ];
  const BACKUP_PREFIX = 'channel-preset-backup-';
  const BACKUP_FILE_RE = /^channel-preset-backup-(\d{13}-[a-f0-9]{6,8})\.json$/;
  const BACKUP_ID_RE = /^\d{13}-[a-f0-9]{6,8}$/;
  const MAX_BACKUPS = 10;
  let cachedPreset = null;
  let cachedPresetMeta = { file: '', mtimeMs: 0 };

  function normStr(s) {
    return String(s || '').toLowerCase()
      .replace(/[ً-ْـ]/g, '')
      .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      .replace(/[^A-Za-z0-9\u00C0-\u024F\u0400-\u04FF\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\u4E00-\u9FFF\uFB50-\uFDFF\uFE70-\uFEFF]+/g, ' ').trim();
  }
  function stripQuality(s) {
    return normStr(s).replace(/\b(?:full\s*hd|uhd|fhd|hd|sd|4k)\b/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function isHdName(ch) {
    if (!ch) return false;
    if (channelFlag(ch.hd) || channelFlag(ch.isHD)) return true;
    return /\b(?:hd|fhd|uhd|4k)\b/i.test(String(ch.name || '') + ' ' + String(ch.resolution || ''));
  }
  function isSdName(ch) {
    if (!ch) return false;
    if (channelFlag(ch.sd) || channelFlag(ch.isSD) || ch.isHD === false) return true;
    return /\bsd\b/i.test(String(ch.name || '') + ' ' + String(ch.resolution || ''));
  }

  function validatePreset(raw) {
    objectBody(raw);
    const id = typeof raw.id === 'string' && /^[a-z0-9-]{2,50}$/i.test(raw.id.trim()) ? raw.id.trim() : 'custom-preset';
    const nameAr = typeof raw.nameAr === 'string' ? raw.nameAr.trim().slice(0, 100) : 'قالب قنوات مخصص';
    const nameEn = typeof raw.nameEn === 'string' ? raw.nameEn.trim().slice(0, 100) : 'Custom Channel Preset';
    const descriptionAr = typeof raw.descriptionAr === 'string' ? raw.descriptionAr.trim().slice(0, 320) : '';
    const descriptionEn = typeof raw.descriptionEn === 'string' ? raw.descriptionEn.trim().slice(0, 320) : '';
    const satellite = typeof raw.satellite === 'string' ? raw.satellite.trim().slice(0, 60) : 'Nilesat 7.0°W';
    if (!Array.isArray(raw.channels) || !raw.channels.length || raw.channels.length > 300) {
      fail(400, 'Preset must contain between 1 and 300 channels');
    }
    const groups = [];
    const groupMap = new Map();
    if (Array.isArray(raw.groups)) {
      for (const g of raw.groups) {
        if (!g || typeof g !== 'object') continue;
        const gid = typeof g.id === 'string' ? g.id.trim().slice(0, 40) : '';
        if (!gid || !/^[a-z0-9-]+$/i.test(gid) || groupMap.has(gid)) continue;
        const item = {
          id: gid,
          order: Number(g.order) || (groups.length + 1),
          nameAr: typeof g.nameAr === 'string' ? g.nameAr.trim().slice(0, 80) : gid,
          nameEn: typeof g.nameEn === 'string' ? g.nameEn.trim().slice(0, 80) : gid,
          art: /^assets\/img\/cards\/[\w.-]+\.webp$/.test(String(g.art || '')) ? g.art : 'assets/img/cards/art-makkah.webp'
        };
        groups.push(item);
        groupMap.set(gid, item);
      }
    }
    const channels = [];
    const seenIds = new Set();
    for (let i = 0; i < raw.channels.length; i++) {
      const c = raw.channels[i];
      if (!c || typeof c !== 'object') continue;
      const cid = typeof c.id === 'string' && /^[a-z0-9-]{2,60}$/i.test(c.id.trim()) ? c.id.trim() : ('preset-ch-' + i);
      if (seenIds.has(cid)) continue;
      const nameArC = typeof c.nameAr === 'string' ? c.nameAr.trim().slice(0, 90) : '';
      const nameEnC = typeof c.nameEn === 'string' ? c.nameEn.trim().slice(0, 90) : '';
      const aliases = Array.isArray(c.aliases)
        ? c.aliases.map(a => String(a || '').trim().slice(0, 80)).filter(Boolean).slice(0, 14)
        : [];
      if ((!nameArC && !nameEnC) || !aliases.length) continue;
      if (BLOCKED_AUDIO_RE.test([cid, nameArC, nameEnC, ...aliases].join(' '))) continue;
      seenIds.add(cid);
      const grp = typeof c.group === 'string' && /^[a-z0-9-]+$/i.test(c.group.trim()) ? c.group.trim() : 'quran-sunnah';
      const gInfo = groupMap.get(grp);
      const art = /^assets\/img\/cards\/[\w.-]+\.webp$/.test(String(c.art || ''))
        ? c.art : ((gInfo && gInfo.art) || 'assets/img/cards/art-makkah.webp');
      const builtinId = typeof c.builtinId === 'string' && /^[a-z0-9-]{2,40}$/i.test(c.builtinId.trim()) ? c.builtinId.trim() : '';
      channels.push({
        id: cid,
        builtinId,
        group: grp,
        nameAr: nameArC || nameEnC,
        nameEn: nameEnC || nameArC,
        aliases,
        preferHD: c.preferHD !== false,
        art
      });
    }
    if (!channels.length) fail(400, 'Preset has no valid channels');

    const skipRules = {};
    if (raw.skipRules && typeof raw.skipRules === 'object') {
      for (const rk of ['encrypted', 'test', 'music']) {
        const rule = raw.skipRules[rk];
        if (!rule || typeof rule !== 'object') continue;
        const patterns = Array.isArray(rule.patterns)
          ? rule.patterns.map(p => String(p || '').trim().slice(0, 120)).filter(Boolean).slice(0, 25)
          : [];
        skipRules[rk] = {
          labelAr: typeof rule.labelAr === 'string' ? rule.labelAr.trim().slice(0, 90) : rk,
          labelEn: typeof rule.labelEn === 'string' ? rule.labelEn.trim().slice(0, 90) : rk,
          defaultEnabled: false,
          patterns
        };
      }
    }
    return {
      schemaVersion: 1,
      id,
      version: typeof raw.version === 'string' ? raw.version.trim().slice(0, 20) : '1.0.0',
      satellite,
      nameAr,
      nameEn,
      descriptionAr,
      descriptionEn,
      groups,
      channels,
      skipRules
    };
  }

  function loadBundledPreset() {
    for (const file of PRESET_PATHS) {
      try {
        const st = fs.statSync(file);
        if (!st.isFile()) continue;
        if (cachedPreset && cachedPresetMeta.file === file && cachedPresetMeta.mtimeMs === st.mtimeMs) {
          return cachedPreset;
        }
        const parsed = validatePreset(JSON.parse(fs.readFileSync(file, 'utf8')));
        cachedPreset = parsed;
        cachedPresetMeta = { file, mtimeMs: st.mtimeMs };
        return parsed;
      } catch (err) {
        if (err && err.code !== 'ENOENT' && err.code !== 'ENOTDIR') {
          console.warn('[presets] failed reading ' + file + ':', err.message);
        }
      }
    }
    // OTA 6.2.0 copies companion.js but discards app/assets/presets after upload.
    // Keep this compatibility snapshot until that updater is out of circulation.
    if (!cachedPreset) cachedPreset = validatePreset(legacyFamilyPreset());
    return cachedPreset;
  }

  function legacyFamilyPreset() {
    return {
      schemaVersion: 1,
      id: "nilesat-family",
      version: "1.0.0",
      satellite: "Nilesat 7.0°W",
      nameAr: "قالب نايل سات الإسلامي والعائلي",
      nameEn: "Nilesat Islamic & Family Channel Preset",
      descriptionAr: "ترتيب جاهز ومُنقّى لقنوات نايل سات 7° غرب: القرآن والسنة أولاً، ثم القنوات الإسلامية والدعوية، ثم أطفال وتربوية آمنة، ثم الأخبار والوثائقية والرياضة — مع قواعد إخفاء اختيارية تماماً.",
      descriptionEn: "Curated community channel preset for Nilesat 7°W: Quran & Sunnah first, followed by Islamic & Dawah, safe kids & educational, news & documentaries, and sports/general — with strictly opt-in hide rules.",
      groups: [
        {"id":"quran-sunnah","order":1,"nameAr":"القرآن والسنة","nameEn":"Quran & Sunnah","art":"assets/img/cards/art-makkah.webp"},
        {"id":"islamic-dawah","order":2,"nameAr":"إسلامية ودعوية","nameEn":"Islamic & Dawah","art":"assets/img/cards/art-rahma.webp"},
        {"id":"kids-family","order":3,"nameAr":"أطفال وتربوية آمنة","nameEn":"Safe Kids & Educational","art":"assets/img/cards/art-sharjah.webp"},
        {"id":"news-docs","order":4,"nameAr":"أخبار ووثائقية","nameEn":"News & Documentaries","art":"assets/img/cards/art-library.webp"},
        {"id":"sports-general","order":5,"nameAr":"رياضة وعامة","nameEn":"Sports & General","art":"assets/img/cards/art-cairo.webp"}
      ],
      channels: [
        {"id":"misr-quran","builtinId":"misr","group":"quran-sunnah","nameAr":"مصر قرآن كريم","nameEn":"Misr Quran Kareem","aliases":["Misr Quran Kareem","Misr Quran","Masr Quran","مصر قرآن كريم","مصر للقرآن الكريم","مصر قران كريم"],"preferHD":true,"art":"assets/img/cards/art-cairo.webp"},
        {"id":"ksa-quran","builtinId":"makkah","group":"quran-sunnah","nameAr":"قناة القرآن الكريم السعودية HD","nameEn":"KSA Quran HD","aliases":["SAUDI CH For Quran","SAUDI Quran","Saudi Quran Kareem","KSA Quran HD","KSA Quran","Makkah Quran","القرآن الكريم السعودية","السعودية قرآن كريم","قناة القرآن الكريم السعودية"],"preferHD":true,"art":"assets/img/cards/art-makkah.webp"},
        {"id":"ksa-sunnah","builtinId":"madinah","group":"quran-sunnah","nameAr":"قناة السنة النبوية HD","nameEn":"KSA Sunnah HD","aliases":["SAUDI CH For Sunnah","SAUDI Sunnah","Saudi Sunna","KSA Sunnah HD","KSA Sunnah","Madinah Sunnah","السنة النبوية","السعودية السنة النبوية","قناة السنة النبوية"],"preferHD":true,"art":"assets/img/cards/art-madinah.webp"},
        {"id":"almajd-quran","builtinId":"majd","group":"quran-sunnah","nameAr":"المجد للقرآن الكريم","nameEn":"Al-Majd Quran","aliases":["Al-Majd3","Al-Majd 3","Al Magd 3","Almajd Quran","Al-Majd Quran","المجد للقرآن الكريم","المجد قرآن كريم","المجد للقران"],"preferHD":true,"art":"assets/img/cards/art-majd.webp"},
        {"id":"sharjah-quran","builtinId":"sharjah","group":"quran-sunnah","nameAr":"الشارقة للقرآن الكريم","nameEn":"Sharjah Quran","aliases":["Sharjah Quran","Al Sharjah Quran","الشارقة للقرآن","الشارقة للقرآن الكريم","قناة الشارقة للقرآن"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"algeria-quran","group":"quran-sunnah","nameAr":"القرآن الكريم الجزائرية","nameEn":"Algeria Quran TV (TV5 Coran)","aliases":["TV5 Coran","TV 5 Coran","Coran TV","ENTV Coran","Algerie Coran","القرآن الكريم الجزائرية","القناة الخامسة الجزائرية"],"preferHD":true,"art":"assets/img/cards/art-makkah.webp"},
        {"id":"almajd-hadith","group":"quran-sunnah","nameAr":"المجد للحديث النبوي","nameEn":"Al-Majd Hadith","aliases":["Al-Majd Hadith","Almajd Hadith","Al-Majd 2","المجد للحديث","المجد للحديث النبوي"],"preferHD":true,"art":"assets/img/cards/art-madinah.webp"},
        {"id":"makkah-tv","group":"quran-sunnah","nameAr":"قناة مكة الفضائية","nameEn":"Makkah TV","aliases":["Makkah TV","Makkah Satellite","قناة مكة","مكة الفضائية"],"preferHD":true,"art":"assets/img/cards/art-makkah.webp"},
        {"id":"almajd-ilmiyah","group":"islamic-dawah","nameAr":"المجد العلمية","nameEn":"Al-Majd Scientific","aliases":["Al-Majd Elmia","Almajd Elmia","Al-Majd Ilmiyah","Al-Majd Scientific","المجد العلمية"],"preferHD":true,"art":"assets/img/cards/art-majd.webp"},
        {"id":"almajd-general","group":"islamic-dawah","nameAr":"المجد العامة","nameEn":"Al-Majd General","aliases":["Almajd General","Al-Majd General","Al-Majd 1","Almajd TV","المجد العامة"],"preferHD":true,"art":"assets/img/cards/art-majd.webp"},
        {"id":"al-rahma","builtinId":"rahma","group":"islamic-dawah","nameAr":"قناة الرحمة","nameEn":"Al-Rahma TV","aliases":["Al Rahma","Al-Rahma","AL RAHMA","Rahma TV","الرحمة","قناة الرحمة"],"preferHD":true,"art":"assets/img/cards/art-rahma.webp"},
        {"id":"al-nas","group":"islamic-dawah","nameAr":"قناة الناس","nameEn":"Al-Nas TV","aliases":["Al Nas","Al-Nas","Al Nass","AL NAS","الناس","قناة الناس"],"preferHD":true,"art":"assets/img/cards/art-cairo.webp"},
        {"id":"al-nada","builtinId":"nada","group":"islamic-dawah","nameAr":"قناة الندى","nameEn":"Al-Nada TV","aliases":["Al Nada","Al-Nada","AL NADA","Nada TV","الندى","قناة الندى"],"preferHD":true,"art":"assets/img/cards/art-nada.webp"},
        {"id":"zad-tv","group":"islamic-dawah","nameAr":"قناة زاد العلمية","nameEn":"Zad TV","aliases":["Zad TV","ZAD","قناة زاد","زاد العلمية"],"preferHD":true,"art":"assets/img/cards/art-library.webp"},
        {"id":"ibn-othaimeen","group":"islamic-dawah","nameAr":"قناة ابن عثيمين","nameEn":"Ibn Othaimeen TV","aliases":["Bin Othaimeen","Ibn Othaimeen","Ibn Uthaymeen","ابن عثيمين","قناة ابن عثيمين"],"preferHD":true,"art":"assets/img/cards/art-library.webp"},
        {"id":"huda-tv","group":"islamic-dawah","nameAr":"قناة هدى (Huda TV)","nameEn":"Huda TV","aliases":["Huda TV","HUDA","Al Huda","هدى","قناة هدى"],"preferHD":true,"art":"assets/img/cards/art-resala.webp"},
        {"id":"al-resala","builtinId":"resala","group":"islamic-dawah","nameAr":"قناة الرسالة","nameEn":"Al-Resala TV","aliases":["Al Resala","Al Risala","Resala TV","AL RESALA","الرسالة","قناة الرسالة"],"preferHD":true,"art":"assets/img/cards/art-resala.webp"},
        {"id":"iqraa-tv","group":"islamic-dawah","nameAr":"قناة إقرأ","nameEn":"Iqraa TV","aliases":["Iqraa","Iqraa TV","IQRAA","Iqra","إقرأ","اقرأ","قناة إقرأ"],"preferHD":true,"art":"assets/img/cards/art-resala.webp"},
        {"id":"taiba-tv","group":"islamic-dawah","nameAr":"قناة طيبة","nameEn":"Taiba TV","aliases":["Taiba TV","Tayba TV","Tiba TV","طيبة","قناة طيبة"],"preferHD":true,"art":"assets/img/cards/art-madinah.webp"},
        {"id":"al-basira","group":"islamic-dawah","nameAr":"قناة البصيرة","nameEn":"Al-Basira TV","aliases":["Al Basira","Al-Basira","Basira TV","البصيرة","قناة البصيرة"],"preferHD":true,"art":"assets/img/cards/art-nada.webp"},
        {"id":"almajd-kids","group":"kids-family","nameAr":"المجد للأطفال","nameEn":"Al-Majd Kids","aliases":["Al-Majd Kids","Almajd Kids","Majd Kids","المجد للأطفال","المجد للاطفال"],"preferHD":true,"art":"assets/img/cards/art-majd.webp"},
        {"id":"basma-kids","group":"kids-family","nameAr":"قناة بسمة للأطفال","nameEn":"Basma Kids","aliases":["Basma","Basma Kids","Basma TV","بسمة","بسمة للأطفال"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"spacetoon","group":"kids-family","nameAr":"سبيستون","nameEn":"Spacetoon","aliases":["Spacetoon","Space Toon","SPACETOON","سبيستون","سبيس تون"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"karameesh","group":"kids-family","nameAr":"كراميش","nameEn":"Karameesh","aliases":["Karameesh","Karamesh","كراميش","قناة كراميش"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"semsem-kids","group":"kids-family","nameAr":"قناة سمسم","nameEn":"Semsem Kids","aliases":["Semsem","Semsem TV","Simsim","سمسم","قناة سمسم"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"batoot-kids","group":"kids-family","nameAr":"بطوط كيدز","nameEn":"Batoot Kids","aliases":["Batoot","Batoot Kids","Batot","بطوط","بطوط كيدز"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"yaman-kids","group":"kids-family","nameAr":"يمان كيدز","nameEn":"Yaman Kids","aliases":["YAMAN KIDS","Yaman Kids","يمان كيدز"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"baraem-kids","group":"kids-family","nameAr":"براعم","nameEn":"Baraem","aliases":["Baraem","Baraem TV","براعم"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"majid-kids","group":"kids-family","nameAr":"ماجد للأطفال","nameEn":"Majid Kids","aliases":["Majid Kids","Majid TV","ماجد","ماجد للأطفال"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"toyor-aljanah","group":"kids-family","nameAr":"طيور الجنة","nameEn":"Toyor Al Janah","aliases":["Toyor Al Janah","Toyor Aljanah","Toyor Baby","طيور الجنة"],"preferHD":true,"art":"assets/img/cards/art-sharjah.webp"},
        {"id":"aljazeera","group":"news-docs","nameAr":"الجزيرة","nameEn":"Al Jazeera","aliases":["Al Jazeera","Aljazeera","Al Jazeera HD","AlJazeera Channel","الجزيرة","قناة الجزيرة"],"preferHD":true,"art":"assets/img/cards/art-library.webp"},
        {"id":"aljazeera-doc","group":"news-docs","nameAr":"الجزيرة الوثائقية","nameEn":"Al Jazeera Documentary","aliases":["Al Jazeera Documentary","Aljazeera Documentary","Al Jazeera Doc","Aljazeera Doc","AJ Documentary","الجزيرة الوثائقية"],"preferHD":true,"art":"assets/img/cards/art-library.webp"},
        {"id":"asharq-news","group":"news-docs","nameAr":"الشرق للأخبار","nameEn":"Asharq News","aliases":["Asharq News","Asharq","Al Sharq News","الشرق","الشرق للأخبار"],"preferHD":true,"art":"assets/img/cards/art-library.webp"},
        {"id":"al-wathaeqya","group":"news-docs","nameAr":"الوثائقية المصرية","nameEn":"Al Wathaeqya","aliases":["Al Wathaeqya","Wathaeqya","Alwathaeqya","الوثائقية","الوثائقية المصرية"],"preferHD":true,"art":"assets/img/cards/art-cairo.webp"},
        {"id":"trt-world","group":"news-docs","nameAr":"TRT World","nameEn":"TRT World","aliases":["TRT World","TRT World HD","تي آر تي وورلد"],"preferHD":true,"art":"assets/img/cards/art-library.webp"},
        {"id":"natgeo-ad","group":"news-docs","nameAr":"ناشيونال جيوغرافيك أبو ظبي","nameEn":"National Geographic Abu Dhabi","aliases":["National Geographic Abu Dhabi","Nat Geo Abu Dhabi","NatGeo AD","Nat Geo AD","ناشيونال جيوغرافيك","ناشيونال جيوغرافيك أبو ظبي"],"preferHD":true,"art":"assets/img/cards/art-library.webp"},
        {"id":"ontime-sports","group":"sports-general","nameAr":"أون تايم سبورتس","nameEn":"ON Time Sports","aliases":["ON Time Sports","ONTime Sports","ON Time Sports 1","OnTime Sports HD","أون تايم سبورتس","اون تايم سبورت"],"preferHD":true,"art":"assets/img/cards/art-cairo.webp"},
        {"id":"bein-news","group":"sports-general","nameAr":"بي إن الإخبارية","nameEn":"beIN SPORTS NEWS","aliases":["beIN SPORTS NEWS","beIN Sports News HD","beIN News","بي إن الإخبارية","بي ان الاخبارية"],"preferHD":true,"art":"assets/img/cards/art-cairo.webp"},
        {"id":"ad-sports","group":"sports-general","nameAr":"أبو ظبي الرياضية","nameEn":"AD Sports","aliases":["AD Sports","AD Sports 1","Abu Dhabi Sports","أبو ظبي الرياضية","ابوظبي الرياضية"],"preferHD":true,"art":"assets/img/cards/art-cairo.webp"},
        {"id":"madrasetna","group":"sports-general","nameAr":"مدرستنا التعليمية","nameEn":"Madrasetna Educational","aliases":["Madrasetna","Madrasetna 1","Madrasatuna","مدرستنا","قناة مدرستنا"],"preferHD":true,"art":"assets/img/cards/art-cairo.webp"}
      ],
      skipRules: {"encrypted":{"labelAr":"القنوات المشفّرة","labelEn":"Encrypted / Scrambled channels","defaultEnabled":false,"patterns":["^\\$","\\bosn\\b","\\bart\\s+(?:aflam|hekayat|cinema)\\b","\\bbein\\s+sports\\s+[1-9]\\b","\\bbein\\s+movies\\b","\\bscramble","\\bencrypted\\b"]},"test":{"labelAr":"القنوات التجريبية والتسوّق والفارغة","labelEn":"Test cards, OTA, blank & shopping channels","defaultEnabled":false,"patterns":["\\btest\\d*\\b","\\bota\\b","\\bspare\\d*\\b","\\beutelsat\\b","\\bshopping\\b","\\bshop\\s*tv\\b","تجريبي","تسوق","تسوّق","^service\\s*\\d+$"]},"music":{"labelAr":"قنوات الموسيقى والأغاني (غير العائلية)","labelEn":"Music & non-family clip channels","defaultEnabled":false,"patterns":["\\bmusic\\b","\\bmelody\\b","\\bmazzika\\b","\\baghani\\b","\\brotana\\s*(?:clip|music|tarab)\\b","\\bfm\\s*tv\\b","\\bmtv\\b","\\bhits\\b","أغاني","اغاني","مزيكا","ميلودي","طرب","شعبيات","موسيقى"]}}
    };
  }

  function resolvePreset(body) {
    if (body && body.customPreset && typeof body.customPreset === 'object') {
      return validatePreset(body.customPreset);
    }
    const bundled = loadBundledPreset();
    if (body && body.presetId && body.presetId !== bundled.id) {
      fail(404, 'Unknown preset: ' + String(body.presetId).slice(0, 40));
    }
    return bundled;
  }

  function compileRuleRegexes(patterns) {
    const out = [];
    for (const pat of (patterns || [])) {
      try { out.push(new RegExp(pat, 'i')); } catch (_) {}
    }
    return out;
  }

  function matchPreset(preset, scannedList, options) {
    const opts = options && typeof options === 'object' ? options : {};
    const preferHDGlobal = opts.preferHD !== false;
    const hideEncrypted = opts.hideEncrypted === true;
    const hideTest = opts.hideTest === true;
    const hideMusic = opts.hideMusic === true;

    const scanned = Array.isArray(scannedList) ? scannedList.map((ch, idx) => ({
      idx,
      number: ch && ch.number != null ? String(ch.number).trim() : '',
      name: ch && typeof ch.name === 'string' ? ch.name.trim() : '',
      id: ch && typeof ch.id === 'string' ? ch.id.trim() : '',
      scrambled: !!ch && scrambledChannel(ch),
      hd: isHdName(ch),
      sd: isSdName(ch),
      norm: normStr(ch && ch.name),
      base: stripQuality(ch && ch.name)
    })).filter(c => c.name || c.number) : [];

    const usedIdx = new Set();
    const matched = [];
    const unmatched = [];
    const groupCounts = {};
    const groupMeta = new Map((preset.groups || []).map(g => [g.id, g]));

    // Reserve every exact candidate, including duplicate SD/HD services.
    // A later fuzzy match must never take another channel's unselected variant.
    const aliases = new Map(preset.channels.map(entry => [entry,
      entry.aliases.map(a => ({ full: normStr(a), base: stripQuality(a) })).filter(a => a.full)]));
    const exact = new Set(), choices = new Map();
    function choose(entry, fuzzy) {
      const aliasNorms = aliases.get(entry);
      const wantHD = preferHDGlobal && entry.preferHD !== false;
      let best = null;
      let bestScore = -1;

      for (const ch of scanned) {
        if (usedIdx.has(ch.idx) || !ch.norm || (fuzzy && exact.has(ch.idx)) ||
            (hideEncrypted && ch.scrambled)) continue;
        let score = -1;
        for (const al of aliasNorms) {
          if (ch.norm === al.full) {
            score = Math.max(score, 100);
          } else if (al.base && ch.base === al.base) {
            score = Math.max(score, 90);
          } else if (!fuzzy) {
            continue;
          } else if (al.base && al.base.length >= 4 && ch.base.indexOf(al.base) >= 0) {
            const boundary = (' ' + ch.base + ' ').indexOf(' ' + al.base + ' ') >= 0;
            score = Math.max(score, boundary ? 72 : 55);
          } else if (al.full.length >= 4 && ch.norm.indexOf(al.full) >= 0) {
            score = Math.max(score, 50);
          }
        }
        if (score < 0) continue;
        if (!fuzzy) exact.add(ch.idx);
        if (ch.scrambled) score -= 40;
        if (wantHD) {
          if (ch.hd) score += 18;
          else if (ch.sd) score -= 8;
        }
        if (score > bestScore) {
          bestScore = score;
          best = ch;
        }
      }

      if (best) {
        usedIdx.add(best.idx);
        choices.set(entry, { best, bestScore });
      }
    }
    for (const entry of preset.channels) choose(entry, false);
    for (const entry of preset.channels) if (!choices.has(entry)) choose(entry, true);
    for (const entry of preset.channels) {
      const { best, bestScore } = choices.get(entry) || {};
      if (best) {
        const g = groupMeta.get(entry.group);
        groupCounts[entry.group] = (groupCounts[entry.group] || 0) + 1;
        matched.push({
          presetChannelId: entry.id,
          builtinId: entry.builtinId || '',
          group: entry.group,
          groupNameAr: g ? g.nameAr : entry.group,
          groupNameEn: g ? g.nameEn : entry.group,
          nameAr: entry.nameAr,
          nameEn: entry.nameEn,
          art: entry.art,
          matchedNumber: best.number,
          matchedName: best.name,
          matchedId: best.id,
          isHD: best.hd,
          score: bestScore
        });
      } else {
        unmatched.push({
          presetChannelId: entry.id,
          group: entry.group,
          nameAr: entry.nameAr,
          nameEn: entry.nameEn
        });
      }
    }

    const rules = preset.skipRules || {};
    const ruleRegex = {
      encrypted: compileRuleRegexes(rules.encrypted && rules.encrypted.patterns),
      test: compileRuleRegexes(rules.test && rules.test.patterns),
      music: compileRuleRegexes(rules.music && rules.music.patterns)
    };
    const ruleEnabled = { encrypted: hideEncrypted, test: hideTest, music: hideMusic };
    const ruleCounts = { encrypted: 0, test: 0, music: 0 };
    const skipSuggested = [];

    for (const ch of scanned) {
      if (usedIdx.has(ch.idx)) continue;
      let hitRule = '';
      if (ch.scrambled || ruleRegex.encrypted.some(re => re.test(ch.name))) {
        hitRule = 'encrypted';
      } else if (!ch.name || ruleRegex.test.some(re => re.test(ch.name))) {
        hitRule = 'test';
      } else if (ruleRegex.music.some(re => re.test(ch.name))) {
        hitRule = 'music';
      }
      if (!hitRule) continue;
      ruleCounts[hitRule]++;
      if (ruleEnabled[hitRule]) {
        const meta = rules[hitRule] || {};
        skipSuggested.push({
          number: ch.number,
          name: ch.name,
          id: ch.id,
          rule: hitRule,
          reasonAr: meta.labelAr || hitRule,
          reasonEn: meta.labelEn || hitRule
        });
      }
    }

    return {
      ok: true,
      presetId: preset.id,
      presetTitle: preset.nameAr,
      presetTitleEn: preset.nameEn,
      version: preset.version,
      satellite: preset.satellite,
      groups: preset.groups,
      matched,
      unmatched,
      skipSuggested,
      ruleCounts,
      groupCounts,
      totalScanned: scanned.length,
      options: { preferHD: preferHDGlobal, hideEncrypted, hideTest, hideMusic }
    };
  }

  async function listBackups() {
    const items = [];
    const entries = await fsp.readdir(storageDir).catch(() => []);
    for (const name of entries) {
      const m = BACKUP_FILE_RE.exec(name);
      if (!m) continue;
      try {
        const parsed = JSON.parse(await fsp.readFile(path.join(storageDir, name), 'utf8'));
        items.push({
          backupId: m[1],
          createdAt: Number(parsed.createdAt) || 0,
          presetId: parsed.presetId || '',
          customChannelCount: Array.isArray(parsed.snapshot && parsed.snapshot.customChannels) ? parsed.snapshot.customChannels.length : 0,
          hiddenCount: Array.isArray(parsed.snapshot && parsed.snapshot.hiddenChannels) ? parsed.snapshot.hiddenChannels.length : 0
        });
      } catch (_) {}
    }
    return items.sort((a, b) => b.createdAt - a.createdAt);
  }

  async function pruneBackups() {
    const all = await listBackups();
    for (const old of all.slice(MAX_BACKUPS)) {
      await fsp.unlink(path.join(storageDir, BACKUP_PREFIX + old.backupId + '.json')).catch(() => {});
    }
  }

  async function listPresets() {
    const preset = loadBundledPreset();
    const cur = CustomCtrl.get();
    return {
      ok: true,
      presets: [preset],
      activePreset: cur.activePreset || null,
      backups: await listBackups()
    };
  }

  async function preview(body) {
    const preset = resolvePreset(body);
    const scanned = await CustomCtrl.fetchLiveTvChannels(false);
    return matchPreset(preset, scanned, body && body.options);
  }

  async function apply(body, write) {
    const preset = resolvePreset(body);
    const scanned = await CustomCtrl.fetchLiveTvChannels(false);
    const res = matchPreset(preset, scanned, body && body.options);
    if (!res.matched.length) fail(409, 'No channels matched. Scan channels before applying a preset.');
    const cur = CustomCtrl.get();

    // 1. Automatic timestamped backup before ANY modification
    const createdAt = Date.now();
    const backupId = createdAt + '-' + crypto.randomBytes(4).toString('hex');
    const backupPayload = {
      version: 1,
      backupId,
      createdAt,
      presetId: preset.id,
      snapshot: {
        hiddenChannels: Array.isArray(cur.hiddenChannels) ? cur.hiddenChannels.slice() : [],
        customChannels: Array.isArray(cur.customChannels) ? cur.customChannels.slice() : [],
        channelGuideOrder: Array.isArray(cur.channelGuideOrder) ? cur.channelGuideOrder.slice() : [],
        skippedChannelNumbers: Array.isArray(cur.skippedChannelNumbers) ? cur.skippedChannelNumbers.slice() : [],
        activePreset: cur.activePreset || null
      }
    };
    await persist(BACKUP_PREFIX + backupId + '.json', JSON.stringify(backupPayload, null, 2));
    await pruneBackups();

    // 2. Build clean curated TV guide order in user-custom.json (non-destructive to webOS SQLite)
    const matchedBuiltinIds = new Set(res.matched.map(m => m.builtinId).filter(Boolean));
    const nextHiddenChannels = (cur.hiddenChannels || []).filter(id => !matchedBuiltinIds.has(id));

    const presetCustomChannels = [];
    const seenPresetIds = new Set();
    const guideOrder = [];
    for (const m of res.matched) {
      guideOrder.push({
        id: m.builtinId || ('preset-' + m.presetChannelId),
        builtinId: m.builtinId || '',
        group: m.group,
        number: m.matchedNumber,
        name: m.nameAr
      });
      if (m.builtinId) continue; // Built-in ISLAMIC_CHANNELS entry already exists and is now visible
      const cid = 'preset-' + m.presetChannelId;
      if (seenPresetIds.has(cid)) continue;
      seenPresetIds.add(cid);
      const entry = {
        id: cid,
        name: m.nameAr,
        subtitle: m.groupNameAr,
        satKeywords: [m.matchedName, m.nameEn, m.nameAr].filter(Boolean),
        art: m.art,
        badge: 'قمر صناعي',
        group: m.group,
        presetId: preset.id,
        custom: true
      };
      if (m.matchedNumber) entry.channelNumber = m.matchedNumber;
      presetCustomChannels.push(entry);
    }

    // Preserve user's own manually added custom channels that weren't created by a previous preset run
    const manualCustomChannels = (cur.customChannels || []).filter(c => c && !c.presetId && !String(c.id || '').startsWith('preset-'));
    const skippedChannelNumbers = res.skipSuggested.map(s => s.number).filter(Boolean);
    const activePreset = {
      id: preset.id,
      nameAr: preset.nameAr,
      nameEn: preset.nameEn,
      appliedAt: createdAt,
      backupId,
      matchedCount: res.matched.length
    };

    const nextCustom = Object.assign({}, cur, {
      hiddenChannels: nextHiddenChannels,
      customChannels: presetCustomChannels.concat(manualCustomChannels),
      channelGuideOrder: guideOrder,
      skippedChannelNumbers,
      activePreset
    });
    const saved = await write(nextCustom);
    return {
      ok: true,
      backupId,
      appliedCount: res.matched.length,
      addedCustomCount: presetCustomChannels.length,
      skippedCount: skippedChannelNumbers.length,
      activePreset,
      backups: await listBackups(),
      custom: saved
    };
  }

  async function restore(body, write) {
    const all = await listBackups();
    if (!all.length) fail(404, 'No channel preset backups available');
    let backupId = body && typeof body.backupId === 'string' ? body.backupId.trim() : '';
    if (!backupId) backupId = all[0].backupId;
    if (!BACKUP_ID_RE.test(backupId)) fail(400, 'Invalid backupId');
    const file = path.join(storageDir, BACKUP_PREFIX + backupId + '.json');
    let dataObj;
    try {
      dataObj = JSON.parse(await fsp.readFile(file, 'utf8'));
    } catch (err) {
      if (err && err.code === 'ENOENT') fail(404, 'Backup not found');
      throw err;
    }
    const snap = dataObj && dataObj.snapshot;
    if (!snap || typeof snap !== 'object') fail(500, 'Corrupt backup file');
    const cur = CustomCtrl.get();
    const restored = Object.assign({}, cur, {
      hiddenChannels: Array.isArray(snap.hiddenChannels) ? snap.hiddenChannels : [],
      customChannels: Array.isArray(snap.customChannels) ? snap.customChannels : [],
      channelGuideOrder: Array.isArray(snap.channelGuideOrder) ? snap.channelGuideOrder : [],
      skippedChannelNumbers: Array.isArray(snap.skippedChannelNumbers) ? snap.skippedChannelNumbers : [],
      activePreset: snap.activePreset || null
    });
    const saved = await write(restored);
    return { ok: true, restoredFrom: backupId, custom: saved, backups: all };
  }

  return { loadBundledPreset, validatePreset, matchPreset, listPresets, listBackups, preview,
    apply: body => CustomCtrl.transaction(write => apply(body, write)),
    restore: body => CustomCtrl.transaction(write => restore(body, write)) };
})();

// Full Offline 604-Page Mushaf Downloader (low-priority, disk-safe, persistent in /var/lib/islamic-tv/cache).
const OfflineMushafCtrl = (() => {
  const TOTAL = 604;
  let running = false;
  let cancelReq = false;
  let failed = 0;
  let cachedCount = 0;

  function scanCachedPages() {
    cachedCount = lastPruneAt ? offlineMushafCachedPages : cachedCount;
    return cachedCount;
  }

  async function ensurePage(p) {
    await mushaf(p, true);
    await cached('image-' + p, yearMs, async () => {
      const img = await download(remoteImage(p), 'image/webp', 16000);
      if (img.toString('ascii', 0, 4) !== 'RIFF' || img.toString('ascii', 8, 12) !== 'WEBP') throw new Error('Invalid WebP');
      return img;
    }, true, true, true);
  }

  function status() {
    const c = running ? cachedCount : scanCachedPages();
    getFreeDiskMBAsync(cacheDir).catch(() => {});
    return {
      ok: true,
      cachedPages: c,
      totalPages: TOTAL,
      percent: Math.round((c / TOTAL) * 100),
      running,
      failed,
      initializing: !lastPruneAt,
      freeMB: cachedFreeMB,
      cacheMB: Math.round(diskBytes / (1024 * 1024))
    };
  }

  function emitProgress() {
    TvMedia.emitEvent(Object.assign({ type: 'mushaf-offline' }, status()));
  }

  function startDownload() {
    if (running) return status();
    if (lastPruneAt && offlineMushafCachedPages >= TOTAL) {
      cachedCount = TOTAL;
      failed = 0;
      emitProgress();
      return status();
    }
    failed = 0;
    running = true;
    cancelReq = false;
    emitProgress();
    (async () => {
      if (!lastPruneAt) await diskQueue;
      const missing = [];
      for (let p = 1; p <= TOTAL; p++) {
        if (!diskFileSizes.has(OFFLINE_PREFIX + 'image-' + p) || !diskFileSizes.has(OFFLINE_PREFIX + 'page-v2-' + p)) missing.push(p);
      }
      cachedCount = TOTAL - missing.length;
      if (!missing.length) {
        running = false;
        emitProgress();
        return;
      }
      let idx = 0;
      const worker = async () => {
        while (!cancelReq && idx < missing.length) {
          const p = missing[idx++];
          try {
            await ensurePage(p);
            cachedCount = offlineMushafCachedPages;
          } catch (err) {
            if (err.code === 'ENOSPC') cancelReq = true;
            console.warn('[mushaf-offline]', p, err.message);
            failed++;
          }
          if (cachedCount % 4 === 0 || idx >= missing.length) emitProgress();
          await delay(110);
        }
      };
      await Promise.all([worker(), worker()]);
      running = false;
      scanCachedPages();
      emitProgress();
    })().catch(() => {
      running = false;
      emitProgress();
    });
    return status();
  }

  function cancelDownload() {
    cancelReq = true;
    return status();
  }

  return { status, startDownload, cancelDownload };
})();

// Persistent Offline Adhan & Eid Takbeerat Audio Engine.
const AdhanCtrl = (() => {
  const CATALOG = {
    makkah:  { id: 'makkah',  nameAr: 'أذان المسجد الحرام (مكة)', nameEn: 'Makkah Al-Haram', urls: ['https://www.islamcan.com/audio/adhan/azan1.mp3'] },
    madinah: { id: 'madinah', nameAr: 'أذان المسجد النبوي (المدينة)', nameEn: 'Madinah An-Nabawi', urls: ['https://www.islamcan.com/audio/adhan/azan2.mp3'] },
    egypt:   { id: 'egypt',   nameAr: 'أذان مصر (القاهرة)', nameEn: 'Egypt (Cairo)', urls: ['https://www.islamcan.com/audio/adhan/azan3.mp3'] },
    aqsa:    { id: 'aqsa',    nameAr: 'أذان المسجد الأقصى', nameEn: 'Al-Aqsa Mosque', urls: ['https://www.islamcan.com/audio/adhan/azan15.mp3'] },
    fajr:    { id: 'fajr',    nameAr: 'أذان الفجر (الصلاة خير من النوم)', nameEn: 'Fajr Adhan', urls: ['https://www.islamcan.com/audio/adhan/azan20.mp3'] },
    eid:     { id: 'eid',     nameAr: 'تكبيرات العيد (المسجد الحرام)', nameEn: 'Eid Takbeerat (Makkah)', urls: ['https://archive.org/download/EidTakbirBySheikhAliMullah/EidTakbirBySheikhAliMullah.mp3'] }
  };
  const adhanDir = path.join(cacheDir, 'adhan');
  try { fs.mkdirSync(adhanDir, { recursive: true }); } catch (_) {}

  function fileOf(id) {
    return path.join(adhanDir, 'adhan-' + id + '.mp3');
  }

  const cachedIds = new Set();
  for (const id of Object.keys(CATALOG)) {
    try { if (fs.existsSync(fileOf(id))) cachedIds.add(id); } catch (_) {}
  }
  const lastFiredPath = path.join(storageDir, 'adhan-last-fired.txt');
  let lastFiredKey = '';
  try { lastFiredKey = fs.readFileSync(lastFiredPath, 'utf8').trim(); } catch (_) {}

  const preparing = new Map();
  function ensureAudio(id) {
    if (!preparing.has(id)) preparing.set(id, loadAudio(id).finally(() => preparing.delete(id)));
    return preparing.get(id);
  }
  function validMp3(buf) {
    if (!Buffer.isBuffer(buf) || buf.length <= 4096) return false;
    let i = 0;
    if (buf.toString('ascii', 0, 3) === 'ID3') {
      i = 10 + buf.slice(6, 10).reduce((n, b) => (n << 7) + (b & 127), 0);
    }
    for (const end = Math.min(i + 4096, buf.length - 3); i < end; i++) {
      if (buf[i] === 255 && (buf[i + 1] & 230) === 226 && (buf[i + 2] & 240) !== 240) return true;
    }
    return false;
  }
  async function loadAudio(id) {
    const item = Object.prototype.hasOwnProperty.call(CATALOG, id) && CATALOG[id];
    if (!item) fail(404, 'Unknown adhan id');
    const fp = fileOf(id);
    try {
      const stat = await fsp.stat(fp);
      if (stat.size > 4096) {
        const buf = await fsp.readFile(fp);
        if (validMp3(buf)) { cachedIds.add(id); return buf; }
        cachedIds.delete(id);
      }
    } catch (_) {}
    let lastErr = null;
    for (const u of item.urls) {
      try {
        const buf = await download(u, 'audio/mpeg', 20000);
        if (validMp3(buf)) {
          const tmp = fp + '.' + process.pid + '.tmp';
          await fsp.writeFile(tmp, buf, { mode: 0o600 });
          await fsp.rename(tmp, fp);
          cachedIds.add(id);
          return buf;
        }
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Adhan audio unavailable');
  }

  function catalog() {
    const items = Object.values(CATALOG).map(it => ({
      id: it.id,
      nameAr: it.nameAr,
      nameEn: it.nameEn,
      cached: cachedIds.has(it.id)
    }));
    return { ok: true, items };
  }

  async function prefetch(ids) {
    const list = Array.isArray(ids) ? ids.filter(id => !!CATALOG[id]) : ['makkah', 'fajr', 'eid'];
    const done = [];
    for (const id of list.slice(0, 6)) {
      try { await ensureAudio(id); done.push(id); } catch (_) {}
    }
    return { ok: true, cached: done };
  }

  const volJournalPath = path.join(storageDir, 'adhan-vol-journal.json');
  let session = null;
  let generation = 0;
  let audioQueue = Promise.resolve();
  let lastEnded = null;
  function serialize(fn) {
    const work = audioQueue.then(fn, fn);
    audioQueue = work.catch(() => {});
    return work;
  }
  function journal(s) { return persist('adhan-vol-journal.json', JSON.stringify(s)); }
  function targetVolume(a, prayer, current) {
    const fallback = prayer === 'fajr' ? 12 : 18;
    const v = Number(prayer === 'fajr' ? a.fajrVolume : a.volume);
    return !Number.isFinite(v) ? fallback : v === 0 ? Math.max(12, Math.min(28, current))
      : Math.max(8, Math.min(50, Math.round(v)));
  }

  // webOS mixes the tuner/HDMI with PulseAudio. Switch to Home, never globally mute,
  // close the source, or synthesize a play/pause toggle. Relaunch only if we still own Home.
  const home = 'com.webos.app.home';
  const launchUri = 'luna://com.webos.applicationManager/launch';
  async function foreground() {
    const info = await lunaCall(FG_URI, {}).catch(() => null);
    if (!info || info.returnValue === false || typeof info.appId !== 'string') return null;
    return info.appId.trim() || null;
  }
  async function isolate(s) {
    if (s.source === home) return true;
    if (!s.source) return false;
    if (!/^(com\.webos\.app\.(livetv|hdmi\d*)|[\w.]*youtube[\w.]*)$/i.test(s.source)) return false;
    s.switched = true;
    await journal(s);
    const result = await lunaCall(launchUri, { id: home }).catch(() => null);
    if (!result || !result.returnValue) {
      s.switched = false;
      // An unavailable foreground switch must never amplify a live broadcast.
      return false;
    }
    for (let i = 0; i < 5; i++) {
      if (await foreground() === home) return true;
      await delay(100);
    }
    return false;
  }
  async function release() {
    const s = session;
    if (!s) return;
    s.monitoring = false;
    // Fade-in scales PCM samples only. The expected hardware level is constant.
    try {
      if (s.prevVol !== s.targetVol && !s.userOverrode) {
        const current = await getVolume({ fresh: true });
        s.userOverrode = Math.abs(current.volume - s.targetVol) >= 1 || current.muteStatus !== s.muted;
        if (!s.userOverrode) await setVolume({ level: s.prevVol });
      }
    } finally {
      if (s.switched && await foreground() === home) {
        await lunaCall(launchUri, { id: s.source }).catch(() => {});
      }
      s.switched = false;
    }
    if (s.overrideWrite) await s.overrideWrite;
    await fsp.unlink(volJournalPath).catch(err => { if (err.code !== 'ENOENT') throw err; });
    session = null;
  }
  function restoreVolume() {
    return serialize(async () => {
      try { await release(); }
      catch (err) {
        // Keep ownership on a transient Luna error. Never discard the recovery journal.
        await delay(350);
        await release();
      }
    });
  }
  function cancel() { generation++; return restoreVolume(); }
  function completed() {
    const s = session;
    if (s && !s.preview && !s.completed) {
      s.completed = true;
      lastEnded = { type: 'adhan-ended', prayer: s.prayerKey, occurrenceId: s.occurrenceId,
        completed: true, endedAt: Date.now() };
      TvMedia.emitEvent(lastEnded);
      PowerSaverCtrl.onAdhanEnded(s.occurrenceId);
    }
    restoreVolume().catch(() => {});
  }
  function noteVolume(level) {
    if (!session || !session.monitoring || session.completed || !Number.isFinite(level) || Math.abs(level - session.targetVol) < 1 || session.userOverrode) return;
    session.userOverrode = true;
    session.overrideWrite = journal(session).catch(() => {});
  }
  function status() {
    return { ok: true, active: session && !session.completed ?
      { prayer: session.prayerKey, occurrenceId: session.occurrenceId, preview: session.preview } : null, lastEnded };
  }
  const prayers = new Set(['fajr','dhuhr','asr','maghrib','isha']);
  const active = new Map();
  let scheduler = null, instant = null, warm = null;
  function modeFor(a, key, timeMs) {
    const mode = (a.perPrayer || {})[key] || ((a.prayers || {})[key] === false ? 'off' : 'audio');
    if (mode !== 'audio') return mode;
    if (Number(a.silenceUntilMorning) > timeMs) return 'visual';
    const q = a.quietHours;
    if (q && q.start && q.end) {
      const d = prayerContext(RemoteCtrl.settings()).clock.wall(timeMs);
      const hm = d.toISOString().slice(11,16);
      if (q.start < q.end ? hm >= q.start && hm < q.end : q.start > q.end && (hm >= q.start || hm < q.end)) return 'visual';
    }
    return 'audio';
  }
  function sound(a, key) { return key === 'fajr' && a.fajrSpecial !== false ? 'fajr' : a.muezzin || 'makkah'; }
  // True when the Adhan for this occurrence will play or show (enabled and not 'off').
  function announces(key, timeMs) {
    if (!prayers.has(key)) return false;
    const a = RemoteCtrl.settings().adhan;
    if (!a || a.enabled !== true) return false;
    // Waking for nothing is the safer failure than missing an Adhan (quiet hours need the city clock).
    try { return modeFor(a, key, timeMs) !== 'off'; } catch (_) { return true; }
  }
  function duePrayer(legacyId) {
    const a = RemoteCtrl.settings().adhan;
    if (!a || a.enabled !== true) return null;
    const now = Date.now();
    for (const entry of PowerSaverCtrl.schedule()) {
      if (!prayers.has(entry.key)) continue;
      const age = now - entry.timeMs;
      if (!Number.isFinite(age) || age < 0 || age > 65000) continue;
      const id = sound(a, entry.key);
      if (legacyId && id !== legacyId) continue;
      const legacyKey = new Date(entry.timeMs).toISOString().slice(0,10) + ':' + entry.key;
      if (lastFiredKey === legacyKey) return null;
      return { key: entry.key + ':' + entry.timeMs, prayer: entry.key, id, timeMs: entry.timeMs,
        mode: modeFor(a, entry.key, entry.timeMs) };
    }
    return null;
  }
  async function playback(occ) {
    const ticket = ++generation;
    const buf = await ensureAudio(occ.id);
    if (ticket !== generation) return { ok: true, cancelled: true };
    if (!hasPcmAudio) return { ok: true, simulated: true };
    return serialize(async () => {
      if (ticket !== generation) return { ok: true, cancelled: true };
      if (!occ.preview) {
        const due = duePrayer(occ.id);
        if (!due || due.key !== occ.key || due.mode !== 'audio') return { ok: true, cancelled: true };
      }
      const media = TvMedia.status().state;
      if (media.playing || media.loading || media.paused) TvMedia.handleStop(true, false, !occ.preview);
      await release();
      const [cur, source, audio] = await Promise.all([getVolume({ fresh: true }), foreground(),
        audioCall('getStatus', {}).catch(() => null)]);
      if (cur.muteStatus || (audio && (audio.mute || audio.muteStatus))) return { ok: true, muted: true };
      if (ticket !== generation) return { ok: true, cancelled: true };
      const targetVol = targetVolume(RemoteCtrl.settings().adhan || {}, occ.prayer, cur.volume);
      const s = { prevVol: cur.volume, targetVol: cur.volume, userOverrode: false, occurrenceId: occ.key,
        prayerKey: occ.prayer, preview: !!occ.preview, muted: cur.muteStatus, source, switched: false };
      await journal(s);
      session = s;
      try {
        if (await isolate(s) !== true) {
          s.targetVol = s.prevVol;
          await release();
          return { ok: true, visual: true, isolationUnavailable: true };
        }
        if (ticket !== generation) { await release(); return { ok: true, cancelled: true }; }
        if (cur.volume !== targetVol) {
          s.targetVol = targetVol;
          await journal(s);
        }
        const ownsHome = await foreground() === home;
        if (ticket !== generation || !ownsHome) {
          s.targetVol = s.prevVol;
          await release();
          return ticket !== generation ? { ok: true, cancelled: true } :
            { ok: true, visual: true, isolationUnavailable: true };
        }
        if (cur.volume !== targetVol) await setVolume({ level: targetVol });
        s.monitoring = true;
        if (ticket !== generation) { await release(); return { ok: true, cancelled: true }; }
        const result = await TvMedia.playBuffer(buf, 'adhan-' + occ.prayer, !occ.preview,
          { gain: 1, fadeIn: true, prayer: occ.prayer, preview: occ.preview });
        if (!result.ok || result.simulated) await release();
        return Object.assign({ volume: targetVol, occurrenceId: occ.key }, result);
      } catch (err) { await release(); throw err; }
    });
  }
  async function play(id, prayer, req) {
    await requireParent(req);
    if (active.size || (session && !session.preview && !session.completed)) fail(409, 'Scheduled Adhan is active');
    if (req) PowerSaverCtrl.markActivity('adhan-preview');
    prayer = prayer || (id === 'fajr' ? 'fajr' : 'preview');
    const a = RemoteCtrl.settings().adhan || {};
    return playback({ preview: true, key: 'preview:' + Date.now(), prayer,
      id: prayer === 'fajr' ? sound(a, prayer) : id || sound(a, prayer) });
  }
  function fire(occ) {
    if (active.has(occ.key)) return active.get(occ.key);
    const work = (async () => {
      if (lastFiredKey === occ.key) return { ok: true, alreadyFired: true };
      const state = DisplayCtrl.getStatus().powerState;
      if (hasLuna && state && state !== 'Active' && state !== 'Screen Off') return { ok: true, standby: true };
      const result = occ.mode === 'audio' ? await playback(occ) : { ok: true, visual: occ.mode === 'visual' };
      if (!result.ok || result.simulated) return result;
      lastFiredKey = occ.key;
      if (occ.mode !== 'off' && !result.cancelled) TvMedia.emitEvent({ type: 'adhan-fired', prayer: occ.prayer,
        occurrenceId: occ.key, id: occ.id, volume: result.volume, mode: result.muted || result.visual ? 'visual' : occ.mode, at: Date.now() });
      await persist('adhan-last-fired.txt', occ.key);
      return result;
    })();
    active.set(occ.key, work);
    work.then(() => active.delete(occ.key), () => active.delete(occ.key));
    return work;
  }
  function launcherPlay(id) {
    const occ = duePrayer(id);
    return occ ? fire(occ) : { ok: true, notDue: true };
  }
  function scheduleInstant() {
    clearTimeout(instant);
    clearTimeout(warm);
    if (!scheduler) return;
    const now = Date.now();
    const a = RemoteCtrl.settings().adhan || {};
    const next = PowerSaverCtrl.schedule().find(p => prayers.has(p.key) && p.timeMs > now);
    if (!next || !a.enabled) return;
    instant = setTimeout(tick, Math.min(2147483647, next.timeMs - now));
    instant.unref();
    const id = sound(a, next.key);
    if (!cachedIds.has(id) && modeFor(a, next.key, next.timeMs) === 'audio') {
      warm = setTimeout(() => prefetch([id]), Math.max(0, next.timeMs - now - 120000));
      warm.unref();
    }
  }
  function tick() {
    try {
      PowerSaverCtrl.refreshPrayers();
      const occ = duePrayer();
      if (occ) fire(occ).catch(err => console.warn('[adhan]', err.message));
      scheduleInstant();
    } catch (err) { console.warn('[adhan]', err.message); }
  }
  function startScheduler() {
    if (scheduler) return;
    let old;
    try { old = readStored('adhan-vol-journal.json', null); } catch (_) {}
    if (old && hasLuna) {
      session = Object.assign({ prevVol: old.volume, targetVol: old.target, muted: false }, old);
      if (!Number.isFinite(session.prevVol) || !Number.isFinite(session.targetVol)) session = null;
      restoreVolume().catch(() => {});
    }
    scheduler = setInterval(tick, 20000);
    scheduler.unref();
    tick();
    const a = RemoteCtrl.settings().adhan || {};
    if (a.enabled) prefetch([a.muezzin || 'makkah', 'fajr']);
  }
  function stopScheduler() {
    clearInterval(scheduler); clearTimeout(instant); clearTimeout(warm); scheduler = null;
    return cancel();
  }
  return { catalog, ensureAudio, prefetch, play, launcherPlay, restoreVolume, cancel, completed, status, announces,
    startScheduler, stopScheduler, scheduleInstant, noteVolume };
})();

// Pairing identifies the remote. Parent authorization is checked separately on every protected request.
const parentAttempts = new Map();
const validParentPin = pin => typeof pin === 'string' && /^\d{4}$/.test(pin);
function encodePin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + '.' + crypto.scryptSync(pin, salt, 32).toString('hex');
}
// Async scrypt runs on the libuv pool, so a flood of parent-PIN guesses cannot stall the event loop.
function pinMatches(pin, hash) {
  if (!validParentPin(pin) || !hash) return Promise.resolve(false);
  const [salt, digest] = hash.split('.');
  return new Promise((resolve, reject) => crypto.scrypt(pin, salt, 32, (err, key) => err ? reject(err)
    : resolve(crypto.timingSafeEqual(key, Buffer.from(digest, 'hex')))));
}
function parentError(code, message) { throw Object.assign(new Error(message), { status: 403, code }); }
const parentBusy = new Set();
async function requireParent(req, force) {
  if (!force && !SettingsMirrorCtrl.protected()) return;
  if (!SettingsMirrorCtrl.hasPin()) parentError('PARENT_PIN_MISSING', 'Set a four-digit parent PIN on the TV first.');
  const pin = req && req.headers['x-parent-pin'];
  if (!pin) parentError('PARENT_PIN_REQUIRED', 'Parent PIN required');
  const ip = req.socket.remoteAddress;
  const local = CustomCtrl.isLoopbackReq(req);
  PinGuard.gate('parent', ip, local);
  const cutoff = Date.now() - 60000;
  for (const [key, list] of parentAttempts) {
    if (list[list.length - 1] <= cutoff) parentAttempts.delete(key);
  }
  const times = (parentAttempts.get(ip) || []).filter(t => t > cutoff);
  if (times.length >= 5) PinGuard.tooMany(times[0] - cutoff, 'Too many parent PIN attempts');
  // One scrypt at a time per address and two overall: parallel guesses cannot outrun the failure count.
  if (parentBusy.has(ip) || parentBusy.size >= 2) PinGuard.tooMany(1000, 'Parent PIN check busy');
  parentBusy.add(ip);
  let ok = false;
  try { ok = await SettingsMirrorCtrl.verify(pin); }
  finally { parentBusy.delete(ip); }
  if (!ok) {
    parentAttempts.set(ip, times.concat(Date.now()));
    PinGuard.failed('parent', ip, local, pin);
    parentError('PARENT_PIN_INVALID', 'Incorrect parent PIN');
  }
  parentAttempts.delete(ip);
  PinGuard.succeeded('parent', ip);
}
async function authorizeAction(req, body) {
  const a = body.action, p = body.payload || body;
  if (a === 'safe-mode') {
    if (!SettingsMirrorCtrl.hasPin()) parentError('PARENT_PIN_MISSING', 'Set a four-digit parent PIN on the TV first.');
    if (typeof p.enabled !== 'boolean') fail(400, 'Specify Safe Mode state');
    if (!p.enabled) await requireParent(req, true);
    return;
  }
  if (!SettingsMirrorCtrl.protected()) return;
  if (a === 'open-channel' && CustomCtrl.favoriteChannel(p.channelId, RemoteCtrl.settings().favoriteIds)) return;
  if (['open-channel', 'launch', 'ime-text', 'pointer'].includes(a) ||
      (a === 'room' && /^(?:youtube|hdmi|settings|studio)/i.test(p.room || '')) ||
      (a === 'key' && !/^(?:VOLUMEUP|VOLUMEDOWN|MUTE|PLAY|PAUSE|STOP|BACK|UP|DOWN|LEFT|RIGHT|ENTER)$/i.test(String(p.name || p.key).trim())))
    await requireParent(req);
}

// Companion-Side Settings Mirror (survives launcher reinstalls).
const SettingsMirrorCtrl = (() => {
  const settingsPath = path.join(storageDir, 'app-settings.json');
  let rawSettings = null;
  let strippedSettings = null;

  try {
    const obj = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      if (validParentPin(obj.safePin)) obj.safePinHash = encodePin(obj.safePin);
      if (!/^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(obj.safePinHash || '')) delete obj.safePinHash;
      if (!obj.safePinHash) obj.safeMode = false;
      if ('safePin' in obj) {
        delete obj.safePin;
        persist('app-settings.json', JSON.stringify(obj)).catch(() => {});
      }
      rawSettings = obj;
      strippedSettings = stripSecrets(obj);
    }
  } catch (_) {
    rawSettings = null;
    strippedSettings = null;
  }

  function load() {
    return { ok: true, settings: strippedSettings, safePinSet: hasPin() };
  }

  function loadStripped() {
    return strippedSettings;
  }

  function hasPin() { return !!(rawSettings && rawSettings.safePinHash); }
  function protectedMode() { return !!(rawSettings && rawSettings.safeMode); }
  async function verify(pin) { return hasPin() && pinMatches(pin, rawSettings.safePinHash); }
  let queue = Promise.resolve();
  function save(body, req, modeOnly) {
    const job = queue.then(() => write(body, req, modeOnly));
    queue = job.catch(() => {});
    return job;
  }
  async function write(body, req, modeOnly) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Invalid settings object');
    const pin = body.safePin;
    if (pin && !validParentPin(pin)) fail(400, 'Expected four-digit PIN');
    if (modeOnly) body = Object.assign({}, strippedSettings, { safeMode: body.safeMode });
    // Front-ends from this release mark their saves. A page loaded before the upgrade
    // cannot stamp an Adhan change, so its changes count as made now.
    const aware = !!modeOnly || body.adhanStampAware === true;
    const old = rawSettings || {};
    const samePin = !!pin && await verify(pin);
    if (hasPin() && ((protectedMode() && body.safeMode === false) || (pin && !samePin))) await requireParent(req, true);
    body = stripSecrets(body);
    if (hasPin()) body.safePinHash = old.safePinHash;
    if (pin && !samePin) body.safePinHash = encodePin(pin);
    if (body.safeMode === undefined) body.safeMode = !!old.safeMode;
    if (typeof body.safeMode !== 'boolean') fail(400, 'Invalid Safe Mode');
    if (body.safeMode && !body.safePinHash) parentError('PARENT_PIN_MISSING', 'Set a four-digit parent PIN on the TV first.');
    delete body.adhanStampAware;
    // A loopback page replaces the whole record. A stale page, or one that fell back to
    // defaults, must not silently change the Adhan choice: that needs a newer stamp.
    const before = RemoteCtrl.settings().adhan || old.adhan;
    const known = Math.max(adhanStamp(before), adhanStamp(old.adhan));
    let keptAdhan = false, supersede = 0;
    if (body.adhan && before && adhanIntent(body.adhan) !== adhanIntent(before)) {
      if (adhanStamp(body.adhan) > known) {
        supersede = adhanStamp(body.adhan);
      } else if (!aware) {
        console.log('[settings] accepted unstamped adhan ' + adhanIntent(body.adhan) + ' from a launcher page loaded before the upgrade');
        body.adhan = Object.assign({}, body.adhan, { updatedAt: Math.max(Date.now(), known + 1) });
        supersede = body.adhan.updatedAt;
      } else if (RemoteCtrl.pendingAdhan()) {
        console.log('[settings] kept adhan ' + adhanIntent(before) + ' from a remote patch the launcher has not applied yet' +
          ' (launcher sent ' + adhanIntent(body.adhan) + ')');
        body.adhan = Object.assign({}, before);
      } else {
        console.warn('[settings] kept adhan ' + adhanIntent(before) + '; ignored stale ' + adhanIntent(body.adhan) +
          ' from the TV launcher (stamp ' + adhanStamp(body.adhan) + ' <= ' + known + ')');
        keptAdhan = true;
        body.adhan = Object.assign({}, before);
      }
    } else if (!body.adhan && old.adhan) {
      body.adhan = Object.assign({}, old.adhan);
    }
    if (body.adhan) {
      // A same-choice save never lowers the stamp (the front-end sends 0 when it has none).
      const stamp = Math.max(adhanStamp(body.adhan), known);
      body.adhan = normalizeAdhan(body.adhan, old.adhan);
      if (stamp) body.adhan.updatedAt = stamp;
      else delete body.adhan.updatedAt;
    }
    if (body.scholarProgress) {
      const progress = objectBody(body.scholarProgress);
      await ScholarProgress.mergeProgress({ scholars: objectBody(progress.scholars) });
      delete body.scholarProgress;
    }
    const raw = JSON.stringify(body, null, 2);
    if (raw.length > 32768) fail(413, 'Settings payload too large');
    await persist('app-settings.json', raw);
    const parsed = JSON.parse(raw);
    rawSettings = parsed;
    strippedSettings = stripSecrets(parsed);
    // A newer choice made at the TV replaces an older remote patch that is still pending.
    if (supersede) await RemoteCtrl.supersedePendingAdhan(supersede);
    PowerSaverCtrl.refreshPrayers();
    AdhanCtrl.scheduleInstant();
    if (logAdhanChange(before, RemoteCtrl.settings().adhan, 'tv-launcher')) PowerSaverCtrl.adhanChanged();
    // Bring the launcher back in line with the kept choice (no rev: nothing to acknowledge).
    if (keptAdhan) TvMedia.emitEvent({ type: 'settings-updated', patch: { adhan: parsed.adhan }, silent: true });
    return { ok: true, adhanKept: keptAdhan };
  }

  return { load, loadStripped, save, hasPin, verify, protected: protectedMode };
})();

function isValidThumb(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return false;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8;
  const isWebp = buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
  return isJpeg || isWebp;
}

// One remote press in LG's own log. App, voice and settings buttons are logged as NL_BUTTON_CLICK;
// arrows, OK, Back, digits, channel and volume as NL_NON_LIST_BUTTON_CLICK (seen on a webOS 25 TV).
// The TV never wrote either line by itself at a prayer wake. Returns the button name, '' or null.
function remoteButton(line) {
  if (!/\bNL_(?:NON_LIST_)?BUTTON_CLICK\b/.test(line)) return null;
  const m = /"button_type"\s*:\s*"([A-Z0-9_]{1,40})"/.exec(line);
  return m ? m[1] : '';
}
// Turning the Adhan up or down is not a wish to keep the TV on all night.
const remoteSource = button => /^KEY_(?:VOLUME(?:UP|DOWN)|MUTE)$/.test(button) ? 'remote-volume' : 'remote-key';

let remoteWatchTimer = null;
function watchRemoteKeys() {
  const logPath = '/var/log/messages';
  if (!hasLuna || !fs.existsSync(logPath)) return;
  const MAX_CHUNK = 64 * 1024;
  let offset = 0;
  let ino = 0;
  let partial = '';
  let busy = false;
  let lastAlexaMs = 0;
  let lastAppsMs = 0;
  try {
    const initStat = fs.statSync(logPath);
    offset = initStat.size;
    ino = initStat.ino;
  } catch (_) {
    return;
  }
  const readBuf = Buffer.allocUnsafe(MAX_CHUNK);
  const triggerAlexa = () => {
    const now = Date.now();
    if (now - lastAlexaMs < 400) return;
    lastAlexaMs = now;
    console.log('[remote] KEY_ALEXAVOICE pressed');
    FgApp.get()
      .then(res => {
        if (res && res.appId && res.appId !== 'com.webos.app.home') {
          return lunaCall('luna://com.webos.applicationManager/launch', { id: 'com.webos.app.home' });
        }
        TvMedia.emitEvent({ type: 'next-room', ts: Date.now() });
      })
      .catch(() => {});
  };
  const triggerApps = () => {
    const now = Date.now();
    if (now - lastAppsMs < 550) return;
    lastAppsMs = now;
    console.log('[remote] KEY_APPS pressed');
    DisplayCtrl.cycleAppsKey().catch(err => {
      console.warn('[remote] cycleAppsKey:', err && err.message);
    });
  };
  const pollLog = () => {
    if (busy) return;
    busy = true;
    fs.stat(logPath, (statErr, st) => {
      if (statErr || !st) { busy = false; return; }
      if (st.ino !== ino || st.size < offset) {
        offset = 0;
        ino = st.ino;
        partial = '';
      }
      if (st.size <= offset) { busy = false; return; }
      if (st.size - offset > MAX_CHUNK) {
        offset = st.size - MAX_CHUNK;
        partial = '';
      }
      const toRead = Math.min(MAX_CHUNK, st.size - offset);
      fs.open(logPath, 'r', (openErr, fd) => {
        if (openErr) { busy = false; return; }
        fs.read(fd, readBuf, 0, toRead, offset, (readErr, bytesRead) => {
          fs.close(fd, () => { busy = false; });
          if (readErr || !bytesRead) return;
          offset += bytesRead;
          const text = partial + readBuf.toString('utf8', 0, bytesRead);
          const lines = text.split('\n');
          partial = lines.pop() || '';
          if (partial.length > 8192) partial = partial.slice(-8192);
          for (let i = 0; i < lines.length; i++) {
            const button = remoteButton(lines[i]);
            if (button === null) continue;
            PowerSaverCtrl.markActivity(remoteSource(button));
            if (button === 'KEY_ALEXAVOICE') triggerAlexa();
            else if (button === 'KEY_APPS') triggerApps();
          }
        });
      });
    });
  };
  remoteWatchTimer = setInterval(pollLog, 200);
  if (remoteWatchTimer.unref) remoteWatchTimer.unref();
  let lastWatchMs = 0;
  try {
    fs.watch(logPath, { persistent: false }, () => {
      const now = Date.now();
      if (now - lastWatchMs < 25) return;
      lastWatchMs = now;
      pollLog();
    }).on('error', () => {});
  } catch (_) {}
}

function objectBody(obj) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) fail(400, 'Expected an object');
  return obj;
}

let simulatedVolume = { volume: 25, muteStatus: false };
async function audioCall(method, payload) {
  const r = await lunaCall('luna://com.webos.audio/' + method, payload);
  if (r.returnValue === false) fail(502, 'Audio service rejected ' + method);
  return r;
}
async function getVolume(opts) {
  if (!hasLuna) return Object.assign({}, simulatedVolume);
  const fresh = !!(opts && opts.fresh);
  if (!fresh) {
    const hit = VolSub.getCached();
    if (hit) return hit;
  }
  const r = await audioCall('getVolume', {});
  const val = VolSub.extract(r);
  if (!val) fail(502, 'Unknown volume status');
  VolSub.recordFresh(val);
  return val;
}
async function setVolume({ delta, level, mute }) {
  const hasAbsoluteLevel = level !== undefined && delta !== 'mute';
  if (hasAbsoluteLevel) {
    if (!Number.isFinite(level)) fail(400, 'Invalid volume');
    const known = hasLuna ? VolSub.getLastKnown() : simulatedVolume;
    const current = {
      volume: Math.max(0, Math.min(100, Math.round(level))),
      muteStatus: mute !== undefined ? !!mute : (known ? known.muteStatus : false)
    };
    const changed = !known || known.volume !== current.volume || known.muteStatus !== current.muteStatus;
    if (hasLuna) {
      VolSub.updateOptimistic(mute !== undefined ? current : { volume: current.volume });
      const calls = [audioCall('setVolume', { volume: current.volume })];
      if (mute !== undefined) calls.push(audioCall('setMuted', { muted: current.muteStatus }));
      try {
        await Promise.all(calls);
      } catch (err) {
        VolSub.invalidate();
        throw err;
      }
    } else {
      simulatedVolume = current;
    }
    if (changed) {
      TvMedia.emitEvent({ type: 'volume', volume: current.volume, level: current.volume, muted: current.muteStatus, ts: Date.now() });
    }
    return Object.assign({ ok: true, level: current.volume, muted: current.muteStatus }, current);
  }
  const current = await getVolume();
  const prevVol = current.volume;
  const prevMute = current.muteStatus;
  if (delta === 'mute') {
    mute = !current.muteStatus;
    delta = undefined;
  }
  const calls = [];
  let volChanged = false;
  let muteChanged = false;
  if (level !== undefined || delta !== undefined) {
    if (!Number.isFinite(level === undefined ? delta : level)) fail(400, 'Invalid volume');
    current.volume = Math.max(0, Math.min(100, Math.round(level === undefined ? current.volume + delta : level)));
    volChanged = true;
    if (hasLuna) calls.push(audioCall('setVolume', { volume: current.volume }));
  }
  if (mute !== undefined) {
    current.muteStatus = !!mute;
    muteChanged = true;
    if (hasLuna) calls.push(audioCall('setMuted', { muted: current.muteStatus }));
  }
  if (hasLuna) {
    if (volChanged || muteChanged) VolSub.updateOptimistic(current);
    if (calls.length) {
      try {
        await Promise.all(calls);
      } catch (err) {
        VolSub.invalidate();
        throw err;
      }
    }
  } else {
    simulatedVolume = current;
  }
  if (current.volume !== prevVol || current.muteStatus !== prevMute) {
    TvMedia.emitEvent({ type: 'volume', volume: current.volume, level: current.volume, muted: current.muteStatus, ts: Date.now() });
  }
  return Object.assign({ ok: true, level: current.volume, muted: current.muteStatus }, current);
}

const OfflineTafsirCtrl = (() => {
  let running = false;
  let cancelled = false;
  function status() {
    const count = lastPruneAt ? offlineTafsirCompleted.size : 0;
    return { ok: true, cachedSurahs: count, totalSurahs: 114, running, initializing: !lastPruneAt, percent: Math.round(count * 100 / 114) };
  }
  function emit() { TvMedia.emitEvent(Object.assign({ type: 'offline-tafsir' }, status())); }
  async function chapter(s) {
    const raw = await json('https://api.quran.com/api/v4/tafsirs/16/by_chapter/' + s + '?per_page=300', 20000);
    const rows = new Map();
    for (const row of raw.tafsirs || []) {
      const parts = String(row.verse_key).split(':').map(Number);
      const text = typeof row.text === 'string' && decode(row.text.replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
      if (parts[0] === s && text) rows.set(parts[1], text);
    }
    const count = data.getSurahByNumber(s).ayahs;
    for (let a = 1; a <= count; a++) if (!rows.has(a)) throw new Error('Incomplete chapter ' + s);
    for (let a = 1; a <= count; a++) {
      if (cancelled) return;
      const key = 'tafsir-' + s + '-' + a;
      if (diskFileSizes.has(OFFLINE_PREFIX + key)) continue;
      const value = { ok: true, surah: s, ayah: a, text: rows.get(a), source: 'التفسير الميسر' };
      await writeCacheFile(key, Buffer.from(JSON.stringify(value)), true);
    }
    offlineTafsirCompleted.add(s);
  }
  function startDownload() {
    if (running) return status();
    if (lastPruneAt && offlineTafsirCompleted.size >= 114) return status();
    running = true;
    cancelled = false;
    emit();
    (async () => {
      if (!lastPruneAt) await diskQueue;
      const missing = Array.from({ length: 114 }, (_, i) => i + 1).filter(s => !offlineTafsirCompleted.has(s));
      if (!missing.length) {
        running = false;
        emit();
        return;
      }
      async function worker() {
        while (!cancelled && missing.length) {
          const s = missing.shift();
          try {
            await chapter(s);
          } catch (err) {
            console.warn('[offline-tafsir]', s, err.message);
            if (err.code === 'ENOSPC') cancelled = true;
          }
          emit();
        }
      }
      await Promise.all([worker(), worker()]);
      running = false;
      emit();
    })().catch(() => { running = false; emit(); });
    return status();
  }
  function cancelDownload() { cancelled = true; return status(); }
  return { status, startDownload, cancelDownload };
})();

const PRAYER_NAMES_AR = { fajr: 'الفجر', dhuhr: 'الظهر', asr: 'العصر', maghrib: 'المغرب', isha: 'العشاء' };
const PRAYER_INDICES = [['fajr', 0], ['dhuhr', 2], ['asr', 3], ['maghrib', 4], ['isha', 5]];
function prayerCity(cfg) {
  if (!PrayerLib) throw new Error('Prayer library unavailable');
  let city = PrayerLib.cityById(cfg.cityId || 'cairo') || PrayerLib.CITIES[0];
  const loc = cfg.customLoc;
  if (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) && Math.abs(loc.lat) <= 90 && Math.abs(loc.lng) <= 180) {
    // Match the launcher's nearest-city defaults for GPS coordinates.
    const distance = c => Math.hypot(c.lat - loc.lat, c.lng - loc.lng);
    const near = PrayerLib.CITIES.reduce((best, c) => distance(c) < distance(best) ? c : best);
    city = Object.assign({}, near, { lat: loc.lat, lng: loc.lng, ar: loc.name || near.ar });
  }
  return city;
}

function qiblaFor(cfg) {
  if (!PrayerLib || typeof PrayerLib.qibla !== 'function') return null;
  const city = prayerCity(cfg);
  return PrayerLib.qibla(city.lat, city.lng);
}

function prayerContext(cfg) {
  const city = prayerCity(cfg);
  const pref = { method: cfg.method || city.method, madhab: cfg.madhab || city.madhab,
    adjust: cfg.adjust || cfg.adj, hijriAdjust: Number(cfg.hijriAdjust) || 0 };
  return { clock: PrayerLib.clockFor(city), pref };
}

// What the user chose: on/off plus each prayer's mode. Volume and muezzin are not intent.
function adhanIntent(a) {
  if (!a || typeof a !== 'object') return 'off:-';
  const pp = a.perPrayer || {}, pr = a.prayers || {};
  return (a.enabled === true ? 'on' : 'off') + ':' +
    ['fajr','dhuhr','asr','maghrib','isha'].map(k => pp[k] || (pr[k] === false ? 'off' : 'audio')).join(',');
}
// When the user last changed the Adhan settings, stamped by the editor (TV, Studio, sync).
function adhanStamp(a) {
  const t = a && Number(a.updatedAt);
  return Number.isSafeInteger(t) && t > 0 ? t : 0;
}
function logAdhanChange(before, after, source) {
  const from = adhanIntent(before), to = adhanIntent(after);
  if (from !== to) console.log('[settings] adhan ' + from + ' -> ' + to + ' (source=' + source + ')');
  return from !== to;
}

function normalizeAdhan(raw, previous) {
  const a = Object.assign({}, previous, objectBody(raw));
  if (a.fajrVolume == null) a.fajrVolume = 12;
  for (const k of ['volume','fajrVolume']) {
    if (a[k] != null && (!Number.isInteger(a[k]) || (a[k] !== 0 && (a[k] < 8 || a[k] > 50)))) fail(400, 'Invalid Adhan volume');
  }
  a.perPrayer = Object.assign({}, previous && previous.perPrayer, raw.perPrayer);
  a.prayers = Object.assign({}, previous && previous.prayers, raw.prayers);
  for (const key of ['fajr','dhuhr','asr','maghrib','isha']) {
    const mode = a.perPrayer[key] || (a.prayers[key] === false ? 'off' : 'audio');
    if (!['audio','visual','off'].includes(mode)) fail(400, 'Invalid prayer mode');
    a.perPrayer[key] = mode;
    a.prayers[key] = mode !== 'off';
  }
  if (a.quietHours && ![a.quietHours.start,a.quietHours.end].every(t => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t))) fail(400, 'Invalid quiet hours');
  if (a.silenceUntilMorning === true) {
    const fajr = PowerSaverCtrl.schedule().find(p => p.key === 'fajr' && p.timeMs > Date.now());
    if (!fajr) fail(409, 'No Fajr schedule');
    a.silenceUntilMorning = fajr.timeMs + 65001;
  }
  if (!a.silenceUntilMorning || a.silenceUntilMorning <= Date.now()) a.silenceUntilMorning = 0;
  if (!Number.isSafeInteger(a.silenceUntilMorning)) fail(400, 'Invalid silence deadline');
  return a;
}

const RemoteCtrl = (() => {
  const keys = {
    1: ['cityId','customLoc','method','madhab','adjust','hijriAdjust','tzAdjustHr','iqama'],
    2: ['theme','lang','digits','clock24','uiMode','largePrint','books','mushafReciter','audioReciter','cardPalette','readingIntervalSec','favoriteIds','cardFilter'],
    4: ['khatmah'],
    5: ['adhan']
  };
  const ALLOWED_PATCH_KEYS = new Set([].concat(keys[1], keys[2], keys[4], keys[5], 'ramadan'));
  const ip = CustomCtrl.localLanIp();
  let fleet = readStored('fleet.json', null);
  if (!fleet) {
    fleet = { id: crypto.randomBytes(16).toString('hex'),
      roomName: 'Islamic TV (.' + ip.split('.').pop() + ')', peers: [] };
    persist('fleet.json', JSON.stringify(fleet)).catch(() => {});
  }
  let pending = readStored('remote-pending.json', { rev: 0, patch: {} });
  let fleetQueue = Promise.resolve();
  let pendingQueue = Promise.resolve();
  function enqueueFleetOp(fn) {
    const p = fleetQueue.then(fn, fn);
    fleetQueue = p.catch(() => {});
    return p;
  }
  function enqueuePendingOp(fn) {
    const p = pendingQueue.then(fn, fn);
    pendingQueue = p.catch(() => {});
    return p;
  }
  let launcher = { room: null, nowPlaying: null, catalog: {} };
  function browserSurahActive() {
    return TvMedia.launcherCount() > 0 && launcher.nowPlaying && launcher.nowPlaying.mode === 'surah';
  }
  function localLanMac() {
    return getNetIdentity().mac || '';
  }
  function normalizeMac(raw) {
    const hex = String(raw || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
    if (hex.length !== 12) return '';
    return hex.match(/../g).join(':');
  }
  function sendWakeOnLan(rawMac, targetIp) {
    const mac = normalizeMac(rawMac);
    if (!mac) fail(400, 'Invalid MAC address');
    const bytes = Buffer.from(mac.replace(/:/g, ''), 'hex');
    const pkt = Buffer.alloc(6 + 16 * 6, 0xff);
    for (let i = 0; i < 16; i++) bytes.copy(pkt, 6 + i * 6);
    const addrs = ['255.255.255.255'];
    if (typeof targetIp === 'string' && /^\d+\.\d+\.\d+\.\d+$/.test(targetIp)) {
      const p = targetIp.split('.');
      addrs.push(p[0] + '.' + p[1] + '.' + p[2] + '.255');
    }
    const myIp = CustomCtrl.localLanIp();
    if (myIp && /^\d+\.\d+\.\d+\.\d+$/.test(myIp)) {
      const p = myIp.split('.');
      const b = p[0] + '.' + p[1] + '.' + p[2] + '.255';
      if (!addrs.includes(b)) addrs.push(b);
    }
    return new Promise((resolve) => {
      const sock = dgram.createSocket('udp4');
      sock.on('error', () => { try { sock.close(); } catch (_) {} resolve({ ok: true, mac, sent: false }); });
      sock.bind(0, () => {
        try { sock.setBroadcast(true); } catch (_) {}
        const burst = () => {
          for (const a of addrs) {
            for (const port of [9, 7]) {
              try { sock.send(pkt, 0, pkt.length, port, a); } catch (_) {}
            }
          }
        };
        burst();
        setTimeout(burst, 100);
        setTimeout(() => { burst(); setTimeout(() => { try { sock.close(); } catch (_) {} resolve({ ok: true, mac, sent: true }); }, 60); }, 220);
      });
    });
  }
  function self() {
    return { id: fleet.id, roomName: fleet.roomName, ip: CustomCtrl.localLanIp(), mac: localLanMac(), port: Number(process.env.PORT || 8085) };
  }
  function peers() { return { ok: true, self: self(), peers: fleet.peers }; }
  function updatePeers(body) {
    return enqueueFleetOp(async () => {
      const next = Object.assign({}, fleet);
      if ('roomName' in body) {
        if (typeof body.roomName !== 'string' || !body.roomName.trim()) fail(400, 'Invalid room name');
        next.roomName = body.roomName.trim().slice(0, 100);
      }
      if ('peers' in body) {
        if (!Array.isArray(body.peers)) fail(400, 'Invalid peers');
        const byId = new Map(next.peers.map(p => [p.id, p]));
        for (const p of body.peers) {
          objectBody(p);
          if (p.id === fleet.id) continue;
          const port = p.port === undefined ? 8085 : p.port;
          const updatedAt = p.updatedAt === undefined ? Date.now() : p.updatedAt;
          if (typeof p.id !== 'string' || !p.id || p.id.length > 128 || typeof p.name !== 'string' ||
              !net.isIP(p.ip) || !Number.isInteger(port) || port < 1 || port > 65535 ||
              !Number.isSafeInteger(updatedAt)) fail(400, 'Invalid peer');
          if (!byId.has(p.id) || byId.get(p.id).updatedAt <= updatedAt) {
            const prev = byId.get(p.id) || {};
            const mac = normalizeMac(p.mac || prev.mac || '');
            byId.set(p.id, Object.assign({ id: p.id, name: p.name.slice(0,100), ip: p.ip, port, updatedAt }, mac ? { mac } : {}));
          }
        }
        next.peers = Array.from(byId.values());
      }
      await persist('fleet.json', JSON.stringify(next));
      fleet = next;
      return peers();
    });
  }
  function hijriOffset(cfg) {
    const days = cfg.hijriOffset != null ? cfg.hijriOffset : cfg.hijriAdjust;
    return Math.max(-2, Math.min(2, Math.trunc(Number(days) || 0)));
  }
  function normalizeHijri(cfg) {
    if ('hijriOffset' in cfg || 'hijriAdjust' in cfg) {
      cfg.hijriAdjust = hijriOffset(cfg);
      delete cfg.hijriOffset;
    }
    return cfg;
  }
  function settings() {
    const saved = normalizeHijri(Object.assign({}, SettingsMirrorCtrl.loadStripped()));
    const config = normalizeHijri(Object.assign(saved, pending.patch));
    for (const key of pending.removed || []) delete config[key];
    if (config.adhan && config.adhan.silenceUntilMorning <= Date.now())
      config.adhan = Object.assign({}, config.adhan, { silenceUntilMorning: 0 });
    return config;
  }
  function pendingAdhan() { return pending.patch.adhan || null; }
  function supersedePendingAdhan(stamp) {
    return enqueuePendingOp(async () => {
      const adhan = pending.patch.adhan;
      if (!adhan || adhanStamp(adhan) >= stamp) return false;
      const patch = Object.assign({}, pending.patch);
      delete patch.adhan;
      const next = Object.assign({}, pending, { patch });
      await persist('remote-pending.json', JSON.stringify(next));
      pending = next;
      console.log('[settings] dropped remote adhan patch ' + adhanIntent(adhan) + ' (rev ' + pending.rev +
        ', stamp ' + adhanStamp(adhan) + '): a newer choice was made on the TV');
      return true;
    });
  }
  function pendingEvent() {
    const patch = Object.assign({}, pending.patch);
    for (const key of pending.removed || []) patch[key] = null;
    return Object.keys(patch).length ? { type: 'settings-updated', rev: pending.rev, patch } : null;
  }
  function cleanPatch(patch) {
    patch = normalizeHijri(objectBody(patch));
    if (patch.adhan) {
      patch.adhan = normalizeAdhan(patch.adhan, settings().adhan);
      patch.adhan.updatedAt = Date.now();
    }
    if (patch.ramadan) {
      const rm = objectBody(patch.ramadan);
      if (typeof rm.suhoor !== 'boolean' || (rm.suhoorMin != null && (!Number.isInteger(rm.suhoorMin) ||
          rm.suhoorMin < 5 || rm.suhoorMin > 180))) fail(400, 'Invalid Suhoor settings');
      patch.ramadan = Object.assign({}, settings().ramadan, rm);
    }
    for (const key of Object.keys(patch)) if (!ALLOWED_PATCH_KEYS.has(key)) fail(400, 'Unsupported setting');
    if (BLOCKED_AUDIO_RE.test(JSON.stringify(patch))) fail(400, 'Unsupported reciter');
    return stripSecrets(patch);
  }
  function enqueue(patch, removed = [], source = 'studio-or-phone') {
    return enqueuePendingOp(async () => {
      const before = settings().adhan;
      const next = { rev: pending.rev + 1, patch: Object.assign({}, pending.patch, patch) };
      const resets = new Set(pending.removed || []);
      for (const key of Object.keys(patch)) resets.delete(key);
      for (const key of removed) {
        delete next.patch[key];
        resets.add(key);
      }
      if (resets.size) next.removed = Array.from(resets);
      await persist('remote-pending.json', JSON.stringify(next));
      pending = next;
      PowerSaverCtrl.refreshPrayers();
      AdhanCtrl.scheduleInstant();
      if (logAdhanChange(before, settings().adhan, source)) PowerSaverCtrl.adhanChanged();
      TvMedia.emitEvent(pendingEvent());
    });
  }
  async function report(body) {
    if (BLOCKED_AUDIO_RE.test(JSON.stringify(body))) fail(400, 'Unsupported launcher media');
    if (Number.isSafeInteger(body.ackRev)) {
      await enqueuePendingOp(async () => {
        if (body.ackRev >= pending.rev && pendingEvent()) {
          const before = settings().adhan;
          const next = { rev: pending.rev, patch: {} };
          await persist('remote-pending.json', JSON.stringify(next));
          pending = next;
          if (logAdhanChange(before, settings().adhan, 'launcher-ack')) PowerSaverCtrl.adhanChanged();
        }
      });
    }
    const stale = 'nowPlaying' in body && SleepCtrl.notePageReport(body) === false;
    if ('nowPlaying' in body && !stale) launcher.pagePlayback = !!body.pageSurah;
    for (const k of ['room','nowPlaying','catalog','prayers','mushaf','reading'])
      if (k in body && !(k === 'nowPlaying' && stale)) launcher[k] = stripSecrets(body[k]);
    const qiblaDeg = qiblaFor(settings());
    const prayers = launcher.prayers && Object.assign({}, launcher.prayers, { qiblaDeg });
    const pageRef = SleepCtrl.pageRef();
    TvMedia.emitEvent({ type: 'remote-state', room: launcher.room, pageRef,
      nowPlaying: launcher.pagePlayback && !pageRef ? null : launcher.nowPlaying, sleep: SleepCtrl.remoteStatus(),
      prayers, qiblaDeg, mushaf: launcher.mushaf, reading: launcher.reading || null });
    return { ok: true };
  }
  const HIJRI_MONTHS_AR = ['محرم','صفر','ربيع الأول','ربيع الآخر','جمادى الأولى','جمادى الآخرة','رجب','شعبان','رمضان','شوال','ذو القعدة','ذو الحجة'];
  function computeLocalPrayers(cfgOverride) {
    if (!PrayerLib) return null;
    try {
      const cfg = cfgOverride || settings();
      const { clock, pref } = prayerContext(cfg);
      const cl = clock.city;
      const now = Date.now();
      const T0 = PrayerLib.timesFor(pref, clock, now, 0);
      if (!Array.isArray(T0) || T0.length < 6) return null;
      const w = clock.wall(now);
      const isFri = w.getUTCDay() === 5;
      const hij = PrayerLib.getReligiousHijriDate(now, T0, pref.hijriAdjust, clock);
      const hijriStr = hij ? (hij.day + ' ' + (HIJRI_MONTHS_AR[hij.month] || '') + ' ' + hij.year + ' هـ') : '';
      const fmtHm = (ms) => {
        const d = clock.wall(ms + Math.max(-1, Math.min(1, cfg.tzAdjustHr | 0)) * 3600000);
        let h = d.getUTCHours(), m = d.getUTCMinutes();
        const pad2 = x => (x < 10 ? '0' : '') + x;
        if (cfg.clock24) return pad2(h) + ':' + pad2(m);
        const suf = h < 12 ? 'ص' : 'م';
        h = h % 12 || 12;
        return h + ':' + pad2(m) + ' ' + suf;
      };
      const next = PrayerLib.buildPrayerSchedule(pref, clock, now, 0).find(entry => entry.timeMs > now);
      const nextKey = next ? next.key : '', nextTime = next ? next.timeMs : 0;
      const nameFor = key => key === 'dhuhr' && isFri ? 'الجمعة' : PRAYER_NAMES_AR[key];
      const nextName = nameFor(nextKey) || '';
      const rows = PRAYER_INDICES.map(([key, idx]) => {
        const timeMs = next && nextKey === key ? nextTime : T0[idx];
        return { key, name: nameFor(key), time: fmtHm(timeMs), ms: Math.trunc(timeMs),
          next: nextKey === key && timeMs === nextTime, past: timeMs <= now };
      });
      return { city: cl.ar || cl.en || '', hijri: hijriStr, nextKey, nextName, nextTime: Math.trunc(nextTime), rows };
    } catch (_) { return null; }
  }
  function refreshBacklightBg() {
    if (backlightRefreshPending || !hasLuna) return backlightRefreshPending || Promise.resolve(cachedBacklight);
    backlightRefreshPending = lunaCall('luna://com.webos.settingsservice/getSystemSettings', { category: 'picture', keys: ['backlight'] })
      .then(r => {
        const v = Number(r && r.settings && r.settings.backlight);
        if (Number.isFinite(v)) {
          cachedBacklight = Math.max(0, Math.min(100, Math.round(v)));
          cachedBacklightAt = Date.now();
          DisplayCtrl.noteBacklight(cachedBacklight);
        }
        return cachedBacklight;
      })
      .catch(() => cachedBacklight)
      .then(val => { backlightRefreshPending = null; return val; });
    return backlightRefreshPending;
  }
  async function getBacklightCached() {
    if (!hasLuna) return cachedBacklight != null ? cachedBacklight : 50;
    const now = Date.now();
    if (cachedBacklight != null) {
      if (now - cachedBacklightAt >= 15000) refreshBacklightBg();
      return cachedBacklight;
    }
    await refreshBacklightBg();
    return cachedBacklight != null ? cachedBacklight : 50;
  }
  async function state() {
    const [vol, backlight, diskMb] = await Promise.all([getVolume(), getBacklightCached(), getFreeDiskMBAsync(cacheDir)]);
    const displayStatus = DisplayCtrl.getStatus();
    const powerState = displayStatus.powerState;
    const aud = TvMedia.status();
    const om = OfflineMushafCtrl.status();
    const ot = OfflineTafsirCtrl.status();
    const totalMb = Math.floor(os.totalmem() / 1048576);
    const freeMb = Math.floor(os.freemem() / 1048576);
    const media = aud.state;
    // An expired page title must never become a control for the native player.
    const pageRef = SleepCtrl.pageRef();
    const reportedTrack = launcher.pagePlayback && !pageRef ? null : launcher.nowPlaying;
    const np = media.playing || media.paused
      ? Object.assign({ title: media.isAdhan ? 'الأذان' : 'تلاوة جارية', reciter: '' }, reportedTrack,
        { playing: media.playing, paused: media.paused, live: media.isLive })
      : reportedTrack;
    const currentSettings = settings();
    const qiblaDeg = qiblaFor(currentSettings);
    // A connected launcher can stay idle across prayer boundaries, including the last row of the day.
    const reported = TvMedia.launcherCount() ? launcher.prayers : null;
    const prayers = reported && Number(reported.nextTime) > Date.now() ? reported :
      computeLocalPrayers(currentSettings) || reported;
    const prayersNow = prayers && Object.assign({}, prayers, { qiblaDeg });
    return {
      ok: true,
      roomName: fleet.roomName,
      tv: Object.assign(self(), { deviceId: CustomCtrl.getDeviceId(), version: COMPANION_VERSION }),
      audio: aud,
      nowPlaying: np,
      pageRef,
      display: Object.assign({}, displayStatus, { backlight, powerState }),
      backlight,
      powerState,
      sleep: SleepCtrl.remoteStatus(),
      volume: Object.assign({ level: vol.volume, muted: vol.muteStatus }, vol),
      launcher: { room: launcher.room, nowPlaying: reportedTrack, prayers: prayersNow, mushaf: launcher.mushaf || null, reading: launcher.reading || null, connected: TvMedia.launcherCount() > 0 },
      prayers: prayersNow,
      qiblaDeg,
      mushaf: launcher.mushaf || null,
      reading: launcher.reading || null,
      settings: currentSettings,
      safePinSet: SettingsMirrorCtrl.hasPin(),
      power: PowerSaverCtrl.getConfig(),
      catalog: launcher.catalog,
      health: {
        freeMemMB: freeMb, totalMemMB: totalMb,
        ramUsedMb: Math.max(0, totalMb - freeMb), ramTotalMb: totalMb,
        freeDiskMB: diskMb, freeDiskMb: diskMb,
        uptimeSec: Math.floor(os.uptime()),
        mushafPages: om.cachedPages || 0,
        tafsirSurahs: ot.cachedSurahs || 0,
        tafsirDownloading: !!ot.running,
        offlineMushaf: om, offlineTafsir: ot
      }
    };
  }
  const ALLOWED_KEYS = new Set([
    'UP','DOWN','LEFT','RIGHT','ENTER','BACK','HOME','MENU','EXIT',
    'VOLUMEUP','VOLUMEDOWN','MUTE','CHANNELUP','CHANNELDOWN',
    'PLAY','PAUSE','STOP','REWIND','FASTFORWARD',
    'RED','GREEN','YELLOW','BLUE','INFO','GUIDE','LIST','CC','ASTERISK','DASH',
    '0','1','2','3','4','5','6','7','8','9'
  ]);
  const KEY_FAST_FIELDS = new Set(['action', 'name', 'key', 'payload']);
  const PTR_FAST_FIELDS = new Set(['action', 'type', 'dx', 'dy', 'payload']);
  let netSockPath = null;
  let pointerSock = null;
  let pointerConnecting = null;
  function framePointerPacket(str) {
    const body = Buffer.from(str, 'utf8');
    const out = Buffer.allocUnsafe(4 + body.length);
    out.writeUInt32BE(body.length, 0);
    body.copy(out, 4);
    return out;
  }
  async function getPointerSock() {
    if (pointerSock && !pointerSock.destroyed && pointerSock.writable) return pointerSock;
    if (pointerConnecting) return pointerConnecting;
    pointerConnecting = (async () => {
      if (!netSockPath) {
        const info = await lunaCall('luna://com.webos.service.networkinput/getPointerInputSocket', {}).catch(() => null);
        netSockPath = (info && info.socketPath) || '/tmp/netinput.pointer.sock';
      }
      return new Promise((resolve, reject) => {
        let done = false;
        const sock = net.createConnection(netSockPath);
        const timer = setTimeout(() => {
          if (!done) { done = true; try { sock.destroy(); } catch (_) {} netSockPath = null; reject(new Error('netinput timeout')); }
        }, 1800);
        sock.on('connect', () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          sock.setNoDelay(true);
          pointerSock = sock;
          resolve(sock);
        });
        sock.on('error', (err) => {
          if (pointerSock === sock) pointerSock = null;
          if (!done) { done = true; clearTimeout(timer); netSockPath = null; reject(err); }
        });
        sock.on('close', () => { if (pointerSock === sock) pointerSock = null; });
      });
    })();
    try { return await pointerConnecting; } finally { pointerConnecting = null; }
  }
  async function writePointerFrame(pkt) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const sock = await getPointerSock();
        await new Promise((res, rej) => sock.write(framePointerPacket(pkt), (err) => err ? rej(err) : res()));
        return;
      } catch (err) {
        if (pointerSock) { try { pointerSock.destroy(); } catch (_) {} pointerSock = null; }
        if (attempt === 1) throw err;
      }
    }
  }
  async function sendTvKey(rawName) {
    const name = String(rawName || '').toUpperCase().trim();
    if (!ALLOWED_KEYS.has(name)) fail(400, 'Invalid remote key');
    if (!hasLuna) return { ok: true, simulated: true, key: name };
    await writePointerFrame('type:button\nname:' + name + '\n\n');
    return { ok: true, key: name };
  }
  async function sendTvPointer(payload) {
    if (!hasLuna) return { ok: true, simulated: true };
    const type = String(payload.type || 'move');
    if (type === 'click') {
      await writePointerFrame('type:click\n\n');
    } else if (type === 'scroll') {
      const dx = Math.max(-200, Math.min(200, Math.round(Number(payload.dx) || 0)));
      const dy = Math.max(-200, Math.min(200, Math.round(Number(payload.dy) || 0)));
      await writePointerFrame('type:scroll\ndx:' + dx + '\ndy:' + dy + '\n\n');
    } else {
      const dx = Math.max(-250, Math.min(250, Math.round(Number(payload.dx) || 0)));
      const dy = Math.max(-250, Math.min(250, Math.round(Number(payload.dy) || 0)));
      await writePointerFrame('type:move\ndx:' + dx + '\ndy:' + dy + '\ndown:0\n\n');
    }
    return { ok: true, type };
  }
  async function action(body, req) {
    await authorizeAction(req, body);
    const act = body && body.action;
    if (act !== 'adhan-test') PowerSaverCtrl.markActivity(act === 'launch' ? 'studio-launch' : 'studio-command');
    if (act === 'safe-mode') {
      const enabled = (body.payload || body).enabled;
      await SettingsMirrorCtrl.save({ safeMode: enabled }, req, true);
      return TvMedia.sendCommand('safe-mode', { enabled });
    }
    if (act === 'key') {
      const src = objectBody(body.payload || body);
      const safeKeys = Object.keys(src).every(k => KEY_FAST_FIELDS.has(k));
      const rawName = src.name !== undefined ? src.name : src.key;
      if (safeKeys && typeof rawName === 'string') {
        const name = rawName.toUpperCase().trim();
        if (ALLOWED_KEYS.has(name)) return sendTvKey(name);
      }
    } else if (act === 'pointer') {
      const src = objectBody(body.payload || body);
      const safeKeys = Object.keys(src).every(k => PTR_FAST_FIELDS.has(k));
      const rawType = src.type === undefined ? 'move' : src.type;
      if (safeKeys && (rawType === 'move' || rawType === 'click' || rawType === 'scroll')) {
        const dxOk = src.dx === undefined || (typeof src.dx === 'number' && Number.isFinite(src.dx));
        const dyOk = src.dy === undefined || (typeof src.dy === 'number' && Number.isFinite(src.dy));
        if (dxOk && dyOk) {
          return sendTvPointer({ type: rawType, dx: src.dx || 0, dy: src.dy || 0 });
        }
      }
    }
    const { action, ...fields } = body;
    const payload = stripSecrets(objectBody(body.payload || fields));
    if (BLOCKED_AUDIO_RE.test(JSON.stringify(payload))) fail(400, 'Unsupported media');
    if ('pageRef' in payload) {
      if (action === 'pause' || action === 'resume' || action === 'stop' || action === 'end_of_surah') {
        const command = action === 'resume' ? 'play' : action === 'end_of_surah' ? 'sleep' : action;
        return SleepCtrl.controlPage(payload.pageRef, command);
      }
      fail(400, 'Unsupported playback action');
    }
    switch (action) {
      case 'togglePlay': case 'toggle': case 'pause': case 'resume': {
        const playing = TvMedia.status().state.playing;
        const pause = action === 'pause' || (action !== 'resume' && playing);
        const result = await (pause ? TvMedia.handlePause() : TvMedia.handleResume());
        const state = TvMedia.status().state;
        return Object.assign({}, result, { state, playing: state.playing, paused: state.paused });
      }
      case 'stop': return TvMedia.handleStop();
      case 'display': return DisplayCtrl.setStep(payload.step);
      case 'sleep': case 'sleep-after-track': case 'endOfSurah': case 'end_of_surah': {
        const sleep = SleepCtrl.set(action === 'sleep' ? payload : { endOfSurah: true }, true);
        if (sleep.endOfSurah && !hasPcmAudio) await TvMedia.sendCommand('sleep-after-track', payload);
        return sleep;
      }
      case 'volume': {
        const result = await setVolume(payload);
        AdhanCtrl.noteVolume(result.level);
        return result;
      }
      case 'adhan-test': return AdhanCtrl.play(payload.id, payload.prayer, req);
      case 'key': return sendTvKey(payload.name || payload.key);
      case 'pointer': return sendTvPointer(payload);
      case 'backlight': {
        const val = Math.max(0, Math.min(100, Math.round(Number(payload.value))));
        if (!Number.isFinite(val)) fail(400, 'Invalid backlight');
        if (!hasLuna) { cachedBacklight = val; return { ok: true, simulated: true, value: val }; }
        const result = await lunaCall('luna://com.webos.settingsservice/setSystemSettings', {
          category: 'picture',
          settings: { backlight: String(val) }
        });
        if (!result || result.returnValue !== true) fail(502, 'TV rejected backlight change');
        cachedBacklight = val; cachedBacklightAt = Date.now();
        DisplayCtrl.noteBacklight(val, true);
        return { ok: true, value: val };
      }
      case 'open-channel': {
        if (!hasLuna) return { ok: true, simulated: true };
        let chId = String(payload.channelId || '').trim();
        const chNum = String(payload.channelNumber || payload.number || '').trim();
        const chName = String(payload.channelName || payload.name || '').trim();
        if (!chId && (chNum || chName)) {
          const list = await CustomCtrl.fetchLiveTvChannels(false, { requireFresh: true });
          const found = CustomCtrl.matchTvChannel(list, chName ? [chName] : [], chNum);
          if (found && found.id) chId = found.id;
        }
        const args = chId ? { channelId: chId } : (chNum ? { channelNumber: chNum } : null);
        if (!args) fail(400, 'Missing channelId or channelNumber');
        await lunaCall('luna://com.webos.service.apiadapter/tv/openChannel', args);
        return { ok: true, channelId: chId, channelNumber: chNum };
      }
      case 'launch': {
        const appId = String(payload.appId || '').trim();
        if (!/^[a-zA-Z0-9._-]{2,80}$/.test(appId)) fail(400, 'Invalid appId');
        if (!hasLuna) return { ok: true, simulated: true, appId };
        await lunaCall('luna://com.webos.applicationManager/launch', { id: appId });
        return { ok: true, appId };
      }
      case 'power-off': {
        if (!hasLuna) return { ok: true, simulated: true };
        await lunaCall('luna://com.webos.service.tvpower/power/powerOff', { reason: 'remoteKey' }).catch(() =>
          lunaCall('luna://com.webos.service.tvpower/power/turnOffScreen', { standbyMode: 'active' })
        );
        return { ok: true };
      }
      case 'power-on': {
        if (!hasLuna) return { ok: true, simulated: true };
        await lunaCall('luna://com.webos.service.tvpower/power/powerOn', { reason: 'remoteKey' }).catch(() => {});
        await lunaCall('luna://com.webos.service.tvpower/power/turnOnScreen', {}).catch(() => {});
        return { ok: true };
      }
      case 'ime-text': {
        const text = String(payload.text || '').slice(0, 200);
        if (!hasLuna) return { ok: true, simulated: true };
        if (text) await lunaCall('luna://com.webos.service.ime/insertText', { text, replace: 0 }).catch(() => {});
        if (payload.enter) await lunaCall('luna://com.webos.service.ime/sendEnterKey', {}).catch(() => {});
        return { ok: true };
      }
      case 'readingOpen': case 'readingClose': case 'readingNext': case 'readingPrev':
      case 'readingToggleAuto': case 'readingSetPalette': case 'readingToggleFav': case 'readingSetBook':
      case 'room': case 'next-room': case 'play-surah': case 'play-radio':
      case 'mushaf-jump': case 'mushaf-tafsir': case 'mushaf-play': case 'adhkar-open': case 'open-qibla': {
        if (action === 'readingSetPalette') {
          if (payload.palette === undefined) payload.palette = payload.value;
          if (!['auto', 'parchment', 'night'].includes(payload.palette)) fail(400, 'Invalid reading palette');
        }
        return TvMedia.sendCommand(action, payload);
      }
      default: fail(400, 'Unknown remote action');
    }
  }
  async function update(body) {
    PowerSaverCtrl.markActivity('studio-settings');
    const patch = 'patch' in body ? cleanPatch(body.patch) : {};
    if ('power' in body) await PowerSaverCtrl.updateConfig(objectBody(body.power));
    if (Object.keys(patch).length) await enqueue(patch);
    return { ok: true, rev: pending.rev, delivered: TvMedia.launcherCount() > 0, adhan: patch.adhan, power: PowerSaverCtrl.getConfig() };
  }
  function subset(obj, allowed) {
    const out = {};
    for (const key of allowed) if (Object.prototype.hasOwnProperty.call(obj, key)) out[key] = obj[key];
    return out;
  }
  const syncFile = 'fleet-undo.json';
  const prefNames = ['hidden','pinned','hiddenPlaylists','pinnedPlaylists'];
  const unionFields = new Set([...prefNames, 'favoriteIds', 'doneJuz', 'customSheikhs', 'customChannels',
    'customRadios', 'hiddenSheikhs', 'hiddenChannels', 'hiddenRadios']);
  const customFields = ['customSheikhs','hiddenSheikhs','customRadios','hiddenRadios','customChannels',
    'hiddenChannels','channelGuideOrder','skippedChannelNumbers','activePreset','scholarPrefs'];
  function transferableCustom(value) {
    const out = subset(value, customFields);
    if (out.activePreset) out.activePreset = subset(out.activePreset, ['id','nameAr','nameEn','appliedAt','matchedCount']);
    if (out.scholarPrefs) out.scholarPrefs = subset(out.scholarPrefs, prefNames);
    return out;
  }
  async function exportSync(selected) {
    const groups = {};
    const cfg = settings();
    for (const k of (selected || '1,2,3,4').split(',')) {
      if (k === '3') {
        const prefs = await ScholarProgress.preferences();
        groups[k] = Object.assign(transferableCustom(CustomCtrl.get()), { scholarPrefs: Object.fromEntries(prefNames.map(n => [n, prefs[n] || []])) });
      } else if (Object.prototype.hasOwnProperty.call(keys,k)) groups[k] = subset(cfg, keys[k]);
    }
    // The stamp is this TV's edit time, not a setting: the receiving TV stamps its own.
    if (groups[5] && groups[5].adhan) {
      groups[5].adhan = Object.assign({}, groups[5].adhan);
      delete groups[5].adhan.updatedAt;
    }
    return { ok: true, syncVersion: 2, from: { id: fleet.id, roomName: fleet.roomName }, groups };
  }
  function combine(local, incoming) {
    const id = v => typeof v === 'object' && v ? v.id || v.channelId || JSON.stringify(v) : v;
    const seen = new Set();
    return local.concat(incoming).filter(value => {
      const key = id(value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  function mergeGroup(local, incoming) {
    const next = Object.assign({}, local, incoming);
    for (const k of Object.keys(incoming)) {
      if (unionFields.has(k) && Array.isArray(incoming[k])) next[k] = combine(Array.isArray(local[k]) ? local[k] : [], incoming[k]);
    }
    return next;
  }
  async function applyGroups(groups, removed = [], source = 'fleet-sync') {
    const patch = {};
    for (const k of ['1','2','4','5']) if (groups[k]) Object.assign(patch, subset(groups[k], keys[k]));
    const clean = cleanPatch(patch);
    if (groups[3]) {
      if (groups[3].scholarPrefs) await ScholarProgress.preferences(groups[3].scholarPrefs);
      await CustomCtrl.save(groups[3]);
    }
    if (Object.keys(clean).length || removed.length) await enqueue(clean, removed, source);
  }
  function importSync(body) {
    return enqueueFleetOp(async () => {
      if (body.undo === true) {
        const saved = readStored(syncFile, null);
        if (!saved) fail(404, 'No sync to undo');
        await applyGroups(saved.groups, saved.removed, 'fleet-undo');
        await persist(syncFile, 'null');
        return { ok: true, undone: true, applied: Object.keys(saved.groups) };
      }
      const incoming = stripSecrets(objectBody(body.groups));
      const applied = Object.keys(incoming);
      if (body.mode !== undefined && !['merge','replace'].includes(body.mode)) fail(400, 'Invalid sync mode');
      if (!applied.length || applied.some(k => !['1','2','3','4','5'].includes(k))) fail(400, 'Invalid sync group');
      if ('5' in incoming && body.includeAdhan !== true) fail(400, 'Explicit Adhan opt-in required');
      const local = (await exportSync(applied.join(','))).groups;
      // Local snapshots (including undo) retain the device's own restore pointer.
      if (local[3] && local[3].activePreset) local[3].activePreset = CustomCtrl.get().activePreset;
      const replace = body.mode === 'replace';
      const groups = {}, diff = {}, removed = [];
      for (const k of applied) {
        const src = objectBody(incoming[k]);
        const fields = k === '3' ? transferableCustom(src) : subset(src, keys[k]);
        if (k === '5' && fields.adhan && typeof fields.adhan === 'object') {
          fields.adhan = Object.assign({}, fields.adhan);
          delete fields.adhan.updatedAt;
        }
        const dst = local[k];
        groups[k] = replace ? Object.assign({}, dst, fields) : mergeGroup(dst, fields);
        if (k === '3' && fields.scholarPrefs && !replace)
          groups[k].scholarPrefs = mergeGroup(dst.scholarPrefs, fields.scholarPrefs);
        if (k === '4' && fields.khatmah && !replace) {
          const kh = mergeGroup(dst.khatmah || {}, fields.khatmah);
          if (Array.isArray(kh.doneJuz)) kh.doneJuz.sort((a,b) => a-b);
          groups[k].khatmah = kh;
        }
        diff[k] = Object.keys(fields).filter(name => JSON.stringify(dst[name]) !== JSON.stringify(groups[k][name]));
        if (k !== '3') for (const name of Object.keys(fields)) if (!(name in dst)) removed.push(name);
      }
      const revision = crypto.createHash('sha256').update(JSON.stringify([fleet.id, local, groups, replace])).digest('hex');
      if (body.preview === true) return { ok: true, preview: true, revision, diff };
      if (body.revision !== revision) fail(409, 'Preview sync again before applying.');
      await persist(syncFile, JSON.stringify({ at: Date.now(), groups: local, removed }));
      try { await applyGroups(groups); }
      catch (err) { await applyGroups(local, removed, 'fleet-rollback').catch(() => {}); throw err; }
      return { ok: true, applied, canUndo: true };
    });
  }
  function prewarmPointer() {
    if (hasLuna) getPointerSock().catch(() => {});
  }
  function shutdown() {
    if (pointerSock) {
      try { pointerSock.destroy(); } catch (_) {}
      pointerSock = null;
    }
  }
  return { getRoomName: () => fleet.roomName, peers, updatePeers, settings, pendingEvent, pendingAdhan, supersedePendingAdhan, report, state, browserSurahActive, action, update, exportSync, importSync, wake: (b) => sendWakeOnLan(b.mac, b.ip), prewarmPointer, shutdown };
})();

const mobileAssetCache = new Map();
const mobileAssetsDir = path.join(__dirname, 'mobile-assets');
const MOBILE_ASSET_RE = /^[a-zA-Z0-9._-]+\.(?:webp|png|svg|woff2)$/;
let mobileAssetWatcher = null;
let mobileAssetDebounce = null;
const mobileAssetDirty = new Set();
let mobileAssetClearAll = false;

async function loadMobileAsset(fn, force) {
  const fp = path.join(mobileAssetsDir, fn);
  let st;
  try {
    st = await fsp.stat(fp);
    if (!st.isFile()) fail(404, 'Asset not found');
  } catch (err) {
    mobileAssetCache.delete(fn);
    if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) fail(404, 'Asset not found');
    throw err;
  }
  const hit = mobileAssetCache.get(fn);
  if (!force && hit && hit.ino === st.ino && hit.mtimeMs === st.mtimeMs && hit.size === st.size) {
    hit.checkedAt = Date.now();
    return hit;
  }
  let raw;
  try {
    raw = await fsp.readFile(fp);
  } catch (err) {
    mobileAssetCache.delete(fn);
    if (err && err.code === 'ENOENT') fail(404, 'Asset not found');
    throw err;
  }
  const contentType = fn.endsWith('.png') ? 'image/png' : fn.endsWith('.svg') ? 'image/svg+xml' :
    fn.endsWith('.woff2') ? 'font/woff2' : 'image/webp';
  const etag = sha1Etag(raw);
  const gz = fn.endsWith('.svg') ? await gzipAsync(raw, 6).catch(() => null) : null;
  const entry = { raw, gz, contentType, etag, ino: st.ino, mtimeMs: st.mtimeMs, size: st.size, checkedAt: Date.now() };
  mobileAssetCache.set(fn, entry);
  return entry;
}

async function getMobileAsset(fn) {
  const hit = mobileAssetCache.get(fn);
  if (hit) {
    if (Date.now() - hit.checkedAt <= 2000 && mobileAssetWatcher) return hit;
    return loadMobileAsset(fn, false);
  }
  return loadMobileAsset(fn, true);
}

async function warmMobileAssets() {
  try {
    const names = await fsp.readdir(mobileAssetsDir);
    await Promise.all(names
      .filter(fn => MOBILE_ASSET_RE.test(fn))
      .map(fn => loadMobileAsset(fn, true).catch(() => {})));
  } catch (_) {}
}

function startMobileAssetWatch() {
  if (mobileAssetWatcher) return;
  try {
    if (!fs.existsSync(mobileAssetsDir)) return;
    mobileAssetWatcher = fs.watch(mobileAssetsDir, { persistent: false }, (_evt, filename) => {
      if (filename) {
        const fn = String(filename);
        mobileAssetCache.delete(fn);
        if (MOBILE_ASSET_RE.test(fn)) mobileAssetDirty.add(fn);
      } else {
        mobileAssetCache.clear();
        mobileAssetClearAll = true;
      }
      if (mobileAssetDebounce) clearTimeout(mobileAssetDebounce);
      mobileAssetDebounce = setTimeout(() => {
        mobileAssetDebounce = null;
        if (mobileAssetClearAll) {
          mobileAssetClearAll = false;
          mobileAssetDirty.clear();
          warmMobileAssets().catch(() => {});
        } else {
          const list = Array.from(mobileAssetDirty);
          mobileAssetDirty.clear();
          for (const fn of list) loadMobileAsset(fn, true).catch(() => {});
        }
      }, 80);
      if (mobileAssetDebounce.unref) mobileAssetDebounce.unref();
    });
    mobileAssetWatcher.on('error', () => {
      try { mobileAssetWatcher.close(); } catch (_) {}
      mobileAssetWatcher = null;
    });
  } catch (_) {
    mobileAssetWatcher = null;
  }
}

function shutdownMobileAssetWatch() {
  if (mobileAssetDebounce) { clearTimeout(mobileAssetDebounce); mobileAssetDebounce = null; }
  if (mobileAssetWatcher) { try { mobileAssetWatcher.close(); } catch (_) {} mobileAssetWatcher = null; }
}

const remoteApk = 'Islamic-TV-Remote.apk';
let remoteMetadata;

async function remoteApkPath() {
  const deployed = path.join(__dirname, remoteApk);
  try { await fsp.access(deployed); return deployed; }
  catch (_) { return path.join(__dirname, '..', 'dist', remoteApk); }
}

// Read the root manifest attributes from AAPT's binary XML, including legacy APKs.
// No Java/Android SDK or separately deployed metadata file is needed on the TV.
function apkVersion(xml) {
  const u16 = i => xml.readUInt16LE(i), u32 = i => xml.readUInt32LE(i);
  if (u16(0) !== 3 || u32(4) !== xml.length) throw new Error('Invalid binary manifest');
  let stringAt;
  for (let pos = u16(2); pos < xml.length;) {
    const type = u16(pos), header = u16(pos + 2), size = u32(pos + 4);
    if (header < 8 || size < header || pos + size > xml.length) throw new Error('Invalid XML chunk');
    if (type === 1) {
      const pool = pos, utf8 = u32(pool + 16) & 256;
      const strings = pool + u32(pool + 20);
      stringAt = index => {
        if (index >= u32(pool + 8)) throw new Error('Invalid string index');
        let at = strings + u32(pool + header + index * 4);
        if (utf8) {
          at += xml[at] & 128 ? 2 : 1;
          const length = xml[at] & 128 ? xml.readUInt16BE(at) & 32767 : xml[at];
          at += xml[at] & 128 ? 2 : 1;
          return xml.toString('utf8', at, at + length);
        }
        const length = u16(at);
        if (length >= 32768) throw new Error('Oversized manifest string');
        return xml.toString('utf16le', at + 2, at + 2 + length * 2);
      };
    } else if (type === 0x102 && stringAt) {
      const root = pos + header;
      if (stringAt(u32(root + 4)) !== 'manifest') break;
      let apkVersionCode, apkVersionName, packageName;
      const stride = u16(root + 10), count = u16(root + 12);
      if (stride < 20 || count > 256) break;
      for (let i = 0; i < count; i++) {
        const attr = root + u16(root + 8) + i * stride;
        const name = stringAt(u32(attr + 4)), value = u32(attr + 16);
        if (name === 'versionCode' && xml[attr + 15] === 16) apkVersionCode = value;
        if (name === 'versionName' && xml[attr + 15] === 3) apkVersionName = stringAt(value);
        if (name === 'package' && xml[attr + 15] === 3) packageName = stringAt(value);
      }
      if (packageName === 'com.islamic.tv.remote' && apkVersionCode && apkVersionName)
        return { apkVersionCode, apkVersionName };
      break;
    }
    pos += size;
  }
  throw new Error('Invalid Remote APK metadata');
}

async function mobileVersion() {
  const info = { ok: true, uiVersion: COMPANION_VERSION, hasApk: false,
    apkVersionCode: null, apkVersionName: null, apkUrl: null };
  try {
    const file = await remoteApkPath();
    const stat = await fsp.stat(file);
    if (!stat.isFile() || stat.size > 10 * 1024 * 1024) return info;
    const key = [file, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(':');
    if (!remoteMetadata || remoteMetadata.key !== key) {
      const data = await fsp.readFile(file);
      let version;
      await OtaCtrl.readZip(data, (name, bytes) => {
        if (name === 'AndroidManifest.xml') version = apkVersion(bytes);
      });
      if (!version) return info;
      remoteMetadata = { key, version };
    }
    return Object.assign(info, remoteMetadata.version, { hasApk: true, apkUrl: '/api/mobile/apk' });
  } catch (_) { return info; }
}

const usbTypes = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const usbSecret = crypto.randomBytes(32);
let usbIndex = new Map(), usbScan;

// webOS is Linux. Walk relative to open directory descriptors so even a concurrent
// rename or symlink swap cannot redirect a scan or stream outside the USB tree.
async function usbOpen(parent, name, directory) {
  const flags = fs.constants;
  if (!flags.O_NOFOLLOW || !flags.O_DIRECTORY || !name || /[\\/\x00-\x1f]/.test(name) ||
      name.startsWith('.') || (!parent && name !== 'media')) throw new Error('Unsafe USB path');
  const base = parent ? '/proc/self/fd/' + parent.fd : '';
  return fsp.open(base + '/' + name, flags.O_RDONLY | flags.O_NOFOLLOW |
    (directory ? flags.O_DIRECTORY : flags.O_NONBLOCK));
}

function usbSurah(stem) {
  stem = stem.replace(/\.(?:mp3|m4a|ogg|wav)$/i, '');
  if (/(juz|jozz|para|part|hizb|hezb|page|صفحة|جزء|حزب|ربع)/i.test(stem)) return 0;
  const clean = stem.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/(^|\D)(?:\d{2,3}\s*k(?:bps|bit\/s)?|(?:1[34]|19|20)\d{2})(?=$|[^a-z0-9])/gi, '$1 ');
  const digits = clean.match(/(?:^|\D)(\d{1,3})(?!\d)/);
  if (digits && Number(digits[1]) >= 1 && Number(digits[1]) <= 114) return Number(digits[1]);
  const norm = s => String(s || '').toLowerCase().replace(/[ً-ٟـ]/g, '').replace(/[أإآ]/g,'ا')
    .replace(/^(?:سورة|surah|sura)[ _.-]+/, '').replace(/[\s_.'’()-]+/g,'');
  const name = norm(clean);
  const chapter = name && data.SURAHS.find(row => norm(row.name) === name || norm(row.en) === name);
  return chapter ? chapter.num : 0;
}

let usbErrors = 0;
async function scanUsb() {
  const found = new Map();
  let budget = 12000, errors = 0;
  async function walk(parent, parts) {
    const dir = await fsp.readdir('/proc/self/fd/' + parent.fd, { withFileTypes: true });
    for (const entry of dir) {
      if (--budget < 0 || found.size >= 2048) break;
      const name = entry.name;
      if (name.startsWith('.') || entry.isSymbolicLink() || (!parts.length && !name.startsWith('usb'))) continue;
      const folder = entry.isDirectory();
      const ext = path.extname(name);
      const mime = usbTypes[ext.toLowerCase()];
      if (folder ? parts.length >= 8 : !parts.length || !entry.isFile() || !mime) continue;
      const surah = !folder && usbSurah(name.slice(0, -ext.length));
      if (BLOCKED_AUDIO_RE.test(name)) continue;
      let handle;
      try {
        handle = await usbOpen(parent, name, folder);
        const names = parts.concat(name);
        if (folder) await walk(handle, names);
        else {
          const stat = await handle.stat();
          if (!stat.isFile() || stat.size <= 0) continue;
          const id = crypto.createHmac('sha256', usbSecret)
            .update(JSON.stringify([names, stat.dev, stat.ino, stat.size, stat.mtimeMs])).digest('hex');
          const file = { id, name, folder: parts.join('/'), reciter: parts.length > 1 ? parts[parts.length - 1] : '',
            classified: !!surah, size: stat.size, surah, url: '/api/usb-quran/stream?f=' + id };
          found.set(id, { names, file, mime, stat });
        }
      } catch (_) { errors++; }
      finally { if (handle) await handle.close(); }
    }
  }
  let media;
  try {
    media = await usbOpen(null, 'media', true);
    await walk(media, []);
  } catch (err) { if (err.code !== 'ENOENT') errors++; }
  finally { if (media) await media.close(); }
  usbIndex = found;
  usbErrors = errors;
}

async function usbFiles() {
  if (!usbScan) usbScan = scanUsb().finally(() => { usbScan = null; });
  await usbScan;
  if (!usbIndex.size && usbErrors) fail(503, 'USB media could not be read');
  return { ok: true, errors: usbErrors, empty: !usbIndex.size, files: Array.from(usbIndex.values(), item => item.file)
    .sort((a, b) => a.surah - b.surah || a.name.localeCompare(b.name)) };
}

function usbTrack(id) {
  const item = typeof id === 'string' && /^[a-f0-9]{64}$/.test(id) && usbIndex.get(id);
  if (!item) fail(404, 'Unknown USB track');
  return item;
}

async function openUsbTrack(item) {
  let handle;
  try {
    handle = await usbOpen(null, 'media', true);
    for (let i = 0; i < item.names.length; i++) {
      const previous = handle;
      handle = await usbOpen(previous, item.names[i], i < item.names.length - 1);
      await previous.close();
    }
    const stat = await handle.stat();
    if (!stat.isFile() || ['dev', 'ino', 'size', 'mtimeMs'].some(k => stat[k] !== item.stat[k]))
      throw new Error('USB track changed');
    return handle;
  } catch (_) {
    if (handle) await handle.close().catch(() => {});
    fail(404, 'USB track unavailable');
  }
}

async function streamUsb(req, res, id) {
  const item = usbTrack(id);
  const handle = await openUsbTrack(item);
  const size = item.file.size;
  let start = 0, end = size - 1;
  const range = req.headers.range;
  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (m && m[1]) {
      start = Number(m[1]);
      if (m[2]) end = Math.min(end, Number(m[2]));
    } else if (m && m[2]) start = Math.max(0, size - Number(m[2]));
    else start = size;
    if (start > end) {
      await handle.close();
      res.setHeader('Content-Range', 'bytes */' + size);
      fail(416, 'Invalid byte range');
    }
    res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size);
  }
  // Keep one owner for the descriptor across Node 8 and Node 12+, which lack FileHandle.createReadStream.
  res.writeHead(range ? 206 : 200, { 'Content-Type': item.mime, 'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  const rs = fs.createReadStream(null, { fd: handle.fd, start, end, autoClose: false });
  let closed = false;
  const done = () => { if (!closed) { closed = true; handle.close().catch(() => {}); } };
  rs.once('close', done);
  rs.once('end', done);
  rs.once('error', () => { done(); try { res.end(); } catch (_) {} });
  res.once('close', () => { try { rs.destroy(); } catch (_) {} done(); });
  rs.pipe(res);
}

async function sendJson(req, res, payload) {
  const replacer = CustomCtrl.isLoopbackReq(req) ? undefined : (k, v) => k === 'safePin' ? undefined : v;
  const jsonStr = JSON.stringify(payload, replacer) || 'null';
  const buf = Buffer.from(jsonStr, 'utf8');
  if (buf.length > 1024 && acceptsGzip(req)) {
    try {
      const gz = await gzipAsync(buf, 4);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Origin, Accept-Encoding');
      res.setHeader('Content-Length', gz.length);
      return res.end(gz);
    } catch (_) {}
  }
  res.setHeader('Vary', 'Origin, Accept-Encoding');
  res.setHeader('Content-Length', buf.length);
  return res.end(buf);
}

function publicAudioField(key, value) {
  if (/url(s)?$|^(safePin|pinHash|error|userChoice)$/i.test(key) || (typeof value === 'string' && /https?:\/\//i.test(value))) return undefined;
  return value;
}

function allowedOrigin(origin, local, localAddress) {
  if (!origin) return true;
  if (origin === 'null' || origin === 'file://') return !!local;
  if (origin === 'https://appassets.androidplatform.net' || origin === 'https://appassets.islamic.tv') return !local;
  try {
    const u = new URL(origin);
    if (!['http:', 'https:'].includes(u.protocol) || origin !== u.origin) return false;
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
    // A page from another LAN host must not inherit the local launcher's PIN bypass.
    if (local && host !== String(localAddress || '').replace(/^::ffff:/, '')) return false;
    if (net.isIPv6(host)) return /^(f[cd]|fe[89ab])/.test(host);
    return net.isIPv4(host) && /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  } catch (_) { return false; }
}

// Anti-DNS-rebinding: a browser tricked into resolving an attacker's public name to this TV still sends that name
// as Host. Every real client addresses the companion by IP literal (phone app, studio QR link, desktop app, fleet
// peers) or by loopback (launcher, Glasshouse). Names that only the home network can resolve (single-label, the
// TV's own hostname, .local/.lan/.home and similar) are also kept, since no outside DNS can answer for them.
const LAN_DNS_SUFFIX_RE = /\.(?:local|lan|home|internal|intranet|localdomain|home\.arpa)$/;
function allowedHost(raw) {
  if (raw === undefined) return true; // HTTP/1.0 tools; every browser sends Host.
  const value = String(raw).trim().toLowerCase();
  const v6 = value.match(/^\[([0-9a-f:.]+)\](?::\d{1,5})?$/);
  if (v6) return net.isIPv6(v6[1]);
  if (net.isIPv6(value)) return true;
  const host = value.replace(/:\d{1,5}$/, '').replace(/\.$/, '');
  if (!host || !/^[a-z0-9.-]+$/.test(host)) return false;
  if (net.isIPv4(host) || host === 'localhost' || host.endsWith('.localhost')) return true;
  const own = String(os.hostname() || '').toLowerCase().replace(/\.$/, '');
  if (own && host === own) return true;
  if (!host.includes('.')) return true;
  return LAN_DNS_SUFFIX_RE.test(host);
}

const server = http.createServer(async (req,res) => {
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers','Content-Type, X-Studio-Pin, X-Parent-Pin');
  res.setHeader('Access-Control-Max-Age','7200');
  res.setHeader('Content-Type','application/json; charset=utf-8');
  try {
    if (!allowedHost(req.headers.host)) fail(403, 'Forbidden host');
    const origin = req.headers.origin;
    if (!allowedOrigin(origin, CustomCtrl.isLoopbackReq(req), req.socket.localAddress)) fail(403, 'Forbidden origin');
    if (origin) res.setHeader('Access-Control-Allow-Origin', origin);
    const target = new URL(req.url, 'http://localhost');
    const route = target.pathname;
    let result;
    let cacheControl = null;
    if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }
    if (req.method === 'POST') {
      if (/^\/api\/(?:power|sleep|display|screen|audio|adhan|offline|mushaf|youtube)\//.test(route)) {
        CustomCtrl.requirePin(req);
      }
      if (/^\/api\/(?:custom(?:$|\/resolve-youtube)|remote\/settings|fleet\/(?:sync|peers)|tv\/channels\/|channels\/presets\/|power\/(?:config|prayers)|youtube\/open|smarthome|system\/ota)/.test(route)) {
        CustomCtrl.requirePin(req);
        if (!(CustomCtrl.isLoopbackReq(req) && route === '/api/power/prayers')) await requireParent(req);
      }
    }
    if (req.method === 'GET' && route === '/api/audio/events') {
      return TvMedia.handleEvents(req, res, target.searchParams.get('role') || target.searchParams.get('client'),
        target.searchParams.get('launcherRev'));
    }
    if (route === '/api/scholars/catalog' && req.method === 'GET') {
      result = await ScholarCatalog(target.searchParams.get('id'));
    } else if (route === '/api/heweny/progress' || route === '/api/scholars/progress') {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = await ScholarProgress(req, route === '/api/heweny/progress', target.searchParams.get('scholarId'));
    } else if (route.startsWith('/api/tv/channels/')) {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = await Satellite.handle(req, route.slice('/api/tv/channels/'.length));
    } else if (route === '/api/channels/presets' && req.method === 'GET') {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = await ChannelPresetCtrl.listPresets();
    } else if (route === '/api/channels/presets/preview' && req.method === 'POST') {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = await ChannelPresetCtrl.preview(objectBody(await readBody(req, 512 * 1024)));
    } else if (route === '/api/channels/presets/apply' && req.method === 'POST') {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = await ChannelPresetCtrl.apply(objectBody(await readBody(req, 512 * 1024)));
    } else if (route === '/api/channels/presets/restore' && req.method === 'POST') {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = await ChannelPresetCtrl.restore(objectBody(await readBody(req, 65536)));
    } else if (route === '/api/remote/report' && req.method === 'POST') {
      if (!CustomCtrl.isLoopbackReq(req)) fail(403, 'Loopback only');
      result = await RemoteCtrl.report(objectBody(await readBody(req, 262144)));
    } else if (route.startsWith('/api/pair/')) {
      res.setHeader('Cache-Control', 'no-store');
      if (route === '/api/pair/request' && req.method === 'POST') result = await CustomCtrl.requestPair(req, objectBody(await readBody(req, 1024)));
      else if (route === '/api/pair/status' && req.method === 'GET') result = CustomCtrl.pairStatus(req, target.searchParams.get('ticket'));
      else if (route === '/api/pair/decide' && req.method === 'POST') result = CustomCtrl.decidePair(req, objectBody(await readBody(req, 1024)));
      else if (route === '/api/pair/prove' && req.method === 'GET') result = CustomCtrl.provePair(req, target.searchParams.get('nonce'));
      else if (route === '/api/pair/auto' && req.method === 'GET') { CustomCtrl.requirePin(req); result = { ok: true, auto: CustomCtrl.pairAuto() }; }
      else if (route === '/api/pair/auto' && req.method === 'POST') { CustomCtrl.requirePin(req); await requireParent(req); result = await CustomCtrl.setPairAuto(objectBody(await readBody(req, 1024))); }
      else if (route === '/api/pair/key' && req.method === 'GET') { CustomCtrl.requirePin(req); result = { ok: true, key: CustomCtrl.pairKey() }; }
      else fail(404, 'Route not found');
    } else if (route === '/api/remote/pair-prompt' && req.method === 'POST') {
      result = await CustomCtrl.showPinOnTv(req);
    } else if (route === '/api/fleet/peers' && req.method === 'GET') {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = RemoteCtrl.peers();
    } else if (route.startsWith('/api/remote/') || route.startsWith('/api/fleet/')) {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      if (req.method === 'GET') {
        if (route === '/api/remote/state') {
          result = await RemoteCtrl.state();
          if (target.searchParams.get('progress') === '1') result.scholarProgress = await ScholarProgress.resume();
        }
        else if (route === '/api/remote/settings') result = { ok: true, settings: RemoteCtrl.settings(), power: PowerSaverCtrl.getConfig() };
        else if (route === '/api/fleet/sync') result = await RemoteCtrl.exportSync(target.searchParams.get('groups'));
        else fail(404, 'Route not found');
      } else if (req.method === 'POST') {
        const body = objectBody(await readBody(req, route === '/api/fleet/sync' ? 512 * 1024 : 65536));
        if (route === '/api/fleet/peers') result = await RemoteCtrl.updatePeers(body);
        else if (route === '/api/fleet/sync') result = await RemoteCtrl.importSync(body);
        else if (route === '/api/fleet/wake') result = await RemoteCtrl.wake(body);
        else if (route === '/api/remote/settings') result = await RemoteCtrl.update(body);
        else if (route === '/api/remote/action') result = await RemoteCtrl.action(body, req);
        else if (route === '/api/remote/next-room') {
          PowerSaverCtrl.markActivity('studio-next-room');
          result = await TvMedia.sendCommand('next-room');
        }
        else fail(404, 'Route not found');
      } else fail(405, 'Method not allowed');
    }
    else if (req.method === 'POST' && route === '/api/offline/tafsir/start') result = OfflineTafsirCtrl.startDownload();
    else if (req.method === 'POST' && route === '/api/offline/tafsir/cancel') result = OfflineTafsirCtrl.cancelDownload();
    else if (req.method === 'GET' && route === '/api/offline/tafsir/status') {
      if (!lastPruneAt) await waitForInitialPrune(1500);
      result = OfflineTafsirCtrl.status();
    }
    else if (req.method === 'GET' && route === '/customize/manifest.webmanifest') {
      res.setHeader('Content-Type', 'application/manifest+json');
      result = { name: 'ريموت التلفاز · الواجهة الإسلامية', short_name: 'Islamic TV', display: 'standalone',
        start_url: '/customize', dir: 'rtl', lang: 'ar', background_color: '#08111F', theme_color: '#08111F',
        icons: [
          { src: '/customize/assets/app-icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/customize/assets/app-icon-512.png', sizes: '512x512', type: 'image/png' }
        ] };
    }
    else if (req.method === 'GET' && /^\/customize\/words\/[0-9a-f]{12}\/[a-z]{2}\.js$/.test(route)) {
      const words = await CustomCtrl.getStudioWords(route);
      if (!words) fail(404, 'Words not found');
      res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      res.setHeader('Cache-Control', words.current ? 'public, max-age=31536000, immutable' : 'no-cache');
      res.setHeader('Vary', 'Origin, Accept-Encoding');
      res.setHeader('ETag', words.etag);
      if (etagMatches(req, words.etag)) {
        res.statusCode = 304;
        return res.end();
      }
      const zip = acceptsGzip(req);
      const body = zip ? words.gz : words.raw;
      if (zip) res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Content-Length', body.length);
      return res.end(body);
    }
    else if (req.method === 'GET' && /^\/customize\/assets\/[a-zA-Z0-9._-]+\.(?:webp|png|svg|woff2)$/.test(route)) {
      const fn = path.basename(route);
      const asset = await getMobileAsset(fn);
      res.setHeader('Content-Type', asset.contentType);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.setHeader('ETag', asset.etag);
      if (asset.gz) res.setHeader('Vary', 'Origin, Accept-Encoding');
      if (etagMatches(req, asset.etag)) {
        res.statusCode = 304;
        return res.end();
      }
      if (asset.gz && acceptsGzip(req)) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', asset.gz.length);
        return res.end(asset.gz);
      }
      res.setHeader('Content-Length', asset.raw.length);
      return res.end(asset.raw);
    }
    else if (req.method === 'GET' && route === '/api/usb-quran') {
      CustomCtrl.requirePin(req);
      cacheControl = 'no-store';
      result = await usbFiles();
    }
    else if (req.method === 'GET' && route === '/api/usb-quran/stream') {
      return await streamUsb(req, res, target.searchParams.get('f'));
    }
    else if (req.method === 'GET' && route === '/api/mobile/version') {
      cacheControl = 'no-store';
      result = await mobileVersion();
    }
    else if (req.method === 'GET' && route === '/api/mobile/apk') {
      const apkPath = await remoteApkPath();
      let fh = null;
      let st = null;
      try {
        fh = await fsp.open(apkPath, 'r');
        st = await fh.stat();
        if (!st || !st.isFile()) {
          await fh.close().catch(() => {});
          fh = null;
          fail(404, 'APK not deployed yet');
        }
      } catch (err) {
        if (fh) { await fh.close().catch(() => {}); fh = null; }
        if (err && (err.code === 'ENOENT' || err.code === 'ENOTDIR')) fail(404, 'APK not deployed yet');
        if (err && err.status) throw err;
        fail(500, 'Failed to read APK');
      }
      let stream;
      try {
        if (typeof fh.createReadStream === 'function') {
          stream = fh.createReadStream({ autoClose: true });
        } else {
          stream = fs.createReadStream(null, { fd: fh.fd, autoClose: false });
          const closeFh = () => { if (fh) { const h = fh; fh = null; h.close().catch(() => {}); } };
          stream.once('close', closeFh);
          stream.once('error', closeFh);
        }
      } catch (_) {
        if (fh) { await fh.close().catch(() => {}); fh = null; }
        fail(500, 'Failed to read APK');
      }
      res.writeHead(200, {
        'Content-Type': 'application/vnd.android.package-archive',
        'Content-Disposition': 'attachment; filename="Islamic-TV-Remote.apk"',
        'Cache-Control': 'no-cache',
        'Content-Length': st.size
      });
      stream.on('error', () => {
        if (!res.headersSent) {
          res.removeHeader('Content-Disposition');
          res.removeHeader('Content-Length');
          res.removeHeader('Cache-Control');
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.statusCode = 500;
          res.end(JSON.stringify({ ok: false, error: 'Failed to read APK' }));
        } else {
          res.destroy();
        }
      });
      res.on('close', () => {
        if (!stream.destroyed) stream.destroy();
      });
      stream.pipe(res);
      return;
    }
    else if (req.method === 'GET' && route === '/customize/icon.webp') {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      try {
        const asset = await getMobileAsset('app-icon-192.png');
        res.setHeader('Content-Type', 'image/png');
        res.setHeader('ETag', asset.etag);
        if (etagMatches(req, asset.etag)) { res.statusCode = 304; return res.end(); }
        res.setHeader('Content-Length', asset.raw.length);
        return res.end(asset.raw);
      } catch (_) {}
      try {
        const iconBytes = await fsp.readFile(path.join(__dirname, '../app/assets/img/cards/art-makkah.webp'));
        const etag = sha1Etag(iconBytes);
        res.setHeader('Content-Type', 'image/webp');
        res.setHeader('ETag', etag);
        if (etagMatches(req, etag)) { res.statusCode = 304; return res.end(); }
        res.setHeader('Content-Length', iconBytes.length);
        return res.end(iconBytes);
      } catch (_) {}
      res.setHeader('Content-Type', 'image/svg+xml');
      return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270"><rect width="480" height="270" fill="#060D11"/><path fill="#E6C373" d="M165 215v-65q0-28 75-78 75 50 75 78v65z"/></svg>');
    }
    else if (req.method === 'POST' && route === '/api/audio/play') {
      const body = await readBody(req);
      if (!body.suhoorOccurrenceId) PowerSaverCtrl.markActivity('audio-play');
      if (body && typeof body.url === 'string' && CustomCtrl.isPrivateUrl(body.url)) body.url = '';
      if (body && Array.isArray(body.urls)) {
        body.urls = body.urls.filter(u => typeof u === 'string' && !CustomCtrl.isPrivateUrl(u));
      }
      if (body && typeof body.nextUrl === 'string' && CustomCtrl.isPrivateUrl(body.nextUrl)) {
        body.nextUrl = '';
      }
      result = await TvMedia.handlePlay(body);
      if (result.ok && body.suhoorOccurrenceId) PowerSaverCtrl.bindAlarmAudio(body.suhoorOccurrenceId, result.token);
    }
    else if (req.method === 'POST' && route === '/api/audio/pause') result = await TvMedia.handlePause();
    else if (req.method === 'POST' && route === '/api/audio/resume') result = await TvMedia.handleResume();
    else if (req.method === 'POST' && route === '/api/audio/stop') result = TvMedia.handleStop();
    else if (req.method === 'POST' && route === '/api/display/mode') {
      const body = objectBody(await readBody(req));
      const step = Number(body.step);
      if (step !== 0 && step !== 1 && step !== 2) fail(400, 'Invalid display step');
      result = await DisplayCtrl.setStep(step, {
        implicitLauncher: CustomCtrl.isLoopbackReq(req) && body.user !== true
      });
    }
    else if (req.method === 'POST' && route === '/api/sleep/set') {
      const body = await readBody(req);
      result = SleepCtrl.set(objectBody(body), true);
    }
    else if (req.method === 'POST' && route === '/api/sleep/replace-minutes') {
      if (!CustomCtrl.isLoopbackReq(req)) fail(403, 'Loopback only');
      result = SleepCtrl.replaceMinutes(objectBody(await readBody(req, 1024)));
    }
    else if (req.method === 'POST' && route === '/api/power/config') {
      result = await PowerSaverCtrl.updateConfig(await readBody(req));
    }
    else if (req.method === 'POST' && route === '/api/power/suhoor') {
      result = await PowerSaverCtrl.controlAlarm(objectBody(await readBody(req)));
    }
    else if (req.method === 'POST' && route === '/api/power/prayers') {
      result = await PowerSaverCtrl.updatePrayers(await readBody(req));
    }
    else if (req.method === 'POST' && route === '/api/power/activity') {
      const { source, key } = objectBody(await readBody(req, 512));
      // Previous launchers sent {} for keys and clicks. Never log arbitrary request text.
      const keyCode = source === 'launcher-key' && Number.isInteger(key) && key >= 0 && key <= 65535 ? key : null;
      if (source === undefined) PowerSaverCtrl.markActivity('legacy-launcher');
      else if (['launcher-key', 'launcher-click', 'launcher-launch', 'launcher-wheel'].includes(source)) {
        PowerSaverCtrl.markActivity(source, keyCode !== null ? { key: keyCode } : undefined);
      }
      result = { ok: true };
    }
    else if (req.method === 'POST' && route === '/api/custom') {
      CustomCtrl.requirePin(req);
      const saved = await CustomCtrl.save(await readBody(req, 512 * 1024));
      result = { ok: true, custom: saved };
    }
    else if (req.method === 'POST' && route === '/api/custom/tv-channels') {
      if (!CustomCtrl.isLoopbackReq(req)) fail(403, 'Loopback only');
      const body = await readBody(req, 262144);
      result = CustomCtrl.setTvChannels(body && body.channels);
    }
    else if (req.method === 'POST' && route === '/api/custom/resolve-youtube') {
      CustomCtrl.requirePin(req);
      const body = await readBody(req);
      result = await CustomCtrl.resolveYouTube(body && body.input);
    }
    else if (req.method === 'POST' && route === '/api/mushaf/download-all') {
      result = OfflineMushafCtrl.startDownload();
    }
    else if (req.method === 'POST' && route === '/api/mushaf/download-cancel') {
      result = OfflineMushafCtrl.cancelDownload();
    }
    else if (req.method === 'POST' && route === '/api/adhan/play') {
      const body = await readBody(req);
      const id = body && typeof body.id === 'string' ? body.id.trim() : 'makkah';
      result = body && (body.preview === true || id === 'eid') ? await AdhanCtrl.play(id, body.prayer, req) : await AdhanCtrl.launcherPlay(id);
    }
    else if (req.method === 'POST' && route === '/api/adhan/prefetch') {
      const body = await readBody(req);
      result = await AdhanCtrl.prefetch(body && body.ids);
    }
    else if (req.method === 'POST' && route === '/api/parent/verify') {
      CustomCtrl.requirePin(req);
      await requireParent(req, true);
      result = { ok: true };
    }
    else if (req.method === 'POST' && route === '/api/settings') {
      if (!CustomCtrl.isLoopbackReq(req)) fail(403, 'Loopback only');
      result = await SettingsMirrorCtrl.save(await readBody(req, 32768), req);
    }
    else if (req.method === 'POST' && route === '/api/youtube/open') {
      const body = await readBody(req);
      const id = body && typeof body.id === 'string' ? body.id.trim() : '';
      if (!/^[\w-]{11}$/.test(id)) fail(400, 'Invalid video ID');
      if (!hasLuna) {
        result = { ok: false, simulated: true };
      } else {
        PowerSaverCtrl.markActivity('youtube-launch');
        TvMedia.handleStop();
        const r = await lunaCall('luna://com.webos.applicationManager/launch', {
          id: 'youtube.leanback.v4',
          params: { contentTarget: 'v=' + id }
        });
        if (!r || r.returnValue !== true) fail(502, (r && r.errorText) || 'YouTube launch failed');
        result = { ok: true, id, appId: 'youtube.leanback.v4' };
      }
    }
    else if (req.method === 'POST' && route === '/api/smarthome') {
      CustomCtrl.requirePin(req);
      if (!SmartHomeCtrl) fail(503, 'Smart home module unavailable');
      const cfg = await SmartHomeCtrl.updateConfig(await readBody(req, 32768));
      result = { ok: true, config: cfg, status: SmartHomeCtrl.getStatus() };
    }
    else if (req.method === 'POST' && route === '/api/smarthome/test-mqtt') {
      CustomCtrl.requirePin(req);
      if (!SmartHomeCtrl) fail(503, 'Smart home module unavailable');
      result = await SmartHomeCtrl.testMqtt();
    }
    else if (req.method === 'POST' && route === '/api/smarthome/test-webhook') {
      CustomCtrl.requirePin(req);
      if (!SmartHomeCtrl) fail(503, 'Smart home module unavailable');
      result = await SmartHomeCtrl.testWebhook();
    }
    else if (req.method === 'POST' && route === '/api/system/ota/install') {
      CustomCtrl.requirePin(req);
      if (!OtaCtrl) fail(503, 'OTA module unavailable');
      result = await OtaCtrl.performTvOtaUpdate({
        currentVersion: COMPANION_VERSION,
        baseDir: __dirname,
        glasshouseUrl: 'http://127.0.0.1:8080',
        hookPath: '/var/lib/webosbrew/init.d/95-islamic-tv-companion',
        onProgress: (st) => TvMedia.emitEvent({ type: 'ota-progress', status: st })
      });
    }
    else if (req.method === 'POST' && /^\/api\/screen\/(on|off)$/.test(route)) result = await DisplayCtrl.setStep(route.endsWith('/on') ? 0 : 2);
    else if (req.method !== 'GET') fail(405,'Method not allowed');
    else if (route === '/customize' || route === '/customize/') {
      const doc = await CustomCtrl.getStudioHtml();
      res.setHeader('Content-Security-Policy', "frame-src 'none'; object-src 'none'; frame-ancestors 'none'");
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Vary', 'Origin, Accept-Encoding');
      res.setHeader('ETag', doc.etag);
      if (etagMatches(req, doc.etag)) {
        res.statusCode = 304;
        return res.end();
      }
      if (acceptsGzip(req) && doc.gz) {
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Content-Length', doc.gz.length);
        return res.end(doc.gz);
      }
      res.setHeader('Content-Length', doc.raw.length);
      return res.end(doc.raw);
    }
    else if (route === '/api/custom') {
      res.setHeader('Cache-Control', 'no-store');
      const refresh = target.searchParams.get('refreshChannels') === '1';
      CustomCtrl.requirePin(req);
      result = await CustomCtrl.getPayload(req, refresh);
    }
    else if (route === '/api/settings') {
      if (!CustomCtrl.isLoopbackReq(req)) fail(403, 'Loopback only');
      result = SettingsMirrorCtrl.load();
      if (target.searchParams.get('progress') === '1') result.scholarProgress = await ScholarProgress.resume();
    }
    else if (route === '/api/mushaf/offline-status') {
      if (!lastPruneAt) await waitForInitialPrune(1500);
      result = OfflineMushafCtrl.status();
    }
    else if (route === '/api/adhan/status') result = AdhanCtrl.status();
    else if (route === '/api/adhan/catalog') result = AdhanCtrl.catalog();
    else if (route === '/api/health') result = {ok:true, deviceId:CustomCtrl.getDeviceId(), tv:hasPcmAudio, audioBackend:hasPcmAudio ? 'pulse-pcm' : 'browser', version:COMPANION_VERSION,
      name:RemoteCtrl.getRoomName(), awake:DisplayCtrl.getStatus().powerState === 'Active', pair:1};
    else if (route === '/api/smarthome') {
      CustomCtrl.requirePin(req);
      res.setHeader('Cache-Control', 'no-store');
      result = SmartHomeCtrl ? { ok: true, config: SmartHomeCtrl.getPublicConfig(), status: SmartHomeCtrl.getStatus() } : { ok: false, error: 'Smart home module unavailable' };
    }
    else if (route === '/api/system/ota/status') {
      res.setHeader('Cache-Control', 'no-store');
      result = { ok: true, currentVersion: COMPANION_VERSION, status: OtaCtrl ? OtaCtrl.getStatus() : null };
    }
    else if (route === '/api/system/ota/check') {
      res.setHeader('Cache-Control', 'no-store');
      if (!OtaCtrl) fail(503, 'OTA module unavailable');
      const force = target.searchParams.get('force') === '1';
      if (force) CustomCtrl.requirePin(req);
      result = await OtaCtrl.checkForUpdate(COMPANION_VERSION, { force });
    }
    else if (route === '/api/audio/status') {
      res.setHeader('Cache-Control', 'no-store');
      result = TvMedia.status();
      if (req.headers['x-studio-pin']) CustomCtrl.requirePin(req);
      else if (!CustomCtrl.isLoopbackReq(req)) {
        delete result.state.url;
        if (result.state.error) result.state.error = 'Audio playback failed';
      }
    }
    else if (route === '/api/display/status') result = DisplayCtrl.getStatus();
    else if (route === '/api/sleep/status') result = SleepCtrl.status();
    else if (route === '/api/power/config') result = PowerSaverCtrl.getConfig();
    else if (route === '/api/weather') {
      result = await weather(target.searchParams);
      cacheControl = 'public, max-age=300';
    } else if (route === '/api/youtube/feed') {
      result = await feed(target.searchParams);
      cacheControl = 'public, max-age=300';
    } else {
      const ytThumb = route.match(/^\/api\/youtube\/thumb\/([\w-]{11})$/);
      const customAv = route.match(/^\/api\/custom\/avatar\/(UC[\w-]{20,28})$/);
      const adhanAudio = route.match(/^\/api\/adhan\/audio\/([a-z]{2,12})$/);
      const m = route.match(/^\/api\/mushaf\/(page|image)\/(\d+)$/);
      const t = route.match(/^\/api\/mushaf\/tafsir\/(\d+)\/(\d+)$/);
      const tr = route.match(/^\/api\/mushaf\/translation\/(\d+)\/(\d+)\/([a-z]{2})$/i);
      if (adhanAudio) {
        const bytes = await AdhanCtrl.ensureAudio(adhanAudio[1]);
        res.setHeader('Content-Type', 'audio/mpeg');
        res.setHeader('Cache-Control', 'public, max-age=2592000');
        return res.end(bytes);
      } else if (customAv) {
        const av = await CustomCtrl.readAvatar(customAv[1]);
        res.setHeader('Content-Type', av.contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('ETag', av.etag);
        if (etagMatches(req, av.etag)) {
          res.statusCode = 304;
          return res.end();
        }
        res.setHeader('Content-Length', av.bytes.length);
        return res.end(av.bytes);
      } else if (ytThumb) {
        const id = ytThumb[1];
        const bytes = await cached('yt-thumb-' + id, week, async () => {
          let img;
          try {
            img = await download('https://i.ytimg.com/vi/' + id + '/mqdefault.jpg', 'image/jpeg', 10000);
            if (!isValidThumb(img)) throw new Error('Invalid thumbnail');
          } catch (_) {
            img = await download('https://i.ytimg.com/vi/' + id + '/hqdefault.jpg', 'image/jpeg', 10000);
            if (!isValidThumb(img)) throw new Error('Invalid thumbnail');
          }
          return img;
        }, true, true);
        const etag = sha1Etag(bytes);
        const isWebp = bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP';
        res.setHeader('Content-Type', isWebp ? 'image/webp' : 'image/jpeg');
        res.setHeader('Cache-Control', 'public, max-age=604800');
        res.setHeader('ETag', etag);
        if (etagMatches(req, etag)) {
          res.statusCode = 304;
          return res.end();
        }
        res.setHeader('Content-Length', bytes.length);
        return res.end(bytes);
      } else if (t) {
        result = await tafsir(Number(t[1]), Number(t[2]));
        cacheControl = 'public, max-age=86400';
      } else if (tr) {
        result = await translation(Number(tr[1]), Number(tr[2]), tr[3]);
        cacheControl = 'public, max-age=86400';
      } else if (m) {
        const p = Number(m[2]);
        if (p < 1 || p > 604) fail(400, 'Invalid page');
        if (m[1] === 'page') {
          result = await mushaf(p);
          cacheControl = 'public, max-age=86400';
        } else {
          const bytes = await cached('image-' + p, yearMs, async () => {
            const img = await download(remoteImage(p), 'image/webp', 14000);
            if (img.toString('ascii',0,4) !== 'RIFF' || img.toString('ascii',8,12) !== 'WEBP') throw new Error('Invalid WebP');
            return img;
          }, true, true);
          const etag = sha1Etag(bytes);
          res.setHeader('Content-Type','image/webp');
          res.setHeader('Cache-Control','public, max-age=31536000, immutable');
          res.setHeader('ETag', etag);
          if (etagMatches(req, etag)) {
            res.statusCode = 304;
            return res.end();
          }
          res.setHeader('Content-Length', bytes.length);
          return res.end(bytes);
        }
      } else fail(404,'Route not found');
    }
    if (cacheControl) res.setHeader('Cache-Control', cacheControl);
    return await sendJson(req, res, result);
  } catch (err) {
    // An error must not keep the page's own type and caching time, or it is shown again after the internet is back.
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.removeHeader('ETag');
      res.removeHeader('Content-Length');
    }
    res.statusCode = err.status || 502;
    if (err.retryAfter) res.setHeader('Retry-After', String(err.retryAfter));
    res.end(JSON.stringify({ ok:false, error:err.message, code:err.status ? err.code : undefined, field:err.field, index:err.index }));
  }
});
server.keepAliveTimeout = 120000;
server.headersTimeout = 125000;
server.listen(Number(process.env.PORT || 8085), process.env.ITV_BIND_HOST || '0.0.0.0', () => {
  console.log('Islamic TV companion on port ' + server.address().port);
  FgApp.start();
  VolSub.start();
  DisplayCtrl.startWatchers();
  ScreenSaverVeto.enable();
  PowerSaverCtrl.start();
  AdhanCtrl.startScheduler();
  if (typeof createSmartHome === 'function') {
    try {
      SmartHomeCtrl = createSmartHome({
        deviceId: CustomCtrl.getDeviceId(),
        readStored,
        persist,
        getSchedule: () => PowerSaverCtrl.schedule(),
        onCommand: async (cmd) => {
          if (cmd === 'night_dim_on') await DisplayCtrl.setStep(1, 'home');
          else if (cmd === 'night_dim_off' || cmd === 'screen_on') await DisplayCtrl.setStep(0);
          else if (cmd === 'screen_off') await DisplayCtrl.setStep(2);
          else if (cmd === 'stop_audio') TvMedia.handleStop();
          else if (cmd === 'test_adhan') await AdhanCtrl.play();
        }
      });
      SmartHomeCtrl.updateState({ display: DisplayCtrl.getStatus() });
    } catch (e) {
      console.warn('[smarthome] init skipped:', e && e.message);
    }
  }
  watchRemoteKeys();
  startMobileAssetWatch();
  warmMobileAssets().catch(() => {});
  if (hasLuna) {
    const ptrWarmTimer = setTimeout(() => { RemoteCtrl.prewarmPointer(); }, 4000);
    if (ptrWarmTimer.unref) ptrWarmTimer.unref();
  }
  const warmTimer = setTimeout(() => {
    weather(new URLSearchParams()).catch(() => {});
    feed(new URLSearchParams('limit=36')).catch(() => {});
  }, 6000);
  if (warmTimer.unref) warmTimer.unref();
});

let shuttingDown = false;
async function gracefulExit() {
  if (shuttingDown) return;
  shuttingDown = true;
  if (remoteWatchTimer) { clearInterval(remoteWatchTimer); remoteWatchTimer = null; }
  TvMedia.handleStop();
  await AdhanCtrl.stopScheduler().catch(() => {});
  if (SmartHomeCtrl && typeof SmartHomeCtrl.close === 'function') {
    try { SmartHomeCtrl.close(); } catch (_) {}
  }
  OfflineTafsirCtrl.cancelDownload();
  SleepCtrl.shutdown();
  PowerSaverCtrl.shutdown();
  DisplayCtrl.shutdown();
  ScreenSaverVeto.disable();
  CustomCtrl.shutdown();
  RemoteCtrl.shutdown();
  VolSub.shutdown();
  FgApp.shutdown();
  TvMedia.shutdown();
  shutdownMobileAssetWatch();
  try { server.close(); } catch (_) {}
  try { await drainPersists(3000); } catch (_) {}
  process.exit(0);
}
process.on('SIGTERM', gracefulExit);
process.on('SIGINT', gracefulExit);
