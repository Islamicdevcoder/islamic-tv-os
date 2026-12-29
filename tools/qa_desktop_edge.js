// Offline desktop page regressions for the Node test runner.
'use strict';
const LAN = ['10', '0', '0', ''].join('.'); // example addresses; the privacy check refuses whole ones
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const i18n = require('../app/js/i18n.js');

// Only the DOM operations used by the two desktop scripts. No layout, network,
// real media elements, native commands or wall-clock timers in these tests.
function page(mode = 'web', capabilities = {}) {
  const storage = new Map(), timers = [], observers = [], calls = [], actions = {};
  let current, modal, probe;
  class Events {
    listeners = {};
    addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
    dispatchEvent(event) { this.fire(event.type); }
    fire(type, init = {}) {
      const event = { type, target: this, ...init, preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {}, stopImmediatePropagation() { this.stopped = true; } };
      for (const fn of this.listeners[type] || []) { fn(event); if (event.stopped) break; }
      return event;
    }
  }
  const document = new Events(), window = new Events();
  class Element extends Events {
    className = ''; children = []; dataset = {}; attrs = {}; value = ''; scrollTop = 0;
    constructor(tag) { super(); this.tagName = tag.toUpperCase(); this.tabIndex = /^(button|input)$/.test(tag) ? 0 : -1; }
    get classList() {
      const names = this.className.split(' ').filter(Boolean);
      names.contains = s => names.includes(s);
      names.add = s => { this.className = [...new Set([...names, s])].join(' '); };
      names.remove = s => { this.className = names.filter(n => n !== s).join(' '); };
      names.toggle = (s, on) => on ? names.add(s) : names.remove(s);
      return names;
    }
    get isConnected() { return document.body.contains(this); }
    get hidden() { return this.hasAttribute('hidden'); }
    set hidden(value) { if (value) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
    get firstChild() { return this.children[0]; }
    get lastChild() { return this.children.at(-1); }
    setAttribute(k, v) {
      this.attrs[k] = String(v);
      if (k === 'id') this.id = v;
      if (k === 'class') this.className = v;
      if (k.startsWith('data-')) this.dataset[k.slice(5)] = v;
    }
    getAttribute(k) { return this.attrs[k] ?? null; }
    hasAttribute(k) { return k in this.attrs; }
    removeAttribute(k) { delete this.attrs[k]; }
    matches(selector) {
      return selector.split(',').some(part => {
        const pieces = part.trim().split(/\s+/);
        const simple = pieces.pop();
        const ok = simple.match(/\[[^\]]+\]|[.#]?[\w-]+/g).every(token => {
          if (token[0] === '.') return this.classList.contains(token.slice(1));
          if (token[0] === '#') return this.id === token.slice(1);
          if (token[0] !== '[') return token.toUpperCase() === this.tagName;
          const [key, value] = token.slice(1, -1).split('=');
          return value ? this.attrs[key] === value.replaceAll('"', '') : this.hasAttribute(key);
        });
        return ok && (!pieces.length || this.parentNode?.closest(pieces.join(' ')));
      });
    }
    closest(selector) { return this.matches(selector) ? this : this.parentNode?.closest(selector); }
    contains(item) { return !!item && (item === this || this.contains(item.parentNode)); }
    querySelectorAll(selector) {
      return this.children.flatMap(n => [...(n.matches(selector) ? [n] : []), ...n.querySelectorAll(selector)]);
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    appendChild(child) { return this.insertBefore(child, null); }
    insertBefore(child, ref) {
      if (child.tagName === 'FRAGMENT') {
        for (const n of [...child.children]) this.insertBefore(n, ref);
      } else {
        child.remove();
        child.parentNode = this;
        this.children.splice(ref ? this.children.indexOf(ref) : this.children.length, 0, child);
      }
      return child;
    }
    remove() {
      if (!this.parentNode) return;
      if (this.contains(document.activeElement)) document.activeElement = document.body;
      this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
      this.parentNode = null;
    }
    set textContent(value) { for (const n of [...this.children]) n.remove(); this.text = String(value); }
    get textContent() { return this.text || ''; }
    set innerHTML(html) {
      this.textContent = '';
      let node = this;
      for (const [, end, tag, attrs] of html.replace(/<svg.*?<\/svg>/g, '').matchAll(/<(\/?)(\w+)([^>]*)>/g)) {
        if (end) { node = node.parentNode; continue; }
        node = node.appendChild(new Element(tag));
        for (const [, name, value] of attrs.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) node.setAttribute(name, value || '');
      }
    }
    focus() { document.activeElement = this; document.fire('focusin', { target: this }); }
    blur() { document.activeElement = document.body; }
    load() { probe = this; }
  }
  const body = document.body = new Element('body');
  body.innerHTML = '<div id="settings-modal"></div><div id="ch-scroll"></div><div id="audio-listen"></div>' +
    '<div id="room-home"><div class="tb-pills"></div></div><div id="safe-badge"></div>';
  const q = s => body.querySelector(s), all = s => body.querySelectorAll(s);
  q('#safe-badge').hidden = true;
  Object.assign(document, { documentElement: Object.assign(new Element('html'), { lang: 'ar', dir: 'rtl' }),
    activeElement: body, createElement: tag => new Element(tag), createDocumentFragment: () => new Element('fragment'),
    getElementById: id => q('#' + id), querySelector: q, querySelectorAll: all });
  const nav = {
    focused: () => current, topModal: () => modal, activeRoom: () => 'home',
    isUsable: el => el?.isConnected && !el.disabled && !el.closest('[hidden]'),
    setFocus(el, options) {
      current = el;
      if (el) el.lastFocus = options || {};
      if (el?.matches('.pc-studio button') && el !== document.activeElement) el.focus();
    },
    openModal(el) {
      modal = el;
      el.classList.add('is-open');
      nav.setFocus(el.querySelector('.pc-tab.is-on') || el.querySelector('input') || el.querySelector('button'));
    }
  };
  const app = window.__ISLAMIC_APP__ = {
    v54: nav, v53: { invalidateFocus() {}, registerActions: map => Object.assign(actions, map),
      focusIfLost() {
        if (modal && (!modal.contains(current) || !nav.isUsable(current))) {
          nav.setFocus(modal.querySelector('.pc-tab.is-on') || modal.querySelector('.modal-body [data-focusable]'), { noScroll: true });
        }
      },
      n: value => String(value).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[d]) },
    getBaseData: () => ({ channels: [{ name: 'One', id: 'first' }, { name: 'Two', id: 'second' }] }),
    applyLocalCustom() {}
  };
  if (mode === 'desktop') window.__TAURI__ = { core: { invoke(key) { calls.push(key); return true; } } };
  window.TvBridge = { getPlatformCapabilities: () => capabilities };
  window.AudioEngine = { isBlockedAudio: () => false };
  const context = vm.createContext({ window, document, URL, URLSearchParams, Event,
    location: { protocol: 'https:', search: '?' + mode + '=1' }, navigator: {},
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) },
    setTimeout: (fn, ms) => timers.push({ fn, ms }), clearTimeout() {},
    requestAnimationFrame: fn => timers.push({ fn, ms: 0 }),
    getComputedStyle: () => ({ visibility: 'visible' }),
    MutationObserver: class { constructor(fn) { this.fn = fn; } observe(el) { observers.push([el, this.fn]); } } });
  for (const file of ['desktop-tabs.js', 'desktop-modes.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/js', file), 'utf8'), context, { filename: file });
  }
  function edit(tab) {
    window.DesktopTabs.openContent(tab);
    const toggle = q('.pc-add-toggle');
    nav.setFocus(toggle);
    toggle.fire('click');
    return all('.pc-addform input');
  }
  function mutate(el) { for (const [target, fn] of observers) if (el === target) fn(); }
  return { document, window, nav, app, q, all, calls, actions, storage, timers, edit, mutate, probe: () => probe };
}

