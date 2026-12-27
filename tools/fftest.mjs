// tools/fftest.mjs [URL] [--play SECONDS] [--loads N]: the player in headless Firefox over WebDriver BiDi. Without URL it serves web/ on port 8341 itself.
// Checks: pages, images and links; what web/ ships; the picture's shape; play (clock from the music, frames shown); pause; seeks on both sides of the parts' starts, with the
// canvas compared byte for byte with the same frame computed here in node by a chained run; seeks in quick succession; console errors.
// The whole test takes about four minutes. --parts A,B limits the playing to these parts (0 to 12), --refs FILE keeps the pictures computed in node: the first call only makes the file.
// It uses its own profile and debug port (BIDI_PORT and HTTP_PORT change the ports), and stops only the browser it started.
import { spawn } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
import { Demo } from '../web/js/demo.js';
import { LAST } from '../web/js/timeline.js';
import { loadAssets } from './assets.mjs';
const WEB = new URL('../web/', import.meta.url).pathname, HTTP = +(process.env.HTTP_PORT || 8341), BIDI = +(process.env.BIDI_PORT || 9341), args = process.argv.slice(2);
let playFor = 6; { const i = args.indexOf('--play'); if (i >= 0) { playFor = +args[i + 1]; args.splice(i, 2); } }
let loads = 3; { const i = args.indexOf('--loads'); if (i >= 0) { loads = +args[i + 1]; args.splice(i, 2); } }   // load the page and press Play N times
let parts = null; { const i = args.indexOf('--parts'); if (i >= 0) { parts = args[i + 1].split(',').map(Number); args.splice(i, 2); } }
let refs = null; { const i = args.indexOf('--refs'); if (i >= 0) { refs = args[i + 1]; args.splice(i, 2); } }
// pictures of the chained run for the seeks, as canvas bytes
const F = s => Demo.firstFrame(s), frames = [1, 2, 900, ...Array.from({ length: 12 }, (_, i) => [F(i + 1) - 1, F(i + 1)]).flat(), F(8) + 27, 8400, 9500, 10000, 10100, LAST, 3000, 60], ref = new Map(), assets = await loadAssets();
const rgba = S => { const o = Buffer.alloc(S.length * 4); S.forEach((v, i) => { o[4 * i] = v >> 16 & 255; o[4 * i + 1] = v >> 8 & 255; o[4 * i + 2] = v & 255; o[4 * i + 3] = 255; }); return o; };
if (refs && fs.existsSync(refs)) { const b = fs.readFileSync(refs), N = 524288 + 4; for (let p = 0; p < b.length; p += N) ref.set(b.readUInt32LE(p), b.subarray(p + 4, p + N)); }
else {
  const demo = new Demo(assets); while (demo.k < LAST) { demo.step(); if (frames.includes(demo.k)) ref.set(demo.k, rgba(demo.surface)); }
  if (refs) { fs.writeFileSync(refs, Buffer.concat([...ref].flatMap(([k, b]) => { const h = Buffer.alloc(4); h.writeUInt32LE(k); return [h, b]; }))); console.log('pictures written to', refs, '- call again to test'); process.exit(0); }
}
let server = null, url = args[0];
if (!url) {
  const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
  server = http.createServer((q, r) => { let f = path.join(WEB, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
    if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r); });
  await new Promise((ok, ko) => { server.on('error', ko); server.listen(HTTP, '127.0.0.1', ok); }); url = `http://127.0.0.1:${HTTP}/`;
}
const prof = path.join(os.homedir(), 'snap/firefox/common/kkowboyf-test-' + process.pid); fs.rmSync(prof, { recursive: true, force: true }); fs.mkdirSync(prof, { recursive: true });
fs.writeFileSync(path.join(prof, 'user.js'), ['media.autoplay.default", 0', 'media.volume_scale", "0.0"', 'media.autoplay.blocking_policy", 0', 'browser.shell.checkDefaultBrowser", false', 'browser.cache.disk.enable", false'].map(x => `user_pref("${x});\n`).join(''));
const ff = spawn('firefox', ['--headless', '--no-remote', '--profile', prof, `--remote-debugging-port=${BIDI}`, '--width=1100', '--height=900'], { stdio: 'ignore', detached: true });
ff.on('exit', (c, sig) => console.log('firefox exited', c, sig));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const stop = async code => { try { process.kill(-ff.pid, 'SIGTERM'); } catch {} await sleep(1500); fs.rmSync(prof, { recursive: true, force: true }); server?.close(); process.exit(code); };   // the group of our own firefox only
setTimeout(() => { console.log('FAIL timeout of the whole test'); stop(1); }, 540000).unref();
let ws; for (let i = 0; i < 100 && !ws; i++) { await sleep(300); try { const w = new WebSocket(`ws://127.0.0.1:${BIDI}/session`); await new Promise((ok, ko) => { w.onopen = ok; w.onerror = ko; }); ws = w; } catch {} }
if (!ws) { console.log('could not connect to firefox'); await stop(1); }
let id = 0; const pend = new Map(), logs = [];
ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'log.entryAdded') logs.push(d.params.level + ': ' + d.params.text); };
const send = (method, params = {}) => new Promise(r => {
  const i = ++id, late = setTimeout(() => { console.log(`FAIL no answer from the browser in 60 s to ${method} ${(params.expression || '').slice(0, 90)}`); console.log(logs.slice(-5).join('\n')); stop(1); }, 60000);
  pend.set(i, d => { clearTimeout(late); r(d); }); ws.send(JSON.stringify({ id: i, method, params }));
});
ws.onclose = () => console.log('browser connection closed');
{ const s = await send('session.new', { capabilities: {} }); if (s.error) { console.log('FAIL no session (is another browser on port ' + BIDI + '?): ' + s.message); await stop(1); } } await send('session.subscribe', { events: ['log.entryAdded'] });
const ctx = (await send('browsingContext.getTree')).result.contexts[0].context;
const ev = async e => { const r = await send('script.evaluate', { expression: e, target: { context: ctx }, awaitPromise: true, resultOwnership: 'none' }); if (r.error || r.result?.type === 'exception') return { err: r.message || r.result?.exceptionDetails?.text }; const v = r.result.result; return v.type === 'undefined' || v.type === 'null' ? null : v.value; };
const json = async e => JSON.parse(await ev(`JSON.stringify(${e})`)), nav = u => send('browsingContext.navigate', { context: ctx, url: u, wait: 'complete' });
let fails = 0; const check = (ok, msg) => { console.log((ok ? 'ok   ' : 'FAIL ') + msg); if (!ok) fails++; };
const loaded = async () => { for (let i = 0; i < 120; i++) { if (await ev('window.demoReady') === true) return true; await sleep(250); } return false; };
console.log('url', url, 'load average', os.loadavg().map(x => x.toFixed(2)).join(' '));

