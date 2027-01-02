'use strict';

// TV companion OTA. Only Node built-ins are available on webOS.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');
const zlib = require('zlib');
const child = require('child_process');
const { URL } = require('url');
const execFile = require('util').promisify(child.execFile);

const REPO = 'Islamicdevcoder/islamic-tv-os';
const RELEASES = 'https://github.com/' + REPO + '/releases/';
const CDN = new Set(['objects.githubusercontent.com', 'release-assets.githubusercontent.com']);
const MANIFEST = 'update-manifest.json';
// Ed25519 SPKI PEM that signs update-manifest.json. The release job refuses to publish unless
// RELEASE_SIGNING_PRIVATE_KEY matches this pin, so every release from v6.3.2 on is verifiable.
const EMBEDDED_PUBLIC_KEY = '-----BEGIN PUBLIC KEY-----\n' +
  'MCowBQYDK2VwAyEAVQ4GbJaGYSOnkMrqkr1xLz+kBaILGPDsLP4UxD6ckTU=\n' +
  '-----END PUBLIC KEY-----\n';
const PUBLIC_KEY = process.env.ISLAMIC_TV_OTA_PUBLIC_KEY || EMBEDDED_PUBLIC_KEY;
const LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const ZIP = 'islamic-tv.zip';
const APK = 'Islamic-TV-Remote.apk';
const SUMS = 'SHA256SUMS.txt';
const MB = 1024 * 1024;
const status = {
  checking: false, inProgress: false, stage: 'idle', progressPct: 0,
  lastCheck: null, lastResult: null, lastError: null
};
let cached, checking, retryAfter = 0, restartPending = false;

function getStatus() {
  return JSON.parse(JSON.stringify(status));
}

function versionParts(value) {
  const match = typeof value === 'string' &&
    /^v?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.exec(value);
  if (!match || (match[2] && match[2].split('.').some(id => /^0\d+$/.test(id))))
    throw new Error('Invalid version');
  const numbers = match[1].split('.').map(Number);
  if (!numbers.every(Number.isSafeInteger)) throw new Error('Invalid version number');
  return { numbers, pre: match[2] && match[2].split('.') };
}

function compareSemver(a, b) {
  const x = versionParts(a), y = versionParts(b);
  for (let i = 0; i < 3; i++) {
    const diff = (x.numbers[i] || 0) - (y.numbers[i] || 0);
    if (diff) return Math.sign(diff);
  }
  if (!x.pre || !y.pre) return Number(!!y.pre) - Number(!!x.pre);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const l = x.pre[i], r = y.pre[i];
    if (l === r) continue;
    if (l === undefined || r === undefined) return l === undefined ? -1 : 1;
    const ln = /^\d+$/.test(l), rn = /^\d+$/.test(r);
    if (ln !== rn) return ln ? -1 : 1;
    if (ln && l.length !== r.length) return l.length < r.length ? -1 : 1;
    return l < r ? -1 : 1;
  }
  return 0;
}

function trustedUrl(value, base) {
  const url = new URL(value, base);
  const cdnRedirect = base && base.href !== LATEST && CDN.has(url.hostname) &&
    url.pathname.startsWith('/github-production-release-asset');
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash ||
      (base ? !cdnRedirect : url.href !== LATEST && !url.href.startsWith(RELEASES + 'download/')))
    throw new Error('Blocked untrusted OTA URL');
  return url;
}

