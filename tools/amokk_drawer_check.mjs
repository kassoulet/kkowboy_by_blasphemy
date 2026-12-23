// tools/amokk_drawer_check.mjs FRAME [DRAWER]: slot 4's face drawers one draw at a time. A hook on the oracle's indirect calls takes,
// at every drawer call of the frame, the 512x384 back buffer and the face (points +0x18/+0x1c, texture coordinates +0x38/+0x3c,
// colour +0x50, texture face+0x30 -> +0x10); the port's drawer is applied to the buffer as it was before draw i and compared with the
// buffer before draw i+1 (inputs read from the oracle: this checks the drawers alone).
import { createOracle } from '../re/oracle/oracle.mjs';
import * as GEN from '../re/rc/js/kk.gen.mjs';
import { drawTextured, DRAWERS } from '../web/js/scenes/amokk.js';
import { drawFlat } from '../web/js/scenes/glenz.js';
const K = +(process.argv[2] || 1600), ONLY = process.argv[3] ? parseInt(process.argv[3], 16) : 0;
// Each draw is checked as soon as the next one starts, so only one buffer is kept (a frame has thousands of draws of 786 KB each).
const o = createOracle(), ind = o.R.H.ind, SIZE = 512 * 384, port = new Uint32Array(SIZE), stat = new Map();
const texCache = new Map(), texOf = a => { if (!texCache.has(a)) texCache.set(a, new Uint32Array(o.bytes(a, 65536 * 4).buffer)); return texCache.get(a); };
let draws = 0, pending = null, shown = 0;
const backBuffer = () => { const base = o.rdu32(o.rdu32(0x10bc78) + 0x10), m = o.R.m8; return new Uint32Array(m.buffer, m.byteOffset + base, SIZE); };   // view, no copy
function check(after) {   // port[] = the buffer after the port's version of the pending draw
  const d = pending; pending = null; if (!d) return;
  let px = 0; for (let p = 0; p < SIZE; p++) if (port[p] !== after[p]) px++;
  const e = stat.get(d.k) || [0, 0]; e[px ? 1 : 0]++; stat.set(d.k, e);
  if (px && shown++ < 5) console.log('draw', d.i, d.k, 'pixels differing', px, 'pts', d.pts.map(v => v.toFixed(2)).join(' '));
}
function onDraw(a) {
  const now = backBuffer(); check(now);
  const i = draws++; if (ONLY && a !== ONLY) return;
  const f = GEN.getRegs().eax >>> 0, n = o.rdu32(f + 8), vl = o.rdu32(f + 0xc), pts = [], uv = [];
  for (let j = 0; j < n; j++) { const v = o.rdu32(vl + 4 * j); pts.push(o.rdf32(v + 0x18), o.rdf32(v + 0x1c)); uv.push(o.rdf32(v + 0x38), o.rdf32(v + 0x3c)); }
  port.set(now);
  if (a === 0x45500) drawFlat(port, 512, pts, o.rdu32(f + 0x50));
  else drawTextured(port, 512, pts, uv, texOf(o.rdu32(o.rdu32(f + 0x30) + 0x10)), a === 0x466f0 ? 'copy' : 'add', i === 0 ? 0 : 2);
  pending = { i, k: a.toString(16), pts };
}
o.goto(K - 1);
o.R.H.ind = a => { if (DRAWERS.includes(a)) onDraw(a); ind(a); };
o.step();   // the last draw of the frame has no "next buffer": not checked
console.log(`frame ${K}: ${draws} draws; per drawer exact/differing:`, [...stat].map(([k, [a, b]]) => `${k} ${a}/${b}`).join(', '), `; peak RSS ${(process.resourceUsage().maxRSS / 1024).toFixed(0)} MB`);
