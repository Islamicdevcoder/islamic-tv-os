'use strict';
// Exercise the actual chooser, including both inline scripts. No browser, build or network.
const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const html = read('app/get.html');
const version = JSON.parse(read('app/appinfo.json')).version;
const tag = 'v' + version;
const releases = 'https://github.com/Islamicdevcoder/islamic-tv-os/releases';
const direct = name => releases + '/download/' + tag + '/' + name;
const desktop = 'Islamic.TV.OS_' + version;
// Keep this list independent of both the release workflow and the chooser's own names.
const files = {
  androidtv: 'Islamic-TV-AndroidTV.apk', 'android-app': 'Islamic-TV-Remote.apk',
  webos: 'com.islamic.tv.sanctuary_' + version + '_all.ipk', 'webos-root': 'islamic-tv.zip',
  windows: desktop + '_x64-setup.exe', 'windows-msi': desktop + '_x64_en-US.msi',
  mac: desktop + '_aarch64.dmg', linux: desktop + '_amd64.AppImage', 'linux-deb': desktop + '_amd64.deb',
  wallpaper: 'islamic-tv-wallpaper.zip', firefox: 'islamic-tv-extension-firefox.zip'
};
const allFiles = [...Object.values(files), 'islamic-tv-standalone.zip', 'islamic-tv-extension-chrome.zip', 'SHA256SUMS.txt'];
const uploaded = name => ({ name, state: 'uploaded', size: 100 });
const stable = { tag_name: tag, draft: false, prerelease: false, assets: allFiles.map(uploaded) };
const chrome = 'https://chromewebstore.google.com/detail/fckijnloohonggkipfeedfcclibfapma';
const edge = 'https://microsoftedge.microsoft.com/addons/detail/meellfgjfakonbkdioggenanbgbdkonc';

