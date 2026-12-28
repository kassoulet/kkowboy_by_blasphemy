# kkowboy (Blasphemy & Purple) - asm snippets worth reading

All addresses are linear addresses of the unpacked image (`KKOWBOY.EXE` = PMODE/W 1.33 stub + Watcom C/C++32 flat model, image at 0x10000..0x10b000,
unpacked by `re/unpack_clean.py`). Every listing below was cut from `objdump -D -b binary -mi386 -Mintel --start-address=... flat.bin` on the
post-init snapshot (`re/rc/mkdis.sh`), and constants were read from the same snapshot. Watcom register convention: arguments in EAX, EDX, EBX, ECX,
then the stack; result in EAX (or ST0).

The program is C++ (class names survive in the type information: `$image32$$`, `$metaball$$`, `$hairspline$$`, `$bsp_object$$` ...) with hand-written
assembly in the pixel loops. Its internal surface is **32 bits per pixel** (`00RRGGBB`), 512x256, converted to 24 bpp only at the very end. That
choice drives most of the tricks: three 8-bit channels in one 32-bit register, and in one place three channels in one 64-bit *double*.

What is verified and what is not: the instruction listings, table contents and constants are checked against the binary. Statements about which
scene uses a routine come from call sites found in the disassembly and the call graph of an offline static recompile (`re/rc/`). Where a purpose is
*inferred* (from the picture, not from code), it says so.

---

## 1. Three colour channels in one `double`: the true-colour radial blur (0x31898, weights 0x316f0)

The blur tunnel near the end (part 12, see the effects write-up) smears a 512x256x32 picture towards a centre, in place, with bilinear filtering
**and** a 1/16 feedback of the old pixel. Per pixel that is 5 taps x 3 channels = 15 multiplies. The code does it with **5 `fmul`s**, by packing a
whole pixel into the mantissa of a double:

```
318d3: mov  edx,[ebx*4+0x1718ec0]     ; tap 0 = 0x00RRGGBB
318da: mov  byte [0x1062a8],dh        ; G -> byte 4 of the double at 0x1062a4 (low byte of the high dword)
318e0: and  edx,0xffff00ff            ; B stays in bits 0-7, R in bits 16-23, G hole in 8-15
318e6: mov  [0x1062a4],edx            ; low dword of the double
       ... same for taps 1-3 (0x1062ac, 0x1062b4, 0x1062bc) and the old pixel [edi+ecx*4] (0x1062c4)
3194c: fld  dword [eax+0x17ddec0]     ; weight w0 (eax = (frac_v<<8 | frac_u) & 0xff0, a 16x16 sub-pixel table)
31952: fmul qword [0x1062a4]          ; w0 * packed pixel 0
31958: fld  dword [eax+0x17ddec4]
3195e: fmul qword [0x1062ac]
31964: faddp st(1),st
       ... w2, w3
31982: fld  dword [0x17e1ee0]         ; feedback weight (16.0)
31988: fmul qword [0x1062c4]          ; * packed old pixel
3198e: faddp st(1),st
31990: fstp qword [0x1062cc]          ; round to 53 bits, by the current rounding mode
319a2: mov  edx,[0x1062cc]
319a8: and  edx,0xff00ff              ; B and R lanes
319ae: mov  ebx,[0x1062d0]            ; high dword: G lane in its low byte
319b4: shl  ebx,0x8
319b7: and  ebx,0xffff
319bd: add  edx,ebx
319bf: mov  [edi+ecx*4],edx
```

The five doubles live at 0x1062a4..0x1062cc and their high dwords are **preset to 0x40000000** (read from the snapshot), so each one is
`2 * (1 + L/2^52)` where `L` is the packed lanes `G<<32 | R<<16 | B`. The weights are built at 0x316f0: a 16x16 table of four bilinear weights
`(16-fx)(16-fy)` etc. rescaled to **integers that sum to 240** (`0x3d800000` = 1/16, `0x41700000` = 15, `0x43700000` = 240: three weights are
chopped, the fourth is `240 - sum`), plus the feedback weight 16.0 written to 0x17e1ee0. So the five weights sum to **256**, a power of two:

    sum_i w_i * 2(1 + L_i/2^52) = 512 * (1 + (sum_i w_i L_i / 256) / 2^52)

