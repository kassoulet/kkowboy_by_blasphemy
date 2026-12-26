// timeline.js - the demo clock and script timing.
// The demo time is a 70 Hz tick counter (MIDAS timer ISR, 0x10c9a0) read as t = count * 100 / 70 in 1/100 s, computed on the x87 at
// 24-bit precision (0x1de70). A part's render(t) of frame k gets the count as it was when frame k started, i.e. after the ticks of
// frame k-1. The golden schedule (re/rc/ticks.json, flip-locked: see README) gives the ticks per frame; the counter was already at 118
// before the first ISR of the golden (loading time).
// Script (re/NOTES.md Session 16): 13 parts in sequence, each started and stopped by the music position (order << 8 | row) of the XM.
// Music-position events a part listens to (vtable +0x10) carry the time of the tick at which the music reached them.
import { TICKS0, TICK_DIGITS } from './data/ticks.js';
export const COUNT0 = 118;
export const clock = count => Math.fround(Math.fround(count * 100) / 70);
// golden schedule: cumulative ISR count at the blit of frame k (frame 0 = the snapshot). At least one tick per frame: the demo waits for one before
// it shows a picture; the recorded schedule has a single 0 (frame 5552), where the recompile delivers one too
export const goldenTicks = (() => { const a = new Int32Array(TICK_DIGITS.length + 1); a[0] = TICKS0; for (let i = 0; i < TICK_DIGITS.length; i++) a[i + 1] = a[i] + Math.max(1, parseInt(TICK_DIGITS[i], 36)); return a; })();
// ---- the music: when the player of the original reaches a position (order << 8 | row) of KKOWBOY.XM, in ticks ----
// Read from the module: speed 4 at 125 BPM throughout, so a row lasts 80 ms = 5.6 ticks; every order has 64 rows, except that order 10 plays its rows 0-1
// three times (pattern loop E60 / E62) and order 14 stops after row 19 (pattern break D00). Captured: one constant, the ticks between the counter's zero
// and the first row. 5.7 stands for it: any value in (5.6, 5.8] gives all 873 positions as the recompile saw them (tools/cue_check.mjs).
const rowsBefore = pos => { const order = pos >> 8, row = pos & 255; return order * 64 + row + (order > 10 || order === 10 && row > 1 ? 4 : 0) - (order > 14 ? 44 : 0); };
export const cueCount = pos => Math.ceil((rowsBefore(pos) * 56 + 57) / 10);
const cues = list => Object.fromEntries(list.map(pos => [pos, cueCount(pos)]));
const rows = (from, to) => { const list = []; for (let p = from; p <= to; p = (p & 255) === 63 ? (p | 255) + 1 : p + 1) list.push(p); return cues(list); };   // slots 6, 7, 9 and 10 react to every row
// The script (0x10bd3c): the positions between which each part runs, and those it listens to
export const SCRIPT = [
  { slot: 0, startPos: 0x000, endPos: 0x500, events: cues([0x420]) },
  { slot: 1, startPos: 0x500, endPos: 0x80a, events: cues([0x510, 0x534, 0x610, 0x630, 0x710, 0x732]) },
  { slot: 2, startPos: 0x804, endPos: 0xa0a, events: cues([0x810, 0x820, 0x830, 0x900, 0x910, 0x920, 0x930, 0x934, 0x93a, 0x93e]) },
  { slot: 3, startPos: 0xa0a, endPos: 0xc0a, events: cues([0xa18, 0xa1c, 0xa2a, 0xb0a, 0xb18, 0xb1c, 0xb2a, 0xb30]) },
  { slot: 4, startPos: 0xc0a, endPos: 0xe0a, events: cues([0xc14, 0xc1a, 0xc24, 0xc2a, 0xc34, 0xc3a, 0xd04, 0xd0a, 0xd14, 0xd1a, 0xd24, 0xd2a, 0xd34, 0xd3a, 0xe04]) },
  { slot: 5, startPos: 0xe0a, endPos: 0x100a, events: cues([0xf0a]) },
  { slot: 6, startPos: 0x100a, endPos: 0x1310, events: rows(0x100b, 0x130f) },
  { slot: 7, startPos: 0x1310, endPos: 0x180a, events: rows(0x1311, 0x1809) },
  { slot: 8, startPos: 0x180a, endPos: 0x1a0a, events: cues([0x1934]) },
  { slot: 9, startPos: 0x1a0a, endPos: 0x1c0a, events: rows(0x1a0b, 0x1c09) },
  { slot: 10, startPos: 0x1c0a, endPos: 0x1f0a, events: rows(0x1c0b, 0x1f09) },
  { slot: 11, startPos: 0x1f0a, endPos: 0x230a, events: cues([0x200a, 0x210a]) },
  { slot: 12, startPos: 0x230a, endPos: 0x2610, events: cues([0x250a]) },
];

