/**
 * Islamic TV · qibla-screen.js (v6.1) — the full-screen Qibla compass.
 *
 * A large engraved dial with the Qibla bearing for the configured city (Prayer.qiblaInfo through
 * window.__ISLAMIC_APP__.v53.qibla()), the great-circle distance to the Kaaba and two plain steps for a
 * room without a compass. The TV needs no sensor: the dial is drawn north-up. On a phone that exposes an
 * absolute compass heading the dial card turns with the device, so the Kaaba marker points at the real
 * direction.
 *
 * Opens from: Home header pill, Settings → Qibla direction, and the #qibla link.
 * Markup: #qibla-modal in index.html · Styles: css/v61-polish.css (section 6), themed by the 5 themes.
 * Strings: i18n.js carries qibla.* once translated; the Arabic + English table below is the fallback.
 * Page code on LG webOS: ES2017 at most, no optional chaining / nullish coalescing.
 */
(function () {
  'use strict';

  var APP = window.__ISLAMIC_APP__ || null;
  var API = APP && APP.v53 ? APP.v53 : null;
  var NAV = APP && APP.v54 ? APP.v54 : null;
  var modal = document.getElementById('qibla-modal');
  if (!API || !NAV || !modal || typeof API.qibla !== 'function') return;

  var FALLBACK = {
    'qibla.open': ['عرض بوصلة القبلة', 'Open the Qibla compass'],
    'qibla.distance': ['المسافة إلى الكعبة المشرفة', 'Distance to the Kaaba'],
    'qibla.km': ['{n} كم', '{n} km'],
    'qibla.city': ['المدينة', 'City'],
    'qibla.howTitle': ['كيف تحدّد الاتجاه في الغرفة', 'Finding it in your room'],
    'qibla.how1': ['قف متجهاً إلى الشمال الحقيقي، وبوصلة الهاتف تكفي لذلك', 'Stand facing true north. A phone compass is enough'],
    'qibla.how2': ['استدر {deg}° في اتجاه عقارب الساعة، فتكون مستقبلاً القبلة', 'Turn {deg}° clockwise. You are now facing the Qibla'],
    'qibla.note': ['الاتجاه محسوب للمدينة المختارة في الإعدادات', 'Calculated for the city chosen in Settings'],
    'qibla.live': ['البوصلة الحيّة تعمل: أدِر الهاتف حتى تصير علامة الكعبة في الأعلى', 'Live compass on: turn the phone until the Kaaba marker is at the top'],
    'qibla.kaaba': ['الكعبة المشرفة', 'The Kaaba'],
    'qibla.inMakkah': ['أنت في مكة المكرمة، فاستقبل المسجد الحرام', 'You are in Makkah. Face the Sacred Mosque'],
    'qibla.enableCompass': ['تفعيل البوصلة الحيّة', 'Enable Live Compass'],
    'qibla.useGps': ['تحديد موقعي بدقة (GPS)', 'Use exact GPS location'],
    'qibla.gpsSearching': ['جارٍ تحديد الموقع…', 'Locating via GPS…'],
    'qibla.gpsSource': ['الاتجاه محسوب بدقة من موقعك الحالي (GPS)', 'Calculated from your exact GPS location'],
    'qibla.gpsCity': ['موقعك الحالي (GPS)', 'Current location (GPS)'],
    'qibla.gpsFailed': ['تعذّر تحديد الموقع، يتم استخدام المدينة المختارة', 'GPS unavailable — using selected city']
  };

  function fill(s, vars) {
    return vars ? String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars[k] != null ? vars[k] : m; }) : s;
  }
  function tr(key, vars) {
    var v = API.t(key);
    if (!v || v === key) {
      var fb = FALLBACK[key];
      v = fb ? (API.lang() === 'ar' ? fb[0] : fb[1]) : key;
    }
    return fill(v, vars);
  }
  function n(v) { return API.n(String(v)); }
  function esc(s) { return API.esc(String(s)); }
  function rad(d) { return d * Math.PI / 180; }

  function pt(r, deg) {
    var a = rad(deg);
    return (320 + r * Math.sin(a)).toFixed(1) + ' ' + (320 - r * Math.cos(a)).toFixed(1);
  }
  function star(r, rot) {
    var out = [];
    for (var i = 0; i < 4; i++) out.push(pt(r, rot + i * 90));
    return '<polygon points="' + out.join(' ') + '"/>';
  }

  var COMPASS_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M15.6 8.4l-2.1 5.1-5.1 2.1 2.1-5.1 5.1-2.1Z"/></svg>';

  function kaabaIcon(transform) {
    return '<g class="qb-kaaba" transform="' + transform + '">' +
      '<circle class="qb-kaaba-disc" r="27"/>' +
      '<path class="qb-kaaba-cube" d="M-13 -11H13V13H-13Z"/>' +
      '<path class="qb-kaaba-band" d="M-13 -3H13"/>' +
      '<path class="qb-kaaba-door" d="M3 13V4H9V13"/>' +
      '</g>';
  }

  function dialSvg(q, dirName) {
    if (q.nearMakkah) {
      return '<svg class="qb-svg" viewBox="0 0 640 640" role="img" aria-label="' + esc(tr('qibla.kaaba')) + '">' +
        '<circle class="qb-bezel" cx="320" cy="320" r="264"/><circle class="qb-face" cx="320" cy="320" r="252"/>' +
        '<g class="qb-geo">' + star(245, 0) + star(245, 45) + star(180, 22.5) + star(180, 67.5) + '</g>' +
        kaabaIcon('translate(320 320) scale(4)') + '</svg>';
    }
    var s = '', d, major, mid;
    for (d = 0; d < 360; d += 5) {
      major = d % 30 === 0;
      mid = d % 15 === 0;
      s += '<path class="qb-tick' + (major ? ' is-major' : '') + '" d="M' + pt(250, d) + 'L' + pt(major ? 228 : (mid ? 236 : 242), d) + '"/>';
    }
    var nums = '';
    for (d = 30; d < 360; d += 30) {
      if (d % 90 === 0) continue;
      var p = pt(206, d).split(' ');
      nums += '<text class="qb-num" x="' + p[0] + '" y="' + p[1] + '">' + esc(n(d)) + '</text>';
    }
    var card = '';
    [0, 2, 4, 6].forEach(function (idx) {
      var deg = idx * 45, pp = pt(idx === 0 ? 196 : 200, deg).split(' ');
      card += '<text class="qb-card' + (idx === 0 ? ' is-north' : '') + '" x="' + pp[0] + '" y="' + pp[1] + '">' + esc(API.t('cmp' + idx)) + '</text>';
    });
    return '<svg class="qb-svg" viewBox="0 0 640 640" role="img" aria-label="' + esc(tr('qibla.kaaba') + ' ' + n(q.rounded) + '° ' + dirName) + '">' +
      '<circle class="qb-bezel" cx="320" cy="320" r="264"/>' +
      '<circle class="qb-face" cx="320" cy="320" r="252"/>' +
      '<g class="qb-rose" id="qb-rose">' +
        '<g class="qb-geo">' + star(150, 0) + star(150, 45) + '<circle cx="320" cy="320" r="150"/><circle cx="320" cy="320" r="106"/>' + star(106, 22.5) + star(106, 67.5) + '</g>' +
        s + nums + card +
        '<path class="qb-north" d="M' + pt(262, 0) + 'L' + pt(240, -4.2) + 'L' + pt(240, 4.2) + 'Z"/>' +
        '<g class="qb-needle" id="qb-needle">' +
          '<path class="qb-wedge" d="M320 320L' + pt(250, -9) + 'A250 250 0 0 1 ' + pt(250, 9) + 'Z"/>' +
          '<path class="qb-tail" d="M320 392V448"/>' +
          '<path class="qb-arrow" d="M320 74L338 262L320 248L302 262Z"/>' +
          '<path class="qb-shaft" d="M320 248V258"/>' +
          kaabaIcon('translate(320 28)') +
        '</g>' +
      '</g>' +
      '<circle class="qb-hub" cx="320" cy="320" r="62"/>' +
      '<text class="qb-hub-deg" x="320" y="314">' + esc(n(q.rounded)) + '°</text>' +
      '<text class="qb-hub-dir" x="320" y="348">' + esc(dirName) + '</text>' +
      '</svg>';
  }

  var heading = null, raf = 0, sensing = false, liveShown = false, seenAbsolute = false;
  var gpsOverride = null, gpsBusy = false, gpsTimer = null;
  function isPhoneSurface() {
    return !!(window.IslamicAndroid || (document.documentElement && document.documentElement.classList.contains('is-mobile-portrait')));
  }
  function hasNativeGps() {
    return !!(window.IslamicAndroid && typeof window.IslamicAndroid.requestSanctuaryGps === 'function');
  }
  function setGpsBusy(busy) {
    gpsBusy = !!busy;
    if (!gpsBusy && gpsTimer) { clearTimeout(gpsTimer); gpsTimer = null; }
    var btn = document.getElementById('qb-gps-btn');
    if (btn) {
      btn.disabled = gpsBusy;
      btn.textContent = gpsBusy ? tr('qibla.gpsSearching') : tr('qibla.useGps');
    }
  }
  window.__onSanctuaryGpsError = function () {
    if (!gpsBusy) return;
    setGpsBusy(false);
    if (modal.classList.contains('is-open') && typeof API.toast === 'function') API.toast(tr('qibla.gpsFailed'));
  };
  window.__onSanctuaryGps = function (lat, lon) {
    if (!gpsBusy) return;
    var la = Number(lat), lo = Number(lon);
    var P = window.Prayer;
    var info = (isFinite(la) && isFinite(lo) && P && typeof P.qiblaInfo === 'function') ? P.qiblaInfo(la, lo) : null;
    if (!info) return window.__onSanctuaryGpsError();
    setGpsBusy(false);
    gpsOverride = Object.assign({}, info, { lat: la, lng: lo, city: tr('qibla.gpsCity'), fromGps: true });
    if (modal.classList.contains('is-open')) {
      render(gpsOverride);
      if (gpsOverride.nearMakkah) stopSensor(); else startSensor();
    }
  };
  function requestGps() {
    if (!hasNativeGps() || gpsBusy) return;
    setGpsBusy(true);
    gpsTimer = setTimeout(window.__onSanctuaryGpsError, 15000);
    try {
      window.IslamicAndroid.requestSanctuaryGps();
    } catch (_) {
      window.__onSanctuaryGpsError();
    }
  }
  function screenAngle() {
    if (window.screen && window.screen.orientation && typeof window.screen.orientation.angle === 'number') {
      return window.screen.orientation.angle;
    }
    if (typeof window.orientation === 'number') return window.orientation;
    return 0;
  }
  function setEnableBtnVisible(show) {
    var btn = document.getElementById('qb-enable-compass');
    if (btn) btn.hidden = !show;
  }
  function paintHeading() {
    raf = 0;
    var rose = document.getElementById('qb-rose');
    if (!rose || heading == null) return;
    rose.style.transform = 'rotate(' + (-heading).toFixed(1) + 'deg)';
    if (!liveShown) {
      liveShown = true;
      setEnableBtnVisible(false);
      var live = document.getElementById('qb-live');
      if (live) live.hidden = false;
      modal.classList.add('is-live');
    }
  }
  function onOrient(e) {
    var h = null;
    var isAbs = e.absolute === true || e.type === 'deviceorientationabsolute';
    if (isAbs && typeof e.alpha === 'number' && isFinite(e.alpha)) {
      seenAbsolute = true;
      h = (360 - e.alpha) + screenAngle();
    } else if (!seenAbsolute && typeof e.webkitCompassHeading === 'number' && isFinite(e.webkitCompassHeading)) {
      h = e.webkitCompassHeading + screenAngle();
    }
    if (h == null) return;
    heading = ((h % 360) + 360) % 360;
    if (!raf) raf = requestAnimationFrame(paintHeading);
  }
  function startSensor() {
    if (sensing || NAV.isTv() || !window.DeviceOrientationEvent || !('ontouchstart' in window)) return;
    var listen = function () {
      sensing = true;
      setEnableBtnVisible(false);
      window.addEventListener('deviceorientationabsolute', onOrient);
      window.addEventListener('deviceorientation', onOrient);
    };
    try {
      if (typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        window.DeviceOrientationEvent.requestPermission().then(function (res) {
          if (res === 'granted' && modal.classList.contains('is-open')) listen();
          else if (modal.classList.contains('is-open')) setEnableBtnVisible(true);
        }).catch(function () {
          if (modal.classList.contains('is-open')) setEnableBtnVisible(true);
        });
      } else listen();
    } catch (err) {
      if (modal.classList.contains('is-open') && typeof window.DeviceOrientationEvent.requestPermission === 'function') {
        setEnableBtnVisible(true);
      }
    }
  }
  function stopSensor() {
    if (!sensing) {
      seenAbsolute = false;
      setEnableBtnVisible(false);
      return;
    }
    sensing = false;
    seenAbsolute = false;
    window.removeEventListener('deviceorientationabsolute', onOrient);
    window.removeEventListener('deviceorientation', onOrient);
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    heading = null;
    liveShown = false;
    setEnableBtnVisible(false);
    modal.classList.remove('is-live');
  }

  function render(q) {
    var dirName = q.nearMakkah ? '' : API.t('cmp' + q.idx);
    if (!dirName || dirName === 'cmp' + q.idx) dirName = API.lang() === 'ar' ? q.ar : q.en;
    var km = q.distanceKm, near = q.nearMakkah;
    var phone = isPhoneSurface();
    var showGps = hasNativeGps();
    var cityEl = document.getElementById('qb-city');
    if (cityEl) cityEl.textContent = q.city || '';
    document.getElementById('qb-dial').innerHTML = dialSvg(q, dirName);
    document.getElementById('qb-info').innerHTML =
      '<div class="qb-hero">' +
        '<span class="qb-kicker"><i data-icon="compass" data-drawn="compass">' + COMPASS_ICON + '</i>' + esc(API.t('qiblaWord')) + '</span>' +
        ((near || phone) ? '' : '<div class="qb-deg"><b>' + esc(n(q.rounded)) + '°</b><span>' + esc(dirName) + '</span></div>') +
        '<p class="qb-hint">' + esc(near ? tr('qibla.inMakkah') : API.t('qiblaHint')) + '</p>' +
      '</div>' +
      '<div class="qb-stats">' +
        '<div class="qb-stat"><small>' + esc(tr('qibla.distance')) + '</small><b>' + esc(tr('qibla.km', { n: n(Math.round(km)) })) + '</b></div>' +
        '<div class="qb-stat"><small>' + esc(tr('qibla.city')) + '</small><b>' + esc(q.city || '—') + '</b></div>' +
      '</div>' +
      (showGps ? '<button type="button" class="set-btn qb-gps-btn" id="qb-gps-btn" data-focusable data-zone="qb" data-action="qiblaRequestGps"' + (gpsBusy ? ' disabled' : '') + '>' + esc(gpsBusy ? tr('qibla.gpsSearching') : tr('qibla.useGps')) + '</button>' : '') +
      (near ? '' :
        (phone ? '' :
          '<div class="qb-how">' +
            '<h3>' + esc(tr('qibla.howTitle')) + '</h3>' +
            '<ol class="qb-steps">' +
              '<li><i>' + esc(n(1)) + '</i><span>' + esc(tr('qibla.how1')) + '</span></li>' +
              '<li><i>' + esc(n(2)) + '</i><span>' + esc(tr('qibla.how2', { deg: n(q.rounded) })) + '</span></li>' +
            '</ol>' +
          '</div>') +
        '<button type="button" class="set-btn qb-enable-btn" id="qb-enable-compass" data-focusable data-zone="qb" data-action="qiblaEnableCompass" hidden>' + esc(tr('qibla.enableCompass')) + '</button>' +
        '<p class="qb-live" id="qb-live" hidden>' + esc(tr('qibla.live')) + '</p>') +
      '<p class="qb-note">' + esc(q.fromGps ? tr('qibla.gpsSource') : tr('qibla.note')) + '</p>';
    if (near) return;
    var needle = document.getElementById('qb-needle');
    var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (still) needle.style.transform = 'rotate(' + q.deg.toFixed(1) + 'deg)';
    else requestAnimationFrame(function () { requestAnimationFrame(function () { needle.style.transform = 'rotate(' + q.deg.toFixed(1) + 'deg)'; }); });
  }

  function open() {
    // The phone shell (phone-shell.js) shows its own live-compass sheet instead.
    if (window.PhoneShell && window.PhoneShell.active() && window.PhoneShell.route('qibla')) return;
    var q = gpsOverride || API.qibla();
    if (!q) return;
    render(q);
    NAV.openModal(modal);
    if (q.nearMakkah) stopSensor(); else startSensor();
  }

  API.registerActions({ openQibla: open, qiblaEnableCompass: startSensor, qiblaRequestGps: requestGps });
  if (typeof MutationObserver === 'function') {
    new MutationObserver(function () { if (!modal.classList.contains('is-open')) { setGpsBusy(false); stopSensor(); } })
      .observe(modal, { attributes: true, attributeFilter: ['class'] });
  }

  // Deep link (#qibla). The app tidies unknown hashes off the URL soon after boot, so the request is
  // remembered here rather than re-read from location later.
  function openWhenReady() {
    var tries = 0;
    var stage = document.getElementById('stage');
    (function wait() {
      // boot removes #stage.is-booting when the first render is done; opening earlier would be closed again by it
      var booted = !stage || !stage.classList.contains('is-booting');
      if (booted && API.ready() && API.qibla()) {
        if (modal.classList.contains('is-open')) return;
        // keep the link in the address bar: the app has usually tidied it away by now
        try { if (location.hash !== '#qibla') history.replaceState(history.state, '', location.pathname + location.search + '#qibla'); } catch (err) { /* sandboxed frame */ }
        open();
      }
      else if (++tries < 80) setTimeout(wait, 150);
    })();
  }
  window.addEventListener('hashchange', function () { if (location.hash === '#qibla') openWhenReady(); });
  if (location.hash === '#qibla') openWhenReady();

  window.QiblaScreen = { open: open };
})();
