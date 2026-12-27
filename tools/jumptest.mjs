// tools/jumptest.mjs [--hurry MS] [--fresh]: how long a jump takes in the player, from seekTo to the right picture on the canvas, at the places that are furthest from a part's start.
// Headless Firefox (muted) over WebDriver BiDi. Once on a page that has just been loaded (a new page for every place; --hurry: so long after it is ready, default 0),
// then (not with --fresh) on one page paused after 5 s of playing, then while it plays. WEB=DIR: another copy of web/. Prints the load average: other work on the machine makes the times longer.
import { spawn } from 'child_process'; import fs from 'fs'; import os from 'os'; import path from 'path'; import http from 'http';
const WEB = path.resolve(process.env.WEB || new URL('../web/', import.meta.url).pathname) + '/', BIDI = +(process.env.BIDI_PORT || 9347), i = process.argv.indexOf('--hurry'), hurry = i > 0 ? +process.argv[i + 1] : 0;
const PLACES = [7358, 7100, 9860, 9866, 9870, 9990, 10010, 10164, 10120, 10175, 8700, 1680], LIMIT = 1500, sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png' };
const server = http.createServer((q, r) => { let f = path.join(WEB, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(WEB) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok)); const url = `http://127.0.0.1:${server.address().port}/`;
const prof = path.join(os.homedir(), 'snap/firefox/common/kkowboyf-jump-' + process.pid); fs.mkdirSync(prof, { recursive: true });
fs.writeFileSync(path.join(prof, 'user.js'), ['media.autoplay.default", 0', 'media.volume_scale", "0.0"', 'media.autoplay.blocking_policy", 0', 'browser.shell.checkDefaultBrowser", false'].map(x => `user_pref("${x});\n`).join(''));
const ff = spawn('firefox', ['--headless', '--no-remote', '--profile', prof, `--remote-debugging-port=${BIDI}`, '--width=1100', '--height=900'], { stdio: 'ignore', detached: true });
const stop = async code => { try { process.kill(-ff.pid, 'SIGTERM'); } catch {} await sleep(1500); try { process.kill(-ff.pid, 'SIGKILL'); } catch {} fs.rmSync(prof, { recursive: true, force: true, maxRetries: 5 }); server.close(); process.exit(code); };
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => stop(1)); setTimeout(() => { console.log('FAIL timeout'); stop(1); }, 165000).unref();
let ws; for (let i = 0; i < 100 && !ws; i++) { await sleep(300); try { const w = new WebSocket(`ws://127.0.0.1:${BIDI}/session`); await new Promise((ok, ko) => { w.onopen = ok; w.onerror = ko; }); ws = w; } catch {} }
if (!ws) { console.log('FAIL no connection to Firefox'); await stop(1); }
let id = 0; const pend = new Map(); ws.onmessage = m => { const d = JSON.parse(m.data); pend.get(d.id)?.(d); pend.delete(d.id); };
const send = (method, params = {}) => new Promise(r => { pend.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
await send('session.new', { capabilities: {} }); const context = (await send('browsingContext.getTree')).result.contexts[0].context;
const ev = async e => { const r = await send('script.evaluate', { expression: e, target: { context }, awaitPromise: true, resultOwnership: 'none' }); if (r.error || r.result?.type === 'exception') throw new Error(r.message || r.result.exceptionDetails.text); return r.result.result.value; };
const open = async () => { await send('browsingContext.navigate', { context, url, wait: 'complete' }); while (await ev('window.demoReady') !== true) await sleep(30); };
// a jump, timed in the page: until the picture on the canvas is the current one of the new place
const jump = k => ev(`new Promise(done => { let a = 0, b = 196.4; for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (wantFrame(m) < ${k}) a = m; else b = m; }
  const from = performance.now(); seekTo(b); (function look() { if (shown() >= ${k} && shown() >= frameNow() - 1) done(performance.now() - from); else requestAnimationFrame(look); })(); })`);
let worst = 0; const run = async (name, before) => {
  const all = []; for (const k of PLACES) { await before(); const ms = await jump(k); worst = Math.max(worst, ms); all.push(`${k}: ${ms.toFixed(0)}`); }
  console.log(`${name} (load ${os.loadavg()[0].toFixed(1)}), ms per frame jumped to: ${all.join(', ')}`);
};
try {
  await run(`new page, ${hurry} ms after it is ready`, async () => { await open(); await sleep(hurry); });
  if (!process.argv.includes('--fresh')) {
  await open(); await ev("document.getElementById('pp').click()"); await sleep(5000); await ev("document.getElementById('pp').click()"); await run('one page, paused after 5 s of playing', async () => { await ev('seekTo(20)'); await sleep(400); });
  await ev("document.getElementById('pp').click()"); await sleep(1500); await run('while playing', async () => { await ev('seekTo(20)'); await sleep(700); });
  }
} catch (e) { console.log('FAIL', e.message); await stop(1); }
console.log(`${worst < LIMIT ? 'ok  ' : 'FAIL'} longest ${worst.toFixed(0)} ms (limit ${LIMIT})`); await stop(worst < LIMIT ? 0 : 1);
