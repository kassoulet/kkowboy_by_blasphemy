// main.js - the player: KKOWBOY.XM through libopenmpt (chiptune3) and the pictures js/worker.js computes with the readable port, live.
const $ = id => document.getElementById(id), cvs = $('c'), dctx = cvs.getContext('2d');
// sharp-bilinear upscale: frames go to an offscreen 512x256 canvas, are scaled by an integer factor with nearest neighbour (>= the display size),
// then bilinear-filtered to the displayed size in device pixels: crisp square pixels, only the pixel edges are blended, no uneven pixel widths.
const src = document.createElement('canvas'); src.width = 512; src.height = 256; const ctx = src.getContext('2d');
const big = document.createElement('canvas'), bctx = big.getContext('2d'); window.kkSrc = src;
function present() {
  const dpr = window.devicePixelRatio || 1, w = Math.max(1, Math.round(cvs.clientWidth * dpr)), h = Math.max(1, Math.round(cvs.clientHeight * dpr));
  if (cvs.width !== w || cvs.height !== h) { cvs.width = w; cvs.height = h; }
  const k = Math.max(1, Math.ceil(Math.max(w / 512, h / 256)));
  if (big.width !== 512 * k) { big.width = 512 * k; big.height = 256 * k; }
  bctx.imageSmoothingEnabled = false; bctx.drawImage(src, 0, 0, big.width, big.height);
  dctx.imageSmoothingEnabled = true; dctx.imageSmoothingQuality = 'high'; dctx.drawImage(big, 0, 0, w, h);
}
new ResizeObserver(present).observe(cvs); addEventListener('resize', present); document.addEventListener('fullscreenchange', present);

// ---- time: everything is in seconds of music ----
// The demo counts 70 Hz ticks. On all 885 music cues of the parts, tick / 70 is 0.082-0.093 s ahead of the time libopenmpt gives for the same row (one tick
// of rounding); OFFSET is the middle. Frame k is on the screen from the tick its drawing ended at (the next frame's start count).
// The frames are those of the native rate, one per tick, except in slots 7 and 11 (js/timeline.js).
import { LAST, frameCount } from './js/timeline.js';
import { PlayClock } from './js/playclock.js';
const query = new URLSearchParams(location.search);
const OFFSET = 0.0876, DUR = 196.48, AHEAD = 20;
const shownFrom = Float64Array.from({ length: LAST + 1 }, (_, k) => k ? frameCount(k + 1) / 70 - OFFSET : 0);
const frameAt = t => { let lo = 1, hi = LAST; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (shownFrom[m] <= t) lo = m; else hi = m - 1; } return lo; };   // the capture starts at 1.6 s: frame 1 stands before it
const fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
// The picture follows the clock the sound is played by, and the module is put where the picture is, to the sample (js/playclock.js). A row of KKOWBOY.XM lasts
// 80 ms, a whole number of samples at 48 kHz, so the module's time needs no correction (tools/rowtest.mjs). Without sound the computer's timer runs the demo.
const RATE = 48000, player = new PlayClock();
let playing = false, started = false, cp = null, ac = null, music = null, muted = false, over = false;   // over: the module was played to its end and has to be loaded again
const clock = () => Math.min(DUR, player.read());
async function initAudio() {
  const { ChiptuneJsPlayer } = await import('./vendor/chiptune3.js');
  const context = new AudioContext({ sampleRate: RATE }), made = new ChiptuneJsPlayer({ context, repeatCount: 0, interpolationFilter: 8 }); made.gain.connect(context.destination);
  await new Promise(r => made.onInitialized(r)); music = await (await fetch('assets/kkowboy.xm')).arrayBuffer();
  made.onEnded(() => { over = true; if (playing) finish(); });
  made.play(music); made.pause(); ac = context; cp = made; player.attach(ac, cp); await player.wake();
}
const sync = () => { $('pp').textContent = playing ? 'Pause' : 'Play'; };
function finish() { player.stop(); player.seek(DUR); playing = false; sync(); }
let busy = false;
async function play() {
  if (busy || playing || !ready) return; busy = true;
  if (!started) { $('go').textContent = 'Loading the music...'; await initAudio().catch(e => { console.error(e); }); started = true; $('go').remove(); }
  if (over) { cp.play(music); over = false; }
  if (clock() >= DUR - 0.05) seek(0);
  playing = true; player.start(); sync(); busy = false;
}
function pause() { if (!playing) return; playing = false; player.stop(); sync(); }
function seek(t) { player.seek(Math.max(0, Math.min(DUR - 0.01, t))); jump++; queue.clear(); ask(); }

