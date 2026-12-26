// scenes/purple.js - script slot 1 (music 05:00 - 08:0a): "purple + blasphemy", the two group names (os1.png, os2.png, os3.png)
// on a teal background that fades in from black.
// Original: part vtable 0x1058d4: load 0x2dfc0 (the three sprites), setup(t0) 0x2e0c0, render(t) 0x2e120, event 0x2e720.
//
// The part also builds, every frame, a 3D curve of 1024 points (a ring of radius ~80 wound with two rippling loops, tilted and
// slowly turning) whose brightness falls with the cube of the depth and flashes on six music cues; it is drawn with the additive
// antialiased curve plotter (curve.js). In this run, however, the x87 is at 24-bit precision (README), the plotter's fixed-point
// conversion collapses every coordinate to 0, and all of those splats pile up on the top-left 2x2 pixels: only pixel (1,1)
// survives the flip's border blanking. Reproduced as is: the whole curve is still computed (its subdivision depends on the
// projected points), it just lands in one corner.
import * as X from '../fpu24.js';
import { drawSprite, fade } from '../sprite.js';
import { Curves } from '../curve.js';
import { multiply, rotateX, rotateY, translate, transform } from '../matrix.js';

const W = 512, H = 256, NPOINTS = 1024;
const F = Math.fround;

// palette for the curve brightness: 256 steps from (0,0,0) to (30,70,110) (0x50380: float accumulation from 0.5, truncated),
// as 0x00RRGGBB
export function gradient(from, to, count) {
  const inv = X.div(1, count), pal = new Uint32Array(count);
  const d = [0, 1, 2].map(c => F(X.mul(X.sub(F(to[c]), F(from[c])), inv)));
  const v = [0, 1, 2].map(c => F(X.add(F(from[c]), 0.5)));
  for (let i = 0; i < count; i++) {
    const rgb = [0, 0, 0];
    for (let c = 0; c < 3; c++) { rgb[c] = X.trunc(v[c]) & 255; v[c] = F(X.add(v[c], d[c])); }
    pal[i] = (rgb[0] << 16 | rgb[1] << 8 | rgb[2]) >>> 0;
  }
  return pal;
}

export class PurpleScene {
  // sprites: makeSprite() of os1.png, os2.png, os3.png
  constructor(sprites) {
    this.sprites = sprites;
    this.curves = new Curves(X);
    this.palette = gradient([0, 0, 0], [30, 70, 110], 256);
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
    const a = X.mul(i, 12.566370614359172), b = X.mul(a, 0.001953125);      // 4 pi i, and that / 512
    const c = X.mul(i, 6.283185307179586);                                   // 2 pi i
    // a small loop of radius r1 around a ring of radius r2: (3 cos b, r1 sin b) and (r1 cos b, 3 sin b) give the two radii R1, R2
    const r1 = X.mul(X.add(X.mul(X.sin(X.mul(c, 0.015625)), 0.4), 0.6), 20);
    const sb = X.sin(b), cb = X.cos(b);
    const y1 = X.mul(r1, sb), x1 = X.mul(cb, 3);
    const R1 = X.sqrt(X.add(X.mul(y1, y1), X.mul(x1, x1)));
    const x2 = X.mul(r1, cb), y2 = X.mul(sb, 3);
    const R2 = X.sqrt(X.add(X.mul(y2, y2), X.mul(x2, x2)));
    const e = X.mul(i, 43.982297150257104);                                  // 14 pi i
    const q = X.mul(c, 0.25), w = X.mul(c, 0.0009765625);
    const z = X.add(X.mul(X.sin(q), F(R1)), X.mul(X.sin(w), 20));
    const ang = X.mul(a, 0.0009765625);
    return { phase: X.mul(e, 0.0009765625), loop: X.mul(X.cos(q), F(R2)), bend: X.mul(X.cos(w), 10), cos: X.cos(ang), sin: X.sin(ang), z: F(z) };
  }
  // the 1024 points of the curve in object space (recomputed every frame), d5 = (t - t0) * 0.005
  curvePoint(i, d5, out) {
    const s = this.shape[i], r2 = X.mul(X.add(X.mul(X.sin(X.add(s.phase, d5)), 0.3), 0.7), 80), u = X.add(X.add(r2, s.loop), s.bend);
    out[0] = F(X.mul(s.cos, u)); out[1] = F(X.mul(s.sin, u)); out[2] = s.z;
    return out;
  }

  // render(t) 0x2e120 into the 32-bit surface; t in 1/100 s
  render(t, surface) {
    const d = X.sub(t, this.t0);
    // background (3, 22, 30) * min(1, 0.0031 d)
    const k = X.mul(d, 0.0031), s = 1 > k ? k : 1;
    surface.fill((X.trunc(X.mul(s, 3)) & 255) << 16 | (X.trunc(X.mul(s, 22)) & 255) << 8 | (X.trunc(X.mul(s, 30)) & 255));
    // brightness: 0.8, plus a flash 0.8 * 0.5^(0.018 (t - cue)) after each cue
    const amp = F(X.add(X.mul(X.pow(0.5, X.mul(X.sub(t, this.flashTime), this.decay)), this.flash), 0.8));
    this.curves.setPalette(this.palette);
    // camera: tilt -0.8 about x, turn 0.0031 d about y, 110 units away
    const M = multiply(X, multiply(X, rotateX(X, F(-0.8)), rotateY(X, F(X.mul(d, 0.0031)))), translate(0, 0, 110));
    const d5 = X.mul(d, 0.005), p = new Float32Array(3), q = new Float32Array(3);
    for (let i = 0; i < NPOINTS; i++) {
      this.curvePoint(i, d5, p);
      // (the original adds a velocity, itself the sum of an acceleration field that is never set: +0)
      transform(X, M, F(p[0] + 0), F(p[1] + 0), F(p[2] + 0), q);
      const z = q[2] < 1 ? 1 : q[2], inv = X.div(1, z), pt = this.points[i];
      pt.x = F(X.add(X.mul(X.mul(120, q[0]), inv), 256));
      pt.y = F(X.sub(128, X.mul(X.mul(120, q[1]), inv)));
      const level = X.trunc(X.div(X.mul(X.mul(amp, 256), 21952), X.mul(X.mul(z, z), z)));   // 1/z^3, z = 28 -> amp * 256
      pt.c = this.curves.log[level >= 255 ? 255 : level];
    }
    this.curves.loop(surface, W, H, this.points, NPOINTS);
    drawSprite(this.sprites[0], surface, W, H, 0, 0x67, 1);
    drawSprite(this.sprites[1], surface, W, H, 0x7b, 0x2b, 1);
    drawSprite(this.sprites[2], surface, W, H, 0x110, 0x67, 1);
    const f = F(X.mul(d, 0.0051));   // fade in over 1.96 s
    if (1 > f) fade(surface, f);
  }
}
