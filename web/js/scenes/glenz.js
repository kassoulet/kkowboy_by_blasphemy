// scenes/glenz.js - script slot 3 (render 0x2f540, frames 1290-1585): objekkt.3ds ("Hedra01") drawn as 8 translucent layers over
// the glenzb.png blueprint. Ported so far: the per-layer breathing of the mesh (0x2f918-0x2f9db).
// x87: from the first face drawn (frame 1290) the demo runs at CW 0xb3f (64-bit precision, round up) except inside 0x3d000, which
// starts with finit (0x37f, round to nearest) until the next face drawer reloads 0xb3f. Arithmetic here uses fpu64.js pairs with
// the rounding mode `rc` of the caller (2 = up).
import * as E from '../fpu64.js';
const r = x => E.ext(x);

// vertex lengths (load 0x2f390, after the bake): |v| as float32, at the load-time control word 0x37f (rc 0)
export function vertexLengths(positions) {
  const n = positions.length / 3, L = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [0, 1, 2].map(c => r(positions[3 * i + c]));
    const sq = E.add(E.add(E.mul(y, y, 0), E.mul(x, x, 0), 0), E.mul(z, z, 0), 0);
    L[i] = E.toF32(E.sqrt(sq, 0), 0);
  }
  return L;
}
// local time of the part: t - t0 stored as a double
export const localTime = (t, t0, rc) => E.toF64(E.sub(r(t), r(t0), rc), rc);
// breathing factor of layer i: float32(sin(tl*0.02 - i*0.4) * 0.3 + 2.2)
export function layerScale(tl, layer, rc) {
  const base = r(E.toF64(E.mul(r(tl), r(0.02), rc), rc));
  const a = E.sub(base, E.mul(r(layer), r(0.4), rc), rc);
  return E.toF32(E.add(E.mul(E.sin(a), r(0.3), rc), r(2.2), rc), rc);
}
// every vertex pushed along its direction: v * ((|v| - 100) * s + 100) / |v|, stored as float32
export function breathe(src, lengths, s, rc, out) {
  for (let i = 0; i < lengths.length; i++) {
    const L = r(lengths[i]);
    const k = E.div(E.add(E.mul(E.add(L, r(-100), rc), r(s), rc), r(100), rc), L, rc);
    for (let c = 0; c < 3; c++) out[3 * i + c] = E.toF32(E.mul(r(src[3 * i + c]), k, rc), rc);
  }
  return out;
}

// camera of the part (0x2f7f7-0x2f891): C = (rotateX(tl*0.003) * rotateY(tl*0.0091)) * translate(30, -10, 75), at the rounding
// mode the frame starts with (rc 2 once the face drawers have run)
import { multiply, rotateX, rotateY, translate, scale } from '../three/matrix64.js';
export function camera(tl, rc) {
  const angle = k => E.toF32(E.mul(r(tl), r(k), rc), rc);
  const ry = rotateY(angle(0.0091), rc), rx = rotateX(angle(0.003), rc);
  return multiply(multiply(rx, ry, rc), translate(30, -10, 75), rc);
}
// layer scales: 1, then *0.8 per layer (fmul by the double 0.8, stored as float32)
export function layerScales(rc) { const s = [1]; for (let i = 1; i < 8; i++) s.push(E.toF32(E.mul(r(s[i - 1]), r(0.8), rc), rc)); return s; }
// view matrix of layer i: scale(s_i) * C, computed after 0x3d000's finit (round to nearest)
export const layerView = (C, s) => multiply(scale(s), C, 0);
// the part's first frame (1290) runs its start (local time, camera) before any face drawer has set CW 0xb3f: the captured run's
// CW 0 is still in force (24-bit precision, round to nearest), modelled by fpu24.js through matrix.js
import * as X24 from '../fpu24.js';
import * as M24 from '../matrix.js';
export const localTime24 = (t, t0) => X24.sub(t, t0);
export function camera24(tl) {
  const angle = k => Math.fround(X24.mul(tl, k));
  const ry = M24.rotateY(X24, angle(0.0091)), rx = M24.rotateX(X24, angle(0.003));
  return M24.multiply(X24, M24.multiply(X24, rx, ry), M24.translate(30, -10, 75));
}
// projection set-up of the scene draw 0x3ea80 (start): screen centre (w/2 - 0.5, h/2 - 0.5) at 0x17e3cac; the scene keeps the view
// matrix (+0x40) and view * scale(sx, sy, 1) (+0x80; sx, sy = the scene's projection scales at +0xc/+0x10); each mesh's matrices
// are local * view (+0xf8) and local * (view * scale) (+0x138). Round to nearest (after 0x3d000's finit).
export function projection(V, sx, sy) { const S = new Float32Array(16); S[0] = sx; S[5] = sy; S[10] = 1; S[15] = 1; return multiply(V, S, 0); }
export const screenCentre = (w, h) => [(w >> 1) - 0.5, (h >> 1) - 0.5];

// flat shading 0x3d620 (inside 0x3ee30, round to nearest after 0x3d000's finit). The light is the z column of the camera with
// normalised columns (0x44180, then transposed by 0x44260 and applied to (0, 0, 1) by 0x3ae50: exact copies), computed at the
// frame start's rounding mode. Each face normal is turned by the shading rotation R (0x3aec0), d = n.L clamped to [-1, 1] as
// float32, and the palette index is fistp(128 - (pi/2 - acos d) * 126 * (2/pi)) & 0xff (Watcom acos 0x59ce2:
// pi/2 (80-bit) - atan2(d, sqrt(1 - d*d))).
import { normaliseColumns, transform } from '../three/matrix64.js';
export function lightVector(C, rc) { const N = normaliseColumns(C, rc); return [N[2], N[6], N[10]]; }
const tbyte = (mant, exp) => { const h = Number(mant) * 2 ** (exp - 63), l = Number(mant - BigInt(Math.round(h * 2 ** (63 - exp)))) * 2 ** (exp - 63); return E.ext(h, l); };
const HALF_PI_80 = tbyte(0xc90fdaa22168c000n, 0), PI_80 = tbyte(0xc90fdaa22168c000n, 1);
export function acos80(d) {
  const x = r(d), s = E.sub(r(1), E.mul(x, x, 0), 0);
  if (s.h === 0) return d > 0 ? r(0) : PI_80;
  return E.sub(HALF_PI_80, E.atan2(x, E.sqrt(s, 0)), 0);
}
export function shadeIndex(normal, R, L) {
  const n = transform(R, normal[0], normal[1], normal[2], 0, [0, 0, 0]);
  const dot = () => E.add(E.add(E.mul(r(n[1]), r(L[1]), 0), E.mul(r(n[0]), r(L[0]), 0), 0), E.mul(r(n[2]), r(L[2]), 0), 0);
  let d = dot();
  if (d.h > -1 || (d.h === -1 && d.l > 0)) { const f = E.toF32(d, 0); d = f < 1 ? E.toF32(dot(), 0) : 1; }
  else d = -1;
  let v = E.sub(r(Math.PI / 2), acos80(d), 0);
  v = E.mul(E.mul(v, r(126), 0), r(0.6366197723675814), 0);
  return E.fist(E.sub(r(128), v, 0), 0) & 0xff;
}
