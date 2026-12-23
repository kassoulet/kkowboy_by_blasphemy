// three/load3ds.js - 3D Studio (.3ds) reader, the chunk part of the demo's loader 0x42a00 (chunk walker 0x42b20 with a table of
// chunk-id handlers at 0x17f7f8c: 0x4d4d main, 0x3d3d editor, then mesh / keyframer handlers).
// Every chunk: u16 id, u32 length (header included). This reader keeps what the demo's handlers read:
//   0x4000 named object -> 0x4100 triangle mesh: 0x4110 vertex list (u16 n, n x float32 xyz), 0x4160 local axes
//   (4 x 3 float32: X, Y, Z axis, origin), 0x4140 texture coordinates (u16 n, n x float32 u, v), 0x4120 face list (u16 n, n x (u16 a, b, c, flags));
//   0xb000 keyframer: 0xb00a header, 0xb008 frame range, 0xb009 current frame, 0xb002 object node: 0xb030 node id,
//   0xb010 name + flags + parent, 0xb013 pivot, 0xb020/0xb021/0xb022 position/rotation/scale tracks.
// The demo then bakes each mesh (0x3dcb0: pivot, inverse local axes, per-vertex records, face normals): see mesh setup (not ported yet).
export function load3ds(bytes) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = p => dv.getUint16(p, true), u32 = p => dv.getUint32(p, true), f32 = p => dv.getFloat32(p, true);
  const cstr = p => { let s = ''; while (bytes[p]) s += String.fromCharCode(bytes[p++]); return [s, p + 1]; };
  const scene = { meshes: [], nodes: [], frames: null, camera: null };
  const children = (start, end, fn) => { for (let p = start; p + 6 <= end;) { const id = u16(p), len = u32(p + 2); if (len < 6) break; fn(id, p + 6, p + len); p += len; } };
  // keyframer track: u16 flags, 8 bytes unused, u32 key count, then per key: u32 frame, u16 spline flags (+ one float32 per set
  // bit: tension, continuity, bias, ease to, ease from), then `size` float32 values
  const track = (p, end, size) => {
    const flags = u16(p), n = u32(p + 10), keys = []; p += 14;
    for (let k = 0; k < n && p < end; k++) {
      const frame = u32(p), sf = u16(p + 4); p += 6;
      const spline = {}; for (const [bit, name] of [[1, 'tension'], [2, 'continuity'], [4, 'bias'], [8, 'easeTo'], [16, 'easeFrom']]) if (sf & bit) { spline[name] = f32(p); p += 4; }
      const value = []; for (let i = 0; i < size; i++) { value.push(f32(p)); p += 4; }
      keys.push({ frame, spline, value });
    }
    return { flags, keys };
  };
  children(0, bytes.length, (id, s, e) => {
    if (id !== 0x4d4d) return;
    children(s, e, (id, s, e) => {
      if (id === 0x3d3d) children(s, e, (id, s, e) => {
        if (id !== 0x4000) return;
        const [name, q] = cstr(s);
        children(q, e, (id, s, e) => {
          if (id !== 0x4100) return;
          const mesh = { name, vertices: null, faces: null, axes: null, uv: null };
          children(s, e, (id, s) => {
            if (id === 0x4110) { const n = u16(s); mesh.vertices = new Float32Array(3 * n); for (let i = 0; i < 3 * n; i++) mesh.vertices[i] = f32(s + 2 + 4 * i); }
            else if (id === 0x4120) { const n = u16(s); mesh.faces = new Uint16Array(4 * n); for (let i = 0; i < 4 * n; i++) mesh.faces[i] = u16(s + 2 + 2 * i); }
            else if (id === 0x4140) { const n = u16(s); mesh.uv = new Float32Array(2 * n); for (let i = 0; i < 2 * n; i++) mesh.uv[i] = f32(s + 2 + 4 * i); }
            else if (id === 0x4160) { mesh.axes = new Float32Array(12); for (let i = 0; i < 12; i++) mesh.axes[i] = f32(s + 4 * i); }
          });
          scene.meshes.push(mesh);
        });
      });
      else if (id === 0xb000) children(s, e, (id, s, e) => {
        if (id === 0xb008) scene.frames = [u32(s), u32(s + 4)];
        else if (id === 0xb002) {
          const node = { id: -1, name: '', flags: 0, parent: -1, pivot: null, position: null, rotation: null, scale: null };
          children(s, e, (id, s, e) => {
            if (id === 0xb030) node.id = u16(s);
            else if (id === 0xb010) { const [n, q] = cstr(s); node.name = n; node.flags = u32(q); node.parent = dv.getInt16(q + 4, true); }
            else if (id === 0xb013) node.pivot = [f32(s), f32(s + 4), f32(s + 8)];
            else if (id === 0xb020) node.position = track(s, e, 3);
            else if (id === 0xb021) node.rotation = track(s, e, 4);   // angle (radians), axis xyz
            else if (id === 0xb022) node.scale = track(s, e, 3);
          });
          scene.nodes.push(node);
        } else if (id === 0xb003 || id === 0xb004) {   // camera and its target (one camera)
          const cam = scene.camera ||= {};
          children(s, e, (sub, s, e) => {
            if (sub === 0xb020) cam[id === 0xb003 ? 'position' : 'target'] = track(s, e, 3);
            else if (sub === 0xb023) cam.fov = track(s, e, 1);
            else if (sub === 0xb024) cam.roll = track(s, e, 1);
          });
        }
      });
    });
  });
  return scene;
}
