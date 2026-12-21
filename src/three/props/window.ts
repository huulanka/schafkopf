import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { fbm } from '../gen/noise';
import { PAL } from '../gen/palette';
import { shadows } from '../gen/shapes';
import { bake } from '../gen/textures';
import type { Mats } from './materials';

/**
 * A window of bullseye panes (Butzenscheiben) in lead, lit from outside by the sunset: violet above,
 * magenta and orange over the ridges of the Alps, each pane a little lens that gathers the light in its middle. Self-lit,
 * so it glows in the bloom. Origin at the middle of the glass, facing +z.
 */

function sunsetGlass(size: number): THREE.Texture {
  const hex = (h: string) => new THREE.Color(h);
  const stops: [number, THREE.Color][] = [
    [0, hex(PAL.sun)],
    [0.26, hex(PAL.skyLow)],
    [0.55, hex(PAL.skyMid)],
    [1, hex(PAL.skyHigh)],
  ];
  const far = hex('#8a2f68');
  const near = hex('#2c1440');
  /** The view outside: the evening sky over two ridges of the Alps. */
  const view = (x: number, y: number): THREE.Color => {
    const ridge = (h: number, k: number, at: number) =>
      h + (fbm(x * k + at, 0.5, 4, 64, 8, 9) - 0.5) * 0.34 + Math.abs(((x * k * 0.7 + at) % 1) - 0.5) * 0.1;
    if (y < ridge(0.13, 2.2, 3.3)) return near.clone();
    if (y < ridge(0.27, 3.1, 1.2)) return far.clone().lerp(stops[1]![1], 0.25);
    const i = Math.max(
      1,
      stops.findIndex(s => s[0] >= y),
    );
    const [y0, c0] = stops[i - 1]!;
    const [y1, c1] = stops[i] ?? stops[stops.length - 1]!;
    return c0.clone().lerp(c1, Math.min(1, (y - y0) / (y1 - y0 || 1)));
  };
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
    // The view, bent a little by each lens. Data textures start at the bottom row: v = 0 is the sill.
    const sky = view(u + (dx * 0.03) / across, v + (dy * 0.03) / rows);
    const lens = 0.8 + 0.25 * Math.max(0, 1 - d * d) + fbm(u * 5, v * 6, 2, 5, 6, 3) * 0.15;
    const c = sky.clone().multiplyScalar(lens);
    const leadK = THREE.MathUtils.smoothstep(d, 0.9, 0.97);
    // A thin bright ring where the disc thickens, the pontil mark in the middle.
    c.multiplyScalar(1 + THREE.MathUtils.smoothstep(d, 0.72, 0.8) * (1 - leadK) * 0.35);
    c.lerp(sky.clone().multiplyScalar(1.5), 1 - THREE.MathUtils.smoothstep(d, 0.1, 0.16));
    c.lerp(lead, leadK);
    // The map is stored as sRGB.
    c.convertLinearToSRGB();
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
    new THREE.MeshBasicMaterial({ map: sunsetGlass(m.size * 2), color: new THREE.Color(1.5, 1.5, 1.5) }),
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
