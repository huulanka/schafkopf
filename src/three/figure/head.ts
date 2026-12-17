import * as THREE from 'three';
import type { Look } from '../../characters/types';
import { PAL } from '../gen/palette';
import { lathe, tube, v3 } from '../gen/shapes';
import { toon } from '../gen/stylize';

/**
 * The head of an Original: a big, friendly egg with a nose, ears, glossy eyes with lids, brows, a mouth with
 * morph targets for the moods, and hair, beard, hats and glasses from the character's `Look`. Built around
 * the head bone: origin at the base of the skull, +z is the face.
 */

export const HEAD_R = 0.13;
/** Centre of the skull above the head bone. */
export const HEAD_C = 0.12;

/** Morph targets of the mouth, in this order. */
export const MOUTH = ['smile', 'frown', 'open', 'smirk', 'wide'] as const;
export type MouthShape = (typeof MOUTH)[number];

export interface Face {
  head: THREE.Group;
  mouth: THREE.Mesh;
  /** Upper lids, rotated about x: 0 open, 1 closed. */
  lids: THREE.Object3D[];
  /** Brows: rotated (z) and lifted (y) by mood. */
  brows: THREE.Object3D[];
  /** Pupils with their highlight, moved for glances. */
  eyes: THREE.Object3D[];
  /** Resting y of the brows. */
  browY: number;
}

const mat = (color: string, rough = 0.7, rim = 0.35) => toon({ color, roughness: rough, rim });

/** Mixes two hex colours. */
function blend(a: string, b: string, t: number): THREE.Color {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

/** The skull: a sphere pulled into an egg with a softer jaw, cheeks painted in as vertex colours. */
function skull(l: Look): THREE.Mesh {
  const g = new THREE.SphereGeometry(HEAD_R, 40, 28);
  const pos = g.attributes.position!;
  const col = new Float32Array(pos.count * 3);
  const skin = new THREE.Color(l.skin);
  const cheek = new THREE.Color(l.cheeks);
  const stubble = l.beard === 'stubble' ? new THREE.Color(l.beardColor ?? l.hair) : null;
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const y = v.y / HEAD_R;
    // Narrower jaw and chin, a fuller back of the head, a slightly flatter face.
    const jaw = y < 0 ? 1 - 0.2 * Math.pow(-y, 1.4) : 1;
    v.x *= jaw;
    v.z *= y < 0 ? 1 - 0.08 * -y : 1;
    if (v.z < 0) v.z *= 1.06;
    v.y *= 1.08;
    pos.setXYZ(i, v.x, v.y, v.z);
    // Rosy cheeks below the eyes, a little warmer on the nose line.
    const n = v.clone().normalize();
    const ck = Math.max(
      THREE.MathUtils.smoothstep(n.dot(v3(0.55, -0.22, 0.8).normalize()), 0.9, 0.99),
      THREE.MathUtils.smoothstep(n.dot(v3(-0.55, -0.22, 0.8).normalize()), 0.9, 0.99),
    );
    c.copy(skin).lerp(cheek, ck * 0.55);
    if (stubble && y < -0.15 && n.z > -0.3) c.lerp(stubble, 0.28 * THREE.MathUtils.smoothstep(-y, 0.15, 0.4));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, toon({ vertexColors: true, roughness: 0.62, rim: 0.3 }));
  m.position.y = HEAD_C;
  return m;
}

/**
 * The mouth: a flat fan whose rim is moved by morph targets. Closed it is a dark line; `open` and `wide`
 * part the lips, `smile`, `frown` and the one-sided `smirk` bend the corners.
 */
