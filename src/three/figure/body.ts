import * as THREE from 'three';
import type { Look } from '../../characters/types';
import { PAL } from '../gen/palette';
import { lathe, tube, v3 } from '../gen/shapes';
import { toon } from '../gen/stylize';
import { fabric } from '../gen/textures';
import { type Face, buildHead } from './head';

/**
 * A seated Original, built from the character's `Look`: an own `THREE.Bone` skeleton with rigid, rounded
 * parts on it (the joints hide inside soft shapes, like a good puppet), the outfit, and the head from
 * `head.ts`. About 5½ heads tall, with big hands. The figure faces +z; its origin is on the floor below the
 * middle of the chair seat.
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

export const SEAT_Y = 0.5;
const UPPER = 0.25;
const FORE = 0.24;
const THIGH = 0.42;
const SHIN = 0.43;

const bone = (name: string, parent: THREE.Object3D | null, x: number, y: number, z: number) => {
  const b = new THREE.Bone();
  b.name = name;
  b.position.set(x, y, z);
  parent?.add(b);
  return b;
};

interface Outfit {
  coat: THREE.Material;
  sleeve: THREE.Material;
  /** Forearm sleeve (dirndl: bare forearms). */
  lowerSleeve: THREE.Material;
  legs: THREE.Material;
  shoes: THREE.Material;
  /** Torso profile: waist and chest radius. */
  waist: number;
  chest: number;
  shoulders: number;
}

function outfit(l: Look): Outfit {
  const cloth = (c: string, rim = 0.35) => toon({ color: c, roughness: 0.85, rim });
  const skin = toon({ color: l.skin, roughness: 0.62, rim: 0.5 });
  const woman = l.outfit === 'dirndl';
  const base = { waist: woman ? 0.125 : 0.155, chest: woman ? 0.15 : 0.175, shoulders: woman ? 0.15 : 0.175 };
  switch (l.outfit) {
    case 'janker':
      return {
        ...base,
        coat: cloth(l.outfitColor),
        sleeve: cloth(l.outfitColor),
        lowerSleeve: cloth(l.outfitColor),
        legs: cloth('#4a3520'),
        shoes: cloth('#2a1a10', 0.2),
      };
    case 'dirndl':
      return {
        ...base,
        coat: cloth(l.outfitColor),
        sleeve: cloth(PAL.linen, 0.45),
        lowerSleeve: skin,
        legs: cloth(l.outfitColor),
        shoes: cloth('#2a1a10', 0.2),
      };
    case 'anzug':
      return {
        ...base,
        coat: cloth(l.outfitColor),
        sleeve: cloth(l.outfitColor),
        lowerSleeve: cloth(l.outfitColor),
        legs: cloth(l.outfitColor),
        shoes: cloth('#151515', 0.2),
      };
    case 'soutane':
      return {
        ...base,
        coat: cloth('#16161b'),
        sleeve: cloth('#16161b'),
        lowerSleeve: cloth('#16161b'),
        legs: cloth('#16161b'),
        shoes: cloth('#111111', 0.2),
      };
    case 'stallgwand':
      return {
        ...base,
        coat: cloth('#4f6c8c'),
        sleeve: cloth('#4f6c8c'),
        lowerSleeve: cloth('#4f6c8c'),
        legs: cloth('#34465e'),
        shoes: cloth('#3a2a1a', 0.2),
      };
    case 'hoodie':
      return {
        ...base,
        coat: cloth(l.outfitColor),
        sleeve: cloth(l.outfitColor),
        lowerSleeve: cloth(l.outfitColor),
        legs: cloth('#2c3e5c'),
        shoes: cloth('#e8e4dc', 0.3),
      };
  }
}

const capsule = (r: number, len: number, m: THREE.Material, r2 = r) => {
  // A tapered capsule hanging down from the joint (bones point along -y).
  const g = lathe(
    [
      [0, r * 0.2],
      [r * 0.75, r * 0.05],
      [r, -r * 0.4],
      [r2, -len + r2 * 0.4],
      [r2 * 0.75, -len - r2 * 0.05],
      [0, -len - r2 * 0.2],
    ],
    16,
    14,
  );
  return new THREE.Mesh(g, m);
};

