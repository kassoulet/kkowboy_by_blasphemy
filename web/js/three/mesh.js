// three/mesh.js - a 3DS mesh as the demo holds it: the loader swaps every file vector to (x, z, y) (vertex handler 0x42cb0,
// pivot handler 0x43270, and the local-axes handler 0x42dc0 through its index table [0, 2, 1, 3] at 0x10709c, which swaps both
// rows and columns), then the bake 0x3dcb0 moves the vertices from world space back into the object's own space:
//   R = rotation part of the axes matrix (0x43ef0), B = R transposed (0x44260), C = R * B (0x43b50),
//   S = scale(1/C[0], 1/C[5], 1/C[10]) (0x44070), T1 = translate(-pivot), T2 = translate(-origin) (0x43df0),
//   bake = ((T2 * B) * S) * T1, every vertex = vertex * bake (0x3ae50).
// All of it runs at load time, under the x87 model X: fpu53.js (doubles standing in for the CW 0x37f the loads ran at; not at the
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

// face plane 0x3af80 (run by the bake for every face): a = v2 - v0, b = v1 - v0, n = b x a, normalised when its length is
// not 0 (n * (1 / |n|)), d = n . v0; stored as 4 float32 (nx, ny, nz, d) in the face record (+0x40).
export function facePlane(X, positions, faces, k, out) {
  const F32 = Math.fround, i0 = 3 * faces[4 * k], i1 = 3 * faces[4 * k + 1], i2 = 3 * faces[4 * k + 2], P = positions;
  const a = [0, 1, 2].map(c => F32(X.sub(P[i2 + c], P[i0 + c]))), b = [0, 1, 2].map(c => F32(X.sub(P[i1 + c], P[i0 + c])));
  let nx = F32(X.sub(X.mul(b[1], a[2]), X.mul(a[1], b[2])));
  let ny = F32(X.sub(X.mul(b[2], a[0]), X.mul(a[2], b[0])));
  let nz = F32(X.sub(X.mul(b[0], a[1]), X.mul(a[0], b[1])));
  const len = F32(X.sqrt(X.add(X.add(X.mul(ny, ny), X.mul(nx, nx)), X.mul(nz, nz))));
  if (len > 0) { const r = X.div(1, len); nx = F32(X.mul(nx, r)); ny = F32(X.mul(ny, r)); nz = F32(X.mul(r, nz)); }
  out[0] = nx; out[1] = ny; out[2] = nz;
  out[3] = F32(X.add(X.add(X.mul(ny, P[i0 + 1]), X.mul(nx, P[i0])), X.mul(nz, P[i0 + 2])));
  return out;
}

// welding 0x3dbd0 (eps = 0 in the bake): every vertex i joins the ring of the first earlier vertex j whose squared distance
// (accumulated x, y, z, each partial sum stored as float32 and compared with eps*eps) stays <= eps*eps. ring[i] = next vertex of
// the same position (a cycle; a lone vertex points to itself). Insertion: i -> j, and the ring's member that pointed to j -> i.
export function weld(X, positions, eps = 0) {
  const F32 = Math.fround, P = positions, n = P.length / 3, ring = new Int32Array(n), e2 = F32(X.mul(eps, eps));
  for (let i = 0; i < n; i++) ring[i] = i;
  for (let i = 0; i < n; i++) for (let j = 0; j < i; j++) {
    let d = X.mul(X.sub(P[3 * i], P[3 * j]), X.sub(P[3 * i], P[3 * j])), s = F32(d);
    if (!(d <= e2)) continue;
    d = X.add(X.mul(X.sub(P[3 * i + 1], P[3 * j + 1]), X.sub(P[3 * i + 1], P[3 * j + 1])), s); s = F32(d);
    if (d > e2) continue;
    d = X.add(X.mul(X.sub(P[3 * i + 2], P[3 * j + 2]), X.sub(P[3 * i + 2], P[3 * j + 2])), s);
    if (d > e2) continue;
    ring[i] = j; let k = j; while (ring[k] !== j) k = ring[k]; ring[k] = i;
    break;
  }
  return ring;
}
// adjacency 0x3d8d0: each vertex's face list (every face touching any vertex of its ring, in face order), then for each face
// edge (corner c -> corner c+1) the neighbour face: the last face, other than this one, found in both corners' lists (-1: none).
export function adjacency(faces, ring) {
  const nf = faces.length / 4, nv = ring.length, vertexFaces = Array.from({ length: nv }, () => []);
  for (let f = 0; f < nf; f++) for (let c = 0; c < 3; c++) { const v0 = faces[4 * f + c]; let v = v0; do { vertexFaces[v].push(f); v = ring[v]; } while (v !== v0); }
  const neighbours = new Int32Array(3 * nf).fill(-1);
  for (let f = 0; f < nf; f++) for (let c = 0; c < 3; c++) {
    const a = vertexFaces[faces[4 * f + c]], b = vertexFaces[faces[4 * f + (c + 1) % 3]];
    for (const g of a) for (const h of b) if (g === h && g !== f) neighbours[3 * f + c] = g;
  }
  return { vertexFaces, neighbours };
}

