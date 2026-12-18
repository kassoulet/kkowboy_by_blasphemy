// three/matrix64.js - the demo's 4x4 float32 matrices (row vectors, translation in row 3; same layout and operation order as
// matrix.js) computed with the 64-bit x87 model (fpu64.js) and a rounding mode rc, for the code that runs after the switch to
// 64-bit precision (slot 3 on). Each result element is an x87 chain stored once as float32 by rc.
import * as E from '../fpu64.js';
const r = x => E.ext(x);
export const identity = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
// A * B (0x43b50): ((a1*b4c + a0*b0c) + a2*b8c) + a3*b12c
export function multiply(A, B, rc) {
  const R = new Float32Array(16);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    const a = row * 4;
    let v = E.add(E.mul(r(A[a + 1]), r(B[4 + col]), rc), E.mul(r(A[a]), r(B[col]), rc), rc);
    v = E.add(v, E.mul(r(A[a + 2]), r(B[8 + col]), rc), rc); v = E.add(v, E.mul(r(A[a + 3]), r(B[12 + col]), rc), rc);
    R[a + col] = E.toF32(v, rc);
  }
  return R;
}
// rotations 0x43c10 (x) / 0x43cb0 (y): sin and cos of the float32 angle (host libm on the double), stored as float32 by rc
const sincos = (angle, rc) => [E.toF32(E.sin(r(angle)), rc), E.toF32(E.cos(r(angle)), rc)];
export function rotateX(angle, rc) { const [s, c] = sincos(angle, rc), m = identity(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; }
export function rotateY(angle, rc) { const [s, c] = sincos(angle, rc), m = identity(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; }
export function translate(x, y, z) { const m = identity(); m[12] = x; m[13] = y; m[14] = z; return m; }
export function scale(s) { const m = identity(); m[0] = m[5] = m[10] = s; return m; }   // 0x43f80
// p * M for p = (x, y, z, 1) (0x3ae50)
export function transform(M, x, y, z, rc, out) {
  for (let c = 0; c < 3; c++) out[c] = E.toF32(E.add(E.add(E.add(E.mul(r(y), r(M[4 + c]), rc), E.mul(r(x), r(M[c]), rc), rc), E.mul(r(z), r(M[8 + c]), rc), rc), r(M[12 + c]), rc), rc);
  return out;
}
