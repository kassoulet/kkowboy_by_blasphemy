// tools/warp_check.mjs [FIRST LAST] : unit checks of slot 2 (web/js/scenes/warp.js) against the recompile oracle's memory: the cell weight table (0x10630c) and the
// vertices of the warp grid (0x742260/0x742b24). The pictures are compared by port_par.mjs.
import './recorded.mjs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { cellWeights, gridVertices } from '../web/js/scenes/warp.js';
const FIRST = +(process.argv[2] || 1051), LAST = +(process.argv[3] || 1290), o = createOracle(), wt = cellWeights(), gx = new Int32Array(17 * 33), gy = new Int32Array(17 * 33); let gridBad = 0;
o.goto(FIRST - 1);
for (let k = FIRST; k <= LAST; k++) {
  o.step(); gridVertices(o.rdf64(0x745968 + 0x4c), gx, gy);
  let nd = 0; for (let i = 0; i < 17 * 33; i++) { const a = (i / 33 | 0) * 0x84 + 4 * (i % 33); if (o.rd32(0x742260 + a) !== gx[i] || o.rd32(0x742b24 + a) !== gy[i]) nd++; }
  if (nd) { gridBad++; if (gridBad < 4) console.log(k, 'grid vertices differing', nd); }
}
const m = o.bytes(0x10630c, 256), tableDiff = wt.reduce((n, v, i) => n + (v !== m[i]), 0);
console.log(`frames ${FIRST}-${LAST}: grid vertices differing in ${gridBad} frames; cell weight table: ${tableDiff}/256 bytes differing`);
process.exit(gridBad || tableDiff ? 1 : 0);
