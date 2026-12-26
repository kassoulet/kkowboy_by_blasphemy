// scenes/blob.js - script slot 6 (render 0x2bc50, frames 2154-2543): four metaballs with a rippled surface, shown as a stack of glowing
// contour lines. A 26^3 grid holds the field; each slice of it along two axes is traced with marching squares and the outlines are
// drawn as Catmull-Rom curves over kkbback.png, with the kkbtop.png / kkbbot.png captions blended on top.
// x87: the whole part runs at CW 0xb3f (64-bit precision, round up); it never calls 0x3d000.
import * as E from '../fpu64.js';
import { EPS, less32, trunc48, up32 } from '../round.js';
import { Curves64 } from '../curve64.js';
import { multiply, rotateX, rotateY, rotationZ, scale, transform, translate } from '../three/matrix64.js';
import { expandBackground, gradient64, pow64 } from './glenz.js';
const r = x => E.ext(x), UP = 2, f32 = x => E.toF32(x, UP), mul = (a, b) => E.mul(a, b, UP), add = (a, b) => E.add(a, b, UP), sub = (a, b) => E.sub(a, b, UP);
const N = 26, STEP = Math.fround(2 / 26), at = (i, j, l) => (i * N + j) * N + l;
const coord = i => f32(add(mul(r(i), r(STEP)), r(-1)));
// marching squares, cell corners numbered 1 (i, j), 2 (i+1, j), 4 (i, j+1), 8 (i+1, j+1) (0x1061f8): the edges each line joins.
// Edge 0: from (i, j) along j; 1: from (i, j) along i; 2: edge 0 of cell i+1; 3: edge 1 of cell j+1
const CASES = [[], [0, 1], [1, 2], [0, 2], [0, 3], [1, 3], [0, 1, 2, 3], [2, 3], [2, 3], [0, 1, 2, 3], [1, 3], [0, 3], [0, 2], [1, 2], [0, 1], []];
// flash cues: position -> strength (all decay at 0.03)
const FLASH = new Map([[0x1134, 0.27], [0x1334, 0.27], ...[0x1012, 0x1022, 0x1122, 0x1212, 0x1222, 0x1312, 0x1322].map(p => [p, 0.3]),
  ...[0x1018, 0x1028, 0x103a, 0x1118, 0x1128, 0x113a, 0x1220, 0x1228, 0x123a, 0x1318, 0x1328, 0x133a].map(p => [p, 1])]);

// ripple (load 0x2ba60, round to nearest): (cos 19y + cos 19x + cos 19z) / 3 at every grid point
function rippleTable() {
  const G = new Float32Array(N * N * N), cos = Array.from({ length: N }, (_, i) => E.cos(E.mul(r(E.toF32(E.add(E.mul(r(i), r(STEP), 0), r(-1), 0), 0)), r(19), 0)));
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (let l = 0; l < N; l++)
    G[at(i, j, l)] = E.toF32(E.mul(E.add(E.add(cos[j], cos[i], 0), cos[l], 0), r(0.3333333333333333), 0), 0);
  return G;
}
// sprite (its file already holds premultiplied colours) over dst (0x36db0 / 0x37588): dst * (255 - a) / 256 + src. The products go through x + 1.5 * 2^60 rounded up, so
// blue is rounded up and red and green down.
// skipClear: transparent pixels stay untouched (slot 8's run-length drawer 0x372c0); the drawer of slots 6 and 7 blends them too (d * 255 / 256)
export function blendPicture(dst, W, png, x, y, skipClear = false) {
  const p = png.pixels;
  for (let row = 0; row < png.height; row++) for (let i = 0; i < png.width; i++) {
    const s = 4 * (row * png.width + i); if (skipClear && !p[s + 3]) continue;
    const k = 255 - p[s + 3], q = (y + row) * W + x + i, d = dst[q];
    const src = p[s] << 16 | p[s + 1] << 8 | p[s + 2];
    const back = (((d >>> 16) & 255) * k >> 8) << 16 | (((d >>> 8) & 255) * k >> 8) << 8 | ((d & 255) * k + 255) >> 8;
    dst[q] = (back + src) & 0xffffff;
  }
}

