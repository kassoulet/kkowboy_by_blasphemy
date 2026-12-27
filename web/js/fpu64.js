// fpu64.js - the x87 as the demo runs it: precision control 64 bits (extended mantissa), rounding to nearest at first (control word 0x37f, slots 0-2) and
// up from the first 3D face on (0xb3f, slot 3 onward), toward zero around the conversions to integer (0x1f..). Every add/sub/mul/div/sqrt result is
// rounded once, by the rounding control, to a 64-bit mantissa and kept in the register; stores to float32/float64 and integer
// conversions round that exact register value by the rounding control.
// A register value is modelled as a pair {h, l}: h the nearest double, l the (small) rest, h + l exact on the 64-bit grid
// (double-double; the same technique as the runtime of the offline oracle in re/, which matches the Unicorn golden).
// fsin/fcos/fpatan work on h only (Unicorn calls the host libm on doubles), as libm.js does.
// Rounding modes: 0 nearest even, 1 down, 2 up, 3 toward zero.
import { sin as ddSin, cos as ddCos, atan2 as ddAtan2, log as ddLog, pow2 as ddPow2 } from './libm.js';
const F = Math.fround;
const d64 = new Float64Array(1), u32 = new Uint32Array(d64.buffer);
const f32 = new Float32Array(1), i32 = new Uint32Array(f32.buffer);
const SPLIT = 134217729;
// by the exponent bits of a double: the 64-bit ulp, 1/2048 of the double's own, and its inverse (Infinity where it does not exist)
const GRID = Float64Array.from({ length: 2048 }, (_, e) => 2 ** (e - 1086)), PER = GRID.map(x => 1 / x);

export const ext = (h, l = 0) => ({ h, l });

// round the exact value h + l to the 64-bit mantissa grid by mode rc (h: a double, l: an error term)
export function round64(h, l, rc) {
  if (l === 0 || h !== h || !isFinite(h)) return { h, l: 0 };
  const s = h + l; l -= s - h; h = s;
  if (l === 0 || h === 0 || !isFinite(h)) return { h, l: 0 };
  d64[0] = h; const e = (u32[1] >>> 20) & 0x7ff, grid = GRID[e], q = e > 64 ? l * PER[e] : l / grid;
  const n = rc === 2 ? Math.ceil(q) : rc === 1 ? Math.floor(q) : rc === 3 ? (h > 0 ? Math.floor(q) : Math.ceil(q))
    : (Math.abs(q - Math.trunc(q)) === 0.5 ? 2 * Math.round(q / 2) : Math.round(q));
  const lo = n * grid; if (lo === 0) return { h, l: 0 };
  const hh = h + lo; return { h: hh, l: (h - hh) + lo };
}
export function add(a, b, rc) {
  const s = a.h + b.h, bb = s - a.h, l = (((a.h - (s - bb)) + (b.h - bb)) + a.l) + b.l;
  return l === 0 ? { h: s, l: 0 } : round64(s, l, rc);
}
export const neg = a => ({ h: -a.h, l: -a.l });
export const sub = (a, b, rc) => add(a, neg(b), rc);
export function mul(a, b, rc) {
  const p = a.h * b.h; let c = SPLIT * a.h; const a1 = c - (c - a.h), a2 = a.h - a1; c = SPLIT * b.h; const b1 = c - (c - b.h), b2 = b.h - b1;
  const l = ((((a1 * b1 - p) + a1 * b2 + a2 * b1) + a2 * b2) + a.h * b.l) + a.l * b.h;
  return l === 0 ? { h: p, l: 0 } : round64(p, l, rc);
}
export function div(a, b, rc) {
  const q = a.h / b.h, p = q * b.h; let c = SPLIT * q; const q1 = c - (c - q), q2 = q - q1; c = SPLIT * b.h; const b1 = c - (c - b.h), b2 = b.h - b1;
  const ep = ((q1 * b1 - p) + q1 * b2 + q2 * b1) + q2 * b2;
  return round64(q, ((((a.h - p) - ep) + a.l) - q * b.l) / b.h, rc);
}
export function sqrt(a, rc) {
  const s = Math.sqrt(a.h); if (!(a.h > 0) || !isFinite(a.h) || s === 0) return { h: s, l: 0 };
  const p = s * s; let c = SPLIT * s; const s1 = c - (c - s), s2 = s - s1; const pe = ((s1 * s1 - p) + 2 * s1 * s2) + s2 * s2;
  return round64(s, ((a.h - p) - pe + a.l) / (2 * s), rc);
}
export const sin = a => ({ h: ddSin(a.h), l: 0 }), cos = a => ({ h: ddCos(a.h), l: 0 });
export const atan2 = (y, x) => ({ h: ddAtan2(y.h, x.h), l: 0 });
export const fyl2x = (x, y) => ({ h: ddLog(x.h) / Math.log(2) * y.h, l: 0 });
export const f2xm1 = x => ({ h: ddPow2(x.h) - 1, l: 0 });