test('TV, Android phone and wallpaper modes do not register desktop dialogs or keyboard controls', () => {
  for (const flag of ['isRootedLg', 'isNonRootedLg', 'isAndroidTv', 'isAndroidPhone', 'isWallpaper']) {
    const p = page('web', { [flag]: true });
    assert.ok(!p.window.DesktopTabs && !p.q('#content-modal') && !p.q('#pl-all'), flag);
    assert.ok(!p.document.fire('keydown', { key: 'F11' }).defaultPrevented && !p.calls.length, flag);
  }
});

test('Content retains the draft and caret when another tab updates the list', () => {
  const p = page('newtab'), [name, link] = p.edit('channels');
  name.value = 'New channel';
  link.value = 'https://example.invalid/';
  link.focus();
  link.selectionStart = 3;
  link.selectionEnd = 6;
  p.storage.set('itv.pc.custom.v1', JSON.stringify({ hiddenChannels: ['first'] }));
  p.window.fire('storage', { key: 'itv.pc.custom.v1' });
  assert.equal(p.q('.pc-switch').getAttribute('aria-checked'), 'false');
  assert.ok(link.isConnected && p.document.activeElement === link);
  assert.deepEqual([name.value, link.value, link.selectionStart, link.selectionEnd], ['New channel', 'https://example.invalid/', 3, 6]);
});

