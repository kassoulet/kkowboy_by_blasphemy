// tools/tunnel_check.mjs [LAST]: slot 11 against the oracle's memory, frames 4840-LAST (default 5148): the tube's tables once, then per frame the
// position on the path, the sort arrays, every field of the 4400 point records, and the surface.
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { loadAssets } from './assets.mjs';
import { TunnelScene } from '../web/js/scenes/tunnel.js';
import { clearBorder } from '../web/js/surface.js';
import { SCRIPT, startCounts, clock64, frameCount } from '../web/js/timeline.js';
const LAST = +(process.argv[2] || 5148), a = await loadAssets(), p = new TunnelScene(a.indi, a.credits), o = createOracle(); p.setup(clock64(startCounts[11])); o.goto(4839);
const screen = (at = 0x1718ec0) => new Uint32Array(o.R.m8.buffer, o.R.m8.byteOffset + at, 512 * 256), surface = Uint32Array.from(screen(0x173b6c0)),   // = slot 10's
  bad = { mesh: 0, path: 0, sort: 0, points: 0, surface: 0 };
p.mesh.points.forEach((v, i) => { if (v !== o.rdf32(0x5f17e8 + 4 * i)) bad.mesh++; });
p.mesh.corners.forEach((c, f) => { c.forEach((v, i) => { if (v !== o.rd32(0x60eca8 + 12 * f + 4 * i)) bad.mesh++; }); p.mesh.texels[f].forEach((v, i) => { if (v !== o.rd32(0x5a35a8 + 24 * f + 4 * i)) bad.mesh++; }); });
const FIELDS = ['x', 'y', 'z', 'sx', 'sy', 'flags', 'u', 'v'], sent = new Set(); let frames = 0;
for (let k = 4840; k <= LAST; k++, frames++) {
  o.step(); const c = frameCount(k); for (const [pos, at] of Object.entries(SCRIPT[11].events)) if (at < c && !sent.has(pos)) { sent.add(pos); p.event(+pos); }
  p.render(clock64(c), surface); clearBorder(surface);
  if ([[p.ring, 0x666b04], [p.firstPoint, 0x666b20], [p.firstFace, 0x666b0c], [p.offset, 0x666b10], [p.travelled, 0x666b1c], [p.extra, 0x666b08]].some(([v, at]) => v !== o.rd32(at))) bad.path++;
  let d = 0; for (let i = 0; i < 9000; i++) if (p.keys[i] !== o.rd32(0x65cea8 + 4 * i) || p.order[i] !== o.rd32(0x649628 + 4 * i)) d++; if (d) bad.sort++;
  d = 0; p.points.forEach((q, i) => FIELDS.forEach((n, j) => { const at = 0x666b28 + 0x2c * i + 4 * j; if (q[n] !== (n === 'flags' ? o.rd32(at) : o.rdf32(at))) d++; })); if (d) bad.points++;
  const s = screen(); if (surface.some((v, i) => (v ^ s[i]) & 0xffffff)) bad.surface++;
}
console.log(frames, 'frames; differing: table entries', bad.mesh, '; frames with a different path position', bad.path, ', sort arrays', bad.sort, ', point records', bad.points, ', surface', bad.surface);
process.exit(Object.values(bad).some(Boolean) ? 1 : 0);
