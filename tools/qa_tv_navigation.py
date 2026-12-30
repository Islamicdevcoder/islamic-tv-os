#!/usr/bin/env python3
"""Offline remote-control regressions against app/ using LG and Android TV fixtures."""
import json
from pathlib import Path
import tempfile

from qa_contrast import find_chrome
from qa_e2e_smoke import TV_STUB
from qa_full_matrix import CDP, TV_STUBS, browser, serve


FIXTURE = TV_STUB + r"""
(() => {
  const Orig = Date, base = Orig.UTC(2026, 5, 15, 7);
  window.Date = class extends Orig {
    constructor(...args) { super(...(args.length ? args : [Date.now()])); }
    static now() { return Math.floor(base + performance.now()); }
  };
  if (location.protocol === 'http:') localStorage.clear();
  window.open = url => { tv.urls.push(url); return {}; };
  HTMLMediaElement.prototype.play = () => { throw Error('Unexpected playback'); };
  window.focused = () => app().v54.focused();
  window.here = () => {
    const el = focused();
    if (!el) return '-';
    return el.id || [el.dataset.action || el.dataset.act, el.dataset.arg].filter(Boolean).join('/');
  };
  window.patch = patch => tv.events.forEach(source => source.onmessage &&
    source.onmessage({data: JSON.stringify({type:'settings-updated', patch, silent:true})}));
  window.reply = channels => tv.waiting.splice(0).forEach(f =>
    channels ? f(null, channels) : f(new Error('No tuner')));
  tv.guide = Array.from({length: 60}, (_, i) => ({id: 'c' + (i + 1), number: i + 1,
    title: ['SAUDI CH For Quran HD', 'SAUDI CH For Sunnah HD'][i] || 'Test ' + (i + 1), radio: i >= 48}));
  tv.apps = [{id:'one', title:'First app'}, {id:'two', title:'Second app'}];
  if (window.Glasshouse) Glasshouse.catalogue = done =>
    done(null, {apps:tv.apps, inputs:[{id:'tv'}, {id:'hdmi1', title:'HDMI 1'}]});
  if (window.Glasshouse && location.search.includes('favorites=1')) {
    // Unlike the inline cards, this saved entry appears only when its book arrives.
    Glasshouse.storage.get = (key, done) => done(null, key === 'settings' ?
      {wizardDone:true, cardFilter:'__favorites__', favoriteIds:['lib-fawaid-094']} : null);
  }
})();
"""

KEYS = {'Left': 37, 'Up': 38, 'Right': 39, 'Down': 40, 'Enter': 13, 'Escape': 27,
        'Back': 461, 'Blue': 406, 'Backspace': 8, 'Red': 403, 'Tab': 9}


