// timeline.mjs [OUT.json] : run the recompile over the whole demo and record, per frame, the script slot rendered, its part object, the demo clock
// (70 Hz tick count, t in 1/100 s as passed to render) and the music position. Prints the scene table (frame ranges per script slot).
import fs from 'fs';
import { createOracle } from './oracle.mjs';
const out = process.argv[2] || process.env.HOME + '/tmp/claude/kkowboyf-agent/timeline.json';
const o = createOracle(), rows = [];
o.restore(0);
const t0 = Date.now();
try { while (o.k < o.last) { o.step(); const s = o.scene(); rows[o.k] = [s.idx, s.ticks, s.t, s.pos, s.t0]; } } catch (e) { console.log('stop', e.message.split('\n')[0], 'at', o.k); }
fs.writeFileSync(out, JSON.stringify(rows));
const sc = []; rows.forEach((r, k) => { if (!r) return; const l = sc[sc.length - 1]; if (!l || l.idx !== r[0]) sc.push({ idx: r[0], first: k, last: k, pos0: r[3], t0: r[4] }); else { l.last = k; l.pos1 = r[3]; } });
for (const s of sc) console.log('slot', s.idx, 'frames', s.first, '-', s.last, '(' + (s.last - s.first + 1) + ')', 'pos', s.pos0.toString(16), '-', (s.pos1 || s.pos0).toString(16), 'start t', s.t0);
console.log((Date.now() - t0) / 1000, 's');
