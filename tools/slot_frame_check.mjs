// tools/slot_frame_check.mjs FIRST LAST [STEP]: the port jumped to a slot instead of chained from frame 1 (fast): the slot's part is set
// up and gets its cues as web/js/demo.js does, frames FIRST..LAST are compared with the oracle. Only for slots whose parts carry no
// picture over from the previous one (3, 4, ...); port_test.mjs is the real chained check.
import fs from 'fs'; import zlib from 'zlib';
import { createOracle } from '../re/oracle/oracle.mjs';
import { readDat } from '../web/js/dat.js';
import { decodePng } from '../web/js/png.js';
import { AmokkScene } from '../web/js/scenes/amokk.js';
import { surfaceToBgr } from '../web/js/surface.js';
import { SCRIPT, clock64, frameCount } from '../web/js/timeline.js';
const FIRST = +(process.argv[2] || 1586), LAST = +(process.argv[3] || 1930), STEP = +(process.argv[4] || 1);
const files = readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url))), png = n => decodePng(files.get(n), b => zlib.inflateSync(b));
const circles = []; for (let i = 0; i < 8; i++) circles.push(await png(`circ00${i}0.png`));
const part = new AmokkScene(files.get('amokk2.3ds'), circles, await png('cldsmap2.png')), S = SCRIPT[4], done = new Set();
part.setup(clock64(S.startCount));
const o = createOracle(), surface = new Uint32Array(512 * 256), a = new Uint8Array(512 * 256 * 3), b = new Uint8Array(512 * 256 * 3);
let ok = 0, bad = 0, ms = 0; o.goto(FIRST - 1);
for (let k = FIRST; k <= LAST; k++) {
  o.step(); const c = frameCount(k);
  for (const pos of Object.keys(S.events)) if (S.events[pos] < c && !done.has(pos)) { done.add(pos); part.event(+pos, clock64(S.events[pos])); }
  if ((k - FIRST) % STEP) continue;
  const p0 = performance.now(); part.render(clock64(c), surface); ms += performance.now() - p0;
  surfaceToBgr(surface, a); o.frame(b); let d = 0, first = -1;
  for (let i = 0; i < a.length; i += 3) if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) { d++; if (first < 0) first = i / 3; }
  if (d) { if (bad++ < 12) console.log(k, 'pixels differing', d, 'first at', first % 512, first >> 9, 'port', [...a.slice(3 * first, 3 * first + 3)], 'oracle', [...b.slice(3 * first, 3 * first + 3)]); } else ok++;
}
console.log(`frames ${FIRST}-${LAST} step ${STEP}: exact ${ok}, differing ${bad}; ${(ms / (ok + bad)).toFixed(1)} ms/frame; peak RSS ${(process.resourceUsage().maxRSS / 1024).toFixed(0)} MB`);