// Minimal in-memory surface for this page's fixed markup and simple selectors.
function markup(body) {
  const nodes = [], stack = [];
  for (const [, name, raw, text] of body.matchAll(/<(\/?[\w:-]+)\b([^>]*)>([^<]*)/g)) {
    if (name.startsWith('/')) {
      assert.equal(stack.pop().name, name.slice(1));
      continue;
    }
    const attrs = Object.fromEntries(Array.from(raw.matchAll(/([\w:-]+)(?:="([^"]*)")?/g), m => [m[1], m[2] || '']));
    const classes = new Set((attrs.class || '').split(' '));
    const node = {
      name, id: attrs.id, href: attrs.href, textContent: text, hidden: 'hidden' in attrs,
      get innerHTML() { return this.textContent; }, set innerHTML(value) { this.textContent = value; },
      dataset: {}, classList: { add: c => classes.add(c), contains: c => classes.has(c) },
      hasAttribute: k => k in attrs, getAttribute: k => attrs[k], setAttribute: (k, v) => { attrs[k] = v; },
      addEventListener(k, fn) { this[k] = fn; }, scrollIntoView() {},
      matches: q => q === name || (q[0] === '.' && classes.has(q.slice(1))) ||
        (q === 'a[data-release-asset]' && name === 'a' && 'data-release-asset' in attrs) ||
        (q.startsWith('[role=') ? q === '[role="' + attrs.role + '"]' : q[0] === '[' && q.slice(1, -1) in attrs),
      ancestors: stack.slice().reverse(),
      closest(q) { return this.matches(q) ? this : this.ancestors.find(n => n.matches(q)); },
      querySelector(q) { return nodes.find(n => n.ancestors.includes(this) && n.matches(q)); }
    };
    for (const key of Object.keys(attrs)) {
      if (key.startsWith('data-')) node.dataset[key.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = attrs[key];
    }
    nodes.push(node);
    if (!raw.endsWith('/') && name !== 'img') stack.push(node);
  }
  assert.equal(stack.length, 0);
  return {
    documentElement: { setAttribute() {}, getAttribute() {} },
    getElementById: id => nodes.find(n => n.id === id),
    querySelector: q => nodes.find(n => n.matches(q)),
    querySelectorAll: q => nodes.filter(n => n.matches(q))
  };
}

async function visit(userAgent, { data = stable, hints, hash = '', lang = 'en', navigator = {}, expanded = false } = {}) {
  const source = expanded ? html.replace(/data-release-asset="[^"]+"/g, attr => attr.replace('{version}', version)) : html;
  const document = markup(source.split('<body>')[1].split('<script>')[0]);
  const location = new URL('https://fixture.invalid/get.html' + (lang ? '?lang=' + lang : '') + hash);
  const requests = [];
  const context = vm.createContext({
    document, location, URL, URLSearchParams, window: { addEventListener() {} },
    navigator: { userAgent, ...navigator, userAgentData: hints && { getHighEntropyValues: async () => hints } },
    async fetch(url) {
      requests.push(url);
      if (data === 'offline') throw new Error('connection blocked');
      return { ok: data !== 'blocked', json: async () => data };
    }
  });
  for (const [, script] of source.matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(script, context);
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(requests, ['https://api.github.com/repos/Islamicdevcoder/islamic-tv-os/releases/tags/' + tag]);
  return { id: document.getElementById, all: document.querySelectorAll };
}

test('all installer, ZIP and checksum links match the displayed release before and after template expansion', async () => {
  for (const expanded of [false, true]) {
    const { id, all } = await visit('Linux x86_64', { expanded });
    assert.equal(id('version').href, releases + '/tag/' + tag);
    assert.deepEqual(all('a[data-release-asset]').map(a => a.href).sort(), allFiles.map(direct).sort());
    for (const [key, file] of Object.entries(files)) {
      assert.equal(id(key).href, direct(file), key);
      assert.equal(id(key).querySelector('use').getAttribute('href'), '#i-download', key);
      assert.doesNotMatch(id(key).querySelector('span').textContent, /releases/i);
    }
    assert.equal(id('chrome').href, chrome);
    assert.equal(id('edge').href, edge);
  }
});

test('failed or unpublished release lookups never advertise a direct download, including in Arabic', async () => {
  for (const data of ['offline', 'blocked', { ...stable, draft: true }, { ...stable, prerelease: true },
    { ...stable, tag_name: 'v0' }, { ...stable, assets: null }, { ...stable, draft: undefined }]) {
    const { id, all } = await visit('Android 12', { data });
    assert.ok(all('a[data-release-asset]').every(a => a.href === releases));
    assert.ok(all('a[data-release-asset]').every(a => a.querySelector('use').getAttribute('href') === '#i-external'));
    assert.equal(id('version').href, releases);
    assert.equal(id('install').href, releases);
    assert.equal(id('cta-sub').textContent, files['android-app']);
    assert.match(id('android-app').querySelector('span').textContent, /releases/i);
    id('language').click();
    assert.match(id('android-app').querySelector('span').textContent, /إصدارات/);
    assert.match(id('cta-label').textContent, /إصدارات/);
  }
});

test('partial uploads promote the matching Windows MSI and keep missing or incomplete files on Releases', async () => {
  const assets = [null, { ...uploaded(files.windows), size: 0 }, { ...uploaded(files.mac), state: 'starter' },
    uploaded(files['windows-msi']), uploaded(files['linux-deb']), uploaded(files.androidtv)];
  const { id } = await visit('Windows NT 10.0; Win64; x64', { data: { ...stable, assets } });
  assert.equal(id('windows').href, releases);
  assert.equal(id('install').href, direct(files['windows-msi']));
  assert.match(id('cta-sub').textContent, /MSI/);
  assert.equal(id('linux').href, releases);
  assert.equal(id('linux-deb').href, direct(files['linux-deb']));
  assert.equal(id('mac').href, releases);
  assert.equal(id('android-app').href, releases);
  assert.equal(id('androidtv').href, direct(files.androidtv));
  const linux = await visit('Linux x86_64', { data: { ...stable, assets } });
  assert.equal(linux.id('install').href, releases, 'Do not assume every Linux distribution can install .deb');
  const mac = await visit('Macintosh; Apple Silicon', { data: { ...stable, assets } });
  assert.equal(mac.id('install').href, releases);
  assert.equal(mac.id('cta-sub').textContent, files.mac);
});

test('device and CPU selection avoids unsupported native packages', async () => {
  for (const [ua, expected, hints, navigator] of [
    ['Windows NT 10.0; Win64; x64', 'windows'], ['Linux x86_64', 'linux'],
    ['Macintosh; Intel Mac OS X', 'mac', { architecture: 'arm', bitness: '64' }],
    ['Macintosh; Intel Mac OS X', '#tab-computer'], ['Linux armv7l', '#tab-computer'],
    ['Linux x86_64', '#tab-computer', { architecture: 'x86', bitness: '32' }],
    ['Windows NT 10.0; Win64; x64', '#tab-computer', { architecture: 'arm', bitness: '64' }],
    ['Linux x86_64', '#tab-computer', null, { platform: 'Linux aarch64' }],
    ['Windows NT 6.1; Win64; x64', 'instant'], ['Android 7.1; Mobile', 'instant'],
    ['Android 8.0; Mobile', 'android-app'], ['Android 7; BRAVIA 4K', 'androidtv'],
    ['Android 9; AFTMM', 'androidtv'], ['Android 4.4; Smart-TV', 'instant'],
    ['Linux; Vega OS; Fire TV', 'instant'], ['Linux; Tizen; SMART-TV', 'instant'],
    ['Linux; NetCast; LG SmartTV', 'instant'], ['Web0S; Linux/SmartTV', 'webos'],
    ['CrOS x86_64 Chrome/132', 'chrome']
  ]) {
    const { id } = await visit(ua, { hints, navigator });
    const href = files[expected] ? direct(files[expected]) : expected.startsWith('#') ? expected : id(expected).href;
    assert.equal(id('install').href, href, ua);
  }
});

test('iPhone and desktop-mode iPad open the installable app with setup, while Try Live stays a preview', async () => {
  for (const [ua, navigator] of [['iPhone', {}], ['Macintosh', { platform: 'MacIntel', maxTouchPoints: 5 }]]) {
    const { id, all } = await visit(ua, { lang: 'ar', navigator });
    assert.equal(id('install').href, './?lang=ar');
    assert.ok(all('[data-demo]').every(a => a.href === './?demo=1&lang=ar'));
    id('language').click();
    assert.equal(id('install').href, './?lang=en');
  }
});

test('the bilingual page passes through all app languages, without overriding a saved app default', async () => {
  for (const lang of 'ar en fr tr ur id bn ms ru de zh es fa hi sw'.split(' ')) {
    const { id } = await visit('iPhone', { lang });
    assert.equal(id('pwa').href, './?lang=' + lang);
    assert.equal(id('instant').href, './?demo=1&lang=' + lang);
  }
  const { id } = await visit('iPhone', { lang: '', navigator: { language: 'fr-FR' } });
  assert.equal(id('pwa').href, './');
  assert.equal(id('instant').href, './?demo=1');
  id('language').click();
  assert.equal(id('pwa').href, './?lang=ar');
});

test('deep links open the requested panel and survive asynchronous desktop detection and language changes', async () => {
  for (const [hash, panel] of [['#webos', 'tv'], ['#card-remote', 'phone'], ['#firefox', 'browser'], ['#tab-phone', 'phone']]) {
    const { id, all } = await visit('Linux x86_64', { hash, hints: { architecture: 'x86', bitness: '64' } });
    id('language').click();
    assert.deepEqual(all('[role="tabpanel"]').filter(el => !el.hidden).map(el => el.id), ['panel-' + panel], hash);
    assert.equal(id('tab-' + panel).getAttribute('aria-selected'), 'true');
  }
  const { id } = await visit('Macintosh; Intel Mac OS X', { hash: '#tab-computer' });
  id('tab-phone').click();
  id('install').click();
  assert.equal(id('panel-computer').hidden, false);
});

test('browser recommendations respect the store and the Firefox manifest minimum', async () => {
  for (const [ua, card] of [['Chrome/132', 'chrome'], ['Chrome/132 Edg/132', 'edge'],
    ['Chrome/61 Edge/18', ''], ['Firefox/109', 'firefox'], ['Firefox/108', '']]) {
    const { id } = await visit('Windows NT 10.0; Win64; x64 ' + ua);
    for (const name of ['chrome', 'edge', 'firefox']) {
      assert.equal(id('card-' + name).querySelector('.badge').hidden, name !== card, ua);
    }
  }
});
