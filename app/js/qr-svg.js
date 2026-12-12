// Minimal zero-dependency ISO/IEC 18004 QR Code (Byte mode, EC-L, Versions 1..6) SVG renderer.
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

  // Version 1..6 EC-L specs: [totalDataBytes, ecBytesPerBlock, numBlocks, alignmentCenters]
  const VER = [
    null,
    [19, 7, 1, []],
    [34, 10, 1, [6, 18]],
    [55, 15, 1, [6, 22]],
    [80, 20, 1, [6, 26]],
    [108, 26, 1, [6, 30]],
    [136, 18, 2, [6, 34]]
  ];

  function encodeMatrix(text) {
    const bytes = [];
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      if (c < 128) bytes.push(c);
      else if (c < 2048) bytes.push(0xC0 | (c >> 6), 0x80 | (c & 63));
      else bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    }
    let v = 1;
    while (v < VER.length && bytes.length + 2 > VER[v][0]) v++;
    if (v >= VER.length) return null;
    const [dataCap, ecLen, blocks, align] = VER[v];
    const size = 17 + 4 * v;

    // Build bit stream: 0100 (Byte) + 8-bit len + bytes + 0000 terminator
    const bits = [];
    const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    pushBits(4, 4);
    pushBits(bytes.length, 8);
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

    // Split into blocks & interleave (for v1..6 EC-L all blocks have equal size!)
    const blkSize = dataCap / blocks;
    const dBlks = [], eBlks = [];
    for (let b = 0; b < blocks; b++) {
      const slice = data.subarray(b * blkSize, (b + 1) * blkSize);
      dBlks.push(slice);
      eBlks.push(rsRem(slice, ecLen));
    }
    const code = [];
    for (let i = 0; i < blkSize; i++) for (let b = 0; b < blocks; b++) code.push(dBlks[b][i]);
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
      if (isFn[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) {
        setFn(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
      }
    }
    setFn(size - 8, 8, 1);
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
    const n = m.length, q = 2, tot = n + q * 2;
    let d = '';
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (m[r][c]) d += 'M' + (c + q) + ',' + (r + q) + 'h1v1h-1z';
      }
    }
    return '<svg viewBox="0 0 ' + tot + ' ' + tot + '" shape-rendering="crispEdges" width="100%" height="100%" aria-hidden="true">' +
      '<rect width="' + tot + '" height="' + tot + '" fill="#FFFFFF"/><path fill="#09090D" d="' + d + '"/></svg>';
  }

  if (typeof window !== 'undefined') window.QrSvg = { toSvg, encodeMatrix };
  if (typeof module !== 'undefined' && module.exports) module.exports = { toSvg, encodeMatrix };
})();