// The deadline includes DNS, connection setup and the entire body, even on slow trickles.
function request(url, limit, timeout, body) {
  return new Promise((resolve, reject) => {
    const remote = url.protocol === 'https:';
    const headers = { 'User-Agent': 'IslamicTV-OTA' };
    if (body) {
      headers['Content-Type'] = Buffer.isBuffer(body) ? 'application/octet-stream' : 'application/json';
      headers['Content-Length'] = Buffer.byteLength(body);
    }
    const reqOpts = {
      protocol: url.protocol,
      hostname: url.hostname,
      port: url.port || undefined,
      path: url.pathname + url.search,
      method: body ? 'POST' : 'GET',
      headers,
      agent: false,
      rejectUnauthorized: true
    };
    const req = (remote ? https : http).request(reqOpts, res => {
      const code = res.statusCode;
      res.on('error', fail);
      res.on('aborted', () => fail(new Error('Interrupted OTA response')));
      if (code < 200 || code >= 300) {
        finish({ code, location: res.headers.location });
        res.destroy();
        return;
      }
      const chunks = [];
      let size = 0;
      if (Number(res.headers['content-length']) > limit) return fail(new Error('OTA size limit exceeded'));
      res.on('data', chunk => {
        size += chunk.length;
        if (size > limit) return fail(new Error('OTA size limit exceeded'));
        chunks.push(chunk);
      });
      res.on('end', () => finish({ code, data: Buffer.concat(chunks, size) }));
    });
    const timer = setTimeout(() => fail(new Error('OTA request timed out')), timeout);
    function finish(result) {
      clearTimeout(timer);
      resolve(result);
    }
    function fail(error) {
      clearTimeout(timer);
      reject(error);
      req.destroy();
    }
    req.on('error', fail);
    req.end(body);
  });
}

async function download(value, limit, timeout) {
  let url = trustedUrl(value);
  const deadline = Date.now() + timeout;
  for (let redirects = 0; ; redirects++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error('OTA request timed out');
    const reply = await request(url, limit, remaining);
    if (reply.code === 200) return reply.data;
    if (![301, 302, 303, 307, 308].includes(reply.code) || !reply.location)
      throw new Error('GitHub returned HTTP ' + reply.code);
    if (redirects >= 5) throw new Error('Too many OTA redirects');
    url = trustedUrl(reply.location, url);
  }
}

async function latestRelease() {
  const release = JSON.parse((await download(LATEST, MB, 10000)).toString('utf8'));
  const tag = release.tag_name;
  if (typeof tag !== 'string' || release.draft || release.prerelease || versionParts(tag).pre)
    throw new Error('Invalid stable release');
  const list = Array.isArray(release.assets) ? release.assets : [];
  function asset(name) {
    const entries = list.filter(item => item.name === name);
    if (entries.length > 1) throw new Error('Duplicate release asset ' + name);
    if (!entries.length) return null;
    const expected = RELEASES + 'download/' + tag + '/' + name;
    if (entries[0].browser_download_url !== expected) throw new Error('Unexpected release URL for ' + name);
    return expected;
  }
  const assets = { tvZip: asset(ZIP), apk: asset(APK), checksums: asset(SUMS),
    manifest: asset(MANIFEST), signature: asset(MANIFEST + '.sig') };
  const releaseUrl = RELEASES + 'tag/' + tag;
  if (release.html_url && release.html_url !== releaseUrl) throw new Error('Unexpected release page');
  return {
    latestVersion: tag.replace(/^v/i, ''), tag,
    releaseUrl,
    publishedAt: release.published_at || null, notes: String(release.body || '').slice(0, 500),
    hasTvZip: !!assets.tvZip, hasApk: !!assets.apk, hasChecksums: !!assets.checksums, assets
  };
}

