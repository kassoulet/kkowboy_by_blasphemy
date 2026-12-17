// sprite.js - the demo's alpha sprites (loader -> run-length rows, drawn by 0x372c0) and their blend onto the 32-bit surface.
// A pixel is stored premultiplied: B, G, R = round(c * a / 255) and byte 3 = 255 - a, the weight left to the background;
// fully transparent pixels (a = 0) are skipped runs. Drawing at opacity `alpha`:
//   alpha = 0: nothing; alpha = 1: dst' = dst * (255 - a) / 256 + src (mode 0x37588);
//   otherwise (mode 0x37702): background weight T1[255 - a] = trunc(i * alpha + (1 - alpha) * 255), colour T2[c] = trunc(c * alpha).
// The background term is computed with the "magic number" trick: the B, R and G bytes of the background are packed 16 bits apart
// in an integer P, P * weight + 1.5 * 2^60 is computed on the x87 and the bytes of the double are read back. The trick assumes
// 53-bit (or wider) precision; with the 24-bit precision control the golden runs with (see README) the sum keeps only 24 bits,
// which wipes the B and R background terms and coarsens G. Reproduced as is, with the double's bytes.
import * as X from './fpu24.js';
const MAGIC = 1.7293822569102705e18;   // 1.5 * 2^60 (0x106e38)
const d64 = new Float64Array(1), u32 = new Uint32Array(d64.buffer);
export function makeSprite(png) {   // png: decodePng() result, RGBA or grey + alpha (grey -> R = G = B, kept as is)
  const { width, height } = png, pixels = new Uint32Array(width * height), opaque = new Uint8Array(width * height);
  const la = png.channels === 2;
  for (let i = 0; i < width * height; i++) {
    const r = la ? png.pixels[2 * i] : png.pixels[4 * i], g = la ? r : png.pixels[4 * i + 1], b = la ? r : png.pixels[4 * i + 2];
    const a = la ? png.pixels[2 * i + 1] : png.pixels[4 * i + 3];
    const pm = c => la ? c : (c * a + 127) / 255 | 0;   // grey + alpha images are not premultiplied by the loader (checked on os1-3)
    pixels[i] = ((255 - a) << 24 | pm(r) << 16 | pm(g) << 8 | pm(b)) >>> 0;
    opaque[i] = a !== 0;
  }
  return { width, height, pixels, opaque };
}
// background * weight / 256 the way the x87 trick yields it: returns the dword read from the double (low dword, byte 4 as bits 8-15)
function scaledBackground(dst, weight) {
  const packed = (dst & 0xff00ff) + ((dst >>> 8) & 0xff) * 4294967296;
  d64[0] = X.add(X.mul(packed, weight), MAGIC);
  return ((u32[0] & 0xffff00ff) | ((u32[1] & 0xff) << 8)) >>> 0;
}
export function drawSprite(sprite, surface, sw, sh, x0, y0, alpha) {
  alpha = Math.fround(alpha);
  if (alpha === 0) return;
  let T1 = null, T2 = null;
  if (alpha !== 1) {
    T1 = new Uint8Array(256); T2 = new Uint8Array(256);
    const keep = X.mul(X.sub(1, alpha), 255);
    for (let i = 0; i < 256; i++) { T1[i] = X.trunc(X.add(X.mul(i, alpha), keep)) & 255; T2[i] = X.trunc(X.mul(i, alpha)) & 255; }
  }
  const { width, height, pixels, opaque } = sprite;
  for (let y = 0; y < height; y++) {
    const sy = y0 + y; if (sy < 0 || sy >= sh) continue;
    for (let x = 0; x < width; x++) {
      const sx = x0 + x; if (sx < 0 || sx >= sw || !opaque[y * width + x]) continue;
      const src = pixels[y * width + x], d = sy * sw + sx;
      if (alpha === 1) surface[d] = (scaledBackground(surface[d], src >>> 24) + src) & 0xffffff;
      else {
        const v = scaledBackground(surface[d], T1[src >>> 24]);
        const b = ((v & 0xff) + T2[src & 0xff]) & 0xff, g = (((v >> 8) & 0xff) + T2[(src >> 8) & 0xff]) & 0xff;
        surface[d] = (((v & 0xffff0000) | (g << 8) | b) + (T2[(src >> 16) & 0xff] << 16)) >>> 0;
      }
    }
  }
}
// fade to black by f (0x39d40 applied to the surface itself): each of B, G, R through a 256-entry table; the demo keeps 512
// precomputed tables for levels l = round(f * 256) < 512: T[i] = min(255, (l * i + 128) >> 8), else T[i] = min(255, trunc(f * i + 0.5))
export function fade(surface, f) {
  f = Math.fround(f); if (!(0 <= f)) f = 0;
  const level = X.trunc(X.add(X.mul(f, 256), 0.5)), T = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    if (level < 512) T[i] = Math.min(255, (level * i + 128) >> 8);
    else { const v = X.add(X.mul(f, i), 0.5); T[i] = v >= 255 ? 255 : X.trunc(v) & 255; }
  }
  for (let i = 0; i < surface.length; i++) { const v = surface[i]; surface[i] = ((v & 0xff000000) | T[(v >> 16) & 255] << 16 | T[(v >> 8) & 255] << 8 | T[v & 255]) >>> 0; }
}
