import * as THREE from 'three';
import { fbm, noise2, rng } from './noise';
import { PAL } from './palette';

/**
 * The material kit: painterly surfaces baked from noise at load time. Every generator returns a colour map,
 * a gentle normal map (from a height field) and a roughness map, all tileable. Sizes follow the quality
 * tier; results are cached, so the same surface is baked once.
 */

export interface Surface {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
}

/** One texel: colour 0…1, height 0…1, roughness 0…1. */
type Texel = [r: number, g: number, b: number, height: number, rough: number];
type Shader = (u: number, v: number) => Texel;

type RGB = [number, number, number];
const srgb = (hex: string): RGB => {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};
const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const shade = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function dataTexture(data: Uint8Array, w: number, h: number, srgbSpace: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgbSpace) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/** Runs `shader` over a w × h grid and turns the result into colour, normal and roughness textures. */
export function bake(w: number, h: number, shader: Shader, bump = 2): Surface {
  const col = new Uint8Array(w * h * 4);
  const rough = new Uint8Array(w * h * 4);
  const height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b, hgt, ro] = shader(x / w, y / h);
      const i = y * w + x;
      col[i * 4] = clamp01(r) * 255;
      col[i * 4 + 1] = clamp01(g) * 255;
      col[i * 4 + 2] = clamp01(b) * 255;
      col[i * 4 + 3] = 255;
      rough[i * 4 + 1] = clamp01(ro) * 255;
      rough[i * 4 + 3] = 255;
      height[i] = hgt;
    }
  }
  // Normals from the height field (wrapping, so they tile), scaled by the texture size.
  const nrm = new Uint8Array(w * h * 4);
  const k = bump * (w / 256);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hx = height[y * w + ((x + 1) % w)]! - height[y * w + ((x - 1 + w) % w)]!;
      const hy = height[((y + 1) % h) * w + x]! - height[((y - 1 + h) % h) * w + x]!;
      let nx = -hx * k;
      // Texture rows run top to bottom in the data, v runs bottom to top: flip y.
      let ny = hy * k;
      let nz = 1;
      const l = Math.hypot(nx, ny, nz);
      nx /= l;
      ny /= l;
      nz /= l;
      const i = (y * w + x) * 4;
      nrm[i] = (nx * 0.5 + 0.5) * 255;
      nrm[i + 1] = (ny * 0.5 + 0.5) * 255;
      nrm[i + 2] = (nz * 0.5 + 0.5) * 255;
      nrm[i + 3] = 255;
    }
  }
  return {
    map: dataTexture(col, w, h, true),
    normalMap: dataTexture(nrm, w, h, false),
    roughnessMap: dataTexture(rough, w, h, false),
  };
}

const cache = new Map<string, Surface>();
function cached(key: string, make: () => Surface): Surface {
  let s = cache.get(key);
  if (!s) {
    s = make();
    cache.set(key, s);
  }
  return s;
}

/** Texture size for a tier: painterly surfaces need little resolution. */
export const texSize = (hoch: boolean) => (hoch ? 512 : 256);

// ---- wood ------------------------------------------------------------------------------------------

export interface WoodOptions {
  /** Planks across the texture; 0 for one solid piece (beams, furniture). */
  planks?: number;
  base?: string;
  dark?: string;
  light?: string;
  seed?: number;
  /** Ring density; higher means finer grain. */
  rings?: number;
  /** Knots per texture. */
  knots?: number;
}