async function checkForUpdate(currentVersion, options = {}) {
  if (!checking && (options.force === true || !cached || Date.now() - cached.at >= 900000)) {
    // Bound unpaired polling during an outage. Authenticated/manual checks can retry immediately.
    if (options.force !== true && Date.now() < retryAfter) {
      throw Object.assign(new Error('Update service temporarily unavailable'), { status: 503 });
    }
    status.checking = true;
    checking = latestRelease().then(release => {
      cached = { release, at: Date.now() };
      retryAfter = 0;
      status.lastCheck = new Date(cached.at).toISOString();
    }).catch(err => {
      retryAfter = Date.now() + 60000;
      throw err;
    }).finally(() => {
      checking = null;
      status.checking = false;
    });
  }
  try {
    if (checking) await checking;
    const r = cached.release;
    const result = Object.assign({ ok: true, currentVersion }, r, {
      updateAvailable: compareSemver(r.latestVersion, currentVersion) > 0,
      assets: Object.assign({}, r.assets)
    });
    if (!status.inProgress) {
      status.lastError = null;
      status.lastResult = result;
    }
    return result;
  } catch (err) {
    if (!status.inProgress) status.lastError = err.message;
    throw err;
  }
}

async function signedFiles(release) {
  if (!PUBLIC_KEY) return null; // Legacy installations retain the original SHA256SUMS validation.
  const assets = release.assets;
  if (!assets.manifest || !assets.signature) throw new Error('Signed update manifest required');
  const data = await download(assets.manifest, 128 * 1024, 10000);
  const signature = await download(assets.signature, 64, 10000);
  const key = crypto.createPublicKey(PUBLIC_KEY.replace(/\\n/g, '\n'));
  if (key.asymmetricKeyType !== 'ed25519' || signature.length !== 64 ||
      !crypto.verify(null, data, key, signature)) throw new Error('Invalid update manifest signature');
  const manifest = JSON.parse(data.toString('utf8'));
  if (manifest.tag !== release.tag || manifest.version !== release.latestVersion ||
      !manifest.files || !!manifest.files[APK] !== release.hasApk)
    throw new Error('Signed manifest does not match release');
  return manifest.files;
}

async function verifiedAsset(url, name, sums, limit, signed) {
  const entries = sums.split(/\r?\n/).map(line => /^([a-f\d]{64})[ \t]+\*?(?:\.\/)?(.+)$/i.exec(line))
    .filter(match => match && match[2] === name);
  if (entries.length !== 1) throw new Error('Missing or ambiguous SHA256 for ' + name);
  const entry = signed && signed[name];
  if (signed && (!entry || entry.url !== url || entry.sha256 !== entries[0][1].toLowerCase() ||
      !Number.isSafeInteger(entry.size) || entry.size <= 0 || entry.size > limit))
    throw new Error('Invalid signed asset ' + name);
  const data = await download(url, limit, 120000);
  if (entry && entry.size !== data.length) throw new Error('Signed size mismatch for ' + name);
  if (!data.length || crypto.createHash('sha256').update(data).digest('hex') !== entries[0][1].toLowerCase())
    throw new Error('SHA256 mismatch for ' + name);
  return data;
}

// Classic single-disk ZIP, stored or deflated. Validate paths even for skipped files.
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let v = i;
  for (let j = 0; j < 8; j++) v = (v >>> 1) ^ ((v & 1) ? 0xedb88320 : 0);
  crcTable[i] = v;
}

function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
  return (crc ^ 0xffffffff) >>> 0;
}

function safeName(name) {
  if (!name || name.length > 1024 || /[\\:\x00-\x1f\ufffd]/.test(name) ||
      name.split('/').some(p => !p || /[. ]$/.test(p) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(p)))
    throw new Error('Unsafe ZIP path');
  return name;
}

// Node 8/12 lack maxOutputLength on inflateRawSync. Bound actual bytes as they arrive.
async function inflate(bytes, expected) {
  const stream = zlib.createInflateRaw();
  const out = Buffer.alloc(expected);
  let offset = 0;
  await new Promise((resolve, reject) => {
    let settled = false;
    const fail = err => {
      if (settled) return;
      settled = true;
      try { stream.destroy(); } catch (_) {}
      reject(err);
    };
    stream.on('data', chunk => {
      if (settled) return;
      if (offset + chunk.length > expected) return fail(new Error('Oversized ZIP entry'));
      offset += chunk.copy(out, offset);
    });
    stream.on('end', () => { if (!settled) { settled = true; resolve(); } });
    stream.on('error', fail);
    stream.end(bytes);
  });
  if (offset !== expected) throw new Error('Truncated ZIP entry');
  return out;
}

