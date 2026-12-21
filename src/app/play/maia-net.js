// Maia-Netz (lc0-Format, SE-ResNet) direkt in JavaScript ausführen.
// Die Gewichte kommen aus scripts/gen-maia.py: Batch-Norm ist schon in die
// Faltungen eingerechnet, alles liegt als Float16 hintereinander.
// Keine DOM-Abhängigkeit, damit es im Browser und in Node-Tests läuft.

const MAGIC = 'MAIA';

// Float16 → Float32 (Browser ohne Float16Array)
function halfToFloat(h) {
  const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 0x1f, f = h & 0x3ff;
  if (e === 0) return s * f * 5.960464477539063e-8; // 2^-24
  if (e === 31) return f ? NaN : s * Infinity;
  return s * (1 + f / 1024) * 2 ** (e - 15);
}

/** Liest eine .bin-Datei (ArrayBuffer) und gibt das Netz mit Float32-Gewichten zurück. */
export function parseNet(buf) {
  const dv = new DataView(buf);
  const magic = String.fromCharCode(dv.getUint8(0), dv.getUint8(1), dv.getUint8(2), dv.getUint8(3));
  if (magic !== MAGIC) throw new Error('Keine Maia-Gewichte');
  const hdr = [];
  for (let i = 0; i < 8; i++) hdr.push(dv.getUint32(4 + i * 4, true));
  const [version, blocks, F, SE, PC, VC, VF] = hdr;
  if (version !== 1) throw new Error('Unbekannte Version der Maia-Gewichte');
  const lut = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) lut[i] = halfToFloat(i);
  const u16 = new Uint16Array(buf, 36, (buf.byteLength - 36) >> 1);
  let off = 0;
  const take = n => {
    if (off + n > u16.length) throw new Error('Maia-Gewichte unvollständig');
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = lut[u16[off + i]];
    off += n;
    return out;
  };
  const conv = (cin, cout, k) => ({ cin, cout, k, w: take(cout * cin * k * k), b: take(cout) });
  const net = { F, SE, PC, VC, VF };
  net.input = conv(112, F, 3);
  net.blocks = [];
  for (let i = 0; i < blocks; i++) {
    const c1 = conv(F, F, 3), c2 = conv(F, F, 3);
    const se = { w1: take(SE * F), b1: take(SE), w2: take(2 * F * SE), b2: take(2 * F) };
    net.blocks.push({ c1, c2, se });
  }
  net.p1 = conv(F, F, 3);
  net.p = conv(F, PC, 3);
  net.v = conv(F, VC, 1);
  net.v1 = { w: take(VF * VC * 64), b: take(VF) };
  net.v2 = { w: take(3 * VF), b: take(3) };
  if (off !== u16.length) throw new Error('Maia-Gewichte haben eine unerwartete Länge');
  return net;
}

// Für jede der 9 Kernel-Positionen: welche Felder gültig sind (Rand = 0)
const TAPS = (() => {
  const t = [];
  for (let k = 0; k < 9; k++) {
    const dy = ((k / 3) | 0) - 1, dx = (k % 3) - 1;
    const dst = [], src = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const sy = y + dy, sx = x + dx;
      if (sy < 0 || sy > 7 || sx < 0 || sx > 7) continue;
      dst.push(y * 8 + x); src.push(sy * 8 + sx);
    }
    t.push({ dst: Int32Array.from(dst), src: Int32Array.from(src) });
  }
  return t;
})();