// one float32 step from x toward +inf (up) or -inf
const next32 = (x, up) => { f32[0] = x; if (x === 0) { i32[0] = up ? 1 : 0x80000001; return f32[0]; } i32[0] += ((x > 0) === up) ? 1 : -1; return f32[0]; };
const directed32 = (v, rc) => {   // a double v to float32 by a directed mode
  const r = F(v); if (r !== r || r === v || !isFinite(r)) return r;
  const up = rc === 2 || (rc === 3 && v < 0);
  if (up ? r >= v : r <= v) return r;
  return next32(r, up);
};
// fst/fstp dword: the exact value rounded to float32 by rc
export function toF32(a, rc) {
  const v = a.h, l = a.l, r = F(v);
  if (!l || v !== v || !isFinite(v)) return rc ? directed32(v, rc) : r;
  if (rc === 0) { if (r === v) return r; const o = next32(r, v > r); return (v - r === o - v) ? (l > 0 ? Math.max(r, o) : Math.min(r, o)) : r; }
  if (r !== v) return directed32(v, rc);
  if (rc === 2) return l > 0 ? next32(v, true) : r;
  if (rc === 1) return l < 0 ? next32(v, false) : r;
  return (v > 0 && l < 0) ? next32(v, false) : (v < 0 && l > 0) ? next32(v, true) : r;
}
// fst/fstp qword: h, moved one double step in the rounding direction if the rest says so
export function toF64(a, rc) {
  const p = a.h; if (!rc || !a.l || p !== p || !isFinite(p) || p === 0) return p;
  const s = Math.sign(a.l), pos = p > 0;
  const up = rc === 2 ? s > 0 : rc === 3 ? (!pos && s > 0) : false, dn = rc === 1 ? s < 0 : rc === 3 ? (pos && s < 0) : false;
  if (!up && !dn) return p;
  d64[0] = p; if (up === pos) { u32[0]++; if (u32[0] === 0) u32[1]++; } else if (u32[0]-- === 0) u32[1]--; return d64[0];
}
// integer rounding of the exact value by rc (frndint result, fist/fistp source)
export function roundInt(a, rc) {
  const v = a.h, l = a.l;
  const plain = x => rc === 1 ? Math.floor(x) : rc === 2 ? Math.ceil(x) : rc === 3 ? Math.trunc(x)
    : (Math.abs(x - Math.trunc(x)) === 0.5 && (Math.round(x) & 1)) ? Math.round(x) - 1 : Math.round(x);
  if (!l || !isFinite(v)) return plain(v);
  if (Number.isInteger(v)) {
    if (rc === 1) return l < 0 ? v - 1 : v; if (rc === 2) return l > 0 ? v + 1 : v;
    if (rc === 3) return (v > 0 && l < 0) ? v - 1 : (v < 0 && l > 0) ? v + 1 : v; return v;
  }
  if (rc === 0 && Math.abs(v - Math.trunc(v)) === 0.5) return l > 0 ? Math.floor(v) + 1 : Math.floor(v);
  return plain(v);
}
export const fist = (a, rc) => !(Math.abs(a.h) < 2147483648) ? -2147483648 : roundInt(a, rc) | 0;
