// demo.js - the script runner: the readable twin of the main loop 0x1d9d8 (re/NOTES.md Session 16).
// Parts run strictly in sequence. At each frame start the music-position changes that happened since the last frame are replayed:
// they start the current entry (setup(t0), t0 = the clock at the tick the start position was reached), are forwarded to the
// running part (event(pos, time)) and mark it done when its end position is reached. The part renders that frame anyway
// (render(t) is called before the done test), and the next part starts on the following frame.
// Frames are rendered one after the other from frame 1 (the golden's first frame): state is carried from frame to frame and from
// part to part, as in the original. Timing comes from timeline.js (the golden's tick schedule).
import { SCRIPT, endCount, frameCount, clock, clock64 } from './timeline.js';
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
import { introState } from './data/intro_state.js';
import { clearBorder } from './surface.js';

// slot 0 keeps its original interface (render(t, t0, fadeFrom, surface)); this gives it the part interface
class SunPart {
  constructor(scene) { this.scene = scene; this.t0 = 0; this.fadeFrom = null; }
  setup(t0) { this.t0 = t0; }
  event(pos, time) { if (pos === 0x420) this.fadeFrom = time; }
  render(t, surface) { this.scene.render(t, this.t0, this.fadeFrom, surface); }
}

export class Demo {
  static PORTED = 13;   // slots 0-12: all of them
  // assets: { rast: Uint8Array (RAST.PNG grey), logo: sprite (KKLOGOO.PNG), os: [3 sprites] (OS1-3.PNG), objekkt: OBJEKKT.3DS bytes,
  //   glenzb: GLENZB.PNG decoded, amokk: AMOKK2.3DS bytes, circles: [CIRC0000.PNG .. CIRC0070.PNG] and cldsmap: CLDSMAP2.PNG decoded,
  //   thingie: THINGIE3.3DS bytes, coloursp / clrtext: COLOURSP.PNG / CLRTEXT.PNG, kkbback / kkbtop / kkbbot: KKB*.PNG decoded, abc: the ten ABC800*.PNG, font / topleft / botleft / right: *.PNG decoded,
  //   soejler: SOEJLER.3DS bytes, tuntex2r / tuntex3r / stefenv / pillds4: *.PNG decoded,
  //   spirals: [SPIRAL1.PNG .. SPIRAL4.PNG] decoded, hair: HAIR.3DS bytes, oraflare: ORAFLARE.PNG decoded,
  //   indi: INDI.PNG, credits: [CREDITS1.PNG, CREDITS2.PNG] decoded, slidein: SLIDEIN.3DS bytes, endscr: ENDSCR.PNG decoded }
  constructor(assets) {
    this.parts = [new SunPart(new SunScene(assets.rast, assets.logo, introState)), new PurpleScene(assets.os), new WarpScene(),
      new GlenzScene(assets.objekkt, assets.glenzb), new AmokkScene(assets.amokk, assets.circles, assets.cldsmap),
      new ThingieScene(assets.thingie, assets.coloursp, assets.clrtext), new BlobScene(assets.kkbback, assets.kkbtop, assets.kkbbot),
      new ClothScene(assets.abc, assets.font, assets.topleft, assets.botleft, assets.right),
      new SoejlerScene(assets.soejler, assets.tuntex2r, assets.tuntex3r, assets.stefenv, assets.pillds4),
      new RingsScene(assets.spirals), new HairScene(assets.hair, assets.oraflare),
      new TunnelScene(assets.indi, assets.credits), new SlideInScene(assets.slidein, assets.endscr)];
    this.surface = new Uint32Array(512 * 256);
    // the golden starts in the middle of slot 0, already set up
    this.slot = 0; this.started = true; this.k = 0; this.delivered = new Set();
    // x87 control word: the captured run's CW 0 (24-bit) until slot 3's face drawers load 0xb3f (64-bit, round up), which stays;
    // the clock (frame time, start and event times, all read at the frame boundary) follows it
    this.cw64 = false;
    this.parts[0].setup(clock(SCRIPT[0].startCount));
  }
  get ported() { return this.parts.length; }
  // first frame drawn by slot s: the one after the frame that saw the previous slot's end position
  static firstFrame(s) { let k = 1; if (s) { while (frameCount(k) < SCRIPT[s].startCount) k++; k++; } return k; }
  // jump: the next step() draws the first frame of slot s. Slots from 3 on redraw the whole surface and share no state, so a jump to
  // them gives the chained run's frames (checked by tools/port_par.mjs on a surface full of noise); slots 1 and 2 are not checked.
  // Slot 11 draws its first frames over slot 10's last picture: a jump to it must start at slot 10.
  startAt(s) { this.slot = s; this.started = false; this.k = Demo.firstFrame(s) - 1; this.cw64 = s > 3; for (const e of [...this.delivered]) if (e.startsWith(s + ':')) this.delivered.delete(e); }
  // render frame k = this.k + 1 into this.surface (with the flip's border blanking); returns the slot that rendered it
  step() {
    const clk = this.cw64 ? clock64 : clock, k = ++this.k, c = frameCount(k); let t = clk(c);
    const s = this.slot;
    if (!this.started) {
      if (SCRIPT[s].startCount > c) throw new Error('frame ' + k + ': slot ' + s + ' not started (the main loop would wait)');
      if (s >= this.parts.length) throw new Error('frame ' + k + ': slot ' + s + ' is not ported yet');
      this.parts[s].setup(clk(SCRIPT[s].startCount)); this.started = true;
      if (this.parts[s].constructor.resetsFpu) t = c * 100 / 70;   // the clock is read again after setup, at round to nearest
    }
    // an event whose count is exactly this frame's start count reaches the part on the next frame (measured: slot 3's 0xb18 at
    // 4105 and 0xb2a at 4206 show in the part object only after frames 1470 / 1512 start; the 7 other such cases in slots 1-3 draw the
    // same either way)
    const ev = SCRIPT[s].events;
    for (const pos of Object.keys(ev).map(Number).sort((a, b) => ev[a] - ev[b]))
      if (ev[pos] < c && !this.delivered.has(s + ':' + pos)) { this.delivered.add(s + ':' + pos); this.parts[s].event(pos, clk(ev[pos])); }
    this.time = t;
    this.parts[s].render(t, this.surface);
    if (s === 3) this.cw64 = true;
    if (!this.parts[s].ownBorder) clearBorder(this.surface);   // slot 4 flips a taller buffer: other border
    if (endCount(s) <= c) { this.slot++; this.started = false; }
    return s;
  }
}
