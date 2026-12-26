// tools/rings_draw_check.mjs [LAST [FROM]]: slot 9's rings as drawn (web/js/scenes/rings.js) against the oracle: the view matrix, both palettes, the
// polygons given to the Gouraud drawer 0x45900 (order, screen points, shades), and the pixels each of these draws writes (the port's drawer runs
// on a copy of the surface around the polygon taken just before the original's). Frames before FROM only advance the state.
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import * as GEN from '../re/rc/js/kk.gen.mjs';
import * as R from '../web/js/scenes/rings.js';
import * as E from '../web/js/fpu64.js';
import { SCRIPT, startCounts, clock64, frameCount } from '../web/js/timeline.js';
const LAST = +(process.argv[2] || 4146), FROM = +(process.argv[3] || 3796), S = SCRIPT[9], st = new R.RingsState(), o = createOracle(), ind = o.R.H.ind, done = new Set(), bad = {}, pal = R.ringPalettes();
let draws = 0, pixels = 0, orig = [], active = false, first = true, frame = 0;
const no = (what, ...info) => { bad[what] = (bad[what] || 0) + 1; if (bad[what] <= 4) console.log(frame, what, ...info); };
o.R.H.ind = a => {
  if (a !== 0x45900 || !active) { if (active && (a === 0x45030)) first = false; return ind(a); }
  const f = GEN.getRegs().eax >>> 0, n = o.rdu32(f + 8), l = o.rdu32(f + 0xc), sp = [], shade = [];
  for (let j = 0; j < n; j++) { const v = o.rdu32(l + 4 * j); sp.push(o.rdf32(v + 0x18), o.rdf32(v + 0x1c)); shade.push(o.rdf32(v + 0x48)); }
  const tex = o.rdu32(f + 0x30), odd = tex === o.rdu32(0x741a40) ? 1 : 0, surf = o.rdu32(0x17e7da0), px = o.rdu32(surf + 0x10), xs = sp.filter((_, i) => !(i & 1)), ys = sp.filter((_, i) => i & 1);
  const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), x1 = Math.min(511, Math.ceil(Math.max(...xs)) + 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2), y1 = Math.min(255, Math.ceil(Math.max(...ys)) + 2);
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) copy[y * 512 + x] = o.rdu32(px + 4 * (y * 512 + x));
  R.drawShaded(copy, 512, sp, shade, pal[odd], frame === 3796 && first ? 0 : 2); first = false; ind(a); let d = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++, pixels++) if ((copy[y * 512 + x] ^ o.rdu32(px + 4 * (y * 512 + x))) & 0xffffff) d++;
  if (d) no('drawer pixels', d, JSON.stringify(sp), JSON.stringify(shade));
  orig.push({ sp, shade, odd });
};
const copy = new Uint32Array(512 * 256), same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
st.setup(clock64(startCounts[S.slot])); o.goto(3795); let n = 0;
for (let k = 3796; k <= LAST; k++) {
  frame = k; const c = frameCount(k), t = k === 3796 ? c * 100 / 70 : clock64(c), mode = k === 3796 ? 0 : 2;
  for (const pos of Object.keys(S.events).map(Number)) if (S.events[pos] < c && !done.has(pos)) { done.add(pos); st.event(pos, clock64(S.events[pos])); }
  st.advance(t); active = k >= FROM; orig = []; first = true; o.step(); if (!active) continue; n++;
  const view = R.ringsView(E.toF64(E.sub(E.ext(t), E.ext(st.t0), mode), mode), mode), sc = o.rdu32(0x7421cc);
  if (!same([...view], Array.from({ length: 16 }, (_, i) => o.rdf32(sc + 0x40 + 4 * i)))) no('view', [...view].join(' '), Array.from({ length: 16 }, (_, i) => o.rdf32(sc + 0x40 + 4 * i)).join(' '));
  if (n === 1) [0x741a44, 0x741a40].forEach((a, i) => { const p = o.rdu32(o.rdu32(a) + 0x10); for (let j = 0; j < 256; j++) if (pal[i][j] !== (o.rdu32(p + 4 * j) & 0xffffff)) no('palette', i, j, pal[i][j].toString(16), o.rdu32(p + 4 * j).toString(16)); });
  const mine = R.ringDrawList(st, view, mode); draws += orig.length;
  if (mine.length !== orig.length) no('number of draws', mine.length, orig.length);
  else mine.forEach((d, i) => { const q = orig[i]; if ((d.ring & 1) !== q.odd || !same(d.sp, q.sp)) no('order or points', i, JSON.stringify(d), JSON.stringify(q)); else if (!same(d.shade, q.shade)) no('shade', i, d.shade.join(), q.shade.join()); });
}
console.log(`slot 9 rings drawn, frames ${FROM}-${LAST}: ${n} compared, ${draws} draws, ${pixels} pixels looked at; differing: ${JSON.stringify(bad)}`);
