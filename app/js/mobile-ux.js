/* Portrait gestures and navigation. app.js owns layout selection and activation. */
(function () {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const stage = document.getElementById('stage');
  const dock = document.getElementById('dock');
  const pills = document.querySelector('#room-home .tb-pills');
  if (!stage || !dock || !pills || body.matches('.mode-desktop, .mode-wallpaper') ||
      (window.TvBridge && window.TvBridge.isTvEnvironment && window.TvBridge.isTvEnvironment())) return;

  const labels = {
    ar: ['الرئيسية', 'المصحف', 'المشايخ', 'التلاوات', 'القنوات'],
    en: ['Home', 'Mushaf', 'Scholars', 'Audio', 'Channels'],
    fr: ['Accueil', 'Coran', 'Cheikhs', 'Audio', 'Chaînes'],
    tr: ['Ana', 'Mushaf', 'Hocalar', 'Ses', 'Kanallar'],
    ur: ['گھر', 'مصحف', 'علماء', 'تلاوت', 'چینلز'],
    id: ['Beranda', 'Mushaf', 'Ustaz', 'Audio', 'Saluran'],
    bn: ['হোম', 'কুরআন', 'আলেম', 'অডিও', 'চ্যানেল'],
    ms: ['Utama', 'Mushaf', 'Ustaz', 'Audio', 'Saluran'],
    ru: ['Главная', 'Коран', 'Шейхи', 'Аудио', 'Каналы'],
    de: ['Start', 'Koran', 'Scheichs', 'Audio', 'Kanäle'],
    zh: ['首页', '古兰经', '学者', '音频', '频道'],
    es: ['Inicio', 'Corán', 'Jeques', 'Audio', 'Canales'],
    fa: ['خانه', 'مصحف', 'مشایخ', 'تلاوت', 'کانال‌ها'],
    hi: ['होम', 'क़ुरआन', 'शेख़', 'ऑडियो', 'चैनल'],
    sw: ['Nyumbani', 'Qurani', 'Masheikh', 'Sauti', 'Vituo']
  };
  const keys = ['home', 'mushaf', 'youtube', 'audio', 'channels'];
  const tabs = keys.map(key => dock.querySelector('span[data-i18n="' + key + '"]'));
  const original = tabs.map(tab => tab && tab.textContent);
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

  function updateLabels() {
    const short = labels[root.lang] || labels.en;
    tabs.forEach((tab, i) => {
      if (!tab) return;
      const value = active ? short[i] : (window.IslamicI18n ? window.IslamicI18n.t(keys[i]) : original[i]);
      if (tab.textContent !== value) tab.textContent = value;
    });
    const arabic = root.lang === 'ar';
    const title = preview ? (arabic ? 'الوضع المحمول' : 'Mobile View') : '16:9';
    const name = preview ? title : (arabic ? 'معاينة التلفاز 16:9' : 'Preview TV layout 16:9');
    if (toggle.textContent !== title) toggle.textContent = title;
    if (toggle.getAttribute('aria-label') !== name) toggle.setAttribute('aria-label', name);
    const i18n = window.IslamicI18n;
    const moreKey = i18n && typeof i18n.t === 'function' ? i18n.t('mushaf.more') : '';
    const moreName = moreKey && moreKey !== 'mushaf.more' ? moreKey : (arabic ? 'المزيد' : 'More');
    if (moreTb.getAttribute('aria-label') !== moreName) moreTb.setAttribute('aria-label', moreName);
  }

  // The full translation pass can run after the initial home-screen render.
  const translations = new MutationObserver(updateLabels);
  const roomChanges = new MutationObserver(() => {
    gesture = null;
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
    if (!gesture || !event.cancelable || event.touches.length !== 1) return;
    const dx = Math.abs(event.touches[0].clientX - gesture.x);
    const dy = Math.abs(event.touches[0].clientY - gesture.y);
    // Claim a horizontal drag before the browser starts inertial scrolling.
    if (dx > 10 && dx > dy * 1.4) event.preventDefault();
  }
  function endTouch(event) {
    const start = gesture;
    gesture = null;
    if (!start || event.touches.length || !event.changedTouches.length) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 52 || Math.abs(dx) <= Math.abs(dy) * 1.4) return;
    const next = root.dir === 'rtl' ? dx > 0 : dx < 0;
    const prefix = start.area.id === 'book' ? 'm' : start.area.id === 'rm-canvas' ? 'reading' : 'card';
    const action = stage.querySelector('[data-action="' + prefix + (next ? 'Next' : 'Prev') + '"]');
    if (!action || action.disabled) return;
    // Consume only a completed swipe. Taps, vertical scrolling and pinch zoom stay native.
    if (event.cancelable) event.preventDefault();
    action.click();
  }
  function skipTouchHover(event) {
    // Keep the synthetic mouseover from moving the target before the native click.
    if (event.sourceCapabilities ? event.sourceCapabilities.firesTouchEvents :
        performance.now() - lastTouch < 800) event.stopPropagation();
  }

  function syncLayout() {
    const portrait = root.classList.contains('is-mobile-portrait') &&
      !body.classList.contains('force-tv-view') && window.innerHeight > window.innerWidth;
    if (portrait !== active) {
      active = portrait;
      // A narrow native window or a resize straight to 1920x1080 can retain
      // the stage class. Only enable the dialog sheet in an eligible browser.
      root.toggleAttribute('data-mobile-ux', active);
      const listen = active ? 'addEventListener' : 'removeEventListener';
      stage[listen]('touchstart', startTouch, { passive: true });
      stage[listen]('touchcancel', cancelTouch, { passive: true });
      for (const area of stage.querySelectorAll('#pc-body, #rm-canvas, #room-mushaf .book')) {
        area[listen]('touchmove', moveTouch, { passive: false });
        area[listen]('touchend', endTouch, { passive: false });
      }
      stage[listen]('mouseover', skipTouchHover, true);
      if (active) {
        translations.observe(dock, { childList: true, subtree: true });
        roomChanges.observe(stage, { attributes: true, attributeFilter: ['data-room'] });
        for (const id of ['rm-text', 'df-text']) {
          contentChanges.observe(document.getElementById(id), { childList: true });
        }
        pills.appendChild(moreTb);
        pills.appendChild(toggle);
        const app = window.__ISLAMIC_APP__;
        if (app && app.v53 && typeof app.v53.hydrateIcons === 'function') app.v53.hydrateIcons(moreTb);
      } else {
        gesture = null;
        moreTb.remove();
        pills.classList.remove('tb-open');
        moreTb.setAttribute('aria-expanded', 'false');
        translations.disconnect();
        roomChanges.disconnect();
        contentChanges.disconnect();
        if (!preview) toggle.remove();
      }
      updateLabels();
    } else if (active || preview) updateLabels();
  }

  function togglePreview() {
    preview = body.classList.toggle('force-tv-view');
    if (preview) {
      // This control must live outside the scaled stage when portrait CSS is inactive.
      Object.assign(toggle.style, {
        position: 'fixed', top: 'max(12px, env(safe-area-inset-top))', right: '12px',
        zIndex: '150', padding: '8px 16px', minHeight: '42px', borderRadius: '24px',
        color: '#ffe9aa', background: '#13223a', border: '1px solid #b89854',
        fontSize: '14px', fontWeight: '700', touchAction: 'manipulation'
      });
      body.appendChild(toggle);
    } else {
      toggle.removeAttribute('style');
      toggle.remove();
    }
    window.dispatchEvent(new Event('resize'));
  }
  toggle.addEventListener('click', togglePreview);
  window.addEventListener('resize', () => {
    if (preview && (window.innerWidth >= 900 || window.innerHeight <= window.innerWidth)) togglePreview();
    else syncLayout();
  });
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
      const i18n = window.IslamicI18n;
      const v = i18n && typeof i18n.t === 'function' ? i18n.t('mushaf.more') : '';
      const text = v && v !== 'mushaf.more' ? v : (root.lang === 'ar' ? 'المزيد' : 'More');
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
