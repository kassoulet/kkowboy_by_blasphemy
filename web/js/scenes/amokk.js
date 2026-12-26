// scenes/amokk.js - script slot 4 (render 0x2cd20, frames 1586-1930): amokk2.3ds, three nested boxes (Box01-03) breathing on a sine,
// depth-sorted together over a circ*.png background that changes on music cues. Ported so far: the part state (setup 0x2cc80,
// event 0x2cfb0), the box scales, the breathing (0x2c6e0), the camera, the depth-sorted draw list and the face drawers 0x466f0
// (Box01) and 0x483e0 (Box03); Box02 uses the flat additive drawer 0x45500 of slot 3.
// x87: the whole slot runs after slot 3's face drawers, at CW 0xb3f (64-bit precision, round up) outside 0x3d000.
// AmokkScene (end of file) draws whole frames.
// Surface: this part draws on the whole 512x384 back buffer (centre 255.5, 191.5); the screen shows its rows 64-319.
import * as E from '../fpu64.js';
import { multiply, rotateX, rotateY, translate } from '../three/matrix64.js';
import { pow64 } from './glenz.js';
import { EPS, plus32, slopeUp, startUp, sum32 } from '../round.js';
const r = x => E.ext(x);

// part state: flash amplitude/rate/time (+0x1c, +0x24, +0x14), background picture counter (0x776918), camera height (0x77691c)
const CUE_PICTURE = [0xc1a, 0xc2a, 0xc3a, 0xd0a, 0xd1a, 0xd2a, 0xd3a, 0xe0a];
const CUE_PICTURE_DROP = [0xc14, 0xc24, 0xc34, 0xd04, 0xd14, 0xd24, 0xd34, 0xe04];
export class AmokkState {
  setup(t0) { this.t0 = t0; this.flashAmp = 0; this.flashRate = 0.01; this.flashTime = t0; this.picture = 0; this.height = 30; }
  // both cue lists step the background picture (counter mod 8) and start a flash of -0.4 at rate 0.038; the second also lowers the
  // camera by 10 (float32)
  event(pos, time) {
    const drop = CUE_PICTURE_DROP.includes(pos);
    if (!drop && !CUE_PICTURE.includes(pos)) return;
    this.picture++; this.flashAmp = -0.4; this.flashRate = 0.038; this.flashTime = time;
    if (drop) this.height = E.toF32(E.add(r(this.height), r(-10), 2), 2);
  }
  // v = f32(0.5^((t - flashTime) * rate) * amp)
  flash(t) { return E.toF32(E.mul(r(pow64(0.5, E.mul(E.sub(r(t), r(this.flashTime), 2), r(this.flashRate), 2), 2)), r(this.flashAmp), 2), 2); }
}
export const localTime = (t, t0) => E.toF64(E.sub(r(t), r(t0), 2), 2);
// box i scale: f32(((sin(tl*0.016 + phase_i) * 0.4) + v) + 0.8), phases 0, -0.5, -1 (tl*0.016 kept as a double)
export function boxScales(tl, v) {
  const a = E.toF64(E.mul(r(tl), r(0.016), 2), 2);
  return [0, -0.5, -1].map(ph => {
    const s = E.sin(ph ? E.add(r(a), r(ph), 2) : r(a));
    return E.toF32(E.add(E.add(E.mul(s, r(0.4), 2), r(v), 2), r(0.8), 2), 2);
  });
}
// camera: (rotateX(tl*0.002) * rotateY(tl*0.004)) * translate(0, height, 120)
export function camera(tl, height) {
  const angle = k => E.toF32(E.mul(r(tl), r(k), 2), 2);
  return multiply(multiply(rotateX(angle(0.002), 2), rotateY(angle(0.004), 2), 2), translate(0, height, 120), 2);
}

// environment mapping of Box01/Box03 (mesh flags +7 and +10): 0x3bc10 turns the load-time vertex normals (+0x20) by the rotation
// part of the mesh matrix (+0xf8 = local * view) with normalised columns (0x43ef0 + 0x44180, round to nearest), into +0x2c; then
// 0x3b5c0: (u, v) = f32(n'x * 128 + 128), f32(n'y * 128 + 128) (+0x38, +0x3c)
import { normaliseColumns, rotationPart, transform } from '../three/matrix64.js';
export function envCoords(W, vertexNormals, out, rc = 0) {
  const R = rotationPart(normaliseColumns(W, rc)), q = [0, 0, 0], K = r(128), coord = v => { const s = sum32(v * 128, 128, rc); return s === s ? s : E.toF32(E.add(E.mul(r(v), K, rc), K, rc), rc); };
  for (let i = 0; i < vertexNormals.length / 3; i++) {
    transform(R, vertexNormals[3 * i], vertexNormals[3 * i + 1], vertexNormals[3 * i + 2], rc, q);
    out[2 * i] = coord(q[0]); out[2 * i + 1] = coord(q[1]);
  }
  return out;
}

