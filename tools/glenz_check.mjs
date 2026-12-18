// tools/glenz_check.mjs [FIRST LAST] : unit checks of the slot 3 pieces (web/js/scenes/glenz.js) against the recompile oracle.
// The oracle can only be read between frames, so each per-layer step is checked on the state the last layer (7) leaves:
//   vertex lengths (record +0x40 of mesh 0x782ad8, at the start snapshot), the breathing of layer 7 (positions of mesh 0x782adc).
import fs from 'fs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { load3ds } from '../web/js/three/load3ds.js';
import { bakeMesh } from '../web/js/three/mesh.js';
import * as X53 from '../web/js/fpu53.js';
import { vertexLengths, localTime, layerScale, breathe } from '../web/js/scenes/glenz.js';
const FIRST = +(process.argv[2] || 1291), LAST = +(process.argv[3] || 1585);
const mesh = load3ds(fs.readFileSync(new URL('../re/assets/OBJEKKT.3DS', import.meta.url))).meshes[0];
const baked = bakeMesh(X53, mesh), n = baked.positions.length / 3;
const o = createOracle(), f32eq = (a, b) => Object.is(Math.fround(a), Math.fround(b));
const recs = m => { const va = o.rdu32(o.rdu32(m) + 0x14); return Array.from({ length: n }, (_, i) => o.rdu32(va + 4 * i)); };
const L = vertexLengths(baked.positions);
let lbad = 0; recs(0x782ad8).forEach((v, i) => { if (!f32eq(o.rdf32(v + 0x40), L[i])) lbad++; });
console.log(`vertex lengths (+0x40): ${lbad}/${n} differing`);
o.goto(FIRST - 1); const out = new Float32Array(3 * n); let ok = 0, bad = 0;
for (let k = FIRST; k <= LAST; k++) {
  o.step(); const { self, t } = o.lastRender;
  const tl = localTime(t, o.rdf64(self + 4), 2), s = layerScale(tl, 7, 2);
  breathe(baked.positions, L, s, 2, out);
  let nd = 0; recs(0x782adc).forEach((v, i) => { for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 4 * c), out[3 * i + c])) nd++; });
  if (nd) { if (bad++ < 4) console.log(k, 'layer 7 positions differing', nd, 's', s); } else ok++;
}
console.log(`breathing, layer 7 (mesh 0x782adc positions) frames ${FIRST}-${LAST}: exact ${ok}, differing ${bad}`);