class TV(CDP):
    def intercept(self, p):
        if p['request']['url'].startswith(self.origin + '/'):
            self.ws.send(json.dumps(dict(id=-1, method='Fetch.continueRequest',
                                         params={'requestId': p['requestId']})))
        else:
            super().intercept(p)

    def setup(self, origin):
        self.origin = origin
        self.call('Fetch.enable', patterns=[{'urlPattern': 'http*://*'}])
        self.call('Emulation.setDeviceMetricsOverride', width=1920, height=1080, mobile=False, deviceScaleFactor=1)
        self.call('Page.addScriptToEvaluateOnNewDocument', source=FIXTURE)

    def load(self, lang='en', rooted=True, extra='', palm=True):
        self.call('Page.navigate', url='about:blank')
        self.call('Page.navigate', url=self.origin + f'/?demo=1&lang={lang}&palm={int(palm)}&glass={int(rooted)}{extra}')
        self.wait("window.__ISLAMIC_APP__?.v53.ready() && app().phone.settingsReady() && document.readyState === 'complete'")
        if rooted and 'content=held' not in extra:
            self.wait("app().v54.sheikh('qa-content')", seconds=20)
        self.js('document.fonts.ready.then(() => true)')

    def key(self, name, shift=False):
        key = 'Arrow' + name if name in ('Left', 'Right', 'Up', 'Down') else name
        for kind in ('rawKeyDown', 'keyUp'):
            self.call('Input.dispatchKeyEvent', type=kind, key=key, code=key, windowsVirtualKeyCode=KEYS[name],
                      modifiers=8 if shift else 0)

    def focus(self, selector):
        self.js(f'app().v54.setFocus(q({json.dumps(selector)}))')
        self.wait(f'focused() === q({json.dumps(selector)}) && focused().isConnected')

    def expect(self, where):
        test = f"""here() === {json.dumps(where)} && focused().isConnected &&
            focused().classList.contains('is-focused') && !!focused().offsetWidth &&
            (() => {{
              const r = focused().getBoundingClientRect();
              const sc = focused().closest('[data-scroll]')?.getBoundingClientRect();
              const y = r.top + r.height / 2;
              return y > 0 && y < innerHeight && (!sc || (y > sc.top && y < sc.bottom));
            }})() &&
            (!app().v54.topModal() || app().v54.topModal().contains(focused()))"""
        try:
            self.wait(test, seconds=3)
        except TimeoutError:
            raise AssertionError(f"{where} expected, found {self.js('[here(), focused()?.offsetWidth]')}") from None
        self.check_errors()

    def check_errors(self):
        errors = [e for e in self.events if e['kind'] in ('console', 'exception')]
        if errors:
            raise AssertionError(errors)

    def press(self, key, where):
        self.key(key)
        self.expect(where)

    def settings(self, forward):
        self.focus('[data-action="settings"]')
        self.press('Enter', 'closeModal')
        # Exercise long Tab jumps at the smallest scale of the opening dialog.
        self.js("""q('#settings-modal .modal-card').getAnimations().forEach(a => {
            a.pause(); a.currentTime = 0;
        })""")
        self.press('Tab', 'setUiMode/simple')
        self.wait("document.activeElement === focused()")
        self.key('Tab', shift=True)
        self.expect('closeModal')
        self.key('Tab', shift=True)
        self.wait("focused().closest('#settings-body') && focused() === document.activeElement")
        self.expect('refreshAll')
        self.press('Tab', 'closeModal')
        self.press('Down', 'setUiMode/advanced')
        self.js("q('#settings-modal .modal-card').getAnimations().forEach(a => a.finish())")
        self.press('Up', 'closeModal')
        # Every single-row group must be reachable even from the opposite edge.
        self.key('Down')
        for _ in range(15):
            self.key('Down')
            if self.js("here() === 'openBooks'"):
                break
        self.expect('openBooks')
        # Simulate two OK presses before the first animation frame. The second
        # press must not activate Book Sources again behind its own dialog.
        self.js("""for (let i=0; i<2; i++) document.dispatchEvent(
            new KeyboardEvent('keydown',{key:'Enter', keyCode:13, bubbles:true, cancelable:true}))""")
        self.expect('toggleFavFilter/__favorites__')
        self.press('Back', 'openBooks')
        self.focus('#settings-body [data-action=setCity]')
        self.key('Enter')
        self.wait("!!q('#picker-grid .is-focused')")
        # Country -> city. Back retraces the route without applying a city.
        self.key(forward)
        country = self.js("here()")
        title = self.js("q('#picker-title').textContent")
        self.key('Enter')
        self.wait(f"q('#picker-title').textContent !== {json.dumps(title)}")
        self.press('Back', country)
        self.wait(f"q('#picker-title').textContent === {json.dumps(title)}")
        self.press('Escape', 'setCity')
        self.focus('#settings-body [data-action=setMethod]')
        self.key('Enter')
        self.wait("!!q('#picker-grid .is-focused')")
        self.press('Backspace', 'setMethod')
        self.js("patch({uiMode:'simple'})")
        self.expect('closeModal')
        self.press('Back', 'settings')
        self.js("patch({uiMode:'advanced'})")

    def favorites(self, forward, reverse):
        self.focus('#pc-read')
        self.press('Enter', 'rm-canvas')
        self.press('Down', 'rm-auto-btn')
        self.press(forward, 'openBooks')
        self.press(forward, 'rm-palette-btn')
        self.press(forward, 'rm-fav-btn')
        self.key('Enter')
        self.wait("q('#rm-fav-btn').getAttribute('aria-pressed') === 'true'")
        self.press(reverse, 'rm-palette-btn')
        self.press(reverse, 'openBooks')
        self.press('Enter', 'toggleFavFilter/__favorites__')
        self.press('Enter', 'toggleFavFilter/__favorites__')
        self.wait("focused().getAttribute('aria-checked') === 'true'")
        self.press('Back', 'openBooks')
        self.press(forward, 'rm-palette-btn')
        self.press(forward, 'rm-fav-btn')
        self.key('Enter')
        self.wait("q('#rm-fav-btn').getAttribute('aria-pressed') === 'false'")
        self.press('Back', 'pc-read')

    def saved_favorite(self):
        self.load(extra='&favorites=1')
        self.focus('#pc-read')
        self.press('Enter', 'rm-canvas')
        self.wait("q('#rm-fav-btn').getAttribute('aria-pressed') === 'true' && q('#rm-progress').textContent === '1 / 1'")
        self.focus('#rm-fav-btn')
        self.key('Enter')
        self.wait("""(() => {
            const saved = JSON.parse(localStorage['itv.settings.fast']);
            return !saved.favoriteIds.length && !saved.cardFilter && q('#rm-progress').textContent !== '1 / 1';
        })()""")
        self.check_errors()

    def home(self, forward, reverse):
        self.expect('ql-tv')
        self.key('Enter')
        self.wait("tv.opened.join() === 'input,tv'")
        self.press('Down', 'section/home')
        self.press('Tab', 'section/quran')
        self.key('Tab', shift=True)
        self.expect('section/home')
        self.press(reverse, 'section/home')
        for section, room in [('quran', 'mushaf'), ('adhkar', 'adhkar'), ('scholars', 'youtube'),
                              ('live', 'channels'), ('tv', 'tv')]:
            self.press(forward, 'section/' + section)
            self.press('Enter', 'section/' + section)
            self.wait(f"app().v54.activeRoom() === '{room}'")
        self.press(forward, 'section/tv')
        self.wait("tv.waiting.length === 1")
        self.js("reply(tv.guide)")
        self.press('Back', 'ql-tv')
        # Live keeps its radios when only the channels are hidden.
        self.js("patch({hiddenTabs:['channels']})")
        self.expect('ql-quran')
        self.wait("q('#ql-live').offsetWidth && !q('#ql-tv').offsetWidth")
        self.js("patch({hiddenTabs:['channels','mushaf']})")
        self.expect('ql-adhkar')
        self.press('Blue', 'ql-adhkar')
        self.wait("Sections.roomFor('quran') === 'audio'")
        self.js("patch({hiddenTabs:['channels','mushaf','audio']})")
        self.wait("!q('#dock [data-arg=quran]').offsetWidth")
        self.press('Down', 'section/home')
        self.press(forward, 'section/adhkar')
        self.press(forward, 'section/scholars')
        self.press(forward, 'section/scholars')
        self.js("patch({hiddenTabs:[]})")
        self.press(forward, 'section/live')
        self.press(forward, 'section/tv')
        self.js("patch({uiMode:'simple'})")
        self.expect('ql-tv')
        self.js("app().v54.showRoom('tv')")
        self.wait("app().v54.activeRoom() === 'home' && !q('#dock [data-arg=tv]').offsetWidth")
        self.js("patch({uiMode:'advanced'})")
        self.focus('#pc-gear')
        self.press('Enter', 'toggleFavFilter/__favorites__')
        self.js("patch({hiddenTabs:['library']})")
        self.expect('ql-tv')
        self.wait("!q('#books-modal.is-open')")
        self.js("patch({hiddenTabs:[]})")
        self.press('Red', 'nd-qs-mushaf')
        self.js("patch({hiddenTabs:['mushaf', 'audio']})")
        self.expect('nd-qs-sleep')
        self.press('Enter', 'df-count-btn')
        self.js("patch({hiddenTabs:['mushaf', 'audio', 'adhkar']})")
        self.wait("!q('#dhikr-focus.is-open') && !!q('#night-dim-overlay .is-focused')?.offsetWidth")
        self.press('Back', 'ql-tv')
        self.js("patch({hiddenTabs:[]})")

    def live(self, forward, reverse):
        self.press(reverse, 'ql-live')
        self.press('Enter', 'openFav/makkah')
        self.wait("tv.waiting.length === 1")
        self.key('Enter')
        self.press(forward, 'openFav/madinah')
        self.press(reverse, 'openFav/makkah')
        self.js("reply(tv.guide)")
        self.wait("!!q('#ch-fav .is-sat')")
        self.expect('openFav/makkah')
        self.press(forward, 'openFav/madinah')
        self.key('Enter')
        self.wait("tv.opened.join() === 'channel,c2'")
        self.press(forward, 'openFav/majd')
        self.press('Enter', 'pickerPick/0')
        # A changed channel order underneath the question must not lose the opener.
        self.js("tv.sendContent({channelGuideOrder:[{builtinId:'majd'}]})")
        self.wait("q('#ch-fav .ch-card').dataset.arg === 'majd'")
        self.press('Back', 'openFav/majd')
        self.press('Enter', 'pickerPick/0')
        # The family hides the channels: the question closes, and Live goes on with its radios. Hiding those too leaves Live.
        self.js("patch({hiddenTabs:['channels']})")
        self.wait("!app().v54.topModal() && !tv.urls.length && app().v54.activeRoom() === 'channels' && !q('#ch-fav').offsetWidth && q('#radio-grid').contains(app().v54.focused())")
        self.js("patch({hiddenTabs:['channels','audio']})")
        self.wait("!app().v54.topModal() && !tv.urls.length && app().v54.activeRoom() === 'home'")

    def hidden_channel(self):
        self.load(extra='&content=held')
        self.focus('#ql-live')
        self.press('Enter', 'openFav/makkah')
        self.wait("tv.waiting.length === 1")
        self.js("reply(tv.guide)")
        self.wait("!!q('#ch-fav .is-sat')")
        self.focus('#ch-fav [data-arg=majd]')
        self.press('Enter', 'pickerPick/0')
        self.js("tv.sendContent({hiddenChannels:['majd']})")
        self.wait("!q('#ch-fav [data-arg=majd]')")
        self.expect('openFav/makkah')
        self.wait("!app().v54.topModal() && !tv.urls.length && !tv.opened.length")

    def guide(self, forward, reverse):
        self.js("app().v54.showRoom('tv')")
        self.wait("tv.waiting.length === 1 && all('.app-tile').length === 5")
        self.js("reply(null)")
        self.wait("!!q('#tv-scroll .sat-fail').offsetWidth && !q('.sat-tools').offsetWidth")
        self.focus('#tv-scroll [data-action=satRetry]')
        self.press('Enter', 'openTile/0')
        self.wait("tv.waiting.length === 1")
        self.js("reply(tv.guide)")
        self.wait("all('.sat-item').length === 24")
        self.focus('#sat-filter [data-arg=all]')
        self.press(forward, 'satFilter/tv')
        self.press(forward, 'satFilter/radio')
        self.press('Enter', 'satFilter/radio')
        self.wait("all('.sat-item').length === 12 && !q('.sat-tools .pager').offsetWidth")
        self.press(reverse, 'satFilter/tv')
        self.press('Enter', 'satFilter/tv')
        self.press(forward, 'satFilter/radio')
        self.press(forward, 'satPage/-1')
        self.press(forward, 'satPage/1')
        self.press('Enter', 'satPage/1')
        self.wait("q('.sat-item').dataset.arg === 'c25'")
        self.key('Down')
        self.wait("focused().dataset.zone === 'satg'")
        self.focus('#sat-grid [data-arg=c48]')
        self.press('Down', 'section/tv')
        self.press('Up', 'openSat/c48')
        self.key('Enter')
        self.wait("tv.opened.join() === 'channel,c48'")
        # An asynchronous catalogue update can change the list before OK.
        self.focus('#apps-row [data-arg="2"]')
        self.js("tv.apps.reverse(); app().v54.showRoom('home'); app().phone.act('refreshAll'); app().v54.showRoom('tv')")
        self.wait("q('#apps-row [data-arg=\"3\"]').textContent.includes('First app')")
        self.expect('openTile/3')
        self.key('Enter')
        self.wait("tv.opened[1]?.join() === 'app,one'")
        self.press(forward, 'openTile/4')
        self.key('Enter')
        self.wait("tv.opened[2]?.join() === 'input,hdmi1'")
        self.js("reply(tv.guide)")
        self.js("app().setLang(app().v53.lang() === 'en' ? 'ar' : 'en')")
        self.wait("""q('#apps-row .app-tile span:last-child').textContent === app().v53.t('liveTv')
            && all('#apps-row .app-tile')[1].lastElementChild.textContent === app().v53.t('lgHome')""")
        self.expect('openTile/4')

    def skipped_guide(self):
        self.load(extra='&content=held')
        self.js("tv.sendContent({skippedChannelNumbers:tv.guide.map(c => c.number)})")
        self.wait("app().v54.sheikh('qa-content')")
        self.js("app().v54.showRoom('tv')")
        self.wait("tv.waiting.length === 1")
        self.js("reply(tv.guide)")
        self.wait("""q('#sat-grid').textContent === app().v53.t('pcs.No matching items')
            && !q('.sat-tools').offsetWidth && !q('.sat-item')""")
        self.expect('openTile/0')
        self.press('Down', 'section/tv')

    def android(self, lang, forward):
        self.load(lang, rooted=False, palm=False)
        self.expect('ql-quran')
        self.focus('#ql-tv')
        self.press('Enter', 'openTile/0')
        self.wait("all('.app-tile').length === 3 && !q('#sat-grid').offsetWidth && !q('.sat-tools').offsetWidth")
        self.press(forward, 'openTile/1')
        self.key('Enter')
        self.wait("tv.opened.join() === 'com.netflix.ninja'")
        self.press('Down', 'section/tv')
        self.press('Back', 'ql-tv')
        self.load(lang, rooted=False, palm=False, extra='&ui=simple')
        self.js("app().v54.showRoom('tv')")
        self.wait("app().v54.activeRoom() === 'home' && !q('#dock [data-arg=tv]').offsetWidth")
        self.expect('ql-quran')

    def plain(self, forward):
        self.expect('ql-quran')
        self.wait("!q('#dock [data-arg=tv]') && !q('#ql-tv').offsetWidth")
        self.focus('#ql-live')
        self.press('Enter', 'openLive/makkah')
        self.press('Enter', 'pickerPick/0')
        self.press(forward, 'pickerPick/1')
        self.press('Enter', 'openLive/makkah')
        self.wait("!tv.opened.length && !tv.urls.length")
        self.press('Enter', 'pickerPick/0')
        self.key('Enter')
        self.wait("tv.opened.join() === 'browser' && tv.urls.length === 1")


