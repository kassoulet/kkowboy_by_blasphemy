// scenes/warp.js - script slot 2 (music 08:0a - 0a:0a, frames 1050-1289): a warped grid of shaded 8x8 cells in a 256x128 buffer,
// doubled to the screen, with two 3D curves (in this run collapsed to one pixel like slot 1's, see curve.js).
// Original: part vtable 0x1057c4, setup 0x29a90, render 0x29bb0, cues 0x2a350 (re/NOTES.md Session 18).
import * as X from '../fpu24.js';
import { Curves } from '../curve.js';
import { identity, multiply, rotateX, rotateY, rotateZ, translate, transform } from '../matrix.js';
import { gradient } from './purple.js';
const F = Math.fround;

// 0x28cf0: the bilinear corner weights of an 8x8 cell, for each pixel (col, row) of the cell, 4 bytes:
// floor(255 * w / 64) with w = (8-col)(8-row), col (8-row), (8-col) row, col row
export function cellWeights() {
  const t = new Uint8Array(8 * 8 * 4);
  for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) {
    const o = (row * 8 + col) * 4, c = 8 - col, r = 8 - row;
    t[o] = (c * 255 * r / 64) | 0; t[o + 1] = (r * col * 255 / 64) | 0;
    t[o + 2] = (c * 255 * row / 64) | 0; t[o + 3] = (row * col * 255 / 64) | 0;
  }
  return t;
}

// 0x298f0: double a w x h image (src, rows srcPitch pixels apart) into dst (2w x 2h, rows dstPitch apart): even rows take the source
// pixel and the average of it and its right neighbour (bytes masked 0xfefefe, so the top byte is dropped), the last two pixels of a
// row copy the source's last pixel; odd rows are the average of the rows above and below (bytes halved first, top byte kept); the
// last row repeats the one above
export function upscale2x(src, w, h, srcPitch, dst, dstPitch) {
  const evenRow = (s, d) => {
    for (let x = 0; x < w - 1; x++) {
      const a = src[s + x], b = src[s + x + 1];
      dst[d + 2 * x] = a;
      dst[d + 2 * x + 1] = (((a & 0xfefefe) + (b & 0xfefefe)) >>> 1);
    }
    dst[d + 2 * w - 1] = src[s + w - 1];
    dst[d + 2 * w - 2] = dst[d + 2 * w - 1];
  };
  evenRow(0, 0);
  for (let y = 0; y < h - 1; y++) {
    const d0 = 2 * y * dstPitch, d1 = d0 + dstPitch, d2 = d1 + dstPitch;
    evenRow((y + 1) * srcPitch, d2);
    for (let x = 0; x < 2 * w; x++) dst[d1 + x] = (((dst[d0 + x] >>> 1) & 0x7f7f7f7f) + ((dst[d2 + x] >>> 1) & 0x7f7f7f7f)) >>> 0;
  }
  const last = (2 * h - 1) * dstPitch;
  dst.copyWithin(last, last - dstPitch, last - dstPitch + 2 * w);
}

// first half of 0x293a0(d), d = t - t0: the grid's 17 x 33 vertices (rows r, columns c, centre at r = 8, c = 16), in 8.8-ish
// integer units: x = trunc(120 (0.7 + 0.6 cos(0.6 r + 0.03 d))) * (16 - c), y = trunc(120 (0.7 + 0.6 cos(0.8 c + 0.03 d))) * (8 - r)
// (tables 0x742260 / 0x742b24, 33 entries per row)
export function gridVertices(d, gx, gy) {
  const T = X.mul(d, 0.03);
  const wave = (k, f) => X.trunc(X.mul(X.add(X.mul(X.cos(X.add(X.mul(k, f), T)), 0.6), 0.7), 120));
  const across = Array.from({ length: 17 }, (_, r) => wave(r, 0.6)), down = Array.from({ length: 33 }, (_, c) => wave(c, 0.8));
  for (let r = 0; r < 17; r++) for (let c = 0; c < 33; c++) {
    gx[r * 33 + c] = Math.imul(across[r], 16 - c);
    gy[r * 33 + c] = Math.imul(down[c], 8 - r);
  }
}

