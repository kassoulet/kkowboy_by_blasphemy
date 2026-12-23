// tools/port_par.mjs [LAST] [WORKERS]: the check of port_test.mjs, faster. The port runs chained from frame 1 to LAST in this process;
// the oracle's frames come from WORKERS child processes (default 3, ~300 MB each), each starting at a checkpoint and covering its own
// range, which also compare the oracle with the golden. Frames are compared by SHA-1, render function and clock by value.
import { fork } from 'child_process'; import { createHash } from 'crypto';
import { frameCount, clock, clock64 } from '../web/js/timeline.js';
const sha = b => createHash('sha1').update(b).digest('hex');
if (process.argv[2] === '--oracle') {
  const [a, b] = process.argv.slice(3).map(Number), { createOracle, openGolden } = await import('../re/oracle/oracle.mjs');
  const o = createOracle(), gold = openGolden(), ref = new Uint8Array(512 * 256 * 3), rows = []; o.goto(a - 1);
  for (let k = a; k <= b; k++) { o.step(); o.frame(ref); rows.push([k, sha(ref), o.lastRender.fn, o.lastRender.t, k < 3 || Buffer.compare(ref, gold.frame(k)) === 0]); }
  process.send(rows, () => process.exit(0));
} else {
  const { loadAssets } = await import('./assets.mjs'), { Demo } = await import('../web/js/demo.js'), { surfaceToBgr } = await import('../web/js/surface.js');
  const LAST = +(process.argv[2] || 1930), N = +(process.argv[3] || 3), T0 = Date.now(), ref = [], jobs = [];
  for (let i = 0; i < N; i++) {
    const a = Math.floor(LAST * i / N) + 1, b = Math.floor(LAST * (i + 1) / N);
    jobs.push(new Promise((res, rej) => { const c = fork(new URL(import.meta.url).pathname, ['--oracle', a, b]); let got = false;
      c.on('message', rows => { got = true; for (const r of rows) ref[r[0]] = r; res(); }); c.on('exit', code => { if (!got) rej(new Error(`oracle ${a}-${b} exit ${code}`)); }); }));
  }
  const all = Promise.all(jobs); all.catch(() => {});
  const demo = new Demo(await loadAssets()), frame = new Uint8Array(512 * 256 * 3), mine = [], ms = {};
  for (let k = 1; k <= LAST; k++) { const p = performance.now(), slot = demo.step(); ms[slot] = (ms[slot] || 0) + performance.now() - p; mine[k] = [slot, sha(surfaceToBgr(demo.surface, frame))]; }
  await all;
  const renders = [0x312d0, 0x2e120, 0x29bb0, 0x2f540, 0x2cd20, 0x2ec90, 0x2bc50, 0x211e0, 0x1eb10, 0x28530, 0x2d960, 0x222e0, 0x1e050];
  const per = {}, bad = []; let timing = 0, gold = 0;
  for (let k = 1; k <= LAST; k++) {
    const [slot, h] = mine[k], [, rh, fn, t, g] = ref[k], p = per[slot] ||= { a: k, ok: 0, n: 0 }; p.b = k; p.n++;
    if (h === rh) p.ok++; else bad.push(k);
    if (fn !== renders[slot] || t !== (k > 1290 ? clock64 : clock)(frameCount(k))) timing++;
    if (!g) gold++;
  }
  for (const s in per) console.log(`slot ${s}: frames ${per[s].a}-${per[s].b}: exact ${per[s].ok}/${per[s].n}, ${(ms[s] / per[s].n).toFixed(1)} ms/frame`);
  console.log(`timing differing ${timing}; oracle vs golden differing (k >= 3) ${gold}; ${((Date.now() - T0) / 1000).toFixed(1)} s`);
  if (bad.length) console.log(bad.length, 'differing:', bad.slice(0, 30).join(' '));
  process.exit(bad.length || timing || gold ? 1 : 0);
}
