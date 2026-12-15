// Offline Madinah pagination from https://tanzil.net/res/text/metadata/quran-data.xml
// Text and full attribution notice are bundled verbatim in offline/uthmani.txt.
(() => {
  'use strict';
  let book;
  window.TvBridge.fetchMushafPage = async page => {
    if (!book) {
      book = Promise.all([
        fetch('offline/uthmani.txt').then(r => r.text()).then(s => s.split(/\r?\n/).slice(0, 6236)),
        fetch('offline/pages.json').then(r => r.json())
      ]).catch(error => { book = null; throw error; });
    }
    const [lines, starts] = await book;
    const from = starts[page - 1];
    const verses = lines.slice(from, starts[page]).map((text, index) => {
      const verseId = from + index + 1;
      return Object.assign({ verseId, text }, window.IslamicData.verseIdToSurahAyah(verseId));
    });
    return { ok: true, page, verses };
  };

  window.clearPhonePage = page => {
    const old = page.querySelector('.phone-page');
    if (old) {
      if (old.observer) old.observer.disconnect();
      old.remove();
    }
  };

  window.renderPhonePage = (page, data) => {
    const paper = document.createElement('div');
    paper.className = 'phone-page';
    paper.lang = 'ar';
    paper.dir = 'rtl';
    const body = document.createElement('div');
    body.className = 'phone-verses';
    for (const v of data.verses) {
      if (v.ayah === 1) {
        const title = document.createElement('b');
        title.textContent = v.surahName;
        body.appendChild(title);
      }
      const span = document.createElement('span');
      span.className = 'ayah-poly';
      Object.assign(span.dataset, { vid: v.verseId, s: v.surah, a: v.ayah, page: data.page });
      span.textContent = v.text + ' ﴿' + v.ayah.toLocaleString('ar-EG') + '﴾ ';
      body.appendChild(span);
    }
    paper.appendChild(body);
    const credit = document.createElement('a');
    credit.href = 'https://tanzil.net/';
    credit.textContent = 'Tanzil Project';
    paper.appendChild(credit);
    page.querySelector('.page-inner').appendChild(paper);
    function fit() {
      if (!paper.clientWidth) return;
      let low = 5, high = Math.max(low, paper.clientWidth / 12);
      for (let i = 0; i < 8; i++) {
        const size = (low + high) / 2;
        body.style.fontSize = size + 'px';
        if (body.scrollHeight > body.clientHeight || body.scrollWidth > body.clientWidth) high = size;
        else low = size;
      }
      body.style.fontSize = low + 'px';
    }
    if (window.ResizeObserver) {
      paper.observer = new ResizeObserver(fit);
      paper.observer.observe(paper);
    }
    fit();
    document.fonts.ready.then(fit);
    return body.querySelectorAll('.ayah-poly');
  };
})();

// Place the unpaired entry in the mobile header, outside the reading surface.
(() => {
  const pills = document.querySelector('#room-home .tb-pills');
  if (!pills || !window.IslamicAndroid) return;
  const button = document.createElement('button');
  button.type = 'button';
  button.id = 'phone-connect';
  button.setAttribute('aria-label', document.documentElement.lang === 'ar' ? 'الاتصال بالتلفاز' : 'Connect TV');
  button.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="2" y="4" width="20" height="14" rx="3"/><path d="M8 21h8M12 18v3"/></svg>';
  button.onclick = () => window.IslamicAndroid.openTvMode();
  window.syncPhoneMode = () => {
    if (window.IslamicAndroid.hasPairedTv()) button.remove();
    else if (!button.isConnected) pills.appendChild(button);
  };
  window.syncPhoneMode();
})();