// ---- the depth-sorted scene (sort mode 1) ----
// Per box: breathing, face normals (0x3d000 flags 1), camera space, perspective onto the 512x384 surface, back-face test, frustum
// clipping (as slot 3); then each listed face gets a depth 0x3cf50 = f32((z0 + z1 + z2) * f32(1/3)) over its first three points and
// goes to bucket fistp(4095 - f32(4096 / 450) * depth) (0x3ed00, round to nearest; outside 0..4095: not drawn), appended at the
// bucket's tail. 0x3ed70 then draws bucket 0 (far) to 4095 (near), each in insertion order (Box01, Box02, Box03, face order).
import { load3ds } from '../three/load3ds.js';
import { localMatrix } from '../three/keyframer.js';
import { bakeMesh, weld, normals } from '../three/mesh.js';
import * as X53 from '../fpu53.js';
import { vertexLengths, breathe, projection, cameraSpace, project, frontFaces, outcode, clipPolygon, drawFlat, depthOf, placeOf } from './glenz.js';
const SCALE_X = 0.4140625, SCALE_Y = 0.5520833134651184, DEPTH_SCALE = Math.fround(4096 / 450);
export const DRAWERS = [0x466f0, 0x45500, 0x483e0];   // Box01, Box02, Box03
// one outcode per vertex; and the texture coordinates of a list of points, in a row
export const outcodes = cs => { const C = new Uint8Array(cs.length / 3); for (let i = 0; i < C.length; i++) C[i] = outcode(cs[3 * i], cs[3 * i + 1], cs[3 * i + 2]); return C; };
export const corners2 = pc => { const a = []; for (const p of pc) a.push(p[3], p[4]); return a; };
export class AmokkGeometry {
  constructor(amokk3ds) {
    const s3 = load3ds(amokk3ds);
    this.boxes = s3.meshes.map(m => {
      const node = s3.nodes.find(n => n.name === m.name), p = bakeMesh(X53, m, node.pivot).positions, ring = weld(X53, p);
      return { faces: m.faces, base: p, lengths: vertexLengths(p), ring, local: localMatrix(node), vn: normals(p, m.faces, ring, 3).vertexNormals,
        pos: new Float32Array(p.length), cs: new Float32Array(p.length), sp: new Float32Array(2 * p.length / 3), uv: new Float32Array(2 * p.length / 3) };
    });
  }
  // returns the draws in drawing order: { box, face, cs: [[x, y, z(, u, v)]...], sp: [x0, y0, ...], uv: [u0, v0, ...] (Box01/03) }
  drawList(C, scales) {
    const buckets = new Map();
    this.boxes.forEach((b, bi) => {
      breathe(b.base, b.lengths, scales[bi], 2, b.pos, 40);
      b.fn = normals(b.pos, b.faces, b.ring, 1).faceNormals;
      b.W = multiply(b.local, C, 0);
      const cs = cameraSpace(multiply(b.local, projection(C, SCALE_X, SCALE_Y), 0), b.pos, b.cs);
      const sp = project(cs, b.sp, 256, 192, 255.5, 191.5), faces = b.faces;
      const uv = bi === 1 ? null : envCoords(b.W, b.vn, b.uv);   // Box02 is flat shaded
      const corner = v => uv ? [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2], uv[2 * v], uv[2 * v + 1]] : [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]], codes = outcodes(cs);
      for (const f of frontFaces(cs, faces)) {
        const a = faces[4 * f], b = faces[4 * f + 1], c = faces[4 * f + 2], A = codes[a], B = codes[b], K = codes[c];
        if (A & B & K) continue;
        const pc = A | B | K ? clipPolygon([corner(a), corner(b), corner(c)]) : [corner(a), corner(b), corner(c)]; let ps;
        if (!(A | B | K)) ps = [sp[2 * a], sp[2 * a + 1], sp[2 * b], sp[2 * b + 1], sp[2 * c], sp[2 * c + 1]];
        else {
          if (!pc) continue;
          ps = [...project(Float32Array.from(pc.flatMap(p => p.slice(0, 3))), new Float32Array(2 * pc.length), 256, 192, 255.5, 191.5)];
        }
        const depth = depthOf(pc[0][2], pc[1][2], pc[2][2], 0), idx = placeOf(depth, DEPTH_SCALE, 0);
        if (idx < 0 || idx >= 0x1000) continue;
        if (!buckets.has(idx)) buckets.set(idx, []);
        buckets.get(idx).push({ box: bi, face: f, cs: pc, sp: ps, uv: uv && corners2(pc), depth });
      }
    });
    return [...buckets.keys()].sort((a, b) => a - b).flatMap(k => buckets.get(k));
  }
}

