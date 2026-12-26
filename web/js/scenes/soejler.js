// scenes/soejler.js - script slot 8 (render 0x1eb10, frames 3338-3795): soejler.3ds, pillars, two rings and three mirrors seen by
// the file's own camera. Two depth-sorted passes over one 512x256 surface: first the ceiling and floor (tag01, gulv01), then the rest.
// x87: the whole slot runs at 64-bit precision, round up (CW 0xb3f, left by the previous parts' face drawers).
import { recorded } from '../timeline.js';
import * as E from '../fpu64.js';
import * as X53 from '../fpu53.js';
import { multiply } from '../three/matrix64.js';
import { load3ds } from '../three/load3ds.js';
import { bakeMesh, weld, normals } from '../three/mesh.js';
import { AnimatedCamera, AnimatedNode } from '../three/tracks.js';
import { projection, cameraSpace, project, frontFaces, clipPolygon, gradient64, shadeIndex, depthOf, placeOf } from './glenz.js';
import { envCoords, drawTextured, fixed40, copyRow, start40, outcodes, corners2 } from './amokk.js';
import { EPS, TIGHT, plus32, slopeUp, startUp, sum3Up32, sumUp32, up32 } from '../round.js';
import { blendPicture } from './blob.js';
import { fade } from '../sprite.js';
import { normaliseColumns, rotationPart } from '../three/matrix64.js';
const r = x => E.ext(x), RC = 2;
const SCALE_X = 0.859375, SCALE_Y = 1.71875, FAR = 5000;
const DEPTH_SCALE = E.toF32(E.div(r(4096), r(FAR), RC), RC), NEAR = Math.fround(0.1), W_SCALE = E.toF32(E.mul(r(NEAR), r(65535), RC), RC);
// what each object is drawn with (prepare 0x1e600): 'flat' = drawer 0x451a0, 'mip' = 0x48310 (texture coordinates of the file,
// perspective corrected), 'env' = 0x466f0 (environment coordinates from the vertex normals)
export const MATERIAL = { rundtom01: 'env', Arc01: 'env', pille01: 'mip', pill01: 'mip', pill02: 'mip', pm1: 'mip', pm2: 'mip', pm3: 'mip',
  tag01: 'flat', gulv01: 'flat', rundtom02: 'flat', Arc04: 'flat' };
const BACKDROP = ['tag01', 'gulv01'];
// frame number in the 3DS file: f32(((t - t0) + 1500) * 0.075)
export const fileFrame = (t, t0) => E.toF32(E.mul(E.add(r(E.toF64(E.sub(r(t), r(t0), RC), RC)), r(1500), RC), r(0.075), RC), RC);

