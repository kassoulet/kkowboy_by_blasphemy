// scenes/warp.js - script slot 2 (music 08:0a - 0a:0a, frames 1050-1289): a warped grid of shaded 8x8 cells in a 256x128 buffer,
// doubled to the screen, with two 3D curves (in this run collapsed to one pixel like slot 1's, see curve.js).
// Original: part vtable 0x1057c4, setup 0x29a90, render 0x29bb0, cues 0x2a350 (re/NOTES.md Session 18).
import * as X from '../fpu24.js';
// IN PROGRESS: only the pieces below are ported and checked so far (tools/warp_check.mjs).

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
  for (let r = 0; r < 17; r++) for (let c = 0; c < 33; c++) {
    gx[r * 33 + c] = Math.imul(wave(r, 0.6), 16 - c);
    gy[r * 33 + c] = Math.imul(wave(c, 0.8), 8 - r);
  }
}

// one sample of the feedback warp (0x32588's body): bilinear blend of the 2x2 pixels at p with weights w[0..3] (0..255, sum ~255),
// computed with the magic-number trick: each pixel's B and R bytes and its G byte 32 bits higher form an integer, weighted sums on
// the x87, + 1.5 * 2^60, and the bytes of the double read back (B, R from the low dword, G from byte 4). At the 24-bit precision this
// part runs with, only G survives (coarsely) and the B, R bytes come out 0: the scene is green.
const MAGIC60 = 1729382256910270464;   // 1.5 * 2^60 (0x106304)
const d64 = new Float64Array(1), u32 = new Uint32Array(d64.buffer);
function blend(img, p, w0, w1, w2, w3) {
  const packed = v => (v & 0xff00ff) + ((v >>> 8) & 0xff) * 4294967296;
  let acc = X.mul(w0, packed(img[p]));
  acc = X.add(X.mul(w1, packed(img[p + 1])), acc);
  acc = X.add(X.mul(w2, packed(img[p + 512])), acc);
  acc = X.add(X.mul(w3, packed(img[p + 513])), acc);
  d64[0] = X.add(acc, MAGIC60);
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
