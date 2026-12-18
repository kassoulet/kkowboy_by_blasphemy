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

// ---- flash and palettes (round-up era; frame 1290's start, at CW 0, is not modelled here) ----
// Watcom pow 0x50c00 for a non-integer exponent (0x50d09 + exp 0x61272): l = fyl2x(|x|, ln2*y) (raw), y2 = l*log2(e),
// n = frndint(y2) by rc, 2^(y2-n) - 1 (raw f2xm1), + 1, * 2^n; returned through a double store
export function pow64(x, y, rc) {
  const ly = E.mul(r(Math.LN2), y, rc), l = E.fyl2x(r(Math.abs(x)), ly);
  const y2 = E.mul(l, r(Math.LOG2E), rc), n = E.roundInt(y2, rc);
  const v = E.add(r(1), E.f2xm1(E.sub(y2, r(n), rc)), rc);
  return E.toF64({ h: v.h * 2 ** Math.trunc(n), l: v.l * 2 ** Math.trunc(n) }, rc);
}
// part state (setup 0x2f4b0, music cues 0x2faf0)
export class GlenzState {
  setup(t0) { this.t0 = t0; this.flashTime = t0; this.flashAmp = 0; this.flashRate = 0.01; this.base = 0.5; this.fadeTime = t0; this.fadeRate = 0; }
  event(pos, time) {
    const amp = { 0xa18: 0.5, 0xa1c: 0.5, 0xa2a: 0.7, 0xb0a: 0.8, 0xb18: 0.5, 0xb1c: 0.5, 0xb2a: 0.7 }[pos];
    if (amp !== undefined) { this.flashAmp = amp; this.flashRate = 0.038; this.flashTime = time; }
    if (pos === 0xb30) { this.base = 0.5; this.fadeRate = -0.0022; this.fadeTime = time; }
  }
  // brightness w = (base + (t - fadeTime)*fadeRate) + flashAmp * 0.5^((t - flashTime)*flashRate), 0 when not positive
  brightness(t, rc) {
    const tB = E.toF64(E.sub(r(t), r(this.flashTime), rc), rc);
    const p = pow64(0.5, E.mul(r(tB), r(this.flashRate), rc), rc);
    const v1 = E.toF64(E.mul(r(this.flashAmp), r(p), rc), rc);
    const fade = E.toF64(E.mul(E.sub(r(t), r(this.fadeTime), rc), r(this.fadeRate), rc), rc);
    const w = E.toF64(E.add(E.add(r(this.base), r(fade), rc), r(v1), rc), rc);
    return 0 < w ? w : 0;
  }
}
// gradient 0x50380 into an RGB byte palette (3 bytes per entry), entries start..start+count-1, at the 64-bit model
export function gradient64(pal, from, to, start, count, rc) {
  const inv = E.div(r(1), r(count), rc);
  const d = [0, 1, 2].map(c => E.toF32(E.mul(E.sub(r(to[c]), r(from[c]), rc), inv, rc), rc));
  const v = [0, 1, 2].map(c => E.toF32(E.add(r(from[c]), r(0.5), rc), rc));
  for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) {
    pal[3 * (start + i) + c] = Math.trunc(v[c]) & 0xff;
    v[c] = E.toF32(E.add(r(v[c]), r(d[c]), rc), rc);
  }
  return pal;
}
// the 8 layer colours (render 0x2f5b5-0x2f6fc) from the brightness w: b = f32(w*1.4); entries 0-7 of a small palette
export function layerColours(w, rc) {
  const f = x => E.toF32(x, rc), third = r(Math.fround(1 / 3));
  const b = f(E.mul(r(w), r(1.4), rc));
  const P = new Uint8Array(24);
  gradient64(P, [0, 23, 83], [73, 73, 73], 0, 8, rc);
  const b5 = f(E.mul(E.mul(r(b), r(5), rc), third, rc)), b150 = f(E.mul(E.mul(r(b), r(150), rc), third, rc));
  const b220 = E.mul(r(b), r(220), rc), b220f = f(b220), b220t = f(E.mul(b220, third, rc));
  const b90 = f(E.mul(E.mul(r(b), r(90), rc), third, rc));
  gradient64(P, [b220t, b90, b5], [b220t, b150, b5], 0, 2, rc);
  const h = f(E.mul(r(b220f), r(0.5), rc));
  gradient64(P, [b220t, b150, b5], [h, h, h], 2, 6, rc);
  return P;
}
// palette of layer i (0x2f712-0x2f7e1, 0x342f0, 0x368f0): 0-127 black, 128-255 black -> the layer colour; dwords & 0xfefeff
export function layerPalette(P, i, rc) {
  const Q = new Uint8Array(768);
  gradient64(Q, [0, 0, 0], [0, 0, 0], 0, 128, rc);
  gradient64(Q, [0, 0, 0], [P[3 * i], P[3 * i + 1], P[3 * i + 2]], 128, 128, rc);
  const T = new Uint32Array(256);
  for (let k = 0; k < 256; k++) T[k] = ((Q[3 * k] << 16 | Q[3 * k + 1] << 8 | Q[3 * k + 2]) & 0xfefeff) >>> 0;
  return T;
}

