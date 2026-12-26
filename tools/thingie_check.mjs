// tools/thingie_check.mjs [FIRST LAST STEP]: slot 5 (web/js/scenes/thingie.js) stage by stage against the oracle: line table, crease
// masks, view matrix, breathed positions, picture after the text columns, draw list (points and edge masks, in order), then every
// face drawer call alone (the buffer before call i, drawn by the port, against the buffer before call i+1; one buffer kept).
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import * as GEN from '../re/rc/js/kk.gen.mjs';
import { loadAssets } from './assets.mjs';
import { Demo } from '../web/js/demo.js';
import { drawFlat } from '../web/js/scenes/glenz.js';
import { drawLineSubtractive } from '../web/js/line.js';
import { SCRIPT, startCounts, clock64, frameCount } from '../web/js/timeline.js';
const FIRST = +(process.argv[2] || 1931), LAST = +(process.argv[3] || 2153), STEP = +(process.argv[4] || 1), WIRE = 0x45030, FLAT = 0x45500, SIZE = 512 * 256;
const o = createOracle(), ind = o.R.H.ind, part = new Demo(await loadAssets()).parts[5], same = (a, b) => Object.is(Math.fround(a), Math.fround(b));
part.setup(clock64(startCounts[5]));
const bad = {}, note = (k, what, n, extra = '') => { const b = bad[what] ||= { frames: 0, shown: 0 }; if (n) { b.frames++; if (b.shown++ < 3) console.log(k, what, 'differing', n, extra); } };
const buf = () => { const m = o.R.m8; return new Uint32Array(m.buffer, m.byteOffset + o.rdu32(o.rdu32(0x10bc7c) + 0x10), SIZE); };
const port = new Uint32Array(SIZE), scratch = new Uint32Array(SIZE); let list = [], pending = null, on = false, rc = 0, drawn, wrong, firstWrong;
const settle = () => { if (!pending) return; const now = buf(); let d = 0; for (let i = 0; i < SIZE; i++) if (((port[i] ^ now[i]) & 0xffffff) !== 0) d++; drawn++; if (d) { wrong++; firstWrong ||= `${pending} px ${d}`; } pending = null; };
o.R.H.ind = a => {
  if (on && (a === WIRE || a === FLAT)) {
    settle(); const f = GEN.getRegs().eax >>> 0, n = o.rdu32(f + 8), vl = o.rdu32(f + 0xc), p = [];
    for (let i = 0; i < n; i++) { const v = o.rdu32(vl + 4 * i); p.push(o.rdf32(v + 0x18), o.rdf32(v + 0x1c)); }
    const mask = o.rdu32(f + 0x54); list.push({ wire: a === WIRE, p, mask }); port.set(buf());
    if (a === FLAT) { drawFlat(port, 512, p, o.rdu32(f + 0x50)); rc = 2; }
    else for (let i = 0; i < n; i++) if (mask >> i & 1) drawLineSubtractive(port, 512, 256, 512, p[2 * i], p[2 * i + 1], p[(2 * i + 2) % (2 * n)], p[(2 * i + 3) % (2 * n)], part.lineTable, rc);
    pending = `call ${list.length - 1} ${a.toString(16)} rc ${rc} mask ${mask.toString(2)} pts ${p.join(' ')}`;
  }
  ind(a);
};
o.goto(FIRST - 1); let first = true, turned = false;
for (let k = FIRST; k <= LAST; k++) {
  const go = (k - FIRST) % STEP === 0; list = []; pending = null; on = go; rc = 0; drawn = wrong = 0; firstWrong = ''; o.step(); on = false;
  if (!turned && frameCount(k) > 5214) { turned = true; let j = k; while (frameCount(j) > 5214) j--; part.render(clock64(frameCount(j)), scratch); part.event(0xf0a, clock64(5214)); }
  if (!go) continue;
  const self = o.lastRender.self; part.render(clock64(frameCount(k)), scratch);
  if (first) { first = false; const T = o.rdu32(0x17f8b30), m = o.rdu32(0x7829f0), fa = o.rdu32(m + 0x24); let a = 0, b = 0;
    for (let i = 0; i < 256; i++) if (o.rdu32(T + 4 * i) !== part.lineTable[i]) a++; const M = part.meshes[0].masks; for (let i = 0; i < M.length; i++) if (o.rdu32(o.rdu32(fa + 4 * i) + 0x54) !== M[i]) b++; note(k, 'line table', a); note(k, 'crease masks', b, 'of ' + M.length); }
  let d = 0; for (let i = 0; i < 16; i++) if (!same(o.rdf32(self + 0x38 + 4 * i), part.view[i])) d++; note(k, 'view', d);
  [0x7829f0, 0x7829f4].forEach((a, mi) => { const va = o.rdu32(o.rdu32(a) + 0x14), pos = part.meshes[mi].pos; d = 0; for (let i = 0; i < pos.length; i++) if (!same(o.rdf32(o.rdu32(va + 4 * Math.floor(i / 3)) + 4 * (i % 3)), pos[i])) d++; note(k, 'positions ' + mi, d); });
  const pic = o.rdu32(o.rdu32(0x7829f8) + 0x10); d = 0; for (let i = 0; i < SIZE; i++) if (o.rd8(pic + i) !== part.indices[i]) d++; note(k, 'picture', d);
  const mine = part.drawList(part.view); d = Math.abs(mine.length - list.length); let e = 0;
  for (let i = 0; i < Math.min(mine.length, list.length); i++) { const x = list[i], y = mine[i]; if (x.wire !== (y.mesh === 0) || x.p.length !== y.sp.length || !x.p.every((v, j) => same(v, y.sp[j]))) d++; else if (x.wire && x.mask !== y.mask) e++; }
  note(k, 'draw list', d, `(${mine.length} vs ${list.length})`); note(k, 'edge masks', e); note(k, 'drawer calls', wrong, `of ${drawn}; ${firstWrong}`);
}
console.log(`frames ${FIRST}-${LAST} step ${STEP}: frames differing:`, Object.entries(bad).map(([w, b]) => `${w} ${b.frames}`).join(', '));
