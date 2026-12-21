import * as THREE from 'three';
import type { Look } from '../../characters/types';
import { PAL } from '../gen/palette';
import { Sculpt, type SculptMesh, drive, paint, toGeometry } from '../gen/sdf';
import { toon } from '../gen/stylize';
import type { Face, MouthShape } from './head';
import { MOUTH } from './head';
import { HC, type HeadPlan, planHead } from './sculpt-head';

/**
 * Turns a sculpted head plan into the live face: the skin mesh with the mouth shapes as morph targets
 * (deformation fields over the neutral face, so lips, corners, cheeks and jaw move like flesh), eyeballs
 * with a painted iris and a catchlight that never leaves, lids that blink, brows that move with the mood,
 * hair and hat, beard, glasses and earrings.
 */

export interface FaceQuality {
  /** Cell size of the skin mesh in metres. */
  cell: number;
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const gauss = (x: number, y: number, z: number) => Math.exp(-(x * x + y * y + z * z));

/** The mouth shapes as displacement fields: (x, y, z) of a neutral vertex → its offset. */
function mouthField(p: HeadPlan, shape: MouthShape, x: number, y: number, z: number): [number, number, number] {
  const { y: my, z: mz, w: mw } = p.mouth;
  const front = smooth(0.03, 0.075, z);
  if (front === 0) return [0, 0, 0];
  const ax = Math.abs(x);
  const sx = Math.sign(x) || 1;
  // Influence of the mouth corners and of the cheeks above them.
  const corner = gauss((ax - mw) / 0.017, (y - my) / 0.016, (z - mz + 0.006) / 0.03) * front;
  const cheek = gauss((ax - 0.042) / 0.02, (y - my - 0.038) / 0.018, 0) * front;
  const lips = gauss(x / (mw * 1.3), (y - my) / 0.014, 0) * front;
  const below = smooth(my + 0.0015, my - 0.004, y);
  switch (shape) {
    case 'smile':
      return [sx * 0.004 * corner, 0.0075 * corner + 0.003 * cheek, -0.003 * corner + 0.0025 * cheek];
    case 'frown':
      return [sx * -0.001 * corner, -0.0065 * corner + 0.002 * lips * below, 0.0015 * lips * below];
    case 'wide':
      return [sx * 0.007 * corner, -0.002 * lips * below, -0.002 * corner];
    case 'smirk': {
      const k = x > 0 ? 1 : 0.15;
      return [sx * 0.003 * corner * k, 0.008 * corner * k + 0.0035 * cheek * k, -0.003 * corner * k];
    }
    case 'open': {
      // The jaw swings down about a hinge in front of the ears; the lower lip goes with it.
      const jaw = below * smooth(HC - 0.18, HC - 0.13, y) * smooth(-0.03, 0.02, z);
      if (jaw === 0) return [0, 0, 0];
      const a = 0.2 * jaw;
      const py = HC - 0.005;
      const pz = -0.01;
      const dy = y - py;
      const dz = z - pz;
      const ny = py + dy * Math.cos(a) - dz * Math.sin(a);
      const nz = pz + dy * Math.sin(a) + dz * Math.cos(a);
      return [0, ny - y - 0.002 * lips, nz - z];
    }
  }
}

function skinMesh(p: HeadPlan, m: SculptMesh, mat: THREE.Material): THREE.Mesh {
  const g = toGeometry(m);
  const pos = m.position;
  const n = pos.length / 3;
  g.morphAttributes.position = MOUTH.map(shape => {
    const d = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const o = mouthField(p, shape, pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!);
      d[i * 3] = o[0];
      d[i * 3 + 1] = o[1];
      d[i * 3 + 2] = o[2];
    }
    return new THREE.BufferAttribute(d, 3);
  });
  g.morphTargetsRelative = true;
  const mesh = new THREE.Mesh(g, mat);
  mesh.morphTargetInfluences = MOUTH.map(() => 0);
  return mesh;
}

/** Iris colour from the look: light hair tends to light eyes. */
function irisColour(l: Look): string {
  const c = new THREE.Color(l.hair);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  if (hsl.l > 0.55 && hsl.s < 0.5) return '#5f7f9a';
  if (hsl.l > 0.45) return '#6a7a52';
  return '#5a3a22';
}

let eyeCache = new Map<string, THREE.Texture>();
/** The eyeball's painted map: white, a soft limbal ring, a fibrous iris and the pupil, around the +z pole. */
function eyeTexture(iris: string): THREE.Texture {
  const hit = eyeCache.get(iris);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const g = c.getContext('2d')!;
  // v runs from the back of the eye (0, bottom) to the front pole (1, top); u is the angle around it.
  const grad = g.createLinearGradient(0, 256, 0, 0);
  grad.addColorStop(0, '#d8c8c0');
  grad.addColorStop(0.55, '#f4eee6');
  grad.addColorStop(0.8, '#efe8e0');
  grad.addColorStop(0.83, new THREE.Color(iris).multiplyScalar(0.45).getStyle());
  grad.addColorStop(0.86, iris);
  grad.addColorStop(0.925, new THREE.Color(iris).lerp(new THREE.Color('#e8c890'), 0.18).getStyle());
  grad.addColorStop(0.94, '#120c08');
  grad.addColorStop(1, '#050302');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 256);
  // Fibres in the iris.
  g.globalAlpha = 0.12;
  for (let i = 0; i < 64; i += 2) {
    g.fillStyle = i % 4 ? '#000000' : '#ffffff';
    g.fillRect(i, 256 * (1 - 0.94), 1, 256 * 0.085);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  eyeCache.set(iris, t);
  if (eyeCache.size > 8) eyeCache = new Map([[iris, t]]);
  return t;
}

