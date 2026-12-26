// round.js - the same results as fpu64.js, mostly without its pairs of doubles. Nearly every x87 chain of the demo ends in a float32 store. Computed in plain
// doubles, such a chain is off by a few units of the 53rd bit; the float32 it is rounded to is certain unless a rounding boundary of the 24-bit grid lies within that
// error, which is rare. So: compute in doubles, bound the error, and return NaN when the bound does not decide. The caller then does the chain again with
// fpu64.js. NaN passes through further arithmetic and comparisons, so one test at the end of a longer calculation is enough.
// EPS: error bound per unit of the summed magnitudes of a chain: eight roundings, the chains here have fewer. TIGHT: four.
const F = Math.fround, STEP = 2 ** -24 * (1 + 2 ** -20), SMALL = 2 ** -100, SURE = 2 ** -25;   // e below half a float32 step
export const EPS = 2 ** -50, TIGHT = 2 ** -51;
// v, known to +-e, stored as float32 at round up
export function up32(v, e) {
  const R = F(v), a = R < 0 ? -R : R;
  if (!(e < a * SURE) || a < SMALL) return NaN;
  if (R >= v + e) return R;
  return R < v - e ? F(R + a * STEP) : NaN;   // the next float32 above R
}
// the same at round to nearest
export function near32(v, e) { const a = F(v - e); return a === F(v + e) && a !== 0 ? a : NaN; }
export const store32 = (v, e, rc) => rc === 2 ? up32(v, e) : rc === 0 ? near32(v, e) : NaN;
// a + b for doubles, stored as float32: exact, the rounding error of the double sum is known
export function sumUp32(a, b) {
  const s = a + b, R = F(s); if (R > s) return R;
  const t = s - a, err = (a - (s - t)) + (b - t);
  if (R === s && !(err > 0)) return R;
  const m = R < 0 ? -R : R; return m < SMALL ? NaN : F(R + m * STEP);
}
// a + b + c the same way: rounding up in two steps, first to 64 bits and then to 24, gives the same as once
export function sum3Up32(a, b, c) {
  const p = a + b, t = p - a, s = p + c, q = s - p; return sumUp32(s, (a - (p - t)) + (b - t) + ((p - (s - q)) + (c - q)));
}
export function sum32(a, b, rc) {
  if (rc === 2) return sumUp32(a, b);
  const s = a + b, t = s - a; return rc === 0 && (a - (s - t)) + (b - t) === 0 ? F(s) : NaN;
}
// v, known to +-e, rounded to an integer: up (rc 2) or to nearest (rc 0)
export function whole(v, e, rc) {
  if (rc === 2) { const a = Math.ceil(v - e); return a === Math.ceil(v + e) ? a : NaN; }
  if (rc === 0) { const a = Math.floor(v - e + 0.5); return a === Math.floor(v + e + 0.5) && v - e + 0.5 !== a ? a : NaN; }
  return NaN;
}
