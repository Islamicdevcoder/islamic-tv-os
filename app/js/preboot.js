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
    var isTv = !!(window.Glasshouse || window.PalmServiceBridge || location.hostname === 'appassets.islamic.tv');
    var forceTv = !!(document.body && document.body.classList.contains('force-tv-view'));
    var w = window.innerWidth || 0;
    var h = window.innerHeight || 0;
    var isAndroidPhone = !!window.IslamicAndroid && !forceTv && (w === 0 || h === 0 || h >= w);
    var isNonMobileSurface = mode === 'desktop' || mode === 'wallpaper' || mode === 'newtab' || isTauri;
    if (isAndroidPhone || (!isTv && !isNonMobileSurface && !forceTv && w > 0 && w < 900 && h > w)) {
      root.classList.add('is-mobile-portrait');
    }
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
