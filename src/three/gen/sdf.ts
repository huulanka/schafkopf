import * as THREE from 'three';

/**
 * Sculpting with signed distance fields. A `Sculpt` is a list of primitives (spheres, ellipsoids, round
 * cones, round boxes, tori) combined with smooth union, smooth subtraction, intersection and "paint" (colour
 * only). It is meshed at load time with surface nets into one smooth, organic mesh: positions are projected
 * onto the surface, normals come from the field's gradient, and every vertex carries a colour, a surface
 * mask (skin, cloth) and ambient occlusion computed from the field itself. Optionally, skin weights per
 * bone, from the primitives each bone owns.
 *
 * Everything is in metres. Colours are linear RGB.
 */

export type V3 = readonly [number, number, number];

const enum Kind {
  Sphere,
  Ellipsoid,
  RoundCone,
  RoundBox,
  Torus,
}
const enum Op {
  Union,
  Subtract,
  Intersect,
  Paint,
}

/** Channels carried with the colour: r, g, b, skin (subsurface), cloth (weave detail). */
export type Paint = readonly [number, number, number, number, number];

export interface PrimOptions {
  /** Smoothing radius of the blend with what came before. */
  k?: number;
  /** Rotation of the primitive (Euler XYZ, radians). */
  rot?: V3;
  paint?: Paint;
  /** Bone that carries this part (for skin weights); -1 for none. */
  bone?: number;
  /** Displacement added to the distance, in the primitive's local frame. */
  disp?: (x: number, y: number, z: number) => number;
  /** Largest absolute displacement, to keep the bounds honest. */
  amp?: number;
}

interface Prim {
  kind: Kind;
  op: Op;
  k: number;
  /** Centre (or first end point for round cones). */
  o: V3;
  /** World → local rotation, row major, or null. */
  r: number[] | null;
  a: number[];
  paint: Paint;
  bone: number;
  disp: ((x: number, y: number, z: number) => number) | null;
  lo: [number, number, number];
  hi: [number, number, number];
}

/** A colour from hex (sRGB) to the linear paint tuple, with skin and cloth amounts. */
export function paint(hex: string | THREE.Color, skin = 0, cloth = 0): Paint {
  const c = hex instanceof THREE.Color ? hex : new THREE.Color(hex);
  return [c.r, c.g, c.b, skin, cloth];
}

const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

export interface MeshOptions {
  /** Number of bones: > 0 also computes four skin weights per vertex. */
  bones?: number;
  /** Probe distance for the ambient occlusion baked into the colours; 0 for none. */
  ao?: number;
  aoStrength?: number;
  within?: THREE.Box3;
}

/**
 * Records the meshes of a build in the order they are made, and plays recorded ones back. Only one build
 * may use the tape at a time; `withTape` takes care of that for a sliced job.
 */
interface Tape {
  play: readonly SculptMesh[] | null;
  at: number;
  rec: SculptMesh[];
}
let tape: Tape | null = null;

/**
 * Runs a stepwise job with a tape: meshes from `play` are used instead of meshing (in order, as long as
 * there are any), and every mesh the job uses comes back in `meshes`. The tape is only active while the
 * job runs, so other jobs sliced in between are not affected.
 */
export function* withTape<T>(
  job: Generator<void, T>,
  play: readonly SculptMesh[] | null,
): Generator<void, { value: T; meshes: SculptMesh[] }> {
  const own: Tape = { play, at: 0, rec: [] };
  for (;;) {
    const before = tape;
    tape = own;
    let r: IteratorResult<void, T>;
    try {
      r = job.next();
    } finally {
      tape = before;
    }
    if (r.done) {
      // What was played back counts as used, too.
      return { value: r.value, meshes: [...(play ?? []).slice(0, own.at), ...own.rec] };
    }
    yield;
  }
}

/** Runs a stepwise job to the end at once. */
export function drive<T>(job: Generator<void, T>): T {
  let r = job.next();
  while (!r.done) r = job.next();
  return r.value;
}

