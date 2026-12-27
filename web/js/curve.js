// curve.js - the demo's antialiased curves: closed Catmull-Rom loops through a list of 2D points, each Hermite segment cut into
// 8.8 fixed-point steps and plotted as 2x2 bilinear splats that ADD a colour to the 32-bit surface with per-channel saturation.
// Original routines: tables 0x35880 (called by a part's setup), loop 0x36550, segment 0x361f0, plotter 0x36b26 (32-bit surface).
// Slots 1, 2 (loops), 6, 9 and 10 (single segments).
//
// Intensities live in a log domain so that "weight x weight x brightness" is a sum of table entries:
//   LOG[i] (0x106828) = floor(64 * (1 - ln(i/256) / ln(0.005))) for i/256 > 0.005, else 0     (0..63)
//   EXP[k] (0x106928) = min(255, floor(4096 * gain * 8 * 0.005^(4 - k/64)))                     (k = sum of up to four LOG values)
// and the colour of a splat is PALETTE[EXP[...]] (0x106a28, 256 dwords masked with 0xfefeff so that a carry out of a channel lands
// on a cleared bit). The three tables are one block of memory in the original: an EXP index past 255 reads the palette's bytes,
// which this module reproduces by keeping them in one byte array (`mem`).
//
// The x87 works at 64-bit precision, rounding to nearest in slots 1 and 2 and until the first face of slot 9, up elsewhere (`rounding`).
// Coordinates become fixed point with the "magic number" trick (x + 1.5 * 2^52, low dword of the double), which rounds the same way.
import * as E from './fpu64.js';
import { less32, plus32, trunc48 } from './round.js';
const F = Math.fround, r = x => E.ext(x), UP = 2;
let mode = UP;   // rounding mode of the call in progress (Curves.rounding)
const f32 = x => E.toF32(x, mode), mul = (a, b) => E.mul(a, b, mode), add = (a, b) => E.add(a, b, mode), sub = (a, b) => E.sub(a, b, mode);

