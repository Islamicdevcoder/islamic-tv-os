'use strict';

const net = require('net');
const dns = require('dns');
const tls = require('tls');
const http = require('http');
const https = require('https');
const { URL } = require('url');

const CONFIG_FILE = 'smarthome.json';
const DEFAULTS = {
  enabled: false, host: '', port: 1883, tls: false, username: '', password: '',
  baseTopic: 'islamic_tv', discoveryPrefix: 'homeassistant',
  deviceId: 'islamic_tv', deviceName: 'Islamic TV', commandsEnabled: true,
  webhookEnabled: false, webhookUrl: '', webhookToken: '',
  events: { adhan: true, nightDim: true, screenOff: true, prayerSoon: true }
};
const COMMANDS = new Set(['night_dim_on', 'night_dim_off', 'screen_off', 'screen_on', 'stop_audio', 'test_adhan']);
const MODES = ['normal', 'night_dim', 'screen_off'];
const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

function invalid(field) {
  throw Object.assign(new Error('Invalid smart home setting: ' + field), { status: 400 });
}

function validHost(host) {
  if (net.isIPv4(host)) return true;
  return host.length <= 253 && !/^[\d.]+$/.test(host) &&
    host.replace(/\.$/, '').split('.').every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

// Home Assistant commonly runs on a private LAN. Only block destinations
// that target this host or link-local services, including mapped IPv4.
function blockedWebhookHost(host) {
  const ip = host.toLowerCase().replace(/^\[|\]$|\.$/g, '');
  if (/(^|\.)localhost$/.test(ip)) return true;
  if (net.isIPv4(ip)) return /^(127\.|169\.254\.|0\.)/.test(ip);
  if (!net.isIPv6(ip)) return false;
  if (ip.includes('%')) return true;
  const normalized = new URL('http://[' + ip + ']/').hostname.slice(1, -1);
  return /^(::1?$|fe[89ab]|::ffff:(?:7f[0-9a-f]{2}|a9fe|[0-9a-f]{1,2}):)/.test(normalized);
}

function webhookLookup(host, options, done) {
  dns.lookup(host, { all: true, family: options.family || 0 }, (err, records) => {
    if (err) return done(err);
    if (!records.length || records.some(r => blockedWebhookHost(r.address)))
      return done(new Error('Invalid webhook address'));
    if (options.all) return done(null, records);
    done(null, records[0].address, records[0].family);
  });
}

function validateUrl(value) {
  const authority = /^https?:\/\/([^/?#]+)/i.exec(value);
  if (!authority || authority[1].includes('@') || authority[1].endsWith(':') ||
      /[\s\\#]/.test(value) || /%(?![\da-f]{2})/i.test(value)) invalid('webhookUrl');
  let url;
  try { url = new URL(value); } catch (_) { invalid('webhookUrl'); }
  if (url.username || url.password || url.port === '0' || blockedWebhookHost(url.hostname) ||
      !(validHost(url.hostname) || net.isIPv6(url.hostname.slice(1, -1)))) invalid('webhookUrl');
}

function mergeConfig(prev, patch, defaults = DEFAULTS) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) invalid('config');
  const next = Object.assign({}, prev, { events: Object.assign({}, prev.events) });
  for (const key of Object.keys(DEFAULTS)) {
    if (!owns(patch, key) || key === 'events' || key === 'port') continue;
    const value = patch[key];
    if (typeof value !== typeof DEFAULTS[key]) invalid(key);
    if (typeof value === 'boolean') {
      next[key] = value;
      continue;
    }
    if (/[\x00-\x1f\x7f]/.test(value) || value.length > 4096) invalid(key);
    if (key === 'webhookToken' || key === 'password' || key === 'webhookUrl') {
      if (value) next[key] = value;
    } else {
      next[key] = value.trim();
    }
  }
  if (patch.clearPassword === true) next.password = '';
  if (patch.clearWebhookToken === true) next.webhookToken = '';
  if (patch.clearWebhookUrl === true) next.webhookUrl = '';
  if (owns(patch, 'events')) {
    const filter = patch.events;
    if (!filter || typeof filter !== 'object' || Array.isArray(filter)) invalid('events');
    for (const key of Object.keys(DEFAULTS.events)) {
      if (!owns(filter, key)) continue;
      if (typeof filter[key] !== 'boolean') invalid('events.' + key);
      next.events[key] = filter[key];
    }
  }
  const match = /^(?:(mqtts?):\/\/)?([^/:?#@]+)(?::(\d+))?\/?$/i.exec(next.host);
  if (!match && (next.enabled || next.host)) invalid('host');
  if (match) {
    if (!validHost(match[2])) invalid('host');
    next.host = match[2];
    if (match[1]) next.tls = match[1].toLowerCase() === 'mqtts';
  }
  const port = (match && match[3]) || (owns(patch, 'port') ? patch.port : undefined);
  if (port !== '' && port != null) {
    if (!['string', 'number'].includes(typeof port) || !/^\d{1,5}$/.test(port)) invalid('port');
    next.port = Number(port);
  } else if ((match && match[1]) || owns(patch, 'port') || (prev.tls !== next.tls && [1883, 8883].includes(prev.port))) {
    next.port = next.tls ? 8883 : 1883;
  }
  if (next.port < 1 || next.port > 65535) invalid('port');
  if (next.port === 8883) next.tls = true;
  if ((prev.host.toLowerCase() !== next.host.toLowerCase() || prev.port !== next.port || prev.tls !== next.tls) &&
      !(owns(patch, 'password') && patch.password)) next.password = '';
  if (prev.webhookUrl !== next.webhookUrl && !(owns(patch, 'webhookToken') && patch.webhookToken))
    next.webhookToken = '';
  if (next.enabled && next.password && !next.username) invalid('username');
  for (const key of ['baseTopic', 'discoveryPrefix']) {
    next[key] = next[key].replace(/^\/+|\/+$/g, '') || defaults[key];
    if (/[+#]/.test(next[key]) || next[key].length > 200) invalid(key);
  }
  next.deviceId = next.deviceId.toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 64).replace(/^_|_$/g, '') || defaults.deviceId;
  next.deviceName = next.deviceName.slice(0, 100) || DEFAULTS.deviceName;
  if (next.webhookEnabled || next.webhookUrl) validateUrl(next.webhookUrl);
  if (next.webhookToken && !/^[\x21-\x7e]+$/.test(next.webhookToken)) invalid('webhookToken');
  return next;
}

// MQTT 3.1.1. All lengths on the wire count bytes, including non-ASCII names.
function field(value) {
  const bytes = Buffer.from(value);
  const length = Buffer.alloc(2);
  length.writeUInt16BE(bytes.length, 0);
  return Buffer.concat([length, bytes]);
}

function packet(header, parts) {
  const head = [header];
  let size = parts.reduce((sum, part) => sum + part.length, 0);
  do {
    const digit = size % 128;
    size = Math.floor(size / 128);
    head.push(size ? digit | 128 : digit);
  } while (size);
  return Buffer.concat([Buffer.from(head)].concat(parts));
}

function connectPacket(c) {
  let flags = 0x26; // Clean session, will at QoS 0, retain will.
  const parts = [field(c.deviceId), field(c.baseTopic + '/availability'), field('offline')];
  if (c.username) { flags |= 128; parts.push(field(c.username)); }
  if (c.password) { flags |= 64; parts.push(field(c.password)); }
  return packet(0x10, [field('MQTT'), Buffer.from([4, flags, 0, 60])].concat(parts));
}

function publishPacket(topic, payload) {
  return packet(0x31, [field(topic), Buffer.from(payload)]);
}

function discover(c, send) {
  const device = { identifiers: [c.deviceId], name: c.deviceName, manufacturer: 'Islamic TV OS' };
  function entity(id, name, topic, key) {
    const component = key ? 'sensor' : 'binary_sensor';
    const data = {
      name, unique_id: c.deviceId + '_' + id, device,
      state_topic: c.baseTopic + '/' + topic,
      availability_topic: c.baseTopic + '/availability'
    };
    if (key) data.value_template = '{{ value_json.' + key + ' }}';
    send(publishPacket([c.discoveryPrefix, component, c.deviceId, id, 'config'].join('/'), JSON.stringify(data)));
  }
  entity('next_prayer', 'Next Prayer', 'state', 'nextPrayer');
  entity('now_playing', 'Now Playing', 'state', 'nowPlaying');
  entity('adhan_active', 'Adhan Active', 'adhan');
  entity('night_dim_active', 'Night Dim Active', 'night_dim');
  entity('display_mode', 'Display Mode', 'state', 'displayMode');
}

function createMqtt(c, status, state, onCommand) {
  const topic = c.baseTopic + '/';
  const subscribe = c.commandsEnabled && typeof onCommand === 'function';
  let socket = null, retry = null, handshake = null, keepalive = null, pingTimeout = null;
  let stopped = false, delay = 5000, pendingTest = null;
  let previous = {};

  function finishTest(error) {
    if (!pendingTest) return;
    pendingTest.resolve(error ? { ok: false, error } : { ok: true });
    pendingTest = null;
  }

  function disconnect(error) {
    const old = socket;
    socket = null;
    clearTimeout(handshake);
    clearInterval(keepalive);
    clearTimeout(pingTimeout);
    pingTimeout = null;
    const connected = status.mqttConnected;
    status.mqttConnected = false;
    if (old && !old.destroyed) {
      if (stopped && connected && old.writable) {
        const goodbye = Buffer.concat([publishPacket(topic + 'availability', 'offline'), Buffer.from([0xe0, 0])]);
        old.setTimeout(1000, () => old.destroy());
        old.end(goodbye, () => old.destroy());
      } else old.destroy();
    }
    finishTest(error || 'MQTT stopped');
    if (stopped) return;
    status.lastMqttError = error;
    retry = setTimeout(start, delay);
    retry.unref();
    delay = Math.min(60000, delay * 2);
  }

  function send(bytes) {
    if (!socket) return;
    if (socket.writableLength > 65536) return disconnect('MQTT write queue full');
    socket.write(bytes);
  }

  function publishState(force) {
    if (!status.mqttConnected) return;
    const values = {
      state: JSON.stringify({ nextPrayer: state.nextPrayer, nowPlaying: state.nowPlaying, displayMode: state.displayMode }),
      adhan: state.adhan ? 'ON' : 'OFF',
      night_dim: state.displayMode === 'night_dim' ? 'ON' : 'OFF'
    };
    for (const key of Object.keys(values)) {
      if (force || previous[key] !== values[key]) send(publishPacket(topic + key, values[key]));
    }
    previous = values;
  }

  function ping() {
    if (!status.mqttConnected || pingTimeout) return;
    pingTimeout = setTimeout(() => disconnect('MQTT ping timed out'), 10000);
    send(Buffer.from([0xc0, 0]));
  }

  function receive(header, body) {
    if (!status.mqttConnected) {
      if (header !== 0x20 || body.length !== 2 || body[0] !== 0 || body[1] > 5) return disconnect('Invalid CONNACK');
      if (body[1]) return disconnect('MQTT connection refused (' + body[1] + ')');
      clearTimeout(handshake);
      delay = 5000;
      status.mqttConnected = true;
      status.lastMqttError = null;
      status.lastMqttAt = Date.now();
      keepalive = setInterval(ping, 30000);
      discover(c, send);
      publishState(true);
      send(publishPacket(topic + 'availability', 'online'));
      if (subscribe) send(packet(0x82, [Buffer.from([0, 1]), field(topic + 'cmd'), Buffer.from([0])]));
      finishTest();
    } else if (header === 0xd0 && !body.length) {
      clearTimeout(pingTimeout);
      pingTimeout = null;
      status.lastMqttAt = Date.now();
      finishTest();
    } else if (header === 0x90 && subscribe && body.length === 3 && body.readUInt16BE(0) === 1) {
      if (body[2] !== 0) status.lastMqttError = 'MQTT command subscription denied';
    } else if (header === 0x30 || header === 0x31) {
      // Only live QoS 0 commands. Never replay retained commands on reconnect.
      if (!subscribe || header !== 0x30 || body.length < 3) return;
      const end = 2 + body.readUInt16BE(0);
      if (end >= body.length || body.toString('utf8', 2, end) !== topic + 'cmd') return;
      const cmd = body.toString('utf8', end);
      if (!COMMANDS.has(cmd)) return;
      const active = socket;
      const failed = () => { if (socket === active) status.lastMqttError = 'MQTT command failed'; };
      try { Promise.resolve(onCommand(cmd)).catch(failed); } catch (_) { failed(); }
    } else disconnect('Unexpected MQTT packet');
  }

  function start() {
    clearTimeout(retry);
    if (stopped || socket) return;
    let client;
    try {
      const opts = { host: c.host, port: c.port, family: 4 };
      if (c.tls && !net.isIPv4(c.host)) opts.servername = c.host;
      client = socket = c.tls ? tls.connect(opts) : net.connect(opts);
    } catch (_) { return disconnect('MQTT connection failed'); }
    handshake = setTimeout(() => disconnect('MQTT connection timed out'), 10000);
    client.once(c.tls ? 'secureConnect' : 'connect', () => {
      if (socket === client) send(connectPacket(c));
    });
    client.on('error', err => {
      if (socket === client) disconnect('MQTT ' + (err.code || 'socket error'));
    });
    client.on('close', () => {
      if (socket === client) disconnect('MQTT connection closed');
    });

    // TCP may split a Remaining Length, split a payload, or batch several frames.
    let partial = Buffer.alloc(0);
    client.on('data', chunk => {
      let buf = partial.length ? Buffer.concat([partial, chunk]) : chunk;
      while (socket === client && buf.length >= 2) {
        let pos = 1, size = 0, digit;
        do {
          if (pos === buf.length) { partial = buf; return; }
          digit = buf[pos++];
          size += (digit & 127) * Math.pow(128, pos - 2);
          if (size > 4096 || (pos === 5 && digit >= 128)) return disconnect('Invalid MQTT packet length');
        } while (digit >= 128);
        if (buf.length < pos + size) break;
        receive(buf[0], buf.slice(pos, pos + size));
        buf = buf.slice(pos + size);
      }
      partial = buf.length ? buf : Buffer.alloc(0);
    });
  }

  function test() {
    if (pendingTest) return pendingTest.promise;
    const test = {};
    test.promise = new Promise(resolve => { test.resolve = resolve; });
    pendingTest = test;
    if (status.mqttConnected) { publishState(true); ping(); }
    else start();
    return test.promise;
  }

  start();
  return {
    publishState, test,
    close() { stopped = true; clearTimeout(retry); disconnect(); }
  };
}

function createSmartHome(options) {
  const opts = options || {};
  const suffix = String(opts.deviceId || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 32);
  const defaults = suffix ? Object.assign({}, DEFAULTS, {
    deviceId: 'islamic_tv_' + suffix, baseTopic: 'islamic_tv/' + suffix
  }) : DEFAULTS;
  function normalize(prev, patch) {
    const value = mergeConfig(prev, patch, defaults);
    // Migrate the old shared defaults, retaining explicitly named installations.
    if (value.deviceId === DEFAULTS.deviceId) value.deviceId = defaults.deviceId;
    if (value.baseTopic === DEFAULTS.baseTopic) value.baseTopic = defaults.baseTopic;
    return value;
  }
  let config = defaults, mqtt = null, closed = false, writes = Promise.resolve();
  const requests = new Set();
  const status = {
    mqttEnabled: false, mqttConnected: false, lastMqttError: null, lastMqttAt: null,
    webhookEnabled: false, lastWebhookStatus: null, lastWebhookAt: null, lastEvent: null
  };
  const state = { nextPrayer: '', nowPlaying: '', displayMode: 'normal', adhan: false };
  let adhanTimer = null, scheduleTimer = null, next = null, reminded = 0;

  function getPublicConfig() {
    // The webhook path can itself be a Home Assistant credential.
    const { password, webhookToken, webhookUrl, ...safe } = config;
    return Object.assign(safe, {
      events: Object.assign({}, config.events),
      hasPassword: !!password, hasWebhookToken: !!webhookToken, hasWebhookUrl: !!webhookUrl
    });
  }

  function post(event, data) {
    if (closed || !config.webhookUrl) return Promise.resolve({ ok: false, error: 'Webhook not configured' });
    if (requests.size >= 4) return Promise.resolve({ ok: false, error: 'Webhook busy' });
    const timestamp = Date.now();
    const body = JSON.stringify({ source: 'islamic-tv-os', device: config.deviceId, event, timestamp, data });
    const headers = { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) };
    if (config.webhookToken) headers.Authorization = 'Bearer ' + config.webhookToken;
    return new Promise(resolve => {
      let req, timer, done = false;
      function finish(code, error) {
        if (done) return;
        done = true;
        clearTimeout(timer);
        requests.delete(cancel);
        if (req) req.destroy();
        if (!closed) {
          status.lastWebhookStatus = code || error;
          status.lastWebhookAt = Date.now();
        }
        resolve(error ? { ok: false, error, status: code } : { ok: true, status: code });
      }
      function cancel() { finish(0, 'Webhook cancelled'); }
      try {
        const url = new URL(config.webhookUrl);
        const transport = url.protocol === 'https:' ? https : http;
        req = transport.request(url, { method: 'POST', headers, agent: false, lookup: webhookLookup }, res => {
          res.on('error', () => finish(0, 'Webhook response failed'));
          res.resume();
          const code = res.statusCode;
          finish(code, code >= 200 && code < 300 ? null : 'Webhook HTTP ' + code);
        });
        requests.add(cancel);
        req.on('error', err => finish(0, err.code || 'Webhook request failed'));
        // Absolute deadline also covers DNS, TCP connect and TLS handshake.
        timer = setTimeout(() => finish(0, 'Webhook timed out'), 5000);
        req.end(body);
      } catch (_) { finish(0, 'Webhook request failed'); }
    });
  }

  function notify(event, data) {
    status.lastEvent = event;
    if (config.webhookEnabled && config.events[event]) post(event, data);
  }

  function setAdhan(active) {
    clearTimeout(adhanTimer);
    state.adhan = active;
    if (active) {
      // A missing audio completion event must not leave a retained ON indefinitely.
      adhanTimer = setTimeout(() => {
        state.adhan = false;
        if (mqtt) mqtt.publishState();
      }, 10 * 60000);
      adhanTimer.unref();
    }
  }

  function label(value) {
    return typeof value === 'string' && !value.includes('://') ? value.slice(0, 240) : '';
  }

  function setPrayer(prayer) {
    const time = Number(prayer.nextTime || prayer.timeMs);
    const key = label(prayer.nextKey || prayer.key);
    state.nextPrayer = label(prayer.nextName || prayer.name) || key;
    next = Number.isFinite(time) && time > 0 ? { time, key } : null;
  }

  function checkSchedule() {
    if (closed) return;
    const now = Date.now();
    if (typeof opts.getSchedule === 'function') {
      try {
        const list = opts.getSchedule();
        const upcoming = list.find(p => p.timeMs > now && /^(fajr|dhuhr|asr|maghrib|isha)$/.test(p.key));
        if (upcoming) setPrayer(upcoming);
      } catch (_) { /* The companion may still be starting up. */ }
    }
    if (next && next.time <= now) { next = null; state.nextPrayer = ''; }
    if (config.webhookEnabled && config.events.prayerSoon && next && next.time - now <= 300000 && reminded !== next.time) {
      reminded = next.time;
      notify('prayerSoon', { prayer: next.key || state.nextPrayer, timeMs: next.time });
    }
    if (mqtt) mqtt.publishState();
  }

  // Seed a snapshot without firing automations for pre-existing display/audio state.
  function updateState(snapshot) {
    if (closed || !snapshot) return;
    if (snapshot.prayers) setPrayer(snapshot.prayers);
    if (owns(snapshot, 'nextPrayer')) state.nextPrayer = label(snapshot.nextPrayer);
    if (owns(snapshot, 'nowPlaying')) {
      const np = snapshot.nowPlaying;
      state.nowPlaying = label(np && typeof np === 'object' ? np.title : np);
    }
    const mode = snapshot.display ? MODES[snapshot.display.step] : snapshot.displayMode;
    if (MODES.includes(mode)) state.displayMode = mode;
    if (typeof snapshot.adhan === 'boolean') setAdhan(snapshot.adhan);
    if (mqtt) mqtt.publishState();
  }

  function handleEvent(event) {
    if (closed || !event) return;
    switch (event.type) {
      case 'remote-state':
        return updateState(event);
      case 'display-mode': {
        const mode = MODES[event.step];
        if (!MODES.includes(mode) || mode === state.displayMode) return;
        const before = state.displayMode;
        state.displayMode = mode;
        if (before === 'night_dim' || mode === 'night_dim') notify('nightDim', { active: mode === 'night_dim', displayMode: mode });
        if (before === 'screen_off' || mode === 'screen_off') notify('screenOff', { active: mode === 'screen_off', displayMode: mode });
        break;
      }
      case 'adhan-fired':
        setAdhan(true);
        notify('adhan', { prayer: label(event.prayer), id: label(event.id) });
        break;
      case 'adhan-ended':
      case 'ended':
      case 'stopped':
      case 'error':
        setAdhan(false);
        state.nowPlaying = '';
        break;
      case 'playing':
        if (event.url && !/^offline:\/\/adhan-/.test(event.url)) setAdhan(false);
        if (event.title) state.nowPlaying = label(event.title);
        break;
      case 'prayer-soon':
        if (event.timeMs && event.timeMs === reminded) return;
        reminded = Number(event.timeMs) || 0;
        notify('prayerSoon', { prayer: label(event.prayer), timeMs: reminded });
        break;
      default:
        return;
    }
    if (mqtt) mqtt.publishState();
  }

  function apply(value) {
    const restart = ['enabled', 'host', 'port', 'tls', 'username', 'password', 'commandsEnabled',
      'baseTopic', 'discoveryPrefix', 'deviceId', 'deviceName'].some(k => value[k] !== config[k]);
    if (restart && mqtt) { mqtt.close(); mqtt = null; }
    if (!value.webhookEnabled || value.webhookUrl !== config.webhookUrl || value.webhookToken !== config.webhookToken) {
      for (const cancel of requests) cancel();
    }
    config = value;
    status.mqttEnabled = value.enabled;
    status.webhookEnabled = value.webhookEnabled;
    clearInterval(scheduleTimer);
    if (value.enabled || (value.webhookEnabled && value.events.prayerSoon)) {
      checkSchedule();
      scheduleTimer = setInterval(checkSchedule, 30000);
      scheduleTimer.unref();
    }
    if (restart) {
      status.lastMqttError = null;
      if (value.enabled) mqtt = createMqtt(value, status, state, opts.onCommand);
    }
  }

  function updateConfig(patch) {
    // Serialize read-modify-write operations so concurrent patches cannot lose secrets.
    const job = writes.then(async () => {
      if (closed) throw new Error('Smart home closed');
      const value = normalize(config, patch);
      if (opts.persist) await opts.persist(CONFIG_FILE, JSON.stringify(value));
      if (!closed) apply(value);
      return getPublicConfig();
    });
    writes = job.catch(() => {});
    return job;
  }

  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(adhanTimer);
    clearInterval(scheduleTimer);
    if (mqtt) { mqtt.close(); mqtt = null; }
    for (const cancel of requests) cancel();
  }

  try {
    const stored = opts.readStored ? opts.readStored(CONFIG_FILE, {}) : opts.config || {};
    apply(normalize(defaults, stored));
  } catch (_) {
    status.lastMqttError = 'Could not load smart home settings';
  }
  return {
    getPublicConfig, updateConfig, getStatus: () => Object.assign({}, status),
    handleEvent, updateState, close,
    testWebhook: () => post('test', {}),
    testMqtt: () => mqtt ? mqtt.test() : Promise.resolve({ ok: false, error: 'MQTT disabled' })
  };
}

module.exports = createSmartHome;
module.exports.createSmartHome = createSmartHome;
