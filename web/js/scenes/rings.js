// scenes/rings.js - script slot 9 (render 0x28530, frames 3796 on): twenty ring segments that grow, shrink and turn at random speeds round a
// wire figure, and four words at the bottom that light up on music cues. Ported so far: the part's state (setup 0x27fb0 / 0x27450, event
// 0x28a30, the ring motion at the start of 0x27780, the words' opacity 0x289d1) the segments' meshes (0x26830), and
// their drawing (camera, sort order, drawer 0x45900). Left: the wire figure, the lines and the words.
// x87: 64-bit precision; the part's setup and its first frame run at round to nearest (setup resets the FPU), every later frame at round
// up (CW 0xb3f, loaded by the first face drawer).
import * as E from '../fpu64.js';
import { pow64, gradient64, projection, cameraSpace, project, frontFaces, outcode, clipPolygon } from './glenz.js';
import { gradient, fixed } from './amokk.js';
import { multiply, rotateX, rotateY, rotationZ, translate } from '../three/matrix64.js';
let rounding = 0;   // 0 nearest, 2 up: set at the start of setup, event, advance and opacity
const r = x => E.ext(x), add = (a, b) => E.add(a, b, rounding), sub = (a, b) => E.sub(a, b, rounding), mul = (a, b) => E.mul(a, b, rounding);
const f64 = x => E.toF64(x, rounding), f32 = x => E.toF32(x, rounding), F = Math.fround;

// Watcom rand() (0x50b98): 15 bits of a linear congruential generator. The part seeds it with time ^ 0x5ddfd14 when it starts: SEED is the
// captured run's value, another start of the original gives other rings.
export const SEED = 0x3698ea64;
export class Random {
  constructor(seed) { this.state = seed >>> 0; }
  next() { this.state = (Math.imul(this.state, 0x41c64e6d) + 0x3039) >>> 0; return (this.state >>> 16) & 0x7fff; }
}

const RINGS = 20, QUARTER_PI = 0.7853981633974483, FULL = F(3.769911289215088);   // FULL: 1.2 pi, the length a growing ring is measured against
// ranges of the random values, per unit of rand() (float32 constants 0x101cbc-0x101cd0)
const ANGLE = F(0.000191753454), SPEED = F(6.10370208e-8), LENGTH = F(0.0000479383634), GROWTH = F(9.15555276e-8), RADIUS = F(0.00372325815), WIDTH = F(0.000183111057);
// rows on which a word is toggled: every eighth row, from 2, of patterns 0x1a-0x1c; on RETARGET rows the rings change as well
export const WORD_ROWS = [0x1a, 0x1b, 0x1c].flatMap(p => [0x02, 0x0a, 0x12, 0x1a, 0x22, 0x2a, 0x32, 0x3a].map(row => p << 8 | row));
const RETARGET = [0x1a0a, 0x1a2a, 0x1b0a, 0x1b2a];

