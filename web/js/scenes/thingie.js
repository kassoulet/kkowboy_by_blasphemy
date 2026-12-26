// scenes/thingie.js - script slot 5 (render 0x2ec90, frames 1931-2153): thingie3.3ds over the coloursp.png picture. Three text columns
// (clrtext.png) scroll up the left side, subtracted from the picture's palette indices; Hedra01 (2592 faces) is drawn as dark
// antialiased crease lines, Hedra02 as flat additive faces, both pushed in and out by a power law and depth-sorted together.
// x87: CW 0xb3f (64-bit, round up) from the previous part, round to nearest between 0x3d000's finit and the first flat face.
import * as E from '../fpu64.js';
import * as X53 from '../fpu53.js';
import { load3ds } from '../three/load3ds.js';
import { localMatrix } from '../three/keyframer.js';
import { bakeMesh, facePlane, weld, adjacency, normals } from '../three/mesh.js';
import { identity, multiply, normaliseColumns, rotationPart, rotateX, rotateY, translate } from '../three/matrix64.js';
import { up32 } from '../round.js';
import { cameraSpace, clipPolygon, depthOf, placeOf, drawFlat, expandBackground, frontFaces, gradient64, lightVector, outcode, pow64, project, projection, shadeIndex } from './glenz.js';
import { drawLineSubtractive, lineTable } from '../line.js';
import { CLOCK, Random } from '../random.js';
const r = x => E.ext(x), UP = 2;
const SCALE_X = 0.6953125, SCALE_Y = 1.390625, DEPTH_SCALE = Math.fround(4096 / 5000), REF = 99, WIDE = 2 ** -45;
// text columns: x, scroll speed (rows per 1/100 s), start row trunc(rand() * 5000 / 32767 + 100) (0x2eb30)
const random = new Random(CLOCK ^ 0xbde2a4), COLUMNS = [[10, 0.7], [22, 0.8], [34, 0.6]].map(([x, speed]) => ({ x, speed, offset: Math.trunc(random.next() * Math.fround(5000 / 32767) + 100) }));

// 0x2e870: every vertex moved along its direction to distance (|v| / 99)^s * 99
export function powerBreathe(src, s, out) {
  for (let i = 0; i < src.length; i += 3) {
    // in doubles: a power is good to a few units of the 53rd bit there, WIDE allows for far more; see round.js
    const a = src[i], b = src[i + 1], c = src[i + 2], l = Math.sqrt(b * b + a * a + c * c), q = Math.pow(l / REF, s) * REF / l;
    const a32 = up32(a * q, Math.abs(a * q) * WIDE), b32 = up32(b * q, Math.abs(b * q) * WIDE), c32 = up32(c * q, Math.abs(c * q) * WIDE);
    if (a32 === a32 && b32 === b32 && c32 === c32) { out[i] = a32; out[i + 1] = b32; out[i + 2] = c32; continue; }
    const x = r(src[i]), y = r(src[i + 1]), z = r(src[i + 2]);
    const L = E.sqrt(E.add(E.add(E.mul(y, y, UP), E.mul(x, x, UP), UP), E.mul(z, z, UP), UP), UP);
    const k = E.div(E.mul(r(pow64(E.div(L, r(REF), UP).h, r(s), UP)), r(REF), UP), L, UP);
    out[i] = E.toF32(E.mul(x, k, UP), UP); out[i + 1] = E.toF32(E.mul(y, k, UP), UP); out[i + 2] = E.toF32(E.mul(z, k, UP), UP);
  }
  return out;
}
// edges drawn by each face (0x3d3b0 with threshold 0, bit c = edge from corner c to c+1): those with no neighbour face, or with a
// neighbour later in the list that is not coplanar (cosine of the face planes, as float32, below 1)
export function creaseMasks(positions, faces, neighbours) {
  const nf = faces.length / 4, P = Array.from({ length: nf }, (_, f) => facePlane(X53, positions, faces, f, [0, 0, 0, 0])), masks = new Uint8Array(nf);
  const dot = (a, b) => a[1] * b[1] + a[0] * b[0] + a[2] * b[2];
  for (let f = 0; f < nf; f++) for (let c = 0; c < 3; c++) {
    const g = neighbours[3 * f + c]; if (g >= 0 && g <= f) continue;
    if (g < 0) { masks[f] |= 1 << c; continue; }
    const len = Math.fround(Math.sqrt(dot(P[f], P[f])) * Math.sqrt(dot(P[g], P[g])));
    if (len !== 0 && Math.fround(dot(P[f], P[g]) * Math.fround(1 / len)) < 1) masks[f] |= 1 << c;
  }
  return masks;
}
// 0x38550: subtract picture src (stride = width) from dst at (x, y), clipped to dst, saturating at 0
export function subtractPicture(dst, W, H, src, w, h, x, y) {
  for (let row = Math.max(0, y); row < Math.min(H, y + h); row++) for (let i = 0; i < w; i++) {
    const p = row * W + x + i, v = dst[p] - src[(row - y) * w + i]; dst[p] = v < 0 ? 0 : v;
  }
}

