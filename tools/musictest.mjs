// node tools/musictest.mjs [URL] [--short] [--pictures] : music against picture (musiclib.mjs says how).
//   URL: a live page instead of web/; WEB=DIR: serve another copy of web/
//   --short: start, jumps and pause only; --pictures: only print a fingerprint of the paused picture at each jump time
import { fileURLToPath } from 'url';
import { chiptuneRender, musicTest } from './musiclib.mjs';
const web = fileURLToPath(new URL('../web', import.meta.url));
await musicTest({
  web, root: process.env.WEB, canvas: '#c', ready: 'window.demoReady === true',
  render: await chiptuneRender(web, 'vendor/chiptune3.worklet.js', { interpolationFilter: 8 }),
  modules: [{ file: 'assets/kkowboy.xm', from: 0, secs: 196.5 }],
  play: "clockSource() !== 'paused' || document.getElementById('pp').click()", pause: "clockSource() === 'paused' || document.getElementById('pp').click()", playing: "clockSource() !== 'paused'",
  jump: t => `seekTo(${t})`, time: 'clockNow()', settled: 'shown() === frameNow()',
  // 51.23, 51.3 and 51.5 are in the pattern loop of order 10 (its rows 0 and 1 are played three times)
  jumps: [5.33, 23.1, 47.7, 51.23, 51.3, 51.5, 51.77, 80.05, 110.3, 125.36, 150.6, 170.2, 188.4], long: 60,
  end: { near: 193.5, is: "clockSource() === 'paused' && clockNow() > 196.4" },
});
