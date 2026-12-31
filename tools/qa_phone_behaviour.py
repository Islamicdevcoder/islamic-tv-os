#!/usr/bin/env python3
"""Behaviour checks for the v6.4 phone shell and the TV Studio phone intents (release gate).

  python tools/qa_phone_behaviour.py

qa_phone_shell.py checks layout; this script checks what the controls *do*:

  safe-mode   Safe Mode on: the phone Settings route (menu, #settings deep link, PhoneShell.route), the Home
              bells and the city picker all ask for the parent PIN first; cancelling changes nothing; inside
              Settings (after the PIN) theme and adhan changes work without asking again; leaving Settings
              locks it again.
  hidden      Family "hidden sections" are honoured: tabs, Home tiles and rows, Live segments, the ⋮ menu,
              Settings rows and deep links (Qibla); a UI-mode change made elsewhere redraws the tab bar.
  simple      Simple Mode: a Home tile opens its section even when the parent left it out of the bottom bar.
  family-code The family code carries the calculation method, madhab, minute corrections, Hijri correction and one-hour
              clock correction, so a second device shows the same times; a code from an older version leaves this
              device's own values; a GPS location is never in a code.
  bells       Bell semantics: with the master switch off the first bell turns on that prayer only; an
              "on screen only" prayer and a silenced ("until morning") prayer read as not sounding, with the
              right label and an accurate toast; tapping a silenced bell turns that adhan off.
  navigation  Platform Back and browser Back, room shortcuts, reader position, nested sheets and Settings.
  search      Arabic and Persian digits, Arabic spelling, empty results and refresh while typing.
  remote      TV picker and native handoff go to the chosen destination once, with no local settings changes.
  permissions Changes to the first/last bell and Android permission state update the open sheet.
  touch       Real drags, taps, Escape and Enter, including the short landscape menu at 200% text.
  tv          On a TV platform (webOS user agent, 1920x1080) the shell installs nothing: no #pn, no
              html.pn-on and no 400 ms poll.
  studio      server/customize.html phone intents against a mock TV: nothing is confirmed or sent while the
              TV's settings are not loaded (no PIN yet, TV unreachable); invalid intents do nothing; with the
              TV loaded, "adhan=off" sends the TV's own adhan object with only `enabled` changed, and
              "theme=<id>" sends only the theme.
"""
import argparse
import functools
import http.server
import json
from pathlib import Path
import sys
import threading
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import qa_full_matrix as qm  # noqa: E402
from qa_layout_parity import FREEZE, chrome_path  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PHONE_URL = '/index.html?demo=1&theme=royal-navy&lang=en&qa=phone'

# Shared helpers injected into every phone check. Each check returns a list of failure strings.
HELPERS = r"""
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const app = window.__ISLAMIC_APP__, A = app.phone, P = window.PhoneShell;
  const fails = window.__qaFails = [];
  const expect =(ok, msg) => { if (!ok) fails.push(msg); };
  const shown = s => { const e = typeof s === 'string' ? $(s) : s; return !!(e && e.getClientRects().length); };
  const pinOpen = () => !!$('#pin-modal.is-open');
  const settingsOpen = () => !!$('#pn-settings') && !$('#pn-settings').hidden && document.documentElement.dataset.pnView === 'shell';
  const esc = () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  async function until(fn, ms) { for (let t = 0; t < (ms || 3000); t += 50) { if (fn()) return true; await sleep(50); } return !!fn(); }
  async function typePin(code) { for (const d of code) { A.act('pinKey', d); await sleep(40); } await until(() => !pinOpen(), 4000); await sleep(150); }
  async function home() { esc(); await sleep(60); if (A.topModal()) { A.closeModals(); await sleep(120); } P.tab('home'); await sleep(200); }
  const toastText = () => (($('#toast') || {}).textContent || '').trim();
  // The bells live in the sheet a prayer tile opens; open it first when it is closed.
  const tile = key => $('#room-home .pn-tb[data-arg="' + key + '"]');
  const bell = key => {
    if (!$('#pn-sheet.open #pn-prayers')) tile(key).click();
    return $('#pn-prayers [data-pn="bell"][data-arg="' + key + '"]');
  };
  async function family(patch) {
    const raw = Object.assign({}, app.getFamilySnapshot(), { safe: 0, hiddenTabs: [] }, patch);
    const ok = await app.applyFamilySync(raw);
    await sleep(350);
    return ok;
  }
"""

