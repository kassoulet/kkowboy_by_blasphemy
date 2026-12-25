// scenes/soejler.js - script slot 8 (render 0x1eb10, frames 3338-3795): soejler.3ds, pillars, two rings and three mirrors seen by
// the file's own camera. Two depth-sorted passes over one 512x256 surface: first the ceiling and floor (tag01, gulv01), then the rest.
// x87: the whole slot runs at 64-bit precision, round up (CW 0xb3f, left by the previous parts' face drawers).
import { smooth } from '../timeline.js';
import * as E from '../fpu64.js';
import * as X53 from '../fpu53.js';
import { multiply } from '../three/matrix64.js';
import { load3ds } from '../three/load3ds.js';
import { bakeMesh, weld, normals } from '../three/mesh.js';
import { AnimatedCamera, AnimatedNode } from '../three/tracks.js';
import { projection, cameraSpace, project, frontFaces, outcode, clipPolygon, gradient64, shadeIndex } from './glenz.js';
import { envCoords, drawTextured, fixed } from './amokk.js';
import { blendPicture } from './blob.js';
import { fade } from '../sprite.js';
import { normaliseColumns, rotationPart } from '../three/matrix64.js';
const r = x => E.ext(x), RC = 2;
const SCALE_X = 0.859375, SCALE_Y = 1.71875, FAR = 5000, THIRD = Math.fround(1 / 3);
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
      const sp = project(cs, m.sp, 256, 128, 255.5, 127.5, RC), corner = v => [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2], uv[2 * v], uv[2 * v + 1]];
      for (const f of frontFaces(cs, faces, RC)) {
        const vi = [faces[4 * f], faces[4 * f + 1], faces[4 * f + 2]], codes = vi.map(v => outcode(cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]));
        if (codes[0] & codes[1] & codes[2]) continue;
        let pc = vi.map(corner), ps;
        if (codes[0] | codes[1] | codes[2]) {
          pc = clipPolygon(pc, 0, RC); if (!pc) continue;
          ps = [...project(Float32Array.from(pc.flatMap(p => p.slice(0, 3))), new Float32Array(2 * pc.length), 256, 128, 255.5, 127.5, RC)];
        } else ps = vi.flatMap(v => [sp[2 * v], sp[2 * v + 1]]);
        const depth = E.toF32(E.mul(E.add(E.add(r(pc[0][2]), r(pc[1][2]), RC), r(pc[2][2]), RC), r(THIRD), RC), RC);
        const idx = E.roundInt(E.sub(r(4095), E.mul(r(DEPTH_SCALE), r(depth), RC), RC), RC);
        if (idx < 0 || idx >= 4096) continue;
        if (!buckets.has(idx)) buckets.set(idx, []);
        buckets.get(idx).push({ mesh: m, face: f, sp: ps, uv: pc.flatMap(p => [p[3], p[4]]), z: pc.map(p => p[2]) });
      }
    }
    return [...buckets.keys()].sort((a, b) => a - b).flatMap(k => buckets.get(k));
  }
}
// perspective terms of a polygon's points (0x3cec0): w = 0.1 * 65535 / z, then u * w and v * w, all float32
export function perspective(d) {
  const w = d.z.map(z => E.toF32(E.div(r(W_SCALE), r(z), RC), RC));
  return { w, uw: w.map((x, i) => E.toF32(E.mul(r(x), r(d.uv[2 * i]), RC), RC)), vw: w.map((x, i) => E.toF32(E.mul(r(x), r(d.uv[2 * i + 1]), RC), RC)) };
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
        const slope = f(E.div(sub(X(b), X(from)), sub(Y(b), Y(from)), RC));
        return { rows, slope, x: f(add(mul(sub(Math.ceil(Y(from)), Y(from)), r(slope)), r(X(from)))) };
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
    for (let k = 0; k < n; k++, row += pitch) {
      const a = Math.ceil(L.x), b = Math.ceil(R.x); if (b > a) surface.fill(colour, row + a, row + b);
      L.x = f(add(r(L.x), r(L.slope))); R.x = f(add(r(R.x), r(R.slope)));
    }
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
export function drawPerspective(surface, pitch, d, tex, level) {
  const { sp } = d, n = sp.length / 2, X = i => sp[2 * i], Y = i => sp[2 * i + 1], P = d.plane || perspective(d), { mask, offset } = level, unit = 2 ** (32 - level.level);
  let area = 0, best = -1, at = 0;   // the three consecutive points with the largest triangle
  for (let i = 0; i < n - 2; i++) {
    const s = E.toF64(E.sub(mul(sub(Y(i + 1), Y(i + 2)), sub(X(i), X(i + 2))), mul(sub(X(i + 1), X(i + 2)), sub(Y(i), Y(i + 2))), RC), RC);
    if (Math.abs(s) > best) { best = Math.abs(s); area = s; at = i; }
  }
  if (best < 4) { drawTextured(surface, pitch, sp, d.uv, tex, 'copy', RC, level); return; }
  const inv = r(E.toF64(E.div(ONE, r(area), RC), RC)), minus = E.neg(inv), a = at, b = at + 1, c = at + 2;
  const y12 = sub(Y(b), Y(c)), y02 = sub(Y(a), Y(c)), x12 = r(f(sub(X(b), X(c)))), x02 = r(f(sub(X(a), X(c))));
  // plane of attribute W: [dW/dx, dW/dy, W at (0, 0)]. `kept` = differences the original reloads as float32 for dW/dy
  const plane = (W, kept) => {
    const d0 = sub(W[a], W[c]), d1 = sub(W[b], W[c]), k0 = kept & 1 ? r(f(d0)) : d0, k1 = kept & 2 ? r(f(d1)) : d1;
    const dx = f(mul(E.sub(mul(d0, y12), mul(d1, y02), RC), inv)), dy = f(mul(E.sub(mul(k0, x12), mul(k1, x02), RC), minus));
    return [r(dx), r(dy), r(f(E.sub(E.sub(r(W[a]), mul(r(X(a)), r(dx)), RC), mul(r(Y(a)), r(dy)), RC)))];
  };
  const [wx, wy, w0] = plane(P.w, 0), [ux, uy, u0] = plane(P.uw, 2), [vx, vy, v0] = plane(P.vw, 3);
  const fx = x => fixed(x, unit), e = edges(sp); let y = e.y, L = null, R = null;
  for (;;) {
    if (!L && !(L = e.left())) return;
    if (!R && !(R = e.right())) return;
    const h = Math.min(L.rows, R.rows, 8), lEnd = f(add(mul(r(h), r(L.slope)), r(L.x))), rEnd = f(add(mul(r(h), r(R.slope)), r(R.x)));
    const lMin = Math.ceil(L.slope <= 0 ? lEnd : L.x), lMax = Math.ceil(L.slope <= 0 ? L.x : lEnd), rMax = Math.ceil(R.slope >= 0 ? rEnd : R.x), rMin = Math.ceil(R.slope >= 0 ? R.x : rEnd);
    const end = Math.min(rMax + 1, WIDTH), Y0 = r(y), Y8 = r(y + 8);
    for (let k = 0, xl = L.x, xr = R.x; k < h; k++) { from[k] = Math.ceil(xl); to[k] = Math.ceil(xr); xl = f(add(r(xl), r(L.slope))); xr = f(add(r(xr), r(R.slope))); }   // the pixels of each row
    const wy0 = mul(Y0, wy), uy0 = r(f(mul(Y0, uy))), vy0 = mul(Y0, vy), wy8 = r(f(mul(Y8, wy))), uy8 = r(f(mul(Y8, uy))), vy8 = r(f(mul(Y8, vy)));
    for (let bx = Math.max(lMin, 0) & ~7; bx < end; bx += 8) {
      const inside = bx > lMax && bx + 8 < rMin; let rows = h;   // up to the last row with a pixel in this block; blocks do not depend on each other
      if (!inside) while (rows && Math.min(bx + 8, to[rows - 1]) <= Math.max(bx, from[rows - 1])) rows--;
      if (!rows) continue;
      const X0 = r(bx), X8 = r(bx + 8), over = (p, q) => r(f(mul(p, q)));
      const wA = add(mul(X0, wx), w0), uA = add(mul(X0, ux), u0), vA = add(mul(X0, vx), v0);
      const wB = add(w0, r(f(mul(X8, wx)))), uB = add(u0, r(f(mul(X8, ux)))), vB = add(v0, r(f(mul(X8, vx))));
      const wBf = r(f(wB)), uBf = r(f(uB)), vBf = r(f(vB));
      const i00 = E.div(ONE, add(wA, wy0), RC), u00 = over(r(f(add(uA, uy0))), i00), v00 = over(r(f(add(vA, vy0))), i00);
      const i10 = E.div(ONE, add(wy0, wB), RC), u10 = mul(r(f(add(uB, uy0))), i10), v10 = mul(add(vy0, vB), i10);
      const i01 = E.div(ONE, add(wA, wy8), RC), u01 = over(add(uA, uy8), i01), v01 = over(add(vA, vy8), i01);
      const i11 = E.div(ONE, add(wBf, wy8), RC), u11 = mul(add(uBf, uy8), i11), v11 = mul(add(vBf, vy8), i11);
      const eighth = (p, q) => f(mul(E.sub(p, q, RC), EIGHTH));
      let du = eighth(u10, u00), dv = eighth(v10, v00), u = f(u00), v = f(v00);
      const duy = r(eighth(u01, u00)), dvy = r(eighth(v01, v00)), twist = (p, q, d0) => r(f(mul(E.sub(mul(E.sub(p, q, RC), EIGHTH), r(d0), RC), EIGHTH)));
      const duu = twist(u11, u01, du), dvv = twist(v11, v01, dv), [duI, duF] = fx(r(du)), [dvI, dvF] = fx(r(dv));
      for (let k = 0, row = y * pitch + bx; k < rows; k++, row += pitch) {
        const lead = inside ? 0 : Math.max(0, from[k] - bx), count = inside ? 8 : 8 - lead - Math.max(0, bx + 8 - to[k]);
        if (count > 0) {
          let [uI, uF] = fx(inside ? r(u) : add(mul(r(lead), r(du)), r(u))), [vI, vF] = fx(inside ? r(v) : r(f(add(mul(r(lead), r(dv)), r(v)))));
          for (let p = row + lead, q = p + count; p < q; p++) {
            surface[p] = tex[offset + ((vI << 8 | uI) & mask)];
            uF += duF; uI += duI; if (uF >= 4294967296) { uF -= 4294967296; uI++; } uI &= 255;
            vF += dvF; vI += dvI; if (vF >= 4294967296) { vF -= 4294967296; vI++; } vI &= 255;
          }
        }
        if (k + 1 === rows) break;
        u = f(add(r(u), duy)); v = f(add(r(v), dvy)); du = f(add(r(du), duu)); dv = f(add(r(dv), dvv));
      }
    }
    L.x = lEnd; R.x = rEnd; y += h; if (!(L.rows -= h)) L = null; if (!(R.rows -= h)) R = null;
  }
}

// ---- the part ----
const packed = Q => Uint32Array.from({ length: 256 }, (_, i) => Q[3 * i] << 16 | Q[3 * i + 1] << 8 | Q[3 * i + 2]);
const GREY_BLUE = ['rundtom02', 'tag01', 'gulv01'];
// frames of the part (from 0) in which such a gap shows the frame before (measured, tools/seektest.mjs)
const GAPS = new Set([4, 57, 114, 127, 140, 147, 163, 173, 185, 230, 250, 266]);
const GAPS_SMOOTH = new Set([7, 27, 89, 173, 183, 190, 205, 208, 228, 240, 259, 261, 270, 289, 290, 302, 309, 345, 377, 386, 410, 436, 467, 656]);   // the same in the smooth mode (tools/rate_test.mjs)
export class SoejlerScene {
  static warmUp(n) { return (smooth ? GAPS_SMOOTH : GAPS).has(n) ? 1 : 0; }   // how many frames before frame n have to be drawn for its picture to be right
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
