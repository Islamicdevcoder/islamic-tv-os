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
    button.textContent = 'مسح رمز QR';
  }
  window.stopCamera = stop;
  window.__pairBack = () => {
    if (video.hidden) return false;
    stop();
    button.focus();
    return true;
  };
  button.onclick = async () => {
    if (!video.hidden) return stop();
    const current = ++generation;
    video.hidden = false;
    button.textContent = 'إغلاق الكاميرا';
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
      status.textContent = 'تعذّر فتح الكاميرا. اسمح باستخدامها أو أدخل عنوان التلفاز يدوياً.';
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('pagehide', stop);
})();
