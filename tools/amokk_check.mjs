// tools/amokk_check.mjs [FIRST LAST]: slot 4 pieces (web/js/scenes/amokk.js) against the oracle's state at the end of each frame:
// the part's flash fields and camera height replayed from the cues found in the part object, the three boxes' breathed positions
// (mesh objects 0x7768dc/e4/ec, vertex +0..+8: each box has its own object, so all three are observable) and the view matrix
// (scene 0x7768d4 +0x40).
import fs from 'fs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { readDat } from '../web/js/dat.js';
import { load3ds } from '../web/js/three/load3ds.js';
import { bakeMesh } from '../web/js/three/mesh.js';
import * as X53 from '../web/js/fpu53.js';
import { vertexLengths, breathe } from '../web/js/scenes/glenz.js';
import { AmokkState, localTime, boxScales, camera } from '../web/js/scenes/amokk.js';
const FIRST = +(process.argv[2] || 1586), LAST = +(process.argv[3] || 1930);
const s3 = load3ds(readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url))).get('amokk2.3ds'));
const boxes = s3.meshes.map(m => { const p = bakeMesh(X53, m, s3.nodes.find(n => n.name === m.name).pivot).positions; return { p, L: vertexLengths(p) }; });
const o = createOracle(), f32eq = (a, b) => Object.is(Math.fround(a), Math.fround(b)), st = new AmokkState();
let pok = 0, pbad = 0, vok = 0, vbad = 0, sbad = 0, cues = 0, drops = 0;
o.goto(FIRST - 1);
for (let k = FIRST; k <= LAST; k++) {
  o.step(); const { self, t, fn } = o.lastRender; if (fn !== 0x2cd20) { console.log(k, 'not slot 4'); continue; }
  if (k === FIRST) { st.setup(o.rdf64(self + 4)); st.flashTime = o.rdf64(self + 0x14); st.flashAmp = o.rdf64(self + 0x1c); st.flashRate = o.rdf64(self + 0x24); st.height = o.rdf32(0x77691c); }
  // cue replay: a changed flash time is a cue; it is a "drop" cue when the camera height moved
  if (o.rdf64(self + 0x14) !== st.flashTime) { const h = o.rdf32(0x77691c); cues++; if (h !== st.height) drops++; st.event(h !== st.height ? 0xc14 : 0xc1a, o.rdf64(self + 0x14)); }
  if (st.flashAmp !== o.rdf64(self + 0x1c) || st.flashRate !== o.rdf64(self + 0x24) || st.height !== o.rdf32(0x77691c)) sbad++;
  const tl = localTime(t, st.t0), sc = boxScales(tl, st.flash(t));
  let nd = 0; const out = new Float32Array(boxes[0].p.length);
  [0x7768dc, 0x7768e4, 0x7768ec].forEach((a, b) => { breathe(boxes[b].p, boxes[b].L, sc[b], 2, out, 40); const m = o.rdu32(a), va = o.rdu32(m + 0x14);
    for (let i = 0; i < out.length / 3; i++) { const v = o.rdu32(va + 4 * i); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 4 * c), out[3 * i + c])) nd++; } });
  if (nd) { if (pbad++ < 4) console.log(k, 'box positions differing', nd, 'scales', sc.join(' ')); } else pok++;
  const C = camera(tl, st.height), V = o.rdu32(0x7768d4) + 0x40; let vd = 0; for (let i = 0; i < 16; i++) if (!f32eq(o.rdf32(V + 4 * i), C[i])) vd++;
  if (vd) { if (vbad++ < 4) console.log(k, 'view floats differing', vd); } else vok++;
}
console.log(`slot 4 frames ${FIRST}-${LAST}: ${cues} cues seen (${drops} lowering the camera); part state (flash amp/rate, camera height) differing on ${sbad} frames; box positions (3 x 705 vertices, ` +
  `0x2c6e0 with the box scales) exact ${pok}, differing ${pbad}; view (scene +0x40) exact ${vok}, differing ${vbad}`);
