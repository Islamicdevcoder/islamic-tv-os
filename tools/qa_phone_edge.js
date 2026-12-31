// Browser-free regression tests for phone navigation. Run with Node, no audio or network.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// Execute the production IIFE. Model only its persistent containers, the
// generated controls and the events delivered by the shared room/reader.
function phone(dir = 'ltr') {
  const source = readFileSync(path.join(__dirname, '../app/js/phone-shell.js'), 'utf8');
  const nodes = {}, ticks = {}, blocked = new Set();
  const state = { rows: [], prev: {}, khatmah: { lastPage: 1, doneJuz: [] }, adhan: {}, lang: 'en' };
  const groups = [{ id: 'sleep', title: 'Sleep', count: 2, done: 0 }];
  const rooms = { home: ['home'], quran: ['mushaf', 'audio'], adhkar: ['adhkar'], scholars: ['youtube'], live: ['channels'] };
  let room = 'home', back;
  const document = {
    baseURI: 'https://fixture.invalid/', getElementById: id => nodes[id], createElement: () => nodes.pn,
    addEventListener(type, fn) { this[type] = fn; },
    querySelector(s) {
      const [id, ...tail] = s.slice(1).split(' '), box = nodes[id];
      return tail.length ? box?.querySelector(tail.join(' ')) : box;
    },
    querySelectorAll(s) { return s === '#pn-surahs > li' ? nodes['pn-quran'].rows : []; }
  };
  class Box {
    constructor(id) {
      nodes[id] = this;
      this.id = id;
      this.dataset = {};
      this.attrs = new Set();
      this.classList = { add() {}, remove() {}, contains: () => false };
      this.style = { removeProperty() {}, setProperty() {} };
      this.buttons = [];
    }
    setAttribute(k) { this.attrs.add(k); }
    removeAttribute(k) { this.attrs.delete(k); }
    toggleAttribute(k, on) { if (on) this.setAttribute(k); else this.removeAttribute(k); }
    hasAttribute(k) { return this.attrs.has(k); }
    closest(s) { return s === '[inert]' && this.attrs.has('inert') ? this : null; }
    addEventListener(type, fn) { this[type] = fn; }
    insertBefore() {}
    contains(b) { return b && (this.buttons.includes(b) || (this.id === 'pn' && !!b.dataset?.pn)); }
    button(act, arg) { return this.buttons.find(b => b.dataset.pn === act && (arg == null || b.dataset.arg === String(arg))); }
    querySelector(s) {
      if (s === '#pn-surah-q') return this.search;
      if (s === '.df-body' || s === '.df-count-num') return nodes[s.slice(1)];
      if (s === 'button') return this.buttons[0];
      if (s.includes('[aria-selected="true"]')) return this.buttons.find(b => b.getAttribute('aria-selected') === 'true');
      if (s.includes('[aria-pressed="true"]')) return this.buttons.find(b => b.getAttribute('aria-pressed') === 'true');
      if (s.startsWith('[data-pn=')) return this.button(s.split('"')[1]);
      if (s.startsWith('#')) return nodes[s.slice(1)];
      return null;
    }
    querySelectorAll(s) {
      if (s === '.pn-screen') return screens;
      if (s === '[data-pn="lang"]') return this.buttons.filter(b => b.dataset.pn === 'lang');
      if (s === '[role="menuitem"]') return this.buttons.filter(b => b.getAttribute('role') === 'menuitem');
      if (s === '[data-pn]' || s.startsWith('button')) return this.buttons;
      return [];
    }
    get innerHTML() { return this.html; }
    set innerHTML(html) {
      if (this.buttons.includes(document.activeElement)) document.activeElement = document.body;
      this.html = html;
      this.search = html.includes('id="pn-surah-q"') ? { id: 'pn-surah-q', value: '' } : null;
      this.rows = Array.from(html.matchAll(/<li data-q="([^"]+)"/g), m => ({ getAttribute: () => m[1] }));
      this.buttons = Array.from(html.matchAll(/<button [^>]*data-pn="[^"]*"[^>]*>/g), m => {
        const attrs = Object.fromEntries(Array.from(m[0].matchAll(/([\w-]+)="([^"]*)"/g), a => a.slice(1)));
        const parent = this;
        return {
          dataset: { pn: attrs['data-pn'], arg: attrs['data-arg'] }, offsetParent: parent, tabIndex: Number(attrs.tabindex || 0),
          classList: { contains: k => (attrs.class || '').split(' ').includes(k) },
          getAttribute: k => attrs[k] ?? null,
          closest(s) {
            if (s.includes('.pn-screen')) return parent;
            if (s === '.pn-feature') return attrs.class?.includes('primary') ? parent : null;
            if (s.includes('[data-pn=')) return this.dataset.pn === s.split('"')[1] ? this : null;
            return this;
          },
          focus() { document.activeElement = this; }, scrollIntoView(opts) { this.revealed = opts.block; },
          click() { this.focus(); nodes.pn.click({ target: this }); }
        };
      });
    }
  }
  const screens = ['quran', 'adhkar', 'settings', 'live'].map(screen => {
    const box = new Box('pn-' + screen);
    box.dataset.screen = screen;
    return box;
  });
  for (const id of ['stage','room-home','pn','pn-screens','pn-nav','pn-mini','pn-scrim','pn-menu','pn-sheet','pn-surahs','pn-surah-empty','dhikr-focus']) new Box(id);
  const dhikr = nodes['dhikr-focus'];
  dhikr.hidden = true;
  new Box('df-count-num');
  for (const id of ['df-close', 'df-body', 'df-prev', 'df-count-btn', 'df-next']) {
    const b = new Box(id);
    b.offsetParent = dhikr;
    b.tabIndex = id === 'df-body' ? -1 : 0;
    b.classList.contains = k => k === id;
    b.closest = s => s === (id === 'df-body' ? '.df-body' : 'button') ? b : null;
    b.focus = () => { document.activeElement = b; };
    b.click = () => { dhikr.action = id; };
    dhikr.buttons.push(b);
  }
  document.body = new Box('body');
  const root = document.documentElement = new Box('html');
  root.dir = dir;
  root.lang = dir === 'rtl' ? 'ar' : 'en';
  root.setAttribute('data-mobile-ux');
  const app = {
    ready: () => true, state: () => state, t: k => k, n: String, topModal: () => false, activeRoom: () => room,
    familyHidden: id => blocked.has(id), hasAction: () => false, guard: fn => fn(), closeModals() {},
    audio: () => null, registerBack(fn) { back = fn; }, registerLayer() {}, syncHistory() {},
    langs: () => [{ code: 'en', name: 'English' }], adhanInfo: () => ({}), exactAlarms: () => null, themes: () => [],
    surahs: () => [2, 114].map(num => ({ num, page: num, name: 'Test', ar: num === 2 ? 'البقرة' : 'الناس' })),
    juzPages: () => [1, 22], radios: () => [{ id: 'a|b', name: 'Station' }], channels: () => [], openSurah() { room = 'mushaf'; },
    openPage() { room = 'mushaf'; }, qibla: () => null,
    adhkar: () => groups, hadith: () => ({}), openAdhkar() { dhikr.hidden = false; }
  };
  const window = {
    __ISLAMIC_APP__: { phone: app },
    innerWidth: 320, innerHeight: 568, getComputedStyle: () => ({ fontSize: '16px' }),
    Sections: { LIST: Object.keys(rooms).map(id => ({ id })), of: r => Object.keys(rooms).find(k => rooms[k].includes(r)),
      openRooms: id => rooms[id].filter(k => !blocked.has(k)) },
    addEventListener(type, fn) { this[type] = fn; }, scrollTo(x, y) { this.scrollY = y; }
  };
  vm.runInNewContext(source, {
    window, document, URL, location: { search: '' }, history: { scrollRestoration: 'auto' },
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(target) { target.changed = this.fn; } },
    requestAnimationFrame(fn) { fn(); }, clearTimeout() {},
    setInterval(fn, delay) { ticks[delay] = fn; return delay; }
  });
  function key(key) {
    const e = { key, target: document.activeElement, preventDefault() { this.prevented = true; }, stopPropagation() { this.stopped = true; } };
    window.keydown(e);
    return e;
  }
  return { window, document, app, nodes, ticks, groups, blocked, key, back, tab: window.PhoneShell.tab,
    quran: nodes['pn-quran'], adhkar: nodes['pn-adhkar'], settings: nodes['pn-settings'],
    setRoom(id) { room = id; }, leaveRoom() { nodes.stage.changed(); room = 'home'; nodes.stage.changed(); },
    closeDhikr() { dhikr.hidden = true; dhikr.changed?.(); } };
}

