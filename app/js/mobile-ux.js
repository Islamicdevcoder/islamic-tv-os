/* Portrait gestures and navigation. app.js owns layout selection and activation. */
(function () {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const stage = document.getElementById('stage');
  const pills = document.querySelector('#room-home .tb-pills');
  if (!stage || !pills || body.matches('.mode-desktop, .mode-wallpaper') ||
      (window.TvBridge && window.TvBridge.isTvEnvironment && window.TvBridge.isTvEnvironment())) return;

  let active = false;
  let preview = false;
  let gesture = null;
  let lastTouch = -Infinity;
  const toggle = document.createElement('button');
  toggle.type = 'button';
  toggle.id = 'mobile-tv-toggle';
  // Round 2 · Phone Home header: one action row. Night Dim, Masjid screen, TV preview, TV control and
  // "All platforms" open under "More" (css/v61-polish.css 9.3 hides them only while this button exists).
  const moreTb = document.createElement('button');
  moreTb.type = 'button';
  moreTb.id = 'tb-more-btn';
  moreTb.className = 'pill-btn tb-more';
  moreTb.setAttribute('aria-expanded', 'false');
  moreTb.innerHTML = '<i data-icon="chev-d"></i>';
  moreTb.addEventListener('click', () => {
    moreTb.setAttribute('aria-expanded', String(pills.classList.toggle('tb-open')));
  });

  function tr(key, arFb, enFb) {
    const i18n = window.IslamicI18n;
    if (i18n && typeof i18n.t === 'function') {
      const v = i18n.t(key);
      if (v && v !== key) return v;
    }
    return root.lang === 'ar' ? arFb : enFb;
  }

  function updateLabels() {
    // fable-002: the visible label says what the button does, not just "16:9".
    const title = preview ? tr('mobileView', 'عرض الجوال', 'Mobile view') :
      tr('previewTvLayout', 'معاينة واجهة التلفاز', 'Preview TV layout');
    if (toggle.textContent !== title) toggle.textContent = title;
    if (toggle.getAttribute('aria-label') !== title) toggle.setAttribute('aria-label', title);
    const moreName = tr('mushaf.more', 'المزيد', 'More');
    if (moreTb.getAttribute('aria-label') !== moreName) moreTb.setAttribute('aria-label', moreName);
  }

  const roomChanges = new MutationObserver(() => {
    gesture = null;
    // The phone shell restores the originating list position when leaving a reader.
    if (root.classList.contains('pn-on') && stage.dataset.room === 'home') return;
    window.scrollTo({ top: 0, left: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  });
  // Counting the same dhikr re-renders its text. Preserve the reader's place.
  let lastDhikr = '';
  const contentChanges = new MutationObserver(records => {
    for (const { target } of records) {
      if (target.id === 'df-text') {
        if (lastDhikr === target.textContent) continue;
        lastDhikr = target.textContent;
      }
      target.parentElement.scrollTop = 0;
    }
  });

  function startTouch(event) {
    lastTouch = performance.now();
    gesture = null;
    if (event.touches.length !== 1) return;
    const area = event.target.closest('#pc-body, #rm-canvas, #room-mushaf .book');
    if (!area) return;
    const touch = event.touches[0];
    gesture = { area, x: touch.clientX, y: touch.clientY };
  }
  function cancelTouch() { gesture = null; }
  function moveTouch(event) {
    if (!gesture) return;
    if (event.touches.length !== 1) { cancelTouch(); return; }
    // Chromium can deliver non-cancelable moves from the very first frame
    // when CSS already reserves horizontal gestures for the reader.
    if (!event.cancelable) {
      if (gesture.ownsHorizontal === undefined) {
        const action = typeof getComputedStyle === 'function' ? getComputedStyle(gesture.area).touchAction : '';
        gesture.ownsHorizontal = /\bpan-y\b/.test(action) && !/\bpan-(x|left|right)\b/.test(action);
      }
      if (!gesture.ownsHorizontal) { cancelTouch(); return; }
    }
    const dx = Math.abs(event.touches[0].clientX - gesture.x);
    const dy = Math.abs(event.touches[0].clientY - gesture.y);
    // A scroll that curves sideways on release must not also turn a page.
    // Give a slanted page turn its first 24 px to straighten out.
    if (dy > 24 && dy > dx * 1.4) { cancelTouch(); return; }
    // Claim a horizontal drag before the browser starts inertial scrolling.
    if (event.cancelable && dx > 10 && dx > dy * 1.4) event.preventDefault();
  }
  function endTouch(event) {
    const start = gesture;
    gesture = null;
    if (!start || !event.cancelable || event.touches.length || !event.changedTouches.length) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 52 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;
    const next = root.dir === 'rtl' ? dx > 0 : dx < 0;
    const prefix = start.area.id === 'book' ? 'm' : start.area.id === 'rm-canvas' ? 'reading' : 'card';
    const action = stage.querySelector('[data-action="' + prefix + (next ? 'Next' : 'Prev') + '"]');
    if (!action || action.disabled) return;
    // Consume only a completed swipe. Taps, vertical scrolling and pinch zoom stay native.
    event.preventDefault();
    action.click();
  }
  function skipTouchHover(event) {
    // Keep the synthetic mouseover from moving the target before the native click.
    if (event.sourceCapabilities ? event.sourceCapabilities.firesTouchEvents :
        performance.now() - lastTouch < 800) event.stopPropagation();
  }

  // fable-002: the TV preview is a desktop and QA tool. Touch phones and the Android phone app never get it.
  function canPreview() {
    const layout = window.__ITV_LAYOUT__;
    const coarse = layout ? layout.isCoarse() : matchMedia('(pointer: coarse)').matches;
    return /(?:^|[?&])qa=/.test(location.search) || (!coarse && !window.IslamicAndroid);
  }
  // A touch layout in either orientation (preboot.js decides). Used to leave the preview when the window grows.
  function touchViewport() {
    const layout = window.__ITV_LAYOUT__;
    return layout ? layout.isTouchLayout({ ignoreForce: true }) :
      !!window.IslamicAndroid || (window.innerWidth < 900 && window.innerHeight > window.innerWidth);
  }

  function syncLayout() {
    const portrait = root.classList.contains('is-mobile-portrait') && !body.classList.contains('force-tv-view');
    if (portrait !== active) {
      active = portrait;
      // A narrow native window or a resize straight to 1920x1080 can retain
      // the stage class. Only enable the dialog sheet in an eligible browser.
      if (active) root.setAttribute('data-mobile-ux', '');
      else root.removeAttribute('data-mobile-ux');
      const listen = active ? 'addEventListener' : 'removeEventListener';
      stage[listen]('touchstart', startTouch, { passive: true });
      stage[listen]('touchcancel', cancelTouch, { passive: true });
      for (const area of stage.querySelectorAll('#pc-body, #rm-canvas, #room-mushaf .book')) {
        area[listen]('touchmove', moveTouch, { passive: false });
        area[listen]('touchend', endTouch, { passive: false });
      }
      stage[listen]('mouseover', skipTouchHover, true);
      if (active) {
        roomChanges.observe(stage, { attributes: true, attributeFilter: ['data-room'] });
        for (const id of ['rm-text', 'df-text']) {
          contentChanges.observe(document.getElementById(id), { childList: true });
        }
        pills.appendChild(moreTb);
        pills.classList.add('has-more');
        if (canPreview()) pills.appendChild(toggle);
        else toggle.remove();
        const app = window.__ISLAMIC_APP__;
        if (app && app.v53 && typeof app.v53.hydrateIcons === 'function') app.v53.hydrateIcons(moreTb);
      } else {
        gesture = null;
        moreTb.remove();
        pills.classList.remove('has-more', 'tb-open');
        moreTb.setAttribute('aria-expanded', 'false');
        roomChanges.disconnect();
        contentChanges.disconnect();
        if (!preview) toggle.remove();
      }
      updateLabels();
    } else if (active || preview) updateLabels();
  }

  function togglePreview() {
    preview = body.classList.toggle('force-tv-view');
    toggle.classList.toggle('is-tv-preview', preview);
    if (preview) {
      // This control must live outside the scaled stage when portrait CSS is inactive.
      body.appendChild(toggle);
    } else {
      toggle.remove();
    }
    window.dispatchEvent(new Event('resize'));
  }
  toggle.addEventListener('click', togglePreview);
  const relayout = () => {
    if (preview && !window.IslamicAndroid && !touchViewport()) togglePreview();
    else syncLayout();
  };
  window.addEventListener('resize', relayout);
  window.addEventListener('orientationchange', relayout);
  new MutationObserver(syncLayout).observe(root, { attributes: true, attributeFilter: ['class', 'lang'] });

  // v6.1 · Phone Mushaf: the tool rail collapses to one row (Surah, Reciter, Tafsir); "More" reveals the rest.
  // The button only shows in the portrait layout (css/v61-polish.css), so the TV rail is unchanged.
  const rail = document.getElementById('m-rail');
  if (rail) {
    const more = document.createElement('button');
    more.type = 'button';
    more.id = 'm-more-btn';
    more.className = 'mr-btn mr-more';
    more.setAttribute('aria-expanded', 'false');
    more.setAttribute('aria-controls', 'm-rail');
    more.innerHTML = '<i data-icon="chev-d"></i><b></b>';
    const paintMore = () => {
      const text = tr('mushaf.more', 'المزيد', 'More');
      const b = more.querySelector('b');
      if (b.textContent !== text) b.textContent = text;
    };
    more.addEventListener('click', () => {
      more.setAttribute('aria-expanded', String(rail.classList.toggle('mr-open')));
    });
    rail.appendChild(more);
    const app = window.__ISLAMIC_APP__;
    if (app && app.v53 && typeof app.v53.hydrateIcons === 'function') app.v53.hydrateIcons(more);
    new MutationObserver(paintMore).observe(root, { attributes: true, attributeFilter: ['lang'] });
    paintMore();
  }
  syncLayout();
})();
