// curve64.js - the curves of curve.js at the control word in force from slot 3 on (0xb3f: 64-bit precision, round up). There the
// fixed-point conversion x + 1.5 * 2^52 works as meant: 8.8 coordinates = ceil(x * 256), and the curves land where they should.
import * as E from './fpu64.js';
import { less32, plus32, trunc48 } from './round.js';
import { Curves } from './curve.js';
const r = x => E.ext(x), UP = 2;
let mode = UP;   // rounding mode of the call in progress (Curves64.rounding)
const f32 = x => E.toF32(x, mode), mul = (a, b) => E.mul(a, b, mode), add = (a, b) => E.add(a, b, mode), sub = (a, b) => E.sub(a, b, mode);

export class Curves64 extends Curves {
  constructor() { super(null); this.rounding = UP; }   // 0 (nearest) while slot 9 is set up and until its first face is drawn
  // 0x35880(gain), run by a part's setup
  setup(gain) {
    mode = this.rounding;
    const mem = this.mem, LN2 = r(Math.LN2), lnMin = r(f32(E.fyl2x(r(0.005), LN2)));
    for (let i = 0; i < 256; i++) {
      const v = i / 256;
      mem[i] = v > Math.fround(0.005) ? Math.floor(E.toF64(mul(sub(r(1), E.div(E.fyl2x(r(v), LN2), lnMin, mode)), r(64)), mode)) & 255 : 0;
    }
    const scale = mul(r(Math.fround(gain * 8)), r(256));
    for (let k = 0; k < 256; k++) {
      const y = mul(r(Math.LOG2E), mul(sub(r(1), r(k * 0.015625 - 3)), lnMin)), n = E.roundInt(y, 3), m = 2 ** n;
      const p = add(r(1), E.f2xm1(sub(y, r(n))));
      mem[0x100 + k] = Math.min(255, Math.floor(E.toF64(mul({ h: p.h * m, l: p.l * m }, scale), mode)));
    }
    this.levels = [];
    for (let steps = 4; steps <= 512; steps *= 2) {
      const basis = new Float32Array((steps + 1) * 4);
      for (let j = 0; j <= steps; j++) {   // Hermite basis * 256: exact in a double (s is a fraction of 512), rounded up to float32
        const s = j / steps, s2 = s * s, s3 = s2 * s;
        [2 * s3 - 3 * s2 + 1, s3 - 2 * s2 + s, 3 * s2 - 2 * s3, s3 - s2].forEach((b, c) => { basis[4 * j + c] = f32(r(b * 256)); });
      }
      this.levels.push({ steps, colourStep: 0x10000 / steps | 0, basis, colourBase: this.log[Math.min(255, 256 / steps | 0)] });
    }
  }
  fixed(row, b, p0, t0, p1, t1) {
    if (mode === 0) {   // to nearest twice: in the register (steps of 2^-11 next to 1.5 * 2^52), then in the stored double
      const x = add(mul(r(b[row]), r(p0)), add(mul(r(b[row + 1]), r(t0)), add(mul(r(b[row + 2]), r(p1)), mul(r(b[row + 3]), r(t1)))));
      return E.roundInt(r(E.roundInt({ h: x.h * 2048, l: x.l * 2048 }, 0) / 2048), 0) | 0;
    }
    const s = b[row] * p0 + (b[row + 1] * t0 + (b[row + 2] * p1 + b[row + 3] * t1));   // each product is exact
    if (Math.abs(s - Math.round(s)) > 1e-6) return Math.ceil(s) | 0;
    return E.roundInt(add(mul(r(b[row]), r(p0)), add(mul(r(b[row + 1]), r(t0)), add(mul(r(b[row + 2]), r(p1)), mul(r(b[row + 3]), r(t1))))), UP) | 0;   // next to an integer: exact sum
  }
  segment(surface, w, h, pitch, p0, t0, c0, p1, t1, c1) {   // see Curves.segment; every intermediate point is stored as float32
    mode = this.rounding; let len = NaN;
    if (mode === UP) {
      const mid = (p, t, q, u) => less32(plus32(plus32(p / 2, t / 2), q / 2), u / 2), mx = mid(p0.x, t0.x, p1.x, t1.x), my = mid(p0.y, t0.y, p1.y, t1.y);
      const ax = mx - p0.x, ay = my - p0.y, bx = mx - p1.x, by = my - p1.y; len = trunc48((Math.sqrt(ay * ay + ax * ax) + Math.sqrt(by * by + bx * bx)) * 0.125);
    }
    if (len !== len) len = this.steps(p0, t0, p1, t1);
    let i = 0; while (i < 7 && this.levels[i].steps < len) i++;
    const lv = this.levels[i], base = (lv.colourBase + c0) << 16;
    this.colour = i === 7 ? (this.colour + base) | 0 : base;
    this.plot(surface, w, h, pitch, lv, Math.imul(c1 - c0, lv.colourStep), p0, t0, p1, t1);
  }
  steps(p0, t0, p1, t1) {   // the rough length in steps of 8 pixels, by the x87 model
    const mid = c => f32(sub(r(f32(add(r(f32(add(r(p0[c] / 2), r(t0[c] / 2)))), r(p1[c] / 2)))), r(t1[c] / 2))), mx = mid('x'), my = mid('y');
    const dist = p => { const dy = sub(r(my), r(p.y)), dx = sub(r(mx), r(p.x)); return E.sqrt(add(mul(dy, dy), mul(dx, dx)), mode); };
    return E.roundInt(mul(add(dist(p0), dist(p1)), r(0.125)), 3);
  }
}