test('TV and wallpaper never install phone handlers or observers', () => {
  const source = readFileSync(path.join(__dirname, '../app/js/phone-shell.js'), 'utf8');
  for (const tv of [true, false]) {
    const window = { __ITV_LAYOUT__: { isTvPlatform: () => tv }, Sections: { LIST: [] } };
    const document = { getElementById: () => ({}), documentElement: {}, body: {} };
    vm.runInNewContext(source, { window, document, location: { search: tv ? '' : '?wallpaper=1' } });
    assert.equal(window.PhoneShell.active(), false);
    assert.equal(window.PhoneShell.route('settings'), false);
  }
});

test('Arabic search survives Juz and Radio, including a refresh', () => {
  const { quran, tab, document, nodes } = phone('rtl');
  tab('quran');
  quran.search.value = 'البَقَره';
  nodes.pn.input({ target: quran.search });
  quran.button('quranSeg', 'juz').click();
  document.visibilitychange();
  quran.button('quranSeg', 'surah').click();
  assert.equal(quran.search.value, 'البَقَره');
  assert.deepEqual(quran.rows.map(row => row.hidden), [false, true]);
});

for (const dir of ['ltr', 'rtl']) test(dir + ' tabs follow visual order and skip hidden sections', () => {
  const { quran, tab, key, document, blocked } = phone(dir);
  tab('quran');
  const forward = dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  quran.button('quranSeg', 'surah').focus();
  const e = key(forward);
  assert.ok(e.prevented && e.stopped);
  assert.equal(document.activeElement.dataset.arg, 'juz');
  assert.equal(document.activeElement.getAttribute('tabindex'), '0');
  assert.match(quran.html, /role="tabpanel" aria-labelledby="pn-seg-juz"/);
  key('Home');
  key('End');
  assert.equal(document.activeElement.dataset.arg, 'juz');
  key('Home');
  blocked.add('audio');
  document['itv:ui-sync']();
  key(forward);
  key(forward);
  assert.equal(document.activeElement.dataset.arg, 'surah');
  assert.equal(quran.button('quranSeg', 'radio'), undefined);
});