/** A shell over the top of the eye with a dark lash line at its rim. */
function lidGeometry(r: number, cover: number, skin: THREE.Color, lash: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 24, 10, 0, Math.PI * 2, 0, cover);
  const pos = g.attributes.position!;
  const col = new Float32Array(pos.count * 3);
  const dark = new THREE.Color('#1c120c');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const theta = Math.acos(THREE.MathUtils.clamp(pos.getY(i) / r, -1, 1));
    c.copy(skin).lerp(dark, smooth(cover * (1 - lash), cover, theta) * 0.8);
    c.toArray(col, i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

function glasses(l: Look, g: THREE.Group, eyeY: number, eyeX: number): void {
  if (!l.glasses) return;
  const hip = l.glasses === 'hipster';
  const c = toon({
    color: hip ? '#1a1a1a' : '#8a6a2a',
    roughness: hip ? 0.45 : 0.3,
    metalness: hip ? 0 : 0.85,
    rim: 0.3,
  });
  const lens = new THREE.MeshStandardMaterial({
    color: '#dfe9ff',
    transparent: true,
    opacity: 0.14,
    roughness: 0.05,
    depthWrite: false,
  });
  const z = 0.118;
  for (const s of [-1, 1]) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(hip ? 0.022 : 0.019, hip ? 0.0035 : 0.0015, 8, hip ? 4 : 32),
      c,
    );
    if (hip) ring.rotation.z = Math.PI / 4;
    if (hip) ring.scale.set(1.2, 0.85, 1);
    ring.position.set(s * eyeX * 1.08, eyeY, z);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(hip ? 0.023 : 0.019, hip ? 4 : 24), lens);
    glass.rotation.z = ring.rotation.z;
    glass.scale.copy(ring.scale);
    glass.position.copy(ring.position);
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.0025, 0.1), c);
    temple.position.set(s * (hip ? 0.088 : 0.084), eyeY + 0.004, z - 0.055);
    temple.rotation.y = s * -0.1;
    g.add(ring, glass, temple);
  }
  const bridge = new THREE.Mesh(new THREE.CylinderGeometry(0.0015, 0.0015, 0.024, 6), c);
  bridge.rotation.z = Math.PI / 2;
  bridge.position.set(0, eyeY + 0.006, z + 0.003);
  g.add(bridge);
}

/** The Gamsbart: a brush of chamois hair in a little brass holder at the back of the Tirolerhut. */
function* gamsbart(g: THREE.Group): Generator<void, void> {
  const s = new Sculpt(paint('#cbb48a'));
  s.cone([0, -0.012, 0], [0, 0.012, 0], 0.006, 0.007, { k: 0.002, paint: paint(PAL.brass) });
  for (let i = 0; i < 9; i++) {
    const a = (i - 4) * 0.11;
    const tip = 0.09 + (i % 3) * 0.012;
    s.cone([0, 0.01, 0], [Math.sin(a) * tip, 0.01 + Math.cos(a) * tip, (i % 2) * 0.006], 0.006, 0.0015, {
      k: 0.006,
      paint: i % 2 ? paint('#d9c49a') : paint('#7a6447'),
      disp: (x, y) => 0.0006 * Math.sin(x * 900 + y * 50),
      amp: 0.0006,
    });
  }
  const brush = new THREE.Mesh(
    toGeometry(yield* s.steps(0.0016, { ao: 0.01 })),
    toon({ vertexColors: true, roughness: 0.8, rim: 0.7 }),
  );
  brush.position.set(-0.09, HC + 0.105, -0.07);
  brush.rotation.set(-0.35, 0, 0.4);
  g.add(brush);
}

export const buildFace = (l: Look, q: FaceQuality): Face => drive(faceSteps(l, q));

