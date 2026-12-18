/* Islamic TV v6.3 — Non-Rooted TV & Android TV Local Family Customization + QR/Short-Code Sync
 * Strict ES5 (LG webOS Chromium 68+ compatible — zero external CDN, 100% offline).
 * Exposes window.FamilySync (and module.exports in Node for testing).
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'islamic_tv_family_v1';
  var SETTINGS_KEY = 'itv.settings';
  var SETTINGS_FAST_KEY = 'itv.settings.fast';
  var SCHOLARS_PREFS_KEY = 'itv.scholars.prefs.v1';
  var PAYLOAD_PREFIX = 'ITV1:';
  var DEFAULT_SHARE_BASE = 'https://islamicdevcoder.github.io/islamic-tv-os/';
  var MAX_CODE_LEN = 4096;

  var VALID_THEMES = {
    'royal-navy': 1,
    'madinah-emerald': 1,
    'makkah-kiswah': 1,
    'andalus-sand': 1,
    'damascus-teal': 1
  };
  var VALID_TABS = {
    'youtube': 1,
    'channels': 1,
    'audio': 1,
    'mushaf': 1,
    'adhkar': 1,
    'qibla': 1,
    'library': 1
  };
  var IQAMA_KEYS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  var DEFAULT_IQAMA = { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 };

  var FALLBACK_SCHOLARS = [
    { id: 'huwayni', nameAr: 'الشيخ أبو إسحاق الحويني', nameEn: 'Abu Ishaq Al-Heweny' },
    { id: 'ahmed-elsayed', nameAr: 'الشيخ أحمد السيد', nameEn: 'Ahmed Al-Sayed' },
    { id: 'mohammed-khairy', nameAr: 'الشيخ محمد خيري', nameEn: 'Mohammed Khairy' },
    { id: 'othman-alkhamis', nameAr: 'الشيخ عثمان الخميس', nameEn: 'Othman Al-Khamis' },
    { id: 'ibn-uthaymeen', nameAr: 'الشيخ ابن عثيمين', nameEn: 'Ibn Uthaymeen' },
    { id: 'tim-humble', nameAr: 'الأستاذ تيم همبل', nameEn: 'Tim Humble' },
    { id: 'assim-alhakeem', nameAr: 'الشيخ عاصم الحكيم', nameEn: 'Assim Al-Hakeem' },
    { id: 'mufti-menk', nameAr: 'المفتي إسماعيل منك', nameEn: 'Mufti Menk' },
    { id: 'shoman', nameAr: 'الشيخ حازم شومان', nameEn: 'Hazem Shoman' },
    { id: 'mamdouh', nameAr: 'الشيخ ياسر ممدوح', nameEn: 'Yasser Mamdouh' },
    { id: 'zad', nameAr: 'قناة زاد العلمية', nameEn: 'Zad Academy' }
  ];

  var TAB_CATALOG = [
    { id: 'youtube', nameAr: 'دروس الشيوخ (يوتيوب)', nameEn: 'Scholars & YouTube' },
    { id: 'channels', nameAr: 'القنوات الإسلامية', nameEn: 'Islamic TV Channels' },
    { id: 'audio', nameAr: 'الإذاعات والتلاوات', nameEn: 'Audio & Quran Radios' },
    { id: 'mushaf', nameAr: 'المصحف الشريف', nameEn: 'Holy Mushaf' },
    { id: 'adhkar', nameAr: 'الأذكار والأدعية', nameEn: 'Adhkar & Duas' },
    { id: 'qibla', nameAr: 'بوصلة القبلة', nameEn: 'Qibla Compass' }
  ];

  /* ═══════════════════════════════════════════════════ ES5 utilities */
  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function trimStr(v) {
    return typeof v === 'string' ? v.replace(/^\s+|\s+$/g, '') : '';
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function lsGet(k) {
    try { return typeof localStorage !== 'undefined' ? localStorage.getItem(k) : null; }
    catch (e) { return null; }
  }

  function lsSet(k, v) {
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(k, v); }
    catch (e) {}
  }

  function jsonParseSafe(str) {
    if (typeof str !== 'string' || !str) return null;
    try {
      return JSON.parse(str, function (key, val) {
        if (key === '__proto__' || key === 'constructor' || key === 'prototype') return undefined;
        return val;
      });
    } catch (e) {
      return null;
    }
  }

  function clampInt(n, min, max, fallback) {
    var v = Number(n);
    if (isNaN(v) || !isFinite(v)) return fallback;
    v = Math.floor(v);
    if (v < min) return min;
    if (v > max) return max;
    return v;
  }

  function cleanIdArray(arr, allowMap, maxCount) {
    if (!arr || typeof arr.length !== 'number' || Object.prototype.toString.call(arr) !== '[object Array]') return [];
    var seen = {};
    var out = [];
    var limit = maxCount || 80;
    for (var i = 0; i < arr.length && out.length < limit; i++) {
      var s = trimStr(String(arr[i] == null ? '' : arr[i])).slice(0, 64);
      if (!s || !/^[A-Za-z0-9_-]{1,64}$/.test(s)) continue;
      if (allowMap && !hasOwn(allowMap, s)) continue;
      if (!hasOwn(seen, s)) {
        seen[s] = 1;
        out.push(s);
      }
    }
    return out;
  }

  function indexOfStr(arr, val) {
    if (!arr) return -1;
    for (var i = 0; i < arr.length; i++) {
      if (arr[i] === val) return i;
    }
    return -1;
  }

  /* ═══════════════════════════════════════════════════ Pure-ES5 UTF-8 & Base64URL */
  function utf8Encode(str) {
    var s = String(str == null ? '' : str);
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var c = s.charCodeAt(i);
      if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        var next = s.charCodeAt(i + 1);
        if (next >= 0xDC00 && next <= 0xDFFF) {
          c = ((c - 0xD800) << 10) + (next - 0xDC00) + 0x10000;
          i++;
        }
      }
      if (c < 0x80) {
        out.push(c);
      } else if (c < 0x800) {
        out.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F));
      } else if (c < 0x10000) {
        out.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
      } else {
        out.push(
          0xF0 | (c >> 18),
          0x80 | ((c >> 12) & 0x3F),
          0x80 | ((c >> 6) & 0x3F),
          0x80 | (c & 0x3F)
        );
      }
    }
    return out;
  }

  function utf8Decode(bytes) {
    var out = '';
    var i = 0;
    var len = bytes.length;
    while (i < len) {
      var b1 = bytes[i++];
      if (b1 < 0x80) {
        out += String.fromCharCode(b1);
      } else if ((b1 & 0xE0) === 0xC0) {
        if (i >= len) return null;
        var b2 = bytes[i++];
        if ((b2 & 0xC0) !== 0x80) return null;
        var cp2 = ((b1 & 0x1F) << 6) | (b2 & 0x3F);
        if (cp2 < 0x80) return null;
        out += String.fromCharCode(cp2);
      } else if ((b1 & 0xF0) === 0xE0) {
        if (i + 1 >= len) return null;
        var e2 = bytes[i++], e3 = bytes[i++];
        if ((e2 & 0xC0) !== 0x80 || (e3 & 0xC0) !== 0x80) return null;
        var cp3 = ((b1 & 0x0F) << 12) | ((e2 & 0x3F) << 6) | (e3 & 0x3F);
        if (cp3 < 0x800 || (cp3 >= 0xD800 && cp3 <= 0xDFFF)) return null;
        out += String.fromCharCode(cp3);
      } else if ((b1 & 0xF8) === 0xF0) {
        if (i + 2 >= len) return null;
        var f2 = bytes[i++], f3 = bytes[i++], f4 = bytes[i++];
        if ((f2 & 0xC0) !== 0x80 || (f3 & 0xC0) !== 0x80 || (f4 & 0xC0) !== 0x80) return null;
        var cp4 = ((b1 & 0x07) << 18) | ((f2 & 0x3F) << 12) | ((f3 & 0x3F) << 6) | (f4 & 0x3F);
        if (cp4 < 0x10000 || cp4 > 0x10FFFF) return null;
        cp4 -= 0x10000;
        out += String.fromCharCode(0xD800 + (cp4 >> 10), 0xDC00 + (cp4 & 0x3FF));
      } else {
        return null;
      }
    }
    return out;
  }

  var B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  var B64_REV = {};
  (function () {
    for (var i = 0; i < B64_CHARS.length; i++) B64_REV[B64_CHARS.charAt(i)] = i;
    B64_REV['+'] = 62;
    B64_REV['/'] = 63;
  })();

  function base64UrlEncodeBytes(bytes) {
    var out = '';
    var i = 0;
    var len = bytes.length;
    while (i < len) {
      var a = bytes[i++];
      var hasB = i < len;
      var b = hasB ? bytes[i++] : 0;
      var hasC = i < len;
      var c = hasC ? bytes[i++] : 0;
      var triple = (a << 16) | (b << 8) | c;
      out += B64_CHARS.charAt((triple >> 18) & 63);
      out += B64_CHARS.charAt((triple >> 12) & 63);
      if (hasB) out += B64_CHARS.charAt((triple >> 6) & 63);
      if (hasC) out += B64_CHARS.charAt(triple & 63);
    }
    return out;
  }

  function base64UrlDecodeBytes(str) {
    var clean = String(str || '').replace(/=+$/, '');
    if (!clean || clean.length % 4 === 1) return null;
    if (!/^[A-Za-z0-9_-]+$/.test(clean)) return null;
    var out = [];
    var i = 0;
    var len = clean.length;
    while (i < len) {
      var v1 = B64_REV[clean.charAt(i++)];
      var v2 = B64_REV[clean.charAt(i++)];
      var has3 = i < len;
      var v3 = has3 ? B64_REV[clean.charAt(i++)] : 0;
      var has4 = i < len;
      var v4 = has4 ? B64_REV[clean.charAt(i++)] : 0;
      if (v1 === undefined || v2 === undefined || v3 === undefined || v4 === undefined) return null;
      var triple = (v1 << 18) | (v2 << 12) | (v3 << 6) | v4;
      out.push((triple >> 16) & 255);
      if (has3) out.push((triple >> 8) & 255);
      if (has4) out.push(triple & 255);
    }
    return out;
  }

  /* ═══════════════════════════════════════════════════ Pure-ES5 SHA-256 (for local PIN hash) */
  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];

  function rotr(x, n) {
    return (x >>> n) | (x << (32 - n));
  }

  function sha256Hex(str) {
    var msg = utf8Encode(str);
    var bitLen = msg.length * 8;
    msg.push(0x80);
    while ((msg.length % 64) !== 56) msg.push(0);
    var hiLen = Math.floor(bitLen / 4294967296);
    var loLen = bitLen >>> 0;
    msg.push((hiLen >>> 24) & 255, (hiLen >>> 16) & 255, (hiLen >>> 8) & 255, hiLen & 255);
    msg.push((loLen >>> 24) & 255, (loLen >>> 16) & 255, (loLen >>> 8) & 255, loLen & 255);

    var h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
    var h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
    var w = new Array(64);

    for (var offset = 0; offset < msg.length; offset += 64) {
      var i;
      for (i = 0; i < 16; i++) {
        var j = offset + i * 4;
        w[i] = ((msg[j] << 24) | (msg[j + 1] << 16) | (msg[j + 2] << 8) | msg[j + 3]) >>> 0;
      }
      for (i = 16; i < 64; i++) {
        var s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
        var s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
        w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
      }
      var a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
      for (i = 0; i < 64; i++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ ((~e) & g);
        var t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + t1) >>> 0;
        d = c; c = b; b = a; a = (t1 + t2) >>> 0;
      }
      h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
      h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
    }

    var hs = [h0, h1, h2, h3, h4, h5, h6, h7];
    var hex = '';
    for (var k = 0; k < hs.length; k++) {
      var part = hs[k].toString(16);
      while (part.length < 8) part = '0' + part;
      hex += part;
    }
    return hex;
  }

  function randomSaltHex() {
    var out = '';
    var i;
    if (typeof crypto !== 'undefined' && crypto && typeof crypto.getRandomValues === 'function') {
      var buf = new Uint8Array(8);
      crypto.getRandomValues(buf);
      for (i = 0; i < buf.length; i++) {
        var h = buf[i].toString(16);
        out += h.length < 2 ? ('0' + h) : h;
      }
      return out;
    }
    for (i = 0; i < 16; i++) {
      out += Math.floor(Math.random() * 16).toString(16);
    }
    return out;
  }

  function hashPin(pin, existingSalt) {
    var clean = String(pin == null ? '' : pin).replace(/\D/g, '');
    if (!/^\d{4}$/.test(clean)) return '';
    var salt = (existingSalt && /^[a-f0-9]{8,32}$/i.test(existingSalt)) ? existingSalt.toLowerCase() : randomSaltHex();
    // 16 rounds of salted SHA-256 in pure ES5 (fast on TV CPU, non-plain-text)
    var acc = 'itv-pin:' + salt + ':' + clean;
    for (var i = 0; i < 16; i++) acc = sha256Hex(acc + ':' + salt + ':' + i);
    return 'fs256:' + salt + ':' + acc.slice(0, 32);
  }

  function verifyPin(pin, storedHash) {
    if (!storedHash || typeof storedHash !== 'string') return false;
    var m = storedHash.match(/^fs256:([a-f0-9]{8,32}):([a-f0-9]{32})$/i);
    if (!m) return false;
    var expected = hashPin(pin, m[1]);
    if (!expected || expected.length !== storedHash.length) return false;
    var diff = 0;
    for (var i = 0; i < expected.length; i++) {
      diff |= expected.charCodeAt(i) ^ storedHash.charCodeAt(i);
    }
    return diff === 0;
  }

  /* ═══════════════════════════════════════════════════ Pure-ES5 ISO/IEC 18004 QR Code SVG */
  var QR_EXP = new Array(512);
  var QR_LOG = new Array(256);
  (function () {
    var x = 1, i;
    for (i = 0; i < 255; i++) {
      QR_EXP[i] = x;
      QR_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (i = 255; i < 512; i++) QR_EXP[i] = QR_EXP[i - 255];
  })();

  function qrGfMul(a, b) {
    return (a && b) ? QR_EXP[QR_LOG[a] + QR_LOG[b]] : 0;
  }

  function qrRsGen(deg) {
    var p = [1];
    for (var i = 0; i < deg; i++) {
      var nxt = new Array(p.length + 1);
      var j;
      for (j = 0; j < nxt.length; j++) nxt[j] = 0;
      for (j = 0; j < p.length; j++) {
        nxt[j] ^= p[j];
        nxt[j + 1] ^= qrGfMul(p[j], QR_EXP[i]);
      }
      p = nxt;
    }
    return p;
  }

  function qrRsRem(data, ecLen) {
    var gen = qrRsGen(ecLen);
    var rem = new Array(ecLen);
    var i, j;
    for (i = 0; i < ecLen; i++) rem[i] = 0;
    for (i = 0; i < data.length; i++) {
      var f = data[i] ^ rem[0];
      for (j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
      rem[ecLen - 1] = 0;
      if (f) {
        for (j = 0; j < ecLen; j++) rem[j] ^= qrGfMul(gen[j + 1], f);
      }
    }
    return rem;
  }

  // EC-L table: [totalDataBytes, ecBytesPerBlock, numBlocks, alignmentCenters] (Versions 1..25)
  var QR_VER = [
    null,
    [19, 7, 1, []],
    [34, 10, 1, [6, 18]],
    [55, 15, 1, [6, 22]],
    [80, 20, 1, [6, 26]],
    [108, 26, 1, [6, 30]],
    [136, 18, 2, [6, 34]],
    [156, 20, 2, [6, 22, 38]],
    [194, 24, 2, [6, 24, 42]],
    [232, 30, 2, [6, 26, 46]],
    [274, 18, 4, [6, 28, 50]],
    [324, 20, 4, [6, 30, 54]],
    [370, 24, 4, [6, 32, 58]],
    [428, 26, 4, [6, 34, 62]],
    [461, 30, 4, [6, 26, 46, 66]],
    [523, 22, 6, [6, 26, 48, 70]],
    [589, 24, 6, [6, 26, 50, 74]],
    [647, 28, 6, [6, 30, 54, 78]],
    [721, 30, 6, [6, 30, 56, 82]],
    [795, 28, 7, [6, 30, 58, 86]],
    [861, 28, 8, [6, 34, 62, 90]],
    [932, 28, 8, [6, 28, 50, 72, 94]],
    [1006, 28, 9, [6, 26, 50, 74, 98]],
    [1094, 30, 9, [6, 30, 54, 78, 102]],
    [1174, 30, 10, [6, 28, 54, 80, 106]],
    [1276, 26, 12, [6, 32, 58, 84, 110]]
  ];

  function encodeQrMatrix(text) {
    var str = String(text == null ? '' : text);
    var bytes = utf8Encode(str);
    var utf8 = bytes.length !== str.length;
    var v = 1;
    while (v < QR_VER.length && (4 + (v < 10 ? 8 : 16) + (utf8 ? 12 : 0) + bytes.length * 8) > QR_VER[v][0] * 8) {
      v++;
    }
    if (v >= QR_VER.length) return null;
    var spec = QR_VER[v];
    var dataCap = spec[0];
    var ecLen = spec[1];
    var blocks = spec[2];
    var align = spec[3];
    var size = 17 + 4 * v;

    var bits = [];
    function pushBits(val, len) {
      for (var bi = len - 1; bi >= 0; bi--) bits.push((val >> bi) & 1);
    }
    if (utf8) { pushBits(7, 4); pushBits(26, 8); }
    pushBits(4, 4);
    pushBits(bytes.length, v < 10 ? 8 : 16);
    var i, j, b;
    for (i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    pushBits(0, Math.min(4, dataCap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);

    var data = new Array(dataCap);
    var byteLen = bits.length / 8;
    for (i = 0; i < byteLen; i++) {
      var byteVal = 0;
      for (j = 0; j < 8; j++) byteVal = (byteVal << 1) | bits[i * 8 + j];
      data[i] = byteVal;
    }
    var padFlip = 0;
    for (i = byteLen; i < dataCap; i++) {
      data[i] = padFlip ? 0x11 : 0xEC;
      padFlip ^= 1;
    }

    var blkSize = Math.floor(dataCap / blocks);
    var shortCount = blocks - (dataCap % blocks);
    var dBlks = [];
    var eBlks = [];
    var offset = 0;
    for (b = 0; b < blocks; b++) {
      var end = offset + blkSize + (b >= shortCount ? 1 : 0);
      var slice = data.slice(offset, end);
      offset = end;
      dBlks.push(slice);
      eBlks.push(qrRsRem(slice, ecLen));
    }

    var code = [];
    for (i = 0; i <= blkSize; i++) {
      for (b = 0; b < blocks; b++) {
        if (i < dBlks[b].length) code.push(dBlks[b][i]);
      }
    }
    for (i = 0; i < ecLen; i++) {
      for (b = 0; b < blocks; b++) code.push(eBlks[b][i]);
    }

    var mod = new Array(size);
    var isFn = new Array(size);
    for (i = 0; i < size; i++) {
      mod[i] = new Array(size);
      isFn[i] = new Array(size);
      for (j = 0; j < size; j++) { mod[i][j] = -1; isFn[i][j] = 0; }
    }

    function setFn(r, c, val) {
      if (r >= 0 && r < size && c >= 0 && c < size) {
        mod[r][c] = val ? 1 : 0;
        isFn[r][c] = 1;
      }
    }

    function drawFinder(tr, tc) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var d = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
          setFn(tr + dr, tc + dc, (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) && (d !== 2));
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    for (i = 8; i < size - 8; i++) {
      setFn(6, i, (i & 1) === 0);
      setFn(i, 6, (i & 1) === 0);
    }

    for (i = 0; i < align.length; i++) {
      for (j = 0; j < align.length; j++) {
        var ar = align[i], ac = align[j];
        if ((ar === 6 && (ac === 6 || ac === size - 7)) || (ac === 6 && ar === size - 7)) continue;
        for (var adr = -2; adr <= 2; adr++) {
          for (var adc = -2; adc <= 2; adc++) {
            setFn(ar + adr, ac + adc, Math.max(Math.abs(adr), Math.abs(adc)) !== 1);
          }
        }
      }
    }

    if (v >= 7) {
      var rem = v << 12;
      for (i = 17; i >= 12; i--) {
        if ((rem >> i) & 1) rem ^= 0x1F25 << (i - 12);
      }
      var verBits = (v << 12) | rem;
      for (i = 0; i < 18; i++) {
        var va = size - 11 + (i % 3);
        var vb = Math.floor(i / 3);
        var vbit = (verBits >> i) & 1;
        setFn(va, vb, vbit);
        setFn(vb, va, vbit);
      }
    }

    for (i = 0; i < 9; i++) {
      if (!isFn[8][i]) setFn(8, i, 0);
      if (!isFn[i][8]) setFn(i, 8, 0);
    }
    for (i = size - 8; i < size; i++) {
      setFn(8, i, 0);
      setFn(i, 8, 0);
    }

    // Zigzag placement + Mask 0 ((r + c) % 2 === 0)
    var bitIdx = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      var up = (((size - 1 - right) >> 1) & 1) === 0;
      for (var step = 0; step < size; step++) {
        var r = up ? (size - 1 - step) : step;
        for (var k = 0; k < 2; k++) {
          var c = right - k;
          if (isFn[r][c]) continue;
          var bit = 0;
          if (bitIdx < code.length * 8) {
            bit = (code[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          }
          bitIdx++;
          if (((r + c) & 1) === 0) bit ^= 1;
          mod[r][c] = bit;
        }
      }
    }

    // Format info: EC-L (01) + Mask 0 (000) => 0x77C4
    var fmt = 0x77C4;
    function fbit(idx) { return (fmt >> idx) & 1; }
    for (i = 0; i <= 5; i++) mod[8][i] = fbit(14 - i);
    mod[8][7] = fbit(8);
    mod[8][8] = fbit(7);
    mod[7][8] = fbit(6);
    for (i = 0; i <= 5; i++) mod[5 - i][8] = fbit(5 - i);
    for (i = 0; i < 8; i++) mod[8][size - 1 - i] = fbit(i);
    for (i = 0; i < 7; i++) mod[size - 1 - i][8] = fbit(14 - i);
    mod[size - 8][8] = 1;

    return mod;
  }

  function renderQrSvg(text, opts) {
    var m = encodeQrMatrix(text);
    if (!m) return '';
    var n = m.length;
    var q = 4;
    var tot = n + q * 2;
    var fg = (opts && opts.fg) ? String(opts.fg) : 'black';
    var bg = (opts && opts.bg) ? String(opts.bg) : 'white';
    var parts = [];
    for (var r = 0; r < n; r++) {
      for (var c = 0; c < n; c++) {
        if (m[r][c]) parts.push('M' + (c + q) + ',' + (r + q) + 'h1v1h-1z');
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + tot + ' ' + tot +
      '" shape-rendering="crispEdges" width="100%" height="100%" role="img" aria-label="QR Code">' +
      '<rect width="' + tot + '" height="' + tot + '" fill="' + escHtml(bg) + '"/>' +
      '<path fill="' + escHtml(fg) + '" d="' + parts.join('') + '"/></svg>';
  }

  /* ═══════════════════════════════════════════════════ Payload schema & encode/decode */
  function defaultConfig() {
    return {
      v: 1,
      mode: 'advanced',
      safe: 0,
      lang: 'ar',
      theme: 'royal-navy',
      cityId: 'cairo',
      hiddenScholars: [],
      hiddenTabs: [],
      hiddenBooks: [],
      adhanEnabled: 0,
      iqama: { fajr: 20, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 },
      pinHash: ''
    };
  }

  function sanitizeConfig(raw) {
    var base = defaultConfig();
    if (!raw || typeof raw !== 'object') return base;

    base.v = 1;
    base.mode = (raw.mode === 'simple' || raw.uiMode === 'simple') ? 'simple' : 'advanced';
    base.safe = (raw.safe === 1 || raw.safe === true || raw.safeMode === true) ? 1 : 0;

    var lang = trimStr(raw.lang).toLowerCase();
    if (/^[a-z]{2}$/.test(lang)) base.lang = lang;

    var theme = trimStr(raw.theme);
    if (hasOwn(VALID_THEMES, theme)) base.theme = theme;

    var cityId = trimStr(raw.cityId);
    if (/^[a-z0-9_-]{2,40}$/i.test(cityId)) base.cityId = cityId;

    base.hiddenScholars = cleanIdArray(raw.hiddenScholars || raw.hiddenSheikhs, null, 80);
    base.hiddenTabs = cleanIdArray(raw.hiddenTabs, VALID_TABS, 10);
    base.hiddenBooks = cleanIdArray(raw.hiddenBooks, null, 60);

    var adEn = raw.adhanEnabled;
    if (adEn === undefined && raw.adhan && typeof raw.adhan === 'object') adEn = raw.adhan.enabled;
    base.adhanEnabled = (adEn === 1 || adEn === true) ? 1 : 0;

    var iqRaw = raw.iqama && typeof raw.iqama === 'object' ? raw.iqama : {};
    var iq = {};
    for (var i = 0; i < IQAMA_KEYS.length; i++) {
      var k = IQAMA_KEYS[i];
      iq[k] = clampInt(iqRaw[k], 0, 60, DEFAULT_IQAMA[k]);
    }
    base.iqama = iq;

    var ph = trimStr(raw.pinHash);
    if (/^(?:fs256:[a-f0-9]{8,32}:[a-f0-9]{32}|[a-f0-9]{32}\.[a-f0-9]{64})$/i.test(ph)) {
      base.pinHash = ph;
    }

    return base;
  }

  function encode(config) {
    var clean = sanitizeConfig(config);
    var compact = {
      v: 1,
      mode: clean.mode,
      safe: clean.safe,
      lang: clean.lang,
      theme: clean.theme,
      cityId: clean.cityId,
      adhanEnabled: clean.adhanEnabled
    };
    if (clean.hiddenScholars.length) compact.hiddenScholars = clean.hiddenScholars;
    if (clean.hiddenTabs.length) compact.hiddenTabs = clean.hiddenTabs;
    if (clean.hiddenBooks.length) compact.hiddenBooks = clean.hiddenBooks;

    var iqDiff = false;
    for (var i = 0; i < IQAMA_KEYS.length; i++) {
      var k = IQAMA_KEYS[i];
      if (clean.iqama[k] !== DEFAULT_IQAMA[k]) { iqDiff = true; break; }
    }
    if (iqDiff) compact.iqama = clean.iqama;
    if (clean.pinHash) compact.pinHash = clean.pinHash;

    var bytes = utf8Encode(JSON.stringify(compact));
    return PAYLOAD_PREFIX + base64UrlEncodeBytes(bytes);
  }

  function extractRawCode(input) {
    var s = trimStr(String(input == null ? '' : input));
    if (!s) return '';
    // Support full URL like https://.../?family=ITV1:... or #family=ITV1:...
    var m = s.match(/[?&#]family=([^&#\s]+)/i);
    if (m && m[1]) {
      try { s = decodeURIComponent(m[1]); } catch (e) { s = m[1]; }
    }
    s = trimStr(s);
    if (/^ITV1-/i.test(s)) s = PAYLOAD_PREFIX + s.slice(5);
    return s;
  }

  function validate(input) {
    var code = extractRawCode(input);
    if (!code) return { ok: false, error: 'Empty code' };
    if (code.length > MAX_CODE_LEN) return { ok: false, error: 'Code too long' };
    if (code.slice(0, PAYLOAD_PREFIX.length) !== PAYLOAD_PREFIX) {
      return { ok: false, error: 'Invalid prefix (expected ITV1:)' };
    }
    var b64 = code.slice(PAYLOAD_PREFIX.length);
    var bytes = base64UrlDecodeBytes(b64);
    if (!bytes || !bytes.length) return { ok: false, error: 'Invalid base64url encoding' };
    var jsonStr = utf8Decode(bytes);
    if (!jsonStr) return { ok: false, error: 'Invalid UTF-8 payload' };
    var obj = jsonParseSafe(jsonStr);
    if (!obj || typeof obj !== 'object' || Object.prototype.toString.call(obj) === '[object Array]') {
      return { ok: false, error: 'Malformed JSON object' };
    }
    if (obj.v !== 1) return { ok: false, error: 'Unsupported payload version' };
    if (obj.mode !== undefined && obj.mode !== 'simple' && obj.mode !== 'advanced') {
      return { ok: false, error: 'Invalid mode' };
    }
    if (obj.theme !== undefined && !hasOwn(VALID_THEMES, String(obj.theme))) {
      return { ok: false, error: 'Invalid theme' };
    }
    return { ok: true, data: sanitizeConfig(obj), code: code };
  }

  function decode(input) {
    var res = validate(input);
    return res.ok ? res.data : null;
  }

  function buildShareUrl(config, baseUrl) {
    var code = (typeof config === 'string') ? extractRawCode(config) : encode(config);
    var base = trimStr(baseUrl) || DEFAULT_SHARE_BASE;
    var sep = base.indexOf('?') >= 0 ? '&' : '?';
    return base + sep + 'family=' + encodeURIComponent(code);
  }

  /* ═══════════════════════════════════════════════════ Local storage & live app sync */
  function readCurrentAppState() {
    var cfg = defaultConfig();
    var stored = jsonParseSafe(lsGet(STORAGE_KEY));
    if (stored && typeof stored === 'object') {
      cfg = sanitizeConfig(stored);
    }

    // Merge live app settings if stored config has not been saved yet
    var appSettings = jsonParseSafe(lsGet(SETTINGS_KEY)) || jsonParseSafe(lsGet(SETTINGS_FAST_KEY));
    if (appSettings && typeof appSettings === 'object') {
      if (!stored) {
        if (appSettings.uiMode === 'simple' || appSettings.uiMode === 'advanced') cfg.mode = appSettings.uiMode;
        if (typeof appSettings.safeMode === 'boolean') cfg.safe = appSettings.safeMode ? 1 : 0;
        if (typeof appSettings.lang === 'string' && /^[a-z]{2}$/i.test(appSettings.lang)) cfg.lang = appSettings.lang.toLowerCase();
        if (typeof appSettings.theme === 'string' && hasOwn(VALID_THEMES, appSettings.theme)) cfg.theme = appSettings.theme;
        if (typeof appSettings.cityId === 'string' && /^[a-z0-9_-]{2,40}$/i.test(appSettings.cityId)) cfg.cityId = appSettings.cityId;
        if (appSettings.adhan && typeof appSettings.adhan.enabled === 'boolean') cfg.adhanEnabled = appSettings.adhan.enabled ? 1 : 0;
        if (appSettings.iqama && typeof appSettings.iqama === 'object') {
          for (var i = 0; i < IQAMA_KEYS.length; i++) {
            var k = IQAMA_KEYS[i];
            if (appSettings.iqama[k] != null) cfg.iqama[k] = clampInt(appSettings.iqama[k], 0, 60, DEFAULT_IQAMA[k]);
          }
        }
      }
    }

    var sp = jsonParseSafe(lsGet(SCHOLARS_PREFS_KEY));
    if (!stored && sp && sp.hidden && sp.hidden.length) {
      cfg.hiddenScholars = cleanIdArray(sp.hidden, null, 80);
    }
    return cfg;
  }

  function applyHiddenTabsStyle(hiddenTabs) {
    if (typeof document === 'undefined' || !document.head) return;
    var styleId = 'itv-family-tabs-style';
    var el = document.getElementById(styleId);
    var list = cleanIdArray(hiddenTabs, VALID_TABS, 10);
    if (!list.length) {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      return;
    }
    var rules = [];
    for (var i = 0; i < list.length; i++) {
      var t = list[i];
      rules.push('[data-room="' + t + '"], [data-action="room"][data-arg="' + t + '"], #nav-' + t + ' { display: none !important; }');
    }
    if (!el) {
      el = document.createElement('style');
      el.id = styleId;
      document.head.appendChild(el);
    }
    el.textContent = rules.join('\n');
  }

  function showToast(msg) {
    if (root && root.IslamicApp && typeof root.IslamicApp.toast === 'function') {
      try { root.IslamicApp.toast(msg); return; } catch (e) {}
    }
    if (typeof document === 'undefined' || !document.body) return;
    var id = 'itv-family-toast';
    var el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.style.cssText = 'position:fixed;bottom:28px;left:50%;transform:translateX(-50%);z-index:10050;' +
        'background:var(--glass);color:var(--gold-hi);border:1px solid var(--gold-line-strong);' +
        'padding:12px 24px;border-radius:999px;font-size:17px;font-weight:600;' +
        'box-shadow:var(--shadow-lg, none);transition:opacity 0.25s;pointer-events:none;';
      document.body.appendChild(el);
    }
    el.textContent = String(msg || '');
    el.style.opacity = '1';
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.style.opacity = '0'; }, 3200);
  }

  function applyConfig(rawCfg, opts) {
    var cfg = sanitizeConfig(rawCfg);
    var silent = !!(opts && opts.silent);

    // 1. Save canonical local family record
    lsSet(STORAGE_KEY, JSON.stringify(cfg));

    // 2. Sync into app localStorage settings (itv.settings & itv.settings.fast)
    var s = jsonParseSafe(lsGet(SETTINGS_KEY)) || jsonParseSafe(lsGet(SETTINGS_FAST_KEY)) || {};
    if (typeof s !== 'object' || !s) s = {};
    s.uiMode = cfg.mode;
    s.safeMode = !!cfg.safe;
    s.lang = cfg.lang;
    s.theme = cfg.theme;
    s.cityId = cfg.cityId;
    if (!s.adhan || typeof s.adhan !== 'object') s.adhan = {};
    s.adhan.enabled = !!cfg.adhanEnabled;
    s.iqama = {
      fajr: cfg.iqama.fajr,
      dhuhr: cfg.iqama.dhuhr,
      asr: cfg.iqama.asr,
      maghrib: cfg.iqama.maghrib,
      isha: cfg.iqama.isha
    };
    if (cfg.hiddenBooks.length && s.books && Object.prototype.toString.call(s.books) === '[object Array]') {
      var filteredBooks = [];
      for (var bi = 0; bi < s.books.length; bi++) {
        if (indexOfStr(cfg.hiddenBooks, s.books[bi]) < 0) filteredBooks.push(s.books[bi]);
      }
      if (filteredBooks.length) s.books = filteredBooks;
    }
    lsSet(SETTINGS_KEY, JSON.stringify(s));
    lsSet(SETTINGS_FAST_KEY, JSON.stringify(s));

    // 3. Sync scholar library hidden preferences (itv.scholars.prefs.v1)
    var sp = jsonParseSafe(lsGet(SCHOLARS_PREFS_KEY)) || { hidden: [], pinned: [], langFilter: '', subView: 'libraries', dirty: false, synced: '' };
    if (typeof sp !== 'object' || !sp) sp = { hidden: [], pinned: [] };
    sp.hidden = cfg.hiddenScholars.slice(0);
    if (sp.pinned && Object.prototype.toString.call(sp.pinned) === '[object Array]') {
      var nextPin = [];
      for (var pi = 0; pi < sp.pinned.length; pi++) {
        if (indexOfStr(sp.hidden, sp.pinned[pi]) < 0) nextPin.push(sp.pinned[pi]);
      }
      sp.pinned = nextPin;
    }
    lsSet(SCHOLARS_PREFS_KEY, JSON.stringify(sp));

    // 4. Live DOM & runtime IslamicApp updates
    if (typeof document !== 'undefined') {
      try {
        if (document.documentElement) {
          document.documentElement.setAttribute('data-theme', cfg.theme);
        }
        var stage = document.getElementById('stage');
        if (stage) stage.setAttribute('data-ui', cfg.mode);
        if (document.body) {
          if (cfg.mode === 'simple') document.body.classList.add('simple-mode');
          else document.body.classList.remove('simple-mode');
        }
        var safeBadge = document.getElementById('safe-badge');
        if (safeBadge) safeBadge.hidden = !cfg.safe;
      } catch (e) {}
      applyHiddenTabsStyle(cfg.hiddenTabs);
    }

    if (root && root.IslamicApp) {
      try {
        if (typeof root.IslamicApp.applyLocalCustom === 'function') {
          root.IslamicApp.applyLocalCustom({ hiddenSheikhs: cfg.hiddenScholars.slice(0) });
        }
        if (typeof root.IslamicApp.setTheme === 'function') root.IslamicApp.setTheme(cfg.theme);
        if (typeof root.IslamicApp.setLang === 'function') root.IslamicApp.setLang(cfg.lang);
        if (typeof root.IslamicApp.setCity === 'function') root.IslamicApp.setCity(cfg.cityId);
      } catch (e) {}
    }

    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      try {
        var ev;
        if (typeof CustomEvent === 'function') {
          ev = new CustomEvent('islamic-tv-family-updated', { detail: cfg });
        } else if (typeof document !== 'undefined' && document.createEvent) {
          ev = document.createEvent('CustomEvent');
          ev.initCustomEvent('islamic-tv-family-updated', false, false, cfg);
        }
        if (ev) window.dispatchEvent(ev);
      } catch (e) {}
    }

    if (!silent) {
      showToast(isRtlLang(cfg.lang) ? 'تم تطبيق إعدادات الأسرة بنجاح' : 'Family settings applied');
    }
    return cfg;
  }

  function applyCode(code, opts) {
    var res = validate(code);
    if (!res.ok) return { ok: false, error: res.error };
    var applied = applyConfig(res.data, opts);
    return { ok: true, config: applied };
  }

  function isRtlLang(lang) {
    var l = lang || (readCurrentAppState().lang || 'ar');
    return l === 'ar' || l === 'ur' || l === 'fa';
  }

  function getScholarCatalog() {
    var map = {};
    var out = [];
    function add(id, nameAr, nameEn) {
      if (!id || hasOwn(map, id)) return;
      map[id] = 1;
      out.push({ id: id, nameAr: nameAr || id, nameEn: nameEn || nameAr || id });
    }
    var i;
    if (root && root.IslamicApp && typeof root.IslamicApp.getBaseData === 'function') {
      try {
        var bd = root.IslamicApp.getBaseData();
        if (bd && bd.sheikhs && bd.sheikhs.length) {
          for (i = 0; i < bd.sheikhs.length; i++) {
            add(bd.sheikhs[i].id, bd.sheikhs[i].name, bd.sheikhs[i].name);
          }
        }
      } catch (e) {}
    }
    if (root && root.IslamicData && root.IslamicData.SHEIKHS) {
      for (i = 0; i < root.IslamicData.SHEIKHS.length; i++) {
        var sh = root.IslamicData.SHEIKHS[i];
        add(sh.id, sh.name, sh.name);
      }
    }
    for (i = 0; i < FALLBACK_SCHOLARS.length; i++) {
      var fs = FALLBACK_SCHOLARS[i];
      add(fs.id, fs.nameAr, fs.nameEn);
    }
    return out;
  }

  /* ═══════════════════════════════════════════════════ D-Pad Friendly TV Modal */
  var MODAL_ID = 'itv-family-sync-modal';
  var STYLE_ID = 'itv-family-sync-style';
  var modalState = {
    open: false,
    tab: 'scholars',
    draft: null,
    unlocked: false,
    pinMode: '', // '' | 'unlock' | 'set' | 'url-apply'
    pinBuf: '',
    pinErr: '',
    pendingUrlConfig: null,
    prevFocus: null,
    backRegistered: false
  };

  function injectModalStyles() {
    if (typeof document === 'undefined' || !document.head || document.getElementById(STYLE_ID)) return;
    var css = [
      '#' + MODAL_ID + '{position:fixed;inset:0;z-index:9990;display:none;align-items:center;justify-content:center;',
      'background:var(--modal-scrim, var(--glass));backdrop-filter:blur(10px);font-family:"IBM Plex Sans Arabic","Noto Kufi Arabic","Segoe UI",Tahoma,sans-serif;color:var(--alabaster, var(--text));}',
      '#' + MODAL_ID + '.is-open{display:flex;}',
      '.fs-card{width:92%;max-width:920px;max-height:88vh;display:flex;flex-direction:column;border-radius:22px;',
      'background:var(--glass);border:1px solid var(--gold-line-strong);box-shadow:var(--shadow-lg, none);overflow:hidden;}',
      '.fs-head{display:flex;align-items:center;justify-content:space-between;padding:18px 24px;border-bottom:1px solid var(--gold-line);}',
      '.fs-head h2{margin:0;font-size:22px;color:var(--gold);}',
      '.fs-head small{display:block;font-size:13px;color:var(--muted);margin-top:2px;}',
      '.fs-tabs{display:flex;gap:8px;padding:12px 24px;border-bottom:1px solid var(--gold-line);flex-wrap:wrap;}',
      '.fs-tab,.fs-btn,.fs-toggle,.fs-pin-key{cursor:pointer;border:1px solid var(--gold-line);background:var(--surface-2, var(--card-bg, transparent));',
      'color:var(--alabaster, var(--text));border-radius:12px;padding:10px 16px;font-size:15px;font-family:inherit;outline:none;transition:transform 0.12s,border-color 0.12s,background 0.12s;}',
      '.fs-tab.is-on,.fs-btn.is-gold{background:var(--gold);color:var(--ink-on-gold, var(--bg-deep));border-color:var(--gold-hi);font-weight:700;}',
      '.fs-tab:focus,.fs-btn:focus,.fs-toggle:focus,.fs-pin-key:focus,.fs-input:focus{border-color:var(--gold-hi);outline:2px solid var(--gold-hi);transform:scale(1.02);}',
      '.fs-body{padding:18px 24px;overflow-y:auto;flex:1 1 auto;}',
      '.fs-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(240px,1fr));gap:10px;}',
      '.fs-toggle{display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:inherit;padding:12px 14px;}',
      '.fs-toggle.is-off{opacity:0.55;border-style:dashed;}',
      '.fs-pill{padding:3px 10px;border-radius:999px;font-size:12px;font-weight:700;}',
      '.fs-pill.on{background:var(--ok-bg, var(--gold-soft));color:var(--ok, var(--gold));}',
      '.fs-pill.off{background:var(--err-bg, var(--surface-2));color:var(--err, var(--muted));}',
      '.fs-foot{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 24px;border-top:1px solid var(--gold-line);flex-wrap:wrap;}',
      '.fs-input{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:12px;border:1px solid var(--gold-line-strong);',
      'background:var(--surface-2, var(--bg-deep));color:var(--alabaster, var(--text));font-size:14px;font-family:monospace;direction:ltr;text-align:left;}',
      '.fs-qr-wrap{display:flex;gap:20px;align-items:center;flex-wrap:wrap;}',
      '.fs-qr-box{width:210px;height:210px;background:white;padding:10px;border-radius:16px;flex:0 0 auto;box-sizing:border-box;}',
      '.fs-qr-meta{flex:1 1 260px;min-width:0;}',
      '.fs-code-box{background:var(--surface-2, var(--bg-deep));border:1px solid var(--gold-line);border-radius:12px;padding:10px 12px;',
      'font-family:monospace;font-size:12px;word-break:break-all;direction:ltr;text-align:left;max-height:92px;overflow:auto;margin:8px 0;}',
      '.fs-sec{margin-bottom:16px;}',
      '.fs-sec h3{margin:0 0 10px;font-size:16px;color:var(--gold);}',
      '.fs-note{font-size:13px;color:var(--muted);margin:6px 0 12px;line-height:1.6;}',
      '.fs-pin-wrap{max-width:340px;margin:10px auto;text-align:center;}',
      '.fs-pin-dots{display:flex;justify-content:center;gap:14px;margin:14px 0;}',
      '.fs-pin-dots span{width:18px;height:18px;border-radius:50%;border:2px solid var(--gold);display:inline-block;}',
      '.fs-pin-dots span.filled{background:var(--gold);}',
      '.fs-pin-pad{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:12px;}',
      '.fs-pin-key{font-size:20px;font-weight:700;padding:14px 10px;}',
      '.fs-err{color:var(--err, var(--gold-hi));font-size:14px;min-height:20px;margin-top:6px;}'
    ].join('');
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    document.head.appendChild(style);
  }

  function ensureModalEl() {
    if (typeof document === 'undefined' || !document.body) return null;
    injectModalStyles();
    var el = document.getElementById(MODAL_ID);
    if (el) return el;
    el = document.createElement('div');
    el.id = MODAL_ID;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.addEventListener('click', function (e) {
      if (e.target === el) closeModal();
    });
    document.body.appendChild(el);
    return el;
  }

  function L(ar, en) {
    var lang = modalState.draft ? modalState.draft.lang : 'ar';
    return isRtlLang(lang) ? ar : en;
  }

  function getFocusables(container) {
    if (!container) return [];
    var nodes = container.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled])');
    var out = [];
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].offsetParent !== null) out.push(nodes[i]);
    }
    return out;
  }

  function focusFirstInModal() {
    var el = document.getElementById(MODAL_ID);
    if (!el) return;
    var list = getFocusables(el);
    if (list.length) {
      try { list[0].focus(); } catch (e) {}
    }
  }

  function moveFocusInModal(dir) {
    var el = document.getElementById(MODAL_ID);
    if (!el) return;
    var list = getFocusables(el);
    if (!list.length) return;
    var cur = document.activeElement;
    var idx = -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i] === cur) { idx = i; break; }
    }
    if (idx < 0) {
      try { list[0].focus(); } catch (e) {}
      return;
    }
    var nextIdx = idx;
    if (dir === 'next') nextIdx = (idx + 1) % list.length;
    else if (dir === 'prev') nextIdx = (idx - 1 + list.length) % list.length;
    else {
      // Spatial nearest for up/down
      var rect = cur.getBoundingClientRect();
      var cx = rect.left + rect.width / 2;
      var cy = rect.top + rect.height / 2;
      var best = -1, bestScore = 1e9;
      for (var j = 0; j < list.length; j++) {
        if (j === idx) continue;
        var r2 = list[j].getBoundingClientRect();
        var nx = r2.left + r2.width / 2;
        var ny = r2.top + r2.height / 2;
        var dy = ny - cy;
        var dx = nx - cx;
        if (dir === 'down' && dy <= 6) continue;
        if (dir === 'up' && dy >= -6) continue;
        var score = Math.abs(dy) * 1.4 + Math.abs(dx);
        if (score < bestScore) { bestScore = score; best = j; }
      }
      if (best >= 0) nextIdx = best;
      else nextIdx = dir === 'down' ? Math.min(list.length - 1, idx + 1) : Math.max(0, idx - 1);
    }
    try {
      list[nextIdx].focus();
      if (typeof list[nextIdx].scrollIntoView === 'function') {
        list[nextIdx].scrollIntoView({ block: 'nearest' });
      }
    } catch (e) {}
  }

  function onModalKeyDown(e) {
    if (!modalState.open) return;
    var code = e.keyCode || e.which || 0;
    var key = e.key || '';
    var tag = document.activeElement && document.activeElement.tagName ? document.activeElement.tagName.toLowerCase() : '';
    var inText = tag === 'input' || tag === 'textarea';

    if (key === 'Escape' || code === 27 || code === 461 || code === 10009 || (!inText && (key === 'Backspace' || code === 8))) {
      e.preventDefault();
      e.stopPropagation();
      if (modalState.pinMode === 'set') {
        modalState.pinMode = '';
        modalState.pinBuf = '';
        modalState.pinErr = '';
        renderModal();
        focusFirstInModal();
      } else {
        closeModal();
      }
      return;
    }

    if (inText && (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Backspace')) {
      return;
    }

    if (key === 'ArrowDown' || code === 40) {
      e.preventDefault(); e.stopPropagation();
      moveFocusInModal('down');
    } else if (key === 'ArrowUp' || code === 38) {
      e.preventDefault(); e.stopPropagation();
      moveFocusInModal('up');
    } else if (key === 'ArrowRight' || code === 39) {
      e.preventDefault(); e.stopPropagation();
      moveFocusInModal(isRtlLang(modalState.draft && modalState.draft.lang) ? 'prev' : 'next');
    } else if (key === 'ArrowLeft' || code === 37) {
      e.preventDefault(); e.stopPropagation();
      moveFocusInModal(isRtlLang(modalState.draft && modalState.draft.lang) ? 'next' : 'prev');
    }
  }

  function copyToClipboard(text) {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        showToast(L('تم النسخ بنجاح', 'Copied to clipboard'));
      }, function () {
        fallbackCopy(text);
      });
      return;
    }
    fallbackCopy(text);
  }

  function fallbackCopy(text) {
    if (typeof document === 'undefined' || !document.body) return;
    var ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;opacity:0;left:-9999px;';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(L('تم النسخ بنجاح', 'Copied to clipboard'));
    } catch (e) {
      showToast(L('انسخ الكود يدويًا', 'Copy manually'));
    }
    document.body.removeChild(ta);
  }

  function renderPinPromptHtml() {
    var title = modalState.pinMode === 'set'
      ? L('تعيين رمز الوالدين المحلي (4 أرقام)', 'Set Local Parent PIN (4 digits)')
      : modalState.pinMode === 'url-apply'
        ? L('أدخل رمز الوالدين لتطبيق الإعدادات الواردة', 'Enter Parent PIN to apply incoming settings')
        : L('أدخل رمز الوالدين المحلي (4 أرقام)', 'Enter Local Parent PIN (4 digits)');
    var dots = '';
    for (var i = 0; i < 4; i++) {
      dots += '<span class="' + (i < modalState.pinBuf.length ? 'filled' : '') + '"></span>';
    }
    var keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'clear', '0', 'cancel'];
    var pad = '';
    for (var k = 0; k < keys.length; k++) {
      var v = keys[k];
      var lbl = v === 'clear' ? L('مسح', 'Del') : (v === 'cancel' ? L('إلغاء', 'Cancel') : v);
      pad += '<button type="button" class="fs-pin-key" data-fs-pin="' + v + '">' + escHtml(lbl) + '</button>';
    }
    return '<div class="fs-pin-wrap">' +
      '<h3>' + escHtml(title) + '</h3>' +
      '<div class="fs-pin-dots">' + dots + '</div>' +
      '<div class="fs-err">' + escHtml(modalState.pinErr || '') + '</div>' +
      '<div class="fs-pin-pad">' + pad + '</div>' +
      '</div>';
  }

  function renderTabBodyHtml() {
    var d = modalState.draft;
    var rtl = isRtlLang(d.lang);
    var html = '';
    var i;

    if (modalState.tab === 'scholars') {
      var list = getScholarCatalog();
      html += '<div class="fs-sec"><h3>' + escHtml(L('إظهار / إخفاء الشيوخ والمكتبات محلياً', 'Show / Hide Scholars Locally')) + '</h3>' +
        '<p class="fs-note">' + escHtml(L('تُحفظ اختياراتك مباشرة على هذا الجهاز دون الحاجة لسيرفر أو روت.', 'Saved locally on this device without needing root or a companion server.')) + '</p>' +
        '<div class="fs-grid">';
      for (i = 0; i < list.length; i++) {
        var s = list[i];
        var hidden = indexOfStr(d.hiddenScholars, s.id) >= 0;
        var label = rtl ? s.nameAr : s.nameEn;
        html += '<button type="button" class="fs-toggle' + (hidden ? ' is-off' : '') + '" data-fs-scholar="' + escHtml(s.id) + '">' +
          '<span>' + escHtml(label) + '</span>' +
          '<span class="fs-pill ' + (hidden ? 'off' : 'on') + '">' + escHtml(hidden ? L('مخفي', 'Hidden') : L('ظاهر', 'Visible')) + '</span>' +
          '</button>';
      }
      html += '</div></div>';
    } else if (modalState.tab === 'safety') {
      html += '<div class="fs-sec"><h3>' + escHtml(L('وضع الواجهة والأمان', 'Interface Mode & Safety')) + '</h3><div class="fs-grid">';
      html += '<button type="button" class="fs-toggle" data-fs-toggle="mode">' +
        '<span>' + escHtml(L('الوضع المبسّط (كبار السن / العائلة)', 'Simple Mode (Elders / Family)')) + '</span>' +
        '<span class="fs-pill ' + (d.mode === 'simple' ? 'on' : 'off') + '">' + escHtml(d.mode === 'simple' ? L('مبسّط', 'Simple') : L('متقدّم', 'Advanced')) + '</span></button>';
      html += '<button type="button" class="fs-toggle" data-fs-toggle="safe">' +
        '<span>' + escHtml(L('وضع الأطفال الآمن', 'Kids Safe Mode')) + '</span>' +
        '<span class="fs-pill ' + (d.safe ? 'on' : 'off') + '">' + escHtml(d.safe ? L('مفعّل', 'On') : L('متوقف', 'Off')) + '</span></button>';
      html += '<button type="button" class="fs-toggle" data-fs-toggle="adhan">' +
        '<span>' + escHtml(L('تنبيهات الأذان', 'Adhan Alerts')) + '</span>' +
        '<span class="fs-pill ' + (d.adhanEnabled ? 'on' : 'off') + '">' + escHtml(d.adhanEnabled ? L('مفعّل', 'On') : L('متوقف', 'Off')) + '</span></button>';
      html += '</div></div>';

      html += '<div class="fs-sec"><h3>' + escHtml(L('إخفاء أقسام من الواجهة (اختياري)', 'Hide App Sections (Optional)')) + '</h3><div class="fs-grid">';
      for (i = 0; i < TAB_CATALOG.length; i++) {
        var tb = TAB_CATALOG[i];
        var tHid = indexOfStr(d.hiddenTabs, tb.id) >= 0;
        html += '<button type="button" class="fs-toggle' + (tHid ? ' is-off' : '') + '" data-fs-tabhide="' + escHtml(tb.id) + '">' +
          '<span>' + escHtml(rtl ? tb.nameAr : tb.nameEn) + '</span>' +
          '<span class="fs-pill ' + (tHid ? 'off' : 'on') + '">' + escHtml(tHid ? L('مخفي', 'Hidden') : L('ظاهر', 'Visible')) + '</span></button>';
      }
      html += '</div></div>';

      html += '<div class="fs-sec"><h3>' + escHtml(L('رمز الوالدين المحلي (4 أرقام)', 'Local Parent PIN (4 Digits)')) + '</h3>' +
        '<p class="fs-note">' + escHtml(d.pinHash
          ? L('رمز الوالدين المحلي مفعّل ومُشفّر محلياً لحماية هذه الإعدادات.', 'Local Parent PIN is active and hashed locally to protect these settings.')
          : L('اختياري: أضف رمزاً من 4 أرقام لحماية إعدادات العائلة من التغيير غير المقصود.', 'Optional: set a 4-digit PIN to protect family settings.')) + '</p>' +
        '<div style="display:flex;gap:10px;flex-wrap:wrap">' +
        '<button type="button" class="fs-btn" data-fs-act="set-pin">' + escHtml(d.pinHash ? L('تغيير الرمز', 'Change PIN') : L('تعيين رمز (4 أرقام)', 'Set 4-Digit PIN')) + '</button>' +
        (d.pinHash ? '<button type="button" class="fs-btn" data-fs-act="clear-pin">' + escHtml(L('إزالة الرمز', 'Remove PIN')) + '</button>' : '') +
        '</div></div>';
    } else if (modalState.tab === 'import') {
      html += '<div class="fs-sec"><h3>' + escHtml(L('استيراد كود مزامنة العائلة', 'Import Family Sync Code')) + '</h3>' +
        '<p class="fs-note">' + escHtml(L('الصق أو اكتب كود المزامنة الذي يبدأ بـ ITV1: أو رابط المشاركة الكامل، لتطبيق إعدادات الأسرة فوراً دون سيرفر.', 'Paste or type a transfer code starting with ITV1: or a full share link to apply family settings immediately.')) + '</p>' +
        '<input type="text" class="fs-input" id="fs-import-in" placeholder="ITV1:eyJ2Ijox..." autocomplete="off" spellcheck="false">' +
        '<div id="fs-import-preview" class="fs-note" style="margin-top:10px"></div>' +
        '<div style="margin-top:12px;display:flex;gap:10px;flex-wrap:wrap">' +
        '<button type="button" class="fs-btn is-gold" data-fs-act="apply-import">' + escHtml(L('تطبيق الكود الآن', 'Apply Sync Code')) + '</button>' +
        '</div></div>';
    } else if (modalState.tab === 'export') {
      var codeStr = encode(d);
      var shareUrl = buildShareUrl(codeStr);
      var qrSvg = renderQrSvg(shareUrl);
      html += '<div class="fs-sec"><h3>' + escHtml(L('مشاركة وتصدير الإعدادات (QR / كود)', 'Export & Share Settings (QR / Code)')) + '</h3>' +
        '<p class="fs-note">' + escHtml(L('امسح الرمز بهاتفك لفتح نفس الإعدادات، أو انسخ الكود المختصر لإدخاله في أي تلفاز LG غير مروت أو Android TV.', 'Scan this offline QR code with your phone, or copy the short code to transfer settings to any non-rooted LG TV or Android TV.')) + '</p>' +
        '<div class="fs-qr-wrap">' +
          '<div class="fs-qr-box">' + qrSvg + '</div>' +
          '<div class="fs-qr-meta">' +
            '<div style="font-size:13px;color:var(--gold,#E6C373);font-weight:600">' + escHtml(L('كود النقل المختصر (Transfer Code)', 'Short Transfer Code')) + '</div>' +
            '<div class="fs-code-box" id="fs-export-code">' + escHtml(codeStr) + '</div>' +
            '<div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:10px">' +
              '<button type="button" class="fs-btn is-gold" data-fs-act="copy-code">' + escHtml(L('نسخ الكود', 'Copy Code')) + '</button>' +
              '<button type="button" class="fs-btn" data-fs-act="copy-url">' + escHtml(L('نسخ الرابط', 'Copy Link')) + '</button>' +
            '</div>' +
          '</div>' +
        '</div></div>';
    }
    return html;
  }

  function renderModal() {
    var el = ensureModalEl();
    if (!el || !modalState.draft) return;
    var rtl = isRtlLang(modalState.draft.lang);
    el.setAttribute('dir', rtl ? 'rtl' : 'ltr');

    var tabs = [
      { id: 'scholars', ar: 'الشيوخ', en: 'Scholars' },
      { id: 'safety', ar: 'العائلة والحماية', en: 'Mode & Safety' },
      { id: 'import', ar: 'استيراد كود', en: 'Import Code' },
      { id: 'export', ar: 'تصدير QR / كود', en: 'Export QR / Code' }
    ];
    var tabsHtml = '';
    if (!modalState.pinMode) {
      for (var i = 0; i < tabs.length; i++) {
        var t = tabs[i];
        tabsHtml += '<button type="button" class="fs-tab' + (modalState.tab === t.id ? ' is-on' : '') +
          '" data-fs-tab="' + t.id + '">' + escHtml(rtl ? t.ar : t.en) + '</button>';
      }
    }

    var bodyHtml = modalState.pinMode ? renderPinPromptHtml() : renderTabBodyHtml();
    var footHtml = modalState.pinMode
      ? '<button type="button" class="fs-btn" data-fs-act="close">' + escHtml(L('إغلاق', 'Close')) + '</button>'
      : ('<button type="button" class="fs-btn" data-fs-act="close">' + escHtml(L('إغلاق', 'Close')) + '</button>' +
         '<button type="button" class="fs-btn is-gold" data-fs-act="save">' + escHtml(L('حفظ وتطبيق على هذا الجهاز', 'Save & Apply Locally')) + '</button>');

    el.innerHTML = '<div class="fs-card">' +
      '<div class="fs-head"><div><h2>' + escHtml(L('تخصيص العائلة والمزامنة المحلية', 'Local Family Customization & Sync')) + '</h2>' +
      '<small>' + escHtml(L('يعمل بدون روت وبدون سيرفر · QR + كود مختصر', 'Works without root or server · Offline QR + Short Code')) + '</small></div>' +
      '<button type="button" class="fs-btn" data-fs-act="close" aria-label="Close">✕</button></div>' +
      (tabsHtml ? '<div class="fs-tabs">' + tabsHtml + '</div>' : '') +
      '<div class="fs-body">' + bodyHtml + '</div>' +
      '<div class="fs-foot">' + footHtml + '</div>' +
      '</div>';

    bindModalEvents(el);
  }

  function handlePinDigit(val) {
    if (val === 'cancel') {
      if (modalState.pinMode === 'set') {
        modalState.pinMode = '';
        modalState.pinBuf = '';
        modalState.pinErr = '';
        renderModal();
        focusFirstInModal();
      } else {
        closeModal();
      }
      return;
    }
    if (val === 'clear') {
      modalState.pinBuf = modalState.pinBuf.slice(0, -1);
      modalState.pinErr = '';
      renderModal();
      return;
    }
    if (!/^\d$/.test(val) || modalState.pinBuf.length >= 4) return;
    modalState.pinBuf += val;
    modalState.pinErr = '';

    if (modalState.pinBuf.length === 4) {
      var entered = modalState.pinBuf;
      modalState.pinBuf = '';
      if (modalState.pinMode === 'set') {
        modalState.draft.pinHash = hashPin(entered);
        modalState.pinMode = '';
        modalState.unlocked = true;
        showToast(L('تم تعيين رمز الوالدين المحلي (اضغط حفظ للتأكيد)', 'PIN set (press Save to apply)'));
        renderModal();
        focusFirstInModal();
        return;
      }
      if (modalState.pinMode === 'unlock') {
        var current = readCurrentAppState();
        if (verifyPin(entered, current.pinHash)) {
          modalState.unlocked = true;
          modalState.pinMode = '';
          renderModal();
          focusFirstInModal();
          return;
        }
        modalState.pinErr = L('الرمز غير صحيح، حاول مجدداً', 'Incorrect PIN, try again');
      } else if (modalState.pinMode === 'url-apply') {
        var cur2 = readCurrentAppState();
        if (verifyPin(entered, cur2.pinHash)) {
          var pending = modalState.pendingUrlConfig;
          modalState.pendingUrlConfig = null;
          modalState.pinMode = '';
          if (pending) applyConfig(pending);
          closeModal();
          return;
        }
        modalState.pinErr = L('الرمز غير صحيح، لم تُطبّق الإعدادات', 'Incorrect PIN, settings not applied');
      }
    }
    renderModal();
  }

  function bindModalEvents(el) {
    var btns = el.querySelectorAll('button');
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', onModalButtonClick);
    }
    var impIn = document.getElementById('fs-import-in');
    if (impIn) {
      impIn.addEventListener('input', function () {
        var prev = document.getElementById('fs-import-preview');
        if (!prev) return;
        var val = trimStr(impIn.value);
        if (!val) { prev.textContent = ''; return; }
        var r = validate(val);
        if (!r.ok) {
          prev.textContent = L('كود غير صالح: ', 'Invalid code: ') + r.error;
          prev.style.color = '#F39B8E';
        } else {
          var c = r.data;
          prev.textContent = L('صالح ✓ · الوضع: ', 'Valid ✓ · Mode: ') + c.mode +
            ' · ' + L('شيوخ مخفيون: ', 'Hidden scholars: ') + c.hiddenScholars.length +
            ' · ' + L('السمة: ', 'Theme: ') + c.theme;
          prev.style.color = '#7FD4A4';
        }
      });
    }
  }

  function onModalButtonClick(e) {
    var btn = e.currentTarget;
    if (!btn) return;
    var tab = btn.getAttribute('data-fs-tab');
    if (tab) {
      modalState.tab = tab;
      renderModal();
      focusFirstInModal();
      return;
    }
    var pin = btn.getAttribute('data-fs-pin');
    if (pin) {
      handlePinDigit(pin);
      return;
    }
    var sch = btn.getAttribute('data-fs-scholar');
    if (sch) {
      var arr = modalState.draft.hiddenScholars;
      var idx = indexOfStr(arr, sch);
      if (idx >= 0) arr.splice(idx, 1);
      else arr.push(sch);
      renderModal();
      return;
    }
    var tabHide = btn.getAttribute('data-fs-tabhide');
    if (tabHide) {
      var ht = modalState.draft.hiddenTabs;
      var hIdx = indexOfStr(ht, tabHide);
      if (hIdx >= 0) ht.splice(hIdx, 1);
      else ht.push(tabHide);
      renderModal();
      return;
    }
    var tog = btn.getAttribute('data-fs-toggle');
    if (tog) {
      if (tog === 'mode') modalState.draft.mode = modalState.draft.mode === 'simple' ? 'advanced' : 'simple';
      else if (tog === 'safe') modalState.draft.safe = modalState.draft.safe ? 0 : 1;
      else if (tog === 'adhan') modalState.draft.adhanEnabled = modalState.draft.adhanEnabled ? 0 : 1;
      renderModal();
      return;
    }
    var act = btn.getAttribute('data-fs-act');
    if (act === 'close') {
      closeModal();
    } else if (act === 'save') {
      applyConfig(modalState.draft);
      closeModal();
    } else if (act === 'set-pin') {
      modalState.pinMode = 'set';
      modalState.pinBuf = '';
      modalState.pinErr = '';
      renderModal();
      focusFirstInModal();
    } else if (act === 'clear-pin') {
      modalState.draft.pinHash = '';
      renderModal();
      showToast(L('أُزيل الرمز (اضغط حفظ للتأكيد)', 'PIN removed (press Save to confirm)'));
    } else if (act === 'copy-code') {
      copyToClipboard(encode(modalState.draft));
    } else if (act === 'copy-url') {
      copyToClipboard(buildShareUrl(modalState.draft));
    } else if (act === 'apply-import') {
      var inp = document.getElementById('fs-import-in');
      var raw = inp ? inp.value : '';
      var res = validate(raw);
      if (!res.ok) {
        showToast(L('كود المزامنة غير صالح', 'Invalid sync code'));
        return;
      }
      modalState.draft = res.data;
      applyConfig(res.data);
      closeModal();
    }
  }

  function openModal(opts) {
    if (typeof document === 'undefined' || !document.body) return false;
    var el = ensureModalEl();
    if (!el) return false;
    if (!modalState.backRegistered && root && root.IslamicApp && root.IslamicApp.v54 &&
        typeof root.IslamicApp.v54.registerBack === 'function') {
      modalState.backRegistered = true;
      root.IslamicApp.v54.registerBack(function () {
        if (modalState.open) { closeModal(); return true; }
        return false;
      });
    }

    var current = readCurrentAppState();
    modalState.draft = sanitizeConfig(current);
    modalState.tab = (opts && opts.tab) ? opts.tab : 'scholars';
    modalState.prevFocus = document.activeElement;
    modalState.pinBuf = '';
    modalState.pinErr = '';

    if (opts && opts.pendingUrlConfig) {
      modalState.pendingUrlConfig = sanitizeConfig(opts.pendingUrlConfig);
      modalState.pinMode = 'url-apply';
    } else if (current.pinHash && !modalState.unlocked) {
      modalState.pinMode = 'unlock';
    } else {
      modalState.pinMode = '';
    }

    modalState.open = true;
    renderModal();
    el.classList.add('is-open');
    document.addEventListener('keydown', onModalKeyDown, true);
    setTimeout(focusFirstInModal, 40);
    return true;
  }

  function closeModal() {
    var el = document.getElementById(MODAL_ID);
    modalState.open = false;
    modalState.pinMode = '';
    modalState.pinBuf = '';
    modalState.pinErr = '';
    modalState.pendingUrlConfig = null;
    if (el) el.classList.remove('is-open');
    if (typeof document !== 'undefined') {
      document.removeEventListener('keydown', onModalKeyDown, true);
    }
    if (modalState.prevFocus && typeof modalState.prevFocus.focus === 'function') {
      try { modalState.prevFocus.focus(); } catch (e) {}
    }
    modalState.prevFocus = null;
  }

  /* ═══════════════════════════════════════════════════ URL auto-apply on boot */
  function checkUrlFamilyParam() {
    if (typeof window === 'undefined' || !window.location) return false;
    var rawUrl = String(window.location.search || '') + String(window.location.hash || '');
    if (!/[?&#]family=/i.test(rawUrl)) return false;
    var res = validate(rawUrl);
    if (!res.ok) return false;

    // Clean ?family= from URL so subsequent reloads don't overwrite user edits
    try {
      if (window.history && typeof window.history.replaceState === 'function') {
        var cleanSearch = String(window.location.search || '').replace(/([?&])family=[^&]*(&?)/i, function (_m, p1, p2) {
          if (p1 === '?' && p2 === '&') return '?';
          if (p1 === '&' && p2 === '&') return '&';
          return '';
        });
        var cleanHash = String(window.location.hash || '').replace(/([#&])family=[^&]*/i, '');
        window.history.replaceState(null, '', window.location.pathname + cleanSearch + cleanHash);
      }
    } catch (e) {}

    var existing = readCurrentAppState();
    if (existing.pinHash) {
      openModal({ pendingUrlConfig: res.data });
      return true;
    }
    applyConfig(res.data);
    return true;
  }

  function bootLocalFamily() {
    var stored = jsonParseSafe(lsGet(STORAGE_KEY));
    if (stored && typeof stored === 'object') {
      applyConfig(stored, { silent: true });
    }
    checkUrlFamilyParam();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () {
        setTimeout(bootLocalFamily, 120);
      });
    } else {
      setTimeout(bootLocalFamily, 120);
    }
  }

  var api = {
    VERSION: 1,
    STORAGE_KEY: STORAGE_KEY,
    PAYLOAD_PREFIX: PAYLOAD_PREFIX,
    defaultConfig: defaultConfig,
    sanitizeConfig: sanitizeConfig,
    encode: encode,
    decode: decode,
    validate: validate,
    buildShareUrl: buildShareUrl,
    encodeQrMatrix: encodeQrMatrix,
    renderQrSvg: renderQrSvg,
    hashPin: hashPin,
    verifyPin: verifyPin,
    loadConfig: readCurrentAppState,
    applyConfig: applyConfig,
    applyCode: applyCode,
    openModal: openModal,
    closeModal: closeModal,
    checkUrlFamilyParam: checkUrlFamilyParam
  };

  if (typeof window !== 'undefined') window.FamilySync = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