The exponent absorbs the division by 256, and the mantissa of the result is exactly `sum w L / 256` in every lane at once. Lanes cannot collide:
each lane's weighted sum is at most 256*255, i.e. at most 255 after the /256, and the 8 zero bits between lanes catch the fractional part of the
upper lanes (masked away by `and 0xff00ff` / `and 0xffff`). The only rounding is the `fstp qword`, at the B lane's LSB. Because all weights are
integers stored as floats, every product and sum is exact in the x87's 64-bit mantissa; the result is the bit-exact equivalent of
`(15*bilinear + old) / 16` per channel, with one rounding.

It is also the clearest example of why the port needed a faithful x87: that final rounding follows the **rounding-control field** of the FPU
control word, and from frame 1291 on the guest runs with RC = round up (see section 13).

The driver at 0x31470 walks rows from the centre row outwards (first upwards, `sub ebp,0x800` = one 512x4-byte row per step, then downwards),
each row in two halves (0x31898 and 0x319cc, one per direction). Source and destination are the same buffer (0x1718ec0), so the blur feeds on
its own output; the exact order in which taps are read relative to writes was not traced.

## 2. Xiaolin Wu lines with packed saturating arithmetic (0x49830 add, 0x498c0 subtract)

The antialiased line inner loop draws the two pixels that straddle the ideal line, with complementary coverage, and blends both into the
32-bit surface with a **saturating add (or subtract) of all three channels in one register**:

```
498d6: mov  ecx,[0x17f8b30]          ; colour table base (1 KB aligned)
498dc: shr  ecx,0x2                  ; ecx*4 = base again, low byte free for the index
498df: mov  cl,[0x17f8b43]           ; top byte of the 32-bit error accumulator = coverage
498e5: mov  eax,[edi+esi]            ; pixel on the minor-axis side
498e8: and  eax,0xfefeff             ; clear the LSB of G and R, and the top byte
498ed: sub  eax,[ecx*4]              ; - table[coverage]   (0x00RRGGBB, same mask)
498f4: mov  ebx,eax
498f6: and  eax,0x1010100            ; borrow bits that crossed into bits 8, 16, 24
498fb: mov  edx,eax
498fd: shr  eax,0x7
49900: sub  edx,eax                  ; for each borrow: 0x100-0x002 = 0xfe in the lane below
49902: not  edx
49904: and  ebx,edx                  ; clamp that lane to 0 (or 1)
49906: not  cl                       ; 255 - coverage for the other pixel
49908: mov  [edi+esi],ebx
4990b: mov  eax,[edi]                ; ... same on the main pixel ...
4992b: dec  ebp
4992c: mov  [edi],ebx
4992e: js   0x49947
49930: mov  eax,[0x17f8b3c]          ; slope (0.32 fixed point)
49935: add  edi,[0x17f8b34]          ; step along the major axis
4993b: add  [0x17f8b40],eax          ; error += slope ...
49941: jae  0x498df                  ; ... no carry: same minor coordinate
49943: add  edi,esi                  ; carry out of bit 31 = crossed a pixel boundary
49945: jmp  0x498df
```

What is nice:

* **The error term is the coverage.** The 32-bit accumulator's carry flag says "move one pixel on the minor axis", and its top byte, read
  straight from memory as `byte [0x17f8b43]`, is the fractional position, i.e. the antialiasing weight. No shift, no multiply.
* **Table index without an add.** The colour table (`i * colour`, built at 0x49720) is placed at a 1 KB boundary inside a static buffer
  (`0x32910` rounds 0x17f8330 up to 0x17f8400), so `ecx = base>>2` with `cl` replaced by the index makes `[ecx*4]` the table entry.
* **Guard bits instead of unpacking.** Masking with `0xfefeff` sacrifices the LSB of G and R (and the unused top byte): the carry or borrow
  out of each lane lands in that free bit, `and 0x1010100` collects all three at once, and `m - (m>>7)` turns each into a 7-bit mask (`0xfe`)
  for the lane below. The shift is 7, not 8, so the mask does not clobber the guard bit itself.
