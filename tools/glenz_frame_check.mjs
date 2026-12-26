// glenz_frame_check.mjs [FIRST LAST]: slot 3 frames drawn by GlenzScene (web/js/scenes/glenz.js) vs the oracle's final frames
// (512x256, the flip's border blanking applied). The scene's flash/fade state is set from the oracle's part object 0x782ae8 each
// frame (so this checks the drawing; the replay of that state from the music cues is checked by glenz_check.mjs and port_test).
import './recorded.mjs';
import fs from 'fs'; import zlib from 'zlib';
import { createOracle } from '../re/oracle/oracle.mjs';
import { readDat } from '../web/js/dat.js';
import { decodePng } from '../web/js/png.js';
import { GlenzScene } from '../web/js/scenes/glenz.js';
import { clearBorder, surfaceToBgr } from '../web/js/surface.js';
import { clock, clock64, frameCount } from '../web/js/timeline.js';
const K0 = +(process.argv[2] || 1291), K1 = +(process.argv[3] || 1585);
const files = readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url)));
const scene = new GlenzScene(files.get('objekkt.3ds'), await decodePng(files.get('glenzb.png'), b => zlib.inflateSync(b)));
const o = createOracle(), surf = new Uint32Array(512 * 256), mine = new Uint8Array(512 * 256 * 3), ref = new Uint8Array(512 * 256 * 3);
let ok = 0, bad = 0, ms = 0; const hist = [];
o.goto(K0 - 1);
for (let k = K0; k <= K1; k++) {
  o.step(); const p = 0x782ae8;
  scene.setup(o.rdf64(p + 4)); scene.first = k === 1290;
  Object.assign(scene.state, { flashTime: o.rdf64(p + 0x14), flashAmp: o.rdf64(p + 0x1c), flashRate: o.rdf64(p + 0x24), base: o.rdf64(p + 0x2c), fadeTime: o.rdf64(p + 0x34), fadeRate: o.rdf64(p + 0x3c) });
  // frame 1290 starts before the first face drawer: CW 0 (PC24) clock; then the PC64 round-up clock
  const t0 = performance.now(); const t = k === 1290 ? clock(frameCount(k)) : clock64(frameCount(k)); if (t !== o.lastRender.t) console.log(k, 'clock differs', t, o.lastRender.t); scene.render(t, surf); clearBorder(surf); ms += performance.now() - t0;
  surfaceToBgr(surf, mine); o.frame(ref);
  let d = 0, first = -1; for (let i = 0; i < mine.length; i += 3) if (mine[i] !== ref[i] || mine[i + 1] !== ref[i + 1] || mine[i + 2] !== ref[i + 2]) { d++; if (first < 0) first = i / 3; }
  if (d) { bad++; hist.push(k + ':' + d); if (bad <= 5) console.log(k, 'pixels differing', d, 'first at', first % 512, first / 512 | 0); } else ok++;
}
console.log(`slot 3 frames ${K0}-${K1} (drawing, state from the oracle): exact ${ok}, differing ${bad}; ${(ms / (K1 - K0 + 1)).toFixed(1)} ms/frame`);
if (hist.length) console.log(hist.slice(0, 40).join(' '));