// one sample of the feedback warp (0x32588's body): bilinear blend of the 2x2 pixels at p with weights w[0..3] (0..255, sum ~255),
// computed with the magic-number trick: each pixel's B and R bytes and its G byte 32 bits higher form an integer, weighted sums on
// the x87, + 1.5 * 2^60, and the bytes of the double read back (B, R from the low dword, G from byte 4). At the 24-bit precision this
// part runs with, only G survives (coarsely) and the B, R bytes come out 0: the scene is green.
const MAGIC60 = 1729382256910270464;   // 1.5 * 2^60 (0x106304)
const d64 = new Float64Array(1), u32 = new Uint32Array(d64.buffer);
// Every product and sum here is exact in a double before it is rounded to 24 bits, so F(a op b) is the x87 result.
const packed = v => (v & 0xff00ff) + ((v >>> 8) & 0xff) * 4294967296;
function blend(img, p, w0, w1, w2, w3) {
  let acc = F(w0 * packed(img[p]));
  acc = F(F(w1 * packed(img[p + 1])) + acc);
  acc = F(F(w2 * packed(img[p + 512])) + acc);
  acc = F(F(w3 * packed(img[p + 513])) + acc);
  d64[0] = F(acc + MAGIC60);
  return ((u32[0] & 0xffff00ff) | ((u32[1] & 0xff) << 8)) >>> 0;
}

// 0x32588: 8 pixels from img[dst] in steps of dir (+-1), each = 7/8 of the sample at displacement (u, v) (8.8 fixed point,
// relative to the pixel itself) + 1/8 of its old value; (u, v) advance by (du, dv). img rows are 512 pixels apart.
function span(img, wt, dst, u, v, du, dv, dir) {
  for (let i = 0; i < 8; i++, dst += dir, u = (u + du) | 0, v = (v + dv) | 0) {
    const t = (((u & 0xff) >> 3) | (v & 0xe0)) & 0xfc;
    const s = blend(img, dst + (u >> 8) + (v >> 8) * 512, wt[t], wt[t + 1], wt[t + 2], wt[t + 3]);
    const old = img[dst];
    img[dst] = ((s - ((s >>> 3) & 0x1f1f1f)) + ((old >>> 3) & 0x1f1f1f)) >>> 0;
  }
}

const div8 = v => (v / 8) | 0;   // the original's signed division by 8 (rounds toward 0)
// one 8x8 cell (0x28de0 / 0x28f40 / 0x290b0 / 0x29220: the same walk from a different start corner): corners q = [TL, TR, BL, BR]
// of the displacement grid ({x, y}); start = index of the corner the walk starts from (its pixel is the first written), the walk goes
// along the row toward the other corner of that row, then row by row toward the other side
function cell(img, wt, x0, y0, q, start) {
  const sx = start & 1, sy = start >> 1;
  const S = q[start], A = q[start ^ 1], D = q[start ^ 2], O = q[start ^ 3];
  let dst = (y0 + 7 * sy) * 512 + x0 + 7 * sx;
  const dir = sx ? -1 : 1, rowDir = sy ? -512 : 512;
  let u = S.x, v = S.y, du = div8(A.x - S.x), dv = div8(A.y - S.y);
  const ru = div8(D.x - S.x), rv = div8(D.y - S.y), ddu = div8(div8(O.x - D.x) - du), ddv = div8(div8(O.y - D.y) - dv);
  for (let row = 0; row < 8; row++) {
    span(img, wt, dst, u, v, du, dv, dir);
    dst += rowDir; u += ru; v += rv; du += ddu; dv += ddv;
  }
}