function mouthMesh(): THREE.Mesh {
  const N = 24;
  const W = 0.04;
  const shape = (f: (t: number, top: boolean) => [number, number]) => {
    const p: number[] = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      // Around the rim: upper lip from left to right, lower lip back.
      const a = (i / N) * Math.PI * 2;
      const t = Math.cos(a);
      const top = Math.sin(a) >= 0;
      const [x, y] = f(t, top);
      p.push(x, y, 0);
    }
    return p;
  };
  const base = shape((t, top) => [t * W, (top ? 0.003 : -0.004) * Math.sqrt(1 - t * t)]);
  const targets: Record<MouthShape, number[]> = {
    smile: shape((t, top) => [t * W * 1.1, 0.012 * t * t + (top ? 0.002 : -0.004) * Math.sqrt(1 - t * t)]),
    frown: shape((t, top) => [t * W * 0.95, -0.01 * t * t + (top ? 0.002 : -0.002) * Math.sqrt(1 - t * t)]),
    open: shape((t, top) => [t * W * 0.9, (top ? 0.004 : -0.022) * Math.sqrt(1 - t * t)]),
    smirk: shape((t, top) => [t * W, 0.012 * Math.max(0, t) ** 2 + (top ? 0.002 : -0.003) * Math.sqrt(1 - t * t)]),
    wide: shape((t, top) => [t * W * 0.55, (top ? 0.016 : -0.02) * Math.sqrt(1 - t * t)]),
  };
  const idx: number[] = [];
  for (let i = 0; i < N; i++) idx.push(0, 1 + i, 1 + ((i + 1) % N));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(base, 3));
  g.setIndex(idx);
  g.morphAttributes.position = MOUTH.map(k => {
    // Morph targets are stored relative to the base shape.
    const t = targets[k];
    return new THREE.Float32BufferAttribute(
      t.map((x, i) => x - base[i]!),
      3,
    );
  });
  g.morphTargetsRelative = true;
  g.computeVertexNormals();
  const m = new THREE.Mesh(
    g,
    new THREE.MeshStandardMaterial({ color: '#4a1414', roughness: 0.6, side: THREE.DoubleSide }),
  );
  m.morphTargetInfluences = MOUTH.map(() => 0);
  return m;
}

function hairCap(r: number, theta: number, tilt: number, c: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 16, 0, Math.PI * 2, 0, theta), c);
  m.rotation.x = -tilt;
  m.scale.set(0.97, 1.1, 1.08);
  return m;
}

function hair(l: Look, g: THREE.Group, hatted: boolean): void {
  const c = mat(l.hair, 0.85, 0.45);
  const y = HEAD_C + 0.01;
  const add = (m: THREE.Object3D, x = 0, yy = y, z = 0) => {
    m.position.set(x, yy, z);
    g.add(m);
    return m;
  };
  // The fringe at the back and sides stays under any hat; bald heads keep only that.
  if (l.hairStyle !== 'undercut') {
    const fringe = new THREE.Mesh(new THREE.TorusGeometry(HEAD_R * 0.92, 0.028, 8, 24, Math.PI * 1.25), c);
    // Lay the arc flat and centre it on the back of the head (Rz acts first).
    fringe.rotation.set(Math.PI / 2 - 0.2, 0, Math.PI * 0.875);
    fringe.scale.set(1, 1.1, 0.8);
    add(fringe, 0, HEAD_C - 0.005, -0.012);
  }
  if (hatted || l.hairStyle === 'bald') return;
  switch (l.hairStyle) {
    case 'short':
      add(hairCap(HEAD_R + 0.008, Math.PI * 0.46, 0.6, c), 0, y, -0.008);
      break;
    case 'parted': {
      add(hairCap(HEAD_R + 0.01, Math.PI * 0.47, 0.55, c), 0, y, -0.006);
      const swoop = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 10), c);
      swoop.scale.set(1.5, 0.55, 1);
      swoop.rotation.z = 0.25;
      add(swoop, 0.035, y + 0.105, 0.06);
      break;
    }
    case 'bun': {
      add(hairCap(HEAD_R + 0.008, Math.PI * 0.48, 0.55, c), 0, y, -0.008);
      add(new THREE.Mesh(new THREE.SphereGeometry(0.058, 20, 14), c), 0, y + 0.1, -0.1);
      break;
    }
    case 'curly': {
      add(hairCap(HEAD_R + 0.006, Math.PI * 0.46, 0.6, c), 0, y, -0.008);
      const ball = new THREE.SphereGeometry(0.034, 10, 8);
      for (let i = 0; i < 34; i++) {
        // Spread over the upper back of the head.
        const a = i * 2.39996;
        const h = 0.15 + (i / 34) * 0.85;
        const r = Math.sqrt(1 - h * h);
        const d = v3(Math.cos(a) * r, h, Math.sin(a) * r);
        if (d.z > 0.55 && d.y < 0.75) continue;
        add(new THREE.Mesh(ball, c), d.x * (HEAD_R + 0.01), y + d.y * (HEAD_R + 0.025), d.z * (HEAD_R + 0.012) - 0.01);
      }
      break;
    }
    case 'undercut': {
      const top = new THREE.Mesh(new THREE.SphereGeometry(HEAD_R * 0.9, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.32), c);
      top.scale.set(1, 1.6, 1.15);
      top.rotation.x = -0.15;
      add(top, 0, y + 0.045, 0.004);
      break;
    }
  }
}

