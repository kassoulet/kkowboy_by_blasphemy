# kkowboy (Purple & Blasphemy, 1998) - effects, framework, scenes

*kkowboy* by **Purple** and **Blasphemy** (effects code: slyde, vipa; music: mellow-d / tpolm; graphics: thorsten, byter, mads; DirectX code:
rbecue; from `INFOFILE.TXT`). A 505 KB DOS executable (PMODE/W + Watcom C++), a 1.6 MB data file `KKOWBOY.DAT` (57 files: 51 PNG, 6 3D Studio
`.3DS`), a 978 KB XM module played by MIDAS 0.6.2. `KKOWBOYW.EXE` is the DirectX build of the same program (not examined). About 191 s.

This document is about *what the demo draws and how*. The asm-level details are in [WRITEUP-asm.md](WRITEUP-asm.md); how exact the port is, in
the README. Code addresses are linear addresses in the unpacked image. Facts read from the code are marked with their address; descriptions
that come only from looking at the frames are marked *(from the picture)*.

## 0. At a glance

![one frame per part](figures/parts.png)

*Figure: one frame of each of the 13 parts of the script, from the Unicorn golden run (identical to the port's output). Times are
music time, `ticks/70 + 1.6 s` as in the README.*

## 1. Display and timing

* **Truecolour, not palette.** The demo asks the VBE for a 24/32-bit linear mode with the right masks (it picks 0x112, 640x480x24 here) and
  draws a 512x256 window at (64, 112). Everything is rendered into a **512x256 surface of 32-bit pixels** (`00RRGGBB`), the object at
  `[ds:0x10bc7c]`; the flip (0x1d3d0 -> blit 0x59920) converts it to the screen format, 4 pixels at a time for 24 bpp (asm write-up 5).
  The port shows the window with square pixels (2:1); the 640x480 frame around it is black.
* **The clock is the timer, in centiseconds.** 0x1de70 returns `ticks * 100 / (1193181 / 17045)` = `ticks * 100 / 70`: the MIDAS timer runs
  at 70 Hz and the time every part sees is a double in 1/100 s. Parts render `render(t)` once per frame; a frame takes as long as it takes
  (about 30 per second in the captured run, 5818 frames for 13 375 ticks).
* **The script is keyed on the song position** (order<<8 | row). Each change of position is timestamped by the timer callback and replayed by
  the main loop (asm write-up 11), which starts and ends script entries and forwards the event to the running part.

## 2. The script

The main loop (0x1d9d8) walks a null-terminated array of entries at `ds:0x10bd3c`: `{part object, start pos, end pos, started, done, start
time}`. Each part is a C++ object with a vtable `{preload, load, setup(t0), render(t), event(pos, t), end, unload}`. At start-up the main loop
calls every part's `preload` and, unless a flag is set (presumably `-lowmem`), its `load`; with the flag, `load` runs just before the part
starts and `unload` right after it ends (0x1d970..0x1d982, 0x1da03, 0x1da51). `render` is called every frame while the entry is active. The
table, read from the post-init snapshot:

| # | pos (order:row) | frame / time | vtable, render | assets loaded | music cues handled by `event` |
|---|---|---|---|---|---|
| 1 | 00:00 - 05:00 | 0 / 1.6 s | 0x10594c, 0x312d0 | kklogoo, rast | 04:20 |
| 2 | 05:00 - 08:0a | 416 / 25.6 s | 0x1058d4, 0x2e120 | os1, os2, os3 | 05:10 05:34 06:10 06:30 07:10 07:32 (and 04:10, 04:32, which cannot fire) |
| 3 | 08:04 - 0a:0a | 1049 / 41.8 s | 0x1057c4, 0x29bb0 | - | 08:10 08:20 08:30 |
| 4 | 0a:0a - 0c:0a | 1289 / 52.3 s | 0x10592c, 0x2f540 | objekkt.3ds, glenzb | 0a:0a 0a:18 0a:1c 0a:2a 0b:0a 0b:18 0b:1c 0b:2a 0b:30 |
| 5 | 0c:0a - 0e:0a | 1583 / 62.6 s | 0x10588c, 0x2cd20 | circ0000-0070, cldsmap2, amokk2.3ds | rows x4 and xa of every 16, 0c:14 - 0e:0a (16 cues) |
| 6 | 0e:0a - 10:0a | 1929 / 72.8 s | 0x10590c, 0x2ec90 | thingie3.3ds, coloursp, clrtext | 0f:0a |
| 7 | 10:0a - 13:10 | 2151 / 79.5 s | 0x105834, 0x2bc50 | kkbback, kkbtop, kkbbot | 16 positions in 10:12 - 12:3a (and six in 13:xx, which cannot fire) |
| 8 | 13:10 - 18:0a | 2541 / 95.4 s | 0x1056f4, 0x211e0 | abc80000-18, topleft, botleft, right, Font | 13:12 13:3c 14:12 14:3c 15:0a 16:0a 16:1f 17:0a |
| 9 | 18:0a - 1a:0a | 3335 / 120.5 s | 0x1056b4, 0x1eb10 | soejler.3ds, stefenv, stef, pillds4, tuntex2r, tuntex3r | 19:34 |
| 10 | 1a:0a - 1c:0a | 3793 / 130.7 s | 0x105744, 0x28530 | spiral1-4 | rows x2 and xa, 1a:0a - 1c:02 (1a:02 and 1c:0a - 1c:3a cannot fire) |
| 11 | 1c:0a - 1f:0a | 4144 / 141.0 s | 0x1058b4, 0x2d960 | oraflare, hair.3ds | 1d:0a 1e:00 1e:0a |
| 12 | 1f:0a - 23:0a | 4838 / 156.3 s | 0x105714, 0x222e0 | credits1, credits2, indi | 20:0a 21:0a |
| 13 | 23:0a - 26:10 | 5147 / 176.9 s | 0x105694, 0x1e050 | slidein.3ds, endscr | 25:0a (and 19:34, copied from part 9, dead) |

Notes on the table: the entries run strictly one after the other, so an entry becomes current only when the previous one is done (part 3
really starts at 08:0a, not 08:04), and a part's `event` only sees positions from then until its end position: cases outside that window
(part 2's 04:xx, part 7's 13:xx, part 10's 1c:0a and later, part 13's 19:34) are dead code, a hint that the script was re-timed after the effects
were written.
The last frame, 5818, is at 26:10 (192.7 s); then the exit path.

A 14th part class is compiled in but **never scheduled**: vtable 0x1056d4 (load 0x1ed10, render 0x1f4d0), a lofted tunnel built from
`tunnel.3ds` (objects `Loft02`..`Loft10`, `side`, `ws_top`/`ws_bottom`/`ws_back` 00-04) with textures `tuntex01-04.png` and
`s_top/s_bottom/s_back[12].png`. None of these files is in `KKOWBOY.DAT` (only `tuntex2r/3r`, used by part 9), so it was cut before release.
`ringtex.png` and `sintop01.png` are in the DAT but no string in the code names them.

## 3. The library under the parts

The C++ type names left in the binary describe it well: `image`, `image8`, `image8a`, `image32`, `mipmap32`, `gradient` (2D); `vertex`, `face`,
`object`, `scene`, `bsp_object`, `key` (3D); `spline_point`, `spline_line`, `spline_line_point`, `spline_lines_3d`, `hairspline`,
`moving_point`, `metaball`, `intersection` (per-effect helpers); `libsystem` / `dossystem` (the platform layer: DOS here, DirectX in
`KKOWBOYW.EXE`). Pieces used across parts:

* **Paletted pictures expanded every frame.** Most full-screen backgrounds are 8-bit PNGs (`glenzb`, `circ*`, `abc8*`, `kkbback`, `coloursp`,
  `endscr`) kept as `image8` + palette; 0x3aa20 builds a 256-entry 32-bit palette on the stack and expands the picture into the surface with
  one lookup per pixel. That makes pre-rendered loops cheap: part 5 copies the next of eight frames into its background image on cues, part 8
  cycles ten frames.
* **Sprites with alpha** (0x372c0: image, x, y, float alpha, blend function by pointer): logos, credits, the side panels, the four boxes.
* **Brightness** (0x39f00, asm write-up 4): every fade-in/out scales the whole surface through a 256-entry table taken from a precomputed
  512-row multiplication table.
* **A 3D Studio engine.** `.3DS` files are parsed by a table-driven chunk walker (asm write-up 10): meshes, mapping coordinates, cameras, lights
  and the **keyframer tracks** (position, rotation, scale), so camera paths and object motion can be authored in 3D Studio and replayed
  (part 9 renders through the scene's active camera, 0x3ebc0); other parts build their matrices in code (part 5, below). Which part uses
  which tracks was not catalogued. Matrices are 4x4 float (0x43ae0 identity, 0x43b50 multiply, 0x43c10/0x43cb0/0x43d50 rotations about x/y/z,
  0x43e70 translation, 0x44180 inverse). Faces go through a 4096-bucket depth sort and are drawn by virtual `draw()` methods, one class per
  face type (the routines between 0x44320 and 0x49720; not analysed one by one).
* **Antialiased lines** (Wu's algorithm, 0x49950 clip + 0x49830/0x498c0 inner loops) that **add or subtract** a colour with saturation, and
  **antialiased curves** (Catmull-Rom/Hermite, 0x36550 -> 0x361f0 -> 0x36b26) plotted as 2x2 additive splats. Wireframe overlays are drawn
  with these on top of the shaded faces: black edges (subtract) in parts 6, 11 and 13, white lines (add) in parts 7 and 10.

## 4. Part by part

### 4.1 Logo (1.6 - 25.6 s): a halftone K and light rays

![logo](figures/logo.png)

*Figure: the mask `rast.png` (a K in a ring), frame 200, and a x4 zoom of its lower left where the discs are visible.*

This part works in 8 bits. Per frame (0x30f30, frame index `n = chop(0.3 * (t - t0))`, i.e. 30 steps per second):

1. Clear an 8-bit 512x256 buffer (0x7aea60).
2. Rotate a set of **9216 points** (0x7e1a60; 96x96, presumably a grid) by an angle `0.0045 n` (matrix built by 0x2fff0), push them to a
   camera distance `z = 2510 + 2500 sin(0.000448 m + 4.6158)` (`m = 10 n + 540`; clamped at 10), so the grid swings from very close to far
   away, and project them (`x*256/z + 256`, `y*256/z + 128`).
3. For each point that lands on screen, read the mask `rast[sy][sx]` and scale it by `k`, where `k` is `1/350` of the on-screen distance between
   the first two points (computed after the loop, so it lags one frame). If the result exceeds 0.7, stamp an **antialiased disc of that radius**
   (0x30590) with a max blend. The K is thus drawn as a **halftone of dots on a rotating 3D grid**: big merged dots when the grid is close (the
   white sun of the first seconds), small separate ones when it is far.
4. **Radial blur** in place towards a centre that wanders on sines (`256 + 100 sin(m/(120 pi'))`, `128 + 70 sin(m/(90 pi'))` with
   `m = 10 n + 540` and `pi' = 3.1415`), each pixel = 15/16 of a bilinear sample nearer the centre + 1/16 of its old value (asm write-up 6).
   This turns the dots into the beams around the K.
5. Expand through a 256-entry palette into the 32-bit surface.

Then the orange `KKOWBOY` logo (`kklogoo.png`, at 94,34) fades in with alpha `clamp((t - t0 - 700) * 0.002)` (from 7 s to 12 s into the part),
and on the cue 04:20 the whole picture fades to black over 1.67 s (`1 - (t - t_cue) * 0.006` through the brightness scaler).

### 4.2 "purple + blasphemy" (25.6 - 41.5 s)

The group names on a dark teal background with a black swirl. `os1.png` ("purp"), `os2.png` (the swirl with the middle of the line) and
`os3.png` ("asphemy") are three alpha sprites (three calls to 0x372c0) that stand still. Behind them turns a **blue glowing curve in 3D**
(0x2e120): 1024 points, joined by the additive curve drawer (0x36550). Point `i` lies on a ring of radius `80 (0.7 + 0.3 sin(7w + 0.005 d))`
(`w = 2 pi i / 1024`, `d` = time in the part, 1/100 s), so the ring has seven slow waves; around it the curve winds in 256 small loops whose
two radii swell and shrink. The ring is tilted by -0.8 and turns by `0.0031 d`. A point's brightness falls with the cube of its distance, and flashes
(`0.8 + 0.8 * 0.5^(0.018 (t - cue))`) on the cues 05:10, 05:34, 06:10, 06:30, 07:10 and 07:32.

### 4.3 Two curves and a warp (41.5 - 52.3 s)

Render 0x29bb0. Two curves, **blue and orange**, each a coil of 200 points wound around a ring, half a turn apart. The cues
08:10/08:20/08:30 choose another tilt of the camera and bend the figure about the x axis by an angle that grows with x, a bend that halves
every few ticks. Everything is drawn in a small 256x128 view:

1. The view is cleared to a dark blue; the right half of the buffer keeps the picture before. The two curves are added to it.
2. The view is smeared through a **grid of 8x8 cells** whose corners move on cosines: every pixel becomes 7/8 of a bilinear sample
   taken nearer the centre and 1/8 of itself. This is done in place, so a pixel can fetch one that has already been smeared, which draws the streaks out.
3. The view is **doubled** to 512x256 with packed averages (0x298f0, asm write-up 9).
4. The curves are drawn once more on the doubled picture, sharp.

An earlier version of this page called this part "almost black" and said nothing about the curve of the part before. That was an error of our emulation, not of
the demo: see the README, "The error of the first version".

### 4.4 objekkt / glenz (52.3 - 62.6 s)

Background: the 8-bit picture `glenzb.png` (a dimensioned blueprint, "3.9000 m", "22.0000 m"), expanded by 0x3aa20. On it, the 3DS object
`objekkt.3ds` (object `Hedra01`) drawn translucently as a stack of glowing orange layers *(from the picture)*. The part object (0x782ae8) keeps
a palette ramp (fields +0x14/+0x1c, `re/NOTES.md` Session 10) that its `event` handler 0x2faf0 restarts on nine cues (0a:0a ... 0b:30), the
flashes on the beat. This is the part where the x87 starts running with **round-up** rounding (frame 1291), and the first in which an extended-precision compare decided which script entry ran in which
frame (README).

### 4.5 circ frames + amokk2 (62.6 - 72.8 s)

![pre-rendered backgrounds](figures/backgrounds.png)

*Figure: four of the 8-bit backgrounds next to frames that use them: `circ0000` (part 5), `abc80000` (part 8), `glenzb` (part 4), `kkbback`
(part 7).*

The "3d kkowboy" rings are **pre-rendered**: eight 512x256 8-bit frames `circ0000`..`circ0070` (loaded by `preload`, 0x2c7b0). The `event`
handler (0x2cfb0) steps to the next frame (mod 8) and copies it into the background image (0x34610, the image copy) on 16 cues, rows x4 and xa
of every 16-row block from 0c:14 to 0e:0a: the rings advance with the music, not with time. Over them, `amokk2.3ds` (three objects) is rotated
by `t * 0.004` about y and `t * 0.002` about x, and each object is **spherified** every frame (0x2c6e0, from an untouched copy): every vertex at
radius `r` is moved to radius `40 + (r - 40) * s`, with `s_i = 0.8 + 0.4 sin(0.016 t + phi_i) + kick` (`phi` = 0, -0.5, -1) and
`kick = -0.4 * pow(0.5, (t - t_cue) * 0.038)`: each cue squeezes the objects towards a sphere, recovering with a half-life of 0.26 s. On the
x4 cues the objects also step by -10 units along one axis (0x77691c). `cldsmap2.png` (a blue cloud, 256x256) is loaded by the same part, presumably as the
object's environment map *(not traced)*.

### 4.6 thingie3 (72.8 - 79.5 s)

An orange spiky object (`thingie3.3ds`, `Hedra01`/`Hedra02`), flat-shaded, with all its edges drawn on top as **black antialiased lines**: the
setup (0x2ebd0) stores the subtracting Wu loop 0x498c0 in the line function pointer and builds its colour table (0x49720). Background: the
8-bit picture `coloursp.png` plus `clrtext.png`, a 12x6246 strip of rotated text about colorimetry ("the science of colorimetry. In 1931, the
Co..."), running up the left edge. Single cue, 0f:0a.

### 4.7 kkowballs (79.5 - 95.4 s): metaball contours

Classes `metaball` and `intersection`. The field of a few moving metaballs is sampled on a 2D grid (cells of 56 bytes, 26 per row) and the
iso-line is extracted by **marching squares** (0x2a780, table at 0x1061f8, asm write-up 8). The segments are then joined into **smooth curves**
(0x2af00: Hermite segments with tangents from the neighbouring segments) and plotted with additive 2x2 splats (0x36b26). The picture shows two
families of rings crossing like a wire mesh, so the field is evidently sliced in more than one direction (two calls to 0x2a780 in 0x2b210;
the slicing geometry was not decoded). Background `kkbback.png` (blurred vertical stripes), `kkbbot.png` (the orange "kkowballs" bar) and
`kkbtop.png`. 16 live cues between 10:12 and 12:3a.

### 4.8 Greetings (95.4 - 120.5 s)

Background: ten pre-rendered 8-bit frames of a magenta tunnel, `abc80000`..`abc80018` (presumably every other frame of a 20-frame render), cycled *(from the picture)*. On top,
the greetings are written in large letters from `Font.png` (3165x142, a proportional font strip), each word bent and rotated across the screen
*(from the picture)*; the list is the string at 0x1017ad: fudge, prone, sublogic, acme, voxpod, litewerx, tbl, jello, inf, universe, quad,
suburban, impact, qubla, trauma, rebels, distortion, cncd, tpolm, eclipse, astroidea, badsector, spaceballs, endzeit, spinningkids, swamp,
xtatic, soopadoopa, scoopex, tesko, static bytes, orange, goof, exmortis, exceed, summer encounter organizers. The frame of the screen is three
alpha sprites: `topleft.png` ("part = sin(greetings i++); 20 goto 10;"), `botleft.png`, `right.png`. Eight cues from 13:12 to 17:0a.

### 4.9 Soejler (120.5 - 130.7 s): a 3DS set

`soejler.3ds` (Danish *søjler*, pillars): objects `pill01`, `pill02`, `pille01`, `arc01`, `arc04`, `rundtom01/02`, `tag01` (roof), `gulv01`
(floor), looked up by name (0x3e520) and rendered with the scene's active camera (0x3ebc0), whose path presumably comes from the file's
keyframer.
Textures `stef.png` (orange/magenta K triangles), `tuntex2r/3r.png` (the same motif) and the environment map `stefenv.png`. `pillds4.png`
(a gear drawing with "kkotti") is laid over the scene as an alpha sprite. The cue 19:34 starts the fade-out (0x39f00).

### 4.10 Four boxes (130.7 - 141.0 s)

Four 141x141 alpha sprites `spiral1-4.png` ("kk", "ow", "bo", "y", each with a waveform) light up on the beat: the `event` handler records the
time of each cue (rows x2 and xa, i.e. every 8 rows) and the box alpha is `0.2 + k_i * pow(0.5, (t - t_i) * 0.1)` (0x289d1), i.e. it **halves every 0.1 s** after
the cue. This is the `pow` call whose integer-exponent test broke the port (asm write-up 12). Behind the boxes: 3D spline lines
(`spline_lines_3d`, `spline_line`, `spline_line_point`) drawn with the **additive** Wu loop (the setup 0x27fb0 stores 0x49830), the white
spokes; the magenta/yellow arcs and the cone are drawn with the scene code *(not traced in detail)*.

### 4.11 Hair tunnel (141.0 - 156.3 s)

A dark blue tunnel of hexagonal cells, a bright flare sprite (`oraflare.png`) moving through it, and, from about 147 s, an orange ribbon
(`hair.3ds`, objects `Tube01`/`Tube02`) bending through the scene *(from the picture)*. The ribbon's edges are black antialiased lines (the
setup 0x2d870 stores the subtracting loop 0x498c0). Cues 1d:0a, 1e:00, 1e:0a.

### 4.12 Blur tunnel and credits (156.3 - 176.9 s)

![blur tunnel](figures/blurtunnel.png)

*Figure: `indi.png` (256x256, coloured squares) and three frames of the part.*

A textured tunnel (`indi.png`, presumably) is rendered and then **radially blurred in place, in truecolour**: bilinear taps toward a centre
weighted 15/16 plus 1/16 of the old pixel, the three channels computed in one x87 dot product by packing a pixel into a double's mantissa
(0x31470/0x31898, asm write-up 1). The result is the long coloured streaks. Credits: `credits1.png` (slyde :: code, vipa :: code, md :: music,
byter :: 3d, thorsten :: 3d / graphics, mads :: graphics) and the `kkowboy` strip `credits2.png`. Cues 20:0a and 21:0a.

### 4.13 Rings and end screen (176.9 - 192.7 s)

Blue and orange ring segments (`slidein.3ds`) spinning and sliding into each other, with black antialiased edges (the subtracting loop is
installed at 0x1e127), then the end picture `endscr.png` (a grey K with dotted lines) and a fade through the brightness scaler. The demo's
last frame is 5818; the next script entry is the terminator.

## 5. Assets

![assets](figures/assets.png)

*Figure: the 2D assets of `KKOWBOY.DAT` (extracted by `re/extract_dat.py`: the payload is XORed with 0x2a, followed by a directory of 21-byte
entries). P = 8-bit paletted, RGBA/LA = with alpha.*

| file | size, format | used by |
|---|---|---|
| `loading.png` | 512x384 P | loading screen |
| `kklogoo.png`, `rast.png` | 443x82 RGBA, 512x256 L | 1 |
| `os1-3.png` | LA | 2 |
| `objekkt.3ds`, `glenzb.png` | 3DS, 512x256 P | 4 |
| `circ0000-0070.png`, `cldsmap2.png`, `amokk2.3ds` | 8 x 512x256 P, 256x256 RGB, 3DS | 5 |
| `thingie3.3ds`, `coloursp.png`, `clrtext.png` | 3DS, 512x256 P, 12x6246 L | 6 |
| `kkbback.png`, `kkbtop.png`, `kkbbot.png` | 512x256 P, RGBA | 7 |
| `abc80000-18.png`, `Font.png`, `topleft/botleft/right.png` | 10 x 512x256 P, 3165x142 L, RGBA | 8 |
| `soejler.3ds`, `stefenv/stef/tuntex2r/tuntex3r.png`, `pillds4.png` | 3DS, RGB, RGBA | 9 |
| `spiral1-4.png` | 141x141 RGBA | 10 |
| `hair.3ds`, `oraflare.png` | 3DS, 128x128 RGB | 11 |
| `credits1/2.png`, `indi.png` | RGBA, 256x256 RGB | 12 |
| `slidein.3ds`, `endscr.png` | 3DS, 512x256 P | 13 |
| `ringtex.png`, `sintop01.png` | 128x128 RGB, 512x256 RGBA | not referenced by name in the code |

Before the show, the loader also runs a long CPU-bound precalculation (0x54af0..0x54b32, ~4.5 G instructions under emulation, `re/NOTES.md`,
"Timer / MIDAS findings"); what it computes was not identified.

## 6. How it was reverse engineered

Short version (the long one is `re/NOTES.md`): the EXE was unpacked by running its own PMODE/W stub under Unicorn; the program was then run
under an emulated DOS/DPMI/VBE with a virtual 70 Hz timer and MIDAS's "No Sound" device, and every 512x256 frame was captured at the flip
("golden" frames). The part table above was read from the post-init memory snapshot (`ds:0x10bd3c`), the asset names from the load functions'
string references, and the per-part details from the disassembly. The port re-implements every part as readable JavaScript
(`web/js/scenes/`, one module per part), compared byte for byte with the golden frames (all frames from 3 to 5818 identical), with an offline
static recompile of the program as the reference for the values in between; see the README and the last section of the asm write-up.