* The additive version (0x49830) is identical with `add` and `or ebx,edx` (clamp to 0xfe/0xff). Which one a scene uses is a function pointer,
  `ds:0x107244`: the setup functions store 0x498c0 (parts 6, 11, 13: dark edges) or 0x49830 (part 10: white spokes).

It is not exact saturating arithmetic. Simulating the two sequences on 200 000 random pixel/colour pairs: every channel is within **+-1** of
`clamp(p&mask +- t)`, because a carry/borrow out of B or G changes the guard bit, which is the LSB of the next lane. At 8 bits per channel,
invisible; and it costs 7 integer instructions per pixel for three channels.

![Antialiased lines](figures/aalines.png)

*Figure: dark lines drawn by the subtracting Wu loop (part 6, left: frame 2080, right: x4 zoom) and white curves drawn with the same saturating add
(part 7, contour curves from section 3). Golden frames from the Unicorn run.*

The same `0xfefeff` mask appears in 0x368f0, a pass that clears the guard bits over a whole buffer.

## 3. Curves as chains of 2x2 splats: the magic-number cast and fixed point as an address (0x36b26)

Smooth curves (the metaball contours of part 7; the polyline routine 0x36550 is also called from parts 2 and 3) are cubic Hermite segments
(0x361f0) with Catmull-Rom tangents, half the difference of the neighbouring points (`0x3f000000` = 0.5f at 0x1027b3), evaluated as a 4x2
matrix product and plotted 8 points per segment. Two tricks in the plotter:

```
36b56: fadd dword [0x10681c]          ; 0x59c00000 = 1.5 * 2^52 (as a float)
36b8b: fstp qword [0x1067fc]          ; the integer part of x lands in the low mantissa bits
36b91: fstp qword [0x1067f4]
36c15: mov  eax,[0x1067f4]            ; x as 24.8 fixed point, read as a plain integer
36c1a: mov  ebx,[0x1067fc]
36c20: mov  ecx,[0x106804]            ; end point, same format
36c2c: sub  ecx,eax
36c30: sar  ecx,0x3                   ; 8 steps per segment
36c4f: cmp  eax,[0x1067ec]            ; unsigned compare: negative x is huge -> also rejected
36c55: jae  0x36d64
       ...
36c6f: mov  cl,al                     ; x fraction (8 bits)
36c71: shr  eax,0x8
36c74: mov  dl,bl                     ; y fraction
36c76: xor  bl,bl                     ; y integer * 256 ...
36c78: lea  edi,[edi+eax*4]
36c7d: lea  edi,[edi+ebx*8]           ; ... * 8 = y * 2048 = y * pitch: the fixed-point value IS the row offset
36c82: mov  al,[ecx+0x106828]         ; coverage ramp f(fx)
36c88: not  cl                        ; and f(255-fx) for the neighbour
```

