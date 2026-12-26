# kkowboy (Blasphemy & Purple) - reverse engineering + bit-exact web port

Player: https://kassoulet.github.io/kkowboy_by_blasphemy/ - a readable JavaScript port of all 13 parts (`web/js/`), computed live, checked frame by frame against the
emulated original (below). A static recompile of the program is kept offline (`re/`) as the reference; the site does not ship it.

DOS demo `KKOWBOY.EXE` (PMODE/W, Watcom C++, x87, MIDAS XM player, 512x256 frames). The 512x256 window sits in a 640x480x24 VBE mode (mode 0x112, pitch 1920, window at x 64, y 112), displayed here with **square pixels (2:1, 512x256)**, an explicit exception to the 4:3 default for DOS demos. The LFB is B,G,R in memory (red mask at bit 16), so the port swaps channels when it writes golden-format frames. The originals (EXE, DAT, XM, ...) are untracked and untouched; the player loads copies of the
data file and the module (`web/assets/kkowboy.dat`, `kkowboy.xm`).

The offline reference: the unpacked image is statically recompiled to JS (`re/rc/x86js.py` -> `re/rc/js/kk.gen.mjs`, git-ignored, regenerate with `re/rc/gen.sh`) on a flat-memory x87 runtime (`re/rc/js/x86rt.mjs`, `libm.mjs`). The result is compared with "golden" frames captured from the original under Unicorn (`re/golden/run2`, git-ignored). Long-form log: `re/NOTES.md`.

## The reference (recompile) against the original (512x256 LFB window vs the Unicorn golden `re/golden/run4`, `node re/rc/chk.mjs re/oracle/recompile re/golden/run4 0 5830`)

The golden is **flip-locked, not real timing**: the 70 Hz MIDAS ISR ticks of a frame (table `re/rc/ticks.json`, taken from the first emulator run) are delivered once, at the first reach of the frame-wait loop 0x1d450, in both the emulator and the recompile. So the recompile reproduces the golden without instruction counting, but the golden is *not* what a real PC would show mid-render. `run4` = frames 0-5000 of `run3` (`re/gold3.py`) + frames 5001-5818 captured by `re/regprobe.py` from a frame-5000 emulator checkpoint with the same ISR-borrow rule as `core.mjs` (see Known limits); the overlap 5001-5551 is identical to `run3`.

| frames | status |
|---|---|
| 3 .. 5818 | **exact** (0 differing bytes), i.e. every frame to the end of the demo (then the exit path) |
| 1, 2 | differ (~100 k bytes): emulator artefact (uninitialised stack read) |

So the recompile reproduces the whole demo exactly except its first two frames, which are believed to be wrong in the *golden* (not verified on real hardware).