/** Wood with long grain along v: rings warped by noise, tone per plank, dark seams and the odd knot. */
export function wood(size: number, o: WoodOptions = {}): Surface {
  const key = `wood|${size}|${JSON.stringify(o)}`;
  return cached(key, () => {
    const planks = o.planks ?? 0;
    const base = srgb(o.base ?? PAL.woodMid);
    const dark = srgb(o.dark ?? PAL.woodDark);
    const light = srgb(o.light ?? PAL.woodLight);
    const seed = o.seed ?? 1;
    const rings = o.rings ?? 9;
    const r = rng(seed);
    const tone = Array.from({ length: Math.max(1, planks) }, () => 0.82 + r() * 0.3);
    const offs = Array.from({ length: Math.max(1, planks) }, () => r() * 100);
    const knots = Array.from({ length: o.knots ?? 2 }, () => [r(), r(), 0.012 + r() * 0.02] as const);
    return bake(size, size, (u, v) => {
      const p = planks > 0 ? Math.floor(u * planks) : 0;
      const pu = planks > 0 ? u * planks - p : u;
      const off = offs[p]!;
      // Knots bend the grain around them.
      let bend = 0;
      let knot = 0;
      for (const [kx, ky, kr] of knots) {
        const dx = (u - kx) * 3;
        const dy = v - ky;
        const d = Math.hypot(dx, dy * 0.6);
        bend += (kr * 2.5) / (d + 0.02);
        knot = Math.max(knot, smoothstep(kr * 3, kr * 0.4, d));
      }
      const warp = fbm(pu * 2 + off, v * 1.5, 3, 4, 3, seed) * 3.5;
      const ringT = (pu + off) * rings + warp + bend * 0.15;
      const ring = Math.pow(Math.abs(Math.sin(ringT * Math.PI)), 4);
      const streak = fbm(pu * 24 + off, v * 2, 3, 32, 4, seed + 3);
      // Fibres and pores: the fine grain that keeps the wood crisp when it is close.
      const fibre = noise2(u * size * 0.45, v * 14, size * 0.45, 14, seed + 6);
      const pore = smoothstep(0.78, 0.95, noise2(u * size * 0.3, v * 40, size * 0.3, 40, seed + 8));
      let c = mix(base, light, streak * 0.5 + fibre * 0.16);
      c = mix(c, dark, ring * 0.2 + knot * 0.6 + pore * 0.13);
      c = shade(c, tone[p]!);
      let h = 0.5 - ring * 0.12 - knot * 0.2 + streak * 0.1 - pore * 0.05;
      let rough = 0.62 + ring * 0.12;
      if (planks > 0) {
        // Seams between the planks, slightly bevelled.
        const e = Math.min(pu, 1 - pu);
        const seam = smoothstep(0.016, 0.004, e);
        c = mix(c, shade(dark, 0.45), seam);
        h -= seam * 0.6;
        rough += seam * 0.3;
        // One plank end per texture, staggered from plank to plank.
        const endV = (v + offs[p]! * 0.37) % 1;
        const endSeam = smoothstep(0.004, 0.0, Math.min(endV, 1 - endV));
        c = mix(c, shade(dark, 0.5), endSeam);
        h -= endSeam * 0.4;
      }
      return [c[0], c[1], c[2], h, rough];
    });
  });
}

// ---- plaster ---------------------------------------------------------------------------------------

/** Cream lime plaster: soft clouds of tone and a gentle trowelled bump. */
export function plaster(size: number, base: string = PAL.plaster, seed = 4): Surface {
  return cached(`plaster|${size}|${base}|${seed}`, () => {
    const b = srgb(base);
    const s = srgb(PAL.plasterShade);
    return bake(
      size,
      size,
      (u, v) => {
        const cloud = fbm(u * 3, v * 3, 4, 3, 3, seed);
        const trowel = fbm(u * 6 + cloud, v * 10, 3, 6, 10, seed + 5);
        const grit = noise2(u * size * 0.5, v * size * 0.5, size * 0.5, size * 0.5, seed + 9);
        const c = mix(b, s, smoothstep(0.35, 0.8, cloud) * 0.35 + grit * 0.04);
        return [c[0], c[1], c[2], trowel * 0.6 + grit * 0.08, 0.9];
      },
      1.2,
    );
  });
}

// ---- stove tiles -----------------------------------------------------------------------------------

/** Glazed Kachelofen tiles: a pillowed square per tile with an embossed rosette, glossy glaze pooling darker at the edges. */
export function tiles(size: number, count = 2, glaze: string = PAL.tileGreen, seed = 7): Surface {
  return cached(`tiles|${size}|${count}|${glaze}|${seed}`, () => {
    const g = srgb(glaze);
    const hi = srgb(PAL.tileGlaze);
    const grout = srgb('#d8c9a8');
    const r = rng(seed);
    const tone = Array.from({ length: count * count }, () => 0.85 + r() * 0.25);
    return bake(
      size,
      size,
      (u, v) => {
        const tx = Math.floor(u * count);
        const ty = Math.floor(v * count);
        const x = u * count - tx - 0.5;
        const y = v * count - ty - 0.5;
        const edge = 0.5 - Math.max(Math.abs(x), Math.abs(y));
        const inGrout = edge < 0.03;
        if (inGrout) return [grout[0], grout[1], grout[2], 0, 0.9];
        const pillow = smoothstep(0.03, 0.16, edge);
        const d = Math.hypot(x, y);
        const a = Math.atan2(y, x);
        // Rosette: a ring and eight petals.
        const ring = smoothstep(0.03, 0.0, Math.abs(d - 0.26));
        const petal = smoothstep(0.05, 0.0, Math.abs(d - 0.14 - 0.06 * Math.cos(a * 8))) * smoothstep(0.24, 0.1, d);
        const relief = ring * 0.7 + petal;
        const crackle = fbm(u * 9, v * 9, 3, 9, 9, seed);
        let c = shade(g, tone[ty * count + tx]!);
        // Glaze pools dark in the hollows and thins light on the raised parts.
        c = mix(shade(c, 0.6), c, pillow);
        c = mix(c, hi, relief * 0.45 + crackle * 0.12);
        return [c[0], c[1], c[2], pillow * 0.6 + relief * 0.35, 0.22 + crackle * 0.12];
      },
      3,
    );
  });
}

// ---- metals ----------------------------------------------------------------------------------------

