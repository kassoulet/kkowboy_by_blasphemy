// rate_ref.mjs OUT [FPS]: the recompile run from the snapshot to the end of the script on the smooth schedule of web/js/timeline.js (useRate) instead of the recorded
// one: the timer interrupts of each frame come at the first reach of the wait loop 0x1d450, as in the captures. No resume chains are needed (the run is not
// suspended). Writes per frame { h: hash of the 512x256 picture, fn: render function, t: its clock }. There is no emulator capture at this rate.
// FPS = all70 gives every part one picture per tick, slots 7 and 11 too: what the program shows on a machine that is always fast enough.
import fs from 'fs'; import zlib from 'zlib';
import * as R from '../rc/js/x86rt.mjs'; import * as G from '../rc/js/kk.gen.mjs'; import { createCore } from '../rc/core.mjs';
import * as T from '../../web/js/timeline.js';
import { A, DIR } from './oracle.mjs';
import { hashBytes } from '../../tools/hash.mjs';
const [out, fps = '70'] = process.argv.slice(2), all = fps === 'all70';
if (!all && !T.useRate(+fps)) throw new Error('no such rate: ' + fps);
const N = all ? 14200 : T.LAST + 40, ticks = [0]; for (let k = 1; k <= N; k++) ticks.push(all ? k : k <= T.LAST ? T.frameCount(k + 1) - T.COUNT0 - 1 : ticks[k - 1] + 1);
const core = createCore(R, G, ticks), chains = JSON.parse(fs.readFileSync(DIR + '/chains.json')).chains;
core.loadBase(JSON.parse(fs.readFileSync(DIR + '/snap.json')), zlib.inflateRawSync(fs.readFileSync(DIR + '/snap.bin.z')));
const renders = new Set(), last = { fn: 0, t: 0 }, ind = R.H.ind; for (let a = A.scriptList; R.rd32(a); a += 4) renders.add(R.rd32(R.rd32(R.rd32(R.rd32(a))) + 0xc) >>> 0);
R.H.ind = a => { if (renders.has(a)) { last.fn = a; last.t = R.rdf64(G.getRegs().esp + 4); } ind(a); };
const rows = [], pic = new Uint8Array(512 * 256 * 3), t0 = Date.now(), save = () => fs.writeFileSync(out, JSON.stringify(rows)), done = why => { save(); console.log(why, 'after', rows.length - 1, 'frames', (Date.now() - t0) / 1000, 's'); process.exit(0); };
rows.push(null);
core.setSuspend(false); core.setHook(k => { rows[k] = { h: hashBytes(core.readFrame(pic)), fn: last.fn, t: last.t }; if (k % 1000 === 0) { console.log(k, last.fn.toString(16), (Date.now() - t0) / 1000); save(); } if (k >= N) done('stopped'); });
try { core.run(chains[0]); done('script ended'); } catch (e) { done('left: ' + e.message.split('\n')[0]); }
