#!/usr/bin/env node
// Offline. The Cairo rooftops picture (app/js/home-scene.js) against real prayer times, and the Masjid board's adhkar strip.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const scene = require('../app/js/home-scene.js');
const P = require('../app/js/prayer.js');
const DATA = require('../app/js/data.js');
const app = fs.readFileSync(path.join(__dirname, '../app/js/app.js'), 'utf8').replace(/\r\n/g, '\n');
function part(start, end) {
  const a = app.indexOf(start), b = app.indexOf(end, a);
  assert.ok(a >= 0 && b > a, 'Missing app.js section ' + start);
  return app.slice(a, b);
}
const MIN = 60000;
function day(id, at, off) {
  const city = P.cityById(id), clock = new P.Clock(city, false);
  return P.timesFor({ method: city.method, madhab: city.madhab, adjust: [0, 0, 0, 0, 0, 0], hijriAdjust: 0 }, clock, at, off || 0);
}
const sunUp = slot => /fill="#fff5ce"/.test(scene.svg(slot, 't'));
const moonUp = slot => /fill="#fff1ce"/.test(scene.svg(slot, 't'));

test('the picture follows the real prayers, in winter and summer', () => {
  for (const id of ['cairo', 'makkah', 'jakarta', 'london']) {
    for (const at of [Date.UTC(2026, 11, 30, 12), Date.UTC(2027, 5, 21, 12), Date.UTC(2027, 2, 10, 12)]) {
      const t = day(id, at), label = id + ' ' + new Date(at).toISOString();
      assert.equal(scene.slotAt(t[0] - 50 * MIN, t), 0, label + ' night before Fajr');
      assert.ok(!sunUp(scene.slotAt(t[0], t)), label + ' no sun at Fajr');
      assert.ok(sunUp(scene.slotAt(t[1] + 10 * MIN, t)), label + ' sun after sunrise');
      assert.equal(scene.slotAt(t[2], t), 570, label + ' midday');
      assert.ok(sunUp(scene.slotAt(t[4] - 10 * MIN, t)), label + ' sun before Maghrib');
      assert.ok(moonUp(scene.slotAt(t[5] - 5 * MIN, t)), label + ' moon by Isha');
      assert.equal(scene.slotAt(t[5], t), 0, label + ' night at Isha');
    }
  }
});

test('one day needs few pictures, forwards only, and any order of times is safe', () => {
  const t = day('cairo', Date.UTC(2026, 11, 30, 12)), seen = [];
  for (let at = t[0] - 120 * MIN; at < t[5] + 120 * MIN; at += MIN) {
    const slot = scene.slotAt(at, t);
    if (slot !== seen[seen.length - 1]) seen.push(slot);
  }
  assert.ok(seen.length > 25 && seen.length < 60, String(seen.length));
  assert.deepEqual(seen.slice(1, -1), seen.slice(1, -1).slice().sort((a, b) => a - b));
  const odd = [t[1], t[0], t[2], t[2], t[5], t[4]];
  for (let at = t[0] - 60 * MIN; at < t[5] + 60 * MIN; at += 7 * MIN) {
    const slot = scene.slotAt(at, odd);
    assert.ok(slot >= 0 && slot <= 1200 && slot % 15 === 0, String(slot));
  }
  assert.equal(scene.slotAt(NaN, t), 0);
});

test('two pictures on one page never share a gradient', () => {
  const ids = s => Array.from(s.matchAll(/id="([^"]+)"/g), m => m[1]);
  const a = ids(scene.svg(570, 'home')), b = ids(scene.svg(570, 'board'));
  assert.ok(a.length === 3 && !a.some(x => b.includes(x)));
  for (const s of [scene.svg(0, 'x'), scene.svg(1065, 'x')]) assert.doesNotMatch(s, /undefined|NaN/);
});