// second half of 0x293a0: the 32 x 16 cells of the 256x128 view, in four quadrants walked from the centre outward (lower right,
// lower left, upper right, upper left), each cell sampling the view itself as it is being rewritten
export function warpCells(img, wt, gx, gy) {
  const P = (r, c) => ({ x: gx[r * 33 + c], y: gy[r * 33 + c] });
  const doCell = (r, c, start) => cell(img, wt, c * 8, r * 8, [P(r, c), P(r, c + 1), P(r + 1, c), P(r + 1, c + 1)], start);
  for (let r = 8; r < 16; r++) for (let c = 16; c < 32; c++) doCell(r, c, 0);
  for (let r = 8; r < 16; r++) for (let c = 15; c >= 0; c--) doCell(r, c, 1);
  for (let r = 7; r >= 0; r--) for (let c = 16; c < 32; c++) doCell(r, c, 2);
  for (let r = 7; r >= 0; r--) for (let c = 15; c >= 0; c--) doCell(r, c, 3);
}

// the part (setup 0x29a90, render 0x29bb0, cues 0x2a350). view: the second surface (512 x 128 pixels, of which the scene uses the
// left 256 x 128), kept between frames like the original's buffer.
export class WarpScene {
  constructor() {
    this.view = new Uint32Array(512 * 128);
    this.curves = new Curves(X);
    this.palettes = [gradient([0, 0, 0], [50, 130, 200], 256), gradient([0, 0, 0], [147, 55, 6], 256)];
    this.points = [0, 1].map(() => Array.from({ length: 200 }, () => ({ x: 0, y: 0, c: 0 })));
    this.shapes = [0, 1].map(j => WarpScene.pointShape(j));
    this.gx = new Int32Array(17 * 33); this.gy = new Int32Array(17 * 33);
  }
  setup(t0) {
    this.weights = cellWeights();
    this.curves.setup(2);
    this.t0 = t0;
    this.flashTime = t0; this.flash = 0; this.flashDecay = 0.01; this.drift = 0;   // +0x6c, +0x74, +0x7c, +0x84
    this.zTime = t0; this.z0 = 300; this.zSpeed = -4; this.zAcc = 0;               // +0x94, +0x8c, +0x9c, +0xa4
    this.tilt = identity();                                                           // +0x4
    this.spin = F(0.0051);                                                            // +0xac
  }
  event(pos, time) {
    const zMove = (z0, v) => { this.z0 = z0; this.zSpeed = v; this.zTime = time; };
    const flash = (a, k) => { this.flash = a; this.flashDecay = k; this.flashTime = time; };
    switch (pos) {
      case 0x810: zMove(120, 0.2); break;
      case 0x820: flash(0.008, 0.008); break;
      case 0x830: zMove(130, 0.2); this.tilt = rotateX(X, F(0.7)); break;
      case 0x900: this.tilt = rotateX(X, -1); this.drift = 0.0001; zMove(120, 1.4); this.spin = F(0.0151); break;
      case 0x910: this.tilt = rotateX(X, F(1.2)); this.drift = 0; zMove(200, -0.4); this.spin = F(0.0051); break;
      case 0x920: zMove(170, -0.9); this.zAcc = 0.003; break;
      case 0x930: flash(0.014, 0.005); break;
      case 0x934: case 0x93a: flash(0.018, 0.005); break;
      case 0x93e: flash(-0.004, 0.003); break;
    }
  }
  // what does not change with time at the 200 points of curve j: the original computes it again for every picture
  static pointShape(j) {
    const phase = F(X.mul(X.mul(j, 6.283185307179586), 0.5));
    return Array.from({ length: 200 }, (_, i) => {
      const bb = X.mul(X.mul(i, 18.84955592153876), 0.005);
      const ang = X.mul(X.mul(i, 6.283185307179586), 0.005);
      const wv = X.add(phase, bb), cw = X.cos(wv), sw = X.sin(wv);
      const N = multiply(X, multiply(X, rotateX(X, F(X.mul(cw, 0.2))), rotateZ(X, F(X.mul(sw, 0.2)))), rotateY(X, F(ang)));
      const u = X.mul(X.mul(i, 314.1592653589793), 0.005), cu = X.cos(u), su = X.sin(u);
      const v = X.add(X.mul(0.005, X.mul(i, 18.84955592153876)), phase), cv = X.cos(v), sv = X.sin(v);
      return { bb, N, cu, su, cv, sv };
    });
  }
  // the 200 points of curve j (0, 1) on the 256x128 view
  curvePoints(j, d, t, M, amp, s1, a, b) {
    const pts = this.points[j], p = new Float32Array(3), shape = this.shapes[j];
    for (let i = 0; i < 200; i++) {
      // r = F(sin(...)*0.2 + 0.25) * s1 is computed for j >= 2 only (never)
      const { bb, N, cu, su, cv, sv } = shape[i], s2 = F(X.add(X.mul(X.sin(X.add(b, bb)), 4), 10));
      const Y = X.mul(su, s2), X42 = X.add(X.mul(s2, cu), 42);
      transform(X, N, F(X.add(X42, X.mul(cv, 10))), F(X.add(X.mul(sv, 10), Y)), 0, p);
      transform(X, rotateX(X, F(X.mul(amp, p[0]))), p[0], p[1], p[2], p);
      transform(X, M, p[0], p[1], p[2], p);
      const z = p[2] < 5 ? F(5) : p[2], inv = X.div(1, z), pt = pts[i];
      pt.x = F(X.add(X.mul(X.mul(200, p[0]), inv), 128));
      pt.y = F(X.sub(64, X.mul(X.mul(200, p[1]), inv)));
      const z2 = X.mul(z, z), q = X.div(1, X.mul(z2, z2));
      const level = X.trunc(X.mul(q, 7676563456));
      pt.c = this.curves.log[level >= 255 ? 255 : level];
    }
  }
  render(t, surface) {
    const d = X.sub(t, this.t0), view = this.view;
    for (let y = 0; y < 128; y++) view.fill(0x0a141e, y * 512, y * 512 + 256);
    const dt = X.sub(t, this.zTime);
    const z = X.add(X.add(X.mul(dt, this.zSpeed), this.z0), X.mul(X.mul(dt, dt), this.zAcc));
    let M = multiply(X, this.tilt, rotateX(X, F(-0.8)));
    M = multiply(X, M, rotateY(X, F(X.mul(this.spin, d))));
    M = multiply(X, M, rotateZ(X, F(X.mul(d, 0.001))));
    M = multiply(X, M, translate(0, 0, F(z)));
    const e = X.sub(t, this.flashTime);
    const amp = F(X.add(X.mul(X.pow(0.5, X.mul(e, this.flashDecay)), this.flash), X.mul(e, this.drift)));
    const s1 = F(X.add(X.mul(X.sin(X.mul(d, 0.005)), 0.4), 0.7));
    const a = X.mul(d, 0.033), b = X.mul(d, -0.017);
    for (let j = 0; j < 2; j++) {
      this.curves.setPalette(this.palettes[j]);
      this.curvePoints(j, d, t, M, amp, s1, a, b);
      this.curves.loop(view, 256, 128, this.points[j], 200, 512);
    }
    gridVertices(d, this.gx, this.gy);
    warpCells(view, this.weights, this.gx, this.gy);
    upscale2x(view, 256, 128, 512, surface, 512);
    for (let j = 0; j < 2; j++) {
      this.curves.setPalette(this.palettes[j]);
      for (const pt of this.points[j]) { pt.x = F(X.mul(pt.x, 2)); pt.y = F(X.mul(pt.y, 2)); }
      this.curves.loop(surface, 512, 256, this.points[j], 200, 512);
    }
  }
}