CHECKS = {
    'navigation': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  const back = () => window.__ISLAMIC_BACK__(true);
  const at = id => document.documentElement.dataset.pnScreen === id && A.activeRoom() === 'home';
  // Direct entry from outside the Quran tab. No shell listing exists yet.
  A.openPage(15);
  expect(await until(() => A.activeRoom() === 'mushaf' && A.state().lastPage === 15), 'reader shortcut did not open page 15');
  expect(back(), 'platform Back did not leave the reader');
  await sleep(300);
  expect(at('quran') && shown('#pn-quran [data-pn="openPage"][data-arg="15"]'), 'Back from a direct reader shortcut left a blank or stale Quran tab');
  const row = $('#pn-surahs [data-arg="41"]');
  row.scrollIntoView({ block: 'center' });
  const y = scrollY;
  row.click();
  expect(await until(() => A.activeRoom() === 'mushaf' && A.state().lastPage > 100), 'surah row did not open the reader');
  back(); await sleep(450);
  expect(at('quran') && y > 1000 && Math.abs(scrollY - y) < 3, 'reader lost the list position: ' + y + ' -> ' + scrollY);
  expect(+$('#pn-quran [data-pn="openPage"]').dataset.arg === A.state().lastPage, 'Continue reading points to the previous page');
  $('#pn-quran [data-pn="menu"]').click();
  $('#pn-menu [data-pn="settings"]').click(); await until(settingsOpen);
  $('#pn-settings [data-pn="langSheet"]').click();
  expect(shown('#pn-sheet.open [data-pn="lang"]'), 'language choices did not open');
  expect(back() && settingsOpen() && !$('#pn-sheet.open'), 'one Back should dismiss only the language sheet');
  expect(document.activeElement === $('#pn-settings [data-pn="langSheet"]'), 'focus was not restored to Language');
  $('#pn-all-settings').click(); await until(() => A.topModal());
  expect(A.topModal() && back() && settingsOpen() && !A.topModal(), 'full Settings did not return to phone Settings');
  await sleep(500);
  expect(back() && at('quran') && Math.abs(scrollY - y) < 3, 'Settings Back lost the originating tab or its position');
  $('#pn-nav [data-arg="quran"]').click();
  expect(scrollY === 0, 'reselecting the current tab did not return to the top');
  expect(back() && at('home') && !back(), 'platform Back should return to Home and then pass through');
  await sleep(250);
  // Exercise the browser history path too. Start with a real armed layer, then unwind it one level at a time.
  P.tab('quran'); await until(() => history.state && history.state.itvLayer);
  window.scrollTo(0, 850);
  $('#pn-quran [data-pn="menu"]').click();
  history.back(); await sleep(350);
  expect(at('quran') && !$('#pn-menu.open') && history.state && history.state.itvLayer, 'browser Back skipped the menu or lost the tab history entry');
  expect(Math.abs(scrollY - 850) < 3, 'browser Back reset the list under the menu');
  P.route('settings'); await until(settingsOpen);
  if (history.state && history.state.itvLayer) history.back();
  await sleep(350);
  expect(at('quran') && Math.abs(scrollY - 850) < 3, 'browser Back from Settings reset the list');
  if (history.state && history.state.itvLayer) history.back();
  await sleep(350);
  expect(at('home') && !(history.state && history.state.itvLayer), 'browser Back did not end at Home');
  // A shortcut below the list should reveal its tool, not repeat the list from the top.
  for (const [tab, room, control] of [['live','channels','.pc-studio-tabs .pc-tab.is-on'], ['quran','audio','#pl-go']]) {
    P.tab(tab);
    const link = $('#pn-' + tab + ' [data-pn="room"][data-arg="' + room + '"]');
    link.scrollIntoView({ block:'center' });
    await sleep(300);
    const from = scrollY;
    link.click();
    expect(await until(() => {
      if (A.activeRoom() !== room || !shown(control)) return false;
      const r = $(control).getBoundingClientRect();
      return r.top >= 0 && r.bottom <= $('#pn-nav').getBoundingClientRect().top + 1;
    }), room + ' shortcut left the tool offscreen');
    expect(back(), 'Back did not leave ' + room);
    await sleep(400);
    expect(at(tab) && Math.abs(scrollY - from) < 3, 'Back from ' + room + ' lost the list position');
  }
  return fails;
}""",

    'search': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  P.tab('quran');
  const query = () => $('#pn-surah-q');
  const results = () => $$('#pn-surahs li:not([hidden]) button').map(b => b.dataset.arg).join();
  const find = text => {
    query().value = text;
    query().dispatchEvent(new Event('input', { bubbles: true }));
    return results();
  };
  expect(find('١١٤') === '114' && find('۱۱۳') === '113', 'local digits did not find the displayed surah number');
  expect(find('البَقَره') === '2', 'Arabic name with vowel marks did not match');
  expect(find('المايده') === '5' && find('المومنون') === '23', 'a name typed without its hamza did not match');
  expect(!find('xyzzy') && shown('#pn-surah-empty') && !shown('#pn-surahs'), 'no-results feedback missing');
  expect(find('114') === '114' && !shown('#pn-surah-empty'), 'empty result did not recover');
  query().focus(); query().setSelectionRange(1, 2);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(document.activeElement === query() && query().selectionStart === 1 && query().selectionEnd === 2 &&
         query().value === '114' && results() === '114', 'refresh lost the search, selection or matching rows');
  query().blur();
  P.route('settings'); await until(settingsOpen);
  $('#pn-settings [data-pn="langSheet"]').click();
  $('#pn-sheet [data-arg="ar"]').click(); await sleep(300);
  expect(document.documentElement.dir === 'rtl' && settingsOpen(), 'language change did not keep Settings open in RTL');
  $('#pn-settings [data-pn="back"]').click();
  expect(query().value === '114' && results() === '114', 'returning from Settings lost the filtered list');
  find('');
  expect($$('#pn-surahs li:not([hidden])').length === 114, 'clearing the query did not restore all surahs');
  return fails;
}""",

    'permissions': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  const status = { canPostNotifications: false, canScheduleExactAlarms: false };
  let requested = 0;
  window.IslamicAndroid = {
    getAdhanStatus: () => JSON.stringify(status),
    requestNotificationPermission: () => { requested++; },
    scheduleNativeAdhans: () => true
  };
  A.setAdhanEnabled(false);
  tile('fajr').click(); await until(() => shown('#pn-sheet.open #pn-prayers'));
  const warning = () => $('#pn-sheet.open .warn');
  expect(!warning(), 'permission warning while no prayers are enabled');
  bell('fajr').click(); await sleep(200);
  expect(requested === 1 && warning() && shown('#pn-sheet [data-arg="alarmNotify"]'),
         'first enabled bell did not show the missing notification permission');
  status.canPostNotifications = true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(warning() && shown('#pn-sheet [data-arg="alarmAccess"]') && !shown('#pn-sheet [data-arg="alarmNotify"]'),
         'permission return did not update the warning to exact alarms');
  status.canScheduleExactAlarms = true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(!warning(), 'permission warning remained after access was granted');
  status.canPostNotifications = false;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(!!warning(), 'revoked permission not reflected in the open sheet');
  bell('fajr').click();
  expect(!warning() && requested === 1, 'last bell off left the permission warning or asked for permission');
  return fails;
}""",

    'remote': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  const before = JSON.stringify([A.state().theme, A.state().adhan]);
  const calls = [];
  const entries = () => $$('.pn-h-tv,.pn-tvchip,#home-tv-pill,#phone-connect,[data-pn="tv"]').filter(shown);
  expect(entries().length === 1, 'Home should have one TV control');
  $('.pn-h-tv').click();
  expect(await until(() => shown('#tv-picker-modal.is-open #tvp-ip')), 'unpaired browser did not show the TV picker');
  window.__ISLAMIC_BACK__(true); await sleep(500);
  expect(!A.topModal(), 'Back left the TV picker open');
  // Only count invocations. No discovery, device or remote commands.
  window.IslamicAndroid = { hasPairedTv: () => false, openTvMode: () => calls.push('remote'),
    openTvIntent: intent => calls.push(intent) };
  $('.pn-h-tv').click();
  window.IslamicAndroid.hasPairedTv = () => true;
  document.dispatchEvent(new Event('visibilitychange'));
  expect(shown('.pn-h-tv.is-paired'), 'paired state did not update on return');
  for (const id of ['quran', 'adhkar', 'live']) {
    P.tab(id);
    expect(entries().length === 1 && shown('#pn-' + id + ' .pn-tvchip.is-paired'), id + ' has missing or duplicate TV controls');
    entries()[0].click();
  }
  $('#pn-live [data-pn="menu"]').click();
  expect(!$('#pn-menu [data-pn="tv"]'), 'More duplicates the TV control next to it');
  $('#pn-menu [data-pn="settings"]').click(); await until(settingsOpen);
  expect(entries().length === 1 && shown('#pn-settings [data-pn="tv"]'), 'Settings should have one remote link');
  $('#pn-settings [data-pn="tv"]').click();
  $('#pn-settings [data-pn="applyTv"]').click();
  for (const v of ['on','off']) $('#pn-settings [data-pn="tvAdhan"][data-arg="' + v + '"]').click();
  expect(calls.join() === ['tab=remote','tab=remote','tab=remote','tab=remote','tab=remote','tab=settings&theme=' + A.state().theme,
    'tab=settings&adhan=on','tab=settings&adhan=off'].join(), 'unexpected native handoffs: ' + calls);
  delete window.IslamicAndroid.openTvIntent;
  $('#pn-settings [data-pn="tv"]').click();
  expect(calls.length === 9 && calls[8] === 'remote', 'older Android must open TV mode once');
  expect(before === JSON.stringify([A.state().theme, A.state().adhan]), 'TV action changed the phone settings');
  return fails;
}""",

    'channels': r"""async () => {""" + HELPERS + r"""
  // Live's list changes while it is on screen (the content page, another tab, a paired TV): a tap opens the channel it names.
  await until(() => A.settingsReady(), 8000);
  const opened = [];
  window.open = () => ({ location: { replace: url => opened.push(String(url)) } }); // the app opens a blank tab, then sends it on
  const rows = () => $$('#pn-live [data-pn="channel"]');
  const row = name => rows().find(r => r.textContent.includes(name));
  const moved = { hiddenChannels: ['makkah'], channelGuideOrder: ['majd', 'madinah'].map(id => ({ builtinId: id })) };
  P.tab('live'); await until(() => rows().length === 3);
  // Al-Rahma, Al-Resalah and Al-Nada do not broadcast on YouTube, so a phone has nothing to open for them.
  expect(rows().map(r => r.dataset.arg).join() === 'makkah,madinah,majd', 'Live lists ' + rows().map(r => r.dataset.arg));
  // 1. The tap lands in the same moment as the change, on the row still on screen.
  const sunnah = row('Sunnah Channel');
  expect(!!sunnah && row('Holy Quran Channel') === rows()[0], 'Live does not start with the usual channels');
  app.applyLocalCustom(moved); sunnah.click();
  await until(() => opened.length);
  expect(opened.length === 1 && opened[0].includes('SaudiSunnahTv'), 'Sunnah Channel, tapped as the list changed, opened ' + opened);
  // 2. The list on screen follows the change by itself, and each row opens its own channel.
  expect(await until(() => rows()[0].dataset.arg === 'majd' && !row('Holy Quran Channel')), 'Live still shows the old list: ' + rows().map(r => r.querySelector('b').textContent));
  opened.length = 0; rows()[0].click(); await until(() => opened.length);
  expect(opened.length === 1 && opened[0].includes('AlmajdChannels'), 'Al-Majd opened ' + opened);
  // 3. A channel hidden in the moment it is tapped opens nothing in its place.
  opened.length = 0; const majd = rows()[0];
  app.applyLocalCustom({ hiddenChannels: ['majd'] }); majd.click(); await sleep(400);
  expect(!opened.length, 'a channel hidden as it was tapped opened ' + opened);
  expect(await until(() => !rows().some(r => r.dataset.arg === 'majd') && row('Holy Quran Channel')), 'Live still lists the hidden channel');
  return fails;
}""",

    'radios': r"""async () => {""" + HELPERS + r"""
  // The radios, under the channels in Live. The engine only notes the station, so nothing is played.
  await until(() => A.settingsReady(), 8000);
  const played = [];
  window.AudioEngine.playRadio = r => { played.push(r.id); };
  const rows = () => $$('#pn-live [data-pn="radio"]');
  const row = name => rows().find(r => r.textContent.includes(name));
  P.tab('quran'); await until(() => $('#pn-quran [data-pn="listenSurah"]'));
  expect(!$('#pn-quran [data-pn="radio"]') && !$('#pn-quran [data-arg="radio"]'), 'Quran still holds the radios');
  // 0. Listen works on a new phone, before the full player was ever opened.
  const recited = [];
  window.AudioEngine.playSurah = (reciter, surah) => { recited.push((reciter && reciter.id ? 'reciter' : 'nobody') + ':' + surah); };
  $('#pn-quran [data-pn="listenSurah"]').click(); await until(() => recited.length);
  expect(recited.join() === 'reciter:1', 'Listen on a new phone played ' + (recited.join() || 'nothing'));
  P.tab('live'); await until(() => rows().length > 5);
  // 1. The tap lands in the same moment as the change, on the row still on screen.
  const madinah = row('Madinah');
  expect(!!madinah && !!row('Cairo'), 'the radios do not start with the usual stations');
  app.applyLocalCustom({ hiddenRadios: ['cairo'], customRadios: [{ id: 'qa-radio', name: 'QA station', urls: ['https://qa.invalid/a.mp3'] }] });
  madinah.click(); await until(() => played.length);
  expect(played.join() === 'madinah', 'Madinah, tapped as the list changed, played ' + played);
  // 2. The list on screen follows the change by itself, and an added station plays itself.
  expect(await until(() => !row('Cairo') && row('QA station')), 'the radios still show the old list');
  played.length = 0; row('QA station').click(); await until(() => played.length);
  expect(played.join() === 'qa-radio', 'the added station played ' + played);
  // 3. A station hidden in the moment it is tapped plays nothing in its place.
  played.length = 0; const makkah = row('Makkah');
  app.applyLocalCustom({ hiddenRadios: ['makkah'] }); makkah.click(); await sleep(400);
  expect(!played.length, 'a station hidden as it was tapped played ' + played);
  expect(await until(() => !row('Makkah') && row('Cairo')), 'the radios still list the hidden station');
  return fails;
}""",

    'safe-mode': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  // Parent turns Safe Mode on (sets PIN 1357).
  const p = family({ safe: 1 });
  await until(pinOpen, 3000);
  for (let i = 0; i < 3 && pinOpen(); i++) await typePin('1357');
  await p; await sleep(300);
  expect(A.state().safeMode, 'Safe Mode did not turn on');
  await home();
  // 1. Menu -> Settings asks for the PIN; cancelling keeps Settings closed.
  $('#room-home [data-pn="menu"]').click(); await sleep(200);
  $('#pn-menu [data-pn="settings"]').click(); await until(pinOpen, 3000);
  expect(pinOpen(), 'menu Settings opened without the parent PIN');
  expect(!settingsOpen(), 'phone Settings shown behind the PIN prompt');
  A.act('pinKey', 'cancel'); await sleep(250);
  expect(!settingsOpen(), 'phone Settings opened after cancelling the PIN');
  // 2. Deep links: #settings action and PhoneShell.route both ask.
  A.act('settings'); await until(pinOpen, 3000);
  expect(pinOpen(), '#settings action opened without the parent PIN');
  A.act('pinKey', 'cancel'); await sleep(250);
  P.route('settings'); await until(pinOpen, 3000);
  expect(pinOpen(), 'PhoneShell.route(settings) opened without the parent PIN');
  A.act('pinKey', 'cancel'); await sleep(250);
  expect(!settingsOpen(), 'Settings open after cancelled deep links');
  // 3. A Home bell asks; cancelling leaves the adhan unchanged.
  await home();
  const before = JSON.stringify(A.state().adhan);
  tile('isha').click(); await until(pinOpen, 3000);
  expect(!$('#pn-sheet.open'), 'bells sheet opened behind the PIN prompt');
  expect(pinOpen(), 'Home bell changed the adhan without the parent PIN');
  A.act('pinKey', 'cancel'); await sleep(250);
  expect(JSON.stringify(A.state().adhan) === before, 'adhan changed although the PIN was cancelled');
  // 4. The location picker on Home asks too.
  $('#room-home [data-action="setCity"]').click(); await until(pinOpen, 3000);
  expect(pinOpen(), 'Home city picker opened without the parent PIN');
  A.act('pinKey', 'cancel'); await sleep(250);
  if (A.topModal()) { A.closeModals(); await sleep(150); }
  // 4b. With the right PIN the sheet opens and its bells need no second PIN; closing it locks it again.
  tile('isha').click(); await until(pinOpen, 3000);
  await typePin('1357'); await until(() => !!$('#pn-sheet.open #pn-prayers'), 3000);
  expect(!!$('#pn-sheet.open #pn-prayers'), 'the right PIN did not open the bells sheet');
  $('#pn-prayers [data-pn="bell"][data-arg="isha"]').click(); await sleep(300);
  expect(!pinOpen(), 'a bell inside the unlocked sheet asked for the PIN again');
  esc(); await sleep(250);
  tile('isha').click(); await until(pinOpen, 3000);
  expect(pinOpen(), 'the bells sheet re-opened without the PIN');
  A.act('pinKey', 'cancel'); await sleep(250);
  // 5. A wrong PIN keeps Settings closed; the right one opens it.
  P.route('settings'); await until(pinOpen, 3000);
  for (const d of '0000') { A.act('pinKey', d); await sleep(40); }
  await sleep(900);
  expect(!settingsOpen(), 'a wrong PIN opened Settings');
  if (pinOpen()) A.act('pinKey', 'cancel');
  await sleep(250);
  P.route('settings'); await until(pinOpen, 3000);
  await typePin('1357');
  await until(settingsOpen, 3000);
  expect(settingsOpen(), 'the right PIN did not open Settings');
  // 6. Inside Settings changes need no second PIN.
  const theme0 = A.state().theme;
  const target = theme0 === 'andalus-sand' ? 'royal-navy' : 'andalus-sand';
  $('#pn-settings [data-pn="theme"][data-arg="' + target + '"]').click(); await sleep(350);
  expect(!pinOpen(), 'theme change inside unlocked Settings asked for the PIN again');
  expect(A.state().theme === target, 'theme did not change inside unlocked Settings');
  const en0 = A.state().adhan.enabled;
  $('#pn-settings [data-pn="adhanAll"]').click(); await sleep(300);
  expect(A.state().adhan.enabled === !en0, 'master adhan switch did not work inside unlocked Settings');
  // 7. Leaving Settings locks it again.
  $('#pn-settings [data-pn="back"]').click(); await sleep(300);
  P.route('settings'); await until(pinOpen, 3000);
  expect(pinOpen(), 'Settings re-opened without the PIN after leaving it');
  A.act('pinKey', 'cancel'); await sleep(200);
  return fails;
}""",

    'hidden': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  if (A.state().uiMode !== 'advanced') { A.act('setUiMode', 'advanced'); await sleep(200); }
  const nav = () => $$('#pn-nav [data-pn="tab"]').map(b => b.dataset.arg);
  await home();
  expect(nav().join() === 'home,quran,adhkar,scholars,live', 'baseline tabs: ' + nav().join());
  // adhkar + qibla + channels + library hidden.
  expect(await family({ hiddenTabs: ['adhkar', 'qibla', 'channels', 'library'] }), 'applyFamilySync refused the test config');
  await home();
  expect(nav().join() === 'home,quran,scholars,live', 'tabs with adhkar and channels hidden: ' + nav().join());
  expect(!shown('#qibla-btn'), 'Home Qibla button shown while qibla is hidden');
  expect(!shown('#ql-tv'), 'Home TV tile shown while channels is hidden');
  P.tab('live'); await sleep(250);
  expect($$('#pn-live [data-pn="radio"]').length > 5 && !$('#pn-live [data-pn="channel"]'), 'Live with the channels hidden should hold the radios only');
  await family({ hiddenTabs: ['channels', 'audio'] }); await home();
  expect(nav().indexOf('live') < 0 && !shown('#ql-live'), 'Live shown with its channels and radios hidden');
  P.tab('live'); await sleep(250);
  expect(!$('#pn-live') || $('#pn-live').hidden, 'hidden Live tab opened through PhoneShell.tab');
  await family({ hiddenTabs: ['adhkar', 'qibla', 'channels', 'library'] });
  await home();
  $('#room-home [data-pn="menu"]').click(); await sleep(200);
  const menu = $$('#pn-menu [data-pn]').map(b => b.dataset.pn + (b.dataset.arg ? ':' + b.dataset.arg : ''));
  expect(menu.indexOf('qibla') < 0, 'menu lists Qibla while hidden');
  expect(menu.indexOf('act:openBooks') < 0, 'menu lists Book sources while library is hidden');
  esc(); await sleep(150);
  P.route('settings'); await until(settingsOpen, 3000);
  expect(!$('#pn-settings [data-pn="qibla"]'), 'Settings lists Qibla while hidden');
  expect(!$('#pn-settings [data-arg="openBooks"]'), 'Settings lists Book sources while library is hidden');
  $('#pn-settings [data-pn="back"]').click(); await sleep(250);
  // Deep links: Qibla stays closed, the legacy Qibla screen too; a hidden tab falls back to Home.
  P.route('qibla'); await sleep(250);
  expect(!$('#pn-sheet.open'), 'PhoneShell.route(qibla) opened while qibla is hidden');
  A.act('openQibla'); await sleep(300);
  expect(!$('#pn-sheet.open') && !A.topModal() && !shown('#qibla-screen.is-open'), 'openQibla action opened while qibla is hidden');
  P.tab('adhkar'); await sleep(250);
  expect(!$('#pn-adhkar') || $('#pn-adhkar').hidden, 'hidden Adhkar tab opened through PhoneShell.tab');
  // Recitations and radio hidden: Quran keeps the surahs, and Live its channels.
  await family({ hiddenTabs: ['audio'] }); await home();
  expect(nav().join() === 'home,quran,adhkar,scholars,live', 'tabs with radio hidden: ' + nav().join());
  P.tab('quran'); await sleep(250);
  expect(!$('#pn-quran [data-pn="room"]') && $$('#pn-quran [data-pn="openSurah"]').length === 114, 'Quran with radio hidden should list surahs only');
  P.tab('live'); await sleep(250);
  expect($$('#pn-live [data-pn="channel"]').length > 0 && !$('#pn-live [data-pn="radio"]'), 'Live should list channels only');
  // Mushaf hidden: Quran holds the surah player only; both hidden: no Quran tab.
  await family({ hiddenTabs: ['mushaf'] }); await home();
  P.tab('quran'); await sleep(250);
  expect(!!$('#pn-quran [data-pn="room"][data-arg="audio"]') && !$('#pn-quran [data-pn="openSurah"]') && !$('#pn-quran [data-pn="openPage"]'), 'Quran with the Mushaf hidden should hold the surah player only');
  await family({ hiddenTabs: ['mushaf', 'audio'] }); await home();
  expect(nav().indexOf('quran') < 0, 'Quran tab shown with the Mushaf and radio hidden');
  // mushaf and youtube.
  await family({ hiddenTabs: ['mushaf', 'youtube'] }); await home();
  expect(nav().indexOf('scholars') < 0, 'Scholars tab shown while hidden: ' + nav().join());
  expect(!shown('#ql-quran'), 'Home Mushaf tile shown while the Mushaf is hidden');
  // A UI-mode change made elsewhere redraws the tab bar (no manual refresh).
  await family({ hiddenTabs: [] }); await home();
  const adv = nav().length;
  A.act('setUiMode', 'simple'); await sleep(300);
  expect(nav().length !== adv, 'tab bar not redrawn after a UI-mode change from outside');
  A.act('setUiMode', 'advanced'); await sleep(300);
  return fails;
}""",

    'simple': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  localStorage.setItem('itv.phone.tabs', '["adhkar"]');
  A.act('setUiMode', 'simple'); await sleep(300);
  await home();
  const bar = $$('#pn-nav [data-pn="tab"]').map(b => b.dataset.arg).join();
  expect(bar === 'home,adhkar', 'bar: ' + bar);
  // The bar is short, but every tile Home shows opens its section and Back returns.
  const tiles = $$('#quick-launch [data-action="section"]').filter(shown).map(b => b.dataset.arg);
  expect(tiles.join() === 'adhkar,scholars,live', 'Home tiles: ' + tiles.join());
  for (const id of tiles) {
    $('#quick-launch [data-action="section"][data-arg="' + id + '"]').click(); await sleep(350);
    const at = document.documentElement.dataset.pnView === 'room' ? window.Sections.of(A.activeRoom()) : document.documentElement.dataset.pnScreen;
    expect(at === id, 'the ' + id + ' tile leads to ' + at);
    await home();
    expect(document.documentElement.dataset.pnScreen === 'home', 'no way back from ' + id);
  }
  const saved = '["quran","adhkar"]';
  localStorage.setItem('itv.phone.tabs', saved);
  expect(await family({ hiddenTabs: ['adhkar'] }), 'could not hide a saved Simple Mode tab');
  P.route('settings'); await until(settingsOpen);
  const choice = id => $('#pn-settings [data-pn="simpleTab"][data-arg="' + id + '"]');
  expect(!choice('adhkar'), 'Settings offered a family-hidden tab');
  choice('quran').click(); await sleep(200);
  expect(choice('quran').getAttribute('aria-checked') === 'true' && shown('#pn-nav [data-arg="quran"]'),
    'a hidden tab counted towards the visible minimum');
  expect(localStorage.getItem('itv.phone.tabs') === saved, 'family restrictions overwrote the saved tab selection');
  await home();
  await family({ hiddenTabs: [] }); await home();
  expect(shown('#pn-nav [data-arg="adhkar"]'), 'a saved tab did not return after lifting family restrictions');
  return fails;
}""",

    'family-code': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  const F = window.FamilySync, KEYS = ['method', 'madhab', 'adjust', 'hijriAdjust', 'tzAdjustHr'];
  const own = () => { const s = app.getFamilySnapshot(); return JSON.stringify(KEYS.map(k => s[k])); };
  const times = () => JSON.stringify(app.v53.schedule(Date.now()).T0.slice(0, 6).map(t => app.v53.fmtTime(t))); // as shown
  const pack = o => 'ITV1:' + btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const apply = async code => { const r = await F.applyCode(code, { silent: true }); await sleep(250); return r.ok; };
  const plain = times();
  // First device: a method, madhab and corrections that are not its city's own.
  expect(await family({ method: 'KARACHI', madhab: 'hanafi', adjust: [2, 0, -3, 0, 5, 1], hijriAdjust: -1, tzAdjustHr: 1 }), 'the settings were refused');
  const code = F.encode(app.getFamilySnapshot()), first = times(), values = own();
  expect(first !== plain, 'the corrections did not change the times');
  expect(values === '["KARACHI","hanafi",[2,0,-3,0,5,1],-1,1]', 'snapshot: ' + values);
  // Second device: other values, then the code.
  await family({ method: 'EGYPTIAN', madhab: 'shafi', adjust: [0, 0, 0, 0, 0, 0], hijriAdjust: 1, tzAdjustHr: 0 });
  expect(times() !== first, 'the second device already had the same times');
  expect(await apply(code), 'the new code was refused');
  expect(own() === values && times() === first, 'the second device shows other times: ' + own());
  // A code without the fields (v6.5 and older, and the TV Remote page) keeps this device's values.
  const old = { v: 1, mode: 'advanced', safe: 0, lang: 'en', theme: 'royal-navy', cityId: 'cairo', adhanEnabled: 0 };
  expect(await apply(pack(old)), 'an old code was refused');
  expect(own() === values, 'an old code changed the calculation: ' + own());
  // Values this version does not know are left out, not stored.
  expect(await apply(pack(Object.assign({}, old, { method: 'NEXT_YEAR', madhab: 'x', adjust: [1], hijriAdjust: '2', tzAdjustHr: '1' }))), 'a code with unknown values was refused');
  expect(own() === values, 'unknown values were stored: ' + own());
  // Only whole numbers in range count, and all six offsets or none: nothing is rounded, clamped or read from text.
  for (const bad of [{ tzAdjustHr: -0.1 }, { tzAdjustHr: 2 }, { tzAdjustHr: true }, { hijriAdjust: 1.5 }, { hijriAdjust: 9 }, { adjust: [1, true, '3', [4], null, 5] },
    { adjust: [0, 0, 0, 0, 0, 31] }, { adjust: [0, 0, 0, 0, 0.5, 0] }, { adjust: [1, 2, 3, 4, 5, 6, 7] }, { adjust: { length: 6 } }, { method: ['EGYPTIAN'] }]) {
    expect(await apply(pack(Object.assign({}, old, bad))) && own() === values, 'a damaged value was stored: ' + JSON.stringify(bad) + ' -> ' + own());
  }
  // A code without a field every version writes is refused whole: no guessed city, language, adhan or restrictions.
  const all = () => JSON.stringify(app.getFamilySnapshot()), before = all();
  const refused = [{ v: 1, tzAdjustHr: -0.1 }, { v: 1 }, Object.assign({}, old, { cityId: 7 }), Object.assign({}, old, { cityId: 'atlantis' }), Object.assign({}, old, { lang: 'xx' }),
    Object.assign({}, old, { safe: 'no' }), Object.assign({}, old, { hiddenTabs: 'audio' }), Object.assign({}, old, { hiddenBooks: null })];
  ['mode', 'safe', 'lang', 'theme', 'cityId', 'adhanEnabled'].forEach(k => refused.push(Object.assign({}, old, { [k]: undefined })));
  for (const o of refused) expect(!await apply(pack(o)) && all() === before, 'a damaged code was accepted: ' + JSON.stringify(o));
  // Lists the code does not carry stay as they are here; an empty list, which this version writes, shows everything again.
  const iqama = fajr => ({ fajr, dhuhr: 15, asr: 15, maghrib: 10, isha: 15 });
  expect(await family({ hiddenTabs: ['audio', 'channels'], hiddenBooks: ['riyad'], iqama: iqama(30) }), 'restrictions were refused');
  const limits = () => { const s = app.getFamilySnapshot(); return JSON.stringify([s.hiddenTabs, s.hiddenBooks]); }, shut = limits();
  expect(/audio/.test(shut) && /riyad/.test(shut), 'restrictions not set: ' + shut);
  expect(await apply(pack(old)) && limits() === shut, 'a code without the lists lifted the restrictions: ' + limits());
  expect(app.getFamilySnapshot().iqama.fajr === 20, 'v6.5 leaves the default iqama out of its codes, so absent must mean the default');
  await family({ hiddenTabs: ['audio'], iqama: iqama(30) });
  expect(await apply(pack(Object.assign({}, old, { iqama: { fajr: '25', dhuhr: 1 } }))) && app.getFamilySnapshot().iqama.fajr === 30, 'a damaged iqama was stored');
  // Before the user agrees, the window names what will change.
  F.openModal({ tab: 'import' });
  const box = $('#fs-import-in');
  box.value = pack(Object.assign({}, old, { cityId: 'makkah', tzAdjustHr: 0, hiddenTabs: [] }));
  box.dispatchEvent(new Event('input'));
  const told = $('#fs-import-preview').textContent;
  expect(/will change/i.test(told) && /City/.test(told) && /Local Clock/.test(told) && /sections/i.test(told) && !/Asr|minute/i.test(told), 'preview: ' + told);
  F.closeModal();
  expect(await family({ hiddenTabs: [], hiddenBooks: [] }) && await apply(F.encode(app.getFamilySnapshot())) && limits() === '[[],[]]', 'an empty list does not show everything');
  // Defaults are carried too, so a code can take a correction away.
  expect(await family({ method: '', madhab: '', adjust: [0, 0, 0, 0, 0, 0], hijriAdjust: 0, tzAdjustHr: 0 }) && times() === plain, 'resetting to the city defaults failed');
  const reset = F.decode(F.encode(app.getFamilySnapshot()));
  expect(reset.method === '' && reset.madhab === '' && reset.adjust.join() === '0,0,0,0,0,0' && reset.hijriAdjust === 0 && reset.tzAdjustHr === 0, 'defaults missing from the code');
  // The clock correction alone moves the times by an hour, and travels by itself.
  expect(await family({ tzAdjustHr: 1 }) && times() !== plain, 'the clock correction did not change the shown times');
  const hour = times(), hourCode = F.encode(app.getFamilySnapshot());
  await family({ tzAdjustHr: 0 });
  expect(await apply(hourCode) && times() === hour, 'the clock correction did not reach the second device');
  // A location never leaves the device, even when one is handed to the encoder.
  const located = atob(F.encode(Object.assign(app.getFamilySnapshot(), { customLoc: { lat: 30.1234, lng: 31.4321, name: 'Home' } })).slice(5).replace(/-/g, '+').replace(/_/g, '/'));
  expect(!/customLoc|30\.1234|31\.4321/.test(located) && !('customLoc' in app.getFamilySnapshot()), 'a GPS location is in the code');
  return fails;
}""",

    'bells': r"""async () => {""" + HELPERS + r"""
  await until(() => A.settingsReady(), 8000);
  await home();
  const keys = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
  const checked = () => keys.filter(k => bell(k) && bell(k).getAttribute('aria-checked') === 'true');
  // Master off, every prayer stored "on": the first bell turns on that prayer only.
  A.setAdhanEnabled(false); await sleep(200); P.tab('home'); await sleep(200);
  expect(checked().length === 0, 'bells read on while the master switch is off: ' + checked().join());
  bell('maghrib').click(); await sleep(350);
  expect(checked().join() === 'maghrib', 'first bell should turn on Maghrib only, got: ' + checked().join());
  const ad = A.state().adhan;
  expect(ad.enabled && ad.prayers.maghrib && keys.filter(k => k !== 'maghrib').every(k => !ad.prayers[k]), 'stored adhan after first bell: ' + JSON.stringify(ad.prayers));
  expect(/Maghrib/.test(toastText()), 'toast does not name Maghrib: ' + toastText());
  // A second bell adds just that prayer.
  bell('isha').click(); await sleep(350);
  expect(checked().join() === 'maghrib,isha', 'second bell: ' + checked().join());
  // "On screen only" for Dhuhr: not sounding, labelled, and a tap makes it sound (and says so).
  for (let i = 0; i < 3 && A.adhanInfo('dhuhr', Date.now()).set !== 'visual'; i++) { A.act('prayerPolicy', 'dhuhr'); await sleep(120); }
  P.tab('home'); await sleep(250);
  const d = bell('dhuhr');
  expect(d && d.getAttribute('aria-checked') === 'false' && d.classList.contains('is-screen'), 'on-screen-only Dhuhr bell state: ' + (d && d.className + ' ' + d.getAttribute('aria-checked')));
  expect(d && /On screen only/.test(d.getAttribute('aria-label') || ''), 'on-screen-only Dhuhr bell has no label');
  d.click(); await sleep(350);
  expect(bell('dhuhr').getAttribute('aria-checked') === 'true', 'tapping an on-screen-only bell did not make it sound');
  expect(/will sound/.test(toastText()), 'toast after on-screen-only -> sound: ' + toastText());
  // "Silence until morning": set bells read silent, never "on"; a tap turns that adhan off.
  A.act('silenceMorning'); await sleep(250); P.tab('home'); await sleep(250);
  expect(checked().length === 0, 'bells read on while silenced until morning: ' + checked().join());
  const m = bell('maghrib');
  expect(m && m.classList.contains('is-held'), 'silenced Maghrib bell is not marked held: ' + (m && m.className));
  bell('asr').click(); await sleep(350);
  expect(/silent now/i.test(toastText()), 'turning on Asr while silenced should say it is silent now: ' + toastText());
  bell('maghrib').click(); await sleep(350);
  expect(A.adhanInfo('maghrib', Date.now()).set === 'off', 'tapping a silenced bell should turn that adhan off');
  expect(/off/i.test(toastText()), 'toast after turning a silenced bell off: ' + toastText());
  A.act('silenceMorning'); await sleep(200);
  // The tile shows the same state as the bell in the sheet, and the sheet closes with Escape.
  for (const k of keys) {
    const st = /is-(on|off|held|screen)/.exec(bell(k).className)[0];
    expect(tile(k).classList.contains(st), 'tile and sheet disagree for ' + k + ': ' + tile(k).className + ' / ' + st);
  }
  esc(); await sleep(250);
  expect(!$('#pn-sheet.open'), 'Escape did not close the bells sheet');
  return fails;
}""",
}

