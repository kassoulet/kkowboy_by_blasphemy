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
// golden schedule: cumulative ISR count at the blit of frame k (frame 0 = the snapshot)
export const goldenTicks = (() => { const a = new Int32Array(TICK_DIGITS.length + 1); a[0] = TICKS0; for (let i = 0; i < TICK_DIGITS.length; i++) a[i + 1] = a[i] + parseInt(TICK_DIGITS[i], 36); return a; })();
export const renderTime = k => clock(COUNT0 + goldenTicks[k - 1]);   // t passed to render() for frame k >= 1
// script slots: music position range, counter value at which the music reached the start position and at which each listened-to
// position was reached (measured on the recompile oracle, re/oracle/timeline.mjs; still to be derived from the XM's order/row timing),
// frame range on the golden schedule
export const SCRIPT = [
  { slot: 0, startPos: 0x000, endPos: 0x500, startCount: 0, frames: [1, 416], events: { 0x420: 1619 } },
];