/** Runs a stepwise job, giving the browser back the main thread every `budget` milliseconds. */
export async function runSliced<T>(job: Generator<void, T>, budget = 6): Promise<T> {
  let t = performance.now();
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
    if (performance.now() - t > budget) {
      await new Promise(res => setTimeout(res, 0));
      t = performance.now();
    }
  }
}

/** Output of meshing, ready for a BufferGeometry. */
export interface SculptMesh {
  position: Float32Array;
  normal: Float32Array;
  color: Float32Array;
  surf: Float32Array;
  index: Uint32Array;
  skinIndex?: Uint16Array;
  skinWeight?: Float32Array;
}

export class Sculpt {
  private prims: Prim[] = [];
  /** Extra margin for the bounds culling, set by the mesher from the cell size. */
  private margin = 0.02;
  private col = new Float64Array(5);

  constructor(private base: Paint = [0.8, 0.8, 0.8, 0, 0]) {}

  private add(kind: Kind, op: Op, o: V3, a: number[], ext: V3, opt: PrimOptions): this {
    const r = opt.rot ? rotation(opt.rot) : null;
    const k = opt.k ?? 0.005;
    const amp = (opt.amp ?? 0) + k;
    // World-space half extents of the rotated local box.
    let ex = ext[0];
    let ey = ext[1];
    let ez = ext[2];
    if (r) {
      ex = Math.abs(r[0]!) * ext[0] + Math.abs(r[3]!) * ext[1] + Math.abs(r[6]!) * ext[2];
      ey = Math.abs(r[1]!) * ext[0] + Math.abs(r[4]!) * ext[1] + Math.abs(r[7]!) * ext[2];
      ez = Math.abs(r[2]!) * ext[0] + Math.abs(r[5]!) * ext[1] + Math.abs(r[8]!) * ext[2];
    }
    let cx = o[0];
    let cy = o[1];
    let cz = o[2];
    if (kind === Kind.RoundCone) {
      // a = [bx, by, bz, r1, r2]: bounds around both ends.
      cx = (o[0] + a[0]!) / 2;
      cy = (o[1] + a[1]!) / 2;
      cz = (o[2] + a[2]!) / 2;
      const m = Math.max(a[3]!, a[4]!);
      ex = Math.abs(o[0] - a[0]!) / 2 + m;
      ey = Math.abs(o[1] - a[1]!) / 2 + m;
      ez = Math.abs(o[2] - a[2]!) / 2 + m;
    }
    this.prims.push({
      kind,
      op,
      k,
      o,
      r,
      a,
      paint: opt.paint ?? this.base,
      bone: opt.bone ?? -1,
      disp: opt.disp ?? null,
      lo: [cx - ex - amp, cy - ey - amp, cz - ez - amp],
      hi: [cx + ex + amp, cy + ey + amp, cz + ez + amp],
    });
    return this;
  }

  // ---- primitives; `op` defaults to a smooth union ----

  sphere(c: V3, r: number, opt: PrimOptions = {}, op = Op.Union): this {
    return this.add(Kind.Sphere, op, c, [r], [r, r, r], opt);
  }
  ellipsoid(c: V3, radii: V3, opt: PrimOptions = {}, op = Op.Union): this {
    return this.add(Kind.Ellipsoid, op, c, [...radii], radii, opt);
  }
  /** A capsule whose radius changes from `ra` at `a` to `rb` at `b`. */
  cone(a: V3, b: V3, ra: number, rb: number, opt: PrimOptions = {}, op = Op.Union): this {
    return this.add(Kind.RoundCone, op, a, [b[0], b[1], b[2], ra, rb], [0, 0, 0], opt);
  }
  box(c: V3, half: V3, round: number, opt: PrimOptions = {}, op = Op.Union): this {
    return this.add(Kind.RoundBox, op, c, [...half, round], half, opt);
  }
  /** A ring lying in the local xz plane. */
  torus(c: V3, R: number, r: number, opt: PrimOptions = {}, op = Op.Union): this {
    return this.add(Kind.Torus, op, c, [R, r], [R + r, r, R + r], opt);
  }

