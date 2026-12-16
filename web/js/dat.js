// dat.js - reader for KKOWBOY.DAT ("Blasphemy Library File"): every payload byte is XORed with 0x2a; a plain directory of
// 21-byte entries (name[13] NUL padded, u32 size, u32 offset) sits at the end of the file, starting at the first entry name.
export function readDat(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map();
  const nameAt = p => { let s = ''; for (let i = 0; i < 13 && bytes[p + i]; i++) s += String.fromCharCode(bytes[p + i]); return s; };
  const isName = s => /^[A-Z0-9_]+\.[A-Z0-9]{3}$/.test(s);
  // the directory is the trailing run of valid entries: scan back from the end in 21-byte steps from a known first entry
  let dir = -1;
  for (let p = bytes.length - 21; p >= 0; p--) if (bytes[p] === 0x41 && nameAt(p) === 'ABC80000.PNG') { dir = p; break; }
  if (dir < 0) throw new Error('KKOWBOY.DAT: directory not found');
  for (let p = dir; p + 21 <= bytes.length && isName(nameAt(p)); p += 21) {
    const size = dv.getUint32(p + 13, true), off = dv.getUint32(p + 17, true), data = new Uint8Array(size);
    for (let i = 0; i < size; i++) data[i] = bytes[off + i] ^ 0x2a;
    files.set(nameAt(p).toLowerCase(), data);
  }
  return files;
}
