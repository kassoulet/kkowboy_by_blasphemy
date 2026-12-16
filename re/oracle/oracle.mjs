// oracle.mjs - offline reference for the readable port: drives the static recompile of KKOWBOY.EXE (re/rc/js/kk.gen.mjs on x86rt.mjs, never shipped by the port)
// frame by frame from the emulator snapshot or a checkpoint, and exposes the guest memory so ported code can be diffed per frame and per intermediate buffer.
// Data: the recompile player's snapshot + checkpoints + resume chains (default DIR = web/recompile, env KKRC; regenerate with re/rc/mkck.mjs + mkweb.sh).
// Frames are the flip-locked 25 fps schedule of the golden (re/rc/ticks.json), exact vs re/golden/run4 for frames 3..5818.
import fs from 'fs'; import zlib from 'zlib';
import * as R from '../rc/js/x86rt.mjs';
import * as G from '../rc/js/kk.gen.mjs';
import { createCore } from '../rc/core.mjs';
const HERE = new URL('.', import.meta.url).pathname;
export const DIR = process.env.KKRC || HERE + '../../web/recompile';
export { R };
// guest addresses of the demo framework (see re/NOTES.md Session 16)
export const A = {
  scriptCur: 0x10bc94,   // -> current slot of the script (array of entry pointers at 0x10bd3c, NULL-terminated)
  scriptList: 0x10bd3c,
  tickCount: 0x10c9a0,   // 70 Hz ISR counter (demo clock)
  pitDivisor: 0x10c9a8,
  tickScale: 0x1012ac,   // double: seconds = count * scale / (0x1234dd / divisor)
  musicPos: 0x10c998,    // MIDAS position order<<8 | row
  surface: 0x10bc74,     // screen surface object
};
export function createOracle(dir = DIR) {
  const TK = JSON.parse(fs.readFileSync(HERE + '../rc/ticks.json'));
  const CH = JSON.parse(fs.readFileSync(dir + '/chains.json'));
  const CKJ = JSON.parse(fs.readFileSync(dir + '/ck.json'));
  const snapJ = JSON.parse(fs.readFileSync(dir + '/snap.json'));
  const snapBin = zlib.inflateRawSync(fs.readFileSync(dir + '/snap.bin.z'));
  const core = createCore(R, G, TK.tick);
  core.loadBase(snapJ, snapBin);
  const st0 = { ...core.getState(), k: 0 };
  const cks = new Map(CKJ.list.map(c => [c.k, c]));
  let k = 0, chain = CH.chains[0], hook = null;
  // render(t) entries (vtable +0xc) of the parts of the script: remember the arguments of the last call (this, t)
  const renders = new Set(); for (let a = A.scriptList; R.rd32(a); a += 4) renders.add(R.rd32(R.rd32(R.rd32(R.rd32(a))) + 0xc) >>> 0);
  const lastRender = { fn: 0, self: 0, t: 0 }, ind = R.H.ind;
  R.H.ind = a => { if (renders.has(a)) { const r = G.getRegs(); lastRender.fn = a; lastRender.self = r.eax >>> 0; lastRender.t = R.rdf64(r.esp + 4); } ind(a); };
  core.setHook(kk => { k = kk; if (hook) hook(kk); });
  const o = {
    R, core, ticks: TK.tick, lastRender, get k() { return k; }, last: Math.min(TK.tick.length - 1, CH.at.length - 1),
    onFrame(f) { hook = f; },
    // state after frame c (c = 0: the snapshot), c must be 0 or a checkpoint frame
    restore(c) {
      if (c === 0) { core.restore(st0, new Uint8Array(4)); chain = CH.chains[0]; }
      else { const ck = cks.get(c); core.restore(ck.st, zlib.inflateRawSync(fs.readFileSync(dir + '/ck/ck_' + c + '.bin'))); chain = CH.chains[CH.at[c]]; }
      k = c;
    },
    // run one frame (the next blit); returns its number
    step() { if (!core.run(chain)) throw new Error('chain ended at ' + k); chain = CH.chains[CH.at[k]]; return k; },
    // state right after the blit of frame n (from the nearest checkpoint at or below n, unless already at or before n)
    goto(n) {
      if (n < k || n - k > CKJ.ck) { let c = Math.floor(n / CKJ.ck) * CKJ.ck; while (c > 0 && !cks.has(c)) c -= CKJ.ck; if (c > k || n < k) o.restore(c); }
      while (k < n) o.step();
      return k;
    },
    frame(out = new Uint8Array(512 * 256 * 3)) { return core.readFrame(out); },   // RGB 512x256 of the LFB window
    rd32: a => R.rd32(a), rdu32: a => R.rd32(a) >>> 0, rdf32: a => R.rdf32(a), rdf64: a => R.rdf64(a), rd8: a => R.m8[a],
    bytes: (a, n) => R.m8.slice(a, a + n),
    // script slot and entry currently rendered, demo clock
    scene() {
      const cur = R.rd32(A.scriptCur) >>> 0, e = R.rd32(cur) >>> 0;
      const idx = (cur - A.scriptList) >> 2;
      const ticks = R.rd32(A.tickCount), div = R.rd32(A.pitDivisor);
      const t = ticks * R.rdf64(A.tickScale) / Math.floor(0x1234dd / div);
      return { idx, entry: e, part: e ? R.rd32(e) >>> 0 : 0, started: e ? R.m8[e + 12] : 0, done: e ? R.m8[e + 13] : 0, t0: e ? R.rdf64(e + 14) : 0, ticks, t, pos: R.rd32(A.musicPos) };
    },
  };
  return o;
}
// golden frames (re/golden/run4/frames.zl: u32 len + zlib(512*256*3 RGB) per frame)
export function openGolden(dir = HERE + '../golden/run4') {
  const fd = fs.openSync(dir + '/frames.zl', 'r'), off = []; let p = 0; const h = Buffer.alloc(4), sz = fs.fstatSync(fd).size;
  while (p + 4 <= sz) { fs.readSync(fd, h, 0, 4, p); off.push(p + 4); p += 4 + h.readUInt32LE(0); }
  return { count: off.length, frame(k) { const h = Buffer.alloc(4); fs.readSync(fd, h, 0, 4, off[k] - 4); const z = Buffer.alloc(h.readUInt32LE(0)); fs.readSync(fd, z, 0, z.length, off[k]); return zlib.inflateSync(z); } };
}
