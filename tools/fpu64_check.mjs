// tools/fpu64_check.mjs [N] : web/js/fpu64.js (the port's 64-bit-precision x87 model) against the recompile oracle's runtime
// (re/rc/js/x86rt.mjs, exact vs the Unicorn golden): N random chains of add/sub/mul/div/sqrt on register pairs under the four
// rounding controls, then every store/conversion (float32, float64, fistp, frndint) of each result. Prints the mismatches.
import * as R from '../re/rc/js/x86rt.mjs';
import * as E from '../web/js/fpu64.js';
const N = +(process.argv[2] || 200000);
let seed = 12345; const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296;
const val = () => { const k = rnd(); const m = (rnd() - 0.5) * 2 ** Math.floor(rnd() * 40 - 20); return k < 0.2 ? Math.fround(m) : k < 0.3 ? Math.round(m * 64) / 64 : m; };
const DV = new DataView(R.buf);
let bad = 0, n = 0, withLow = 0; const reg = i => ({ h: R.f[R.S.sp + i], l: R.f[R.S.sp + i] === R.gh[R.S.sp + i] ? R.g[R.S.sp + i] : 0 });
const same = (a, b) => Object.is(a.h, b.h) && (a.l === b.l || (a.l === 0 && b.l === 0));
for (let it = 0; it < N; it++) {
  const rc = Math.floor(rnd() * 4); R.setcw(0x33f | (rc << 10));
  // two operands with low parts: products/quotients of plain doubles
  R.S.sp = 8; R.fpush(val()); R.fpush(val()); R.fp_mul_st(1); R.fpush(val()); R.fpush(val()); R.fp_div_st(1);
  const ops = ['add', 'sub', 'mul', 'div', 'sqrt'], op = ops[Math.floor(rnd() * 5)];
  // oracle: st0 = st0 op st2
  const s0 = reg(0), s2 = reg(2);
  if (op === 'add') R.fp_add_st(2); else if (op === 'sub') R.fp_sub_st(2); else if (op === 'mul') R.fp_mul_st(2); else if (op === 'div') R.fp_div_st(2); else { R.fabs(); R.fsqrt(); }
  const want = reg(0);
  const mine = op === 'sqrt' ? E.sqrt({ h: Math.abs(s0.h), l: s0.h < 0 ? -s0.l : s0.l }, rc) : E[op](s0, s2, rc);
  n++; if (want.l !== 0 && s0.l !== 0) withLow++;
  if (!same(want, mine)) { if (bad++ < 5) console.log('op', op, 'rc', rc, s0, s2, 'oracle', want, 'fpu64', mine); continue; }
  R.wrf32(0x100, R.f[R.S.sp]); const w32 = DV.getFloat32(0x100, true), m32 = E.toF32(mine, rc);
  R.wrf64(0x100, R.f[R.S.sp]); const w64 = DV.getFloat64(0x100, true), m64 = E.toF64(mine, rc);
  const wi = R.fist(R.f[R.S.sp]), mi = E.fist(mine, rc);
  const wr = R.rint(R.f[R.S.sp]), mr = E.roundInt(mine, rc);
  n += 4;
  if (!Object.is(w32, m32) && !(w32 !== w32 && m32 !== m32)) { if (bad++ < 10) console.log('f32', rc, mine, w32, m32); }
  if (!Object.is(w64, m64) && !(w64 !== w64 && m64 !== m64)) { if (bad++ < 10) console.log('f64', rc, mine, w64, m64); }
  if (wi !== mi) { if (bad++ < 10) console.log('fist', rc, mine, wi, mi); }
  if (!Object.is(wr, mr) && wr !== mr) { if (bad++ < 10) console.log('rint', rc, mine, wr, mr); }
}
console.log(`${N} chains, ${n} results compared (op result pair + float32/float64 stores, fistp, frndint), differing ${bad}; results and operands both with a nonzero low part: ${withLow}`);
