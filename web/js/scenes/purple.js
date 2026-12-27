// scenes/purple.js - script slot 1 (music 05:00 - 08:0a): "purple + blasphemy", the two group names (os1.png, os2.png, os3.png)
// on a teal background that fades in from black.
// Original: part vtable 0x1058d4: load 0x2dfc0 (the three sprites), setup(t0) 0x2e0c0, render(t) 0x2e120, event 0x2e720.
//
// Every frame a 3D curve of 1024 points (a ring of radius ~80 wound with two rippling loops, tilted and slowly turning) is drawn behind them with the additive
// antialiased curve plotter (curve.js); its brightness falls with the cube of the depth and flashes on six music cues.
// x87: 64-bit precision, round to nearest. The values of a frame go through the 64-bit model, those of a point through doubles (see round.js).
import * as E from '../fpu64.js';
import { sin, cos } from '../libm.js';
import { drawSprite, fade } from '../sprite.js';
import { Curves } from '../curve.js';
import { multiply, rotateX, rotateY, translate, transform } from '../three/matrix64.js';
import { gradient64, pow64 } from './glenz.js';

const W = 512, H = 256, NPOINTS = 1024;
const F = Math.fround, r = x => E.ext(x), mul = (a, b) => E.mul(a, b, 0), add = (a, b) => E.add(a, b, 0), sub = (a, b) => E.sub(a, b, 0), f32 = x => E.toF32(x, 0), f64 = x => E.toF64(x, 0);
const TAU = 2 * Math.PI;

// palette for a curve's brightness: 256 steps from black to a colour, as 0x00RRGGBB
export function glow(to) { const Q = gradient64(new Uint8Array(768), [0, 0, 0], to, 0, 256, 0); return Uint32Array.from({ length: 256 }, (_, i) => Q[3 * i] << 16 | Q[3 * i + 1] << 8 | Q[3 * i + 2]); }

export class PurpleScene {
  // sprites: makeSprite() of os1.png, os2.png, os3.png
  constructor(sprites) {
    this.sprites = sprites;
    this.curves = new Curves(0);
    this.palette = glow([30, 70, 110]);
    this.points = Array.from({ length: NPOINTS }, () => ({ x: 0, y: 0, c: 0 }));
    this.shape = Array.from({ length: NPOINTS }, (_, i) => PurpleScene.pointShape(i));
    this.t0 = 0; this.flashTime = 0; this.flash = 0; this.decay = 0;
  }

  // setup(t0) 0x2e0c0: the curve tables (gain 2), no flash yet
  setup(t0) {
    this.t0 = t0; this.flashTime = t0; this.flash = 0; this.decay = 0.01;
    this.curves.setup(2);
  }

  // music cues (0x2e720): 05:10 05:34 06:10 06:30 07:10 07:32 restart the brightness flash (04:10 and 04:32 are also listed but
  // come before this part starts)
  event(pos, time) {
    if ([0x410, 0x432, 0x510, 0x534, 0x610, 0x630, 0x710, 0x732].includes(pos)) { this.flash = 0.8; this.decay = 0.018; this.flashTime = time; }
  }

  // what does not change with time at point i of the curve: the original computes it again for every picture
  static pointShape(i) {
    const b = TAU * i / 256, c = TAU * i / 4, w = TAU * i / 1024;   // turns: 4 and 256 loops, and once around the ring
    // a small loop of radius r1 around a ring of radius r2: (3 cos b, r1 sin b) and (r1 cos b, 3 sin b) give the two radii R1, R2
    const r1 = (sin(TAU * i / 64) * 0.4 + 0.6) * 20, sb = sin(b), cb = cos(b);
    const R1 = F(Math.sqrt((r1 * sb) ** 2 + (cb * 3) ** 2)), R2 = F(Math.sqrt((r1 * cb) ** 2 + (sb * 3) ** 2));
    const ang = 2 * w;
    return { phase: 7 * w, side: cos(c) * R2 + cos(w) * 10, cos: cos(ang), sin: sin(ang), z: F(sin(c) * R1 + sin(w) * 20) };
  }

  // render(t) 0x2e120 into the 32-bit surface; t in 1/100 s
  render(t, surface) {
    const d = f64(sub(r(t), r(this.t0)));
    // background (3, 22, 30) * min(1, 0.0031 d)
    const k = f64(mul(r(d), r(0.0031))), s = r(1 > k ? k : 1), level = c => E.fist(mul(s, r(c)), 3);
    surface.fill(level(3) << 16 | level(22) << 8 | level(30));
    // brightness: 0.8, plus a flash 0.8 * 0.5^(0.018 (t - cue)) after each cue
    const amp = f32(add(mul(r(pow64(0.5, mul(sub(r(t), r(this.flashTime)), r(this.decay)), 0)), r(this.flash)), r(0.8)));
    this.curves.setPalette(this.palette);
    // camera: tilt -0.8 about x, turn 0.0031 d about y, 110 units away
    const M = multiply(multiply(rotateX(F(-0.8), 0), rotateY(f32(mul(r(d), r(0.0031))), 0), 0), translate(0, 0, 110), 0);
    const time = f64(mul(r(d), r(0.005))), bright = amp * 256 * 21952, q = [0, 0, 0];
    for (let i = 0; i < NPOINTS; i++) {
      const { phase, side, cos: c, sin: s, z: z0 } = this.shape[i], ring = (sin(phase + time) * 0.3 + 0.7) * 80 + side, pt = this.points[i];
      transform(M, F(c * ring), F(s * ring), z0, 0, q);
      const z = Math.max(1, q[2]);
      pt.x = F(120 * q[0] / z + 256); pt.y = F(128 - 120 * q[1] / z);
      pt.c = this.curves.log[Math.min(255, Math.floor(bright / (z * z * z)))];   // 1/z^3, z = 28 -> amp * 256
    }
    this.curves.loop(surface, W, H, this.points, NPOINTS);
    drawSprite(this.sprites[0], surface, W, H, 0, 0x67, 1);
    drawSprite(this.sprites[1], surface, W, H, 0x7b, 0x2b, 1);
    drawSprite(this.sprites[2], surface, W, H, 0x110, 0x67, 1);
    const f = f32(mul(r(d), r(0.0051)));   // fade in over 1.96 s
    if (1 > f) fade(surface, f);
  }
}