* **`1.5 * 2^52`**: adding it to a value in a double forces the binary point to the bottom of the mantissa, so the low dword after `fstp qword` is
  the rounded integer (two's complement for negatives, thanks to the 1.5). The code then treats the low byte as a fraction, so the
  coordinates are evidently scaled by 256 beforehand (24.8 fixed point). No `fistp`, no control-word change.
* **One compare per axis.** `cmp eax,[limit]; jae` on the fixed-point value rejects both `x < 0` (wraps to a huge unsigned) and `x >= width`.
* **The fixed-point y is already an address**: clearing its fraction byte leaves `y*256`, and `lea [edi+ebx*8]` makes it `y*2048`, one row
  of 512 dwords.
* The splat covers 2x2 pixels (`[edi]`, `[edi+4]`, `[edi+0x800]`, `[edi+0x804]`) with weights from a byte product table (0x106928) and adds the
  colour from a 256-entry table (0x106a28) with exactly the guard-bit saturating add of section 2.

## 4. Lookup tables addressed by the low byte of the base register (0x39e61, 0x3ac20, 0x3ab72)

The brightness scaler used for the fades (`0x39f00(image, s)`, called by parts 1, 2, 9 and 13) multiplies each channel by `s` through a
256-byte table, and indexes it by writing the channel byte **into the low byte of the register holding the 256-aligned table base**:

```
39e61: mov  eax,[esi]        ; 00RRGGBB
39e63: add  esi,0x4
39e66: mov  bl,al            ; ebx = table | B
39e68: mov  dl,ah            ; edx = table | G   (same table, second register)
39e6a: mov  al,[ebx]
39e6c: mov  ah,[edx]
39e6e: ror  eax,0x10         ; bring R down
39e71: add  edi,0x4
39e74: mov  bl,al
39e76: mov  al,[ebx]
39e78: ror  eax,0x10         ; back in place; the top byte is untouched
39e7b: dec  ecx
39e7c: mov  [edi-0x4],eax
39e7f: jne  0x39e61
```

Three lookups for 11 instructions, no shifts or masks to extract the channels. Where the table comes from is the second trick: the row
`round(s*256)` (`fmul 256.0; fadd 0.5; chop`) is looked up in a **512-row multiplication table** built once at 0x3ac20,
`mul[k][c] = min(255, (c*k + 128) >> 8)`, so `s` up to 2.0 (brightening) is free; only for row >= 512 does 0x39d40 build a private 256-byte row,
again on a 256-byte boundary (`0x32910` rounding 0x17e2e80 up). The builder carries a small compiler artefact:

```
3ac4b: imul edx,DWORD PTR [esp+0x8],0x0      ; = 0 ...
3ac60: add  edx,0x80                         ; ... the rounding constant; then edx += k per column
```

The `dither32to8()` routine (0x3ab40, error string at 0x102a00) uses the same addressing for a 2x2 ordered dither: six 256-byte tables at
`ebx`, `+0x100` .. `+0x500` (three per pixel parity), `ebx += 0x600` on odd rows, and the palette index is `tR[r] + tG[g] + tB[b]`. There is no
direct call to it in the disassembly (an indirect use through the image classes was not ruled out).

## 5. Four pixels into three dwords (0x66323), and 565 in two shifts (0x66389)

The final 32 -> 24 bpp conversion to the VBE linear frame buffer (mode 0x112, B,G,R in memory) is unrolled by 4: four loads, three aligned
stores, and the byte shuffling done with partial registers instead of shift/or:

```
6632a: mov  eax,[esi]        ; P0 = x0 r0 g0 b0
6632c: mov  ebx,[esi+0x4]    ; P1
6632f: ror  eax,0x10         ;      g0 b0 x0 r0
66332: mov  ah,bl            ;      g0 b0 b1 r0
66334: ror  eax,0x10         ;      b1 r0 g0 b0  -> bytes b0 g0 r0 b1
66337: mov  [edi],eax
66339: mov  eax,[esi+0x8]    ; P2
6633c: mov  edx,eax
6633e: shl  ebx,0x8          ;      r1 g1 b1 00
66341: mov  bx,ax            ;      r1 g1 g2 b2
66344: ror  ebx,0x10         ;      g2 b2 r1 g1  -> bytes g1 r1 b2 g2
66347: mov  [edi+0x4],ebx
6634a: mov  eax,[esi+0xc]    ; P3
6634d: shl  eax,0x8          ;      r3 g3 b3 00
66350: ror  edx,0x10         ; P2 = g2 b2 x2 r2
66353: mov  al,dl            ;      r3 g3 b3 r2  -> bytes r2 b3 g3 r3
66355: mov  [edi+0x8],eax
```

The neighbouring routines are the other targets of the same blitter: byte-swapped variants (`bswap`, 0x662e9..0x6630e) and two-pixels-per-dword
15/16 bpp packers. In the 565 one, `shr dh,0x2` pre-shifts the green byte *inside* the register so that a single `shr edx,0x3` aligns blue and
green together:

```
66389: mov  edx,[esi]        ; x r g b
6638b: shr  dh,0x2           ; g >> 2 in place
6638e: shr  edx,0x3          ; b>>3 in bits 0-4, (g>>2) in bits 5-10
66391: and  edx,0x7ff
66397: mov  ah,[esi+0x2]     ; r
6639a: and  eax,0xf800
```

(The port replaces this final conversion: it reads the 512x256 window back from the emulated LFB.)

## 6. The 8-bit radial blur with feedback (0x3098c)

The logo's light rays (part 1) are a radial zoom blur of an 8-bit intensity buffer (0x7aea60, 512x256), done in place. The sub-pixel weights
come from a 16x16 table of four bytes at 0x7dea60, indexed by the top 4 bits of the u and v fractions; every entry sums to **16** (checked: all
256 entries):

```
3098c: mov  eax,ebx            ; u (16.16)
3098e: mov  edi,ecx            ; v
30990: and  eax,0xffff
30995: and  edi,0xffff
3099b: sar  eax,0xc            ; 4-bit fractions
3099e: sar  edi,0xc
309a1: shl  eax,0x6            ; * 64
309a4: shl  edi,0x2            ; * 4
309a7: add  eax,edi            ; table index
309a9: movzx edi,byte [eax+0x7dea60]  ; w0 .. w3
       ...
30a3e: imul eax,eax,0xf        ; (sum w_i p_i) * 15      (sum w = 16)
30a41: mov  edi,[esp+0x3c]
30a45: add  edi,edx
30a47: movzx ebp,byte [edi+esi]  ; the destination pixel
30a4b: shl  ebp,0x4            ; * 16
30a4e: add  eax,ebp
30a50: sar  eax,0x8            ; /256 = 15/16 * bilinear + 1/16 * old
```

Like section 1, a power-of-two weight total makes the normalisation a shift, here in integers. The driver 0x30a90 calls 0x30970 for the
four quadrants around the blur centre (passed from 0x31264), with +-1 steps; since source and destination are the same buffer, a ray can grow
within a single pass (inferred from the in-place addressing; the read/write order was not traced). In the port it is `zoomBlur` in
`web/js/scenes/sun.js`; the tunnel of the credits part has a truecolor relative (`smear` in `web/js/scenes/tunnel.js`).

## 7. The halftone logo: float compares done as integer compares (0x31078..0x311b4)

Part 1 projects a rotating grid of 9216 points and samples the logo mask `rast.png` where each point lands. The on-screen test mixes x87 and
integer compares:

```
310f9: test dword [esp+0x44],0x7fffffff   ; z == +-0.0 ?  (one integer test covers both zeros)
31101: jne  0x3110b
31103: mov  dword [esp+0x44],0x3a83126f   ; z = 0.001f
       ...  sx = x*256/z + 256, sy = y*256/z + 128, stored as float32
3113d: fldz
3113f: fcomp dword [edx+0x8a8088]         ; sx > 0 (x87 compare) ...
31148: jae  0x311ba
3114a: cmp  dword [edx+0x8a8088],0x44000000 ; ... and sx < 512.0f as an INTEGER compare
31154: jge  0x311ba
       ...
31163: cmp  dword [edx+0x8d8dc8],0x43800000 ; sy < 256.0f
```

For non-negative IEEE floats, the bit patterns order like the values, so once the sign is known a float can be range-checked with a plain
`cmp` against the pattern of the bound (0x44000000 = 512.0f, 0x43800000 = 256.0f), saving an `fld/fcomp/fnstsw/sahf` round trip.

The point's value `rast[sy][sx] * k` becomes the **radius** of an antialiased disc (0x30590), stamped with a max blend (0x301e0:
`if (v > buf[i]) buf[i] = v`); then section 6 blurs the result; then the buffer is expanded through a 256-entry palette:

