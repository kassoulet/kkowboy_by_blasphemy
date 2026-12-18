// scenes/amokk.js - script slot 4 (render 0x2cd20, frames 1586-1930): amokk2.3ds, three nested boxes (Box01-03) breathing on a sine,
// depth-sorted together over a circ*.png background that changes on music cues. Ported so far: the part state (setup 0x2cc80,
// event 0x2cfb0), the box scales, the breathing (0x2c6e0) and the camera. Not ported yet: background change 0x34610, the
// depth-sorted scene draw (sort mode 1: 0x3cf50 face depth, 0x3ed00 buckets, 0x3ed70 walk) and the face drawers 0x466f0 (Box01)
// and 0x483e0 (Box03); Box02 uses the flat additive drawer 0x45500 of slot 3.
// x87: the whole slot runs after slot 3's face drawers, at CW 0xb3f (64-bit precision, round up) outside 0x3d000.
// Surface: this part draws on the whole 512x384 back buffer (centre 255.5, 191.5); the screen shows its rows 64-319.
import * as E from '../fpu64.js';
import { multiply, rotateX, rotateY, translate } from '../three/matrix64.js';
import { pow64 } from './glenz.js';
const r = x => E.ext(x);

// part state: flash amplitude/rate/time (+0x1c, +0x24, +0x14), background picture counter (0x776918), camera height (0x77691c)
const CUE_PICTURE = [0xc1a, 0xc2a, 0xc3a, 0xd0a, 0xd1a, 0xd2a, 0xd3a, 0xe0a];
const CUE_PICTURE_DROP = [0xc14, 0xc24, 0xc34, 0xd04, 0xd14, 0xd24, 0xd34, 0xe04];
export class AmokkState {
  setup(t0) { this.t0 = t0; this.flashAmp = 0; this.flashRate = 0.01; this.flashTime = t0; this.picture = 0; this.height = 30; }
  // both cue lists step the background picture (counter mod 8) and start a flash of -0.4 at rate 0.038; the second also lowers the
  // camera by 10 (float32)
  event(pos, time) {
    const drop = CUE_PICTURE_DROP.includes(pos);
    if (!drop && !CUE_PICTURE.includes(pos)) return;
    this.picture++; this.flashAmp = -0.4; this.flashRate = 0.038; this.flashTime = time;
    if (drop) this.height = E.toF32(E.add(r(this.height), r(-10), 2), 2);
  }
  // v = f32(0.5^((t - flashTime) * rate) * amp)
  flash(t) { return E.toF32(E.mul(r(pow64(0.5, E.mul(E.sub(r(t), r(this.flashTime), 2), r(this.flashRate), 2), 2)), r(this.flashAmp), 2), 2); }
}
export const localTime = (t, t0) => E.toF64(E.sub(r(t), r(t0), 2), 2);
// box i scale: f32(((sin(tl*0.016 + phase_i) * 0.4) + v) + 0.8), phases 0, -0.5, -1 (tl*0.016 kept as a double)
export function boxScales(tl, v) {
  const a = E.toF64(E.mul(r(tl), r(0.016), 2), 2);
  return [0, -0.5, -1].map(ph => {
    const s = E.sin(ph ? E.add(r(a), r(ph), 2) : r(a));
    return E.toF32(E.add(E.add(E.mul(s, r(0.4), 2), r(v), 2), r(0.8), 2), 2);
  });
}
// camera: (rotateX(tl*0.002) * rotateY(tl*0.004)) * translate(0, height, 120)
export function camera(tl, height) {
  const angle = k => E.toF32(E.mul(r(tl), r(k), 2), 2);
  return multiply(multiply(rotateX(angle(0.002), 2), rotateY(angle(0.004), 2), 2), translate(0, height, 120), 2);
}

// environment mapping of Box01/Box03 (mesh flags +7 and +10): 0x3bc10 turns the load-time vertex normals (+0x20) by the rotation
// part of the mesh matrix (+0xf8 = local * view) with normalised columns (0x43ef0 + 0x44180, round to nearest), into +0x2c; then
// 0x3b5c0: (u, v) = f32(n'x * 128 + 128), f32(n'y * 128 + 128) (+0x38, +0x3c)
import { normaliseColumns, rotationPart, transform } from '../three/matrix64.js';
export function envCoords(W, vertexNormals, out) {
  const R = rotationPart(normaliseColumns(W, 0)), q = [0, 0, 0];
  for (let i = 0; i < vertexNormals.length / 3; i++) {
    transform(R, vertexNormals[3 * i], vertexNormals[3 * i + 1], vertexNormals[3 * i + 2], 0, q);
    out[2 * i] = Math.fround(Math.fround(q[0]) * 128 + 128); out[2 * i + 1] = Math.fround(Math.fround(q[1]) * 128 + 128);
  }
  return out;
}