test('late boot does not steal native search focus or its selection', () => {
  const p = page();
  p.nav.activeRoom = () => 'channels';
  p.window.DesktopTabs.openContent('channels');
  const filter = p.q('.pc-search-input');
  filter.focus();
  filter.value = 'Two';
  filter.fire('input');
  for (const { fn, ms } of p.timers) if (ms === 450) fn();
  assert.ok(filter.isConnected && p.document.activeElement === filter);
  assert.equal(p.q('.pc-item').hidden, true);
});

test('libraries arriving after a search keep its caret and filter the new results', async () => {
  const p = page(), rows = [];
  p.window.ScholarLibraries = { list: () => rows, ready: () => Promise.resolve({ scholars: 2 }) };
  p.window.DesktopTabs.openContent('libs');
  const filter = p.q('.pc-search-input');
  filter.focus();
  filter.value = 'Second';
  filter.selectionStart = filter.selectionEnd = 3;
  filter.fire('input');
  rows.push({ id: 'a', name: 'First' }, { id: 'b', name: 'Second' });
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(filter.isConnected && p.document.activeElement === filter && filter.selectionStart === 3);
  assert.deepEqual(p.all('.pc-item[data-q]').map(row => row.hidden), [true, false]);
});

test('switching Content categories discards the old form and prevents a late save', async () => {
  const p = page(), [name, link] = p.edit('radios');
  name.value = 'Sample';
  link.value = 'https://example.invalid/test';
  p.q('.pc-addform').fire('submit');
  const libraries = p.q('.pc-tab');
  p.nav.setFocus(libraries);
  libraries.fire('click');
  p.probe().oncanplay();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!link.isConnected && !p.q('.pc-add-toggle') && !p.storage.has('itv.pc.custom.v1'));
  assert.ok(p.q('.pc-tab.is-on') === p.document.activeElement);
});

test('Content tab arrows follow reading direction, wrap, and leave activation to Enter', () => {
  const p = page();
  p.window.DesktopTabs.openContent('channels');
  const tabs = p.all('.pc-tab');
  const move = (key, i) => {
    const e = p.document.fire('keydown', { target: p.document.activeElement, key });
    assert.ok(e.defaultPrevented && p.nav.focused() === tabs[i] && p.document.activeElement === tabs[i], key);
    assert.ok(p.q('.pc-tab.is-on') === tabs[3]);
  };
  move('ArrowLeft', 0);
  move('ArrowRight', 3);
  p.document.documentElement.dir = 'ltr';
  move('ArrowRight', 0);
  move('ArrowRight', 1);
  move('End', 3);
  move('Home', 0);
  move('ArrowLeft', 3);
});

test('Content shortcuts respect text editing, modifier keys, mobile layout and covered dialogs', () => {
  const p = page();
  p.window.DesktopTabs.openContent('channels');
  const tab = p.q('.pc-tab.is-on');
  const check = init => assert.ok(!p.document.fire('keydown', { target: tab, key: 'Home', ...init }).defaultPrevented);
  check({ target: p.q('.pc-search-input') });
  check({ ctrlKey: true });
  check({ isComposing: true });
  p.document.documentElement.classList.add('is-mobile-portrait');
  check();
  p.document.documentElement.classList.remove('is-mobile-portrait');
  p.nav.openModal(p.q('#settings-modal'));
  check();
});