test('reader Back restores the replaced list button and position', () => {
  const { tab, leaveRoom, quran, document, window } = phone();
  tab('quran');
  window.scrollY = 845;
  quran.button('openSurah', 114).click();
  window.scrollY = 0;
  leaveRoom();
  assert.equal(window.scrollY, 845);
  assert.equal(document.activeElement?.dataset.pn, 'openSurah');
  assert.equal(document.activeElement, quran.button('openSurah', 114));
  assert.equal(document.activeElement.revealed, undefined);
});

test('after rotation Back also reveals the restored list row', () => {
  const { tab, leaveRoom, quran, document, window } = phone();
  tab('quran');
  window.scrollY = 845;
  quran.button('openSurah', 114).click();
  [window.innerWidth, window.innerHeight] = [window.innerHeight, window.innerWidth];
  leaveRoom();
  assert.equal(document.activeElement?.revealed, 'nearest');
});

test('Continue reading keeps focus when its page changes in the reader', () => {
  const { app, tab, quran, document, leaveRoom } = phone();
  tab('quran');
  quran.button('openPage', 1).click();
  app.state().lastPage = 42;
  leaveRoom();
  assert.equal(document.activeElement?.dataset.arg, '42');
  assert.equal(document.activeElement, quran.button('openPage', 42));
});

test('a rebuilt compass sheet retains its shared launcher and a tap on the Settings row can open it without focusing first', () => {
  const { tab, window, nodes, settings, back, document } = phone();
  const launch = { isConnected: true, offsetParent: document.body, closest: () => null, focus() { document.activeElement = this; } };
  launch.focus();
  window.PhoneShell.route('qibla');
  window.PhoneShell.route('qibla');
  back();
  assert.ok(document.activeElement === launch);
  tab('quran');
  window.PhoneShell.route('settings');
  nodes.pn.click({ target: settings.button('qibla') });
  back();
  assert.equal(document.activeElement?.dataset.pn, 'qibla');
});