export class SoejlerGeometry {
  constructor(bytes) {
    const s3 = load3ds(bytes);
    this.camera = new AnimatedCamera(s3.camera);
    this.meshes = s3.meshes.map(m => {
      const node = s3.nodes.find(n => n.name === m.name), p = bakeMesh(X53, m, node.pivot).positions, ring = weld(X53, p), n = p.length / 3;
      const N = normals(p, m.faces, ring, 3), uv = new Float32Array(2 * n), kind = MATERIAL[m.name];
      // the loader stores file coordinates as texels: u * 255, 255 - v * 255
      if (kind === 'mip') for (let i = 0; i < n; i++) { uv[2 * i] = m.uv[2 * i] * 255; uv[2 * i + 1] = (1 - m.uv[2 * i + 1]) * 255; }
      return { name: m.name, kind, backdrop: BACKDROP.includes(m.name), faces: m.faces, base: p, node: new AnimatedNode(node), vn: N.vertexNormals, fn: N.faceNormals,
        uv, cs: new Float32Array(3 * n), sp: new Float32Array(2 * n) };
    });
  }
  view(frame) { return this.camera.matrix(frame, RC); }
  // one pass, in drawing order: { mesh, face, sp: [x0, y0, ...], uv: [u0, v0, ...], z: [...] }
  drawList(frame, view, backdrop) {
    const buckets = new Map(), VS = projection(view, SCALE_X, SCALE_Y, RC);
    for (const m of this.meshes) {
      if (m.backdrop !== backdrop) continue;
      const local = m.node.matrix(frame, RC), cs = cameraSpace(multiply(local, VS, RC), m.base, m.cs, RC), uv = m.uv, faces = m.faces;
      if (m.kind === 'env') envCoords(multiply(local, view, RC), m.vn, uv, RC);
      const sp = project(cs, m.sp, 256, 128, 255.5, 127.5, RC), corner = v => [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2], uv[2 * v], uv[2 * v + 1]], codes = outcodes(cs);
      for (const f of frontFaces(cs, faces, RC)) {
        const a = faces[4 * f], b = faces[4 * f + 1], c = faces[4 * f + 2], A = codes[a], B = codes[b], K = codes[c];
        if (A & B & K) continue;
        let pc = [corner(a), corner(b), corner(c)], ps;
        if (A | B | K) {
          pc = clipPolygon(pc, 0, RC); if (!pc) continue;
          ps = [...project(Float32Array.from(pc.flatMap(p => p.slice(0, 3))), new Float32Array(2 * pc.length), 256, 128, 255.5, 127.5, RC)];
        } else ps = [sp[2 * a], sp[2 * a + 1], sp[2 * b], sp[2 * b + 1], sp[2 * c], sp[2 * c + 1]];
        const idx = placeOf(depthOf(pc[0][2], pc[1][2], pc[2][2], RC), DEPTH_SCALE, RC);
        if (idx < 0 || idx >= 4096) continue;
        if (!buckets.has(idx)) buckets.set(idx, []);
        buckets.get(idx).push({ mesh: m, face: f, sp: ps, uv: corners2(pc), z: pc.map(p => p[2]) });
      }
    }
    return [...buckets.keys()].sort((a, b) => a - b).flatMap(k => buckets.get(k));
  }
}
// perspective terms of a polygon's points (0x3cec0): w = 0.1 * 65535 / z, then u * w and v * w, all float32
export function perspective(d) {
  const times = (x, y) => { const p = x * y, q = up32(p, Math.abs(p) * EPS); return q === q ? q : f(E.mul(r(x), r(y), RC)); };
  const w = d.z.map(z => { const q = W_SCALE / z, v = up32(q, Math.abs(q) * EPS); return v === v ? v : f(E.div(r(W_SCALE), r(z), RC)); });
  return { w, uw: w.map((x, i) => times(x, d.uv[2 * i])), vw: w.map((x, i) => times(x, d.uv[2 * i + 1])) };
}

// edges of a convex polygon, top to bottom: walker +1 (left) and -1 (right). next() moves a walker to its next edge that crosses a
// row and returns { rows, x, slope }, or null at the bottom point.
const f = x => E.toF32(x, RC), sub = (a, b) => E.sub(r(a), r(b), RC), mul = (a, b) => E.mul(a, b, RC), add = (a, b) => E.add(a, b, RC);
function edges(sp) {
  const n = sp.length / 2, X = i => sp[2 * i], Y = i => sp[2 * i + 1];
  let top = 0, bottom = 0;
  for (let i = 1; i < n; i++) { if (Y(i) < Y(top)) top = i; else if (Y(i) > Y(bottom)) bottom = i; }
  const walker = dir => {
    let a = top;
    return () => {
      while (a !== bottom) {
        const b = (a + dir + n) % n, rows = Math.ceil(Y(b)) - Math.ceil(Y(a)), from = a; a = b;
        if (rows <= 0) continue;
        const slope = slopeUp(X(from), X(b), Y(from), Y(b)); return { rows, slope, x: startUp(X(from), Y(from), slope) };
      }
      return null;
    };
  };
  return { y: Math.ceil(Y(top)), left: walker(1), right: walker(-1) };
}
// flat opaque polygon 0x451a0: every row fills [ceil(left), ceil(right))
export function fillPolygon(surface, pitch, sp, colour) {
  const e = edges(sp); let row = e.y * pitch, L = null, R = null;
  for (;;) {
    if (!L && !(L = e.left())) return;
    if (!R && !(R = e.right())) return;
    const n = Math.min(L.rows, R.rows);
    let lx = L.x, rx = R.x;
    for (let k = 0; k < n; k++, row += pitch) {
      for (let p = row + Math.ceil(lx), q = row + Math.ceil(rx); p < q; p++) surface[p] = colour;
      lx = plus32(lx, L.slope); rx = plus32(rx, R.slope);
    }
    L.x = lx; R.x = rx;
    if (!(L.rows -= n)) L = null; if (!(R.rows -= n)) R = null;
  }
}