TV_INTERVALS = r"""(() => {
  window.__iv = [];
  const si = window.setInterval;
  window.setInterval = function (fn, ms) { window.__iv.push(ms | 0); return si.apply(this, arguments); };
})();"""


class StudioHandler(http.server.SimpleHTTPRequestHandler):
    """server/customize.html plus a tiny mock of the TV API. `mode` is set per scenario."""
    mode = 'loaded'
    posts = []
    TV_ADHAN = {'enabled': True, 'muezzin': 'madinah', 'volume': 30, 'fajrVolume': 20, 'fajrSpecial': False,
                'perPrayer': {'fajr': 'visual'}, 'prayers': {'fajr': True, 'dhuhr': True, 'asr': False, 'maghrib': True, 'isha': True},
                'quietHours': {'start': '23:00', 'end': '05:00'}}

    def log_message(self, *a):
        pass

    def _json(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = self.path.split('?')[0].split('#')[0]
        if path == '/customize':
            self.path = '/customize.html'
        if path == '/api/health':
            return self._json(200, {'ok': True, 'deviceId': 'qa-tv-1', 'roomName': 'QA TV'})
        if path == '/api/remote/state':
            if self.mode == 'unreachable':
                return self._json(503, {'ok': False})
            if self.headers.get('X-Studio-Pin') != '2468':
                return self._json(401, {'ok': False, 'error': 'pin'})
            return self._json(200, {'ok': True, 'tv': {'deviceId': 'qa-tv-1'},
                                    'settings': {'theme': 'royal-navy', 'lang': 'en', 'adhan': self.TV_ADHAN}, 'power': {}})
        if path.startswith('/api/'):
            return self._json(200, {'ok': True})
        return super().do_GET()

    def do_POST(self):
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n).decode('utf-8', 'replace') if n else ''
        path = self.path.split('?')[0]
        if path == '/api/remote/settings':
            StudioHandler.posts.append(json.loads(raw or '{}'))
            return self._json(200, {'ok': True, 'rev': len(StudioHandler.posts) + 1})
        return self._json(200, {'ok': True})


