// Shared by the desktop, new-tab and standalone builds. No remote scripts or HTML.
(function () {
  'use strict';

  const root = document.documentElement;
  const repo = 'Islamicdevcoder/islamic-tv-os';
  const releases = 'https://github.com/' + repo + '/releases/';
  const key = 'itv.ota.cache';
  const day = 86400000;
  const version = /^v?(\d+)\.(\d+)\.(\d+)(?:\+[\w.-]+)?$/i;
  let memory = null, pending = null, observer, storageUnavailable = false;

  function isAndroidPhone() {
    return !!(window.IslamicAndroid && typeof window.IslamicAndroid === 'object');
  }

  function excluded() {
    return !document.body || document.body.classList.contains('mode-wallpaper') ||
      root.dataset.mode === 'wallpaper' || root.dataset.mode === 'newtab' ||
      location.protocol === 'chrome-extension:' || location.protocol === 'moz-extension:' ||
      (location.hostname === 'appassets.islamic.tv' && !isAndroidPhone()) ||
      new URLSearchParams(location.search).get('wallpaper') === '1' ||
      (window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' &&
        window.TvBridge.isTvEnvironment());
  }

  function newer(tag) {
    const latest = version.exec(tag), current = version.exec(root.dataset.appVersion || '6.4.0');
    if (!latest || !current) return false;
    for (let i = 1; i <= 3; i++) {
      const diff = Number(latest[i]) - Number(current[i]);
      if (diff) return diff > 0;
    }
    return false;
  }

  function getCached() {
    if (storageUnavailable) return memory && Object.assign({}, memory);
    try {
      const value = JSON.parse(localStorage.getItem(key));
      if (value && Number.isFinite(value.checkedAt)) return value;
    } catch (_) { /* Private browsing may disallow storage. */ }
    return memory && Object.assign({}, memory);
  }

  function save(value) {
    memory = value;
    try {
      localStorage.setItem(key, JSON.stringify(value));
      storageUnavailable = false;
    } catch (_) { storageUnavailable = true; }
  }

  function assetPattern() {
    if (location.protocol === 'moz-extension:') return /^islamic-tv-extension-firefox\.zip$/i;
    if (location.protocol === 'chrome-extension:') return /^islamic-tv-extension-chrome\.zip$/i;
    if (isAndroidPhone()) return /^Islamic-TV-Remote\.apk$/i;
    if (window.__TAURI__ || window.__TAURI_INTERNALS__) {
      const platform = (navigator.userAgentData && navigator.userAgentData.platform) ||
        navigator.platform || navigator.userAgent;
      if (/^win|windows/i.test(platform)) return /-setup\.exe$/i;
      if (/mac/i.test(platform)) return /\.dmg$/i;
      if (/linux/i.test(platform)) return /\.AppImage$/i;
    }
    return null;
  }

  // Revalidate persisted links before assigning href. Only this release's downloads are eligible.
  function releaseLink(tag, value) {
    const fallback = releases + 'tag/' + tag;
    try {
      const url = new URL(value);
      const prefix = releases + 'download/' + tag + '/';
      if (url.href.startsWith(prefix) && !url.search && !url.hash &&
          /^[^/]+$/.test(url.href.slice(prefix.length))) return url.href;
    } catch (_) { /* No matching installer. */ }
    return fallback;
  }

  function dismiss(tag) {
    const cached = getCached();
    if (!cached || cached.tag !== tag) return;
    cached.ota_snooze_until = Date.now() + 7 * day;
    save(cached);
    render(cached);
  }

  function render(cached) {
    const old = document.getElementById('ota-update-bar');
    if (observer) observer.disconnect();
    if (old) old.remove();
    if (excluded() || !cached || typeof cached.tag !== 'string' ||
        !newer(cached.tag) || cached.ota_snooze_until > Date.now()) return;
    const bar = document.createElement('aside');
    bar.id = 'ota-update-bar';
    bar.setAttribute('aria-live', 'polite');
    // Opaque foreground/background pairs keep contrast independent of wallpaper and theme.
    bar.style.cssText = 'position:fixed;z-index:10000;top:calc(env(safe-area-inset-top,0px) + 12px);' +
      'left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;box-sizing:border-box;' +
      'max-width:calc(100vw - 20px);width:max-content;padding:5px 7px;padding-inline-start:16px;' +
      'border:1px solid #e5c17a;border-radius:32px;background:#211d16;color:#ffe2a3;' +
      'font:600 14px/1.5 Cairo,system-ui,sans-serif;box-shadow:0 4px 18px #0003';
    const label = document.createElement('span');
    label.style.cssText = 'text-align:center;overflow-wrap:anywhere';
    const link = document.createElement('a');
    const updateUrl = releaseLink(cached.tag, cached.url);
    // Keep the URL off the element so middle-click and context menus cannot skip the PIN.
    link.setAttribute('role', 'button');
    link.tabIndex = 0;
    link.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); link.click(); }
    });
    link.addEventListener('click', function (ev) {
      ev.preventDefault();
      const app = window.__ISLAMIC_APP__;
      if (!app || !app.v54 || !app.v54.guardSafeMode) return;
      app.v54.guardSafeMode(function () {
        if (window.TvBridge && window.TvBridge.openExternalUrl) return window.TvBridge.openExternalUrl(updateUrl);
        if (window.__TAURI__ || window.__TAURI_INTERNALS__) return false;
        if (window.IslamicAndroid) return window.IslamicAndroid.openExternalUrl(updateUrl);
        return window.open(updateUrl, '_blank', 'noopener,noreferrer');
      });
    });
    link.style.cssText = 'display:flex;align-items:center;text-align:center;padding:3px 12px;min-height:38px;' +
      'background:#f5d48f;color:#211d16;font:inherit;font-weight:700;text-decoration:none;border-radius:24px';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.style.cssText = 'flex:none;width:40px;height:40px;padding:0;border:0;border-radius:50%;' +
      'background:transparent;color:#ffe2a3;font:24px/1 system-ui;cursor:pointer';
    close.addEventListener('click', () => dismiss(cached.tag));
    function localize() {
      const ar = /^ar\b/i.test(root.lang);
      bar.dir = ar ? 'rtl' : 'ltr';
      bar.lang = ar ? 'ar' : 'en';
      label.textContent = (ar ? 'إصدار جديد ' : 'New version ') + '\u2066' + cached.tag + '\u2069';
      link.textContent = ar ? 'تحميل التحديث' : 'Download Update';
      close.setAttribute('aria-label', ar ? 'ذكّرني بعد أسبوع' : 'Remind me in seven days');
    }
    localize();
    bar.append(label, link, close);
    document.body.appendChild(bar);
    if (window.MutationObserver) {
      observer = new MutationObserver(localize);
      observer.observe(root, { attributes: true, attributeFilter: ['lang'] });
    }
  }

  async function refresh(cached) {
    // Reserve the day before fetching so offline new tabs and failed requests are throttled too.
    const record = Object.assign({}, cached, { checkedAt: Date.now() });
    save(record);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', {
        signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
        redirect: 'error'
      });
      if (!response.ok) throw new Error('Release unavailable');
      const release = await response.json();
      if (release.draft || release.prerelease || !version.test(release.tag_name)) throw new Error('Invalid tag');
      const tag = release.tag_name, pattern = assetPattern();
      const asset = pattern && Array.isArray(release.assets) && release.assets.find(a => pattern.test(a.name));
      const previous = getCached();
      save({ checkedAt: record.checkedAt, tag, url: releaseLink(tag, asset && asset.browser_download_url),
        ota_snooze_until: previous && previous.tag === tag ? Number(previous.ota_snooze_until) || 0 : 0 });
    } catch (_) { /* Offline: keep the last known release and dismissal. */ }
    finally { clearTimeout(timer); }
    return getCached();
  }

  async function checkNow(force) {
    if (excluded()) return null;
    const cached = getCached();
    const age = cached ? Date.now() - cached.checkedAt : Infinity;
    if (!pending && (force === true || age < 0 || age >= day)) {
      pending = refresh(cached).finally(() => { pending = null; });
    }
    const record = pending ? await pending : cached;
    render(record);
    return record;
  }

  function start() {
    if (excluded() || window.__ISLAMIC_OTA__) return;
    window.__ISLAMIC_OTA__ = { checkNow, getCached, dismiss };
    window.addEventListener('storage', event => {
      if (event.key === key) render(getCached());
    });
    checkNow();
    setInterval(() => checkNow(), day);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
