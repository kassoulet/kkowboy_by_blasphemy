// tools/glenz_check.mjs [FIRST LAST] : unit checks of the slot 3 pieces (web/js/scenes/glenz.js) against the recompile oracle.
// The oracle can only be read between frames, so each per-layer step is checked on the state the last layer (7) leaves:
//   vertex lengths (record +0x40 of mesh 0x782ad8, at the start snapshot), the breathing of layer 7 (positions of mesh 0x782adc),
//   its normalised face normals (0x3d000 with flags 1, face record +0x10).
import fs from 'fs'; let cueN = 0; const RCP = +(process.env.RCP ?? 2);
import { createOracle } from '../re/oracle/oracle.mjs';
import { load3ds } from '../web/js/three/load3ds.js';
import { multiply, normaliseColumns, rotationPart, transform as transform64 } from '../web/js/three/matrix64.js';
import { localMatrix } from '../web/js/three/keyframer.js';
import { bakeMesh, weld, normals } from '../web/js/three/mesh.js';
import * as X53 from '../web/js/fpu53.js';
import { vertexLengths, localTime, layerScale, breathe, camera, layerScales, layerView, localTime24, camera24, projection, screenCentre, cameraSpace, project, faceDepth, frontFaces } from '../web/js/scenes/glenz.js';
const FIRST = +(process.argv[2] || 1291), LAST = +(process.argv[3] || 1585);
const scene3ds = load3ds(fs.readFileSync(new URL('../re/assets/OBJEKKT.3DS', import.meta.url))), local = localMatrix(scene3ds.nodes[0]);
const mesh = load3ds(fs.readFileSync(new URL('../re/assets/OBJEKKT.3DS', import.meta.url))).meshes[0];
const baked = bakeMesh(X53, mesh), n = baked.positions.length / 3;
const o = createOracle(), f32eq = (a, b) => Object.is(Math.fround(a), Math.fround(b));
const recs = m => { const va = o.rdu32(o.rdu32(m) + 0x14); return Array.from({ length: n }, (_, i) => o.rdu32(va + 4 * i)); };
const L = vertexLengths(baked.positions);
let lbad = 0; recs(0x782ad8).forEach((v, i) => { if (!f32eq(o.rdf32(v + 0x40), L[i])) lbad++; });
console.log(`vertex lengths (+0x40): ${lbad}/${n} differing`);
o.goto(FIRST - 1); const out = new Float32Array(3 * n); let ok = 0, bad = 0, nok = 0, nbad = 0, vok = 0, vbad = 0, nd0 = 0, visTotal = 0;
const ring = weld(X53, baked.positions), nf = mesh.faces.length / 4;
for (let k = FIRST; k <= LAST; k++) {
  o.step(); const { self, t } = o.lastRender;
  const tl = localTime(t, o.rdf64(self + 4), 2), s = layerScale(tl, 7, 2);
  breathe(baked.positions, L, s, 2, out);
  let nd = 0; recs(0x782adc).forEach((v, i) => { for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 4 * c), out[3 * i + c])) nd++; });
  if (nd) { if (bad++ < 4) console.log(k, 'layer 7 positions differing', nd, 's', s); } else ok++;
  { const C = k === 1290 ? camera24(localTime24(t, o.rdf64(self + 4))) : camera(tl, 2), V = layerView(C, layerScales(2)[7]), m = o.rdu32(0x782adc);
    const W = multiply(local, V, 0);
    for (let i = 0; i < 16; i++) if (!Object.is(o.rdf32(m + 0xb8 + 4 * i), local[i])) nd0++;
    const sc = o.rdu32(0x782ad4), P = projection(V, o.rdf32(sc + 0xc), o.rdf32(sc + 0x10)), WP = multiply(local, P, 0);
    let nd = nd0; nd0 = 0; for (let i = 0; i < 16; i++) { if (!f32eq(o.rdf32(m + 0xf8 + 4 * i), W[i])) nd++; if (!f32eq(o.rdf32(sc + 0x40 + 4 * i), V[i])) nd++;
      if (!f32eq(o.rdf32(sc + 0x80 + 4 * i), P[i])) nd++; if (!f32eq(o.rdf32(m + 0x138 + 4 * i), WP[i])) nd++; }
    { const va = o.rdu32(m + 0x14), cs = cameraSpace(WP, out, new Float32Array(3 * n)); let vd = 0;
      for (let i = 0; i < n; i++) { const v = o.rdu32(va + 4 * i); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 0xc + 4 * c), cs[3 * i + c])) vd++; }
      if (vd) { nd++; if (vbad < 4) console.log(k, 'camera-space vertices (+0xc) floats differing', vd); }
      const sp = project(cs, new Float32Array(2 * n)); let pd = 0;
      for (let i = 0; i < n; i++) { const v = o.rdu32(va + 4 * i); for (let c = 0; c < 2; c++) if (!f32eq(o.rdf32(v + 0x18 + 4 * c), sp[2 * i + c])) pd++; }
      const fidx = new Map(); { const fa2 = o.rdu32(m + 0x24); for (let f = 0; f < nf; f++) fidx.set(o.rdu32(fa2 + 4 * f), f); }
      const listed = []; for (let fp = o.rdu32(m + 0x2c); fp; fp = o.rdu32(fp + 0x38)) listed.push(fidx.get(fp));
      const mine = frontFaces(cs, mesh.faces), nvis = listed.length, dd = listed.join() === mine.join() ? 0 : 1;
      visTotal += nvis;
      if (pd || dd) { nd++; if (vbad < 4) console.log(k, 'screen coordinates differing / face list differs', pd, dd); } }
    const NR = rotationPart(normaliseColumns(local, 0)); for (let i = 0; i < 16; i++) if (!f32eq(o.rdf32(0x17e3d18 + 4 * i), NR[i])) nd++;
    const [cx, cy] = screenCentre(512, 256); if (o.rdf32(0x17e3cac) !== cx || o.rdf32(0x17e3cb0) !== cy) nd++;
    if (nd) { if (vbad++ < 4) console.log(k, 'mesh +0xf8 floats differing', nd, [...W].join(' ')); } else vok++; }
  const fn = normals(out, mesh.faces, ring, 1).faceNormals, fa = o.rdu32(o.rdu32(0x782adc) + 0x24); nd = 0;
  for (let f = 0; f < nf; f++) { const rec = o.rdu32(fa + 4 * f); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(rec + 0x10 + 4 * c), fn[3 * f + c])) nd++; }
  if (nd) { if (nbad++ < 4) console.log(k, 'layer 7 face normals differing', nd); } else nok++;
}
console.log(`face normals 0x3d000 flags 1 (mesh 0x782adc +0x10), frames ${FIRST}-${LAST}: exact ${nok}, differing ${nbad}`);
console.log(`view (camera * layer-7 scale; scene +0x40), projection (scene +0x80), keyframer local matrix +0xb8 (keyframer.js), mesh +0xf8 / +0x138, camera-space vertices 0x3bc10 (+0xc), screen coordinates 0x3ce50 (+0x18), front faces 0x3c2d9 (the mesh's face list, in order: ${(visTotal / (vok + vbad)).toFixed(1)} faces per frame), centre, shading rotation 0x17e3d18 (0x44180 + 0x43ef0 of +0xb8): exact ${vok}, differing ${vbad}`);
console.log(`breathing, layer 7 (mesh 0x782adc positions) frames ${FIRST}-${LAST}: exact ${ok}, differing ${bad}`);
// flat shading: the layer palette is freed at the end of the frame, so only the index -> colour consistency is checked: faces
// with the same computed index must hold the same colour (face +0x50), and different indices should give different colours
{
  const { lightVector, shadeIndex, camera: cam, localTime: lt } = await import('../web/js/scenes/glenz.js');
  let frames = 0, bad = 0, distinct = 0;
  o.goto(FIRST - 1);
  for (let k = Math.max(FIRST, 1291); k <= LAST; k++) {
    o.step(); const { self, t } = o.lastRender, L = lightVector(cam(lt(t, o.rdf64(self + 4), 2), 2), 2);
    const R = Float32Array.from({ length: 16 }, (_, i) => o.rdf32(0x17e3d18 + 4 * i)), fa = o.rdu32(o.rdu32(0x782adc) + 0x24);
    const byIdx = new Map(), byCol = new Map(); let nd = 0;
    for (let f = 0; f < nf; f++) {
      const rec = o.rdu32(fa + 4 * f), idx = shadeIndex([0, 1, 2].map(c => o.rdf32(rec + 0x10 + 4 * c)), R, L), col = o.rdu32(rec + 0x50);
      if (byIdx.has(idx) && byIdx.get(idx) !== col) nd++; byIdx.set(idx, col);
      byCol.set(col, idx);
    }
    frames++; distinct += byIdx.size; if (nd) { if (bad++ < 4) console.log(k, 'shading inconsistencies', nd); }
  }
  console.log(`flat shading 0x3d620 (index -> colour consistency, face normals and rotation read from memory): ${frames - bad}/${frames} frames consistent, ${(distinct / frames).toFixed(1)} distinct indices per frame`);
}
// exact face colours: part state replayed from the cues (setup at the part start, events at the oracle's cue times read from the
// part object), brightness, layer colours and the layer-7 palette, indexed by shadeIndex
{
  const G = await import('../web/js/scenes/glenz.js');
  const st = new G.GlenzState(); let frames = 0, bad = 0, skipped = 0;
  o.goto(1289);
  for (let k = 1290; k <= LAST; k++) {
    o.step(); const { self, t } = o.lastRender, p = 0x782ae8;
    if (k === 1290) st.setup(o.rdf64(p + 4));
    // cue detection from the part object (the timeline's cue counts are wired later): a changed flash/fade time = an event
    if (o.rdf64(p + 0x14) !== st.flashTime) st.event([0xa18, 0xa1c, 0xa2a, 0xb0a, 0xb18, 0xb1c, 0xb2a][cueN++], o.rdf64(p + 0x14));
    if (o.rdf64(p + 0x34) !== st.fadeTime) st.event(0xb30, o.rdf64(p + 0x34));
    if (k < FIRST || k === 1290) { skipped++; continue; }
    const tl = G.localTime(t, st.t0, 2), L = G.lightVector(G.camera(tl, 2), 2);
    const pal = G.layerPalette(G.layerColours(st.brightness(t, RCP), RCP), 7, RCP);
    const R = Float32Array.from({ length: 16 }, (_, i) => o.rdf32(0x17e3d18 + 4 * i)), fa = o.rdu32(o.rdu32(0x782adc) + 0x24);
    let nd = 0;
    for (let f = 0; f < nf; f++) { const rec = o.rdu32(fa + 4 * f); if (o.rdu32(rec + 0x50) !== pal[G.shadeIndex([0, 1, 2].map(c => o.rdf32(rec + 0x10 + 4 * c)), R, L)]) nd++; }
    frames++; if (nd) { if (bad++ < 4) console.log(k, 'face colours differing', nd); }
  }
  console.log(`face colours (face +0x50 = layer-7 palette[shadeIndex]) frames ${Math.max(FIRST, 1291)}-${LAST}: exact ${frames - bad}, differing ${bad}`);
}
// background: glenzb.png decoded by web/js/png.js vs the oracle's picture object 0x782ae4 (indices +0x10, palette +0x1c), and
// the final frames' pixels that equal the expanded background (the rest are covered by the layers: not a proof, a sanity count)
{
  const zlib = await import('zlib'), { readDat } = await import('../web/js/dat.js'), { decodePng } = await import('../web/js/png.js');
  const { expandBackground } = await import('../web/js/scenes/glenz.js');
  const files = readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url)));
  const png = await decodePng(files.get('glenzb.png'), b => zlib.inflateSync(b));
  o.goto(1290); const bg = o.rdu32(0x782ae4), pix = o.rdu32(bg + 0x10);
  let pd = 0; for (let i = 0; i < 512 * 256; i++) if (o.rd8(pix + i) !== png.pixels[i]) pd++;
  let cd = 0; for (let i = 0; i < 768; i++) if (o.rd8(bg + 0x1c + i) !== png.palette[i]) cd++;
  const surf = expandBackground(png, new Uint32Array(512 * 256)), fr = new Uint8Array(512 * 256 * 3); o.frame(fr);
  let same = 0; for (let i = 0; i < 512 * 256; i++) { const v = surf[i]; if (fr[3 * i + 2] === ((v >> 16) & 255) && fr[3 * i + 1] === ((v >> 8) & 255) && fr[3 * i] === (v & 255)) same++; }
  console.log(`background glenzb.png: index bytes ${pd}/131072 and palette bytes ${cd}/768 differing from the oracle's picture object; frame 1290 pixels equal to the expanded background: ${same}/131072`);
}
