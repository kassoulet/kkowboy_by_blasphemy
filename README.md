# KKOWBOY (Blasphemy) - reverse engineering / web port (work in progress)

DOS demo `KKOWBOY.EXE` (PMODE/W, Watcom C++, x87, MIDAS XM player, 512x256 frames). Original pixels are not square: show **4:3**. The originals (EXE, DAT, XM, ...) are untracked and untouched.

Approach: no hand port. The unpacked image is statically recompiled to JS (`re/rc/x86js.py` -> `re/rc/js/kk.gen.mjs`, git-ignored, regenerate with `re/rc/gen.sh`) on a flat-memory x87 runtime (`re/rc/js/x86rt.mjs`, `libm.mjs`). The result is compared with "golden" frames captured from the original under Unicorn (`re/golden/run2`, git-ignored). Long-form log: `re/NOTES.md`.

## What is bit-exact (512x256 LFB window vs Unicorn golden, `node re/rc/run.mjs /tmp/kk/s/k0 re/golden/run2 N`)

| frames | status |
|---|---|
| 3 .. 1468, 1470 .. 1510, 1512 .. 1584 | **exact** (0 differing bytes), 1581 frames |
| 1, 2 | differ (~100 k bytes): emulator artefact (uninitialised stack read), not reproduced |
| 1469, 1511 | differ: ISR-vs-render race, see below |
| 1585 .. | **differ** (frame 1585 in 390 k bytes, then 30-40 k bytes per frame). Cause not confirmed |
| 1585 .. 4160 | the run completes through frame 4160 (new entries, int21 2a/2c, fldpi added) but no frame from 1585 on matches golden (2576 differing frames out of 4160) |
| 4161 .. 5819 | **not verified**: `run.mjs ... 5818` did not finish within ~20 min (hang or very slow; not diagnosed) |

So: the first ~1585 of 5820 golden frames (scene 1 and the start of scene 2) are exact; the demo is NOT reproduced exactly as a whole. There is **no audio and no web player yet**.

## Known limits
- Tick model: the original is driven by a 70 Hz MIDAS ISR. Unicorn delivered ticks on an instruction-count grid, JS delivers a frame's ticks at the frame-wait loop (0x1d450). Frames where the emulator's ISR landed mid-render (1469: palette ramp parameters differ at the call at 0x2f5a7) cannot be matched by this model. Delivering the last tick after the blit (`TAIL=1`) changes nothing.
- x87: rounding control matters (`fstp m32` honours RC, fixed the 1-ulp vertex diffs from frame 1290), precision control 24/53 bit is tracked. libm (sin/cos/atan2/pow2/log) are double-double; a table of the remaining differences vs host glibc (`js/libm_exc.json`, made by `mkexc.py`) was tested and did NOT change the bad-frame set.
- Performance: about 90 ms/frame in node (11 fps), slower than the 25-fps target; needs optimisation before a realtime player.

## Player plan (not started)
Pause + seek at 4:3. Demo state is not a pure function of time (3D accumulates), so seek = checkpoint replay (snapshot `k0` 13 MB, generated code 8.6 MB), music via libopenmpt on `KKOWBOY.XM` (copy from `../inside/web`), frame-to-position from MIDAS order/row (golden `ev.jsonl`).
