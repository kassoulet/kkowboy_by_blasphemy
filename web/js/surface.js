// surface.js - the demo's 512x256 32-bit screen surface (0x00RRGGBB per pixel) and its copy to the VBE 24-bit mode:
// the LFB holds B, G, R bytes (the low three bytes of each pixel, 0x6632a), which is also how the golden frames are stored.
export const W = 512, H = 256;
export function surfaceToBgr(surface, out) {
  for (let i = 0, o = 0; i < W * H; i++, o += 3) { const v = surface[i]; out[o] = v & 255; out[o + 1] = (v >> 8) & 255; out[o + 2] = (v >> 16) & 255; }
  return out;
}
// the frame flip (0x1d3d0) blanks a one-pixel border of the surface before waiting for the timer and copying it to the screen:
// rows 0 and 255, and columns 0 and 511 of rows 0..254
export function clearBorder(surface) {
  surface.fill(0, 0, W); surface.fill(0, (H - 1) * W, H * W);
  for (let y = 0; y < H - 1; y++) { surface[y * W] = 0; surface[y * W + W - 1] = 0; }
}
