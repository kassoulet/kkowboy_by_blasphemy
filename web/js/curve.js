// curve.js - the demo's antialiased curves: closed Catmull-Rom loops through a list of 2D points, each Hermite segment cut into
// 8.8 fixed-point steps and plotted as 2x2 bilinear splats that ADD a colour to the 32-bit surface with per-channel saturation.
// Original routines: tables 0x35880 (called by a part's setup), loop 0x36550, segment 0x361f0, plotter 0x36b26 (32-bit surface).
//
// Intensities live in a log domain so that "weight x weight x brightness" is a sum of table entries:
//   LOG[i] (0x106828) = floor(64 * (1 - ln(i/256) / ln(0.005))) for i/256 > 0.005, else 0     (0..63)
//   EXP[k] (0x106928) = min(255, floor(4096 * gain * 8 * 0.005^(4 - k/64)))                     (k = sum of up to four LOG values)
// and the colour of a splat is PALETTE[EXP[...]] (0x106a28, 256 dwords masked with 0xfefeff so that a carry out of a channel lands
// on a cleared bit). The three tables are one block of memory in the original: an EXP index past 255 reads the palette's bytes,
// which this module reproduces by keeping them in one byte array (`mem`).
//
// Fixed-point conversion uses the "magic number" trick (x + 1.5 * 2^52, low dword of the double). The parts that use curves in
// script slots 0-2 run with the x87 at 24-bit precision (README), where that sum keeps only 24 bits: every coordinate becomes 0,
// so all splats land on pixels (0,0)-(1,1). That is what the golden shows (pixel (1,1), the others are blanked by the flip) and
// what this module computes, through the precision model passed in (`fpu`, fpu24.js for those parts).
const F = Math.fround;
const MAGIC = 6755399441055744;   // 1.5 * 2^52 (0x10681c)
const d64 = new Float64Array(1), u32 = new Uint32Array(d64.buffer), i32 = new Int32Array(d64.buffer);

export class Curves {
  constructor(fpu) {
    this.X = fpu;
    this.mem = new Uint8Array(0x600);                  // 0x106828: LOG[256], EXP[256], PALETTE[256 x 4]
    this.log = this.mem.subarray(0, 256);
    this.palette = new Uint32Array(this.mem.buffer, 0x200, 256);
    this.levels = [];                                  // 0x17e2780: 8 segment subdivisions {steps, colourStep, basis, colourBase}
    this.colour = 0;                                   // 0x1067e4: colour accumulator (16.16), a global kept between segments
  }

  // 0x35880(gain): LOG and EXP tables and the Hermite basis for 4, 8, ..., 512 steps per segment (load/setup time; same precision)
  setup(gain) {
    const X = this.X, mem = this.mem;
    const lnMin = F(X.fyl2x(0.005, Math.LN2));         // ln(0.005)
    for (let i = 0; i < 256; i++) {
      const v = F(X.mul(i, 0.00390625));
      mem[i] = v > F(0.005) ? X.trunc(X.floor(X.mul(X.sub(1, X.div(X.fyl2x(v, Math.LN2), lnMin)), 64))) & 255 : 0;
    }
    const scale = F(X.mul(F(gain), 8));
    for (let k = 0; k < 256; k++) {
      const x = X.mul(X.sub(1, X.add(X.mul(k, 0.015625), -3)), lnMin);   // ln(0.005) * (4 - k/64)
      const y = X.mul(Math.LOG2E, x), e = X.add(1, X.f2xm1(y % 1)) * Math.pow(2, Math.trunc(y));   // e^x: fprem, f2xm1, fscale
      let v = F(X.floor(X.mul(e, X.mul(scale, 256))));
      if (v >= 255) v = F(255);
      mem[0x100 + k] = X.trunc(v) & 255;
    }
    this.levels = [];
    for (let steps = 4; steps <= 512; steps *= 2) {
      const basis = new Float32Array((steps + 1) * 4), inv = X.div(1, steps);
      let s = 0;
      for (let j = 0; j <= steps; j++) {
        const s2x2 = X.mul(X.mul(s, 2), s), s3x2 = X.mul(s2x2, s), s2x3 = X.mul(X.mul(s, 3), s);
        const s2 = X.mul(s, s), s3 = X.mul(s2, s), s3x2neg = X.mul(X.mul(X.mul(s, -2), s), s);
        basis[4 * j] = X.mul(X.add(X.sub(s3x2, s2x3), 1), 256);             // h00 = 2s^3 - 3s^2 + 1
        basis[4 * j + 1] = X.mul(X.add(X.sub(s3, s2x2), s), 256);           // h10 = s^3 - 2s^2 + s
        basis[4 * j + 2] = X.mul(X.add(s2x3, s3x2neg), 256);                // h01 = 3s^2 - 2s^3
        basis[4 * j + 3] = X.mul(X.sub(s3, s2), 256);                       // h11 = s^3 - s^2
        s = X.add(s, inv);
      }
      this.levels.push({ steps, colourStep: 0x10000 / steps | 0, basis, colourBase: this.log[Math.min(255, 256 / steps | 0)] });
    }
  }

  // the palette a part installs before drawing (0x368f0 masks it)
  setPalette(pal) { for (let i = 0; i < 256; i++) this.palette[i] = pal[i] & 0xfefeff; }

  // 8.8 fixed point of a basis dot product (low dword of x + 1.5 * 2^52)
  fixed(row, b, p0, t0, p1, t1) {
    const X = this.X;
    const s = X.add(X.mul(b[row], p0), X.add(X.mul(b[row + 1], t0), X.add(X.mul(b[row + 2], p1), X.mul(b[row + 3], t1))));
    d64[0] = X.add(s, MAGIC);
    return i32[0];
  }

  // one Hermite segment p0 -> p1 with tangents t0, t1 ({x, y}) and log-brightness c0 -> c1 (0x361f0 + 0x36b26)
  segment(surface, w, h, pitch, p0, t0, c0, p1, t1, c1) {
    const X = this.X;
    // subdivision from a rough length: |m - p0| + |m - p1|, m = (p0 + t0)/2 + p1/2 - t1/2, in steps of 8 pixels
    const half = v => X.mul(v, 0.5);
    const mx = X.sub(X.add(X.add(half(p0.x), half(t0.x)), half(p1.x)), half(t1.x));
    const my = X.sub(X.add(X.add(half(p0.y), half(t0.y)), half(p1.y)), half(t1.y));
    const dist = (p) => { const dy = X.sub(my, p.y), dx = X.sub(mx, p.x); return X.sqrt(X.add(X.mul(dy, dy), X.mul(dx, dx))); };
    const len = X.trunc(X.mul(X.add(dist(p0), dist(p1)), 0.125));
    let lv = this.levels[0], i = 0;
    if (lv.steps < len) {
      do { i++; lv = this.levels[i]; } while (i < 7 && len > lv.steps);
    }
    if (i === 7) {
      // past 256 steps the original adds the start colour to the accumulator left by the previous segment instead of resetting it
      this.colour = (this.colour + ((lv.colourBase + c0) << 16)) | 0;
    } else this.colour = ((c0 + lv.colourBase) << 16) | 0;
    const dColour = Math.imul(c1 - c0, lv.colourStep);
    this.plot(surface, w, h, pitch, lv, dColour, p0, t0, p1, t1);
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
    const X = this.X;
    const tangent = (a, b) => ({ x: X.mul(X.sub(a.x, b.x), 0.5), y: X.mul(X.sub(a.y, b.y), 0.5) });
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