// mip chain 0x33f50 of a 128x128 picture in one 256x128 block: level 1 (128 wide) at x = 0, level 2 (64) at x = 128, level 3 (32) at
// 192, ... each texel the mean (rounded down) of four of the level before
const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8].map(level => { const size = 256 >> level; return { level, size, mask: (size - 1) * 0x101, offset: 256 - 2 * size, ratio: level < 8 ? 4 ** -(level + 1) : 0 }; });
export function mipChain(png) {
  const T = new Uint32Array(256 * 128), p = png.pixels, c = png.channels;
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) { const i = (y * 128 + x) * c; T[y * 256 + x] = p[i] << 16 | p[i + 1] << 8 | p[i + 2]; }
  for (let l = 1; l < 8; l++) { const S = LEVELS[l - 1], D = LEVELS[l];
    for (let y = 0; y < D.size; y++) for (let x = 0; x < D.size; x++) {
      const i = S.offset + 512 * y + 2 * x, q = [T[i], T[i + 1], T[i + 256], T[i + 257]], mean = s => q.reduce((a, v) => a + ((v >> s) & 255), 0) >> 2;
      T[D.offset + 256 * y + x] = mean(16) << 16 | mean(8) << 8 | mean(0);
    } }
  return T;
}
// level choice 0x48310: mean over the edges of (screen length^2 / texture length^2), first level whose threshold it reaches
export function mipLevel({ sp, uv }) {
  let near = 0, whole = true;   // in doubles, unless that is close to a threshold
  for (let i = 0, j = sp.length - 2; i < sp.length; j = i, i += 2) {
    const a = uv[i + 1] - uv[j + 1], b = uv[i] - uv[j], c = sp[i + 1] - sp[j + 1], d = sp[i] - sp[j]; if (a === 0 && b === 0) whole = false; near += (c * c + d * d) / (a * a + b * b);
  }
  if (whole) { near = 2 * near / sp.length; const l = LEVELS.find(k => near >= k.ratio); if (LEVELS.every(k => Math.abs(near - k.ratio) > 1e-6 * k.ratio)) return l; }
  const n = sp.length / 2, sq = x => mul(x, x); let sum = r(0);
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const tex = add(sq(sub(uv[2 * i + 1], uv[2 * j + 1])), sq(sub(uv[2 * i], uv[2 * j])));
    const scr = add(sq(sub(sp[2 * i + 1], sp[2 * j + 1])), sq(sub(sp[2 * i], sp[2 * j])));
    if (tex.h === 0) return scr.h === 0 ? null : LEVELS[0];   // x / 0 = infinity: finest level; 0 / 0: not drawn
    sum = add(E.div(scr, tex, RC), sum);
  }
  const ratio = f(E.div(r(f(sum)), r(n), RC));
  return LEVELS.find(l => ratio >= l.ratio);
}
// perspective-correct mapper 0x47420: w, u*w and v*w are planes over the screen; u and v are exact at the corners of blocks 8 pixels
// wide (8 rows high, fewer at an edge's end) and bilinear inside, stepped in 32.32 fixed point. Small polygons (area < 4) go to the
// affine mapper 0x46210.
const EIGHTH = r(0.125), ONE = r(1), WIDTH = 512, from = new Int32Array(8), to = new Int32Array(8);
// The start of an 8 x 8 block at (bx, y): u, v at its corner, their steps along x (du, dv) and y (duy, dvy), and the change of du, dv per row, all float32.
// `quickBlock` in doubles, NaN somewhere when that leaves a rounding open; `exactBlock` is the x87 chain. p: the planes of w, u * w, v * w as numbers
const block = new Float64Array(8);
const exactUp = x => { const q = sumUp32(x, 0); return q === q ? q : f(r(x)); };   // a double as float32
function exactBlock(p, bx, y) {
  const [wx, wy, w0, ux, uy, u0, vx, vy, v0] = p.map(r), Y0 = r(y), Y8 = r(y + 8);
  const wy0 = mul(Y0, wy), uy0 = r(f(mul(Y0, uy))), vy0 = mul(Y0, vy), wy8 = r(f(mul(Y8, wy))), uy8 = r(f(mul(Y8, uy))), vy8 = r(f(mul(Y8, vy)));
  const X0 = r(bx), X8 = r(bx + 8), over = (p, q) => r(f(mul(p, q)));
  const wA = add(mul(X0, wx), w0), uA = add(mul(X0, ux), u0), vA = add(mul(X0, vx), v0);
  const wB = add(w0, r(f(mul(X8, wx)))), uB = add(u0, r(f(mul(X8, ux)))), vB = add(v0, r(f(mul(X8, vx))));
  const wBf = r(f(wB)), uBf = r(f(uB)), vBf = r(f(vB));
  const i00 = E.div(ONE, add(wA, wy0), RC), u00 = over(r(f(add(uA, uy0))), i00), v00 = over(r(f(add(vA, vy0))), i00);
  const i10 = E.div(ONE, add(wy0, wB), RC), u10 = mul(r(f(add(uB, uy0))), i10), v10 = mul(add(vy0, vB), i10);
  const i01 = E.div(ONE, add(wA, wy8), RC), u01 = over(add(uA, uy8), i01), v01 = over(add(vA, vy8), i01);
  const i11 = E.div(ONE, add(wBf, wy8), RC), u11 = mul(add(uBf, uy8), i11), v11 = mul(add(vBf, vy8), i11);
  const eighth = (p, q) => f(mul(E.sub(p, q, RC), EIGHTH));
  const du = eighth(u10, u00), dv = eighth(v10, v00);
  const duy = r(eighth(u01, u00)), dvy = r(eighth(v01, v00)), twist = (p, q, d0) => r(f(mul(E.sub(mul(E.sub(p, q, RC), EIGHTH), r(d0), RC), EIGHTH)));
  const duu = twist(u11, u01, du), dvv = twist(v11, v01, dv);
  block[0] = f(u00); block[1] = f(v00); block[2] = du; block[3] = dv; block[4] = duy.h; block[5] = dvy.h; block[6] = duu.h; block[7] = dvv.h;
}
const { abs } = Math;
// what a row of blocks shares: the parts of the planes that depend on y
const band = { wy0: 0, uy0: 0, vy0: 0, wy8: 0, uy8: 0, vy8: 0 };
function startBand(p, y) { band.wy0 = y * p[1]; band.uy0 = exactUp(y * p[4]); band.vy0 = y * p[7]; band.wy8 = exactUp((y + 8) * p[1]); band.uy8 = exactUp((y + 8) * p[4]); band.vy8 = exactUp((y + 8) * p[7]); }
function quickBlock(p, bx) {
  const { wy0, uy0, vy0, wy8, uy8, vy8 } = band, w0 = p[2], u0 = p[5], v0 = p[8];
  const wa = bx * p[0], ua = bx * p[3], va = bx * p[6], wb = exactUp((bx + 8) * p[0]), ub = exactUp((bx + 8) * p[3]), vb = exactUp((bx + 8) * p[6]);
  const mw = abs(wa) + abs(w0), mu = abs(ua) + abs(u0), mv = abs(va) + abs(v0), nw = abs(wb) + abs(w0), nu = abs(ub) + abs(u0), nv = abs(vb) + abs(v0);
  const wA = wa + w0, uA = ua + u0, vA = va + v0, wB = w0 + wb, uB = u0 + ub, vB = v0 + vb, wBf = sumUp32(w0, wb), uBf = sumUp32(u0, ub), vBf = sumUp32(v0, vb);
  // 1 / w at the four corners, and the relative error of each
  const i00 = 1 / (wA + wy0), i10 = 1 / (wy0 + wB), i01 = 1 / (wA + wy8), i11 = 1 / (wBf + wy8);
  const e00 = ((mw + abs(wy0)) * abs(i00) + 1) * TIGHT, e10 = ((nw + abs(wy0)) * abs(i10) + 1) * TIGHT, e01 = ((mw + abs(wy8)) * abs(i01) + 1) * TIGHT, e11 = ((abs(wBf) + abs(wy8)) * abs(i11) + 1) * TIGHT;
  const pu = sum3Up32(ua, u0, uy0) * i00, pv = sum3Up32(va, v0, vy0) * i00, u00 = up32(pu, abs(pu) * e00), v00 = up32(pv, abs(pv) * e00);
  const u10 = sum3Up32(u0, ub, uy0) * i10, v10 = (vy0 + vB) * i10, eu10 = abs(u10) * e10, ev10 = (nv + abs(vy0)) * abs(i10) * TIGHT + abs(v10) * e10;
  const qu = (uA + uy8) * i01, qv = (vA + vy8) * i01, u01 = up32(qu, (mu + abs(uy8)) * abs(i01) * TIGHT + abs(qu) * e01), v01 = up32(qv, (mv + abs(vy8)) * abs(i01) * TIGHT + abs(qv) * e01);
  const u11 = (uBf + uy8) * i11, v11 = (vBf + vy8) * i11, eu11 = (abs(uBf) + abs(uy8)) * abs(i11) * TIGHT + abs(u11) * e11, ev11 = (abs(vBf) + abs(vy8)) * abs(i11) * TIGHT + abs(v11) * e11;
  const du = up32((u10 - u00) * 0.125, eu10 + (abs(u10) + abs(u00)) * TIGHT), dv = up32((v10 - v00) * 0.125, ev10 + (abs(v10) + abs(v00)) * TIGHT);
  const duy = sumUp32(u01, -u00) * 0.125, dvy = sumUp32(v01, -v00) * 0.125;
  const duu = up32(((u11 - u01) * 0.125 - du) * 0.125, eu11 + (abs(u11) + abs(u01) + abs(du)) * TIGHT), dvv = up32(((v11 - v01) * 0.125 - dv) * 0.125, ev11 + (abs(v11) + abs(v01) + abs(dv)) * TIGHT);
  block[0] = u00; block[1] = v00; block[2] = du; block[3] = dv; block[4] = duy; block[5] = dvy; block[6] = duu; block[7] = dvv;
  const all = u00 + v00 + du + dv + duy + dvy + duu + dvv; return all === all;
}
const planes = new Float64Array(9);   // dw/dx, dw/dy, w at (0, 0), then the same for u * w and v * w
export function drawPerspective(surface, pitch, d, tex, level) {
  const { sp } = d, n = sp.length / 2, X = i => sp[2 * i], Y = i => sp[2 * i + 1], P = d.plane || perspective(d), { mask, offset } = level, unit = 2 ** (32 - level.level);
  let best = -1, at = 0, area = 0, exact = false;   // the three consecutive points with the largest triangle
  const areaOf = i => E.toF64(E.sub(mul(sub(Y(i + 1), Y(i + 2)), sub(X(i), X(i + 2))), mul(sub(X(i + 1), X(i + 2)), sub(Y(i), Y(i + 2))), RC), RC);
  let loose = 1;   // size of the area's two products against the area itself
  if (n === 3) { const p = (sp[3] - sp[5]) * (sp[0] - sp[4]), q = (sp[2] - sp[4]) * (sp[1] - sp[5]); area = p - q; best = abs(area); loose = (abs(p) + abs(q)) / best; }
  if (n > 3 || !(best > 4.0001) && !(best < 3.9999) || !(loose < 2 ** 20)) { best = -1; loose = 1; exact = true; for (let i = 0; i < n - 2; i++) { const s = areaOf(i); if (abs(s) > best) { best = abs(s); area = s; at = i; } } }
  if (best < 4) { drawTextured(surface, pitch, sp, d.uv, tex, 'copy', RC, level); return; }
  const a = at, b = at + 1, c = at + 2, inv = 1 / area, y12 = Y(b) - Y(c), y02 = Y(a) - Y(c), x12 = plus32(X(b), -X(c)), x02 = plus32(X(a), -X(c));
  // plane of attribute W: [dW/dx, dW/dy, W at (0, 0)]. `kept` = differences the original reloads as float32 for dW/dy
  const plane = (W, kept, to) => {
    const d0 = W[a] - W[c], d1 = W[b] - W[c], k0 = kept & 1 ? plus32(W[a], -W[c]) : d0, k1 = kept & 2 ? plus32(W[b], -W[c]) : d1;
    const p = d0 * y12, q = d1 * y02, s = k0 * x12, t = k1 * x02, gx = (p - q) * inv, gy = (t - s) * inv;
    const dx = up32(gx, ((abs(p) + abs(q)) * abs(inv) + abs(gx) * loose) * EPS), dy = up32(gy, ((abs(s) + abs(t)) * abs(inv) + abs(gy) * loose) * EPS);
    const px = X(a) * dx, py = Y(a) * dy, z = up32(W[a] - px - py, (abs(W[a]) + abs(px) + abs(py)) * EPS);
    if (z === z) { planes[to] = dx; planes[to + 1] = dy; planes[to + 2] = z; } else exactPlane(W, kept, to);
  };
  const exactPlane = (W, kept, to) => {
    if (!exact) { area = areaOf(at); exact = true; }
    const inv = r(E.toF64(E.div(ONE, r(area), RC), RC)), minus = E.neg(inv), y12 = sub(Y(b), Y(c)), y02 = sub(Y(a), Y(c));
    const d0 = sub(W[a], W[c]), d1 = sub(W[b], W[c]), k0 = kept & 1 ? r(f(d0)) : d0, k1 = kept & 2 ? r(f(d1)) : d1;
    const dx = f(mul(E.sub(mul(d0, y12), mul(d1, y02), RC), inv)), dy = f(mul(E.sub(mul(k0, r(x12)), mul(k1, r(x02)), RC), minus));
    planes[to] = dx; planes[to + 1] = dy; planes[to + 2] = f(E.sub(E.sub(r(W[a]), mul(r(X(a)), r(dx)), RC), mul(r(Y(a)), r(dy)), RC));
  };
  plane(P.w, 0, 0); plane(P.uw, 2, 3); plane(P.vw, 3, 6);
  const e = edges(sp); let y = e.y, L = null, R = null;
  for (;;) {
    if (!L && !(L = e.left())) return;
    if (!R && !(R = e.right())) return;
    const h = Math.min(L.rows, R.rows, 8), lEnd = endOf(L, h), rEnd = endOf(R, h);
    const lMin = Math.ceil(L.slope <= 0 ? lEnd : L.x), lMax = Math.ceil(L.slope <= 0 ? L.x : lEnd), rMax = Math.ceil(R.slope >= 0 ? rEnd : R.x), rMin = Math.ceil(R.slope >= 0 ? R.x : rEnd);
    const end = Math.min(rMax + 1, WIDTH);
    for (let k = 0, xl = L.x, xr = R.x; k < h; k++) { from[k] = Math.ceil(xl); to[k] = Math.ceil(xr); xl = plus32(xl, L.slope); xr = plus32(xr, R.slope); }   // the pixels of each row
    startBand(planes, y);
    for (let bx = Math.max(lMin, 0) & ~7; bx < end; bx += 8) {
      const inside = bx > lMax && bx + 8 < rMin; let rows = h;   // up to the last row with a pixel in this block; blocks do not depend on each other
      if (!inside) while (rows && Math.min(bx + 8, to[rows - 1]) <= Math.max(bx, from[rows - 1])) rows--;
      if (!rows) continue;
      if (!quickBlock(planes, bx)) exactBlock([...planes], bx, y);
      let u = block[0], v = block[1], du = block[2], dv = block[3]; const duy = block[4], dvy = block[5], duu = block[6], dvv = block[7], stepU = start40(du, unit), stepV = start40(dv, unit);   // the step between pixels stays that of the block's first row
      for (let k = 0, row = y * pitch + bx; k < rows; k++, row += pitch) {
        const lead = inside ? 0 : Math.max(0, from[k] - bx), count = inside ? 8 : 8 - lead - Math.max(0, bx + 8 - to[k]);
        if (count > 0) copyRow(surface, row + lead, row + lead + count, lead ? firstU(lead, du, u, unit) : start40(u, unit), start40(lead ? plus32(lead * dv, v) : v, unit), stepU, stepV, tex, mask, offset);
        if (k + 1 === rows) break;
        u = plus32(u, duy); v = plus32(v, dvy); du = plus32(du, duu); dv = plus32(dv, dvv);
      }
    }
    L.x = lEnd; R.x = rEnd; y += h; if (!(L.rows -= h)) L = null; if (!(R.rows -= h)) R = null;
  }
}
const endOf = (edge, h) => plus32(h * edge.slope, edge.x);   // the edge's x, h rows further on
const firstU = (lead, du, u, unit) => {   // lead * du + u in fixed point, rounded up once
  const a = lead * du, s = a + u, t = s - a; return (a - (s - t)) + (u - t) === 0 ? start40(s, unit) : fixed40(add(mul(r(lead), r(du)), r(u)), unit);
};

