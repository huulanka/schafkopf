import * as THREE from 'three';
import type { Look } from '../../characters/types';
import { PAL } from '../gen/palette';
import { drive, runSliced, toGeometry } from '../gen/sdf';
import { toon } from '../gen/stylize';
import { faceSteps } from './face';
import type { Face } from './head';
import { BONES, type Joints, planBody, planCollar, planHand } from './sculpt-body';

/**
 * A seated Original, built from the character's `Look`: an own `THREE.Bone` skeleton, a body sculpted from
 * signed distance fields in the seated pose and skinned to it (so shoulders, elbows and the lap bend as one
 * surface), sculpted hands with fingers on the hand bones and the head from `face.ts`. The figure faces +z;
 * its origin is on the floor below the middle of the chair seat.
 */

export type Side = 'L' | 'R';
export interface Rig {
  root: THREE.Group;
  hips: THREE.Bone;
  spine: THREE.Bone;
  chest: THREE.Bone;
  neck: THREE.Bone;
  head: THREE.Bone;
  shoulder: Record<Side, THREE.Bone>;
  upperArm: Record<Side, THREE.Bone>;
  foreArm: Record<Side, THREE.Bone>;
  hand: Record<Side, THREE.Bone>;
  thigh: Record<Side, THREE.Bone>;
  shin: Record<Side, THREE.Bone>;
  face: Face;
  /** Bone lengths for the arm IK. */
  upperLen: number;
  foreLen: number;
}

/** Mesh detail: cell sizes of the sculpts in metres. */
export interface FigureQuality {
  head: number;
  body: number;
  hand: number;
}
export const FIGURE_HIGH: FigureQuality = { head: 0.0032, body: 0.0065, hand: 0.0028 };
export const FIGURE_MEDIUM: FigureQuality = { head: 0.0042, body: 0.0085, hand: 0.0036 };

export const SEAT_Y = 0.5;
const UPPER = 0.25;
const FORE = 0.24;
const THIGH = 0.42;
const SHIN = 0.43;
const TABLE_Y = 0.8;
/** Where the hands rest in the bind pose (figure space): on the table. */
export const HAND_REST: Record<Side, THREE.Vector3> = {
  L: new THREE.Vector3(0.17, TABLE_Y + 0.02, 0.36),
  R: new THREE.Vector3(-0.17, TABLE_Y + 0.02, 0.36),
};

const bone = (name: string, parent: THREE.Object3D | null, x: number, y: number, z: number) => {
  const b = new THREE.Bone();
  b.name = name;
  b.position.set(x, y, z);
  parent?.add(b);
  return b;
};

const DOWN = new THREE.Vector3(0, -1, 0);
/** Rotates `b` so its -y axis points along world direction `dir`. */
export function aim(b: THREE.Object3D, dir: THREE.Vector3): void {
  const pq = b.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
  const local = dir.clone().applyQuaternion(pq).normalize();
  b.quaternion.setFromUnitVectors(DOWN, local);
}

/** Two-bone IK: places the hand at `target` (figure space) with the elbow out, down and back. */
export function reach(r: Rig, s: Side, target: THREE.Vector3): void {
  const up = r.upperArm[s];
  const fore = r.foreArm[s];
  const a = r.upperLen;
  const b = r.foreLen + 0.05;
  const S = up.getWorldPosition(new THREE.Vector3());
  const T = r.root.localToWorld(target.clone());
  const k = s === 'L' ? 1 : -1;
  const pole = r.root
    .localToWorld(new THREE.Vector3(k * 0.6, -0.5, -0.3))
    .sub(r.root.getWorldPosition(new THREE.Vector3()))
    .normalize();
  const d = T.clone().sub(S);
  const c = THREE.MathUtils.clamp(d.length(), 0.05, a + b - 0.001);
  const u = d.normalize();
  const x = (a * a - b * b + c * c) / (2 * c);
  const h = Math.sqrt(Math.max(0, a * a - x * x));
  const p = pole
    .clone()
    .sub(u.clone().multiplyScalar(pole.dot(u)))
    .normalize();
  const E = S.clone().addScaledVector(u, x).addScaledVector(p, h);
  const H = S.clone().addScaledVector(u, c);
  aim(up, E.clone().sub(S));
  up.updateMatrixWorld(true);
  aim(fore, H.sub(E));
  fore.updateMatrixWorld(true);
  // The hand lies flat-ish: tilt it towards the table.
  r.hand[s].rotation.set(0.3, 0, k * 0.2);
}

