# kkowboy (Blasphemy & Purple) - reverse engineering + bit-exact web port

> **Work in progress:** the web player still runs a *mechanical translation* of the original machine code (static recompile, one JS line per x86 instruction), which is not a real port. A readable JavaScript port, effect by effect, is being written and will replace it; the recompile stays in `re/` only as a reference to diff the port against.

DOS demo `KKOWBOY.EXE` (PMODE/W, Watcom C++, x87, MIDAS XM player, 512x256 frames). The 512x256 window sits in a 640x480x24 VBE mode (mode 0x112, pitch 1920, window at x 64, y 112), displayed here with **square pixels (2:1, 512x256)**, an explicit exception to the 4:3 default for DOS demos. The LFB is B,G,R in memory (red mask at bit 16), so the player swaps channels when drawing. The originals (EXE, DAT, XM, ...) are untracked and untouched.

Approach so far: the unpacked image is statically recompiled to JS (`re/rc/x86js.py` -> `re/rc/js/kk.gen.mjs`, git-ignored, regenerate with `re/rc/gen.sh`) on a flat-memory x87 runtime (`re/rc/js/x86rt.mjs`, `libm.mjs`). The result is compared with "golden" frames captured from the original under Unicorn (`re/golden/run2`, git-ignored). Long-form log: `re/NOTES.md`.

## What is bit-exact (512x256 LFB window vs the Unicorn golden `re/golden/run4`, `node re/rc/chk.mjs web/recompile re/golden/run4 0 5830`)

The golden is **flip-locked, not real timing**: the 70 Hz MIDAS ISR ticks of a frame (table `re/rc/ticks.json`, taken from the first emulator run) are delivered once, at the first reach of the frame-wait loop 0x1d450, in both the emulator and the recompile. So the recompile reproduces the golden without instruction counting, but the golden is *not* what a real PC would show mid-render. `run4` = frames 0-5000 of `run3` (`re/gold3.py`) + frames 5001-5818 captured by `re/regprobe.py` from a frame-5000 emulator checkpoint with the same ISR-borrow rule as `core.mjs` (see Known limits); the overlap 5001-5551 is identical to `run3`.

| frames | status |
|---|---|
| 3 .. 5818 | **exact** (0 differing bytes), i.e. every frame to the end of the demo (then the exit path) |
| 1, 2 | differ (~100 k bytes): emulator artefact (uninitialised stack read) |

So the whole demo is reproduced exactly except its first two frames, which are believed to be wrong in the *golden* (not verified on real hardware).

