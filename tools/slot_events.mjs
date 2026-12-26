// tools/slot_events.mjs FIRST LAST [ADDR:TYPE ...]: prints, per frame, the script slot, the clock and every change of the given
// fields of the current part object (+offset, hex, TYPE f64/f32/u32) or absolute addresses (@addr). Measures cue tick counts.
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { frameCount } from '../web/js/timeline.js';
const FIRST = +process.argv[2], LAST = +process.argv[3], F = process.argv.slice(4).map(s => { const [a, ty] = s.split(':'); return { abs: a[0] === '@', a: parseInt(a.replace(/^[@+]/, ''), 16), ty, s }; });
const o = createOracle(), last = {}; o.goto(FIRST - 1);
const rd = (a, ty) => ty === 'f64' ? o.rdf64(a) : ty === 'f32' ? o.rdf32(a) : o.rdu32(a);
for (let k = FIRST; k <= LAST; k++) {
  o.step(); const { self, fn, t } = o.lastRender, out = [];
  if (fn !== last.fn) { out.push(`render 0x${fn.toString(16)} t0 count ${o.rdf64(self + 4) * 0.7}`); last.fn = fn; }
  for (const f of F) { const v = rd(f.abs ? f.a : self + f.a, f.ty); if (!Object.is(v, last[f.s])) { out.push(`${f.s} = ${v}` + (f.ty === 'f64' ? ` (count ${(v * 0.7).toFixed(3)})` : '')); last[f.s] = v; } }
  if (out.length) console.log(k, 'count', frameCount(k), out.join('; '));
}