for (const p of ['', 'about.html', 'porting.html', 'writeups/WRITEUP-effects.html', 'writeups/WRITEUP-asm.html']) {
  await nav(url + p); if (!p) await loaded();
  await ev("Promise.all([...document.images].map(i => { i.loading = 'eager'; return i.decode().catch(() => 0); }))");
  const o = await json("({t:document.title,n:document.images.length,broken:[...document.images].filter(i=>!i.complete||!i.naturalWidth).map(i=>i.src),links:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).filter(h=>!/^(https?:|#|\\?)/.test(h))})"), bad = [];
  for (const h of new Set(o.links)) { const s = await fetch(new URL(h, url + p)).then(x => x.status).catch(() => 0); if (s !== 200) bad.push(h + ':' + s); }
  check(!o.broken.length && !bad.length, `${p || 'index'}: "${o.t}", ${o.n} images, ${o.links.length} local links ${[...o.broken, ...bad].join(' ')}`);
}
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const rc = walk(WEB).filter(f => /gen\.mjs|x86rt/.test(f) || !/libopenmpt/.test(f) && /\.(m?js|html|css|json)$/.test(f) && /gen\.mjs|x86rt/.test(fs.readFileSync(f, 'utf8')));
check(!rc.length && !fs.existsSync(WEB + 'recompile'), `web/ ships no recompiled code (${rc.length ? rc.map(f => f.slice(WEB.length)).join(' ') : 'no file mentions it'}${fs.existsSync(WEB + 'recompile') ? ', web/recompile exists' : ''})`);

