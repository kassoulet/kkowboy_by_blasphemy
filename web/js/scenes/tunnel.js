// scenes/tunnel.js - script slot 11 (render 0x222e0, tunnel 0x252a0, frames 4840-5148): a flight through a winding textured tube whose picture is
// smeared out from the vanishing point, with two credits pictures. The surface is never cleared: every frame is drawn over the smeared last one,
// the first one over the last picture of slot 10 (see `takeOver`), and the position is advanced in whole steps per frame, so a jump has to replay from there or from a saved state.
// x87: 64-bit precision, round up for the whole part; the tube is made at load at round to nearest.
import * as E from '../fpu64.js';
import { drawPerspective } from './soejler.js';
import { blendPicture } from './blob.js';
import { multiply } from '../three/matrix64.js';
let rounding = 2;
const r = x => E.ext(x), add = (a, b) => E.add(a, b, rounding), sub = (a, b) => E.sub(a, b, rounding), mul = (a, b) => E.mul(a, b, rounding), div = (a, b) => E.div(a, b, rounding);
const f32 = x => E.toF32(x, rounding), f64 = x => E.toF64(x, rounding), whole = x => E.roundInt(x, 3), F = Math.fround;
const PI = r(3.1415), TWO = r(2), HALF = r(0.5);

// ---- the tube (load 0x24910) ----
const RINGS = 400, SIDES = 11, SEGMENT = 128;
// the path is a sum of two sines per axis; `at` = the four sines for an angle of 3.1415 * 2 per ring
const pathSines = angle => [mul(mul(angle, r(1 / 26)), HALF), mul(angle, r(1 / 126)), mul(mul(angle, r(1 / 24)), HALF), mul(angle, r(1 / 121))].map(a => E.sin(a));
export function tubeMesh() {
  rounding = 0;
  const points = new Float32Array(3 * RINGS * SIDES), corners = [], texels = [];
  for (let i = 0; i < RINGS; i++) {
    const angle = mul(mul(r(i), PI), TWO), [s1, s2, s3, s4] = pathSines(angle), cx = f32(add(mul(s1, r(250)), mul(r(250), s2))), cy = f64(add(mul(r(200), s4), mul(s3, r(200))));
    const rx = add(mul(E.sin(mul(angle, r(1 / 24))), r(84)), r(250)), ry = add(mul(E.cos(mul(angle, r(0.0625))), r(94)), r(200));
    for (let j = 0; j < SIDES; j++) {
      const turn = mul(mul(mul(r(j), PI), TWO), r(1 / 11)), p = 3 * (i * SIDES + j);
      points[p] = f32(add(mul(rx, E.sin(turn)), r(cx))); points[p + 1] = f32(add(mul(E.cos(turn), ry), r(cy))); points[p + 2] = 128 * i - 3968;
    }
  }
  for (let i = 0; i < RINGS - 1; i++) for (let j = 0; j < SIDES; j++) {   // two triangles per side; the texture has seven strips of 32 rows
    const b = i * SIDES, v = i % 7 * 32, w = v + 31, u = 23 * j;
    if (j < SIDES - 1) { corners.push([b + j, b + j + 1, b + j + 12], [b + j + 12, b + j + 11, b + j]); texels.push([u, v, u + 23, v, u + 23, w], [u + 23, w, u, w, u, v]); }
    else { corners.push([b, b + 11, b + 21], [b + 21, b + 10, b]); texels.push([255, v, 255, w, 232, w], [232, w, 232, v, 255, v]); }
  }
  while (corners.length < 2 * SIDES * RINGS) { corners.push([0, 0, 0]); texels.push([0, 0, 0, 0, 0, 0]); }
  return { points, corners, texels };
}

