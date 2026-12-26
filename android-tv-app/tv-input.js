// The launcher listens for the numeric TV codes on document, including keyup
// to clear the lower-cost rendering mode used while holding down a direction.
(function () {
  'use strict';
  var names = {
    13: 'Enter', 19: 'MediaPause', 27: 'Escape', 33: 'PageUp', 34: 'PageDown', 37: 'ArrowLeft', 38: 'ArrowUp',
    39: 'ArrowRight', 40: 'ArrowDown', 179: 'MediaPlayPause',
    403: 'ColorF0Red', 404: 'ColorF1Green', 405: 'ColorF2Yellow',
    406: 'ColorF3Blue', 412: 'MediaTrackPrevious', 413: 'MediaStop',
    415: 'MediaPlay', 417: 'MediaTrackNext'
  };

  // Android may deliver keyup to a different app after a launcher or system overlay opens.
  function endRepeat() {
    var stage = document.getElementById('stage');
    if (stage) stage.classList.remove('is-repeat');
  }
  window.addEventListener('blur', endRepeat);
  document.addEventListener('visibilitychange', function () { if (document.hidden) endRepeat(); });

  window.dispatchTvKey = function (code, down, repeat) {
    // Repeat navigation only. A held Next, Enter or colour key is one action.
    if (down && repeat && !(code >= 37 && code <= 40) && code !== 33 && code !== 34) return false;
    var home = code === 27 && document.querySelector('#stage[data-room="home"]') &&
      !document.querySelector('.is-open, #screen-off-fallback:not([hidden])');
    var event = new KeyboardEvent(down ? 'keydown' : 'keyup', {
      key: names[code], code: names[code], bubbles: true, cancelable: true, repeat: repeat
    });
    // Chromium ignores keyCode in the KeyboardEvent constructor.
    Object.defineProperty(event, 'keyCode', { value: code });
    Object.defineProperty(event, 'which', { value: code });
    // Let search inputs consume Enter, arrows and Back before the room handler.
    var active = document.activeElement;
    var editing = active && (active.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
    (editing ? active : document).dispatchEvent(event);
    if (editing) {
      if (down && code === 27 && !event.defaultPrevented && document.activeElement === active) active.blur();
      return false;
    }
    return !!home;
  };
})();
