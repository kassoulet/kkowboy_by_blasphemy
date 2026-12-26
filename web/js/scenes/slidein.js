// scenes/slidein.js - script slot 12, the last part (render 0x1e050, frames 5149-5818): the tubes of slidein.3ds fly together over the end picture,
// drawn as translucent light, and fade out. The camera is the file's, pushed along its viewing direction.
// The original has a second pass (another camera that turns round the scene); its brightness is multiplied by a value that stays 0, so it never
// draws anything and is left out, with the turning angle and the music cue (0x250a) that only serve it.
// x87: 64-bit precision, round up for the whole part.
import * as E from '../fpu64.js';
import * as X53 from '../fpu53.js';
import { load3ds } from '../three/load3ds.js';
import { bakeMesh, weld, normals } from '../three/mesh.js';
import { AnimatedCamera, AnimatedNode } from '../three/tracks.js';
import { multiply, normaliseColumns, rotationPart, translate } from '../three/matrix64.js';
import { projection, cameraSpace, project, frontFaces, clipPolygon, gradient64, shadeIndex, lightVector, drawFlat, expandBackground } from './glenz.js';
import { outcodes } from './amokk.js';
const UP = 2, r = x => E.ext(x), f32 = x => E.toF32(x, UP), f64 = x => E.toF64(x, UP), mul = (a, b) => E.mul(a, b, UP);
const SCALE_X = 0.859375, SCALE_Y = 1.71875;
const BLUE = [21, 128, 181], ORANGE = [220, 118, 18];
const isOrange = name => name === 'Cylinder01' || (/^Tube\d\d$/.test(name) && +name.slice(4) >= 7 && +name.slice(4) <= 43);
export class SlideInScene {
  // bytes: slidein.3ds; picture: endscr.png decoded (512 x 256, palette)
  constructor(bytes, picture) {
    const s3 = load3ds(bytes); this.camera = new AnimatedCamera(s3.camera); this.background = expandBackground(picture, new Uint32Array(512 * 256));
    this.meshes = s3.meshes.map(m => {
      const node = s3.nodes.find(n => n.name === m.name), base = bakeMesh(X53, m, node.pivot).positions, n = base.length / 3;
      return { name: m.name, orange: isOrange(m.name), base, faces: m.faces, node: new AnimatedNode(node), normals: normals(base, m.faces, weld(X53, base), 3).faceNormals, cs: new Float32Array(3 * n), sp: new Float32Array(2 * n) };
    });
  }
  setup(t0) { this.t0 = t0; }
  event() {}
  // black to a colour, times the brightness
  palette(colour, level) {
    const Q = gradient64(new Uint8Array(768), [0, 0, 0], colour.map(c => f32(mul(r(level), r(c)))), 0, 256, UP);
    return Uint32Array.from({ length: 256 }, (_, i) => (Q[3 * i] << 16 | Q[3 * i + 1] << 8 | Q[3 * i + 2]) & 0xfefeff);
  }
  render(t, surface) {
    surface.set(this.background);
    const now = r(f64(E.sub(r(t), r(this.t0), UP))), fade = f64(E.sub(r(1.2), r(f64(mul(now, r(0.001)))), UP)), level = f32(r(Math.max(0, Math.min(1, fade))));
    if (level === 0) return;
    const frame = f32(r(f64(mul(now, r(0.5))))), push = f32(r(f64(E.add(mul(now, r(0.33)), r(-60), UP))));
    const view = multiply(this.camera.matrix(frame, UP), translate(0, 0, push), UP), VS = projection(view, SCALE_X, SCALE_Y, UP), light = lightVector(view, UP);
    const orange = this.palette(ORANGE, level), blue = this.palette(BLUE, level);
    for (const m of this.meshes) {   // in file order, unsorted: every face adds its colour
      const local = m.node.matrix(frame, UP), turn = rotationPart(normaliseColumns(local, UP)), palette = m.orange ? orange : blue, F4 = m.faces;
      const cs = cameraSpace(multiply(local, VS, UP), m.base, m.cs, UP), sp = project(cs, m.sp, 256, 128, 255.5, 127.5, UP), codes = outcodes(cs);
      for (const f of frontFaces(cs, F4, UP)) {
        const a = F4[4 * f], b = F4[4 * f + 1], c = F4[4 * f + 2], A = codes[a], B = codes[b], C = codes[c]; if (A & B & C) continue;
        let ps;
        if (A | B | C) {
          const pc = clipPolygon([a, b, c].map(v => [cs[3 * v], cs[3 * v + 1], cs[3 * v + 2]]), 0, UP); if (!pc) continue;
          ps = project(Float32Array.from(pc.flat()), new Float32Array(2 * pc.length), 256, 128, 255.5, 127.5, UP);
        } else ps = [sp[2 * a], sp[2 * a + 1], sp[2 * b], sp[2 * b + 1], sp[2 * c], sp[2 * c + 1]];
        drawFlat(surface, 512, ps, palette[shadeIndex(m.normals.subarray(3 * f, 3 * f + 3), turn, light, UP)]);
      }
    }
  }
}
