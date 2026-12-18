// three/keyframer.js - the object's local matrix from its keyframer node (0x3b740, called by 0x3ee30 -> 0x3d620 at time 0).
// Only single-key tracks are ported (all objekkt.3ds has): position 0x40dc0 and scale 0x419a0... return the key's value as is;
// the rotation key holds a quaternion made at load from the angle/axis key (q = (cos a/2, axis * sin a/2), axis swapped to
// (x, z, y) like every 3DS vector), turned into a 3x3 matrix by 0x44920 and widened to 4x4 by 0x44fc0, then combined with
// scale(s) and translate(position) (with scale 1 and position 0 those products are exact copies). Runs at round to nearest
// (after 0x3d000's finit), fpu64.js pairs.
import * as E from '../fpu64.js';
import { identity, multiply } from './matrix64.js';
const r = x => E.ext(x), F32 = (v, rc = 0) => E.toF32(v, rc);

// rotation key (angle, axis from the file) -> quaternion [w, x, y, z] as float32 (load time)
export function keyQuaternion([angle, ax, ay, az]) {
  const half = E.mul(r(angle), r(0.5), 0), s = F32(E.sin(half)), c = F32(E.cos(half));
  return [c, F32(E.mul(r(ax), r(s), 0)), F32(E.mul(r(az), r(s), 0)), F32(E.mul(r(ay), r(s), 0))];
}
// quaternion -> rotation matrix 0x44920 (+ 0x44fc0), in the routine's x87 order: s = 2/|q|^2, products kept in registers
// except wx, wz, xz, yy which are stored as float32
export function quaternionMatrix([w, x, y, z]) {
  const n = F32(E.add(E.add(E.add(E.mul(r(x), r(x), 0), E.mul(r(y), r(y), 0), 0), E.mul(r(z), r(z), 0), 0), E.mul(r(w), r(w), 0), 0));
  const s = n === 0 ? r(1) : r(F32(E.div(r(2), r(n), 0)));
  const xs = E.mul(r(x), s, 0), ys = E.mul(r(y), s, 0), zs = E.mul(r(z), s, 0);
  const wx = F32(E.mul(r(w), xs, 0)), wy = E.mul(r(w), ys, 0), wz = F32(E.mul(r(w), zs, 0));
  const xx = E.mul(r(x), xs, 0), xy = E.mul(r(x), ys, 0), xz = F32(E.mul(r(x), zs, 0));
  const yy = F32(E.mul(r(y), ys, 0)), yz = E.mul(r(y), zs, 0), zz = E.mul(r(z), zs, 0);
  const one = r(1), m = identity();
  m[0] = F32(E.sub(one, E.add(r(yy), zz, 0), 0)); m[1] = F32(E.add(xy, r(wz), 0)); m[2] = F32(E.sub(r(xz), wy, 0));
  m[4] = F32(E.sub(xy, r(wz), 0)); m[5] = F32(E.sub(one, E.add(zz, xx, 0), 0)); m[6] = F32(E.add(yz, r(wx), 0));
  m[8] = F32(E.add(wy, r(xz), 0)); m[9] = F32(E.sub(yz, r(wx), 0)); m[10] = F32(E.sub(one, E.add(xx, r(yy), 0), 0));
  return m;
}
// local matrix (+0xb8) of a node with single keys: (R * scale(s)) * translate(p)
export function localMatrix(node) {
  const q = keyQuaternion(node.rotation.keys[0].value), R = quaternionMatrix(q);
  const [sx, sy, sz] = node.scale.keys[0].value, [px, py, pz] = node.position.keys[0].value;
  const S = identity(); S[0] = sx; S[5] = sz; S[10] = sy;
  const T = identity(); T[12] = px; T[13] = pz; T[14] = py;
  return multiply(multiply(R, S, 0), T, 0);
}