```
3127c: 66 60          pushaw              ; 16-bit pusha
3127e: push ebp
3127f: xor  eax,eax
31281: mov  al,[esi+ecx]                  ; esi = 8-bit buffer, ecx = 0x20000 .. 1
31284: mov  ebx,[eax*4+0x9a0154]          ; palette
3128b: mov  [edi+ecx*4],ebx
3128e: dec  ecx
3128f: jne  0x31281
31291: pop  ebp
31292: 66 61          popaw
```

Two small slips in this inline asm (harmless, and reproduced by the port): `pushaw/popaw` save
only the low 16 bits of the registers, and the `dec ecx / jne` loop runs over indices `0x20000 .. 1`, so it converts one byte past the buffer into
one pixel past the 512x256 surface and never writes pixel 0.

## 8. Marching squares with a sign-extending dword load (0x2a780)

Part 7 ("kkowballs") draws contour lines of metaballs. The case table at 0x1061f8 is 16 entries of 4 signed bytes (edge pairs, -1 = none),
read from the snapshot:

    0:-  1:(0,1)  2:(1,2)  3:(0,2)  4:(0,3)  5:(1,3)  6:(0,1)(2,3)  7:(2,3)
    8:(2,3)  9:(0,1)(2,3)  10:(1,3)  11:(0,3)  12:(0,2)  13:(1,2)  14:(0,1)  15:-

