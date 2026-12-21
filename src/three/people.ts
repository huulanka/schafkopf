import * as THREE from 'three';
import type { Look, Mood } from '../characters/types';
import type { Gesture } from './api';
import { Animator } from './figure/animate';
import { FIGURE_HIGH, FIGURE_MEDIUM, type FigureQuality, figureSteps } from './figure/body';
import { cacheMeshes, cachedMeshes, figureKey, meshInWorker } from './figure/meshes';
import { type SculptMesh, runSliced, withTape } from './gen/sdf';
import { stylizeAll } from './gen/stylize';

/**
 * People at the table: the Originale, built entirely in code from each character's `Look` (see figure/),
 * seated on the chairs and animated procedurally. Seat 0 is the human and stays empty.
 */

const SEAT_DIR = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
] as const;
/** Distance of a chair's centre from the table centre. */
export const SEAT_R = 1.0;

interface Sitter {
  root: THREE.Group;
  anim: Animator;
  /** The bone the mug hangs on while drinking. */
  hand: THREE.Object3D;
  /** Where the hand was when it took hold of the mug. */
  grabbed: THREE.Vector3 | null;
}

/** A seat's mug and where it stands when nobody holds it. */
interface Mug {
  obj: THREE.Object3D;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}

const UP = new THREE.Vector3(0, 1, 0);
/** The handle relative to the mug (see drinks.ts), a little outside so the fingers close around it. */
const HANDLE = new THREE.Vector3(0.075, 0.11, 0);

export class People {
  readonly root = new THREE.Group();
  private sitters: (Sitter | null)[] = [null, null, null, null];
  private seated = '';
  private focus: THREE.Vector3 | null = null;
  private detail: FigureQuality;
  private mugs: (Mug | null)[] = [null, null, null, null];

  constructor(hoch = true) {
    this.detail = hoch ? FIGURE_HIGH : FIGURE_MEDIUM;
  }

  /** The beer of each seat; the figures drink from their own. */
  setMugs(mugs: readonly THREE.Object3D[]): void {
    this.mugs = mugs.map(m => {
      // Only the glass is lifted; the Bierfilzl stays on the table.
      const obj = (m.userData.vessel as THREE.Object3D | undefined) ?? m;
      return { obj, pos: obj.position.clone(), quat: obj.quaternion.clone() };
    });
  }

  /** The seating that is being built or was built last. */
  private latest: Promise<void> = Promise.resolve();

  /**
   * Seats the three opponents; `null` leaves a chair empty. Repeats are ignored. Resolves once the table is
   * seated as last asked, even when a newer call took over in the meantime, so a caller that waits for it
   * never reveals empty chairs.
   */
  seat(looks: readonly (Look | null)[], progress?: (p: number) => void): Promise<void> {
    const key = JSON.stringify(looks);
    if (key === this.seated) return this.latest;
    this.seated = key;
    const run = this.build(key, looks, progress).then(() => (this.seated === key ? undefined : this.latest));
    this.latest = run;
    return run;
  }

  private async build(key: string, looks: readonly (Look | null)[], progress?: (p: number) => void): Promise<void> {
    // The meshes of all three figures are fetched at once (cache or workers); the figures are then put
    // together one after the other on the main thread, in slices, so the room keeps moving meanwhile.
    const meshes = looks.map(l => (l ? this.meshesFor(l) : Promise.resolve(null)));
    const total = looks.filter(Boolean).length;
    let done = 0;
    progress?.(0);
    for (const s of [1, 2, 3] as const) {
      const l = looks[s - 1];
      const t0 = performance.now();
      const made = l ? await this.make(s, l, await meshes[s - 1]!) : null;
      if (key !== this.seated) {
        if (made) dispose(made.root);
        return;
      }
      if (import.meta.env.DEV) console.debug(`figure ${s}: ${(performance.now() - t0).toFixed(0)} ms`);
      const old = this.sitters[s];
      if (old) {
        this.root.remove(old.root);
        dispose(old.root);
      }
      this.sitters[s] = made;
      if (made) {
        this.root.add(made.root);
        progress?.(++done / total);
      }
    }
  }

  /** A figure's meshes from the cache or a worker; null when they have to be made here. */
  private async meshesFor(l: Look): Promise<{ meshes: SculptMesh[]; cached: boolean } | null> {
    const k = figureKey(l, this.detail);
    const hit = await cachedMeshes(k);
    if (hit) return { meshes: hit, cached: true };
    const fresh = await meshInWorker(l, this.detail);
    return fresh ? { meshes: fresh, cached: false } : null;
  }