async function readZip(zip, visit) {
  const u16 = i => zip.readUInt16LE(i), u32 = i => zip.readUInt32LE(i);
  let end = zip.length - 22;
  const low = Math.max(0, end - 65535);
  while (end >= low && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== zip.length)) end--;
  if (end < low || u32(end + 4) || u16(end + 8) !== u16(end + 10) || u16(end + 10) > 4096)
    throw new Error('Invalid or unsupported ZIP directory');
  const start = u32(end + 16);
  if (start + u32(end + 12) !== end) throw new Error('Invalid ZIP offsets');
  let pos = start, total = 0;
  const seen = new Set();
  for (let i = 0; i < u16(end + 10); i++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw new Error('Invalid ZIP entry');
    const flags = u16(pos + 8), method = u16(pos + 10), crc = u32(pos + 16);
    const packed = u32(pos + 20), size = u32(pos + 24), len = u16(pos + 28);
    const type = (u32(pos + 38) >>> 16) & 0xf000, local = u32(pos + 42);
    const raw = zip.toString('utf8', pos + 46, pos + 46 + len);
    const dir = raw.endsWith('/');
    const name = safeName(dir ? raw.slice(0, -1) : raw);
    pos += 46 + len + u16(pos + 30) + u16(pos + 32);
    total += size;
    if (pos > end || (flags & ~0x80e) || (method !== 0 && method !== 8) ||
        (type && type !== (dir ? 0x4000 : 0x8000)) || (dir && size) ||
        size > 25 * MB || total > 80 * MB || seen.has(name.toLowerCase()))
      throw new Error('Unsupported, duplicate or oversized ZIP entry');
    seen.add(name.toLowerCase());
    if (local + 30 > start || u32(local) !== 0x04034b50 || u16(local + 6) !== flags ||
        u16(local + 8) !== method || u16(local + 26) !== len ||
        zip.toString('utf8', local + 30, local + 30 + len) !== raw)
      throw new Error('Invalid ZIP local header');
    const data = local + 30 + len + u16(local + 28);
    if (data + packed > start) throw new Error('Truncated ZIP data');
    if (dir) continue;
    const bytes = zip.slice(data, data + packed);
    const content = method === 8 ? await inflate(bytes, size) : bytes;
    if (content.length !== size || crc32(content) !== crc) throw new Error('ZIP CRC or size mismatch');
    visit(name, content);
  }
  if (pos !== end) throw new Error('Incomplete ZIP directory');
}

function writeZip(files) {
  const local = [], central = [];
  let offset = 0, length = 0, count = 0;
  for (const [name, content] of files) {
    const filename = Buffer.from(safeName(name));
    const compressed = zlib.deflateRawSync(content);
    const data = compressed.length < content.length ? compressed : content;
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(0x800, 6);
    header.writeUInt16LE(data === content ? 0 : 8, 8);
    header.writeUInt16LE(33, 12); // 1980-01-01
    header.writeUInt32LE(crc32(content), 14);
    header.writeUInt32LE(data.length, 18);
    header.writeUInt32LE(content.length, 22);
    header.writeUInt16LE(filename.length, 26);
    local.push(header, filename, data);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    header.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, filename);
    offset += 30 + filename.length + data.length;
    length += 46 + filename.length;
    count++;
    if (offset + length > 25 * MB) throw new Error('Launcher ZIP too large');
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat(local.concat(central, end));
}

