// chk.mjs DIR GOLD K0 NF [PROD] : production-path test. From checkpoint K0 of DIR (mkck.mjs output; K0=0 = snapshot) run NF frames through suspend/resume with the chains of DIR/chains.json and compare with the golden frames.
import fs from 'fs'; import zlib from 'zlib';
import * as R from './js/x86rt.mjs';
import * as G from './js/kk.gen.mjs';
import { createCore } from './core.mjs';
const [,, DIR, GOLD, K00, NF0] = process.argv, K0 = +K00, NF = +NF0, SNAP = process.env.SNAP;   // default: the snapshot stored in DIR
const TK = JSON.parse(fs.readFileSync(new URL('./ticks.json', import.meta.url)));
const core = createCore(R, G, TK.tick); core.loadBase(JSON.parse(fs.readFileSync(SNAP ? SNAP + '.json' : DIR + '/snap.json')), SNAP ? fs.readFileSync(SNAP + '.bin') : zlib.inflateRawSync(fs.readFileSync(DIR + '/snap.bin.z')));
const CH = JSON.parse(fs.readFileSync(DIR + '/chains.json'));
const gfd = fs.openSync(GOLD + '/frames.zl', 'r'), goff = []; { let o = 0; const h = Buffer.alloc(4), sz = fs.fstatSync(gfd).size; while (o + 4 <= sz) { fs.readSync(gfd, h, 0, 4, o); goff.push(o + 4); o += 4 + h.readUInt32LE(0); } }
const gold = k => { const h = Buffer.alloc(4); fs.readSync(gfd, h, 0, 4, goff[k] - 4); const z = Buffer.alloc(h.readUInt32LE(0)); fs.readSync(gfd, z, 0, z.length, goff[k]); return zlib.inflateSync(z); };
let chain = CH.chains[0], k = 0;
if (K0 > 0) { const ck = JSON.parse(fs.readFileSync(DIR + '/ck.json')).list.find(c => c.k === K0); const raw = zlib.inflateRawSync(fs.readFileSync(DIR + '/ck/ck_' + K0 + '.bin')); core.restore(ck.st, raw); chain = CH.chains[CH.at[K0]]; k = K0; }
let bad = 0, ok = 0, unc = 0; const fr = Buffer.alloc(512 * 256 * 3), t0 = Date.now();
core.setHook(kk => { core.readFrame(fr); k = kk; if (goff[kk] === undefined) { unc++; return; } if (Buffer.compare(fr, gold(kk)) === 0) ok++; else { bad++; if (bad < 6) console.log('frame', kk, 'differs'); } });
while (k < K0 + NF) { try { if (!core.run(chain)) { console.log('chain ended'); break; } } catch (e) { console.log('STOP', e.message.split('\n')[0], 'at', core.k); break; } chain = CH.chains[CH.at[k]]; }
console.log('from', K0, 'frames', ok + bad + unc, 'exact', ok, 'differing', bad, 'uncompared', unc, ((Date.now() - t0) / Math.max(1, ok + bad + unc)).toFixed(0), 'ms/frame');