  private async make(s: 1 | 2 | 3, l: Look, pre: { meshes: SculptMesh[]; cached: boolean } | null): Promise<Sitter> {
    let built;
    try {
      built = await runSliced(withTape(figureSteps(l, this.detail), pre?.meshes ?? null));
    } catch (e) {
      // Meshes from an unexpected source that do not fit: build from scratch.
      if (!pre) throw e;
      console.warn('figure meshes did not fit, building again', e);
      built = await runSliced(withTape(figureSteps(l, this.detail), null));
      pre = null;
    }
    if (!pre?.cached) void cacheMeshes(figureKey(l, this.detail), built.meshes);
    const rig = built.value;
    stylizeAll(rig.root);
    const [dx, dz] = SEAT_DIR[s]!;
    rig.root.position.set(dx * SEAT_R, 0, dz * SEAT_R);
    rig.root.rotation.y = Math.atan2(-dx, -dz);
    const anim = new Animator(rig);
    anim.lookAt(this.focus);
    const mug = this.mugs[s];
    if (mug) {
      rig.root.updateMatrixWorld(true);
      mug.obj.updateMatrixWorld(true);
      anim.setMug(rig.root.worldToLocal(mug.obj.localToWorld(HANDLE.clone())));
    }
    return { root: rig.root, anim, hand: rig.hand.R, grabbed: null };
  }

  gesture(s: number, g: Gesture): void {
    this.sitters[s]?.anim.gesture(g);
  }

  mood(s: number, m: Mood, hold?: number): void {
    this.sitters[s]?.anim.mood(m, hold);
  }

  speaking(s: number, sec: number): void {
    this.sitters[s]?.anim.talk(sec);
  }

  /** Everybody looks at this point (e.g. the seat whose turn it is); null: at the table. */
  lookAt(p: THREE.Vector3 | null): void {
    this.focus = p;
    for (const x of this.sitters) x?.anim.lookAt(p);
  }

  /** Whether each figure has cards in its hand (index = seat). */
  holding(counts: readonly number[]): void {
    for (const [s, p] of this.sitters.entries()) p?.anim.holdCards((counts[s] ?? 0) > 0);
  }

  /** Where a figure's fists come down on the table, in world space; null for an empty chair. */
  fists(s: number): THREE.Vector3 | null {
    const p = this.sitters[s];
    if (!p) return null;
    return p.root.localToWorld(new THREE.Vector3(0, 0.8, 0.5));
  }

  /** True while someone is in the middle of a gesture (shadows then need redrawing). */
  get busy(): boolean {
    return this.sitters.some(x => x?.anim.busy);
  }

  /** True while somebody's lips move. */
  get talking(): boolean {
    return this.sitters.some(x => x?.anim.talking);
  }

  update(dt: number): void {
    for (const [s, p] of this.sitters.entries()) {
      if (!p) continue;
      p.anim.update(dt);
      this.carry(p, this.mugs[s] ?? null);
    }
  }

  /** While a figure drinks, its mug follows the hand and tips towards the mouth; then it is back in place. */
  private carry(p: Sitter, mug: Mug | null): void {
    if (!mug) return;
    const h = p.anim.holding;
    if (h == null) {
      if (p.grabbed) {
        p.grabbed = null;
        mug.obj.position.copy(mug.pos);
        mug.obj.quaternion.copy(mug.quat);
      }
      return;
    }
    // Everything in the space of the glass's parent (the mug's group on the table).
    const parent = mug.obj.parent!;
    p.root.updateMatrixWorld(true);
    parent.updateMatrixWorld(true);
    const hand = parent.worldToLocal(p.hand.getWorldPosition(new THREE.Vector3()));
    p.grabbed ??= hand.clone();
    mug.obj.position.copy(mug.pos).add(hand.sub(p.grabbed));
    // Tip the top towards the drinker while the mug is at the mouth.
    const toward = parent.worldToLocal(p.root.getWorldPosition(new THREE.Vector3())).sub(mug.pos).setY(0).normalize();
    const axis = new THREE.Vector3().crossVectors(UP, toward).normalize();
    const tip = 0.85 * THREE.MathUtils.smoothstep(h, 0.2, 0.42) * (1 - THREE.MathUtils.smoothstep(h, 0.62, 0.86));
    mug.obj.quaternion.copy(mug.quat).premultiply(new THREE.Quaternion().setFromAxisAngle(axis, tip));
  }
}

function dispose(o: THREE.Object3D): void {
  o.traverse(x => {
    const m = x as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.dispose();
  });
}