export class Curves {
  constructor(rounding = UP) {   // 0: to nearest, 2: up
    this.rounding = rounding;
    this.mem = new Uint8Array(0x600);                  // 0x106828: LOG[256], EXP[256], PALETTE[256 x 4]
    this.log = this.mem.subarray(0, 256);
    this.palette = new Uint32Array(this.mem.buffer, 0x200, 256);
    this.levels = [];                                  // 0x17e2780: 8 segment subdivisions {steps, colourStep, basis, colourBase}
    this.colour = 0;                                   // 0x1067e4: colour accumulator (16.16), a global kept between segments
  }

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
      for (let j = 0; j <= steps; j++) {   // Hermite basis * 256: exact in a double (s is a fraction of 512), then a float32
        const s = j / steps, s2 = s * s, s3 = s2 * s;
        [2 * s3 - 3 * s2 + 1, s3 - 2 * s2 + s, 3 * s2 - 2 * s3, s3 - s2].forEach((b, c) => { basis[4 * j + c] = f32(r(b * 256)); });
      }
      this.levels.push({ steps, colourStep: 0x10000 / steps | 0, basis, colourBase: this.log[Math.min(255, 256 / steps | 0)] });
    }
  }
  // the palette a part installs before drawing (0x368f0 masks it)
  setPalette(pal) { for (let i = 0; i < 256; i++) this.palette[i] = pal[i] & 0xfefeff; }

  // 8.8 fixed point of a basis dot product
  fixed(row, b, p0, t0, p1, t1) {
    const s = b[row] * p0 + (b[row + 1] * t0 + (b[row + 2] * p1 + b[row + 3] * t1)), n = Math.round(s), off = Math.abs(s - n);   // each product is exact
    if (mode === 0 ? off < 0.499 : off > 1e-6) return (mode === 0 ? n : Math.ceil(s)) | 0;
    const x = add(mul(r(b[row]), r(p0)), add(mul(r(b[row + 1]), r(t0)), add(mul(r(b[row + 2]), r(p1)), mul(r(b[row + 3]), r(t1)))));   // too close to tell: the x87's own sum
    if (mode === UP) return E.roundInt(x, UP) | 0;
    return E.roundInt(r(E.roundInt({ h: x.h * 2048, l: x.l * 2048 }, 0) / 2048), 0) | 0;   // to nearest twice: in the register (steps of 2^-11 next to 1.5 * 2^52), then in the stored double
  }

  // one Hermite segment p0 -> p1 with tangents t0, t1 ({x, y}) and log-brightness c0 -> c1 (0x361f0 + 0x36b26)
  segment(surface, w, h, pitch, p0, t0, c0, p1, t1, c1) {
    // subdivision from a rough length: |m - p0| + |m - p1|, m = (p0 + t0)/2 + p1/2 - t1/2, in steps of 8 pixels; every step of m is stored as float32
    mode = this.rounding;
    let mx, my;
    if (mode === 0) { mx = F(F(F(p0.x / 2 + t0.x / 2) + p1.x / 2) - t1.x / 2); my = F(F(F(p0.y / 2 + t0.y / 2) + p1.y / 2) - t1.y / 2); }
    else { const mid = (p, t, q, u) => less32(plus32(plus32(p / 2, t / 2), q / 2), u / 2); mx = mid(p0.x, t0.x, p1.x, t1.x); my = mid(p0.y, t0.y, p1.y, t1.y); }
    const ax = mx - p0.x, ay = my - p0.y, bx = mx - p1.x, by = my - p1.y;
    let len = trunc48((Math.sqrt(ay * ay + ax * ax) + Math.sqrt(by * by + bx * bx)) * 0.125); if (len !== len) len = this.steps(p0, t0, p1, t1);
    let i = 0; while (i < 7 && this.levels[i].steps < len) i++;
    const lv = this.levels[i], base = (lv.colourBase + c0) << 16;
    // past 256 steps the original adds the start colour to the accumulator left by the previous segment instead of resetting it
    this.colour = i === 7 ? (this.colour + base) | 0 : base;
    this.plot(surface, w, h, pitch, lv, Math.imul(c1 - c0, lv.colourStep), p0, t0, p1, t1);
  }
  steps(p0, t0, p1, t1) {   // the rough length in steps of 8 pixels, by the x87 model
    const mid = c => f32(sub(r(f32(add(r(f32(add(r(p0[c] / 2), r(t0[c] / 2)))), r(p1[c] / 2)))), r(t1[c] / 2))), mx = mid('x'), my = mid('y');
    const dist = p => { const dy = sub(r(my), r(p.y)), dx = sub(r(mx), r(p.x)); return E.sqrt(add(mul(dy, dy), mul(dx, dx)), mode); };
    return E.roundInt(mul(add(dist(p0), dist(p1)), r(0.125)), 3);
  }

  // 0x36b26: walk the basis rows; between two rows, 8 linear sub-steps (starting half a sub-step in) each splat a 2x2 block
  plot(surface, w, h, pitch, lv, dColour, p0, t0, p1, t1) {
    const b = lv.basis, mem = this.mem, pal = this.palette, LOG = this.log;
    const limX = (w - 1) << 8, limY = (h - 1) << 8;
    let x0 = this.fixed(0, b, p0.x, t0.x, p1.x, t1.x), y0 = this.fixed(0, b, p0.y, t0.y, p1.y, t1.y);
    for (let j = 1; j <= lv.steps; j++) {
      const x1 = this.fixed(4 * j, b, p0.x, t0.x, p1.x, t1.x), y1 = this.fixed(4 * j, b, p0.y, t0.y, p1.y, t1.y);
      const base = this.colour >>> 16;
      const dx = (x1 - x0) >> 3, dy = (y1 - y0) >> 3;
      let x = (x0 + (dx >> 1)) | 0, y = (y0 + (dy >> 1)) | 0;
      for (let k = 0; k < 8; k++, x = (x + dx) | 0, y = (y + dy) | 0) {
        if ((x >>> 0) >= limX || (y >>> 0) >= limY) continue;
        const fx = x & 255, fy = y & 255, p = (x >>> 8) + (y >>> 8) * pitch;
        const ax = LOG[fx] + base, bx = LOG[255 - fx] + base, ay = LOG[fy], by = LOG[255 - fy];
        const e = 0x100;   // EXP table offset in mem
        if (e + 126 + base >= mem.length) throw new Error('curve: EXP index past the modelled memory (colour base ' + base + ')');
        surface[p] = addSat(surface[p], pal, mem[e + by + bx]);
        surface[p + 1] = addSat(surface[p + 1], pal, mem[e + by + ax]);
        surface[p + pitch] = addSat(surface[p + pitch], pal, mem[e + ay + bx]);
        surface[p + pitch + 1] = addSat(surface[p + pitch + 1], pal, mem[e + ay + ax]);
      }
      x0 = x1; y0 = y1;
      this.colour = (this.colour + dColour) | 0;
    }
  }

  // closed loop through pts[0..n-1] ({x, y, c}), tangents (p[i+1] - p[i-1]) / 2 (0x36550), on a w x h image whose rows are
  // `pitch` pixels apart (the plotter hardcodes 2048 bytes = 512 pixels, whatever the image width)
  loop(surface, w, h, pts, n, pitch = 512) {
    // differences and halves are stored as float32
    const tangent = (a, b) => ({ x: F(a.x - b.x) * 0.5, y: F(a.y - b.y) * 0.5 });
    let t0 = tangent(pts[1], pts[n - 1]);
    for (let i = 0; i < n; i++) {
      const next = pts[(i + 1) % n], t1 = tangent(pts[(i + 2) % n], pts[i]);
      this.segment(surface, w, h, pitch, pts[i], t0, pts[i].c, next, t1, next.c);
      t0 = t1;
    }
  }
}

// saturating per-channel add of a masked palette colour (the carry out of each byte is turned into 0xff for that byte)
function addSat(d, pal, idx) {
  const a = ((d & 0xfefeff) + pal[idx]) >>> 0, c = (a & 0x1010100) >>> 0;
  return (a | ((c - (c >>> 7)) >>> 0)) >>> 0;
}