- **x87 model (what it took)**: from frame 1290 the guest runs the x87 with CW 0xb3f (64-bit mantissa, round up) and 0x1f3f around frndint. `x86rt.mjs` models each register as a double-double (hi+lo) rounded to the 64-bit grid by RC for add/mul/div/sqrt. Stores to float32, `fist`/`fistp` and `frndint` round the exact pair hi+lo by RC (Session 14): rounding a double "nudged toward lo" instead was wrong whenever the nudge landed on a rounding point (frame 1938: a float32 slope in the antialiased line clipper; frames 3822-4120: Watcom `pow`'s integer-exponent test, `frndint` of 2+1.1e-17 under round-up).
- The ISR time ring (`counter*100/70`) and the `fcomp` of extended ST0 against a stored double in `f_1d670` decide which script entries run in a frame; they need the extended, directed-rounded value (Session 12).

## The port: what is exact, what is not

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
| 3 | 1290-1585 | eight translucent breathing glenz layers of objekkt.3ds over the glenzb.png blueprint (`scenes/glenz.js`, `three/*.js`) | **exact 296/296** |
| 4 | 1586-1930 | amokk2.3ds, three nested breathing boxes (two environment-mapped, one flat) over the circ*.png pictures (`scenes/amokk.js`) | **exact 345/345** |
| 5 | 1931-2153 | thingie3.3ds as dark antialiased crease lines and additive faces, text columns subtracted from coloursp.png (`scenes/thingie.js`, `line.js`) | **exact 223/223** |
| 6 | 2154-2543 | four rippled metaballs drawn as stacks of glowing contour curves over kkbback.png (`scenes/blob.js`, `curve64.js`) | **exact 390/390** |
| 7 | 2544-3337 | names of demo groups scrolling over a rippling cloth, ten-picture background loop (`scenes/cloth.js`) | **exact 794/794** |
| 8 | 3338-3795 | pillars, mirrors and two rings of soejler.3ds, file-animated camera, mip-mapped perspective textures (`scenes/soejler.js`, `three/tracks.js`) | **exact 458/458** |
| 9 | 3796-4146 | twenty turning ring segments inside a tube of glowing lines, wire cylinder, four words (`scenes/rings.js`) | **exact 351/351** |
| 10 | 4147-4839 | hairy ball (486 hairs on springs, each a glowing curve) with a flare, two wire tubes, dark sphere, file-animated camera of hair.3ds (`scenes/hair.js`) | **exact 693/693** |
| 11 | 4840-5148 | flight through a winding textured tube smeared out from the vanishing point, credits pictures (`scenes/tunnel.js`) | **exact 309/309** |
| 12 | 5149-5818 | the tubes of slidein.3ds fly together over the end picture and fade (`scenes/slidein.js`) | **exact 670/670** |

Check: `sh tools/capped.sh node tools/port_par.mjs` (104 s with four processes on 2026-12-25, before that 164 s on a busy machine; `capped.sh` limits the memory): every frame 1-5818 equals the oracle's 512x256
frame, the oracle equals the golden on frames 3-5818, and which part renders and the clock it gets equal the oracle's render call on all
5818 frames. It cuts the run at slot starts: slots 0-2 run chained from frame 1, slots 3 to 10 and 12 each start on a surface filled with
noise, which shows they carry nothing over; slot 11 runs behind slot 10, whose last picture, 69 rows lower,
shows in its first four frames (4840-4843): the two parts' surfaces overlap in memory. The uninterrupted chain in one process,
`tools/port_test.mjs 1 5818` (368 s on the same busy machine), gives the same: 0 differing. Port speed in node in that run: 22.5 ms/frame on average, with other jobs running (9.5 ms
over frames 1-4839 on a quieter machine). For the time each part has, see Player.
Unit checks against the oracle's memory: slot 2 `node tools/warp_check.mjs`; slot 3 `node tools/load3ds_check.mjs` (3DS reader, mesh
bake, face planes, weld/adjacency, normals: 0 differing), `node tools/glenz_check.mjs 1290 1585` (breathing, normals, keyframer local
matrix, camera/view/projection, camera-space vertices, screen coordinates, back-face face list, shading rotation, face colours from the
flash state + gradients + layer palette, background: 296/296 or 295/295 frames, as left by the last layer of each frame, layers 0-6 not
being observable in memory), `node tools/glenz_frame_check.mjs 1290 1585` (whole frames drawn by `GlenzScene` with the flash state set
from the oracle: 296/296 exact), `node tools/fpu64_check.mjs` (the 64-bit x87 model: 5,000,000 results, 0 differing);
slot 4 `node tools/amokk_check.mjs` (state, breathing, view, environment coordinates, screen coordinates), `node
tools/amokk_order_check.mjs` (depth-sorted draw list equal to the original's drawer calls on 345/345 frames), `node
tools/amokk_drawer_check.mjs FRAME` (each face drawer call alone, checked on frames 1586, 1600, 1653, 1700 and 1800 only);
slot 5 `node tools/thingie_check.mjs FIRST LAST STEP` (line table, crease masks, view, vertices, text, draw list, every drawer call
alone; run on every 11th frame); slot 6 has no stage check, only its final frames and its cue list (`node tools/slot_cues.mjs 2154 2543 2c410`:
the 197 music rows it receives, counts equal to the port's);
slot 7 `node tools/cloth_check.mjs FIRST LAST` (scroll, push, angle, grid heights and depths, projection, shades, text texture: 0
differing on all 794 frames); slot 8 `node tools/tracks_check.mjs FIRST LAST` (camera position, target, roll, view matrix, the twelve
objects' local matrices: 0 differing on all 458 frames) and `node tools/soejler_check.mjs FIRST LAST` (its 464,185 draws: order, screen
points, texture coordinates, perspective terms, 0 differing); slot 9 `node tools/rings_check.mjs` (its state and its 1,014,680 mesh vertices on all 351 frames, 0 differing) and
`node tools/rings_draw_check.mjs LAST FROM` (the rings' 135,339 draws: order, points, shades, and the pixels each one writes, 0 differing) and
`node tools/rings_all_check.mjs FRAME...` (every draw of a frame in order, tube lines, cylinder and rings, each compared pixel by pixel; run on every third frame, 0 differing); slot 11 `node tools/tunnel_check.mjs` (tube tables, path position, sort arrays,
point records, surface: 0 differing on all 309 frames); slots 10 and 12 have no stage check in `tools/`, only their final frames.

Slot 3's x87 state is part of the port: the load-time precalc runs at CW 0x37f (double precision, `fpu53.js`), frame 1290 starts at the
captured CW 0 (24-bit), and from its first face drawer on (fldcw 0xb3f) the demo runs at 64-bit precision rounding up, except inside
0x3d000 (finit: round to nearest) until the next drawer; the demo clock itself switches to the 64-bit round-up computation
(`timeline.js clock64`). A music cue whose tick count is exactly a
frame's start count reaches the part on the next frame in that mode, unless count * 100 / 70 is a whole number: the main loop (0x1d670) compares the unrounded clock with a stored
double that was rounded up (`timeline.js reached`).

What is not exact / not checked: the recorded tick schedule gives frame 5552 no tick, where the demo would wait: port and recompile both count one there;
slot 12's second pass (brightness times a value that stays 0) is left out because it draws nothing; frames 1-2 match the oracle but not the golden (known golden artefact, above); slot 3's frustum clipper (0x3c3e3) is checked only through the final pixels.

**Taken from the captured run / computed** (2026-12-25, NOTES Session 29):

| value | now |
|---|---|
| times of the music cues | computed from `KKOWBOY.XM` (80 ms rows, the pattern loop in order 10, the break in order 14); all 873 as in the recompile. One constant is captured: the ticks between the counter's zero and the first row |
| start time and first frame of each part | computed: the frame that sees the end position of the part before, as in the main loop |
| slot 5's text offsets, slot 9's rings | computed by the demo's generator from the time of day, which is the emulator's fixed date (4 April 1997, 15:00 UTC); another start of the original gives others |
| slot 0's state at frame 0 | the radii are computed from two tick counts; the disc scale is captured: computed it is 7e-7 larger, which changes 35 pixels of frame 1 by one level |
| ticks per frame (`web/js/data/ticks.js`) | captured. It depends on the speed of the machine, so it cannot be derived from the demo |

Scenes 0-2 run with the x87 control word the emulator left (0 = 24-bit precision), which degrades the
magic-number tricks: the logo blender's background terms (slot 0), and the curve plotter's fixed-point conversion, which sends every
splat of the curves of slots 1 and 2 to the top-left 2x2 pixels, and the slot 2 warp's bilinear blend keeps only the green channel (only pixel (1,1) survives the flip's border). The port reproduces the
golden, so it shows these artefacts too (a real PC would show the curve and blend the logo edges differently; not checked on hardware).

## Player (`web/`)
`cd web && python3 -m http.server`. `main.js` = music, clock, controls; `js/worker.js` = the port; no picture is precomputed or stored. Square pixels (2:1), pause, seek.

- **Clock**: libopenmpt's position in `KKOWBOY.XM` (chiptune3). Tick count / 70 minus 0.0876 s = music time: on the 885 cues of the 13 parts the difference to libopenmpt's
  row times is 0.082-0.093 s, i.e. one tick. Frame k is shown when its last tick is reached. The capture starts at 1.6 s, so frame 1 stands before that.
  The position reports come a few ms early or late; the player's clock runs on the computer's timer and is drawn towards them (twice the difference per second, at once from 40 ms on).
- **Live drawing**: three workers take turns, at most 20 frames (0.29 s) ahead of the clock (slot 11 is drawn by one of them, since its picture feeds the next). A frame that would come too late is not
  drawn, only its state is followed, so what is on the screen is always an exact frame.
- **Frame rate**: the original draws one picture, then waits (0x1d450) for at least one tick of its 70 Hz timer, without waiting for the screen's retrace: a fast PC shows 70 pictures a
  second, a slow one fewer. Since 2026-12-26 the player shows that native rate and nothing else (11281 pictures; `?fps=` is no longer read), except in two parts. Positions follow the clock in all parts but these two:
  slot 7 (background loop, cloth drift, zoom return and scroll pushes go per picture) and slot 11 (one smear per picture; the camera loses the fraction of a step per picture). Their speed is the PC's, there is no
  "right" one, so they keep, **by choice**, the pictures of the captured run: 31.6 and 15.1 a second.
- **What the two would be at 70** (port run at one picture per tick, not compared with the recompile): slot 7: background 7.0 loops/s instead of 3.2, the cloth's waves 2.4 times as steep (largest height step
  between two columns 2692 instead of 1127), extra scroll 6989 columns instead of 9814. Slot 11: the same look and streaks, the flight about 4 % shorter (24414 units instead of 25539).
- **Two schedules**: the native one is the player's. The captured one (`web/js/data/ticks.js`, 5818 pictures, 1 to 5 ticks each) is used by the node tools that compare with the emulated run
  (`tools/recorded.mjs`), and gives slots 7 and 11 their ticks. Reference for the native one: `node re/oracle/rate_ref.mjs REF` runs the recompile on it (327 s), `node tools/rate_test.mjs REF` compares:
  **11281/11281 pictures equal**, part and clock too (50 s, three processes, 2026-12-26). There is no emulator capture at this rate, only the recompile, which equals the emulator on the captured schedule.
- **Seek**: `Demo.aim(k)` goes to the start of the part and follows its state without drawing (`follow` in slots 0, 3, 5, 7, 9, 10, 11; the other parts are functions of time and cues). No
  snapshots of the original are used. Slot 8 shows pixels of the previous frame in 24 frames (gaps between polygons; 12 on the captured schedule), so that one is drawn too; slot 11 needs up to 56 frames drawn
  before the target. These numbers are measured on this schedule, not derived.
  `node tools/seektest.mjs` (`RECORDED=1` for the captured schedule): 728/728 jumps equal to the chained run on the native schedule, 746/746 on the captured one
  (frames round every part's start, middle and end, every frame of slot 11, 150 random ones, abandoned jumps, short skips), and 11281/11281 and 5818/5818 frames of a run where the surface is filled
  with noise before every frame that is said not to need the one before it. Longest jump in node 1.9 s, three processes running, load average about 10.
- **Speed** (`node tools/perf.mjs`, one thread, 2026-12-26, load average 5-7 from other jobs; the budget is the schedule's mean time per frame, and three workers share the frames, except slot 11's):

  | slot | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | ms/frame | 3.5 | 5.5 | 5.7 | 6.3 | 8.2 | 6.4 | 7.8 | 4.3 | 9.4 | 9.5 | 6.7 | 17.9 | 6.9 |
  | 95th percentile | 4.9 | 6.7 | 7.1 | 7.9 | 10.4 | 9.7 | 12.9 | 5.3 | 12.9 | 12.3 | 9.9 | 22.1 | 13.8 |
  | budget | 14.3 | 14.3 | 14.3 | 14.3 | 14.3 | 14.3 | 14.3 | 31.7 | 14.3 | 14.3 | 14.3 | 66.3 | 14.3 |

  On 2026-12-26 the x87 chains of the 3D code were given a fast path (`web/js/round.js`): compute in plain doubles with an error bound, take the float32 or integer when both ends of the
  interval round to it, otherwise run the exact model `fpu64.js` as before. Slots 1 and 2 no longer recompute the parts of their curves that do not depend on time. Processor time per frame before / after, in node (different loads,
  so only the order of magnitude counts): slot 2 21 / 6, slot 4 38 / 15, slot 5 36 / 14, slot 8 34 / 17, slot 12 24 / 10 ms.
- **Browser test** (`node tools/fftest.mjs`, headless snap Firefox, 61 refreshes/s, 2026-12-26, load average about 7 from other jobs, 12 threads): all checks passed. In 14 stretches of 4.5-6 s, one or
  more in every part, every frame that was current at a display refresh was shown at it, 4293 of 4293: 59-60 different pictures a second in the parts that run at the native rate. A 60 Hz screen
  cannot show all 70. Pause holds clock and frame; 35/35 seeks show the right frame with 0 differing canvas bytes against the chained run in node, longest 1.5 s; end of the music and playing again work; no console error.
  With more load (8-14) three earlier runs that day, on versions a little slower, had one to three parts under the test's limit of 95 % on time (worst: slot 9, 248 of 342); not tried on a quiet machine or a slower one.
- **Firefox**: the page froze for good in 3 test runs while the clock read `AudioContext.outputLatency`; without it 60/60 loads play. So in Firefox the picture is early by
  the sound output's delay (not measured); other browsers still use the value.
- Not checked: Chrome and Safari, phones, and the sound, which nobody has listened to (libopenmpt is not the original MIDAS player).

## Known limits
- libm (sin/cos/atan2/pow2/log) are double-double, correctly rounded in practice; Unicorn uses the host glibc for these x87 ops and still differs from them on rare inputs, which none of the frames hit.
- The bilinear blend loop at 0x3098c is replaced by a native JS loop (`re/rc/patches.txt`, ~2.5x faster, bit-identical on all frames).
- Frame 5552 on: the tick table says 0 ticks for 5552, the wait loop would never end; `core.mjs` borrows one ISR after 1000 spins and takes it from the next frame (and, with ~1 tick per frame after that, keeps doing so to the end). The golden frames 5552-5818 were captured with the same rule, so they check the recompile, not this rule. The port counts one tick for that frame (`timeline.js`).
- `re/rc/run.mjs` has no borrow rule and hangs at 5552; use `chk.mjs` for the full demo.
