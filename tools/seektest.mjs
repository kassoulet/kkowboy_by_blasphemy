// tools/seektest.mjs [RANDOM]: seeking gives the frames of the uninterrupted run. Three processes:
//   chain  every frame drawn one after the other (the run rate_test.mjs, or with RECORDED=1 port_test.mjs, compares with the recompile), one hash per frame;
//   noise  the same with the surface filled with noise before every frame outside slot 11 that Demo.aim says needs no other: it must not show;
//   jump   first without saved states, then again with those the player's workers make in idle moments (Demo.saveAhead): one Demo object, Demo.aim + step the way the worker uses them: first frames, last frame and middle of every part, RANDOM (default 150)
//          random frames, in shuffled order, then every frame of slot 11, every third jump preceded by one that is abandoned halfway; then short forward skips.
import { fork } from 'child_process';
import { Demo } from '../web/js/demo.js';
import { LAST, useRecorded } from '../web/js/timeline.js';
import { clearBorder } from '../web/js/surface.js';
import { loadAssets } from './assets.mjs';
const recorded = !!process.env.RECORDED; if (recorded) useRecorded();   // RECORDED=1: the emulated run's schedule instead of the native one
const mode = process.argv[2] === '--run' ? process.argv[3] : null;
if (mode) {
  const demo = new Demo(await loadAssets()), S = demo.surface, out = [];
  const hash = () => { let x = 0; for (let i = 0; i < S.length; i++) x = Math.imul(x ^ (S[i] & 0xffffff), 16777619) + i | 0; return x; };
  const bytes = q => ArrayBuffer.isView(q) ? q.byteLength : q && typeof q === 'object' ? Object.values(q).reduce((n, x) => n + bytes(x), 0) : 8;
  let seed = 12345; const random = n => { seed = Math.imul(seed, 1103515245) + 12345 >>> 0; return (seed >>> 8) % n; };
  demo.saved = null;
  if (mode !== 'jump') while (demo.k < LAST) {
    const k = demo.k + 1, s = Demo.slotOf(k), alone = s !== 11 && !demo.parts[s].constructor.warmUp?.(k - Demo.firstFrame(s));
    if (mode === 'noise' && alone) { for (let i = 0; i < S.length; i++) S[i] = Math.imul(i ^ k, 2654435761) >>> 0; clearBorder(S); }
    demo.step(); out.push([demo.k, hash(), 0]);
  } else for (const kept of [false, true]) {
    if (kept) { const t = performance.now(); demo.saved = new Map(); for (const _ of demo.saveAhead([[11, 248], [10], [7], [11, 0, 247]])); process.send({ states: demo.saved.size, ms: performance.now() - t, mb: [...demo.saved.values()].reduce((n, q) => n + bytes(q), 0) / 1e6 }); }
    const targets = [];
    for (let s = 0; s < Demo.PORTED; s++) { const a = Demo.firstFrame(s), b = s + 1 < Demo.PORTED ? Demo.firstFrame(s + 1) - 1 : LAST; targets.push(a, a + 1, a + 2, a + 3, a + 4, a + b >> 1, b - 1, b); }
    for (let i = +(process.argv[4] || 150); i > 0; i--) targets.push(1 + random(LAST));
    for (let i = targets.length - 1; i > 0; i--) { const j = random(i + 1); [targets[i], targets[j]] = [targets[j], targets[i]]; }
    const go = (k, stop = Infinity) => { const t = performance.now(), from = demo.aim(k); while (demo.k < k && demo.k < stop) demo.step(demo.k + 1 >= from); if (demo.k === k && demo.drawn === k) out.push([k, hash(), performance.now() - t, kept]); };
    targets.forEach((k, i) => { if (i % 3 === 0) { const q = 1 + random(LAST); go(q, Demo.firstFrame(Demo.slotOf(q)) + random(200) - 1); } go(k); });
    for (let i = 0, a = Demo.firstFrame(11), n = Demo.firstFrame(12) - a; i < n; i++) go(a + i * 100 % n);
    for (const k of !recorded ? [1, 2500, 4000, 5400, 6900, 7360, 8500, 9000, 9860, 9990, 10100, 11000] : [1, 800, 1500, 2100, 2500, 3000, 4000, 4700, 4838, 4960, 5000, 5110, 5600]) { go(k); for (let i = 0, q = k; i < 12; i++) { q += 1 + random(4); go(q); } }   // dropped frames
  }
  process.send(out, () => process.exit(0));
} else {
  const run = m => new Promise((ok, ko) => { let got; const c = fork(new URL(import.meta.url).pathname, ['--run', m, process.argv[2] || '150']); c.on('message', x => { if (x.states) console.log(`${x.states} saved states made in ${x.ms.toFixed(0)} ms, ${x.mb.toFixed(1)} MB`); else got = x; }); c.on('exit', code => got ? ok(got) : ko(new Error(m + ' exit ' + code))); });
  const [chain, noise, jump] = await Promise.all(['chain', 'noise', 'jump'].map(run)), H = new Map(chain.map(([k, h]) => [k, h]));
  let fails = 0; for (const [name, list] of [['on noise', noise], ['jumps', jump.filter(x => !x[3])], ['jumps with saved states', jump.filter(x => x[3])]]) {
    const bad = list.filter(([k, h]) => H.get(k) !== h).map(x => x[0]); fails += bad.length;
    console.log(`${name}: ${list.length - bad.length}/${list.length} equal to the chained run` + (bad.length ? ', differing: ' + bad.slice(0, 40).join(' ') : ''));
  }
  for (const kept of [false, true]) {
    const slow = jump.filter(x => x[3] === kept).sort((a, b) => b[2] - a[2]);
    console.log(`jump time ${kept ? 'with' : 'without'} saved states: median ${slow[slow.length >> 1][2].toFixed(0)} ms, longest ${slow.slice(0, 5).map(([k, , ms]) => ms.toFixed(0) + ' ms (frame ' + k + ')').join(', ')} (three processes running)`);
  }
  process.exit(fails ? 1 : 0);
}
