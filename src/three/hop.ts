import * as THREE from 'three';

/**
 * Things on the table jumping when somebody pounds it: each object flies up on a cartoon parabola (slow
 * gravity, so the eye can follow), wobbles a little and lands exactly where it was, with a small second
 * bounce. Objects already in the air keep their first flight.
 */

/** Slower than real gravity: the hop is meant to be seen. */
const G = 3.2;

interface Hop {
  obj: THREE.Object3D;
  y: number;
  rx: number;
  rz: number;
  /** Start delay, so the hop runs outwards from the fists. */
  delay: number;
  v: number;
  spin: [number, number];
  t: number;
}

export class Hops {
  private hops: Hop[] = [];

  /** Throws `objs` up: `height` metres at most, a bit less for objects further from `from`. */
  start(objs: readonly THREE.Object3D[], from: THREE.Vector3, height: number): void {
    for (const obj of objs) {
      if (this.hops.some(h => h.obj === obj)) continue;
      const d = obj.getWorldPosition(new THREE.Vector3()).setY(from.y).distanceTo(from);
      const h = height * (0.55 + 0.45 * Math.random()) * Math.max(0.35, 1 - d * 0.6);
      this.hops.push({
        obj,
        y: obj.position.y,
        rx: obj.rotation.x,
        rz: obj.rotation.z,
        delay: d * 0.08,
        v: Math.sqrt(2 * G * h),
        spin: [(Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.9],
        t: 0,
      });
    }
  }

  get busy(): boolean {
    return this.hops.length > 0;
  }

  update(dt: number): void {
    this.hops = this.hops.filter(h => {
      h.t += dt;
      const t = h.t - h.delay;
      if (t < 0) return true;
      const t1 = (2 * h.v) / G;
      // The first flight, then a small bounce at a fifth of the speed.
      const v2 = h.v * 0.22;
      const t2 = (2 * v2) / G;
      let y: number;
      let wob: number;
      if (t < t1) {
        y = h.v * t - (G * t * t) / 2;
        wob = Math.sin((Math.PI * t) / t1);
      } else if (t < t1 + t2) {
        const u = t - t1;
        y = v2 * u - (G * u * u) / 2;
        wob = 0.2 * Math.sin((Math.PI * u) / t2);
      } else {
        h.obj.position.y = h.y;
        h.obj.rotation.x = h.rx;
        h.obj.rotation.z = h.rz;
        return false;
      }
      h.obj.position.y = h.y + y;
      h.obj.rotation.x = h.rx + h.spin[0] * wob;
      h.obj.rotation.z = h.rz + h.spin[1] * wob;
      return true;
    });
  }
}
