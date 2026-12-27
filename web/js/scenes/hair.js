// scenes/hair.js - script slot 10 (render 0x2d960, frames 4147-4839): hair.3ds, a hairy ball between two wire tubes inside a dark sphere, seen by the
// file's own camera. Every point of the "hair" object carries one hair: its tip is a mass on a spring and lags behind the turning ball, the hair is
// a curve from skin to tip. A flare is added over the ball. The tips are simulated frame by frame, so a jump has to replay from the start of the part or from a saved state.
// x87: 64-bit precision, round up for the whole part (left by the earlier parts' face drawers); load-time tables at round to nearest.
import * as E from '../fpu64.js';
import * as X53 from '../fpu53.js';
import { load3ds } from '../three/load3ds.js';
import { bakeMesh, weld, normals, adjacency } from '../three/mesh.js';
import { AnimatedCamera, AnimatedNode } from '../three/tracks.js';
import { multiply, normaliseColumns, rotateX, rotationPart, rotationZ, transform } from '../three/matrix64.js';
import { projection, cameraSpace, project, frontFaces, outcode, clipPolygon, gradient64, shadeIndex, lightVector, drawFlat } from './glenz.js';
import { fillPolygon } from './soejler.js';
import { Curves } from '../curve.js';
import { drawLineSubtractive, lineTable } from '../line.js';
const UP = 2, r = x => E.ext(x), add = (a, b) => E.add(a, b, UP), sub = (a, b) => E.sub(a, b, UP), mul = (a, b) => E.mul(a, b, UP), div = (a, b) => E.div(a, b, UP);
const f32 = x => E.toF32(x, UP), f64 = x => E.toF64(x, UP), F = Math.fround;
const SCALE_X = 1.015625, SCALE_Y = 2.03125, THIRD = F(1 / 3), DEPTH_SCALE = f32(div(r(4096), r(5000)));
const CX = 255.5, CY = 127.5;

// ---- the hairs (object 0x776920: load 0x31be0, step 0x31cb0, drawing 0x321e0) ----
const SPRING = F(0.00035687), LENGTH = 30, DRAG = F(0.00020494), NEAR = 12, ZOOM = 260, GLOW = 512000 * 256;   // GLOW: 80^3 * 256
export class Hairs {
  // roots and directions: points and normals of the object; matrix: its place when the part is loaded (the tips start one unit above the skin)
  constructor(roots, directions, matrix) {
    this.n = roots.length / 3; this.roots = roots; this.directions = directions; const q = [0, 0, 0], near = (a, b) => E.toF32(E.add(r(a), r(b), 0), 0);
    this.tips = new Float32Array(3 * this.n); this.speeds = new Float32Array(3 * this.n);
    this.skin = new Float32Array(3 * this.n); this.lift = new Float32Array(3 * this.n);   // root in the world; direction * LENGTH in the world
    for (let i = 0; i < this.n; i++) this.tips.set(transform(matrix, ...[0, 1, 2].map(c => near(roots[3 * i + c], directions[3 * i + c])), 0, q), 3 * i);
    this.start = this.tips.slice();
  }
  reset() { this.tips.set(this.start); this.speeds.fill(0); }
  step(matrix, dt) {
    const turn = rotationPart(matrix), q = [0, 0, 0], d = [0, 0, 0], { roots, directions, tips, speeds, skin, lift } = this; dt = r(f32(r(dt)));
    for (let i = 0; i < this.n; i++) {
      const j = 3 * i; transform(matrix, roots[j], roots[j + 1], roots[j + 2], UP, q); skin.set(q, j); transform(turn, directions[j], directions[j + 1], directions[j + 2], UP, q);
      for (let c = 0; c < 3; c++) {
        const k = j + c; lift[k] = f32(mul(r(LENGTH), r(q[c])));
        const pull = f32(mul(r(SPRING), r(f32(sub(r(f32(add(r(skin[k]), r(lift[k])))), r(tips[k]))))));
        const force = f32(sub(r(pull), r(f32(mul(r(DRAG), r(speeds[k]))))));
        speeds[k] = f32(add(r(speeds[k]), r(f32(mul(dt, r(force)))))); tips[k] = f32(add(r(tips[k]), r(f32(mul(dt, r(speeds[k]))))));
        d[c] = f32(sub(r(tips[k]), r(skin[k])));
      }
      const length = E.sqrt(add(add(mul(r(d[1]), r(d[1])), mul(r(d[0]), r(d[0]))), mul(r(d[2]), r(d[2]))), UP);
      if (length.h > LENGTH || (length.h === LENGTH && length.l > 0)) { const s = div(r(LENGTH), r(f32(length))); for (let c = 0; c < 3; c++) d[c] = f32(mul(s, r(d[c]))); }
      for (let c = 0; c < 3; c++) tips[j + c] = f32(add(r(skin[j + c]), r(d[c])));
    }
  }
  // each hair: a Hermite curve that leaves the skin along its normal and ends at the tip, bright at the skin (1 / distance^3), dark at the tip
  draw(surface, view, curves) {
    const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], { skin, lift, tips } = this; curves.rounding = UP;
    const screen = p => { const iz = div(r(1), r(p[2])); return { x: f32(add(mul(mul(r(ZOOM), r(p[0])), iz), r(CX))), y: f32(sub(r(CY), mul(mul(r(ZOOM), r(p[1])), iz))) }; };
    const minus = (p, q) => ({ x: f32(sub(r(p.x), r(q.x))), y: f32(sub(r(p.y), r(q.y))) });
    for (let i = 0; i < this.n; i++) {
      const j = 3 * i; transform(view, skin[j], skin[j + 1], skin[j + 2], UP, a); transform(view, tips[j], tips[j + 1], tips[j + 2], UP, b);
      if (a[2] < NEAR) a[2] = NEAR; if (b[2] < NEAR) b[2] = NEAR;
      transform(view, ...[0, 1, 2].map(k => f32(sub(r(skin[j + k]), r(lift[j + k])))), UP, c);
      const root = screen(a), tip = screen(b), before = screen(c), cube = f32(mul(mul(r(a[2]), r(a[2])), r(a[2])));
      const level = curves.log[Math.max(0, Math.min(255, E.roundInt(div(r(GLOW), r(cube)), 3)))];
      curves.segment(surface, 512, 256, 512, root, minus(root, before), level, tip, minus(tip, root), 0);
    }
  }
}