async function uploadLauncher(glasshouseUrl, zip) {
  const base = new URL(glasshouseUrl);
  if (base.protocol !== 'http:' || !['127.0.0.1', '[::1]'].includes(base.hostname) ||
      base.username || base.password) throw new Error('Glasshouse must use HTTP loopback');
  async function api(route, body) {
    const reply = await request(new URL(route, base), MB, 60000, body);
    if (reply.code !== 200) {
      const error = new Error('Glasshouse HTTP ' + reply.code);
      error.statusCode = reply.code;
      throw error;
    }
    const result = JSON.parse(reply.data.toString('utf8'));
    if (!result || result.ok !== true) throw new Error('Glasshouse rejected ' + route);
    return result;
  }
  try {
    await api('/api/custom-home/upload', zip);
    return;
  } catch (err) {
    if (err.statusCode !== 404 && err.statusCode !== 405) throw err;
  }

  // Older Glasshouse builds use the same sideload flow as tools/setup.py.
  const settings = await api('/api/apps/install/status');
  if (typeof settings.sideload !== 'boolean') throw new Error('Unknown Glasshouse sideload setting');
  try {
    if (!settings.sideload) await api('/api/apps/install/sideload', '{"enabled":true}');
    await api('/api/home/launcher/upload?name=' + ZIP, zip);
  } finally {
    if (!settings.sideload) await api('/api/apps/install/sideload', '{"enabled":false}');
  }
}

const sharedScripts = ['data.js', 'adhan.js', 'prayer.js'];
const serverFiles = ['companion.js', 'customize.html', 'smarthome.js', 'ota.js'];
const scholarFiles = ['index.json', 'huwayni.json'];
const mobile = 'mobile-assets';
const scholars = 'scholars';
const presets = 'presets';
const treeDirs = new Set([mobile, scholars, presets]);

function stagePresets(source, incoming) {
  const files = fs.readdirSync(source).filter(name => /^[a-z0-9-]{2,50}\.json$/.test(name));
  if (!files.includes('nilesat-family.json')) throw new Error('Missing Nilesat family preset');
  const dest = path.join(incoming, presets);
  fs.mkdirSync(dest);
  for (const name of files) {
    const file = path.join(source, name);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 512 * 1024) throw new Error('Invalid preset file ' + name);
    const bytes = fs.readFileSync(file);
    const pack = JSON.parse(bytes.toString('utf8'));
    const ids = new Set();
    if (!pack || pack.schemaVersion !== 1 || pack.id !== name.slice(0, -5) ||
        !Array.isArray(pack.channels) || !pack.channels.length || pack.channels.length > 300)
      throw new Error('Invalid preset ' + name);
    for (const ch of pack.channels) {
      if (!ch || typeof ch.id !== 'string' || !/^[a-z0-9-]{2,60}$/i.test(ch.id) || ids.has(ch.id) ||
          ![ch.nameAr, ch.nameEn].some(v => typeof v === 'string' && v.trim()) ||
          !Array.isArray(ch.aliases) || !ch.aliases.some(v => typeof v === 'string' && v.trim()))
        throw new Error('Invalid channel in ' + name);
      ids.add(ch.id);
    }
    fs.writeFileSync(path.join(dest, name), bytes, { mode: 0o600 });
  }
}

