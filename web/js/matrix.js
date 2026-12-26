// matrix.js - the demo's 4x4 float matrices (row-major, row vectors: p' = p * M, translation in row 3) and point transform,
// in the original's operation order so that the x87 rounding (the precision model X, e.g. fpu24.js) matches.
// identity 0x43ae0, product 0x43b50, rotations about x 0x43c10 / y 0x43cb0 / z 0x43d50, translation 0x43e70, transform 0x3ae50.
import { near32 } from './round.js';
const F = Math.fround;
// sin and cos as float32: Math.sin is good to one step of a double, which nearly always settles the float32; else the exact model
const sine = (X, a) => { const v = near32(Math.sin(a), 2 ** -51); return v === v ? v : F(X.sin(a)); }, cosine = (X, a) => { const v = near32(Math.cos(a), 2 ** -51); return v === v ? v : F(X.cos(a)); };
export const identity = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
// A * B: each element ((a1*b1 + a0*b0) + a2*b2) + a3*b3
export function multiply(X, A, B) {
  const R = new Float32Array(16);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    const a = row * 4;
    let v = X.add(X.mul(A[a + 1], B[4 + col]), X.mul(A[a], B[col]));
    v = X.add(v, X.mul(A[a + 2], B[8 + col])); v = X.add(v, X.mul(A[a + 3], B[12 + col]));
    R[a + col] = v;
  }
  return R;
}
// angle: float32 (the argument is passed as a float); sin/cos of the x87 (host libm), stored as float32
export function rotateX(X, angle) { const s = sine(X, F(angle)), c = cosine(X, F(angle)), m = identity(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; }
export function rotateY(X, angle) { const s = sine(X, F(angle)), c = cosine(X, F(angle)), m = identity(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; }
export function rotateZ(X, angle) { const s = sine(X, F(angle)), c = cosine(X, F(angle)), m = identity(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; }
export function translate(x, y, z) { const m = identity(); m[12] = F(x); m[13] = F(y); m[14] = F(z); return m; }
// p * M for p = [x, y, z] (w = 1): x' = ((y*m4 + x*m0) + z*m8) + m12, ...
export function transform(X, M, x, y, z, out) {
  out[0] = X.add(X.add(X.add(X.mul(y, M[4]), X.mul(x, M[0])), X.mul(z, M[8])), M[12]);
  out[1] = X.add(X.add(X.add(X.mul(y, M[5]), X.mul(x, M[1])), X.mul(z, M[9])), M[13]);
  out[2] = X.add(X.add(X.add(X.mul(y, M[6]), X.mul(x, M[2])), X.mul(z, M[10])), M[14]);
  return out;
}