// ---- camera (0x226e0): from one point of the path to a later one, y up, turned by `roll` ----
export function lookAlong([x1, y1, z1], [x2, y2, z2], roll) {
  const square = (e, f) => mul(e, r(f)), length = (a, b, c) => E.sqrt(add(r(f32(c)), add(r(f32(a)), r(f32(b)))), rounding);
  const dx = sub(r(x1), r(x2)), dy = sub(r(y1), r(y2)), dz = sub(r(z1), r(z2)), fx = f32(dx), fy = f32(dy), fz = f32(dz);
  const inv = div(r(1), length(square(dx, fx), square(dy, fy), square(dz, fz))), n = [f32(mul(r(fx), inv)), f32(mul(r(fy), inv)), f32(mul(r(fz), inv))].map(r), [nx, ny, nz] = n;
  // up vector made square to the direction, then the sideways one = up x direction
  const ux = E.neg(mul(ny, nx)), uy = sub(r(1), mul(ny, ny)), uz = E.neg(mul(ny, nz)), gx = f32(ux), gy = f32(uy), gz = f32(uz);
  const iu = div(r(1), length(square(ux, gx), square(uy, gy), square(uz, gz))), [u1, u2, u3] = [gx, gy, gz].map(g => r(f32(mul(r(g), iu))));
  const sy = sub(mul(nz, u1), mul(nx, u3)), sz = sub(mul(nx, u2), mul(ny, u1)), sx = sub(mul(ny, u3), mul(nz, u2)), [kx, ky, kz] = [sx, sy, sz].map(f32);
  const vx = sub(mul(sy, nz), mul(r(kz), ny)), vy = sub(mul(sz, nx), mul(r(kx), nz)), vz = sub(mul(sx, ny), mul(r(ky), nx)), hx = f32(vx), hy = f32(vy), hz = f32(vz);
  const iv = div(r(1), length(square(vx, hx), square(vy, hy), square(vz, hz))), [w1, w2, w3] = [hx, hy, hz].map(h => f32(mul(r(h), iv)));
  const c = f32(E.cos(r(roll))), sine = r(f64(E.sin(r(roll)))), s = f32(sine);
  return multiply(Float32Array.of(kx, w1, nx.h, 0, ky, w2, ny.h, 0, kz, w3, nz.h, 0, 0, 0, 0, 1), Float32Array.of(c, f32(E.neg(sine)), 0, 0, s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1), rounding);
}

// ---- points, clipping, projection ----
// a point of the scene, z = distance: { x, y, z, sx, sy, flags, u, v }. Flags 0x22d80: 1 behind, 0x20 too far, 8 / 0x10 right / left, 2 / 4 low / high side
const FAR = 3512, WIDE = r(255), TALL = r(127);
function flagsOf({ x, y, z }) {
  let f = z > FAR ? 0x20 : 0;
  if (z > 0) return f | (x <= 0 ? (-x >= z ? 0x10 : 0) : x >= z ? 8 : 0) | (y <= 0 ? (-y >= z ? 4 : 0) : y >= z ? 2 : 0);
  f |= 1;
  f |= x < 0 ? 0x10 | (x > z ? 8 : 0) : 8 | (-z > x ? 0x10 : 0);
  return f | (y < 0 ? 4 | (y > z ? 2 : 0) : 2 | (-z > y ? 4 : 0));
}
// where the edge a - b meets a border plane (0x22f40 and its three copies): axis = -z or axis = z
function cut(a, b, axis, other, minus) {
  const dz = f32(sub(r(b.z), r(a.z))), da = f32(sub(r(b[axis]), r(a[axis]))), slope = r(da === 0 ? 99911 : f32(div(r(dz), r(da))));
  const at = div(sub(r(b.z), mul(slope, r(b[axis]))), minus ? add(slope, r(1)) : sub(r(1), slope)), p = { x: 0, y: 0, z: f32(at), sx: 0, sy: 0, flags: 0, u: 0, v: 0 };
  p[axis] = minus ? f32(E.neg(at)) : p.z;
  const way = r(f32(sub(r(a.z), r(p.z)))), inv = div(r(1), r(dz === 0 ? f32(r(0.001)) : dz)), mix = (s, e) => f32(add(mul(mul(sub(r(s), r(e)), way), inv), r(s)));
  p[other] = mix(a[other], b[other]); p.u = mix(a.u, b.u); p.v = mix(a.v, b.v); p.flags = flagsOf(p);
  return p;
}
const PLANES = [[8, 'x', 'y', false], [0x10, 'x', 'y', true], [2, 'y', 'x', false], [4, 'y', 'x', true]];
// triangle against plane k and the following ones; draw(p, q, s) gets what is left, projected (0x24840, 0x241d0, 0x23b50, 0x234e0)
function clip(p, q, s, k, draw) {
  if (k === 4) {
    for (const o of [p, q, s]) { const iz = div(r(1), r(o.z)); o.sx = f32(add(mul(mul(r(o.x), WIDE), iz), r(256))); o.sy = f32(add(mul(mul(r(o.y), TALL), iz), r(128))); }   // into the point itself: later faces see it
    draw(p, q, s); return;
  }
  const [bit, axis, other, minus] = PLANES[k], P = p.flags & bit, Q = q.flags & bit, S = s.flags & bit;
  if (P && Q && S) return;
  if (!(P | Q | S)) { clip(p, q, s, k + 1, draw); return; }
  const tip = (a, b, c) => { const m = cut(a, b, axis, other, minus), n = cut(a, c, axis, other, minus); clip({ ...a }, m, n, k + 1, draw); };   // only a is inside
  const wedge = (a, b, c) => { const m = cut(a, c, axis, other, minus), n = { ...b }; clip(m, n, { ...c }, k + 1, draw); clip(m, n, cut(a, b, axis, other, minus), k + 1, draw); };   // only a is outside
  if (P && Q) tip(s, p, q); else if (Q && S) tip(p, q, s); else if (P && S) tip(q, p, s); else if (P) wedge(p, q, s); else if (Q) wedge(q, s, p); else wedge(s, p, q);
}
// quicksort 0x22590: keys and face numbers together (not stable: its order for equal keys is part of the picture)
function quicksort(keys, items, lo, hi) {
  for (;;) {
    let i = lo, j = hi; const pivot = keys[lo + hi >> 1];
    while (i < j) {
      while (pivot > keys[i]) i++;
      while (pivot < keys[j]) j--;
      if (i <= j) { const a = keys[i], b = items[i]; keys[i] = keys[j]; items[i] = items[j]; keys[j] = a; items[j] = b; i++; j--; }
    }
    if (j > lo) quicksort(keys, items, lo, j);
    if (i >= hi) return; lo = i;
  }
}