function hat(l: Look, g: THREE.Group): void {
  if (!l.hat) return;
  const c = mat(l.hatColor ?? PAL.loden, 0.85, 0.4);
  const top = HEAD_C + HEAD_R * 0.78;
  const add = <T extends THREE.Object3D>(m: T, x: number, y: number, z: number): T => {
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  switch (l.hat) {
    case 'tirolerhut': {
      // Brim curled up at the sides, a pinched crown, a cord band and the Gamsbart.
      const brim = add(
        new THREE.Mesh(
          lathe(
            [
              [0.09, 0.0],
              [0.17, -0.004],
              [0.2, 0.012],
              [0.205, 0.022],
            ],
            40,
          ),
          c,
        ),
        0,
        top - 0.02,
        0,
      );
      brim.material = c.clone();
      (brim.material as THREE.Material).side = THREE.DoubleSide;
      brim.scale.set(0.92, 1, 1.05);
      brim.rotation.x = -0.12;
      const crown = add(
        new THREE.Mesh(
          lathe(
            [
              [0.112, 0],
              [0.11, 0.06],
              [0.09, 0.11],
              [0.05, 0.125],
              [0, 0.12],
            ],
            32,
            12,
          ),
          c,
        ),
        0,
        top - 0.02,
        0,
      );
      crown.rotation.x = -0.12;
      crown.scale.set(1, 1, 1.12);
      const band = add(new THREE.Mesh(new THREE.TorusGeometry(0.111, 0.008, 6, 32), mat('#2a1a10')), 0, top - 0.005, 0);
      band.rotation.x = Math.PI / 2 - 0.12;
      band.scale.set(1, 1.12, 1);
      const brush = add(new THREE.Group(), -0.1, top + 0.02, -0.03);
      brush.rotation.z = 0.35;
      const hairMat = mat('#c8b28a', 0.95, 0.5);
      for (let i = 0; i < 7; i++) {
        const s = new THREE.Mesh(new THREE.ConeGeometry(0.008, 0.1, 5), hairMat);
        s.position.set((i - 3) * 0.004, 0.05, (i % 2) * 0.004);
        s.rotation.z = (i - 3) * 0.08;
        brush.add(s);
      }
      break;
    }
    case 'pileolus': {
      const cap = add(
        new THREE.Mesh(new THREE.SphereGeometry(0.075, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2), c),
        0,
        top - 0.035,
        -0.04,
      );
      cap.scale.y = 0.35;
      cap.rotation.x = -0.4;
      break;
    }
    case 'kappe':
    case 'beanie': {
      const beanie = l.hat === 'beanie';
      const cap = add(hairCap(HEAD_R + 0.014, Math.PI * (beanie ? 0.5 : 0.46), 0.5, c), 0, HEAD_C + 0.015, -0.004);
      if (beanie) {
        cap.scale.set(1, 1.15, 1.1);
        const cuff = add(
          new THREE.Mesh(new THREE.TorusGeometry(HEAD_R + 0.008, 0.016, 8, 32), c),
          0,
          HEAD_C + 0.04,
          -0.02,
        );
        cuff.rotation.x = Math.PI / 2 + 0.5;
        cuff.scale.set(1, 1.08, 1);
      } else {
        const peak = add(
          new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.01, 24, 1, false, -Math.PI / 2, Math.PI), c),
          0,
          HEAD_C + 0.065,
          0.07,
        );
        peak.rotation.x = 0.15;
        peak.scale.z = 0.9;
      }
      break;
    }
    case 'kopftuch': {
      const cloth = add(hairCap(HEAD_R + 0.014, Math.PI * 0.6, 0.15, c), 0, HEAD_C + 0.008, -0.01);
      cloth.scale.set(1.02, 1.12, 1.12);
      const knot = add(new THREE.Mesh(new THREE.SphereGeometry(0.025, 12, 8), c), 0, HEAD_C - 0.08, -0.12);
      knot.scale.set(1.4, 1, 1);
      for (const s of [-1, 1]) {
        const tail = add(new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.07, 8), c), s * 0.015, HEAD_C - 0.12, -0.125);
        tail.rotation.z = s * 0.3;
      }
      break;
    }
  }
}

