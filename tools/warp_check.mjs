// tools/warp_check.mjs [FIRST LAST] : unit checks of the slot 2 pieces ported so far (web/js/scenes/warp.js) against the recompile
// oracle's memory: the cell weight table (0x10630c) and the 2x upscale of the oracle's own 256x128 buffer (second surface, 0x10bc80)
// vs the oracle's frame (all pixels except the flip border and the 2x2 corner the collapsed curves touch afterwards).
import { createOracle } from '../re/oracle/oracle.mjs';
import { cellWeights, upscale2x, gridVertices, warpCells } from '../web/js/scenes/warp.js';
import { clearBorder, surfaceToBgr } from '../web/js/surface.js';
const FIRST = +(process.argv[2] || 1050), LAST = +(process.argv[3] || 1289);
const o = createOracle(); o.goto(FIRST - 1);
const wt = cellWeights(); let tableDiff = -1, ok = 0, bad = 0, gridBad = 0, warpOk = 0, warpBad = 0;
const gx = new Int32Array(17 * 33), gy = new Int32Array(17 * 33);
const dst = new Uint32Array(512 * 256), fr = new Uint8Array(512 * 256 * 3), ref = new Uint8Array(512 * 256 * 3);
for (let k = FIRST; k <= LAST; k++) {
  o.step();
  if (tableDiff < 0) { const m = o.bytes(0x10630c, 256); tableDiff = 0; for (let i = 0; i < 256; i++) if (m[i] !== wt[i]) tableDiff++; }
  gridVertices(o.rdf64(0x745968 + 0x4c), gx, gy);
  { let nd = 0; for (let i = 0; i < 17 * 33; i++) { const a = (i / 33 | 0) * 0x84 + 4 * (i % 33); if (o.rd32(0x742260 + a) !== gx[i] || o.rd32(0x742b24 + a) !== gy[i]) nd++; } if (nd) { gridBad++; if (gridBad < 4) console.log(k, 'grid vertices differing', nd); } }
  const view = o.rdu32(o.rdu32(0x10bc80) + 0x10), src = new Uint32Array(o.bytes(view, 512 * 128 * 4).buffer);
  { // warp of a (10,20,30) view (the 2x2 corner the collapsed curves touch is taken from the oracle's result... excluded below)
    const img = new Uint32Array(512 * 128 + 1024); img.fill(0x0a141e, 0, 512 * 128);
    for (let y = 0; y < 128; y++) for (let x = 256; x < 512; x++) img[y * 512 + x] = src[y * 512 + x];
    warpCells(img, wt, gx, gy);
    let nd = 0; for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { if (x < 16 && y < 16) continue; if (img[y * 512 + x] !== src[y * 512 + x]) nd++; }
    if (nd) { warpBad++; if (warpBad < 4) console.log(k, 'warp pixels differing (outside the top-left 16x16)', nd); } else warpOk++;
  }
  upscale2x(src, 256, 128, 512, dst, 512); clearBorder(dst); surfaceToBgr(dst, fr); o.frame(ref);
  let nd = 0; for (let y = 0; y < 256; y++) for (let x = 0; x < 512; x++) { if (x < 2 && y < 2) continue; const i = 3 * (y * 512 + x); if (fr[i] !== ref[i] || fr[i + 1] !== ref[i + 1] || fr[i + 2] !== ref[i + 2]) nd++; }
  if (nd) { bad++; if (bad < 4) console.log(k, 'pixels differing', nd); } else ok++;
}
console.log(`warp of a uniform view vs the oracle's view (outside the top-left 16x16): exact ${warpOk}, differing ${warpBad}`);
console.log(`grid vertices (0x742260/0x742b24): frames differing ${gridBad}`);
console.log(`cell weight table bytes differing: ${tableDiff}/256; upscale frames ${FIRST}-${LAST}: exact ${ok}, differing ${bad}`);