export class RingsState {
  constructor(seed = SEED) { this.seed = seed; }
  setup(t0) {
    rounding = this.rounding = 0;
    const rnd = this.random = new Random(this.seed), scaled = k => mul(r(rnd.next()), r(k)), odd = () => rnd.next() & 1;
    this.t0 = t0; this.last = t0;
    // ring: from / to = angles of its two ends, vFrom / vTo = their speeds, inner / outer radius, height of its position
    this.rings = Array.from({ length: RINGS }, (_, i) => {
      const from = f64(scaled(ANGLE)); let vFrom = f64(add(scaled(SPEED), r(0.0056))); if (odd()) vFrom = -vFrom;
      const least = f64(add(r(from), r(QUARTER_PI))), to = f64(add(scaled(LENGTH), r(least)));
      let growth = f32(add(scaled(GROWTH), r(0.002))); if (odd()) growth = -growth;
      const vTo = f64(add(r(growth), r(vFrom))), radius = add(scaled(RADIUS), r(12)), inner = f64(radius), edge = f64(add(radius, r(20)));
      return { from, to, vFrom, vTo, inner, outer: f64(add(scaled(WIDTH), r(edge))), z: 12 * i > 59 ? 12 * i + 10 : 12 * i };
    });
    for (let i = 0; i < 10; i++) this.turnNearest();
    this.words = [0, 1, 2, 3].map(i => ({ lit: i % 2 === 0, amount: 0, time: t0 }));
  }
  // 0x276a0: the ring closest to its limit (shrinking to nothing, or growing to FULL) changes direction: the end that lags is mirrored
  // round the speed of the other
  turnNearest() {
    let best = 1e7, pick = 0;
    this.rings.forEach((g, i) => {
      const length = f32(sub(r(g.to), r(g.from))), room = f32(sub(r(FULL), r(length))), grows = g.vTo > g.vFrom, left = grows ? room : length;
      if (left < best) { best = left; pick = i; }
    });
    const g = this.rings[pick], sum = add(r(g.vTo), r(g.vFrom));
    if (sum.h + sum.l > 0) g.vFrom = f64(add(sub(r(g.vTo), r(g.vFrom)), r(g.vTo))); else g.vTo = f64(add(sub(r(g.vFrom), r(g.vTo)), r(g.vFrom)));
  }
  // 0x27620: a random ring turns the other way (speeds go through float32)
  reverseOne() { const g = this.rings[this.random.next() % RINGS], a = f32(r(g.vFrom)), b = f32(r(g.vTo)); g.vFrom = -b; g.vTo = -a; }
  event(pos, time) {
    rounding = this.rounding;
    if (WORD_ROWS.includes(pos)) {
      this.random.next();   // drawn and only looked at for its sign
      const w = this.words[this.random.next() % 4]; w.lit = !w.lit; w.amount = 0.4; w.time = time;
    }
    if (RETARGET.includes(pos)) for (let i = 0; i < 10; i++) { this.turnNearest(); this.reverseOne(); }
  }
  // once per frame; `rounding` turns to up after the first one
  advance(t) {
    rounding = this.rounding; this.rounding = 2;
    const dt = sub(r(t), r(this.last)); this.last = t;
    for (const g of this.rings) { g.from = f64(add(mul(r(g.vFrom), dt), r(g.from))); g.to = f64(add(mul(dt, r(g.vTo)), r(g.to))); }
  }
  // opacity of word i: 1 when lit, otherwise 0.2 + 0.4 * 0.5^((t - time) * 0.1)
  opacity(i, t) {
    const w = this.words[i]; if (w.lit) return 1; rounding = 2;
    return f32(add(mul(r(pow64(0.5, mul(sub(r(t), r(w.time)), r(0.1)), rounding)), r(w.amount)), r(0.2)));
  }
}

// mesh of one ring segment (0x26830), rebuilt every frame: a bar of rectangular section (inner..outer radius, 0..height) bent from angle 0
// to `span`, in steps of 0.1257 with the last one cut at the end. Every step has its four corners twice, once for the flat top and bottom
// (brightness 220) and once for the curved sides (brightness from the direction they face, `start` = the segment's turn); a cap at each end.
// Returns { count, positions, brightness, faces: [[a, b, c, d], ...] }; closed (span of a full turn): no caps drawn.
const STEP = F(0.125663713);
export function segmentMesh({ inner, outer, height, span, start, closed }, mode) {
  rounding = mode;
  const P = [], B = [], faces = [];
  if (!(span > 0)) return { count: 0, positions: P, brightness: B, faces };
  const put = (radius, c, sn, z, b) => { P.push(f32(mul(r(radius), r(c))), f32(mul(r(radius), r(sn))), z); B.push(b); };
  const corners = (c, sn, bOuter, bInner) => { put(outer, c, sn, 0, bOuter); put(inner, c, sn, 0, bInner); put(inner, c, sn, height, bInner); put(outer, c, sn, height, bOuter); };
  const cosine = a => f64(E.cos(r(a))), sine = a => f64(E.sin(r(a))), k = r(127), mid = r(128);
  const first = f32(sub(mid, mul(E.sin(r(start)), k))); corners(1, 0, first, first);
  const limit = add(r(span), r(-0.0001)); let angle = 0;
  const step = () => {
    const c = cosine(angle), sn = sine(angle), side = mul(E.cos(add(r(angle), r(start))), k);
    corners(c, sn, 220, 220); corners(c, sn, f32(sub(mid, side)), f32(add(side, mid)));
  };
  while (limit.h + limit.l > angle) { step(); angle = f32(add(r(angle), r(STEP))); }
  const reach = add(r(span), r(STEP)); if (reach.h + reach.l > angle) { angle = span; step(); }
  const last = f32(add(mul(E.sin(add(r(angle), r(start))), k), mid)); corners(cosine(angle), sine(angle), last, last);
  const n = B.length;
  if (!closed) faces.push([0, 1, 2, 3]);
  for (let j = 4; j < n - 12; j += 8) faces.push([j + 3, j + 2, j + 10, j + 11], [j + 1, j, j + 8, j + 9], [j + 6, j + 5, j + 13, j + 14], [j + 4, j + 7, j + 15, j + 12]);
  if (!closed) faces.push([n - 3, n - 4, n - 1, n - 2]);
  return { count: n, positions: P, brightness: B, faces };
}
// the segment of a ring as the render passes it: float32 values, span limited to a full turn
const TURN = 6.283185307179586;
export function ringSegment(g, mode) {
  rounding = mode;
  const start = f32(r(g.from)), length = f32(sub(r(f32(r(g.to))), r(start))), span = length > 0 ? Math.min(length, TURN) : 0;
  return { inner: f32(r(g.inner)), outer: f32(r(g.outer)), height: 7, span: f32(r(span)), start, closed: !(f32(r(span)) < TURN) };
}