// ---- affine texture mappers (0x46210 via 0x466f0 for Box01; 0x483e0 for Box03) ----
// 32.32 fixed point the way the drawers make it: value + 1.5*2^20 stored as a double at round up = ceil(value * 2^32) on the 2^-32 grid;
// the low dword is the fraction, the low byte of the high dword the (wrapping) integer part used as texel coordinate.
const TWO32 = 2 ** 32;
// Past +-2^19 (corner values of slivers) the sum leaves the magic number's exponent and its two dwords mean something else: read them as they are.
const cell = new DataView(new ArrayBuffer(8));
export const fixed = (ext, unit = TWO32) => {
  if (!(Math.abs(ext.h) * unit < 2 ** 51)) { cell.setFloat64(0, E.toF64(E.add(ext, r(1.5 * 2 ** 52 / unit), 2), 2)); return [cell.getUint8(3), cell.getUint32(4)]; }
  const D = E.roundInt(E.mul(ext, r(unit), 2), 2); const hi = Math.floor(D / TWO32); return [hi & 0xff, D - hi * TWO32];
};
// gradient of attribute W over the triangle's first three points: ((y1-y2)*(w0-w2) - (w1-w2)*(y0-y2)) * inv
export const gradient = (X, Y, W, inv, unit) => fixed(E.mul(E.sub(E.mul(E.sub(r(Y(1)), r(Y(2)), 2), E.sub(r(W(0)), r(W(2)), 2), 2),
  E.mul(E.sub(r(W(1)), r(W(2)), 2), E.sub(r(Y(0)), r(Y(2)), 2), 2), 2), r(inv), 2), unit);