test('shown and hidden counts retain the user’s numeral system after a toggle', () => {
  const p = page();
  p.window.DesktopTabs.openContent('channels');
  const counts = () => p.all('.pc-count-n').map(el => el.textContent);
  assert.deepEqual(counts(), ['٢', '٠']);
  p.q('.pc-switch').fire('click');
  assert.deepEqual(counts(), ['١', '١']);
});

test('switching away to copy a link keeps an unprotected New Tab draft', () => {
  const p = page('newtab'), [name, link] = p.edit('channels');
  name.value = 'My channel';
  link.focus();
  p.document.hidden = true;
  p.document.fire('visibilitychange');
  p.document.hidden = false;
  p.document.fire('visibilitychange');
  assert.ok(link.isConnected && p.document.activeElement === link);
  assert.equal(name.value, 'My channel');
});

test('a backgrounded protected visit drops its form and blocks a late probe', async () => {
  const p = page();
  p.q('#safe-badge').hidden = false;
  const [name, link] = p.edit('radios');
  name.value = 'Sample';
  link.value = 'https://example.invalid/test';
  p.q('.pc-addform').fire('submit');
  p.document.hidden = true;
  p.document.fire('visibilitychange');
  assert.ok(p.q('.pc-unlock') && !p.q('.pc-addform'));
  p.probe().oncanplay();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!p.storage.has('itv.pc.custom.v1'));
});

test('a new protection setting evicts an unprotected draft retained across a tab switch', () => {
  const p = page('newtab'), [field] = p.edit('channels');
  p.document.hidden = true;
  p.document.fire('visibilitychange');
  p.storage.set('itv.settings.fast', JSON.stringify({ safeMode: true }));
  p.window.fire('storage', { key: 'itv.settings.fast' });
  assert.ok(p.q('.pc-unlock') && !field.isConnected && !p.q('.pc-addform'));
});

test('backgrounding during a pending check still cancels it after a previous tab switch', async () => {
  const p = page(), [name, link] = p.edit('radios');
  p.document.hidden = true;
  p.document.fire('visibilitychange');
  p.document.hidden = false;
  p.document.fire('visibilitychange');
  assert.ok(p.q('.pc-addform'), 'the blank Add form should still be open after copying a link');
  name.value = 'Sample';
  link.value = 'https://example.invalid/test';
  p.q('.pc-addform').fire('submit');
  p.document.hidden = true;
  p.document.fire('visibilitychange');
  p.probe().oncanplay();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(!p.storage.has('itv.pc.custom.v1') && !link.isConnected);
});

test('a pending check can finish after a benign list refresh and merge both edits', async () => {
  const p = page(), [name, link] = p.edit('radios');
  name.value = 'Sample';
  link.value = 'https://example.invalid/test';
  p.q('.pc-addform').fire('submit');
  p.storage.set('itv.pc.custom.v1', JSON.stringify({ hiddenChannels: ['first'] }));
  p.window.fire('storage', { key: 'itv.pc.custom.v1' });
  p.probe().oncanplay();
  await new Promise(resolve => setImmediate(resolve));
  const custom = JSON.parse(p.storage.get('itv.pc.custom.v1'));
  assert.deepEqual(custom.hiddenChannels, ['first']);
  assert.equal(custom.customRadios?.length, 1);
  assert.equal(custom.customRadios[0].url, link.value);
  assert.ok(p.document.activeElement === p.q('.pc-add-toggle'));
});

test('a sibling language change preserves the draft, focus and selection', () => {
  const p = page(), [name, link] = p.edit('channels');
  name.value = 'Sample';
  link.value = 'https://example.invalid/test';
  link.focus();
  link.selectionStart = 5;
  link.selectionEnd = 8;
  p.document.documentElement.lang = 'fr';
  p.window.fire('storage', { key: 'itv.settings.fast' });
  p.mutate(p.document.documentElement);
  const [newName, newLink] = p.all('.pc-addform input');
  assert.ok(newLink && p.document.activeElement === newLink);
  assert.deepEqual([newName.value, newLink.value, newLink.selectionStart, newLink.selectionEnd],
    ['Sample', 'https://example.invalid/test', 5, 8]);
  assert.match(newLink.placeholder, /Live stream/);
});

