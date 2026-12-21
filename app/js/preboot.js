(function () {
  var root = document.documentElement;
  var t = '';
  try {
    var f = JSON.parse(localStorage.getItem('itv.settings.fast') || 'null');
    if (f) {
      if (typeof f.theme === 'string') {
        t = f.theme;
        root.setAttribute('data-theme', t);
      }
      if (f.largePrint) {
        root.setAttribute('data-fs', 'large');
      }
    }
  } catch (e) {}
  try {
    var search = location.search || '';
    var hasParam = function (k) {
      return new RegExp('(?:^|[?&])' + k + '=1(?:&|$)').test(search);
    };
    var mode = root.getAttribute('data-mode') || '';
    var isTauri = !!(window.__TAURI__ || window.__TAURI_INTERNALS__ || /(?:^|\.)tauri\.localhost$/i.test(location.hostname || ''));
    if (!mode) {
      if (hasParam('wallpaper')) mode = 'wallpaper';
      else if (hasParam('newtab')) mode = 'newtab';
      else if (hasParam('desktop') || isTauri) mode = 'desktop';
      if (mode) root.setAttribute('data-mode', mode);
    }
    // Layout choice (opus-003, fable-003): the touch layout follows the input type and the short side, not the
    // orientation, so a phone keeps it in landscape. TV platforms never get it, whatever their CSS size (the
    // Android TV WebView is about 960x540). Desktop surfaces keep the stage. app.js and mobile-ux.js use this too.
    var tvUa = /Web0S|webOS|NetCast|SmartTV|SMART-TV|Android TV|GoogleTV|BRAVIA|AFT[A-Z]/.test(navigator.userAgent || '');
    var isTvPlatform = function () {
      if (window.Glasshouse || window.PalmServiceBridge || window.AndroidTV || tvUa ||
          location.hostname === 'appassets.islamic.tv') return true;
      try {
        return !!(window.TvBridge && typeof window.TvBridge.isTvEnvironment === 'function' && window.TvBridge.isTvEnvironment());
      } catch (e) { return false; }
    };
    var isCoarse = function () {
      try { return matchMedia('(pointer: coarse)').matches; } catch (e) { return false; }
    };
    var isTouchLayout = function (opts) {
      var b = document.body;
      var m = root.getAttribute('data-mode') || '';
      if (isTvPlatform() || isTauri || m === 'desktop' || m === 'wallpaper' || m === 'newtab') return false;
      if (b && (b.classList.contains('mode-desktop') || b.classList.contains('mode-wallpaper'))) return false;
      if (!(opts && opts.ignoreForce) && b && b.classList.contains('force-tv-view')) return false;
      if (window.IslamicAndroid) return true;
      var w = window.innerWidth || 0;
      var h = window.innerHeight || 0;
      var vv = window.visualViewport;
      if (vv && vv.width) w = Math.min(w, vv.width);
      if (!w || !h) return false;
      if (isCoarse() && Math.min(w, h) < 900) return true;
      // A narrow portrait desktop window keeps the phone layout, as before.
      return w < 900 && h > w;
    };
    window.__ITV_LAYOUT__ = { isTvPlatform: isTvPlatform, isCoarse: isCoarse, isTouchLayout: isTouchLayout };
    var applyLayout = function () {
      try {
        if (isTouchLayout()) root.classList.add('is-mobile-portrait');
        else root.classList.remove('is-mobile-portrait');
      } catch (e) {}
    };
    applyLayout();
    window.addEventListener('resize', applyLayout);
    window.addEventListener('orientationchange', applyLayout);
  } catch (e) {}
  var m = {
    'madinah-emerald': 'bg-theme-emerald.webp',
    'makkah-kiswah': 'bg-theme-kiswah.webp',
    'andalus-sand': 'bg-theme-sand.webp',
    'damascus-teal': 'bg-theme-teal.webp'
  };
  var p = function (h) {
    var l = document.createElement('link');
    l.rel = 'preload';
    l.as = 'image';
    l.setAttribute('fetchpriority', 'high');
    l.href = 'assets/img/' + h;
    document.head.appendChild(l);
  };
  p(m[t] || 'bg-sanctuary.webp');
  if (t !== 'makkah-kiswah') p('card-parchment.webp');
})();
