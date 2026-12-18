// three/mesh.js - a 3DS mesh as the demo holds it: the loader swaps every file vector to (x, z, y) (vertex handler 0x42cb0,
// pivot handler 0x43270, and the local-axes handler 0x42dc0 through its index table [0, 2, 1, 3] at 0x10709c, which swaps both
// rows and columns), then the bake 0x3dcb0 moves the vertices from world space back into the object's own space:
//   R = rotation part of the axes matrix (0x43ef0), B = R transposed (0x44260), C = R * B (0x43b50),
//   S = scale(1/C[0], 1/C[5], 1/C[10]) (0x44070), T1 = translate(-pivot), T2 = translate(-origin) (0x43df0),
//   bake = ((T2 * B) * S) * T1, every vertex = vertex * bake (0x3ae50).
// All of it runs at load time, under the x87 model X: fpu53.js (load-time precalc ran in double/extended precision, not at the
// captured run's CW 0; fpu24.js gives 48 of 432 coordinates 1 ulp off).
import { identity, multiply, transform } from '../matrix.js';
const F = Math.fround;

const swap = (v, i) => [v[i], v[i + 2], v[i + 1]];
// the axes chunk (12 floats: X, Y, Z axes, origin) as the demo's 4x4 matrix
export function axesMatrix(axes) {
  const order = [0, 2, 1, 3], m = identity();
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) m[order[r] * 4 + order[c]] = axes[r * 3 + c];
  m[3] = m[7] = m[11] = 0; m[15] = 1;
  return m;
}
const rotationPart = M => { const m = identity(); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 4 + c] = M[r * 4 + c]; return m; };
const transposed3 = M => { const m = identity(); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m[r * 4 + c] = M[c * 4 + r]; return m; };
const scale = (x, y, z) => { const m = identity(); m[0] = F(x); m[5] = F(y); m[10] = F(z); return m; };
const translate = (x, y, z) => { const m = identity(); m[12] = F(x); m[13] = F(y); m[14] = F(z); return m; };

// mesh: from load3ds; pivot: the keyframer node's pivot as in the file (x, y, z), or zeros
export function bakeMesh(X, mesh, pivot = [0, 0, 0]) {
  const axes = axesMatrix(mesh.axes), origin = [axes[12], axes[13], axes[14]], p = swap(pivot, 0);
  const R = rotationPart(axes), B = transposed3(R), C = multiply(X, R, B);
  const S = scale(X.div(1, C[0]), X.div(1, C[5]), X.div(1, C[10]));
  const bake = multiply(X, multiply(X, multiply(X, translate(-origin[0], -origin[1], -origin[2]), B), S), translate(-p[0], -p[1], -p[2]));
  const n = mesh.vertices.length / 3, positions = new Float32Array(3 * n), out = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const [x, y, z] = swap(mesh.vertices, 3 * i);
    transform(X, bake, x, y, z, out);
    positions[3 * i] = out[0]; positions[3 * i + 1] = out[1]; positions[3 * i + 2] = out[2];
  }
  return { name: mesh.name, axes, bake, positions, faces: mesh.faces };
}
