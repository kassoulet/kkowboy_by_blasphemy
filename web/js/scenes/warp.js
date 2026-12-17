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