/** The torso: one lathe from the hips to the collar, flattened front to back. */
function torso(o: Outfit, l: Look): THREE.Group {
  const g = new THREE.Group();
  const prof: [number, number][] = [
    [0.0, -0.06],
    [0.15, -0.05],
    [0.17, 0.02],
    [o.waist, 0.16],
    [o.chest, 0.3],
    [o.shoulders, 0.4],
    [0.1, 0.47],
    [0.055, 0.5],
    [0, 0.5],
  ];
  const body = new THREE.Mesh(lathe(prof, 28, 20), o.coat);
  body.scale.z = 0.7;
  g.add(body);
  const shirt = (c: string) => toon({ color: c, roughness: 0.8, rim: 0.35 });
  const accent = toon({ color: l.accent, roughness: 0.8, rim: 0.35 });
  const front = (m: THREE.Mesh, x: number, y: number) => {
    m.position.set(x, y, 0);
    g.add(m);
    return m;
  };
  const brass = toon({ color: PAL.brass, metalness: 1, roughness: 0.35, rim: 0.3 });
  switch (l.outfit) {
    case 'janker': {
      // White shirt collar, green-trimmed lapels, two rows of horn buttons.
      const collar = front(new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 20), shirt(PAL.linen)), 0, 0.46);
      collar.rotation.x = Math.PI / 2;
      for (const s of [-1, 1]) {
        const lapel = new THREE.Mesh(
          tube(
            [
              v3(s * 0.045, 0.46, 0.06),
              v3(s * 0.07, 0.36, 0.105),
              v3(s * 0.05, 0.22, 0.112),
              v3(s * 0.02, 0.08, 0.112),
            ],
            0.007,
            16,
            6,
          ),
          accent,
        );
        g.add(lapel);
        for (let i = 0; i < 3; i++) {
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.009, 8, 6), brass);
          b.position.set(s * 0.04, 0.3 - i * 0.07, 0.112 - i * 0.002);
          g.add(b);
        }
      }
      break;
    }
    case 'anzug': {
      // A white shirt V with the tie, dark lapels.
      const v = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 3, 1, false, Math.PI), shirt('#f2efe8'));
      v.rotation.z = Math.PI;
      v.scale.z = 0.4;
      front(v, 0, 0.38).position.z = 0.098;
      const tie = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.17, 0.008), accent);
      front(tie, 0, 0.36).position.z = 0.112;
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 6), accent);
      front(knot, 0, 0.455).position.z = 0.1;
      break;
    }
    case 'soutane': {
      const tab = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.025, 0.01), shirt('#f3ede0'));
      front(tab, 0, 0.475).position.z = 0.055;
      const collar = front(new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.014, 8, 20), o.coat), 0, 0.47);
      collar.rotation.x = Math.PI / 2;
      for (let i = 0; i < 6; i++) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.006, 6, 4), toon({ color: '#5a1020', roughness: 0.6 }));
        b.position.set(0, 0.42 - i * 0.065, 0.1 + Math.sin(i * 0.4) * 0.008);
        g.add(b);
      }
      break;
    }
    case 'dirndl': {
      // A white blouse neckline, the laced bodice and a ribbon necklace.
      const blouse = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5),
        shirt(PAL.linen),
      );
      blouse.scale.set(1.25, 0.5, 0.7);
      front(blouse, 0, 0.4);
      for (let i = 0; i < 4; i++) {
        const lace = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.004, 0.004), accent);
        lace.position.set(0, 0.32 - i * 0.04, 0.105);
        lace.rotation.z = i % 2 ? 0.3 : -0.3;
        g.add(lace);
      }
      const necklace = front(new THREE.Mesh(new THREE.TorusGeometry(0.062, 0.006, 6, 20), accent), 0, 0.455);
      necklace.rotation.x = Math.PI / 2 - 0.35;
      // The apron over the lap.
      const apron = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.012, 0.3), accent);
      apron.position.set(0, 0.0, 0.2);
      g.add(apron);
      break;
    }
    case 'stallgwand': {
      // A checked shirt collar under the work jacket, a breast pocket.
      const karo = fabric(128, 'karo', PAL.red, PAL.linen, 6);
      const collar = front(
        new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.018, 8, 20), toon({ map: karo.map, roughness: 0.9 })),
        0,
        0.46,
      );
      collar.rotation.x = Math.PI / 2;
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.01), o.legs);
      pocket.position.set(0.06, 0.3, 0.115);
      g.add(pocket);
      break;
    }
    case 'hoodie': {
      // The hood bunched behind the neck, drawstrings, the pouch pocket.
      const hood = front(new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.035, 10, 24), o.coat), 0, 0.45);
      hood.rotation.x = Math.PI / 2 + 0.3;
      hood.position.z = -0.02;
      for (const s of [-1, 1]) {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.1, 6), toon({ color: '#eeeeee' }));
        cord.position.set(s * 0.025, 0.38, 0.11);
        g.add(cord);
      }
      const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.01), o.coat);
      pouch.position.set(0, 0.12, 0.12);
      g.add(pouch);
      break;
    }
  }
  return g;
}