// ---- smear (0x31470, tables 0x316f0): every pixel becomes 1/16 itself + 15/16 the picture enlarged by 1.024 round (cx, cy), read with 4-bit
// bilinear weights. Done in place from the centre outwards, so the light runs along the rays. Blue is rounded up, red and green down.
const WEIGHTS = new Int32Array(1024);
for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
  const w = [i * (16 - j), j * (16 - i), i * j].map(n => Math.trunc(n * 15 / 16)); WEIGHTS.set([240 - w[0] - w[1] - w[2], ...w], 4 * (16 * j + i));
}
const SHRINK = 64000;   // 0.9766 in 16.16
export function smear(surface, cx, cy) {
  const run = (y, from, step, x0, end) => {
    const v = (cy << 16) - (cy - y) * SHRINK, line = (v >>> 16) * 512, wj = (v >>> 12 & 15) * 64; let u = from;
    for (let x = x0, d = y * 512 + x0; x !== end; x += step, d += step, u += step * SHRINK) {
      const q = line + (u >>> 16), w = wj + (u >>> 12 & 15) * 4, a = surface[q], b = surface[q + 1], c = surface[q + 512], e = surface[q + 513], o = surface[d];
      const A = WEIGHTS[w], B = WEIGHTS[w + 1], C = WEIGHTS[w + 2], D = WEIGHTS[w + 3];
      const blue = (a & 255) * A + (b & 255) * B + (c & 255) * C + (e & 255) * D + (o & 255) * 16 + 255 >> 8;
      const green = (a >>> 8 & 255) * A + (b >>> 8 & 255) * B + (c >>> 8 & 255) * C + (e >>> 8 & 255) * D + (o >>> 8 & 255) * 16 >> 8;
      const red = (a >>> 16 & 255) * A + (b >>> 16 & 255) * B + (c >>> 16 & 255) * C + (e >>> 16 & 255) * D + (o >>> 16 & 255) * 16 >> 8;
      surface[d] = red << 16 | green << 8 | blue;
    }
  };
  const left = y => run(y, cx << 16, -1, cx, 0), right = y => run(y, (cx << 16) + SHRINK, 1, cx + 1, 511);
  for (const half of [left, right]) {
    const up = () => { for (let y = cy; y >= 0; y--) half(y); }, down = () => { for (let y = cy + 1; y < 256; y++) half(y); };
    up(); down();
  }
}

