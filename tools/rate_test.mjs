// tools/rate_test.mjs REF [FPS]: the smooth mode (timeline.js useRate, `?fps=70` in the player) against the recompile run on the same schedule
// (REF = the file re/oracle/rate_ref.mjs wrote): one hash per picture, the part drawn and the clock it gets, every frame. Three processes; the run is cut at
// slot starts, the later pieces start on a surface filled with noise (slot 11 behind slot 10, as in port_par.mjs). Before each picture that Demo.aim
// says needs no other, the surface is filled with noise again: a seek must not show it.
import { fork } from 'child_process'; import fs from 'fs';
import { Demo } from '../web/js/demo.js';
import * as T from '../web/js/timeline.js';
import { hashBytes } from './hash.mjs';
const RENDERS = [0x312d0, 0x2e120, 0x29bb0, 0x2f540, 0x2cd20, 0x2ec90, 0x2bc50, 0x211e0, 0x1eb10, 0x28530, 0x2d960, 0x222e0, 0x1e050];
const args = process.argv.slice(2), part = args[0] === '--segment' ? args.splice(0, 4).slice(1).map(Number) : null, [ref, fps = '70'] = args;
if (!T.useRate(+fps)) throw new Error('no such rate: ' + fps);
if (part) {
  const [s0, a, b] = part, { loadAssets } = await import('./assets.mjs'), { surfaceToBgr } = await import('../web/js/surface.js'), { clearBorder } = await import('../web/js/surface.js');
  const want = JSON.parse(fs.readFileSync(ref)), demo = new Demo(await loadAssets()), S = demo.surface, x = new Uint8Array(512 * 256 * 3), bad = [], per = {}; let timing = 0;
  const noise = k => { for (let i = 0; i < S.length; i++) S[i] = Math.imul(i ^ k, 2654435761) >>> 0; clearBorder(S); };
  if (s0) { demo.startAt(s0); noise(1); }
  for (let k = a; k <= b; k++) {
    const s = Demo.slotOf(k); if (s !== 11 && !(k === a && s0 === 0) && !demo.parts[s].constructor.warmUp?.(k - Demo.firstFrame(s))) noise(k);
    const t0 = performance.now(), slot = demo.step(), p = per[slot] ||= { a: k, ok: 0, n: 0, ms: 0 }; p.ms += performance.now() - t0; p.n++; p.b = k;
    if (hashBytes(surfaceToBgr(S, x)) === want[k].h) p.ok++; else bad.push(k);
    if (want[k].fn !== RENDERS[slot] || want[k].t !== demo.time) timing++;
  }
  process.send({ per, bad, timing }, () => process.exit(0));
} else {
  const t0 = Date.now(), end = s => s + 1 < Demo.PORTED ? Demo.firstFrame(s + 1) - 1 : T.LAST, segs = [[0, 1, end(2)], ...[3, 4, 5, 6, 7, 8, 9, 12].map(s => [s, Demo.firstFrame(s), end(s)]), [10, Demo.firstFrame(10), end(11)]].sort((p, q) => q[2] - q[1] - p[2] + p[1]);
  const rows = [], bad = []; let timing = 0;
  await Promise.all([0, 1, 2].map(async () => { for (let s; (s = segs.shift());) await new Promise((ok, ko) => { let got = null; const c = fork(new URL(import.meta.url).pathname, ['--segment', ...s, ref, fps]);
    c.on('message', m => { got = m; }); c.on('exit', code => { if (!got) return ko(new Error(`segment ${s} exit ${code}`)); rows.push(...Object.entries(got.per)); bad.push(...got.bad); timing += got.timing; ok(); }); }); }));
  let n = 0, good = 0; for (const [s, p] of rows.sort((x, y) => x[0] - y[0])) { n += p.n; good += p.ok; console.log(`slot ${s}: frames ${p.a}-${p.b}: exact ${p.ok}/${p.n}, ${(p.ms / p.n).toFixed(1)} ms/frame (3 processes)`); }
  console.log(`total ${good}/${n}; timing differing ${timing}; ${((Date.now() - t0) / 1000).toFixed(1)} s`); if (bad.length) console.log('differing:', bad.sort((p, q) => p - q).slice(0, 80).join(' '));
  process.exit(bad.length || timing ? 1 : 0);
}