  // ---- the same, carving, intersecting or painting ----

  carve = {
    sphere: (c: V3, r: number, opt: PrimOptions = {}) => this.sphere(c, r, opt, Op.Subtract),
    ellipsoid: (c: V3, radii: V3, opt: PrimOptions = {}) => this.ellipsoid(c, radii, opt, Op.Subtract),
    cone: (a: V3, b: V3, ra: number, rb: number, opt: PrimOptions = {}) => this.cone(a, b, ra, rb, opt, Op.Subtract),
    box: (c: V3, half: V3, round: number, opt: PrimOptions = {}) => this.box(c, half, round, opt, Op.Subtract),
  };
  clip = {
    box: (c: V3, half: V3, round: number, opt: PrimOptions = {}) => this.box(c, half, round, opt, Op.Intersect),
    ellipsoid: (c: V3, radii: V3, opt: PrimOptions = {}) => this.ellipsoid(c, radii, opt, Op.Intersect),
  };
  /** Paints inside a shape (soft edge `k`) without changing the surface. */
  tint = {
    sphere: (c: V3, r: number, opt: PrimOptions) => this.sphere(c, r, opt, Op.Paint),
    ellipsoid: (c: V3, radii: V3, opt: PrimOptions) => this.ellipsoid(c, radii, opt, Op.Paint),
    cone: (a: V3, b: V3, ra: number, rb: number, opt: PrimOptions) => this.cone(a, b, ra, rb, opt, Op.Paint),
    box: (c: V3, half: V3, round: number, opt: PrimOptions) => this.box(c, half, round, opt, Op.Paint),
  };

  private prim(p: Prim, x: number, y: number, z: number): number {
    let qx = x - p.o[0];
    let qy = y - p.o[1];
    let qz = z - p.o[2];
    if (p.r && p.kind !== Kind.RoundCone) {
      const r = p.r;
      const lx = r[0]! * qx + r[1]! * qy + r[2]! * qz;
      const ly = r[3]! * qx + r[4]! * qy + r[5]! * qz;
      const lz = r[6]! * qx + r[7]! * qy + r[8]! * qz;
      qx = lx;
      qy = ly;
      qz = lz;
    }
    const a = p.a;
    let d: number;
    switch (p.kind) {
      case Kind.Sphere:
        d = len3(qx, qy, qz) - a[0]!;
        break;
      case Kind.Ellipsoid: {
        const k0 = len3(qx / a[0]!, qy / a[1]!, qz / a[2]!);
        const k1 = len3(qx / (a[0]! * a[0]!), qy / (a[1]! * a[1]!), qz / (a[2]! * a[2]!));
        d = k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(a[0]!, a[1]!, a[2]!);
        break;
      }
      case Kind.RoundCone:
        d = roundCone(qx, qy, qz, a[0]! - p.o[0], a[1]! - p.o[1], a[2]! - p.o[2], a[3]!, a[4]!);
        break;
      case Kind.RoundBox: {
        const rr = a[3]!;
        const bx = Math.abs(qx) - a[0]! + rr;
        const by = Math.abs(qy) - a[1]! + rr;
        const bz = Math.abs(qz) - a[2]! + rr;
        d = len3(Math.max(bx, 0), Math.max(by, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, by, bz), 0) - rr;
        break;
      }
      case Kind.Torus: {
        const t = Math.hypot(qx, qz) - a[0]!;
        d = Math.hypot(t, qy) - a[1]!;
        break;
      }
    }
    if (p.disp) d += p.disp(qx, qy, qz);
    return d;
  }

