// matrix.js - the demo's 4x4 float matrices (row-major, row vectors: p' = p * M, translation in row 3) and point transform, in the original's operation order,
// on an arithmetic X (fpu53.js: plain doubles), for the work done while loading (three/mesh.js). The scenes use three/matrix64.js.
// identity 0x43ae0, product 0x43b50, transform 0x3ae50.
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
// p * M for p = [x, y, z] (w = 1): x' = ((y*m4 + x*m0) + z*m8) + m12, ...
export function transform(X, M, x, y, z, out) {
  out[0] = X.add(X.add(X.add(X.mul(y, M[4]), X.mul(x, M[0])), X.mul(z, M[8])), M[12]);
  out[1] = X.add(X.add(X.add(X.mul(y, M[5]), X.mul(x, M[1])), X.mul(z, M[9])), M[13]);
  out[2] = X.add(X.add(X.add(X.mul(y, M[6]), X.mul(x, M[2])), X.mul(z, M[10])), M[14]);
  return out;
}