// ---- pictures ----
const queue = new Map(), image = ctx.createImageData(512, 256);   // computed, not yet due: at most AHEAD frames
let request = null, arrived = 0;
let ready = false, jump = 0, asked = '', shown = -1, shownJump = -1, ms = 0; // for tools/fftest.mjs: frames that were the current one at a display refresh, shown at that refresh, shown after it (a later one was current by then)
let lastDue = -1; const stats = { due: 0, onTime: 0, late: 0, refreshes: 0, behind: 0 };   // behind: frames between the current one and the one on the screen, summed over the refreshes
const WORKERS = +(query.get('workers') || 3); let waiting = WORKERS;
const workers = Array.from({ length: WORKERS }, (_, i) => new Worker(`js/worker.js?of=${i}/${WORKERS}`, { type: 'module' }));
for (const w of workers) { w.onerror = e => console.error('port worker', e.message); w.onmessage = received; }
function received(e) {
  const m = e.data; if (m.ready) { if (--waiting) return; ready = true; $('go').textContent = 'Click or press Space to start (sound on)'; ask(); window.demoReady = true; return; }
  if (m.jump === jump && arrived !== jump) { arrived = jump; for (const w of workers) w.postMessage({ ...request, arrived: true }); }   // the first picture after a jump
  if (m.jump === jump) { queue.set(m.k, m.pixels); ms = ms ? ms * 0.95 + m.ms * 0.05 : m.ms; }
}
const ask = () => { if (!ready) return; const from = frameAt(clock()), to = Math.min(LAST, from + (playing ? AHEAD : 0)), id = jump + ':' + from + '-' + to; if (id !== asked) { asked = id; request = { jump, from, to }; for (const w of workers) w.postMessage(request); } };
function draw(k) {
  if (playing && k !== lastDue) { stats.due++; lastDue = k; }
  if (shownJump === jump) for (const q of queue.keys()) if (q <= shown) queue.delete(q);   // came too late: a newer picture is on the screen already
  let best = -1; for (const q of queue.keys()) if (q <= k && q > best) best = q;
  if (playing) { stats.refreshes++; stats.behind += k - Math.max(best, shown); }
  if (best < 0) return;
  image.data.set(new Uint8ClampedArray(queue.get(best))); ctx.putImageData(image, 0, 0); present();
  if (playing) { if (best === k) stats.onTime++; else stats.late++; }
  shown = best; shownJump = jump; for (const q of queue.keys()) if (q <= best) queue.delete(q);
}

// ---- controls ----
const toggle = () => playing ? pause() : play();
$('pp').onclick = toggle; $('go').onclick = () => play(); $('b10').onclick = () => seek(clock() - 10); $('f10').onclick = () => seek(clock() + 10);
$('fs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen(); cvs.ondblclick = () => $('fs').click();
const sk = $('seek'); let drag = false; sk.oninput = () => seek(sk.value / 10); sk.onpointerdown = () => { drag = true; }; addEventListener('pointerup', () => { drag = false; });
addEventListener('keydown', e => {
  const k = e.key, by = e.shiftKey ? 10 : 5; if (e.target === sk && (k === 'ArrowLeft' || k === 'ArrowRight')) e.preventDefault();
  if (k === ' ') { e.preventDefault(); toggle(); } else if (k === 'ArrowLeft') seek(clock() - by); else if (k === 'ArrowRight') seek(clock() + by);
  else if (k === 'Home') seek(0); else if (k === 'End') seek(DUR - 1); else if (k === 'f' || k === 'F') $('fs').click();
  else if (k === 'm' || k === 'M') { muted = !muted; if (cp) cp.setVol(muted ? 0 : 1); }
});
function loop(at) {
  let t = Math.min(DUR, at === undefined ? player.read() : player.atRefresh(at)); if (playing && t >= DUR) { finish(); t = DUR; }
  const k = frameAt(t); ask(); draw(k); if (!drag) sk.value = Math.round(t * 10); $('tm').textContent = fmt(t) + ' / ' + fmt(DUR);
  $('st').textContent = !ready ? 'loading...' : 'frame ' + k + '/' + LAST + (shownJump !== jump ? ' - computing...' : ms ? ' - ' + ms.toFixed(1) + ' ms per frame in the worker' : '');
  requestAnimationFrame(loop);
}
window.seekTo = seek; window.shown = () => shownJump === jump ? shown : -1; window.frameNow = () => frameAt(clock()); window.wantFrame = frameAt; window.clockNow = clock; window.stats = stats;
window.clockSource = () => !playing ? 'paused' : player.byAudio ? 'music' : 'wall';
window.musicAt = () => cp && { pos: cp.getCurrentTime(), order: cp.order, row: cp.row };
const q0 = query.get('t'); if (q0 !== null) player.seek(Math.max(0, Math.min(DUR - 0.01, +q0 || 0)));
loop();
