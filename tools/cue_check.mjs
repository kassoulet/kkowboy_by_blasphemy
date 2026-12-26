// tools/cue_check.mjs [LAST]: where timeline.js gets the times of the music positions from. (1) KKOWBOY.XM itself: speed, tempo, rows per pattern, and every effect that
// changes the order of the rows; (2) the recompile: each (position, time) its timer callback 0x1d560 writes to the ring 0x10bd78, against cueCount(position).
import './recorded.mjs';
import fs from 'fs';
import { createOracle } from '../re/oracle/oracle.mjs';
import { cueCount } from '../web/js/timeline.js';
const d = fs.readFileSync(new URL('../web/assets/kkowboy.xm', import.meta.url)), u16 = p => d.readUInt16LE(p), size = d.readUInt32LE(60), orders = [...d.subarray(80, 80 + u16(64))];
const flow = []; let p = 60 + size; for (let i = 0; i < u16(70); i++) {
  const rows = u16(p + 5), end = p + d.readUInt32LE(p) + u16(p + 7); let q = p + d.readUInt32LE(p); const at = orders.flatMap((o, k) => o === i ? [k] : []);
  if (rows !== 64 && at.length) flow.push(`order ${at}: ${rows} rows`);
  for (let r = 0; r < rows; r++) for (let c = 0; c < u16(68) && q < end; c++) {
    const v = [0, 0, 0, 0, 0], b = d[q]; if (b & 128) { q++; for (let k = 0; k < 5; k++) if (b >> k & 1) v[k] = d[q++]; } else for (let k = 0; k < 5; k++) v[k] = d[q++];
    if (at.length && (v[3] === 0xb || v[3] === 0xd || v[3] === 0xf || v[3] === 0xe && [6, 14].includes(v[4] >> 4))) flow.push(`order ${at} row ${r}: ${v[3].toString(16).toUpperCase()}${v[4].toString(16).padStart(2, '0')}`);
  }
  p = end;
}
console.log(`XM: ${orders.length} orders, speed ${u16(76)}, ${u16(78)} BPM; changes of the row order: ${flow.join('; ')}`);
const LAST = +(process.argv[2] || 5818), o = createOracle(), seen = new Set(); let n = 0, bad = 0, at = 0; o.restore(0); at = o.rd32(0x10c978);
while (o.k < LAST) {
  o.step(); for (const end = o.rd32(0x10c978); at < end; at++) {
    const e = 0x10bd78 + (at & 255) * 12, pos = o.rd32(e), count = Math.round(o.rdf64(e + 4) * 0.7); if (seen.has(pos)) continue;   // a looped row: its first time counts
    seen.add(pos); n++; if (cueCount(pos) !== count) { bad++; if (bad < 20) console.log('position', pos.toString(16), 'at', count, 'computed', cueCount(pos)); }
  }
}
console.log(`${n} positions in the ring, ${bad} differing from cueCount`); process.exit(bad ? 1 : 0);
