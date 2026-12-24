/* ═══════════════════════════════════════════════════════════════════════
   Islamic TV OS · themes
   The one list of the five themes: id, name (i18n.js key plus the Arabic and English name) and main colours.
   `bg`, `card` and `gold` repeat --navy-950, --navy-850 and --gold of the theme's CSS block, for code that cannot
   read the stylesheet (tools/qa_theme_lint.py compares them). `ring` and `acc` colour the theme's swatch.
   ═══════════════════════════════════════════════════════════════════════ */
(function (root) {
  'use strict';

  var LIST = [
    { id: 'royal-navy', key: 'themeRoyalNavy', ar: 'الكحلي الملكي', en: 'Royal Navy', light: false,
      bg: '#08111F', card: '#0F1C31', gold: '#D4AF37', swatch: { bg: '#081224', ring: '#D4AF37', acc: '#1A345C' } },
    { id: 'madinah-emerald', key: 'themeMadinahEmerald', ar: 'زمرد المدينة', en: 'Madinah Emerald', light: false,
      bg: '#03110D', card: '#07221A', gold: '#DFB958', swatch: { bg: '#062019', ring: '#DFB958', acc: '#17694F' } },
    { id: 'makkah-kiswah', key: 'themeMakkahKiswah', ar: 'كسوة مكة', en: 'Makkah Kiswah', light: false,
      bg: '#040406', card: '#0E0E14', gold: '#E3B542', swatch: { bg: '#09090D', ring: '#F7D46B', acc: '#262115' } },
    { id: 'andalus-sand', key: 'themeAndalusSand', ar: 'رمل الأندلس', en: 'Andalus Sand', light: true,
      bg: '#F6F0E6', card: '#F3EBDD', gold: '#875B16', swatch: { bg: '#F3ECE0', ring: '#8C6822', acc: '#D8C7A8' } },
    { id: 'damascus-teal', key: 'themeDamascusTeal', ar: 'فيروز دمشق', en: 'Damascus Teal', light: false,
      bg: '#040F16', card: '#0A202D', gold: '#D5BA7E', swatch: { bg: '#081C24', ring: '#DFC085', acc: '#184A58' } }
  ];

  function get(id) { return LIST.filter(function (t) { return t.id === id; })[0] || null; }

  var api = {
    LIST: LIST,
    /** The theme of a first run with nothing saved, on every edition. */
    DEFAULT: 'royal-navy',
    get: get,
    has: function (id) { return !!get(id); }
  };
  root.IslamicThemes = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