and each byte is loaded as

```
2a791: lea  ecx,[ebx*4+0x0]       ; case * 4
2a798: mov  eax,[ecx+0x1061f5]    ; dword ending at the wanted byte (0x1061f8 - 3)
2a79e: sar  eax,0x18              ; = sign-extended byte
2a7a5: test eax,eax
2a7a7: jl   0x2a8fa               ; -1: no (more) segment
```

`movsx` exists, but the compiler (or the author) reads the dword that *ends* at the byte and shifts it down: the `-1` terminator comes out as
`-1` for free. Each segment's endpoints are copied into a list at 0x771388 (16 bytes per segment); 0x2af00 then turns the segment list into
curves (Hermite tangents from the neighbouring segments, `0.5` at 0x101e6c) drawn by section 3's plotter. The grid cells are 56 bytes,
26 per row (`i*1456 + j*56` computed with `lea/shl/sub`, 0x2a7af..0x2a7da).

## 9. A packed average for a 2x horizontal upscale (0x2990f)

Part 3 renders into a smaller image32 and widens it by two with the classic three-channels-at-once average:

```
2990f: mov  eax,[esi]
29911: mov  ebx,[esi+0x4]
29914: mov  [edi],eax              ; copy pixel i
29916: add  esi,0x4
29919: and  eax,0xfefefe           ; drop each channel's LSB ...
2991e: and  ebx,0xfefefe
29924: add  eax,ebx                ; ... so the sum cannot carry across channels
29926: shr  eax,1                  ; (a+b)/2 per channel
29928: mov  [edi+0x4],eax          ; interpolated pixel i+1/2
2992b: add  edi,0x8
2992e: dec  ecx
2992f: jne  0x2990f
```

The same loop is repeated per row (0x299c1); between the widened rows, 0x298f0 fills rows with a `rep movsd` copy of the row above
(0x2999c), and the last two pixels of a row are copied by hand (0x29937..0x29950).

## 10. Depth sort into 4096 buckets, cleared while drawing (0x3ed00, 0x3ed70)

The 3D engine's sort (sorting method 1 or 2, set by 0x3e970; 0 draws in submission order through 0x3ed60) is a bucket sort on the face depth:

```
3ed04: fld  dword [eax+0x1c]       ; z
3ed07: fmul dword [esp+0xc]        ; * scale
3ed0b: fsubr dword [0x102bdf]      ; 4095.0 - z*scale
3ed13: fistp dword [eax]           ; key, rounded by the CURRENT rounding mode
3ed18: cmp  ecx,0x1000             ; unsigned: also drops negative keys
3ed1e: jae  0x3ed41
3ed20: lea  eax,[ecx*4+0x17e3da0]  ; bucket head
3ed2c: cmp  dword [eax],0x0
3ed2f: je   0x3ed48                ; empty: becomes the head
3ed32: mov  eax,[eax]              ; else walk to the tail (FIFO inside a bucket)
...
3ed7e: cmp  edi,[ebx]              ; draw: for each of the 4096 buckets
3ed84: mov  ecx,[edx]
3ed88: call [ecx]                  ;   face->draw()  (virtual: one class per face renderer)
3ed8a: mov  ecx,[edx]
3ed8c: mov  [edx],edi              ;   and zero the link we just followed
```

