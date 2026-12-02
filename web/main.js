// main.js - plays KKOWBOY.XM through libopenmpt (chiptune3) and draws the frames computed by recompile/worker.js (the static recompile of KKOWBOY.EXE).
// Video time = ISR tick count of the flip-locked golden schedule / 70 Hz + OFF (fitted to libopenmpt's order/row times of the recorded MIDAS positions, see README).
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
const OFF = 1.6, DUR = 196.48, AHEAD = 75, BEHIND = 10;
const TK = await (await fetch('recompile/ticks.json')).json(), N = 5817 /* last frame with a resume chain (recompile/chains.json) */, tf = k => TK.tick[k] / 70 + OFF;
const frameAt = t => { let lo = 1, hi = N; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tf(m) <= t) lo = m; else hi = m - 1; } return lo; };
const cache = new Map(), img = ctx.createImageData(512, 256); let pk = 1, shown = -1, last = '', ready = false, got = 0;
const w = new Worker('recompile/worker.js', { type: 'module' });
w.onerror = e => console.error('worker', e);
w.onmessage = e => { const m = e.data; if (m.ready) { ready = true; $('go').textContent = 'Click or press Space to start (sound on)'; window.demoReady = true; request(true); return; }
  got++; if (m.k >= pk - BEHIND && m.k <= pk + AHEAD + 5) cache.set(m.k, m.f); request(); };
const request = force => { for (const k of cache.keys()) if (k < pk - BEHIND || k > pk + AHEAD + 5) cache.delete(k);
  let from = pk; while (from <= pk + AHEAD && cache.has(from)) from++; const msg = from + ',' + (pk + AHEAD); if (!force && msg === last) return; last = msg; w.postMessage({ from, to: pk + AHEAD }); };
const draw = () => { const k = pk; if (k === shown || !cache.has(k)) return; const f = cache.get(k), im = img.data; for (let i = 0, o = 0; i < 512 * 256 * 3; i += 3, o += 4) { im[o] = f[i + 2]; im[o + 1] = f[i + 1]; im[o + 2] = f[i]; im[o + 3] = 255; } ctx.putImageData(img, 0, 0); present(); shown = k; };
let playing = false, tBase = 0, wall0 = 0, cp = null, ac = null, buf = null, ended = false, seekAt = -1, started = false, muted = false;
const now = () => performance.now() / 1000, cur = () => playing ? Math.min(DUR, tBase + (now() - wall0)) : tBase, fmt = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
async function initAudio() {
  const { ChiptuneJsPlayer } = await import('./vendor/chiptune3.js');
  ac = new AudioContext(); cp = new ChiptuneJsPlayer({ context: ac, repeatCount: 0, interpolationFilter: 8 });
  cp.gain.connect(ac.destination); await new Promise(r => cp.onInitialized(r));
  buf = await (await fetch('assets/kkowboy.xm')).arrayBuffer();
  cp.onProgress(m => { if (!playing || now() - seekAt < 0.15) return; const p = m.pos - ((ac.outputLatency || 0) + (ac.baseLatency || 0)); if (Math.abs(p - cur()) > 0.05) { tBase = Math.max(0, p); wall0 = now(); } });
  cp.onEnded(() => { playing = false; ended = true; tBase = DUR; sync(); }); cp.play(buf);
}
const sync = () => { $('pp').textContent = playing ? 'Pause' : 'Play'; };
async function play() {
  if (!started) { started = true; $('go').remove(); await initAudio().catch(e => console.error(e)); tBase = tBase || 0; if (tBase > 0 && cp) cp.setPos(tBase); }
  else if (cp && ended) { ended = false; tBase = 0; cp.play(buf); } else if (cp) cp.unpause();
  if (tBase >= DUR - 0.05) seek(0); playing = true; wall0 = now(); ac && ac.resume(); sync();
}
function pause() { if (!playing) return; tBase = cur(); playing = false; cp && cp.pause(); sync(); }
function seek(t) { t = Math.max(0, Math.min(DUR - 0.01, t)); tBase = t; wall0 = now(); seekAt = now(); cp && cp.setPos(t); pk = frameAt(t); request(); draw(); }
const toggle = () => playing ? pause() : play();
$('pp').onclick = toggle; $('go').onclick = () => play(); $('b10').onclick = () => seek(cur() - 10); $('f10').onclick = () => seek(cur() + 10);
$('fs').onclick = () => document.fullscreenElement ? document.exitFullscreen() : $('stage').requestFullscreen(); cvs.ondblclick = () => $('fs').click();
const sk = $('seek'); let drag = false; sk.oninput = () => seek(sk.value / 10); sk.onpointerdown = () => { drag = true; }; addEventListener('pointerup', () => { drag = false; });
addEventListener('keydown', e => { const k = e.key, big = e.shiftKey ? 10 : 5;
  if (e.target === sk && (k === 'ArrowLeft' || k === 'ArrowRight')) e.preventDefault();
  if (k === ' ') { e.preventDefault(); toggle(); } else if (k === 'ArrowLeft') seek(cur() - big); else if (k === 'ArrowRight') seek(cur() + big);
  else if (k === 'Home') seek(0); else if (k === 'End') seek(DUR - 1); else if (k === 'f' || k === 'F') $('fs').click();
  else if (k === 'm' || k === 'M') { muted = !muted; cp && cp.setVol(muted ? 0 : 1); } });
function loop() { const t = cur(); if (!drag) sk.value = Math.round(t * 10); $('tm').textContent = fmt(t) + ' / ' + fmt(DUR);
  const k = frameAt(t); if (k !== pk) { pk = k; request(); } draw();
  $('st').textContent = !ready ? 'loading the recompiled code and the snapshot...' : 'frame ' + pk + '/' + N + (cache.has(pk) ? '' : ' - computing...') + ' - ' + got + ' frames computed';
  requestAnimationFrame(loop); }
$('go').textContent = 'Loading...'; window.seekTo = seek; window.shown = () => shown; window.frameNow = () => pk;
const q0 = new URLSearchParams(location.search).get('t'); if (q0 !== null) { tBase = +q0; pk = frameAt(tBase); }
loop();
