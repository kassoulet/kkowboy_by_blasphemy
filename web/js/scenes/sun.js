// scenes/sun.js - script slot 0 (frames 1-417 of the golden, music orders 0-4): the opening "sun".
// A 96x96 grid of points in the z=0 plane spins about the view axis; each projected point samples RAST.PNG (512x256 grey)
// and becomes an antialiased disc whose radius is that grey level times a zoom-dependent scale; the 8-bit picture then gets a
// feedback zoom blur toward a wandering centre (the "sun rays") and goes through a grey palette to the 32-bit surface.
// Original routines: precalc 0x30d10, frame 0x30f30, rotation matrix 0x2fff0/0x2ff10, disc 0x30590 (+ edge write 0x301e0),
// zoom blur 0x30a90 (span loop 0x30970), render(t) 0x312d0 with the KKLOGOO.PNG fade-in (0x372c0) and the fade out (0x39f00).
// x87: 64-bit precision, round to nearest (control word 0x37f), values stored as float32 where F() stands. Plain doubles give the same pictures; only the
// step number, a truncated product that is often a whole number but for the last bits, needs the 64-bit model.
import * as E from '../fpu64.js';
import { sin, cos } from '../libm.js';
import { drawSprite, fade } from '../sprite.js';

const W = 512, H = 256, GRID = 96, NPOINTS = GRID * GRID;
const F = Math.fround;

export class SunScene {
  // rast: Uint8Array(512*256) = RAST.PNG grey levels
  constructor(rast, logo) {
    this.rast = rast; this.logo = logo;   // logo: makeSprite(KKLOGOO.PNG)
    this.pic = new Uint8Array(W * H + W + 1);   // 8-bit picture (0x7aea60), + slack for the read past the end by the palette pass
    this.palette = new Uint32Array(256);         // grey ramp (0x9a0154): i -> 0x00iiiiii
    for (let i = 0; i < 256; i++) this.palette[i] = i * 0x10101;
    // bilinear weights in 16ths (0x7dea60): fx, fy in 0..15 -> [fx*fy, (16-fx)*fy, fx*(16-fy), rest]
    this.weights = new Uint8Array(16 * 16 * 4);
    for (let fx = 0; fx < 16; fx++) for (let fy = 0; fy < 16; fy++) {
      const o = (fx * 16 + fy) * 4, a = (fx * fy) >> 4, b = ((16 - fx) * fy) >> 4, c = (fx * (16 - fy)) >> 4;
      this.weights[o] = a; this.weights[o + 1] = b; this.weights[o + 2] = c; this.weights[o + 3] = 16 - a - b - c;
    }
    // the point grid (0x7e1a60): x = (i - 48.01) * 100, y = (j - 48.01) * 100, z = 0
    this.gx = new Float32Array(NPOINTS); this.gy = new Float32Array(NPOINTS);
    for (let j = 0, n = 0; j < GRID; j++) for (let i = 0; i < GRID; i++, n++) {
      this.gx[n] = (i + -48.01) * 100; this.gy[n] = (j + -48.01) * 100;
    }
    this.sx = new Float32Array(NPOINTS); this.sy = new Float32Array(NPOINTS);
    this.radius = new Float32Array(NPOINTS);         // kept from frame to frame: points off screen keep their old radius
    this.scale = 0;                                 // 0x7aea58, radius per grey level, computed at the end of the previous frame
  }

  // write v at pixel p unless the picture is already brighter there (0x301e0)
  plotMax(p, v) { if (v > this.pic[p]) this.pic[p] = v; }