// flare (0x352a0): a picture scaled about its middle, added with saturation. (x, y) = centre, size = texels per pixel
export function addScaled(surface, W, H, png, x, y, size) {
  if (!(size > 0)) return;
  const w = png.width, h = png.height, p = png.pixels, half = n => r(f32(mul(r(f32(div(r(n), r(size)))), r(0.5))));
  const clamp = (v, hi) => v > 0 ? Math.min(v, hi) : 0, range = (at, n, hi) => { const e = half(n), a = Math.ceil(clamp(f32(sub(r(at), e)), hi)); return [a, Math.ceil(clamp(f32(add(r(at), e)), hi)) - a]; };
  const [x0, nx] = range(x, w, W), [y0, ny] = range(y, h, H); if (nx <= 0 || ny <= 0) return;
  const first = (a, at, n) => Math.max(0, E.roundInt(mul(add(mul(sub(r(a), r(at)), r(size)), r(n >> 1)), r(65536)), UP)), step = E.roundInt(mul(r(size), r(65536)), UP);
  const u0 = first(x0, x, w); let v = first(y0, y, h);
  for (let j = 0; j < ny; j++, v += step) {
    let q = (y0 + j) * W + x0, u = u0; const line = (v >> 16) * w;
    for (let i = 0; i < nx; i++, u += step, q++) {
      const s = 3 * (line + (u >> 16)), d = surface[q];
      surface[q] = Math.min(255, (d >> 16 & 255) + (p[s] | 0)) << 16 | Math.min(255, (d >> 8 & 255) + (p[s + 1] | 0)) << 8 | Math.min(255, (d & 255) + (p[s + 2] | 0));
    }
  }
}

