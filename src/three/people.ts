import * as THREE from 'three';
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Look } from '../characters/types';
import type { Gesture } from './api';

/**
 * People at the table: CC0 characters by Quaternius (Ultimate Modular Characters), dressed and coloured
 * from each character's portrait look, with hats, glasses and moustaches built in code. They sit on the
 * chairs (legs posed procedurally, the clips only drive the upper body) and react to the game.
 */

export type Model = 'farmer' | 'business' | 'hoodie' | 'woman2' | 'woman3';
export const MODELS: readonly Model[] = ['farmer', 'business', 'hoodie', 'woman2', 'woman3'];

/** Which model wears which outfit. */
export function modelFor(l: Look): Model {
  switch (l.outfit) {
    case 'janker':
    case 'stallgwand':
      return 'farmer';
    case 'anzug':
    case 'soutane':
      return 'business';
    case 'hoodie':
      return 'hoodie';
    case 'dirndl':
      return l.age === 'young' ? 'woman2' : 'woman3';
  }
}

const SEAT_DIR = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
] as const;
/** Distance of a sitter's hips from the table centre, and the seat height. */
const SEAT_R = 1.0;
const SEAT_Y = 0.5;
/** Standing height the models are scaled to; Quaternius figures have big heads, so a bit less than real. */
const HEIGHT = 1.74;

/** The table top's half width (with a little margin) and the lowest a hand may go over it. */
const TABLE_HALF = 0.8;
const HAND_MIN = 0.83;

const UPPER = /^(Abdomen|Torso|Chest|Neck|Head|Shoulder|UpperArm|LowerArm|Wrist|Index|Middle|Ring|Pinky|Thumb)/;

const CLIPS: Record<Gesture | 'idle', string> = {
  idle: 'Idle',
  play: 'Interact',
  slam: 'Punch_Right',
  wave: 'Wave',
  hit: 'HitRecieve',
};

interface Sitter {
  root: THREE.Group;
  mixer: THREE.AnimationMixer;
  actions: Map<string, THREE.AnimationAction>;
  idle: THREE.AnimationAction;
  bones: Record<string, THREE.Bone>;
  forward: THREE.Vector3;
}

export class People {
  readonly root = new THREE.Group();
  private gltfs = new Map<Model, GLTF>();
  private sitters: (Sitter | null)[] = [null, null, null, null];

  constructor(private load: (m: Model) => Promise<GLTF>) {}

  async preload(models: readonly Model[]): Promise<void> {
    await Promise.all(models.map(m => this.gltf(m)));
  }

  private async gltf(m: Model): Promise<GLTF> {
    let g = this.gltfs.get(m);
    if (!g) {
      g = await this.load(m);
      // Only the upper body is animated: the legs are posed for sitting, the hips stay put.
      for (const clip of g.animations) {
        clip.name = clip.name.replace(/^.*\|/, '');
        clip.tracks = clip.tracks.filter(t => UPPER.test(t.name.split('.')[0]!));
      }
      this.gltfs.set(m, g);
    }
    return g;
  }

  /** Seats the three opponents; `null` leaves a chair empty. Calls are queued, repeats are ignored. */
  seat(looks: readonly (Look | null)[]): Promise<void> {
    const key = JSON.stringify(looks);
    this.queue = this.queue.then(() => (key === this.seated ? undefined : this.reseat(looks, key)));
    return this.queue;
  }

  private queue: Promise<void> = Promise.resolve();
  private seated = '';

  private async reseat(looks: readonly (Look | null)[], key: string): Promise<void> {
    this.seated = key;
    // Load first, swap after, so nobody blinks out while the models come in.
    const next = await Promise.all(([1, 2, 3] as const).map(s => (looks[s - 1] ? this.make(s, looks[s - 1]!) : null)));
    for (const s of [1, 2, 3] as const) {
      const old = this.sitters[s];
      if (old) {
        this.root.remove(old.root);
        old.mixer.stopAllAction();
      }
      this.sitters[s] = next[s - 1]!;
    }
  }

