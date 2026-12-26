// Run with node --test tools/qa_reading_flows.js. No browser, network or audio.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

function run(name, context) {
  const filename = path.join(__dirname, '../app/js', name + '.js');
  vm.runInNewContext(fs.readFileSync(filename, 'utf8'), context, { filename });
}
const turn = () => new Promise(resolve => setImmediate(resolve));

function nativePlayer() {
  const plays = [], events = [];
  let releaseStop, token = 0;
  const bridge = {
    hasNativeAudio: () => true,
    nextAudioToken: () => ++token,
    onNativeAudioEvent: fn => events.push(fn),
    audioStop: () => new Promise(resolve => { releaseStop = resolve; }),
    audioPlay: async (urls, id) => { plays.push(id); },
    audioPause: async () => {},
    audioResume: async () => {}
  };
  const window = { TvBridge: bridge, IslamicData: {
    QURAN_RADIOS: [], getSurahByNumber: num => ({ num, name: 'Fixture ' + num })
  } };
  const el = { isConnected: true, pause() {}, load() {}, removeAttribute() {} };
  run('audio-engine', { window, document: { getElementById: () => el },
    setTimeout: () => 1, clearTimeout() {}, clearInterval() {} });
  const A = window.AudioEngine;
  return {
    plays, A, release: async () => { releaseStop(true); await turn(); },
    start: () => A.playSurah({ id: 'fixture', mp3quranBase: 'mock:', name: 'Reciter' }, 1),
    event: type => events.forEach(fn => fn({ type, token }))
  };
}

test('LG pause before the previous stream stops prevents a late start', async () => {
  const { A, start, plays, release } = nativePlayer();
  start();
  A.togglePlay('pause');
  await release();
  assert.deepEqual(plays, []);
  assert.equal(A.getState().loading, false);
  A.togglePlay('play');
  assert.deepEqual(plays, [1]);
});

test('LG quick pause and play still wait for the previous native stop', async () => {
  const { A, start, plays, release } = nativePlayer();
  start();
  A.togglePlay('pause');
  A.togglePlay('play');
  assert.equal(A.retryNow(), false);
  assert.deepEqual(plays, []);
  await release();
  assert.deepEqual(plays, [1]);
});

test('LG pause during recovery cancels the pending countdown and ignores old events', async () => {
  const { A, start, event, release } = nativePlayer();
  start();
  await release();
  event('error');
  assert.ok(A.getState().retryAt);
  A.togglePlay('pause');
  event('playing');
  assert.equal(A.getState().playing, false);
  assert.equal(A.getState().retryAt, 0);
  assert.equal(A.getState().retryCount, 0);
});

function books() {
  const timers = new Set(), requests = [];
  const manifest = { books: [{ id: 'sample', count: 1, file: 'sample.json' }] };
  const list = [{ id: 'one', bookId: 'sample', kind: 'scholar_quote',
    text: 'Fixture', source: 'Fixture', benefit: 'Fixture' }];
  const window = {};
  const ctx = {
    window,
    setTimeout(fn) { timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    XMLHttpRequest: class {
      open() {}
      send() { this.onerror(); }
    },
    fetch(url) {
      requests.push(url);
      if (url.endsWith('manifest.json')) return Promise.resolve({ ok: true, text: async () => JSON.stringify(manifest) });
      return new Promise(() => {});
    }
  };
  run('library-loader', ctx);
  return { ctx, timers, requests, list, loader: window.IslamicLibraryLoader };
}

test('hung fetch fallback releases all waiting readers, then a fresh request succeeds', async () => {
  const { loader, ctx, timers, requests, list } = books();
  const first = loader.loadBook('sample');
  const other = loader.loadBook('sample');
  await turn();
  assert.equal(requests.length, 2);
  for (const expire of Array.from(timers)) expire();
  await turn();
  assert.ok(await Promise.race([first.then(() => true), turn().then(() => false)]), 'book still pending after timeout');
  assert.equal((await other).length, 0);
  assert.equal(loader.isLoaded('sample'), false);
  ctx.fetch = async () => ({ ok: true, text: async () => JSON.stringify(list) });
  assert.equal((await loader.loadBook('sample'))[0].id, 'one');
  assert.equal(timers.size, 0);
});

test('manifest and alternate index timeouts still make inline books available', async () => {
  const timers = new Set();
  const window = { IslamicLibrary: {
    BOOKS: [{ id: 'sample', title: 'Fixture' }],
    ENTRIES: [{ id: 'one', bookId: 'sample', text: 'Fixture', source: 'Fixture', benefit: 'Fixture' }]
  } };
  const aborted = [];
  run('library-loader', {
    window, AbortController,
    setTimeout(fn) { timers.add(fn); return fn; },
    clearTimeout(fn) { timers.delete(fn); },
    fetch(url, opts) {
      opts.signal.addEventListener('abort', () => aborted.push(url));
      return new Promise(() => {});
    }
  });
  const loader = window.IslamicLibraryLoader;
  const pending = loader.loadBook('sample');
  for (let i = 0; i < 2; i++) {
    await turn();
    assert.equal(timers.size, 1);
    [...timers][0]();
  }
  assert.equal((await pending)[0].id, 'one');
  assert.equal(loader.getStats().source, 'inline');
  assert.equal(aborted.length, 2);
});