// Faltung über 8×8-Ebenen. inp: [cin*64], out: [cout*64]. skip[i] = Ebene i ist leer.
function convolve(c, inp, out, relu, skip) {
  const { cin, cout, k, w, b } = c;
  const kk = k * k;
  for (let o = 0; o < cout; o++) {
    const ob = o * 64;
    for (let s = 0; s < 64; s++) out[ob + s] = b[o];
    for (let i = 0; i < cin; i++) {
      if (skip && skip[i]) continue;
      const ib = i * 64, wb = (o * cin + i) * kk;
      if (k === 1) {
        const wv = w[wb];
        for (let s = 0; s < 64; s++) out[ob + s] += wv * inp[ib + s];
        continue;
      }
      for (let t = 0; t < 9; t++) {
        const wv = w[wb + t];
        if (wv === 0) continue;
        const { dst, src } = TAPS[t];
        for (let j = 0; j < dst.length; j++) out[ob + dst[j]] += wv * inp[ib + src[j]];
      }
    }
    if (relu) for (let s = 0; s < 64; s++) if (out[ob + s] < 0) out[ob + s] = 0;
  }
  return out;
}

const sigmoid = x => 1 / (1 + Math.exp(-x));

/**
 * Ein Durchlauf durch das Netz.
 * planes: Float32Array(112*64) aus encode.js
 * Ergebnis: { policy: Float32Array(PC*64) (rohe Logits), wdl: [Sieg, Remis, Niederlage] aus Sicht des Ziehenden }
 */
export function forward(net, planes) {
  const F = net.F;
  const skip = new Uint8Array(112);
  for (let i = 0; i < 112; i++) {
    let any = false;
    for (let s = 0; s < 64; s++) if (planes[i * 64 + s] !== 0) { any = true; break; }
    skip[i] = any ? 0 : 1;
  }
  let x = convolve(net.input, planes, new Float32Array(F * 64), true, skip);
  const t1 = new Float32Array(F * 64), t2 = new Float32Array(F * 64);
  const pool = new Float32Array(F), hid = new Float32Array(net.SE), gate = new Float32Array(2 * F);
  for (const { c1, c2, se } of net.blocks) {
    convolve(c1, x, t1, true);
    convolve(c2, t1, t2, false);
    // Squeeze-and-Excitation
    for (let c = 0; c < F; c++) { let s = 0; for (let q = 0; q < 64; q++) s += t2[c * 64 + q]; pool[c] = s / 64; }
    for (let h = 0; h < net.SE; h++) { let s = se.b1[h]; for (let c = 0; c < F; c++) s += se.w1[h * F + c] * pool[c]; hid[h] = s > 0 ? s : 0; }
    for (let g = 0; g < 2 * F; g++) { let s = se.b2[g]; for (let h = 0; h < net.SE; h++) s += se.w2[g * net.SE + h] * hid[h]; gate[g] = s; }
    const nx = new Float32Array(F * 64);
    for (let c = 0; c < F; c++) {
      const gm = sigmoid(gate[c]), bt = gate[F + c];
      for (let q = 0; q < 64; q++) { const v = gm * t2[c * 64 + q] + bt + x[c * 64 + q]; nx[c * 64 + q] = v > 0 ? v : 0; }
    }
    x = nx;
  }
  // Zug-Kopf
  const p1 = convolve(net.p1, x, new Float32Array(F * 64), true);
  const policy = convolve(net.p, p1, new Float32Array(net.PC * 64), false);
  // Bewertungs-Kopf (Sieg/Remis/Niederlage)
  const v = convolve(net.v, x, new Float32Array(net.VC * 64), true);
  const h = new Float32Array(net.VF);
  const n = net.VC * 64;
  for (let o = 0; o < net.VF; o++) { let s = net.v1.b[o]; const wb = o * n; for (let i = 0; i < n; i++) s += net.v1.w[wb + i] * v[i]; h[o] = s > 0 ? s : 0; }
  const z = [0, 1, 2].map(o => { let s = net.v2.b[o]; for (let i = 0; i < net.VF; i++) s += net.v2.w[o * net.VF + i] * h[i]; return s; });
  const m = Math.max(...z), e = z.map(q => Math.exp(q - m)), sum = e[0] + e[1] + e[2];
  return { policy, wdl: e.map(q => q / sum) };
}
