// tools/load3ds_check.mjs : web/js/three/load3ds.js on objekkt.3ds against the oracle's loaded scene (pointer 0x782ad8 = the
// "Hedra01" mesh object the slot 3 loader 0x2f390 stores, read at the oracle's start snapshot, after all loads).
// Compares: vertex count (+0x10), face count (+0x20), and for every face record (pointer array +0x24) its vertex count (+8) and
// the three vertex indices (list +0xc of pointers into the vertex-record array +0x14); the axes matrix (+0x38), the bake matrix
// (+0x78) and the baked vertex positions (record +0..+8) of web/js/three/mesh.js (bake 0x3dcb0). Argument: the mesh pointer's
// address (default 0x782ad8; slot 3 loads objekkt.3ds twice, the second copy's mesh is at 0x782adc), then optionally a 3DS file of
// KKOWBOY.DAT and a mesh number in it (slot 4: `0x7768d8 amokk2.3ds 0`, ...).
import fs from 'fs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { load3ds } from '../web/js/three/load3ds.js';
import { bakeMesh, facePlane, weld, adjacency, normals } from '../web/js/three/mesh.js';
import * as X53 from '../web/js/fpu53.js';
const { readDat } = await import('../web/js/dat.js');
const FILE = process.argv[3], MI = +(process.argv[4] || 0);
const scene = load3ds(FILE ? readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url))).get(FILE) : fs.readFileSync(new URL('../re/assets/OBJEKKT.3DS', import.meta.url)));
const mesh = scene.meshes[MI], o = createOracle(), m = o.rdu32(parseInt(process.argv[2] || '782ad8', 16));
const nv = o.rdu32(m + 0x10), nf = o.rdu32(m + 0x20), va = o.rdu32(m + 0x14), fa = o.rdu32(m + 0x24);
const index = new Map(); for (let i = 0; i < nv; i++) index.set(o.rdu32(va + 4 * i), i);
let bad = 0;
if (nv !== mesh.vertices.length / 3) { bad++; console.log('vertex count', nv, mesh.vertices.length / 3); }
if (nf !== mesh.faces.length / 4) { bad++; console.log('face count', nf, mesh.faces.length / 4); }
for (let k = 0; k < nf; k++) {
  const f = o.rdu32(fa + 4 * k), list = o.rdu32(f + 12), n = o.rdu32(f + 8);
  const got = [0, 1, 2].map(i => index.get(o.rdu32(list + 4 * i))), want = [...mesh.faces.subarray(4 * k, 4 * k + 3)];
  if (n !== 3 || got.join() !== want.join()) { if (bad++ < 5) console.log('face', k, n, got, want); }
}
const baked = bakeMesh(X53, mesh, scene.nodes.find(n => n.name === mesh.name).pivot);
const f32eq = (a, b) => Object.is(Math.fround(a), Math.fround(b));
let mbad = 0; for (let i = 0; i < 16; i++) { if (!f32eq(o.rdf32(m + 0x38 + 4 * i), baked.axes[i])) mbad++; if (!f32eq(o.rdf32(m + 0x78 + 4 * i), baked.bake[i])) mbad++; }
let vbad = 0; for (let i = 0; i < nv; i++) { const v = o.rdu32(va + 4 * i); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 4 * c), baked.positions[3 * i + c])) { if (vbad++ < 5) console.log('vertex', i, c, o.rdf32(v + 4 * c), baked.positions[3 * i + c]); } }
console.log(`${FILE || 'objekkt.3ds'} ${mesh.name}: ${nv} vertices, ${nf} faces; counts + face vertex indices differing: ${bad}`);
let pbad = 0; const pl = [0, 0, 0, 0];
for (let k = 0; k < nf; k++) { const f = o.rdu32(fa + 4 * k); facePlane(X53, baked.positions, mesh.faces, k, pl); for (let c = 0; c < 4; c++) if (!f32eq(o.rdf32(f + 0x40 + 4 * c), pl[c])) { if (pbad++ < 5) console.log('plane', k, c, o.rdf32(f + 0x40 + 4 * c), pl[c]); } }
console.log(`face planes (record +0x40, 0x3af80): ${pbad}/${4 * nf} floats differing`);
const ring = weld(X53, baked.positions), adj = adjacency(mesh.faces, ring); const findex = new Map(); for (let k = 0; k < nf; k++) findex.set(o.rdu32(fa + 4 * k), k);
let tbad = 0, tn = 0; const tb = (what, a, b) => { tn++; if (a !== b) { if (tbad++ < 5) console.log(what, a, b); } };
for (let i = 0; i < nv; i++) { const v = o.rdu32(va + 4 * i); tb('ring ' + i, index.get(o.rdu32(v + 0x64)), ring[i]); tb('nfaces ' + i, o.rdu32(v + 0x5c), adj.vertexFaces[i].length);
  const l = o.rdu32(v + 0x60); adj.vertexFaces[i].forEach((f, q) => tb(`vface ${i}.${q}`, findex.get(o.rdu32(l + 4 * q)), f)); }
for (let k = 0; k < nf; k++) { const l = o.rdu32(o.rdu32(fa + 4 * k) + 0x58); for (let c = 0; c < 3; c++) { const p = o.rdu32(l + 4 * c); tb(`nb ${k}.${c}`, p ? findex.get(p) : -1, adj.neighbours[3 * k + c]); } }
console.log(`weld 0x3dbd0 + adjacency 0x3d8d0 (rings, vertex face lists, edge neighbours): ${tbad}/${tn} differing`);
const nm = normals(baked.positions, mesh.faces, ring, 3); let nbad = 0;
for (let k = 0; k < nf; k++) { const f = o.rdu32(fa + 4 * k); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(f + 0x10 + 4 * c), nm.faceNormals[3 * k + c])) { if (nbad++ < 5) console.log('fn', k, c, o.rdf32(f + 0x10 + 4 * c), nm.faceNormals[3 * k + c]); } }
for (let i = 0; i < nv; i++) { const v = o.rdu32(va + 4 * i); for (let c = 0; c < 3; c++) if (!f32eq(o.rdf32(v + 0x20 + 4 * c), nm.vertexNormals[3 * i + c])) { if (nbad++ < 5) console.log('vn', i, c, o.rdf32(v + 0x20 + 4 * c), nm.vertexNormals[3 * i + c]); } }
console.log(`normals 0x3d000 (face +0x10, vertex +0x20): ${nbad}/${3 * (nf + nv)} floats differing`);
console.log(`axes matrix (+0x38) and bake matrix (+0x78): ${mbad}/32 floats differing; baked positions: ${vbad}/${3 * nv} floats differing`);
console.log('keyframer:', scene.frames, scene.nodes.map(n => `${n.name} pos ${n.position.keys.length} rot ${n.rotation.keys.length} scale ${n.scale.keys.length} keys`).join('; '));
