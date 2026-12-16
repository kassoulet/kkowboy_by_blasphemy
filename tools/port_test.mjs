// tools/port_test.mjs [FIRST LAST] : run the readable port of the opening scene (web/js/scenes/sun.js, script slot 0) next to the
// recompile oracle (re/oracle) and compare, per frame: the 8-bit picture (oracle 0x7aea60) and the 512x256 frame (oracle LFB window,
// itself exact vs the Unicorn golden re/golden/run4 from frame 3 on). The port is chained from golden frame 0 with the snapshot state
// (web/js/data/intro_state.js); its inputs per frame (demo clock t, the part's start time t0, the 0x420 event time) come from web/js/timeline.js
// and are checked against the arguments the oracle's render call got.
// env SEED=1: re-seed the scene state from the oracle before each frame (isolates a frame from earlier differences).
import fs from 'fs'; import zlib from 'zlib';
import { createOracle, openGolden } from '../re/oracle/oracle.mjs';
import { readIntroState } from './intro_state.mjs';
import { readDat } from '../web/js/dat.js';
import { decodePng } from '../web/js/png.js';
import { makeSprite } from '../web/js/sprite.js';
import { SunScene } from '../web/js/scenes/sun.js';
import { introState } from '../web/js/data/intro_state.js';
import { surfaceToBgr, clearBorder } from '../web/js/surface.js';
import { renderTime, clock, SCRIPT } from '../web/js/timeline.js';
const FIRST = +(process.argv[2] || 1), LAST = +(process.argv[3] || 416);
const files = readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url)));
const rast = (await decodePng(files.get('rast.png'), b => zlib.inflateSync(b))).pixels;
const o = createOracle(), gold = openGolden();
o.goto(FIRST - 1);
const logo = makeSprite(await decodePng(files.get('kklogoo.png'), b => zlib.inflateSync(b)));
const scene = new SunScene(rast, logo, FIRST === 1 ? introState : readIntroState(o));
const surface = new Uint32Array(512 * 256), frame = new Uint8Array(512 * 256 * 3), ref = new Uint8Array(512 * 256 * 3);
const PART = 0x1718ea8;
let timingBad = 0, picOk = 0, picBad = 0, frOk = 0, frBad = 0; const phase = { 'logo 0': 0, 'logo fading in': 0, 'logo 1': 0, 'fade out': 0 }; const bad = [];
const t0 = Date.now(); let portMs = 0;
for (let k = FIRST; k <= LAST; k++) {
  if (process.env.SEED) Object.assign(scene, (s => ({ scale: s.scale, radius: Float32Array.from(s.radius) }))(readIntroState(o)));
  o.step();
  const s = o.scene(); if (s.idx !== 0) { console.log('frame', k, 'is not slot 0'); break; }
  const tStart = o.rdf64(PART + 4), fadeFrom = o.rd8(PART + 0x14) ? o.rdf64(PART + 0xc) : null;
  { const dd = Math.fround(o.lastRender.t - tStart), a = Math.fround(Math.fround(dd - 700) * 0.002); phase[fadeFrom !== null ? 'fade out' : a <= 0 ? 'logo 0' : a >= 1 ? 'logo 1' : 'logo fading in']++; }
  const p0 = performance.now();
  // the port's own timing (timeline.js) must give the inputs the oracle used
  const t = renderTime(k), t0 = clock(SCRIPT[0].startCount), ev = SCRIPT[0].events[0x420], fade = t >= clock(ev) ? clock(ev) : null;
  if (t !== o.lastRender.t || t0 !== tStart || fade !== fadeFrom) { timingBad++; if (timingBad < 4) console.log('timing differs at', k, [t, o.lastRender.t], [t0, tStart], [fade, fadeFrom]); }
  scene.render(t, t0, fade, surface);
  clearBorder(surface); surfaceToBgr(surface, frame);
  portMs += performance.now() - p0;
  const picSame = Buffer.compare(Buffer.from(scene.pic.buffer, 0, 512 * 256), Buffer.from(o.bytes(0x7aea60, 512 * 256))) === 0;
  if (picSame) picOk++; else picBad++;
  o.frame(ref);
  if (Buffer.compare(Buffer.from(frame), Buffer.from(ref)) === 0) frOk++; else { frBad++; bad.push(k); }
  if (k >= 3 && Buffer.compare(Buffer.from(ref), gold.frame(k)) !== 0) console.log('note: oracle differs from the golden at', k);
}
console.log(`frames ${FIRST}-${LAST}: ${picOk + picBad} compared, 8-bit picture exact ${picOk}, frame exact ${frOk}, frame differing ${frBad}; timing (t, t0, fade event) differing from the oracle's: ${timingBad}`);
console.log('frames per phase (approximate opacity):', JSON.stringify(phase));
if (bad.length) console.log('differing:', bad.slice(0, 30).join(' '), bad.length > 30 ? '...' : '');
console.log('port', (portMs / (LAST - FIRST + 1)).toFixed(1), 'ms/frame; total', ((Date.now() - t0) / 1000).toFixed(1), 's');