// 0x46210 (mode 'copy', texel index masked by 0xffff) and 0x483e0 (mode 'add': per-channel saturating add; that loop reuses the low
// 16 bits of the u fraction register for the carry masks of the red (low byte) and green adds, so the u fraction loses them after every pixel).
// pts: screen points [x0, y0, ...], uv: [u0, v0, ...] (vertex +0x38/+0x3c), tex: Uint32Array(65536). rcBefore: the rounding mode in
// force when the drawer starts (its area and 1/area are computed before its fldcw 0xb3f): 0 for the first draw after 0x3d000's
// finit, 2 after another drawer.
// mip (mode 'copy' only, slot 8): { level, mask, offset }: coordinates divided by 2^level, texel index masked, first texel of the level.
const TWO40 = 2 ** 40, PART = 2 ** -32, WRAP = 2 ** -40;
// 8 integer bits and 32 fraction bits in one double
export const wrap40 = d => d - Math.floor(d * WRAP) * TWO40;
export const fixed40 = (ext, unit) => { const [whole, part] = fixed(ext, unit); return whole * TWO32 + part; };
export const start40 = (v, unit) => { const d = v * unit; return d < 2 ** 50 && d > -(2 ** 50) ? wrap40(Math.ceil(d)) : fixed40(r(v), unit); };
export function drawTextured(surface, pitch, pts, uv, tex, mode, rcBefore, { level = 0, mask = 0xffff, offset = 0 } = {}) {
  const unit = TWO32 / 2 ** level, n = pts.length / 2, X = i => pts[2 * i], Y = i => pts[2 * i + 1], U = i => uv[2 * i], V = i => uv[2 * i + 1], rb = rcBefore;
  const y12 = pts[3] - pts[5], y02 = pts[1] - pts[5], p = y12 * (pts[0] - pts[4]), q = (pts[2] - pts[4]) * y02, near = p - q, size = Math.abs(p) + Math.abs(q);
  // 1 / area as the drawer stores it, a double: only needed when the plain calculation leaves the gradient open
  let exact = 0; const inverse = () => {
    if (exact) return exact;
    const area = E.toF64(E.sub(E.mul(E.sub(r(Y(1)), r(Y(2)), rb), E.sub(r(X(0)), r(X(2)), rb), rb), E.mul(E.sub(r(X(1)), r(X(2)), rb), E.sub(r(Y(0)), r(Y(2)), rb), rb), rb), rb);
    return exact = area === 0 ? NaN : E.toF64(E.div(r(1), r(area), rb), rb);
  };
  const clear = Math.abs(near) > size * 2 ** -30; if (!clear) { inverse(); if (exact !== exact) return false; }   // no area: no fldcw either
  const inv = 1 / near, loose = size / Math.abs(near) + 1, along = (W, w0, w1, w2) => {
    if (clear) {
      const a = y12 * (w0 - w2), b = (w1 - w2) * y02, g = (a - b) * inv * unit, e = ((Math.abs(a) + Math.abs(b)) * Math.abs(inv) * unit + Math.abs(g) * loose) * EPS, D = Math.ceil(g - e);
      if (D === Math.ceil(g + e) && Math.abs(g) < 2 ** 48) return wrap40(D);
    }
    const [whole, part] = gradient(X, Y, W, inverse(), unit); return whole * TWO32 + part;
  };
  const du = along(U, uv[0], uv[2], uv[4]), dv = along(V, uv[1], uv[3], uv[5]);
  let top = 0, bottom = 0, minY = Y(0), maxY = Y(0);
  for (let i = 1; i < n; i++) { if (Y(i) < minY) { minY = Y(i); top = i; } else if (Y(i) > maxY) { maxY = Y(i); bottom = i; } }
  if (top === bottom) return true;
  const paint = mode === 'copy' ? copyRow : addRow; let row = Math.ceil(minY) * pitch, li = top, ri = top, lh = 0, rh = 0, lx = 0, ls = 0, lu = 0, lus = 0, lv = 0, lvs = 0, rx = 0, rs = 0;
  for (;;) {
    while (lh <= 0) {   // walker 1: +1 round the polygon, carries x, u, v
      if (li === bottom) return true;
      const a = li, b = li + 1 === n ? 0 : li + 1, ya = Y(a), yb = Y(b); lh = Math.ceil(yb) - Math.ceil(ya); li = b;
      if (lh > 0) { ls = slopeUp(X(a), X(b), ya, yb); lx = startUp(X(a), ya, ls); lus = slopeUp(U(a), U(b), ya, yb); lu = startUp(U(a), ya, lus); lvs = slopeUp(V(a), V(b), ya, yb); lv = startUp(V(a), ya, lvs); }
    }
    while (rh <= 0) { const a = ri, b = ri === 0 ? n - 1 : ri - 1; rh = Math.ceil(Y(b)) - Math.ceil(Y(a)); if (rh > 0) { rs = slopeUp(X(a), X(b), Y(a), Y(b)); rx = startUp(X(a), Y(a), rs); } ri = b; }
    const cnt = Math.min(lh, rh); lh -= cnt; rh -= cnt;
    for (let k = 0; k < cnt; k++) {
      const xs = Math.ceil(lx), xe = Math.ceil(rx);
      if (xe > xs) paint(surface, row + xs, row + xe, start40(lu, unit), start40(lv, unit), du, dv, tex, mask, offset);
      lx = plus32(lx, ls); rx = plus32(rx, rs); lu = plus32(lu, lus); lv = plus32(lv, lvs); row += pitch;
    }
  }
}
export function copyRow(surface, p, end, u, v, du, dv, tex, mask, offset) {
  for (; p < end; p++) {
    surface[p] = tex[(((v * PART | 0) << 8 | u * PART | 0) & mask) + offset];
    u += du; if (u >= TWO40) u -= TWO40; v += dv; if (v >= TWO40) v -= TWO40;
  }
}
function addRow(surface, p, end, u, v, du, dv, tex) {
  for (; p < end; p++) {
    const t = tex[(v * PART | 0) << 8 | u * PART | 0], d = surface[p];
    u += du; if (u >= TWO40) u -= TWO40; v += dv; if (v >= TWO40) v -= TWO40;
    let b = (t & 0xff) + (d & 0xff), g = ((t >>> 8) & 0xff) + ((d >>> 8) & 0xff), rr = ((t >>> 16) & 0xff) + ((d >>> 16) & 0xff);
    const mg = g > 0xff ? 0xff : 0, mr = rr > 0xff ? 0xff : 0; if (b > 0xff) b = 0xff; g = (g & 0xff) | mg; rr = (rr & 0xff) | mr;
    surface[p] = (t & 0xff000000 | rr << 16 | g << 8 | b) >>> 0;
    u += (mg << 8 | mr) - ((u | 0) & 0xffff);   // sbb dl,dl (blue, then red) and sbb dh,dh (green) clobber the u fraction's low bytes
  }
}