  /** Distance at a point; with `colour`, the blended paint is left in `this.col`. */
  eval(x: number, y: number, z: number, colour = false, list: Prim[] = this.prims): number {
    let d = 1e9;
    const col = this.col;
    if (colour) for (let i = 0; i < 5; i++) col[i] = this.base[i]!;
    const m = this.margin;
    for (const p of list) {
      const out =
        x < p.lo[0] - m || y < p.lo[1] - m || z < p.lo[2] - m || x > p.hi[0] + m || y > p.hi[1] + m || z > p.hi[2] + m;
      if (out && p.op !== Op.Intersect) continue;
      const b = this.prim(p, x, y, z);
      const k = p.k;
      let h: number;
      switch (p.op) {
        case Op.Union:
          if (d >= 1e8) {
            d = b;
            h = 0;
          } else {
            h = clamp01(0.5 + (0.5 * (b - d)) / k);
            d = b + (d - b) * h - k * h * (1 - h);
          }
          // h → 1 keeps what was there, h → 0 takes the new primitive's paint.
          if (colour) for (let i = 0; i < 5; i++) col[i] = p.paint[i]! + (col[i]! - p.paint[i]!) * h;
          break;
        case Op.Subtract:
          h = clamp01(0.5 - (0.5 * (d + b)) / k);
          d = d + (-b - d) * h + k * h * (1 - h);
          if (colour) for (let i = 0; i < 5; i++) col[i] = col[i]! + (p.paint[i]! - col[i]!) * h;
          break;
        case Op.Intersect:
          h = clamp01(0.5 - (0.5 * (b - d)) / k);
          d = b + (d - b) * h + k * h * (1 - h);
          break;
        case Op.Paint:
          if (colour) {
            const w = clamp01(0.5 - b / (2 * k));
            const s = w * w * (3 - 2 * w);
            for (let i = 0; i < 5; i++) col[i] = col[i]! + (p.paint[i]! - col[i]!) * s;
          }
          break;
      }
    }
    return d;
  }

