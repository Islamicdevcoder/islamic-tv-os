/* Islamic TV OS · Live wallpaper and desktop settings. Two styles share the icon panels, the quiet controls and
   the settings sheet:
   - Live Sky: the shared app keeps computing times, dates and cards inside the hidden #stage; this file draws them as
     a sky that follows the day's real prayer times, a crisp skyline, and text clear of the desktop icons.
   - TV style: the app's own home screen, laid out between the icon panels.
   The sky repaints once a minute and nothing animates, so it costs next to nothing. */
(function () {
  'use strict';
  var root = document.documentElement;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var opts = { style: 'sky', icons: 'both', panels: true, dim: false, sky: 'auto', every: 120, city: 'auto' };
  var app = null, wp = null, el = {}, seen = {}, u = 1, W = 0, H = 0, held = false, kind = 'all';

  /* ── Sky colours [top, middle, horizon] and how much of the night is left (stars, moon, lit windows) ── */
  var SKY = {
    night:   ['#040a18', '#0b1a38', '#1b3158', 1],
    fajr:    ['#081430', '#1f3763', '#5b5f86', .75],
    dawn:    ['#16305c', '#44618e', '#d79c7e', .15],
    sunrise: ['#1d4673', '#4d7298', '#eec08e', 0],
    noon:    ['#143f6b', '#2f6893', '#8db9ca', 0],
    asr:     ['#173f68', '#3d6b8f', '#c8b08a', 0],
    golden:  ['#1a3259', '#5a4f74', '#e39a62', 0],
    maghrib: ['#141f45', '#4a3b66', '#d5744f', .2],
    dusk:    ['#0a1430', '#23305c', '#6d4a68', .7]
  };
  var MIN = 60000;

  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16); }); }
  function mix(a, b, t) {
    var x = rgb(a), y = rgb(b);
    return '#' + x.map(function (v, i) { var n = Math.round(v + (y[i] - v) * t).toString(16); return n.length < 2 ? '0' + n : n; }).join('');
  }
  function skyAt(now, t) {
    // t = [fajr, sunrise, dhuhr, asr, maghrib, isha] of the current day
    var k = [
      [t[0] - 45 * MIN, 'night'], [t[0], 'fajr'], [t[1] - 12 * MIN, 'dawn'], [t[1] + 18 * MIN, 'sunrise'],
      [t[1] + 110 * MIN, 'noon'], [t[2] + 40 * MIN, 'noon'], [t[3] + 25 * MIN, 'asr'], [t[4] - 25 * MIN, 'golden'],
      [t[4] + 4 * MIN, 'maghrib'], [t[4] + 40 * MIN, 'dusk'], [t[5] + 10 * MIN, 'night']
    ];
    for (var i = 1; i < k.length; i++) if (k[i][0] < k[i - 1][0]) k[i][0] = k[i - 1][0];
    if (now <= k[0][0] || now >= k[k.length - 1][0]) return SKY.night;
    for (i = 1; i < k.length; i++) {
      if (now > k[i][0]) continue;
      var a = SKY[k[i - 1][1]], b = SKY[k[i][1]], f = (now - k[i - 1][0]) / Math.max(1, k[i][0] - k[i - 1][0]);
      return [mix(a[0], b[0], f), mix(a[1], b[1], f), mix(a[2], b[2], f), a[3] + (b[3] - a[3]) * f];
    }
    return SKY.night;
  }

  function rng(seed) { return function () { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }; }

  /* ── Skyline, drawn for the exact monitor width so it is never stretched or blurred ── */
  function houses(r, w, base, lo, hi, step) {
    var d = 'M0 ' + base, x = 0;
    while (x < w) {
      var bw = step * (.6 + r() * .9), h = lo + r() * (hi - lo), y = base - h;
      d += 'V' + y.toFixed(1) + 'H' + (x + bw * .3).toFixed(1);
      if (r() > .72) d += 'v-9h' + (bw * .22).toFixed(1) + 'v9';
      x += bw;
      d += 'H' + x.toFixed(1);
    }
    return d + 'V' + (base + 900) + 'H0Z';
  }
  function dome(x, y, r, tall) {
    var h = r * (tall || 1.02);
    return 'M' + (x - r) + ' ' + y + 'C' + (x - r * 1.04) + ' ' + (y - h * .74) + ' ' + (x - r * .42) + ' ' + (y - h * .98) + ' ' + x + ' ' + (y - h * 1.12) +
      'C' + (x + r * .42) + ' ' + (y - h * .98) + ' ' + (x + r * 1.04) + ' ' + (y - h * .74) + ' ' + (x + r) + ' ' + y + 'Z' +
      'M' + (x - 1.2) + ' ' + (y - h * 1.1) + 'h2.4v' + (-r * .2) + 'h-2.4Z' +
      (r > 60 ? 'M' + (x - 5) + ' ' + (y - h * 1.1 - r * .33) + 'a7.6 7.6 0 1 0 10 0a6.6 6.6 0 1 1 -10 0Z' : '');
  }
  function box(x, y, w, h) { return 'M' + x + ' ' + y + 'h' + w + 'v' + h + 'h' + (-w) + 'Z'; }
  function minaret(x, base, h, w) {
    var t = base - h, d = '';
    d += box(x - w / 2, t + h * .3, w, h * .7);
    d += box(x - w * .39, t + h * .16, w * .78, h * .16);
    d += box(x - w * .86, t + h * .52, w * 1.72, h * .014) + box(x - w * .8, t + h * .3, w * 1.6, h * .014) + box(x - w * .62, t + h * .16, w * 1.24, h * .012);
    d += 'M' + (x - w * .42) + ' ' + (t + h * .162) + 'L' + x + ' ' + t + 'L' + (x + w * .42) + ' ' + (t + h * .162) + 'Z';
    return d + box(x - .9, t - h * .035, 1.8, h * .05);
  }
  function mosque(cx, base, s) {
    var d = '', f = function (n) { return n * s; };
    d += box(cx - f(190), base - f(62), f(380), f(400));
    d += box(cx - f(112), base - f(98), f(224), f(40));
    d += dome(cx, base - f(97), f(86), .98);
    d += dome(cx - f(122), base - f(61), f(42), .9) + dome(cx + f(122), base - f(61), f(42), .9);
    d += dome(cx - f(176), base - f(61), f(17), 1) + dome(cx + f(176), base - f(61), f(17), 1);
    d += minaret(cx - f(152), base, f(274), f(15)) + minaret(cx + f(152), base, f(274), f(15));
    return d;
  }
  function svg(tag, attrs, parent) {
    var n = document.createElementNS(NS, tag);
    Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); });
    if (parent) parent.appendChild(n);
    return n;
  }
  function drawLand() {
    var w = W / u, h = H / u, s = el.land, r = rng(20260), strip = wp.classList.contains('is-tall') ? 250 : 116;
    var base = h - (taskbar() / u + strip + 34);
    s.setAttribute('viewBox', '0 0 ' + w.toFixed(1) + ' ' + h.toFixed(1));
    s.textContent = '';
    var defs = svg('defs', {}, s), g = svg('linearGradient', { id: 'wp-near', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
    el.nearA = svg('stop', { offset: 0 }, g); el.nearB = svg('stop', { offset: .55 }, g);
    var cx = (w + (side('left') - side('right')) / u) / 2;
    var far = houses(rng(77), w, base + 4, 14, 46, 46) + dome(w * .2, base - 24, 26) + minaret(w * .2 + 44, base, 118, 7) +
      dome(w * .87, base - 26, 30) + minaret(w * .87 - 50, base, 132, 7.5) + minaret(w * .36, base, 96, 6);
    el.far = svg('path', { d: far }, s);
    el.near = svg('path', { d: houses(r, w, base + 26, 6, 34, 62) + mosque(cx, base + 24, .86), fill: 'url(#wp-near)' }, s);
    el.lights = svg('g', { fill: '#FFD98A' }, s);
    var i, a = rng(9);
    for (i = -4; i <= 4; i++) svg('path', { d: 'M' + (cx + i * 18 - 3) + ' ' + (base - 4) + 'v-9.5q3 -6 6 0v9.5Z', opacity: .85 }, el.lights);
    for (i = 0; i < w / 34; i++) svg('rect', { x: (a() * w).toFixed(1), y: (base + 6 + a() * 24).toFixed(1), width: 2.6, height: 3.6, opacity: (.3 + a() * .5).toFixed(2) }, el.lights);
  }
  function drawStars() {
    var w = W / u, h = H / u, s = el.stars, r = rng(4242), n = Math.round(w * h / 13500);
    s.setAttribute('viewBox', '0 0 ' + w.toFixed(1) + ' ' + h.toFixed(1));
    s.textContent = '';
    for (var i = 0; i < n; i++) {
      var y = Math.pow(r(), 1.35) * h * .68;
      svg('circle', { cx: (r() * w).toFixed(1), cy: y.toFixed(1), r: (.7 + Math.pow(r(), 4) * 1.7).toFixed(2), fill: r() > .82 ? '#FFE9C2' : '#FFFFFF', opacity: ((.3 + r() * .6) * (1 - y / h * .8)).toFixed(2) }, s);
    }
  }
  /* The real phase of the moon tonight, from the mean synodic month (good to within about half a day). */
  function drawMoon(now, lat, night) {
    var age = ((now - Date.UTC(2000, 0, 6, 18, 14)) / 86400000) % 29.530588853;
    if (age < 0) age += 29.530588853;
    var p = age / 29.530588853, R = 34, c = Math.cos(2 * Math.PI * p), waxing = p < .5, right = waxing === (lat >= 0);
    if (tv() && !$('.wp-side[data-hold="moon"]', wp)) return;
    // The moon hangs in the empty stretch of the header; with no room there it moves below, beside the text.
    var a = el.dates.getBoundingClientRect(), b = el.next.getBoundingClientRect(), w = W / u;
    var from = Math.min(a.right, b.right) / u, to = Math.max(a.left, b.left) / u, x = (from + to) / 2, y = Math.min(150, H / u * .115);
    if (wp.classList.contains('is-tall') || to - from < 110) { x = (side('left') + (W - side('left') - side('right')) * .88) / u; y = Math.max(a.bottom, b.bottom) / u + 110; }
    var outer = right ? 1 : 0, inner = c > 0 ? 1 - outer : outer;
    var s = el.moon, home = opts.panels && $('.wp-side[data-hold="moon"] .wp-side-art', wp);
    el.moon.textContent = '';
    if (home) {
      // Inside its panel the moon shows tonight's phase all day, softer in daylight.
      s = home; s.textContent = ''; x = s.clientWidth / u / 2; y = x * 1.95;
      el.moon.style.opacity = 0;
      el.moon.style.display = 'none';
      s.style.opacity = (.9 + .1 * night).toFixed(2);
    } else {
      var op = Math.max(0, Math.min(1, (night - .15) * 1.6));
      el.moon.style.opacity = op.toFixed(2);
      el.moon.style.display = op > 0 ? '' : 'none';
      if (op <= 0) return;
    }
    s.setAttribute('viewBox', '0 0 ' + ((home ? s.clientWidth : W) / u).toFixed(1) + ' ' + ((home ? s.clientHeight : H) / u).toFixed(1));
    var g = svg('g', { transform: 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + (lat >= 0 ? 18 : -18) + ')' }, s);
    var lit = (1 - c) / 2;
    var halo = svg('radialGradient', { id: 'wp-halo' }, svg('defs', {}, s));
    [[.2, .34], [.45, .12], [1, 0]].forEach(function (q) { svg('stop', { offset: q[0], 'stop-color': '#DCE6FF', 'stop-opacity': (q[1] * lit).toFixed(3) }, halo); });
    svg('circle', { r: 150, fill: 'url(#wp-halo)' }, g);
    svg('circle', { r: R, fill: '#C9D6F5', opacity: .1 }, g);
    if (lit > .015) svg('path', { d: 'M0 ' + -R + 'A' + R + ' ' + R + ' 0 0 ' + outer + ' 0 ' + R + 'A' + (R * Math.abs(c)).toFixed(2) + ' ' + R + ' 0 0 ' + inner + ' 0 ' + -R + 'Z', fill: '#F6EFD9' }, g);
  }

  function paintSky() {
    if (!app || !wp || wp.hidden) return;
    var p = app.wallpaper.prayer();
    if (!p) return;
    var now = Date.now(), c = skyAt(now, p.times), night = c[3];
    if (tv()) { if (opts.panels) drawMoon(now, p.lat || 0, night); paintPanels(now, p.times, night); return; }
    if (opts.sky === 'night') { c = SKY.night; night = 1; }
    el.sky.style.background = 'radial-gradient(ellipse 75% 46% at ' + ((W + side('left') - side('right')) / W * 50).toFixed(1) + '% 84%, ' + c[2] + ' 0%, transparent 100%), linear-gradient(180deg, ' +
      c[0] + ' 0%, ' + c[1] + ' 52%, ' + mix(c[1], c[2], .8) + ' 86%)';
    el.stars.style.display = night > 0 ? '' : 'none';
    el.stars.style.opacity = night.toFixed(2);
    el.lights.style.opacity = Math.min(1, night * 1.3).toFixed(2);
    el.far.setAttribute('fill', mix(mix(c[1], c[2], .45), '#081226', .42));
    el.nearA.setAttribute('stop-color', mix(c[0], '#050b18', .62));
    el.nearB.setAttribute('stop-color', '#050b18');
    Array.prototype.forEach.call(wp.querySelectorAll('.wp-pa,.wp-pb'), function (n) { n.setAttribute('stop-color', panelSky(c, n.getAttribute('class') === 'wp-pb' ? 1 : 0)); });
    drawMoon(now, p.lat || 0, night);
    paintPanels(now, p.times, night);
  }

  /* ── Icon panels ── */
  // [panel top, panel bottom, inside the arch] for each TV colour theme. Always dark: Windows draws icon names in white.
  var TINT = {
    'damascus-teal': ['#0a2a33', '#05161c', '#0d3540'], 'royal-navy': ['#0c1c38', '#060e1e', '#12284c'], 'madinah-emerald': ['#0a2e24', '#041711', '#0f4032'],
    'makkah-kiswah': ['#15130f', '#070708', '#211c12'], 'andalus-sand': ['#5b4524', '#3a2b15', '#6b5330']
  };
  var CELL = 75; // Windows' default icon pitch in CSS pixels, at every display scale
  function side(which) {
    if (opts.icons !== 'both' && opts.icons !== which) return 0;
    var min = CELL * 2 + 8;
    if (!wp.classList.contains('is-tall')) min = Math.max(min, 200 * u);
    // Icons sit on a grid that starts at the left edge, so the right panel also covers the grid's leftover pixels.
    return Math.round(which === 'left' ? min : Math.max(min, W - Math.floor(W / CELL) * CELL + CELL * 2 + 3));
  }
  function panelSky(c, i) { return i ? mix(c[1], '#050d20', .6) : mix(c[0], '#061226', .45); }
  function drawPanels() {
    var now = app.wallpaper.prayer(), sky = opts.sky === 'night' || !now ? SKY.night : skyAt(Date.now(), now.times);
    Array.prototype.forEach.call(wp.querySelectorAll('.wp-side'), function (n) { n.remove(); });
    ['left', 'right'].forEach(function (which) {
      var px = side(which);
      wp.style.setProperty(which === 'left' ? '--pl' : '--pr', px + 'px');
      if (!px) return;
      var n = document.createElement('aside');
      n.className = 'wp-side';
      n.setAttribute('data-side', which);
      n.setAttribute('data-hold', which === 'left' && opts.icons !== 'left' ? 'dhikr' : 'moon');
      n.innerHTML = '<svg class="wp-side-bg" aria-hidden="true"></svg><svg class="wp-side-art" aria-hidden="true"></svg><div class="wp-side-in"></div>';
      wp.insertBefore(n, el.inner);
      var s = n.firstChild, w = n.clientWidth / u, h = n.clientHeight / u, m = 9, x0 = m, x1 = w - m, cx = w / 2, sp = w * .74, id = 'wp-p-' + which;
      s.setAttribute('viewBox', '0 0 ' + w.toFixed(1) + ' ' + h.toFixed(1));
      var arch = function (d) {
        return 'M' + (x0 + d) + ' ' + (h - m - d) + 'V' + (sp + d * .4) + 'C' + (x0 + d) + ' ' + (sp * .52 + d) + ' ' + (cx - w * .16) + ' ' + (m + 16 + d * 1.3) + ' ' + cx + ' ' + (m + 3 + d * 1.6) +
          'C' + (cx + w * .16) + ' ' + (m + 16 + d * 1.3) + ' ' + (x1 - d) + ' ' + (sp * .52 + d) + ' ' + (x1 - d) + ' ' + (sp + d * .4) + 'V' + (h - m - d) + 'Z';
      };
      var defs = svg('defs', {}, s), g = svg('linearGradient', { id: id + 'g', x1: 0, y1: 0, x2: 0, y2: 1 }, defs);
      var tint = tv() && (TINT[root.getAttribute('data-theme')] || TINT['royal-navy']);
      svg('stop', { offset: 0, 'class': 'wp-pa', 'stop-color': tint ? tint[0] : panelSky(sky, 0), 'stop-opacity': tint ? .86 : .62 }, g); svg('stop', { offset: 1, 'class': 'wp-pb', 'stop-color': tint ? tint[1] : panelSky(sky, 1), 'stop-opacity': tint ? .92 : .72 }, g);
      var p = svg('pattern', { id: id + 'p', width: 34, height: 34, patternUnits: 'userSpaceOnUse', patternTransform: 'translate(' + (cx - 17).toFixed(1) + ' 0)' }, defs);
      ['M17 3l4.1 9.9L31 17l-9.9 4.1L17 31l-4.1-9.9L3 17l9.9-4.1z', 'M7.1 7.1h19.8v19.8H7.1z', 'M0 17h3M31 17h3M17 0v3M17 31v3'].forEach(function (d) {
        svg('path', { d: d, fill: 'none', stroke: '#FFE2A0', 'stroke-width': .9 }, p);
      });
      svg('rect', { width: w, height: h, rx: 16, fill: 'url(#' + id + 'g)' }, s);
      svg('path', { d: 'M0 0H' + w + 'V' + h + 'H0Z' + arch(0), fill: 'url(#' + id + 'p)', 'fill-rule': 'evenodd', opacity: .3 }, s);
      svg('path', { d: arch(0), fill: tint ? tint[2] : '#0a1a36', 'fill-opacity': tint ? .6 : .34, stroke: '#FFE2A0', 'stroke-opacity': .62, 'stroke-width': 1.5 }, s);
      svg('path', { d: arch(6), fill: 'none', stroke: '#FFE2A0', 'stroke-opacity': .26, 'stroke-width': 1 }, s);
      svg('rect', { x: .75, y: .75, width: w - 1.5, height: h - 1.5, rx: 15.5, fill: 'none', stroke: '#FFE2A0', 'stroke-opacity': .34, 'stroke-width': 1.5 }, s);
    });
  }
  function drawLantern(s, night) {
    var w = s.clientWidth / u, c = w / 2, y = w * .78, gold = '#E9C679', dark = '#6E5320';
    s.setAttribute('viewBox', '0 0 ' + w.toFixed(1) + ' ' + (s.clientHeight / u).toFixed(1));
    s.textContent = '';
    var glow = svg('radialGradient', { id: 'wp-glow' }, svg('defs', {}, s));
    [[0, .62], [.4, .2], [1, 0]].forEach(function (q) { svg('stop', { offset: q[0], 'stop-color': '#FFC765', 'stop-opacity': (q[1] * (.22 + .78 * night)).toFixed(3) }, glow); });
    svg('path', { d: 'M' + c + ' 22V' + (y - 9), stroke: gold, 'stroke-width': 1.4, 'stroke-dasharray': '5 3' }, s);
    svg('circle', { cx: c, cy: y + 70, r: w * .52, fill: 'url(#wp-glow)' }, s);
    var g = svg('g', { transform: 'translate(' + c.toFixed(1) + ' ' + y.toFixed(1) + ')', stroke: gold, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, s);
    svg('circle', { cy: -4, r: 5, fill: 'none' }, g);
    svg('path', { d: 'M-22 33C-22 16 -7 13 0 1C7 13 22 16 22 33Z', fill: dark }, g);
    svg('path', { d: 'M-27 33H27L24 40H-24Z', fill: gold }, g);
    svg('path', { d: 'M-24 40L-32 66L-20 104H20L32 66L24 40Z', fill: '#FFCF7A', 'fill-opacity': (.2 + .62 * night).toFixed(2) }, g);
    svg('path', { d: 'M-8 40L-12 66L-7 104M8 40L12 66L7 104M-32 66H32', fill: 'none' }, g);
    svg('path', { d: 'M-24 104H24L18 113H-18Z', fill: gold }, g);
    svg('path', { d: 'M-10 113H10L0 128Z', fill: dark }, g);
  }
  var panelKey = '';
  function paintPanels(now, t, night) {
    var moon = $('.wp-side[data-hold="moon"] .wp-side-in', wp), dhikr = $('.wp-side[data-hold="dhikr"]', wp);
    if (dhikr && opts.panels) drawLantern($('.wp-side-art', dhikr), night);
    // Adhkar whose wording and source are the app's own (data.js / library.js).
    var d = now >= t[0] && now < t[2] || now >= t[3] && now < t[5] ? ['سبحان الله وبحمده', 'مائة مرة صباحًا ومساءً', 'مسلم ٢٦٩٢', 'Muslim 2692'] :
      now >= t[2] && now < t[3] ? ['لا حول ولا قوة إلا بالله', 'كنز من كنوز الجنة', 'متفق عليه', 'Bukhari & Muslim'] : ['باسمك اللهم أموت وأحيا', 'عند النوم', 'البخاري ٦٣٢٤', 'Al-Bukhari 6324'];
    var ar = (root.lang || 'ar').slice(0, 2) === 'ar', next = moon ? app.wallpaper.ramadan() : null;
    var key = d[0] + root.lang + (next ? next.days + next.text : '') + (moon ? 'm' : '') + (dhikr ? 'd' : '') + wp.querySelectorAll('.wp-side-in b').length;
    if (key === panelKey) return;
    var w = WORDS[(root.lang || 'ar').slice(0, 2)] || WORDS.en;
    if (dhikr) $('.wp-side-in', dhikr).innerHTML = '<b lang="ar" dir="rtl">' + d[0] + '</b>' + (ar ? '<small lang="ar" dir="rtl">' + d[1] + '<br>' + d[2] + '</small>' : '<small dir="ltr">' + d[3] + '</small>');
    if (moon) moon.innerHTML = next ? '<span></span><b></b>' : '';
    if (moon && next) { moon.firstChild.textContent = next.eid || w[5]; moon.lastChild.textContent = next.text; }
    panelKey = d[0] + root.lang + (next ? next.days + next.text : '') + (moon ? 'm' : '') + (dhikr ? 'd' : '') + wp.querySelectorAll('.wp-side-in b').length;
  }

  /* ── Layout ── */
  function taskbar() {
    var gap = (screen.height || 0) - (screen.availHeight || 0) - Math.max(0, screen.availTop || 0);
    return gap > 0 && gap < screen.height * .15 ? gap : 0;
  }
  function layout() {
    if (!wp) return;
    W = window.innerWidth; H = window.innerHeight;
    if (!W || !H) return;
    var tall = W / H < 1.1;
    wp.classList.toggle('is-tall', tall);
    u = tall ? Math.min((W - side('left') - side('right')) / 860, H / 1500) : Math.min(W / 1920, H / 1080);
    wp.style.setProperty('--u', u + 'px');
    wp.style.setProperty('--task', taskbar() + 'px');
    wp.setAttribute('data-icons', opts.icons);
    wp.style.setProperty('--ctl', tv() ? (TINT[root.getAttribute('data-theme')] || TINT['royal-navy'])[1] : '#060f20');
    drawPanels();
    app.wallpaper.fit(tv() ? fitTv : null);
    if (tv()) { fitTvCard(); paintSky(); }
    else { drawStars(); drawLand(); paintSky(); fitCard(); fitNames(); }
    placeControls();
  }
  function tv() { return opts.style === 'classic'; }
  /* TV style: the app's home screen fills the space between the icon panels, over its own full-window background. */
  function fitTv(stage, w, h) {
    var l = side('left'), r = side('right'), t = taskbar(), room = w - l - r, tall = w / h < 1.1;
    var s = tall ? Math.min(room / 800, (h - t) / 1640) : Math.min(room / 1380, (h - t) / 1020);
    var spare = Math.max(0, room / s - (tall ? 1000 : 2200)) / 2;
    stage.classList.remove('is-ultrawide');
    stage.classList.toggle('is-wp-tall', tall);
    stage.style.width = w / s + 'px';
    stage.style.height = h / s + 'px';
    stage.style.transform = 'scale(' + s + ')';
    stage.style.setProperty('--wpl', (l / s + spare + (l ? 34 : 56)) + 'px');
    stage.style.setProperty('--wpr', (r / s + spare + (r ? 34 : 56)) + 'px');
    stage.style.setProperty('--wpb', (t / s + 26) + 'px');
    tvScale = s;
    return s;
  }
  var tvScale = 1;
  /* The buttons sit under the text: over the skyline in Live Sky, on the card's lower edge in the TV style. */
  function placeControls() {
    var b = (tv() ? $('#showcase-card') : el.main).getBoundingClientRect();
    var up = tv() ? 14 * u : wp.classList.contains('is-long') ? -14 * u : parseFloat(getComputedStyle(el.main).paddingBottom) - 58 * u;
    el.ctl.style.left = b.left + b.width / 2 + 'px';
    el.ctl.style.bottom = H - b.bottom + up + 'px';
    fitSheet();
  }
  function fitSheet() {
    if (el.sheet.hidden) return;
    if (api.remote) return;
    var tall = wp.classList.contains('is-tall'), l = tall ? 0 : side('left'), r = tall ? 0 : side('right'), high = H - taskbar() - 28;
    var s = Math.min(u * 1.25, (W - l - r - 32) / 1120);
    for (var i = 0; i < 4; i++) {
      el.sheet.style.setProperty('--u', s + 'px');
      if (el.sheet.offsetHeight <= high) break;
      s *= high / el.sheet.offsetHeight * .995;
    }
    el.sheet.style.left = (W + l - r) / 2 + 'px';
    el.sheet.style.top = (H - taskbar()) / 2 + 'px';
  }
  /* Long translated prayer names step down a little instead of being cut. */
  function fitNames() {
    Array.prototype.forEach.call(el.strip.querySelectorAll('b'), function (b) {
      b.style.fontSize = b.style.whiteSpace = '';
      if (b.scrollWidth > b.clientWidth) b.style.fontSize = Math.max(14, 23 * b.clientWidth / b.scrollWidth - .4) * u + 'px';
      if (b.scrollWidth > b.clientWidth) b.style.whiteSpace = 'normal';
    });
  }
  function fitCard() {
    // Largest type that fits, on as many lines as it needs. A long hadith first takes the space over the skyline, then
    // goes a little smaller, then drops its short comment. The scripture itself is never cut.
    var steps = [['', 1], ['is-long', .82], ['is-long is-bare', .3]];
    for (var i = 0; i < steps.length; i++) {
      wp.classList.toggle('is-long', steps[i][0].indexOf('is-long') >= 0);
      wp.classList.toggle('is-bare', steps[i][0].indexOf('is-bare') >= 0);
      var room = el.main.clientHeight - parseFloat(getComputedStyle(el.main).paddingBottom) - (i ? 8 : 58) * u;
      for (var f = 1.5; f >= steps[i][1]; f -= .03) {
        el.card.style.setProperty('--f', (f * u) + 'px');
        el.card.style.setProperty('--g', (Math.min(f, 1.12) * u) + 'px');
        // offsetHeight, not scrollHeight: the soft shade behind the card reaches past it and must not count.
        if (el.card.offsetHeight <= room) { placeControls(); return; }
      }
    }
    placeControls();
  }

  /* ── Mirror the hidden app ── */
  function put(key, node, value, html) {
    if (seen[key] === value) return false;
    seen[key] = value;
    if (html) node.innerHTML = value; else node.textContent = value;
    return true;
  }
  function text(sel) { var n = $(sel); return n ? n.textContent.trim() : ''; }
  var lastMinute = -1, cardTimer = 0, cardKey = '', skipped = 0, dir = 1;
  function sync() {
    if (!wp) return;
    if (tv()) { tick(); syncTv(); return; }
    put('clock', el.time, text('#dig-time')); put('ampm', el.ampm, text('#dig-ampm'));
    put('hijri', el.hijri, text('#hijri-date')); put('greg', el.greg, text('#greg-date') + ' · ' + text('#loc-label'));
    put('badge', el.badges, Array.prototype.map.call(document.querySelectorAll('#sunnah-badges .sb-badge'), function (b) { return b.textContent; }).join(' · '));
    put('label', el.label, $('#next-label').innerHTML.replace(/ id="[^"]*"/g, ''), true);
    put('count', el.count, text('#next-count'));
    var rib = $('#next-ribbon').classList;
    el.next.classList.toggle('is-soon', rib.contains('is-soon'));
    el.next.classList.toggle('is-iqama', rib.contains('is-iqama'));
    var rows = document.querySelectorAll('#prayer-list .pr-row'), html = '';
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i], hm = $('.pr-hm', r);
      html += '<li class="' + (r.classList.contains('is-next') ? 'is-next' : r.classList.contains('is-past') ? 'is-past' : '') + '"><b>' +
        $('.pr-label', r).innerHTML + '</b><span>' + (hm ? hm.innerHTML : '') + '<small>' + $('small', r).innerHTML + '</small></span></li>';
    }
    if (put('rows', el.strip, html, true)) fitNames();
    tick();
    syncCard();
  }
  function tick() {
    var m = Math.floor(Date.now() / MIN);
    if (m === lastMinute) return;
    lastMinute = m;
    var p = app.wallpaper.prayer();
    if (p) el.bar.style.width = (p.progress * 100).toFixed(1) + '%';
    paintSky();
  }
  /* TV style: the app estimates its card's type size; between the panels a few long texts still came out taller than the
     card, so they step down until every line shows. */
  function fitTvCard() {
    var body = $('#pc-body'), all = ['#pc-intro', '#pc-text', '#pc-meaning', '#pc-ref'].map(function (q) { return $(q, body); }).filter(function (n) { return n && !n.hidden && n.textContent; });
    for (var i = 0; i < 16 && all.length; i++) {
      var last = all[all.length - 1];
      if (all[0].offsetTop >= 0 && last.offsetTop + last.offsetHeight <= body.clientHeight) return;
      all.forEach(function (n) { n.style.fontSize = parseFloat(getComputedStyle(n).fontSize) * .96 + 'px'; });
    }
  }
  var tvKey = '';
  function syncTv() {
    var t = $('#pc-text'), was = tvKey.split('|')[0];
    if (t.innerHTML + '|' + t.style.fontSize === tvKey) return;
    fitTvCard();
    tvKey = t.innerHTML + '|' + t.style.fontSize;
    if (t.innerHTML === was) return;
    clearTimeout(cardTimer);
    cardTimer = setTimeout(function () {
      if (tv() && parseFloat(getComputedStyle(t).fontSize) * tvScale < 18 && skipped < 40) { skipped++; app.wallpaper.step(dir); return; }
      skipped = 0; dir = 1;
    }, 60);
  }
  function syncCard() {
    var t = $('#pc-text'), key = t.innerHTML + '|' + text('#pc-meaning') + '|' + text('#pc-ref') + '|' + text('#pc-intro');
    if (key === cardKey) return;
    var first = !cardKey;
    cardKey = key;
    clearTimeout(cardTimer);
    if (!first) el.card.classList.add('is-out');
    cardTimer = setTimeout(function () {
      el.text.innerHTML = t.innerHTML;
      el.text.classList.toggle('is-hadith', t.classList.contains('is-hadith'));
      el.intro.textContent = text('#pc-intro');
      ['mean:#pc-meaning', 'ref:#pc-ref'].forEach(function (pair) {
        var a = pair.split(':'), src = $(a[1]);
        el[a[0]].textContent = src.hidden ? '' : src.textContent;
        el[a[0]].setAttribute('dir', src.getAttribute('dir') || 'auto');
      });
      fitCard();
      // A few very long hadiths cannot be read at a glance on a small screen; they stay in the app, the wallpaper moves on.
      if (parseFloat(getComputedStyle(el.text).fontSize) < 18 && skipped < 40) {
        skipped++;
        el.card.classList.add('is-out');
        app.wallpaper.step(dir);
        return;
      }
      skipped = 0; dir = 1;
      el.card.classList.remove('is-out');
    }, first ? 0 : 500);
  }

  /* ── Quiet controls ── */
  var ICON = {
    prev: '<svg viewBox="0 0 24 24" class="wp-flip"><path d="M9 5l7 7-7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24" class="wp-flip"><path d="M15 5l-7 7 7 7"/></svg>',
    pause: '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>',
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>',
    gear: '<svg viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>',
    close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };
  // [all, Quran, hadith & adhkar, hold this card, resume, until Ramadan]
  var WORDS = {
    ar: ['الكل', 'القرآن', 'الحديث والأذكار', 'تثبيت', 'متابعة', 'المتبقي على رمضان'], en: ['All', 'Quran', 'Hadith & Adhkar', 'Hold', 'Resume', 'Until Ramadan'],
    fr: ['Tout', 'Coran', 'Hadith et adhkar', 'Fixer', 'Reprendre', 'Avant le Ramadan'], tr: ['Tümü', 'Kur’an', 'Hadis ve zikir', 'Sabitle', 'Sürdür', 'Ramazan’a kalan'],
    ur: ['سب', 'قرآن', 'حدیث و اذکار', 'روکیں', 'جاری رکھیں', 'رمضان میں باقی'], id: ['Semua', 'Al-Qur’an', 'Hadis & zikir', 'Tahan', 'Lanjutkan', 'Menuju Ramadan'],
    bn: ['সব', 'কুরআন', 'হাদিস ও যিকির', 'স্থির রাখুন', 'চালিয়ে যান', 'রমযানের বাকি'], ms: ['Semua', 'Al-Quran', 'Hadis & zikir', 'Tahan', 'Sambung', 'Menjelang Ramadan'],
    ru: ['Все', 'Коран', 'Хадисы и зикр', 'Закрепить', 'Продолжить', 'До Рамадана'], de: ['Alle', 'Koran', 'Hadith & Dhikr', 'Anhalten', 'Fortsetzen', 'Bis Ramadan'],
    zh: ['全部', '古兰经', '圣训与记念', '固定', '继续', '距斋月'], es: ['Todo', 'Corán', 'Hadiz y dhikr', 'Fijar', 'Reanudar', 'Para Ramadán'],
    fa: ['همه', 'قرآن', 'حدیث و اذکار', 'ثابت', 'ادامه', 'مانده تا رمضان'], hi: ['सभी', 'क़ुरआन', 'हदीस और ज़िक्र', 'रोकें', 'जारी रखें', 'रमज़ान में शेष'],
    sw: ['Zote', 'Qurani', 'Hadithi na dhikri', 'Shikilia', 'Endelea', 'Kuelekea Ramadhani']
  };
  var KINDS = ['all', 'quran', 'hadith'];
  function labels() {
    var w = WORDS[(root.lang || 'ar').slice(0, 2)] || WORDS.en;
    el.kind.textContent = w[KINDS.indexOf(kind)];
    el.hold.innerHTML = held ? ICON.play : ICON.pause;
    el.hold.title = w[held ? 4 : 3]; el.hold.setAttribute('aria-label', el.hold.title);
    el.gear.title = T('settings'); el.gear.setAttribute('aria-label', el.gear.title);
  }
  function setKind(k) {
    if (KINDS.indexOf(k) < 0) return;
    kind = k;
    if (app) app.wallpaper.show(k);
    if (app && wp) labels();
  }
  var sleep = 0;
  function wake(e) {
    if (e.clientX < side('left') || e.clientX > W - side('right') || e.clientY > H - taskbar()) return;
    wp.classList.add('is-awake');
    clearTimeout(sleep);
    sleep = setTimeout(function () { wp.classList.remove('is-awake'); }, 3500);
  }

  function build() {
    wp = document.createElement('div');
    wp.id = 'wp';
    wp.innerHTML = '<div class="wp-layer" data-k="sky"></div><svg class="wp-layer" data-k="stars" aria-hidden="true"></svg><svg class="wp-layer" data-k="moon" aria-hidden="true"></svg>' +
      '<svg class="wp-layer wp-land" data-k="land" aria-hidden="true"></svg><div class="wp-in" data-k="inner"><header class="wp-head"><div class="wp-now"><div class="wp-clock"><span data-k="time"></span><small data-k="ampm"></small></div>' +
      '<div class="wp-dates" data-k="dates"><div class="wp-hijri" data-k="hijri"></div><div class="wp-greg"><span data-k="greg"></span><span class="wp-badges" data-k="badges"></span></div></div></div>' +
      '<div class="wp-next" data-k="next"><div class="wp-next-label" data-k="label"></div><div class="wp-count" data-k="count"></div><div class="wp-bar"><i data-k="bar"></i></div></div></header>' +
      '<main class="wp-main" data-k="main"><article class="wp-card" data-k="card"><div class="wp-intro" data-k="intro"></div><blockquote class="wp-text" dir="rtl" lang="ar" data-k="text"></blockquote>' +
      '<p class="wp-mean" data-k="mean"></p><div class="wp-ref" data-k="ref"></div></article>' +
      '</main><ol class="wp-strip" data-k="strip"></ol></div><div class="wp-ctl" data-k="ctl"><button type="button" data-k="prev">' + ICON.prev + '</button><button type="button" data-k="hold"></button><button type="button" data-k="fwd">' + ICON.next + '</button><button type="button" class="wp-kind" data-k="kind"></button><button type="button" class="wp-gear" data-k="gear">' + ICON.gear + '</button></div>' +
      '<section class="wp-sheet" data-k="sheet" role="dialog" aria-modal="true" tabindex="-1" hidden></section>';
    Array.prototype.forEach.call(wp.querySelectorAll('[data-k]'), function (n) { el[n.getAttribute('data-k')] = n; });
    document.body.appendChild(wp);
    el.prev.onclick = function () { dir = -1; app.wallpaper.step(-1); };
    el.fwd.onclick = function () { dir = 1; app.wallpaper.step(1); };
    el.hold.onclick = function () { held = !held; app.wallpaper.hold(held); labels(); };
    el.kind.onclick = function () { choose('show', KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length]); };
    el.gear.onclick = function () { openSheet(true); };
    el.sheet.onclick = pick;
    document.addEventListener('keydown', function (e) {
      if (el.sheet.hidden) return;
      if (e.key === 'Escape') openSheet(false);
      if (e.key !== 'Tab') return;
      var b = el.sheet.querySelectorAll('button:not(:disabled)'), last = b[b.length - 1], at = document.activeElement;
      if (e.shiftKey ? at === b[0] || at === el.sheet : at === last) { e.preventDefault(); (e.shiftKey ? last : b[0]).focus(); }
    });
    document.addEventListener('mousedown', function (e) { if (!api.remote && !el.sheet.hidden && !el.sheet.contains(e.target)) openSheet(false); });
    document.addEventListener('mousemove', wake, { passive: true });
    window.addEventListener('resize', layout);
    new MutationObserver(sync).observe($('#room-home'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    new MutationObserver(function () { seen = {}; labels(); layout(); sync(); drawSheet(); }).observe(root, { attributes: true, attributeFilter: ['lang', 'dir', 'data-theme'] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitCard(); fitNames(); });
  }
  function apply() {
    if (!app) return;
    root.classList.toggle('wp-sky-on', !tv());
    root.classList.toggle('wp-tv-on', tv());
    if (!wp) build();
    wp.classList.toggle('is-dim', !!opts.dim);
    wp.classList.toggle('is-plain', !opts.panels);
    seen = {}; panelKey = '';
    labels(); layout(); sync();
  }

  /* ── Settings, changed on the wallpaper itself ──
     A choice made here wins over the host's own panel (Lively, Wallpaper Engine) until that panel is changed again. */
  var STORE = 'itv-wallpaper', saved = { host: {}, own: {} }, kept = false, view = '', page = 0;
  function save() { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch (_) {} }
  function put1(name, value) { if (!set(name, value) && api.base) api.base(name, value); }
  function choose(name, value) {
    if (api.remote) { api.remote.save(name, value); return; }
    saved.own[name] = value; save();
    put1(name, value);
    drawSheet();
  }
  var settled = 0;
  function host(name, value) {
    var key = JSON.stringify(value);
    var same = !(name in saved.host) || saved.host[name] === key; // the host repeats its values at every start; later calls are the person's own
    saved.host[name] = key;
    if (same && name in saved.own && (!app || performance.now() < settled)) { save(); return; }
    delete saved.own[name]; save();
    put1(name, value); drawSheet();
  }
  function T(k) { var I = window.IslamicI18n; return I && I.t ? I.t(k) : k; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  // [layout, Live Sky, TV style, room for icons, both, right, left, none, inside the frames, moon & dhikr, empty, sky, follows the day,
  //  always night, change every, city, automatic, on, off, Lively hint, show, content, reset, done, colors]
  var SET = {
    ar: ['الشكل', 'السماء الحية', 'شكل التلفاز', 'مساحة الأيقونات', 'يمين ويسار', 'يمين', 'يسار', 'بدون', 'داخل الإطار', 'القمر والذكر', 'فارغ', 'السماء', 'تتبع الوقت', 'ليل دائمًا', 'التغيير كل', 'المدينة', 'تلقائي', 'تشغيل', 'إيقاف', 'لحفظ اختياراتك بعد إعادة التشغيل: فعّل Disk cache من إعدادات Lively.', 'المعروض', 'المحتوى', 'الوضع الأصلي', 'تم', 'الألوان'],
    en: ['Style', 'Live Sky', 'TV style', 'Room for icons', 'Both sides', 'Right', 'Left', 'None', 'Inside the frame', 'Moon & dhikr', 'Empty', 'Sky', 'Follows the day', 'Always night', 'Change every', 'City', 'Automatic', 'On', 'Off', 'To keep your choices after a restart, turn on Disk cache in Lively’s settings.', 'Show', 'Content', 'Reset', 'Done', 'Colors'],
    fr: ['Style', 'Ciel vivant', 'Style TV', 'Place des icônes', 'Deux côtés', 'Droite', 'Gauche', 'Aucune', 'Dans le cadre', 'Lune et dhikr', 'Vide', 'Ciel', 'Suit la journée', 'Toujours nuit', 'Changer toutes les', 'Ville', 'Automatique', 'Activé', 'Désactivé', 'Pour garder vos choix après un redémarrage, activez Disk cache dans les réglages de Lively.', 'Afficher', 'Contenu', 'Réinitialiser', 'Terminé', 'Couleurs'],
    tr: ['Görünüm', 'Canlı Gökyüzü', 'TV görünümü', 'Simge alanı', 'İki yan', 'Sağ', 'Sol', 'Yok', 'Çerçevenin içi', 'Ay ve zikir', 'Boş', 'Gökyüzü', 'Günü izler', 'Hep gece', 'Değişim süresi', 'Şehir', 'Otomatik', 'Açık', 'Kapalı', 'Seçimlerin yeniden başlatmadan sonra kalması için Lively ayarlarında Disk cache’i açın.', 'Göster', 'İçerik', 'Sıfırla', 'Bitti', 'Renkler'],
    ur: ['انداز', 'زندہ آسمان', 'ٹی وی انداز', 'آئیکنز کی جگہ', 'دونوں طرف', 'دائیں', 'بائیں', 'کوئی نہیں', 'فریم کے اندر', 'چاند اور ذکر', 'خالی', 'آسمان', 'وقت کے مطابق', 'ہمیشہ رات', 'تبدیلی ہر', 'شہر', 'خودکار', 'آن', 'آف', 'دوبارہ شروع ہونے کے بعد انتخاب محفوظ رکھنے کے لیے Lively کی ترتیبات میں Disk cache آن کریں۔', 'دکھائیں', 'مواد', 'اصل حالت', 'مکمل', 'رنگ'],
    id: ['Gaya', 'Langit Hidup', 'Gaya TV', 'Ruang ikon', 'Dua sisi', 'Kanan', 'Kiri', 'Tidak ada', 'Isi bingkai', 'Bulan & zikir', 'Kosong', 'Langit', 'Ikuti waktu', 'Selalu malam', 'Ganti setiap', 'Kota', 'Otomatis', 'Aktif', 'Nonaktif', 'Agar pilihan tetap tersimpan setelah mulai ulang, aktifkan Disk cache di pengaturan Lively.', 'Tampilkan', 'Konten', 'Atur ulang', 'Selesai', 'Warna'],
    bn: ['ধরন', 'জীবন্ত আকাশ', 'টিভি ধরন', 'আইকনের জায়গা', 'দুই পাশে', 'ডানে', 'বামে', 'নেই', 'ফ্রেমের ভেতরে', 'চাঁদ ও যিকির', 'খালি', 'আকাশ', 'সময় অনুযায়ী', 'সবসময় রাত', 'বদলাবে প্রতি', 'শহর', 'স্বয়ংক্রিয়', 'চালু', 'বন্ধ', 'রিস্টার্টের পরেও পছন্দ রাখতে Lively-এর সেটিংসে Disk cache চালু করুন।', 'দেখাবে', 'বিষয়বস্তু', 'রিসেট', 'সম্পন্ন', 'রং'],
    ms: ['Gaya', 'Langit Hidup', 'Gaya TV', 'Ruang ikon', 'Dua sisi', 'Kanan', 'Kiri', 'Tiada', 'Dalam bingkai', 'Bulan & zikir', 'Kosong', 'Langit', 'Ikut waktu', 'Sentiasa malam', 'Tukar setiap', 'Bandar', 'Automatik', 'Hidup', 'Mati', 'Untuk mengekalkan pilihan selepas mula semula, hidupkan Disk cache dalam tetapan Lively.', 'Papar', 'Kandungan', 'Set semula', 'Selesai', 'Warna'],
    ru: ['Стиль', 'Живое небо', 'Стиль ТВ', 'Место для значков', 'С двух сторон', 'Справа', 'Слева', 'Нет', 'Внутри рамки', 'Луна и зикр', 'Пусто', 'Небо', 'По времени суток', 'Всегда ночь', 'Менять каждые', 'Город', 'Автоматически', 'Вкл.', 'Выкл.', 'Чтобы выбор сохранялся после перезапуска, включите Disk cache в настройках Lively.', 'Показывать', 'Содержимое', 'Сбросить', 'Готово', 'Цвета'],
    de: ['Stil', 'Lebendiger Himmel', 'TV-Stil', 'Platz für Symbole', 'Beide Seiten', 'Rechts', 'Links', 'Keiner', 'Im Rahmen', 'Mond & Dhikr', 'Leer', 'Himmel', 'Nach Tageszeit', 'Immer Nacht', 'Wechsel alle', 'Stadt', 'Automatisch', 'Ein', 'Aus', 'Damit die Auswahl nach einem Neustart bleibt, Disk cache in den Lively-Einstellungen einschalten.', 'Anzeigen', 'Inhalt', 'Zurücksetzen', 'Fertig', 'Farben'],
    zh: ['样式', '实时天空', '电视样式', '图标区域', '两侧', '右侧', '左侧', '无', '边框内', '月亮与记念', '空白', '天空', '随时间变化', '始终夜晚', '更换间隔', '城市', '自动', '开', '关', '要在重启后保留选择，请在 Lively 设置中开启 Disk cache。', '显示内容', '内容', '重置', '完成', '颜色'],
    es: ['Estilo', 'Cielo vivo', 'Estilo TV', 'Espacio para iconos', 'Ambos lados', 'Derecha', 'Izquierda', 'Ninguno', 'Dentro del marco', 'Luna y dhikr', 'Vacío', 'Cielo', 'Sigue el día', 'Siempre noche', 'Cambiar cada', 'Ciudad', 'Automático', 'Sí', 'No', 'Para conservar tus opciones tras reiniciar, activa Disk cache en los ajustes de Lively.', 'Mostrar', 'Contenido', 'Restablecer', 'Listo', 'Colores'],
    fa: ['سبک', 'آسمان زنده', 'سبک تلویزیون', 'جای آیکون‌ها', 'دو طرف', 'راست', 'چپ', 'هیچ', 'درون قاب', 'ماه و ذکر', 'خالی', 'آسمان', 'همراه زمان', 'همیشه شب', 'تغییر هر', 'شهر', 'خودکار', 'روشن', 'خاموش', 'برای ماندن انتخاب‌ها پس از راه‌اندازی دوباره، Disk cache را در تنظیمات Lively روشن کنید.', 'نمایش', 'محتوا', 'بازنشانی', 'تمام', 'رنگ‌ها'],
    hi: ['शैली', 'जीवंत आकाश', 'टीवी शैली', 'आइकन की जगह', 'दोनों ओर', 'दाएँ', 'बाएँ', 'नहीं', 'फ़्रेम के भीतर', 'चाँद और ज़िक्र', 'खाली', 'आकाश', 'समय के अनुसार', 'हमेशा रात', 'बदलें हर', 'शहर', 'स्वचालित', 'चालू', 'बंद', 'रीस्टार्ट के बाद भी पसंद बनी रहे, इसके लिए Lively की सेटिंग में Disk cache चालू करें।', 'दिखाएँ', 'सामग्री', 'रीसेट', 'हो गया', 'रंग'],
    sw: ['Mtindo', 'Anga Hai', 'Mtindo wa TV', 'Nafasi ya ikoni', 'Pande mbili', 'Kulia', 'Kushoto', 'Hakuna', 'Ndani ya fremu', 'Mwezi na dhikri', 'Tupu', 'Anga', 'Hufuata muda', 'Usiku daima', 'Badilisha kila', 'Mji', 'Otomatiki', 'Washa', 'Zima', 'Ili chaguo zibaki baada ya kuwasha upya, washa Disk cache kwenye mipangilio ya Lively.', 'Onyesha', 'Maudhui', 'Weka upya', 'Tayari', 'Rangi']
  };
  var NAMES = { ar: 'العربية', en: 'English', fr: 'Français', tr: 'Türkçe', ur: 'اردو', id: 'Indonesia', bn: 'বাংলা', ms: 'Melayu', ru: 'Русский', de: 'Deutsch', zh: '中文', es: 'Español', fa: 'فارسی', hi: 'हिन्दी', sw: 'Kiswahili' };
  var THEMES = [['royal-navy', 'themeRoyalNavy'], ['madinah-emerald', 'themeMadinahEmerald'], ['makkah-kiswah', 'themeMakkahKiswah'], ['andalus-sand', 'themeAndalusSand'], ['damascus-teal', 'themeDamascusTeal']]; // dot colors: wallpaper-sky.css
  var THEME_LIST = ['damascus-teal', 'royal-navy', 'madinah-emerald', 'makkah-kiswah', 'andalus-sand']; // stable Lively/desktop dropdown indices
  var EVERY = [[45, 'second'], [120, 'minute'], [300, 'minute'], [900, 'minute'], [3600, 'hour']];
  var MARK = {
    look: '<path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1.5 0 2.1-1 1.7-2.2-.5-1.500.5-2.600 2-2.600h2.200c1.700 0 2.900-1.200 2.900-3.200 0-5.300-4-9.600-8.800-9.600z"/><path d="M7.600 12.200h.01M9.700 7.900h.01M14.500 7.700h.01"/>',
    content: '<path d="M12 6.500C9.800 5 7 4.600 3.800 4.800v13c3.200-.2 6 .2 8.200 1.700 2.200-1.500 5-1.900 8.200-1.700v-13C17 4.600 14.200 5 12 6.500zM12 6.500v13"/>',
    city: '<path d="M12 21s6.500-5.700 6.500-11a6.500 6.500 0 1 0-13 0c0 5.300 6.500 11 6.500 11z"/><circle cx="12" cy="10" r="2.300"/>',
    language: '<circle cx="12" cy="12" r="8.600"/><path d="M3.400 12h17.200M12 3.400c5 5 5 12.200 0 17.200M12 3.400c-5 5-5 12.200 0 17.200"/>',
    dim: '<path d="M19.500 14.200A7.800 7.800 0 0 1 9.800 4.500a7.800 7.800 0 1 0 9.700 9.700z"/>',
    panels: '<path d="M12 3v3M8 10.500c0-2.300 3-2.500 4-4.500 1 2 4 2.200 4 4.500zM8.300 10.500l-1.500 3.700L9 19h6l2.200-4.800-1.500-3.700M10.500 21.500h3"/>',
    auto: '<circle cx="12" cy="12" r="3.700"/><path d="M12 3.500v2M12 18.500v2M3.500 12h2M18.500 12h2M6 6l1.400 1.400M16.600 16.600L18 18M18 6l-1.400 1.400M7.400 16.600L6 18"/>',
    screen: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M3 14l5-4.5 4 3.5 3-2.5 6 4.5M9 21h6M12 17v4"/>',
    check: '<path d="M5.500 12.500l4.300 4.300 8.700-9.300"/>'
  };
  MARK.night = MARK.dim;
  function mark(k) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + MARK[k] + '</svg>'; }
  /* The two styles, drawn small with the choices made so far: colours, hour of the day and icon room. */
  function thumb(kind) {
    var p = app.wallpaper.prayer(), W = 520, H = 206, sky = opts.sky === 'night' || !p ? SKY.night : skyAt(Date.now(), p.times), d = '', x, r = rng(31), i;
    var th = THEMES.filter(function (t) { return t[0] === app.getState().theme; })[0] || THEMES[0], tint = TINT[th[0]], light = th[0] === 'andalus-sand';
    var l = opts.icons === 'both' || opts.icons === 'left', rt = opts.icons === 'both' || opts.icons === 'right', a = l ? 74 : 22, b = rt ? W - 74 : W - 22, line = function (cx, y, w, h, o) {
      return '<rect x="' + (cx - w / 2) + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="' + h / 2 + '" fill="#fff" opacity="' + o + '"/>';
    };
    if (kind === 'sky') {
      x = (a + b) / 2;
      d = '<defs><linearGradient id="wp-ts" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + sky[0] + '"/><stop offset=".55" stop-color="' + sky[1] + '"/><stop offset="1" stop-color="' + mix(sky[1], sky[2], .85) + '"/></linearGradient></defs><path fill="url(#wp-ts)" d="M0 0h520v206H0z"/>';
      for (i = 0; i < 34; i++) d += '<circle cx="' + (r() * W).toFixed(0) + '" cy="' + (r() * 120).toFixed(0) + '" r="' + (.6 + r()).toFixed(1) + '" fill="#fff" opacity="' + (sky[3] * (.35 + r() * .5)).toFixed(2) + '"/>';
      d += '<path fill="' + mix(sky[0], '#050b18', .7) + '" d="' + houses(rng(5), W, 168, 4, 18, 34) + mosque(x, 168, .27) + '"/>' + line(x, 32, 210, 9, .95) + line(x, 50, 150, 9, .95) + line(x, 68, 90, 5, .6);
      for (i = 0; i < 6; i++) d += '<rect x="' + (a + 6 + i * (b - a - 6) / 6) + '" y="176" width="' + ((b - a) / 6 - 12) + '" height="9" rx="4" fill="' + (i === 2 ? '#F0CE7E' : '#fff') + '" opacity="' + (i === 2 ? 1 : .22) + '"/>';
    } else {
      var rtl = root.dir === 'rtl', mw = 118, m = rtl ? b - 8 - mw : a + 8, k = rtl ? a + 8 : m + mw + 14, kw = b - a - mw - 30;
      d = '<path fill="' + (light ? '#EFE6D4' : mix(tint[0], '#04090f', .35)) + '" d="M0 0h520v206H0z"/><rect x="' + k + '" y="30" width="' + kw + '" height="158" rx="9" fill="' + (light ? '#2e2519' : tint[2]) + '" stroke="#D9B66A" stroke-opacity=".7"/>' +
        '<path fill="' + (light ? '#2b2013' : tint[1]) + '" stroke="#E9C679" stroke-width="1.6" d="M' + m + ' 188V72q0-26 ' + mw / 2 + '-46 ' + mw / 2 + ' 20 ' + mw / 2 + ' 46v116z"/><circle cx="' + (m + mw / 2) + '" cy="66" r="15" fill="#F3E9CC" stroke="#C9A24A" stroke-width="2"/><path d="M' + (m + mw / 2) + ' 57v9l6 4" fill="none" stroke="#3a2c10" stroke-width="1.6"/>' +
        line(k + kw / 2, 78, kw * .6, 9, .95) + line(k + kw / 2, 97, kw * .44, 9, .95) + line(k + kw / 2, 120, kw * .34, 5, .6);
      for (i = 0; i < 4; i++) d += line(m + mw / 2, 94 + i * 15.5, mw - 30, 4, .5);
      d += '<rect x="' + (m + 6) + '" y="158" width="' + (mw - 12) + '" height="16" rx="5" fill="#EBC873"/>';
    }
    [[l, 6], [rt, W - 62]].forEach(function (q) {
      if (!q[0]) return;
      var x0 = q[1], at = function (n) { return x0 + n; };
      d += '<path fill="' + (kind === 'sky' ? '#071630' : tint[1]) + '" fill-opacity=".72" stroke="#FFE2A0" stroke-opacity=".7" stroke-width="1.300" d="M' + at(0) + ' 230V46q0-14 28-27 28 13 28 27v184z"/>';
      for (i = 0; i < 8; i++) d += '<rect x="' + at(i % 2 ? 33 : 10) + '" y="' + (52 + (i >> 1) * 34) + '" width="13" height="13" rx="3.500" fill="#fff" opacity=".34"/>';
    });
    return '<svg class="wp-thumb" viewBox="0 0 520 206" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + d + '</svg>';
  }
  function room(k) {
    var bar = function (x) { return '<path class="is-on" d="M' + x + ' 5.500h6.500v17H' + x + 'z"/>'; };
    return '<svg class="wp-room" viewBox="0 0 48 28" aria-hidden="true"><rect x="1.500" y="1.500" width="45" height="25" rx="4"/>' + (k === 'both' || k === 'left' ? bar(5) : '') + (k === 'both' || k === 'right' ? bar(36.5) : '') + '</svg>';
  }
  // City and language are facts about the person, not looks, so Reset leaves them alone.
  var FIRST = { style: 'sky', icons: 'both', panels: true, sky: 'auto', show: 'all', every: 120, theme: 'royal-navy', nightDim: false };
  function words() { return SET[(root.lang || 'ar').slice(0, 2)] || SET.en; }
  function span(e) {
    var n = e[1] === 'hour' ? 1 : e[1] === 'minute' ? e[0] / 60 : e[0];
    try { return new Intl.NumberFormat(root.lang + '-u-nu-' + ($('#dig-time').textContent.match(/[٠-٩]/) ? 'arab' : /[۰-۹]/.test($('#dig-time').textContent) ? 'arabext' : 'latn'), { style: 'unit', unit: e[1], unitDisplay: root.lang === 'ar' ? 'long' : 'short' }).format(n); } catch (_) { return n + ' ' + e[1]; }
  }
  function chip(name, value, label, on, extra) {
    return '<button type="button" data-n="' + name + '" data-v="' + esc(value) + '" aria-pressed="' + !!on + '"' + (extra || '') + '>' + label + '</button>';
  }
  function field(label, body, now) { return '<div class="wp-field"><div class="wp-label">' + esc(label) + (now ? ' <em>' + esc(now) + '</em>' : '') + '</div>' + body + '</div>'; }
  function seg(name, now, items) { return '<div class="wp-seg">' + items.map(function (i) { return chip(name, i[0], (i[2] || '') + '<span>' + esc(i[1]) + '</span>', String(now) === String(i[0])); }).join('') + '</div>'; }
  function toggle(name, on, icon, label, note, off) {
    return '<button type="button" class="wp-line" role="switch" aria-checked="' + !!on + '" data-n="' + name + '" data-v="' + (on ? 0 : 1) + '"' + (off ? ' disabled' : '') + '>' + mark(icon) + '<span>' + esc(label) + (note ? '<small>' + esc(note) + '</small>' : '') + '</span><i class="wp-switch"></i></button>';
  }
  function go(to, icon, label, value) { return '<button type="button" class="wp-line" data-go="' + esc(to) + '">' + mark(icon) + '<span>' + esc(label) + '</span><em>' + esc(value) + '</em>' + ICON.next + '</button>'; }
  function group(icon, title, body) { return '<section class="wp-group"><h3>' + mark(icon) + esc(title) + '</h3>' + body + '</section>'; }
  function grid(items, per) {
    // Desktop has a scrollable dialog, so a country can be reached without paging.
    if (api.remote) return '<div class="wp-grid">' + items.join('') + '</div>';
    var pages = Math.ceil(items.length / per);
    if (page < 0) page = Math.max(0, items.findIndex(function (h) { return h.indexOf('aria-pressed="true"') > 0; })) / per | 0; // open on the current choice
    page = Math.max(0, Math.min(page, pages - 1));
    return '<div class="wp-grid' + (pages > 1 ? ' is-paged' : '') + '">' + items.slice(page * per, page * per + per).join('') + '</div>' + (pages < 2 ? '' :
      '<div class="wp-pages"><button type="button" data-page="-1"' + (page ? '' : ' disabled') + '>' + ICON.prev + '</button><button type="button" data-page="1"' + (page < pages - 1 ? '' : ' disabled') + '>' + ICON.next + '</button></div>');
  }
  function drawSheet() {
    if (!el.sheet || el.sheet.hidden) return;
    var w = words(), k = WORDS[(root.lang || 'ar').slice(0, 2)] || WORDS.en, s = app.getState(), ar = root.lang === 'ar', title = T(api.remote ? 'dtWallpaper' : 'settings'), body;
    var cities = app.wallpaper.cities(), here = cities.filter(function (c) { return c.id === s.cityId; })[0], zone = !api.zone || !!api.zone(), auto = zone && (!opts.city || String(opts.city).toLowerCase() === 'auto');
    var place = auto ? (api.remote ? api.remote.place() : app.wallpaper.place()) : '';
    var land = function (c) { return ar ? c.countryAr : c.countryEn; };
    if (view === 'language') {
      title = T('langLabel');
      body = grid((api.remote ? [chip('language', 'auto', esc(w[16]), s.lang === 'auto')] : []).concat(Object.keys(NAMES).map(function (c) { return chip('language', c, NAMES[c], s.lang === c); })), 45);
    } else if (view === 'city') {
      title = T('pickCountryTitle');
      var lands = {};
      cities.forEach(function (c) { lands[c.countryEn] = land(c); });
      body = grid((zone ? [chip('city', 'auto', esc(w[16]), auto)] : []).concat(Object.keys(lands).sort(function (a, b) { return lands[a].localeCompare(lands[b], root.lang); }).map(function (c) {
        return '<button type="button" data-go="city:' + esc(c) + '" aria-pressed="' + !!(!auto && here && here.countryEn === c) + '">' + esc(lands[c]) + '</button>';
      })), 45);
    } else if (view.indexOf('city:') === 0) {
      title = T('pickCityTitle');
      body = grid(cities.filter(function (c) { return c.countryEn === view.slice(5); }).map(function (c) { return chip('city', c.id, esc(ar ? c.ar : c.en), !auto && c.id === s.cityId); }), 45);
    } else {
      var theme = THEMES.filter(function (t) { return t[0] === s.theme; })[0], live = api.remote && api.remote.live && api.remote.live();
      body = (live ? toggle('live', live.on, 'screen', live.label, live.note, live.busy) : '') + '<div class="wp-styles">' + [['sky', w[1]], ['classic', w[2]]].map(function (i) { return chip('style', i[0], thumb(i[0]) + '<b>' + esc(i[1]) + '<i>' + mark('check') + '</i></b>', opts.style === i[0]); }).join('') + '</div><div class="wp-cols">' +
        group('look', T('themeLabel'),
          (tv() ? field(w[24], '<div class="wp-seg wp-dots">' + THEMES.map(function (t) { return chip('theme', t[0], '<i></i>', s.theme === t[0], ' title="' + esc(T(t[1])) + '" aria-label="' + esc(T(t[1])) + '"'); }).join('') + '</div>', theme && T(theme[1])) :
            field(w[11], seg('sky', opts.sky, [['auto', w[12], mark('auto')], ['night', w[13], mark('night')]]))) +
          field(w[3], seg('icons', opts.icons, [['both', w[4], room('both')], ['right', w[5], room('right')], ['left', w[6], room('left')], ['none', w[7], room('none')]])) +
          toggle('panels', opts.panels, 'panels', w[8], w[9], opts.icons === 'none') + toggle('nightDim', opts.dim, 'dim', T('nightDim'))) +
        group('content', w[21],
          field(w[20], seg('show', kind, KINDS.map(function (n, i) { return [n, k[i]]; }))) +
          field(w[14], seg('every', opts.every, EVERY.map(function (e) { return [e[0], span(e)]; }))) +
          go('city', 'city', w[15], auto ? (place ? place + ' · ' : '') + w[16] : here ? (ar ? here.ar : here.en) : opts.city) + go('language', 'language', T('langLabel'), s.lang === 'auto' ? w[16] : NAMES[s.lang] || s.lang)) + '</div>' +
        '<footer><button type="button" class="wp-reset" data-reset="1">' + esc(w[22]) + '</button><p>' + (api.lively && !kept ? esc(w[19]) : '') + '</p><button type="button" class="wp-done" data-close="1">' + esc(w[23]) + '</button></footer>';
    }
    var f = document.activeElement, back = el.sheet.contains(f) && f.getAttribute('data-n');
    if (!api.remote && back) back = '[data-n="' + back + '"]' + (f.getAttribute('role') === 'switch' ? '' : '[data-v="' + f.getAttribute('data-v') + '"]');
    if (!api.remote) el.sheet.style.setProperty('--sheet', tv() ? mix((TINT[s.theme] || TINT['royal-navy'])[1], '#05080f', .25) : '#08111F');
    el.sheet.setAttribute('aria-label', title);
    el.sheet.innerHTML = '<header>' + (view ? '<button type="button" class="wp-round" data-go="' + (view.indexOf('city:') ? '' : 'city') + '" aria-label="' + esc(T('back')) + '">' + ICON.prev + '</button>' :
      '<svg class="wp-star" viewBox="0 0 48 48" aria-hidden="true"><path d="M11 11h26v26H11z"/><path d="M11 11h26v26H11z" transform="rotate(45 24 24)"/><circle cx="24" cy="24" r="5.500"/></svg>') +
      '<h2>' + esc(title) + '</h2><button type="button" class="wp-round" data-close="1" aria-label="' + esc(T('close')) + '">' + ICON.close + '</button></header>' + body;
    if (api.remote) { api.remote.drawn(view, f); return; }
    fitSheet();
    if (back && (back = $(back, el.sheet))) back.focus(); else el.sheet.focus();
  }
  var idle = 0;
  function rest() { clearTimeout(idle); if (!api.remote) idle = setTimeout(function () { openSheet(false); }, 90000); }
  function openSheet(on) {
    clearTimeout(idle);
    if (!on && api.remote) { api.remote.close(); return; }
    el.sheet.hidden = !on;
    wp.classList.toggle('is-set', on);
    view = ''; page = 0;
    if (on) drawSheet(); else { wp.classList.remove('is-awake'); document.activeElement && document.activeElement.blur(); }
    if (on) rest();
  }
  function pick(e) {
    var b = e.target.closest('button');
    rest();
    if (!b || b.disabled) return;
    if (b.hasAttribute('data-close')) {
      if (api.remote) api.remote.close(b.classList.contains('wp-done')); else openSheet(false);
      return;
    }
    if (b.hasAttribute('data-reset')) {
      if (api.remote) api.remote.reset(FIRST); else Object.keys(FIRST).forEach(function (n) { choose(n, FIRST[n]); });
      return;
    }
    if (b.hasAttribute('data-page')) { page += +b.getAttribute('data-page'); drawSheet(); return; }
    if (b.hasAttribute('data-go')) { view = b.getAttribute('data-go'); page = -1; drawSheet(); return; }
    var n = b.getAttribute('data-n'), v = b.getAttribute('data-v');
    if (n === 'live') { api.remote.show(v === '1'); return; }
    if (n === 'panels' || n === 'nightDim') v = v === '1';
    if (n === 'every') v = +v;
    if (n === 'city' || n === 'language') { view = ''; page = 0; }
    choose(n, v);
  }

  function set(name, value) {
    if (name === 'style') opts.style = value === 'classic' || value === 1 ? 'classic' : 'sky';
    else if (name === 'icons') opts.icons = typeof value === 'number' ? ['both', 'left', 'right', 'none'][value] || 'both' : value;
    else if (name === 'panels') opts.panels = !!value;
    else if (name === 'sky') opts.sky = value === 'night' || value === 1 ? 'night' : 'auto';
    else if (name === 'show') { setKind(typeof value === 'number' ? KINDS[value] : value); return true; }
    else if (name === 'nightDim') opts.dim = !!value;
    else if (name === 'every') { opts.every = typeof value === 'number' && value < 10 ? EVERY[value][0] : +value; if (app) app.wallpaper.every(opts.every); return true; }
    else { if (name === 'city' || name === 'home') { if (name === 'city') opts.city = value; setTimeout(function () { lastMinute = -1; if (wp) sync(); drawSheet(); }, 80); } return false; }
    apply();
    return true;
  }

  function back() {
    if (!view) { openSheet(false); return; }
    view = view.indexOf('city:') === 0 ? 'city' : '';
    drawSheet();
  }

  // The desktop reuses the renderer and previews with an isolated model. No wallpaper
  // boot, host listeners, localStorage or setters on the running desktop app.
  var api = { host: host, set: set, skyAt: skyAt, redraw: drawSheet };
  if (document.currentScript && document.currentScript.hasAttribute('data-options')) {
    window.WallpaperSheet = function (node, controller) {
      var lists = { style: ['sky', 'classic'], icons: ['both', 'left', 'right', 'none'], sky: ['auto', 'night'],
        show: KINDS, every: EVERY.map(function (e) { return e[0]; }), theme: THEME_LIST, language: Object.keys(NAMES).concat('auto') };
      var state;
      app = { getState: function () { return state; }, wallpaper: window.__ISLAMIC_APP__.wallpaper };
      api.remote = controller;
      el.sheet = node;
      node.onclick = pick;
      return {
        back: back,
        stored: function (name, value) { return lists[name] ? lists[name].indexOf(value) : value; },
        render: function (values, first) {
          if (first) view = '';
          function read(n) { return lists[n][values[n]] || FIRST[n]; }
          opts = { style: read('style'), icons: read('icons'), panels: values.panels !== false, sky: read('sky'),
            dim: !!values.nightDim, every: read('every'), city: values.city || 'auto' };
          kind = read('show');
          state = { lang: read('language') || 'auto', cityId: opts.city, theme: read('theme') };
          drawSheet();
        }
      };
    };
    return;
  }

  /* Host settings arrive before or after boot; both orders end in the same place. */
  window.WallpaperSky = api;
  try { var old = JSON.parse(localStorage.getItem(STORE)); if (old && old.host && old.own) { saved = old; kept = true; } } catch (_) {}
  (function wait() {
    var a = window.__ISLAMIC_APP__;
    if (!a || !a.wallpaper || !a.wallpaper.prayer() || !$('#prayer-list .pr-row')) { setTimeout(wait, 60); return; }
    app = a;
    Object.keys(saved.own).forEach(function (n) { put1(n, saved.own[n]); });
    app.wallpaper.every(opts.every);
    if (kind !== 'all') app.wallpaper.show(kind);
    settled = performance.now() + 4000;
    apply();
  })();
})();
