import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PAL } from '../gen/palette';
import { shadows } from '../gen/shapes';
import type { Mats } from './materials';

/**
 * The Kachelofen: two tiers of green glazed tiles on a stone plinth, moulded cornices, an iron fire door
 * with embers glowing through its vents, and the Ofenbank around it. Origin on the floor at the middle of
 * its back; it faces +z. `update` lets the embers breathe.
 */
export interface Stove {
  root: THREE.Group;
  update(t: number): void;
}

const TILE = 0.2;

export function kachelofen(m: Mats, light = true): Stove {
  const root = new THREE.Group();
  const tiled = (w: number, h: number, d: number) => {
    // One texture holds 2 × 2 tiles: repeat so every tile is TILE wide.
    const mat = m.tiles.clone();
    for (const k of ['map', 'normalMap', 'roughnessMap'] as const) {
      const t = mat[k]!.clone();
      t.repeat.set(w / (TILE * 2), h / (TILE * 2));
      t.needsUpdate = true;
      mat[k] = t;
    }
    return new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.01), mat);
  };
  const stone = new THREE.MeshStandardMaterial({ color: '#8d8173', roughness: 0.95 });
  const plinth = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.16, 0.86, 2, 0.02), stone);
  plinth.position.set(0, 0.08, 0.43);
  const body = tiled(1.2, 0.8, 0.8);
  body.position.set(0, 0.16 + 0.4, 0.42);
  const cornice = new THREE.Mesh(new RoundedBoxGeometry(1.3, 0.08, 0.88, 3, 0.03), m.tiles);
  cornice.material = cornice.material.clone();
  (cornice.material as THREE.MeshStandardMaterial).map = null;
  (cornice.material as THREE.MeshStandardMaterial).color.set(PAL.tileGreen);
  cornice.position.set(0, 0.96 + 0.04, 0.43);
  const upper = tiled(0.8, 0.6, 0.6);
  upper.position.set(0, 1.04 + 0.3, 0.32);
  const crown = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.07, 0.68, 3, 0.03), cornice.material);
  crown.position.set(0, 1.64 + 0.035, 0.33);
  root.add(plinth, body, cornice, upper, crown);

  // The fire door: an iron frame with three glowing vents.
  const door = new THREE.Group();
  const frame = new THREE.Mesh(new RoundedBoxGeometry(0.32, 0.26, 0.03, 2, 0.008), m.iron);
  door.add(frame);
  for (let i = 0; i < 3; i++) {
    const vent = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.022, 0.012), m.ember);
    vent.position.set(0, -0.06 + i * 0.06, 0.012);
    door.add(vent);
  }
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.018, 12, 8), m.brass);
  knob.position.set(0.12, 0, 0.025);
  door.add(knob);
  door.position.set(0, 0.46, 0.83);
  root.add(door);

  // The Ofenbank: a bench on brackets along the front.
  const bench = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.05, 0.34, 2, 0.012), m.furniture);
  bench.position.set(0, 0.45, 1.0);
  root.add(bench);
  for (const x of [-0.65, 0, 0.65]) {
    const post = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.43, 0.26, 2, 0.01), m.furniture);
    post.position.set(x, 0.215, 1.0);
    root.add(post);
  }
  shadows(root);

  let glow: THREE.PointLight | null = null;
  if (light) {
    glow = new THREE.PointLight(PAL.ember, 0.6, 2.6, 1.8);
    glow.position.set(0, 0.45, 1.05);
    root.add(glow);
  }
  const ember = m.ember;
  return {
    root,
    update(t) {
      const k = 1 + Math.sin(t * 1.7) * 0.12 + Math.sin(t * 4.3) * 0.06 + Math.sin(t * 11) * 0.03;
      ember.emissiveIntensity = 2.2 * k;
      if (glow) glow.intensity = 0.6 * k;
    },
  };
}