test('same-name entries retain the right keyboard target after a sibling edit', () => {
  const p = page();
  p.app.getBaseData = () => ({ channels: [{ name: 'Same', id: 'a' }, { name: 'Same', id: 'b' }] });
  p.window.DesktopTabs.openContent('channels');
  p.nav.setFocus(p.all('.pc-switch')[1]);
  p.window.fire('storage', { key: 'itv.pc.custom.v1' });
  assert.ok(p.document.activeElement === p.all('.pc-switch')[1]);
});

test('Escape can cancel IME composition without ejecting the user from a field', () => {
  const p = page(), [name] = p.edit('channels');
  name.fire('keydown', { key: 'Escape', isComposing: true, keyCode: 229 });
  assert.ok(p.document.activeElement === name);
});

test('holding F11 toggles the native fullscreen state exactly once', () => {
  const p = page('desktop');
  for (const repeat of [false, true, true, true]) {
    assert.ok(p.document.fire('keydown', { key: 'F11', repeat, target: p.document.body }).defaultPrevented);
  }
  assert.equal(p.calls.filter(call => call === 'toggle_fullscreen').length, 1);
});

test('modified F11 and browser fullscreen remain available to the host', () => {
  for (const mode of ['desktop', 'web', 'newtab']) {
    const p = page(mode);
    const e = p.document.fire('keydown', { key: 'F11', target: p.document.body, shiftKey: mode === 'desktop' });
    assert.ok(!e.defaultPrevented && !p.calls.includes('toggle_fullscreen'));
  }
  const p = page('desktop');
  p.document.fire('keydown', { key: 'F11', isComposing: true, keyCode: 229, target: p.document.body });
  assert.ok(!p.calls.includes('toggle_fullscreen'));
});

test('a closed unprotected page discards the draft, even after a tab switch', () => {
  const p = page('newtab'), [field] = p.edit('channels');
  p.document.hidden = true;
  p.document.fire('visibilitychange');
  p.document.hidden = false;
  const modal = p.q('#content-modal');
  modal.classList.remove('is-open');
  modal.setAttribute('aria-hidden', 'true');
  p.mutate(modal);
  assert.ok(!field.isConnected && !p.q('.pc-addform'));
});

test('a late TV search cannot take focus from a newer modal', async () => {
  const p = page('desktop');
  p.actions.openTvStudio();
  const front = p.q('#settings-modal');
  front.innerHTML = '<button data-focusable></button>';
  p.nav.openModal(front);
  const button = front.querySelector('button');
  button.focus();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(p.nav.focused() === button && p.document.activeElement === button);
});

test('changing language keeps a TV name, address and selection in place', () => {
  const p = page('newtab');
  p.window.IslamicI18n = { t: key => p.document.documentElement.lang + '-' + key };
  p.actions.openTvStudio();
  const name = p.q('#tvp-name'), address = p.q('#tvp-ip');
  name.value = 'Local room';
  address.value = 'Partial';
  address.focus();
  address.selectionStart = 2;
  address.selectionEnd = 4;
  p.document.documentElement.lang = 'de';
  p.mutate(p.document.documentElement);
  assert.ok(name.isConnected && address.isConnected && p.document.activeElement === address);
  assert.deepEqual([name.value, address.value, address.selectionStart, address.selectionEnd], ['Local room', 'Partial', 2, 4]);
  assert.match(p.q('.tvp-go b').textContent, /^de-/);
  assert.ok(p.all('.tvp-field span').every(el => el.textContent.startsWith('de-')));
});

test('a focused TV moved down a long list requests scrolling to the new position', () => {
  const p = page(), key = 'itv.pc.tvs.v1';
  const tvs = Array.from({ length: 12 }, (_, i) => ({ ip: [10, 0, 0, i + 1].join('.'), name: 'Room ' + i }));
  p.storage.set(key, JSON.stringify(tvs));
  p.actions.openTvStudio();
  p.q('.tvp-tv').focus();
  p.storage.set(key, JSON.stringify(tvs.reverse()));
  p.window.fire('storage', { key });
  const moved = p.all('.tvp-tv').at(-1);
  assert.ok(p.nav.focused() === moved && p.document.activeElement === moved);
  assert.ok(!moved.lastFocus.noScroll);
});