const pack = (Q, mask = 0xffffff) => Uint32Array.from({ length: 256 }, (_, i) => (Q[3 * i] << 16 | Q[3 * i + 1] << 8 | Q[3 * i + 2]) & mask);
const gradients = (rc, ...parts) => { const Q = new Uint8Array(768); for (const [from, to, start, count] of parts) gradient64(Q, from, to, start, count, rc); return Q; };
export class HairScene {
  // bytes: hair.3ds; flare: oraflare.png decoded
  constructor(bytes, flare) {
    const s3 = load3ds(bytes), black = [0, 0, 0]; this.flare = flare; this.camera = new AnimatedCamera(s3.camera);
    const node = name => s3.nodes.find(n => n.name.toLowerCase() === name.toLowerCase()), mesh = name => {
      const m = s3.meshes.find(x => x.name.toLowerCase() === name.toLowerCase()), base = bakeMesh(X53, m, node(name).pivot).positions, ring = weld(X53, base), n = base.length / 3;
      return { name, n, base, ring, faces: m.faces, node: new AnimatedNode(node(name)), ...normals(base, m.faces, ring, 3), cs: new Float32Array(3 * n), sp: new Float32Array(2 * n) };
    };
    const blue = pack(gradients(0, [black, black, 0, 256], [black, [30, 60, 90], 82, 118], [[30, 60, 90], [50, 90, 120], 200, 56]));
    const orange = pack(gradients(0, [black, black, 0, 256], [black, [204, 104, 1], 10, 246]), 0xfefeff);
    this.sphere = Object.assign(mesh('GeoSphere0'), { palette: blue });
    this.tubes = ['Tube01', 'Tube02'].map(name => {
      const m = Object.assign(mesh(name), { palette: orange }), { neighbours } = adjacency(m.faces, m.ring);
      m.masks = Uint8Array.from({ length: m.faces.length / 4 }, (_, f) => [0, 1, 2].reduce((mask, c) => { const g = neighbours[3 * f + c]; return g < 0 || g > f ? mask | 1 << c : mask; }, 0));   // each edge once
      return m;
    });
    const ball = mesh('Hair'); this.ball = ball.node; this.hairs = new Hairs(ball.base, ball.vertexNormals, this.ball.matrix(0, 0)); this.curves = new Curves();
  }
  setup(t0) {
    this.t0 = t0; this.last = 0; this.flareOffset = -22; this.hairs.reset();
    // extra turn of the ball: round z and round x, each { angle, speed, acceleration }
    this.spinZ = { angle: 0, speed: 0.01, change: 0 }; this.spinX = { angle: 0, speed: 0, change: 0 };
    this.curves.rounding = UP; this.curves.setup(2); this.lineTable = lineTable(0.5, UP);
    this.curves.setPalette(pack(gradients(UP, [[0, 0, 0], [180, 80, 20], 0, 128], [[180, 80, 20], [255, 255, 255], 128, 128])));
  }
  event(pos) {
    if (pos === 0x1d0a) { this.spinZ.speed = 0; this.spinX.speed = 0.022; this.spinX.change = -0.000022; }
    if (pos === 0x1e0a) { this.spinZ.speed = 0.008; this.spinX.speed = -0.018; this.spinX.change = 0.000018; }
    if (pos === 0x1e00) this.flareOffset = 0;
  }
  // moves everything to time t; returns { view, frame }
  advance(t) {
    const now = sub(r(t), r(this.t0)), dt = f64(sub(now, r(this.last))), frame = f32(mul(add(r(f64(now)), r(150)), r(0.26))), view = this.camera.matrix(frame, UP); this.last = f64(now);
    for (const s of [this.spinZ, this.spinX]) { s.angle = f64(add(mul(r(s.speed), r(dt)), r(s.angle))); s.speed = f64(add(mul(r(s.change), r(dt)), r(s.speed))); }
    const place = this.ball.matrix(frame, UP), turn = multiply(rotationZ(f32(r(this.spinZ.angle)), UP), rotateX(f32(r(this.spinX.angle)), UP), UP);
    this.hairs.step(multiply(turn, place, UP), dt);
    return { view, frame, place };
  }
  // drawing order: { hair: true, at } and faces { mesh, face, sp, mask }, far to near
  drawList(view, frame, place) {
    const buckets = new Map(), VS = projection(view, SCALE_X, SCALE_Y, UP), put = (depth, item) => {
      const i = E.roundInt(sub(r(4095), mul(r(DEPTH_SCALE), r(depth))), UP); if (i < 0 || i >= 4096) return; if (!buckets.has(i)) buckets.set(i, []); buckets.get(i).push(item); };
    const seen = multiply(place, view, UP), at = transform(seen, 0, 0, 0, UP, [0, 0, 0]);
    put(Math.max(0, f32(add(r(at[2]), r(this.flareOffset)))), { hair: true, at });
    for (const m of [this.sphere, ...this.tubes]) {
      const cs = cameraSpace(multiply(m.node.matrix(frame, UP), VS, UP), m.base, m.cs, UP), sp = project(cs, m.sp, 256, 128, CX, CY, UP), F4 = m.faces;
      for (const f of m.masks ? m.masks.keys() : frontFaces(cs, F4, UP)) {
        const vi = [F4[4 * f], F4[4 * f + 1], F4[4 * f + 2]], codes = vi.map(v => outcode(cs[3 * v], cs[3 * v + 1], cs[3 * v + 2])); if (codes[0] & codes[1] & codes[2]) continue;
        let pc = vi.map(v => [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]]), ps, mask = m.masks ? m.masks[f] : 0;
        if (codes[0] | codes[1] | codes[2]) {
          pc = clipPolygon(pc, mask, UP); if (!pc) continue; mask = pc.mask; ps = [...project(Float32Array.from(pc.flat()), new Float32Array(2 * pc.length), 256, 128, CX, CY, UP)];
        } else ps = vi.flatMap(v => [sp[2 * v], sp[2 * v + 1]]);
        put(f32(mul(add(add(r(pc[0][2]), r(pc[1][2])), r(pc[2][2])), r(THIRD))), { mesh: m, face: f, sp: ps, mask });
      }
    }
    return [...buckets.keys()].sort((a, b) => a - b).flatMap(i => buckets.get(i));
  }
  // light = the camera's viewing direction; colours are looked up for the faces that are drawn
  colour(m, face, light) {
    m.turn ||= rotationPart(normaliseColumns(m.node.matrix(0, UP), UP));
    return m.palette[shadeIndex(m.faceNormals.subarray(3 * face, 3 * face + 3), m.turn, light, UP)];
  }
  // tube face (0x45090): the lines round it darken the picture, the face lightens it; seen from behind the face comes first
  drawTubeFace(surface, { sp, mask }, colour) {
    const d = (i, c) => r(f32(sub(r(sp[2 * i + c]), r(sp[c])))), facing = sub(mul(d(1, 0), d(2, 1)), mul(d(2, 0), d(1, 1))), behind = facing.h > 0, n = sp.length;
    if (behind) drawFlat(surface, 512, sp, colour);
    for (let i = 0, m = mask; m; i += 2, m >>= 1) if (m & 1) drawLineSubtractive(surface, 512, 256, 512, sp[i], sp[i + 1], sp[(i + 2) % n], sp[(i + 3) % n], this.lineTable, UP);
    if (!behind) drawFlat(surface, 512, sp, colour);
  }
  drawHair(surface, at, view) {
    this.hairs.draw(surface, view, this.curves);
    const iz = div(r(1), r(at[2])), x = f32(add(mul(mul(r(ZOOM), r(at[0])), iz), r(CX))), y = f32(sub(r(CY), mul(mul(r(ZOOM), r(at[1])), iz)));
    addScaled(surface, 512, 256, this.flare, x, y, f32(mul(r(at[2]), r(0.018))));
  }
  // the state after a frame, to go on from there later (Demo.save)
  static SAVE_EVERY = 50;
  save() {
    const { t0, last, flareOffset, spinZ, spinX, hairs } = this;
    return { t0, last, flareOffset, spinZ: { ...spinZ }, spinX: { ...spinX }, tips: hairs.tips.slice(), speeds: hairs.speeds.slice() };
  }
  load(s) {
    this.setup(s.t0); this.last = s.last; this.flareOffset = s.flareOffset; this.spinZ = { ...s.spinZ }; this.spinX = { ...s.spinX };
    this.hairs.tips.set(s.tips); this.hairs.speeds.set(s.speeds);
  }
  // what a frame leaves for the next one, without drawing (seeking)
  follow(t) { this.advance(t); }
  render(t, surface) {
    const { view, frame, place } = this.advance(t), light = lightVector(view, UP);
    for (const d of this.drawList(view, frame, place)) {   // the sphere fills the picture: nothing is cleared
      if (d.hair) this.drawHair(surface, d.at, view);
      else if (d.mesh === this.sphere) fillPolygon(surface, 512, d.sp, this.colour(d.mesh, d.face, light));
      else this.drawTubeFace(surface, d, this.colour(d.mesh, d.face, light));
    }
  }
}
