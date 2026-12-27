// scenes/cloth.js - script slot 7 (render 0x211e0, frames 2544-3336): names of demo groups scrolling over a rippling cloth, seen as a
// 64 x 33 grid of points; the picture is cut in 8 x 8 blocks whose texture position and shade are interpolated between the grid points,
// and blended towards white over a ten-picture background loop (abc800*.png).
// x87: CW 0xb3f all along (64-bit precision, round up). The cloth's heights add up from frame to frame: a seek replays from the start.
import * as E from '../fpu64.js';
import { expandBackground } from './glenz.js';
import { blendPicture } from './blob.js';
const r = x => E.ext(x), UP = 2, f32 = x => E.toF32(x, UP), mul = (a, b) => E.mul(a, b, UP), add = (a, b) => E.add(a, b, UP), sub = (a, b) => E.sub(a, b, UP);
const trunc = x => E.roundInt(x, 3), PI = r(3.1415);   // the demo's own pi
const COLS = 64, ROWS = 33, TEXT_ROW = 40, TEXT_H = 140, SPACE = 40;
const TEXT = ' fudge  prone  sublogic  acme  voxpod  litewerx  tbl  jello  inf  universe  quad  suburban  impact  qubla  trauma  rebels'
  + '  distortion  cncd  tpolm  eclipse  astroidea  badsector  spaceballs  endzeit  spinningkids  swamp  xtatic  soopadoopa  scoopex  tesko'
  + '  static bytes  orange  goof  exmortis  exceed  summer encounter organizers' + ' '.repeat(57);
// left edge of the letters a..z in font.png, and the end of z
const LETTER_X = [0, 128, 256, 368, 496, 624, 696, 828, 963, 1012, 1082, 1215, 1264, 1482, 1616, 1746, 1873, 2001, 2097, 2227, 2304, 2432, 2566, 2779, 2914, 3040, 3156];
// each of these cues brings the cloth closer and gives the scroll a push
const PUSH = new Map([[0x1312, 35], [0x133c, 40], [0x1412, 45], [0x143c, 45], [0x150a, 45], [0x160a, 40], [0x170a, 42]]);

