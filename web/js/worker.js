// worker.js - runs the readable port (demo.js) in real time for the player (../main.js). The player says which frames it can use now
// ({ from, to }: the frame its clock is at and at most twenty after it); each one is computed when it is asked
// for and sent once. No picture is precomputed or read from a file. A frame that would come too late is not drawn: the demo's state is
// taken past it (Demo.step(false)), so the pictures after it stay exact.
// Seek ({ jump: n }): Demo.aim goes to the start of the part the frame is in, to a state saved within it, or carries on from where it is, and the frames in between are followed
// without drawing. The work is cut in slices so that a newer request replaces one that is still running.
import { Demo } from './demo.js';
import { loadAssets } from './assets.js';
const inflate = async b => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
const query = new URLSearchParams(self.location.search), [me, workers] = query.get('of').split('/').map(Number);   // `of=0/2`: worker 0 of 2, they share the frames (Demo.owner)
const demo = new Demo(await loadAssets(new Uint8Array(await (await fetch('../assets/kkowboy.dat')).arrayBuffer()), inflate));
const pause = (() => { const c = new MessageChannel(); let go; c.port1.onmessage = () => go(); return () => new Promise(r => { go = r; c.port2.postMessage(0); }); })();   // lets waiting messages in
let want = null, wake = null, jump = -1, sent = 0;
// A picture can take longer than the frames it is late for: then the worker aims at the frame that will be the current one when it is done (cost
// = its running mean per picture, in ms). Not in slot 11, which needs every picture
let cost = 0; const lead = () => want.jump === jump && want.to > want.from && Demo.slotOf(want.from) !== 11 ? Math.min(want.to - want.from, Math.floor(cost * 70 / 1000)) : 0;
const next = () => { if (!want) return 0; for (let k = want.jump === jump ? Math.max(sent + 1, want.from + lead()) : want.from; k <= want.to; k++) if (Demo.owner(k, workers) === me) return k; return 0; };
// After a jump the other workers leave the processor to the one that draws its picture, until the player says it has it ({ ..., arrived: true })
let quietFrom = 0;
onmessage = e => { if (e.data.arrived) quietFrom = 0; else if (want && e.data.jump !== want.jump) quietFrom = performance.now() + 3000; want = e.data; if (wake) { wake(); wake = null; } };
// When there is nothing to draw: the states a jump can start from (Demo.saveAhead). Slot 11 is worker 0's alone; first the end of it, the slowest place to jump to
let ahead = demo.saveAhead(me === 0 ? [[11, 248], [10], [7], [11, 0, 247]] : [[10], [7]]);
postMessage({ ready: true });
for (;;) {
  const k = next();
  if (!k) {
    if (ahead && performance.now() > quietFrom) { if (ahead.next().done) ahead = null; await pause(); }
    else await new Promise(r => { wake = r; if (ahead) setTimeout(r, 200); });
    continue;
  }
  if (want.jump !== jump) { jump = want.jump; sent = 0; }
  const begun = performance.now(), from = demo.aim(k); let slice = performance.now(), ms = 0, dropped = false;
  while (demo.k < k) {
    const t = performance.now(); demo.step(demo.k + 1 >= from); ms = performance.now() - t;
    if (performance.now() - slice > 12) { await pause(); slice = performance.now(); if (want.jump !== jump) { dropped = true; break; } }
  }
  if (dropped) continue;
  cost += (Math.min(100, performance.now() - begun) - cost) / 8; sent = k;
  const S = demo.surface, out = new Uint32Array(S.length); for (let i = 0; i < S.length; i++) { const v = S[i]; out[i] = 0xff000000 | (v & 255) << 16 | v & 0xff00 | v >>> 16 & 255; }   // to R, G, B, A bytes
  postMessage({ k, jump, ms, pixels: out.buffer }, [out.buffer]);
  await pause();
}
