// double-double (about 106 bit) sin/cos/atan2/exp2m1/log2: correctly rounded in practice, which is what glibc returns
// (Unicorn's x87 helpers call the host libm on doubles; V8's fdlibm differs from glibc in 3..17% of the calls)
const SP = 134217729;
const two = (a, b) => { const s = a + b, v = s - a; return [s, (a - (s - v)) + (b - v)]; };
const qt = (a, b) => { const s = a + b; return [s, b - (s - a)]; };
const prod = (a, b) => { const p = a * b; let t = SP * a; const ah = t - (t - a), al = a - ah; t = SP * b; const bh = t - (t - b), bl = b - bh; return [p, ((ah * bh - p) + ah * bl + al * bh) + al * bl]; };
const add = (x, y) => { let [s, e] = two(x[0], y[0]); const [t, f] = two(x[1], y[1]); e += t; [s, e] = qt(s, e); e += f; return qt(s, e); };
const neg = x => [-x[0], -x[1]];
const sub = (x, y) => add(x, neg(y));
const mul = (x, y) => { let [p, e] = prod(x[0], y[0]); e += x[0] * y[1] + x[1] * y[0]; return qt(p, e); };
const mulD = (x, d) => { let [p, e] = prod(x[0], d); e += x[1] * d; return qt(p, e); };
const div = (x, y) => { const q1 = x[0] / y[0]; let r = sub(x, mulD(y, q1)); const q2 = r[0] / y[0]; r = sub(r, mulD(y, q2)); const q3 = r[0] / y[0]; let q = qt(q1, q2); return add(q, [q3, 0]); };
const D = a => [a, 0];
const PIO2 = [[1.5707963267948966, 6.123233995736766e-17], 0];   // pi/2 as dd + third part below
const P3 = -1.4973849048591698e-33;
const FACT = [D(1)]; for (let i = 1; i < 40; i++) FACT.push(mulD(FACT[i - 1], i));
const INV = FACT.map(f => div(D(1), f));
const LN2 = [0.6931471805599453, 2.3190468138462996e-17];
const reduce = x => { const k = Math.round(x / 1.5707963267948966); let r = sub(D(x), mulD(PIO2[0], k)); r = add(r, D(-k * P3)); return [k, r]; };   // k*P3 is below dd precision for |k|<1e6
const ser = (r, odd) => { const r2 = mul(r, r); let s = D(0); if (odd) { for (let n = 27; n >= 1; n -= 2) s = add(mul(s, r2), (n >> 1) & 1 ? neg(INV[n]) : INV[n]); return mul(s, r); } for (let n = 28; n >= 0; n -= 2) s = add(mul(s, r2), (n >> 1) & 1 ? neg(INV[n]) : INV[n]); return s; };

const trigDD = (x, wantSin) => { const [k, r] = reduce(x); const q = ((k % 4) + 4) % 4; const useSin = wantSin ? (q & 1) === 0 : (q & 1) === 1; const v = ser(r, useSin); return (wantSin ? q >= 2 : (q === 1 || q === 2)) ? neg(v) : v; };
const sin0 = x => x === 0 || !isFinite(x) || Math.abs(x) > 1e5 ? Math.sin(x) : trigDD(x, true)[0];
const cos0 = x => !isFinite(x) || Math.abs(x) > 1e5 ? Math.cos(x) : trigDD(x, false)[0];
const atan20 = (y, x) => {
  if (!x || !y || !isFinite(x) || !isFinite(y) || Math.abs(x) > 1e150 || Math.abs(y) > 1e150 || (Math.abs(x) < 1e-150 && Math.abs(y) < 1e-150)) return Math.atan2(y, x);
  const a = Math.atan2(y, x), s = trigDD(a, true), c = trigDD(a, false);
  const num = sub(mulD(c, y), mulD(s, x)), den = add(mulD(c, x), mulD(s, y));
  return add(D(a), div(num, den))[0];
};
const expDD = t => { const k = Math.round(t[0] / LN2[0]); let r = sub(t, mulD(LN2, k)); let s = D(1); for (let n = 27; n >= 1; n--) s = add(D(1), mul(s, div(r, D(n)))); return [s, k]; };
// 2^x as glibc pow(2.0, x) (correctly rounded)
const pow20 = x => { if (!isFinite(x) || Math.abs(x) > 1000) return Math.pow(2, x); const n = Math.round(x), r = x - n; const [s] = expDD(mulD(LN2, r)); return (s[0] + s[1]) * Math.pow(2, n); };
// natural log as glibc log(x)
const log0 = x => { if (!(x > 0) || !isFinite(x) || x < 1e-300) return Math.log(x); let e = Math.floor(Math.log2(x)); let m = x / Math.pow(2, e); if (m > Math.SQRT2) { m /= 2; e++; } else if (m < Math.SQRT1_2) { m *= 2; e--; }
  const md = D(m), sdd = div(sub(md, D(1)), add(md, D(1))), s2 = mul(sdd, sdd); let t = D(0); for (let n = 47; n >= 1; n -= 2) t = add(mul(t, s2), div(D(1), D(n))); const l = add(mulD(LN2, e), mulD(mul(t, sdd), 2)); return l[0]; };

// Exceptions: the few inputs where glibc's result is not the correctly rounded one (found by re/rc/mkexc.py from the inputs the demo really uses; the tables are loaded with loadExc).
// Keys are the 16 hex digits of the float64 input(s). LOGM (a Map) records every call + our result, for mkexc.py.
const _b = new Float64Array(1), _u = new Uint32Array(_b.buffer), hx = x => { _b[0] = x; return _u[1].toString(16).padStart(8, '0') + _u[0].toString(16).padStart(8, '0'); };
export const EXC = { sin: Object.create(null), cos: Object.create(null), pow2: Object.create(null), log: Object.create(null), atan2: Object.create(null) };
export const loadExc = o => { for (const n in EXC) Object.assign(EXC[n], o[n] || {}); };
export const LOGM = { m: null };
const w1 = (n, f) => x => { const k = hx(x), e = EXC[n][k]; const r = e !== undefined ? e : f(x); if (LOGM.m) LOGM.m.set(n + k, r); return r; };
export const sin = w1('sin', sin0), cos = w1('cos', cos0), pow2 = w1('pow2', pow20), log = w1('log', log0);
export const atan2 = (y, x) => { const k = hx(y) + hx(x), e = EXC.atan2[k]; const r = e !== undefined ? e : atan20(y, x); if (LOGM.m) LOGM.m.set('atan2' + k, r); return r; };