/** The seated legs: thighs forward under the table, shins down, feet a little apart. */
export function sit(r: Rig): void {
  for (const s of ['L', 'R'] as const) {
    const k = s === 'L' ? 1 : -1;
    r.thigh[s].rotation.set(-Math.PI / 2 + 0.05, 0, k * 0.08);
    r.shin[s].rotation.set(Math.PI / 2 - 0.05, 0, -k * 0.08);
  }
}

/** Buttons, necklaces: small rigid things on a bone. */
function trims(l: Look, chest: THREE.Bone, j: Joints): void {
  const front = j.chest[2] + 0.1;
  const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y - j.chest[1], z - j.chest[2]);
  const add = (m: THREE.Mesh, p: THREE.Vector3) => {
    m.position.copy(p);
    m.castShadow = true;
    chest.add(m);
  };
  if (l.outfit === 'janker') {
    const horn = toon({ color: '#3a2618', roughness: 0.35, rim: 0.3 });
    const g = new THREE.SphereGeometry(0.0075, 12, 8).scale(1, 1, 0.6);
    for (const s of [-1, 1])
      for (let i = 0; i < 3; i++)
        add(new THREE.Mesh(g, horn), local(s * 0.038, j.chest[1] - 0.02 - i * 0.07, front + 0.012 + i * 0.004));
  }
  if (l.outfit === 'soutane') {
    const red = toon({ color: '#6a1020', roughness: 0.5, rim: 0.3 });
    const g = new THREE.SphereGeometry(0.0055, 10, 6);
    for (let i = 0; i < 7; i++)
      add(new THREE.Mesh(g, red), local(0, j.neck[1] - 0.05 - i * 0.06, front + 0.008 + Math.min(i, 3) * 0.006));
  }
  if (l.outfit === 'dirndl') {
    const ribbon = toon({ color: l.accent, roughness: 0.6, rim: 0.4 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.004, 6, 32), ribbon);
    ring.rotation.x = Math.PI / 2 - 0.45;
    add(ring, local(0, j.neck[1] - 0.025, j.chest[2] + 0.015));
    const pendant = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 10, 8),
      toon({ color: PAL.brass, metalness: 1, roughness: 0.3 }),
    );
    add(pendant, local(0, j.neck[1] - 0.06, front - 0.005));
  }
}

export const buildFigure = (l: Look, q: FigureQuality = FIGURE_HIGH): Rig => drive(figureSteps(l, q));

/** Builds a figure without blocking: the work is cut into slices of a few milliseconds. */
export const buildFigureSliced = (l: Look, q: FigureQuality = FIGURE_HIGH): Promise<Rig> =>
  runSliced(figureSteps(l, q));

