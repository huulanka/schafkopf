/**
 * Seeded, tileable value noise and fractal Brownian motion, for baking textures into canvases. The same
 * functions exist as a GLSL chunk (`NOISE_GLSL`) for shaders that animate (smoke, glow, glass).
 */

/** A small fast PRNG (mulberry32): the same seed gives the same texture on every load. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 2246822519) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const mod = (a: number, p: number) => ((a % p) + p) % p;

/**
 * Value noise in 0…1 that repeats every `px` × `py` units, so a texture baked from it tiles.
 */
export function noise2(x: number, y: number, px = 256, py = px, seed = 0): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = smooth(x - xi);
  const fy = smooth(y - yi);
  const x0 = mod(xi, px);
  const x1 = mod(xi + 1, px);
  const y0 = mod(yi, py);
  const y1 = mod(yi + 1, py);
  const a = hash(x0, y0, seed);
  const b = hash(x1, y0, seed);
  const c = hash(x0, y1, seed);
  const d = hash(x1, y1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/**
 * Fractal noise in roughly 0…1: `octaves` layers, each twice as fine and `gain` as strong. `px`/`py` is the
 * period of the coarsest layer, so the result tiles too.
 */
export function fbm(x: number, y: number, octaves = 4, px = 8, py = px, seed = 0, gain = 0.5): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise2(x * f, y * f, px * f, py * f, seed + i * 17);
    norm += amp;
    amp *= gain;
    f *= 2;
  }
  return sum / norm;
}

/** GLSL twin of `noise2`/`fbm` (not tileable; for animated effects). */
export const NOISE_GLSL = /* glsl */ `
float gHash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float gNoise(vec2 p){
  vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  float a = gHash(i), b = gHash(i + vec2(1.0, 0.0)), c = gHash(i + vec2(0.0, 1.0)), d = gHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float gFbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * gNoise(p); p *= 2.03; a *= 0.5; } return s / 0.9375; }
`;