async function prepare(stage, bundle, apk, version) {
  const incoming = path.join(stage, 'new');
  fs.mkdirSync(incoming);
  const launcher = [];
  await readZip(bundle, (name, bytes) => {
    let dest;
    if (name.startsWith('app/')) {
      launcher.push(name.slice(4));
      dest = path.join(stage, name);
    } else if (name.startsWith('server/')) {
      const file = name.slice(7);
      if (serverFiles.includes(file) || file.startsWith(mobile + '/')) dest = path.join(incoming, file);
    }
    if (dest) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, bytes, { flag: 'wx', mode: 0o600 });
    }
  });
  const appFile = name => path.join(stage, 'app', name);
  for (const name of sharedScripts)
    fs.copyFileSync(appFile('js/' + name), path.join(incoming, name));
  stagePresets(appFile('assets/presets'), incoming);
  const scholarSrcDir = appFile('assets/library/scholars');
  for (const name of scholarFiles) {
    const src = path.join(scholarSrcDir, name);
    if (fs.existsSync(src)) {
      const dst = path.join(incoming, scholars, name);
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.writeFileSync(dst, fs.readFileSync(src), { mode: 0o600 });
    }
  }
  if (apk) fs.writeFileSync(path.join(incoming, APK), apk, { mode: 0o600 });
  const names = fs.readdirSync(incoming);
  for (const name of ['companion.js', 'customize.html', ...sharedScripts]) {
    if (!names.includes(name) || !fs.statSync(path.join(incoming, name)).size)
      throw new Error('Missing or empty ' + name);
  }
  const source = fs.readFileSync(path.join(incoming, 'companion.js'), 'utf8');
  const declared = /^const COMPANION_VERSION = ['"]([^'"]+)['"];/m.exec(source);
  if (!declared || declared[1] !== version) throw new Error('Companion version does not match release');
  if (!launcher.includes('index.html') || !fs.statSync(appFile('index.html')).size)
    throw new Error('Missing launcher index.html');
  if (launcher.includes('appinfo.json')) {
    const info = JSON.parse(fs.readFileSync(appFile('appinfo.json'), 'utf8'));
    if (!launcher.includes(info.main)) throw new Error('Missing launcher entry point');
  }
  for (const name of names.filter(n => n.endsWith('.js'))) {
    try {
      await execFile(process.execPath, ['--check', path.join(incoming, name)], {
        windowsHide: true, timeout: 20000
      });
    } catch (_) {
      throw new Error('Node syntax check failed for ' + name);
    }
  }
  function* files() {
    // Keep in sync with tools/deploy.py. Stamp the uploaded files together so
    // the companion never advertises an uninstalled or failed update.
    const digest = crypto.createHash('sha256');
    let index;
    for (const name of launcher.sort()) {
      const data = fs.readFileSync(appFile(name));
      digest.update(name).update('\0').update(crypto.createHash('sha256').update(data).digest());
      if (name === 'index.html') index = data;
      else yield [name, data];
    }
    const rev = digest.digest('hex').slice(0, 20);
    const html = index.toString('utf8').replace('<html ', '<html data-launcher-rev="' + rev + '" ')
      .replace(/(src="js\/[^"]+\.js|href="css\/[^"]+\.css)"/g, '$1?v=' + rev + '"');
    yield ['index.html', Buffer.from(html)];
    yield ['launcher-rev.txt', Buffer.from(rev)];
  }
  return { names, zip: writeZip(files()) };
}

function removeTree(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isDirectory() || stat.isSymbolicLink()) return fs.unlinkSync(file);
  for (const name of fs.readdirSync(file)) removeTree(path.join(file, name));
  fs.rmdirSync(file);
}

function copyTree(src, dst) {
  const stat = fs.lstatSync(src);
  if (stat.isFile()) return fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
  if (!stat.isDirectory()) throw new Error('Unexpected file type in companion backup');
  fs.mkdirSync(dst, { mode: 0o700 });
  for (const name of fs.readdirSync(src)) copyTree(path.join(src, name), path.join(dst, name));
}

// Hash regular files and sorted directory entries. Never follow links during recovery.
function treeDigest(file) {
  let stat;
  try { stat = fs.lstatSync(file); } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw err;
  }
  const hash = crypto.createHash('sha256');
  if (stat.isFile()) hash.update('file:').update(fs.readFileSync(file));
  else if (stat.isDirectory()) {
    hash.update('dir:');
    for (const child of fs.readdirSync(file).sort())
      hash.update(JSON.stringify([child, treeDigest(path.join(file, child))]));
  } else throw new Error('Unexpected file type in OTA tree');
  return hash.digest('hex');
}