def main():
    with tempfile.TemporaryDirectory() as temp, serve() as origin, \
            browser(find_chrome(), Path(temp), offline=True, client_class=TV) as tv:
        tv.setup(origin)
        for lang, forward, reverse in [('en', 'Right', 'Left'), ('ar', 'Left', 'Right')]:
            tv.load(lang)
            tv.home(forward, reverse)
            print('PASS', lang, 'dock, family and Simple')
            tv.settings(forward)
            print('PASS', lang, 'settings and nested Back')
            tv.favorites(forward, reverse)
            print('PASS', lang, 'reading favorites')
            tv.load(lang, extra='&content=held')
            tv.live(forward, reverse)
            print('PASS', lang, 'dish and deferred choice')
            tv.load(lang)
            tv.guide(forward, reverse)
            print('PASS', lang, 'tuner retry, guide, apps and inputs')
            tv.load(lang, extra='&ui=simple')
            tv.expect('ql-tv')
            tv.key('Enter')
            tv.wait("tv.opened.join() === 'input,tv' && app().v53.isSimple()")
            tv.load(lang, rooted=False)
            tv.plain(forward)
            print('PASS', lang, 'Simple startup and plain LG streams')
            tv.check_errors()
        tv.saved_favorite()
        print('PASS restore saved favorite and remove the last one')
        tv.skipped_guide()
        print('PASS tuner with all channels skipped')
        tv.hidden_channel()
        print('PASS withdrawn channel closes stream prompt')
        tv.call('Page.addScriptToEvaluateOnNewDocument', source=TV_STUBS['android-tv'] +
                "AndroidTV.launchApp = id => {tv.opened.push(id); return true;};")
        tv.call('Emulation.setDeviceMetricsOverride', width=960, height=540, mobile=False, deviceScaleFactor=2)
        for lang, forward in [('en', 'Right'), ('ar', 'Left')]:
            tv.android(lang, forward)
            print('PASS', lang, 'Android TV apps and Simple')


if __name__ == '__main__':
    main()