  private async make(s: 1 | 2 | 3, l: Look): Promise<Sitter> {
    const g = await this.gltf(modelFor(l));
    const model = cloneSkinned(g.scene);
    const bones: Record<string, THREE.Bone> = {};
    model.traverse(o => {
      if ((o as THREE.Bone).isBone) bones[o.name] = o as THREE.Bone;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.material = Array.isArray(m.material) ? m.material.map(x => x.clone()) : m.material.clone();
      }
    });
    const kind = modelFor(l);
    dress(model, kind, l);

    const root = new THREE.Group();
    root.add(model);
    // Scale to the wanted height (measured standing, before sitting down).
    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    const k = HEIGHT / Math.max(0.01, box.max.y - box.min.y);
    model.scale.multiplyScalar(k);
    model.position.y = -box.min.y * k;

    const [dx, dz] = SEAT_DIR[s]!;
    root.position.set(dx * SEAT_R, 0, dz * SEAT_R);
    // glTF characters face +Z; turn them towards the table.
    root.rotation.y = Math.atan2(-dx, -dz);
    const forward = new THREE.Vector3(-dx, 0, -dz);

    const mixer = new THREE.AnimationMixer(model);
    const actions = new Map<string, THREE.AnimationAction>();
    for (const clip of g.animations) actions.set(clip.name, mixer.clipAction(clip));
    const idle = actions.get(CLIPS.idle) ?? actions.values().next().value!;
    idle.play();
    // Everyone breathes on their own rhythm.
    idle.time = Math.random() * idle.getClip().duration;
    idle.timeScale = 0.8 + Math.random() * 0.3;

    const sitter: Sitter = { root, mixer, actions, idle, bones, forward };
    mixer.update(0);
    this.sit(sitter);
    // Lower the body so the hips rest on the chair.
    root.updateMatrixWorld(true);
    const hips = (bones.Hips ?? bones.Body)?.getWorldPosition(new THREE.Vector3());
    if (hips) root.position.y += SEAT_Y - hips.y;
    accessories(sitter, l, kind);
    this.root.add(root);
    return sitter;
  }

  /** Bends the legs: thighs forward under the table, shins down. */
  private sit(p: Sitter): void {
    const down = new THREE.Vector3(0, -1, 0);
    const fwd = p.forward
      .clone()
      .multiplyScalar(0.96)
      .add(new THREE.Vector3(0, -0.1, 0))
      .normalize();
    for (const side of ['L', 'R']) {
      const upper = p.bones[`UpperLeg.${side}`];
      const lower = p.bones[`LowerLeg.${side}`];
      const foot = p.bones[`Foot.${side}`];
      if (!upper || !lower) continue;
      aim(upper, lower, fwd);
      if (foot) aim(lower, foot, down);
    }
  }

  gesture(s: number, g: Gesture): void {
    const p = this.sitters[s];
    if (!p) return;
    const a = p.actions.get(CLIPS[g]);
    if (!a) return;
    a.reset();
    a.setLoop(THREE.LoopOnce, 1);
    a.clampWhenFinished = false;
    a.timeScale = g === 'play' ? 1.6 : 1.2;
    a.fadeIn(0.12).play();
    p.idle.fadeOut(0.12);
    const back = () => {
      p.idle.reset().fadeIn(0.25).play();
      a.fadeOut(0.25);
      p.mixer.removeEventListener('finished', back);
    };
    p.mixer.addEventListener('finished', back);
  }

  update(dt: number): void {
    for (const p of this.sitters) {
      if (!p) continue;
      p.mixer.update(dt);
      p.root.updateMatrixWorld(true);
      this.sit(p);
      this.keepAbove(p);
    }
  }

  /** Lifts an arm whose hand or elbow would dip into the table top: rotate the upper arm up at the shoulder. */
  private keepAbove(p: Sitter): void {
    const s = new THREE.Vector3();
    const w = new THREE.Vector3();
    for (const side of ['L', 'R']) {
      const upper = p.bones[`UpperArm.${side}`];
      const lower = p.bones[`LowerArm.${side}`];
      const wrist = p.bones[`Wrist.${side}`];
      if (!upper || !lower || !wrist) continue;
      for (const end of [wrist, lower]) {
        end.updateWorldMatrix(true, false);
        end.getWorldPosition(w);
        if (Math.abs(w.x) > TABLE_HALF || Math.abs(w.z) > TABLE_HALF || w.y >= HAND_MIN) continue;
        upper.getWorldPosition(s);
        const v = w.clone().sub(s);
        const len = v.length();
        const want = Math.min(0.99, (HAND_MIN - s.y) / len);
        const flat = Math.hypot(v.x, v.z) || 1e-6;
        const k = Math.sqrt(1 - want * want) / flat;
        const to = new THREE.Vector3(v.x * k, want, v.z * k);
        const delta = new THREE.Quaternion().setFromUnitVectors(v.normalize(), to);
        const world = upper.getWorldQuaternion(new THREE.Quaternion());
        const parent = upper.parent!.getWorldQuaternion(new THREE.Quaternion());
        upper.quaternion.copy(parent.invert().multiply(delta.multiply(world)));
        upper.updateWorldMatrix(false, true);
      }
    }
  }
}

