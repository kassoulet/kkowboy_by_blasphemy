// three/tracks.js - the 3D Studio keyframer with several keys per track (slot 8, soejler.3ds): Kochanek-Bartels (tension, continuity,
// bias) splines for positions and the camera roll, quaternion splines for rotations, and the camera made from its two tracks.
// Tangents are made at load (round to nearest), values at the rounding mode rc of the frame. Vectors are swapped to (x, z, y) as
// everywhere in the engine. Keys with an ease-in / ease-out value are not ported (soejler.3ds has none: the constructor checks).
import * as E from '../fpu64.js';
import { keyQuaternion, quaternionMatrix } from './keyframer.js';
import { identity, multiply, rotateX, rotateY, rotationZ, translate } from './matrix64.js';
const r = x => E.ext(x), ONE = r(1);
const prepare = keys => keys.map(k => {
  const s = k.spline; if (s.easeTo || s.easeFrom) throw new Error('tracks: ease values are not ported');
  return { frame: k.frame, t: s.tension || 0, c: s.continuity || 0, b: s.bias || 0 };
});
// segment of a frame number: [i, position in it 0..1], i = -1 / n when the frame is before the first / after the last key
function locate(keys, frame, rc) {
  const n = keys.length; if (n === 1 || frame < keys[0].frame) return [-1, 0]; if (frame >= keys[n - 1].frame) return [n, 0];
  let i = 0; while (i < n - 2 && keys[i + 1].frame < frame) i++;
  const f0 = r(keys[i].frame); return [i, E.toF32(E.div(E.sub(r(frame), f0, rc), E.sub(r(keys[i + 1].frame), f0, rc), rc), rc)];
}
// track of `size` numbers (tangents 0x404c0, first 0x40640, last 0x40710; evaluation 0x40dc0 / 0x412c0)
export class SplineTrack {
  constructor(track, size) {
    const K = this.keys = prepare(track.keys), n = K.length, m = (a, b) => E.mul(a, b, 0), add = (a, b) => E.add(a, b, 0), sub = (a, b) => E.sub(a, b, 0), f = x => E.toF32(x, 0);
    K.forEach((k, i) => { const v = track.keys[i].value; k.v = size === 3 ? [v[0], v[2], v[1]] : [v[0]]; k.in = k.v.map(() => 0); k.out = k.v.map(() => 0); });
    if (n < 2) return;
    const d = (a, b, c) => sub(r(a.v[c]), r(b.v[c])), end = (near, far, T, side, sign, key) => {   // end keys: a parabola through three keys
      const u = sub(r(0.25), E.div(r(near[0]), m(r(far[0]), r(2)), 0));
      key.v.forEach((_, c) => { const d2 = near[1](c), d3 = far[1](c), h = m(d3, r(0.5)); key[side][c] = f(m(add(add(m(d3, u), m(m(sub(d2, h), r(3)), r(0.5))), h), sub(ONE, r(key.t)))); });
    };
    if (n === 2) { K[0].v.forEach((_, c) => { const q = d(K[1], K[0], c); K[0].out[c] = f(m(sub(ONE, r(K[0].t)), q)); K[1].in[c] = f(m(sub(ONE, r(K[1].t)), q)); }); return; }
    for (let i = 1; i < n - 1; i++) {
      const k = K[i], p = K[i - 1], q = K[i + 1], T = sub(ONE, r(k.t)), A = m(sub(ONE, r(k.c)), T), C = m(T, add(ONE, r(k.c))), P = add(ONE, r(k.b)), M = sub(ONE, r(k.b));
      const k1 = r(f(m(A, P))), k2 = r(f(m(C, M))), inv = E.div(ONE, r(q.frame - p.frame), 0), r1 = r(f(m(r(k.frame - p.frame), inv))), r2 = m(inv, r(q.frame - k.frame));
      k.v.forEach((_, c) => { const a = d(k, p, c), b = d(q, k, c); k.in[c] = f(m(add(m(k1, a), m(k2, b)), r1)); k.out[c] = f(m(add(m(m(P, C), a), m(m(A, M), b)), r2)); });
    }
    const a = K[0], b = K[1], e = K[2], z = K[n - 1], y = K[n - 2], x = K[n - 3];
    end([b.frame - a.frame, c => d(b, a, c)], [e.frame - a.frame, c => d(e, a, c)], 0, 'out', 1, a);
    end([z.frame - y.frame, c => d(z, y, c)], [z.frame - x.frame, c => d(z, x, c)], 0, 'in', 1, z);
  }
  at(frame, rc) {
    const K = this.keys, [i, s] = locate(K, frame, rc); if (i < 0) return K[0].v; if (i >= K.length) return K[i - 1].v;
    const m = (a, b) => E.mul(a, b, rc), add = (a, b) => E.add(a, b, rc), sub = (a, b) => E.sub(a, b, rc), f = x => E.toF32(x, rc);
    const S = r(s), s2 = m(S, S), s3 = m(s2, S), t2 = m(s3, r(2)), t3 = m(s2, r(3)), a = K[i], b = K[i + 1];
    // Hermite basis: s3 * 2 - s2 * 3 + 1, ...
    const h0 = f(add(sub(t2, t3), ONE)), h1 = f(add(m(s3, r(-2)), t3)), h2 = f(add(sub(s3, m(s2, r(2))), S)), h3 = f(sub(s3, s2));
    return a.v.map((_, c) => f(add(add(add(m(r(h1), r(b.v[c])), m(r(h0), r(a.v[c]))), m(r(h2), r(a.out[c]))), m(r(h3), r(b.in[c])))));
  }
}
// Watcom acos / asin (0x59ce2 / 0x59f72): fpatan of x and sqrt(1 - x * x)
const HALF_PI = r(Math.PI / 2);   // the demo's 80-bit constant 0x108ac0 has only 53 significant bits
const root = (x, rc) => E.sqrt(E.sub(ONE, E.mul(x, x, rc), rc), rc);
export const asin = (x, rc) => E.atan2(x, root(x, rc));
export const acos = (x, rc) => E.sub(HALF_PI, E.atan2(x, root(x, rc)), rc);
// spherical interpolation 0x44d60 (falls back to a straight line when the two are nearly equal)
export function slerp(a, b, t, rc) {
  const m = (x, y) => E.mul(x, y, rc), dot = E.toF64(E.add(E.add(E.add(m(r(a[1]), r(b[1])), m(r(a[2]), r(b[2])), rc), m(r(a[3]), r(b[3])), rc), m(r(a[0]), r(b[0])), rc), rc);
  const sign = dot < 0 ? -1 : 1, d = r(sign * dot); let w0, w1;
  if (E.toF64(E.sub(ONE, d, rc), rc) >= 0.000001) {
    const th = acos(d, rc), inv = E.div(ONE, E.sin(th), rc), part = m(th, r(t));
    w0 = E.toF64(m(E.sin(E.sub(th, part, rc)), inv), rc); w1 = E.toF64(m(inv, E.sin(part)), rc);
  } else { w0 = E.toF64(E.sub(ONE, r(t), rc), rc); w1 = t; }
  w1 = r(sign * w1); return a.map((v, i) => E.toF32(E.add(m(r(v), r(w0)), m(r(b[i]), w1), rc), rc));
}
// rotation track: the file's keys are turns relative to the previous key (0x41490: product and tangents, 0x419a0: evaluation)
export class RotationTrack {
  constructor(track) {
    const K = this.keys = prepare(track.keys), n = K.length, m = (a, b) => E.mul(r(a), r(b), 0), add = (a, b) => E.add(a, b, 0), sub = (a, b) => E.sub(a, b, 0), f = x => E.toF32(x, 0), third = r(1 / 3);
    K.forEach((k, i) => {
      const q = keyQuaternion(track.keys[i].value); if (!i) { k.q = q; return; } const [cw, cx, cy, cz] = q, [pw, px, py, pz] = K[i - 1].q;
      k.q = [f(sub(sub(sub(m(cw, pw), m(cx, px)), m(cy, py)), m(cz, pz))), f(sub(add(add(m(cw, px), m(cx, pw)), m(cy, pz)), m(cz, py))),
        f(sub(add(add(m(cw, py), m(cy, pw)), m(cz, px)), m(cx, pz))), f(sub(add(add(m(cw, pz), m(cz, pw)), m(cx, py)), m(cy, px)))];
    });
    const endWeight = (k, s) => f(E.mul(E.mul(sub(ONE, r(k.t)), s > 0 ? add(ONE, m(k.c, k.b)) : sub(ONE, m(k.c, k.b)), 0), third, 0));
    if (n > 1) { K[0].out = slerp(K[0].q, K[1].q, endWeight(K[0], 1), 0); const z = K[n - 1]; z.in = slerp(z.q, K[n - 2].q, endWeight(z, -1), 0); }
    for (let i = 1; i < n - 1; i++) {
      const k = K[i], g1 = slerp(k.q, K[i - 1].q, f(E.mul(E.neg(add(ONE, r(k.b))), third, 0)), 0), g2 = slerp(k.q, K[i + 1].q, f(E.mul(sub(ONE, r(k.b)), third, 0)), 0);
      k.in = slerp(k.q, slerp(g1, g2, Math.fround(0.5 + k.c / 2), 0), Math.fround(k.t - 1), 0); k.out = slerp(k.q, slerp(g1, g2, Math.fround(0.5 - k.c / 2), 0), Math.fround(1 - k.t), 0);
    }
  }
  at(frame, rc) {   // De Casteljau on the four control quaternions
    const K = this.keys, [i, s] = locate(K, frame, rc); if (i < 0) return K[0].q; if (i >= K.length) return K[i - 1].q;
    let c = [K[i].q, K[i].out, K[i + 1].in, K[i + 1].q]; while (c.length > 1) c = c.slice(1).map((q, j) => slerp(c[j], q, s, rc)); return c[0];
  }
}
// local matrix of an object (0x3b740): (scale * rotation) * translation
export class AnimatedNode {
  constructor(node) { this.position = new SplineTrack(node.position, 3); this.rotation = new RotationTrack(node.rotation); this.size = new SplineTrack(node.scale, 3); }
  matrix(frame, rc) {
    const s = this.size.at(frame, rc), S = identity(); S[0] = s[0]; S[5] = s[1]; S[10] = s[2];
    return multiply(multiply(S, quaternionMatrix(this.rotation.at(frame, rc), rc), rc), translate(...this.position.at(frame, rc)), rc);
  }
}
// camera (0x3fca0): the view matrix that looks from the camera's position to its target, turned by the roll track (degrees)
export class AnimatedCamera {
  constructor({ position, target, roll }) { this.position = new SplineTrack(position, 3); this.target = new SplineTrack(target, 3); this.roll = new SplineTrack(roll, 1); }
  matrix(frame, rc) {
    const p = this.position.at(frame, rc), q = this.target.at(frame, rc), [roll] = this.roll.at(frame, rc), m = (a, b) => E.mul(a, b, rc), f = x => E.toF32(x, rc);
    const [dx, dy, dz] = q.map((v, c) => E.sub(r(v), r(p[c]), rc)), x2 = m(dx, dx), z2 = m(dz, dz);
    const pitch = f(asin(E.div(dy, E.sqrt(E.add(E.add(m(dy, dy), x2, rc), z2, rc), rc), rc), rc)), side = f(acos(E.div(dz, E.sqrt(E.add(x2, z2, rc), rc), rc), rc));
    const turn = f(m(m(m(r(roll), r(2)), r(Math.PI)), r(0.0027777777777777775)));
    return multiply(multiply(multiply(translate(-p[0], -p[1], -p[2]), rotateY(q[0] > p[0] ? -side : side, rc), rc), rotateX(pitch, rc), rc), rotationZ(turn, rc), rc);
  }
}