function backupFiles(base, stage, names) {
  const expected = {};
  const saved = path.join(stage, 'backup');
  const backup = path.join(base, '.ota-backup');
  fs.mkdirSync(saved, { mode: 0o700 });
  for (const name of names) {
    const live = path.join(base, name);
    expected[name] = treeDigest(live);
    if (expected[name] === null) continue;
    const stat = fs.lstatSync(live);
    if (treeDirs.has(name) ? !stat.isDirectory() : !stat.isFile()) throw new Error('Unexpected live ' + name);
    const copy = path.join(saved, name);
    copyTree(live, copy);
    if (treeDigest(copy) !== expected[name]) throw new Error('Backup validation failed for ' + name);
  }
  const previous = path.join(stage, 'previous');
  if (fs.existsSync(backup)) {
    if (!fs.lstatSync(backup).isDirectory()) throw new Error('Invalid OTA backup directory');
    fs.renameSync(backup, previous);
  }
  try {
    fs.renameSync(saved, backup);
    return expected;
  } catch (err) {
    if (fs.existsSync(previous)) fs.renameSync(previous, backup);
    throw err;
  }
}

// Files are replaced by same-filesystem rename. Non-empty directories need two renames.
function swapFiles(base, stage, names, changed, expected) {
  for (const name of names) {
    const live = path.join(base, name);
    const staged = path.join(stage, 'new', name);
    const digest = treeDigest(staged);
    if (!digest || treeDigest(live) !== expected[name]) throw new Error('Unexpected change to ' + name);
    if (treeDirs.has(name) && fs.existsSync(live)) {
      fs.renameSync(live, path.join(stage, 'old-' + name));
      changed.push(name);
      fs.renameSync(staged, live);
    } else {
      fs.renameSync(staged, live);
      changed.push(name);
    }
    if (treeDigest(live) !== digest) throw new Error('Install validation failed for ' + name);
  }
}

function rollback(base, changed, expected) {
  if (!changed.length) return;
  const backup = path.join(base, '.ota-backup');
  if (!fs.lstatSync(backup).isDirectory()) throw new Error('Unsafe rollback directory');
  const errors = [];
  for (const name of changed.slice().reverse()) {
    const saved = path.join(base, '.ota-backup', name), live = path.join(base, name);
    try {
      if (treeDigest(saved) !== expected[name]) throw new Error('Damaged backup');
      if (expected[name] === null) removeTree(live);
      else {
        if (treeDirs.has(name) && fs.existsSync(live)) fs.renameSync(live, path.join(backup, 'failed-' + name));
        fs.renameSync(saved, live);
      }
      if (treeDigest(live) !== expected[name]) throw new Error('Restore validation failed');
    } catch (_) { errors.push(name); }
  }
  if (errors.length) throw new Error('Rollback failed for ' + errors.join(', '));
}

// Fork the currently running updater before replacing it. The webOS hook stops the
// parent and checks companion health, so rollback must survive the parent's exit.
function restartWorker() {
  return new Promise((resolve, reject) => {
    const worker = child.fork(__filename, ['--ota-restart'], {
      detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], execArgv: [], windowsHide: true
    });
    const timer = setTimeout(() => {
      worker.kill();
      reject(new Error('Restart worker timed out'));
    }, 10000);
    function failed() {
      clearTimeout(timer);
      reject(new Error('Cannot start OTA restart worker'));
    }
    worker.once('error', failed);
    worker.once('exit', failed);
    worker.once('message', () => {
      clearTimeout(timer);
      worker.removeListener('exit', failed);
      resolve(worker);
    });
  });
}

if (require.main === module && process.argv[2] === '--ota-restart' && process.send) {
  process.once('message', ({ base, hook, changed, expected }) => {
    process.disconnect();
    setTimeout(async () => {
      const restart = () => execFile(hook, ['restart'], { timeout: 60000, windowsHide: true });
      try {
        await restart();
      } catch (_) {
        try {
          rollback(base, changed, expected);
          await restart();
        } catch (_) {
          process.exitCode = 2;
          return;
        }
        process.exitCode = 1;
      }
    }, 1500);
  });
  process.send('ready');
}

