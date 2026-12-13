/* Islamic TV OS v5 «سَكِينَة» · card-layout.js — الخط الذكي المتكيّف (Smart Adaptive Typography)
 *
 * Picks font sizes for a reading card BEFORE it is painted, without touching layout:
 *   1. classify the text by grapheme count (tashkeel stripped first, so vocalisation never
 *      pushes a short verse into a smaller tier);
 *   2. start from the tier's target sizes for the mode (home card / full-screen reading);
 *   3. predict wrapped height with an offscreen Canvas 2D context (measureText on the real
 *      font strings, per-word widths cached at a 100px reference size and scaled linearly);
 *   4. step the matn down by 4px (benefit by 2px) only while the prediction overflows the box.
 * No DOM reads happen during fitting (no scrollHeight/clientHeight loop), so there is no
 * layout thrash; applyToCard() writes inline sizes once.
 *
 * window.CardLayout = {
 *   countGraphemes(text)                         → number
 *   tierFor(graphemes)                           → 'xs' | 'sm' | 'md' | 'lg' | 'xl'
 *   computeFit({ text, benefit, source, intro, kind, boxW, boxH, mode, largePrint })
 *        mode: 'home' (default, ~880×528, ~880×482 with Now Playing) | 'reading' (~1560×740)
 *        → { tier, graphemes, family, textPx, benefitPx, introPx, sourcePx, textLineHeight,
 *            benefitLineHeight, textLines, benefitLines, predictedH, boxW, boxH, fits, steps }
 *   applyToCard(cardEl, opts)                    → fit result (also sets data-fit-tier + CSS vars)
 *        opts = computeFit options (+ optional selectors {text, benefit, intro, source})
 *        Home defaults: #pc-text / #pc-meaning / #pc-intro / #pc-ref inside cardEl.
 *        Reading defaults: #rm-text / #rm-benefit / #rm-intro / #rm-source.
 *        If boxW/boxH are omitted they are read once from cardEl (clientWidth/clientHeight).
 *   ready()                                      → Promise resolved when web fonts are ready
 *   clearCache()
 * }
 */
