// scenes/rings.js - script slot 9 (render 0x28530, frames 3796 on): twenty ring segments that grow, shrink and turn at random speeds round a
// wire figure, and four words at the bottom that light up on music cues. Ported so far: the part's state (setup 0x27fb0 / 0x27450, event
// 0x28a30, the ring motion at the start of 0x27780, the words' opacity 0x289d1). The drawing is not ported.
// x87: 64-bit precision; the part's setup and its first frame run at round to nearest (setup resets the FPU), every later frame at round
// up (CW 0xb3f, loaded by the first face drawer).
import * as E from '../fpu64.js';
import { pow64 } from './glenz.js';
let rounding = 0;   // 0 nearest, 2 up: set at the start of setup, event, advance and opacity
const r = x => E.ext(x), add = (a, b) => E.add(a, b, rounding), sub = (a, b) => E.sub(a, b, rounding), mul = (a, b) => E.mul(a, b, rounding);
const f64 = x => E.toF64(x, rounding), f32 = x => E.toF32(x, rounding), F = Math.fround;

// Watcom rand() (0x50b98): 15 bits of a linear congruential generator. The part seeds it with time ^ 0x5ddfd14 when it starts: SEED is the
// captured run's value, another start of the original gives other rings.
export const SEED = 0x3698ea64;
export class Random {
  constructor(seed) { this.state = seed >>> 0; }
  next() { this.state = (Math.imul(this.state, 0x41c64e6d) + 0x3039) >>> 0; return (this.state >>> 16) & 0x7fff; }
}

const RINGS = 20, QUARTER_PI = 0.7853981633974483, FULL = F(3.769911289215088);   // FULL: 1.2 pi, the length a growing ring is measured against
// ranges of the random values, per unit of rand() (float32 constants 0x101cbc-0x101cd0)
const ANGLE = F(0.000191753454), SPEED = F(6.10370208e-8), LENGTH = F(0.0000479383634), GROWTH = F(9.15555276e-8), RADIUS = F(0.00372325815), WIDTH = F(0.000183111057);
// rows on which a word is toggled: every eighth row, from 2, of patterns 0x1a-0x1c; on RETARGET rows the rings change as well
export const WORD_ROWS = [0x1a, 0x1b, 0x1c].flatMap(p => [0x02, 0x0a, 0x12, 0x1a, 0x22, 0x2a, 0x32, 0x3a].map(row => p << 8 | row));
const RETARGET = [0x1a0a, 0x1a2a, 0x1b0a, 0x1b2a];

export class RingsState {
  constructor(seed = SEED) { this.seed = seed; }
  setup(t0) {
    rounding = this.rounding = 0;
    const rnd = this.random = new Random(this.seed), scaled = k => mul(r(rnd.next()), r(k)), odd = () => rnd.next() & 1;
    this.t0 = t0; this.last = t0;
    // ring: from / to = angles of its two ends, vFrom / vTo = their speeds, inner / outer radius, height of its position
    this.rings = Array.from({ length: RINGS }, (_, i) => {
      const from = f64(scaled(ANGLE)); let vFrom = f64(add(scaled(SPEED), r(0.0056))); if (odd()) vFrom = -vFrom;
      const least = f64(add(r(from), r(QUARTER_PI))), to = f64(add(scaled(LENGTH), r(least)));
      let growth = f32(add(scaled(GROWTH), r(0.002))); if (odd()) growth = -growth;
      const vTo = f64(add(r(growth), r(vFrom))), radius = add(scaled(RADIUS), r(12)), inner = f64(radius), edge = f64(add(radius, r(20)));
      return { from, to, vFrom, vTo, inner, outer: f64(add(scaled(WIDTH), r(edge))), z: 12 * i > 59 ? 12 * i + 10 : 12 * i };
    });
    for (let i = 0; i < 10; i++) this.turnNearest();
    this.words = [0, 1, 2, 3].map(i => ({ lit: i % 2 === 0, amount: 0, time: t0 }));
  }
  // 0x276a0: the ring closest to its limit (shrinking to nothing, or growing to FULL) changes direction: the end that lags is mirrored
  // round the speed of the other
  turnNearest() {
    let best = 1e7, pick = 0;
    this.rings.forEach((g, i) => {
      const length = f32(sub(r(g.to), r(g.from))), room = f32(sub(r(FULL), r(length))), grows = g.vTo > g.vFrom, left = grows ? room : length;
      if (left < best) { best = left; pick = i; }
    });
    const g = this.rings[pick], sum = add(r(g.vTo), r(g.vFrom));
    if (sum.h + sum.l > 0) g.vFrom = f64(add(sub(r(g.vTo), r(g.vFrom)), r(g.vTo))); else g.vTo = f64(add(sub(r(g.vFrom), r(g.vTo)), r(g.vFrom)));
  }
  // 0x27620: a random ring turns the other way (speeds go through float32)
  reverseOne() { const g = this.rings[this.random.next() % RINGS], a = f32(r(g.vFrom)), b = f32(r(g.vTo)); g.vFrom = -b; g.vTo = -a; }
  event(pos, time) {
    rounding = this.rounding;
    if (WORD_ROWS.includes(pos)) {
      this.random.next();   // drawn and only looked at for its sign
      const w = this.words[this.random.next() % 4]; w.lit = !w.lit; w.amount = 0.4; w.time = time;
    }
    if (RETARGET.includes(pos)) for (let i = 0; i < 10; i++) { this.turnNearest(); this.reverseOne(); }
  }
  // once per frame; `rounding` turns to up after the first one
  advance(t) {
    rounding = this.rounding; this.rounding = 2;
    const dt = sub(r(t), r(this.last)); this.last = t;
    for (const g of this.rings) { g.from = f64(add(mul(r(g.vFrom), dt), r(g.from))); g.to = f64(add(mul(dt, r(g.vTo)), r(g.to))); }
  }
  // opacity of word i: 1 when lit, otherwise 0.2 + 0.4 * 0.5^((t - time) * 0.1)
  opacity(i, t) {
    const w = this.words[i]; if (w.lit) return 1; rounding = 2;
    return f32(add(mul(r(pow64(0.5, mul(sub(r(t), r(w.time)), r(0.1)), rounding)), r(w.amount)), r(0.2)));
  }
}
