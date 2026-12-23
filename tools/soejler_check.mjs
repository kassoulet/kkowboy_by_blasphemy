// tools/soejler_check.mjs [FIRST LAST]: slot 8's geometry (web/js/scenes/soejler.js) against the face drawers the oracle calls: same draws in
// the same order, with the same screen points, texture coordinates (textured faces) and perspective terms (mip-mapped faces).
import { createOracle } from '../re/oracle/oracle.mjs';
import * as GEN from '../re/rc/js/kk.gen.mjs';
import { loadAssets } from './assets.mjs';
import * as S from '../web/js/scenes/soejler.js';
const FIRST = +(process.argv[2] || 3338), LAST = +(process.argv[3] || 3795), geo = new S.SoejlerGeometry((await loadAssets()).files.get('soejler.3ds'));
const KIND = { [0x451a0]: 'flat', [0x48310]: 'mip', [0x466f0]: 'env' }, o = createOracle(), ind = o.R.H.ind, bad = {}; let orig = [], frames = 0, wrong = 0, draws = 0, shown = 0;
o.R.H.ind = a => {
  if (KIND[a]) { const f = GEN.getRegs().eax >>> 0, n = o.rdu32(f + 8), vl = o.rdu32(f + 0xc), d = { kind: KIND[a], sp: [], uv: [], w: [], uw: [], vw: [] };
    for (let j = 0; j < n; j++) { const v = o.rdu32(vl + 4 * j), g = k => o.rdf32(v + k); d.sp.push(g(0x18), g(0x1c)); d.uv.push(g(0x38), g(0x3c)); d.w.push(g(0x4c)); d.uw.push(g(0x40)); d.vw.push(g(0x44)); }
    orig.push(d); }
  ind(a); };
const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);
o.goto(FIRST - 1);
for (let k = FIRST; k <= LAST; k++, frames++) {
  orig = []; o.step(); const { self, t } = o.lastRender, frame = S.fileFrame(t, o.rdf64(self + 4)), view = geo.view(frame);
  const mine = [...geo.drawList(frame, view, true), ...geo.drawList(frame, view, false)], miss = {};
  for (let i = 0; i < Math.max(orig.length, mine.length); i++) {
    const a = orig[i], b = mine[i], no = what => { miss[what] = (miss[what] || 0) + 1; if (shown++ < 6) console.log(k, i, what, b?.mesh.name, JSON.stringify(a).slice(0, 330), JSON.stringify([b?.sp, b?.uv])); };
    if (!a || !b || a.kind !== b.mesh.kind) { no('order'); continue; }
    if (!same(a.sp, b.sp)) no('screen'); if (a.kind === 'flat') continue;
    if (!same(a.uv, b.uv)) no('uv'); if (a.kind !== 'mip') continue;
    const p = S.perspective(b); if (!same(a.w, p.w) || !same(a.uw, p.uw) || !same(a.vw, p.vw)) no('perspective');
  }
  draws += orig.length; if (Object.keys(miss).length) wrong++; for (const w in miss) bad[w] = (bad[w] || 0) + miss[w];
}
console.log(`slot 8 frames ${FIRST}-${LAST}: ${draws} draws; frames exact ${frames - wrong}, differing ${wrong}; differing draws ${JSON.stringify(bad)}`);
