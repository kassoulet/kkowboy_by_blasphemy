// tools/perf.mjs [LAST]: cost of the readable port alone (no oracle), one chained run from frame 1: ms/frame per part against the time the 70 Hz
// schedule leaves for a frame, and what a player that starts frame k when it is due would do: `late` = frames finished after the next one is due.
import './recorded.mjs';
import os from 'os';
import { Demo } from '../web/js/demo.js';
import { frameCount } from '../web/js/timeline.js';
import { loadAssets } from './assets.mjs';
const LAST = +(process.argv[2] || 5818), t0 = performance.now(), demo = new Demo(await loadAssets()), load = performance.now() - t0, per = [];
console.log('load average at start', os.loadavg().map(x => x.toFixed(2)).join(' '), '; assets and parts made in', load.toFixed(0), 'ms');
let end = 0; const due = k => frameCount(k) * 1000 / 70;
for (let k = 1; k <= LAST; k++) {
  const a = performance.now(), slot = demo.step(), ms = performance.now() - a, p = per[slot] ||= { n: 0, all: [], budget: 0, late: 0, lag: 0 };
  p.n++; p.all.push(ms); p.budget += due(k + 1) - due(k) || 0; end = Math.max(end, due(k)) + ms; if (end > due(k + 1)) p.late++; p.lag = Math.max(p.lag, end - due(k));
}
per.forEach((p, s) => { const v = p.all.sort((x, y) => x - y); console.log(`slot ${s}: ${p.n} frames, mean ${(v.reduce((a, b) => a + b) / p.n).toFixed(1)} ms, p95 ${v[Math.floor(p.n * 0.95)].toFixed(1)}, max ${v[p.n - 1].toFixed(1)}; budget ${(p.budget / p.n).toFixed(1)} ms/frame; late ${p.late}, longest lag ${p.lag.toFixed(0)} ms`); });
console.log('load average at end', os.loadavg().map(x => x.toFixed(2)).join(' '));
