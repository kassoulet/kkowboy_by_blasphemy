// fpu24.js - arithmetic as the demo's x87 does it with precision control 24 bits (control word 0, scenes 0..2):
// every add/sub/mul/div/sqrt result is rounded once to a float32 mantissa (round to nearest even).
// Math.fround(a op b) rounds twice (53 then 24 bits); that is only wrong when an operand is a double (an fld qword constant)
// and the double result lands exactly on a float32 tie: the error term of the exact operation then picks the side.
// fsin/fcos: the golden was captured under Unicorn, whose x87 helpers call the host glibc on doubles (result not rounded
// by the precision control), hence the double-double libm (correctly rounded, like glibc).
import { sin as ddSin, cos as ddCos, log as ddLog, pow2 as ddPow2 } from './libm.js';
const F = Math.fround;
const d64 = new Float64Array(1), u32 = new Uint32Array(d64.buffer);
const isTie = p => { d64[0] = p; return (u32[0] & 0x1fffffff) === 0x10000000; };   // the 29 bits dropped by fround are exactly 1000...0
const nudge = (p, up) => { d64[0] = p; u32[0] += up ? 1 : -1; return F(d64[0]); };   // move p one double ulp off the tie, toward the exact result
const split = a => { const c = 134217729 * a, hi = c - (c - a); return [hi, a - hi]; };
export function mul(a, b) {
  const p = a * b, r = F(p);
  if ((F(a) === a && F(b) === b) || !isTie(p)) return r;
  const [ah, al] = split(a), [bh, bl] = split(b), err = ((ah * bh - p) + ah * bl + al * bh) + al * bl;
  return err === 0 ? r : nudge(p, (err > 0) === (p > 0));
}
export function add(a, b) {
  const p = a + b, r = F(p);
  if ((F(a) === a && F(b) === b) || !isTie(p)) return r;
  const bb = p - a, err = (a - (p - bb)) + (b - bb);
  return err === 0 ? r : nudge(p, (err > 0) === (p > 0));
}
export const sub = (a, b) => add(a, -b);
export function div(a, b) {
  const p = a / b, r = F(p);
  if ((F(a) === a && F(b) === b) || !isTie(p)) return r;
  const [ph, pl] = split(p), [bh, bl] = split(b), m = ((ph * bh - p * b) + ph * bl + pl * bh) + pl * bl;
  const err = (a - p * b) - m;
  return err === 0 ? r : nudge(p, (err > 0) === (b > 0) === (p > 0));
}
export const sqrt = a => F(Math.sqrt(a));   // 53 >= 2*24+2: double rounding of a square root is innocuous
export const sin = x => ddSin(x), cos = x => ddCos(x);
// Watcom's float->int conversion (0x50ae2: frndint with RC = chop, then fistp)
export const trunc = v => Math.trunc(v) | 0;
// transcendental steps the way the recompile oracle (and Unicorn) compute them: fyl2x = y * log2(x) and f2xm1 = 2^x - 1 on doubles,
// not rounded by the precision control; fscale exact
export const fyl2x = (x, y) => ddLog(x) / Math.log(2) * y;
export const f2xm1 = x => ddPow2(x) - 1;
// frndint with the default rounding (nearest, ties to even)
export const rint = v => { const r = Math.round(v); return (Math.abs(v - Math.trunc(v)) === 0.5 && (r & 1)) ? r - 1 : r; };
// Watcom floor (0x59ca6: modf, minus 1 for a negative fraction)
export const floor = v => Math.floor(v);
// e^x tail of Watcom's pow (0x61272): y = x * log2(e) rounded, n = rint(y), (1 + (2^(y-n) - 1)) * 2^n
function exp2Part(l) {
  const y = mul(l, Math.LOG2E), n = rint(y);
  return add(1, f2xm1(sub(y, n))) * Math.pow(2, Math.trunc(n));
}
// Watcom pow(x, y) (0x50c00): an integer exponent 1 <= |y| < 2^16 goes through square-and-multiply, anything else through
// 2^(y * ln2 * log2|x| * log2(e)); only used here with x = 0.5 (a power of two: every square/multiply is exact)
export function pow(x, y) {
  if (x === 0) return 0;
  if (Number.isInteger(y) && Math.abs(y) >= 1 && Math.abs(y) < 65536) {
    let r = 1, b = x, k = Math.abs(y);
    while (k) { if (k & 1) r = mul(r, b); b = mul(b, b); k = Math.floor(k / 2); }
    return y < 0 ? div(1, r) : r;
  }
  const r = exp2Part(fyl2x(Math.abs(x), mul(Math.LN2, y)));
  return x < 0 && Math.abs(y % 2) === 1 ? -r : r;
}