function beard(l: Look, g: THREE.Group): void {
  const c = mat(l.beardColor ?? l.hair, 0.9, 0.45);
  if (l.beard === 'full') {
    const b = new THREE.Mesh(
      new THREE.SphereGeometry(HEAD_R + 0.012, 32, 16, -Math.PI * 0.05, Math.PI * 1.1, Math.PI * 0.55, Math.PI * 0.45),
      c,
    );
    b.rotation.y = 0;
    b.scale.set(1.0, 1.15, 1.05);
    b.position.set(0, HEAD_C - 0.005, 0.0);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), c);
    chin.scale.set(1.2, 1, 0.8);
    chin.position.set(0, HEAD_C - 0.13, 0.065);
    g.add(b, chin);
  } else if (l.beard === 'goatee') {
    const chin = new THREE.Mesh(new THREE.ConeGeometry(0.022, 0.05, 10), c);
    chin.rotation.x = Math.PI;
    chin.position.set(0, HEAD_C - 0.14, 0.095);
    g.add(chin);
  }
  if (l.mustache) {
    const walrus = l.mustache === 'walrus';
    const r = walrus ? 0.012 : 0.005;
    for (const s of [-1, 1]) {
      const m = new THREE.Mesh(
        tube(
          walrus
            ? [v3(0, 0, 0), v3(s * 0.022, -0.002, -0.002), v3(s * 0.042, -0.018, -0.012), v3(s * 0.05, -0.04, -0.02)]
            : [v3(0, 0, 0), v3(s * 0.02, -0.001, -0.002), v3(s * 0.036, -0.006, -0.008)],
          r,
          12,
          8,
        ),
        c,
      );
      m.position.set(0, HEAD_C - 0.052, HEAD_R + 0.004);
      g.add(m);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 8, 6), c);
      cap.position.copy(m.position);
      g.add(cap);
    }
  }
}

function glasses(l: Look, g: THREE.Group, eyeY: number): void {
  if (!l.glasses) return;
  const hip = l.glasses === 'hipster';
  const c = toon({
    color: hip ? '#1a1a1a' : '#8a6a2a',
    roughness: hip ? 0.5 : 0.35,
    metalness: hip ? 0 : 0.8,
    rim: 0.3,
  });
  const lens = new THREE.MeshStandardMaterial({
    color: '#cfe3ff',
    transparent: true,
    opacity: 0.18,
    roughness: 0.1,
    depthWrite: false,
  });
  const z = HEAD_R + 0.018;
  for (const s of [-1, 1]) {
    // Four radial segments turned 45° make the square hipster frame.
    const ring = new THREE.Mesh(new THREE.TorusGeometry(hip ? 0.03 : 0.026, hip ? 0.006 : 0.0035, 8, hip ? 4 : 28), c);
    if (hip) ring.rotation.z = Math.PI / 4;
    if (hip) ring.scale.set(1.15, 0.85, 1);
    ring.position.set(s * 0.045, eyeY, z);
    const glass = new THREE.Mesh(new THREE.CircleGeometry(hip ? 0.032 : 0.025, hip ? 4 : 24), lens);
    glass.rotation.z = hip ? Math.PI / 4 : 0;
    glass.scale.copy(ring.scale);
    glass.position.copy(ring.position);
    const temple = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.11), c);
    temple.position.set(s * (hip ? 0.082 : 0.072), eyeY + 0.004, z - 0.055);
    temple.rotation.y = s * -0.12;
    g.add(ring, glass, temple);
  }
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.004), c);
  bridge.position.set(0, eyeY + 0.006, z + 0.002);
  g.add(bridge);
}