test('Back through a refreshed sheet and Settings restores both openers', () => {
  const { tab, quran, settings, nodes, document, back, window } = phone();
  tab('quran');
  window.scrollY = 555;
  quran.button('menu').click();
  nodes['pn-menu'].button('settings').click();
  settings.button('langSheet').click();
  document.visibilitychange();
  assert.ok(back());
  assert.equal(document.activeElement?.dataset.pn, 'langSheet');
  assert.ok(back());
  assert.equal(document.activeElement, quran.button('menu'));
  assert.equal(window.scrollY, 555);
  assert.ok(back());
  assert.equal(back(), false);
});

test('More stays expanded after refresh and Tab dismisses it before moving on', () => {
  const { tab, quran, document, key, nodes } = phone();
  tab('quran');
  quran.button('menu').click();
  document.visibilitychange();
  assert.equal(quran.button('menu').getAttribute('aria-expanded'), 'true');
  assert.equal(document.activeElement, nodes['pn-menu'].button('settings'));
  key('ArrowDown');
  assert.equal(document.activeElement.dataset.pn, 'qibla');
  assert.ok(!key('Tab').prevented);
  assert.ok(nodes['pn-menu'].hasAttribute('inert'));
  assert.equal(document.activeElement, quran.button('menu'));
});

test('closing the dhikr reader updates progress and returns to the list row, not its matching suggestion', () => {
  const { tab, adhkar, groups, closeDhikr, document, window, nodes } = phone();
  tab('adhkar');
  window.scrollY = 315;
  const row = () => adhkar.buttons.find(b => b.dataset.pn === 'openAdhkar' && !b.closest('.pn-feature'));
  row().click();
  groups[0].done = 2;
  closeDhikr();
  assert.ok(adhkar.html.includes('pn.doneToday'));
  assert.equal(nodes.pn.hasAttribute('inert'), false);
  assert.equal(document.activeElement, row());
  assert.equal(window.scrollY, 315);
});

test('Tab stays inside an open language sheet and Shift+Tab wraps back', () => {
  const { tab, window, document, settings, key, nodes } = phone();
  tab('quran');
  window.PhoneShell.route('settings');
  settings.button('langSheet').click();
  const sheet = nodes['pn-sheet'];
  sheet.buttons.at(-1).focus();
  assert.ok(key('Tab').prevented);
  assert.equal(document.activeElement, sheet.button('close'));
  window.keydown({ key: 'Tab', shiftKey: true, stopPropagation() {}, preventDefault() {} });
  assert.equal(document.activeElement, sheet.buttons.at(-1));
});

test('arrow navigation in the language sheet moves focus without applying a choice', () => {
  const { window, document, app, settings, key, nodes } = phone();
  app.langs = () => [{ code: 'en', name: 'English' }, { code: 'ar', name: 'العربية' }];
  window.PhoneShell.route('settings');
  settings.button('langSheet').click();
  assert.ok(key('ArrowDown').stopped);
  assert.equal(document.activeElement.dataset.arg, 'en');
  key('ArrowUp');
  assert.equal(document.activeElement, nodes['pn-sheet'].button('lang', 'ar'));
  key('Home');
  assert.equal(document.activeElement.dataset.arg, 'en');
  assert.equal(app.state().lang, 'en');
});

test('dhikr counter arrows follow the visible Previous and Next buttons in both directions', () => {
  for (const dir of ['ltr', 'rtl']) {
    const { tab, adhkar, nodes, key, document } = phone(dir);
    tab('adhkar');
    adhkar.button('openAdhkar').click();
    assert.equal(document.activeElement?.id, 'df-count-btn');
    assert.ok(key(dir === 'ltr' ? 'ArrowRight' : 'ArrowLeft').stopped);
    assert.equal(nodes['dhikr-focus'].action, 'df-next');
    key(dir === 'ltr' ? 'ArrowLeft' : 'ArrowRight');
    assert.equal(nodes['dhikr-focus'].action, 'df-prev');
  }
});

