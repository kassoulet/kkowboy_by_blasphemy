// tools/tracks_check.mjs FIRST LAST: slot 8's animation (web/js/three/tracks.js) against the oracle after each frame: camera position,
// target, roll and view matrix (scene +0x34, +0x40), and every object's local matrix (+0xb8).
import { createOracle } from '../re/oracle/oracle.mjs';
import { loadAssets } from './assets.mjs';
import { load3ds } from '../web/js/three/load3ds.js';
import { AnimatedCamera, AnimatedNode } from '../web/js/three/tracks.js';
import * as E from '../web/js/fpu64.js';
const FIRST = +(process.argv[2] || 3338), LAST = +(process.argv[3] || 3795), s3 = load3ds((await loadAssets()).files.get('soejler.3ds'));
const cam = new AnimatedCamera(s3.camera), nodes = s3.nodes.map(n => new AnimatedNode(n)), o = createOracle(), bad = {}; let n = 0, worst = 0;
const f32s = (a, k) => Array.from({ length: k }, (_, i) => o.rdf32(a + 4 * i)), cmp = (name, a, b, k) => { let d = 0; a.forEach((v, i) => { if (v !== b[i]) { d++; worst = Math.max(worst, Math.abs(v - b[i])); } }); if (d) { bad[name] = (bad[name] || 0) + 1; if (Object.keys(bad).length < 9 && bad[name] === 1) console.log(k, name, d, 'port', [...a].slice(0, 4).join(' '), 'oracle', b.slice(0, 4).join(' ')); } };
o.goto(FIRST - 1);
for (let k = FIRST; k <= LAST; k++, n++) {
  o.step(); const { self, t } = o.lastRender, tl = E.sub(E.ext(t), E.ext(o.rdf64(self + 4)), 2), frame = E.toF32(E.mul(E.add(tl, E.ext(1500), 2), E.ext(0.075), 2), 2);
  const sc = o.rdu32(0x10ca44), C = o.rdu32(sc + 0x34);
  cmp('camera position', cam.position.at(frame, 2), f32s(C + 0x14, 3), k); cmp('camera target', cam.target.at(frame, 2), f32s(C + 0x20, 3), k); cmp('camera roll', cam.roll.at(frame, 2), f32s(C + 0x2c, 1), k);
  cmp('view', cam.matrix(frame, 2), f32s(sc + 0x40, 16), k);
  for (let l = o.rdu32(o.rdu32(sc + 0x28) + 4), i = 0; o.rdu32(l); l = o.rdu32(l + 4), i++) {
    const m = o.rdu32(l); let name = ''; for (let c, a = o.rdu32(m); (c = o.rd8(a++)) && name.length < 20;) name += String.fromCharCode(c);
    const j = s3.nodes.findIndex(x => x.name.toLowerCase() === name.toLowerCase()); if (j < 0 || !o.rd8(m + 8)) continue;
    cmp(name, nodes[j].matrix(frame, 2), f32s(m + 0xb8, 16), k);
  }

}
console.log(`frames ${FIRST}-${LAST}: ${n} compared; frames differing: ${JSON.stringify(bad)}; largest difference ${worst}`);