  // antialiased filled disc of radius r at (x, y) (0x30590): horizontal spans of 0xff with edge pixels whose value is the
  // fractional coverage (from the 24.8 fixed-point span ends), first row by row, then the same along columns for the
  // steep parts of the outline.
  disc(x, y, r) {
    const pic = this.pic, bottom = F(y + r);
    if (!(bottom > 0)) return;
    const top = F(y - r);
    if (top >= 256) return;
    if (!(x + r > 0) || x - r >= 512) return;
    const r2 = F(r * r);
    const bandLo = -r * 0.707106781187 - 1;   // rows: |dy| inside the 45-degree band get edge pixels
    const bandHi = r + (1 - r * 0.292893218813);
    let row = Math.trunc(top);
    for (; ; row++) {
      if (row > bottom) break;
      if (row <= 0 || row >= 256) continue;
      const dy = F(row - y), q = r2 - dy * dy;
      if (0 > q) continue;
      const s = Math.sqrt(q), right8 = Math.trunc((x + s) * 256), left8 = Math.trunc((x - s) * 256);
      const xr = right8 >> 8, xl = left8 >> 8, line = row * W;
      if (xr >= 0 && xl < 512) {   // the solid span (with the original's clipping, including its overrun when both ends are off screen)
        if (xl < 0) pic.fill(0xff, line, line + xr + 1);
        if (xr > 511) { const a = line + xl + 1; pic.fill(0xff, Math.max(0, a), a + 511 - xl); }
        if (xr <= 511 && xl >= 0) pic.fill(0xff, line + xl + 1, line + xr + 1);
      }
      if (bandLo > dy) continue;
      if (bandHi < dy) continue;
      if (xr + 1 > 0 && xr + 1 < 512) this.plotMax(line + xr + 1, right8 & 0xff);
      if (xl > 0 && xl < 512) this.plotMax(line + xl, (0xff - left8) & 0xff);
    }
    // columns
    let col = Math.trunc(x - r);
    const xEnd = F(x + r), colLo = -r * 0.707106781187;
    for (; ; col++) {
      if (col > xEnd) return;
      const dx = F(col - x), q = r2 - dx * dx;
      if (!(0 <= q)) continue;
      const s = Math.sqrt(q), lower8 = Math.trunc((y + s) * 256), upper8 = Math.trunc((y - s) * 256);
      const yl = lower8 >> 8, yu = upper8 >> 8;
      if (colLo > dx) continue;
      if (bandHi < dx) continue;
      if (col <= 0 || col >= 512) continue;
      if (yl > 0 && yl < 255) this.plotMax((yl + 1) * W + col, lower8 & 0xff);
      if (yu > 0 && yu < 256) this.plotMax(yu * W + col, (0xff - upper8) & 0xff);
    }
  }

  // one span of the zoom blur (0x30970): pixels E = e0, e0+step, ... (until end) of the line at `line` become
  // (15 * bilinear sample at (u, v) + old value) / 16, (u, v) in 16.16 fixed point, u advancing by du per pixel
  blurSpan(e0, end, u, v, du, line, step) {
    const pic = this.pic, wt = this.weights;
    for (let e = e0; e !== end; e += step, u = (u + du) | 0) {
      const w = (((u & 0xffff) >> 12) << 6) + (((v & 0xffff) >> 12) << 2);
      const p = (v >> 16) * W + (u >> 16);
      const sample = pic[p] * wt[w + 3] + pic[p + 1] * wt[w + 2] + pic[p + W] * wt[w + 1] + pic[p + W + 1] * wt[w];
      pic[line + e] = ((sample * 15 + (pic[line + e] << 4)) >> 8) & 0xff;
    }
  }

  // feedback zoom toward (cx, cy) by k/65536 (0x30a90), in the original's order: upper-left, lower-left, upper-right,
  // lower-right quarters, each line walked from the centre outward (row 0 and column 0 are never touched)
  zoomBlur(cx, cy, k) {
    for (let row = cy; row > 0; row--) this.blurSpan(cx, 0, cx << 16, ((cy << 16) + (row - cy) * k) | 0, -k, row * W, -1);
    for (let row = cy + 1; row < H; row++) this.blurSpan(cx, 0, cx << 16, ((cy << 16) + (row - cy) * k) | 0, -k, row * W, -1);
    for (let row = cy; row > 0; row--) this.blurSpan(cx + 1, W, ((cx << 16) + k) | 0, ((cy << 16) + (row - cy) * k) | 0, k, row * W, 1);
    for (let row = cy + 1; row < H; row++) this.blurSpan(cx + 1, W, ((cx << 16) + k) | 0, ((cy << 16) + (row - cy) * k) | 0, k, row * W, 1);
  }

