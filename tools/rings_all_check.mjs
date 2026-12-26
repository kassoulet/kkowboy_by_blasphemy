// tools/rings_all_check.mjs [FRAME ...]: slot 9 draw by draw (tube lines 0x26400, cylinder faces 0x45030, ring faces 0x45900): the port draws each item of
// its list on one shared copy of the original's surface, taken just before the original's own draw, and the two surfaces are compared after it.
// The first frame that is given is entered from the start of the slot (state only for the frames before).
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { loadAssets } from './assets.mjs';
import * as R from '../web/js/scenes/rings.js';
import { drawLineAdditive } from '../web/js/line.js';
import { SCRIPT, startCounts, clock64, frameCount } from '../web/js/timeline.js';
const FRAMES = process.argv.slice(2).map(Number); if (!FRAMES.length) FRAMES.push(3796, 3797, 3900, 4100);
const S = SCRIPT[9], scene = new R.RingsScene((await loadAssets()).spirals), o = createOracle(), ind = o.R.H.ind, copy = new Uint32Array(512 * 256), done = new Set(), bad = {};
let list = null, at = 0, mode = 0, draws = 0; const KIND = { 0x26400: 'tube', 0x45030: 'cylinder', 0x45900: 'ring' };
o.R.H.ind = a => {
  const kind = KIND[a]; if (!list || !kind) return ind(a);
  const px = o.rdu32(o.rdu32(0x10bc7c) + 0x10), heap = new Uint32Array(o.R.m8.buffer, o.R.m8.byteOffset + px, 131072), d = list[at++]; draws++; let n = 0;
  const mine = !d ? 'none' : d.p ? 'tube' : d.shade ? 'ring' : 'cylinder'; copy.set(heap);
  if (mine === 'tube') scene.drawTubeLine(copy, d, mode); else if (mine === 'ring') { R.drawShaded(copy, 512, d.sp, d.shade, scene.palettes[d.ring & 1], mode); mode = 2; }
  else if (d) for (let i = 0, k = d.sp.length, m = d.mask; m; i += 2, m >>= 1) if (m & 1) drawLineAdditive(copy, 512, 256, 512, d.sp[i], d.sp[i + 1], d.sp[(i + 2) % k], d.sp[(i + 3) % k], scene.lineTable, mode);
  ind(a); for (let i = 0; i < 131072; i++) if ((copy[i] ^ heap[i]) & 0xffffff) n++;
  if (mine !== kind || n) { const w = mine !== kind ? 'order' : kind; bad[w] = (bad[w] || 0) + 1; if (bad[w] < 4) console.log(o.k + 1, 'draw', at - 1, kind, 'port', mine, n, 'pixels', JSON.stringify(d)); }
};
scene.setup(clock64(startCounts[S.slot])); o.goto(3795);
for (let k = 3796; k <= Math.max(...FRAMES); k++) {
  const c = frameCount(k), t = k === 3796 ? c * 100 / 70 : clock64(c);
  for (const pos of Object.keys(S.events).map(Number)) if (S.events[pos] < c && !done.has(pos)) { done.add(pos); scene.event(pos, clock64(S.events[pos])); }
  mode = scene.mode; scene.state.advance(t); at = 0; list = FRAMES.includes(k) ? scene.drawList(t) : null; o.step();
  if (list && at !== list.length) { bad.count = (bad.count || 0) + 1; console.log(k, 'draws', at, 'port', list.length); }
  scene.mode = 2;
}
console.log(`slot 9, frames ${FRAMES.join(' ')}: ${draws} draws; differing: ${JSON.stringify(bad)}`);
