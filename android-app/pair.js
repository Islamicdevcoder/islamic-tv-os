// jsQR 1.4.0 (Apache 2.0, see jsQR-LICENSE.txt). Decode camera frames entirely on device.
(() => {
  const video = document.getElementById('camera');
  const button = document.getElementById('qr');
  const status = document.getElementById('st');
  let generation = 0;
  function stop() {
    generation++;
    if (video.srcObject) video.srcObject.getTracks().forEach(track => track.stop());
    video.srcObject = null;
    video.hidden = true;
    button.textContent = button.dataset.scan;
  }
  window.stopCamera = stop;
  const words = window.pairWords;
  const manual = document.getElementById('other');
  const input = document.getElementById('ip');
  const watch = document.getElementById('watch');
  const watchText = document.getElementById('wt');
  const progress = document.getElementById('lt');
  const spinner = document.querySelector('.spin');
  const saved = Array.from(document.querySelectorAll('.tv-row'));
  const found = new Map();
  let firstScan = true;
  let choosing = false;
  let waking = '';

  // A late discovery must not dismiss the camera or replace a partly typed address.
  function choose() {
    if (!choosing || waking) AndroidBridge.chooseManually();
    choosing = true;
    watch.hidden = true;
    resetWake();
  }
  window.__canAutoConnect = () => !choosing && !document.hidden;
  manual.querySelector('summary').addEventListener('click', choose);
  manual.addEventListener('toggle', () => { if (!manual.open) stop(); });
  input.addEventListener('focus', choose);
  input.addEventListener('input', choose);
  window.__pairBack = () => {
    if (!video.hidden) {
      stop();
      button.focus();
    } else if (manual.open) {
      manual.open = false;
      manual.querySelector('summary').focus();
    } else return false;
    return true;
  };

  function connect(ip) {
    choosing = true;
    stop();
    AndroidBridge.connectIp(ip);
  }
  document.getElementById('connect').onclick = () => {
    const ip = input.value.trim().replace(/[٠-٩۰-۹]/g, c => String(c.charCodeAt(0) & 15));
    input.value = ip;
    connect(ip);
  };
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && !e.repeat) {
      e.preventDefault();
      document.getElementById('connect').click();
    }
  });

  window.__tv = tv => {
    let row = found.get(tv.ip);
    if (!row) {
      row = document.createElement('button');
      row.type = 'button';
      row.className = 'found';
      row.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/></svg><span><b dir="auto"></b><small></small></span>';
      document.getElementById('tvs').appendChild(row);
      found.set(tv.ip, row);
      saved.forEach(item => { if (item.dataset.ip === tv.ip) item.hidden = true; });
      progress.textContent = words.more;
      spinner.hidden = false;
    }
    const name = row.querySelector('b');
    const label = tv.name || words.named.replace('%1$s', tv.ip);
    // Two TVs can have the same room name.
    if (name.dataset.label !== label) {
      name.dataset.label = label;
      name.textContent = label;
      if (tv.name && tv.name !== tv.ip) {
        const address = document.createElement('bdi');
        address.dir = 'ltr';
        address.className = 'ip';
        address.textContent = tv.ip;
        name.appendChild(address);
      }
    }
    const detail = row.querySelector('small');
    const note = tv.blocked ? words.blocked : !tv.awake ? words.standby : tv.paired ? words.paired : words.tap;
    if (detail.textContent !== note) detail.textContent = note;
    if (tv.blocked) row.setAttribute('aria-disabled', 'true');
    else row.removeAttribute('aria-disabled');
    row.onclick = () => {
      if (tv.blocked) return;
      detail.textContent = words.connecting;
      connect(tv.ip);
    };
  };
  window.__scanned = ips => {
    // Reconcile only at the end of a complete pass. Keep focus and the list
    // stable while the slower TVs are still answering.
    found.forEach((row, ip) => {
      if (ips.indexOf(ip) !== -1) return;
      found.delete(ip);
      row.remove();
      saved.forEach(item => { if (item.dataset.ip === ip) item.hidden = false; });
    });
    const note = found.size ? words.done : words.none;
    if (progress.textContent !== note) progress.textContent = note;
    spinner.hidden = !!found.size;
    if (firstScan && !found.size && !choosing) manual.open = true;
    firstScan = false;
  };

  function resetWake() {
    saved.forEach(item => {
      const btn = item.querySelector('.wake-btn');
      if (btn.disabled) {
        btn.disabled = false;
        btn.textContent = words.wake;
      }
    });
    waking = '';
  }
  window.__onWakeCancelled = ip => {
    if (waking !== ip) return;
    resetWake();
    watch.hidden = true;
  };
  window.__onWakeTimeout = ip => {
    if (!waking || ip !== waking) return;
    resetWake();
    const item = saved.find(row => row.dataset.ip === ip);
    item.querySelector('.wake-btn').textContent = words.retry;
    watchText.textContent = words.failed;
  };
  saved.forEach(item => {
    const btn = item.querySelector('.wake-btn');
    const ip = item.dataset.ip;
    btn.onclick = () => {
      if (!btn.dataset.mac) return connect(ip);
      choosing = true;
      stop();
      resetWake();
      waking = ip;
      btn.disabled = true;
      btn.textContent = words.waking;
      watch.hidden = false;
      watchText.textContent = words.sent;
      if (!AndroidBridge.wakeAndConnect(btn.dataset.mac, ip)) window.__onWakeTimeout(ip);
    };
  });
  button.onclick = async () => {
    choose();
    if (!video.hidden) return stop();
    const current = ++generation;
    video.hidden = false;
    button.textContent = button.dataset.close;
    video.scrollIntoView({ block: 'nearest' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } }, audio: false
      });
      if (generation !== current) return stream.getTracks().forEach(track => track.stop());
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      const width = canvas.width = canvas.height = 480;
      function frame() {
        if (generation !== current) return;
        const side = Math.min(video.videoWidth, video.videoHeight);
        if (side) {
          ctx.drawImage(video, (video.videoWidth - side) / 2, (video.videoHeight - side) / 2,
                        side, side, 0, 0, width, width);
          const result = jsQR(ctx.getImageData(0, 0, width, width).data, width, width);
          if (result) {
            stop();
            AndroidBridge.connectQr(result.data);
            return;
          }
        }
        setTimeout(frame, 180);
      }
      frame();
    } catch (_) {
      if (generation !== current) return;
      stop();
      status.textContent = button.dataset.failed;
      status.hidden = false;
      status.scrollIntoView({ block: 'nearest' });
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
})();
