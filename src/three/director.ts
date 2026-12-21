import * as THREE from 'three';
import type { Seat } from '../engine';
import type { Moment } from './api';

/** Where a shot looks, how far it goes there (0–1), how much the lens closes in, and how long it holds. */
interface Shot {
  at: THREE.Vector3;
  turn: number;
  move: number;
  zoom: number;
  hold: number;
  slow: number;
}

/** Roughly the hands and chest of the figures at seats 1–3; seat 0 is the player. */
const FIGURE: readonly THREE.Vector3[] = [
  new THREE.Vector3(0, 0.85, 0.2),
  new THREE.Vector3(-0.85, 0.98, 0),
  new THREE.Vector3(0, 0.98, -0.85),
  new THREE.Vector3(0.85, 0.98, 0),
];
const TRICK = new THREE.Vector3(0, 0.86, -0.05);

function shotFor(m: Moment, seat: Seat): Shot {
  switch (m) {
    case 'klopf':
      return { at: FIGURE[seat]!, turn: 0.16, move: 0.12, zoom: 0.1, hold: 0.9, slow: 1 };
    case 'rufsau':
      return { at: TRICK, turn: 0.7, move: 0.16, zoom: 0.16, hold: 1.1, slow: 1 };
    case 'tout':
      return { at: TRICK, turn: 0.8, move: 0.2, zoom: 0.2, hold: 2.2, slow: 2.2 };
  }
}

/**
 * The camera's cinematic moments: it leans in, holds and leans back. A new moment during a running one takes
 * over smoothly, because everything only eases towards its goal.
 */
export class Director {
  private shot: Shot | null = null;
  private left = 0;
  /** What the camera does right now; it only ever eases towards the shot, so nothing can jump. */
  private at = new THREE.Vector3();
  private now = { turn: 0, move: 0, zoom: 0 };

  start(m: Moment, seat: Seat): void {
    const next = shotFor(m, seat);
    if (!this.shot) this.at.copy(next.at);
    this.shot = next;
    this.left = next.hold;
  }

  get busy(): boolean {
    return this.shot !== null;
  }

  /** Time factor for the cards: above 1 during slow motion. */
  get slow(): number {
    return this.shot && this.left > 0 ? this.shot.slow : 1;
  }

  /** Moves `pos` and `look` into the shot and returns the factor for the field of view. */
  apply(dt: number, pos: THREE.Vector3, look: THREE.Vector3): number {
    const s = this.shot;
    if (!s) return 1;
    this.left -= dt;
    const on = this.left > 0;
    const k = 1 - Math.exp(-dt * (on ? 4.5 : 2.6));
    const now = this.now;
    this.at.lerp(s.at, k);
    now.turn += ((on ? s.turn : 0) - now.turn) * k;
    now.move += ((on ? s.move : 0) - now.move) * k;
    now.zoom += ((on ? s.zoom : 0) - now.zoom) * k;
    if (!on && now.turn < 0.001) {
      this.shot = null;
      this.now = { turn: 0, move: 0, zoom: 0 };
      return 1;
    }
    pos.lerp(this.at, now.move);
    look.lerp(this.at, now.turn);
    return 1 - now.zoom;
  }
}