export function buildHead(l: Look): Face {
  const head = new THREE.Group();
  head.add(skull(l));
  const skin = toon({ color: l.skin, roughness: 0.62, rim: 0.5 });
  const old = l.age === 'old';
  const young = l.age === 'young';

  // Nose: a soft, slightly big potato; redder and bigger with the years.
  const nose = new THREE.Mesh(
    new THREE.SphereGeometry(old ? 0.034 : young ? 0.025 : 0.03, 20, 14),
    toon({ color: blend(l.skin, l.cheeks, old ? 0.35 : 0.15), roughness: 0.55, rim: 0.5 }),
  );
  nose.scale.set(0.9, 1, 1.05);
  nose.position.set(0, HEAD_C - 0.015, HEAD_R + 0.008);
  head.add(nose);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.034, 14, 10), skin);
    ear.scale.set(0.45, 1, 0.75);
    ear.position.set(s * HEAD_R * 0.95, HEAD_C - 0.01, -0.01);
    ear.rotation.y = s * 0.3;
    head.add(ear);
    if (l.earrings) {
      const ring = new THREE.Mesh(
        new THREE.SphereGeometry(0.008, 10, 8),
        toon({ color: PAL.brass, metalness: 1, roughness: 0.3 }),
      );
      ring.position.set(s * HEAD_R * 0.98, HEAD_C - 0.05, 0);
      head.add(ring);
    }
  }

  // Eyes: big and glossy; lids that blink; a white highlight that never goes away.
  const eyeY = HEAD_C + 0.018;
  const eyeR = young ? 0.024 : 0.022;
  const white = toon({ color: '#f6f1e6', roughness: 0.25, rim: 0 });
  const iris = new THREE.MeshStandardMaterial({ color: '#2a1d14', roughness: 0.2 });
  const shine = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  const lidMat = toon({ color: blend(l.skin, '#000000', 0.06), roughness: 0.62, rim: 0.4 });
  const eyes: THREE.Object3D[] = [];
  const lids: THREE.Object3D[] = [];
  const brows: THREE.Object3D[] = [];
  const browMat = mat(l.beardColor ?? l.hair, 0.9, 0.4);
  const browY = eyeY + (old ? 0.045 : 0.042);
  for (const s of [-1, 1]) {
    const socket = new THREE.Group();
    socket.position.set(s * 0.043, eyeY, HEAD_R - 0.024);
    head.add(socket);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(eyeR, 20, 14), white);
    socket.add(ball);
    const look = new THREE.Group();
    socket.add(look);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.55, 16, 10), iris);
    pupil.scale.z = 0.4;
    pupil.position.z = eyeR * 0.82;
    const glint = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 0.14, 8, 6), shine);
    glint.position.set(eyeR * 0.18, eyeR * 0.22, eyeR * 1.02);
    look.add(pupil, glint);
    eyes.push(look);
    // The upper lid: a cap over the top of the eye that rotates down to close.
    const lid = new THREE.Mesh(new THREE.SphereGeometry(eyeR * 1.12, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), lidMat);
    const lidPivot = new THREE.Group();
    lidPivot.add(lid);
    lid.rotation.x = -Math.PI * 0.12;
    socket.add(lidPivot);
    lids.push(lidPivot);
    if (old) {
      // Heavier lids with age.
      lid.rotation.x += 0.25;
    }
    const brow = new THREE.Group();
    const bar = new THREE.Mesh(new THREE.CapsuleGeometry(old ? 0.009 : 0.007, 0.03, 4, 8), browMat);
    bar.rotation.z = Math.PI / 2;
    brow.add(bar);
    brow.position.set(s * 0.045, browY, HEAD_R - 0.004);
    brow.rotation.y = s * 0.25;
    head.add(brow);
    brows.push(brow);
  }

  const mouth = mouthMesh();
  mouth.position.set(0, HEAD_C - 0.07, HEAD_R - 0.016);
  mouth.rotation.x = -0.15;
  head.add(mouth);

  hair(l, head, !!l.hat && l.hat !== 'pileolus');
  hat(l, head);
  beard(l, head);
  glasses(l, head, eyeY);
  head.traverse(o => {
    if ((o as THREE.Mesh).isMesh) o.castShadow = true;
  });
  return { head, mouth, lids, brows, eyes, browY };
}