// ---- the part ----
const PER_FRAME_POINTS = 80 * SIDES, PER_FRAME_FACES = 160 * SIDES, LEVEL = { level: 0, mask: 0xffff, offset: 0 };
export class TunnelScene {
  // How many frames before frame n of the part (from 0) have to be drawn for its picture to be right, whatever was on the surface; more than n: slot 10's
  // last picture is needed. The smear carries every picture into the next ones; what is left of it is gone after at most 12 frames, except in two stretches
  // where the tube leaves an edge of the screen uncovered (measured on the frames of the golden's schedule, tools/seektest.mjs)
  static warmUp(n) { return n < 20 ? n + 1 : n > 100 && n < 145 ? n - 96 : n > 248 && n < 301 ? n - 244 : 12; }
  // texture: indi.png (256 x 256); credits: [credits1.png, credits2.png], all decoded
  constructor(texture, credits) {
    this.mesh = tubeMesh(); this.credits = credits; const p = texture.pixels, c = texture.channels;
    this.texture = Uint32Array.from({ length: 65536 }, (_, i) => p[c * i] << 16 | p[c * i + 1] << 8 | p[c * i + 2]);
    this.points = Array.from({ length: RINGS * SIDES }, () => ({ x: 0, y: 0, z: 0, sx: 0, sy: 0, flags: 0, u: 0, v: 0 }));
    this.depths = new Float32Array(RINGS * SIDES); this.keys = new Int32Array(16384); this.order = new Int32Array(16384);
  }
  setup(t0) {
    this.fresh = true; this.t0 = t0; this.last = 0; this.showCredits = false;
    this.ring = 31; this.offset = 0; this.travelled = 0;   // the camera is at ring + offset / 128; travelled: total, = the camera's z
    this.firstPoint = 0; this.firstFace = 0; this.extra = 0;
    for (const q of this.points) Object.assign(q, { x: 0, y: 0, z: 0, sx: 0, sy: 0, flags: 0, u: 0, v: 0 }); this.depths.fill(0); this.keys.fill(0); this.order.fill(0);
  }
  event(pos) { if (pos === 0x200a) this.showCredits = true; if (pos === 0x210a) this.showCredits = false; }
  // camera: here and one ring further on the path
  camera() {
    const inv = div(r(1), r(SEGMENT)), a1 = mul(mul(add(mul(r(this.offset), inv), r(this.ring)), PI), TWO), a2 = mul(mul(add(r(this.ring), r(f64(mul(inv, r(this.offset + SEGMENT))))), PI), TWO), amount = r(200);
    const at = angle => { const [s1, s2, s3, s4] = pathSines(angle).map(s => mul(s, amount)); return [add(s1, s2), add(s3, s4)]; };
    const [x1, y1] = at(a1), [e2, y2] = at(a2), fx1 = f32(x1), roll = f32(mul(sub(e2, r(fx1)), r(1 / 86)));
    this.eye = [fx1, f32(y1), this.travelled];
    return lookAlong(this.eye, [f32(e2), f32(y2), this.travelled + SEGMENT], roll);
  }
  drawTunnel(time, surface) {
    const M = this.camera(), [ex, ey, ez] = this.eye, P = this.mesh.points, pts = this.points, endFace = this.firstFace + PER_FRAME_FACES, spare = 160 + this.extra;
    for (let i = this.firstPoint, e = i + PER_FRAME_POINTS; i < e; i++) {
      const X = sub(r(P[3 * i]), r(ex)), Y = sub(r(P[3 * i + 1]), r(ey)), Z = sub(r(P[3 * i + 2]), r(ez)), q = pts[i], m = k => r(M[k]);
      q.x = f32(add(add(mul(Y, m(4)), mul(X, m(0))), mul(Z, m(8)))); q.y = f32(add(add(mul(X, m(1)), mul(Y, m(5))), mul(Z, m(9))));
      q.z = f32(E.neg(add(add(mul(X, m(2)), mul(Y, m(6))), mul(Z, m(10))))); this.depths[i] = q.z; q.flags = flagsOf(q);
      if (!q.flags) { q.sy = f32(add(div(mul(TALL, r(q.y)), r(q.z)), r(128))); q.sx = f32(add(div(mul(WIDE, r(q.x)), r(q.z)), r(256))); }
    }
    const step = mul(sub(r(time), r(this.last)), r(50)), total = whole(add(r(this.travelled), step)); this.last = time;
    this.offset = whole(add(step, r(this.offset))); this.travelled = total;
    while (this.offset >= SEGMENT) { this.offset -= SEGMENT; this.extra += 2; this.firstFace += 2 * SIDES; this.firstPoint += SIDES; this.ring++; }
    // nearest last. The list is sorted with `spare` entries more than were filled in: left-overs of earlier frames, which are drawn too
    const { corners, texels } = this.mesh, Zs = this.depths, count = endFace - this.firstFace;
    for (let f = this.firstFace, k = 0; f < endFace; f++, k++) { const c = corners[f]; this.order[k] = f; this.keys[k] = whole(mul(add(add(r(Zs[c[0]]), r(Zs[c[1]])), r(Zs[c[2]])), r(F(1 / 3)))); }
    quicksort(this.keys, this.order, 0, spare + count - 1);
    for (let k = spare + count - 1; k >= 0; k--) this.drawFace(surface, this.order[k], corners, texels);
  }
  drawFace(surface, f, corners, texels) {
    const T = texels[f], [a, b, c] = corners[f].map(i => this.points[i]); a.u = T[0]; a.v = T[1]; b.u = T[2]; b.v = T[3]; c.u = T[4]; c.v = T[5];
    if (a.flags & b.flags & c.flags) return;
    const m = (p, q) => mul(r(p), r(q)), side = add(add(mul(sub(m(a.z, b.y), m(a.y, b.z)), r(c.x)), mul(sub(m(a.x, b.z), m(a.z, b.x)), r(c.y))), mul(sub(m(a.y, b.x), m(a.x, b.y)), r(c.z)));
    if (!(side.h > 0)) return;
    const draw = (p, q, s) => this.drawTriangle(surface, p, q, s);
    if (a.flags | b.flags | c.flags) clip(a, b, c, 0, draw); else draw(a, b, c);
  }
  drawTriangle(surface, p, q, s) {   // 0x22410: 1 / z, u / z, v / z and the winding, then the mapper 0x47420
    if (!surface) return;
    const d = (e, g) => sub(r(e), r(g)), area = sub(mul(d(q.sx, p.sx), d(s.sy, p.sy)), mul(d(q.sy, p.sy), d(s.sx, p.sx))), pts = area.h > 0 ? [p, s, q] : [p, q, s];
    const w = pts.map(o => f32(div(r(1), r(o.z)))), over = key => pts.map((o, i) => f32(mul(r(o[key]), r(w[i]))));
    drawPerspective(surface, 512, { sp: pts.flatMap(o => [o.sx, o.sy]), uv: pts.flatMap(o => [o.u, o.v]), plane: { w, uw: over('u'), vw: over('v') } }, this.texture, LEVEL);
  }
  // centre of the smear: the path at the camera's new place, 100 pixels wide
  centre() {
    const [s1, s2, s3, s4] = pathSines(mul(mul(add(div(r(this.offset), r(SEGMENT)), r(this.ring)), PI), TWO)), k = r(100), limit = (v, hi) => Math.max(1, Math.min(hi, whole(v)));
    return [limit(add(mul(s2, k), sub(r(256), mul(s1, k))), 511), limit(add(sub(r(128), mul(s3, k)), mul(k, s4)), 255)];
  }
  // The part has a surface of its own, which overlaps the screen surface in memory: it begins 0x22800 bytes = 69 rows before it. So it starts with
  // the last picture of slot 10, 69 rows lower, under black rows. The tube leaves some of it visible for four frames.
  takeOver(surface) { surface.copyWithin(69 * 512, 0, (256 - 69) * 512); surface.fill(0, 0, 69 * 512); this.fresh = false; }
  // the state after a frame, to go on from there later (Demo.save, which adds the picture: the next frame is drawn over it)
  static SAVE_EVERY = 8; static SAVE_PICTURE = true;
  save() {
    const { t0, last, showCredits, ring, offset, travelled, firstPoint, firstFace, extra } = this, points = new Float32Array(8 * this.points.length);
    this.points.forEach((q, i) => points.set([q.x, q.y, q.z, q.sx, q.sy, q.flags, q.u, q.v], 8 * i));   // all of them were stored as float32 or are small integers
    return { t0, plain: { last, showCredits, ring, offset, travelled, firstPoint, firstFace, extra, fresh: false }, points, depths: this.depths.slice(), keys: this.keys.slice(), order: this.order.slice() };
  }
  load(s) {
    this.t0 = s.t0; Object.assign(this, s.plain); this.depths.set(s.depths); this.keys.set(s.keys); this.order.set(s.order);
    this.points.forEach((q, i) => { const p = s.points, j = 8 * i; q.x = p[j]; q.y = p[j + 1]; q.z = p[j + 2]; q.sx = p[j + 3]; q.sy = p[j + 4]; q.flags = p[j + 5]; q.u = p[j + 6]; q.v = p[j + 7]; });
  }
  // what a frame leaves in the point records and sort arrays for the next one, without drawing (seeking). For the picture see warmUp
  follow(t) { rounding = 2; this.fresh = false; const time = this.time(t); if (time < 1000) this.drawTunnel(time, null); }
  time(t) { return f64(mul(sub(r(t), r(this.t0)), r(0.25))); }
  render(t, surface) {
    rounding = 2; if (this.fresh) this.takeOver(surface);
    const time = this.time(t);
    if (time < 1000) { this.drawTunnel(time, surface); smear(surface, ...this.centre()); }
    if (this.showCredits) { blendPicture(surface, 512, this.credits[0], 40, 100); blendPicture(surface, 512, this.credits[1], 0, 180); }
  }
}
