import type * as THREE from 'three';

/**
 * What the animator drives on a face (built in `face.ts`): the mouth shapes as morph targets on the skin,
 * the lids, the brows and the eyes. Head bone space: origin at the base of the skull, +z is the face.
 */

/** Morph targets of the mouth, in this order. */
export const MOUTH = ['smile', 'frown', 'open', 'smirk', 'wide'] as const;
export type MouthShape = (typeof MOUTH)[number];

export interface Face {
  head: THREE.Group;
  /** The mesh carrying the mouth morph targets (the sculpted skin). */
  mouth: THREE.Mesh;
  /** Upper lids, rotated about x: 0 at rest, negative wider, `lidClosed` shut. */
  lids: THREE.Object3D[];
  /** Rotation of an upper lid that closes the eye. */
  lidClosed: number;
  /** Lower lids, rotated about x: 0 at rest, negative raised (a squint, a smile in the eyes). */
  lower: THREE.Object3D[];
  /** Brows [right (-x), left (+x)]: rotated (z) and lifted (y) by mood. */
  brows: THREE.Object3D[];
  /** The eyeballs, turned for glances. */
  eyes: THREE.Object3D[];
  /** Resting y of the brows. */
  browY: number;
}
