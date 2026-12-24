// timeline.js - the demo clock and script timing.
// The demo time is a 70 Hz tick counter (MIDAS timer ISR, 0x10c9a0) read as t = count * 100 / 70 in 1/100 s, computed on the x87 at
// 24-bit precision (0x1de70). A part's render(t) of frame k gets the count as it was when frame k started, i.e. after the ticks of
// frame k-1. The golden schedule (re/rc/ticks.json, flip-locked: see README) gives the ticks per frame; the counter was already at 118
// before the first ISR of the golden (loading time).
// Script (re/NOTES.md Session 16): 13 parts in sequence, each started and stopped by the music position (order << 8 | row) of the XM;
// the start time t0 a part gets is the clock at the tick where the music reached its start position. Music-position events a part
// listens to (vtable +0x10) carry that tick's time too.
import { TICKS0, TICK_DIGITS } from './data/ticks.js';
export const COUNT0 = 118;
export const clock = count => Math.fround(Math.fround(count * 100) / 70);
// golden schedule: cumulative ISR count at the blit of frame k (frame 0 = the snapshot). At least one tick per frame: the demo waits for one before
// it shows a picture; the recorded schedule has a single 0 (frame 5552), where the recompile delivers one too
export const goldenTicks = (() => { const a = new Int32Array(TICK_DIGITS.length + 1); a[0] = TICKS0; for (let i = 0; i < TICK_DIGITS.length; i++) a[i + 1] = a[i] + Math.max(1, parseInt(TICK_DIGITS[i], 36)); return a; })();
export const renderTime = k => clock(COUNT0 + goldenTicks[k - 1]);   // t passed to render() for frame k >= 1
// script slots: music position range, counter value at which the music reached the start position (= the end position of the
// previous slot: parts run strictly in sequence) and at which each listened-to position was reached (measured on the recompile
// oracle: entry start times at +0xe, part event times; still to be derived from the XM's order/row timing)
// slots 6 and 7 react to every music row. A row lasts 5.6 ticks (0.08 s at 70 Hz); the offset is fitted: all 510 rows measured on the oracle
// (tools/slot_cues.mjs) are reproduced.
function rows(from, to) {
  const ev = {}, index = p => (p >> 8) * 64 + (p & 255), i0 = index(0x100b);
  for (let i = index(from); i <= index(to); i++) ev[(i >> 6) << 8 | (i & 63)] = Math.floor((55786 + 56 * (i - i0)) / 10);
  return ev;
}
export const SCRIPT = [
  { slot: 0, startPos: 0x000, endPos: 0x500, startCount: 0, events: { 0x420: 1619 } },
  { slot: 1, startPos: 0x500, endPos: 0x80a, startCount: 1801, events: { 0x510: 1888, 0x534: 2089, 0x610: 2246, 0x630: 2425, 0x710: 2605, 0x732: 2795 } },
  { slot: 2, startPos: 0x804, endPos: 0xa0a, startCount: 2929, events: { 0x810: 2963, 0x820: 3053, 0x830: 3142, 0x900: 3232, 0x910: 3321, 0x920: 3411, 0x930: 3501, 0x934: 3523, 0x93a: 3557, 0x93e: 3579 } },
  { slot: 3, startPos: 0xa0a, endPos: 0xc0a, startCount: 3669, events: { 0xa18: 3747, 0xa1c: 3769, 0xa2a: 3848, 0xb0a: 4027, 0xb18: 4105, 0xb1c: 4128, 0xb2a: 4206, 0xb30: 4240 } },
  { slot: 4, startPos: 0xc0a, endPos: 0xe0a, startCount: 4387, events: { 0xc14: 4441, 0xc1a: 4475, 0xc24: 4531, 0xc2a: 4565, 0xc34: 4621, 0xc3a: 4654,
    0xd04: 4710, 0xd0a: 4744, 0xd14: 4800, 0xd1a: 4833, 0xd24: 4889, 0xd2a: 4923, 0xd34: 4979, 0xd3a: 5013, 0xe04: 5069 } },
  { slot: 5, startPos: 0xe0a, endPos: 0x100a, startCount: 5103, events: { 0xf0a: 5214 } },
  { slot: 6, startPos: 0x100a, endPos: 0x1310, startCount: 5575, events: rows(0x100b, 0x130f) },
  { slot: 7, startPos: 0x1310, endPos: 0x180a, startCount: 6682, events: rows(0x1311, 0x1809) },
  { slot: 8, startPos: 0x180a, endPos: 0x1a0a, startCount: 8442, events: { 0x1934: 9033 } },
  { slot: 9, startPos: 0x1a0a, endPos: 0x1c0a, startCount: 9159, events: rows(0x1a0b, 0x1c09) },
  { slot: 10, startPos: 0x1c0a, endPos: 0x1f0a, startCount: 9875, events: rows(0x1c0b, 0x1f09) },
  { slot: 11, startPos: 0x1f0a, endPos: 0x230a, startCount: 10950, events: { 0x200a: 11307, 0x210a: 11665 } },
  { slot: 12, startPos: 0x230a, endPos: 0x2610, startCount: 12386, events: { 0x250a: 13099 } },
];
// counter value at which slot s is marked done (its end position reached), when known
export const endCount = s => SCRIPT[s + 1] ? SCRIPT[s + 1].startCount : Infinity;
// demo clock at the start of frame k (what render() gets), as a tick count
export const frameCount = k => COUNT0 + goldenTicks[k - 1];
// the same clock once a 3D face drawer has loaded CW 0xb3f (slot 3's first frame on): 0x1de70 at 64-bit precision, round up,
// returned as a double (count * 100 / 70, both steps rounded up)
import * as E64 from './fpu64.js';
export const clock64 = count => E64.toF64(E64.div(E64.mul(E64.ext(count), E64.ext(100), 2), E64.ext(70), 2), 2);