// normals 0x3d000 (the bake calls it with flags 3). It starts with finit: control word 0x37f, 64-bit precision, round to nearest,
// so it is computed here with the 64-bit model (fpu64.js, rc 0) and float32 stores.
//   face normal (face record +0x10) = (v2 - v0) x (v1 - v0) per component as the demo writes it (not normalised yet);
//   flags & 2: vertex normal (record +0x20) = sum of the normals of the faces touching any vertex of its ring, then normalised
//              (when its length is > 0: n * (1 / |n|), |n| stored as float32 first);
//   flags & 1: face normals normalised the same way.
import * as E from '../fpu64.js';
import { EPS, near32, sum32 } from '../round.js';
export function normals(positions, faces, ring, flags = 3) {
  const F32 = Math.fround, P = positions, nf = faces.length / 4, nv = ring.length;
  const r = x => E.ext(x), f32 = v => E.toF32(v, 0);
  const add = (a, b) => { const q = sum32(a, b, 0); return q === q ? q : f32(E.add(r(a), r(b), 0)); };
  const cross = (p, q, s, t) => { const a = p * q, b = s * t, v = near32(a - b, (Math.abs(a) + Math.abs(b)) * EPS); return v === v ? v : crossExact(p, q, s, t); };
  const crossExact = (p, q, s, t) => f32(E.sub(E.mul(r(p), r(q), 0), E.mul(r(s), r(t), 0), 0));
  const faceNormals = new Float32Array(3 * nf), vertexNormals = new Float32Array(3 * nv);
  for (let f = 0; f < nf; f++) {
    const i0 = 3 * faces[4 * f], i1 = 3 * faces[4 * f + 1], i2 = 3 * faces[4 * f + 2];
    const x = P[i0], y = P[i0 + 1], z = P[i0 + 2], a0 = add(P[i1], -x), a1 = add(P[i1 + 1], -y), a2 = add(P[i1 + 2], -z), b0 = add(P[i2], -x), b1 = add(P[i2 + 1], -y), b2 = add(P[i2 + 2], -z);
    faceNormals[3 * f] = cross(b1, a2, a1, b2);
    faceNormals[3 * f + 1] = cross(b2, a0, a2, b0);
    faceNormals[3 * f + 2] = cross(b0, a1, a0, b1);
  }
  const normalise = (N, i) => {
    const x = N[i], y = N[i + 1], z = N[i + 2], root = Math.sqrt(y * y + x * x + z * z), size = near32(root, root * EPS);
    if (size > 0) {
      const k = 1 / size, nx = near32(x * k, Math.abs(x * k) * EPS), ny = near32(y * k, Math.abs(y * k) * EPS), nz = near32(z * k, Math.abs(z * k) * EPS);
      if (nx === nx && ny === ny && nz === nz) { N[i] = nx; N[i + 1] = ny; N[i + 2] = nz; return; }
    }
    const sq = E.add(E.add(E.mul(r(N[i + 1]), r(N[i + 1]), 0), E.mul(r(N[i]), r(N[i]), 0), 0), E.mul(r(N[i + 2]), r(N[i + 2]), 0), 0);
    const len = f32(E.sqrt(sq, 0));
    if (!(len > 0)) return;
    const inv = E.div(r(1), r(len), 0);
    for (let c = 0; c < 3; c++) N[i + c] = f32(E.mul(r(N[i + c]), inv, 0));
  };
  if (flags & 2) {
    for (let f = 0; f < nf; f++) for (let c = 0; c < 3; c++) {
      const v0 = faces[4 * f + c]; let v = v0;
      do { for (let k = 0; k < 3; k++) vertexNormals[3 * v + k] = add(vertexNormals[3 * v + k], faceNormals[3 * f + k]); v = ring[v]; } while (v !== v0);
    }
    for (let v = 0; v < nv; v++) normalise(vertexNormals, 3 * v);
  }
  if (flags & 1) for (let f = 0; f < nf; f++) normalise(faceNormals, 3 * f);
  return { faceNormals, vertexNormals };
}