test('long dhikr text takes keyboard scroll input and the counter describes its progress only while open', () => {
  const { tab, adhkar, nodes, key, document, closeDhikr } = phone();
  tab('adhkar');
  const text = nodes['df-body'], count = nodes['df-count-btn'];
  text.scrollHeight = 480;
  text.clientHeight = 210;
  adhkar.button('openAdhkar').click();
  assert.ok(count.hasAttribute('aria-describedby'));
  nodes['df-close'].focus();
  key('Tab');
  assert.ok(document.activeElement === text);
  const e = key('ArrowDown');
  assert.ok(e.stopped && !e.prevented);
  text.scrollHeight = text.clientHeight;
  nodes['df-close'].focus();
  key('Tab');
  assert.ok(document.activeElement === nodes['df-prev']);
  closeDhikr();
  assert.equal(count.hasAttribute('aria-describedby'), false);
});

test('mini player keeps keyboard focus through playback changes and returns to the originating tab', () => {
  const { app, tab, nodes, document, ticks, window, setRoom, leaveRoom, adhkar } = phone();
  const audio = { mode: 'surah', active: true, playing: true };
  app.audio = () => audio;
  app.act = name => { if (name === 'npOpen') setRoom('audio'); };
  tab('adhkar');
  const player = nodes['pn-mini'];
  player.button('miniToggle').focus();
  audio.playing = false;
  ticks[1000]();
  assert.equal(document.activeElement?.dataset.pn, 'miniToggle');
  window.scrollY = 365;
  player.button('miniOpen').click();
  assert.equal(app.activeRoom(), 'audio');
  leaveRoom();
  assert.equal(adhkar.hidden, false);
  assert.equal(window.scrollY, 365);
  assert.equal(document.activeElement, player.button('miniOpen'));
});

test('mini radio opens at the playing station and keeps it focused on refresh', () => {
  const { app, tab, nodes, ticks, document } = phone(), live = nodes['pn-live'];
  app.audio = () => ({ mode: 'radio', active: true, playing: true, radioId: 'a|b' });
  app.radios = () => [{ id: 'first' }, { id: 'a|b', active: true }];
  tab('adhkar');
  nodes['pn-mini'].button('miniOpen').click();
  assert.equal(document.activeElement?.dataset.arg, 'a|b');
  ticks[1000]();
  assert.equal(document.activeElement, live.button('radio', 'a|b'));
  document.visibilitychange();
  assert.equal(document.activeElement, live.button('radio', 'a|b'));
});

test('selected radio row identifies Stop and reports pause, failure, retry and loading without changing selection', () => {
  const { app, tab, nodes, ticks } = phone(), live = nodes['pn-live'];
  const audio = { mode: 'radio', active: true, playing: true, radioId: 'a', subtitle: 'Station subtitle' };
  app.audio = () => audio;
  app.radios = () => [{ id: 'a', name: 'Station', active: true }];
  tab('live');
  assert.match(live.html, /href="#pni-stop"/);
  assert.equal(live.button('radio').getAttribute('aria-label'), 'Station · pn.playing · pn.stop');
  // The mini player keeps the reciter or station line while paused: its button shows the rest.
  for (const [change, expected, mini] of [
    [{ playing: false }, 'pn.paused', 'Station subtitle'], [{ error: true }, 'playFailed'],
    [{ retryAt: 12345 }, 'pn.audioError'], [{ loading: true, error: false }, 'pn.audioError'], [{ retryAt: 0 }, 'pn.loading']
  ].map(([change, expected, mini = expected]) => [change, expected, mini])) {
    Object.assign(audio, change);
    ticks[1000]();
    assert.equal(live.button('radio').getAttribute('aria-pressed'), 'true');
    assert.ok(live.button('radio').getAttribute('aria-label').includes(expected));
    assert.ok(!live.html.includes('dot-live" aria-hidden="true"></i>pn.playing'));
    assert.ok(nodes['pn-mini'].html.includes(mini));
  }
});