def studio_checks(out):
    fails = []
    out.mkdir(parents=True, exist_ok=True)
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(StudioHandler, directory=str(ROOT / 'server')))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    origin = f'http://127.0.0.1:{srv.server_port}'
    probe = r"""(() => { const ok = document.getElementById('cf-ok'); return { confirm: !!(ok && ok.getClientRects().length),
      title: (document.getElementById('sh-confirm-t') || {}).textContent || '', body: ((document.getElementById('cf-body') || {}).textContent || '').slice(0, 200),
      pinSheet: !!document.querySelector('#sh-pin.open, .sheet.open#sh-pin') || !document.getElementById('pin-notice').hidden }; })()"""
    try:
        with qm.browser(chrome_path(), out, offline=True) as c:
            c.call('Emulation.setDeviceMetricsOverride', width=390, height=844, mobile=True, deviceScaleFactor=1)

            def load(frag, pin, mode, wait):
                StudioHandler.mode = mode
                StudioHandler.posts = []
                c.reset()
                c.call('Page.navigate', url='about:blank')
                c.call('Storage.clearDataForOrigin', origin=origin, storageTypes='all')
                if pin:
                    # Seed the browser-paired PIN for "this TV" before the Studio boots (once per load).
                    seed = c.call('Page.addScriptToEvaluateOnNewDocument',
                                  source="(() => { try { localStorage.setItem('islamic-tv-studio-pin', '%s'); } catch (e) {} })();" % pin)
                c.call('Page.navigate', url=f'{origin}/customize#{frag}')
                if pin:
                    c.call('Page.removeScriptToEvaluateOnNewDocument', identifier=seed['identifier'])
                time.sleep(wait)
                return c.js(probe)

            # 1. No PIN yet (pairing): the PIN sheet stays, no confirm, nothing sent.
            r = load('tab=settings&adhan=off', '', 'loaded', 6)
            if r['confirm']:
                fails.append('studio: adhan intent asked to confirm before the TV was paired (no PIN)')
            if StudioHandler.posts:
                fails.append('studio: settings were posted before the TV was paired: %s' % StudioHandler.posts)
            # 2. TV unreachable: after the wait the intent is dropped with a message, nothing sent.
            r = load('tab=settings&adhan=off', '2468', 'unreachable', 18)
            if r['confirm']:
                fails.append('studio: adhan intent asked to confirm while the TV is unreachable')
            if StudioHandler.posts:
                fails.append('studio: settings were posted while the TV is unreachable: %s' % StudioHandler.posts)
            toast = c.js("(() => [...document.querySelectorAll('.toast, #toast, [class*=toast]')].map(e => e.textContent.trim()).join(' | '))()") or ''
            if 'not connected' not in toast and 'لم يتصل' not in toast:
                fails.append('studio: no "TV not connected" message after dropping the intent (toast: %s)' % toast[:160])
            # 3. Invalid intent: nothing asked, nothing sent.
            r = load('tab=settings&theme=evil&adhan=maybe&x=1', '2468', 'loaded', 6)
            if r['confirm'] or StudioHandler.posts:
                fails.append('studio: an invalid intent opened a confirm or posted (%s)' % StudioHandler.posts)
            # 4. Loaded TV: adhan=off sends the TV's own adhan object with only `enabled` changed.
            r = load('tab=settings&adhan=off', '2468', 'loaded', 6)
            if not r['confirm']:
                fails.append('studio: adhan intent did not ask to confirm with the TV loaded (%s)' % r)
            else:
                c.js("(() => { document.getElementById('cf-ok').click(); return 1 })()")
                time.sleep(2.5)
                sent = [p.get('patch', {}).get('adhan') for p in StudioHandler.posts if 'adhan' in p.get('patch', {})]
                want = dict(StudioHandler.TV_ADHAN, enabled=False)
                if not sent:
                    fails.append('studio: confirming the TV adhan sent nothing')
                elif sent[0] != want:
                    fails.append('studio: TV adhan post is not the TV adhan with enabled=false: %s' % json.dumps(sent[0]))
            # 5. Loaded TV: theme intent sends only the theme, and the English text names the theme.
            r = load('tab=settings&theme=andalus-sand', '2468', 'loaded', 6)
            if not r['confirm']:
                fails.append('studio: theme intent did not ask to confirm with the TV loaded')
            else:
                if not any(n in r['body'] for n in ('Andalus Sand', 'رمل الأندلس', 'الصحن')):
                    fails.append('studio: theme confirm does not name the theme: %s' % r['body'][:120])
                c.js("(() => { document.getElementById('cf-ok').click(); return 1 })()")
                time.sleep(2.5)
                patches = [p.get('patch', {}) for p in StudioHandler.posts]
                if not patches or patches[0] != {'theme': 'andalus-sand'}:
                    fails.append('studio: theme intent post should be {"theme": "andalus-sand"}, got %s' % patches)
            for e in c.events:
                if e['kind'] == 'exception':
                    fails.append('studio: exception: %s' % e.get('text', '')[:200])
    finally:
        srv.shutdown()
    return fails