// background 0x3aa20: glenzb.png (8-bit palette picture) expanded into the surface: pixel = (R<<16 | G<<8 | B) of its palette
// entry (no 0xfefeff mask here)
export function expandBackground(png, surface, pitch = 512) {
  const lut = new Uint32Array(256), P = png.palette;
  for (let i = 0; i < 256 && 3 * i + 2 < P.length; i++) lut[i] = (P[3 * i] << 16 | P[3 * i + 1] << 8 | P[3 * i + 2]) >>> 0;
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) surface[y * pitch + x] = lut[png.pixels[y * png.width + x]];
  return surface;
}

// mesh transform 0x3bc10 (per layer, round to nearest): every vertex into camera space before the perspective divide,
// v * (local * view * scale(sx, sy, 1)) (mesh +0x138), stored in the vertex record (+0xc)
import { transform as transform64 } from '../three/matrix64.js';
export function cameraSpace(M, positions, out) {
  const q = [0, 0, 0];
  for (let i = 0; i < positions.length / 3; i++) { transform64(M, positions[3 * i], positions[3 * i + 1], positions[3 * i + 2], 0, q); out[3 * i] = q[0]; out[3 * i + 1] = q[1]; out[3 * i + 2] = q[2]; }
  return out;
}

// perspective 0x3ce50 (round to nearest): x' = (256*x) * (1/z) + 255.5, y' = 127.5 - (128*y) * (1/z), 1/z kept in the register.
// (faceDepth: 0x3cf50, (z0 + z1 + z2) * f32(1/3); only for scenes in sort mode 1, not this one: unchecked)
export function project(cs, out, halfW = 256, halfH = 128, cx = 255.5, cy = 127.5) {
  for (let i = 0; i < cs.length / 3; i++) {
    const iz = E.div(r(1), r(cs[3 * i + 2]), 0);
    out[2 * i] = E.toF32(E.add(E.mul(E.mul(r(halfW), r(cs[3 * i]), 0), iz, 0), r(cx), 0), 0);
    out[2 * i + 1] = E.toF32(E.sub(r(cy), E.mul(E.mul(r(halfH), r(cs[3 * i + 1]), 0), iz, 0), 0), 0);
  }
  return out;
}
export const faceDepth = (cs, a, b, c) => E.toF32(E.mul(E.add(E.add(r(cs[3 * a + 2]), r(cs[3 * b + 2]), 0), r(cs[3 * c + 2]), 0), r(Math.fround(1 / 3)), 0), 0);

// back-face test 0x3c2d9 (round to nearest): a = v2 - v0, b = v1 - v0 (camera space, float32), n = b x a (float32 components),
// the face is dropped when n . v0 < 0. Returns the kept face numbers in face order (the clipper path for faces with vertices
// outside the view, 0x3c3db, is not ported: no vertex of the last layer is ever outside in this scene)
export function frontFaces(cs, faces) {
  const f = x => E.toF32(x, 0), keep = [];
  for (let k = 0; k < faces.length / 4; k++) {
    const i0 = 3 * faces[4 * k], i1 = 3 * faces[4 * k + 1], i2 = 3 * faces[4 * k + 2];
    const a = [0, 1, 2].map(c => f(E.sub(r(cs[i2 + c]), r(cs[i0 + c]), 0))), b = [0, 1, 2].map(c => f(E.sub(r(cs[i1 + c]), r(cs[i0 + c]), 0)));
    const n = [f(E.sub(E.mul(r(b[1]), r(a[2]), 0), E.mul(r(a[1]), r(b[2]), 0), 0)), f(E.sub(E.mul(r(b[2]), r(a[0]), 0), E.mul(r(a[2]), r(b[0]), 0), 0)),
      f(E.sub(E.mul(r(b[0]), r(a[1]), 0), E.mul(r(a[0]), r(b[1]), 0), 0))];
    const dot = E.add(E.add(E.mul(r(n[1]), r(cs[i0 + 1]), 0), E.mul(r(n[0]), r(cs[i0]), 0), 0), E.mul(r(n[2]), r(cs[i0 + 2]), 0), 0);
    if (!(0 > dot.h + dot.l)) keep.push(k);
  }
  return keep;
}
