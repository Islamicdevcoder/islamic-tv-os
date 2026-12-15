/*
 * Islamic TV · ramadan-mode.js (v5.3) — Full Ramadan Mode, built onto the Mihrab's #ramadan-strip.
 *
 * Active by itself in Hijri month 9 (Ramadan), or ahead of time through Settings → "Preview / Enable Ramadan
 * Mode" (or the ?ramadan=1 preview link), so a family can set it up and test it before the month begins.
 *
 *   a) Suhoor gradual wake alarm — X minutes before Imsak (default 45, off until enabled); a gentle recitation
 *      (local library first, else the selected reciter) fades in over 30 s. Never interrupts audio already
 *      playing (night recitation, a sleep timer's surah, the Mushaf): then it only shows a quiet notice.
 *   b) Iftar dua card — «ذهب الظمأ وابتلت العروق وثبت الأجر إن شاء الله» (Sunan Abi Dawud 2357), from 5 min
 *      before to 10 min after Maghrib on Ramadan days; Back or Close dismisses it for that day.
 *   c) Tarawih "Juz of the night" — night N of Ramadan (from Maghrib to Fajr, as the Hijri night) opens Juz N
 *      in the Mushaf in one click (topbar pill and Khatmah modal).
 *   d) 30-day Khatmah pace — "Day X/30 · Target: Page Y (20 pages/day)" against the family's Khatmah page.
 *
 * Talks only to window.__ISLAMIC_APP__.v53 (app.js), AudioEngine and the optional LocalQuran.
 * Page code on Chromium 68 (LG webOS): ES2017 at most, no optional chaining / nullish coalescing.
 */
