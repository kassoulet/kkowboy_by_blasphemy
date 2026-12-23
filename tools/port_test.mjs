// tools/port_test.mjs [FIRST LAST] : run the readable port (web/js/demo.js: the script runner and the ported parts) chained from
// golden frame 1, next to the recompile oracle (re/oracle), and compare the 512x256 frames FIRST..LAST (the oracle's LFB window,
// itself exact vs the Unicorn golden re/golden/run4 from frame 3 on; checked here too). The port's timing (which part renders,
// the clock t passed to render) is checked against the render call the oracle made.
import fs from 'fs'; import zlib from 'zlib';
import { createOracle, openGolden } from '../re/oracle/oracle.mjs';
import { readDat } from '../web/js/dat.js';
import { decodePng } from '../web/js/png.js';
import { makeSprite } from '../web/js/sprite.js';
import { Demo } from '../web/js/demo.js';
import { surfaceToBgr } from '../web/js/surface.js';
import { clock, clock64, frameCount } from '../web/js/timeline.js';
const FIRST = +(process.argv[2] || 1), LAST = +(process.argv[3] || 1289);
const files = readDat(fs.readFileSync(new URL('../KKOWBOY.DAT', import.meta.url)));
const png = async n => decodePng(files.get(n), b => zlib.inflateSync(b));
const assets = { rast: (await png('rast.png')).pixels, logo: makeSprite(await png('kklogoo.png')), os: [] };
for (const n of ['os1.png', 'os2.png', 'os3.png']) assets.os.push(makeSprite(await png(n)));
assets.objekkt = files.get('objekkt.3ds'); assets.glenzb = await png('glenzb.png');
assets.amokk = files.get('amokk2.3ds'); assets.cldsmap = await png('cldsmap2.png'); assets.circles = [];
for (let i = 0; i < 8; i++) assets.circles.push(await png(`circ00${i}0.png`));
const o = createOracle(), gold = openGolden(), demo = new Demo(assets);
o.restore(0);
const renders = [0x312d0, 0x2e120, 0x29bb0, 0x2f540, 0x2cd20, 0x2ec90, 0x2bc50, 0x211e0, 0x1eb10, 0x28530, 0x2d960, 0x222e0, 0x1e050];
const frame = new Uint8Array(512 * 256 * 3), ref = new Uint8Array(512 * 256 * 3), per = new Map(), bad = [];
let timingBad = 0, goldBad = 0, portMs = 0; const t0 = Date.now();
for (let k = 1; k <= LAST; k++) {
  o.step();
  const p0 = performance.now(); const slot = demo.step(); portMs += performance.now() - p0;
  const tPort = (k > 1290 ? clock64 : clock)(frameCount(k));   // CW 0xb3f from slot 3's first face drawer on
  if (renders[slot] !== o.lastRender.fn || tPort !== o.lastRender.t) { timingBad++; if (timingBad < 5) console.log('timing differs at', k, 'slot', slot, o.lastRender.fn.toString(16), [tPort, o.lastRender.t]); }
  if (k < FIRST) continue;
  surfaceToBgr(demo.surface, frame); o.frame(ref);
  const r = per.get(slot) || { first: k, last: k, ok: 0, bad: 0 }; r.last = k;
  if (Buffer.compare(Buffer.from(frame), Buffer.from(ref)) === 0) r.ok++; else { r.bad++; bad.push(k); }
  per.set(slot, r);
  if (k >= 3 && Buffer.compare(Buffer.from(ref), gold.frame(k)) !== 0) goldBad++;
}
for (const [s, r] of per) console.log(`slot ${s}: frames ${r.first}-${r.last}: ${r.ok + r.bad} compared, exact ${r.ok}, differing ${r.bad}`);
console.log(`timing (part rendered, t) differing from the oracle's render call: ${timingBad}; oracle frames differing from the golden (k >= 3): ${goldBad}`);
if (bad.length) console.log('differing:', bad.slice(0, 30).join(' '), bad.length > 30 ? '...' : '');
console.log('port', (portMs / LAST).toFixed(1), 'ms/frame; total', ((Date.now() - t0) / 1000).toFixed(1), 's');
