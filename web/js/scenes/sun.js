// scenes/sun.js - script slot 0 (frames 1-416 of the golden, music orders 0-4): the opening "sun".
// A 96x96 grid of points in the z=0 plane spins about the view axis; each projected point samples RAST.PNG (512x256 grey)
// and becomes an antialiased disc whose radius is that grey level times a zoom-dependent scale; the 8-bit picture then gets a
// feedback zoom blur toward a wandering centre (the "sun rays") and goes through a grey palette to the 32-bit surface.
// Original routines: precalc 0x30d10, frame 0x30f30, rotation matrix 0x2fff0/0x2ff10, disc 0x30590 (+ edge write 0x301e0),
// zoom blur 0x30a90 (span loop 0x30970), render(t) 0x312d0 with the KKLOGOO.PNG fade-in (0x372c0) and the fade out (0x39f00).
// All float arithmetic is the x87 at 24-bit precision (fpu24.js), in the original operation order.
import * as X from '../fpu24.js';
import { drawSprite, fade } from '../sprite.js';

const W = 512, H = 256, GRID = 96, NPOINTS = GRID * GRID;
const F = Math.fround;

export class SunScene {
  // rast: Uint8Array(512*256) = RAST.PNG grey levels; start: {scale, radius: Float32Array(9216)} = the state the scene
  // carries between frames (see data/intro_state.js: the golden starts in the middle of this scene)
  constructor(rast, logo, start) {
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
    // the point grid (0x7e1a60): x = (i - 48.01) * 100, y = (j - 48.01) * 100, z = 0. The precalc ran at load time, before the
    // demo switched the x87 to 24-bit precision: double arithmetic, rounded to float32 by the store
    this.gx = new Float32Array(NPOINTS); this.gy = new Float32Array(NPOINTS);
    for (let j = 0, n = 0; j < GRID; j++) for (let i = 0; i < GRID; i++, n++) {
      this.gx[n] = (i + -48.01) * 100; this.gy[n] = (j + -48.01) * 100;
    }
    this.sx = new Float32Array(NPOINTS); this.sy = new Float32Array(NPOINTS); this.sz = new Float32Array(NPOINTS);
    this.radius = Float32Array.from(start.radius);   // kept from frame to frame: points off screen keep their old radius
    this.scale = F(start.scale);                    // 0x7aea58, radius per grey level, computed at the end of the previous frame
  }

  // rotation about z by `angle` as 0x2fff0 builds it: identity * Rx(0) * Ry(0) * Rz(angle), 4x4 float32 row-major
  static matrix(angle) {
    const s = X.sin(angle), c = X.cos(angle);
    const mul = (A, B) => {   // 0x2ff10: A = A * B, each element ((a0*b0 + a1*b1) + a2*b2) + a3*b3 in the order a1*b1 first
      const R = new Float32Array(16);
      for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) {
        const a = row * 4;
        let v = X.add(X.mul(A[a + 1], B[4 + col]), X.mul(A[a], B[col]));
        v = X.add(v, X.mul(A[a + 2], B[8 + col])); v = X.add(v, X.mul(A[a + 3], B[12 + col]));
        R[a + col] = v;
      }
      return R;
    };
    const ident = () => { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
    // the first two angles are always 0 here: Rx(0) = rows (1,0,0) (0,c,-s) (0,s,c), Ry(0) = rows (c,0,s) (0,1,0) (-s,0,c)
    // with c = 1 and s = 0, the -s entries being -0
    const rx = ident(); rx[6] = -0; rx[9] = 0; const ry = ident(); ry[2] = 0; ry[8] = -0;
    const rz = ident(); rz[0] = F(c); rz[5] = F(c); rz[4] = F(s); rz[1] = F(-s);
    return mul(mul(mul(ident(), rx), ry), rz);
  }

  // write v at pixel p unless the picture is already brighter there (0x301e0)
  plotMax(p, v) { if (v > this.pic[p]) this.pic[p] = v; }

