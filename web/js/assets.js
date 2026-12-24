// assets.js - everything the demo loads from KKOWBOY.DAT, decoded: the argument of Demo (demo.js).
import { readDat } from './dat.js';
import { decodePng } from './png.js';
import { makeSprite } from './sprite.js';
// dat: the bytes of KKOWBOY.DAT; inflate(bytes) -> bytes: zlib decompression, may be async
export async function loadAssets(dat, inflate) {
  const files = readDat(dat), png = n => decodePng(files.get(n), inflate);
  const a = { files, png, rast: (await png('rast.png')).pixels, logo: makeSprite(await png('kklogoo.png')), os: [], circles: [] };
  for (const n of ['os1.png', 'os2.png', 'os3.png']) a.os.push(makeSprite(await png(n)));
  a.objekkt = files.get('objekkt.3ds'); a.glenzb = await png('glenzb.png');
  a.amokk = files.get('amokk2.3ds'); a.cldsmap = await png('cldsmap2.png');
  for (let i = 0; i < 8; i++) a.circles.push(await png(`circ00${i}0.png`));
  a.thingie = files.get('thingie3.3ds'); a.coloursp = await png('coloursp.png'); a.clrtext = await png('clrtext.png');
  for (const n of ['kkbback', 'kkbtop', 'kkbbot', 'font', 'topleft', 'botleft', 'right', 'tuntex2r', 'tuntex3r', 'stefenv', 'pillds4']) a[n] = await png(n + '.png');
  a.soejler = files.get('soejler.3ds');
  a.spirals = []; for (let i = 1; i <= 4; i++) a.spirals.push(await png(`spiral${i}.png`));
  a.hair = files.get('hair.3ds'); a.oraflare = await png('oraflare.png');
  a.indi = await png('indi.png'); a.credits = [await png('credits1.png'), await png('credits2.png')];
  a.slidein = files.get('slidein.3ds'); a.endscr = await png('endscr.png');
  a.abc = []; for (let i = 0; i < 20; i += 2) a.abc.push(await png(`abc800${String(i).padStart(2, '0')}.png`));
  return a;
}