The drawing walk writes 0 into every link it follows, so the 16 KB of bucket heads are clean for the next frame without a separate clear.
The `fistp` takes whatever rounding mode is live: with RC = up (frame 1291 on) every fractional key goes to the next bucket up (nearer the
viewer, drawn later) instead of the nearest one, which can swap faces that are close in depth. Another reason a port has to follow the
control word exactly.

The scenes themselves come from 3D Studio files: 0x42580 fills a table of `{chunk id, parent, handler}` records (0x4d4d main, 0x3d3d editor,
0x4100 mesh, 0x4110 vertices, 0x4120 faces, 0x4140 mapping, 0x4700 camera, 0x4600 light, 0xb000 keyframer, 0xb020/0xb021/0xb022 position,
rotation, scale tracks ...), and a generic chunk walker dispatches on it, so cameras and objects can carry the animation authored in 3D Studio.

## 11. Music events timestamped in the interrupt, replayed by the main loop (0x1d560, 0x1d670)

The MIDAS timer interrupt (70 Hz, 0x4e568) drives a tick callback, 0x1d560 (registered through 0x4aba0, and also polled by the main loop at
0x1d9e8), which records each change of the song position in a 256-entry ring:

```
1d575: call 0x1ddf0                ; MIDAS position (order<<8 | row)
1d57f: call 0x1de70                ; time = ticks * 100 / 70  (in 1/100 s, as a double)
1d59d: cmp  eax,ecx                ; same position as last time?
1d59f: je   0x1d569
1d5a1: mov  edx,[0x10c978]         ; write index
1d5a7: and  edx,0xff               ; ring of 256
1d5ad: lea  eax,[edx*4+0x0]
1d5b4: sub  eax,edx
1d5b6: shl  eax,0x2                ; * 12 bytes: {pos, double time}
1d5b9: add  eax,0x10bd78
```

The main thread (0x1d670, once per frame) consumes the ring up to "now": every event starts or ends script entries (`{part, start pos, end pos,
started, done, start time}` at 0x10bd3c) and is passed to the current part's virtual `event(pos, time)` with the **time at which the
interrupt saw it**, not the time the frame noticed it. Effects keyed on a row (a flash, a box lighting up) therefore start from the exact
musical instant whatever the frame rate. The test

```
1d6a7: call 0x1de70
1d6ac: fst  qword [esp]
1d6af: fcomp qword [esi+0x4]       ; now (extended, in ST0) vs the stored double
1d6b5: jb   0x1d72e                ; event in the future: stop
```

compares an extended-precision value with a rounded double of the *same* tick count, which is why the order in which entries fire depended on
the emulated x87 rounding (README, Session 12 of `re/NOTES.md`).

## 12. Watcom's `pow`: an integer-exponent test with `frndint` (0x50c00)

```
50c2f: fld   st(1)             ; y
50c31: frndint                 ; rounded by the CURRENT rounding mode
50c33: fcomp st(2)             ; == y ?  -> integer exponent
       ...
50c82: ...                     ; integer path: |y| in [1, 65536) -> fistp, then
50d33: shr  ax,1               ; square-and-multiply:
50d36: jbe  0x50d3c            ;   CF = this bit, ZF = nothing left: one shift tests both
50d38: fmul st,st(0)
       ...
50d09: fldln2                  ; general path: exp(y * ln|x|) via fyl2x + f2xm1/fscale
50d0b: fmul  st,st(2)
50d0f: fabs
50d11: fyl2x
```

The library is classic Watcom (`fstsw` + `sahf` branching, a two-in-one `shr/jbe` loop). The catch is `frndint` under a directed rounding
mode. Part 10 lights its boxes with `alpha = 0.2 + k_i * pow(0.5, (t - t_i) * 0.1)` (0x289d1..0x28a11; the decay halves every 0.1 s after each
cue). When `t - t_i` is exactly 20 (centiseconds), `20 * 0.1` in extended precision is `2 + 1.1e-17`, and under RC = up `frndint` gives **3**:
not an integer, so the general path computes `0.5^(2+1.1e-17)` = 0.25. A port that sees `2.0` takes the integer path, and if its `fistp` then
rounds the exact value up as well, gets `0.5^3`: 23 frames in 3822-4120 of the offline recompile were wrong in the "kk" box until `frndint`
rounded the exact double-double value (README).

