// tools/hash.mjs: one 32-bit number per picture, so that long runs can be compared without storing them
export function hashBytes(b) { let x = 0; for (let i = 0; i < b.length; i++) x = Math.imul(x ^ b[i], 16777619) + i | 0; return x; }
