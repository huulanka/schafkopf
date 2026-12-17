import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { fbm } from '../gen/noise';
import { PAL } from '../gen/palette';
import { shadows } from '../gen/shapes';
import { bake } from '../gen/textures';
import type { Mats } from './materials';

/**
 * A window of bullseye panes (Butzenscheiben) in lead, lit from outside by the dusk: deep blue above,
 * a last orange glow at the bottom, each pane a little lens that gathers the light in its middle. Self-lit,
 * so it glows in the bloom. Origin at the middle of the glass, facing +z.
 */

function duskGlass(size: number): THREE.Texture {
  const hex = (h: string) => new THREE.Color(h);
  const top = hex(PAL.duskDeep);
  const mid = hex(PAL.dusk);
  const low = hex('#e0905a');
  const lead = new THREE.Color('#141416');
  const across = 7;
  const s = bake(size, Math.round(size * 1.2), (u, v) => {
    const rows = Math.round(across * 1.2);
    const ry = v * rows;
    const row = Math.floor(ry);
    const cx = u * across + (row % 2 ? 0.5 : 0);
    const dx = cx - Math.floor(cx) - 0.5;
    const dy = ry - row - 0.5;
    const d = Math.hypot(dx, dy) * 2;
    // The sky, bent through each lens: the centre shows it brighter.
    // Data textures start at the bottom row: v = 0 is the sill.
    const y = v;
    const sky = y > 0.5 ? top.clone().lerp(mid, (1 - y) / 0.5) : mid.clone().lerp(low, (0.5 - y) / 0.5);
    const lens = 0.8 + 0.25 * Math.max(0, 1 - d * d) + fbm(u * 5, v * 6, 2, 5, 6, 3) * 0.15;
    const c = sky.clone().multiplyScalar(lens);
    const leadK = THREE.MathUtils.smoothstep(d, 0.9, 0.97);
    c.lerp(lead, leadK);
    return [c.r, c.g, c.b, 0, 1];
  });
  s.normalMap.dispose();
  s.roughnessMap.dispose();
  return s.map;
}

export function butzenfenster(m: Mats, w = 1.1, h = 1.2): THREE.Group {
  const g = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: duskGlass(m.size), color: new THREE.Color(1.15, 1.15, 1.2) }),
  );
  g.add(glass);
  // Frame, a cross of mullions and a deep sill.
  for (const [bw, bh, x, y] of [
    [w + 0.16, 0.08, 0, h / 2 + 0.04],
    [w + 0.16, 0.08, 0, -h / 2 - 0.04],
    [0.08, h + 0.16, -w / 2 - 0.04, 0],
    [0.08, h + 0.16, w / 2 + 0.04, 0],
    [0.05, h, 0, 0],
    [w, 0.05, 0, h * 0.12],
  ] as const) {
    const bar = new THREE.Mesh(new RoundedBoxGeometry(bw, bh, 0.08, 2, 0.01), m.beam);
    bar.position.set(x, y, 0.03);
    g.add(bar);
  }
  const sill = new THREE.Mesh(new RoundedBoxGeometry(w + 0.3, 0.05, 0.24, 2, 0.01), m.furniture);
  sill.position.set(0, -h / 2 - 0.1, 0.1);
  g.add(sill);
  // A geranium on the sill, red against the blue.
  const pot = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.05, 0.11, 16),
    new THREE.MeshStandardMaterial({ color: '#b0583a', roughness: 0.9 }),
  );
  pot.position.set(w * 0.28, -h / 2 - 0.02, 0.12);
  g.add(pot);
  const leaf = new THREE.MeshStandardMaterial({ color: '#3f6b38', roughness: 0.8 });
  const bloom = new THREE.MeshStandardMaterial({ color: '#d0283a', roughness: 0.7 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const r = 0.03 + (i % 3) * 0.025;
    const b = new THREE.Mesh(new THREE.SphereGeometry(i % 3 === 0 ? 0.035 : 0.04, 10, 8), i % 3 === 0 ? bloom : leaf);
    b.position.set(w * 0.28 + Math.cos(a) * r, -h / 2 + 0.08 + (i % 3) * 0.04, 0.12 + Math.sin(a) * r);
    g.add(b);
  }
  return shadows(g);
}
