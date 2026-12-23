// mkck.mjs OUTDIR [NFRAMES] [CK] : one sequential pass of the SHADOW build (gen.sh with SHADOW=1 OUT=js/kk.shadow.mjs) from the snapshot k0 that records, per frame boundary,
// the resume chain of the guest call stack (-> chains.json) and, every CK frames (default 100), a checkpoint (guest memory pages that differ from the snapshot + JS-side state -> ck/ck_<k>.bin, ck.json).
// env SNAP (default ~/tmp/claude/kk/s/k0), GOLD (golden dir, compares every frame when given).
import fs from 'fs'; import zlib from 'zlib';
import * as R from './js/x86rt.mjs';
import * as G from './js/kk.shadow.mjs';
import { createCore } from './core.mjs';
const [,, OUT, N0, CK0] = process.argv, NF = +(N0 || 5818), CK = +(CK0 || 100), SNAP = process.env.SNAP || process.env.HOME + '/tmp/claude/kk/s/k0';
const TK = JSON.parse(fs.readFileSync(new URL('./ticks.json', import.meta.url)));
const j = JSON.parse(fs.readFileSync(SNAP + '.json')), bin = fs.readFileSync(SNAP + '.bin');
const core = createCore(R, G, TK.tick); core.loadBase(j, bin); core.setSuspend(false);
const INIT = [0x4a61c, 0x1d47a, 0x313e9, 0x1da3f];
const LIM = 0x6000000, base = R.m8.slice(0, LIM);
fs.mkdirSync(OUT + '/ck', { recursive: true });
let gfd = null, goff = [];
if (process.env.GOLD) { gfd = fs.openSync(process.env.GOLD + '/frames.zl', 'r'); let o = 0; const h = Buffer.alloc(4), sz = fs.fstatSync(gfd).size; while (o + 4 <= sz) { fs.readSync(gfd, h, 0, 4, o); goff.push(o + 4); o += 4 + h.readUInt32LE(0); } }
const gold = k => { const h = Buffer.alloc(4); fs.readSync(gfd, h, 0, 4, goff[k] - 4); const z = Buffer.alloc(h.readUInt32LE(0)); fs.readSync(gfd, z, 0, z.length, goff[k]); return zlib.inflateSync(z); };
const chains = [], cid = new Map(), at = [0]; const ckmeta = []; let bad = 0, cmp = 0; const t0 = Date.now(), fr = Buffer.alloc(512 * 256 * 3);
cid.set(JSON.stringify(INIT), 0); chains.push(INIT);
const pagesDiff = () => {
  const pg = [], parts = [];
  const lim = Math.max(LIM, R.getBrk());
  for (let p = 0; p < lim; p += 4096) {
    const a = R.m8.subarray(p, p + 4096);
    if (p < LIM) { if (Buffer.compare(a, base.subarray(p, p + 4096)) === 0) continue; }
    else if (!a.some(x => x)) continue;
    pg.push(p / 4096); parts.push(Buffer.from(a));
  }
  for (let p = 0x10000000; p < R.AR.p; p += 4096) { const a = R.m8.subarray(p, p + 4096); if (a.some(x => x)) { pg.push(p / 4096); parts.push(Buffer.from(a)); } }
  const hd = Buffer.alloc(4 + pg.length * 4); hd.writeUInt32LE(pg.length, 0); pg.forEach((v, i) => hd.writeUInt32LE(v, 4 + i * 4));
  return zlib.deflateRawSync(Buffer.concat([hd, ...parts]), { level: 6 });
};
core.setHook(k => {
  const ch = [0x4a61c, ...R.SH.s.slice(0, R.SH.n).reverse(), ...INIT.slice(core.idx + 1)];
  const key = JSON.stringify(ch); let id = cid.get(key); if (id === undefined) { id = chains.length; cid.set(key, id); chains.push(ch); }
  at[k] = id;
  if (gfd && goff[k] !== undefined) { cmp++; const g = gold(k); core.readFrame(fr); if (Buffer.compare(fr, g) !== 0) { bad++; if (bad < 6) console.log('frame', k, 'differs'); } }
  if (k % CK === 0) { const z = pagesDiff(); fs.writeFileSync(OUT + '/ck/ck_' + k + '.bin', z); ckmeta.push({ k, bytes: z.length, st: core.getState() }); console.log('ck', k, (z.length / 1048576).toFixed(2), 'MB', 'chain', id, 'brk', R.getBrk().toString(16), 'ar', R.AR.p.toString(16)); }
  if (k % 250 === 0) console.log('frame', k, 'chains', chains.length, 'bad', bad, 'cmp', cmp, ((Date.now() - t0) / k).toFixed(0), 'ms/frame');
  if (k >= NF) throw new Error('done');
});
try { core.run(INIT); } catch (e) { if (e.message !== 'done') console.log('STOP', e.message.split('\n')[0], 'at', core.k); }
fs.writeFileSync(OUT + '/chains.json', JSON.stringify({ chains, at }));
fs.writeFileSync(OUT + '/ck.json', JSON.stringify({ ck: CK, list: ckmeta }));
console.log('done: frames', at.length - 1, 'chains', chains.length, 'compared', cmp, 'differing', bad, 'distinct resume pcs', new Set(chains.flat()).size);
