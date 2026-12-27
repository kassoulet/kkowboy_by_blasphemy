// sprite.js - the demo's alpha sprites (loader -> run-length rows, drawn by 0x372c0) and their blend onto the 32-bit surface.
// A pixel is stored premultiplied: B, G, R = round(c * a / 255) and byte 3 = 255 - a, the weight left to the background;
// fully transparent pixels (a = 0) are skipped runs. Drawing at opacity `alpha`:
//   alpha = 0: nothing; alpha = 1: dst' = dst * (255 - a) / 256 + src (mode 0x37588);
//   otherwise (mode 0x37702): background weight T1[255 - a] = trunc(i * alpha + (1 - alpha) * 255), colour T2[c] = trunc(c * alpha).
// The original gets the background term with one x87 multiplication for the three channels: B, R and G are packed 16 bits apart in an integer P,
// P * weight + 1.5 * 2^60 is stored as a double and its bytes are read back. That is P * weight / 256 rounded to the nearest integer (an
// exact half to the even one). The rounding reaches the lowest channel only: blue is rounded to nearest, red and green are cut.
const nearest256 = x => (x + 127 + (x >> 8 & 1)) >> 8;   // x / 256
// the weighted colour (b, g, r: sums of channel * weight) as 0x00RRGGBB; also the blend of the feedback warp (scenes/warp.js)
export const scaledColour = (r, g, b) => (r >> 8) << 16 | (g >> 8) << 8 | nearest256(b);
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
const scaledBackground = (dst, w) => scaledColour((dst >> 16 & 255) * w, (dst >> 8 & 255) * w, (dst & 255) * w);
export function drawSprite(sprite, surface, sw, sh, x0, y0, alpha) {
  alpha = Math.fround(alpha);
  if (alpha === 0) return;
  let T1 = null, T2 = null;
  if (alpha !== 1) {
    T1 = new Uint8Array(256); T2 = new Uint8Array(256);
    const keep = (1 - alpha) * 255;
    for (let i = 0; i < 256; i++) { T1[i] = i * alpha + keep; T2[i] = i * alpha; }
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
        surface[d] = ((v & 0xff0000 | g << 8 | b) + (T2[(src >> 16) & 0xff] << 16)) & 0xffffff;
      }
    }
  }
}
// fade to black by f (0x39d40 applied to the surface itself): each of B, G, R through a 256-entry table; the demo keeps 512
// precomputed tables for levels l = round(f * 256) < 512: T[i] = min(255, (l * i + 128) >> 8), else T[i] = min(255, trunc(f * i + 0.5))
export function fade(surface, f) {
  f = Math.fround(f); if (!(0 <= f)) f = 0;
  const level = Math.trunc(f * 256 + 0.5), T = new Uint8Array(256);
  for (let i = 0; i < 256; i++) {
    if (level < 512) T[i] = Math.min(255, (level * i + 128) >> 8);
    else T[i] = Math.min(255, f * i + 0.5);
  }
  for (let i = 0; i < surface.length; i++) { const v = surface[i]; surface[i] = ((v & 0xff000000) | T[(v >> 16) & 255] << 16 | T[(v >> 8) & 255] << 8 | T[v & 255]) >>> 0; }
}
