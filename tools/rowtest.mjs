// node tools/rowtest.mjs : does the music fit the demo's clock?  The page's own libopenmpt (the worklet, run here) plays KKOWBOY.XM at 48 and at 44.1 kHz, 16 samples at a time; every row is compared
// with the demo's 80 ms per row and with timeline.js, up to the last one.  Then jumps (setPosAt) all over the module, also into its pattern loop: the rows after them come when they do without a jump.
import fs from 'fs';
import { cueCount } from '../web/js/timeline.js';
const web = new URL('../web/', import.meta.url), file = fs.readFileSync(new URL('assets/kkowboy.xm', web)), BLOCK = 16;
let Processor, where; globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage: m => { if (m.cmd === 'pos') where = m; if (m.cmd === 'end') where = null; } }; } };
globalThis.registerProcessor = (_, c) => { Processor = c; }; globalThis.sampleRate = 48000; globalThis.currentTime = 0;
await import(new URL('vendor/chiptune3.worklet.js', web)); await new Promise(r => setTimeout(r, 300));
const l = new Float32Array(BLOCK), r = new Float32Array(BLOCK), load = () => { const m = new Processor(), send = (cmd, val) => m.handleMessage_({ data: { cmd, val } }); send('config', { repeatCount: 0, stereoSeparation: 100, interpolationFilter: 8 }); send('play', file); m.send = send; return m; };
// [order, row, seconds] from `from` on, at most n rows
function play(m, rate, from = 0, n = Infinity) {
  const rows = []; for (let i = 0; rows.length <= n; i++) { m.process([], [[l, r]], {}); if (!where) break;
    const q = rows.at(-1); if (!q || q[0] !== where.order || q[1] !== where.row) rows.push([where.order, where.row, from + i * BLOCK / rate]); } return rows;
}
let bad = 0; const check = (ok, text) => { console.log((ok ? 'ok   ' : 'FAIL ') + text); if (!ok) bad++; };
const cueRow = (o, w) => (cueCount(o << 8 | w) - 5.7) / 5.6;                   // timeline.js: rows before this one, rounded up to a tick
for (const rate of [48000, 44100]) {
  globalThis.sampleRate = rate; const rows = play(load(), rate); if (rows.at(-1)[1] === 0) rows.pop();      // the song's end is reported as the start of an order
  const off = rows.reduce((w, [, , t], i) => Math.max(w, Math.abs(t - i * 0.08)), 0) * 1000, last = new Map(rows.map(([o, w], i) => [o << 8 | w, i]));
  check(rows.length === 2456 && off < 1, `${rate} Hz: ${rows.length} rows, the last one ${rows.at(-1).slice(0, 2).join(':')} at ${rows.at(-1)[2].toFixed(3)} s; furthest from 80 ms per row: ${off.toFixed(2)} ms`);
  const first = new Map(); rows.forEach(([o, w], i) => { if (!first.has(o << 8 | w)) first.set(o << 8 | w, i); });
  const wrong = [...first].filter(([p, i]) => { const d = cueRow(p >> 8, p & 255) - (p >> 8 === 10 && (p & 255) > 1 ? last.get(p) : i); return d < -1e-9 || d > 0.18; }).length;
  check(!wrong, `${first.size} positions against timeline.js: ${wrong} in another row`);
  let worst = 0, other = 0, n = 0; const m = load();
  for (let t = 0.013; t < 196; t += t > 50.5 && t < 52.5 ? 0.037 : 1.777) {
    m.send('setPosAt', { pos: t, at: 0 }); const got = play(m, rate, t, 3).slice(1), from = rows.findIndex(q => q[2] > t + BLOCK / rate * 0.5);
    n++; got.forEach(([o, w, at], i) => { const q = rows[from + i]; if (!q) return; if (q[0] !== o || q[1] !== w) other++; else worst = Math.max(worst, Math.abs(q[2] - at)); });
  }
  check(!other && worst * 1000 < 1, `${n} jumps: ${other} times another row, the next rows at most ${(worst * 1000).toFixed(2)} ms from where they belong`);
}
console.log(bad ? `${bad} check(s) failed` : 'all checks passed'); process.exit(bad ? 1 : 0);