// ---- the part ----
const packed = Q => Uint32Array.from({ length: 256 }, (_, i) => Q[3 * i] << 16 | Q[3 * i + 1] << 8 | Q[3 * i + 2]);
const GREY_BLUE = ['rundtom02', 'tag01', 'gulv01'];
// frames of the part (from 0) in which such a gap shows the frame before (measured, tools/seektest.mjs)
const GAPS_RECORDED = new Set([4, 57, 114, 127, 140, 147, 163, 173, 185, 230, 250, 266]);
const GAPS = new Set([7, 27, 89, 173, 183, 190, 205, 208, 228, 240, 259, 261, 270, 289, 290, 302, 309, 345, 377, 386, 410, 436, 467, 656]);   // on the native schedule (tools/rate_test.mjs)
export class SoejlerScene {
  static warmUp(n) { return (recorded ? GAPS_RECORDED : GAPS).has(n) ? 1 : 0; }   // how many frames before frame n have to be drawn for its picture to be right
  // bytes: soejler.3ds; pillar, mirror (tuntex2r.png, tuntex3r.png), environment (stefenv.png), overlay (pillds4.png): decoded PNGs
  constructor(bytes, pillar, mirror, environment, overlay) {
    this.geometry = new SoejlerGeometry(bytes); this.overlay = overlay;
    const env = new Uint32Array(65536), p = environment.pixels; for (let i = 0; i < 65536; i++) env[i] = p[3 * i] << 16 | p[3 * i + 1] << 8 | p[3 * i + 2];
    const pillars = mipChain(pillar), mirrors = mipChain(mirror);
    const purple = packed(gradient64(new Uint8Array(768), [60.5, 14, 36.5], [121, 28, 73], 0, 256, 0)), grey = packed(gradient64(new Uint8Array(768), [61.5, 80, 89.5], [123, 160, 179], 0, 256, 0));
    for (const m of this.geometry.meshes) {
      m.texture = m.kind === 'env' ? env : m.name.startsWith('pm') ? mirrors : pillars;
      if (m.kind !== 'flat') continue;
      // colours fixed at load: light from below, (0, -1, 0)
      const R = rotationPart(normaliseColumns(m.node.matrix(0, 0), 0)), palette = GREY_BLUE.includes(m.name) ? grey : purple;
      m.colours = Uint32Array.from({ length: m.faces.length / 4 }, (_, i) => palette[shadeIndex([...m.fn.subarray(3 * i, 3 * i + 3)], R, [0, -1, 0])]);
    }
  }
  setup(t0) { this.t0 = t0; this.fadeFrom = null; }
  event(pos, time) { if (pos === 0x1934) this.fadeFrom = time; }
  render(t, surface) {
    const g = this.geometry, frame = fileFrame(t, this.t0), view = g.view(frame);
    // the surface is not cleared: a pixel left open between two polygons keeps the previous frame's colour (5 pixels in the whole part)
    for (const backdrop of [true, false]) for (const d of g.drawList(frame, view, backdrop)) {
      const m = d.mesh;
      if (m.kind === 'flat') fillPolygon(surface, 512, d.sp, m.colours[d.face]);
      else if (m.kind === 'env') drawTextured(surface, 512, d.sp, d.uv, m.texture, 'copy', RC);
      else { const level = mipLevel(d); if (level) drawPerspective(surface, 512, d, m.texture, level); }
    }
    blendPicture(surface, 512, this.overlay, 512 - this.overlay.width, 256 - this.overlay.height, true);
    if (this.fadeFrom !== null) {
      const dark = E.toF64(mul(sub(t, this.fadeFrom), r(0.006)), RC), level = E.toF64(sub(1, dark), RC);
      fade(surface, level > 0 ? f(r(level)) : 0);
    }
  }
}