  /** The primitives that can matter inside a box (grown by the culling margin). */
  private near(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Prim[] {
    const m = this.margin;
    return this.prims.filter(
      p =>
        p.op === Op.Intersect ||
        !(
          x1 < p.lo[0] - m ||
          y1 < p.lo[1] - m ||
          z1 < p.lo[2] - m ||
          x0 > p.hi[0] + m ||
          y0 > p.hi[1] + m ||
          z0 > p.hi[2] + m
        ),
    );
  }

  /** Bounding box of all union primitives. */
  bounds(): THREE.Box3 {
    const b = new THREE.Box3();
    for (const p of this.prims) {
      if (p.op !== Op.Union) continue;
      b.expandByPoint(new THREE.Vector3(...p.lo));
      b.expandByPoint(new THREE.Vector3(...p.hi));
    }
    return b;
  }

  /**
   * Meshes the field with surface nets at `cell` metres. `bones` > 0 also computes four skin weights per
   * vertex from the distance to each bone's primitives. `ao` is the probe distance for ambient occlusion.
   */
  mesh(cell: number, opts: MeshOptions = {}): SculptMesh {
    return drive(this.steps(cell, opts));
  }

  /** The same, in small steps: the caller decides when to yield (see `runSliced`). */
  *steps(cell: number, opts: MeshOptions = {}): Generator<void, SculptMesh> {
    // A figure is built from its Look the same way every time, so its meshes come in a fixed order: a tape
    // can replay them from a cache or a worker instead of meshing again.
    const t = tape;
    if (t?.play && t.at < t.play.length) return t.play[t.at++]!;
    const m = yield* this.meshSteps(cell, opts);
    t?.rec.push(m);
    return m;
  }

  private *meshSteps(cell: number, opts: MeshOptions): Generator<void, SculptMesh> {
    const box = (opts.within ?? this.bounds()).clone().expandByScalar(cell * 2);
    const B = 4;
    this.margin = cell * B * 1.8 + 0.002;
    const nx = Math.ceil((box.max.x - box.min.x) / cell / B) * B + 1;
    const ny = Math.ceil((box.max.y - box.min.y) / cell / B) * B + 1;
    const nz = Math.ceil((box.max.z - box.min.z) / cell / B) * B + 1;
    const ox = box.min.x;
    const oy = box.min.y;
    const oz = box.min.z;
    const field = new Float32Array(nx * ny * nz);
    const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);

    // Narrow band: sample block corners first, fill blocks far from the surface by interpolation.
    const bx = (nx - 1) / B;
    const by = (ny - 1) / B;
    const bz = (nz - 1) / B;
    const cw = bx + 1;
    const ch = by + 1;
    const corner = new Float32Array(cw * ch * (bz + 1));
    for (let k = 0; k <= bz; k++)
      for (let j = 0; j <= by; j++)
        for (let i = 0; i <= bx; i++)
          corner[i + cw * (j + ch * k)] = this.eval(ox + i * B * cell, oy + j * B * cell, oz + k * B * cell);
    const near = cell * B * 1.75;
    const lists: (Prim[] | undefined)[] = new Array(bx * by * bz);
    for (let K = 0; K < bz; K++)
      for (let J = 0; J < by; J++, yield)
        for (let I = 0; I < bx; I++) {
          const c = (i: number, j: number, k: number) => corner[I + i + cw * (J + j + ch * (K + k))]!;
          const cs = [c(0, 0, 0), c(1, 0, 0), c(0, 1, 0), c(1, 1, 0), c(0, 0, 1), c(1, 0, 1), c(0, 1, 1), c(1, 1, 1)];
          const active = cs.some(v => Math.abs(v) < near);
          const x0 = ox + I * B * cell;
          const y0 = oy + J * B * cell;
          const z0 = oz + K * B * cell;
          const list = active ? this.near(x0, y0, z0, x0 + B * cell, y0 + B * cell, z0 + B * cell) : this.prims;
          if (active) lists[I + bx * (J + by * K)] = list;
          for (let k = 0; k <= B; k++)
            for (let j = 0; j <= B; j++)
              for (let i = 0; i <= B; i++) {
                const gi = I * B + i;
                const gj = J * B + j;
                const gk = K * B + k;
                if (active)
                  field[at(gi, gj, gk)] = this.eval(ox + gi * cell, oy + gj * cell, oz + gk * cell, false, list);
                else {
                  const u = i / B;
                  const v = j / B;
                  const w = k / B;
                  const x00 = cs[0]! + (cs[1]! - cs[0]!) * u;
                  const x10 = cs[2]! + (cs[3]! - cs[2]!) * u;
                  const x01 = cs[4]! + (cs[5]! - cs[4]!) * u;
                  const x11 = cs[6]! + (cs[7]! - cs[6]!) * u;
                  const y0 = x00 + (x10 - x00) * v;
                  const y1 = x01 + (x11 - x01) * v;
                  const val = y0 + (y1 - y0) * w;
                  // Never let an interpolated far value flip an exact one written by a neighbour block.
                  const idx = at(gi, gj, gk);
                  if (field[idx] === 0) field[idx] = val;
                }
              }
        }

    // Surface nets: one vertex per cell that the surface crosses.
    const cells = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
    const cid = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
    const pos: number[] = [];
    const vlist: Prim[][] = [];
    const v = new Float64Array(8);
    const EDGES = [
      [0, 1],
      [2, 3],
      [4, 5],
      [6, 7],
      [0, 2],
      [1, 3],
      [4, 6],
      [5, 7],
      [0, 4],
      [1, 5],
      [2, 6],
      [3, 7],
    ];
    for (let k = 0; k < nz - 1; k++, yield)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          let inside = 0;
          for (let c = 0; c < 8; c++) {
            v[c] = field[at(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]!;
            if (v[c]! < 0) inside++;
          }
          if (inside === 0 || inside === 8) continue;
          let sx = 0;
          let sy = 0;
          let sz = 0;
          let n = 0;
          for (const [a, b] of EDGES) {
            const va = v[a!]!;
            const vb = v[b!]!;
            if (va < 0 === vb < 0) continue;
            const t = va / (va - vb);
            sx += (a! & 1) + ((b! & 1) - (a! & 1)) * t;
            sy += ((a! >> 1) & 1) + (((b! >> 1) & 1) - ((a! >> 1) & 1)) * t;
            sz += ((a! >> 2) & 1) + (((b! >> 2) & 1) - ((a! >> 2) & 1)) * t;
            n++;
          }
          cells[cid(i, j, k)] = pos.length / 3;
          vlist.push(lists[((i / B) | 0) + bx * (((j / B) | 0) + by * ((k / B) | 0))] ?? this.prims);
          pos.push(ox + (i + sx / n) * cell, oy + (j + sy / n) * cell, oz + (k + sz / n) * cell);
        }

    // Project onto the surface, then normals from the gradient, colour, AO.
    const count = pos.length / 3;
    const P = new Float32Array(pos);
    const N = new Float32Array(count * 3);
    const C = new Float32Array(count * 3);
    const S = new Float32Array(count * 2);
    const e = cell * 0.5;
    const ao = opts.ao ?? cell * 3;
    const aoK = opts.aoStrength ?? 1;
    let L: Prim[] = this.prims;
    const grad = (x: number, y: number, z: number): [number, number, number] => {
      const gx = this.eval(x + e, y, z, false, L) - this.eval(x - e, y, z, false, L);
      const gy = this.eval(x, y + e, z, false, L) - this.eval(x, y - e, z, false, L);
      const gz = this.eval(x, y, z + e, false, L) - this.eval(x, y, z - e, false, L);
      const l = len3(gx, gy, gz) || 1;
      return [gx / l, gy / l, gz / l];
    };
    for (let i = 0; i < count; i++) {
      if ((i & 255) === 255) yield;
      L = vlist[i]!;
      let x = P[i * 3]!;
      let y = P[i * 3 + 1]!;
      let z = P[i * 3 + 2]!;
      const g = grad(x, y, z);
      const d = this.eval(x, y, z, false, L);
      if (Math.abs(d) < cell) {
        x -= g[0] * d;
        y -= g[1] * d;
        z -= g[2] * d;
      }
      P[i * 3] = x;
      P[i * 3 + 1] = y;
      P[i * 3 + 2] = z;
      N.set(g, i * 3);
      // Ambient occlusion from the field: how much closer the surroundings are than open space.
      let occ = 0;
      let w = 0.5;
      for (let s = 1; ao > 0 && s <= 4; s++) {
        const h = (ao * s) / 4;
        occ += ((h - Math.max(0, this.eval(x + g[0] * h, y + g[1] * h, z + g[2] * h, false, L))) * w) / h;
        w *= 0.6;
      }
      const lit = Math.max(0.25, 1 - occ * aoK);
      this.eval(x, y, z, true, L);
      const col = this.col;
      C[i * 3] = col[0]! * lit;
      C[i * 3 + 1] = col[1]! * lit;
      C[i * 3 + 2] = col[2]! * lit;
      S[i * 2] = col[3]!;
      S[i * 2 + 1] = col[4]!;
    }

    // Quads: for every grid edge the surface crosses, join the four cells around it.
    const idx: number[] = [];
    const quad = (a: number, b: number, c: number, d: number) => {
      if (a < 0 || b < 0 || c < 0 || d < 0) return;
      // Wind so the face agrees with the field normals.
      const ax = P[b * 3]! - P[a * 3]!;
      const ay = P[b * 3 + 1]! - P[a * 3 + 1]!;
      const az = P[b * 3 + 2]! - P[a * 3 + 2]!;
      const bx2 = P[c * 3]! - P[a * 3]!;
      const by2 = P[c * 3 + 1]! - P[a * 3 + 1]!;
      const bz2 = P[c * 3 + 2]! - P[a * 3 + 2]!;
      const fx = ay * bz2 - az * by2;
      const fy = az * bx2 - ax * bz2;
      const fz = ax * by2 - ay * bx2;
      const s =
        fx * (N[a * 3]! + N[c * 3]!) + fy * (N[a * 3 + 1]! + N[c * 3 + 1]!) + fz * (N[a * 3 + 2]! + N[c * 3 + 2]!);
      if (s >= 0) idx.push(a, b, c, a, c, d);
      else idx.push(a, c, b, a, d, c);
    };
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const f0 = field[at(i, j, k)]! < 0;
          if (j > 0 && k > 0 && f0 !== field[at(i + 1, j, k)]! < 0)
            quad(
              cells[cid(i, j - 1, k - 1)]!,
              cells[cid(i, j, k - 1)]!,
              cells[cid(i, j, k)]!,
              cells[cid(i, j - 1, k)]!,
            );
          if (i > 0 && k > 0 && f0 !== field[at(i, j + 1, k)]! < 0)
            quad(
              cells[cid(i - 1, j, k - 1)]!,
              cells[cid(i, j, k - 1)]!,
              cells[cid(i, j, k)]!,
              cells[cid(i - 1, j, k)]!,
            );
          if (i > 0 && j > 0 && f0 !== field[at(i, j, k + 1)]! < 0)
            quad(
              cells[cid(i - 1, j - 1, k)]!,
              cells[cid(i, j - 1, k)]!,
              cells[cid(i, j, k)]!,
              cells[cid(i - 1, j, k)]!,
            );
        }

