// demo.js - the script runner: the readable twin of the main loop 0x1d9d8 (re/NOTES.md Session 16).
// Parts run strictly in sequence. At each frame start the music-position changes that happened since the last frame are replayed:
// they start the current entry (setup(t0), t0 = the clock at the tick the start position was reached), are forwarded to the
// running part (event(pos, time)) and mark it done when its end position is reached. The part renders that frame anyway
// (render(t) is called before the done test), and the next part starts on the following frame.
// Frames are rendered one after the other from frame 1 (the golden's first frame): state is carried from frame to frame and from
// part to part, as in the original. Timing comes from timeline.js (the golden's tick schedule).
import { SCRIPT, cueCount, reached, startCounts, frameCount, firstFrames, clock } from './timeline.js';
import { SunScene } from './scenes/sun.js';
import { PurpleScene } from './scenes/purple.js';
import { WarpScene } from './scenes/warp.js';
import { GlenzScene } from './scenes/glenz.js';
import { AmokkScene } from './scenes/amokk.js';
import { ThingieScene } from './scenes/thingie.js';
import { BlobScene } from './scenes/blob.js';
import { ClothScene } from './scenes/cloth.js';
import { SoejlerScene } from './scenes/soejler.js';
import { RingsScene } from './scenes/rings.js';
import { HairScene } from './scenes/hair.js';
import { TunnelScene } from './scenes/tunnel.js';
import { SlideInScene } from './scenes/slidein.js';
import { clearBorder } from './surface.js';

// slot 0 keeps its original interface (render(t, t0, fadeFrom, surface)); this gives it the part interface
const BEFORE = [111, 115];
class SunPart {
  constructor(scene) { this.scene = scene; this.t0 = 0; this.fadeFrom = null; }
  // The capture starts in the middle of the scene, 1.6 s in. What the scene carries over then is what the two frames before leave, starting from zero: the
  // radii of the points off the screen, and the disc scale. Captured: the two tick counts.
  setup(t0) {
    this.t0 = t0; this.fadeFrom = null; this.scene.scale = 0; this.scene.radius.fill(0);
    for (const count of BEFORE) this.follow(clock(count, 0));
  }
  event(pos, time) { if (pos === 0x420) this.fadeFrom = time; }
  follow(t) { this.scene.follow(t, this.t0); }
  render(t, surface) { this.scene.render(t, this.t0, this.fadeFrom, surface); }
}