export class ThingieScene {
  // thingie: the bytes of thingie3.3ds; picture: coloursp.png (512x256, palette), text: clrtext.png (12 wide, 8-bit), decoded
  constructor(thingie, picture, text) {
    const s3 = load3ds(thingie);
    this.meshes = s3.meshes.map(m => {
      const node = s3.nodes.find(n => n.name === m.name), base = bakeMesh(X53, m, node.pivot).positions, ring = weld(X53, base), n = base.length / 3;
      return { faces: m.faces, base, ring, local: localMatrix(node), pos: new Float32Array(3 * n), cs: new Float32Array(3 * n), sp: new Float32Array(2 * n) };
    });
    const wire = this.meshes[0]; wire.masks = creaseMasks(wire.base, wire.faces, adjacency(wire.faces, wire.ring).neighbours);
    this.shadeRot = rotationPart(normaliseColumns(this.meshes[1].local, 0));
    this.picture = picture; this.text = text; this.indices = new Uint8Array(512 * 256);
    this.lineTable = lineTable(0.3, UP);
    const Q = gradient64(new Uint8Array(768), [0, 0, 0], [255, 128, 0], 128, 128, UP);   // shading palette: 0-127 black, then to orange
    this.palette = Uint32Array.from({ length: 256 }, (_, k) => ((Q[3 * k] << 16 | Q[3 * k + 1] << 8 | Q[3 * k + 2]) & 0xfefeff) >>> 0);
  }
  setup(t0) { this.t0 = t0; this.flashAmp = 0; this.flashRate = 0.01; this.flashTime = t0; this.turned = false; this.turnTime = t0; this.held = identity(); this.view = identity(); }
  // cue 0xf0a: a kick of the size exponent, and the turning restarts from the current orientation, the other way round
  event(pos, time) {
    if (pos !== 0xf0a) return;
    this.flashAmp = 0.4; this.flashRate = 0.018; this.flashTime = time; this.held = this.view; this.turnTime = time; this.turned = true;
  }
  camera(t, tl) {
    const times = (a, k) => E.toF32(E.mul(a, r(k), UP), UP), slide = k => translate(E.toF32(E.add(E.mul(r(tl), r(k), UP), r(-60), UP), UP), 0, 160);
    if (!this.turned) return multiply(multiply(rotateY(times(r(tl), 0.003), UP), rotateX(times(r(tl), 0.012), UP), UP), slide(0.38), UP);
    const dt = E.sub(r(t), r(this.turnTime), UP);
    return multiply(multiply(multiply(rotationPart(this.held), rotateY(times(dt, -0.003), UP), UP), rotateX(times(dt, 0.012), UP), UP), slide(0.27), UP);
  }
  // size exponent f32(0.5^((t - flashTime) * rate) * amp + (sin(tl * 0.03) * 0.7 + 0.8))
  exponent(t, tl) {
    const kick = E.mul(r(pow64(0.5, E.mul(E.sub(r(t), r(this.flashTime), UP), r(this.flashRate), UP), UP)), r(this.flashAmp), UP);
    return E.toF32(E.add(kick, E.add(E.mul(E.sin(E.mul(r(tl), r(0.03), UP)), r(0.7), UP), r(0.8), UP), UP), UP);
  }
  // both meshes' faces in drawing order (buckets by depth, far to near; see amokk.js): { mesh, face, sp: [x0, y0, ...], mask }
  drawList(C) {
    const buckets = [];
    this.meshes.forEach((m, mi) => {
      const { faces, masks } = m, cs = cameraSpace(multiply(m.local, projection(C, SCALE_X, SCALE_Y), 0), m.pos, m.cs), sp = project(cs, m.sp);
      const codes = new Uint8Array(cs.length / 3); for (let i = 0; i < codes.length; i++) codes[i] = outcode(cs[3 * i], cs[3 * i + 1], cs[3 * i + 2]);
      const add = (face, z0, z1, z2, pts, mask) => {
        const b = placeOf(depthOf(z0, z1, z2, 0), DEPTH_SCALE, 0);
        if (b >= 0 && b < 4096) (buckets[b] ||= []).push({ mesh: mi, face, sp: pts, mask });
      };
      const face = f => {
        const a = faces[4 * f], b = faces[4 * f + 1], c = faces[4 * f + 2]; if (codes[a] & codes[b] & codes[c]) return;
        const mask = masks ? masks[f] : 0;
        if (!(codes[a] | codes[b] | codes[c])) return add(f, cs[3 * a + 2], cs[3 * b + 2], cs[3 * c + 2], [sp[2 * a], sp[2 * a + 1], sp[2 * b], sp[2 * b + 1], sp[2 * c], sp[2 * c + 1]], mask);
        const poly = clipPolygon([a, b, c].map(v => [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]]), mask);
        if (poly) add(f, poly[0][2], poly[1][2], poly[2][2], [...project(Float32Array.from(poly.flat()), new Float32Array(2 * poly.length))], poly.mask);
      };
      if (masks) for (let f = 0; f < faces.length / 4; f++) face(f);   // the wire mesh is two-sided
      else for (const f of frontFaces(cs, faces)) face(f);
    });
    return buckets.flat();
  }
  // what a frame leaves for the next ones, without drawing (seeking): the orientation a cue restarts from
  follow(t) { this.view = this.camera(t, E.toF64(E.sub(r(t), r(this.t0), UP), UP)); }
  render(t, surface) {
    const tl = E.toF64(E.sub(r(t), r(this.t0), UP), UP), { width: w, height: h, pixels } = this.text, [wire, solid] = this.meshes;
    this.indices.set(this.picture.pixels);
    for (const c of COLUMNS) subtractPicture(this.indices, 512, 256, pixels, w, h, c.x, E.roundInt(E.add(r(256 - h + c.offset), E.mul(r(tl), r(c.speed), UP), UP), 3));
    expandBackground({ width: 512, height: 256, pixels: this.indices, palette: this.picture.palette }, surface);
    const C = this.view = this.camera(t, tl), L = lightVector(C, UP), s = this.exponent(t, tl);
    powerBreathe(wire.base, s, wire.pos); powerBreathe(solid.base, s, solid.pos);
    const n = normals(solid.pos, solid.faces, solid.ring, 1).faceNormals;
    let rc = 0;   // rounding mode the line drawer finds: to nearest after 0x3d000's finit, up once a flat face has been drawn
    for (const d of this.drawList(C)) {
      const p = d.sp, k = p.length;
      if (d.mesh === 1) { const f = 3 * d.face; drawFlat(surface, 512, p, this.palette[shadeIndex([n[f], n[f + 1], n[f + 2]], this.shadeRot, L)]); rc = UP; }
      else for (let i = 0, mask = d.mask; mask; i += 2, mask >>= 1) if (mask & 1) drawLineSubtractive(surface, 512, 256, 512, p[i], p[i + 1], p[(i + 2) % k], p[(i + 3) % k], this.lineTable, rc);
    }
  }
}