    const out: SculptMesh = { position: P, normal: N, color: C, surf: S, index: new Uint32Array(idx) };
    if (opts.bones) {
      // Skin weights: the closer a bone's own primitives, the more it moves the vertex.
      const nb = opts.bones;
      const si = new Uint16Array(count * 4);
      const sw = new Float32Array(count * 4);
      const dist = new Float64Array(nb);
      for (let i = 0; i < count; i++) {
        if ((i & 511) === 511) yield;
        dist.fill(1e9);
        const x = P[i * 3]!;
        const y = P[i * 3 + 1]!;
        const z = P[i * 3 + 2]!;
        for (const p of this.prims) {
          if (p.bone < 0 || p.op !== Op.Union) continue;
          const d = this.prim(p, x, y, z);
          if (d < dist[p.bone]!) dist[p.bone] = d;
        }
        const order = [...dist.keys()].sort((a, b) => dist[a]! - dist[b]!).slice(0, 4);
        const d0 = dist[order[0]!]!;
        let sum = 0;
        const ws = order.map(b => {
          const w = Math.exp(-(dist[b]! - d0) / 0.018);
          sum += w;
          return w;
        });
        order.forEach((b, j) => {
          si[i * 4 + j] = b;
          sw[i * 4 + j] = ws[j]! / sum;
        });
      }
      out.skinIndex = si;
      out.skinWeight = sw;
    }
    return out;
  }
}