def touch_checks(c):
    """Exercise browser hit testing and scrolling. Calling element.click() would miss covered controls."""
    fails = []

    def check(expr, msg):
        if not c.js(expr):
            fails.append(msg)

    def point(selector):
        xy = c.js("""(() => {
          const e = document.querySelector(%s), r = e && e.getBoundingClientRect();
          if (!r || !r.width || !r.height) return null;
          const x = r.left + r.width / 2, y = r.top + r.height / 2;
          return e.contains(document.elementFromPoint(x, y)) ? [x, y] : null;
        })()""" % json.dumps(selector))
        if not xy:
            screen = c.js('document.documentElement.dataset.pnScreen')
            raise RuntimeError(f'touch target missing, offscreen or covered on {screen}: {selector}')
        return xy

    def gesture(x, y, dy=0):
        c.call('Input.dispatchTouchEvent', type='touchStart', touchPoints=[dict(x=x, y=y)])
        if dy:
            for step in range(1, 9):
                c.call('Input.dispatchTouchEvent', type='touchMove', touchPoints=[dict(x=x, y=y + dy * step / 8)])
                time.sleep(.025)
            # Lift after stopping so the next tap cannot be swallowed by momentum scrolling.
            time.sleep(.18)
        c.call('Input.dispatchTouchEvent', type='touchEnd', touchPoints=[])
        time.sleep(.45)

    def tap(selector):
        gesture(*point(selector))

    def key(name, code):
        for kind in ('keyDown', 'keyUp'):
            c.call('Input.dispatchKeyEvent', type=kind, key=name, code=name, windowsVirtualKeyCode=code,
                   nativeVirtualKeyCode=code, text='\r' if name == 'Enter' and kind == 'keyDown' else '')
        time.sleep(.25)

    c.wait('window.__ISLAMIC_APP__.phone.settingsReady()')
    tap('#pn-nav [data-arg="quran"]')
    gesture(190, 660, -400)
    check('scrollY > 150', 'surah list did not scroll')
    tap('#pn-quran [data-pn="menu"]')
    y = c.js('scrollY')
    gesture(24, 620, -250)
    check("!!document.querySelector('#pn-menu.open') && Math.abs(scrollY - %s) < 3" % y,
          'swiping the backdrop scrolled the underlying list or dismissed the menu')
    # Keyboard events need a real keyCode to exercise both the phone and shared key handlers.
    key('Escape', 27)
    check("!document.querySelector('#pn-menu.open') && document.documentElement.dataset.pnScreen === 'quran'",
          'Escape dismissed both menu and tab')
    tap('#pn-quran [data-pn="menu"]')
    key('ArrowDown', 40)
    check("document.activeElement.dataset.pn === 'qibla'", 'ArrowDown did not advance the open menu')
    key('ArrowUp', 38)
    key('Enter', 13)
    check("document.documentElement.dataset.pnScreen === 'settings' && __ISLAMIC_APP__.phone.activeRoom() === 'home'",
          'Enter activated a Home shortcut behind the menu instead of Settings')
    tap('#pn-settings [data-pn="langSheet"]')
    key('Escape', 27)
    check("!document.querySelector('#pn-sheet.open') && document.documentElement.dataset.pnScreen === 'settings'",
          'Escape dismissed both sheet and Settings')
    tap('#pn-settings [data-pn="langSheet"]')
    gesture(*point('#pn-sheet.open .handle'), dy=115)
    check("!document.querySelector('#pn-sheet.open') && document.documentElement.lang === 'en'",
          'dragging the language sheet did not dismiss it cleanly')
    gesture(180, 620, -350)
    check('scrollY > 100', 'Settings did not scroll')
    tap('#pn-settings [data-pn="back"]')
    check("document.documentElement.dataset.pnScreen === 'quran' && Math.abs(scrollY - %s) < 3" % y,
          'tapping Back in scrolled Settings lost the list position')
    tap('#pn-nav [data-arg="home"]')
    c.call('Emulation.setDeviceMetricsOverride', width=640, height=320, mobile=True, deviceScaleFactor=1)
    c.js("""window.IslamicAndroid = { fontScale: () => 2 };
            document.dispatchEvent(new Event('visibilitychange')); true""")
    time.sleep(.4)
    tap('.pn-h-menu')
    first = '#pn-menu [data-pn="settings"]'
    point(first)
    gesture(360, 245, -165)
    check("document.querySelector('#pn-menu').scrollTop > 0 && scrollY === 0",
          'short landscape menu could not scroll independently')
    gesture(28, 100)
    tap('.pn-h-menu')
    tap(first)
    check("document.documentElement.dataset.pnScreen === 'settings'", 'short menu reopened scrolled past Settings')
    return fails


