// scenes/glenz.js - script slot 3 (render 0x2f540, frames 1290-1585): objekkt.3ds ("Hedra01") drawn as 8 translucent layers over
// the glenzb.png blueprint. Ported so far: the per-layer breathing of the mesh (0x2f918-0x2f9db).
// x87: from the first face drawn (frame 1290) the demo runs at CW 0xb3f (64-bit precision, round up) except inside 0x3d000, which
// starts with finit (0x37f, round to nearest) until the next face drawer reloads 0xb3f. Arithmetic here uses fpu64.js pairs with
// the rounding mode `rc` of the caller (2 = up).
import * as E from '../fpu64.js';
const r = x => E.ext(x);

// vertex lengths (load 0x2f390, after the bake): |v| as float32, at the load-time control word 0x37f (rc 0)
export function vertexLengths(positions) {
  const n = positions.length / 3, L = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, y, z] = [0, 1, 2].map(c => r(positions[3 * i + c]));
    const sq = E.add(E.add(E.mul(y, y, 0), E.mul(x, x, 0), 0), E.mul(z, z, 0), 0);
    L[i] = E.toF32(E.sqrt(sq, 0), 0);
  }
  return L;
}
// local time of the part: t - t0 stored as a double
export const localTime = (t, t0, rc) => E.toF64(E.sub(r(t), r(t0), rc), rc);
// breathing factor of layer i: float32(sin(tl*0.02 - i*0.4) * 0.3 + 2.2)
export function layerScale(tl, layer, rc) {
  const base = r(E.toF64(E.mul(r(tl), r(0.02), rc), rc));
  const a = E.sub(base, E.mul(r(layer), r(0.4), rc), rc);
  return E.toF32(E.add(E.mul(E.sin(a), r(0.3), rc), r(2.2), rc), rc);
}
// every vertex pushed along its direction: v * ((|v| - 100) * s + 100) / |v|, stored as float32
export function breathe(src, lengths, s, rc, out) {
  for (let i = 0; i < lengths.length; i++) {
    const L = r(lengths[i]);
    const k = E.div(E.add(E.mul(E.add(L, r(-100), rc), r(s), rc), r(100), rc), L, rc);
    for (let c = 0; c < 3; c++) out[3 * i + c] = E.toF32(E.mul(r(src[3 * i + c]), k, rc), rc);
  }
  return out;
}
