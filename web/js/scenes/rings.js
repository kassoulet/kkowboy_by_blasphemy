// scenes/rings.js - script slot 9 (render 0x28530, frames 3796-4146): twenty ring segments that grow, shrink and turn at random speeds inside a
// spinning tube of glowing lines, a wire cylinder behind them, and four words across the picture that light up on music cues. The part's state is
// setup 0x27fb0 / 0x27450, event 0x28a30 and the ring motion at the start of 0x27780; the meshes are made by 0x26830.
// x87: 64-bit precision; the part's setup and its first frame run at round to nearest (setup resets the FPU), every later frame at round
// up (CW 0xb3f, loaded by the first face drawer).
import * as E from '../fpu64.js';
import { pow64, gradient64, projection, cameraSpace, project, frontFaces, clipPolygon } from './glenz.js';
import { fixed, gradient, outcodes } from './amokk.js';
import { EPS, plus32, slopeUp, startUp, store32 } from '../round.js';
import { blendPicture } from './blob.js';
import { Curves64 } from '../curve64.js';
import { drawLineAdditive, lineTable } from '../line.js';
import { multiply, rotateX, rotateY, rotationZ, transform, translate } from '../three/matrix64.js';
import { CLOCK, Random } from '../random.js';
let rounding = 0;   // 0 nearest, 2 up: set at the start of setup, event, advance and opacity
const r = x => E.ext(x), add = (a, b) => E.add(a, b, rounding), sub = (a, b) => E.sub(a, b, rounding), mul = (a, b) => E.mul(a, b, rounding);
const f64 = x => E.toF64(x, rounding), f32 = x => E.toF32(x, rounding), F = Math.fround;