test('Back from the radio shortcut restores the previous Quran segment and an explicit tab change clears the shortcut', () => {
  const { app, tab, nodes, quran, window, back } = phone('rtl');
  app.audio = () => ({ mode: 'radio', active: true, playing: true });
  tab('quran');
  quran.button('quranSeg', 'juz').click();
  window.scrollY = 398;
  nodes['pn-mini'].button('miniOpen').click();
  assert.ok(back());
  assert.ok(!quran.hidden && quran.button('openJuz'));
  assert.equal(window.scrollY, 398);
  tab('adhkar');
  nodes['pn-mini'].button('miniOpen').click();
  tab('quran');
  assert.ok(back());
  assert.equal(nodes['pn-adhkar'].hidden, true);
  assert.equal(back(), false);
});

function reader(dir, area = 'book', touchAction = 'auto') {
  const events = () => ({ addEventListener(type, fn) { this[type] = fn; } });
  const book = { id: area, ...events() }, clicks = [];
  const stage = { ...events(), querySelectorAll: () => [book],
    querySelector: s => ({ click() { clicks.push(s.split('"')[1]); } }) };
  const root = { dir, classList: { contains: () => true }, setAttribute() {} };
  const document = { documentElement: root, body: { matches: () => false, classList: { contains: () => false } },
    getElementById: id => id === 'stage' ? stage : null, createElement: () => ({ ...events(), setAttribute() {}, getAttribute() {}, remove() {} }),
    querySelector: () => ({ appendChild() {}, classList: { add() {} } }) };
  vm.runInNewContext(readFileSync(path.join(__dirname, '../app/js/mobile-ux.js'), 'utf8'), {
    document, window: events(), location: { search: '' }, matchMedia: () => ({ matches: true }),
    getComputedStyle: () => ({ touchAction }),
    performance, MutationObserver: class { observe() {} }
  });
  const touch = (clientX, clientY) => ({ clientX, clientY });
  return {
    clicks, start() { stage.touchstart({ target: { closest: () => book }, touches: [touch(0, 0)] }); },
    move(x, y, cancelable = true, fingers = 1) { book.touchmove({ cancelable, touches: Array(fingers).fill(touch(x, y)), preventDefault() {} }); },
    end(x, y, cancelable = true) { book.touchend({ cancelable, touches: [], changedTouches: [touch(x, y)], preventDefault() {} }); }
  };
}

test('a scroll or browser-claimed drag ending sideways does not also turn the page', () => {
  const r = reader('ltr');
  r.start(); r.move(1, 30); r.end(-100, 40);
  r.start(); r.move(-30, 0, false); r.end(-100, 0);
  r.start(); r.move(-30, 0, true, 2); r.end(-100, 0);
  r.start(); r.end(-100, 0, false);
  assert.deepEqual(r.clicks, []);
});

test('pan-y reserves a horizontal book swipe even with passive Chromium moves', () => {
  for (const dir of ['ltr', 'rtl']) {
    const r = reader(dir, 'book', 'pan-y pinch-zoom'), sign = dir === 'ltr' ? -1 : 1;
    r.start(); r.move(sign * 19.5, 0, false); r.move(sign * 78, 0, false); r.end(sign * 78, 0);
    r.start(); r.move(1, 30, false); r.end(sign * 90, 35);
    r.start(); r.move(sign * 70, 0, false, 2); r.end(sign * 90, 0);
    assert.deepEqual(r.clicks, ['mNext']);
  }
});

test('a page turn that starts a little slanted still counts', () => {
  for (const dir of ['ltr', 'rtl']) {
    const r = reader(dir), sign = dir === 'ltr' ? -1 : 1;
    r.start(); r.move(sign * 5, 12); r.move(sign * 50, 20); r.end(sign * 90, 25);
    assert.deepEqual(r.clicks, ['mNext']);
  }
});

test('intentional swipes turn one page in the correct direction, taps do nothing', () => {
  for (const dir of ['ltr', 'rtl']) for (const [area, prefix] of [['book', 'm'], ['rm-canvas', 'reading'], ['pc-body', 'card']]) {
    const r = reader(dir, area), sign = dir === 'ltr' ? -1 : 1;
    r.start(); r.move(1, 1); r.end(4, 0);
    r.start(); r.move(sign * 30, 4); r.end(sign * 70, 4);
    r.start(); r.end(-sign * 70, 2);
    assert.deepEqual(r.clicks, [prefix + 'Next', prefix + 'Prev']);
  }
});
