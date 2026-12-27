# kkowboy (Blasphemy & Purple) - reverse engineering + bit-exact web port

<!-- screenshots -->
<p align="center">
<a href="https://kassoulet.github.io/kkowboy_by_blasphemy/"><img src="figures/screenshots/1.webp" width="24%" alt="Screenshot 1"></a>
<a href="https://kassoulet.github.io/kkowboy_by_blasphemy/"><img src="figures/screenshots/2.webp" width="24%" alt="Screenshot 2"></a>
<a href="https://kassoulet.github.io/kkowboy_by_blasphemy/"><img src="figures/screenshots/3.webp" width="24%" alt="Screenshot 3"></a>
<a href="https://kassoulet.github.io/kkowboy_by_blasphemy/"><img src="figures/screenshots/4.webp" width="24%" alt="Screenshot 4"></a>
</p>

Pictures of the web port. [Play it in the browser](https://kassoulet.github.io/kkowboy_by_blasphemy/).
<!-- /screenshots -->

Player: https://kassoulet.github.io/kkowboy_by_blasphemy/ - a readable JavaScript port of all 13 parts (`web/js/`), computed live, checked frame by frame against the
emulated original (below). A static recompile of the program is kept offline (`re/`) as the reference; the site does not ship it.

DOS demo `KKOWBOY.EXE` (PMODE/W, Watcom C++, x87, MIDAS XM player, 512x256 frames). The 512x256 window sits in a 640x480x24 VBE mode (mode 0x112, pitch 1920, window at x 64, y 112), displayed here with **square pixels (2:1, 512x256)**, an explicit exception to the 4:3 default for DOS demos. The LFB is B,G,R in memory (red mask at bit 16), so the port swaps channels when it writes golden-format frames. The originals (EXE, DAT, XM, ...) are untracked and untouched; the player loads copies of the
data file and the module (`web/assets/kkowboy.dat`, `kkowboy.xm`).

The offline reference: the unpacked image is statically recompiled to JS (`re/rc/x86js.py` -> `re/rc/js/kk.gen.mjs`, git-ignored, regenerate with `re/rc/gen.sh`) on a flat-memory x87 runtime (`re/rc/js/x86rt.mjs`, `libm.mjs`). The result is compared with "golden" frames captured from the original under Unicorn (`re/golden/run5`, git-ignored). Long-form log: `re/NOTES.md`.

## The reference (recompile) against the original (512x256 LFB window vs the Unicorn golden `re/golden/run5`, `node re/rc/chk.mjs re/oracle/recompile re/golden/run5 0 5830`)

The golden is **flip-locked, not real timing**: the 70 Hz MIDAS ISR ticks of a frame (table `re/rc/ticks.json`, taken from the first emulator run) are delivered once, at the first reach of the frame-wait loop 0x1d450, in both the emulator and the recompile. So the recompile reproduces the golden without instruction counting, but the golden is *not* what a real PC would show mid-render. `run5` is one uninterrupted capture (`re/regprobe.py`) from the first frame to the end, made on 2026-12-27; frames 5552 on use the same ISR-borrow rule as `core.mjs` (see Known limits).

| frames | status |
|---|---|
| 1 .. 5818 | **exact** (0 differing bytes), i.e. every frame to the end of the demo (then the exit path) |

### The error of the first version (corrected 2026-12-27)

Until 27 December 2026 this port showed **the first 62 seconds wrong**, although this README called them exact. Of frames 1-1585 only 22 were right:

- the KKOWBOY title had green pixels at its edges (771 in frame 300, now 0);
- the blue curve behind "purple + blasphemy" was missing;
- the part after it was a nearly black, green picture instead of a blue and an orange curve in a feedback warp;
- the glenz part (frames 1291-1585) began one picture too early and so ran two ticks (0.03 s) ahead.

Frames 1586-5818 were right: all 4233 are the same in the old golden and in the new reference.

Cause: the checkpoint from which the golden, the recompile and so the port were made did not contain the state of the FPU. The emulator then ran with x87 control word 0 (24-bit precision)
until the first 3D face loaded another. The original sets **0x37f** (64 bits, to nearest) while it loads, by the `finit` at 0x3d016, and keeps it until frame 1291. Two tricks of the
code need more than 24 bits: the blend of three colour channels in one multiplication, and the curve drawer's conversion to fixed point. Port, recompile and golden agreed, because all three came from
the same checkpoint; a user who remembered the original saw the green pixels. The older goldens `run` to `run4` are void for frames 1-1585.

Evidence for 0x37f: the program run from its entry point in the emulator with the FPU state logged (`CWLOG=file re/full.py`, `re/cwlog.py`): `fninit` at 0x5bb02, 0x127f at 0x69f3d (Watcom start-up), 0x37f from 0x3d016 on, still
0x37f at the first frame. Memory and registers of the new snapshot equal the old one byte for byte: what was computed while loading was right. Now `emucore.py` refuses a checkpoint without FPU state,
`core.mjs` a snapshot without control word, and `node tools/cw_check.mjs` checks the reference in seconds: the word in the snapshot, the code that sets it, the words of the checkpoints, no green in the title, curves in slots 1 and 2.

- **x87 model (what it took)**: the guest runs the x87 with CW 0x37f (64-bit mantissa, to nearest), from frame 1291 with 0xb3f (64-bit, round up), and rounds toward zero around frndint. `x86rt.mjs` models each register as a double-double (hi+lo) rounded to the 64-bit grid by RC for add/mul/div/sqrt. Stores to float32, `fist`/`fistp` and `frndint` round the exact pair hi+lo by RC (Session 14): rounding a double "nudged toward lo" instead was wrong whenever the nudge landed on a rounding point (frame 1938: a float32 slope in the antialiased line clipper; frames 3822-4120: Watcom `pow`'s integer-exponent test, `frndint` of 2+1.1e-17 under round-up).
- The ISR time ring (`counter*100/70`) and the `fcomp` of extended ST0 against a stored double in `f_1d670` decide which script entries run in a frame; they need the extended, directed-rounded value (Session 12).

## The port: what is exact, what is not

`web/js/` holds the readable JavaScript port, one module per scene, written from the disassembly and diffed frame by frame against the
recompile used offline as an oracle (`re/oracle/oracle.mjs`, never loaded by the player). Shared pieces: `dat.js` (KKOWBOY.DAT reader),
`png.js` (PNG decoder), `fpu64.js` (the x87 at 64 bits, all rounding directions), `round.js` (its fast path in plain doubles), `libm.js` (double-double fsin/fcos,
fyl2x, f2xm1 as Unicorn computes them), `surface.js` (32-bit surface, flip border, B,G,R output), `sprite.js` (alpha
sprites, fades), `matrix.js` and `three/matrix64.js` (4x4 matrices, point transform), `curve.js` (the additive antialiased Catmull-Rom curves), `timeline.js`
(demo clock and script timing), `demo.js` (the script runner: parts start, receive music cues and end as in the main loop 0x1d9d8; the
port is rendered chained from golden frame 1, state carried across parts). Scene map: `re/NOTES.md` Sessions 16-17.

| slot | frames | scene | status |
|---|---|---|---|
| 0 | 1-417 | opening sun (`scenes/sun.js`) | **exact 417/417** |
| 1 | 418-1050 | "purple + blasphemy" over a turning blue curve (`scenes/purple.js`) | **exact 633/633** |
| 2 | 1051-1290 | a blue and an orange curve in a feedback warp (`scenes/warp.js`) | **exact 240/240** |
| 3 | 1291-1585 | eight translucent breathing glenz layers of objekkt.3ds over the glenzb.png blueprint (`scenes/glenz.js`, `three/*.js`) | **exact 295/295** |
| 4 | 1586-1930 | amokk2.3ds, three nested breathing boxes (two environment-mapped, one flat) over the circ*.png pictures (`scenes/amokk.js`) | **exact 345/345** |
| 5 | 1931-2153 | thingie3.3ds as dark antialiased crease lines and additive faces, text columns subtracted from coloursp.png (`scenes/thingie.js`, `line.js`) | **exact 223/223** |
| 6 | 2154-2543 | four rippled metaballs drawn as stacks of glowing contour curves over kkbback.png (`scenes/blob.js`) | **exact 390/390** |
| 7 | 2544-3337 | names of demo groups scrolling over a rippling cloth, ten-picture background loop (`scenes/cloth.js`) | **exact 794/794** |
| 8 | 3338-3795 | pillars, mirrors and two rings of soejler.3ds, file-animated camera, mip-mapped perspective textures (`scenes/soejler.js`, `three/tracks.js`) | **exact 458/458** |
| 9 | 3796-4146 | twenty turning ring segments inside a tube of glowing lines, wire cylinder, four words (`scenes/rings.js`) | **exact 351/351** |
| 10 | 4147-4839 | hairy ball (486 hairs on springs, each a glowing curve) with a flare, two wire tubes, dark sphere, file-animated camera of hair.3ds (`scenes/hair.js`) | **exact 693/693** |
| 11 | 4840-5148 | flight through a winding textured tube smeared out from the vanishing point, credits pictures (`scenes/tunnel.js`) | **exact 309/309** |
| 12 | 5149-5818 | the tubes of slidein.3ds fly together over the end picture and fade (`scenes/slidein.js`) | **exact 670/670** |

Check: `sh tools/capped.sh node tools/port_par.mjs` (last run 2026-12-27, 111 s with three processes; `capped.sh` limits the memory): every frame 1-5818 equals the oracle's 512x256
frame, the oracle equals the golden on all of them, and which part renders and the clock it gets equal the oracle's render call on all
5818 frames. It cuts the run at slot starts: slots 0-2 run chained from frame 1, slots 3 to 10 and 12 each start on a surface filled with
noise, which shows they carry nothing over; slot 11 runs behind slot 10, whose last picture, 69 rows lower,
shows in its first four frames (4840-4843): the two parts' surfaces overlap in memory. The uninterrupted chain in one process,
`tools/port_test.mjs 1 5818` (368 s), gave the same on 2026-12-25; it was not run again after the correction of slots 0-3. Port speed in node in that run: 22.5 ms/frame on average, with other jobs running (9.5 ms
over frames 1-4839 on a quieter machine). For the time each part has, see Player.
Unit checks against the oracle's memory: slot 2 `node tools/warp_check.mjs`; slot 3 `node tools/load3ds_check.mjs` (3DS reader, mesh
bake, face planes, weld/adjacency, normals: 0 differing), `node tools/glenz_check.mjs 1291 1585` (breathing, normals, keyframer local
matrix, camera/view/projection, camera-space vertices, screen coordinates, back-face face list, shading rotation, face colours from the
flash state + gradients + layer palette, background: 294/294 or 295/295 frames, as left by the last layer of each frame, layers 0-6 not
being observable in memory), `node tools/glenz_frame_check.mjs 1291 1585` (whole frames drawn by `GlenzScene` with the flash state set
from the oracle: 295/295 exact), `node tools/fpu64_check.mjs` (the 64-bit x87 model: 5,000,000 results, 0 differing);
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

The x87 state is part of the port: loading and slots 0-2 run at CW 0x37f (64 bits, to nearest; doubles, `fpu53.js`, give the same vertices), and from the first face drawer
of frame 1291 on (fldcw 0xb3f) the demo rounds up, except inside 0x3d000 (finit: to nearest) until the next drawer; the demo clock follows (`timeline.js clock`). A music cue whose tick count is exactly a
frame's start count reaches the part on the next frame in that mode, unless count * 100 / 70 is a whole number: the main loop (0x1d670) compares the unrounded clock with a stored
double that was rounded up (`timeline.js reached`).

What is not exact / not checked: the recorded tick schedule gives frame 5552 no tick, where the demo would wait: port and recompile both count one there;
slot 12's second pass (brightness times a value that stays 0) is left out because it draws nothing; slot 3's frustum clipper (0x3c3e3) is checked only through the final pixels.

**Taken from the captured run / computed** (2026-12-25, NOTES Session 29):

| value | now |
|---|---|
| times of the music cues | computed from `KKOWBOY.XM` (80 ms rows, the pattern loop in order 10, the break in order 14); all 873 as in the recompile. One constant is captured: the ticks between the counter's zero and the first row |
| start time and first frame of each part | computed: the frame that sees the end position of the part before, as in the main loop |
| slot 5's text offsets, slot 9's rings | computed by the demo's generator from the time of day, which is the emulator's fixed date (4 April 1997, 15:00 UTC); another start of the original gives others |
| slot 0's state at frame 0 | computed (radii and disc scale) from the tick counts of the two frames before, which are captured |
| ticks per frame (`web/js/data/ticks.js`) | captured. It depends on the speed of the machine, so it cannot be derived from the demo |

## Player (`web/`)
`cd web && python3 -m http.server`. `main.js` = music, clock, controls; `js/worker.js` = the port; no picture is precomputed or stored. Square pixels (2:1), pause, seek.

- **Clock** (since 2026-12-27): the picture follows the clock the sound is played by (`AudioContext.currentTime`, smoothed, `js/playclock.js`), and the module (libopenmpt through chiptune3) is put at the picture's time to the sample.
  Before, a jump used libopenmpt's own positioning, which goes on to the next row: music and picture then stood 40 ms on average, at most 80 ms, after the place asked for (2,010 jumps in node); now 0.0 ms.
  The music against the picture, measured on the samples in headless Firefox (`node tools/musictest.mjs`): within 3.1 ms after the start and after 13 jumps, three of them into the pattern loop of order 10, and 7.2 ms at most, when started
  again from the end; the version before was within 3.8 ms in the same places, so only the places were wrong. Without sound the computer's timer runs the demo.
  Tick count / 70 minus 0.0876 s = music time: on the 885 cues of the 13 parts the difference to libopenmpt's row times is 0.082-0.093 s, i.e. one tick. Frame k is shown when its last tick is reached. The capture starts at 1.6 s, so
  frame 1 stands before that. The rows are as they were: `node tools/rowtest.mjs`, all 2,456 rows including the pattern loop, no drift to the end (0.00 ms at 48 kHz, which the player asks for, 0.18 ms at 44.1), 136 jumps land in the right row.
- **An old picture after a jump**: a picture that a worker finished late could replace a newer one for a moment, or for as long as a pause lasted. Such a picture is now dropped (`main.js`, `draw`).
- **Live drawing**: three workers take turns, at most 20 frames (0.29 s) ahead of the clock (slot 11 is drawn by one of them, since its picture feeds the next). A frame that would come too late is not
  drawn, only its state is followed, so what is on the screen is always an exact frame.
- **Frame rate**: the original draws one picture, then waits (0x1d450) for at least one tick of its 70 Hz timer, without waiting for the screen's retrace: a fast PC shows 70 pictures a
  second, a slow one fewer. Since 2026-12-26 the player shows that native rate and nothing else (11281 pictures; `?fps=` is no longer read), except in two parts. Positions follow the clock in all parts but these two:
  slot 7 (background loop, cloth drift, zoom return and scroll pushes go per picture) and slot 11 (one smear per picture; the camera loses the fraction of a step per picture). Their speed is the PC's, there is no
  "right" one, so they keep, **by choice**, the pictures of the captured run: 31.6 and 15.1 a second.
- **What the two would be at 70** (port run at one picture per tick, not compared with the recompile): slot 7: background 7.0 loops/s instead of 3.2, the cloth's waves 2.4 times as steep (largest height step
  between two columns 2692 instead of 1127), extra scroll 6989 columns instead of 9814. Slot 11: the same look and streaks, the flight about 4 % shorter (24414 units instead of 25539).