(function () {
  'use strict';

  const FONTS = {
    quran: "'Scheherazade New', 'Amiri', serif",
    classic: "'Amiri', 'Scheherazade New', serif",
    ui: "'Cairo', 'Segoe UI', Tahoma, sans-serif"
  };

  // Tashkeel + Quranic annotation marks + tatweel + zero-width/bidi controls
  const MARKS_RE = /[ؐ-ًؚ-ٰٟۖ-ۭـ​-‏⁦-⁩﻿]/g;
  const TIERS = ['xs', 'sm', 'md', 'lg', 'xl'];
  const TIER_LIMITS = [35, 65, 105, 155];        // ≤35 · 36–65 · 66–105 · 106–155 · >155

  /* Target sizes per tier [xs, sm, md, lg, xl] */
  const SIZES = {
    home: {
      ayah:    [86, 72, 58, 48, 40],
      prose:   [74, 62, 52, 44, 38],
      benefit: [38, 34, 31, 28, 25],
      floor:   { text: 30, benefit: 21 },
      lh:      { ayah: 1.72, prose: 1.7, benefit: 1.6, intro: 1.4, source: 1.4 },
      gaps:    32,           // divider + margins between blocks (px)
      widthRatio: 0.96,      // .pc-text / .pc-meaning max-width
      safety: 0.95
    },
    reading: {
      ayah:    [104, 94, 82, 66, 58],
      prose:   [94, 84, 74, 60, 52],
      benefit: [44, 42, 40, 38, 36],
      floor:   { text: 40, benefit: 28 },
      lh:      { ayah: 1.8, prose: 1.72, benefit: 1.6, intro: 1.4, source: 1.45 },
      gaps:    56,
      widthRatio: 0.94,
      safety: 0.94
    }
  };
  const LARGE_PRINT_BOOST = 1.12;      // largePrint raises targets and floors
  const STEP_TEXT = 4, STEP_BENEFIT = 2;
  const ABS_MIN_TEXT = 24, ABS_MIN_BENEFIT = 18;

  /* ── grapheme counting ── */
  let segmenter = null;
  try {
    if (typeof Intl !== 'undefined' && Intl.Segmenter) segmenter = new Intl.Segmenter('ar', { granularity: 'grapheme' });
  } catch (e) { segmenter = null; }

  function stripMarks(text) {
    return String(text || '').replace(MARKS_RE, '').replace(/\s+/g, ' ').trim();
  }
  function countGraphemes(text) {
    const s = stripMarks(text);
    if (!s) return 0;
    if (segmenter) { let n = 0; for (const _ of segmenter.segment(s)) n++; return n; }
    // Fallback: code points minus remaining combining marks (Arabic letters are single code points)
    return Array.from(s.replace(/[̀-ͯ]/g, '')).length;
  }
  function tierFor(graphemes) {
    for (let i = 0; i < TIER_LIMITS.length; i++) if (graphemes <= TIER_LIMITS[i]) return TIERS[i];
    return TIERS[TIERS.length - 1];
  }

  /* ── offscreen measurement ── */
  let ctx = null;
  const widthCache = new Map();          // family|weight|word -> width at 100px
  function context() {
    if (ctx) return ctx;
    try {
      const canvas = typeof OffscreenCanvas === 'function' ? new OffscreenCanvas(8, 8)
        : (typeof document !== 'undefined' ? document.createElement('canvas') : null);
      ctx = canvas ? canvas.getContext('2d') : null;
      if (ctx && 'direction' in ctx) ctx.direction = 'rtl';
    } catch (e) { ctx = null; }
    return ctx;
  }
  function wordWidth100(word, family, weight) {
    const key = family + '|' + weight + '|' + word;
    let w = widthCache.get(key);
    if (w != null) return w;
    const c = context();
    if (c) {
      c.font = weight + ' 100px ' + family;
      w = c.measureText(word).width;
    } else {
      // No canvas (tests / very old engines): average Arabic advance ≈ 0.42em per grapheme
      w = countGraphemes(word) * 42;
    }
    widthCache.set(key, w);
    return w;
  }

  /* Pre-split & pre-measure a text block once at 100px so the font-size loop does pure math */
  function measureBlock(text, family, weight) {
    const words = stripSpaces(text);
    if (!words.length) return null;
    const widths = new Float64Array(words.length);
    for (let i = 0; i < words.length; i++) widths[i] = wordWidth100(words[i], family, weight);
    const space100 = wordWidth100(' ', family, weight);
    return { widths, space100 };
  }
  /* Greedy line wrap at a given px size using pre-measured widths → number of lines */
  function countLinesMeasured(blk, px, maxW) {
    if (!blk) return 0;
    const scale = px / 100;
    const space = blk.space100 * scale || px * 0.25;
    const widths = blk.widths;
    let lines = 1, lineW = 0;
    for (let i = 0; i < widths.length; i++) {
      const w = widths[i] * scale;
      if (lineW === 0) { lineW = w; if (w > maxW) lines += Math.floor(w / maxW); continue; }
      if (lineW + space + w <= maxW) lineW += space + w;
      else { lines++; lineW = w; if (w > maxW) lines += Math.floor(w / maxW); }
    }
    return lines;
  }
  function stripSpaces(text) {
    return String(text || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  }

  function isAyah(kind) { return kind === 'ayah'; }

  /* ── core fit ── */
  function computeFit(opts) {
    const o = opts || {};
    const mode = o.mode === 'reading' ? 'reading' : 'home';
    const cfg = SIZES[mode];
    const kind = o.kind || 'hadith';
    const ayah = isAyah(kind);
    const boxW = Math.max(200, +o.boxW || (mode === 'reading' ? 1560 : 880));
    const boxH = Math.max(160, +o.boxH || (mode === 'reading' ? 740 : 528));
    const boost = o.largePrint ? LARGE_PRINT_BOOST : 1;

    const graphemes = countGraphemes(o.text);
    const tierIdx = TIERS.indexOf(tierFor(graphemes));
    const family = ayah ? FONTS.quran : FONTS.classic;
    // What is actually painted: ayah gets ﴿ ﴾ ornaments, prose gets « »
    const shownText = ayah ? '﴿' + (o.text || '') + '﴾' : '«' + (o.text || '') + '»';
    const benefit = o.benefit || '';
    const source = o.source || '';
    const intro = o.intro == null ? 'قال رسول الله ﷺ :' : String(o.intro);

    let textPx = Math.round((ayah ? cfg.ayah : cfg.prose)[tierIdx] * boost);
    let benefitPx = benefit ? Math.round(cfg.benefit[tierIdx] * boost) : 0;
    const floorText = Math.round(cfg.floor.text * boost);
    const floorBenefit = Math.round(cfg.floor.benefit * boost);
    const maxW = boxW * cfg.widthRatio;
    const limitH = boxH * cfg.safety;
    const lhText = ayah ? cfg.lh.ayah : cfg.lh.prose;

    const textBlk = measureBlock(shownText, family, '400');
    const benefitBlk = benefit ? measureBlock(benefit, FONTS.classic, '400') : null;
    const introBlk = intro ? measureBlock(intro, FONTS.classic, '700') : null;
    const sourceBlk = source ? measureBlock(source, FONTS.ui, '700') : null;

    let steps = 0, result = null;
    for (let guard = 0; guard < 40; guard++) {
      const introPx = intro ? clamp(Math.round(textPx * 0.46), mode === 'reading' ? 30 : 24, mode === 'reading' ? 46 : 38) : 0;
      const sourcePx = source ? clamp(Math.round((benefitPx || textPx * 0.5) * 0.78), mode === 'reading' ? 26 : 19, mode === 'reading' ? 34 : 27) : 0;
      const textLines = countLinesMeasured(textBlk, textPx, maxW);
      const benefitLines = benefitBlk ? countLinesMeasured(benefitBlk, benefitPx, maxW) : 0;
      const introLines = introBlk ? countLinesMeasured(introBlk, introPx, maxW) : 0;
      const sourceLines = sourceBlk ? countLinesMeasured(sourceBlk, sourcePx, maxW) : 0;
      const predictedH =
        introLines * introPx * cfg.lh.intro +
        textLines * textPx * lhText +
        (benefit ? cfg.gaps + benefitLines * benefitPx * cfg.lh.benefit : 0) +
        (source ? sourceLines * sourcePx * cfg.lh.source + (mode === 'reading' ? 14 : 10) : 0);
      result = {
        mode, kind, tier: TIERS[tierIdx], graphemes, family,
        textPx, benefitPx, introPx, sourcePx,
        textLineHeight: lhText, benefitLineHeight: cfg.lh.benefit,
        textLines, benefitLines, predictedH: Math.round(predictedH),
        boxW: Math.round(boxW), boxH: Math.round(boxH), fits: predictedH <= limitH, steps
      };
      if (result.fits) break;
      // Step down: matn by 4px, benefit by 2px, honouring floors; below the floors only if
      // still overflowing at both floors (never clip text).
      const textCanStep = textPx - STEP_TEXT >= floorText;
      const benefitCanStep = benefit && benefitPx - STEP_BENEFIT >= floorBenefit;
      if (textCanStep || benefitCanStep) {
        if (textCanStep) textPx -= STEP_TEXT;
        if (benefitCanStep) benefitPx -= STEP_BENEFIT;
      } else if (textPx - STEP_TEXT >= ABS_MIN_TEXT) {
        textPx -= STEP_TEXT;
        if (benefit && benefitPx - STEP_BENEFIT >= ABS_MIN_BENEFIT) benefitPx -= STEP_BENEFIT;
      } else {
        break;
      }
      steps++;
    }
    return result;
  }

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  /* ── DOM application ── */
  const DEFAULT_SELECTORS = {
    home: { text: '#pc-text', benefit: '#pc-meaning', intro: '#pc-intro', source: '#pc-ref' },
    reading: { text: '#rm-text', benefit: '#rm-benefit', intro: '#rm-intro', source: '#rm-source' }
  };
  const boxCache = new WeakMap();

  function applyToCard(cardEl, opts) {
    if (!cardEl) return null;
    const o = Object.assign({}, opts || {});
    const mode = o.mode === 'reading' ? 'reading' : 'home';
    const sel = Object.assign({}, DEFAULT_SELECTORS[mode], o.selectors || {});
    const q = (s) => (s ? cardEl.querySelector(s) : null);
    const textEl = q(sel.text), benefitEl = q(sel.benefit), introEl = q(sel.intro), sourceEl = q(sel.source);

    if (o.text == null && textEl) o.text = textEl.textContent || '';
    if (o.benefit == null && benefitEl && !benefitEl.hidden) o.benefit = benefitEl.textContent || '';
    if (o.source == null && sourceEl) o.source = sourceEl.textContent || '';
    if (o.intro == null && introEl) o.intro = introEl.textContent || '';
    if (o.largePrint == null && typeof document !== 'undefined') {
      o.largePrint = document.documentElement.getAttribute('data-fs') === 'large';
    }
    if (!o.boxW || !o.boxH) {
      // One read per layout signature (e.g. Now Playing toggles the home card height)
      const sig = (o.layoutKey || '') + '|' + mode;
      const cached = boxCache.get(cardEl);
      if (cached && cached.sig === sig) { o.boxW = o.boxW || cached.w; o.boxH = o.boxH || cached.h; }
      else {
        const w = cardEl.clientWidth, h = cardEl.clientHeight;
        if (w && h) boxCache.set(cardEl, { sig, w, h });
        o.boxW = o.boxW || w; o.boxH = o.boxH || h;
      }
    }

    const fit = computeFit(o);
    const set = (el, px, lh) => {
      if (!el) return;
      el.style.fontSize = px ? px + 'px' : '';
      if (lh) el.style.lineHeight = String(lh);
    };
    set(textEl, fit.textPx, fit.textLineHeight);
    set(benefitEl, fit.benefitPx, fit.benefitLineHeight);
    set(introEl, fit.introPx);
    set(sourceEl, fit.sourcePx);
    cardEl.setAttribute('data-fit-tier', fit.tier);
    cardEl.setAttribute('data-fit-kind', fit.kind);
    cardEl.style.setProperty('--cl-text', fit.textPx + 'px');
    cardEl.style.setProperty('--cl-benefit', fit.benefitPx + 'px');
    cardEl.style.setProperty('--cl-intro', fit.introPx + 'px');
    cardEl.style.setProperty('--cl-source', fit.sourcePx + 'px');
    // Keep legacy calc(... * var(--fit)) spacing rules neutral now that sizes are explicit
    cardEl.style.setProperty('--fit', '1');
    cardEl.style.setProperty('--pc-fit', '1');
    return fit;
  }

  /* ── fonts ── */
  function clearCache() { widthCache.clear(); }
  let readyPromise = null;
  function ready() {
    if (readyPromise) return readyPromise;
    const fonts = typeof document !== 'undefined' ? document.fonts : null;
    if (!fonts || !fonts.load) { readyPromise = Promise.resolve(); return readyPromise; }
    readyPromise = Promise.all([
      fonts.load("400 48px 'Scheherazade New'", 'بسم'),
      fonts.load("400 48px 'Amiri'", 'بسم'),
      fonts.load("700 48px 'Amiri'", 'بسم'),
      fonts.load("700 24px 'Cairo'", 'بسم')
    ]).catch(() => {}).then(() => { clearCache(); });
    return readyPromise;
  }
  if (typeof document !== 'undefined' && document.fonts && document.fonts.addEventListener) {
    // Widths measured with a fallback face are wrong once the real face arrives
    document.fonts.addEventListener('loadingdone', clearCache);
  }

  const api = { countGraphemes, tierFor, computeFit, applyToCard, ready, clearCache, SIZES, FONTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.CardLayout = api;
})();
