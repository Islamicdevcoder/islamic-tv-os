/* Wallpaper options in the main Windows app. The sheet never starts the wallpaper
   renderer, changes the app's own settings, or opens another WebView. */
(function () {
  'use strict';
  window.WallpaperOptions = function (bridge) {
    var app = window.__ISLAMIC_APP__, nav = app.v54, T = app.v53.t, status = window.WallpaperStatus;
    var dialog = document.createElement('dialog'), opener, interval, previous, session = 0, returnToSwitch = false;
    var values, reading = false, switching = false, failed = false, saved = false, closing = false;
    var queue = [], tail = Promise.resolve();
    dialog.id = 'wp-options';
    dialog.className = 'wp-sheet';
    document.body.appendChild(dialog);

    function buttons() { return Array.prototype.slice.call(dialog.querySelectorAll('button:not(:disabled)')); }
    function focus(button) {
      if (!button || !dialog.open) return;
      button.focus({ preventScroll: true });
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    function same(a, b) {
      if (!a || !a.dataset) return false;
      if (a.dataset.n) return a.dataset.n === b.dataset.n && (a.getAttribute('role') === 'switch' || a.dataset.v === b.dataset.v);
      if (a.hasAttribute('data-go')) return a.dataset.go === b.dataset.go;
      return a.className === b.className && b.hasAttribute(a.hasAttribute('data-reset') ? 'data-reset' : 'data-close');
    }
    function message() {
      var node = dialog.querySelector('footer p');
      if (!node) return;
      node.setAttribute('role', 'status');
      node.classList.toggle('wp-error', failed);
      node.textContent = failed ? T('dtSaveError') : switching || queue.length ? status(2) : saved ? status(3) : '';
    }
    function drawn(view, old) {
      var list = buttons(), next, prior = previous;
      previous = view;
      dialog.classList.toggle('wp-choosing', !!view);
      // Escape goes one level back. The close button always dismisses the entire dialog.
      var shortcut = dialog.querySelector(view ? 'header [data-go]' : 'header [data-close]');
      shortcut.setAttribute('aria-keyshortcuts', 'Escape');
      var hint = document.createElement('kbd');
      hint.textContent = 'Esc';
      shortcut.appendChild(hint);
      dialog.querySelectorAll('header button').forEach(function (button) {
        button.title = button.getAttribute('aria-label');
      });
      if (switching || closing) {
        list.forEach(function (b) { if (!b.hasAttribute('data-close')) b.disabled = true; });
        next = dialog.querySelector('.wp-done');
      } else if (returnToSwitch) {
        returnToSwitch = false;
        next = dialog.querySelector('[data-n=live]');
      } else if (view === prior) next = list.find(function (b) { return same(old, b); });
      else {
        dialog.scrollTop = 0;
        if (prior && !view) next = dialog.querySelector('[data-go="' + prior.split(':')[0] + '"]');
        else if (prior && view === 'city') next = list.find(function (b) { return b.dataset.go === prior; });
      }
      message();
      focus(next || dialog.querySelector('.wp-grid [aria-pressed=true], .wp-styles [aria-pressed=true]') || dialog.querySelector('.wp-grid button') || list[0]);
    }
    function close() {
      if (!dialog.open) return;
      session++;
      clearInterval(interval);
      dialog.close();
      dialog.textContent = '';
      nav.syncHistory();
      var target = opener && (opener.isConnected ? opener : document.getElementById(opener.id));
      if (!nav.isUsable(target)) { nav.focusDefault(); target = nav.focused(); }
      if (target) { nav.setFocus(target, { noScroll: true }); target.focus({ preventScroll: true }); }
    }
    function back() {
      if (!dialog.open) return false;
      if (values) sheet.back(); else close();
      return true;
    }
    function render(first) {
      if (!dialog.open || !values) return;
      var desired = Object.assign({}, values);
      queue.forEach(function (change) { desired[change.name] = change.value; });
      sheet.render(desired, first);
    }
    function loading(error) {
      dialog.classList.remove('wp-choosing');
      dialog.setAttribute('aria-label', T('dtWallpaper'));
      dialog.innerHTML = '<header><h2></h2><button type="button" data-close="1"></button></header><p role="status"></p>';
      dialog.querySelector('h2').textContent = T('dtWallpaper');
      dialog.querySelector('button').textContent = T('close');
      dialog.querySelector('p').textContent = status(error ? 1 : 0);
      if (error) {
        var retry = document.createElement('button');
        retry.type = 'button';
        retry.className = 'wp-done';
        retry.textContent = T('mushaf.retry');
        retry.onclick = function (e) { e.stopPropagation(); read(); };
        dialog.appendChild(retry);
      }
      focus(retry || dialog.querySelector('button'));
    }
    function read() {
      if (!dialog.open || reading) return;
      var id = session;
      values = null;
      reading = true;
      loading(false);
      // A close followed immediately by a reopen must read after all outstanding writes.
      tail.then(function () {
        if (id !== session) return;
        return bridge.invoke('wallpaper_values');
      }).then(function (now) {
        if (id !== session) return;
        reading = false;
        if (!now) { loading(true); return; }
        values = now;
        render(true);
      }, function () {
        if (id === session) { reading = false; loading(true); }
      });
    }
    function complete(id, ok) {
      if (id !== session) {
        if (!ok) app.v53.toast(T('dtSaveError'), 5000);
        return;
      }
      if (!ok) { failed = true; bridge.refresh(); }
      saved = !failed;
      if (failed) closing = false;
      if (closing && !queue.length && !switching) close();
      else if (!ok) render();
      else {
        message();
        var toggle = dialog.querySelector('[data-n=live]');
        if (toggle && !queue.length && !switching) toggle.disabled = false;
      }
    }
    // Serialize native writes, including Reset. A failed choice rolls back to the last
    // acknowledged value without undoing newer choices that are still in flight.
    function save(changes) {
      if (!values || switching || closing) return;
      var id = session, source = values.lively === true;
      if (!queue.length) failed = false;
      Object.keys(changes).forEach(function (name) {
        var value = sheet.stored(name, changes[name]), current = values[name];
        queue.forEach(function (item) { if (item.name === name) current = item.value; });
        if (current === value) return;
        var change = { name: name, value: value, lively: source };
        queue.push(change);
        tail = tail.then(function () {
          return bridge.invoke('set_wallpaper_value', change);
        }).then(function () {
          queue.shift();
          if (id === session) values[name] = value;
          complete(id, true);
        }, function () { queue.shift(); complete(id, false); });
      });
      render();
    }
    function show(on) {
      if (switching || queue.length || closing) return;
      var id = session;
      switching = true;
      returnToSwitch = true;
      failed = false;
      render();
      tail = bridge.show(on).then(function () {
        if (id !== session) return;
        switching = false;
        complete(id, true);
        read();
      }, function () {
        if (id !== session) { app.v53.toast(T('dtSaveError'), 5000); return; }
        switching = false;
        complete(id, false);
      });
    }
    function update(changed) {
      if (!dialog.open || switching || reading || !values) return;
      var now = bridge.state();
      if (!!values.lively !== (!now.on && now.lively)) {
        if (!queue.length) read();
      } else if (changed) render();
    }
    var sheet = window.WallpaperSheet(dialog, {
      drawn: drawn, reset: save, show: show,
      save: function (name, value) { var changes = {}; changes[name] = value; save(changes); },
      close: function (done) {
        if (done && (queue.length || switching)) { closing = !failed; render(); }
        else close();
      },
      place: function () { return values.lively ? '' : app.wallpaper.place(); },
      live: function () {
        var state = bridge.state(), text = window.WallpaperLive(state);
        return { on: state.on, label: text.label, note: text.note, busy: switching || !!queue.length };
      }
    });

    // The app's document-level shortcuts must not play audio, change rooms or close
    // another layer while the dialog owns focus. Activate only once on a held key.
    function key(e) {
      if (!dialog.open || e.key === 'F11') return;
      e.stopImmediatePropagation();
      if (e.type !== 'keydown') return;
      if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'Backspace' || (e.altKey && e.key === 'ArrowLeft') || e.keyCode === 461) {
        e.preventDefault();
        if (!e.repeat) back();
        return;
      }
      var list = buttons(), at = list.indexOf(document.activeElement);
      if ((e.key === 'Enter' || e.key === ' ') && at >= 0) {
        e.preventDefault();
        if (!e.repeat) list[at].click();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        focus(list[(at + (e.shiftKey ? -1 : 1) + list.length) % list.length]);
      } else if (/^Arrow(Up|Down|Left|Right)$/.test(e.key) && at >= 0) {
        e.preventDefault();
        var vertical = /Up|Down/.test(e.key), sign = /Up|Left/.test(e.key) ? -1 : 1;
        var rect = list[at].getBoundingClientRect(), next, best = Infinity;
        list.forEach(function (b) {
          var r = b.getBoundingClientRect(), x = (r.left + r.right - rect.left - rect.right) / 2;
          var y = (r.top + r.bottom - rect.top - rect.bottom) / 2;
          var along = sign * (vertical ? y : x), across = Math.abs(vertical ? x : y);
          if (along < 4 || (!vertical && across > rect.height / 2)) return;
          var score = along + across * 1.5;
          if (score < best) { next = b; best = score; }
        });
        focus(next);
      }
    }
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    dialog.addEventListener('cancel', function (e) { e.preventDefault(); back(); });
    dialog.addEventListener('click', function (e) {
      if (e.target !== dialog) return;
      var rect = dialog.getBoundingClientRect();
      if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) close();
    });
    nav.registerLayer(function () { return dialog.open; });
    nav.registerBack(back);
    return {
      update: update,
      open: function (target) {
        if (dialog.open) return;
        opener = target || nav.focused() || document.activeElement;
        session++;
        previous = null;
        switching = reading = failed = saved = closing = returnToSwitch = false;
        dialog.showModal();
        nav.syncHistory();
        read();
        bridge.refresh();
        interval = setInterval(function () { if (!document.hidden) bridge.refresh(); }, 4000);
      }
    };
  };
})();
