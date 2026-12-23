globalThis.KEEPPC=!!process.env.KEEPPC;
// run.mjs SNAP_PREFIX GOLDDIR NFRAMES : load the emulator snapshot (re/snap.py K) into flat memory, resume the recompiled call chain
// (F_flip@4a61c -> 1d47a -> 313e9 -> 1da3f), inject the MIDAS timer ISR (f_4e568) after each blit as many times as the emulator saw ticks during that frame,
// compare the 512x256 window of the 640x480x24 LFB (0x30000000) at every blit return with golden/frames.zl.
import fs from 'fs'; import zlib from 'zlib';
import * as R from './js/x86rt.mjs';
const G = await import(process.env.GEN || './js/kk.gen.mjs');
const [,, SNAP, GOLD, N0] = process.argv, N = +N0;
const j = JSON.parse(fs.readFileSync(SNAP + '.json')), bin = fs.readFileSync(SNAP + '.bin');
j.pages.forEach((p, i) => R.m8.set(bin.subarray(i * 4096, i * 4096 + 4096), p));
R.DSL.v = j.dsl !== undefined ? j.dsl : R.rd32(0x108b14) - 1; if (j.arp) R.AR.p = j.arp; if (j.cw !== undefined) R.setcw(j.cw);   // DS limit as the emulator had it (PMODE/W heap top)
const TK = JSON.parse(fs.readFileSync(new URL('./ticks.json', import.meta.url))), ev = TK.tick.map((t, i) => [i, TK.pos[i], t]);   // ticks per frame of the flip-locked golden (cumulative ISR count at each blit)
const gfd = fs.openSync(GOLD + '/frames.zl', 'r'); const goff = [];
{ let o = 0; const h = Buffer.alloc(4); const sz = fs.fstatSync(gfd).size; while (o + 4 <= sz && goff.length < N + 2) { fs.readSync(gfd, h, 0, 4, o); goff.push(o + 4); o += 4 + h.readUInt32LE(0); } }
const gold = k => { const h = Buffer.alloc(4); fs.readSync(gfd, h, 0, 4, goff[k] - 4); const z = Buffer.alloc(h.readUInt32LE(0)); fs.readSync(gfd, z, 0, z.length, goff[k]); return zlib.inflateSync(z); };
const K0 = +(process.env.K0 || 0);
if (process.env.PC53) R.setPC53(true);   // kkowboy runs the x87 with 24-bit precision control (CW 0x127f-like): default of x86rt
import * as LM from './js/libm.mjs';
if (process.env.EXC) LM.loadExc(JSON.parse(fs.readFileSync(process.env.EXC, 'utf8')));
if (process.env.LMLOG) { LM.LOGM.m = new Map(); process.on('exit', () => fs.writeFileSync(process.env.LMLOG, JSON.stringify([...LM.LOGM.m]))); }
class Done extends Error {}
if (process.env.WW) {   // WW=lo,hi,out : log every write in [lo,hi) with frame, value and calling function chain (debug)
  const [lo, hi, out] = process.env.WW.split(','); const wl = []; R.WL.on = true; R.WL.lo = +lo; R.WL.hi = +hi;
  R.WL.w = (a, n) => { const st = new Error().stack.split('\n').slice(3, 8).map(l => (l.match(/f_[0-9a-f_]+/) || ['?'])[0]).join('<'); wl.push(a.toString(16) + ' ' + n + ' k' + k + ' v' + (R.rd32(a) >>> 0).toString(16) + ' ' + (R.rd32(a + 4) >>> 0).toString(16) + ' ' + st); };
  process.on('exit', () => fs.writeFileSync(out, wl.join('\n') + '\n'));
}
const PRB = process.env.PRB && JSON.parse(process.env.PRB), plog = {};   // PRB='{"f":[lo,hi],"out":"file"}': operand log at 2f99f/2f9b2 (needs gen.sh EXTRAP, see NOTES)
globalThis.PR = (a, r, st) => { if (PRB && k >= PRB.f[0] && k <= PRB.f[1]) (plog[k] = plog[k] || []).push([a, r, st]); };
process.on('exit', () => { if (PRB) fs.writeFileSync(PRB.out, JSON.stringify(plog)); });
if (process.env.FPK) { const FK = +process.env.FPK, fl = []; const SC = 0x30000000 - 64; globalThis.FPL = a => { if (k !== FK) return; R.wrf80(SC, R.f[R.S.sp]); const m = R.dv.getBigUint64(SC, true), e = R.dv.getUint16(SC + 8, true); fl.push([a, m.toString(16) + ':' + e.toString(16), R.C.cw]); };
  globalThis.FPLS = (esp) => { if (k !== FK) return; globalThis.cn = (globalThis.cn || 0) + 1; if (globalThis.cn === 3) console.log('CALL3 ret', R.rd32(esp).toString(16), new Error().stack.split('\n').slice(1, 8).map(l => (l.match(/f_[0-9a-f_]+/) || ['?'])[0]).join('<')); };
  globalThis.FPR = (a,b,c,d) => { if (k !== FK) return; fl.push([a>>>0,b>>>0,c>>>0,d>>>0]); };
  globalThis.FPL3 = (pc, es) => { if (k !== FK) return; R.wrf80(SC, R.f[R.S.sp]); fl.push([pc, R.dv.getBigUint64(SC, true).toString(16) + ':' + R.dv.getUint16(SC + 8, true).toString(16), R.C.cw, R.dv.getBigUint64(es + 0x20, true).toString(16), R.dv.getBigUint64(es + 0x30, true).toString(16)]); };
  if (process.env.FPM) globalThis.FPL = (ea, es) => { if (k !== FK) return; const r = n => { const o = []; for (let i = 0; i < 16; i++) o.push(R.rd32(n + 4 * i) >>> 0); return o; }; fl.push([ea, r(ea), r(es + 4)]); };
  process.on('exit', () => fs.writeFileSync(process.env.FPOUT, JSON.stringify(fl))); }
