// tools/port_par.mjs [LAST]: the check of port_test.mjs in parallel processes (~320 MB each, at most 4 at a time). The frames are cut at
// slot starts: slots 0-2 run chained from frame 1, every later slot starts with Demo.startAt on a surface filled with noise (nothing
// may leak from one slot to the next). Slot 11 is the exception: it draws over slot 10's last picture, so it runs chained behind slot 10
// (started on noise its first four frames, 4840-4843, differ). Each process runs port and oracle side by side, compares pixels, part and clock, and the
// oracle with the golden. `port_test.mjs 1 LAST` is the same check as one uninterrupted chain (slower).
import './recorded.mjs';
import { fork } from 'child_process';
import { Demo } from '../web/js/demo.js';
import { SCRIPT, frameCount } from '../web/js/timeline.js';
const END = 5818;   // the last frame: the main loop then leaves the script
const RENDERS = [0x312d0, 0x2e120, 0x29bb0, 0x2f540, 0x2cd20, 0x2ec90, 0x2bc50, 0x211e0, 0x1eb10, 0x28530, 0x2d960, 0x222e0, 0x1e050];
if (process.argv[2] === '--segment') {
  const [slot0, a, b] = process.argv.slice(3).map(Number), { createOracle, openGolden } = await import('../re/oracle/oracle.mjs');
  const { loadAssets } = await import('./assets.mjs'), { surfaceToBgr } = await import('../web/js/surface.js');
  const o = createOracle(), gold = openGolden(), demo = new Demo(await loadAssets()), x = new Uint8Array(512 * 256 * 3), y = new Uint8Array(512 * 256 * 3), per = {}, bad = []; let timing = 0, goldBad = 0;
  if (slot0) { demo.startAt(slot0); for (let i = 0; i < demo.surface.length; i++) demo.surface[i] = Math.imul(i, 2654435761) >>> 0; }
  o.goto(a - 1);
  for (let k = a; k <= b; k++) {
    o.step(); const t0 = performance.now(), slot = demo.step(), p = per[slot] ||= { a: k, ok: 0, n: 0, ms: 0 }; p.ms += performance.now() - t0; p.b = k; p.n++;
    if (Buffer.compare(surfaceToBgr(demo.surface, x), o.frame(y)) === 0) p.ok++; else bad.push(k);
    if (o.lastRender.fn !== RENDERS[slot] || o.lastRender.t !== demo.time) timing++;
    if (k >= 3 && Buffer.compare(y, gold.frame(k)) !== 0) goldBad++;
  }
  process.send({ per, bad, timing, goldBad }, () => process.exit(0));
} else {
  const T0 = Date.now(), LAST = Math.min(END, +(process.argv[2] || END)), segs = [], ends = [];
  const lastPorted = Demo.PORTED - 1, end = s => SCRIPT[s + 1] ? Demo.firstFrame(s + 1) - 1 : Infinity;
  for (const s of [0, ...Array.from({ length: lastPorted - 2 }, (_, i) => i + 3).filter(s => s !== 11)]) { const a = Demo.firstFrame(s), b = Math.min(LAST, end(s === 10 ? 11 : s || 2)); if (a <= b) segs.push([s, a, b]); }
  let bad = [], timing = 0, gold = 0; const queue = [...segs].sort((p, q) => (q[2] - q[1]) - (p[2] - p[1])), rows = [];
  const worker = async () => { for (let s; (s = queue.shift());) await new Promise((res, rej) => { let got = null; const c = fork(new URL(import.meta.url).pathname, ['--segment', ...s]);
    c.on('message', m => { got = m; }); c.on('exit', code => { if (!got) return rej(new Error(`segment ${s} exit ${code}`)); for (const [k, p] of Object.entries(got.per)) rows.push([+k, p]); bad.push(...got.bad); timing += got.timing; gold += got.goldBad; res(); }); }); };
  await Promise.all([0, 1, 2, 3].map(worker));
  for (const [s, p] of rows.sort((x, y) => x[0] - y[0])) console.log(`slot ${s}: frames ${p.a}-${p.b}: exact ${p.ok}/${p.n}, ${(p.ms / p.n).toFixed(1)} ms/frame (${Math.min(4, segs.length)} processes running)`);
  console.log(`timing differing ${timing}; oracle vs golden differing (k >= 3) ${gold}; ${((Date.now() - T0) / 1000).toFixed(1)} s`);
  if (bad.length) console.log(bad.length, 'differing:', bad.sort((p, q) => p - q).slice(0, 30).join(' '));
  process.exit(bad.length || timing || gold ? 1 : 0);
}