await nav(url); check(await loaded(), 'player ready');
for (const q of ['?fps=10', '?fps=70', '?fps=']) { await nav(url + q); await loaded(); await sleep(300); /* the text follows at the next refresh */ const st = await ev('document.getElementById("st").textContent'); check(st.includes('/' + LAST), `${q} is not read: ${st}`); }
await nav(url); await loaded();
const box = await json("document.getElementById('c').getBoundingClientRect()"); check(Math.abs(box.width / box.height - 2) < 0.01, `canvas ${box.width.toFixed(0)}x${box.height.toFixed(0)}: ${(box.width / box.height).toFixed(3)} (2:1, square pixels)`);
const state = () => json('({clock:clockNow(),frame:shown(),now:frameNow(),src:clockSource(),music:musicAt(),stats,st:document.getElementById("st").textContent,button:document.getElementById("pp").textContent})');
const canvas = async () => Buffer.from(await ev("(()=>{const d=kkSrc.getContext('2d').getImageData(0,0,512,256).data;let s='';for(let i=0;i<d.length;i+=8192)s+=String.fromCharCode(...d.subarray(i,i+8192));return btoa(s);})()"), 'base64');
const settle = async () => { for (let j = 0; j < 400; j++) { const s = await state(); if (s.frame === s.now) return s; await sleep(25); } return state(); };

{
  let ok = 0; const times = [];
  for (let i = 0; i < loads; i++) {
    if (i) { await nav(url); await loaded(); } const t0 = Date.now(); await ev("document.getElementById('pp').click()");
    for (let j = 0; j < 60; j++) { const s = await state(); if (s.src === 'music' && s.clock > 1.5) { ok++; times.push(Date.now() - t0); break; } await sleep(100); }
  }
  check(ok === loads, `${ok}/${loads} times: load the page, press Play, the music runs (${times.join(' ')} ms)`); await nav(url); await loaded();
}
// play at the start, then a stretch in the parts that cost most: 95 % of the frames that are current at a display refresh have to be shown at it (some last one 14 ms tick, less than a refresh)
const flips = await ev("new Promise(r=>{let n=0,a=performance.now();(function f(){n++;if(performance.now()-a>2000)r(n/2);else requestAnimationFrame(f)})()})"); console.log('     display refresh in this browser:', flips.toFixed(0), 'per second');
await ev("document.getElementById('pp').click()"); for (let i = 0; i < 40 && (await state()).src !== 'music'; i++) await sleep(250);
for (const [name, at] of (all => parts ? all.filter(([n]) => parts.includes(n === 'from the start' ? 0 : +n.match(/\d+/)[0])) : all)([['from the start', null], ['part 1', 30], ['part 2', 42], ['part 3', 52], ['part 4', 63], ['part 5', 70.2], ['part 6', 84], ['part 7', 103], ['part 8', 121], ['part 9', 132], ['part 10', 145], ['part 11', 158], ['part 12, first half', 178], ['part 12, 70 frames/s', 187.5]])) {
  if (at !== null) { await ev(`seekTo(${at})`); await sleep(3000); }
  await ev('Object.assign(stats,{due:0,onTime:0,late:0,refreshes:0,behind:0})'); const want = at > 185 ? Math.min(playFor, 4.5) : playFor, a = await state(); await sleep(want * 1000);   // the music ends at 196.5 s
   const b = await state(), n = b.now - a.now, secs = b.clock - a.clock;
  check(b.src === 'music' && Math.abs(secs - want) < 0.5 && b.stats.onTime >= 0.95 * b.stats.due && Math.abs(b.now - b.frame) <= 3, `play, ${name}: ${a.clock.toFixed(2)} -> ${b.clock.toFixed(2)} s in ${want} s, clock ${b.src}, schedule ${(n / secs).toFixed(0)} frames/s; ${b.stats.due} frames were current at a display refresh, ${b.stats.onTime} of them shown at it, ${b.stats.late} late (${((b.stats.onTime + b.stats.late) / secs).toFixed(0)} pictures/s, on average ${(b.stats.behind / b.stats.refreshes).toFixed(1)} frames behind); ${b.st}`);
}
await ev("document.getElementById('pp').click()"); const p1 = await settle(); await sleep(1500); const p2 = await state();
check(p1.clock === p2.clock && p1.frame === p2.frame && p2.button === 'Play', `pause: ${p1.clock.toFixed(3)} -> ${p2.clock.toFixed(3)} s, frame ${p1.frame} -> ${p2.frame}`);