/** Rotates `bone` so the direction to `child` points along `dir` (world space). */
function aim(bone: THREE.Bone, child: THREE.Object3D, dir: THREE.Vector3): void {
  bone.updateWorldMatrix(true, true);
  const a = bone.getWorldPosition(new THREE.Vector3());
  const b = child.getWorldPosition(new THREE.Vector3());
  const cur = b.sub(a).normalize();
  const delta = new THREE.Quaternion().setFromUnitVectors(cur, dir);
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const parent = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
  bone.quaternion.copy(parent.invert().multiply(delta.multiply(world)));
  bone.updateWorldMatrix(false, true);
}

// ---- dressing ----------------------------------------------------------------------------------------

type Paint = (l: Look) => string | null;
const hair: Paint = l => l.hair;
const brows: Paint = l => l.beardColor ?? l.hair;

/**
 * Colours per model, keyed by body part (from the mesh name) and material. The same material can mean
 * different things in different parts: on the farmer, "Beige" is the hat on the head and the braces on
 * the body.
 */
const PAINT: Record<Model, Record<string, Paint>> = {
  farmer: {
    'Head/Beige': l => (l.hat ? (l.hatColor ?? '#3f6b38') : null),
    'Head/Red': () => '#2a1a10',
    'Body/Brown': l => (l.outfit === 'stallgwand' ? '#6d7f94' : '#eee8da'),
    'Body/Beige': l => (l.outfit === 'stallgwand' ? '#34465e' : '#4a3520'),
    'Pants/LightBlue': l => (l.outfit === 'stallgwand' ? '#34465e' : '#4a3520'),
    'Feet/Brown2': () => '#2a1a10',
  },
  business: {
    'Body/Suit': l => (l.outfit === 'soutane' ? '#121212' : l.outfitColor),
    'Legs/Suit': l => (l.outfit === 'soutane' ? '#121212' : l.outfitColor),
    'Body/Tie': l => (l.outfit === 'soutane' ? '#121212' : l.accent),
    'Head/Hair': hair,
  },
  hoodie: {
    'Body/Purple': l => l.outfitColor,
    'Feet/Purple': l => l.outfitColor,
    'Head/Hair': hair,
  },
  woman2: {
    'Body/White': () => '#f4efe4',
    'Legs/Orange': l => l.outfitColor,
    'Head/Hair_Blond': hair,
    'Head/Hair_Brown': hair,
  },
  woman3: {
    'Body/LimeGreen': l => l.outfitColor,
    'Legs/LimeGreen': l => l.outfitColor,
    'Body/Gold': l => l.accent,
    'Head/Brown': hair,
  },
};

function part(meshName: string): string {
  const m = /(Head|Body|Legs|Pants|Feet)/.exec(meshName);
  return m ? m[1]! : '';
}

function dress(model: THREE.Object3D, kind: Model, l: Look): void {
  const table = PAINT[kind];
  model.traverse(o => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    // Split primitives come as Name_1, Name_2 …; the parent carries the part name too.
    const where = part(m.name) || part(m.parent?.name ?? '');
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      const std = mat as THREE.MeshStandardMaterial;
      const c =
        table[`${where}/${std.name}`]?.(l) ??
        (std.name === 'Skin' ? l.skin : std.name === 'Eyebrows' ? brows(l) : null);
      if (c) std.color.set(c);
      std.roughness = Math.max(std.roughness, 0.7);
      std.metalness = 0;
    }
  });
}

