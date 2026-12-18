// tools/amokk_order_check.mjs [FIRST LAST]: slot 4's depth-sorted draw list (web/js/scenes/amokk.js AmokkGeometry.drawList) against
// the face drawers the oracle calls (hook on its indirect calls to 0x466f0 / 0x45500 / 0x483e0): same number of draws, same box,
// same polygon (screen coordinates of every point, clipped polygons included), in the same order. The part state is read from the
// oracle's part object each frame (its replay is checked by amokk_check.mjs).
import fs from 'fs';
import { createOracle } from '../re/oracle/oracle.mjs';
import * as GEN from '../re/rc/js/kk.gen.mjs';
import { readDat } from '../web/js/dat.js';
import * as A from '../web/js/scenes/amokk.js';
const FIRST = +(process.argv[2] || 1586), LAST = +(process.argv[3] || 1930);
const geo = new A.AmokkGeometry(readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url))).get('amokk2.3ds'));
const o = createOracle(), ind = o.R.H.ind; let orig = [];
o.R.H.ind = a => { if (A.DRAWERS.includes(a)) { const f = GEN.getRegs().eax >>> 0, n = o.rdu32(f + 8), vl = o.rdu32(f + 0xc), pts = [];
  for (let j = 0; j < n; j++) { const v = o.rdu32(vl + 4 * j); pts.push(o.rdf32(v + 0x18), o.rdf32(v + 0x1c)); } orig.push({ box: A.DRAWERS.indexOf(a), pts }); } ind(a); };
let ok = 0, bad = 0, draws = 0;
o.goto(FIRST - 1);
for (let k = FIRST; k <= LAST; k++) {
  orig = []; o.step(); const { self, t } = o.lastRender, st = new A.AmokkState();
  st.setup(o.rdf64(self + 4)); Object.assign(st, { flashTime: o.rdf64(self + 0x14), flashAmp: o.rdf64(self + 0x1c), flashRate: o.rdf64(self + 0x24), height: o.rdf32(0x77691c) });
  const tl = A.localTime(t, st.t0), mine = geo.drawList(A.camera(tl, st.height), A.boxScales(tl, st.flash(t)));
  let d = 0; for (let i = 0; i < Math.max(orig.length, mine.length); i++) { const x = orig[i], y = mine[i];
    if (!(x && y && x.box === y.box && x.pts.length === y.sp.length && x.pts.every((v, j) => Object.is(Math.fround(v), Math.fround(y.sp[j]))))) d++; }
  draws += orig.length; if (d) { if (bad++ < 5) console.log(k, 'draws', orig.length, mine.length, 'differing', d); } else ok++;
}
console.log(`slot 4 frames ${FIRST}-${LAST}: draw lists (${(draws / (LAST - FIRST + 1)).toFixed(0)} draws per frame) exact ${ok}, differing ${bad}`);