const SEED = CLOCK ^ 0x5ddfd14;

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
// sines and cosines as doubles, kept: every segment uses the same angles, multiples of STEP and its own end
const COSINES = [new Map(), new Map(), new Map()], SINES = [new Map(), new Map(), new Map()];
const turned = (tables, a, f) => { const T = tables[rounding]; let v = T.get(a); if (v === undefined) { if (T.size > 500) T.clear(); T.set(a, v = f64(f(r(a)))); } return v; };
export function segmentMesh({ inner, outer, height, span, start, closed }, mode) {
  rounding = mode;
  const P = [], B = [], faces = [];
  if (!(span > 0)) return { count: 0, positions: P, brightness: B, faces };
  const times = (a, b) => { const p = a * b, q = store32(p, Math.abs(p) * EPS, mode); return q === q ? q : f32(mul(r(a), r(b))); };
  const put = (radius, c, sn, z, b) => { P.push(times(radius, c), times(radius, sn), z); B.push(b); };
  const corners = (c, sn, bOuter, bInner) => { put(outer, c, sn, 0, bOuter); put(inner, c, sn, 0, bInner); put(inner, c, sn, height, bInner); put(outer, c, sn, height, bOuter); };
  const cosine = a => turned(COSINES, a, E.cos), sine = a => turned(SINES, a, E.sin), k = r(127), mid = r(128);
  const first = f32(sub(mid, mul(E.sin(r(start)), k))); corners(1, 0, first, first);
  const limit = add(r(span), r(-0.0001)); let angle = 0;
  const step = () => {
    const c = cosine(angle), sn = sine(angle), s = Math.cos(angle + start) * 127, low = store32(128 - s, 1e-12, mode), high = store32(s + 128, 1e-12, mode);   // the sum and the cosine are good to about 1e-14
    if (low === low && high === high) { corners(c, sn, 220, 220); corners(c, sn, low, high); return; }
    const side = mul(E.cos(add(r(angle), r(start))), k);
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
// faces of one mesh (0x3b9f0: transform, back-face test, clipping), given to add(face, screen points, shades, edge mask)
function meshFaces(mesh, local, VS, mode, add) {
  const cs = cameraSpace(multiply(local, VS, mode), mesh.positions, new Float32Array(3 * mesh.count), mode), sp = project(cs, new Float32Array(2 * mesh.count), 256, 128, 255.5, 127.5, mode);
  const shaded = !mesh.masks, codes = outcodes(cs);
  for (const f of shaded ? frontFaces(cs, mesh.faces.flat(), mode) : mesh.faces.keys()) {   // the wire mesh is two-sided
    const vi = mesh.faces[f], [a, b, c, d] = vi, A = codes[a], B = codes[b], C = codes[c], D = codes[d];
    if (A & B & C & D) continue;
    if (!(A | B | C | D)) {
      const y = mesh.brightness; add(f, [sp[2 * a], sp[2 * a + 1], sp[2 * b], sp[2 * b + 1], sp[2 * c], sp[2 * c + 1], sp[2 * d], sp[2 * d + 1]], shaded ? [y[a], y[b], y[c], y[d]] : null, shaded ? 0 : mesh.masks[f]); continue;
    }
    let pc = vi.map(v => shaded ? [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2], mesh.brightness[v]] : [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]]), mask = shaded ? 0 : mesh.masks[f], ps;
    pc = clipPolygon(pc, mask, mode, shaded); if (!pc) continue; mask = pc.mask;
    ps = [...project(Float32Array.from(pc.flatMap(q => q.slice(0, 3))), new Float32Array(2 * pc.length), 256, 128, 255.5, 127.5, mode)];
    add(f, ps, shaded ? pc.map(q => q[3]) : null, mask);
  }
}
const put = (buckets, at, item) => { if (at < 0 || at >= 4096) return; if (!buckets.has(at)) buckets.set(at, []); buckets.get(at).push(item); };
const inOrder = buckets => [...buckets.keys()].sort((a, b) => a - b).flatMap(k => buckets.get(k));
// the rings' polygons in drawing order. They are not sorted by distance: the part gives every face its own depth (0x28860), the highest of its
// points along the rings' axis, and the highest are drawn first: { ring, face, sp: [x0, y0, ...], shade: [...] }
export function ringDrawList(state, view, mode, buckets = new Map()) {
  const VS = projection(view, SCALE_X, SCALE_Y, mode);
  state.rings.forEach((g, ring) => {
    const seg = ringSegment(g, mode), mesh = segmentMesh(seg, mode); if (!mesh.count) return;
    const local = rotationZ(seg.start, mode); local[14] = g.z;   // turned to its start angle and moved along z
    meshFaces(mesh, local, VS, mode, (face, sp, shade) =>
      put(buckets, 4095 - DEPTH_SCALE * Math.trunc(Math.max(...mesh.faces[face].map(v => mesh.positions[3 * v + 2])) + g.z), { ring, face, sp, shade }));
  });
  return inOrder(buckets);
}

// the wire cylinder (0x7421d0, made at load): a full-turn segment, radii 10 and 200, 800 high, without its inner wall. mask: bit c = edge
// c -> c+1 is drawn by this face; with the threshold of this part every edge is, by the first of the two faces that share it (0x3d3b0)
const CYLINDER_Z = 60;
export function wireCylinder() {
  const mesh = segmentMesh({ inner: 10, outer: 200, height: 800, span: F(TURN), start: 0, closed: true }, 0), P = mesh.positions, first = [], owner = new Map();
  mesh.faces = mesh.faces.filter((_, i) => i % 4 !== 2);
  for (let i = 0; i < mesh.count; i++) {   // points closer than 0.001 are the same corner (0x3dbd0)
    let j = 0; while (j < i && [0, 1, 2].reduce((d, c) => d + (P[3 * i + c] - P[3 * j + c]) ** 2, 0) > 1e-6) j++;
    first.push(j);
  }
  mesh.masks = mesh.faces.map(f => f.reduce((mask, v, c) => {
    const a = first[v], b = first[f[(c + 1) % 4]], key = Math.min(a, b) * mesh.count + Math.max(a, b);
    if (owner.has(key)) return mask; owner.set(key, f); return mask | 1 << c;
  }, 0));
  return mesh;
}