(function () {
  'use strict';

  var APP = window.__ISLAMIC_APP__ || null;
  var API = APP && APP.v53 ? APP.v53 : null;
  var AE = window.AudioEngine || null;
  if (!API) { window.RamadanMode = { refresh: function () {}, handleBack: function () { return false; }, testAlarm: function () {} }; return; }

  var MIN = 60000;
  var PAGES_PER_DAY = 20;
  var IFTAR_BEFORE_MS = 5 * MIN;
  var IFTAR_AFTER_MS = 10 * MIN;
  var IMSAK_BEFORE_FAJR_MS = 10 * MIN;      // as the Mihrab strip shows Imsak (app.js updateRamadanAndEid)
  var ALARM_WINDOW_MS = 5 * MIN;            // a TV woken a little late still rings, a later one doesn't
  var FADE_MS = 30000;
  var GENTLE_SURAH = 73;                    // Al-Muzzammil — the night prayer's surah
  var TICK_MS = 20000;

  var STR = {
    ar: {
      tarawih: 'تراويح الليلة · الجزء {n}',
      tarawihModal: 'جزء التراويح الليلة · الجزء {n}',
      opening: 'تراويح الليلة · فتح الجزء {n}',
      // a dash / comma rather than " · " beside Arabic-Indic digits: the dot reads as the digit zero ٠
      pace: 'اليوم {d}/{t} — الهدف: صفحة {p} ({k} صفحة يومياً)',
      paceShort: 'اليوم {d}/{t} — الهدف: صفحة {p}',
      onPace: 'على الموعد ✓',
      ahead: 'متقدّمون بـ {n} صفحة',
      left: 'باقٍ {n} صفحة لهدف اليوم',
      stOn: '✓',
      stAhead: '+{n}',
      stLeft: '−{n}',
      yourPage: 'وصلتم إلى صفحة {p} من {t}',
      iftarKicker: 'دعاء الإفطار',
      iftarSrc: 'سنن أبي داود ({n})',
      join: '، ',
      close: 'إغلاق',
      suhoor: 'السحور · الإمساك {time} · تقبّل الله صيامكم',
      suhoorQuiet: 'السحور · الإمساك {time} (لم تُقاطَع التلاوة الحالية)',
      testing: 'تجربة منبّه السحور · يرتفع الصوت تدريجياً خلال ٣٠ ثانية',
      noAudio: 'لا توجد تلاوة متاحة للمنبّه'
    },
    en: {
      tarawih: "Tonight's Tarawih · Juz {n}",
      tarawihModal: "Tonight's Tarawih · Juz {n}",
      opening: "Tonight's Tarawih · opening Juz {n}",
      pace: 'Day {d}/{t} · Target: Page {p} ({k} pages/day)',
      paceShort: 'Day {d}/{t} · Target: Page {p}',
      onPace: 'On pace ✓',
      ahead: 'Ahead by {n} pages',
      left: '{n} pages left for today',
      stOn: '✓',
      stAhead: '+{n}',
      stLeft: '−{n}',
      yourPage: 'You are on page {p} of {t}',
      iftarKicker: 'Dua for breaking the fast',
      iftarSrc: 'Sunan Abi Dawud {n}',
      join: ' · ',
      iftarMeaning: 'The thirst has gone, the veins are moistened, and the reward is assured, if Allah wills.',
      close: 'Close',
      suhoor: 'Suhoor time · Imsak at {time} · may Allah accept your fast',
      suhoorQuiet: 'Suhoor time · Imsak at {time} (the current recitation was not interrupted)',
      testing: 'Suhoor alarm test · the recitation rises gently over 30 seconds',
      noAudio: 'No recitation is available for the alarm'
    }
  };
  function lang() { return API.lang(); }
  function s(key, vars) {
    var ext = API.t('rm.' + key);
    var str = (ext && ext !== 'rm.' + key) ? ext : ((STR[lang()] && STR[lang()][key]) || STR.en[key] || '');
    if (vars) Object.keys(vars).forEach(function (k) { str = str.split('{' + k + '}').join(String(vars[k])); });
    return str;
  }
  function n(v) { return API.n(v); }
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function setText(el, text) { if (el && el.textContent !== text) el.textContent = text; }
  function store(key, val) { try { localStorage.setItem('itv.v53.' + key, JSON.stringify(val)); } catch (_) {} }
  function recall(key) { try { return JSON.parse(localStorage.getItem('itv.v53.' + key) || 'null'); } catch (_) { return null; } }

  var RM = {
    timer: null,
    iftarDismissed: recall('iftarDismissed') || '',
    suhoorFired: recall('suhoorFired') || '',
    iftarShown: false
  };

  /* ── context ── */
  function context(now) {
    if (!API.ready()) return null;
    var sched = API.schedule(now);
    var today = API.hijri(now, 0);
    if (!sched || !today) return null;
    var preview = API.isRamadanPreview();
    var isRamadanToday = preview || today.month === 8;
    // Day X of the fast (1…30); in preview, today's Hijri day stands in so every part can be tried.
    var day = today.month === 8 ? clamp(today.day, 1, 30) : (preview ? clamp(today.day, 1, 30) : 0);
    // The Hijri night: from Fajr on, "tonight" is the night of tomorrow's date; before Fajr it is today's.
    var beforeFajr = now < sched.T0[0];
    var night = API.hijri(now, beforeFajr ? 0 : 1);
    var nightJuz = night && night.month === 8 ? clamp(night.day, 1, 30) : (preview ? clamp((night || today).day, 1, 30) : 0);
    return { now: now, sched: sched, today: today, preview: preview, isRamadanToday: isRamadanToday, day: day, nightJuz: nightJuz };
  }

  /** The 30-day pace: 20 pages a day, page 604 on day 30. */
  function pace(day) {
    var kh = API.khatmah();
    var page = clamp(kh.lastPage | 0 || 1, 1, 604);
    var target = day >= 30 ? 604 : clamp(day * PAGES_PER_DAY, 1, 604);
    var diff = page - target;
    var status = diff >= PAGES_PER_DAY ? 'ahead' : (diff >= 0 ? 'on' : 'left');
    return { day: day, page: page, target: target, diff: diff, status: status };
  }
  function paceStatusText(p) {
    if (p.status === 'ahead') return s('ahead', { n: n(p.diff) });
    if (p.status === 'on') return s('onPace');
    return s('left', { n: n(-p.diff) });
  }
  function paceChip(p) {
    if (p.status === 'ahead') return s('stAhead', { n: n(p.diff) });
    if (p.status === 'on') return s('stOn');
    return s('stLeft', { n: n(-p.diff) });
  }

  /* ── render: topbar pill, Mihrab pace line, Khatmah modal block ── */
  function render(ctx) {
    var c = ctx || context(Date.now());
    var focusChanged = false;

    // c) Tarawih pill — Ramadan days, and the eve of the first night
    var pill = $('tarawih-btn');
    var showPill = !!(c && c.nightJuz > 0 && (c.isRamadanToday || c.nightJuz === 1));
    if (pill) {
      if (showPill) setText($('tarawih-txt'), s('tarawih', { n: n(c.nightJuz) }));
      if (pill.hidden !== !showPill) { pill.hidden = !showPill; focusChanged = true; API.refreshSpecialPills(); }
    }

    // d) Pace line under the strip (Mihrab) — only while the strip itself is shown
    var strip = $('ramadan-strip');
    var paceEl = $('rs-pace');
    var stripOn = !!(strip && !strip.hidden);
    var p = c && c.isRamadanToday && c.day > 0 ? pace(c.day) : null;
    var showPace = !!(p && stripOn);
    if (paceEl) {
      if (showPace) {
        // portrait phones: the Mihrab is narrow, so the line drops "(20 pages/day)" (the modal keeps the full text)
        var narrow = document.documentElement.classList.contains('is-mobile-portrait');
        setText($('rs-pace-txt'), s(narrow ? 'paceShort' : 'pace', { d: n(p.day), t: n(30), p: n(p.target), k: n(PAGES_PER_DAY) }));
        var st = $('rs-pace-st');
        setText(st, paceChip(p));
        if (st) {
          st.className = 'rs-pace-st is-' + p.status;
          st.setAttribute('aria-label', paceStatusText(p));
        }
      }
      if (paceEl.hidden !== !showPace) paceEl.hidden = !showPace;
      var mih = $('mihrab');
      if (mih) mih.classList.toggle('is-ramadan-plus', showPace);
    }

    // d) Khatmah modal block + c) its Tarawih button
    var box = $('kh-ramadan');
    if (box) {
      var showBox = !!p;
      if (showBox) {
        setText($('khr-text'), s('pace', { d: n(p.day), t: n(30), p: n(p.target), k: n(PAGES_PER_DAY) }));
        var stEl = $('khr-status');
        setText(stEl, s('yourPage', { p: n(p.page), t: n(604) }) + s('join') + paceStatusText(p));
        if (stEl) stEl.className = 'khr-status is-' + p.status;
        var fill = $('khr-fill'), tgt = $('khr-target');
        if (fill) fill.style.setProperty('--p', (p.page / 604).toFixed(4));
        if (tgt) tgt.style.setProperty('--t', (p.target / 604).toFixed(4));
      }
      if (box.hidden !== !showBox) { box.hidden = !showBox; focusChanged = true; }
    }
    var khBtn = $('khr-juz-btn');
    if (khBtn) {
      if (showPill) setText($('khr-juz-txt'), s('tarawihModal', { n: n(c.nightJuz) }));
      if (khBtn.hidden !== !showPill) { khBtn.hidden = !showPill; focusChanged = true; }
    }

    // b) Iftar dua card
    renderIftar(c);

    if (focusChanged) { API.invalidateFocus(); API.focusIfLost(); }
  }

  /* ── b) Iftar dua ── */
  function iftarDue(c) {
    if (!c || !c.isRamadanToday) return false;
    var maghrib = c.sched.T0[4];
    if (!(c.now >= maghrib - IFTAR_BEFORE_MS && c.now < maghrib + IFTAR_AFTER_MS)) return false;
    return RM.iftarDismissed !== API.dayKey(c.now);
  }
  function renderIftar(c) {
    var card = $('iftar-dua');
    if (!card) return;
    var due = iftarDue(c);
    if (due || card._lang !== lang()) {
      card._lang = lang();
      setText($('ifd-kicker'), s('iftarKicker'));
      setText($('ifd-src'), s('iftarSrc', { n: n(2357) }));
      setText($('ifd-close-txt'), s('close'));
      var meaning = $('ifd-meaning');
      var mText = lang() === 'ar' ? '' : s('iftarMeaning');
      if (meaning) { setText(meaning, mText); meaning.hidden = !mText; }
      if (!card._iconsDone) { API.hydrateIcons(card); card._iconsDone = true; }
    }
    if (card.hidden === !due) return;
    card.hidden = !due;
    card.classList.toggle('is-open', due);
    RM.iftarShown = due;
    API.invalidateFocus();
    if (!due) API.focusIfLost();
  }
  function dismissIftar() {
    var card = $('iftar-dua');
    if (!card || card.hidden) return false;
    RM.iftarDismissed = API.dayKey(Date.now());
    store('iftarDismissed', RM.iftarDismissed);
    card.hidden = true;
    card.classList.remove('is-open');
    RM.iftarShown = false;
    API.invalidateFocus();
    API.focusIfLost();
    return true;
  }

  /* ── a) Suhoor alarm ── */
  function checkSuhoor(c) {
    var cfg = API.ramadanSettings();
    if (!cfg.suhoor || !c) return;
    var mins = cfg.suhoorMin || 45;
    // Today's Fajr, and tomorrow's for far-north evenings where "X minutes before Imsak" falls before midnight.
    var fajrs = [c.sched.T0[0], c.sched.T1[0]];
    for (var i = 0; i < fajrs.length; i++) {
      var fajr = fajrs[i];
      var imsak = fajr - IMSAK_BEFORE_FAJR_MS;
      var at = imsak - mins * MIN;
      if (c.now < at || c.now >= at + ALARM_WINDOW_MS) continue;
      var key = String(fajr);
      if (RM.suhoorFired === key) continue;
      // the fasting day this Fajr opens must be in Ramadan (or Ramadan Mode is previewed)
      var h = API.hijri(fajr, 0);
      if (!(c.preview || (h && h.month === 8))) continue;
      RM.suhoorFired = key;
      store('suhoorFired', key);
      ringAlarm(false, imsak);
      return;
    }
  }
  function ringAlarm(force, imsakMs) {
    var timeTxt = imsakMs ? API.fmtTime(imsakMs) : '';
    var st = API.audioState();
    var busy = !!(st && st.active && (st.playing || st.loading));
    if (busy && !force) {
      // Respect what the household chose to hear (night recitation, sleep-timer surah, Mushaf, radio).
      API.toast(s('suhoorQuiet', { time: timeTxt }), 9000);
      return;
    }
    if (!AE || typeof AE.playSurah !== 'function') { API.toast(s('noAudio')); return; }
    if (typeof AE.setNextFadeIn === 'function') AE.setNextFadeIn(FADE_MS);
    var ok = false;
    var g = window.LocalQuran && typeof window.LocalQuran.pickGentle === 'function' ? window.LocalQuran.pickGentle() : null;
    if (g && typeof AE.playLocal === 'function') ok = !!AE.playLocal(g.provider, g.key);
    if (!ok) {
      var rc = API.defaultReciter();
      if (rc && rc.mp3quranBase) { AE.playSurah(rc, GENTLE_SURAH); ok = true; }
    }
    if (!ok) {
      if (typeof AE.setNextFadeIn === 'function') AE.setNextFadeIn(0);
      API.toast(s('noAudio'));
      return;
    }
    API.toast(force ? s('testing') : s('suhoor', { time: timeTxt }), 9000);
  }
  function testAlarm() {
    var c = context(Date.now());
    var imsak = c ? (Date.now() < c.sched.T0[0] ? c.sched.T0[0] : c.sched.T1[0]) - IMSAK_BEFORE_FAJR_MS : 0;
    ringAlarm(true, imsak);
  }

  /* ── loop ── */
  function tick() {
    var c = context(Date.now());
    if (!c) return;
    render(c);
    checkSuhoor(c);
  }
  function start() {
    if (RM.timer) clearInterval(RM.timer);
    RM.timer = setInterval(tick, TICK_MS);
    tick();
  }

  API.registerActions({
    openTarawihJuz: function () {
      var c = context(Date.now());
      var j = c && c.nightJuz ? c.nightJuz : 0;
      if (!j) return;
      API.toast(s('opening', { n: n(j) }));
      API.openJuz(j);
    },
    iftarDuaDismiss: function () { dismissIftar(); }
  });

  window.addEventListener('itv:room', function () { render(); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
  // app.js boots asynchronously (settings from storage); start once its prayer engine is ready.
  (function waitReady(tries) {
    if (API.ready()) { start(); return; }
    if (tries > 150) { start(); return; }
    setTimeout(function () { waitReady(tries + 1); }, 200);
  })(0);

  window.RamadanMode = {
    refresh: function () { tick(); },
    handleBack: function () { return dismissIftar(); },
    dismissIftar: dismissIftar,
    testAlarm: testAlarm,
    /** For tests and the preview link: tonight's Juz, the Ramadan day and the pace, or null before boot. */
    status: function () {
      var c = context(Date.now());
      if (!c) return null;
      return { ramadan: c.isRamadanToday, preview: c.preview, day: c.day, nightJuz: c.nightJuz, pace: c.day ? pace(c.day) : null, iftarCard: RM.iftarShown };
    }
  };
})();