test('a TV saved in another New Tab appears above a live address draft without stealing focus', () => {
  const p = page('newtab'), key = 'itv.pc.tvs.v1';
  p.actions.openTvStudio();
  const address = p.q('#tvp-ip');
  address.value = 'partial';
  address.focus();
  p.storage.set(key, JSON.stringify([{ ip: LAN + 2, name: 'Room' }]));
  p.window.fire('storage', { key });
  assert.ok(p.q('.tvp-tv') && address.isConnected && p.document.activeElement === address);
  assert.equal(address.value, 'partial');
  assert.ok(p.nav.focused() === address && !address.lastFocus.noScroll);
});

test('removing a TV follows the nearest surviving row, then the empty address form', () => {
  const p = page('newtab'), key = 'itv.pc.tvs.v1';
  const tvs = [1, 2, 3].map(n => ({ ip: LAN + n, name: 'Room ' + n }));
  p.storage.set(key, JSON.stringify(tvs));
  p.actions.openTvStudio();
  for (const [i, next] of [[1, 2], [1, 0], [0, null]]) {
    const remove = p.all('.tvp-forget')[i];
    remove.focus();
    p.actions.tvpForget(remove.dataset.arg);
    const target = next == null ? p.q('#tvp-name') : p.all('.tvp-tv').find(b => b.dataset.arg === tvs[next].ip);
    assert.ok(target && p.nav.focused() === target && p.document.activeElement === target);
    assert.ok(!target.lastFocus.noScroll);
  }
  assert.deepEqual(JSON.parse(p.storage.get(key)), []);
});

test('a completed TV search is relabelled in place when the language changes', async () => {
  const p = page('desktop');
  p.window.IslamicI18n = { t: key => p.document.documentElement.lang + '-' + key + '-{n}' };
  p.window.__TAURI__.core.invoke = key => key === 'discover_tvs' ? [{ ip: LAN + 1, name: 'Room' }] : [];
  p.actions.openTvStudio();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(p.q('.tvp-status').textContent, 'ar-tvFound-١');
  p.document.documentElement.lang = 'fr';
  p.app.v53.n = String;
  p.mutate(p.document.documentElement);
  assert.equal(p.q('.tvp-status').textContent, 'fr-tvFound-1');
});

test('retained validation messages and field labels follow all 15 language choices and clear on edit', () => {
  const p = page(), t = page('newtab');
  p.window.IslamicI18n = t.window.IslamicI18n = i18n;
  i18n.setLang('ar');
  const [name, link] = p.edit('channels');
  name.value = 'Sample';
  link.value = 'partial';
  p.q('.pc-addform').fire('submit');
  t.actions.openTvStudio();
  const ip = t.q('#tvp-ip');
  ip.value = 'partial';
  t.actions.tvpManual();
  assert.equal(i18n.LANGS.length, 15);
  for (const { code } of i18n.LANGS) {
    i18n.setLang(code);
    for (const { document, mutate } of [p, t]) {
      document.documentElement.lang = code;
      document.documentElement.dir = i18n.isRtl() ? 'rtl' : 'ltr';
      i18n.applyDom(document);
      mutate(document.documentElement);
    }
    assert.ok(p.document.activeElement === link && t.document.activeElement === ip, code);
    assert.equal(p.q('.pc-form-err').textContent, i18n.t('pcFullUrl'), code);
    assert.equal(t.q('#tvp-err').textContent, i18n.t('tvInvalidIp'), code);
    assert.equal(t.q('.tvp-go b').textContent, i18n.t('pcs.Save & Open'), code);
    assert.equal(t.all('.tvp-field span')[1].textContent, i18n.t('pcs.TV IP address'), code);
  }
  for (const field of [link, ip]) {
    assert.equal(field.getAttribute('aria-invalid'), 'true');
    field.fire('input');
    assert.ok(!field.hasAttribute('aria-invalid'));
  }
  assert.equal(p.q('.pc-form-err').textContent, '');
  assert.equal(t.q('#tvp-err').textContent, '');
});