// the tube of lines (0x7421c8, made at load at round to nearest): 12 circles of 50 points, radius 10, at 60, 84, ... 300 and 800; a line joins
// each point to the same point of the next circle
export function tubePoints() {
  const P = []; rounding = 0;
  for (let i = 0; i < 12; i++) for (let j = 0, a = 0; j < 50; j++, a = f32(add(r(a), r(STEP)))) P.push(f32(mul(E.cos(r(a)), r(10))), f32(mul(E.sin(r(a)), r(10))), i < 11 ? 60 + 24 * i : 800);
  return P;
}
// 0x266d0: the lines, sorted like the faces by their place along the axis (mean of the two ends): { line, p, q }
export function tubeDrawList(points, view, mode, buckets) {
  const VS = projection(view, SCALE_X, SCALE_Y, mode), cs = cameraSpace(VS, points, new Float32Array(points.length), mode), sp = project(cs, new Float32Array(points.length / 3 * 2), 256, 128, 255.5, 127.5, mode);
  const point = i => ({ x: sp[2 * i], y: sp[2 * i + 1] });
  for (let i = 0; i < 550; i++) {
    put(buckets, 4095 - DEPTH_SCALE * (points[3 * i + 2] + points[3 * (i + 50) + 2]) / 2, { line: i, p: point(i), q: point(i + 50) });
  }
}

// a word (0x372c0) at opacity a: background * T1[255 - alpha] / 256 + T2[colour], T1[i] = trunc(i * a + (1 - a) * 255), T2[c] = trunc(c * a); the
// background's blue is rounded up, green and red down (see blendPicture). Transparent pixels are skipped.
export function blendWord(surface, W, png, x0, y0, a, mode) {
  if (a === 1) return blendPicture(surface, W, png, x0, y0, true);
  rounding = mode;
  const keep = mul(sub(r(1), r(a)), r(255)), T1 = new Uint8Array(256), T2 = new Uint8Array(256), p = png.pixels;
  for (let i = 0; i < 256; i++) { T1[i] = E.roundInt(add(mul(r(i), r(a)), keep), 3); T2[i] = E.roundInt(mul(r(i), r(a)), 3); }
  for (let y = 0; y < png.height; y++) for (let x = 0; x < png.width; x++) {
    const s = 4 * (y * png.width + x); if (!p[s + 3]) continue;
    const q = (y0 + y) * W + x0 + x, d = surface[q], k = T1[255 - p[s + 3]];
    const R = ((d >>> 16 & 255) * k >> 8) + T2[p[s]] & 255, G = ((d >>> 8 & 255) * k >> 8) + T2[p[s + 1]] & 255, B = ((d & 255) * k + 255 >> 8) + T2[p[s + 2]] & 255;
    surface[q] = R << 16 | G << 8 | B;
  }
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
    const slope = slopeUp(W(a), W(b), Y(a), Y(b)); return [startUp(W(a), Y(a), slope), slope];
  };
  let row = Math.ceil(Y(top)) * pitch, li = top, ri = top, lh = 0, rh = 0, lx, ls, b, bs, rx, rs;
  for (;;) {
    while (lh <= 0) { if (li === bottom) return true; const a = li; li = (li + 1) % n; lh = Math.ceil(Y(li)) - Math.ceil(Y(a)); if (lh > 0) { [lx, ls] = along(X, a, li); [b, bs] = along(B, a, li); } }
    while (rh <= 0) { if (ri === bottom) return true; const a = ri; ri = (ri + n - 1) % n; rh = Math.ceil(Y(ri)) - Math.ceil(Y(a)); if (rh > 0) [rx, rs] = along(X, a, ri); }
    const rows = Math.min(lh, rh); lh -= rows; rh -= rows;
    for (let k = 0; k < rows; k++, row += pitch) {
      const from = Math.ceil(lx), to = Math.ceil(rx);
      if (to > from) {
        const part = (from - lx) * across.h, e = (Math.abs(part) + Math.abs(b)) * EPS, first = Math.ceil((part + b - e) * 4294967296); let I, frac;
        if (first === Math.ceil((part + b + e) * 4294967296) && first >= 0) { I = Math.floor(first / 4294967296); frac = first - I * 4294967296; I &= 255; }
        else [I, frac] = fixed(add(mul(sub(r(from), r(lx)), across), r(b)));
        for (let q = row + from, e = row + to; q < e; q++) { surface[q] = palette[I]; frac += dF; I += dI; if (frac >= 4294967296) { frac -= 4294967296; I++; } I &= 255; }
      }
      lx = plus32(lx, ls); rx = plus32(rx, rs); b = plus32(b, bs);
    }
  }
}