/** Hat, glasses and moustache, made in code and hung on the head bone. */
function accessories(p: Sitter, l: Look, kind: Model): void {
  const head = p.bones.Head;
  if (!head) return;
  // Work in world units: size the props from the head's world scale.
  const s = new THREE.Vector3();
  head.getWorldScale(s);
  const g = new THREE.Group();
  g.scale.setScalar(1 / s.y);
  head.add(g);
  const mat = (c: string, rough = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
  const add = (m: THREE.Mesh) => {
    m.castShadow = true;
    g.add(m);
    return m;
  };
  // Head-local placement in metres: the head bone sits at the base of the skull.
  const top = 0.27;
  const front = 0.13;
  if (kind === 'farmer') {
    // The farmer brings his own hat, coloured above; a Tirolerhut only needs its Gamsbart.
    if (l.hat === 'tirolerhut') {
      const brush = add(new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.08, 10), mat('#cdbb9a')));
      brush.position.set(-0.1, 0.2, -0.05);
      brush.rotation.z = 0.3;
    }
  } else if (l.hat === 'tirolerhut') {
    const c = mat(l.hatColor ?? '#3f6b38');
    const brim = add(new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.012, 28), c));
    brim.position.y = top;
    const crown = add(new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.11, 0.11, 24), c));
    crown.position.y = top + 0.06;
    const band = add(new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.112, 0.022, 24), mat('#2a1a10')));
    band.position.y = top + 0.017;
    const feather = add(new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.14, 8), mat('#6b5a3a')));
    feather.position.set(-0.1, top + 0.08, -0.02);
    feather.rotation.z = 0.5;
  } else if (l.hat === 'pileolus') {
    const cap = add(
      new THREE.Mesh(new THREE.SphereGeometry(0.075, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat('#111111')),
    );
    cap.position.y = top - 0.03;
    cap.scale.y = 0.35;
  } else if (l.hat === 'kappe' || l.hat === 'beanie') {
    const c = mat(l.hatColor ?? '#2c3e66');
    const cap = add(new THREE.Mesh(new THREE.SphereGeometry(0.15, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), c));
    cap.position.y = top - 0.06;
    cap.scale.y = l.hat === 'beanie' ? 1.05 : 0.7;
    if (l.hat === 'kappe') {
      const peak = add(
        new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 20, 1, false, -Math.PI / 2, Math.PI), c),
      );
      peak.position.set(0, top - 0.05, 0.11);
    }
  }
  if (l.glasses) {
    const frame = mat(l.glasses === 'hipster' ? '#1a1a1a' : '#8a6a2a', 0.4);
    for (const x of [-0.045, 0.045]) {
      const ring = add(new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.005, 8, 20), frame));
      ring.position.set(x, 0.12, front + 0.02);
    }
    const bridge = add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 0.006), frame));
    bridge.position.set(0, 0.125, front + 0.02);
  }
  if (l.mustache) {
    const c = mat(l.beardColor ?? l.hair);
    const walrus = l.mustache === 'walrus';
    for (const x of [-1, 1]) {
      const m = add(new THREE.Mesh(new THREE.CapsuleGeometry(walrus ? 0.016 : 0.008, walrus ? 0.05 : 0.035, 4, 8), c));
      m.rotation.z = Math.PI / 2 + x * (walrus ? 0.35 : 0.15);
      m.position.set(x * 0.03, 0.055, front + 0.01);
    }
  }
  if (l.beard === 'full' || l.beard === 'goatee') {
    const b = add(
      new THREE.Mesh(new THREE.SphereGeometry(l.beard === 'full' ? 0.08 : 0.035, 16, 10), mat(l.beardColor ?? l.hair)),
    );
    b.position.set(0, 0.01, front - 0.01);
    b.scale.set(1, 0.8, 0.6);
  }
}
