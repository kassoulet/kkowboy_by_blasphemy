// random.js - the C library's rand() (0x50b98): 15 bits of a linear congruential generator. Two parts seed it from the clock, xor a constant: slot 5 when the demo
// loads (0x2eb30), slot 9 when it starts (0x2746b). CLOCK is what time() returned in the captured run: the emulator's fixed date, 4 April 1997, 15:00 UTC,
// not a value from the demo. Another start of the original gives other text positions and other rings.
export const CLOCK = 0x33451770;
export class Random {
  constructor(seed) { this.state = seed >>> 0; }
  next() { this.state = (Math.imul(this.state, 0x41c64e6d) + 0x3039) >>> 0; return (this.state >>> 16) & 0x7fff; }
}