const BACKGROUND = 0x821c48, WORD_X = 42, WORD_STEP = 96, WORD_Y = 58;
export class RingsScene {
  static resetsFpu = true;   // setup puts the FPU back to round to nearest: the first frame, its clock included, runs that way
  // words: spiral1.png .. spiral4.png decoded
  constructor(words) { this.pictures = words; this.palettes = ringPalettes(); this.cylinder = wireCylinder(); this.tube = tubePoints(); this.state = new RingsState(); this.curves = new Curves64(); }
  setup(t0) {
    this.t0 = t0; this.state.setup(t0); this.mode = 0; this.lineTable = lineTable(0.5, 0);
    this.curves.rounding = 0; this.curves.setup(2);
    const Q = gradient64(new Uint8Array(768), [0, 0, 0], [255, 255, 255], 0, 256, 0); this.curves.setPalette(Uint32Array.from({ length: 256 }, (_, i) => Q[3 * i] << 16 | Q[3 * i + 1] << 8 | Q[3 * i + 2]));
  }
  event(pos, time) { this.state.event(pos, time); }
  // everything in drawing order: lines of the tube, faces of the cylinder ({ mask }), faces of the rings ({ ring })
  drawList(t) {
    const mode = this.mode, buckets = new Map(), view = ringsView(E.toF64(E.sub(r(t), r(this.t0), mode), mode), mode), cyl = this.cylinder;
    tubeDrawList(this.tube, view, mode, buckets);
    meshFaces(cyl, translate(0, 0, CYLINDER_Z), projection(view, SCALE_X, SCALE_Y, mode), mode, (face, sp, shade, mask) =>
      put(buckets, 4095 - DEPTH_SCALE * (Math.max(...cyl.faces[face].map(v => cyl.positions[3 * v + 2])) + CYLINDER_Z), { face, sp, mask }));
    return ringDrawList(this.state, view, mode, buckets);
  }
  // one line of the tube (0x26400): straight, brightness from its length
  drawTubeLine(surface, { p, q }, mode) {
    rounding = mode;
    const d = { x: f32(sub(r(q.x), r(p.x))), y: f32(sub(r(q.y), r(p.y))) }, length = E.sqrt(add(mul(r(d.y), r(d.y)), mul(r(d.x), r(d.x))), mode);
    const level = this.curves.log[Math.max(0, Math.min(255, E.roundInt(mul(r(f32(length)), r(1.6)), 3)))];
    this.curves.rounding = mode; this.curves.segment(surface, 512, 256, 512, p, d, level, q, d, level);
  }
  // what a frame leaves for the next one, without drawing (seeking)
  follow(t) { this.state.advance(t); this.mode = 2; }
  render(t, surface) {
    surface.fill(BACKGROUND); this.state.advance(t);
    let mode = this.mode;   // the first ring face switches to round up, for good
    for (const d of this.drawList(t)) {
      if (d.p) this.drawTubeLine(surface, d, mode);
      else if (d.shade) { drawShaded(surface, 512, d.sp, d.shade, this.palettes[d.ring & 1], mode); mode = 2; }
      else for (let i = 0, k = d.sp.length, m = d.mask; m; i += 2, m >>= 1) if (m & 1) drawLineAdditive(surface, 512, 256, 512, d.sp[i], d.sp[i + 1], d.sp[(i + 2) % k], d.sp[(i + 3) % k], this.lineTable, mode);
    }
    this.mode = mode;
    this.pictures.forEach((png, i) => blendWord(surface, 512, png, WORD_X + WORD_STEP * i, WORD_Y, this.state.opacity(i, t), mode));
  }
}
