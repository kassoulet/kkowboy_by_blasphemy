// tools/cw_check.mjs: does the reference (re/oracle/recompile) start and run with the x87 control word the program itself sets? The emulator snapshot had lost it once: the
// recompile then computed slots 0-2 at 24 bits, the golden did the same, both agreed, and the port copied pictures no computer ever showed (NOTES Session 31).
// Checked: the word in the snapshot, the instructions in the snapshot's own memory that set it, the word in every checkpoint, and pictures a wrong precision spoils:
// no green edge around the title, curves in slots 1 and 2. About five seconds.
import fs from 'fs';
import { createOracle, DIR } from '../re/oracle/oracle.mjs';
const json = n => JSON.parse(fs.readFileSync(`${DIR}/${n}.json`)), hex = v => '0x' + (v ?? 0).toString(16), o = createOracle(); let fails = 0;
const check = (ok, text) => { console.log((ok ? 'ok    ' : 'WRONG ') + text); if (!ok) fails++; };
const bytes = (a, n) => [...o.bytes(a, n)].map(v => v.toString(16).padStart(2, '0')).join(' ');
check(json('snap').cw === 0x37f && o.R.C.cw === 0x37f, `snapshot: control word ${hex(json('snap').cw)}, in the running reference ${hex(o.R.C.cw)}; the loading code leaves 0x37f (64 bits, to nearest)`);
check(bytes(0x3d016, 3) === '9b db e3', `0x3d016 (normals, run while loading): ${bytes(0x3d016, 3)} = finit, which sets 0x37f`);
const words = [...new Set([0x107164, 0x107180, 0x1071a0, 0x1071c0, 0x107200, 0x107220, 0x107240].map(a => o.rd32(a) & 0xffff))];
check(words.length === 1 && words[0] === 0xb3f, `words the face drawers load: ${words.map(hex)} (64 bits, up)`);
const wrong = json('ck').list.filter(c => c.st.cw !== (c.k < 1291 ? 0x37f : 0xb3f)).map(c => c.k + ':' + hex(c.st.cw));
check(!wrong.length, `checkpoints: ${json('ck').list.length}, 0x37f before frame 1291 and 0xb3f after it${wrong.length ? ', except ' + wrong : ''}`);
const count = (k, test) => { o.goto(k); const f = o.frame(); let n = 0;   // b, g, r. A checkpoint does not hold the screen, so k is not a multiple of 100
  for (let i = 0; i < f.length; i += 3) if (test(f[i + 2], f[i + 1], f[i])) n++; return n; };
const green = count(301, (r, g, b) => g > r + 12 && g > b + 12); check(green === 0, `frame 301: ${green} green pixels around the title (783 at 24 bits)`);
const blue = count(601, (r, g, b) => b > 60 && b > r + 30); check(blue > 1000, `frame 601: ${blue} pixels of the blue curve (none at 24 bits)`);
const orange = count(1101, (r, g, b) => r > 60 && r > b + 30); check(orange > 500, `frame 1101: ${orange} pixels of the orange curve (none at 24 bits)`);
process.exit(fails ? 1 : 0);
