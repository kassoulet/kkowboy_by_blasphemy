# kkowboyf (KKOWBOY.EXE) - reverse-engineering notes

## Unpacking (done)
- KKOWBOY.EXE = MZ stub + PMODE/W **1.33** (entry 0x5e, MZ image 0x2cfc bytes, header SS=0x3d7) + Watcom C/C++32 program.
- `re/unpack_pmodew.py` (copy of pls_sqrf's; unopened-handle seeks/reads now fail with CF instead of raising) and
  `re/unpack_clean.py OUT.bin` (stops at the program entry **0x5ab60**, Watcom `_cstart` `jmp short`, string "WATCOM C/C++32" at 0x5ab62; dumps 64 MB, ~2 s).
  Flat model like pls_sqrf: DS=0x860 (base 0), CS=0x868, ESP=0x181a8a0. Image spans 0x10000..0x10b000.
- KKOWBOYW.EXE is the same program (variant, not examined yet).

## Data: KKOWBOY.DAT ("Blasphemy Library File")
- Payload bytes XOR **0x2a**; a plain trailing directory of 21-byte entries (name[13] NUL padded, u32 size, u32 offset) starting at the 'ABC80000.PNG' entry.
  `re/extract_dat.py KKOWBOY.DAT re/assets` extracts 57 files (51 PNG + 6 `.3DS` models: OBJEKKT, AMOKK2, THINGIE3, SOEJLER, HAIR, SLIDEIN).
- Textures: 512x256 paletted frame sets (ABC8*, CIRC*), glenz/tunnel/spiral/env maps, FONT.PNG 3165x142, credits, logo, LOADING.PNG 512x384.

## Libraries found in the binary (strings)
libpng + zlib (PNG decode), MIDAS Sound System 0.6.2 (plays KKOWBOY.XM), own VESA manager ("vesamanager", windowed/linear modes), a screen/video manager class
(C++, "compiler error: eliminated virtual function call!"), 3DS loader. Switches: -lowmem, manual sound setup.

## Emulation (started)
- `emucore.py` = pls_sqrf's DOS/DPMI/VBE stub core adapted (GDT 0x1bf10, CS/DS/ES = 0x868/0x860/0x60, ESP 0x181a8a0, entry 0x5ab60; `unpack_clean.py` also writes OUT.bin.json with GDTR/IDTR). `KK_MEM` = clean dump (default `re/kk_clean.bin`).
- MIDAS shows a manual sound menu (no BLASTER): feed keys `[0,0x50]*12 + [0x0d]` (12 x Down, Enter) = "No Sound".
- The VBE manager needs truecolor modes: emucore now offers 0x10e/0x10f/0x110-0x115/0x13d with proper mask fields; with those the program picks 0x...112 (640x480x24 LFB) and starts loading (opens kkowboy.xm, then long CPU-bound precalculation: `probe.py OUT N` runs chunks of 300 M instructions and dumps the LFB).

## Timer / MIDAS findings (open)
- Main loop waits on the MIDAS position (`0x4be70` -> order<<8+row at ds:0x10c998) read by 0x1ddf0; the 50-70 Hz MIDAS timer ISR is at **0x4e568** (iretd; state var ds:0x17f8ec4: 0 idle, 2 running; PIT reload 0x5d37 = 50 Hz then 0x4295 = 70 Hz). It chains to the old INT 8 (far ptr ds:0x17f8f04) at 18.2 Hz -> emucore now returns an `iretd` stub (IRETSTUB 0x7f000) for unset vectors.
- `tick.py OUT NCH PER` delivers the ISR (push eip/cs/eflags, jump) between chunks of PER instructions once state==2. Precalc (0x54af0..0x54b32, CPU-bound distance table, ~4.5 G instr) ends ~chunk 1500 of 3 M. Then the first ISR tick faults (read at 0xffffffff in 0x6010c, reached from the player's channel walk 0x4cdd3 <- 0x4be4f <- ISR 0x4e52d): the player structure ds:0x17f8e38 -> [+0x48] -> channel list is not valid yet, i.e. the main thread is still inside MIDAS init when the first tick arrives. Next: deliver ticks only after MIDASstartBackgroundPlay returns (or stub the sound device / player entirely and feed the music position from the XM with libopenmpt, like the other ports), then find the frame present (LFB writes) for golden capture.

## Next
1. Emulate from the clean dump with DOS/DPMI/VGA/VESA/MIDAS-timer stubs (reuse pls_sqrf/re/harness.py design), find the main loop and the timer/music-position source.
2. Capture golden frames with a virtual clock, then JS port (web/, ES modules, libopenmpt for the XM, pause+seek, 4:3).

## Session 3: why the run never got past loading (fixed)
Run with `KK_MEM=/tmp/kk/kk_clean.bin python3 tick.py OUTPREFIX NCHUNKS 3000000` (ISR delivered each chunk once state==2; precalc ends ~chunk 1570, ~4.7 G instr, ~15 min wall).
Two emulation bugs made it crash right after `OPEN kkowboy.xm` (~chunk 1575):
1. **DOS memory inside the image.** INT 31h AX=0100 blocks were allocated from 0x60000, but the program image spans 0x10000..0x10b000, so the two blocks (0x200 + 0x100 bytes) overwrote the MIDAS XM player code at 0x60000-0x60300 (function 0x6010c). Symptom: fetch at 0xffffffff, eip 0x6012a. `emucore.dosptr` now starts at 0x8000 (low memory, free). Same class of bug as acme_303 (objects overlapping the VGA window).
2. **DOS/4G PM vector calls.** MIDAS ([0x108b42]=4) uses INT 21h AX=2502h (get PM vector CL -> ES:EBX) and AX=2504h (set, CL, DS:EDX); emucore treated them as AH=25 "set vector AL" (so vector 8 was stored under key 4 and the old-vector read returned garbage, `call far [old]` in the timer ISR faulted). Now handled by CL; default old vector = iretd stub at 0x3fe00000.
Debug helpers: `tick.py` env `CK=n` writes a checkpoint /tmp/kk/ck.pkl (80 MB RAM + arena + file table) at chunk n; `rest.py N` restores it and replays N chunks with an EIP ring + fault dump (emucore now prints regs+stack on a memory fault). NB the checkpoint must hold ALL of RAM used (heap reaches 0x4be0000) or the restore silently diverges.
State: after the fixes the run goes on past chunk 1840, timer reprogrammed to 70 Hz (divisor 17045), program loops in a bilinear texture sampler (code ~0x30980); LFB still empty at the 20-chunk samples (frames are only copied to the LFB at the flip). Next: hook writes to the LFB (0x30000000) to find the flip and capture per-flip frames; then the per-tick order/row position (0x4be70 -> ds:0x10c998).

## Session 4: first-frame hunt (not solved)
- Old `ck.pkl` was from the pre-fix code and made `rest.py` fault at once; regenerate with the fixed emucore: `KK_MEM=/tmp/kk/kk_clean.bin CK=1700 python3 full.py /tmp/kk/f 1702 3000000` (full.py = tick.py + LFB write hook; ~10 min), then `fine.py N PER` / `fine2.py` (restore ck.pkl, run N small chunks of PER instr, print LFB nonzero count + write address range). `rest3.py` = LFB-writer histogram.
- The main phase IS running (MIDAS pos [0x10c998] advances 0x13 -> 0x3e over chunks 1700-1940) and the demo does write to the LFB, but only into the **first ~2 KB** (0x30000130..0x30000813, window shifting ~+0x25 bytes per 100k instr) by the RGB conversion/copy routines at 0x66330-0x66360 (24bpp) / 0x66400-0x66441 (RGB32->555 loop at 0x66430 seen with the old broken mode list). So the LFB stays empty because the destination pointer/pitch the program uses is wrong, not because it is waiting.
- **VBE mode list**: INT 10h 4F00 returned VideoModePtr = es:di+0x120 and the program read the list one byte off (modeinfo called with 0x0, 0x1, 0x1001, 0x1101, ... 16248 times, then a 15/16 bpp path was used). Setting the pointer to di+0x11f (same workaround as tribesfi) gives proper modeinfo calls 0x100..0x13d. Still unexplained why the program reads at +1.
- Open hypothesis: the same +1 byte shift (or a wrong field) affects the 4F01 mode-info block (BytesPerScanLine at 0x10, PhysBasePtr at 0x28, and the PHYMAP/DPMI 0800 result), giving a tiny pitch and a scanline-only draw. Next: dump what the program reads from the modeinfo block (hook reads of the 256-byte block), check pitch/xres/bpp/PhysBasePtr values it ends up with (look near the vesa manager object), and fix the stub; then add the flip hook and golden capture as before.
- Do not `pkill -f` (kills the shell, exit 144); kill by pid.

## Session 5: first frame (SOLVED the empty-LFB problem)
- **Cause**: the screen surface pitch was 1. The program never reads BytesPerScanLine (modeinfo +0x10); it asks **VBE 4F06 (get scanline length, BL=1)** and the stub only returned AX=0x4f, so BX stayed 1 (the request BL) -> pitch 1 -> every scanline of the 512x256 blit (0x66323 pixel-converter, called from the surface blit 0x59920 in a loop `dst += dst_pitch`) landed 1 byte after the previous one (the "2 KB window moving by 1 byte"). Getter chain: `0x4a5d3 call [vt+8]` -> `0x5a080: [[obj+0x14]+0x24]` (the VBE-mode object at +0x24 holds the 4F06 BX).
- **Fix** (`emucore.py`): 4F06 returns BX = XRes*bytes/pixel, CX = XRes, DX = YRes (real-mode regs order edi,esi,ebp,res,ebx,edx,ecx,eax: BX=st[4], DX=st[5], CX=st[6]).
- Result: at chunk 1600-1700 (pos 0x2..0x14) the LFB gets ~390k nonzero bytes per sample; the picture is a 512x256 window centred in the 640x480 screen (intro: white sun flash, then a shrinking glowing disc). Montage of chunks 1600/1640/1680/1700: `/tmp/kk/montage1.png` (not kept in repo).
- Mode selection (0x67a64): program scans the mode list for XRes/YRes/memory model(0x1b)/bpp(0x19)/mask sizes+positions (0x1f..0x24) and sets 0x4112; fields it reads from the 256-byte info copy (0x66ddc rep movsd): 0x0,0x4,0x6,0x12,0x14,0x19,0x1b,0x1d,0x1f..0x24,0x28.
- **Mode-list +1 byte**: still unexplained. With VideoModePtr = di+0x120 (where the list really is) the program queries 0x0,0x1,0x1001.. (garbage); di+0x11f works. Not blocking.
- `conv.py` (restore ck.pkl, hook the pixel converter, dump the destination surface struct {w,h,pitch,fmt,ptr,..}); `mi.py`/`mi2.py` (which modeinfo fields the program reads, from a cold start); `gold.py OUT N PER` (restore ck.pkl, run N chunks of PER instr with the 70 Hz tick, save an LFB snapshot whenever it changed to OUT/frames.bin (640*480*3 each) + OUT/ev.json [chunk, MIDAS pos [0x10c998]]).
- First golden run (`gold.py /tmp/kk/gold 400 300000`, from ck@1700): 39 distinct LFB snapshots, MIDAS pos 0x14..0x1b; montage `assets/gold_montage.png` (shrinking sun). Snapshots are taken between 300k-instr chunks, NOT at frame boundaries, so some are torn mid-render: next step is a hook at the end of the surface blit (0x59920 pass over all 256 lines) to snapshot exactly once per frame, then a longer capture (the demo is slow under Unicorn: ~3M instr per frame) and the JS port / XM via libopenmpt.

## Session 6: exact one-snapshot-per-frame golden capture (done)
- `gold.py OUT N PER` (needs `KK_MEM=/tmp/kk/kk_clean.bin`, checkpoint `/tmp/kk/ck.pkl`): code hook on the surface blit entry 0x59920 records the return address, a second code hook there snapshots the 512x256 window (x 64, y 112) of the 640x480x24 LFB exactly once per blit. Output `OUT/frames.zl` (records `u32 len + zlib(512*256*3 RGB)`, ~40 KB/frame) and `OUT/ev.jsonl` (`[frame, MIDAS pos [0x10c998] (order<<8|row), ticks delivered, instr ~ticks*3M]`). Flushed per frame, so a killed run stays readable. `montage.py golden/run` -> `assets/gold_montage.png`.
- Speed is much better than feared: ~3 frames per 100 chunks of 300k instr (~11 M instr/frame, i.e. ~7.5 ISR ticks per frame, so the Unicorn run is slower than real time and tick delivery is per instr, not per frame), ~4 frames/s wall. 2421 frames in ~30 min, MIDAS pos 0x14 -> 0x1107 (order 0x11, row 7) at tick 6247. Run was stopped there (not the end of the demo); `golden/run` is git-ignored (99 MB). Resume is not supported (restarts from ck.pkl); for the rest raise N, and keep the process in the background (`nohup`).
- Frames are the exact LFB content at blit completion; the picture sequence (sun flash, KKOWBOY logo, purple blasphemy credit...) matches the montage. Caveat: the demo clock here is the instr-driven tick, so frame-to-music-position timing is an emulation artefact; for the port derive the effects from MIDAS order/row (ev.jsonl column 2).

## Session 7: longer capture + port plan
- **Long capture** (started in background, nohup): `KK_MEM=/tmp/kk/kk_clean.bin python3 gold.py golden/run2 250000 300000` (log `golden/run2.log`, pid in the report; kill by pid, NEVER `pkill -f`). Restarts from ck.pkl, so frames 0..2420 duplicate `golden/run`; `run2` is the superset (~4 frames/s, ~6000+ frames would be ~25 min per 6000 chunks... rate ~3 frames/100 chunks => 250000 chunks ~ 7500 frames ~ 2 h). Frames stay readable when killed (flushed per frame). Check progress: `tail -1 golden/run2.log` (col 2 = frames, col 3 = MIDAS pos).
- **Score timeline from ev.jsonl (run, 2421 frames)**: MIDAS pos = order<<8|row, 8 rows ~= 45 ticks; orders 0x00..0x12 seen, each order = 8 x 8-row groups (rows 0x00-0x3f). Frames/order varies a lot (0x0-0x4: ~80-90 frames per order = fast simple scenes; 0x5-0x7: ~200 frames/order; 0x8-0x9: 100; 0xa-0xe: 150-200), i.e. heavy 3D scenes from order 5 on. Order boundaries are the probable scene cuts (0x100,0x200,...,0x1200): use them as the script skeleton.
- **Framework structure (static, from `code.dis` = objdump of image 0x10000..0x6c000; not kept, regenerate: `dd` the clean dump 0x10000.. then `objdump -D -b binary -m i386 -M intel --adjust-vma=0x10000`)**: classic C++ demo framework. `0x1d743`-ish main: creates the screen/surface (0x59920 is the surface blit, called from 0x4a617 and 0x33b28), loads `kkowboy.dat`, registers callbacks via `0x4aba0` (0x1dde0, 0x1d560 = timer/pos update, 0x1dd60), then runs a **script**: ds:0x10bd3c = null-terminated array of part objects (vtable calls `[[[p]]]` init/prepare), ds:0x10bc94 = linked list of timed script entries {+0 part obj, +0xc started, +0xd done, +0xe/+0x12 params}. Loop at 0x1d9d8: `0x1d560` reads the MIDAS pos (0x1ddf0 -> 0x4be70, ds:0x10c998; ring of (pos,time) samples at 0x10bd78) and advances `0x10bc8c`; per entry vcalls: +4 start, +8 setup(a,b), +0xc render(double t), +0x14 end, +0x18 post. Frame presented through the surface object [0x10bc74] (vt+8 -> blit). `0x1d478` = per-frame `call [[0x10bc74]+8]` (flip). Timer helper 0x1de70/0x1dec0 return a double (seconds), used for fps display (`0x1d4c0`). => effects are objects driven by `render(t)` where t comes from the MIDAS position (music-synced), i.e. a function of the music position, like the other DOS ports (modulo accumulated float state in 3D scenes: check with golden).
- **Assets -> effects (names in image strings 0x101000..0x102400)**: tunnels (tuntex01-04/tuntex2r/tuntex3r, tunnel.3ds - NOT in the .dat, loaded name only), spirals (spiral1-4), env-mapped 3DS objects (stefenv/stef/pillds4 + objekkt/amokk2/thingie3/soejler/hair/slidein .3ds), glenz (glenzb), rasterbars/plasma (rast, cldsmap2 clouds, coloursp/clrtext colour tables), circle frame sets (circ00x0, abc800xx = 512x256 pre-rendered frame sets played as animation), flares (oraflare), logo (kklogoo, kkbback/top/bot), side panels (topleft/botleft/right), credits1/2, indi, endscr, font scroller (Font.png 3165x142). 3DS loader messages `Object/Camera/Light "%s" not found in scene` at 0x102b2f => full camera+light 3DS scene objects (EScene).
- **Decision: static recompile, not hand port.** Reasons: the demo is a 3D engine + many software effects in Watcom C++ with x87 (hand-porting 10+ effects with bit-exact goal is long), pls_sqrf/acme_303 already have a working pipeline (`../acme_303/re/rc/x86js.py` objdump listing -> JS, `mk_fix.py` for linear-disassembly errors, NATIVE hooks for calls to replace, `gen.sh`, `natives.env`, runtime `rt.mjs` flat DataView, x87 24/53-bit precision handling). Everything the renderer needs is already in one flat image, so recompile the frame functions (render(t) of each part + the 3DS/texture code) and replace as natives: VBE/DPMI/MIDAS/timer (position comes from libopenmpt), the PNG/zlib decode (libpng, host side: load PNGs from the DAT in JS/decode with the browser and hand RGB pixels), file I/O of kkowboy.dat. The final pixel-converter 0x66323 (512x256 -> 640x480x24 window) can be replaced by direct 512x256 RGB, displayed at 4:3.
- **Plan**: (1) `re/mkimg.py`: write a post-init snapshot (code+data+heap after loading finished, from ck.pkl at ~chunk 1700; the 80 MB RAM must be shrunk to used ranges) = initial state for JS, like acme's snap.py. (2) Disassemble 0x10000..0x6c000 (excluding MIDAS 0x4a000-0x5xxxx and libpng/zlib) and run `x86js.py` with entry = the per-part render vcalls + 0x1d560 replaced by a native feeding pos; RANGE to avoid libc. Find entries dynamically: hook the vcall targets at 0x1da1d/0x1da3c in Unicorn during gold run to list (part class vtable, render fn) per scene vs MIDAS pos (a 3000-chunk Unicorn run from ck.pkl gives the first ones; the later ones need the long capture or a checkpoint at a later pos: write a checkpoint at order 8 from run2's process is NOT possible, so add `CK` support to gold.py instead). (3) golden test: JS frame k (same tick/pos inputs as ev.jsonl) == frames.zl record k, byte diff = 0; because the pos->frame mapping in the emulation is an instr-driven artefact, pass the recorded pos/tick per frame to the port for the test, then switch to pos from the module for the player. (4) player: pause/seek with libopenmpt (copy from ../inside/web), 4:3, seek = set pos + re-render; check whether 3D state accumulates (compare frame at pos reached by seek vs sequential).
- Open: where the real music-sync time comes from (render's double t = pos or timer?), what is `0x10bc90` (frame counter), why `tunnel.3ds` is absent from the DAT (probably unused/optional).

## Session 8: static recompile started (re/rc/), bit-exact against the golden frames
Pipeline (copy of ../acme_303/re/rc, generalised: `CLO/CHI` env = code range for the switch-table/entry scan, `FP24`, `TRACE`, PATCHES):
1. `KK_MEM=/tmp/kk/kk_clean.bin python3 snap.py 0 /tmp/kk/s/k0` (needs `/tmp/kk/ck.pkl`, see Session 3-4; `unpack_clean.py /tmp/kk/kk_clean.bin` first): replays gold.py's schedule and dumps regs + non-zero 4K pages at the return of blit K (0x59920 -> 0x4a61c). The LFB (0x30000000) is not in the snapshot (the 512x256 window is fully rewritten every blit); the JS flat memory is 0x30100000 bytes (virtual, untouched pages cost nothing) so the recompiled blit/pixel converter write into a real LFB.
2. `rc/mkdis.sh /tmp/kk/s/k0` (flat.bin + code.dis, 0x10000-0x78000, the code object incl. Watcom libc/MIDAS/libpng), `rc/gen.sh` -> `rc/js/kk.gen.mjs` (never edit; regenerable, git-ignored): entries = the resume points of the call chain + the MIDAS ISR + `rc/entries.txt` (indirect-call targets: vtables/MIDAS tables, found by `rc/iter.sh N` which regenerates and re-runs until no "ind to non-function" is left).
3. `node rc/run.mjs /tmp/kk/s/k0 golden/run2 N` resumes the real call chain (F_flip@4a61c -> 1d47a (present, wait for tick) -> 313e9 (scene) -> 1da3f (script loop)) and compares the 512x256 window of the LFB at every blit return with `golden/run2/frames.zl` (zlib records), printing the exact count.
- **Natives** (`rc/natives.env`): kbhit/getch (0x4ab10/0x4ab30 -> 0) and the ISR's DS reload (0x5ae2c). Everything else (3D engine, texture samplers, MIDAS XM player with the "no sound" device, the surface/vesa manager, the PNG-converted textures in the heap) recompiles as is; unhandled opcodes (int 21h/31h, lsl, les, retf...) only sit in init/exit paths that are never executed after the snapshot.
- **Timer model (the key to exactness)**: demo time t = tick counter ds:0x10c9a0 (x 1/70 s style double via 0x1de70), read ONLY at frame start (0x1d670/0x1da2f, before render); the ISR (0x4e568, tick callbacks 0x1db40/0x1d560, 70 Hz MIDAS player = order/row 0x10c998) writes state that is not read again until the next frame, except the frame-pacing counter 0x10bc8c polled in the wait loop 0x1d450 at the end of every frame. So the ISR of frame k's ticks (ev.jsonl col 3 differences) is injected exactly once, when the wait loop of frame k is first reached (patch at 0x1d450, `R.H.tick`). `isrdep.py NF` (emulator) confirms render reads no ISR-written address.
- **x87**: the emulator's FPCW reads 0 (24-bit precision, round-to-nearest; the restored checkpoint has no FPU state) and stays 0 over the frames (`rdtrace.py`), so x86rt's default 24-bit mode is right and `FP24=1` (sqrt rounded to float32) is required (without it frame 1-2 differences were only part of the story: 0x311ea fsqrt*const stored as float32). `fldcw/fnstcw/fninit/frndint/fist*` now model CW (RC picks floor/ceil/trunc/nearest; PC switches P53), initial CW 0.
- Debug tools written for this: `rdtrace.py` (reads of tick-driven globals + CW per frame), `wtrace.py/wtrace2.py` (who writes an address, value, EIP; render t), `trace.py NF OUT` (function-entry sequence of the emulator vs `TRACE=1` JS `globalThis.TR`), `memat.py PC OUT` (memory dump at the first execution of PC, diff vs a JS dump), `isrdep.py`.
- **Result so far**: frames 1..N exact except **frames 1 and 2** (differ in ~100 k bytes, max error 61/198): the memory at the render call of frame 1 is identical in JS and the emulator (checked with memat.py), control flow identical (trace.py), and the render reads no ISR state, so the golden values of these two frames come from an uninitialised-stack/ISR-garbage artefact of the emulator's mid-render tick placement (the emulator's ISR frame lands on stack slots the scene later reads uninitialised; the sun scene's value = the value one step earlier). Not reproduced; frames from 3 on are exact (see the run totals below).

## Session 9: scene 2 (frame 1290 on), libm exactness, heap emulation
State of `rc/run.mjs`: frames 3-1289 exact, 1 and 2 an emulator artefact (Session 8). From 1290 on about 85 % of the frames differ by a handful of bytes (5-6 bytes in frames 1290-1293), a rare 1-ulp float difference, NOT a structural bug. The run reaches frame 2153 and stops on `eiz is not defined` (an indirect-call form x86js does not handle yet, f_2b210_4). Nothing past 2153 has been run, so "all 5820 frames" is NOT achieved.
- **Newly handled to get past frame 1290**: x87 d9 forms fld1/fldl2e/fldln2/f2xm1/fyl2x/fpatan/fprem/fscale/ftst, `fnstsw m16`, `fstsw`, `fld/fstp m80`, sahf -> PF (jp/jnp), DPMI int 0x31/0501 (bump arena at 0x10000000 like emucore), int21/4A (resize DS: limit = (n-1) pages), `lsl` (reads R.DSL, initial = heap top ds:0x108b14 - 1). The snapshot call chain is only valid in scene 1; in scene 2 it is f_1da3f, f_29bb0, f_29bb0_5, f_1d3d0 ... f_4a560.
- **Entry discovery** (`rc/iter.sh`, `rc/entries.txt`): run, catch `ind to non-function 0x..`, add the target to entries, regenerate; bounded (MAXIT). "Every address after a ret" as entries breaks f_32588, do not.
- **libm mismatch (found with a Unicorn oracle)**: Unicorn 2.1.4 (QEMU 5.0) executes fsin/fcos/fpatan/f2xm1/fyl2x with the HOST libm on doubles (glibc). V8's Math.* differ from glibc: sin/cos 3.3 %, atan2 17 %, pow(2,x) 10 %, log 6 % of the inputs. `rc/js/libm.mjs` now provides double-double (106-bit) sin/cos/atan2/pow2/log, correctly rounded in practice; vs glibc on 20000 random inputs they differ in 0.15 % (sin/cos), 0.085 % (atan2, pow2), 0.005 % (log) instead of 3-17 %. Wired in via x86js (R.sin/R.cos/R.pow2/R.log) and x86rt (natives).
- **Still open**: replacing libm did not change the differing-byte counts (1290: 6, 1291: 6, 1293: 5), so the remaining difference has another source. Evidence: Unicorn vs JS write traces of frame 1290 (hook on heap writes) are identical up to ~write 58000, then the Unicorn stream has ~145 extra writes (allocator bookkeeping, JS malloc is a native) and afterwards float32 vertex coordinates stored by f_2f9b2..2f9ce (vertex projection loop: fadd/fmul/fdiv chain at 24-bit precision, constants at 0x10234c..) differ by 1 ulp in ~10k of 190k writes; those chain inputs/outputs in Unicorn (probed at 0x2f99f/0x2f9ab/0x2f9b2: all 24-bit mantissas, FPCW 0) reproduce under an exact Fraction model, so the JS chain should too; suspect an input that was written by a path not covered by the write log (memcpy/rep movs/fist natives) or earlier-frame state. Next: log the operands at the n-th hit on both sides and diff.
- Debug scripts live in /tmp only (not kept): fptrace.py (FP op oracle), wtrace3/4.py (write/probe traces, `UC_HOOK_MEM_WRITE` 0x2000000-0x3fffffff while the blit counter equals K; the Unicorn K corresponds to the JS callback K-1).

## Session 10: RC fix, eiz, ISR-race finding, later scenes
- **Root cause of the 1-ulp vertex diffs from frame 1290**: `fstp m32` must honour the x87 rounding control. The guest (0x50ae2) sets CW high byte 0x1f around frndint and Unicorn then stores floats with RC=up/chop; JS rounded to nearest. `x86rt.mjs` `wrf32` now uses `f32rc` (directed rounding to float32) when RC != 0. Found by logging FP-stack operands at 0x2f9b2 on Unicorn (code hook, UC_X86_REG_FP0.. + FPSW top) and in JS, then write-history diffs per byte address. Frames 1290..1584 became exact.
- `eiz*N` index terms are skipped in `x86js.py memexpr`. DOS int21 2a (date 1997-04-04, AL=5) and 2c (time, counter per call) are modelled like `emucore.py` (`globalThis.KCLK`).
- **Frames 1469 and 1511 (and probably 1585 on)**: the first divergence in 1469 is the palette ramp of f_2f540: the struct fields [edx+0x14]/[edx+0x1c] already differ at the call 0x2f5a7 (Unicorn 5752.857/0.8, JS 5864.2857/0.5). A time-triggered state change happens at a different instant relative to the render: Unicorn delivers ISR ticks on an instruction-count grid (mid-render), JS all at 0x1d450. Not a CPU/FPU bug; a limit of the tick model. `TAIL=1` (last tick of the frame delivered after the blit) changes nothing. Frame 1585 itself differs in 390 k bytes, later ones in 30-40 k: same cause is likely but NOT verified.
- **Negative result**: glibc exception tables for our double-double libm (`mkexc.py LMLOG.json OUT.json` over 2.5M logged calls -> `js/libm_exc.json`: sin 1170, cos 38, atan2 2064, pow2 535, log 5 exceptions) do not change the bad-frame set. Wired through `libm.mjs` (`loadExc`).
- New run.mjs knobs: `NBAD` (bad-range summary), `K0`, `DIAG`, `DUMPF`, `DUMP`, `CNT`, `PC53`, `KEEPPC`, `PRB`/`PR` probe patches, `LMLOG`, `EXC`, `WIN`/`WLOUT` (x86rt write log `WL` for a frame window), `TAIL`. gen.sh: `EXTRAP` env, entries `@@addr=code;`; a probe build leaves `kk.gen.mjs` patched, rerun `./gen.sh` clean.
- Pitfalls: Unicorn replay to frame ~1470 takes ~10 min (30+ with a write hook on); do not `pgrep -f` inside wait loops (self-match).
- **Run past 2420**: stopped at 2153 (eiz, fixed), then 3795 on int21 2a/2c (modelled like emucore), `fldpi` (d9 eb, added with fldl2t/fldlg2), and indirect-call targets 3e100 26400 45900 45090 2d390 (entries.txt). With these the run completes through frame 4160 (all frames from 1585 differ). A full run to 5818 did not finish in ~20 min (not diagnosed: hang vs slowness; check with a progress print). iter.sh only shows `tail -4`, so non-ind STOP messages are hidden: run run.mjs directly to see them.

## Session 11: flip-locked golden, checkpoints, web player
- `re/gold3.py` re-captures the golden with ticks delivered only at the first 0x1d450 reach per frame (counts from `re/rc/ticks.json`). With this golden the 1469/1511/1585+ divergences are NOT explained by the tick model: they remain. Memory diff Unicorn vs JS at frame 1468 (88 MB): 146 differing bytes in 16 runs (one byte at 0x1c770, 913 bytes in the stub/stack area 0x10c430, ~600 bytes in heap objects 0x1818b74..0x181a857, e.g. 0x1818bf8: Unicorn 0x368e4, JS 0xffffff40). Next step: find who writes those heap fields.
- gold3 hangs at frame 5552 (tick count 0 for that frame) - so no golden beyond 5551.
- `core.mjs`: suspend/resume per frame. The call chain lives on the JS stack (calls write no return address), so `mkck.mjs` runs the SHADOW build (`SHADOW=1 OUT=js/kk.shadow.mjs ./gen.sh`, shadow stack of return pcs) once and records the resume chains; the production build needs the resume pcs in `entries.txt` (17 distinct, added). Checkpoints = page diff vs snapshot + x87/CW/brk/AR/DSL/KCLK.
- `chk.mjs DIR GOLD K0 NF` tests the production path: from ck 1100, 300 frames, 300 exact; from 1400, 200 frames, only 1469/1511/1585+ differ.
- Native patch of the bilinear loop (0x3098c) and a progress line (`PROG=1`) in `run.mjs`. Remaining hotspot: f_30f30 (x87 particle loop).
- Demo end: frame 5817 is the last (then `ind to non-function 0x1daf0`, the exit path).

## Session 12: extended-precision x87 (1469/1511/1585 fixed)
- Cause: the guest runs scene 2 with CW 0xb3f (PC=3, RC=up) and 0x1f3f around frndint. QEMU (Unicorn) rounds every op to the 64-bit mantissa by RC and keeps the extended value in ST0. The ISR ring (ds:0x10bd78, stride 12, written by f_1d560 from f_1de70) and the frame start f_1d670 (`fst [esp]; fcomp [esi+4]; jb exit`) compare extended ST0 with a stored double, so a 1-ulp difference in the quotient changed which script entry (palette object 0x782ae8, setup f_2faf0) ran in which frame. The 146-byte memory diff at 1468 was this (plus dead stack garbage).
- Fix 1 (65428ac): directed rounding + one-shot low part for ST0. Fix 2: full double-double model (`g`/`gh` low parts, `put` rounds to the 64-bit grid, `xadd/xmul/xdiv`, `sv` stand-in for stores/fist, `fld80/wrf80`, `fpushst/fstpst/fchs/fabs` emitted by x86js.py). Full run to 5551: fix 1 3392 exact, fix 2 4013 exact. Frames 3..1586 exact.
- Remaining: isolated +-1 pixels from 1587 (e.g. 1587 y=7 x=234 JS [142 101 159] vs gold [142 102 160]) and blocks at 1931-2529. Not libm tables (Session 10), not the double-double model. Candidates: fsin/fcos/fprem/f2xm1 extended results, float32 store ties, uninitialised data. Needs a Unicorn trace of a small-diff frame.
- Tools: `WW=lo,hi,out` write log in run.mjs (keep ranges narrow, stack ranges give GBs), Unicorn watch via gold3-based scripts. After any x87 change regenerate checkpoints (mkck.mjs SHADOW build, then mkweb.sh); old ones are invalid. `run.mjs` past 5551 hangs (0 ticks).
- Not done: speed (f_30f30), real-time playback, audio sync.

## Session 13: fsqrt and negative extended values
- Frame 1587: `f_44180` (matrix inverse, diag(1/|col|)) uses fsqrt; the double sqrt differs from the 64-bit-mantissa result of QEMU, and the fsstp-to-float32 under RC up/truncate shows it. Fix: `R.fsqrt` in x86rt.mjs (double-double sqrt with residual correction through `put`), emitted by x86js.py. Frames 1587..1932 exact (4013 -> 4955 exact).
- Frame 1933: `f_2ec90` computes the blit position as `frndint(int + t*K)` then `fistp`; the sum is -1435-2^-51 in extended. The stand-in `sv()` used `nx(v,(g>0)===(v>0))`, which is inverted for negative values (nx takes a numeric direction): fixed to `nx(v,g>0)`. 4955 -> 5029 exact.
- Tried `rint=rnd(sv(v))`: more exact frames at first sight but regresses frame 1931 (4 k bytes), reverted. `frndint` still works on the double stand-in only.
- Remaining: 1-11 byte diffs in 1938-2153 and later, large blocks from 3796 (sprite/colour blocks, maybe the same family as 1933: another fist/frndint/sv path). Next: Unicorn trace with `re/fp3.py` (env FPK frame, FPA/FPL2 code hooks, FPW write watch) against a JS probe (EXTRAP in gen.sh, `FPL(n)` hook in run.mjs).
- Checkpoints and `web/recompile` regenerated (x87 behaviour changed).
- Not done: speed (f_30f30), real-time playback, audio sync.

## Session 14: pair rounding for stores/fist/frndint - all 5549 comparable frames exact
- Environment (machine was reset): Python tooling in `~/venv` (unicorn 2.1.4, pillow, numpy; created from miniconda python, system python has no ensurepip). `/tmp/kk` rebuilt: `unpack_clean.py /tmp/kk/kk_clean.bin`, `CK=1700 full.py` -> ck.pkl (~3 min), snapshot k0 from `web/recompile/snap.{json,bin.z}`. The new host glibc (2.43) does not change Unicorn's output: frames 3701-3822 re-captured are identical to run3.
- **New tool `re/regprobe.py`** (gold3 schedule + probes): `RPK` frame, `RPA` code hooks logging `RPR` regs / `RPM` dwords / `RPS` stack dwords / `RPF` ST0; trace mode `RPT=lo-hi RPC=entry RPN=n` (ST0, ST1 as 80-bit + CW per instruction of the n-th call); `CKOUT=file%d:K1,K2` / `CKIN=file` full checkpoints (CPU, x87 regs/CW/SW/tag, memory, arena, emucore and schedule state) - replay to frame 1900 drops from ~25 min to seconds (validated: identical probe output); `FRAMES=dir` writes gold3-format frames. JS twins: a probe build (`EXTRAP='@@addr=globalThis.P4&&P4(...);' OUT=js/kk.probe.mjs ./gen.sh`, keeps kk.gen.mjs untouched) run from a web checkpoint through core.mjs (scripts like this lived in /tmp/kk/dbg). Checkpoints kept in /tmp/kk: ck1900/2500/3000/3700/4300/5000.pkl.
- **Frame 1938** (1 byte): back-buffer writer = antialiased line inner loop `f_498c0` (saturating subtract of an intensity table indexed by the top byte of a 32-bit error accumulator); its step `[0x17f8b3c]` came from the clipped endpoint in `f_49950`. Instruction trace: at 0x49d94 `fstp dword` with CW 0xb3f (RC up) of ST0 = 0x...f48851|0000000599 (64-bit mantissa). Unicorn stores f48852, JS f48851. The double-double head was the *nearest* double (...0800, low part -0x267); the stand-in `sv()` = head nudged one double ulp toward the low part landed exactly on ...0000, a float32 value, so rounding up kept it. Any nudge that lands on a rounding point is wrong (float32 stores, fist integers, .5 ties).
- **Fix**: round the exact pair. `lowOf(v)` = ST0's low part; `f32p(v,lo)` (float32 store, all RC) and `rndp(v,lo)` (integer, all RC): if the head is not a rounding point, |lo| <= half a double ulp cannot move a directed rounding (or a nearest one, unless the head is a midpoint), so round the head; if it is one, the sign of lo picks the side. Used by `wrf32`, `fist`, `wrf64i`. 5029 -> 5526 exact.
- **Frames 3822-4120** (23 isolated frames, ~15 k bytes, the "kk" box of the 4-box scene): box alpha = `0.2 + 0.4 * pow(0.5, (t - t_i) * 0.1)` (0x289d1, Watcom pow 0x50c00). t - t_i = 20 exactly, times the double 0.1 = 2 + 1.1e-17 in extended. Watcom pow tests "integer exponent" with `frndint; fcomp`; with RC up Unicorn's frndint gives 3 (not integer -> fyl2x path -> 0.25), JS's `rint` rounded the head 2.0 -> integer path, then pair-aware fistp gave 3 -> 0.125. **Fix**: `rint` = `rndp` on the pair and drops ST0's low part (frndint is emitted as `f[S.sp]=R.rint(f[S.sp])`). This is the change that regressed frame 1931 in Session 13 with the old nudge; with pair rounding it does not.
- **Result: `run.mjs` frames 3..5551 all exact (5549/5551; 1-2 = emulator artefact).** `mkck.mjs` (GOLD=run3) regenerated, `mkweb.sh` installed: ck_2100+ changed (ck_0..2000 identical, the 1938 fix was render-only).
- **Golden to the end of the demo (`re/golden/run4`, git-ignored)**: `regprobe.py` got the `core.mjs` borrow rule (in the wait loop, 1000th spin after the frame's delivery -> one ISR, debt subtracted from the next frame's table count; the borrow branch must be tested before the delivery branch in the main loop). `CKIN=/tmp/kk/ck5000.pkl FRAMES=/tmp/kk/u5000 RPK=99999 regprobe.py X` captured 5001-5818 (267 borrows, one per frame from 5552; ~15 min; it then spins in the exit path, kill by pid). Overlap 5001-5551 identical to run3. run4 = run3[0..5000] + these.
- **Final: `node rc/chk.mjs ../../web/recompile ../golden/run4 0 5830` -> 5818 frames, 5816 exact, only 1-2 differ** (then `ind to non-function 0x1daf0` = exit path). run.mjs hangs at 5552 (no borrow rule), use chk.mjs.
- Not done: headless browser test of the player on this machine (no Chrome installed); speed (f_30f30), real-time playback; frames 1-2.

## Session 15: speed
Goal: real time (40 ms/frame) in V8 with the output unchanged. Metric: `node /tmp/kk/dbg/sp4.mjs 100 60` style = from each checkpoint run 60 frames, mean of frames 20-60 (warm JIT; the first frames after a restore or a scene change pay TurboFan compiles of 50-150 ms).
- **Codegen (`x86js.py`)**, all generic: (1) registers and flags are function locals (`let eax=$eax..`), the module globals `$eax..` are synced only at returns, calls, `R.ind` and `R.H.*` hooks; at a direct call only the registers the callee (transitively) reads/writes are synced (`summaries`, indirect calls/hooks = all; the core reads all registers through getRegs/setRegs). (2) `case` labels only where control arrives through the switch (entry, jump targets, switch-table targets, piece starts, patch targets): every label was a merge point that cut V8's basic blocks - the biggest single win (~1.5x). (3) cmp/test/arith + jcc fused into one JS condition when the flags are dead after the jcc on both paths and the jcc is not a label (`FUSE`). (4) memory accesses inlined as `DV.getInt32(a,true)` / `M8[a]` (the rd/wr helpers were often not inlined in the huge functions; `WLOG=1` keeps the helpers for the x86rt write log), `fld` push inlined. (5) `PIECE` 100 -> 200. Env switches to compare: `LOCALS=0 FUSE=0 IPA=0 ALLCASES=1 WLOG=1 NOINLFP=1 PIECE=n`.
- **x86rt.mjs** (rounding logic unchanged, refactors proven identical): `put` took 90 % of its time in `2**(E-1086)`: now tables `PW/IPW` (checked equal to the bit-built powers), `q%1` -> `q-trunc(q)`; `xadd/xmul` test `l===0` (put's first exit) before calling put; `f32rc` uses Math.fround. `putR/xaddR/xmulR` = pair-returning twins (result in a Float64Array: module-level `let` doubles are boxed on every store), used by `litLoop`.
- **libm.mjs**: the hex keys of the exception tables were computed on every call although no table is loaded in production (now only when `loadExc` was called or LOGM is on); sin/cos/atan2/pow2/log rewritten allocation-free (`ddadd/ddmul/ddmulD/dddiv`, same operations in the same order; identical to the array versions on 3M random inputs and on every distinct input of 9 demo ranges, `REF` exports the old ones).
- **core.mjs**: `R.H.ind` looks the target up in a dense array instead of `G.FN` (dictionary-mode object).
- **Native patches (`patches.txt`)**: 0x3aac8 (8-bit -> 32-bit palette expansion, every frame), 0x6632a (32 -> 24 bit blit), 0x36c4f (additive 2x2 sprite splat), 0x319f0/0x318b8 (`R.litLoop`: the per-pixel bilinear light/blend loops of f_319cc/f_31898 in the 4800-5100 scene; texels packed into denormal doubles, weighted on the x87 in PC=64 mode; the patch runs only when P53 and replays the same x87 ops through the pair twins, leaving the same stack slots).
- Verification: `mkck.mjs` (SHADOW build, GOLD=run4) regenerated all 58 checkpoints + chains: byte-identical to the previous ones, 5818 frames compared, 2 differing (1-2). `chk.mjs ../../web/recompile ../golden/run4 0 5830` -> 5818 frames, exact 5816, differing 2, 28 ms/frame (was ~100). `web/recompile` refreshed by mkweb.sh.
- ms/frame warm, before -> after: 100-900 40-75 -> 12-20; 1000-1800 80-117 -> 24-31; 1900-2400 115-130 -> 30-46; 2500-4700 58-93 -> 15-34; 4800 224 -> 62; 4900-5100 280-370 -> 78-97; 5200-5400 119-156 -> 47-58; 5500 93 -> 37.
- Left: 4800-5400 (x87 PC=64 double-double model: put/xmul/wrf32 + the texture mapper f_47420, f_319cc/f_31898 pixels), 2100 (pow2/log double-double series), compile spikes at scene changes. Next ideas: x87 stack depth tracked at compile time (locals instead of f[S.sp]), inline P53 arithmetic, more pair-twin loops (f_47420 spans, f_2bc50).

## Session 16: readable port started (oracle harness, scene map, opening scene exact)
Rule (2026-12-03): the shipped player must become a readable per-effect JS port; the recompile stays offline as the oracle.
- **Oracle harness** `re/oracle/oracle.mjs` (offline only): `createOracle()` loads the recompile player's snapshot/checkpoints/chains
  (default `web/recompile`, env `KKRC`; no /tmp state needed), `restore(c)`, `step()`, `goto(n)`, `frame()` (512x256 LFB window, B,G,R),
  memory readers, `scene()` (script slot, entry, part, tick count, music pos) and `lastRender` (this + t of the last render(t) vcall).
  `openGolden()` reads `re/golden/run4`. Check: `goto(5/250/777/1299)` frames equal the golden.
- **Script / scene map** (`node re/oracle/timeline.mjs`, 213 s): script = NULL-terminated array of entry pointers at 0x10bd3c,
  entry = {+0 part*, +4 start pos, +8 end pos (order<<8|row), +0xc started, +0xd done, +0xe start time (double)}; current slot
  pointer 0x10bc94. Main loop 0x1d9d8: wait for start, part vt+8 setup(t0), then vt+0xc render(t) per frame until done, vt+0x14 end.
  Frame start 0x1d670 drains the ISR ring 0x10bd78 ({pos, time} written by 0x1d560 when the MIDAS position changes): starts an entry
  when pos >= start, marks it done when pos >= end, calls the current part's vt+0x10 event(pos, time). Parts run strictly in sequence.

  | slot | frames | pos | part vtable | render | start t (1/100 s) |
  |---|---|---|---|---|---|
  | 0 | 1-416 | 0x000-0x500 | 0x10594c | 0x312d0 | 0 |
  | 1 | 417-1048 | 0x500-0x80a | 0x1058d4 | 0x2e120 | 2572.86 |
  | 2 | 1049-1288 | 0x804-0xa0a | 0x1057c4 | 0x29bb0 | 4184.29 |
  | 3 | 1289-1584 | 0xa0a-0xc0a | 0x10592c | 0x2f540 | 5241.43 |
  | 4 | 1585-1929 | 0xc0a-0xe0a | 0x10588c | 0x2cd20 | 6267.14 |
  | 5 | 1930-2152 | 0xe0a-0x100a | 0x10590c | 0x2ec90 | 7290 |
  | 6 | 2153-2542 | 0x100a-0x1310 | 0x105834 | 0x2bc50 | 7964.29 |
  | 7 | 2543-3336 | 0x1310-0x180a | 0x1056f4 | 0x211e0 | 9545.71 |
  | 8 | 3337-3794 | 0x180a-0x1a0a | 0x1056b4 | 0x1eb10 | 12060 |
  | 9 | 3795-4145 | 0x1a0a-0x1c0a | 0x105744 | 0x28530 | 13084.29 |
  | 10 | 4146-4838 | 0x1c0a-0x1f0a | 0x1058b4 | 0x2d960 | 14107.14 |
  | 11 | 4839-5147 | 0x1f0a-0x230a | 0x105714 | 0x222e0 | 15642.86 |
  | 12 | 5148-5817 | 0x230a-0x2610 | 0x105694 | 0x1e050 | 17694.29 |

  vtable: +0 load, +4 prepare, +8 setup(t0), +0xc render(t), +0x10 event(pos,t), +0x14 end, +0x18 post.
- **Clock**: t = count*100/70 at 24-bit precision (`clock()` in web/js/timeline.js); render of frame k gets the count after frame
  k-1's ticks (the frame-pacing wait 0x1d450 is inside the flip 0x1d3d0, before the blit). count = 118 + ticks.json[k]: checked equal
  to the oracle's render argument on frames 1-416.
- **Flip 0x1d3d0**: blanks a 1-pixel border of the surface (rows 0/255, columns 0/511 of rows 0..254) before the wait and blit.
- **Opening scene (slot 0, `web/js/scenes/sun.js`)**: 96x96 point grid (z=0) spun about the view axis (angle = n*0.0045 with
  n = trunc(0.3*(t-t0)); the angle globals are zeroed every frame, no accumulation), camera distance max(10, 2500 sin(..)+2510),
  each on-screen point takes radius = RAST.PNG grey * scale, scale = |p1-p0|/350 of the *previous* frame; points off screen keep their
  old radius (state). Discs: 0x30590 (spans + 24.8 edge coverage by rows, then by columns, max-write 0x301e0). Zoom blur 0x30a90 /
  0x30970: four quarters walked from the centre, factor k = 0xfd84 - n, bilinear weights in 16ths (table 0x7dea60), new = (15*sample +
  old)/16. Grey palette (pixel 0 never written). KKLOGOO.PNG fade-in (0x372c0) from 7 s, fade out (0x39d40) from music event 0x420.
- **CW 0 consequences**: scenes 0-2 run with the x87 control word the emulator left (0 = 24-bit precision) - every op rounds to
  float32, but the load-time precalc (grid, weights) ran in double precision. The logo blender's magic-number trick (P*w + 1.5*2^60,
  bytes of the double read back) therefore keeps only 24 bits: B/R background terms vanish, G is coarse. Reproduced as is (golden =
  target); on a real PC (CW 0x37f or Watcom's 0x127f) the logo edges would blend differently. Not checked on hardware.
- Sprite format (loader, inferred from the snapshot data, 24866/24866 pixels match): premultiplied B,G,R = (c*a+127)/255,
  byte 3 = 255-a, a = 0 pixels are skipped runs. Fade tables at [0x17e3c80]: T[l][i] = min(255, (l*i+128)>>8), 512 levels, all match.
- The snapshot (golden frame 0) is mid-scene: the scene state it carries (scale + 9216 radii, of which 1 nonzero) is data,
  `web/js/data/intro_state.js` (`node tools/intro_state.mjs`).
- **Result**: `node tools/port_test.mjs 1 416` -> 416/416 frames exact (8-bit picture and 512x256 frame vs the oracle; the oracle equals
  the golden from frame 3, frames 1-2 are the known golden artefact), all four phases covered (logo off 104, fading in 87, on 188,
  fade out 37), timing from timeline.js equal to the oracle's render arguments on all 416 frames; port 9-10 ms/frame in node.
- Not done: slots 1-12; deriving the script positions/event counts from the XM (slot 0's fade event count 1619 is measured);
  wiring the port into the player (live rendering, no precomputed frames); browser test.

## Session 17: slot 1 ported (curves, matrices, script runner), frames 1-1049 exact chained
- **Frame ranges corrected**: a part renders the frame in which it is marked done (render(t) comes before the done test), so the
  render ranges are one frame later than the Session 16 table: slot 0 renders 1-417, slot 1 418-1049, slot 2 1050-1289, slot 3 from 1290
  (`o.lastRender.fn` per frame, /tmp/kkowboyf-agent/rf.mjs). Entry start times (+0xe) read at frame 5810, as counts (t*0.7): 0, 1801, 2929,
  3669, 4387, 5103, 5575, 6682, 8442, 9159, 9875, 10950, 12386; each part starts at the count where the previous one ended (slot 2's start
  position 0x804 is already passed when it becomes current). Slot 1's cue counts from its part field +0x14: 05:10 1888, 05:34 2089,
  06:10 2246, 06:30 2425, 07:10 2605, 07:32 2795. All in `web/js/timeline.js` (`SCRIPT`, `endCount`, `frameCount`).
- **Script runner** `web/js/demo.js` (twin of 0x1d9d8): per frame, start the current part if its start count is reached (setup(t0)),
  deliver its cues with count <= frame count, render, mark done if the next part's start count is reached. Port rendered chained from
  frame 1; slot 0 wrapped to the part interface.
- **Slot 1 (vtable 0x1058d4, render 0x2e120, `scenes/purple.js`)**: fill (3,22,30)*min(1, 0.0031 d) (R,G,B = trunc(s*3), trunc(s*22),
  trunc(s*30)); 1024-point 3D curve recomputed every frame (ring radius 80*(0.7+0.3 sin(14 pi i/1024 + 0.005 d)) wound with a small
  loop; formulas and FPU stack order in purple.js); M = Rx(-0.8) * Ry(0.0031 d) * T(0,0,110); projection 256 + 120x/z, 128 - 120y/z
  (z clamped to >= 1); brightness level trunc(amp*256*21952/z^3) -> LOG table; amp = 0.8 + flash*0.5^(decay*(t - cue)) (Watcom pow
  0x50c00, generic path F(ln2*y)*log2|x| then 0x61272); cues set flash 0.8, decay 0.018 (setup: 0, 0.01); curve palette = gradient
  (0,0,0)->(30,70,110) in 256 steps (0x50380: float accumulation from 0.5, truncated; 0x342f0 to dwords; 0x368f0 masks 0xfefeff);
  sprites os1 (0,103), os2 (123,43), os3 (272,103) at alpha 1; fade-in f = 0.0051 d through 0x39f00. The part's velocity/acceleration
  arrays (+0x3038/+0x3044) are added every frame but the acceleration is never written (0 in the snapshot): pos = base + 0.
- **Curves** (`web/js/curve.js`, 0x35880 tables / 0x36550 closed Catmull-Rom loop / 0x361f0 segment / 0x36b26 32-bit plotter):
  LOG[i] = floor(64(1 - ln(i/256)/ln 0.005)), EXP[k] = min(255, floor(4096*8*gain*0.005^(4-k/64))) (fyl2x/f2xm1/fprem/fscale raw doubles,
  the rest 24-bit), Hermite basis rows *256 for 4..512 steps; subdivision = first level >= trunc((|m-p0|+|m-p1|)/8); each basis step is
  cut in 8 linear sub-steps (8.8 fixed, half-step offset), 2x2 splat colour PALETTE[EXP[LOG[wx]+LOG[wy]+colour>>16]] added with
  per-channel saturation. Quirks reproduced: the LOG/EXP/palette block is contiguous (an EXP index > 255 reads palette bytes); past 256
  steps (level 7) the colour accumulator 0x1067e4 is not reset but added to (global state kept in `Curves.colour`, 0 in the snapshot).
  **At 24-bit precision the magic-number conversion (x + 1.5*2^52) keeps 24 bits: every coordinate is 0**, all splats land on pixels
  (0,0)-(1,1); the flip blanks three of them, pixel (1,1) shows the saturated sum. Checked: tables LOG/EXP (512 bytes) and the 8 basis
  levels equal the oracle's memory; the 1024 projected points (x, y, level) at part+0x2c equal the oracle's on all 632 frames.
- **Sprites**: os1-3.png are grey+alpha; the loader does not premultiply them (pixel = L, byte 3 = 255-a), unlike the RGBA kklogoo
  (checked on all 14336 opaque pixels of the three sprites against the oracle's sprite rows). `makeSprite` handles both.
- **Result**: `node tools/port_test.mjs 1 1049` -> slot 0 417/417, slot 1 632/632 exact, timing (part + t) differing 0, oracle vs
  golden differing 0 on frames 3-1049; 11.5 ms/frame average (node). Commit 87a06e7.
- **Slot 2 (vtable 0x1057c4: load 0x299b0 = ret, setup 0x29a90, render 0x29bb0, event 0x2a350), analysis only**: renders into a 256x128
  view of the second surface object (0x10bc80, pitch 0x800) filled with R,G,B = (10,20,30) (0x501e0(ecx=0x1e, ebx=0x14, edx=0xa)),
  then two 200-point curves per frame (points at 0x7433e8 + 0x960*curve, each with its own gradient: (0,0,0)->(50,130,200) and
  (0,0,0)->(147,55,6)), built with Rx/Ry/Rz matrices from the part's fields (+0x44 t0, +0x6c/+0x74/+0x7c a second pow flash, +0x8c..+0xa8
  a quadratic z = a + b dt + c dt^2 translation, +0xac 0.0051 y spin), z clamped to >= 5, brightness from 1/z^4; then 0x293a0 (an effect
  on the half image, args t) and 0x298f0 (2x upscale with packed averages, asm write-up 9) into the screen surface, then the same two
  curves scaled by [0x101e5c] drawn again on the full surface. Setup calls 0x28cf0 and 0x35880(2); the event handler reacts to 0x810,
  0x820, 0x830, 0x900 and more (not yet read). Not ported yet.
- Not done: slots 2-12; deriving the counts from the XM; wiring the port into the player; browser test.

## Session 18: slot 2 analysis (not ported yet)
Slot 2 (frames 1050-1289) turned out much larger than slot 1; this session mapped it and prepared shared pieces, without a verified port.
- **Cue handler 0x2a350** (all of these fire inside the part's window; counts measured from the part fields +0x6c/+0x94, now in
  `timeline.js` SCRIPT[2]): 0x810 (2963) z-path a8c=0, a90=120 (doubles +0x8c/+0x90 = z0 120), a9c=0.2, a94=t, then falls into the
  0x820 test; 0x820 (3053) flash a74=0.008, a7c=0.008, a6c=t; 0x830 (3142) z0 130, v 0.2, a94=t, R = rotX(0.7f) into +0x4; 0x900 (3232)
  R = rotX(-1), a84=0.0001, z0 120, v 1.4, spin +0xac = 0.0151f, a94=t; 0x910 (3321) R = rotX(1.2f), a84=0, z0 200, v -0.4,
  spin 0.0051f, a94=t; 0x920 (3411) z0 170, v -0.9, acc +0xa4 = 0.003, a94=t; 0x930 (3501) a74=0.014, a7c=0.005, a6c=t; 0x934 (3523) and
  0x93a (3557) a74=0.018, a7c=0.005, a6c=t; 0x93e (3579) a74=-0.004, a7c=0.003, a6c=t. Setup 0x29a90: t0 at +0x44/+0x4c/+0x54/+0x6c/+0x94,
  a74=0, a7c=0.01, a84=0, z0 300, v -4, acc 0, R = identity, spin 0.0051f; calls 0x28cf0 (an 8x8 table of 4-byte entries at 0x10630c
  from 255 * (1/64) products) and the curve tables 0x35880(2).
- **Render 0x29bb0**, in order:
  1. A 256x128 view (0x4ad70) on the second surface (0x10bc80, 512x128, pitch 0x800) is filled with R,G,B = (10,20,30) (0x4ad90).
  2. Camera M = R * Rx(-0.8f) * Ry(F(spin * d)) * Rz(F(0.001 d)) * T(0, 0, z), z = (v*dt + z0) + acc*dt^2, dt = t - a94.
  3. amp2 = pow(0.5, a7c*(t - a6c)) * a74 + a84*(t - a6c); s1 = F(sin(0.005 d)*0.4 + 0.7); a = 0.033 d, b = -0.017 d.
  4. Two curves j = 0, 1 of 200 points (global array 0x7433e8 + 0x960 j, 12 bytes per point), each with a palette gradient
     (0,0,0) -> (50,130,200) / (147,55,6): per point i, r = F(sin(F(i*8pi)*0.005 + a)*0.2 + 0.25) * s1 (unused for j < 2),
     s2 = sin(b + F(F(i*6pi)*0.005))*4 + 10, phase = F(j*2pi*0.5), N = Rx(F(cos(phase + b')*0.2)) * Rz(F(sin(..)*0.2)) * Ry(F(i*2pi*0.005))
     (b' the double kept at [ebp+0x16]); point = (s2 cos u + 42 + 10 cos v, s2 sin u + 10 sin v, 0) with u = F(i*100pi)*0.005,
     v = F(i*6pi*0.005 ... ) + phase (exact FPU stack walk in this entry's working notes: re-derive from 0x29fd6-0x2a04a); transformed by
     N, then by Rx(F(amp2 * x)), then by M; z clamped >= 5; screen x = 128 + 200x/z, y = 64 - 200y/z; level from q = 1/z^4:
     255 if trunc(q * 7676563456) >= 255 else trunc(q * 7676563456) (both constants are 7676563456), colour = LOG[level].
     Curve drawn on the 256x128 view (pitch 512: `curve.js` got a pitch parameter this session, slot 1 still 632/632).
  5. 0x293a0(view, t): a warped grid: 17 x 33 vertices, x = trunc(120*(0.7 + 0.6 cos(0.6 r + 0.03 t))) * (16 - c),
     y = trunc(120*(0.7 + 0.6 cos(0.8 c + 0.03 t))) * (8 - r) (tables 0x742260 / 0x742b24, 0x84 bytes per row), then 32 x 16 cells of
     8x8 pixels filled by four quad routines (0x28f40, 0x290b0, 0x29220, 0x28de0: one per quadrant, walked from the centre outward,
     direction in 0x10671c = +-4), sampling the 0x10630c table. This is what the golden shows in this part (the "dark green shapes").
     Not read in detail yet.
  6. 0x298f0: 2x upscale of the view into the screen surface with packed averages (asm write-up 9; the routine at 0x299b1-0x29a7c).
  7. The two curves again on the full surface, points scaled by 2.0f (written back into the global point array), own gradients.
  8. Flip. At 24-bit precision all curve splats land on pixels (0,0)-(1,1) again (as in slot 1), so steps 4 and 7 only touch pixel (1,1)
     of the view (doubled to (2..3, 2..3) on screen by step 6) and of the surface; their subdivision still depends on the points.
- Still to do for slot 2: port 0x28cf0, 0x293a0 and the four quad fillers, 0x298f0, the point formulas; check intermediate buffers
  against the oracle (view pixels at [0x4000510+0x10], points at 0x7433e8) frame by frame; then `node tools/port_test.mjs 1 1289`.
- **Session 18, second part: first slot 2 pieces ported** (`web/js/scenes/warp.js`, not yet wired into `demo.js`), checked by
  `node tools/warp_check.mjs 1050 1289` against the oracle's memory:
  - `cellWeights()` (0x28cf0): 256-byte table at 0x10630c, floor(255 w / 64) for the four bilinear corner weights of each pixel of an
    8x8 cell: 0/256 bytes differing.
  - `upscale2x()` (0x298f0): fed with the oracle's own 256x128 buffer (second surface), equals the oracle's frame on 240/240 frames
    (all pixels except the flip border and the 2x2 corner the collapsed curves touch afterwards).
  - `gridVertices(d)` (first loop of 0x293a0; its argument is d = t - t0, not t): the 17 x 33 vertex tables 0x742260/0x742b24 equal
    the oracle's on 240/240 frames (d read from the part's +0x4c field).
  - Not yet: the cell fill (four quadrant passes from the centre outward, routines 0x28f40, 0x290b0, 0x29220, 0x28de0, each given the
    cell's 4 corner vertices and the destination address view + 8*col*4 + row*0x4000 bytes, pitch 0x200 pixels), the view fill, the two
    curves, the cue handling in a part object, and wiring slot 2 into `demo.js` / `port_test.mjs`.

## Session 19: slot 2 ported, frames 1-1289 exact chained
- **Feedback warp** (rest of 0x293a0): the four cell routines 0x28de0 / 0x28f40 / 0x290b0 / 0x29220 are one bilinear walk over an 8x8
  cell from a different start corner (TL, TR, BL, BR: corners q0 = P(r,c), q1 = P(r,c+1), q2 = P(r+1,c), q3 = P(r+1,c+1)); per row the
  displacement (u, v) starts at the start corner + k*(D-S)/8, steps (A-S)/8 per pixel plus k*((O-D)/8 - (A-S)/8)/8 (signed divisions by
  8 rounding toward 0). Quadrant order: lower right (rows 8-15, cols 16-31, start TL), lower left (cols 15-0, start TR), upper right
  (rows 7-0, start BL), upper left (start BR): from the centre outward. Span 0x32588: 8 pixels, weights = table 0x10630c entry
  ((u>>5)&7, (v>>5)&7), sample = the 2x2 pixels at the pixel + (u>>8, v>>8) (inside the view: the displacement always points to the
  centre), blended with the magic-number trick (B,R | G<<32 times weight, + 1.5*2^60, bytes read back); new = sample - (sample>>3 &
  0x1f1f1f) + (old>>3 & 0x1f1f1f). At 24-bit precision only G survives: hence the dark green picture. In place: later cells sample
  pixels earlier cells rewrote.
- **Render** (`web/js/scenes/warp.js`, class WarpScene), per Session 18's map; the part object keeps the tilt matrix, the flash
  (+0x6c/+0x74/+0x7c/+0x84), the z path (+0x8c..+0xa4) and the spin, set by setup and the 10 cues. The second surface (512x128) is the
  scene's own buffer (only its left 256x128 is used).
- **Checks**: `node tools/warp_check.mjs 1050 1289` (9 s): weight table 0/256 bytes off; grid vertices 240/240 frames; the warp of a
  (10,20,30) view equals the oracle's view outside the top-left 16x16 on 240/240 frames; the 2x upscale of the oracle's view equals the
  oracle's frame on 240/240. Whole scene: `node tools/port_test.mjs 1 1289` (36 s) -> slot 0 417/417, slot 1 632/632, slot 2 240/240
  exact chained from frame 1, timing 0 differing, oracle vs golden 0 differing (frames 3-1289); 10.0 ms/frame on average in node.
- Next: slot 3 (render 0x2f540, frames 1290-1585): the x87 switches to CW 0xb3f (64-bit precision, round up) at frame 1290, so the
  port needs a precision model beside fpu24.js (double-double with directed rounding, as x86rt.mjs does; README "x87 model").

## Session 20: the 64-bit x87 model for slots 3+ (fpu64.js), slot 3 survey
- **Where the precision switch comes from**: the 3D face drawers (the draw classes between 0x44320 and 0x49720) load their control
  word from constants that all hold 0xb3f (0x107164, 0x107180, 0x1071a0, 0x1071c0, 0x107200, 0x107220, 0x107240: 64-bit precision,
  round up, all exceptions masked) at 0x451b7, 0x45968, 0x45daa, 0x46291, 0x47488, 0x484c8, 0x48a31 and never restore it. The first
  face drawn (slot 3, frame 1290) therefore switches the x87 to PC64 + round up for the rest of the demo (the 0x50ae2 truncation helper
  saves and restores around its frndint, giving the 0x1f3f seen in Session 14). Before that the emulator's CW 0 (PC24) is in force.
- **fpu64.js**: register values as double-double pairs {h, l} rounded to the 64-bit mantissa grid by the rounding control
  (round64), add/sub/mul/div/sqrt, stores toF32/toF64, fist/roundInt rounding the exact pair, sin/cos/atan2/fyl2x/f2xm1 on h (libm.js).
  Same algorithm as the oracle runtime. Check: `node tools/fpu64_check.mjs 1000000` -> 5,000,000 results (op pairs under the 4 rounding
  controls, float32 and float64 stores, fistp, frndint) equal to re/rc/js/x86rt.mjs, 0 differing (883,181 of the chains had nonzero
  low parts in both operand and result). This checks the port's model against the oracle's model (which is exact vs the golden), not
  against Unicorn directly.
- **Slot 3 (frames 1290-1585, vtable 0x10592c)** survey: load 0x2f390 parses objekkt.3ds through the 3D Studio loader 0x42a00 (and
  scene setup 0x3e920 / 0x3e970 / 0x3e960 / 0x3e520), loads glenzb.png (0x33a80 -> 0x34340); render 0x2f540: flash value
  0.5^(k(t - cue)) (pow 0x50c00) and a brightness term, then five gradient palettes (0x50380) blended into the 256-entry palette,
  glenzb expanded through it (0x3aa20), camera from Ry/Rx/translate + inverse 0x44180, then the 3D scene: 0x3d000 (transform), 0x3ee30,
  0x43f80, 0x3ea80 (depth sort + face draw through the draw classes). Porting it needs the 3DS loader and the face classes: the main
  engine of the remaining parts (slots 5, 6, 9, 11, 13 also use .3ds files), so it is the next big step.
- **3DS reader started** (`web/js/three/load3ds.js`). It covers the chunk part of the loader 0x42a00: walker 0x42b20, handler table
  at 0x17f7f8c. It reads the meshes (0x4110 vertices, 0x4120 faces, 0x4160 local axes) and the keyframer (0xb008 range; 0xb002
  nodes with id, name, pivot, and position/rotation/scale tracks with spline flags). objekkt.3ds holds one mesh, Hedra01, with
  144 vertices, 284 faces (all flags 3, no smoothing or material chunks), local axes = a 90-degree rotation about X plus an origin
  of 0.001, and one node with a single key per track over frames 0-20.
  Check: `node tools/load3ds_check.mjs` compares against the oracle's mesh object 0x782ad8 (stored by load 0x2f390). Vertex count,
  face count, and every face's 3 vertex indices (resolved through the record pointers) match: 0 differing.
  Not yet checked: the baked vertex positions (they differ from raw (x, -y, z) by up to 1.0e-3, because the bake 0x3dcb0 applies
  the pivot and the inverse local axes with matrix helpers 0x43ef0/0x44260/0x43df0/0x44070 at PC24, then computes per-vertex
  normals and face planes) and the keyframer tracks (not compared with the oracle's node objects). Next: port 0x3dcb0.

## Session 21: the mesh bake (objekkt.3ds as the demo holds it after load)
- **Axis swap**: the 3DS handlers store every file vector as (x, z, y): vertices (0x42cb0 pushes x, z, y to 0x3b340), the pivot
  (0x43270), and the 0x4160 axes through the index table [0, 2, 1, 3] at 0x10709c (rows and columns swapped).
- **Bake 0x3dcb0** (`web/js/three/mesh.js bakeMesh`): R = rotation part of the axes matrix (0x43ef0), B = R transposed (0x44260),
  C = R*B (0x43b50), S = scale(1/C[0], 1/C[5], 1/C[10]) (0x44070), bake = ((translate(-origin) * B) * S) * translate(-pivot), stored
  at mesh +0x78, then every vertex * bake (0x3ae50). Then face planes 0x3af80 (n = (v1-v0) x (v2-v0) as written, normalised, d = n.v0;
  face +0x40), weld 0x3dbd0 (eps 0: rings of coincident vertices through +0x64), adjacency 0x3d8d0 (vertex face lists +0x5c/+0x60,
  edge neighbours face +0x58: the last common face), normals 0x3d000 with flags 3 (face +0x10, vertex +0x20).
- **Precision**: 0x3d000 starts with `finit` (CW 0x37f: 64-bit, nearest), so the load-time code does not run at the captured run's
  CW 0. Normals are computed with fpu64.js pairs; the other steps use plain doubles (`fpu53.js`) because matrix.js takes numbers:
  0 differing here, but doubles are a stand-in for the 64-bit model. With fpu24.js, 48/432 coordinates and the bake's m[13] are 1 ulp off.
- **Check** `node tools/load3ds_check.mjs` (and `782adc`, the second objekkt.3ds copy) against the oracle's start snapshot, which is
  taken after all loads: counts + all face indices 0 differing; axes + bake matrices 0/32 floats; positions 0/432; face planes
  0/1136; rings + vertex face lists + edge neighbours 0/1992; face and vertex normals 0/1284. objekkt.3ds has no coincident
  vertices, so the weld only makes one-vertex rings: the merge path is not exercised by this mesh. The keyframer tracks are parsed
  but not compared with the oracle's node objects.
- Each step was committed and pushed: 9679c23, 551f541, and this one. Pages deploys succeeded. `port_test 1 1289` was re-run before
  each commit: 417 + 632 + 240 exact.
- Pushing over ssh hangs from this machine (port 22). Pushes went over HTTPS with gh as the credential helper:
  `git -c credential.helper= -c credential.helper='!gh auth git-credential' push https://github.com/kassoulet/kkowboy_by_blasphemy.git HEAD:main`.
- Next for slot 3: the per-frame engine. 0x3d000 again (on transformed vertices?), 0x3ee30, 0x43f80, the sort/draw 0x3ea80 and the
  face draw classes (fldcw 0xb3f: fpu64.js with RC up), the keyframer evaluation, then the scene body 0x2f540.

## Session 22: slot 3 per-frame engine, first pieces (render 0x2f540)
- **Render structure** (0x2f540): local time tl = t - t0 (double), five gradients into the layer palettes, glenzb expanded (0x3aa20),
  camera C = (rotateX(tl*0.003) * rotateY(tl*0.0091)) * translate(30, -10, 75), light = (0, 0, 1) * transpose3(0x44180(C)). Then
  8 layers, i = 0..7:
  1. Breathing: mesh 0x782adc = 0x782ad8 * ((|v| - 100) * s_i + 100) / |v|, with s_i = f32(sin(tl*0.02 - 0.4 i) * 0.3 + 2.2).
  2. 0x3d000 with flags 1 (face normals): its finit switches to CW 0x37f (round to nearest).
  3. 0x3ee30 -> 0x3d620 per mesh: keyframer local matrix (0x3b740), flat colour per face (face +0x50).
  4. View V = scale(0.8^i) * C, then the scene draw 0x3ea80 (projection set-up, then 0x423f0, 0x4a870, 0x3ec80 / 0x3ed70, 0x3fca0,
     and the face drawers, whose fldcw 0xb3f sets round-up again).
- **Rounding modes observed per step.**
  - Breathing and the camera run at round-up (CW 0xb3f, left by the previous layer's or frame's faces).
  - 0x3d000 and everything after it up to the first face drawn run at round to nearest.
  - Frame 1290's start (tl, camera) still runs at the captured run's CW 0 (24-bit; fpu24.js + matrix.js); its layer 7 already runs
    at round-up.
  - Checked by flipping the mode: breathing with rc 0 gives 10/10 frames differing; camera with rc 0 gives 50/50.
- **Ported** (`web/js/scenes/glenz.js`, `web/js/three/matrix64.js`: the matrix ops on fpu64 pairs, stored by rc): vertexLengths,
  localTime, layerScale, breathe, camera (+ camera24 for frame 1290), layerScales, layerView, projection, screenCentre.
- **Check** `node tools/glenz_check.mjs 1290 1585`. The oracle can only be read between frames, so each step is checked on the
  state layer 7 leaves:
  - vertex lengths (+0x40): 0/144;
  - breathing positions: 296/296 frames;
  - face normals: 296/296;
  - scene +0x40 (view), scene +0x80 (view * scale(sx, sy, 1), sx/sy read from the scene object), mesh +0xf8 and +0x138, centre
    0x17e3cac/b0 (255.5, 127.5): 296/296.
  Layers 0-6 are not observable this way. The mesh's local matrix +0xb8 (keyframer 0x3b740: tracks 0x40dc0/0x41040/0x419a0, about
  740 lines) is read from memory, not computed.
- Commits, each pushed with Pages OK: 9771d52 (breathing), 5d54531 (normals/camera/view), 7748a92 (projection set-up).
- **Next**:
  - keyframer 0x3b740;
  - light vector (0x44180) and face colours 0x3d620 (acos = pi/2 (80-bit) - atan2(x, sqrt(1-x^2)), index fistp at round to nearest
    & 0xff into the layer palette);
  - layer palettes (gradients 0x50380, 0x368f0);
  - glenzb background 0x3aa20;
  - the scene draw internals and face drawers (0x44320-0x49720);
  - then wire slot 3 into demo.js and port_test.
- Addendum: 0x44180 is not a general inverse. It scales the first three columns to unit length: M * scale(1/|col j|), lengths
  computed by 0x440f0/0x44120/0x44150, 1/len stored as float32. Ported as `matrix64.js normaliseColumns`.
  The shading rotation 0x17e3d18 = rotation part of normaliseColumns(mesh +0xb8) at round to nearest: 296/296 frames exact.
  On this pure rotation the check cannot tell M*S from S*M; column order is taken from the code's length sums.
- Addendum 2: flat shading 0x3d620 ported as `glenz.js shadeIndex`.
  - Light = the z column of normaliseColumns(C).
  - Face normal turned by the shading rotation (0x3aec0 = transform).
  - d = n.L clamped to [-1, 1].
  - Watcom acos 0x59ce2 = pi/2 (80-bit) - atan2(d, sqrt(1 - d^2)).
  - Index = fistp(128 - (pi/2 - acos d) * 126 * 2/pi) & 0xff.
  The layer palette is freed by frame end, so `glenz_check` only tests that the index determines the colour (face +0x50).
  Result: 295/295 frames consistent, about 103 distinct indices among 284 faces. Shifting the light's time by 3 breaks it (0/30).
  Round to nearest instead of up also passes (295/295), so the check cannot see 1-ulp errors. That needs the palettes (next).

## Session 23: slot 3 rendering, frames 1-1585 exact chained
- Keyframer: `web/js/three/keyframer.js` (single-key tracks: quaternion from angle/axis, 0x44920 matrix in the code's operation order,
  local = R * S(sx, sz, sy) * T(px, pz, py) at round to nearest). `glenz_check` compares it with mesh +0xb8: 296/296 (Object.is).
- Flash state (setup 0x2f4b0, event 0x2faf0) as `GlenzState`; brightness w = (base + (t - fadeTime) * fadeRate) + flashAmp *
  0.5^((t - flashTime) * flashRate) (Watcom pow, exp path), the three gradients (0x50380 / 0x368f0) and the per-layer 256-entry palette
  (`layerColours`, `layerPalette`). Face colours (face +0x50 of layer 7) exact 295/295 frames (1290 skipped in that check); at t+1 180
  frames differ, so the check has teeth; RCP=0 (palette maths at round to nearest) also passes: the palette rounding mode is not observed.
- Background 0x3aa20: glenzb.png expanded through its PLTE (R<<16|G<<8|B, no mask); 0/131072 index bytes and 0/768 palette bytes
  differ from the oracle's picture object.
- Per layer, after 0x3d000: 0x3bc10 camera space (v * mesh +0x138), 0x3ce50 perspective (x = 256*x*(1/z) + 255.5, y = 127.5 -
  128*y*(1/z)), back-face test 0x3c2d9 (n = b x a in float32, dropped when n.v0 < 0), all exact on layer 7 (296/296; face list
  equal in content and order). Sort mode of this scene is 0: faces are drawn in face order straight from 0x3cfc0 through
  scene +0xc0 = 0x3ed60 (the depth bucket insert 0x3ed00 / walk 0x3ed70 and face depth 0x3cf50 are not used here, not ported).
- Clipper 0x3c3e3 for front faces with some vertex outside |x| <= z, |y| <= z (flags 0x3bd70; no near plane): Sutherland-Hodgman,
  planes 1, 2, 4, 8, new points by 0x3bdc0 (p = f32(f32(f32(1-t)*a) + f32(f32(t)*b)), t a double). Faces whose vertices all share an
  outside flag are dropped. Layers 0-2 clip on every frame of the scene, layer 3 on 27 frames, layers 4-7 never.
- Drawer 0x45500 (fldcw 0xb3f): flat polygon, saturating add of (pixel & 0xfefeff) + colour, two edge walkers from the top vertex,
  x = (ceil(ya) - ya) * slope + xa then += slope, float32 stores, spans [ceil(xl), ceil(xr)). Ported as `drawFlat`.
- Found with a face log (hook on the oracle's indirect calls, R.H.ind at 0x45500, reading the face's points and colour): every draw
  differed by ~1e-4 because the frame time was wrong. From slot 3's first face drawer on, the clock 0x1de70 runs at CW 0xb3f: t =
  count * 100 / 70 at 64-bit precision rounded up, kept as a double (5252.857142857143, not the float32 5252.85693359375).
  `timeline.js clock64`. Frame 1290's time and the slot's t0 (5241.4287109375) still come from the 24-bit clock.
- `node tools/glenz_frame_check.mjs 1290 1585` (whole frames, flash state from the oracle's part object): 296/296 exact, ~10 ms/frame.
- Wiring: `GlenzScene` is slot 3 in demo.js (assets objekkt.3ds bytes + glenzb.png), slot 3 cue counts (0xa18 3747, 0xa1c 3769, 0xa2a
  3848, 0xb0a 4027, 0xb18 4105, 0xb1c 4128, 0xb2a 4206, 0xb30 4240; 0xa0a is the start position, its 0.8 is reset by setup), slot 4
  start count 4387 (t0 6267.142857142858), and the runner switches to clock64 after slot 3 renders. With the cues delivered at
  "count <= frame start count", frames 1469 and 1511 differed: 0xb18 (4105) and 0xb2a (4206) equal those frames' start counts and the
  oracle's part object only shows them after the next frame starts. Rule changed to "count < frame start count"; the 7 other cues or
  starts that sit exactly on a frame start (slots 1-3) draw the same either way, so slots 0-2 do not decide it. A fit, not derived.
- `node tools/port_test.mjs 1 1585`: slots 0-3 = 417/417, 632/632, 240/240, 296/296 exact chained; timing 0 differing; 6.7 ms/frame.
- Commits: d4d43d5 keyframer, 593b4ac palettes/colours, 99ce06f background, 3317f05 camera space, ce9d2d9 perspective, 0cdd0c8
  back faces, 8343000 clipper + drawer + GlenzScene, f953305 wiring.
- Next: slot 4 (render 0x2cd20, frames 1586-...).

## Session 24 (2026-12-23): slot 4 (amokk) finished, frames 1-1930 exact chained
- **Why the previous session crashed**: `amokk_drawer_check.mjs` kept a copy of the 786 KB back buffer per drawer call (thousands per
  frame): 16 GB of typed arrays (outside the V8 heap, so --max-old-space-size does not stop it), global OOM, the terminal's whole scope
  killed. It now keeps one buffer (270 MB peak). Run node tools through `tools/capped.sh` (systemd scope, MEMCAP, no swap).
- Render 0x2cd20: buffer 0x10bc78 (512x384) cleared, the current circ00N0.png (N = cue counter mod 8, copied by 0x34610 at the cue)
  expanded by 0x3aa20 into 0x10bc7c = its rows 64-319, then the three boxes sorted together. Light = z column of the camera with
  normalised columns, at round to nearest (after 0x3d000's finit), Box02 shaded by 0x3d620 with the palette built at load
  (gradients black / (50,70,50) / (80,80,80)). Texture of Box01/Box03 = cldsmap2.png through the 0x39d40 level table at 0.4.
- Clipped polygons: 0x3bdc0 also cuts u, v (+0x38/+0x3c), same formula as the position.
- Flip border: 0x1d3d0 blanks the border of the 512x384 buffer, so on screen only columns 0 and 511 (rows 64 and 319 stay).
- Drawer 0x483e0: `sbb dl,dl` runs twice (blue, then red), so the low byte of the u fraction is the RED carry mask. With the blue mask
  exactly one pixel of the 345 frames was wrong (frame 1653).
- Cue counts measured with `tools/slot_events.mjs` (15 cues 0xc14-0xe04; 0xe0a is the end position, slot 5 starts at count 5103).
- Results: `port_test 1 1930` 417 + 632 + 240 + 296 + 345 exact, timing 0 differing, oracle vs golden 0 differing;
  `amokk_order_check` 345/345; `amokk_drawer_check` 1586, 1600, 1653, 1700, 1800: 0 differing.

## Session 24, continued: slot 5 (thingie3.3ds) finished, frames 1-2153 exact
- Render 0x2ec90 on 0x10bc7c (512x256). coloursp.png indices copied, 3 x clrtext.png (12x6246) subtracted by 0x38550 at x = 10, 22, 34,
  y = trunc(tl*speed + 256 - 6246 + offset), speeds 0.7 / 0.8 / 0.6; offsets part +0x2c/+0x30/+0x34 = trunc(rand*0.15259+100), generator
  seeded from the clock at load (0x50bd0 ^ 0xbde2a4): 4548, 1389, 2720 in the captured run (data in the port).
- Camera: (rotY(tl*0.003) * rotX(tl*0.012)) * translate(tl*0.38 - 60, 0, 160). Cue 0xf0a (count 5214, the only one): the current matrix
  is kept (+0x78), then ((rotation(kept) * rotY(-0.003 dt)) * rotX(0.012 dt)) * translate(tl*0.27 - 60, 0, 160), flash amp 0.4 rate 0.018.
- Vertices 0x2e870: v * (pow(|v|/99, s) * 99 / |v|), s = f32(flash + sin(tl*0.03)*0.7 + 0.8), at round up, before 0x3d000.
- Hedra01 (class two-sided flag +0xb): wire drawer 0x45030, face +0x54 = edge mask (bit c = edge c -> c+1), made at load by 0x3d3b0:
  edge drawn when it has no neighbour, or a neighbour later in the list with cos(planes) as float32 < 1. 2592/2592 masks equal.
  The clipper gives the kept point and the cut point the bit of the edge being walked.
- Line 0x49950 -> 0x498c0 (0x107244): clip to 1..W-2 / 1..H-2, longer axis, 0.32 minor fraction, two pixels per step darkened by the
  table 0x49720 (0.3 per channel). Bounds registers: esi = H until the axes are swapped, then W (swapping them drops steep lines
  with x > 254). The drawer keeps the rounding mode it finds: nearest until the first flat face of the frame, then up.
- Checks: `slot_frame_check` 1931-2153 223/223; `thingie_check` every 11th frame, all stages 0 differing; `port_par.mjs` all slots.
- `Demo.startAt(slot)`; `port_par.mjs` cuts at slot starts with a noise-filled surface: 27 s for frames 1-2153.
- Next: slot 6 (render 0x2bc50, frames 2154-2543): metaballs, 4 balls on a 26^3 grid, polygonised by 0x2a780 / 0x2af00.

## Session 24, continued: slot 6 (metaballs) finished, frames 1-2543 exact
- Render 0x2bc50, setup 0x2bbc0, event 0x2c410, load 0x2ba60. Field 26^3 (f32, 0x745a20), base + sum (1-d)^4 (1 + depth*ripple) with
  d = |2(p-ball)|^2, a ball dropped as soon as the partial sum passes 1; ripple 0x756cc0 = (cos 19x + cos 19y + cos 19z)/3 at round to
  nearest (load time). base = 0.2f - 0.3, depth = 0.6f + 0.4, ball path amplitude 0.2f + 0.3, f = the 0.5^(rate dt) flash.
- Marching squares 0x2b210 on slices of constant l then constant j (the third loop, constant i, has an empty range); case table 0x1061f8;
  two passes: link the segments through the shared edge points, then draw each with Catmull-Rom tangents (0x2af00) rescaled to the
  chord; level = LOG[trunc(14400/z^2 * length)].
- Curve tables 0x35880 and segment 0x361f0 at CW 0xb3f: `curve64.js`. The magic-number conversion works at 64 bits, round up = ceil.
- Captions kkbtop/kkbbot.png: the files already hold premultiplied colours, the loader stores them as they are (32 edge pixels each differ
  if multiplied again). Blend 0x37588: dst*(255-a) packed, + 1.5*2^60, rounded up: blue up, green and red down.
- Cues: the event handler gets every music row; the slice window moves by one per row (0x1128-0x1139 out, 0x113b-0x1227 in, 0x1238- out).
  `tools/slot_cues.mjs` lists them (0x100b-0x130f, 197 rows); `timeline.js rows()` = floor(5578.6 + 5.6 i), offset fitted, 197/197 equal.
  All 197 reach the part on the first frame whose start count is > the cue count (>= fits only 133): confirms the slot 3 rule.
- Results: `slot_frame_check` 2154-2543 390/390; `port_par` all slots exact (35 s); `port_test 1 2543` uninterrupted, 0 differing (76 s).
- Next: slot 7 (render 0x211e0, event 0x22010, frames 2544-): a 64x33 grid of 3D points (0x10ec70) moved by sines, a tube-like texture
  coordinate per point, drawn as 8x8 blocks from an 8-bit texture written with scrolling text, over a cycling background (0x10caf0).

## Session 24, continued: slot 7 (rippling cloth with scrolling names) finished, frames 1-3337 exact
- Correction to the line above: the picture is not a tunnel; 64x33 grid, x fixed (-16000 + 500 i), y (from -8000 + 500 j) += 170 sin(...)
  every frame (accumulates: a seek must replay), z = 2500 sin(rings round a moving centre). `scenes/cloth.js` has the formulas.
- Scroll T = trunc(9 dt + extra); extra += push, push-- each frame; cues 0x1312.. set push (35-45) and the nearness 0x585e90 = 10000
  (+300 per frame back to 16000); every row after 0x161f adds 2 to push. One text column of font.png (3165x142, stride 0xc5d) per
  scroll unit into a 1024-column ring (rows 40-179). String at 0x1017ad (387 characters; checked equal in the port).
- Angle about the view axis: 3.1415 + 0.5 sin(T 3.1415/3600), computed at the end of a frame for the next one.
- 8x8 blocks (59x31), u, v, shade in 24.8 interpolated by >>3; texel 255 = transparent; lightness = table 0x2cdf58 = clamp(shade -
  texel - 1), pixel moved towards white. Captions blended by 0x1ffe0 -> 0x37588 as in slot 6.
- Cues: `slot_cues` 2544-3337: 313 rows 0x1311-0x1809, all equal to the formula fitted on slot 6 (510/510 in total).
- Results: `cloth_check` 0 differing on 794 frames; `port_par` slots 0-7 exact, timing 0, golden 0 (38 s).
- Next: slot 8 (vtable 0x1056b4: load 0x1daf0, prepare 0x1e600, setup 0x1eac0, render 0x1eb10, event 0x1ec80), a 3DS scene of the slot 3
  engine drawn in two passes (0x3ea40 selects the pass, 0x3ebc0 renders), a picture added by 0x372c0, fade out from cue 0x1934 (0x39f00).

## Session 24, continued: slot 8, the animation of soejler.3ds (frames 3338-3795)
- Time in the file: f32((t - t0 + 1500) * 0.075), file frames 0-250. Camera01 with position (17 keys), target (7), roll (6); Arc01 / Arc04
  with 251 position and 13 rotation keys; the other ten objects have one key. All TCB and ease values are 0 in this file: the
  tension / continuity / bias terms are transcribed but only checked at 0, ease (0x3ff60) is not ported (throws).
- `three/tracks.js`: tangents 0x404c0 (inner), 0x40640 / 0x40710 (first / last key), Hermite 0x40dc0 / 0x412c0; rotations 0x41490 (keys are
  relative: q = key * previous) and 0x419a0 (De Casteljau with slerp 0x44d60); view 0x3fca0 = translate(-p) * Ry * Rx * Rz.
- Two errors of the slot 3 `keyframer.js`, invisible with unit scale and those angles, found here: the axis is multiplied by the
  unrounded sine (0x44a40), and the local matrix is (scale * rotation) * translation, not rotation * scale. Slots 3-5 stay exact.
- acos (0x59ce2) uses the 80-bit constant 0x108ac0 = pi/2 cut to 53 bits.
- Results: `tracks_check` 3338-3795 0 differing (view and matrices bit for bit).
- Left for slot 8: geometry with environment coordinates (0x3b5c0), perspective-correct coordinates (0x3cec0), sort mode 1 (0x3ed00) over
  two scene passes (tag01 and gulv01 alone, then the rest), drawers 0x451a0 (flat fill, runs of `fistp` rounding), 0x48310 -> 0x47420 (mip-
  mapped, perspective-correct every 8x8 block, texture = mip chain 0x33f50) and 0x466f0 (ported in slot 4), gradients and flat shading
  of 0x1e600, picture pillds4.png (0x372c0, bottom right), fade from cue 0x1934.

## Session 24, end: slot 8 drawn (frames 3338-3795, 458/458 exact)
- `scenes/soejler.js`: geometry at round up throughout (no finit in this part), depth scale f32(4096 / 5000) = 0.81920004 (rounded up: with
  0.8192 rounded to nearest, 2 frames of 3338-3566 had another draw order), two passes, flat fill 0x451a0, mip chain 0x33f50 and level
  choice 0x48310, perspective mapper 0x47420 (planes of w, uw, vw from the largest of the polygon's triangles, exact at the corners of
  8-pixel blocks, bilinear inside; area < 4: affine mapper 0x46210 with mask, shift and level offset). w = f32(0.1 * 65535) / z.
- File texture coordinates are stored as u * 255 and 255 - v * 255.
- The surface is never cleared: on 5 frames (3452, 3523, 3568, 3588, 3604) one pixel lies between two polygons and keeps the previous
  frame's colour. Clearing it was the last difference.
- 0x372c0 (pillds4.png) skips transparent pixels; the picture drawer of slots 6 and 7 does not (background * 255 / 256).
- Cue 0x1934 at count 9033 (row formula and part object agree); slot 9 starts at count 9159, first frame 3796, render 0x28530 (measured).
- Checks: `port_par` slots 0-8 all exact; `soejler_check` 3338-3795 464185 draws, 0 differing. Speed about 27 ms/frame in node with
  other checks running.

- Uninterrupted `port_test 1 3795`: slots 0-8 all exact, timing 0, golden 0 (113 s, 11.6 ms/frame, other checks running for part of it).

## Session 24, slot 9: state (frames 3796-4146, slot 10 starts at count 9875, frame 4147, render 0x2d960)
- Part 0x105744: load 0x279d0, setup 0x27fb0, render 0x28530, event 0x28a30. `scenes/rings.js`, `tools/rings_check.mjs` 351/351.
- Ring table 0x741a48, 20 x 0x60 bytes: mesh, from +4, vFrom +0xc, to +0x14, vTo +0x1c, last time +0x24, inner +0x2c, outer +0x34, 7.0 +0x3c,
  height +0x44. Setup 0x27450: srand(time ^ 0x5ddfd14), 8 rand() per ring. The captured run's seed is 0x3698ea64 (generator state of frame
  3796 stepped back 160 times). Then 10 x 0x276a0.
- Event: rows 02, 0a, 12, ... 3a of patterns 1a-1c toggle word rand() % 4 (after one discarded rand()); rows 1a0a, 1a2a, 1b0a, 1b2a also run
  10 x (0x276a0, 0x27620). Cue counts follow the row formula.
- Rounding: setup and frame 3796 run at round to nearest (also the clock read of that frame), the later frames at round up. A chained run
  needs this in demo.js when the part is wired in.
- Segment mesh 0x26830 ported (`segmentMesh`): `rings_check` 0 differing on 1,014,680 vertices. The span is f32(f32(to) - f32(from)): with the
  unrounded `to` positions were off by an ulp or so.
- Rings drawn (`ringDrawList`, `drawShaded`, `tools/rings_draw_check.mjs`): 135339 draws on 351 frames, 0 differing in order, points, shades, pixels.
  - Sort depth is not the camera distance: 0x28860 stores trunc(highest z of the face's points + the object's z) in face +0x2c (sort mode 2).
  - Clipped points: brightness +0x48 = f32(d(1 - t) * a + t * b), t and 1 - t doubles (0x3c159), unlike the other fields (float32 products).
  - Palettes are masked with 0xfefeff on 255 of the 256 entries (0x368f0 called with 0xff).
- Left: grid object 0x7421c8 (faces drawn by 0x26400, about 550 draws in frame 3796), wire figure (made in 0x279d0, 11 x 50 points),
  drawers 0x45900 (Gouraud) and 0x45030 with line routine 0x49830, wire edge depths (0x28860), camera 0x28585-0x28700, words with 0x372c0
  at opacity < 1 (0x37702, 64-bit model).

## Session 25 (2026-12-24): slot 9 finished, frames 1-4146 exact
- The "grid" 0x7421c8 is a tube: 12 circles of 50 points (radius 10, z 60..300 by 24, then 800), 550 straight Hermite segments (0x26400 -> 0x361f0)
  joining each point to the next circle; brightness LOG[trunc(1.6 * length)] at both ends, palette black to white.
- The "wire figure" 0x7421d0 is a full-turn segment (radii 10 / 200, 800 high, at z 60, flags 0xe = no inner wall), two-sided (no back-face test).
  Edges 0x3d3b0(-1): each edge once, by the first of its two faces after a weld at 0.001. Drawn by 0x45030 with the additive line 0x49830.
- Everything in the part is sorted by its place along the axis, not by camera distance: tube lines too (0x266d0 averages the points' LOCAL z).
  Order inside a depth: tube, cylinder, rings 0-19. With camera depth for the lines instead, the draw order differed from the oracle (586 differences in the comparison run).
- setup 0x27fb0 (curve tables, line table at 0.5, palette) and everything in frame 3796 before the first ring face run at round to nearest:
  `Curves64.rounding`; the fixed-point trick rounds to nearest twice there (register, then double). The clock of that frame too (`resetsFpu`).
- Words spiral1-4.png at (42 + 96 i, 58): opacity 1 -> 0x37588, else 0x37702 with weights trunc(i a + (1 - a) 255) and colours trunc(c a).
- `Demo.time` = clock given to render; port_test / port_par compare it with the oracle's argument (no rule about which clock in the tools any more).

## Session 26 (2026-12-24): slot 10 (render 0x2d960, "hair.3ds"), frames 4147-4839 exact
- `web/js/scenes/hair.js`. No finit anywhere in the part: 64-bit, round up throughout (`shadeIndex` / `acos80` got a rounding argument; slots 3-8 keep 0).
- File time f32((tl + 150) * 0.26); camera and "Hair" node animated (one position key per frame), the rest static. Scale 1.015625 x 2.03125, far 5000,
  faces sorted by the mean z of their first three points; the hair item is inserted first (scene object list before mesh list). The surface is never
  cleared: GeoSphere0, seen from inside, covers it (port_par starts the slot on noise).
- Hairs 0x31be0 / 0x31cb0 / 0x321e0: 486 records of 0x60 bytes, one per vertex. Per frame: skin = root * M, lift = 30 * (normal * rot M),
  force = 0.00035687 * (skin + lift - tip) - 0.00020494 * speed, speed += dt * force, tip += dt * speed, tip pulled back to 30 from the skin.
  M = rotZ(a1) * rotX(a2) * node. Drawn as Hermite curves (z clamped to 12, brightness LOG[trunc(512000 * 256 / z^3)] at the skin, 0 at the tip).
- Cues: 0x1d0a (count 10232), 0x1e0a (10590) set the two spins; 0x1e00 (10534) moves the hair's sort depth from z - 22 to z.
  All 191 cues of the slot follow the `rows` formula. Slot 11 starts at count 10950.
- Flare 0x352a0: oraflare.png, additive, scale z * 0.018 texels per pixel, 16.16 steps rounded up, no filtering.
- Tube faces 0x45090: subtractive lines 0x498c0 and additive fill 0x45500, fill first when the winding is positive. Edge masks 0x3d3b0(-0.02): the lower
  numbered face of each pair draws the edge.

## Session 27 (2026-12-24): slots 11 and 12, all 13 parts ported, frames 1-5818 exact
- **Slot 12** (`web/js/scenes/slidein.js`, render 0x1e050, frames 5149-5818, start count 12386): 68 meshes of slidein.3ds, drawer 0x45500 (flat, additive),
  front faces, file order (sort mode 0), scale 0.859375 x 1.71875, over endscr.png. File time f32(tl * 0.5); view = camera * translate(0, 0, f32(tl * 0.33 - 60));
  brightness clamp(1.2 - 0.001 tl). Colours (21,128,181), and (220,118,18) for tube07-43 + cylinder01. The second pass is multiplied by +0x3c = 0
  and never draws; cue 0x250a only sets its turning speed.
- The script entry ends at music position 0x2610, reached at frame 5816; after frame 5818 the main loop leaves the script (the oracle stops there).
- Frame 5552 has 0 ticks in the golden's schedule; the recompile borrows one. `timeline.js` counts at least one tick per frame.
- **Slot 11** (`web/js/scenes/tunnel.js`, render 0x222e0, tunnel 0x252a0, frames 4840-5148, start count 10950; cues 0x200a / 0x210a = credits on / off):
  tube of 400 rings x 11 points (0x24910, made at round to nearest), its path a sum of two sines per axis; the camera sits on the path, looks one ring ahead,
  roll = path difference / 86. 1760 faces per frame, sorted by mean z with quicksort 0x22590.
  - The sort runs over n + 160 + b08 entries, more than were filled: left-overs of earlier frames are sorted and drawn too. Port keeps the arrays.
  - Clipping against x = z, x = -z, y = z, y = -z in that order; there is no near plane. Points of clipped faces are projected in place, so later faces see them.
  - Smear 0x31470: in place, from the centre outwards, 15/16 of the picture enlarged by 1 / 0.9766 + 1/16 of the old pixel; blue rounded up.
  - The surface is the part's own (0x1718ec0) and never cleared. It overlaps the screen surface (0x173b6c0): 0x22800 bytes = 69 rows before it, so it starts
    as 69 black rows, then rows 0-186 of slot 10's last picture. It shows in frames 4840-4843; without the shift these four differ (896, 388, 39, 2 pixels).
  - Credits use the drawer that also blends transparent pixels (d * 255 / 256), like slots 6 and 7: with it skipped, 74 of 309 frames differed.
- `amokk.js fixed`: frame 4939 differed by 2 pixels before the smear (760 after): a sliver of area 6 has corner values beyond 2^19, where value + 1.5 * 2^20 changes
  exponent and the stored double's dwords are no longer integer / fraction. Now read from the real double in that case; all slots rerun.
- Checks on the final code: `port_par` 5818/5818 frames, timing 0, golden 0; `port_test 1 5818` (one chain) the same; `tunnel_check` 0 differing on 309 frames.
- Left: put the port in the player (worker, seek; a jump to slot 11 has to start at slot 10, slot 10's hair needs a replay from its start), browser test,
  speed of slot 11 (35-45 ms/frame in node run alone, with other jobs on the machine), script counts from the XM, then the cut-over.

## Session 28 (2026-12-24): the port in the player, cut-over
- `web/js/worker.js` + `web/main.js`: two workers, clock = libopenmpt. The recompile, its snapshot and checkpoints moved from `web/` to `re/oracle/recompile` (oracle default DIR); the
  old player is in the history (`web/main.js` at 522a7b3). Assets: `web/assets/kkowboy.dat` (copy of KKOWBOY.DAT) through `web/js/assets.js`, the same loader in node (`tools/assets.mjs`).
- Clock: 885 cues, count / 70 - libopenmpt row time in 0.0819-0.0933 s (rows from the system libopenmpt in 1 ms blocks). The old player's 1.6 s offset was the same thing (118 ticks later).
- What a frame needs from the ones before (needed for seeking), measured, not assumed:
  - Six spot checks per slot said slots 1-4, 6, 8, 12 are functions of the time; the dense test then found slot 3's `first` flag (camera precision) and 12 frames of slot 8 with gaps.
  - Slot 11: noise put on the surface before frame r is gone at frame e(r) = r + 4 to r + 13, except r in 4940-4969 (gone at 4968-4970) and 5092-5127 (gone at
    5127-5129): the tube leaves an edge uncovered there. `TunnelScene.warmUp` = 12, or back to before the stretch.
- **Firefox hang**: the page froze for good (CPU idle) shortly after Play in 3 test runs. Suspect: `AudioContext.outputLatency`, read by the clock on every refresh. First guess, "only while
  the stream starts": reading it once, a second after the first sound, still hung (the 45/45 loads that seemed to prove it left each page before that read). Not reading it at all: 60/60
  loads with 1.5 s of play each. The mechanism inside Firefox was not looked at.
- One worker in Firefox was too slow for slots 4 and 8 while other jobs ran (about twice node's time); two keep up.
- Checks after the move: port_par 5818/5818, timing 0, golden 0; seektest 746/746 and 5818/5818; tunnel (to 4900), rings, glenz (1290-1330), warp, cloth (2544-2600), tracks (3338-3380), thingie (every 40th
  frame) and amokk checks 0 differing from `re/oracle/recompile`; fftest all passed.

## Session 29 (2026-12-25): what moves per frame, a 70 pictures/s mode, cues from the XM
- **Frame limiter**: the flip 0x1d3d0 blanks the border, then spins at 0x1d450 until 0x10bc8c differs from its value at the last flip, i.e. until the timer callback 0x1d560 has
  run at least once. MIDAS timer: 70 Hz (rate 70000 at 0x10c9a8, PIT divisor 17045 later); its three callbacks: 0x1db40 counts (0x10c9a0), 0x1db80 -> 0x1d560. The ISR 0x4e568 has a
  retrace wait (port 0x3da) but its flag 0x17f9138 is 0 in the snapshot, and the blit has none. So: at most one picture per tick, 70/s, whatever the monitor does; slower PC = fewer.
- **What advances how** (read in the port's code, which is exact; per tick = function of the count or multiplied by the time since the last frame):

  | slot | captured pictures/s (ticks each) | per tick / cue | per picture |
  |---|---|---|---|
  | 0 sun | 17.3 (4.05) | everything | disc scale is the previous picture's (lag of one picture); radii of points off screen keep the last picture's |
  | 1 purple, 2 warp, 3 glenz, 4 amokk, 6 blob, 12 slidein | 39.3, 22.7, 28.9, 33.7, 24.7, 42.5 | everything | nothing |
  | 5 thingie | 33.1 | everything | at cue 0xf0a the turn restarts from the last picture's orientation |
  | 7 cloth | 31.6 (2.22) | scroll 9 columns per 1/100 s | background loop (10 pictures), cloth drift, zoom return (+300), scroll push (decays by 1 a picture) |
  | 8 soejler | 44.7 | everything | nothing (a few gaps show the previous picture) |
  | 9 rings | 34.3 | speeds * dt | nothing |
  | 10 hair | 45.1 | dt in the springs (Euler) and spins | step size only: spins end at 9.237 / 1.474 at 70/s, 9.214 / 1.497 captured |
  | 11 tunnel | 15.1 (4.65) | flight | one smear per picture; the position is truncated each picture (loses up to 1 unit) |

  Slot 7 replayed at other rates (follow only): 70/s: background 7.0 loops/s, extra scroll 6989; 35/s: 3.5, 8538; captured: 3.2, 9814; 10/s: 1.0, 9926. More pictures = *less* extra scroll,
  since the pushes come per music row and decay per picture. Slot 11: flight 24465 at 70/s, 25183 at 35/s, 25539 captured, 25678 at 10/s.
  These rates come from the emulator's instruction budget, not from a PC. For slots 7 and 11 no rate is "the" original's.
- **Smooth mode** `?fps=70` (`timeline.js useRate`): one picture per tick, slots 7 and 11 on their captured ticks. Reference: `re/oracle/rate_ref.mjs`, the recompile with that schedule,
  one uninterrupted run (core.mjs with suspend off needs no resume chains), 11281 pictures, 327 s; the program left the script by itself after the last one. `tools/rate_test.mjs`: hash, part and clock per picture.
  Slot 8's gap frames differ there: 24 of 716 (list by the noise test), each needs one picture before it. The default schedule and its pictures are unchanged.
  In the player it uses three workers and aims at the frame that will be current when the picture is ready (`worker.js lead`).
- **Cues from the XM**: speed 4, 125 BPM, 80 ms per row = 5.6 ticks; order 10 has E60/E62 on rows 0/1 (rows 0-1 three times), order 14 D00 on row 19 (its second D00 on row 31 is never reached).
  count = ceil(5.6 * rows + f) with f in (5.6, 5.8] gives all 873 measured cues; f is the start of the music against the counter, captured.
- **Part starts**: the start time is the clock of the frame that sees the end position (0x1d670 stores the current clock, not the ring's time), so it belongs to the schedule: computed now. The rule "a cue on
  the frame's own count arrives a frame later" of Sessions 23-24 is the comparison of ST0 (64-bit) with a double rounded up; it does not hold when count % 7 = 0 (exact quotient) nor at 24-bit precision.
- **Random values**: slot 5 seeds with time() ^ 0xbde2a4, slot 9 with time() ^ 0x5ddfd14. Both captured values follow from time() = 0x33451770 = 1997-04-04 15:00 UTC, the fixed date in `re/emucore.py`.
- **Slot 0 start state**: the only radius left (111.903, the centre) is exactly 255 * the scale of step 47 (counts 110-111); frame 0 is step 49 (115-116). Its scale is not reproduced: 0.41897821 at 24 bits,
  0.41897927 in doubles, 0.41897792 in the snapshot. The point coordinates in the snapshot fit a camera distance computed in doubles (5836 of 18432 then still differ, against 18415), so frame 0
  ran at mixed precision in the emulator; kept as a captured number, because 35 pixels of frame 1 depend on it.
- **Speed**: `fpu64.js` takes powers of two from a table and steps doubles without BigInt (32,000,080 random results equal to the old version); `drawPerspective` finds the pixels of its 8 rows first and
  skips empty blocks. Slot 11's first 120 frames in node: 44.6 -> 36.9 ms/frame (load average 3.4-3.8, one run each).
- **Checks on the final code**: port_par 5818/5818, timing 0, golden 0; rate_test 11281/11281, timing 0; seektest 5818/5818 on noise and 746/746 jumps, longest 2.5 s (3.3 s before the speed-up, other load);
  `tools/cue_check.mjs`: all 2384 positions in the ring equal `cueCount`; fftest locally and on the live URL: pictures and seeks exact, 0 console errors, but 2 to 5 of its real-time checks failed with a load
  average of 5-8 from other jobs (the version before failed 4 of them at 4.9). In one live run the music had not reached 1.5 s within 6 s of the first Play; the later ones in that run started.
  Not repeated on a quiet machine. The per-stage tools (rings_check etc.) were adapted to `startCounts` and not run again. `?fps=70` was tested locally only (before the speed-up).


## Session 30 (2026-12-26): the native rate is the only one in the player
- **Schedules** (`web/js/timeline.js`): the module starts on the native schedule, one picture per tick, slots 7 and 11 on their captured ticks; 11281 frames. `?fps=` is gone. The captured one (5818 frames) is
  reached with `useRecorded()`; the node tools that compare with the golden or the recompile import `tools/recorded.mjs`. `seektest.mjs`: `RECORDED=1`. `rate_ref.mjs` and `rate_test.mjs` lost their rate argument.
- **Fast path for x87 chains** (`web/js/round.js`): nearly all chains end in a float32 store or an integer. In plain doubles with an error bound e (summed magnitudes * 2^-50, eight roundings), the rounded value is
  certain when both ends of [v-e, v+e] round alike; otherwise NaN, and the caller runs the `fpu64.js` chain as before. For round up: R = fround(v), taken if R >= v+e, the next float32 if R < v-e. Sums of two or
  three float32 are done exactly (TwoSum), because exact results lie on a rounding boundary and would always fall through. Used in transform, multiply, project, normals, frontFaces, breathe,
  shadeIndex (acos through Math.asin, the result is a small integer), drawFlat, drawTextured, drawPerspective's blocks (3 % of the blocks take the exact path on random triangles, none of 132,720 differed), lines, metaballs, rings, curves.
  Checked against the version before with 3000 random polygons per drawer (`fillPolygon`, `drawTextured` copy/add, `drawPerspective`, `mipLevel`): 0 differing, then with all pictures of both schedules.
- One mistake on the way, found by that comparison: in the 8x8 mapper the step between pixels is that of the block's first row for all its rows; only the start values follow du's change.
- **Work the original repeats for every picture** and the port now keeps: slot 1's and slot 2's curve shapes (all but one sine per point is fixed), slot 2's grid waves (17 + 33 cosines, not 2 x 561), slot 9's sines.
  Slot 0: all operands are float32, so `Math.fround` of the double result is the 24-bit result; its replay for a jump to the end of the part went from 5.0 to 0.4 s in node.
- **Player clock**: about 52 different pictures/s reached a 61 Hz screen although none was late: the clock was set again at every report of the worklet, whose jitter is larger than the 2 ms between tick and
  refresh. Now steadied (`main.js clock`): 57-60. Three workers, up to 20 pictures ahead (was 9).
- **Slots 7 and 11 at one picture per tick** (port, follow or render; four pictures of each looked at side by side): slot 7: 1760 pictures, background 7.0 loops/s (3.2), largest height step between columns 2692 (1127), so the cloth ripples 2.4
  times as much, extra scroll 6989 (9814). Slot 11: 1434 pictures, 24414 units (25539); the streaks look the same in those four pictures (probably because the tube is drawn anew over most of the picture each time; not measured). It costs 18-24 ms a picture and every
  picture is needed, in one worker: too slow for 14.3 ms today. Not changed. Ideas, none of them done:
  - slot 11 on the native ticks: a real run of the original, can be checked with `rate_ref.mjs OUT all70`; needs the drawing about 1.5 times faster;
  - slot 7 on the native ticks: also a real run, but visibly wilder than what is shown now;
  - slot 7 at today's speed with pictures in between: the scroll and the angle and depth of the cloth are functions of the scroll, so they can go per tick (13 columns a step instead of 28), while background, height drift, zoom
    and push advance on the captured frames only. That is no run of the original; no reference exists for the pictures in between.
- **Tests**: `fftest.mjs` plays all 13 parts now, takes BIDI_PORT / HTTP_PORT, has its own profile per run, and says so when another browser holds the port (a headless Firefox of yesterday held 9341).
- **Checks on the final code** (load average 5-11 from other jobs): rate_test 11281/11281, timing 0; port_par 5818/5818, timing 0, golden 0; seektest native 11281/11281 on noise, 728/728 jumps, longest 1.9 s; captured
  5818/5818, 746/746, longest 1.6 s; fpu64_check 0 differing; perf: means 3.5-9.5 ms, slot 11 17.9; fftest all passed, 4293/4293 frames on time over all parts at load 7. Before the cut-over the player on the captured schedule was tested once more: one check
  failed (slot 10, 246 of 262 on time, load 8), seeks 29/29. Stage tools, 0 differing: `rings_check`, `warp_check`, `amokk_drawer_check 1600`, `soejler_check 3338 3340`, `cloth_check 2544 2560`; the others (tunnel, thingie, glenz, rings_draw, ...) were not run again. Not checked: the sound, Chrome, a quiet or a slow machine.


## Session 31 (2026-12-27): the lost x87 control word; slots 0-3 corrected
- **Report**: a user saw green pixels around the KKOWBOY title and did not remember them from the original. Port, recompile and golden all had them.
- **Cause**: `ck.pkl` (re/full.py) held registers and memory but not the FPU state. A new Unicorn instance starts with control word 0 (24 bits, to nearest), so everything from chunk 1700 on ran at 24 bits until slot 3's first face
  drawer loaded 0xb3f. The snapshot had no control word either and the recompile started at 0: golden and recompile agreed. "The captured CW 0" of Sessions 16-29 is this error, not the demo.
- **The word really in force**: full.py from the program's entry with `CWLOG=` (`re/cwlog.py`): 0 -> 0x37f at 0x5bb02 (fninit) -> 0x127f at 0x69f3d (Watcom start-up) -> 0x37f at 0x3d016 (finit in the normals routine 0x3d000, chunk 17,
  while the parts load); 0x37f at the end of the load and at frame 0. 0x50af0/0x50af5 set 0x1f.. for one frndint and restore. So slots 0-2 run at **64 bits, to nearest**; slot 3's first face loads 0xb3f (up), which nothing but 0x3d000's finit changes.
- **What was computed while loading was right**: the new snapshot (regs, all pages) equals the old one byte for byte. The control word is now in `snap.json` (`cw`), the FPU state in every checkpoint (`E.fpu_state`, `E.load_ck` refuses one without).
- **Slot 0's start state** is now reproduced: scale 0.41897791624069214 and the one radius 111.903 from the counts 111 and 115 alone. The mismatch noted in Session 29 was the 24 bits.
- **Starts**: slot 2 starts at frame 1051 (was 1050), slot 3 at 1291 (was 1290): at 64 bits the comparison in 0x1d670 lets a position reached at the frame's own count through only if the stored double was not rounded up.
- **New golden** `re/golden/run5`: regprobe.py, uninterrupted. regprobe passed an instruction limit to Unicorn, which then calls a hook per instruction; without it the capture is about 7 times faster (first 200 frames byte-identical).
  Its frames 1 and 2 equal the recompile, so the "uninitialised stack" artefact of the old goldens is gone (not looked into further).
- **Old goldens**: against run4 the new recompile differs in 1563 of frames 1-1585 and in none of 1586-5818. Changed per slot: 395/417, 633/633, 240/240, 295/295.
- **Port**: `fpu24.js` and `curve64.js` gone; `curve.js` takes the rounding direction; `sprite.js` blends in integers (the original's packed multiplication = blue rounded to nearest, red and green cut); sun, purple, warp rewritten;
  `timeline.js clock(count, rc)` and `reached` follow the rounding.
- One mistake on the way, found by the 70 Hz comparison only (frames 2861 and 2871, 5 and 7 pixels): point 50 of slot 2's coil sits where a cosine is 0 but for its last bits, and 42 - radius lies halfway between two float32. Those bits decide; the 64-bit model is used there.
- **Check that would have caught it**: `tools/cw_check.mjs`.
- **Checks on the final code**: port_par 5818/5818, timing 0, recompile against run5 0 differing (all frames from 1, 111 s); rate_test 11281/11281, timing 0, against a new 70 Hz reference (`rate_ref.mjs`, 724 s on a busy machine);
  seektest native 11281/11281 on noise and 728/728 jumps, recorded 5818/5818 and 746/746; perf slots 0-3: 2.2, 2.3, 3.3, 5.4 ms/frame. Stage tools, 0 differing: warp_check, glenz_check, glenz_frame_check, load3ds_check,
  fpu64_check, thingie_check 1931 1960 11, slot_frame_check 1931 1960, cloth_check 2544 2560, rings_check to 3860, rings_all_check 3796 3900, tunnel_check to 4850. Not run: port_test as one chain, rings_draw_check, the amokk and soejler tools.
  fftest: in 14 stretches of 4.5-6 s, one or more in every part, every frame that was current at a display refresh was shown at it, 4276 of 4276: 59-60 different pictures a second in the parts that run at the native rate (45 in the first stretch, which begins with a still picture). One check failed once (the text of the page read before its first refresh, in the test, not the player), passed when repeated. `--parts` and `--refs` are new, so that one run holds the browser for less than three minutes.
  Not checked: the sound, Chrome, real hardware.


## Session 32 (2026-12-27): faster jumps
- **Where the time went** (node, quiet): following the state of a whole part costs 933 ms in slot 7, 724 in slot 10, 601 in slot 11, at most 150 in all others; slot 11 adds up to 56 drawn frames at 16-20 ms. The 5.6 s at frame 10164
  seen earlier were a busy computer: the same jump takes 1.2 s in node with three processes and 1.5 s in Firefox.
- **Saved states**: `save()` / `load()` in cloth.js, hair.js, tunnel.js; `Demo.save` after a frame, `Demo.load`, and `Demo.aim` picks the nearest one. `load` runs the part's `setup` first where that makes tables (curves). A state of slot 11 holds the
  picture and is only kept when the picture is that of an unbroken run as long as `warmUp` asks for. `Demo.saveAhead` uses a second Demo with its own three parts, so the one that draws is not touched.
- **Order**: worker 0 begins with frames 248-308 of slot 11, then slots 10 and 7, then the rest of slot 11 (6.6 s in node, 74 states, 33.5 MB; array memory of the process 19 -> 59 MB including the helper's own parts and surface, which are dropped at the end).
- After a jump the other workers wait until the picture has arrived: with their work going on beside it, jumps on a new page took longer (2020 against 1503 ms, but at load 5.1 against 3.8).
- **Checks on the final code**: rate_test 11281/11281, timing 0; seektest 11281/11281 on noise, 728/728 and 731/731; port_par 5818/5818, timing 0, golden 0; with RECORDED=1 5818/5818, 746/746 and 752/752; fftest in three pieces all passed, 35/35 seeks with 0 differing bytes, longest 0.3 s,
  every frame on time in all stretches; `tools/jumptest.mjs` (new) in the README. Not checked: Chrome, a slow machine, one worker (`?workers=1`).


## Session 33 (2026-12-27): jumps to the asked time, the shared clock
- `setPos` (openmpt_module_set_position_seconds) lands on the next row: 40 ms late on average, 80 at most (a row lasts 80 ms), node, 2,010 jumps. The player waited for the module's report and moved the picture to it, so music and picture
  agreed (musictest on the old version: -3.8 to 1.8 ms) but stood after the place asked for. Now `setPosAt` and `js/playclock.js`, as in the other ports; the wait for the first report is gone.
- The module's own pattern loop (order 10, rows 0-1 three times) and break (order 14) come out of libopenmpt as in `timeline.js`: 2,456 rows, 80 ms each, exact at 48 kHz, 0.18 ms at 44.1 (blocks of 16 samples). Jumps into the loop come out in the right round.
- The end is now the clock's (196.48 s), before the module's own (196.58 s). If the module does run out first (a page in the background) it is loaded again.
- Found while testing without sound: after a jump 1.5 s into playing, frame 7341 stayed on the screen in a pause at 7427. A worker had delivered it late and `draw` took it, the newest in the queue but older than the one shown. Dropped now.
- Checks on the final code: rowtest, musictest all passed; fftest parts 0-12 passed before the last fix (every frame on time, 35/35 seeks with 0 differing bytes, longest 0.32 s), parts 4, 9 and 11 again after it; no sound (AudioContext removed): play, jump, pause, end, play again. jumptest: old and new version
  alike, side by side (1555 and 1594 ms at the moment the page is ready, load 4.3 and 5.0; its limit of 1500 fails for both, as when the saved states were made, 1502). The port's pictures are not touched. Not checked: the sound by ear, Chrome.