def run_async(c, script, seconds=150):
    """Runs a long async check in the page and polls for its result (a single evaluate times out after 12 s)."""
    c.js("(() => { window.__qaRes = null; (%s)().then(r => { window.__qaRes = r || []; }, e => { window.__qaRes = (window.__qaFails || []).concat(['error: ' + (e && e.stack || e)]); }); return 1; })()" % script)
    c.wait('window.__qaRes !== null', seconds=seconds)
    return c.js('window.__qaRes') or []


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', default='.qa/phone-behaviour', help='scratch folder for the Chrome profile')
    checks = [*CHECKS, 'touch', 'tv', 'studio']
    ap.add_argument('--only', nargs='*', choices=checks, help='run only these checks')
    args = ap.parse_args()
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    want = set(args.only or checks)
    problems, started = [], time.monotonic()
    with qm.serve() as origin, qm.browser(chrome_path(), out, offline=True) as c:
        c.call('Page.addScriptToEvaluateOnNewDocument', source=FREEZE)
        for name, script in [*CHECKS.items(), ('touch', None)]:
            if name not in want:
                continue
            c.reset()
            c.call('Emulation.setDeviceMetricsOverride', width=390, height=844, mobile=True, deviceScaleFactor=1)
            c.call('Emulation.setTouchEmulationEnabled', enabled=True, maxTouchPoints=5)
            c.call('Page.navigate', url='about:blank')
            # Each check starts from a fresh profile state (Safe Mode, family settings, adhan policy).
            c.call('Storage.clearDataForOrigin', origin=origin, storageTypes='all')
            c.call('Page.navigate', url=origin + PHONE_URL)
            try:
                c.wait('window.PhoneShell && PhoneShell.active() && !!document.querySelector("#room-home .pn-tb")', seconds=25)
                got = touch_checks(c) if name == 'touch' else run_async(c, script)
            except (TimeoutError, RuntimeError) as err:
                got = ['did not run: %s' % err]
            problems += ['%s: %s' % (name, g) for g in got]
            problems += ['%s: %s: %s' % (name, e['kind'], e.get('text', '')[:200]) for e in c.events if e['kind'] == 'exception']
            print('%-10s %s' % (name, 'ok' if not got else '%d problem(s)' % len(got)), flush=True)
        if 'tv' in want:
            c.reset()
            c.call('Emulation.setUserAgentOverride', userAgent='Mozilla/5.0 (Web0S; Linux/SmartTV) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/108.0 Safari/537.36 WebAppManager')
            c.call('Emulation.setDeviceMetricsOverride', width=1920, height=1080, mobile=False, deviceScaleFactor=1)
            c.call('Emulation.setTouchEmulationEnabled', enabled=False)
            c.call('Page.addScriptToEvaluateOnNewDocument', source=TV_INTERVALS)
            c.call('Page.navigate', url='about:blank')
            c.call('Page.navigate', url=origin + '/index.html?demo=1&theme=royal-navy&lang=ar')
            try:
                c.wait('!!(window.__ISLAMIC_APP__ && window.__ISLAMIC_APP__.phone && window.__ISLAMIC_APP__.phone.ready())', seconds=25)
                time.sleep(1.5)
                r = c.js("(() => ({ pn: !!document.getElementById('pn'), on: document.documentElement.classList.contains('pn-on'), iv: window.__iv || [], active: !!(window.PhoneShell && PhoneShell.active()) }))()")
                got = []
                if r['pn'] or r['on'] or r['active']:
                    got.append('phone shell present on a TV platform: %s' % r)
                if 400 in r['iv']:
                    got.append('the 400 ms modal poll runs on a TV platform')
            except (TimeoutError, RuntimeError) as err:
                got = ['did not run: %s' % err]
            problems += ['tv: %s' % g for g in got]
            print('%-10s %s' % ('tv', 'ok' if not got else '%d problem(s)' % len(got)), flush=True)
            c.call('Emulation.setUserAgentOverride', userAgent='')
    if 'studio' in want:
        got = studio_checks(out / 'studio')
        problems += got
        print('%-10s %s' % ('studio', 'ok' if not got else '%d problem(s)' % len(got)), flush=True)
    print('Elapsed %.0fs' % (time.monotonic() - started))
    if problems:
        print('%d problems:' % len(problems))
        for p in problems:
            print('  ' + p)
        return 1
    print('Phone behaviour: PASS')
    return 0


if __name__ == '__main__':
    sys.exit(main())