// seeks while paused, forward and back
const order = frames.map((k, i) => [i * 7 % frames.length, k]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
{ const d = new Demo(assets), from = d.aim(p2.frame); while (d.k < p2.frame) d.step(d.k + 1 >= from); ref.set(p2.frame, rgba(d.surface)); }   // the paused picture: a jump in node (seektest.mjs: equal to the chained run)
const same = async k => { const g = await canvas(), w = ref.get(k); let n = 0; for (let i = 0; i < w.length; i++) if (g[i] !== w[i]) n++; return n; };
check(await same(p2.frame) === 0, `picture after playing and pausing, frame ${p2.frame}: ${await same(p2.frame)} differing bytes against the same jump in node`);
let back = 0, bad = 0, longest = 0; for (const k of order) {
  const t = await ev(`(()=>{let a=0,b=196;for(let i=0;i<40;i++){const m=(a+b)/2;if(wantFrame(m)<${k})a=m;else b=m}return b})()`), t0 = Date.now(); if (t < (await state()).clock) back++;
  await ev(`seekTo(${t})`); const s = await settle(), ms = Date.now() - t0, d = await same(k); longest = Math.max(longest, ms); if (s.frame !== k || d) { bad++; console.log(`     seek to frame ${k}: shown ${s.frame}, ${d} differing bytes`); }
}
check(!bad, `${order.length - bad}/${order.length} seeks (${back} backwards) show the right frame, 0 differing bytes; longest ${longest} ms`);
await ev('new Promise(r=>{let i=0;(function f(){seekTo((i*37)%190+1.3);if(++i<60)setTimeout(f,15);else r()})()})'); await ev('seekTo(30)'); { const k = await ev('wantFrame(30)'), s = await settle(); check(s.frame === k, `60 seeks 15 ms apart, then 30 s: frame ${s.frame} (${k} wanted)`); }
await ev("document.getElementById('pp').click()"); await ev('seekTo(150)'); await sleep(2500); { const s = await state(); check(s.src === 'music' && s.clock > 151 && s.clock < 153.5 && s.now - s.frame <= 3, `seek, then play: clock ${s.clock.toFixed(2)} s from the ${s.src}, music at ${s.music.pos.toFixed(2)} s (order ${s.music.order} row ${s.music.row}), frame ${s.frame} of ${s.now}`); }
await ev('seekTo(194.5)'); await sleep(4000); { const s = await state(); check(s.button === 'Play' && s.frame === LAST, `end of the music: ${s.clock.toFixed(2)} s, button "${s.button}", last frame ${s.frame}`); await ev("document.getElementById('pp').click()"); await sleep(3000); const b = await state(); check(b.clock > 1 && b.clock < 4 && b.src === 'music', `play again from the start: ${b.clock.toFixed(2)} s, clock ${b.src}`); }
const errs = logs.filter(l => /^error/.test(l)); check(!errs.length, `console errors: ${errs.length}${errs.length ? '\n  ' + errs.slice(0, 10).join('\n  ') : ''}`);
console.log(fails ? `${fails} check(s) failed` : 'all checks passed'); ws.onclose = null; ff.removeAllListeners('exit'); ws.close(); await stop(fails ? 1 : 0);
