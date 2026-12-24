/* Mobile installation and offline library controls. desktop-modes.js registers sw.js. */
(function () {
  'use strict';

  const root = document.documentElement;
  const stage = document.getElementById('stage');
  const home = document.getElementById('room-home');
  const standalone = matchMedia('(display-mode: standalone)');
  const excluded = '.mode-desktop, .mode-wallpaper, .mode-newtab';
  const isStandalone = !!(standalone.matches || navigator.standalone);
  if (!stage || !home || document.body.matches(excluded) || root.matches(excluded) ||
      (window.TvBridge && window.TvBridge.isTvEnvironment && window.TvBridge.isTvEnvironment())) return;

  const sw = navigator.serviceWorker;
  let offlineAssets;
  if (sw) {
    // A newly activated worker owns a different cache. Keep the user's reading position.
    sw.addEventListener('controllerchange', () => { offlineAssets = null; });
  }

  async function activeAssets() {
    if (!sw || !window.caches) throw new Error('Offline storage requires HTTPS and a service worker.');
    if (offlineAssets) return offlineAssets;
    const worker = sw.controller;
    if (!worker) throw new Error('Offline storage is not ready yet.');
    const channel = new MessageChannel();
    try {
      const assets = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Offline worker did not respond.')), 4000);
        channel.port1.onmessage = event => {
          clearTimeout(timer);
          resolve(event.data);
        };
        worker.postMessage('itv:offline-assets', [channel.port2]);
      });
      if (!assets.name.startsWith('islamic-tv-pwa-') || !Array.isArray(assets.files)) {
        throw new Error('Invalid offline cache.');
      }
      if (worker !== sw.controller) return activeAssets();
      offlineAssets = assets;
      return assets;
    } finally {
      channel.port1.close();
    }
  }

  // The worker supplies the exact packaged book, manifest and font paths.
  // Repair evicted files without re-downloading the complete library.
  async function cacheLibraryOffline(onProgress) {
    const { name, files } = await activeAssets();
    const cache = await caches.open(name);
    let done = 0;
    for (const file of files) {
      const url = new URL(file, document.baseURI);
      if (url.origin !== location.origin) throw new Error('Invalid offline asset URL.');
      const cached = await cache.match(url);
      if (!cached || !cached.ok || !(await cached.blob()).size) {
        const response = await fetch(url, { mode: 'same-origin', cache: 'no-cache' });
        if (!response.ok || !(await response.clone().blob()).size) throw new Error('Missing ' + file);
        await cache.put(url, response);
      }
      done++;
      if (typeof onProgress === 'function') onProgress(done, files.length, file);
    }
    return getOfflineStatus();
  }

  async function getOfflineStatus() {
    if (!sw || !window.caches || !sw.controller) return { count: 0, mb: 0 };
    const { name } = await activeAssets();
    const cache = await caches.open(name);
    let count = 0, bytes = 0;
    for (const key of await cache.keys()) {
      const response = await cache.match(key);
      if (!response) continue;
      bytes += Number(response.headers.get('content-length')) || (await response.blob()).size;
      count++;
    }
    return { count, mb: Math.round(bytes / 1048576 * 100) / 100 };
  }

  const ua = navigator.userAgent;
  const appleDevice = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const safari = appleDevice && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//.test(ua);
  const mobile = appleDevice || /Android|Mobile/.test(ua) || matchMedia('(pointer: coarse) and (max-width: 1024px)').matches;
  const dismissalKey = 'itv.pwa.dismissedAt';
  const fortnight = 14 * 86400000;
  let dismissed = false;
  let installed = false;
  let ready = false;
  let deferred = null;
  let sheet = null;
  try {
    const age = Date.now() - Number(localStorage.getItem(dismissalKey));
    dismissed = age >= 0 && age < fortnight;
  } catch (_) { /* Private browsing can disable storage. */ }

  const copy = {
    ar: {
      name: 'الواجهة الإسلامية', install: 'تثبيت', close: 'إغلاق', title: 'تثبيت الواجهة الإسلامية',
      share: 'اضغط على «مشاركة» ⬆︎', add: 'اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».'
    },
    en: {
      name: 'Islamic TV OS', install: 'Install', close: 'Close', title: 'Install Islamic TV OS',
      share: 'Tap Share ⬆︎', add: 'Choose “Add to Home Screen”, then tap “Add”.'
    }
  };

  function element(tag, text) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    return node;
  }

  function button(text, action) {
    const node = element('button', text);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function localize(node) {
    const arabic = /^ar(-|$)/i.test(root.lang);
    node.lang = arabic ? 'ar' : 'en';
    node.dir = arabic ? 'rtl' : 'ltr';
    return copy[node.lang];
  }

  const bar = element('aside');
  bar.className = bar.id = 'pwa-install-bar';
  const name = element('strong');
  const install = button('', triggerInstall);
  const close = button('×', dismiss);
  bar.append(name, install, close);

  function dismiss() {
    dismissed = true;
    bar.remove();
    try { localStorage.setItem(dismissalKey, String(Date.now())); } catch (_) {}
  }

  function render() {
    if (!ready || installed || standalone.matches || navigator.standalone || dismissed || (!safari && !deferred) ||
        stage.dataset.room !== 'home' || document.body.classList.contains('force-tv-view')) {
      bar.remove();
      return;
    }
    const labels = localize(bar);
    bar.setAttribute('aria-label', labels.title);
    name.textContent = labels.name;
    install.textContent = labels.install;
    close.setAttribute('aria-label', labels.close);
    if (stage.classList.contains('is-mobile-portrait')) {
      if (bar.parentNode !== home) home.prepend(bar);
    } else {
      // Larger tablets can have a band of empty space above the scaled TV stage.
      if (bar.parentNode !== document.body) document.body.append(bar);
      if (bar.offsetTop + bar.offsetHeight > stage.getBoundingClientRect().top) bar.remove();
    }
  }

  function showInstructions() {
    if (sheet) return;
    sheet = element('dialog');
    sheet.className = 'pwa-ios-sheet';
    const labels = localize(sheet);
    const title = element('h2', labels.title);
    title.id = 'pwa-ios-title';
    sheet.setAttribute('aria-labelledby', title.id);
    const steps = element('ol');
    steps.append(element('li', labels.share), element('li', labels.add));
    const finish = () => {
      sheet.remove();
      sheet = null;
      dismiss();
    };
    const hide = () => sheet.close ? sheet.close() : finish();
    sheet.append(title, steps, button(labels.close, hide));
    sheet.addEventListener('close', finish, { once: true });
    document.body.append(sheet);
    if (sheet.showModal) sheet.showModal();
    else {
      sheet.setAttribute('open', '');
      sheet.setAttribute('role', 'dialog');
      sheet.querySelector('button').focus();
    }
  }

  async function triggerInstall() {
    if (installed || standalone.matches || navigator.standalone) return false;
    if (safari) {
      showInstructions();
      return true;
    }
    if (!deferred) return false;
    const prompt = deferred;
    deferred = null;
    bar.remove();
    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome === 'dismissed') dismiss();
      return choice.outcome === 'accepted';
    } catch (_) {
      return false;
    }
  }

  window.__ISLAMIC_PWA__ = { cacheLibraryOffline, getOfflineStatus, triggerInstall };
  if (isStandalone || !mobile) return;
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    deferred = event;
    render();
  });
  window.addEventListener('appinstalled', () => {
    installed = true;
    deferred = null;
    bar.remove();
  });
  // Preserve native button activation and Escape inside the TV keyboard handler.
  window.addEventListener('keydown', event => {
    if (bar.contains(event.target) || (sheet && sheet.contains(event.target))) event.stopPropagation();
  }, true);
  const changes = new MutationObserver(render);
  changes.observe(root, { attributes: true, attributeFilter: ['lang'] });
  changes.observe(stage, { attributes: true, attributeFilter: ['class', 'data-room'] });
  window.addEventListener('resize', render);
  setTimeout(() => { ready = true; render(); }, 3000);
})();