- **x87 model (what it took)**: from frame 1290 the guest runs the x87 with CW 0xb3f (64-bit mantissa, round up) and 0x1f3f around frndint. `x86rt.mjs` models each register as a double-double (hi+lo) rounded to the 64-bit grid by RC for add/mul/div/sqrt. Stores to float32, `fist`/`fistp` and `frndint` round the exact pair hi+lo by RC (Session 14): rounding a double "nudged toward lo" instead was wrong whenever the nudge landed on a rounding point (frame 1938: a float32 slope in the antialiased line clipper; frames 3822-4120: Watcom `pow`'s integer-exponent test, `frndint` of 2+1.1e-17 under round-up).
- The ISR time ring (`counter*100/70`) and the `fcomp` of extended ST0 against a stored double in `f_1d670` decide which script entries run in a frame; they need the extended, directed-rounded value (Session 12).

## Readable port (in progress, not in the player yet)

`web/js/` holds the readable JavaScript port, one module per scene, written from the disassembly and diffed frame by frame against the
recompile used offline as an oracle (`re/oracle/oracle.mjs`, never loaded by the player). Shared pieces: `dat.js` (KKOWBOY.DAT reader),
`png.js` (PNG decoder), `fpu24.js` (x87 arithmetic at 24-bit precision, exact single rounding; double-double `libm.js` for fsin/fcos,
fyl2x, f2xm1 as Unicorn computes them; Watcom `pow`), `surface.js` (32-bit surface, flip border, B,G,R output), `sprite.js` (alpha
sprites, fades), `matrix.js` (4x4 matrices, point transform), `curve.js` (the additive antialiased Catmull-Rom curves), `timeline.js`
(demo clock and script timing), `demo.js` (the script runner: parts start, receive music cues and end as in the main loop 0x1d9d8; the
port is rendered chained from golden frame 1, state carried across parts). Scene map: `re/NOTES.md` Sessions 16-17.

| slot | frames | scene | status |
|---|---|---|---|
| 0 | 1-417 | opening sun (`scenes/sun.js`) | **exact 417/417** |
| 1 | 418-1049 | "purple + blasphemy" (`scenes/purple.js`) | **exact 632/632** |
| 2 | 1050-1289 | warped grid, green feedback (`scenes/warp.js`) | **exact 240/240** |
| 3-12 | 1290-5818 | | not ported; the 64-bit-precision x87 model they need is written and checked (`web/js/fpu64.js`, `node tools/fpu64_check.mjs`: 5,000,000 results equal to the oracle runtime's model, 0 differing); slot 3 surveyed; 3DS reader `web/js/three/load3ds.js` + mesh bake `web/js/three/mesh.js` (0x3dcb0 positions part) exact: `node tools/load3ds_check.mjs` (and `... 782adc` for the second copy): objekkt.3ds counts, all 284 faces' vertex indices, the axes and bake matrices (32 floats) and the 432 baked vertex coordinates equal to the oracle's loaded meshes, 0 differing (load-time precalc at double precision, `fpu53.js`; at 24-bit, 48 coordinates are 1 ulp off); face planes 0x3af80 0/1136 floats, weld 0x3dbd0 + adjacency 0x3d8d0 (rings, vertex face lists, edge neighbours) 0/1992 differing (objekkt.3ds has no coincident vertices, so the weld only links each vertex to itself), face and vertex normals 0x3d000 0/1284 (the load-time mesh is complete and exact; NOTES Session 21); not checked yet: the keyframer tracks; slot 3 per-frame engine started (`web/js/scenes/glenz.js`, `web/js/three/matrix64.js`): `node tools/glenz_check.mjs 1290 1585` = breathing of the mesh, face normals, camera/view/projection matrices, screen centre and the shading rotation (0x44180 column normalisation) exact on 296/296 frames, as left by the last layer (7) of each frame (layers 0-6 are not observable between frames; the keyframer's local matrix is read from memory) (NOTES Session 22); not ported: keyframer 0x3b740, face colours 0x3d620, layer palettes, glenzb background, the scene draw/face drawers, so slot 3 renders no frame yet (`re/NOTES.md` Session 20) |

Check: `node tools/port_test.mjs 1 1289` (36 s): the port runs chained from frame 1 and every frame 1-1289 equals the oracle's 512x256
frame (the oracle itself equals the golden on frames 3-1289, checked in the same run); which part renders and the clock it gets equal the
oracle's render call on all 1289 frames. Port speed in node: 10.0 ms/frame on average over frames 1-1289. Slot 2's pieces have unit
checks against the oracle's memory too (`node tools/warp_check.mjs`).

What is not exact / not checked: frames 1-2 match the oracle but not the golden (known golden artefact, above); the slot-0 state at golden
frame 0 (the capture starts mid-scene: radius scale + 9216 point radii) is data from the snapshot (`web/js/data/intro_state.js`); the
script's tick counts (part starts, music cues) are measured on the oracle, not yet derived from the XM; the port is not in the player yet
and has not run in a browser. Scenes 0-2 run with the x87 control word the emulator left (0 = 24-bit precision), which degrades the
magic-number tricks: the logo blender's background terms (slot 0), and the curve plotter's fixed-point conversion, which sends every
splat of the curves of slots 1 and 2 to the top-left 2x2 pixels, and the slot 2 warp's bilinear blend keeps only the green channel (only pixel (1,1) survives the flip's border). The port reproduces the
golden, so it shows these artefacts too (a real PC would show the curve and blend the logo edges differently; not checked on hardware).

## Player (`web/`)
`cd web && python3 -m http.server`; frames from the recompile in a worker (`web/recompile/`), music via libopenmpt on `KKOWBOY.XM` (chiptune3), square pixels (2:1), **pause and seek**. Seek restores the nearest checkpoint (every 100 frames: guest pages that differ from the snapshot + x87/JS state, 65 MB in `web/recompile/ck/`) and steps forward, so frames are always the exact result of the 25 fps schedule from the start. Music position and frames are tied by the tick table (time = ticks/70 + 1.6 s, approximate). Generated by `re/rc/mkck.mjs` + `re/rc/mkweb.sh`. Tested headless (play, pause, seek to 5/60/120 s). Speed (node, warm JIT, Session 15 of `re/NOTES.md`): 12-35 ms/frame for most of the demo, i.e. real time (40 ms) except frames ~2100 (~45), 4800-5100 (60-100, the extended-precision x87 lighting/texture scene) and 5200-5400 (47-58); a full exact run is ~28 ms/frame on average. The player computes ahead and shows "computing..." while it catches up.

## Known limits
- libm (sin/cos/atan2/pow2/log) are double-double, correctly rounded in practice; Unicorn uses the host glibc for these x87 ops and still differs from them on rare inputs, which none of the frames hit.
- The bilinear blend loop at 0x3098c is replaced by a native JS loop (`re/rc/patches.txt`, ~2.5x faster, bit-identical on all frames).
- Frame 5552 on: the tick table says 0 ticks for 5552, the wait loop would never end; `core.mjs` borrows one ISR after 1000 spins and takes it from the next frame (and, with ~1 tick per frame after that, keeps doing so to the end). The golden frames 5552-5818 were captured with the same rule, so they check the recompile, not this rule.
- `re/rc/run.mjs` has no borrow rule and hangs at 5552; use `chk.mjs` for the full demo.
