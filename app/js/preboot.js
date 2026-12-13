(function () {
  var t = '';
  try {
    var f = JSON.parse(localStorage.getItem('itv.settings.fast') || 'null');
    if (f) {
      if (typeof f.theme === 'string') {
        t = f.theme;
        document.documentElement.setAttribute('data-theme', t);
      }
      if (f.largePrint) {
        document.documentElement.setAttribute('data-fs', 'large');
      }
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
