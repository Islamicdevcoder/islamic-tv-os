// Shared by the desktop, new-tab and standalone builds. No remote scripts or HTML.
(function () {
  'use strict';

  var root = document.documentElement;
  var repo = 'Islamicdevcoder/islamic-tv-os';
  var releases = 'https://github.com/' + repo + '/releases/';
  var key = 'itv.ota.cache';
  var day = 86400000;
  var version = /^v?(\d+)\.(\d+)\.(\d+)(?:\+[\w.-]+)?$/i;
  var memory = null, pending = null, observer, storageUnavailable = false;

  // Desktop in-app updater state (only used when running inside Tauri).
  var desktopInfo = null;
  var desktopInfoPromise = null;
  var desktopState = {
    phase: 'idle', // idle | checking | offer | downloading | verifying | waiting | installing | failed | checkFailed | upToDate
    tag: '',
    url: '',
    percent: null,
    errorKind: '',
    adhanNotice: false
  };
  var adhanPlaying = false;
  var adhanTimer = null;
  var progressListening = false;

  function isAndroidPhone() {
    return !!(window.IslamicAndroid && typeof window.IslamicAndroid === 'object');
  }

  function hasTauri() {
    return !isAndroidPhone() && !!(window.__TAURI__ && window.__TAURI__.core &&
      typeof window.__TAURI__.core.invoke === 'function');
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

  function currentVersion() {
    if (desktopInfo && desktopInfo.version) return desktopInfo.version;
    return root.dataset.appVersion || '6.5.0';
  }

  function newer(tag) {
    var latest = version.exec(tag), current = version.exec(currentVersion());
    if (!latest || !current) return false;
    for (var i = 1; i <= 3; i++) {
      var diff = Number(latest[i]) - Number(current[i]);
      if (diff) return diff > 0;
    }
    return false;
  }

  function i18nText(k, fallbackEn, fallbackAr) {
    var I = window.IslamicI18n;
    if (I && typeof I.t === 'function') {
      var v = I.t(k);
      if (v && v !== k) return v;
    }
    var ar = /^ar\b/i.test(root.lang);
    return ar ? (fallbackAr || fallbackEn) : fallbackEn;
  }

  function isRtl() {
    if (root.dir) return root.dir === 'rtl';
    return /^(ar|ur|fa)\b/i.test(root.lang || '');
  }

  function isAdhanActive() {
    if (adhanPlaying) return true;
    try {
      var ae = window.AudioEngine;
      if (ae && typeof ae.getState === 'function') {
        var st = ae.getState();
        if (st && st.active && /^(adhan|adhanPreview|eid)$/.test(st.mode || '')) return true;
      }
    } catch (_) {}
    return false;
  }

  /** An adhan is playing, or one is due before a restart would be over. */
  function adhanClose() {
    if (isAdhanActive()) return true;
    try {
      // After sleep the app still starts an adhan up to 65 seconds late.
      var app = window.__ISLAMIC_APP__, now = Date.now(), day = app.v53.schedule(now);
      var names = ['fajr', '', 'dhuhr', 'asr', 'maghrib', 'isha'];
      return day.Tm.concat(day.T0, day.T1).some(function (t, i) {
        var name = names[i % 6];
        return name && t > now - 70000 && t < now + 120000 && app.phone.adhanInfo(name, t).mode !== 'off';
      });
    } catch (_) { return false; }
  }

  function busy() {
    return ['downloading', 'verifying', 'waiting', 'installing'].indexOf(desktopState.phase) >= 0;
  }

  function whenQuiet() {
    return new Promise(function (resolve) {
      (function look() {
        if (!adhanClose()) { resolve(); return; }
        if (desktopState.phase !== 'waiting') {
          desktopState.phase = 'waiting';
          render(getCached());
          syncSettingsRow();
        }
        setTimeout(look, 2000);
      })();
    });
  }

  function getCached() {
    if (storageUnavailable) return memory && Object.assign({}, memory);
    try {
      var value = JSON.parse(localStorage.getItem(key));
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
      var platform = (navigator.userAgentData && navigator.userAgentData.platform) ||
        navigator.platform || navigator.userAgent;
      if (/^win|windows/i.test(platform)) return /-setup\.exe$/i;
      if (/mac/i.test(platform)) return /\.dmg$/i;
      if (/linux/i.test(platform)) return /\.AppImage$/i;
    }
    return null;
  }

  // Revalidate persisted links before assigning href. Only this release's downloads are eligible.
  function releaseLink(tag, value) {
    var fallback = tag ? (releases + 'tag/' + tag) : releases;
    if (!value) return fallback;
    try {
      var url = new URL(value);
      var prefix = releases + 'download/' + tag + '/';
      if (url.href.startsWith(prefix) && !url.search && !url.hash &&
          /^[^/]+$/.test(url.href.slice(prefix.length))) return url.href;
    } catch (_) { /* No matching installer. */ }
    return fallback;
  }

  function openDownloadUrl(url) {
    var app = window.__ISLAMIC_APP__;
    if (!app || !app.v54 || !app.v54.guardSafeMode) return;
    app.v54.guardSafeMode(function () {
      if (window.TvBridge && window.TvBridge.openExternalUrl) return window.TvBridge.openExternalUrl(url);
      if (window.__TAURI__ || window.__TAURI_INTERNALS__) return false;
      if (window.IslamicAndroid) return window.IslamicAndroid.openExternalUrl(url);
      return window.open(url, '_blank', 'noopener,noreferrer');
    });
  }

  function dismiss(tag) {
    if (busy()) return;
    var cached = getCached();
    if (cached && cached.tag === tag) {
      cached.ota_snooze_until = Date.now() + 7 * day;
      save(cached);
    }
    if (desktopState.phase === 'failed') {
      desktopState.phase = 'offer';
      desktopState.errorKind = '';
    }
    desktopState.adhanNotice = false;
    render(getCached());
    syncSettingsRow();
  }

  function errorMessage(kind) {
    if (kind === 'signature') return i18nText('dtUpdateSigFail', 'Update signature check failed', 'فشل التحقق من توقيع التحديث');
    if (kind === 'network') return i18nText('dtUpdateNetFail', 'Update failed — check your connection', 'تعذّر الاتصال بالتحديث');
    return i18nText('dtUpdateFail', 'Update failed', 'تعذّر التحديث');
  }

  function classifyErrorString(err) {
    var s = String(err || '');
    if (s.indexOf('signature:') === 0) return 'signature';
    if (s.indexOf('network:') === 0) return 'network';
    if (s.indexOf('cancelled:') === 0) return 'cancelled';
    if (s.indexOf('server:') === 0) return 'server';
    return 'install';
  }

  function ensureDesktopInfo() {
    if (!hasTauri()) return Promise.resolve(null);
    if (desktopInfo) return Promise.resolve(desktopInfo);
    if (!desktopInfoPromise) {
      desktopInfoPromise = Promise.resolve(window.__TAURI__.core.invoke('desktop_update_info'))
        .then(function (info) {
          if (info && typeof info === 'object') desktopInfo = info;
          syncSettingsRow();
          return desktopInfo;
        })
        .catch(function () { return null; });
    }
    return desktopInfoPromise;
  }

  function ensureProgressListener() {
    if (progressListening || !hasTauri() || !window.__TAURI__.event ||
        typeof window.__TAURI__.event.listen !== 'function') return;
    progressListening = true;
    window.__TAURI__.event.listen('desktop:update-progress', function (ev) {
      var p = ev && ev.payload;
      if (!p) return;
      if (p.stage === 'downloading' || p.stage === 'verifying' || p.stage === 'installing') {
        desktopState.phase = p.stage;
        desktopState.percent = typeof p.percent === 'number' ? p.percent : null;
        render(getCached());
        syncSettingsRow();
      }
    }).catch(function () {});
  }

  function startDesktopInstall() {
    if (!hasTauri() || !desktopInfo || !desktopInfo.supported) return;
    if (busy()) return;
    if (isAdhanActive()) {
      desktopState.adhanNotice = true;
      render(getCached());
      syncSettingsRow();
      return;
    }
    var app = window.__ISLAMIC_APP__;
    var run = function () {
      if (isAdhanActive()) {
        desktopState.adhanNotice = true;
        render(getCached());
        syncSettingsRow();
        return;
      }
      desktopState.adhanNotice = false;
      desktopState.errorKind = '';
      desktopState.phase = 'downloading';
      desktopState.percent = 0;
      ensureProgressListener();
      render(getCached());
      syncSettingsRow();
      // The download can take minutes, so an adhan may have started since the press. Installing ends the app.
      window.__TAURI__.core.invoke('download_app_update').then(whenQuiet).then(function () {
        desktopState.phase = 'installing';
        render(getCached());
        syncSettingsRow();
        return window.__TAURI__.core.invoke('install_app_update');
      }).catch(function (err) {
        var kind = classifyErrorString(err);
        if (kind === 'cancelled') {
          desktopState.phase = 'offer';
          desktopState.errorKind = '';
        } else {
          desktopState.phase = 'failed';
          desktopState.errorKind = kind;
        }
        desktopState.percent = null;
        render(getCached());
        syncSettingsRow();
      });
    };
    if (app && app.v54 && typeof app.v54.guardSafeMode === 'function') {
      app.v54.guardSafeMode(run);
    } else {
      run();
    }
  }

  function render(cached) {
    var old = document.getElementById('ota-update-bar');
    if (observer) observer.disconnect();
    if (old) old.remove();
    if (excluded()) return;

    var inApp = !!(hasTauri() && desktopInfo && desktopInfo.supported);
    var activeInstall = inApp && busy();
    var failedInstall = inApp && desktopState.phase === 'failed';
    var tag = (inApp && desktopState.tag) || (cached && typeof cached.tag === 'string' ? cached.tag : '');

    if (!activeInstall && !failedInstall) {
      if (!tag || !newer(tag)) return;
      if (cached && cached.tag === tag && cached.ota_snooze_until > Date.now()) return;
      if (inApp && isAdhanActive() && !desktopState.adhanNotice) return;
    }

    var bar = document.createElement('aside');
    bar.id = 'ota-update-bar';
    bar.setAttribute('aria-live', 'polite');
    // Opaque foreground/background pairs keep contrast independent of wallpaper and theme.
    bar.style.cssText = 'position:fixed;z-index:10000;top:calc(env(safe-area-inset-top,0px) + 12px);' +
      'left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:6px;box-sizing:border-box;' +
      'max-width:calc(100vw - 20px);width:max-content;padding:5px 7px;padding-inline-start:16px;' +
      'border:1px solid #e5c17a;border-radius:32px;background:#211d16;color:#ffe2a3;' +
      'font:600 14px/1.5 Cairo,system-ui,sans-serif;box-shadow:0 4px 18px #0003';

    var label = document.createElement('span');
    label.className = 'ota-label';
    label.style.cssText = 'text-align:center;overflow-wrap:anywhere';

    var updateUrl = releaseLink(tag, (cached && cached.url) || desktopState.url);

    var primary = document.createElement(inApp ? 'button' : 'a');
    primary.className = 'ota-btn';
    primary.style.cssText = 'display:flex;align-items:center;text-align:center;padding:3px 12px;min-height:38px;' +
      'background:#f5d48f;color:#211d16;font:inherit;font-weight:700;text-decoration:none;border-radius:24px';

    if (inApp) {
      primary.type = 'button';
      primary.addEventListener('click', function (ev) {
        ev.preventDefault();
        startDesktopInstall();
      });
    } else {
      // Keep the URL off the element so middle-click and context menus cannot skip the PIN.
      primary.setAttribute('role', 'button');
      primary.tabIndex = 0;
      primary.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); primary.click(); }
      });
      primary.addEventListener('click', function (ev) {
        ev.preventDefault();
        openDownloadUrl(updateUrl);
      });
    }

    var secondary = null;
    if (failedInstall) {
      secondary = document.createElement('a');
      secondary.className = 'ota-btn ota-btn-ghost';
      secondary.setAttribute('role', 'button');
      secondary.tabIndex = 0;
      secondary.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); secondary.click(); }
      });
      secondary.addEventListener('click', function (ev) {
        ev.preventDefault();
        openDownloadUrl(updateUrl);
      });
    }

    var progressWrap = null, progressFill = null;
    if (activeInstall) {
      progressWrap = document.createElement('span');
      progressWrap.className = 'ota-progress';
      progressWrap.setAttribute('role', 'progressbar');
      progressWrap.setAttribute('aria-valuemin', '0');
      progressWrap.setAttribute('aria-valuemax', '100');
      progressFill = document.createElement('span');
      progressFill.className = 'ota-progress-fill';
      progressWrap.appendChild(progressFill);
    }

    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.style.cssText = 'flex:none;width:40px;height:40px;padding:0;border:0;border-radius:50%;' +
      'background:transparent;color:#ffe2a3;font:24px/1 system-ui;cursor:pointer';
    close.addEventListener('click', function () { dismiss(tag); });

    function localize() {
      var rtl = isRtl();
      bar.dir = rtl ? 'rtl' : 'ltr';
      bar.lang = root.lang || (rtl ? 'ar' : 'en');
      if (activeInstall) {
        var pct = desktopState.percent;
        if (desktopState.phase === 'verifying') {
          label.textContent = i18nText('dtVerifyingUpdate', 'Verifying…', 'جارٍ التحقق من التوقيع…');
        } else if (desktopState.phase === 'installing') {
          label.textContent = i18nText('dtInstallingUpdate', 'Installing…', 'جارٍ التثبيت…');
        } else if (desktopState.phase === 'waiting') {
          label.textContent = i18nText('dtUpdateWaitAdhan', 'Wait until the Adhan finishes', 'انتظر حتى ينتهي الأذان');
        } else {
          var base = i18nText('dtUpdatingTo', 'Updating…', 'جارٍ التحديث…');
          label.textContent = typeof pct === 'number' ? (base + ' \u2066' + pct + '%\u2069') : base;
        }
        if (progressWrap && progressFill) {
          var indeterminate = desktopState.phase !== 'downloading' || typeof pct !== 'number';
          progressWrap.classList.toggle('is-indeterminate', indeterminate);
          if (!indeterminate) {
            progressFill.style.width = pct + '%';
            progressWrap.setAttribute('aria-valuenow', String(pct));
          } else {
            progressFill.style.width = '';
            progressWrap.removeAttribute('aria-valuenow');
          }
        }
      } else if (failedInstall) {
        label.textContent = errorMessage(desktopState.errorKind);
        primary.textContent = i18nText('dtRetry', 'Retry', 'إعادة المحاولة');
        if (secondary) secondary.textContent = i18nText('dtManualDownload', 'Download', 'تحميل');
      } else if (desktopState.adhanNotice) {
        label.textContent = i18nText('dtUpdateWaitAdhan', 'Wait until the Adhan finishes', 'انتظر حتى ينتهي الأذان');
        primary.textContent = i18nText('dtUpdateNow', 'Update now', 'حدّث الآن');
      } else {
        label.textContent = i18nText('dtNewVersion', 'New version', 'إصدار جديد') + ' \u2066' + tag + '\u2069';
        primary.textContent = inApp
          ? i18nText('dtUpdateNow', 'Update now', 'حدّث الآن')
          : i18nText('dtDownloadUpdate', 'Download Update', 'تحميل التحديث');
      }
      close.setAttribute('aria-label', i18nText('dtUpdateSnooze', 'Remind me in seven days', 'ذكّرني بعد أسبوع'));
    }
    localize();

    if (activeInstall) {
      bar.classList.add('is-progress');
      bar.append(label, progressWrap);
    } else if (failedInstall) {
      bar.append(label, primary, secondary, close);
    } else {
      bar.append(label, primary, close);
    }
    document.body.appendChild(bar);
    if (window.MutationObserver) {
      observer = new MutationObserver(localize);
      observer.observe(root, { attributes: true, attributeFilter: ['lang', 'dir'] });
    }
  }

  function syncSettingsRow() {
    var wrap = document.getElementById('set-updates');
    if (!wrap) return;
    var verEl = wrap.querySelector('.dt-upd-ver');
    var statusEl = wrap.querySelector('.dt-upd-status');
    var checkBtn = wrap.querySelector('[data-action="otaCheck"]');
    var actBtn = wrap.querySelector('[data-action="otaInstall"]');
    var rowLabel = wrap.parentNode && wrap.parentNode.querySelector('.set-label');
    if (rowLabel) rowLabel.textContent = i18nText('dtUpdates', 'Updates', 'التحديثات');
    if (verEl) verEl.textContent = '\u2066v' + currentVersion() + '\u2069';

    var inApp = !!(desktopInfo && desktopInfo.supported);
    var cached = getCached();
    var tag = (inApp && desktopState.tag) || (cached && typeof cached.tag === 'string' ? cached.tag : '');
    var hasNew = !!(tag && newer(tag));
    var working = desktopState.phase === 'checking' || busy();

    if (checkBtn) {
      checkBtn.disabled = working;
      checkBtn.textContent = desktopState.phase === 'checking'
        ? i18nText('dtCheckingUpdates', 'Checking…', 'جارٍ التحقق…')
        : i18nText('dtCheckUpdates', 'Check for updates', 'التحقق من التحديثات');
    }

    if (statusEl) {
      statusEl.classList.remove('is-err');
      if (desktopState.phase === 'checking') {
        statusEl.textContent = i18nText('dtCheckingUpdates', 'Checking…', 'جارٍ التحقق…');
      } else if (desktopState.phase === 'downloading') {
        var pct = desktopState.percent;
        statusEl.textContent = i18nText('dtUpdatingTo', 'Updating…', 'جارٍ التحديث…') +
          (typeof pct === 'number' ? (' \u2066' + pct + '%\u2069') : '');
      } else if (desktopState.phase === 'verifying') {
        statusEl.textContent = i18nText('dtVerifyingUpdate', 'Verifying…', 'جارٍ التحقق من التوقيع…');
      } else if (desktopState.phase === 'installing') {
        statusEl.textContent = i18nText('dtInstallingUpdate', 'Installing…', 'جارٍ التثبيت…');
      } else if (desktopState.phase === 'waiting') {
        statusEl.textContent = i18nText('dtUpdateWaitAdhan', 'Wait until the Adhan finishes', 'انتظر حتى ينتهي الأذان');
      } else if (desktopState.phase === 'failed' || desktopState.phase === 'checkFailed') {
        statusEl.classList.add('is-err');
        statusEl.textContent = errorMessage(desktopState.errorKind);
      } else if (desktopState.adhanNotice) {
        statusEl.textContent = i18nText('dtUpdateWaitAdhan', 'Wait until the Adhan finishes', 'انتظر حتى ينتهي الأذان');
      } else if (hasNew) {
        statusEl.textContent = i18nText('dtNewVersion', 'New version', 'إصدار جديد') + ' \u2066' + tag + '\u2069';
      } else if (desktopState.phase === 'upToDate') {
        statusEl.textContent = i18nText('dtUpToDate', 'Up to date', 'أنت على أحدث إصدار');
      } else {
        statusEl.textContent = '';
      }
    }

    if (actBtn) {
      actBtn.hidden = !hasNew || working;
      actBtn.disabled = working;
      if (hasNew) {
        actBtn.textContent = inApp
          ? (desktopState.phase === 'failed'
              ? i18nText('dtRetry', 'Retry', 'إعادة المحاولة')
              : i18nText('dtUpdateNow', 'Update now', 'حدّث الآن'))
          : i18nText('dtDownloadUpdate', 'Download Update', 'تحميل التحديث');
      }
    }
  }

  function mountSettingsRow() {
    if (!hasTauri()) return;
    var body = document.getElementById('settings-body');
    if (!body) return;
    var grid = body.querySelector('.set-grid');
    if (!grid || grid.querySelector('#set-updates')) {
      syncSettingsRow();
      return;
    }
    var row = document.createElement('div');
    row.className = 'set-row wide';
    var lbl = document.createElement('div');
    lbl.className = 'set-label';
    var ctrls = document.createElement('div');
    ctrls.className = 'set-controls';
    ctrls.id = 'set-updates';

    var meta = document.createElement('span');
    meta.className = 'dt-upd-meta';
    var ver = document.createElement('b');
    ver.className = 'dt-upd-ver';
    var st = document.createElement('span');
    st.className = 'dt-upd-status';
    meta.append(ver, st);

    var checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'set-btn';
    checkBtn.setAttribute('data-focusable', '');
    checkBtn.dataset.zone = 'set';
    checkBtn.dataset.action = 'otaCheck';

    var actBtn = document.createElement('button');
    actBtn.type = 'button';
    actBtn.className = 'set-btn';
    actBtn.setAttribute('data-focusable', '');
    actBtn.dataset.zone = 'set';
    actBtn.dataset.action = 'otaInstall';
    actBtn.hidden = true;

    ctrls.append(meta, checkBtn, actBtn);
    row.append(lbl, ctrls);
    grid.appendChild(row);
    syncSettingsRow();
    var app = window.__ISLAMIC_APP__;
    if (app && app.v53 && typeof app.v53.invalidateFocus === 'function') app.v53.invalidateFocus();
  }

  function initDesktopSettingsRow() {
    if (!hasTauri() || !window.MutationObserver) return;
    var body = document.getElementById('settings-body');
    // Registered actions answer the mouse, the keyboard and a remote alike.
    var app = window.__ISLAMIC_APP__;
    if (app && app.v53) app.v53.registerActions({
      otaCheck: function () { checkNow(true); },
      otaInstall: function () {
        if (desktopInfo && desktopInfo.supported) { startDesktopInstall(); return; }
        var cached = getCached();
        openDownloadUrl(releaseLink((cached && cached.tag) || '', cached && cached.url));
      }
    });
    if (body) {
      new MutationObserver(mountSettingsRow).observe(body, { childList: true });
      mountSettingsRow();
    }
    new MutationObserver(syncSettingsRow).observe(root, { attributes: true, attributeFilter: ['lang', 'dir'] });
  }

  async function refreshGitHub(cached, manual) {
    // Reserve the day before fetching so offline new tabs and failed requests are throttled too.
    var record = Object.assign({}, cached, { checkedAt: Date.now() });
    save(record);
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, 10000);
    try {
      var response = await fetch('https://api.github.com/repos/' + repo + '/releases/latest', {
        signal: controller.signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
        redirect: 'error'
      });
      if (!response.ok) throw new Error('Release unavailable');
      var release = await response.json();
      if (release.draft || release.prerelease || !version.test(release.tag_name)) throw new Error('Invalid tag');
      var tag = release.tag_name, pattern = assetPattern();
      var asset = pattern && Array.isArray(release.assets) && release.assets.find(function (a) { return pattern.test(a.name); });
      var previous = getCached();
      var snooze = !manual && previous && previous.tag === tag ? (Number(previous.ota_snooze_until) || 0) : 0;
      save({ checkedAt: record.checkedAt, tag: tag, url: releaseLink(tag, asset && asset.browser_download_url),
        ota_snooze_until: snooze });
      if (hasTauri()) {
        desktopState.phase = newer(tag) ? 'offer' : 'upToDate';
        desktopState.tag = newer(tag) ? tag : '';
        desktopState.errorKind = '';
      }
    } catch (_) {
      if (hasTauri() && manual) {
        desktopState.phase = 'checkFailed';
        desktopState.errorKind = 'network';
      }
    } finally { clearTimeout(timer); }
    return getCached();
  }

  async function refreshDesktop(cached, manual) {
    var info = await ensureDesktopInfo();
    if (!info || !info.supported) {
      return refreshGitHub(cached, manual);
    }
    var checkedAt = Date.now();
    save(Object.assign({}, cached, { checkedAt: checkedAt }));
    try {
      var res = await window.__TAURI__.core.invoke('check_app_update');
      if (busy()) return getCached(); // an update started meanwhile
      if (res && res.supported === false) {
        desktopInfo = Object.assign({}, desktopInfo, { supported: false });
        return refreshGitHub(cached, manual);
      }
      if (res && res.available && res.version && newer(res.version)) {
        var tag = /^v/i.test(res.version) ? res.version : ('v' + res.version);
        var url = releases + 'tag/' + tag;
        var previous = getCached();
        var snooze = !manual && previous && previous.tag === tag ? (Number(previous.ota_snooze_until) || 0) : 0;
        desktopState.phase = 'offer';
        desktopState.tag = tag;
        desktopState.url = url;
        desktopState.errorKind = '';
        desktopState.adhanNotice = false;
        save({ checkedAt: checkedAt, tag: tag, url: url, ota_snooze_until: snooze });
      } else {
        var cur = 'v' + ((res && res.currentVersion) || currentVersion());
        desktopState.phase = 'upToDate';
        desktopState.tag = '';
        desktopState.url = '';
        desktopState.errorKind = '';
        desktopState.adhanNotice = false;
        save({ checkedAt: checkedAt, tag: cur, url: releases, ota_snooze_until: 0 });
      }
    } catch (err) {
      var kind = classifyErrorString(err);
      // GitHub answered but the update file is missing: the release page still says whether there is a newer version.
      if (kind === 'server' && !busy()) return refreshGitHub(getCached(), manual);
      if (manual && !busy()) {
        desktopState.phase = 'checkFailed';
        desktopState.errorKind = kind;
      }
    }
    return getCached();
  }

  async function checkNow(force) {
    if (excluded()) return null;
    if (hasTauri() && busy()) return getCached();
    var cached = getCached();
    var age = cached ? Date.now() - cached.checkedAt : Infinity;
    var manual = force === true;
    if (!pending && (manual || age < 0 || age >= day)) {
      if (hasTauri() && manual) {
        desktopState.phase = 'checking';
        desktopState.errorKind = '';
        syncSettingsRow();
      }
      pending = (hasTauri() ? refreshDesktop(cached, manual) : refreshGitHub(cached, manual))
        .finally(function () { pending = null; });
    }
    var record = pending ? await pending : cached;
    render(record);
    syncSettingsRow();
    return record;
  }

  function start() {
    if (excluded() || window.__ISLAMIC_OTA__) return;
    window.__ISLAMIC_OTA__ = {
      checkNow: checkNow,
      getCached: getCached,
      dismiss: dismiss,
      installNow: startDesktopInstall,
      getState: function () { return Object.assign({}, desktopState, { info: desktopInfo }); }
    };
    window.addEventListener('storage', function (event) {
      if (event.key === key) {
        render(getCached());
        syncSettingsRow();
      }
    });
    window.addEventListener('islamic:adhan', function () {
      adhanPlaying = true;
      clearTimeout(adhanTimer);
      adhanTimer = setTimeout(function () { adhanPlaying = false; render(getCached()); }, 300000);
    });
    window.addEventListener('itv:adhan-ended', function () {
      adhanPlaying = false;
      clearTimeout(adhanTimer);
      desktopState.adhanNotice = false;
      render(getCached());
      syncSettingsRow();
    });
    if (hasTauri()) {
      ensureProgressListener();
      ensureDesktopInfo().then(function () {
        initDesktopSettingsRow();
        checkNow();
      });
    } else {
      checkNow();
    }
    setInterval(function () { checkNow(); }, day);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
