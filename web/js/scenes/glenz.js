// scenes/glenz.js - script slot 3 (render 0x2f540, frames 1290-1585): objekkt.3ds ("Hedra01") drawn as 8 translucent layers over
// the glenzb.png blueprint. GlenzScene (end of file) draws whole frames; each stage below names the routine it ports.
// x87: from the first face drawn (frame 1290) the demo runs at CW 0xb3f (64-bit precision, round up) except inside 0x3d000, which
// starts with finit (0x37f, round to nearest) until the next face drawer reloads 0xb3f. Arithmetic here uses fpu64.js pairs with
// the rounding mode `rc` of the caller (2 = up).
import * as E from '../fpu64.js';
import { EPS, store32, sum32, sumUp32, up32, whole } from '../round.js';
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
export function breathe(src, lengths, s, rc, out, ref = 100) {   // ref: 100 here, 40 in slot 4 (0x2c6e0)
  for (let i = 0; i < lengths.length; i++) {
    const l = lengths[i], far = (l - ref) * s, q = (far + ref) / l, e = (Math.abs(far) + ref) / l * EPS, x = src[3 * i] * q, y = src[3 * i + 1] * q, z = src[3 * i + 2] * q;
    const x32 = store32(x, Math.abs(src[3 * i]) * e, rc), y32 = store32(y, Math.abs(src[3 * i + 1]) * e, rc), z32 = store32(z, Math.abs(src[3 * i + 2]) * e, rc);
    if (x32 === x32 && y32 === y32 && z32 === z32) { out[3 * i] = x32; out[3 * i + 1] = y32; out[3 * i + 2] = z32; continue; }
    const L = r(l);
    const k = E.div(E.add(E.mul(E.add(L, r(-ref), rc), r(s), rc), r(ref), rc), L, rc);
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
export function projection(V, sx, sy, rc = 0) { const S = new Float32Array(16); S[0] = sx; S[5] = sy; S[10] = 1; S[15] = 1; return multiply(V, S, rc); }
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
const turned = [0, 0, 0];
export function acos80(d, rc = 0) {
  const x = r(d), s = E.sub(r(1), E.mul(x, x, rc), rc);
  if (s.h === 0) return d > 0 ? r(0) : PI_80;
  return E.sub(HALF_PI_80, E.atan2(x, E.sqrt(s, rc)), rc);
}
export function shadeIndex(normal, R, L, rc = 0) {   // rc: slot 10 shades at round up
  const n = transform(R, normal[0], normal[1], normal[2], rc, turned), p1 = n[1] * L[1], p0 = n[0] * L[0], p2 = n[2] * L[2], v0 = p1 + p0 + p2;
  if (v0 > -0.999999) {   // acos through Math.asin: good to about 1e-14, the index needs less
    const c = store32(v0, (Math.abs(p1) + Math.abs(p0) + Math.abs(p2)) * EPS, rc), i = c < 0.999999 ? whole(128 - Math.asin(c) * 126 * 0.6366197723675814, 1e-9, rc) : NaN;
    if (i === i) return i & 0xff;
  }
  const dot = () => E.add(E.add(E.mul(r(n[1]), r(L[1]), rc), E.mul(r(n[0]), r(L[0]), rc), rc), E.mul(r(n[2]), r(L[2]), rc), rc);
  let d = dot();
  if (d.h > -1 || (d.h === -1 && d.l > 0)) { const f = E.toF32(d, rc); d = f < 1 ? E.toF32(dot(), rc) : 1; }
  else d = -1;
  let v = E.sub(r(Math.PI / 2), acos80(d, rc), rc);
  v = E.mul(E.mul(v, r(126), rc), r(0.6366197723675814), rc);
  return E.fist(E.sub(r(128), v, rc), rc) & 0xff;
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
    const q = sum32(v[c], d[c], rc); v[c] = q === q ? q : E.toF32(E.add(r(v[c]), r(d[c]), rc), rc);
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
export function cameraSpace(M, positions, out, rc = 0) {
  const q = [0, 0, 0];
  for (let i = 0; i < positions.length / 3; i++) { transform64(M, positions[3 * i], positions[3 * i + 1], positions[3 * i + 2], rc, q); out[3 * i] = q[0]; out[3 * i + 1] = q[1]; out[3 * i + 2] = q[2]; }
  return out;
}

// perspective 0x3ce50 (round to nearest): x' = (256*x) * (1/z) + 255.5, y' = 127.5 - (128*y) * (1/z), 1/z kept in the register.
// (faceDepth: 0x3cf50, (z0 + z1 + z2) * f32(1/3); only for scenes in sort mode 1, not this one: unchecked)
export function project(cs, out, halfW = 256, halfH = 128, cx = 255.5, cy = 127.5, rc = 0) {
  for (let i = 0; i < cs.length / 3; i++) {
    const inv = 1 / cs[3 * i + 2], u = halfW * cs[3 * i] * inv, w = halfH * cs[3 * i + 1] * inv, X = store32(u + cx, (Math.abs(u) + cx) * EPS, rc), Y = store32(cy - w, (Math.abs(w) + cy) * EPS, rc);
    if (X === X && Y === Y) { out[2 * i] = X; out[2 * i + 1] = Y; continue; }
    const iz = E.div(r(1), r(cs[3 * i + 2]), rc);
    out[2 * i] = E.toF32(E.add(E.mul(E.mul(r(halfW), r(cs[3 * i]), rc), iz, rc), r(cx), rc), rc);
    out[2 * i + 1] = E.toF32(E.sub(r(cy), E.mul(E.mul(r(halfH), r(cs[3 * i + 1]), rc), iz, rc), rc), rc);
  }
  return out;
}
// depth of a face (0x3cf50) and its place in the draw list (0x3ed00): f32((z0 + z1 + z2) * f32(1/3)), then 4095 - scale * depth as an integer
const THIRD = Math.fround(1 / 3);
export function depthOf(z0, z1, z2, rc) {
  const s = z0 + z1 + z2, q = store32(s * THIRD, (Math.abs(z0) + Math.abs(z1) + Math.abs(z2)) * EPS, rc);
  return q === q ? q : E.toF32(E.mul(E.add(E.add(r(z0), r(z1), rc), r(z2), rc), r(THIRD), rc), rc);
}
export function placeOf(depth, scale, rc) {
  const p = scale * depth, q = whole(4095 - p, (4095 + Math.abs(p)) * EPS, rc);
  return q === q ? q : E.roundInt(E.sub(r(4095), E.mul(r(scale), r(depth), rc), rc), rc);
}
export const faceDepth = (cs, a, b, c) => E.toF32(E.mul(E.add(E.add(r(cs[3 * a + 2]), r(cs[3 * b + 2]), 0), r(cs[3 * c + 2]), 0), r(Math.fround(1 / 3)), 0), 0);

// back-face test 0x3c2d9 (round to nearest): a = v2 - v0, b = v1 - v0 (camera space, float32), n = b x a (float32 components),
// the face is dropped when n . v0 < 0. Returns the kept face numbers in face order (the clipper path for faces with vertices
// outside the view, 0x3c3db, is not ported: no vertex of the last layer is ever outside in this scene)
export function frontFaces(cs, faces, rc = 0) {
  const f = x => E.toF32(x, rc), keep = [], less = (a, b) => { const q = sum32(a, -b, rc); return q === q ? q : f(E.sub(r(a), r(b), rc)); };
  const cross = (p, q, s, t) => { const a = p * q, b = s * t, v = store32(a - b, (Math.abs(a) + Math.abs(b)) * EPS, rc); return v === v ? v : f(E.sub(E.mul(r(p), r(q), rc), E.mul(r(s), r(t), rc), rc)); };
  for (let k = 0; k < faces.length / 4; k++) {
    const i0 = 3 * faces[4 * k], i1 = 3 * faces[4 * k + 1], i2 = 3 * faces[4 * k + 2];
    const x = cs[i0], y = cs[i0 + 1], z = cs[i0 + 2], a0 = less(cs[i2], x), a1 = less(cs[i2 + 1], y), a2 = less(cs[i2 + 2], z), b0 = less(cs[i1], x), b1 = less(cs[i1 + 1], y), b2 = less(cs[i1 + 2], z);
    const n0 = cross(b1, a2, a1, b2), n1 = cross(b2, a0, a2, b0), n2 = cross(b0, a1, a0, b1), p1 = n1 * y, p0 = n0 * x, p2 = n2 * z, v = p1 + p0 + p2, e = (Math.abs(p1) + Math.abs(p0) + Math.abs(p2)) * EPS;
    if (v > e) { keep.push(k); continue; } if (v < -e) continue;
    const n = [n0, n1, n2];
    const dot = E.add(E.add(E.mul(r(n[1]), r(cs[i0 + 1]), rc), E.mul(r(n[0]), r(cs[i0]), rc), rc), E.mul(r(n[2]), r(cs[i0 + 2]), rc), rc);
    if (!(0 > dot.h + dot.l)) keep.push(k);
  }
  return keep;
}

// flat additive polygon 0x45500 (the face drawer of this mesh; it loads CW 0xb3f: round up). pts: [x0, y0, x1, y1, ...] screen
// coordinates (float32) in face order. Winding from (v1-v0) x (v2-v0); the top vertex starts two edge walkers going opposite
// ways round the polygon; rows from ceil(top y); each edge: x = (ceil(ya) - ya) * slope + xa, slope = dx/dy (float32), x += slope
// per row; a row fills [ceil(xl), ceil(xr)) with pixel = saturating add of (pixel & 0xfefeff) + colour.
// at round up, as float32: a + b, a - b, the slope (xb - xa) / (yb - ya) of an edge, and its x on the first row, (ceil(y) - y) * slope + x
export const plus32 = (a, b) => { const q = sumUp32(a, b); return q === q ? q : E.toF32(E.add(r(a), r(b), 2), 2); };
export const less32 = (a, b) => plus32(a, -b);
export function slopeUp(xa, xb, ya, yb) {
  const s = (xb - xa) / (yb - ya), q = up32(s, Math.abs(s) * EPS); return q === q ? q : E.toF32(E.div(E.sub(r(xb), r(xa), 2), E.sub(r(yb), r(ya), 2), 2), 2);
}
export function startUp(x, y, slope) {
  const p = (Math.ceil(y) - y) * slope, q = up32(p + x, (Math.abs(p) + Math.abs(x)) * EPS); return q === q ? q : E.toF32(E.add(E.mul(E.sub(r(Math.ceil(y)), r(y), 2), r(slope), 2), r(x), 2), 2);
}
export function drawFlat(surface, pitch, pts, colour) {
  const n = pts.length / 2, X = i => pts[2 * i], Y = i => pts[2 * i + 1], rc = 2;
  const x1 = less32(X(1), X(0)), y2 = less32(Y(2), Y(0)), x2 = less32(X(2), X(0)), y1 = less32(Y(1), Y(0)), p = x1 * y2, q = x2 * y1, dir = p <= q ? 1 : -1;   // both products are exact
  let top = 0, bottom = 0, minY = Y(0), maxY = Y(0);
  for (let i = 1; i < n; i++) { if (Y(i) < minY) { minY = Y(i); top = i; } else if (Y(i) > maxY) { maxY = Y(i); bottom = i; } }
  let row = Math.ceil(minY) * pitch;
  const edge = (a, b) => {   // -> [rows, x, slope]
    const h = Math.ceil(Y(b)) - Math.ceil(Y(a));
    if (h <= 0) return [h, 0, 0];
    const slope = slopeUp(X(a), X(b), Y(a), Y(b)); return [h, startUp(X(a), Y(a), slope), slope];
  };
  const wrap = i => (i + n) % n;
  let li = top, ri = top, lh = 0, rh = 0, lx = 0, rx = 0, ls = 0, rs = 0;
  if (top === bottom) return;
  for (;;) {
    while (lh <= 0) {           // advance the left walker (direction dir)
      if (li === bottom && lh <= 0 && li !== top) return;
      const nx = wrap(li + dir); [lh, lx, ls] = edge(li, nx); li = nx;
      if (lh <= 0 && li === bottom) return;
    }
    while (rh <= 0) { const nx = wrap(ri - dir); [rh, rx, rs] = edge(ri, nx); ri = nx; }
    const cnt = Math.min(lh, rh); lh -= cnt; rh -= cnt;
    for (let k = 0; k < cnt; k++) {
      const xl = Math.ceil(lx), xr = Math.ceil(rx);
      for (let x = xl; x < xr; x++) {
        const sum = ((surface[row + x] & 0xfefeff) + colour) >>> 0, carry = sum & 0x1010100;
        surface[row + x] = (sum | (carry - (carry >>> 8))) >>> 0;
      }
      lx = plus32(lx, ls); rx = plus32(rx, rs); row += pitch;
    }
    if (lh <= 0 && li === bottom) return;
  }
}

// frustum flags 0x3bd70 of a camera-space point: 1 x < -z, 2 x > z, 4 y < -z, 8 y > z (no near/far plane)
export const outcode = (x, y, z) => (-z > x ? 1 : 0) | (x > z ? 2 : 0) | (-z > y ? 4 : 0) | (y > z ? 8 : 0);

// polygon clipper 0x3c3e3 (round to nearest, after 0x3d000's finit), used for a front face with some vertex outside: Sutherland-
// Hodgman against the planes 1, 2, 4, 8 in that order. Walking the edges (cur, next), cur is kept when inside; a crossing edge adds
// the point at t (stored as a double) from cur towards next, made by 0x3bdc0: p = f32(f32(f32(1 - t) * cur) + f32(f32(t) * next))
// per component. t for each plane (a = cur, b = next):
//   1: (-za - xa) / ((xb - xa) - (za - zb))     2: (za - xa) / ((xb - xa) - (zb - za))
//   4: (-za - ya) / ((yb - ya) - (za - zb))     8: (za - ya) / ((yb - ya) - (zb - za))
// verts: array of [x, y, z] or, for textured faces, [x, y, z, u, v] (float32 values; 0x3bdc0 cuts u, v at +0x38/+0x3c the same way). Returns the clipped polygon, or null when fewer than 3 points are left.
// mask (optional): bit i = edge from point i to the next is drawn (face +0x54); both the kept point and the cut point take the bit
// of the edge being walked, the clipped polygon's bits are returned as poly.mask.
// shaded: [x, y, z, brightness] points (slot 9); the brightness (+0x48) is interpolated with t and 1 - t as doubles and one float32 store at the end.
export function clipPolygon(verts, mask = 0, rc = 0, shaded = false) {
  const f = x => E.toF32(x, rc), S = (a, b) => E.sub(r(a), r(b), rc);
  const cross = (plane, a, b) => {
    let num, den;
    if (plane === 1) { num = E.sub(r(-a[2]), r(a[0]), rc); den = E.sub(S(b[0], a[0]), E.neg(S(b[2], a[2])), rc); }
    else if (plane === 2) { num = S(a[2], a[0]); den = E.sub(S(b[0], a[0]), S(b[2], a[2]), rc); }
    else if (plane === 4) { num = E.sub(r(-a[2]), r(a[1]), rc); den = E.sub(S(b[1], a[1]), E.neg(S(b[2], a[2])), rc); }
    else { num = S(a[2], a[1]); den = E.sub(S(b[1], a[1]), S(b[2], a[2]), rc); }
    const t = E.toF64(E.div(num, den, rc), rc), rest = E.toF64(E.sub(r(1), r(t), rc), rc), tf = E.toF32(r(t), rc), u = E.toF32(r(rest), rc);
    return a.map((_, c) => shaded && c === 3 ? f(E.add(E.mul(r(rest), r(a[c]), rc), E.mul(r(t), r(b[c]), rc), rc)) : f(E.add(r(f(E.mul(r(u), r(a[c]), rc))), r(f(E.mul(r(tf), r(b[c]), rc))), rc)));
  };
  let poly = verts;
  for (const plane of [1, 2, 4, 8]) {
    const out = []; let bits = 0;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[i + 1 < poly.length ? i + 1 : 0];
      const ain = !(outcode(a[0], a[1], a[2]) & plane), bin = !(outcode(b[0], b[1], b[2]) & plane);
      const bit = (mask >> i) & 1;
      if (ain) { bits |= bit << out.length; out.push(a); }
      if (ain !== bin) { bits |= bit << out.length; out.push(cross(plane, a, b)); }
    }
    poly = out; mask = bits;
  }
  poly.mask = mask;
  return poly.length >= 3 ? poly : null;
}

// ---- the part (render 0x2f540): setup/event/render, as the script runner drives it ----
import { load3ds } from '../three/load3ds.js';
import { localMatrix } from '../three/keyframer.js';
import { bakeMesh, weld, normals } from '../three/mesh.js';
import { rotationPart } from '../three/matrix64.js';
import * as X53 from '../fpu53.js';
const SCALE_X = 0.6953125, SCALE_Y = 1.390625;   // the scene's x/y projection scales (scene +0xc/+0x10, set at load)
export class GlenzScene {
  // objekkt: the bytes of objekkt.3ds; background: glenzb.png decoded ({ width, height, pixels, palette })
  constructor(objekkt, background) {
    const s3 = load3ds(objekkt);
    this.mesh = s3.meshes[0]; this.local = localMatrix(s3.nodes[0]);
    this.base = bakeMesh(X53, this.mesh).positions; this.n = this.base.length / 3;
    this.lengths = vertexLengths(this.base); this.ring = weld(X53, this.base);
    this.shadeRot = rotationPart(normaliseColumns(this.local, 0));
    this.background = expandBackground(background, new Uint32Array(512 * 256));
    this.state = new GlenzState(); this.first = true;
    this.pos = new Float32Array(3 * this.n); this.cs = new Float32Array(3 * this.n); this.sp = new Float32Array(2 * this.n);
  }
  setup(t0) { this.state.setup(t0); this.first = true; }
  event(pos, time) { this.state.event(pos, time); }
  follow() { this.first = false; }   // the first frame's camera is computed at another precision
  render(t, surface) {
    const st = this.state, faces = this.mesh.faces, n = this.n;
    surface.set(this.background);
    const tl = localTime(t, st.t0, 2), C = this.first ? camera24(localTime24(t, st.t0)) : camera(tl, 2);
    this.first = false;
    const L = lightVector(C, 2), cols = layerColours(st.brightness(t, 2), 2), sc = layerScales(2);
    for (let i = 0; i < 8; i++) {
      breathe(this.base, this.lengths, layerScale(tl, i, 2), 2, this.pos);
      const fn = normals(this.pos, faces, this.ring, 1).faceNormals, pal = layerPalette(cols, i, 2);
      const WP = multiply(this.local, projection(layerView(C, sc[i]), SCALE_X, SCALE_Y), 0);
      const cs = cameraSpace(WP, this.pos, this.cs), sp = project(cs, this.sp);
      for (const f of frontFaces(cs, faces)) {
        const col = pal[shadeIndex([fn[3 * f], fn[3 * f + 1], fn[3 * f + 2]], this.shadeRot, L)];
        const vi = [faces[4 * f], faces[4 * f + 1], faces[4 * f + 2]];
        const codes = vi.map(v => outcode(cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]));
        if (codes[0] & codes[1] & codes[2]) continue;
        let pts;
        if (!(codes[0] | codes[1] | codes[2])) pts = vi.flatMap(v => [sp[2 * v], sp[2 * v + 1]]);
        else {
          const poly = clipPolygon(vi.map(v => [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]]));
          if (!poly) continue;
          const q = project(Float32Array.from(poly.flat()), new Float32Array(2 * poly.length)); pts = [...q];
        }
        drawFlat(surface, 512, pts, col);
      }
    }
  }
}