export function* figureSteps(l: Look, q: FigureQuality): Generator<void, Rig> {
  const root = new THREE.Group();
  const hips = bone('hips', root, 0, SEAT_Y + 0.06, -0.02);
  const spine = bone('spine', hips, 0, 0.1, 0);
  const chest = bone('chest', spine, 0, 0.18, 0);
  const neck = bone('neck', chest, 0, 0.2, 0.005);
  const head = bone('head', neck, 0, 0.07, 0.01);
  const face = yield* faceSteps(l, { cell: q.head });
  head.add(face.head);

  const rec = <T>(f: (s: Side) => T) => ({ L: f('L'), R: f('R') }) as Record<Side, T>;
  // x = +1 is the figure's own left side (it faces +z).
  const sx = (s: Side) => (s === 'L' ? 1 : -1);
  const shoulder = rec(s => bone(`shoulder.${s}`, chest, sx(s) * 0.13, 0.17, -0.01));
  const upperArm = rec(s => bone(`upperArm.${s}`, shoulder[s], sx(s) * 0.05, 0, 0));
  const foreArm = rec(s => bone(`foreArm.${s}`, upperArm[s], 0, -UPPER, 0));
  const hand = rec(s => bone(`hand.${s}`, foreArm[s], 0, -FORE, 0));
  const thigh = rec(s => bone(`thigh.${s}`, hips, sx(s) * 0.09, -0.04, 0));
  const shin = rec(s => bone(`shin.${s}`, thigh[s], 0, -THIGH, 0));
  const ankle = rec(s => bone(`ankle.${s}`, shin[s], 0, -SHIN + 0.08, 0));

  const rig: Rig = {
    root,
    hips,
    spine,
    chest,
    neck,
    head,
    shoulder,
    upperArm,
    foreArm,
    hand,
    thigh,
    shin,
    face,
    upperLen: UPPER,
    foreLen: FORE,
  };

  // The bind pose: seated, hands resting on the table – the pose the figure spends most of its time in.
  sit(rig);
  root.updateMatrixWorld(true);
  for (const s of ['L', 'R'] as const) reach(rig, s, HAND_REST[s]);
  root.updateMatrixWorld(true);
  const at = (o: THREE.Object3D) => o.getWorldPosition(new THREE.Vector3()).toArray() as [number, number, number];
  const j: Joints = {
    hips: at(hips),
    chest: at(chest),
    neck: at(neck),
    shoulder: rec(s => at(upperArm[s])),
    elbow: rec(s => at(foreArm[s])),
    wrist: rec(s => at(hand[s])),
    hip: rec(s => at(thigh[s])),
    knee: rec(s => at(shin[s])),
    ankle: rec(s => at(ankle[s])),
  };

  // The body: one skinned surface.
  const byName = new Map<string, THREE.Bone>();
  root.traverse(o => {
    if ((o as THREE.Bone).isBone) byName.set(o.name, o as THREE.Bone);
  });
  const bones = BONES.map(n => byName.get(n)!);
  const geo = toGeometry(yield* planBody(l, j).steps(q.body, { bones: bones.length, ao: 0.05, aoStrength: 0.9 }));
  const clothMat = toon({ vertexColors: true, roughness: 0.82, rim: 0.4 });
  clothMat.userData.surf = true;
  const body = new THREE.SkinnedMesh(geo, clothMat);
  body.name = 'body';
  body.castShadow = true;
  body.receiveShadow = true;
  // Skinned vertices move: the bind-pose bounds would cull a raised arm.
  body.frustumCulled = false;
  root.add(body);
  body.bind(new THREE.Skeleton(bones));

  // Hands: rigid on their bones, with fingers.
  const handMat = toon({ vertexColors: true, roughness: 0.55, rim: 0.45 });
  handMat.userData.surf = true;
  for (const s of ['L', 'R'] as const) {
    const m = new THREE.Mesh(
      toGeometry(yield* planHand(l.skin, sx(s) as 1 | -1).steps(q.hand, { ao: 0.014 })),
      handMat,
    );
    m.castShadow = true;
    m.receiveShadow = true;
    hand[s].add(m);
  }
  const collar = planCollar(l, j);
  if (collar) {
    const m = new THREE.Mesh(toGeometry(yield* collar.steps(q.hand, { ao: 0.012 })), clothMat);
    m.castShadow = true;
    m.receiveShadow = true;
    chest.add(m);
  }
  trims(l, chest, j);
  return rig;
}
