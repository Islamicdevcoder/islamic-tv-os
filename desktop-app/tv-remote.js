/* Native desktop only. This bar belongs to the local app. The TV supplies
   the controls below it, in a separate view without a Tauri bridge. */
(function () {
  'use strict';
  var host = window.__TAURI__;
  if (!host || !host.core || !host.event) return;
  var viewer, back, choose, title, address, status, retry, wake, nav;
  var active, opening, trigger, subscription, deadline, next = Date.now();
  function text(key) { return window.IslamicI18n.t(key); }
  function invoke(method, args) {
    return host.core.invoke(method, args).catch(function () { return false; });
  }
  function button(key, run) {
    var b = document.createElement('button');
    b.type = 'button';
    b.textContent = text(key);
    b.addEventListener('click', run);
    return b;
  }
  function close() {
    var target = active;
    if (!target) return false;
    active = null;
    clearTimeout(deadline);
    invoke('close_tv_studio', { id: target.id });
    viewer.close();
    nav.syncHistory();
    if (trigger && trigger.isConnected && nav.isUsable(trigger)) {
      nav.setFocus(trigger, { noScroll: true, still: true });
      trigger.focus({ preventScroll: true });
    }
    trigger = null;
    return true;
  }
  function selectTv() {
    var target = active;
    if (close()) target.choose(target.moved);
  }
  function message(key, canRetry, canWake) {
    viewer.classList.remove('connected');
    title.textContent = active.name || text('tvRemoteBtn');
    address.hidden = false;
    status.textContent = text(key);
    retry.hidden = !canRetry;
    wake.hidden = !canWake || !active.mac;
    if (canRetry) retry.focus();
    else if (document.activeElement !== choose) back.focus();
  }
  function failed(id, reason) {
    if (!active || active.id !== id) return;
    clearTimeout(deadline);
    invoke('close_tv_studio', { id: id });
    active.pending = false;
    active.moved = reason === 'moved';
    if (reason === 'moved') {
      message('tvMoved', false, false);
      choose.focus();
    } else {
      message(reason === 'offline' ? 'tvUnreachable' : "pcs.Couldn't open the remote right now", true, true);
    }
  }
  function receive(event) {
    var data = event.payload || {};
    if (!active || data.id !== active.id) return;
    if (data.state === 'back') { close(); return; }
    if (data.state === 'closed') return;
    if (data.state !== 'ready') { failed(data.id, data.state); return; }
    if (!active.pending) return;
    clearTimeout(deadline);
    active.pending = false;
    viewer.classList.add('connected');
    // The guest has its own room selector. Only it knows the live target.
    title.textContent = text('tvRemoteBtn');
    address.hidden = true;
    invoke('show_tv_studio', { id: data.id }).then(function (result) {
      if (result === false) failed(data.id, 'failed');
    });
  }
  function connect() {
    if (!active || active.pending) return;
    var id = active.id = ++next;
    active.pending = true;
    active.moved = false;
    message('loadingTxt', false, false);
    deadline = setTimeout(function () { failed(id, 'offline'); }, 15000);
    // Attach the listener before the native view can report its first frame.
    if (!subscription) {
      subscription = host.event.listen('desktop:tv-remote', receive).catch(function () {
        subscription = null;
        return false;
      });
    }
    subscription.then(function (listener) {
      if (!active || active.id !== id || !active.pending) return;
      if (listener === false) { failed(id, 'failed'); return; }
      invoke('open_tv_studio', { ip: active.ip, title: active.name, mac: active.mac, id: id }).then(function (ok) {
        if (ok !== true) failed(id, 'failed');
      });
    });
  }
  function wakeAndConnect() {
    if (!active || !active.mac || active.pending) return;
    var target = active;
    target.pending = true;
    message('tvWaking', false, false);
    target.wake().then(function (result) {
      if (target !== active) return;
      target.pending = false;
      if (result && result.reachable) connect();
      else message(result && result.timedOut ? 'tvWakeTimeout' : 'tvWakeError', true, true);
    });
  }
  function key(e) {
    if (!active || e.key === 'F11') return;
    e.stopImmediatePropagation();
    if (e.type !== 'keydown') return;
    if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'Backspace' || (e.key === 'ArrowLeft' && e.altKey)) {
      e.preventDefault();
      if (!e.repeat) close();
    } else if (e.key === 'Tab' || /^Arrow(Left|Right|Up|Down)$/.test(e.key)) {
      e.preventDefault();
      var controls = [back, choose, retry, wake].filter(function (el) { return el.offsetWidth && !el.hidden; });
      var rtl = document.documentElement.dir === 'rtl';
      var prev = e.shiftKey || e.key === 'ArrowUp' || e.key === (rtl ? 'ArrowRight' : 'ArrowLeft');
      var pos = controls.indexOf(document.activeElement);
      controls[(pos + (prev ? -1 : 1) + controls.length) % controls.length].focus();
    }
  }
  function create() {
    nav = window.__ISLAMIC_APP__.v54;
    viewer = document.createElement('dialog');
    viewer.id = 'tv-pane';
    viewer.setAttribute('aria-labelledby', 'tv-pane-title');
    viewer.innerHTML = '<header><div><strong id="tv-pane-title" dir="auto"></strong><bdi dir="ltr"></bdi></div></header>' +
      '<section><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="14" rx="2"/><path d="M7 21h10 M12 18v3"/></svg>' +
      '<p role="status" aria-live="polite"></p><div></div></section>';
    document.body.appendChild(viewer);
    var top = viewer.querySelector('header'), actions = viewer.querySelector('section div');
    title = top.querySelector('strong');
    address = top.querySelector('bdi');
    status = viewer.querySelector('p');
    back = top.insertBefore(button('back', close), top.firstChild);
    choose = top.appendChild(button('tvPickerTitle', selectTv));
    retry = actions.appendChild(button('retryNow', connect));
    wake = actions.appendChild(button('wakeTv', wakeAndConnect));
    viewer.addEventListener('cancel', function (e) { e.preventDefault(); close(); });
    window.addEventListener('keydown', key, true);
    window.addEventListener('keyup', key, true);
    nav.registerLayer(function () { return !!active; });
    nav.registerBack(close);
  }
  window.IslamicTvPane = {
    open: function (tv) {
      var request = opening = {};
      // The picker closes in the caller and restores its opener synchronously.
      Promise.resolve().then(function () {
        if (request !== opening) return;
        if (!viewer) create();
        if (active) close();
        trigger = nav.focused() || document.activeElement;
        active = tv;
        address.textContent = tv.ip;
        back.textContent = text('back');
        choose.textContent = text('tvPickerTitle');
        retry.textContent = text('retryNow');
        wake.textContent = text('wakeTv');
        viewer.showModal();
        nav.syncHistory();
        connect();
      });
    }
  };
})();