  // step n of the scene (first half of 0x30f30): projected points and disc radii; returns the centre of the sun.
  // Kept from frame to frame: `scale`, and the radius of the points that are off the screen
  movePoints(n) {
    const m = 10 * n + 540, mt = m * 0.31831927423205475;
    const sunX = F(sin(mt * 0.008333333333333333) * 100 + 256), sunY = F(sin(mt * 0.011111111111111112) * 70 + 128);
    const wave = sin(m * 3.1415 * 0.0001426126640045636 + 4.6158), z = F(Math.max(10, wave * 2500 + 2500 + 10));   // camera distance
    // rotation about the view axis (0x2fff0: a full 4x4 product, the other two angles are 0). The points lie in the plane z = 0, so all are z away
    const angle = F(n * 0.0045), c = F(cos(angle)), s = F(sin(angle)), q = 256 / z, scale = this.scale, { gx, gy, sx, sy, radius, rast } = this;
    for (let i = 0; i < NPOINTS; i++) {
      sx[i] = F(gy[i] * s + gx[i] * c) * q + 256; sy[i] = F(gy[i] * c - gx[i] * s) * q + 128; const X = sx[i], Y = sy[i];
      if (X > 0 && X < 512 && Y > 0 && Y < 256) radius[i] = rast[(Y | 0) * W + (X | 0)] * scale;
    }
    // next frame's scale: distance between the first two projected points / 350
    const dx = sx[1] - sx[0], dy = sy[1] - sy[0]; this.scale = F(Math.sqrt(dx * dx + dy * dy) * 0.002857142857142857);
    return [sunX, sunY];
  }
  // the picture for step n (0x30f30)
  drawPicture(n) {
    const pic = this.pic, [sunX, sunY] = this.movePoints(n), { sx, sy, radius } = this;
    pic.fill(0, 0, W * H);
    for (let i = 0; i < NPOINTS; i++) if (radius[i] > 0.7) this.disc(sx[i], sy[i], radius[i]);
    this.zoomBlur(Math.trunc(sunX), Math.trunc(sunY), 0xfd84 - n);
  }

  // the step at time t: trunc(0.3 * (t - t0)) at 64 bits. 0.3 is a little less than 3/10 there, so every 7th tick (0.1 s) still belongs to the step before
  static step(t, t0) { return E.fist(E.mul(E.sub(E.ext(t), E.ext(t0), 0), E.ext(0.3), 0), 3); }
  // the state a frame at time t leaves for the next one, without drawing (seeking)
  follow(t, t0) { this.movePoints(SunScene.step(t, t0)); }
  // render(t) of the part (0x312d0), t and t0 in 1/100 s (demo clock); fadeFrom = time of the music event 0x420 (order 4 row 0x20)
  // or null before it
  render(t, t0, fadeFrom, surface) {
    this.drawPicture(SunScene.step(t, t0));
    // grey palette to the 32-bit surface; the original loop runs over pixels 0x20000..1, so pixel 0 is never written
    for (let i = 1; i < W * H; i++) surface[i] = this.palette[this.pic[i]];
    drawSprite(this.logo, surface, W, H, 0x22, 0x5e, Math.max(0, Math.min(1, (t - t0 - 700) * 0.002)));   // logo opacity: 0 until 7 s into the scene, 1 five seconds later
    if (fadeFrom !== null) fade(surface, Math.max(0, 1 - (t - fadeFrom) * 0.006));
  }
}