export class BlobScene {
  constructor(background, top, bottom) {
    this.background = expandBackground(background, new Uint32Array(512 * 256)); this.top = top; this.bottom = bottom;
    this.ripple = rippleTable(); this.field = new Float32Array(N * N * N).fill(-1);   // the grid's faces stay at -1: contours always close
    this.coords = Array.from({ length: N }, (_, i) => coord(i)); this.curves = new Curves64();
    const Q = gradient64(new Uint8Array(768), [0, 0, 0], [195, 225, 255], 0, 256, UP);
    this.palette = Uint32Array.from({ length: 256 }, (_, k) => Q[3 * k] << 16 | Q[3 * k + 1] << 8 | Q[3 * k + 2]);
    // crossing points: edge 0 and edge 1 of every cell corner, with the two neighbours on the contour
    this.points = Array.from({ length: 2 * N * N }, () => ({ x: 0, y: 0, size: 0, link: [null, null] }));
  }
  setup(t0) {
    this.t0 = t0; this.curves.setup(2); this.curves.setPalette(this.palette); this.flashTime = 0; this.flashRate = 0; this.flashAmp = 0;
    this.firstA = 0; this.cutA = 0; this.firstB = 0;   // slices drawn: firstA .. 25 - cutA along axis l, firstB .. 25 along axis j
  }
  // flashes, and the wipes: from 0x1128 the l slices go away one per music row, from 0x113a they come back, from 0x1238 all slices go
  event(pos, time) {
    if (FLASH.has(pos)) { this.flashTime = f32(r(time)); this.flashRate = Math.fround(0.03); this.flashAmp = Math.fround(FLASH.get(pos)); }
    if (pos >= 0x1128 && pos < 0x113a) this.firstA++;
    if (pos === 0x113a) { this.firstA = 0; this.cutA = N; }
    if (pos > 0x113a && pos < 0x1228) this.cutA = Math.max(0, this.cutA - 1);
    if (pos >= 0x1238) this.firstB++;
    if (pos >= 0x123a) this.cutA++;
  }
  // field at the inner grid points: base + sum over the balls of (1 - d)^4 * (1 + depth * ripple), d = |2 (p - ball)|^2 <= 1
  computeField(balls, base, depth) {
    const F = this.field, G = this.ripple, sq = balls.map(b => b.map(c => this.coords.map(x => { const d = mul(sub(r(x), r(c)), r(2)); return mul(d, d); })));
    const sx = sq.map(s => s[0].map(f32)), near = new Float64Array(balls.length);
    for (let i = 1; i < N - 1; i++) for (let j = 1; j < N - 1; j++) {
      for (let b = 0; b < balls.length; b++) near[b] = sx[b][i] <= 1 ? f32(add(sq[b][1][j], r(sx[b][i]))) : 2;
      for (let l = 1; l < N - 1; l++) {
        const p = at(i, j, l); let v = base;
        for (let b = 0; b < balls.length; b++) {
          if (near[b] > 1) continue;
          const s = sq[b][2][l].h + near[b]; if (s > 1.000001) continue;   // well outside the ball
          const ds = up32(s, s * EPS), d = ds === ds ? ds : f32(add(sq[b][2][l], r(near[b]))); if (d > 1) continue;
          const u = 1 - d, u4 = u * u * (u * u), part = (depth * G[p] + 1) * u4, quick = up32(part + v, ((Math.abs(depth * G[p]) + 1) * u4 + Math.abs(v)) * EPS);
          if (quick === quick) { v = quick; continue; }
          let w = sub(r(1), r(d)); w = mul(w, w); w = mul(w, w);
          v = f32(add(mul(add(mul(r(depth), r(G[p])), r(1)), w), r(v)));
        }
        F[p] = v;
      }
    }
  }
  // crossing point (x, y, z in grid units) -> screen (0x3ae50 + perspective) and line size 120^2 / z^2
  place(P, M, x, y, z) {
    const q = this.q ||= [0, 0, 0]; transform(M, x, y, z, UP, q);
    const inv = 1 / q[2], a = 250 * q[0] * inv, b = 250 * q[1] * inv, size = 14400 / (q[2] * q[2]);
    P.x = up32(a + 256, (Math.abs(a) + 256) * EPS); P.y = up32(128 - b, (Math.abs(b) + 128) * EPS); P.size = up32(size, size * EPS);
    if (P.x === P.x && P.y === P.y && P.size === P.size) return;
    const iz = E.div(r(1), r(q[2]), UP);
    P.x = f32(add(mul(mul(r(250), r(q[0])), iz), r(256))); P.y = f32(sub(r(128), mul(mul(r(250), r(q[1])), iz)));
    P.size = f32(E.div(r(14400), mul(r(q[2]), r(q[2])), UP));
  }
  // one slice (0x2b210): index(i, j) = field index of corner (i, j), point(i, j) = its position in the grid
  slice(surface, M, index, point) {
    const F = this.field, pts = this.points, lines = [], cross = (a, b, n) => { const d = Math.abs(a - b), c = a / (a - b), q = up32(c + n, (Math.abs(c) + n) * EPS); return q === q && d > 0 ? q : crossExact(a, b, n); };
    const crossExact = (a, b, n) => f32(add(E.div(r(a), sub(r(a), r(b)), UP), r(n)));
    for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) {
      const a = F[index(i, j)], b = F[index(i + 1, j)], c = F[index(i, j + 1)], d = F[index(i + 1, j + 1)], k = 2 * (i * N + j);
      if ((a > 0) !== (b > 0)) this.place(pts[k + 1], M, ...point(cross(a, b, i), j));
      if ((a > 0) !== (c > 0)) this.place(pts[k], M, ...point(i, cross(a, c, j)));
      // the two cells sharing an edge fill different sides of its link
      const edge = [[pts[k], 1], [pts[k + 1], 1], [pts[k + 2 * N], 0], [pts[k + 3], 0]], cs = CASES[(a > 0) | (b > 0) << 1 | (c > 0) << 2 | (d > 0) << 3];
      for (let e = 0; e < cs.length; e += 2) { const [P, sp] = edge[cs[e]], [Q, sq] = edge[cs[e + 1]]; lines.push([P, sp, Q, sq]); P.link[sp] = Q; Q.link[sq] = P; }
    }
    for (const [P, sp, Q, sq] of lines) this.outline(surface, P.link[sp ^ 1], P, Q, Q.link[sq ^ 1]);
  }
  // curve from P to Q (0x2af00): Catmull-Rom tangents scaled to the chord's length, brightness from size * length
  outline(surface, before, P, Q, after) {
    const diff = (a, b) => ({ x: less32(a.x, b.x), y: less32(a.y, b.y) }), quick = v => Math.sqrt(v.y * v.y + v.x * v.x), norm = v => E.sqrt(add(mul(r(v.y), r(v.y)), mul(r(v.x), r(v.x))), UP);
    const half = v => ({ x: v.x / 2, y: v.y / 2 }), chord = diff(Q, P), rough = quick(chord), near = up32(rough, rough * EPS), len = near === near ? near : f32(norm(chord)); if (len < 1) return;
    const fit = v => {
      const f = len / quick(v), x = up32(f * v.x, Math.abs(f * v.x) * EPS), y = up32(f * v.y, Math.abs(f * v.y) * EPS); if (x === x && y === y) return { x, y };
      const k = E.div(r(len), norm(v), UP); return { x: f32(mul(k, r(v.x))), y: f32(mul(k, r(v.y))) }; };
    const t0 = fit(half(diff(Q, before))), t1 = fit(half(diff(after, P)));
    const level = p => this.curves.log[Math.min(255, Math.floor(len * p.size))];   // an exact product, never negative
    this.curves.segment(surface, 512, 256, 512, P, t0, level(P), Q, t1, level(Q));
  }
  render(t, surface) {
    surface.set(this.background);
    const tl = E.toF64(sub(r(t), r(this.t0)), UP), tau = tl * 2;
    const flash = mul(r(pow64(0.5, mul(sub(r(t), r(this.flashTime)), r(this.flashRate)), UP)), r(this.flashAmp)), fifth = mul(flash, r(0.2));
    const base = f32(add(fifth, r(-0.3))), depth = f32(add(mul(flash, r(0.6)), r(0.4))), A = r(f32(add(fifth, r(0.3))));
    const s = k => f32(mul(E.sin(mul(r(tau), r(k))), A)), c = k => f32(mul(E.cos(mul(r(tau), r(k))), A));
    this.computeField([[s(0.01), c(0.008), s(0.002)], [s(0.008), c(0.014), c(0.003)], [s(0.009), c(0.012), s(0.006)], [s(0.003), c(0.007), c(0.005)]], base, depth);
    const angle = k => f32(mul(r(tl), r(k))), Q = Math.fround(Math.PI / 4);
    const M = multiply(translate(-13, -13, -13), [rotateX(Q, UP), rotateY(Q, UP), rotationZ(Q, UP), rotateY(angle(0.002), UP), rotationZ(angle(0.0002), UP),
      translate(-42, 0, 120)].reduce((m, R) => multiply(m, R, UP), scale(7)), UP);
    this.matrix = M;
    for (let l = this.firstA; l < N - this.cutA; l++) this.slice(surface, M, (i, j) => at(i, j, l), (x, y) => [x, y, l]);
    for (let j = this.firstB; j < N; j++) this.slice(surface, M, (i, l) => at(i, j, l), (x, z) => [x, j, z]);
    blendPicture(surface, 512, this.top, 0, 0); blendPicture(surface, 512, this.bottom, 512 - this.bottom.width, 256 - this.bottom.height);
  }
}
