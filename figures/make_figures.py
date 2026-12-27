#!/usr/bin/env python3
"""Regenerate the write-up figures from the Unicorn golden run and the extracted assets.
Needs re/golden/run5 (git-ignored, see README) and re/assets (re/extract_dat.py).
Usage: ~/venv/bin/python figures/make_figures.py   (from the kkowboyf directory)"""
import json, os, struct, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont

R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
G = os.path.join(R, 're/golden/run5')
A = os.path.join(R, 're/assets')
OUT = os.path.join(R, 'figures')
FONT = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 13)

def index():
    offs, o = [], 0
    with open(os.path.join(G, 'frames.zl'), 'rb') as f:
        while True:
            h = f.read(4)
            if len(h) < 4: return offs
            n = struct.unpack('<I', h)[0]; offs.append(o); f.seek(n, 1); o += 4 + n
IDX = index()
EV = [json.loads(l) for l in open(os.path.join(G, 'ev.jsonl'))]

def frame(k):
    """Frame k of the golden run as an RGB image (records are zlib(512x256x3), B,G,R order)."""
    with open(os.path.join(G, 'frames.zl'), 'rb') as f:
        f.seek(IDX[k]); n = struct.unpack('<I', f.read(4))[0]
        a = np.frombuffer(zlib.decompress(f.read(n)), np.uint8).reshape(256, 512, 3)
    return Image.fromarray(a[:, :, ::-1].copy())

def secs(k): return EV[k][2] / 70 + 1.6     # same approximation as README

def label(im, text, xy=(4, 2)):
    d = ImageDraw.Draw(im)
    x, y = xy
    w = d.textlength(text, font=FONT)
    d.rectangle((x - 2, y - 1, x + w + 2, y + 15), fill=(0, 0, 0))
    d.text((x, y), text, fill=(255, 230, 80), font=FONT)
    return im

def grid(tiles, cols, w, h, pad=4, bg=(24, 24, 24)):
    rows = (len(tiles) + cols - 1) // cols
    out = Image.new('RGB', (cols * (w + pad) + pad, rows * (h + pad) + pad), bg)
    for i, t in enumerate(tiles):
        out.paste(t.resize((w, h), Image.LANCZOS) if t.size != (w, h) else t,
                  (pad + (i % cols) * (w + pad), pad + (i // cols) * (h + pad)))
    return out

# 1. one frame per part (the 13 entries of the script at ds:0x10bd3c)
PARTS = [(300, '1 logo: halftone K + rays'), (700, '2 purple + blasphemy'), (1180, '3 two curves in a warp'),
         (1420, '4 objekkt / glenzb'), (1800, '5 circ frames + amokk2'), (2080, '6 thingie3 net'),
         (2300, '7 kkowballs'), (2900, '8 greetings'), (3480, '9 soejler pillars'),
         (3960, '10 four boxes'), (4740, '11 hair tunnel'), (4990, '12 blur tunnel + credits'),
         (5300, '13 rings + end')]
tiles = [label(frame(k).resize((384, 192), Image.LANCZOS), '%s  %.0fs' % (t, secs(k))) for k, t in PARTS]
grid(tiles, 3, 384, 192).save(os.path.join(OUT, 'parts.png'))

# 2. logo: the RAST.PNG mask, a frame, and a 4x zoom showing the discs and the ray smear
rast = Image.open(os.path.join(A, 'RAST.PNG')).convert('RGB')
f = frame(200)
zoom = frame(200).crop((160, 150, 288, 214)).resize((512, 256), Image.NEAREST)
grid([label(rast, 'RAST.PNG (512x256, L)'), label(f, 'frame 200'), label(zoom, 'frame 200, x4')], 3, 512, 256).save(
    os.path.join(OUT, 'logo.png'))

# 3. antialiased lines: subtractive (black net, part 6) and additive (white contours, part 7), zoomed x4
a = frame(2080).crop((200, 70, 328, 134)).resize((512, 256), Image.NEAREST)
b = frame(2300).crop((100, 150, 228, 214)).resize((512, 256), Image.NEAREST)
grid([label(frame(2080), 'frame 2080'), label(a, 'x4: saturating subtract'),
      label(frame(2300), 'frame 2300'), label(b, 'x4: saturating add')], 2, 512, 256).save(os.path.join(OUT, 'aalines.png'))

# 4. pre-rendered backgrounds against the final frames
pairs = [('CIRC0000.PNG', 1640), ('ABC80000.PNG', 2700), ('GLENZB.PNG', 1420), ('KKBBACK.PNG', 2300)]
tiles = []
for n, k in pairs:
    tiles += [label(Image.open(os.path.join(A, n)).convert('RGB'), n), label(frame(k), 'frame %d' % k)]
grid(tiles, 2, 384, 192).save(os.path.join(OUT, 'backgrounds.png'))

# 5. the true-colour radial blur (part 12) and its texture
tiles = [label(frame(k), 'frame %d' % k) for k in (4900, 5000, 5100)]
tiles.insert(0, label(Image.open(os.path.join(A, 'INDI.PNG')).convert('RGB').resize((512, 256)), 'INDI.PNG (256x256)'))
grid(tiles, 2, 384, 192).save(os.path.join(OUT, 'blurtunnel.png'))

# 6. a contact sheet of the 2D assets in KKOWBOY.DAT
names = ['KKLOGOO', 'RAST', 'OS1', 'OS2', 'OS3', 'GLENZB', 'CIRC0040', 'CLDSMAP2', 'COLOURSP', 'KKBBACK', 'KKBTOP',
         'KKBBOT', 'ABC80010', 'TOPLEFT', 'RIGHT', 'FONT', 'STEFENV', 'STEF', 'PILLDS4', 'TUNTEX2R', 'SPIRAL1',
         'ORAFLARE', 'INDI', 'CREDITS1', 'CREDITS2', 'ENDSCR', 'SINTOP01', 'RINGTEX', 'LOADING']
tiles = []
for n in names:
    im = Image.open(os.path.join(A, n + '.PNG')).convert('RGBA')
    im.thumbnail((248, 124))
    t = Image.new('RGBA', (256, 140), (70, 70, 70, 255))
    t.alpha_composite(im, ((256 - im.width) // 2, 14 + (124 - im.height) // 2))
    t = t.convert('RGB'); label(t, n.lower() + '.png', (2, 0)); tiles.append(t)
grid(tiles, 6, 256, 140).save(os.path.join(OUT, 'assets.png'))
print('ok')