test('the board\'s words stay readable on every sky', () => {
  const lin = v => (v /= 255) <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4);
  const lum = c => .2126 * lin(c[0]) + .7152 * lin(c[1]) + .0722 * lin(c[2]);
  const rgb = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
  const ratio = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
  // The board lays a thin tint of its theme over the picture; the lightest one is the sand theme's.
  const css = fs.readFileSync(path.join(__dirname, '../app/css/v61-polish.css'), 'utf8');
  const tint = Number(/#mj-scene::after \{[^}]*opacity: ([\d.]+)/.exec(css)[1]);
  const slots = new Set([0, 570]);
  for (let m = 210; m <= 1200; m += 15) if (m < 570 || m >= 885) slots.add(m);
  for (const slot of slots) {
    const stops = Array.from(scene.svg(slot, 't').split('</linearGradient>')[0].matchAll(/offset="([\d.]+)" stop-color="(#\w{6})"/g), m => [+m[1], rgb(m[2])]);
    assert.equal(stops.length, 5);
    const sky = y => {
      let i = 1;
      while (i < 4 && stops[i][0] < y) i++;
      const [a, ca] = stops[i - 1], [b, cb] = stops[i];
      return ca.map((v, k) => (v + (cb[k] - v) * (y - a) / (b - a)) * (1 - tint) + rgb('#1E150B')[k] * tint);
    };
    // Heights on the 1080 px stage: the header's last line ends at 190, the clock's figures at 440.
    for (const [name, ink, y, least] of [['city', '#E5C56B', 100, 4.5], ['date', '#C9C3B2', 190, 4.5], ['clock', '#F4F1E8', 440, 3], ['seconds', '#E5C56B', 440, 3]]) {
      const r = ratio(rgb(ink), sky(y / 1080));
      assert.ok(r >= least, `${name} at ${slot}: ${r.toFixed(2)}`);
    }
  }
});

function strip(over) {
  const el = {};
  const $ = sel => el[sel] || (el[sel] = { style: {}, scrollHeight: 0, clientHeight: 100 });
  const ctx = vm.createContext(Object.assign({
    $, P: {}, MJ: { dkGroup: '', dkIdx: 0, dkUntil: 0, dkSig: '' }, DATA: { adhkar: DATA.ADHKAR_GROUPS }, RAW: DATA, S: { lang: 'ar', digits: 'ar' },
    hiddenRoom: () => false, defaultGroup: () => 'masa', dataText: (p, g) => g.title, N: String,
    clamp: (v, a, b) => Math.min(b, Math.max(a, v)), stage: { classList: { contains: () => false } }
  }, over));
  const tick = vm.runInContext('(' + part('function renderMasjidDhikr(', '\n  const AR_GMON =').trim() + ')', ctx);
  return { el, ctx, tick, text: () => el['#mj-dk-text'].textContent };
}

test('the board reads every evening dhikr in order, then starts again', () => {
  const s = strip(), items = DATA.ADHKAR_GROUPS.find(g => g.id === 'masa').items, seen = [];
  for (let now = 1e12; seen.length <= items.length; now += 1000) {
    s.tick(now);
    if (s.text() !== seen[seen.length - 1]) seen.push(s.text());
    assert.ok(now < 1e12 + 20 * 60000);
  }
  assert.deepEqual(seen, items.map(i => i.text).concat(items[0].text));
  assert.equal(s.el['#mj-dhikr'].hidden, false);
});

test('a new period starts at its first dhikr, and a clock set back does not freeze the strip', () => {
  let group = 'sabah';
  const s = strip({ defaultGroup: () => group });
  s.tick(1e12); s.tick(1e12 + 61000);
  assert.equal(s.ctx.MJ.dkIdx, 1);
  group = 'masa';
  s.tick(1e12 + 62000);
  assert.equal(s.text(), DATA.ADHKAR_GROUPS.find(g => g.id === 'masa').items[0].text);
  s.tick(1e12 - 3600000);
  s.tick(1e12 - 3600000 + 61000);
  assert.equal(s.ctx.MJ.dkIdx, 1);
});

test('the strip stays away when the family hid the adhkar', () => {
  const s = strip({ hiddenRoom: name => name === 'adhkar' });
  s.tick(1e12);
  assert.equal(s.el['#mj-dhikr'].hidden, true);
});