// camera (0x28585): a slow swing round y, a fixed tilt, a slow roll, 60 units away
export function ringsView(tl, mode) {
  rounding = mode;
  const swing = f32(mul(E.cos(mul(r(tl), r(0.002))), r(0.8))), roll = f32(mul(r(tl), r(0.0003523)));
  return multiply(multiply(multiply(rotationZ(roll, mode), rotateX(F(0.4), mode), mode), rotateY(swing, mode), mode), translate(0, 0, 60), mode);
}
const SCALE_X = 1.21875, SCALE_Y = 2.4375, DEPTH_SCALE = 2;   // 4096 / 2048
// the rings' polygons in drawing order. They are not sorted by distance: the part gives every face its own depth (0x28860), the highest of its
// points along the rings' axis, and the highest are drawn first: { ring, face, sp: [x0, y0, ...], shade: [...] }
export function ringDrawList(state, view, mode) {
  const buckets = new Map(), VS = projection(view, SCALE_X, SCALE_Y, mode);
  state.rings.forEach((g, ring) => {
    const seg = ringSegment(g, mode), mesh = segmentMesh(seg, mode); if (!mesh.count) return;
    const local = rotationZ(seg.start, mode); local[14] = g.z;   // turned to its start angle and moved along z
    const cs = cameraSpace(multiply(local, VS, mode), mesh.positions, new Float32Array(3 * mesh.count), mode), sp = project(cs, new Float32Array(2 * mesh.count), 256, 128, 255.5, 127.5, mode);
    for (const f of frontFaces(cs, mesh.faces.flat(), mode)) {
      const vi = mesh.faces[f], codes = vi.map(v => outcode(cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]));
      if (codes.reduce((a, b) => a & b)) continue;
      let pc = vi.map(v => [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2], mesh.brightness[v]]), ps;
      if (codes.some(c => c)) {
        pc = clipPolygon(pc, 0, mode, true); if (!pc) continue;
        ps = [...project(Float32Array.from(pc.flatMap(q => q.slice(0, 3))), new Float32Array(2 * pc.length), 256, 128, 255.5, 127.5, mode)];
      } else ps = vi.flatMap(v => [sp[2 * v], sp[2 * v + 1]]);
      rounding = mode;
      const at = 4095 - DEPTH_SCALE * Math.trunc(Math.max(...vi.map(v => mesh.positions[3 * v + 2])) + g.z);
      if (at < 0 || at >= 4096) continue;
      if (!buckets.has(at)) buckets.set(at, []);
      buckets.get(at).push({ ring, face: f, sp: ps, shade: pc.map(q => q[3]) });
    }
  });
  return [...buckets.keys()].sort((a, b) => a - b).flatMap(k => buckets.get(k));
}