// ---- the part (render 0x2cd20) ----
import { expandBackground, gradient64, lightVector, shadeIndex } from './glenz.js';
import { fade } from '../sprite.js';
// shading palette of Box02 (built at load, 0x2cb41-0x2cc58): 0-127 black, 128-191 black -> (50, 70, 50), 192-255 -> (80, 80, 80),
// packed R<<16 | G<<8 | B and masked by 0xfefeff (0x368f0) for the additive drawer
export function boxPalette() {
  const Q = new Uint8Array(768), T = new Uint32Array(256);
  gradient64(Q, [0, 0, 0], [0, 0, 0], 0, 128, 0);
  gradient64(Q, [0, 0, 0], [50, 70, 50], 128, 64, 0);
  gradient64(Q, [50, 70, 50], [80, 80, 80], 192, 64, 0);
  for (let k = 0; k < 256; k++) T[k] = ((Q[3 * k] << 16 | Q[3 * k + 1] << 8 | Q[3 * k + 2]) & 0xfefeff) >>> 0;
  return T;
}
// environment texture: cldsmap2.png (RGB) darkened to 0.4 by the level table of 0x39d40 (load 0x2c9cc-0x2c9e0)
export function environmentTexture(png) {
  const T = new Uint32Array(65536), p = png.pixels;
  for (let i = 0; i < 65536; i++) T[i] = p[3 * i] << 16 | p[3 * i + 1] << 8 | p[3 * i + 2];
  fade(T, 0.4); return T;
}
const ROWS = 384, TOP = 64;   // back buffer height; first row of the 512x256 window shown on screen
export class AmokkScene {
  // amokk3ds: the bytes of amokk2.3ds; circles: the 8 pictures circ0000.png .. circ0070.png; map: cldsmap2.png (256x256), decoded
  constructor(amokk3ds, circles, map) {
    this.geometry = new AmokkGeometry(amokk3ds);
    this.circles = circles; this.palette = boxPalette(); this.state = new AmokkState();
    this.texture = environmentTexture(map);
    this.shadeRot = rotationPart(normaliseColumns(this.geometry.boxes[1].local, 0));
    this.buffer = new Uint32Array(512 * ROWS); this.window = this.buffer.subarray(TOP * 512, (TOP + 256) * 512);
    // the flip blanks the border of the whole 512x384 buffer: on screen only the first and last columns
    this.ownBorder = true;
  }
  setup(t0) { this.state.setup(t0); }
  event(pos, time) { this.state.event(pos, time); }
  render(t, surface) {
    const st = this.state, buf = this.buffer, box02 = this.geometry.boxes[1];
    buf.fill(0);
    expandBackground(this.circles[st.picture % 8], this.window);
    const tl = localTime(t, st.t0), C = camera(tl, st.height), L = lightVector(C, 0);
    const draws = this.geometry.drawList(C, boxScales(tl, st.flash(t)));
    let rc = 0;   // rounding mode when a drawer starts: to nearest after 0x3d000's finit, up once a drawer has run
    for (const d of draws) {
      if (d.box === 1) {
        const f = 3 * d.face, n = box02.fn;
        drawFlat(buf, 512, d.sp, this.palette[shadeIndex([n[f], n[f + 1], n[f + 2]], this.shadeRot, L)]); rc = 2;
      } else if (drawTextured(buf, 512, d.sp, d.uv, this.texture, d.box === 0 ? 'copy' : 'add', rc)) rc = 2;
    }
    surface.set(this.window);
    for (let y = 0; y < 256; y++) { surface[y * 512] = 0; surface[y * 512 + 511] = 0; }
  }
}
