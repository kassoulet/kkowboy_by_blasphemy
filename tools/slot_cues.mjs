// tools/slot_cues.mjs FIRST LAST EVENTFN: every music position the current part's event(pos, time) (vtable +0x10, address EVENTFN) gets
// in frames FIRST..LAST, as pos:count, and the frame that got it with that frame's start count.
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import * as GEN from '../re/rc/js/kk.gen.mjs';
import { frameCount } from '../web/js/timeline.js';
const [FIRST, LAST] = process.argv.slice(2).map(Number), FN = parseInt(process.argv[4], 16), o = createOracle(), ind = o.R.H.ind, out = []; let k = 0;
o.goto(FIRST - 1);
o.R.H.ind = a => { if (a === FN) { const r = GEN.getRegs(); out.push([r.edx, Math.round(o.rdf64(r.esp + 4) * 0.7), k]); } ind(a); };
for (k = FIRST; k <= LAST; k++) o.step();
console.log(out.map(([p, c]) => `0x${p.toString(16)}: ${c}`).join(', '));
console.log('delivered on the first frame whose start count is >  the cue:', out.filter(([, c, k]) => frameCount(k) > c && !(frameCount(k - 1) > c)).length, 'of', out.length, '; >= :', out.filter(([, c, k]) => frameCount(k) >= c && !(frameCount(k - 1) >= c)).length);