  // antialiased filled disc of radius r at (x, y) (0x30590): horizontal spans of 0xff with edge pixels whose value is the
  // fractional coverage (from the 24.8 fixed-point span ends), first row by row, then the same along columns for the
  // steep parts of the outline.
  disc(x, y, r) {
    const pic = this.pic, bottom = X.add(y, r);
    if (!(bottom > 0)) return;
    const top = X.sub(y, r);
    if (top >= 256) return;
    if (!(X.add(x, r) > 0)) return;
    if (X.sub(x, r) >= 512) return;
    const r2 = X.mul(r, r);
    const bandLo = X.add(X.mul(-r, 0.707106781187), -1.0);             // rows: |dy| inside the 45-degree band get edge pixels
    const bandHi = X.add(r, X.sub(1, X.mul(r, 0.292893218813)));
    let row = X.trunc(top);
    for (; ; row++) {
      const fy = F(row);
      if (fy > bottom) break;
      if (row <= 0 || row >= 256) continue;
      const dy = X.sub(fy, y), q = X.sub(r2, X.mul(dy, dy));
      if (0 > q) continue;
      const s = X.sqrt(q), right = X.add(s, x), left = X.sub(x, s);
      const right8 = X.trunc(X.mul(right, 256)), left8 = X.trunc(X.mul(left, 256));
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
    let col = X.trunc(X.sub(x, r));
    const r2c = X.mul(r, r), xEnd = X.add(x, r), colLo = X.mul(-r, 0.707106781187);
    for (; ; col++) {
      const fx = F(col);
      if (fx > xEnd) return;
      const dx = X.sub(fx, x), q = X.sub(r2c, X.mul(dx, dx));
      if (!(0 <= q)) continue;
      const s = X.sqrt(q), lower = X.add(s, y), upper = X.sub(y, s);
      const lower8 = X.trunc(X.mul(lower, 256)), upper8 = X.trunc(X.mul(upper, 256));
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

  // step n = trunc(0.3 * (t - t0)) of the scene (first half of 0x30f30): projected points and disc radii; returns the centre of the sun.
  // Kept from frame to frame: `scale`, and the radius of the points that are off the screen
  movePoints(n) {
    const m = 10 * n + 540, mt = X.mul(m, 0.31831927423205475);
    const sunX = X.add(X.mul(X.sin(X.mul(mt, 0.008333333333333333)), 100), 256);
    const sunY = X.add(X.mul(X.sin(X.mul(mt, 0.011111111111111112)), 70), 128);
    const angle = X.add(X.mul(n, 0.0045), 0);   // 0x9a065c, zeroed at the start of every frame then incremented
    const wave = X.sin(X.add(X.mul(X.mul(m, 3.1415), 0.0001426126640045636), 4.6158));
    const dist = X.add(X.add(X.mul(wave, 2500), 2500), 10);   // camera distance, at least 10
    const camZ = 10 >= dist ? F(10) : F(dist);
    const M = SunScene.matrix(angle);
    const { gx, gy, sx, sy, sz, radius, rast } = this;
    for (let i = 0; i < NPOINTS; i++) {
      const x = gx[i], y = gy[i], z = 0;
      const px = X.add(X.add(X.mul(y, M[4]), X.mul(x, M[0])), X.mul(z, M[8]));
      const py = X.add(X.add(X.mul(x, M[1]), X.mul(y, M[5])), X.mul(z, M[9]));
      let pz = X.add(X.add(X.add(X.mul(x, M[2]), X.mul(y, M[6])), X.mul(z, M[10])), camZ);
      if (pz === 0) pz = F(0.001);
      const q = X.div(256, pz);
      sx[i] = X.add(X.mul(px, q), 256); sy[i] = X.add(X.mul(q, py), 128); sz[i] = pz;
      if (sx[i] > 0 && sx[i] < 512 && sy[i] > 0 && sy[i] < 256)
        radius[i] = X.mul(rast[X.trunc(sy[i]) * W + X.trunc(sx[i])], this.scale);
    }
    // next frame's scale: distance between the first two projected points / 350
    const ddx = X.sub(sx[1], sx[0]), ddy = X.sub(sy[1], sy[0]);
    this.scale = X.mul(X.sqrt(X.add(X.mul(ddx, ddx), X.mul(ddy, ddy))), 0.002857142857142857);
    return [sunX, sunY];
  }
  // the picture for step n (0x30f30)
  drawPicture(n) {
    const pic = this.pic, [sunX, sunY] = this.movePoints(n), { sx, sy, radius } = this;
    pic.fill(0, 0, W * H);
    for (let i = 0; i < NPOINTS; i++) if (radius[i] > 0.7) this.disc(sx[i], sy[i], radius[i]);
    this.zoomBlur(X.trunc(sunX), X.trunc(sunY), 0xfd84 - n);
  }

  // the state a frame at time t leaves for the next one, without drawing (seeking)
  follow(t, t0) { this.movePoints(X.trunc(X.mul(X.sub(t, t0), 0.3))); }
  // render(t) of the part (0x312d0), t and t0 in 1/100 s (demo clock); fadeFrom = time of the music event 0x420 (order 4 row 0x20)
  // or null before it
  render(t, t0, fadeFrom, surface) {
    const d = X.sub(t, t0);
    this.drawPicture(X.trunc(X.mul(d, 0.3)));
    // grey palette to the 32-bit surface; the original loop runs over pixels 0x20000..1, so pixel 0 is never written
    for (let i = 1; i < W * H; i++) surface[i] = this.palette[this.pic[i]];
    const a = X.mul(X.add(d, -700), 0.002);   // logo opacity: 0 until 7 s into the scene, 1 five seconds later
    drawSprite(this.logo, surface, W, H, 0x22, 0x5e, a <= 0 ? 0 : a >= 1 ? 1 : a);
    if (fadeFrom !== null) { const f = X.sub(1, X.mul(X.sub(t, fadeFrom), 0.006)); fade(surface, 0 >= f ? 0 : f); }
  }
}