const badl = []; let nocmp = 0, k = K0 + 1, inj = false, ok = 0, bad = 0, firstBad = -1, first = true; const t0 = Date.now();
const isr = () => { const r = G.getRegs(); G.setRegs({ ...r, esp: (r.esp - 12) | 0 }); G.FN[0x4e568](); };
R.H.inp = () => 0; R.H.out = () => {};
R.H.ind = a => { const f = G.FN[a]; if (!f) throw new Error('ind to non-function 0x' + a.toString(16)); f(); };
R.H.tick = () => { if (inj) return; inj = true; const nt = ev[k][2] - ev[k - 1][2]; const tl = Math.min(TAIL, nt); for (let i = 0; i < nt - tl; i++) isr(); };   // the ticks that arrive while frame k renders; only read from frame k+1 on
const TAIL = +(process.env.TAIL || 0);   // experiment: deliver the last TAIL ticks of a frame after its blit (ISR landing late in the render) instead of at its start
const WIN = +(process.env.WIN || 0);   // WIN=n WLOUT=file: write log (R.WL, per byte address the value changes) of the frame window ending at callback n
R.H.frame = () => { R.gh.fill(NaN);
  if (WIN && k === WIN) { const o = []; for (const [a, v] of R.WL.h) o.push([a, v]); fs.writeFileSync(process.env.WLOUT, JSON.stringify(o)); throw new Done(); }
  if (process.env.CNT) console.log('frame', k, 'counter', R.rd32(0x10c9a0), 'pos', R.rd32(0x10c998).toString(16));
  if (first) { first = false; return; }   // resume: the LFB is not part of the snapshot
  const L = 0x30000000; let d = 0, g = null; if (goff[k] === undefined) { nocmp++; if (process.env.PROG && k % +process.env.PROG === 0) console.log('progress', k, 'uncompared', ((Date.now() - t0) / (k - K0)).toFixed(1), 'ms/frame'); if (k >= K0 + N) throw new Done(); k++; inj = false; return; } else g = gold(k);
  for (let y = 0; y < 256; y++) { const o = L + ((112 + y) * 640 + 64) * 3; for (let x = 0; x < 1536; x++) if (R.m8[o + x] !== g[y * 1536 + x]) d++; }
  if (process.env.DIAG && d) { let x0=1e9,x1=-1,y0=1e9,y1=-1,mx=0; for (let y=0;y<256;y++){const o=L+((112+y)*640+64)*3; for(let x=0;x<1536;x++){const e=Math.abs(R.m8[o+x]-g[y*1536+x]); if(e){x0=Math.min(x0,x/3|0);x1=Math.max(x1,x/3|0);y0=Math.min(y0,y);y1=Math.max(y1,y);mx=Math.max(mx,e);}}} console.log('  diag frame',k,'bbox x',x0,x1,'y',y0,y1,'maxerr',mx); }
  if (d === 0) ok++; else { bad++; badl.push([k, d]); if (firstBad < 0) firstBad = k; if (bad < +(process.env.NBAD||4)) console.log('frame', k, 'differs in', d, 'bytes'); }
  if (process.env.DUMPF && k === +process.env.DUMPF) { const a=Buffer.alloc(256*1536); for (let y=0;y<256;y++) for(let x=0;x<1536;x++) a[y*1536+x]=R.m8[0x30000000+((112+y)*640+64)*3+x]; fs.writeFileSync(process.env.HOME + '/tmp/claude/kk/s/js.rgb',a); fs.writeFileSync(process.env.HOME + '/tmp/claude/kk/s/gold.rgb',g); }
  if (process.env.DUMP && k === +process.env.DUMP) fs.writeFileSync(process.env.DUMPOUT||process.env.HOME + '/tmp/claude/kk/s/dump.bin', R.m8.subarray(0, 0x5400000));
  if (process.env.PROG && k % +process.env.PROG === 0) console.log('progress', k, 'exact', ok, 'bad', bad, ((Date.now() - t0) / (k - K0)).toFixed(1), 'ms/frame');
  if (k >= K0 + N) throw new Done();
  if (TAIL) { const nt = ev[k][2] - ev[k - 1][2]; for (let i = 0; i < Math.min(TAIL, nt); i++) isr(); }
  k++; inj = false; if (WIN) R.WL.on = k === WIN;
};
const r = j.regs; G.setRegs({ eax: r.EAX | 0, ecx: r.ECX | 0, edx: r.EDX | 0, ebx: r.EBX | 0, esp: r.ESP | 0, ebp: r.EBP | 0, esi: r.ESI | 0, edi: r.EDI | 0 });
try { for (const e of [0x4a61c, 0x1d47a, 0x313e9, 0x1da3f]) G.FN[e](); }
catch (e) { if (!(e instanceof Done)) { console.log('STOP:', e.message.split('\n')[0], 'at frame', k); console.log((e.stack || '').split('\n').slice(1, 5).join('\n')); } }
{ const r = []; for (const [f, d] of badl) { const l = r[r.length - 1]; if (l && f - l[1] <= 1) { l[1] = f; l[2] = Math.max(l[2], d); l[3]++; } else r.push([f, f, d, 1]); } console.log('bad ranges (first,last,maxbytes,count):', r.slice(0, 60).map(x => x.join(':')).join(' ')); }
console.log('exact frames', ok, 'differing', bad, 'first bad', firstBad, 'uncompared', nocmp, 'reached', k, 'in', Date.now() - t0, 'ms');