- **Two schedules**: the native one is the player's. The captured one (`web/js/data/ticks.js`, 5818 pictures, 1 to 5 ticks each) is used by the node tools that compare with the emulated run
  (`tools/recorded.mjs`), and gives slots 7 and 11 their ticks. Reference for the native one: `node re/oracle/rate_ref.mjs REF` runs the recompile on it (327 s; 724 s on a busy machine), `node tools/rate_test.mjs REF` compares:
  **11281/11281 pictures equal**, part and clock too (44 s, three processes, 2026-12-27, reference made again after the correction). There is no emulator capture at this rate, only the recompile, which equals the emulator on the captured schedule.
- **Seek**: `Demo.aim(k)` goes to the start of the part, or to a saved state within it, and follows its state without drawing (`follow` in slots 0, 3, 5, 7, 9, 10, 11; the other parts are functions of time and cues). No
  snapshots of the original are used. Slot 8 shows pixels of the previous frame in 24 frames (gaps between polygons; 12 on the captured schedule), so that one is drawn too; slot 11 needs up to 56 frames drawn
  before the target. These numbers are measured on this schedule, not derived.
  `node tools/seektest.mjs` (`RECORDED=1` for the captured schedule): 728/728 jumps equal to the chained run on the native schedule, 746/746 on the captured one
  (frames round every part's start, middle and end, every frame of slot 11, 150 random ones, abandoned jumps, short skips), and 11281/11281 and 5818/5818 frames of a run where the surface is filled
  with noise before every frame that is said not to need the one before it. Run again on 2026-12-27, after the correction. Longest jump in node 1.9 s, three processes running, load average about 10.
- **Faster jumps** (2026-12-27): slots 7, 10 and 11 took up to 1.5 s, because a jump ran through the part from its start. The port now keeps its own state there every 50 frames, in slot 11 every 8 frames together with the
  picture. The workers make these states in idle moments after the page has loaded (`Demo.saveAhead`), the slowest stretch first; nothing is stored in a file. It takes 6.6 s in node for the worker that does all three
  slots, and 34 MB there; the other two workers keep only the small states of slots 7 and 10. Until they are ready, a jump goes the old way. No picture changed: `seektest.mjs` makes every jump twice, 728/728
  without and 731/731 with the states (a few of the jumps meant to be abandoned halfway get there first, and count), longest 1184 and 158 ms in node.
  From `seekTo` to the right picture in headless Firefox, longest of the same 12 places (`node tools/jumptest.mjs`, one run each, load average 1.9-2.7 before, 4.0-4.2 after, so the gain is if anything larger):

  | | before | now |
  |---|---|---|
  | at the moment the page is ready | 1468 ms | 1502 ms |
  | 3 s later | not measured | 1069 ms (slot 11's middle; the other slots at most 384) |
  | one page, paused after 5 s of playing | 1429 ms | 713 ms |
  | the same page, while playing | 1529 ms | 213 ms |
- **Speed** (`node tools/perf.mjs`, one thread, 2026-12-27, load average 2-3 in its last minute; the budget is the schedule's mean time per frame, and three workers share the frames, except slot 11's):

  | slot | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
  |---|---|---|---|---|---|---|---|---|---|---|---|---|---|
  | ms/frame | 2.2 | 2.3 | 3.3 | 5.4 | 9.0 | 5.6 | 6.5 | 3.7 | 8.9 | 8.7 | 5.9 | 15.0 | 6.4 |
  | 95th percentile | 2.9 | 2.7 | 3.7 | 6.0 | 13.7 | 8.4 | 10.4 | 4.2 | 11.8 | 12.2 | 8.7 | 18.3 | 10.2 |
  | budget | 14.3 | 14.3 | 14.3 | 14.3 | 14.3 | 14.3 | 14.3 | 31.7 | 14.3 | 14.3 | 14.3 | 66.3 | 14.3 |

  On 2026-12-26 the x87 chains of the 3D code were given a fast path (`web/js/round.js`): compute in plain doubles with an error bound, take the float32 or integer when both ends of the
  interval round to it, otherwise run the exact model `fpu64.js` as before. Slots 1 and 2 no longer recompute the parts of their curves that do not depend on time. Processor time per frame before / after, in node (different loads,
  so only the order of magnitude counts): slot 2 21 / 6, slot 4 38 / 15, slot 5 36 / 14, slot 8 34 / 17, slot 12 24 / 10 ms.
- **Browser test** (`node tools/fftest.mjs`, headless snap Firefox, 61 refreshes/s, 2026-12-27, run in pieces with `--parts`, load average 2-5): In 14 stretches of 4.5-6 s, one or more in every part, every frame that was current at a display refresh was shown at it, 4276 of 4276: 59-60 different pictures a second in the parts that run at the native rate (45 in the first stretch, which begins with a still picture). One check failed once (the text of the page read before its first refresh, in the test, not the player), passed when repeated. A 60 Hz screen
  cannot show all 70. Pause holds clock and frame; 35/35 seeks show the right frame with 0 differing canvas bytes against the chained run in node, longest 1.4 s (0.3 s since the saved states; the whole test repeated with them, all passed); end of the music and playing again work; no console error.
  With more load (8-14) three runs on 2026-12-26, on versions a little slower, had one to three parts under the test's limit of 95 % on time (worst: slot 9, 248 of 342); not tried on a slower machine.
- **Firefox**: the page froze for good in 3 test runs while the clock read `AudioContext.outputLatency`; without it 60/60 loads play. The player no longer reads it in any browser, so the picture is early by
  the sound output's delay (not measured).
- Not checked: Chrome and Safari, phones, and the sound, which nobody has listened to (libopenmpt is not the original MIDAS player).

## Known limits
- libm (sin/cos/atan2/pow2/log) are double-double, correctly rounded in practice; Unicorn uses the host glibc for these x87 ops and still differs from them on rare inputs, which none of the frames hit.
- The bilinear blend loop at 0x3098c is replaced by a native JS loop (`re/rc/patches.txt`, ~2.5x faster, bit-identical on all frames).
- Frame 5552 on: the tick table says 0 ticks for 5552, the wait loop would never end; `core.mjs` borrows one ISR after 1000 spins and takes it from the next frame (and, with ~1 tick per frame after that, keeps doing so to the end). The golden frames 5552-5818 were captured with the same rule, so they check the recompile, not this rule. The port counts one tick for that frame (`timeline.js`).
- `re/rc/run.mjs` has no borrow rule and hangs at 5552; use `chk.mjs` for the full demo.