/** A big, friendly mitten of a hand with a thumb, hanging along -y. */
function handMesh(skin: THREE.Material, s: 1 | -1): THREE.Group {
  const g = new THREE.Group();
  const palm = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), skin);
  palm.scale.set(0.95, 1.25, 0.6);
  palm.position.y = -0.05;
  const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.014, 0.03, 4, 8), skin);
  thumb.position.set(s * 0.035, -0.03, 0.018);
  thumb.rotation.z = s * 0.6;
  g.add(palm, thumb);
  return g;
}

export function buildFigure(l: Look): Rig {
  const o = outfit(l);
  const skin = toon({ color: l.skin, roughness: 0.62, rim: 0.5 });
  const root = new THREE.Group();
  const hips = bone('hips', root, 0, SEAT_Y + 0.06, -0.02);
  const spine = bone('spine', hips, 0, 0.1, 0);
  const chest = bone('chest', spine, 0, 0.18, 0);
  const neck = bone('neck', chest, 0, 0.2, 0.005);
  const head = bone('head', neck, 0, 0.07, 0.01);

  // Torso on the spine (lower part follows the hips via overlap).
  const body = torso(o, l);
  body.position.y = -0.1;
  spine.add(body);
  const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 14), skin);
  neckMesh.position.y = 0.03;
  neck.add(neckMesh);
  const face = buildHead(l);
  head.add(face.head);

  const sides: Side[] = ['L', 'R'];
  const rec = <T>(f: (s: Side, k: 1 | -1) => T) => ({ L: f('L', -1), R: f('R', 1) }) as Record<Side, T>;
  // x = +1 is the figure's own left side when it faces +z… we name sides from the figure's view.
  const sx = (s: Side) => (s === 'L' ? 1 : -1);
  const shoulder = rec(s => bone(`shoulder.${s}`, chest, sx(s) * 0.13, 0.17, -0.01));
  const upperArm = rec(s => bone(`upperArm.${s}`, shoulder[s], sx(s) * 0.05, 0, 0));
  const foreArm = rec(s => bone(`foreArm.${s}`, upperArm[s], 0, -UPPER, 0));
  const hand = rec(s => bone(`hand.${s}`, foreArm[s], 0, -FORE, 0));
  const thigh = rec(s => bone(`thigh.${s}`, hips, sx(s) * 0.09, -0.04, 0));
  const shin = rec(s => bone(`shin.${s}`, thigh[s], 0, -THIGH, 0));
  for (const s of sides) {
    const k = sx(s) as 1 | -1;
    // Shoulder ball hides the joint.
    if (l.outfit !== 'dirndl') upperArm[s].add(new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), o.sleeve));
    if (l.outfit === 'dirndl') {
      // A puffed blouse sleeve, then a bare arm.
      const puff = new THREE.Mesh(new THREE.SphereGeometry(0.068, 16, 12), o.sleeve);
      puff.scale.set(1, 1.15, 1);
      puff.position.y = -0.05;
      upperArm[s].add(puff, capsule(0.04, UPPER, skin, 0.036));
    } else {
      upperArm[s].add(capsule(0.048, UPPER, o.sleeve, 0.042));
    }
    const fore = capsule(0.042, FORE, o.lowerSleeve, 0.036);
    foreArm[s].add(fore);
    if (o.lowerSleeve !== skin) {
      // A bit of wrist between cuff and hand.
      const wrist = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.032, 0.04, 10), skin);
      wrist.position.y = -0.01;
      hand[s].add(wrist);
    }
    hand[s].add(handMesh(skin, k));
    const leg = capsule(0.075, THIGH, o.legs, 0.06);
    thigh[s].add(leg);
    const calf = capsule(0.058, SHIN, l.outfit === 'soutane' || l.outfit === 'dirndl' ? o.legs : o.legs, 0.045);
    shin[s].add(calf);
    const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.06, 14, 10), o.shoes);
    shoe.scale.set(0.8, 0.55, 1.6);
    shoe.position.set(0, -SHIN - 0.02, 0.05);
    shin[s].add(shoe);
  }
  if (l.outfit === 'dirndl' || l.outfit === 'soutane') {
    // A skirt over the lap, flaring down past the knees.
    const skirt = new THREE.Mesh(
      lathe(
        [
          [0.17, 0.05],
          [0.21, -0.05],
          [0.24, -0.25],
          [0.26, -0.45],
          [0, -0.45],
        ],
        28,
        10,
      ),
      o.legs,
    );
    skirt.scale.set(1.1, 1, 1.3);
    skirt.rotation.x = -Math.PI / 2 + 0.25;
    skirt.position.set(0, 0.02, 0.02);
    hips.add(skirt);
  }
  root.traverse(x => {
    if ((x as THREE.Mesh).isMesh) {
      x.castShadow = true;
      x.receiveShadow = true;
    }
  });
  return {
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
}