// ---- the frames ----
let ticks; export let LAST;   // the schedule in use (ticks[k]: the timer's count, from COUNT0, at the end of frame k), and its last frame: the main loop then leaves the script
// demo clock at the start of frame k (what render() gets), as a tick count
export const frameCount = k => COUNT0 + ticks[k - 1];
// Does the frame that starts at count c see a position reached at `count`? 0x1d670 compares the clock on the x87 stack with the time stored as a double. In the
// 64-bit round-up mode (wide) the stored value is rounded up, so at the same count it is the larger one, unless count * 100 / 70 is a whole number
export const reached = (count, c, wide) => c > count || c === count && (!wide || count % 7 === 0);
// A part ends with the frame that sees its end position; the next one starts on the following frame and gets the clock of the frame before as its start
// time. firstFrames[s] = first frame of slot s, startCounts[s] = that start time
export let firstFrames, startCounts;
function place(schedule, last) {
  ticks = schedule; LAST = last; firstFrames = [1]; startCounts = [0]; let k = 1;
  for (let s = 0; s < SCRIPT.length - 1; s++) {
    const end = cueCount(SCRIPT[s].endPos); while (!reached(end, frameCount(k), s > 3 || s === 3 && k > firstFrames[3])) k++;
    startCounts.push(frameCount(k)); firstFrames.push(++k);
  }
}
// The recorded schedule: the frames of the emulated run (5818 pictures, 30 a second on average). The player does not use it; the tools that compare with
// that run do (tools/recorded.mjs).
export let recorded = true;
export function useRecorded() { recorded = true; place(goldenTicks, 5818); }
// The native schedule, the player's: the main loop draws one picture and then waits (0x1d450) until the timer interrupt has come at least once, so a computer
// that is always fast enough shows one picture per tick, 70 a second. Slots 7 and 11 change their picture by a fixed amount per frame drawn (cloth.js: the
// cloth's drift, the scroll's pushes, the background loop; tunnel.js: the smear, whole steps of the camera), so their speed is the computer's: they
// keep the frames of the recorded schedule, by choice. Everything else is a function of the time, or is advanced by the time since the last frame.
export const PER_FRAME = [7, 11];
function useNative() {
  useRecorded();
  const kept = new Map(PER_FRAME.map(s => [frameCount(firstFrames[s] - 1), s])), end = frameCount(LAST), out = [];   // by the count of the frame before the part
  for (let c = frameCount(1); c <= end; c++) {
    out.push(c); if (kept.has(c)) { const s = kept.get(c); for (let k = firstFrames[s]; k < firstFrames[s + 1]; k++) out.push(c = frameCount(k)); }
  }
  recorded = false; const last = out.length; out.push(end + 1); place(Int32Array.from(out, c => c - COUNT0), last);
}
useNative();
// the same clock once a 3D face drawer has loaded CW 0xb3f (slot 3's first frame on): 0x1de70 at 64-bit precision, round up,
// returned as a double (count * 100 / 70, both steps rounded up)
import * as E64 from './fpu64.js';
export const clock64 = count => E64.toF64(E64.div(E64.mul(E64.ext(count), E64.ext(100), 2), E64.ext(70), 2), 2);