// palettes (load 0x279d0): odd rings orange to yellow, even rings dark grey
export function ringPalettes() {
  const orange = new Uint8Array(768), grey = new Uint8Array(768), pack = Q => Uint32Array.from({ length: 256 }, (_, i) => (Q[3 * i] << 16 | Q[3 * i + 1] << 8 | Q[3 * i + 2]) & (i < 255 ? 0xfefeff : 0xffffff));   // 0x368f0 on 255 entries
  gradient64(orange, [51, 34, 1], [255, 181, 9], 0, 192, 0); gradient64(orange, [255, 181, 9], [255, 206, 59], 192, 52, 0); gradient64(orange, [255, 206, 59], [255, 231, 109], 244, 12, 0);
  gradient64(grey, [12, 12, 12], [22, 22, 22], 0, 180, 0); gradient64(grey, [22, 22, 22], [50, 50, 50], 180, 76, 0);
  return [pack(grey), pack(orange)];
}
// Gouraud polygon 0x45900: the shade runs linearly along each edge and across the row (one gradient for the polygon, from its first three
// points), in 32.32 fixed point; its integer part picks the palette colour. rcBefore: rounding in force when the drawer starts.
export function drawShaded(surface, pitch, sp, shade, palette, rcBefore) {
  const n = shade.length, X = i => sp[2 * i], Y = i => sp[2 * i + 1], B = i => shade[i];
  rounding = rcBefore;
  const area = f64(sub(mul(sub(r(Y(1)), r(Y(2))), sub(r(X(0)), r(X(2)))), mul(sub(r(X(1)), r(X(2))), sub(r(Y(0)), r(Y(2)))))); if (area === 0) return false;
  const inv = f64(E.div(r(1), r(area), rounding)); rounding = 2;
  const across = r(f32(mul(sub(mul(sub(r(Y(1)), r(Y(2))), sub(r(B(0)), r(B(2)))), mul(sub(r(B(1)), r(B(2))), sub(r(Y(0)), r(Y(2))))), r(inv)))), [dI, dF] = gradient(X, Y, B, inv);
  let top = 0, bottom = 0; for (let i = 1; i < n; i++) { if (Y(i) < Y(top)) top = i; else if (Y(i) > Y(bottom)) bottom = i; }
  const along = (W, a, b) => {
    const slope = f32(E.div(sub(r(W(b)), r(W(a))), sub(r(Y(b)), r(Y(a))), 2));
    return [f32(add(mul(sub(r(Math.ceil(Y(a))), r(Y(a))), r(slope)), r(W(a)))), slope];
  };
  let row = Math.ceil(Y(top)) * pitch, li = top, ri = top, lh = 0, rh = 0, lx, ls, b, bs, rx, rs;
  for (;;) {
    while (lh <= 0) { if (li === bottom) return true; const a = li; li = (li + 1) % n; lh = Math.ceil(Y(li)) - Math.ceil(Y(a)); if (lh > 0) { [lx, ls] = along(X, a, li); [b, bs] = along(B, a, li); } }
    while (rh <= 0) { if (ri === bottom) return true; const a = ri; ri = (ri + n - 1) % n; rh = Math.ceil(Y(ri)) - Math.ceil(Y(a)); if (rh > 0) [rx, rs] = along(X, a, ri); }
    const rows = Math.min(lh, rh); lh -= rows; rh -= rows;
    for (let k = 0; k < rows; k++, row += pitch) {
      const from = Math.ceil(lx), to = Math.ceil(rx);
      if (to > from) {
        let [I, frac] = fixed(add(mul(sub(r(from), r(lx)), across), r(b)));
        for (let q = row + from, e = row + to; q < e; q++) { surface[q] = palette[I]; frac += dF; I += dI; if (frac >= 4294967296) { frac -= 4294967296; I++; } I &= 255; }
      }
      lx = f32(add(r(lx), r(ls))); rx = f32(add(r(rx), r(rs))); b = f32(add(r(b), r(bs)));
    }
  }
}
