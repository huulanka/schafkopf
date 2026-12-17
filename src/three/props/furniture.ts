import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { extrude, heart, shadows } from '../gen/shapes';
import type { Mats } from './materials';

/** Furniture of the Wirtsstube: the Bavarian Brettstuhl with its heart, and the Stammtisch. */

export const SEAT_H = 0.47;

/**
 * A farmhouse chair (Brettstuhl): a thick seat board, four splayed legs wedged through it and a carved back
 * board with a heart cut out. Faces +z (the sitter looks along +z); origin on the floor below the seat.
 */
export function chair(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.045, 0.4, 3, 0.012), m.chair);
  seat.position.y = SEAT_H - 0.022;
  g.add(seat);
  // Legs: tapered, splayed outwards.
  const legGeo = new THREE.CylinderGeometry(0.02, 0.016, SEAT_H + 0.02, 10);
  for (const [x, z] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, m.chair);
    leg.position.set(x * 0.15, (SEAT_H - 0.03) / 2, z * 0.14);
    leg.rotation.set(z * 0.12, 0, -x * 0.12);
    g.add(leg);
  }
  // The back board: wide and rounded at the top, waisted, with a heart.
  const s = new THREE.Shape();
  s.moveTo(-0.11, 0);
  s.lineTo(0.11, 0);
  s.bezierCurveTo(0.12, 0.12, 0.08, 0.2, 0.15, 0.34);
  s.bezierCurveTo(0.2, 0.44, 0.12, 0.5, 0.06, 0.48);
  s.bezierCurveTo(0.03, 0.52, -0.03, 0.52, -0.06, 0.48);
  s.bezierCurveTo(-0.12, 0.5, -0.2, 0.44, -0.15, 0.34);
  s.bezierCurveTo(-0.08, 0.2, -0.12, 0.12, -0.11, 0);
  s.holes.push(heart(0, 0.34, 0.1));
  const back = new THREE.Mesh(extrude(s, 0.03, 0.006), m.chair);
  back.position.set(0, SEAT_H, -0.17);
  back.rotation.x = -0.14;
  g.add(back);
  return shadows(g);
}

/** The Stammtisch: a planked top on a heavy frame. Origin on the floor at its centre. */
export function stammtisch(m: Mats, top: number): THREE.Group {
  const g = new THREE.Group();
  const board = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.06, 1.5, 4, 0.02), m.table);
  board.position.y = top - 0.03;
  g.add(board);
  const legGeo = new RoundedBoxGeometry(0.09, top - 0.06, 0.09, 2, 0.015);
  for (const [x, z] of [
    [-0.62, -0.62],
    [0.62, -0.62],
    [-0.62, 0.62],
    [0.62, 0.62],
  ] as const) {
    const leg = new THREE.Mesh(legGeo, m.beam);
    leg.position.set(x, (top - 0.06) / 2, z);
    g.add(leg);
  }
  const apron = new THREE.Mesh(new RoundedBoxGeometry(1.32, 0.1, 1.32, 2, 0.01), m.beam);
  apron.position.y = top - 0.11;
  g.add(apron);
  return shadows(g);
}