/** Brass with a soft patina: brighter where hands rub it, darker and rougher in the hollows. */
export function brass(size: number, seed = 11): Surface {
  return cached(`brass|${size}|${seed}`, () => {
    const b = srgb(PAL.brass);
    const dark = srgb('#6b4a1c');
    return bake(size, size, (u, v) => {
      const p = fbm(u * 4, v * 4, 4, 4, 4, seed);
      const brush = noise2(u * 4, v * size * 0.6, 4, size * 0.6, seed + 2);
      const c = mix(b, dark, smoothstep(0.55, 0.85, p) * 0.6);
      return [c[0], c[1], c[2], brush * 0.15, 0.28 + p * 0.3];
    });
  });
}

/** Hammered wrought iron: nearly black, dents in the surface, rust in the low spots. */
export function iron(size: number, seed = 13): Surface {
  return cached(`iron|${size}|${seed}`, () => {
    const b = srgb(PAL.iron);
    const rust = srgb('#5a2e1a');
    return bake(
      size,
      size,
      (u, v) => {
        const dents = fbm(u * 8, v * 8, 3, 8, 8, seed);
        const r = smoothstep(0.62, 0.8, fbm(u * 5, v * 5, 4, 5, 5, seed + 4));
        const c = mix(shade(b, 0.8 + dents * 0.5), rust, r * 0.7);
        return [c[0], c[1], c[2], dents, 0.55 + r * 0.35];
      },
      3,
    );
  });
}

// ---- glass -----------------------------------------------------------------------------------------

/**
 * Butzenscheiben: round bullseye panes in lead, packed in rows. Colour is a pale green tint, thick in the
 * middle; the normal map makes every pane a lens.
 */
export function bullseye(size: number, across = 4, seed = 17): Surface {
  return cached(`bullseye|${size}|${across}|${seed}`, () => {
    const tint = srgb('#cfe0c4');
    const thick = srgb('#7f9f78');
    const lead = srgb('#2a2a2c');
    return bake(
      size,
      size,
      (u, v) => {
        // Hex packing: every other row shifted by half a pane.
        const rows = across;
        const ry = v * rows;
        const row = Math.floor(ry);
        const shift = row % 2 ? 0.5 : 0;
        const cx = u * across + shift;
        const dx = cx - Math.floor(cx) - 0.5;
        const dy = ry - row - 0.5;
        const d = Math.hypot(dx, dy) * 2;
        const leadLine = smoothstep(0.86, 0.95, d);
        const lens = 1 - d * d;
        const wob = fbm(u * 6, v * 6, 2, 6, 6, seed) * 0.15;
        let c = mix(thick, tint, smoothstep(0.0, 0.7, d + wob));
        c = mix(c, lead, leadLine);
        return [c[0], c[1], c[2], Math.max(0, lens) * (1 - leadLine) + leadLine * 0.2, 0.15 + leadLine * 0.6];
      },
      5,
    );
  });
}

// ---- fabric ----------------------------------------------------------------------------------------

/** Woven cloth: Bavarian rhombs (`rauten`) or a checked pattern (`karo`), with the weave in the normal map. */
export function fabric(size: number, pattern: 'rauten' | 'karo', a: string, b: string, repeat = 4): Surface {
  return cached(`fabric|${size}|${pattern}|${a}|${b}|${repeat}`, () => {
    const ca = srgb(a);
    const cb = srgb(b);
    return bake(
      size,
      size,
      (u, v) => {
        let t: number;
        if (pattern === 'rauten') {
          const x = u * repeat;
          const y = v * repeat * 1.6;
          const p = (Math.floor(x + y) + Math.floor(x - y)) & 1;
          t = p;
        } else {
          const x = (u * repeat) % 1 < 0.5 ? 1 : 0;
          const y = (v * repeat) % 1 < 0.5 ? 1 : 0;
          t = (x + y) / 2;
        }
        const weave = Math.sin(u * size * Math.PI * 0.5) * Math.sin(v * size * Math.PI * 0.5);
        const c = shade(mix(ca, cb, t), 0.94 + weave * 0.06);
        return [c[0], c[1], c[2], weave * 0.5 + 0.5, 0.95];
      },
      0.6,
    );
  });
}

/** A standard material for a baked surface. */
export function surfaceParams(s: Surface, repeat: [number, number] = [1, 1]): THREE.MeshStandardMaterialParameters {
  const out: THREE.MeshStandardMaterialParameters = {
    map: s.map,
    normalMap: s.normalMap,
    roughnessMap: s.roughnessMap,
  };
  if (repeat[0] !== 1 || repeat[1] !== 1) {
    // Repeats are per material: clone the textures (they share the pixel data on the GPU side only once uploaded).
    for (const k of ['map', 'normalMap', 'roughnessMap'] as const) {
      const t = (out[k] as THREE.Texture).clone();
      t.repeat.set(...repeat);
      t.needsUpdate = true;
      out[k] = t;
    }
  }
  return out;
}
