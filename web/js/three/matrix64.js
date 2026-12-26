// three/matrix64.js - the demo's 4x4 float32 matrices (row vectors, translation in row 3; same layout and operation order as
// matrix.js) computed with the 64-bit x87 model (fpu64.js) and a rounding mode rc, for the code that runs after the switch to
// 64-bit precision (slot 3 on). Each result element is an x87 chain stored once as float32 by rc.
import * as E from '../fpu64.js';
import { EPS, store32 } from '../round.js';
const r = x => E.ext(x), { abs } = Math;
export const identity = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
// A * B (0x43b50): ((a1*b4c + a0*b0c) + a2*b8c) + a3*b12c
export function multiply(A, B, rc) {
  const R = new Float32Array(16);
  for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
    const a = row * 4, p1 = A[a + 1] * B[4 + col], p0 = A[a] * B[col], p2 = A[a + 2] * B[8 + col], p3 = A[a + 3] * B[12 + col];   // exact in a double
    const quick = store32(p1 + p0 + p2 + p3, (abs(p1) + abs(p0) + abs(p2) + abs(p3)) * EPS, rc); if (quick === quick) { R[a + col] = quick; continue; }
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
export function rotationZ(angle, rc) { const [s, c] = sincos(angle, rc), m = identity(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; }   // 0x43d50
export function translate(x, y, z) { const m = identity(); m[12] = x; m[13] = y; m[14] = z; return m; }
export function scale(s) { const m = identity(); m[0] = m[5] = m[10] = s; return m; }   // 0x43f80
// p * M for p = (x, y, z, 1) (0x3ae50)
export function transform(M, x, y, z, rc, out) {
  for (let c = 0; c < 3; c++) {
    const p1 = y * M[4 + c], p0 = x * M[c], p2 = z * M[8 + c], p3 = M[12 + c];
    const quick = store32(p1 + p0 + p2 + p3, (abs(p1) + abs(p0) + abs(p2) + abs(p3)) * EPS, rc);
    out[c] = quick === quick ? quick : E.toF32(E.add(E.add(E.add(E.mul(r(y), r(M[4 + c]), rc), E.mul(r(x), r(M[c]), rc), rc), E.mul(r(z), r(M[8 + c]), rc), rc), r(M[12 + c]), rc), rc);
  }
  return out;
}
// 0x44180: the matrix with its first three columns scaled to unit length: M * scale(1/|col0|, 1/|col1|, 1/|col2|), each length
// sqrt((a^2 + b^2) + c^2) in the routine's order (0x440f0: rows 1, 0, 2; 0x44120 / 0x44150: rows 0, 1, 2), 1/len stored as float32.
// (The demo uses it as the "inverse" of a rotation matrix. Order M*S vs S*M: column scaling read from the code's lengths; the
// oracle check, on a pure rotation, cannot tell the two apart.)
export function normaliseColumns(M, rc) {
  const sq = (i, j, k) => E.add(E.add(E.mul(r(M[i]), r(M[i]), rc), E.mul(r(M[j]), r(M[j]), rc), rc), E.mul(r(M[k]), r(M[k]), rc), rc);
  const inv = [sq(4, 0, 8), sq(1, 5, 9), sq(2, 6, 10)].map(s => E.toF32(E.div(r(1), E.sqrt(s, rc), rc), rc));
  const S = identity(); S[0] = inv[0]; S[5] = inv[1]; S[10] = inv[2];
  return multiply(M, S, rc);
}
export const rotationPart = M => { const m = identity(); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) m[i * 4 + j] = M[i * 4 + j]; return m; };