// A part has setup(t0), event(pos, time), render(t, surface) and, when a frame leaves something behind for the next one, follow(t): the
// same as render without the drawing. The other parts are functions of the time and the cues alone.
export class Demo {
  static PORTED = 13;   // slots 0-12: all of them
  // assets: { rast: Uint8Array (RAST.PNG grey), logo: sprite (KKLOGOO.PNG), os: [3 sprites] (OS1-3.PNG), objekkt: OBJEKKT.3DS bytes,
  //   glenzb: GLENZB.PNG decoded, amokk: AMOKK2.3DS bytes, circles: [CIRC0000.PNG .. CIRC0070.PNG] and cldsmap: CLDSMAP2.PNG decoded,
  //   thingie: THINGIE3.3DS bytes, coloursp / clrtext: COLOURSP.PNG / CLRTEXT.PNG, kkbback / kkbtop / kkbbot: KKB*.PNG decoded, abc: the ten ABC800*.PNG, font / topleft / botleft / right: *.PNG decoded,
  //   soejler: SOEJLER.3DS bytes, tuntex2r / tuntex3r / stefenv / pillds4: *.PNG decoded,
  //   spirals: [SPIRAL1.PNG .. SPIRAL4.PNG] decoded, hair: HAIR.3DS bytes, oraflare: ORAFLARE.PNG decoded,
  //   indi: INDI.PNG, credits: [CREDITS1.PNG, CREDITS2.PNG] decoded, slidein: SLIDEIN.3DS bytes, endscr: ENDSCR.PNG decoded }
  // only: the slots this one is for (saveAhead); saved: the store it shares
  constructor(assets, only = null, saved = new Map()) {
    this.assets = assets; this.saved = saved;
    const make = [() => new SunPart(new SunScene(assets.rast, assets.logo)), () => new PurpleScene(assets.os), () => new WarpScene(),
      () => new GlenzScene(assets.objekkt, assets.glenzb), () => new AmokkScene(assets.amokk, assets.circles, assets.cldsmap),
      () => new ThingieScene(assets.thingie, assets.coloursp, assets.clrtext), () => new BlobScene(assets.kkbback, assets.kkbtop, assets.kkbbot),
      () => new ClothScene(assets.abc, assets.font, assets.topleft, assets.botleft, assets.right),
      () => new SoejlerScene(assets.soejler, assets.tuntex2r, assets.tuntex3r, assets.stefenv, assets.pillds4),
      () => new RingsScene(assets.spirals), () => new HairScene(assets.hair, assets.oraflare),
      () => new TunnelScene(assets.indi, assets.credits), () => new SlideInScene(assets.slidein, assets.endscr)];
    this.parts = make.map((part, s) => !only || only.includes(s) ? part() : null);
    this.surface = new Uint32Array(512 * 256);
    // the golden starts in the middle of slot 0, already set up
    this.slot = 0; this.started = true; this.k = 0; this.delivered = new Set();
    this.drawn = 0; this.run = 1;   // the frame in this.surface, and the first of the unbroken run of drawn frames it ends
    // x87 rounding: to nearest (control word 0x37f, set while loading) until slot 3's face drawers load 0xb3f (round up), which stays;
    // the clock (frame time, start and event times, all read at the frame boundary) follows it
    this.rounding = 0;
    this.parts[0]?.setup(clock(startCounts[0], 0));
  }
  get ported() { return this.parts.length; }
  static firstFrame(s) { return firstFrames[s]; }
  // which of n workers draws frame k: they take turns, but slot 11 needs all its pictures in one place
  static owner(k, n) { return Demo.slotOf(k) === 11 ? 0 : k % n; }
  static slotOf(k) { let s = firstFrames.length - 1; while (firstFrames[s] > k) s--; return s; }
  // jump: the next step() draws the first frame of slot s
  startAt(s) { this.slot = s; this.started = false; this.k = firstFrames[s] - 1; this.rounding = s > 3 ? 2 : 0; this.delivered.clear(); }
  // ---- saved states: slots 7, 10 and 11 go on from their last frame, so a jump into them had to run through the part from its start ----
  // Every SAVE_EVERY frames such a part's state is kept, the first time a frame is passed, whatever for: this.saved, frame -> state. For slot 11 with the
  // picture, and only when it is the one of an unbroken run. saved = null: none are kept or used.
  save() {
    const { slot: s, k } = this, part = this.parts[s], { SAVE_EVERY, SAVE_PICTURE, warmUp } = part.constructor, n = k - firstFrames[s];
    if (!this.saved || !SAVE_EVERY || (n + 1) % SAVE_EVERY || this.saved.has(k)) return;
    if (SAVE_PICTURE && !(this.drawn === k && this.run <= k - warmUp(n))) return;
    this.saved.set(k, { k, slot: s, delivered: [...this.delivered], rounding: this.rounding, part: part.save(), picture: SAVE_PICTURE ? this.surface.slice() : null });
  }
  load(state) {
    this.k = state.k; this.slot = state.slot; this.started = true; this.delivered = new Set(state.delivered); this.rounding = state.rounding; this.parts[this.slot].load(state.part);
    if (state.picture) { this.surface.set(state.picture); this.drawn = this.k; this.run = firstFrames[this.slot] - 1; }   // as good as drawn from the start on
  }
  // Fills the store before anybody jumps: a Demo of its own runs through the stretches [slot, first, last frame of the slot] (all of it when they are left out).
  // A generator, one frame per step, for idle moments
  *saveAhead(stretches) {
    const demo = new Demo(this.assets, [7, 10, 11], this.saved);
    for (const [s, a = 0, b = firstFrames[s + 1] - firstFrames[s] - 1] of stretches) {
      const from = demo.aim(firstFrames[s] + a), end = firstFrames[s] + b;   // for the start of slot 11 it begins with slot 10's last picture
      while (demo.k < end) { demo.step(s === 11 && demo.k + 1 >= from); yield; }
    }
  }
  // get ready to show frame k, from any state: goes to the start of its part, or to a saved state, when that is behind or in another part or nearer. Returns the first
  // frame that has to be drawn, k itself in most parts (see warmUp in soejler.js and tunnel.js); the ones before it only need step(false).
  aim(k) {
    const s = Demo.slotOf(k), before = this.parts[s].constructor.warmUp?.(k - firstFrames[s]) ?? 0, from = k - before, start = Demo.slotOf(from);
    const drawn = this.drawn === this.k && this.run <= from;   // everything from there on is in the picture already
    const far = this.k >= k || this.k < firstFrames[start] - 1 || this.k >= from && !drawn;
    let near = null; if (this.saved) for (const q of this.saved.values()) if (q.k < (q.picture ? k : from) && q.slot >= start && q.k > (near ? near.k : far ? 0 : this.k + (q.picture ? 0 : 10))) near = q;   // a few steps are cheaper than loading
    if (near) { this.load(near); return Math.max(near.k + 1, from); }
    if (far) this.startAt(start);
    return from;
  }
  // render frame k = this.k + 1 into this.surface (with the flip's border blanking); returns the slot that rendered it.
  // draw = false: only what the next frames need
  step(draw = true) {
    const rc = this.rounding, clk = count => clock(count, rc), k = ++this.k, c = frameCount(k); let t = clk(c);
    const s = this.slot;
    if (!this.started) {
      if (s >= this.parts.length) throw new Error('frame ' + k + ': slot ' + s + ' is not ported yet');
      this.parts[s].setup(clk(startCounts[s])); this.started = true;
      if (this.parts[s].constructor.resetsFpu) t = clock(c, 0);   // the clock is read again after setup, at round to nearest
    }
    const ev = SCRIPT[s].events;
    for (const pos of Object.keys(ev).map(Number).sort((a, b) => ev[a] - ev[b]))
      if (reached(ev[pos], c, rc) && !this.delivered.has(s + ':' + pos)) { this.delivered.add(s + ':' + pos); this.parts[s].event(pos, clk(ev[pos])); }
    this.time = t;
    if (draw) { this.parts[s].render(t, this.surface); if (this.drawn !== k - 1) this.run = k; this.drawn = k; } else this.parts[s].follow?.(t);
    const over = reached(cueCount(SCRIPT[s].endPos), c, rc); if (s === 3) this.rounding = 2;
    if (draw && !this.parts[s].ownBorder) clearBorder(this.surface);   // slot 4 flips a taller buffer: other border
    if (over && s + 1 < this.parts.length) { this.slot++; this.started = false; } else this.save();
    return s;
  }
}