async function performTvOtaUpdate(opts = {}) {
  if (status.inProgress || restartPending) throw new Error('OTA update already in progress');
  status.inProgress = true;
  status.lastError = null;
  const base = opts.baseDir || __dirname;
  const hook = opts.hookPath || '/var/lib/webosbrew/init.d/95-islamic-tv-companion';
  let stage, worker, expected;
  const changed = [];
  function progress(stageName, pct) {
    status.stage = stageName;
    status.progressPct = pct;
    if (typeof opts.onProgress === 'function') {
      try { opts.onProgress(getStatus()); } catch (_) { /* Observers must not affect installation. */ }
    }
  }
  try {
    progress('checking', 0);
    const release = await checkForUpdate(opts.currentVersion, { force: true });
    if (!release.updateAvailable) throw new Error('No newer TV release available');
    if (!release.hasChecksums || !release.hasTvZip) throw new Error('Missing ' + ZIP + ' or ' + SUMS);
    progress('checksums', 10);
    const signed = await signedFiles(release);
    const sums = (await download(release.assets.checksums, 128 * 1024, 10000)).toString('utf8');
    progress('download', 20);
    const bundle = await verifiedAsset(release.assets.tvZip, ZIP, sums, 25 * MB, signed);
    progress('verify', 45);
    const apk = release.hasApk ? await verifiedAsset(release.assets.apk, APK, sums, 10 * MB, signed) : null;
    progress('staging', 55);
    if (!path.isAbsolute(base) || !path.isAbsolute(hook)) throw new Error('Absolute OTA paths required');
    fs.accessSync(hook, fs.constants.X_OK);
    stage = fs.mkdtempSync(path.join(base, '.ota-stage-'));
    const prepared = await prepare(stage, bundle, apk, release.latestVersion);
    progress('backup', 70);
    worker = await restartWorker();
    expected = backupFiles(base, stage, prepared.names);
    progress('installing', 80);
    swapFiles(base, stage, prepared.names, changed, expected);
    progress('uploading', 90);
    await uploadLauncher(opts.glasshouseUrl || 'http://127.0.0.1:8080', prepared.zip);
    await new Promise((resolve, reject) => {
      worker.send({ base, hook, changed, expected }, err => err ? reject(err) : resolve());
    });
    restartPending = true;
    worker.once('exit', code => {
      if (code === 0) return;
      restartPending = false;
      status.stage = 'failed';
      status.lastError = code === 1 ? 'Restart failed, companion restored' : 'Check companion restart and backup';
      status.lastResult = { ok: false, error: status.lastError };
    });
    worker.unref();
    worker = null;
    status.lastResult = { ok: true, updatedTo: release.tag, restarting: true };
    progress('restarting', 100);
    return Object.assign({}, status.lastResult);
  } catch (err) {
    if (worker && worker.connected) worker.disconnect();
    try {
      rollback(base, changed, expected);
      if (expected) {
        const backup = path.join(base, '.ota-backup');
        const previous = path.join(stage, 'previous');
        fs.renameSync(backup, path.join(stage, 'unused-backup'));
        if (fs.existsSync(previous)) fs.renameSync(previous, backup);
      }
    } catch (failure) {
      // Retain the staging tree for recovery if restoring the previous backup failed.
      stage = null;
      err = new Error(err.message + '. ' + failure.message);
    }
    status.lastError = err.message;
    status.lastResult = { ok: false, error: err.message };
    progress('failed', status.progressPct);
    throw err;
  } finally {
    if (stage) {
      try { removeTree(stage); } catch (_) { /* Never undo a completed update for cleanup. */ }
    }
    status.inProgress = false;
  }
}

module.exports = { compareSemver, checkForUpdate, performTvOtaUpdate, getStatus, readZip };
