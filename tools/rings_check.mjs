// tools/rings_check.mjs [LAST]: slot 9's state (web/js/scenes/rings.js) against the oracle after every frame from 3796: the twenty rings (part table
// 0x741a48, 0x60 bytes each: angles, speeds, radii, position), the four words (0x7421e4 lit, 0x7421e8 amount, 0x742208 time), the random
// generator. The words' opacity is not compared (it is only passed on the stack).
import { createOracle } from '../re/oracle/oracle.mjs';
import { RingsState } from '../web/js/scenes/rings.js';
import { SCRIPT, clock64, frameCount } from '../web/js/timeline.js';
const LAST = +(process.argv[2] || 4145), S = SCRIPT[9], st = new RingsState(), o = createOracle(), bad = {}, done = new Set(); let n = 0, shown = 0;
st.setup(clock64(S.startCount)); o.goto(3795);
for (let k = 3796; k <= LAST; k++, n++) {
  o.step(); if (o.lastRender.fn !== 0x28530) { console.log('slot 9 ends before frame', k); break; }
  const c = frameCount(k), t = k === 3796 ? c * 100 / 70 : clock64(c);   // the first frame's clock is read at round to nearest
  for (const pos of Object.keys(S.events).map(Number)) if (S.events[pos] < c && !done.has(pos)) { done.add(pos); st.event(pos, clock64(S.events[pos])); }
  st.advance(t);
  const seen = new Set(), eq = (what, a, b) => { if (a === b) return; if (shown++ < 8) console.log(k, what, 'port', a, 'oracle', b); if (!seen.has(what)) { seen.add(what); bad[what] = (bad[what] || 0) + 1; } };
  if (k === 3796) eq('start time', st.t0, o.rdf64(o.lastRender.self + 4)); eq('time', t, o.lastRender.t); eq('random', st.random.state, o.rdu32(0x108688));
  st.rings.forEach((g, i) => { const a = 0x741a48 + 0x60 * i, q = d => o.rdf64(a + d);
    eq('from', g.from, q(4)); eq('vFrom', g.vFrom, q(0xc)); eq('to', g.to, q(0x14)); eq('vTo', g.vTo, q(0x1c)); eq('inner', g.inner, q(0x2c)); eq('outer', g.outer, q(0x34)); eq('z', g.z, q(0x44)); });
  st.words.forEach((w, i) => { eq('word lit', +w.lit, o.rd8(0x7421e4 + i)); eq('word amount', w.amount, o.rdf64(0x7421e8 + 8 * i)); eq('word time', w.time, o.rdf64(0x742208 + 8 * i)); });
}
console.log(`slot 9 state, frames 3796-${3795 + n}: ${n} compared, ${done.size} cues; frames differing per field: ${JSON.stringify(bad)}`);
