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
