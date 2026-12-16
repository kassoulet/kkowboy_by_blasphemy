// fpu24.js - arithmetic as the demo's x87 does it with precision control 24 bits (control word 0, scenes 0..2):
// every add/sub/mul/div/sqrt result is rounded once to a float32 mantissa (round to nearest even).
// Math.fround(a op b) rounds twice (53 then 24 bits); that is only wrong when an operand is a double (an fld qword constant)
// and the double result lands exactly on a float32 tie: the error term of the exact operation then picks the side.
// fsin/fcos: the golden was captured under Unicorn, whose x87 helpers call the host glibc on doubles (result not rounded
// by the precision control), hence the double-double libm (correctly rounded, like glibc).
import { sin as ddSin, cos as ddCos } from './libm.js';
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
