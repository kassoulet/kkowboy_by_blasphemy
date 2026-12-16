// png.js - minimal PNG decoder (8-bit, non-interlaced: all the demo's images) into raw samples, the way libpng hands them to the demo
// (grey L, grey+alpha LA, RGB, RGBA, or palette indices + palette). inflate(Uint8Array) -> Uint8Array is supplied by the caller
// (node: zlib.inflateSync; browser: DecompressionStream('deflate')), so it may be async.
export async function decodePng(bytes, inflate) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let p = 8, width = 0, height = 0, depth = 0, type = 0, interlace = 0, palette = null; const idat = [];
  while (p < bytes.length) {
    const len = dv.getUint32(p), tag = String.fromCharCode(...bytes.subarray(p + 4, p + 8)), body = bytes.subarray(p + 8, p + 8 + len);
    if (tag === 'IHDR') { width = dv.getUint32(p + 8); height = dv.getUint32(p + 12); depth = body[8]; type = body[9]; interlace = body[12]; }
    else if (tag === 'PLTE') palette = body.slice();
    else if (tag === 'IDAT') idat.push(body);
    else if (tag === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || interlace) throw new Error('png: only 8-bit non-interlaced images are supported');
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[type];
  const z = new Uint8Array(idat.reduce((n, c) => n + c.length, 0)); { let o = 0; for (const c of idat) { z.set(c, o); o += c.length; } }
  const raw = await inflate(z), stride = width * channels, out = new Uint8Array(stride * height);
  for (let y = 0; y < height; y++) {   // undo the per-row filters
    const f = raw[y * (stride + 1)], src = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1)), row = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[row + x - channels] : 0, b = y ? out[row - stride + x] : 0, c = x >= channels && y ? out[row - stride + x - channels] : 0;
      let v = src[x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[row + x] = v;
    }
  }
  return { width, height, channels, type, palette, pixels: out };
}
