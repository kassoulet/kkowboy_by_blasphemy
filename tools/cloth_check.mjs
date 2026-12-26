// tools/cloth_check.mjs FIRST LAST: slot 7's state (web/js/scenes/cloth.js, run from the slot's start) against the oracle's memory after
// each frame: scroll position, push, angle, nearness, grid heights / depths, projected u / v / shade, text texture.
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { loadAssets } from './assets.mjs';
import { ClothScene } from '../web/js/scenes/cloth.js';
import { SCRIPT, startCounts, clock64, frameCount } from '../web/js/timeline.js';
const FIRST = +(process.argv[2] || 2544), LAST = +(process.argv[3] || 3337), S = SCRIPT[7], A = await loadAssets(), done = new Set();
const c = new ClothScene(A.abc, A.font, A.topleft, A.botleft, A.right), o = createOracle(), surface = new Uint32Array(512 * 256), bad = {}; let shown = 0, n = 0;
c.setup(clock64(startCounts[S.slot])); o.goto(FIRST - 1);
for (let k = 2544; k <= LAST; k++) {
  const cnt = frameCount(k);
  for (const pos of Object.keys(S.events)) if (S.events[pos] < cnt && !done.has(pos)) { done.add(pos); c.event(+pos); }
  c.render(clock64(cnt), surface); if (k < FIRST) continue;
  o.step(); n++; const self = o.lastRender.self, tex = o.rdu32(0x2ce264), d = {}, cmp = (name, a, b) => { if (a !== b) (d[name] ||= []).push([a, b]); };
  cmp('extra', c.extra, o.rd32(self + 0x18)); cmp('push', c.push, o.rd32(self + 0x14)); cmp('written', c.written, o.rd32(0x585e8c));
  cmp('angle', c.angle, o.rdf32(0x2ce370)); cmp('near', c.near, o.rd32(0x585e90)); cmp('background', c.background, o.rd32(0x10caf0));
  for (let i = 0; i < 2112; i++) { cmp('y', c.y[i], o.rdf32(0x10ec74 + 12 * i)); cmp('z', c.z[i], o.rdf32(0x10ec78 + 12 * i)); cmp('u', c.u[i], o.rd32(0x3ce374 + 8 * i)); cmp('v', c.v[i], o.rd32(0x3ce378 + 8 * i)); cmp('shade', c.shade[i], o.rd32(0x4f3534 + 4 * i)); }
  for (let i = 0; i < 0x40000; i++) cmp('texture', c.texture[i], o.rd8(tex + i));
  for (const [f, l] of Object.entries(d)) { bad[f] = (bad[f] || 0) + 1; if (shown++ < 12) console.log(k, f, l.length, 'first port/oracle', l[0].join(' / ')); }
}
console.log(n, 'frames; frames differing per field:', JSON.stringify(bad));