export class ClothScene {
  constructor(backgrounds, font, topLeft, bottomLeft, right) {
    this.backgrounds = backgrounds.map(b => expandBackground(b, new Uint32Array(512 * 256)));
    this.font = font; this.captions = [[topLeft, 0, 0], [bottomLeft, 0, 60], [right, 411, 0]];
    this.columns = [];   // font.png column of every text column, -1 = blank
    for (const ch of TEXT) {
      if (ch === ' ') { for (let i = 0; i < SPACE; i++) this.columns.push(-1); continue; }
      const l = ch.charCodeAt(0) - 97; for (let x = LETTER_X[l]; x < LETTER_X[l + 1]; x++) this.columns.push(x);
    }
    this.texture = new Uint8Array(1024 * 256); const n = COLS * ROWS;   // the texture is a ring of 1024 text columns
    this.y = new Float32Array(n); this.z = new Float32Array(n); this.u = new Int32Array(n); this.v = new Int32Array(n); this.shade = new Int32Array(n);
  }
  setup(t0) {
    this.t0 = t0; this.texture.fill(255); this.z.fill(0); this.background = 0; this.written = 0; this.near = 16000;
    for (let i = 0; i < COLS * ROWS; i++) this.y[i] = -8000 + 500 * (i >> 6);
    this.push = 0; this.extra = 0; this.hit = false; this.angle = 0;
  }
  event(pos) {
    if (pos > 0x161f) this.push += 2;
    if (PUSH.has(pos)) { this.hit = true; this.push = PUSH.get(pos); }
  }
  // grid points turned by `angle` and projected: texture position and shade as 24.8 fixed point
  project(scroll) {
    const a = r(this.angle), sin64 = E.toF64(E.sin(a), UP), c = r(f32(E.cos(a))), s = r(f32(r(sin64))), ns = r(f32(r(-sin64)));
    const first = (scroll + 512) & 1023;
    for (let i = 0; i < COLS * ROWS; i++) {
      const x = r(-16000 + 500 * (i & 63)), y = r(this.y[i]);
      const X = trunc(add(mul(y, s), mul(x, c))), Y = trunc(add(mul(x, ns), mul(y, c)));
      const depth = E.toF64(sub(r(this.z[i]), r(11000)), UP) || 0.001, q = E.div(r(256), r(depth), UP);
      this.u[i] = trunc(r(f32(mul(add(r(first), mul(r(X), q)), r(256)))));
      this.v[i] = trunc(r(f32(mul(add(mul(r(Y), q), r(128)), r(256)))));
      this.shade[i] = trunc(mul(add(add(mul(q, r(this.near)), r(256)), r(256)), r(256)));
    }
  }
  // next frame's cloth: heights drift with a wave along x, depth = rings around a moving centre
  ripple(scroll) {
    const a = mul(r(scroll), PI), sixth = r(0.16666666666666666), wobble = b => trunc(add(mul(E.sin(b), r(20)), r(32)));
    const cx = wobble(mul(mul(a, r(0.0016666666666666666)), sixth)), cy = wobble(mul(sixth, mul(a, r(0.002)))), slow = r(Math.trunc(scroll / 6));
    const drift = Array.from({ length: COLS }, (_, i) => mul(E.sin(add(mul(mul(mul(r(i), PI), r(2)), r(0.014285714285714285)), mul(slow, r(0.05)))), r(170)));
    const phase = mul(slow, r(0.025)), rings = new Map();
    for (let j = 0, p = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++, p++) {
      this.y[p] = f32(add(drift[i], r(this.y[p])));
      const d2 = (i - cx) ** 2 + (j - cy) ** 2; let z = rings.get(d2);
      if (z === undefined) rings.set(d2, z = f32(mul(E.sin(add(mul(mul(mul(E.sqrt(r(d2), UP), PI), r(2)), r(0.02)), phase)), r(2500))));
      this.z[p] = z;
    }
  }
  // text columns that scrolled in since the last frame
  write(scroll) {
    for (; this.written < scroll; this.written++) {
      const col = this.columns[this.written]; if (col === undefined) continue;   // past the end of the text the ring keeps its columns
      for (let k = 0, q = TEXT_ROW * 1024 + (this.written & 1023); k < TEXT_H; k++, q += 1024) this.texture[q] = col < 0 ? 255 : this.font.pixels[k * this.font.width + col];
    }
  }
  drawBlock(surface, i, at) {
    const { u, v, shade, texture } = this, j = i + COLS, step = (a, b) => (b - a) << 8 >> 3;
    let u0 = u[i] << 8, v0 = v[i] << 8, s0 = shade[i] << 8, u1 = u[i + 1] << 8, v1 = v[i + 1] << 8, s1 = shade[i + 1] << 8;
    if (v0 >> 16 <= 20 || v1 >> 16 <= 20 || (v0 >> 16 >= 180 && v1 >> 16 >= 180)) return;
    const du0 = step(u[i], u[j]), dv0 = step(v[i], v[j]), ds0 = step(shade[i], shade[j]), du1 = step(u[i + 1], u[j + 1]), dv1 = step(v[i + 1], v[j + 1]), ds1 = step(shade[i + 1], shade[j + 1]);
    for (let row = 0; row < 8; row++, at += 512) {
      const du = (u1 - u0) >> 3, dv = (v1 - v0) >> 3, ds = (s1 - s0) >> 3;
      for (let x = 0, uu = u0, vv = v0, ss = s0; x < 8; x++, uu += du, vv += dv, ss += ds) {
        const texel = texture[((vv >> 16) << 10) + ((uu >> 16) & 1023)]; if (texel === 255) continue;
        const light = Math.max(0, Math.min(255, (ss >> 16) - texel - 1)), d = surface[at + x], R = (d >> 16) & 255, G = (d >> 8) & 255, B = d & 255;
        surface[at + x] = (R + ((255 - R) * light >> 8)) << 16 | (G + ((255 - G) * light >> 8)) << 8 | (B + ((255 - B) * light >> 8));
      }
      u0 += du0; v0 += dv0; s0 += ds0; u1 += du1; v1 += dv1; s1 += ds1;
    }
  }
  // the state after a frame, to go on from there later (Demo.save)
  static SAVE_EVERY = 50;
  save() {
    const { t0, background, written, near, push, extra, hit, angle } = this, ring = this.texture.slice(TEXT_ROW * 1024, (TEXT_ROW + TEXT_H) * 1024);   // the rest of the texture is blank
    return { t0, plain: { background, written, near, push, extra, hit, angle }, ring, y: this.y.slice(), z: this.z.slice() };
  }
  load(s) { this.setup(s.t0); Object.assign(this, s.plain); this.texture.set(s.ring, TEXT_ROW * 1024); this.y.set(s.y); this.z.set(s.z); }
  // what a frame leaves for the next one, without drawing (seeking)
  follow(t) { this.render(t, null); }
  render(t, surface) {
    const dt = E.toF64(sub(r(t), r(this.t0)), UP), scroll = trunc(add(mul(r(dt), r(9)), r(this.extra)));
    if (scroll < 10) this.angle = Math.fround(3.1415);
    if (this.near < 16000) this.near += 300;
    if (this.hit) this.near = 10000;
    if (surface) this.project(scroll);
    this.ripple(scroll);
    if (surface) surface.set(this.backgrounds[this.background]);
    this.background = (this.background + 1) % 10;
    this.write(scroll);
    if (surface) {
      for (let j = 0; j < 31; j++) for (let i = 1; i < 60; i++) this.drawBlock(surface, j * COLS + i, j * 8 * 512 + i * 8);
      for (const [png, x, y] of this.captions) blendPicture(surface, 512, png, x, y);
    }
    this.angle = f32(add(PI, mul(E.sin(mul(mul(mul(r(scroll), PI), r(0.0016666666666666666)), r(0.16666666666666666))), r(0.5))));
    this.hit = false; this.extra += this.push; if (this.push > 0) this.push--;
  }
}
