// tools/amokk_check.mjs [FIRST LAST]: slot 4 pieces (web/js/scenes/amokk.js) against the oracle's state at the end of each frame:
// the part's flash fields and camera height replayed from the cues found in the part object, the three boxes' breathed positions
// (mesh objects 0x7768dc/e4/ec, vertex +0..+8: each box has its own object, so all three are observable) and the view matrix
// (scene 0x7768d4 +0x40).
import fs from 'fs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { readDat } from '../web/js/dat.js';
import { load3ds } from '../web/js/three/load3ds.js';
import { bakeMesh, weld, normals } from '../web/js/three/mesh.js';
import { localMatrix } from '../web/js/three/keyframer.js';
import { multiply, normaliseColumns, rotationPart, transform } from '../web/js/three/matrix64.js';
import * as X53 from '../web/js/fpu53.js';
import { vertexLengths, breathe, projection, cameraSpace, project, outcode } from '../web/js/scenes/glenz.js';
import { AmokkState, localTime, boxScales, camera, envCoords } from '../web/js/scenes/amokk.js';
const FIRST = +(process.argv[2] || 1586), LAST = +(process.argv[3] || 1930);
const s3 = load3ds(readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url))).get('amokk2.3ds'));
const boxes = s3.meshes.map(m => { const node = s3.nodes.find(n => n.name === m.name), p = bakeMesh(X53, m, node.pivot).positions;
  return { p, L: vertexLengths(p), local: localMatrix(node), vn: normals(p, m.faces, weld(X53, p), 3).vertexNormals }; });
const o = createOracle(), f32eq = (a, b) => Object.is(Math.fround(a), Math.fround(b)), st = new AmokkState();
const VARIANT = +(process.env.VARIANT || 0); let eok = 0, ebad = 0;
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
  let ed = 0; const q = [0, 0, 0];
  for (const b of [0, 2]) { const m = o.rdu32([0x7768dc, 0x7768e4, 0x7768ec][b]), va = o.rdu32(m + 0x14), W = multiply(boxes[b].local, C, 0);
    let dw = 0; for (let i = 0; i < 16; i++) if (!f32eq(o.rdf32(m + 0xf8 + 4 * i), W[i])) dw++;
    const uv = envCoords(W, boxes[b].vn, new Float32Array(2 * boxes[b].p.length / 3));
    const R = VARIANT === 1 ? normaliseColumns(rotationPart(W), 0) : rotationPart(normaliseColumns(W, 0));
    for (let i = 0; i < boxes[b].p.length / 3; i++) { const v = o.rdu32(va + 4 * i), n = boxes[b].vn.subarray(3 * i, 3 * i + 3);
      for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 0x20 + 4 * c), n[c])) ed++;
      transform(R, n[0], n[1], n[2], 0, q); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 0x2c + 4 * c), q[c])) ed++;
      for (let c = 0; c < 2; c++) if (!f32eq(o.rdf32(v + 0x38 + 4 * c), uv[2 * i + c])) ed++; }
    if (dw) ed += 1000000; }
  // camera space (+0xc) and screen coordinates (+0x18) of the vertices inside the frustum (the others are not projected)
  for (let b = 0; b < 3; b++) { const m = o.rdu32([0x7768dc, 0x7768e4, 0x7768ec][b]), va = o.rdu32(m + 0x14), sc4 = o.rdu32(0x7768d4);
    breathe(boxes[b].p, boxes[b].L, sc[b], 2, out, 40);
    const W = multiply(boxes[b].local, projection(C, o.rdf32(sc4 + 0xc), o.rdf32(sc4 + 0x10)), 0), cs = cameraSpace(W, out, new Float32Array(out.length)), sp = project(cs, new Float32Array(2 * out.length / 3), 256, 192, 255.5, 191.5);   // slot 4 draws on the whole 512x384 surface
    const ed0 = ed; for (let i = 0; i < out.length / 3; i++) { const v = o.rdu32(va + 4 * i); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 0xc + 4 * c), cs[3 * i + c])) ed++;
      if (!outcode(cs[3 * i], cs[3 * i + 1], cs[3 * i + 2])) for (let c = 0; c < 2; c++) if (!f32eq(o.rdf32(v + 0x18 + 4 * c), sp[2 * i + c])) ed++; }
    if (ed > ed0 && process.env.DBG) console.log("box", b, ed - ed0, o.rdf32(o.rdu32(va) + 0x18), sp[0], o.rdf32(o.rdu32(va) + 0x1c), sp[1], o.rdf32(0x17e3cac), o.rdf32(0x17e3cb0), o.rdf32(0x17e3cb4), o.rdf32(0x17e3cb8)); }
  if (ed) { if (ebad++ < 4) console.log(k, 'env mapping floats differing', ed); } else eok++;
}
console.log(`slot 4 frames ${FIRST}-${LAST}: ${cues} cues seen (${drops} lowering the camera); part state (flash amp/rate, camera height) differing on ${sbad} frames; box positions (3 x 705 vertices, ` +
  `0x2c6e0 with the box scales) exact ${pok}, differing ${pbad}; view (scene +0x40) exact ${vok}, differing ${vbad}; Box01/Box03 env mapping (mesh +0xf8, load-time vertex normals +0x20, turned normals +0x2c, 0x3b5c0 coordinates +0x38/+0x3c) and all boxes' camera space +0xc / screen +0x18 exact ${eok}, differing ${ebad}`);
