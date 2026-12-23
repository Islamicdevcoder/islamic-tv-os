/* Islamic TV OS · Live wallpaper «Live Sky» layout (wallpaper package only).
   The shared app keeps computing times, dates and cards inside the hidden #stage; this file only draws them for a
   desktop: a sky that follows the day's real prayer times, a crisp skyline, and text clear of the desktop icons.
   The sky repaints once a minute and nothing animates, so it costs next to nothing. */
(function () {
  'use strict';
  var root = document.documentElement;
  var NS = 'http://www.w3.org/2000/svg';
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var opts = { style: 'sky', icons: 'both', panels: true, dim: false };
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
    d += minaret(cx - f(152), base, f(292), f(15)) + minaret(cx + f(152), base, f(292), f(15));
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
    // The moon hangs in the empty stretch of the header; with no room there it moves below, beside the text.
    var a = el.dates.getBoundingClientRect(), b = el.next.getBoundingClientRect(), w = W / u;
    var from = Math.min(a.right, b.right) / u, to = Math.max(a.left, b.left) / u, x = (from + to) / 2, y = Math.min(150, H / u * .115);
    if (wp.classList.contains('is-tall') || to - from < 110) { x = w * .88; y = Math.max(a.bottom, b.bottom) / u + 110; }
    var outer = right ? 1 : 0, inner = c > 0 ? 1 - outer : outer;
    var s = el.moon, home = opts.panels && $('.wp-side[data-hold="moon"] .wp-side-art', wp);
    el.moon.textContent = '';
    if (home) {
      // Inside its panel the moon shows tonight's phase all day, softer in daylight.
      s = home; s.textContent = ''; x = s.clientWidth / u / 2; y = x * 1.95;
      el.moon.style.opacity = 0;
      s.style.opacity = (.72 + .28 * night).toFixed(2);
    } else {
      el.moon.style.opacity = Math.max(0, Math.min(1, (night - .15) * 1.6)).toFixed(2);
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
    el.sky.style.background = 'radial-gradient(ellipse 75% 46% at ' + ((W + side('left') - side('right')) / W * 50).toFixed(1) + '% 84%, ' + c[2] + ' 0%, transparent 100%), linear-gradient(180deg, ' +
      c[0] + ' 0%, ' + c[1] + ' 52%, ' + mix(c[1], c[2], .8) + ' 86%)';
    el.stars.style.opacity = night.toFixed(2);
    el.lights.style.opacity = Math.min(1, night * 1.3).toFixed(2);
    el.far.setAttribute('fill', mix(mix(c[1], c[2], .45), '#081226', .42));
    el.nearA.setAttribute('stop-color', mix(c[0], '#050b18', .62));
    el.nearB.setAttribute('stop-color', '#050b18');
    drawMoon(now, p.lat || 0, night);
    paintPanels(now, p.times, night);
  }

  /* ── Icon panels ── */
  var CELL = 75; // Windows' default icon pitch in CSS pixels, at every display scale
  function side(which) {
    if (opts.icons !== 'both' && opts.icons !== which || (wp && wp.classList.contains('is-tall') && opts.icons === 'both' && which === 'right')) return 0;
    var min = Math.max(CELL * 2 + 8, 200 * u);
    // Icons sit on a grid that starts at the left edge, so the right panel also covers the grid's leftover pixels.
    return Math.round(which === 'left' ? min : Math.max(min, W - Math.floor(W / CELL) * CELL + CELL * 2 + 3));
  }
  function drawPanels() {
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
      svg('stop', { offset: 0, 'stop-color': '#071630', 'stop-opacity': .5 }, g); svg('stop', { offset: 1, 'stop-color': '#050d20', 'stop-opacity': .66 }, g);
      var p = svg('pattern', { id: id + 'p', width: 34, height: 34, patternUnits: 'userSpaceOnUse', patternTransform: 'translate(' + (cx - 17).toFixed(1) + ' 0)' }, defs);
      ['M17 3l4.1 9.9L31 17l-9.9 4.1L17 31l-4.1-9.9L3 17l9.9-4.1z', 'M7.1 7.1h19.8v19.8H7.1z', 'M0 17h3M31 17h3M17 0v3M17 31v3'].forEach(function (d) {
        svg('path', { d: d, fill: 'none', stroke: '#FFE2A0', 'stroke-width': .9 }, p);
      });
      svg('rect', { width: w, height: h, rx: 16, fill: 'url(#' + id + 'g)' }, s);
      svg('path', { d: 'M0 0H' + w + 'V' + h + 'H0Z' + arch(0), fill: 'url(#' + id + 'p)', 'fill-rule': 'evenodd', opacity: .42 }, s);
      svg('path', { d: arch(0), fill: 'rgba(10,26,54,.34)', stroke: '#FFE2A0', 'stroke-opacity': .62, 'stroke-width': 1.5 }, s);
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
    var d = now >= t[0] && now < t[2] || now >= t[3] && now < t[5] ? ['سبحان الله وبحمده', 'مائة مرة صباحًا ومساءً', 'مسلم ٢٦٩٢'] :
      now >= t[2] && now < t[3] ? ['لا حول ولا قوة إلا بالله', 'كنز من كنوز الجنة', 'متفق عليه'] : ['باسمك اللهم أموت وأحيا', 'عند النوم', 'البخاري ٦٣٢٤'];
    var ar = (root.lang || 'ar').slice(0, 2) === 'ar', next = moon ? app.wallpaper.ramadan() : null;
    var key = d[0] + root.lang + (next ? next.days + next.text : '') + (moon ? 'm' : '') + (dhikr ? 'd' : '') + wp.querySelectorAll('.wp-side-in b').length;
    if (key === panelKey) return;
    var w = WORDS[(root.lang || 'ar').slice(0, 2)] || WORDS.en;
    if (dhikr) $('.wp-side-in', dhikr).innerHTML = '<b lang="ar" dir="rtl">' + d[0] + '</b><small lang="ar" dir="rtl">' + (ar ? d[1] + '<br>' : '') + d[2] + '</small>';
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
    u = tall ? Math.min(W / 1080, H / 1500) : Math.min(W / 1920, H / 1080);
    wp.style.setProperty('--u', u + 'px');
    wp.style.setProperty('--task', taskbar() + 'px');
    wp.setAttribute('data-icons', opts.icons);
    drawPanels(); drawStars(); drawLand(); paintSky(); fitCard(); fitNames();
  }
  /* Long translated prayer names step down a little instead of being cut. */
  function fitNames() {
    Array.prototype.forEach.call(el.strip.querySelectorAll('b'), function (b) {
      b.style.fontSize = '';
      if (b.scrollWidth > b.clientWidth) b.style.fontSize = Math.max(14, 23 * b.clientWidth / b.scrollWidth - .4) * u + 'px';
    });
  }
  function fitCard() {
    // Largest type that fits. A long hadith first takes the space over the skyline, then drops its short comment, and
    // only then goes smaller. The scripture itself is never cut.
    var steps = [['', .76], ['is-long', .7], ['is-long is-bare', .3]];
    for (var i = 0; i < steps.length; i++) {
      wp.classList.toggle('is-long', steps[i][0].indexOf('is-long') >= 0);
      wp.classList.toggle('is-bare', steps[i][0].indexOf('is-bare') >= 0);
      var room = el.main.clientHeight - parseFloat(getComputedStyle(el.main).paddingBottom);
      for (var f = 1.12; f >= steps[i][1]; f -= .03) {
        el.card.style.setProperty('--f', (f * u) + 'px');
        if (el.card.scrollHeight <= room && el.card.scrollWidth <= el.main.clientWidth + 1) return;
      }
    }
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
    if (!wp || wp.hidden) return;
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
    var m = Math.floor(Date.now() / MIN);
    if (m !== lastMinute) {
      lastMinute = m;
      var p = app.wallpaper.prayer();
      if (p) el.bar.style.width = (p.progress * 100).toFixed(1) + '%';
      paintSky();
    }
    syncCard();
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
    play: '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>'
  };
  // [all, Quran, hadith & adhkar, hold this card, resume, until Ramadan]
  var WORDS = {
    ar: ['الكل', 'القرآن', 'الحديث والأذكار', 'تثبيت', 'متابعة', 'باقي على رمضان'], en: ['All', 'Quran', 'Hadith & Adhkar', 'Hold', 'Resume', 'Until Ramadan'],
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
  }
  function setKind(k) {
    if (KINDS.indexOf(k) < 0) return;
    kind = k;
    if (app) { app.wallpaper.show(k); labels(); }
  }
  var sleep = 0;
  function wake(e) {
    if (wp.hidden) return;
    var b = el.main.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) return;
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
      '<div class="wp-ctl"><button type="button" data-k="prev">' + ICON.prev + '</button><button type="button" data-k="hold"></button><button type="button" data-k="fwd">' + ICON.next + '</button><button type="button" class="wp-kind" data-k="kind"></button></div></main>' +
      '<ol class="wp-strip" data-k="strip"></ol></div>';
    Array.prototype.forEach.call(wp.querySelectorAll('[data-k]'), function (n) { el[n.getAttribute('data-k')] = n; });
    document.body.appendChild(wp);
    el.prev.onclick = function () { dir = -1; app.wallpaper.step(-1); };
    el.fwd.onclick = function () { dir = 1; app.wallpaper.step(1); };
    el.hold.onclick = function () { held = !held; app.wallpaper.hold(held); labels(); };
    el.kind.onclick = function () { setKind(KINDS[(KINDS.indexOf(kind) + 1) % KINDS.length]); };
    document.addEventListener('mousemove', wake, { passive: true });
    window.addEventListener('resize', layout);
    new MutationObserver(sync).observe($('#room-home'), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    new MutationObserver(function () { seen = {}; labels(); layout(); sync(); }).observe(root, { attributes: true, attributeFilter: ['lang', 'dir'] });
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { fitCard(); fitNames(); });
  }
  function apply() {
    if (!app) return;
    var on = opts.style === 'sky';
    root.classList.toggle('wp-sky-on', on);
    if (on && !wp) build();
    if (!wp) { if (opts.dim) app.setNightDim(true); return; }
    wp.hidden = !on;
    wp.classList.toggle('is-dim', !!opts.dim);
    wp.classList.toggle('is-plain', !opts.panels);
    app.setNightDim(!on && !!opts.dim);
    if (!on) { window.dispatchEvent(new Event('resize')); return; }
    labels(); layout(); sync();
  }

  /* Host settings arrive before or after boot; both orders end in the same place. */
  window.WallpaperSky = {
    set: function (name, value) {
      if (name === 'style') opts.style = value === 'classic' || value === 1 ? 'classic' : 'sky';
      else if (name === 'icons') opts.icons = typeof value === 'number' ? ['both', 'left', 'right', 'none'][value] || 'both' : value;
      else if (name === 'panels') opts.panels = !!value;
      else if (name === 'show') { setKind(typeof value === 'number' ? KINDS[value] : value); return true; }
      else if (name === 'nightDim') opts.dim = !!value;
      else if (name === 'every') { var s = typeof value === 'number' && value < 10 ? [45, 120, 300, 900, 3600][value] : +value; opts.every = s; if (app) app.wallpaper.every(s); return true; }
      else return false;
      apply();
      return true;
    },
    skyAt: skyAt
  };
  (function wait() {
    var a = window.__ISLAMIC_APP__;
    if (!a || !a.wallpaper || !a.wallpaper.prayer() || !$('#prayer-list .pr-row')) { setTimeout(wait, 60); return; }
    app = a;
    if (opts.every) app.wallpaper.every(opts.every);
    if (kind !== 'all') app.wallpaper.show(kind);
    apply();
  })();
})();
