/* Islamic TV OS · Wallpaper settings window (desktop app only).
   The same settings sheet as on the wallpaper, in a normal window: a wallpaper behind the desktop icons gets no clicks.
   Choices go to the running wallpaper, the app's own or the one in Lively, through the desktop app. */
(function () {
  'use strict';
  var core = window.__TAURI__ && window.__TAURI__.core, sky = window.WallpaperSky, last = {}, state = null, busy = false;
  if (!core) return;
  // Lively stores a dropdown as the position of the choice, and so does the app.
  function stored(name, value) {
    var list = sky.lists[name];
    return list ? list.indexOf(value) : value;
  }
  function read() {
    return core.invoke('wallpaper_values').then(function (values) {
      Object.keys(values).forEach(function (name) {
        if (JSON.stringify(last[name]) === JSON.stringify(values[name])) return; // `home` is an object
        last[name] = values[name];
        sky.host(name, values[name]);
      });
    });
  }
  function look() {
    return core.invoke('wallpaper_state').then(function (now) {
      if (busy || JSON.stringify(now) === JSON.stringify(state)) return;
      var other = state && (state.on !== now.on || state.lively !== now.lively);
      state = now;
      return (other ? read() : Promise.resolve()).then(sky.redraw); // the values may now come from the other program
    });
  }
  sky.window({
    ready: Promise.all([read(), look()]),
    live: function () {
      if (!state || !state.supported) return null;
      var text = window.WallpaperLive(state);
      return { on: state.on, label: text.label, note: text.note, busy: busy };
    },
    show: function (on) {
      if (busy) return Promise.resolve();
      busy = true;
      return core.invoke('show_wallpaper', { on: on }).then(function (now) { state = now; return read(); })
        .then(function () { busy = false; }, function (error) { busy = false; throw error; });
    },
    send: function (name, value) {
      value = stored(name, value);
      if (last[name] === value) return Promise.resolve();
      var before = last[name];
      last[name] = value;
      return core.invoke('set_wallpaper_value', { name: name, value: value }).catch(function (error) { last[name] = before; throw error; });
    },
    close: function () { core.invoke('close_wallpaper_settings'); }
  });
  // Lively, the tray menu and battery saver can change things while this window is open.
  setInterval(function () { if (!document.hidden) look().catch(function () {}); }, 4000);
})();
