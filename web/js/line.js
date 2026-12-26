// line.js - the demo's antialiased line (0x49950: clip + set-up, inner loop called through 0x107244) in its subtractive
// (0x498c0) and additive (0x49830) versions, table 0x49720. Arithmetic: 64-bit x87 model (fpu64.js) at the rounding mode rc in force when it is called.
import * as E from './fpu64.js';
import { EPS, store32, sum32 } from './round.js';
const r = x => E.ext(x), TWO32 = 2 ** 32;
// intensity table 0x49720: entry i = trunc(min(255, i * f32(level))) in R, G and B, masked by 0xfefeff
export function lineTable(level, rc) {
  const f = Math.fround(level), T = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { const v = Math.min(255, E.roundInt(E.mul(r(f), r(i), rc), 3)); T[i] = ((v << 16 | v << 8 | v) & 0xfefeff) >>> 0; }
  return T;
}
const subtract = (d, t) => { const v = (d & 0xfefeff) - t | 0, c = v & 0x1010100; return (v & ~(c - (c >>> 7))) >>> 0; };   // saturating at 0
const addition = (d, t) => { const v = (d & 0xfefeff) + t | 0, c = v & 0x1010100; return (v | (c - (c >>> 7))) >>> 0; };   // saturating at 255
// line (x1, y1) - (x2, y2) (float32) on a W x H surface (pitch in pixels), clipped to 1..W-2, 1..H-2. Every step of the major axis
// changes two pixels: the one at trunc(minor) by T[255 - f] and the next one by T[f], f = the 8 top bits of the 0.32 fraction.
export const drawLineSubtractive = (...a) => drawLine(subtract, ...a), drawLineAdditive = (...a) => drawLine(addition, ...a);
function drawLine(blend, surface, W, H, pitch, x1, y1, x2, y2, T, rc) {
  const f32 = x => E.toF32(x, rc), f64 = x => E.toF64(x, rc), S = (a, b) => E.sub(r(a), r(b), rc);
  const clamp = (v, hi) => { const w = v > 1 ? v : 1; return w >= hi ? hi : w; };
  const side = (v, hi) => (v < 1 ? 1 : 0) | (hi < v ? 2 : 0), XH = W - 2, YH = H - 2;
  let a = side(x1, XH), b = side(x2, XH); if (a & b) return;
  if (a | b) {   // y = x * m + c, m and c stored as doubles; both ends are recomputed
    const m = f64(E.div(S(y2, y1), S(x2, x1), rc)), c = f64(E.sub(r(y1), E.mul(r(x1), r(m), rc), rc)), at = x => f32(E.add(E.mul(r(x), r(m), rc), r(c), rc));
    x1 = clamp(x1, XH); y1 = at(x1); x2 = clamp(x2, XH); y2 = at(x2);
  }
  a = side(y1, YH); b = side(y2, YH); if (a & b) return;
  if (a | b) {
    const m = f64(E.div(S(x2, x1), S(y2, y1), rc)), c = f64(E.sub(r(x1), E.mul(r(y1), r(m), rc), rc)), at = y => f32(E.add(E.mul(r(m), r(y), rc), r(c), rc));
    y1 = clamp(y1, YH); x1 = clamp(at(y1), XH); y2 = clamp(y2, YH); x2 = clamp(at(y2), XH);
  }
  // walk along the longer axis; negative directions are mirrored (coordinates negated, steps negative)
  const less = (a, b) => { const q = sum32(a, -b, rc); return q === q ? q : f32(S(a, b)); };
  let dx = less(x2, x1), dy = less(y2, y1), step = 1, side1 = pitch, limit = H;
  if (0 >= dx) { step = -1; x1 = -x1; x2 = -x2; } dx = Math.abs(dx);
  if (0 >= dy) { side1 = -pitch; y1 = -y1; y2 = -y2; } dy = Math.abs(dy);
  if (dy > dx) { [dx, dy] = [dy, dx]; [step, side1] = [side1, step]; [x1, y1] = [y1, x1]; x2 = y2; limit = W; }
  if (dx === 0) return;
  const ratio = dy / dx, near = store32(ratio, ratio * EPS, rc), whole32 = Math.floor(ratio * TWO32); let slope = near, inc = whole32;
  if (near !== near || Math.floor(ratio * TWO32 * (1 + EPS)) !== whole32 || Math.floor(ratio * TWO32 * (1 - EPS)) !== whole32 || whole32 >= 4294967295) {   // too close to a step for doubles
    const q = E.div(r(dy), r(dx), rc), s64 = f64(E.mul(q, r(TWO32), rc)); slope = f32(q);
    inc = Math.trunc(s64 >= 4294967295 ? 4294967295 : s64) >>> 0;
  }
  let x = Math.trunc(x1), n = Math.trunc(x2) - x, y = 0, yi = 0;
  for (; ; x++, n--) {   // skip the steps outside the surface
    if (n < 0) return;
    const part = (x - x1) * slope, sum = part + y1, e = (Math.abs(part) + Math.abs(y1)) * EPS; y = store32(sum, e, rc); yi = Math.trunc(sum);
    if (y !== y || Math.trunc(sum - e) !== yi || Math.trunc(sum + e) !== yi) { const v = E.add(E.mul(S(x, x1), r(slope), rc), r(y1), rc); y = f32(v); yi = E.roundInt(v, 3); }
    if (yi < 0) yi--;
    const m = Math.abs(yi); if (m >= 1 && m <= limit - 2) break;
  }
  let acc = Math.trunc((y - yi) * TWO32) % TWO32, p = yi * side1 + x * step;   // exact: y is a float32 and yi an integer
  if (acc < 0) acc += TWO32;
  for (; n >= 0; n--) {
    const f = Math.floor(acc / 0x1000000);
    surface[p + side1] = blend(surface[p + side1], T[f]); surface[p] = blend(surface[p], T[255 - f]);
    p += step; acc += inc; if (acc >= TWO32) { acc -= TWO32; p += side1; }
  }
}
