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
  const half = E.mul(r(angle), r(0.5), 0), s = E.sin(half), c = F32(E.cos(half));   // the sine stays in the register (0x44a40)
  return [c, F32(E.mul(r(ax), s, 0)), F32(E.mul(r(az), s, 0)), F32(E.mul(r(ay), s, 0))];
}
// quaternion -> rotation matrix 0x44920 (+ 0x44fc0), in the routine's x87 order: s = 2/|q|^2, products kept in registers
// except wx, wz, xz, yy which are stored as float32
export function quaternionMatrix([w, x, y, z], rc = 0) {
  const F32r = v => F32(v, rc);
  const n = F32r(E.add(E.add(E.add(E.mul(r(x), r(x), rc), E.mul(r(y), r(y), rc), rc), E.mul(r(z), r(z), rc), rc), E.mul(r(w), r(w), rc), rc));
  const s = n === 0 ? r(1) : r(F32r(E.div(r(2), r(n), rc)));
  const xs = E.mul(r(x), s, rc), ys = E.mul(r(y), s, rc), zs = E.mul(r(z), s, rc);
  const wx = F32r(E.mul(r(w), xs, rc)), wy = E.mul(r(w), ys, rc), wz = F32r(E.mul(r(w), zs, rc));
  const xx = E.mul(r(x), xs, rc), xy = E.mul(r(x), ys, rc), xz = F32r(E.mul(r(x), zs, rc));
  const yy = F32r(E.mul(r(y), ys, rc)), yz = E.mul(r(y), zs, rc), zz = E.mul(r(z), zs, rc);
  const one = r(1), m = identity();
  m[0] = F32r(E.sub(one, E.add(r(yy), zz, rc), rc)); m[1] = F32r(E.add(xy, r(wz), rc)); m[2] = F32r(E.sub(r(xz), wy, rc));
  m[4] = F32r(E.sub(xy, r(wz), rc)); m[5] = F32r(E.sub(one, E.add(zz, xx, rc), rc)); m[6] = F32r(E.add(yz, r(wx), rc));
  m[8] = F32r(E.add(wy, r(xz), rc)); m[9] = F32r(E.sub(yz, r(wx), rc)); m[10] = F32r(E.sub(one, E.add(xx, r(yy), rc), rc));
  return m;
}
// local matrix (+0xb8) of a node with single keys: (scale(s) * R) * translate(p)
export function localMatrix(node) {
  const q = keyQuaternion(node.rotation.keys[0].value), R = quaternionMatrix(q);
  const [sx, sy, sz] = node.scale.keys[0].value, [px, py, pz] = node.position.keys[0].value;
  const S = identity(); S[0] = sx; S[5] = sz; S[10] = sy;
  const T = identity(); T[12] = px; T[13] = pz; T[14] = py;
  return multiply(multiply(S, R, 0), T, 0);
}