/** iq's exact round cone, with b given relative to a. */
function roundCone(
  px: number,
  py: number,
  pz: number,
  bx: number,
  by: number,
  bz: number,
  r1: number,
  r2: number,
): number {
  const l2 = bx * bx + by * by + bz * bz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  const y = px * bx + py * by + pz * bz;
  const z = y - l2;
  const qx = px * l2 - bx * y;
  const qy = py * l2 - by * y;
  const qz = pz * l2 - bz * y;
  const x2 = qx * qx + qy * qy + qz * qz;
  const y2 = y * y * l2;
  const z2 = z * z * l2;
  const k = Math.sign(rr) * rr * rr * x2;
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
}

/** World → local rotation (transpose of the Euler rotation), row major. */
function rotation(e: V3): number[] {
  const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(e[0], e[1], e[2]));
  const t = m.elements;
  // elements are column major: the transpose's rows are the columns.
  return [t[0]!, t[1]!, t[2]!, t[4]!, t[5]!, t[6]!, t[8]!, t[9]!, t[10]!];
}

/** Turns a meshed sculpt into a geometry (with skin attributes when present). */
export function toGeometry(m: SculptMesh): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  g.setAttribute('color', new THREE.BufferAttribute(m.color, 3));
  g.setAttribute('surf', new THREE.BufferAttribute(m.surf, 2));
  if (m.skinIndex) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(m.skinIndex, 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(m.skinWeight!, 4));
  }
  g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}
