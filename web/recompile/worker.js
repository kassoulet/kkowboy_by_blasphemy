// worker.js - computes frames with the static recompile of KKOWBOY.EXE (kk.gen.mjs). Frames are only exact on the fixed 25 fps ISR schedule stepped from the snapshot,
// so a seek = restore the nearest checkpoint (ck/ck_<k>.bin: memory pages that differ from snap.bin + JS state, every CK frames) and step forward.
import * as R from './x86rt.mjs';
import * as G from './kk.gen.mjs';
import { createCore } from './core.mjs';
const jget = async u => (await fetch(u)).json(), zget = async u => new Uint8Array(await new Response((await fetch(u)).body.pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
const [TK, CH, CKJ, snapJ, snapBin] = await Promise.all([jget('ticks.json'), jget('chains.json'), jget('ck.json'), jget('snap.json'), zget('snap.bin.z')]);
const N = Math.min(TK.tick.length - 1, CH.at.length - 1), CK = CKJ.ck, core = createCore(R, G, TK.tick);
core.loadBase(snapJ, snapBin);
const st0 = { ...core.getState(), k: 0 }, cks = new Map(CKJ.list.map(c => [c.k, c])), cache = new Map();
let head = 0, win = { from: 1, to: 0 }, wake = null, gen = 0;
core.setHook(k => { head = k; const out = new Uint8Array(512 * 256 * 3); core.readFrame(out); postMessage({ k, f: out }, [out.buffer]); });
async function restore(c) {   // state after frame c (c = 0: the snapshot)
  if (c === 0) { core.restore(st0, new Uint8Array(4)); head = 0; return; }
  const ck = cks.get(c); let raw = cache.get(c);
  if (!raw) { raw = await zget('ck/ck_' + c + '.bin'); cache.set(c, raw); if (cache.size > 6) cache.delete(cache.keys().next().value); }
  core.restore(ck.st, raw); head = c;
}
onmessage = e => { win = e.data; if (wake) { wake(); wake = null; } };   // {from: first frame the page still needs, to: last frame it wants}
postMessage({ ready: true, n: N, ck: CK });
for (;;) {
  const from = win.from, to = Math.min(win.to, N);
  if (from > to) { await new Promise(r => (wake = r)); continue; }
  if (head + 1 !== from && !(head + 1 < from && from - head - 1 <= CK)) { await restore(Math.max(0, Math.floor((from - 1) / CK) * CK)); if (win.from !== from) continue; }
  if (head + 1 > to) { await new Promise(r => (wake = r)); continue; }
  core.run(CH.chains[CH.at[head]]);
  await new Promise(r => setTimeout(r, 0));   // let `want` messages in between frames
}
