// Loaded before the TV's own Studio script, including on older companion versions.
(function () {
  'use strict';
  var legacy = 'islamic-tv-studio-pin', fleet = 'itv.fleet.v1';
  var put = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (key === legacy) return;
    if (key === fleet) {
      if (this !== window.localStorage) return;
      // Old companions serialize the entire runtime fleet, including imported QR PINs.
      var data = JSON.parse(value);
      value = JSON.stringify(data, ['activeId', 'tvs', 'id', 'name', 'ip', 'port', 'mac']);
    }
    return put.call(this, key, value);
  };
  ['localStorage', 'sessionStorage'].forEach(function (name) {
    try {
      var store = window[name];
      store.removeItem(legacy);
      var old = store.getItem(fleet);
      if (!old) return;
      store.removeItem(fleet);
      if (name === 'localStorage') store.setItem(fleet, old);
    } catch (_) { /* Disabled storage or corrupt fleet. Never write the raw value back. */ }
  });
})();
