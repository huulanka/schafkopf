import * as THREE from 'three';
import type { Look, Mood } from '../characters/types';
import type { Gesture } from './api';
import { Animator } from './figure/animate';
import { FIGURE_HIGH, FIGURE_MEDIUM, type FigureQuality, buildFigureSliced } from './figure/body';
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
}

export class People {
  readonly root = new THREE.Group();
  private sitters: (Sitter | null)[] = [null, null, null, null];
  private seated = '';
  private focus: THREE.Vector3 | null = null;
  private detail: FigureQuality;

  constructor(hoch = true) {
    this.detail = hoch ? FIGURE_HIGH : FIGURE_MEDIUM;
  }

  /** The seating that is being built or was built last. */
  private latest: Promise<void> = Promise.resolve();

  /**
   * Seats the three opponents; `null` leaves a chair empty. Repeats are ignored. Resolves once the table is
   * seated as last asked, even when a newer call took over in the meantime, so a caller that waits for it
   * never reveals empty chairs.
   */
  seat(looks: readonly (Look | null)[]): Promise<void> {
    const key = JSON.stringify(looks);
    if (key === this.seated) return this.latest;
    this.seated = key;
    const run = this.build(key, looks).then(() => (this.seated === key ? undefined : this.latest));
    this.latest = run;
    return run;
  }

  private async build(key: string, looks: readonly (Look | null)[]): Promise<void> {
    for (const s of [1, 2, 3] as const) {
      // Sculpting and meshing take a moment: it runs in slices, so the room keeps moving meanwhile.
      const l = looks[s - 1];
      const t0 = performance.now();
      const made = l ? await this.make(s, l) : null;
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
      if (made) this.root.add(made.root);
    }
  }

  private async make(s: 1 | 2 | 3, l: Look): Promise<Sitter> {
    const rig = await buildFigureSliced(l, this.detail);
    stylizeAll(rig.root);
    const [dx, dz] = SEAT_DIR[s]!;
    rig.root.position.set(dx * SEAT_R, 0, dz * SEAT_R);
    rig.root.rotation.y = Math.atan2(-dx, -dz);
    const anim = new Animator(rig);
    anim.lookAt(this.focus);
    return { root: rig.root, anim };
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

  /** True while someone is in the middle of a gesture (shadows then need redrawing). */
  get busy(): boolean {
    return this.sitters.some(x => x?.anim.busy);
  }

  update(dt: number): void {
    for (const p of this.sitters) p?.anim.update(dt);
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
