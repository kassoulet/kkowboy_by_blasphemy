// demo.js - the script runner: the readable twin of the main loop 0x1d9d8 (re/NOTES.md Session 16).
// Parts run strictly in sequence. At each frame start the music-position changes that happened since the last frame are replayed:
// they start the current entry (setup(t0), t0 = the clock at the tick the start position was reached), are forwarded to the
// running part (event(pos, time)) and mark it done when its end position is reached. The part renders that frame anyway
// (render(t) is called before the done test), and the next part starts on the following frame.
// Frames are rendered one after the other from frame 1 (the golden's first frame): state is carried from frame to frame and from
// part to part, as in the original. Timing comes from timeline.js (the golden's tick schedule).
import { SCRIPT, endCount, frameCount, clock } from './timeline.js';
import { SunScene } from './scenes/sun.js';
import { PurpleScene } from './scenes/purple.js';
import { WarpScene } from './scenes/warp.js';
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
  // assets: { rast: Uint8Array (RAST.PNG grey), logo: sprite (KKLOGOO.PNG), os: [3 sprites] (OS1-3.PNG) }
  constructor(assets) {
    this.parts = [new SunPart(new SunScene(assets.rast, assets.logo, introState)), new PurpleScene(assets.os), new WarpScene()];
    this.surface = new Uint32Array(512 * 256);
    // the golden starts in the middle of slot 0, already set up
    this.slot = 0; this.started = true; this.k = 0; this.delivered = new Set();
    this.parts[0].setup(clock(SCRIPT[0].startCount));
  }
  get ported() { return this.parts.length; }
  // render frame k = this.k + 1 into this.surface (with the flip's border blanking); returns the slot that rendered it
  step() {
    const k = ++this.k, c = frameCount(k), t = clock(c);
    let s = this.slot;
    if (!this.started) {
      if (SCRIPT[s].startCount > c) throw new Error('frame ' + k + ': slot ' + s + ' not started (the main loop would wait)');
      if (s >= this.parts.length) throw new Error('frame ' + k + ': slot ' + s + ' is not ported yet');
      this.parts[s].setup(clock(SCRIPT[s].startCount)); this.started = true;
    }
    const ev = SCRIPT[s].events;
    for (const pos of Object.keys(ev).map(Number).sort((a, b) => ev[a] - ev[b]))
      if (ev[pos] <= c && !this.delivered.has(s + ':' + pos)) { this.delivered.add(s + ':' + pos); this.parts[s].event(pos, clock(ev[pos])); }
    this.parts[s].render(t, this.surface);
    clearBorder(this.surface);
    if (endCount(s) <= c) { this.slot++; this.started = false; }
    return s;
  }
}