/** Builds the face in steps (meshing yields between them). */
export function* faceSteps(l: Look, q: FaceQuality): Generator<void, Face> {
  const p = planHead(l);
  const head = new THREE.Group();
  const cell = q.cell;

  const skinMat = toon({ vertexColors: true, roughness: 0.58, rim: 0.45 });
  (skinMat.userData as { surf?: boolean }).surf = true;
  const skin = skinMesh(p, yield* p.skin.steps(cell, { ao: 0.022, aoStrength: 1.1 }), skinMat);
  skin.castShadow = true;
  head.add(skin);

  if (p.hair) {
    const hairMat = toon({ vertexColors: true, roughness: 0.5, rim: 0.8 });
    const hair = new THREE.Mesh(toGeometry(yield* p.hair.steps(cell * 1.1, { ao: 0.016, aoStrength: 1.3 })), hairMat);
    hair.castShadow = true;
    head.add(hair);
  }
  if (p.hat) {
    const hatMat = toon({ vertexColors: true, roughness: 0.85, rim: 0.5 });
    (hatMat.userData as { surf?: boolean }).surf = true;
    const hat = new THREE.Mesh(toGeometry(yield* p.hat.steps(cell * 0.65, { ao: 0.02 })), hatMat);
    hat.castShadow = true;
    head.add(hat);
  }

  // Eyes.
  const eyes: THREE.Object3D[] = [];
  const lids: THREE.Object3D[] = [];
  const lowers: THREE.Object3D[] = [];
  // Upper lids rest well open (older faces a little heavier); the animator adds mood and blinks.
  const lidRest = p.old ? -0.14 : -0.24;
  const lidClosed = 1.3 - 0.16 - lidRest;
  const eyeTex = eyeTexture(irisColour(l));
  const eyeMat = toon({ map: eyeTex, roughness: 0.12, rim: 0 });
  const eyeGeo = new THREE.SphereGeometry(p.eyeRadius, 32, 20).rotateX(Math.PI / 2);
  const shine = new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, opacity: 0.9 });
  const lidSkin = new THREE.Color(l.skin).lerp(new THREE.Color(l.cheeks), 0.12);
  const lidMat = toon({ vertexColors: true, roughness: 0.6, rim: 0.35 });
  const upper = lidGeometry(p.eyeRadius * 1.08, Math.PI * 0.42, lidSkin, p.woman ? 0.16 : 0.1);
  const lower = lidGeometry(p.eyeRadius * 1.05, Math.PI * 0.22, lidSkin, 0.06);
  for (const e of [p.eyeR, p.eyeL]) {
    const socket = new THREE.Group();
    socket.position.set(...e);
    head.add(socket);
    const look = new THREE.Group();
    look.add(new THREE.Mesh(eyeGeo, eyeMat));
    socket.add(look);
    eyes.push(look);
    // The catchlight sits on the cornea, up and to the side of the light, and never moves with the gaze.
    const glint = new THREE.Mesh(new THREE.CircleGeometry(p.eyeRadius * 0.16, 12), shine);
    glint.position.set(p.eyeRadius * 0.3, p.eyeRadius * 0.34, p.eyeRadius * 0.98);
    glint.lookAt(glint.position.clone().multiplyScalar(2).add(socket.position));
    glint.renderOrder = 2;
    socket.add(glint);
    // Upper lid: at rest at 0, shut at `lidClosed` (rotation about x, set by the animator).
    const pivot = new THREE.Group();
    const lid = new THREE.Mesh(upper, lidMat);
    lid.rotation.x = lidRest;
    pivot.add(lid);
    socket.add(pivot);
    lids.push(pivot);
    const under = new THREE.Group();
    const bottom = new THREE.Mesh(lower, lidMat);
    bottom.rotation.x = Math.PI - 0.25;
    under.add(bottom);
    socket.add(under);
    lowers.push(under);
  }

  // Brows: [right (-x), left (+x)], each pivoting at its middle.
  const brows: THREE.Object3D[] = [];
  const browMat = toon({ vertexColors: true, roughness: 0.9, rim: 0.3 });
  const browY = p.browL[1];
  for (const [i, b] of p.brows.entries()) {
    const s = i === 0 ? -1 : 1;
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(toGeometry(yield* b.steps(0.0012, { ao: 0 })), browMat);
    // The sculpt's inner end is at its origin; centre it on the pivot.
    mesh.position.x = -s * 0.017;
    g.add(mesh);
    g.position.set(s * 0.033, browY, 0.093);
    g.rotation.y = s * 0.28;
    head.add(g);
    brows.push(g);
  }

  // Teeth behind the upper lip, seen when the mouth opens.
  const teeth = new THREE.Mesh(
    new THREE.TorusGeometry(0.034, 0.0045, 6, 20, Math.PI * 0.55),
    toon({ color: '#efe6d2', roughness: 0.35, rim: 0 }),
  );
  teeth.rotation.set(Math.PI / 2, 0, -Math.PI / 2 - Math.PI * 0.275);
  teeth.scale.set(1, 1, 1.2);
  teeth.position.set(0, p.mouth.y + 0.002, p.mouth.z - 0.04);
  head.add(teeth);

  if (l.earrings) {
    const gold = toon({ color: PAL.brass, metalness: 1, roughness: 0.25 });
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.006, 0.0012, 6, 16), gold);
      ring.position.set(s * 0.1, HC - 0.04, -0.002);
      ring.rotation.y = Math.PI / 2;
      head.add(ring);
    }
  }
  if (l.hat === 'tirolerhut') yield* gamsbart(head);
  glasses(l, head, p.eyeL[1], p.eyeL[0]);

  return { head, mouth: skin, lids, lidClosed, lower: lowers, brows, eyes, browY };
}
