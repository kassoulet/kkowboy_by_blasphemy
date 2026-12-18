// fpu53.js - x87 arithmetic at 53-bit precision, round to nearest: plain doubles. The demo's load-time precalc (before the
// emulator-restored CW 0 of the captured run took over) ran at the start-up control word; the values it left in memory are
// reproduced by double arithmetic (and also by the 64-bit model: the oracle snapshot cannot tell them apart; see re/NOTES.md
// Session 21).
export const add = (a, b) => a + b, sub = (a, b) => a - b, mul = (a, b) => a * b, div = (a, b) => a / b, sqrt = Math.sqrt;