## 13. `__CHP` and the control word (0x50ae2)

```
50ae2: push   eax
50ae3: fstcw  [esp]
50ae8: push   dword [esp]
50aeb: mov    byte [esp+0x1],0x1f    ; RC = chop, PC = 24 bits (for the frndint only)
50af0: fldcw  [esp]
50af3: frndint
50af5: fldcw  [esp+0x4]              ; restore
```

Watcom's C cast helper, called before every `fistp` in the C code (`(int)x` truncates). It is the same routine as in other Watcom demos; what
is unusual here is the *rest* of the time. The word changes three times on the way:

| where | loads | effect |
|---|---|---|
| 0x5bb02, 0x69f3d (Watcom start-up) | `fninit`, then 0x127f | 53 bits, to nearest |
| 0x3d016 (`finit` at the start of the normals routine 0x3d000, run while the parts load) | 0x37f | **64 bits**, to nearest: the state in which the demo starts, up to frame 1291 |
| 0x45500 and the other face drawers (`fldcw`, 0x451b7, 0x45968, 0x45daa, ...) | 0xb3f | 64 bits, **round up**, never restored; from frame 1291 to the end |

Later calls of 0x3d000 go back to nearest until the next face. Everything else in this write-up that rounds through the FPU (section 1's `fstp qword`,
section 10's `fistp`, section 12's `frndint`, every `fstp dword` of a vertex) inherits that. The first two are the reason the demo needs its precision: section 1's
trick keeps three colour channels in one number, about 40 bits, and section 3's needs 52. At 24 bits the first gives green edges and the second puts every splat in the corner.

---

## What made the port hard

The port (`web/js/`) is readable JavaScript, one module per part, and gives the same pixels as frames captured from the original under Unicorn
(README). It was checked against an offline static recompile of the whole program (`re/rc/x86js.py`), which had to be made exact first. Two things
took most of the time there, both in the x87, and the port follows the same rules (`web/js/fpu64.js`):

* **Extended precision with directed rounding.** With CW 0xb3f every add/mul/div/sqrt rounds to a 64-bit mantissa *upwards*. JavaScript has
  only round-to-nearest doubles, so each x87 register is kept as a double-double (hi + lo), and the code rounds every result to the
  64-bit grid by RC; float32 stores, `fist`/`fistp` and `frndint` round the exact pair. Each wrong guess showed up as a handful of bytes in some
  frame hundreds of frames later: a float32 slope in the line clipper (frame 1938, the Wu line of section 2), the extended-vs-double compare of
  section 11 (which entry runs in which frame), the `pow` test of section 12 (frames 3822-4120), an `fsqrt` in a matrix inverse
  (0x44180, frame 1587), a negative value in a `frndint` blit position (frame 1933). `re/NOTES.md` Sessions 9-14 log each one.
* **The golden is an emulator, not a PC.** Unicorn (QEMU) computes `fsin/fcos/fpatan/f2xm1/fyl2x` with the host's glibc on doubles, so the
  port uses a double-double libm that agrees with glibc on every input the demo hits. Interrupt timing in the golden is "flip-locked"
  (the ticks of a frame are delivered at the frame-wait loop), not what a real 1997 PC would interleave mid-frame. The result is exact against
  *this* reference (frames 1-5818, 0 differing bytes), not verified against real hardware.
* **A reference can be wrong too.** Until 27 December 2026 the emulator's checkpoint had lost the FPU state, so the first three parts (52 seconds) were computed with
  control word 0, at 24 bits. The recompile started from the same checkpoint, so the two agreed with each other, and the port agreed with both, on
  pictures no PC ever showed: the packed-channel trick of section 1 and the magic-number cast of section 3 need more than 24 bits. See section 13 and the README.
