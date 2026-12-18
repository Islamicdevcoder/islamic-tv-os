// ISO/IEC 18004 QR Code (UTF-8 byte mode, EC-L, versions 1..40) SVG renderer.
(function () {
  'use strict';
  // GF(256) with primitive polynomial 0x11D
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let x = 1, i = 0; i < 255; i++) {
    EXP[i] = x; LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11D;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const gfMul = (a, b) => (a && b) ? EXP[LOG[a] + LOG[b]] : 0;

  function rsGen(deg) {
    let p = [1];
    for (let i = 0; i < deg; i++) {
      const nxt = new Array(p.length + 1).fill(0);
      for (let j = 0; j < p.length; j++) {
        nxt[j] ^= p[j];
        nxt[j + 1] ^= gfMul(p[j], EXP[i]);
      }
      p = nxt;
    }
    return p;
  }
  function rsRem(data, ecLen) {
    const gen = rsGen(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
      const f = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[ecLen - 1] = 0;
      if (f) for (let j = 0; j < ecLen; j++) rem[j] ^= gfMul(gen[j + 1], f);
    }
    return rem;
  }

  // EC-L by version: [totalDataBytes, ecBytesPerBlock, numBlocks, alignmentCenters]
  const VER = [
    null,
    [19, 7, 1, []],
    [34, 10, 1, [6, 18]],
    [55, 15, 1, [6, 22]],
    [80, 20, 1, [6, 26]],
    [108, 26, 1, [6, 30]],
    [136, 18, 2, [6, 34]],
    [156,20,2,[6,22,38]],
    [194,24,2,[6,24,42]],
    [232,30,2,[6,26,46]],
    [274,18,4,[6,28,50]],
    [324,20,4,[6,30,54]],
    [370,24,4,[6,32,58]],
    [428,26,4,[6,34,62]],
    [461,30,4,[6,26,46,66]],
    [523,22,6,[6,26,48,70]],
    [589,24,6,[6,26,50,74]],
    [647,28,6,[6,30,54,78]],
    [721,30,6,[6,30,56,82]],
    [795,28,7,[6,30,58,86]],
    [861,28,8,[6,34,62,90]],
    [932,28,8,[6,28,50,72,94]],
    [1006,28,9,[6,26,50,74,98]],
    [1094,30,9,[6,30,54,78,102]],
    [1174,30,10,[6,28,54,80,106]],
    [1276,26,12,[6,32,58,84,110]],
    [1370,28,12,[6,30,58,86,114]],
    [1468,30,12,[6,34,62,90,118]],
    [1531,30,13,[6,26,50,74,98,122]],
    [1631,30,14,[6,30,54,78,102,126]],
    [1735,30,15,[6,26,52,78,104,130]],
    [1843,30,16,[6,30,56,82,108,134]],
    [1955,30,17,[6,34,60,86,112,138]],
    [2071,30,18,[6,30,58,86,114,142]],
    [2191,30,19,[6,34,62,90,118,146]],
    [2306,30,19,[6,30,54,78,102,126,150]],
    [2434,30,20,[6,24,50,76,102,128,154]],
    [2566,30,21,[6,28,54,80,106,132,158]],
    [2702,30,22,[6,32,58,84,110,136,162]],
    [2812,30,24,[6,26,54,82,110,138,166]],
    [2956,30,25,[6,30,58,86,114,142,170]]
  ];

  function encodeMatrix(text) {
    const bytes = new TextEncoder().encode(text);
    const utf8 = bytes.length !== text.length;
    let v = 1;
    while (v < VER.length && 4 + (v < 10 ? 8 : 16) + (utf8 ? 12 : 0) + bytes.length * 8 > VER[v][0] * 8) v++;
    if (v >= VER.length) return null;
    const [dataCap, ecLen, blocks, align] = VER[v];
    const size = 17 + 4 * v;

    // ECI assignment 26 identifies UTF-8 for non-ASCII text.
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    if (utf8) { pushBits(7, 4); pushBits(26, 8); }
    pushBits(4, 4);
    pushBits(bytes.length, v < 10 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    pushBits(0, Math.min(4, dataCap * 8 - bits.length));
    while (bits.length % 8) bits.push(0);
    const data = new Uint8Array(dataCap);
    for (let i = 0; i < bits.length / 8; i++) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
      data[i] = b;
    }
    for (let i = bits.length / 8, k = 0; i < dataCap; i++, k ^= 1) data[i] = k ? 0x11 : 0xEC;

    // Longer blocks come last. Interleave only the data actually present in each.
    const blkSize = Math.floor(dataCap / blocks), shortCount = blocks - dataCap % blocks;
    const dBlks = [], eBlks = [];
    let offset = 0;
    for (let b = 0; b < blocks; b++) {
      const end = offset + blkSize + (b >= shortCount ? 1 : 0);
      const slice = data.subarray(offset, end);
      offset = end;
      dBlks.push(slice);
      eBlks.push(rsRem(slice, ecLen));
    }
    const code = [];
    for (let i = 0; i <= blkSize; i++) for (const block of dBlks) if (i < block.length) code.push(block[i]);
    for (let i = 0; i < ecLen; i++) for (let b = 0; b < blocks; b++) code.push(eBlks[b][i]);

    // Allocate matrix (-1 empty, 0 light, 1 dark) + fn mask
    const mod = Array.from({ length: size }, () => new Int8Array(size).fill(-1));
    const isFn = Array.from({ length: size }, () => new Uint8Array(size));
    const setFn = (r, c, val) => {
      if (r >= 0 && r < size && c >= 0 && c < size) { mod[r][c] = val ? 1 : 0; isFn[r][c] = 1; }
    };
    const drawFinder = (tr, tc) => {
      for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
        const d = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        setFn(tr + dr, tc + dc, (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) && (d !== 2));
      }
    };
    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);
    for (let i = 8; i < size - 8; i++) { setFn(6, i, (i & 1) === 0); setFn(i, 6, (i & 1) === 0); }
    for (let i = 0; i < align.length; i++) for (let j = 0; j < align.length; j++) {
      const ar = align[i], ac = align[j];
      // Alignment patterns crossing timing lines take precedence. Skip only the three finders.
      if ((ar === 6 && (ac === 6 || ac === size - 7)) || (ac === 6 && ar === size - 7)) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        setFn(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
      }
    }
    if (v >= 7) {
      let rem = v << 12;
      for (let i = 17; i >= 12; i--) if ((rem >> i) & 1) rem ^= 0x1F25 << (i - 12);
      const version = (v << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const a = size - 11 + i % 3, b = Math.floor(i / 3), bit = (version >> i) & 1;
        setFn(a, b, bit);
        setFn(b, a, bit);
      }
    }
    // Reserve format info cells
    for (let i = 0; i < 9; i++) { if (!isFn[8][i]) setFn(8, i, 0); if (!isFn[i][8]) setFn(i, 8, 0); }
    for (let i = size - 8; i < size; i++) { setFn(8, i, 0); setFn(i, 8, 0); }

    // Place codewords zigzag & apply Mask 0 ((r + c) % 2 === 0)
    let bitIdx = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const up = (((size - 1 - right) >> 1) & 1) === 0;
      for (let step = 0; step < size; step++) {
        const r = up ? (size - 1 - step) : step;
        for (let k = 0; k < 2; k++) {
          const c = right - k;
          if (isFn[r][c]) continue;
          let bit = 0;
          if (bitIdx < code.length * 8) bit = (code[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
          if (((r + c) & 1) === 0) bit ^= 1;
          mod[r][c] = bit;
        }
      }
    }

    // Format bits for EC-L (01) + Mask 0 (000) -> 5-bit data 01000 -> BCH + XOR 101010000010010 = 0x77C4
    const fmt = 0x77C4;
    const fbit = (i) => (fmt >> i) & 1;
    for (let i = 0; i <= 5; i++) mod[8][i] = fbit(14 - i);
    mod[8][7] = fbit(8); mod[8][8] = fbit(7); mod[7][8] = fbit(6);
    for (let i = 0; i <= 5; i++) mod[5 - i][8] = fbit(5 - i);
    for (let i = 0; i < 8; i++) mod[8][size - 1 - i] = fbit(i);
    for (let i = 0; i < 7; i++) mod[size - 1 - i][8] = fbit(14 - i);
    mod[size - 8][8] = 1;

    return mod;
  }

  function toSvg(text) {
    const m = encodeMatrix(String(text || ''));
    if (!m) return '';
    const n = m.length, q = 4, tot = n + q * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (m[r][c]) d += 'M' + (c + q) + ',' + (r + q) + 'h1v1h-1z';
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + tot + ' ' + tot + '" shape-rendering="crispEdges" width="100%" height="100%" aria-hidden="true">' +
      '<rect width="' + tot + '" height="' + tot + '" fill="#FFFFFF"/><path fill="#09090D" d="' + d + '"/></svg>';
  }

  if (typeof window !== 'undefined') window.QrSvg = { toSvg, encodeMatrix };
  if (typeof module !== 'undefined' && module.exports) module.exports = { toSvg, encodeMatrix };
})();
