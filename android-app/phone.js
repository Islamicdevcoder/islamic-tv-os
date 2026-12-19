// The token-bearing script tag exists only in the intercepted main document.
// Install before preboot, then run the normal deferred phone UI below.
if (document.currentScript && document.currentScript.hasAttribute('data-bridge')) {
  (() => {
    'use strict';
    const script = document.currentScript;
    const key = script.dataset.bridge;
    script.removeAttribute('data-bridge');
    if (window !== window.top || location.origin !== 'https://appassets.androidplatform.net') return;
    const native = window.SanctuaryNative;
    const api = Object.create(null);
    // @JavascriptInterface methods are enumerable on Android 5+.
    for (const name of Object.keys(native)) {
      api[name] = (...args) => native[name](key, ...args);
    }
    api.nativeMediaPlaySession = (...args) => {
      const state = window.AudioEngine && window.AudioEngine.getState();
      native.nativeMediaPlaySession(key, ...args, !!state && state.mode === 'surah');
    };
    Object.defineProperty(window, 'IslamicAndroid', { value: Object.freeze(api) });

    // Only the isolated player document may execute the YouTube API. Relay
    // typed player events, never a native method name or arbitrary JS.
    const origin = 'https://com.islamic.tv.remote';
    window.YT = { Player: function Player(id, options) {
      const frame = document.createElement('iframe');
      frame.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.title = 'YouTube';
      let position = 0, duration = 0, destroyed = false;
      const send = (action, value) => {
        if (!destroyed && frame.contentWindow) frame.contentWindow.postMessage({ action, value }, origin);
      };
      const timer = setTimeout(() => options.events.onError({ target: this, data: 5 }), 15000);
      const receive = event => {
        if (destroyed || event.origin !== origin || event.source !== frame.contentWindow || !event.data) return;
        const { type, data, time, length } = event.data;
        if (type === 'init') {
          send('init', { videoId: options.videoId, playerVars: options.playerVars });
          return;
        }
        if (Number.isFinite(time)) position = time;
        if (Number.isFinite(length)) duration = length;
        if (type === 'onReady' || type === 'onError') clearTimeout(timer);
        if (type === 'onReady' || type === 'onStateChange' || type === 'onError') {
          options.events[type]({ target: this, data: Number(data) });
        }
      };
      this.getIframe = () => frame;
      this.getVideoData = () => ({ video_id: options.videoId });
      this.getCurrentTime = () => position;
      this.getDuration = () => duration;
      this.playVideo = () => send('play');
      this.pauseVideo = () => send('pause');
      this.stopVideo = () => send('stop');
      this.seekTo = seconds => send('seek', seconds);
      this.destroy = () => {
        destroyed = true;
        clearTimeout(timer);
        window.removeEventListener('message', receive);
        frame.remove();
      };
      window.addEventListener('message', receive);
      frame.src = origin + '/embed';
      document.getElementById(id).replaceWith(frame);
    }};
  })();
} else if (location.origin === 'https://com.islamic.tv.remote') {
  (() => {
    'use strict';
    const origin = 'https://appassets.androidplatform.net';
    let player, tick;
    const emit = (type, data) => {
      const time = player && player.getCurrentTime ? player.getCurrentTime() : 0;
      const length = player && player.getDuration ? player.getDuration() : 0;
      parent.postMessage({ type, data, time, length }, origin);
    };
    window.addEventListener('message', event => {
      if (event.origin !== origin || event.source !== parent || !event.data) return;
      const { action, value } = event.data;
      if (action === 'init' && !player) {
        player = new window.YT.Player('player', {
          videoId: value.videoId, width: '100%', height: '100%',
          playerVars: Object.assign({}, value.playerVars, { origin: location.origin }),
          events: {
            onReady: () => emit('onReady'),
            onError: ev => emit('onError', ev.data),
            onStateChange: ev => {
              clearInterval(tick);
              if (ev.data === 1) tick = setInterval(() => emit('progress'), 1000);
              emit('onStateChange', ev.data);
            }
          }
        });
      } else if (player) {
        if (action === 'play') player.playVideo();
        if (action === 'pause') player.pauseVideo();
        if (action === 'stop') player.stopVideo();
        if (action === 'seek' && Number.isFinite(value)) player.seekTo(value, true);
      }
    });
    window.onYouTubeIframeAPIReady = () => emit('init');
    const api = document.createElement('script');
    api.src = 'https://www.youtube.com/iframe_api';
    api.onerror = () => emit('onError', 5);
    document.head.appendChild(api);
  })();
} else {
// Offline Madinah pagination from https://tanzil.net/res/text/metadata/quran-data.xml
// Text and full attribution notice are bundled verbatim in offline/uthmani.txt.
window.__PHONE_TEXT_MUSHAF__ = true;

(() => {
  'use strict';
  let book;
  window.TvBridge.fetchMushafPage = async page => {
    if (!book) {
      book = Promise.all([
        fetch('offline/uthmani.txt').then(r => {
          if (!r.ok) throw new Error('Failed to load offline Quran text (HTTP ' + r.status + ')');
          return r.text();
        }).then(s => {
          const lines = s.split(/\r?\n/).slice(0, 6236);
          if (lines.length < 6236 || !lines[6235]) {
            throw new Error('Offline Quran text is incomplete or corrupted');
          }
          return lines;
        }),
        fetch('offline/pages.json').then(r => {
          if (!r.ok) throw new Error('Failed to load offline Mushaf pages (HTTP ' + r.status + ')');
          return r.json();
        }).then(starts => {
          if (!Array.isArray(starts) || starts.length < 605) {
            throw new Error('Offline Mushaf page index is incomplete or corrupted');
          }
          return starts;
        })
      ]).catch(error => { book = null; throw error; });
    }
    const [lines, starts] = await book;
    const p = Math.min(604, Math.max(1, Math.trunc(Number(page)) || 1));
    const from = starts[p - 1];
    const to = starts[p];
    if (typeof from !== 'number' || typeof to !== 'number' || to <= from) {
      throw new Error('Invalid offline Mushaf page boundaries for page ' + p);
    }
    const verses = lines.slice(from, to).map((text, index) => {
      const verseId = from + index + 1;
      const verse = Object.assign({ verseId, text }, window.IslamicData.verseIdToSurahAyah(verseId));
      if (verse.ayah === 1 && verse.surah !== 1 && verse.surah !== 9) {
        const prefix = text.split(' ', 4).join(' ');
        if (prefix.normalize().replace(/^\u0628\u0650\u0651/, '\u0628\u0650') === lines[0].normalize() && text.length > prefix.length) {
          verse.basmala = prefix;
          verse.text = text.slice(prefix.length + 1);
        }
      }
      return verse;
    });
    return { ok: true, page: p, verses };
  };

  const room = document.getElementById('room-mushaf');
  const bookEl = document.getElementById('book');
  const hidden = () => !!(room && room.classList.contains('m-hifz')) ||
    !!(bookEl && bookEl.classList.contains('is-hifz-hidden'));
  function syncHifzHint(paper) {
    const T = window.T || (window.IslamicI18n && window.IslamicI18n.t);
    const hint = typeof T === 'function' && T('hifzPeekHint');
    const lang = document.documentElement.lang.split('-')[0];
    const fallback = {
      ar: 'وضع الحفظ · اضغط على أي آية للمعاينة', en: 'Hifz mode · Tap any ayah to peek',
      fr: 'Touchez un verset pour le révéler', tr: 'Görmek için bir ayete dokunun',
      ur: 'دیکھنے کے لیے کسی آیت کو چھوئیں', id: 'Ketuk ayat untuk melihatnya',
      bn: 'দেখতে যেকোনো আয়াতে চাপুন', ms: 'Ketik ayat untuk melihatnya',
      ru: 'Нажмите на аят, чтобы увидеть его', de: 'Zum Anzeigen auf einen Vers tippen',
      zh: '轻触任意经文即可查看', es: 'Toca una aleya para verla',
      fa: 'برای دیدن هر آیه روی آن بزنید', hi: 'देखने के लिए किसी आयत पर टैप करें',
      sw: 'Gusa aya yoyote ili kuiona'
    };
    paper.dataset.hifzHint = hint && hint !== 'hifzPeekHint' ? hint : fallback[lang] || fallback.en;
  }
  function clearPeeks() {
    if (bookEl) bookEl.querySelectorAll('.ayah-poly.is-peeked').forEach(ayah => ayah.classList.remove('is-peeked'));
  }
  if (room && bookEl) {
    let wasHidden;
    function syncHide() {
      const hide = hidden();
      if (wasHidden === hide) return;
      wasHidden = hide;
      room.classList.toggle('phone-hifz-hidden', hide);
      bookEl.querySelectorAll('.phone-basmala').forEach(line => { line.style.visibility = hide ? 'hidden' : ''; });
      clearPeeks();
    }
    const observer = new MutationObserver(syncHide);
    [room, bookEl].forEach(el => observer.observe(el, { attributes: true, attributeFilter: ['class'] }));
    new MutationObserver(() => bookEl.querySelectorAll('.phone-page').forEach(syncHifzHint))
      .observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    syncHide();
  }
  window.clearPhonePage = page => {
    clearPeeks();
    const old = page.querySelector('.phone-page');
    if (old) old.remove();
  };

  window.renderPhonePage = (page, data) => {
    window.clearPhonePage(page);
    const paper = document.createElement('div');
    paper.className = 'phone-page';
    syncHifzHint(paper);
    paper.lang = 'ar';
    paper.dir = 'rtl';
    const body = document.createElement('div');
    body.className = 'phone-verses';
    for (const v of data.verses) {
      if (v.ayah === 1) {
        const title = document.createElement('b');
        title.textContent = v.surahName;
        body.appendChild(title);
        if (v.basmala) {
          const line = document.createElement('div');
          line.className = 'phone-basmala';
          line.textContent = v.basmala;
          line.style.textAlign = 'center';
          if (hidden()) line.style.visibility = 'hidden';
          body.appendChild(line);
        }
      }
      const span = document.createElement('span');
      span.className = 'ayah-poly';
      Object.assign(span.dataset, { vid: v.verseId, s: v.surah, a: v.ayah, page: data.page });
      span.appendChild(document.createTextNode(v.text + ' '));
      const num = document.createElement('span');
      num.className = 'ayah-num';
      num.textContent = '﴿' + v.ayah.toLocaleString('ar-EG') + '﴾';
      span.appendChild(num);
      span.appendChild(document.createTextNode(' '));
      body.appendChild(span);
    }
    const credit = document.createElement('a');
    credit.className = 'phone-credit';
    credit.href = 'https://tanzil.net/';
    credit.textContent = 'Tanzil Project';
    credit.addEventListener('click', ev => ev.stopPropagation());
    body.appendChild(credit);
    paper.appendChild(body);
    paper.addEventListener('click', ev => {
      if (!hidden()) return;
      const poly = ev.target && ev.target.closest ? ev.target.closest('.ayah-poly') : null;
      if (!poly) return;
      ev.stopPropagation();
      ev.preventDefault();
      poly.classList.toggle('is-peeked');
    });
    page.querySelector('.page-inner').appendChild(paper);
    if (window.MushafEngine && typeof window.MushafEngine.notifyPageReady === 'function') {
      window.MushafEngine.notifyPageReady();
    }
    return body.querySelectorAll('.ayah-poly');
  };
})();

// Place the unpaired entry in the mobile header, outside the reading surface,
// and keep native top-bar chrome synced with the active Sanctuary theme & language.
(() => {
  'use strict';
  const pills = document.querySelector('#room-home .tb-pills');
  if (!pills || !window.IslamicAndroid) return;

  const PHONE_LABELS = {
    ar: { home: 'الواجهة الإسلامية', tv: 'ريموت التلفاز', connect: 'الاتصال بالتلفاز' },
    en: { home: 'Sanctuary', tv: 'TV Remote', connect: 'Connect TV' },
    fr: { home: 'Sanctuaire', tv: 'Télécommande', connect: 'Connecter la TV' },
    tr: { home: 'İslami Arayüz', tv: 'TV Kumandası', connect: 'TV Bağla' },
    ur: { home: 'اسلامی انٹرفیس', tv: 'ٹی وی ریموٹ', connect: 'ٹی وی جوڑیں' },
    id: { home: 'Beranda', tv: 'Remote TV', connect: 'Hubungkan TV' },
    bn: { home: 'হোম', tv: 'টিভি রিমোট', connect: 'টিভি সংযোগ' },
    ms: { home: 'Utama', tv: 'Alat Kawalan', connect: 'Sambung TV' },
    ru: { home: 'Главная', tv: 'Пульт ТВ', connect: 'Подключить ТВ' },
    de: { home: 'Startseite', tv: 'TV-Steuerung', connect: 'TV verbinden' },
    zh: { home: '主页', tv: '电视遥控', connect: '连接电视' },
    es: { home: 'Inicio', tv: 'Control TV', connect: 'Conectar TV' },
    fa: { home: 'صفحه اصلی', tv: 'کنترل تلویزیون', connect: 'اتصال به تلویزیون' },
    hi: { home: 'होम', tv: 'टीवी रिमोट', connect: 'टीवी कनेक्ट करें' },
    sw: { home: 'Nyumbani', tv: 'Rimoti ya TV', connect: 'Unganisha TV' }
  };

  function rgbToHex(cssColor) {
    const m = cssColor && cssColor.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)/i);
    if (!m) return null;
    if (m[4] !== undefined && parseFloat(m[4]) === 0) return null;
    return '#' + [1, 2, 3].map(i => Math.max(0, Math.min(255, parseInt(m[i], 10))).toString(16).padStart(2, '0')).join('');
  }

  function currentBgHex(isLight) {
    const root = document.documentElement;
    const candidates = [
      document.body && getComputedStyle(document.body).backgroundColor,
      getComputedStyle(root).backgroundColor,
      getComputedStyle(root).getPropertyValue('--navy-950').trim()
    ];
    for (const c of candidates) {
      if (!c) continue;
      if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
      const hex = rgbToHex(c);
      if (hex) return hex;
    }
    return isLight ? '#F6F0E6' : '#08111F';
  }

  function localized(key, fallback) {
    const i18n = window.IslamicI18n;
    if (i18n && typeof i18n.t === 'function') {
      const value = i18n.t(key);
      if (value && value !== key) return value;
    }
    return fallback;
  }

  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'phone-connect';
  button.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8M12 18v3"/></svg>';
  button.onclick = () => window.IslamicAndroid.openTvMode();

  function syncAppearance() {
    const root = document.documentElement;
    const lang = (root.lang || 'ar').split('-')[0].toLowerCase();
    const fallback = PHONE_LABELS[lang] || PHONE_LABELS.en;
    const homeLabel = localized('phoneModeHome', fallback.home);
    const tvLabel = localized('phoneModeTv', fallback.tv);
    const connectLabel = localized('connectTv', fallback.connect);
    button.setAttribute('aria-label', connectLabel);
    if (typeof window.IslamicAndroid.setSanctuaryAppearance === 'function') {
      const isLight = root.getAttribute('data-theme') === 'andalus-sand';
      const rtlStr = root.dir === 'rtl' ? 'rtl' : 'ltr';
      window.IslamicAndroid.setSanctuaryAppearance(currentBgHex(isLight), isLight, rtlStr, homeLabel, tvLabel);
    }
  }

  let appearanceScheduled = false;
  function scheduleAppearance() {
    if (appearanceScheduled) return;
    appearanceScheduled = true;
    requestAnimationFrame(() => {
      appearanceScheduled = false;
      syncAppearance();
    });
  }

  window.syncPhoneMode = () => {
    if (window.IslamicAndroid.hasPairedTv()) button.remove();
    else if (!button.isConnected) pills.appendChild(button);
    syncAppearance();
    window.dispatchEvent(new Event('resize'));
  };

  if (window.MutationObserver) {
    const observer = new MutationObserver(scheduleAppearance);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme', 'lang', 'dir']
    });
  }
  window.addEventListener('load', scheduleAppearance);
  window.syncPhoneMode();
})();
}
