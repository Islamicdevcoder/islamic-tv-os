'use strict';
// Offline runtime checks. qa_i18n_coverage.py separately verifies the app's key usage.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const script = new vm.Script(fs.readFileSync(require.resolve('../app/js/i18n.js'), 'utf8'));
const menu = 'ar en fr tr ur id bn ms ru de zh es fa hi sw'.split(' ');
const codes = menu.concat('bs', 'sq', 'ha');

function load(trackMerges = false) {
  const window = {}, document = { documentElement: {} };
  const context = vm.createContext({ window, document });
  const merged = new Set();
  if (trackMerges) {
    // Observe merges in this realm without reading (and loading) any unused locale.
    const object = vm.runInContext('Object', context), assign = object.assign;
    object.assign = (target, ...sources) => {
      const result = assign(target, ...sources);
      if (Object.hasOwn(result, 'settings')) merged.add(result);
      return result;
    };
  }
  script.runInContext(context);
  return { api: window.IslamicI18n, document, merged };
}

test('startup and direction checks leave unused dictionaries unmerged', () => {
  const { api, document, merged } = load(true);
  assert.deepEqual(Array.from(api.LANGS, lang => lang.code), menu);
  assert.deepEqual(Object.keys(api._strings), codes);
  assert.equal(api.getLang(), 'ar');
  assert.equal(api.t('nav.home'), api._strings.ar['nav.home']);
  assert.equal(api.isRtl('ur'), true);
  assert.equal(merged.size, 1);

  Object.freeze(api._strings);
  api.setLang('bn');
  const bengali = api._strings.bn;
  for (const code of ['', 'xx', null, '__proto__', 'constructor']) {
    assert.equal(api.setLang(code), 'bn');
    assert.deepEqual(document.documentElement, { lang: 'bn', dir: 'ltr' });
  }
  assert.equal(merged.size, 2);
  assert.equal(api.t('qa.unknown'), 'qa.unknown');
  assert.equal(merged.size, 3);
  assert.ok(merged.has(api._strings.en));
  api.setLang('fa');
  assert.deepEqual(document.documentElement, { lang: 'fa', dir: 'rtl' });
  api.setLang('bn');
  assert.equal(api._strings.bn, bengali);
  assert.equal(merged.size, 4);
});

test('a supplemental locale can be the first selection without altering English', () => {
  for (const code of ['ha', 'sq', 'bs']) {
    const { api, merged } = load(true);
    assert.equal(api.setLang(code), code);
    assert.equal(merged.size, 3);
    const en = api._strings.en;
    assert.notEqual(api._strings[code], en);
    assert.equal(api.t('nav.home'), en['nav.home']);
    assert.notEqual(api.t('autoWord'), en.autoWord);
    assert.equal(api.t('mTheme.auto'), api.t('autoWord'));
    assert.notEqual(api.t('notifications'), en.notifications);
    assert.equal(api.t('fs.safety'), en['fs.safety']);
    api.setLang('en');
    assert.equal(api.t('mTheme.auto'), en.autoWord);
  }
});

test('tooling dumps and bindings agree across loading orders and language switches', () => {
  const { api } = load();
  const raw = require('../app/js/i18n.js')._strings;
  const expected = JSON.stringify(raw);
  const node = {
    getAttribute: name => name === 'data-i18n' ? 'settings' : 'close',
    setAttribute(name, value) { this[name] = value; }
  };
  for (const code of codes.slice().reverse()) {
    api.setLang(code);
    api.applyDom({ querySelectorAll: () => [node] });
    assert.equal(node.textContent, raw[code].settings);
    assert.equal(node['aria-label'], raw[code].close);
    assert.equal(api.isRtl(), ['ar', 'ur', 'fa'].includes(code));
    for (const [key, text] of Object.entries(raw[code])) {
      assert.equal(api.t(key), text, code + ' ' + key);
      if (text.includes('{n}')) {
        assert.equal(api.t(key, { n: 0 }), text.replaceAll('{n}', '0'));
        assert.equal(api.t(key, { n: null }), text);
      }
    }
  }
  assert.equal(JSON.stringify(api._strings), expected);
});
