/* Islamic TV OS · Wallpaper settings window (desktop app only).
   The same settings sheet as on the wallpaper, in a normal window: Lively can only pass clicks to a wallpaper by
   taking the mouse from the desktop icons. Choices go to the running wallpaper through the desktop app. */
(function () {
  'use strict';
  var core = window.__TAURI__ && window.__TAURI__.core, sky = window.WallpaperSky, last = {};
  if (!core) return;
  // Lively stores a dropdown as the position of the choice.
  function stored(name, value) {
    var list = sky.lists[name];
    return list ? list.indexOf(value) : value;
  }
  sky.window({
    ready: core.invoke('wallpaper_values').then(function (values) {
      last = values;
      Object.keys(values).forEach(function (name) { sky.host(name, values[name]); });
    }),
    send: function (name, value) {
      value = stored(name, value);
      if (last[name] === value) return Promise.resolve();
      var before = last[name];
      last[name] = value;
      return core.invoke('set_wallpaper_value', { name: name, value: value }).catch(function (error) { last[name] = before; throw error; });
    },
    close: function () { core.invoke('close_wallpaper_settings'); }
  });
})();
