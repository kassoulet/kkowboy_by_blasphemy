// fpu53.js - plain double arithmetic, used as the x87 model X of the load-time mesh bake (three/mesh.js bakeMesh, facePlane,
// weld). The demo runs that code under control word 0x37f (64-bit precision, round to nearest: 0x3d000 starts with finit, and
// the earlier loads ran it too); doubles reproduce every value it left for objekkt.3ds (tools/load3ds_check.mjs, 0 differing),
// but they are a stand-in for the 64-bit model, not the same thing: if a later mesh differs, switch these to fpu64.js pairs.
// (The captured run's CW 0, 24-bit, only took over after the loads; with fpu24.js 48 of 432 baked coordinates are 1 ulp off.)
export const add = (a, b) => a + b, sub = (a, b) => a - b, mul = (a, b) => a * b, div = (a, b) => a / b, sqrt = Math.sqrt;
