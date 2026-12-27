// core.mjs - drives the recompiled KKOWBOY (js/kk.gen.mjs on js/x86rt.mjs) one frame at a time, shared by the node tools and the web worker.
// The guest call chain lives on the JS stack, so a frame boundary is "suspended" by throwing out of the blit-return hook (R.H.frame) and resumed by calling the
// recompiled resume points of the chain recorded for that boundary (chains.json, made by tools/mkck.mjs with the SHADOW build) with the registers/memory left in place.
// Frames are exact only on the fixed 25 fps ISR schedule (ticks[k] = cumulative 70 Hz ISR count at blit k, flip-locked, see README), stepped from the start or a checkpoint.
export const FW = 512, FH = 256, LFB = 0x30000000, X0 = 64, Y0 = 112;
export function createCore(R, G, ticks) {
  const SUSP = { susp: true };
  let baseJ, baseBin, K = 1, first = true, inj = false, onFrame = null, suspend = true, idx = 0, chain = null;
  const isr = () => { const r = G.getRegs(); G.setRegs({ ...r, esp: (r.esp - 12) | 0 }); G.FN[0x4e568](); };
  R.H.inp = () => 0; R.H.out = () => {};
  const FA = []; for (const k in G.FN) FA[+k] = G.FN[k]; for (let i = 0; i < FA.length; i++) if (!FA[i]) FA[i] = null;   // dense table: G.FN (sparse integer keys) is a slow dictionary lookup
  R.H.ind = a => { const f = a >= 0 && a < FA.length ? FA[a] : null; if (!f) throw new Error('ind to non-function 0x' + a.toString(16)); f(); };
  let spin = 0;
  let debt = 0;   // a frame whose table count is 0 (frame 5552) would wait forever: after 1000 spins one ISR is borrowed from the next frame
  R.H.tick = () => { if (inj) { if (++spin === 1000) { isr(); debt++; } if (spin > 2e6) throw new Error('spin in the frame wait loop 0x1d450 at frame ' + K); return; } spin = 0; inj = true; let nt = ticks[K] - ticks[K - 1]; const p = Math.min(nt, debt); nt -= p; debt -= p; for (let i = 0; i < nt; i++) isr(); };   // the ticks that arrive while frame K renders
  R.H.frame = () => { R.gh.fill(NaN); if (first) { first = false; return; } if (onFrame) onFrame(K); K++; inj = false; if (suspend) throw SUSP; };
  const core = {
    get k() { return K; }, get idx() { return idx; },
    setHook(f) { onFrame = f; }, setSuspend(b) { suspend = b; },
    // memory + registers of the snapshot of the emulator at blit 0 (re/snap.py): pages = list of 4 KiB page addresses, bin = their contents,
    // cw = the x87 control word. It decides what slots 0-2 look like; a snapshot that does not say it was made with the FPU state lost (NOTES Session 31)
    loadBase(j, bin) {
      if (!j.cw) throw new Error('snapshot without the x87 control word: make it again with re/full.py and re/snap.py');
      baseJ = j; baseBin = bin; R.setcw(j.cw);
      j.pages.forEach((p, i) => R.m8.set(bin.subarray(i * 4096, i * 4096 + 4096), p));
      R.DSL.v = j.dsl !== undefined ? j.dsl : R.rd32(0x108b14) - 1;
      const r = j.regs; G.setRegs({ eax: r.EAX | 0, ecx: r.ECX | 0, edx: r.EDX | 0, ebx: r.EBX | 0, esp: r.ESP | 0, ebp: r.EBP | 0, esi: r.ESI | 0, edi: r.EDI | 0 });
      K = 1; first = true; inj = false;
    },
    // JS-side state that is not in guest memory (x87 stack + control word, allocator, DOS clock)
    getState() { return { k: K, regs: G.getRegs(), f: Array.from(R.f), sp: R.S.sp, fsw: R.S.fsw, cw: R.C.cw, ar: R.AR.p, dsl: R.DSL.v, brk: R.getBrk(), kclk: globalThis.KCLK || 0 }; },
    setState(s) { R.gh.fill(NaN); G.setRegs(s.regs); R.f.set(s.f); R.S.sp = s.sp; R.S.fsw = s.fsw; R.setcw(s.cw); R.AR.p = s.ar; R.DSL.v = s.dsl; R.setBrk(s.brk); globalThis.KCLK = s.kclk; K = s.k + 1; first = true; inj = false; debt = 0; },
    // back to the snapshot memory, then apply a checkpoint (raw = inflated ck_<k>.bin: u32 n, n page indexes, n pages of 4 KiB) and its JS-side state
    restore(st, raw) {
      const m = R.m8, LIM = 0x6000000; m.fill(0, 0, LIM); if (R.getBrk() > LIM) m.fill(0, LIM, R.getBrk()); if (R.AR.p > 0x10000000) m.fill(0, 0x10000000, R.AR.p);
      baseJ.pages.forEach((p, i) => m.set(baseBin.subarray(i * 4096, i * 4096 + 4096), p));
      const dv = new DataView(raw.buffer, raw.byteOffset, raw.byteLength), n = dv.getUint32(0, true); let o = 4 + n * 4;
      for (let i = 0; i < n; i++, o += 4096) m.set(raw.subarray(o, o + 4096), dv.getUint32(4 + i * 4, true) * 4096);
      core.setState(st);
    },
    // run the chain (resume pcs, innermost first) until the next frame completes (suspend) or, with suspend off, until the callback stops it
    run(ch) { chain = ch; first = true; try { for (idx = 0; idx < ch.length; idx++) { const f = G.FN[ch[idx]]; if (!f) throw new Error('no resume entry 0x' + ch[idx].toString(16)); f(); } } catch (e) { if (e !== SUSP) throw e; return true; } return false; },
    // copy the 512x256 window of the 640x480x24 LFB into out (RGB, 1536 bytes per row)
    readFrame(out) { for (let y = 0; y < FH; y++) out.set(R.m8.subarray(LFB + ((Y0 + y) * 640 + X0) * 3, LFB + ((Y0 + y) * 640 + X0) * 3 + FW * 3), y * FW * 3); return out; },
  };
  return core;
}
