import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { canvasTexture } from '../gen/canvas';
import { PAL } from '../gen/palette';
import { extrude, lathe, shadows, tube, v3 } from '../gen/shapes';
import { toon } from '../gen/stylize';
import type { Mats } from './materials';

/**
 * What hangs on the walls and stands around: the antlers, the Herrgottswinkel, the grandfather clock and
 * the wrought-iron Stammtisch sign. All face +z with their origin at the wall (or the floor / table top).
 */

const bone = () => toon({ color: '#eadfc6', roughness: 0.7, rim: 0.4 });

/** A shield-shaped plaque, the outline of a carved board. */
function shield(w: number, h: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(0, -h / 2);
  s.bezierCurveTo(w * 0.35, -h * 0.4, w / 2, -h * 0.1, w / 2, h * 0.3);
  s.quadraticCurveTo(w * 0.25, h * 0.35, 0, h / 2);
  s.quadraticCurveTo(-w * 0.25, h * 0.35, -w / 2, h * 0.3);
  s.bezierCurveTo(-w / 2, -h * 0.1, -w * 0.35, -h * 0.4, 0, -h / 2);
  return s;
}

/** A pair of red-deer antlers on a carved plaque. */
export function geweih(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const plaque = new THREE.Mesh(extrude(shield(0.3, 0.4), 0.035, 0.008), m.furniture);
  plaque.position.z = 0.015;
  g.add(plaque);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), bone());
  skull.scale.set(1, 0.8, 0.9);
  skull.position.set(0, 0.04, 0.06);
  g.add(skull);
  const mat = bone();
  const tip = toon({ color: '#5a3e28', roughness: 0.7, rim: 0.3 });
  for (const s of [-1, 1]) {
    // The beam sweeps up and out, then curls in; tines grow forwards from it.
    const beam = new THREE.CatmullRomCurve3([
      v3(s * 0.03, 0.06, 0.07),
      v3(s * 0.16, 0.1, 0.1),
      v3(s * 0.3, 0.24, 0.13),
      v3(s * 0.36, 0.42, 0.12),
      v3(s * 0.3, 0.58, 0.09),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(beam, 24, 0.018, 8), mat));
    for (const [t, len, up] of [
      [0.12, 0.13, 0.2],
      [0.4, 0.12, 0.5],
      [0.68, 0.1, 0.7],
      [0.92, 0.09, 1.0],
    ] as const) {
      const p = beam.getPoint(t);
      const end = p.clone().add(v3(-s * 0.02, len * up, len));
      const tine = new THREE.Mesh(
        tube(
          [
            p,
            p
              .clone()
              .lerp(end, 0.5)
              .add(v3(0, 0.01, 0)),
            end,
          ],
          0.009,
          8,
          6,
        ),
        mat,
      );
      g.add(tine);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.009, 0.025, 6), tip);
      cap.position.copy(end);
      cap.lookAt(end.clone().add(end.clone().sub(p)));
      cap.rotateX(Math.PI / 2);
      g.add(cap);
    }
  }
  return shadows(g);
}

/** The Herrgottswinkel: a corner shelf with the crucifix and a sprig of palm. Origin in the corner. */
export function herrgottswinkel(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const tri = new THREE.Shape();
  tri.moveTo(0, 0);
  tri.lineTo(0.34, 0);
  tri.quadraticCurveTo(0.22, 0.22, 0, 0.34);
  tri.lineTo(0, 0);
  const shelf = new THREE.Mesh(extrude(tri, 0.035, 0.006), m.furniture);
  shelf.rotation.x = Math.PI / 2;
  g.add(shelf);
  // The cross, turned to face out of the corner.
  const cross = new THREE.Group();
  const wood = toon({ color: PAL.woodDark, roughness: 0.6, rim: 0.3 });
  const post = new THREE.Mesh(new RoundedBoxGeometry(0.03, 0.42, 0.02, 2, 0.006), wood);
  post.position.y = 0.21;
  const arm = new THREE.Mesh(new RoundedBoxGeometry(0.22, 0.03, 0.02, 2, 0.006), wood);
  arm.position.y = 0.3;
  const corpus = new THREE.Mesh(
    new THREE.CapsuleGeometry(0.012, 0.09, 4, 8),
    toon({ color: PAL.brass, metalness: 1, roughness: 0.35 }),
  );
  corpus.position.set(0, 0.24, 0.015);
  const arms = new THREE.Mesh(new THREE.CapsuleGeometry(0.006, 0.14, 4, 6), corpus.material);
  arms.rotation.z = Math.PI / 2;
  arms.position.set(0, 0.29, 0.015);
  cross.add(post, arm, corpus, arms);
  cross.position.set(0.1, 0.02, 0.1);
  cross.rotation.y = Math.PI / 4;
  g.add(cross);
  const palm = toon({ color: '#5d7a3a', roughness: 0.8 });
  for (let i = 0; i < 5; i++) {
    const leaf = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.16, 5), palm);
    leaf.position.set(0.17 + i * 0.01, 0.07, 0.04);
    leaf.rotation.set(0.3, 0, 0.6 - i * 0.25);
    g.add(leaf);
  }
  return shadows(g);
}

/** A grandfather clock with a brass face and a swinging pendulum. Origin on the floor at the wall. */
export function standuhr(m: Mats): { root: THREE.Group; moving: THREE.Group; update(t: number): void } {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.set(x, y, z);
    g.add(o);
    return o;
  };
  add(new RoundedBoxGeometry(0.5, 0.3, 0.32, 2, 0.02), m.furniture, 0, 0.15, 0.16);
  add(new RoundedBoxGeometry(0.4, 1.1, 0.26, 2, 0.015), m.furniture, 0, 0.85, 0.15);
  add(new RoundedBoxGeometry(0.5, 0.48, 0.3, 2, 0.02), m.furniture, 0, 1.64, 0.16);
  const crown = new THREE.Shape();
  crown.moveTo(-0.26, 0);
  crown.lineTo(0.26, 0);
  crown.quadraticCurveTo(0.2, 0.2, 0, 0.18);
  crown.quadraticCurveTo(-0.2, 0.2, -0.26, 0);
  add(extrude(crown, 0.3, 0.008), m.furniture, 0, 1.88, 0.16);
  // The face: brass ring, painted dial, two hands.
  const dial = canvasTexture(256, 256, c => {
    c.fillStyle = '#f2e6c8';
    c.beginPath();
    c.arc(128, 128, 124, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#2a1a10';
    c.font = 'bold 30px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const roman = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    roman.forEach((r, i) => {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      c.fillText(r, 128 + Math.cos(a) * 94, 128 + Math.sin(a) * 94);
    });
  });
  const face = add(
    new THREE.CircleGeometry(0.15, 40),
    new THREE.MeshStandardMaterial({ map: dial, roughness: 0.6 }),
    0,
    1.64,
    0.312,
  );
  face.receiveShadow = true;
  add(new THREE.TorusGeometry(0.155, 0.012, 8, 40), m.brass, 0, 1.64, 0.312);
  const handMat = toon({ color: '#1a1410', roughness: 0.5 });
  const hour = add(new THREE.BoxGeometry(0.012, 0.08, 0.004), handMat, 0, 1.64, 0.318);
  const minute = add(new THREE.BoxGeometry(0.008, 0.12, 0.004), handMat, 0, 1.64, 0.32);
  hour.geometry.translate(0, 0.035, 0);
  minute.geometry.translate(0, 0.055, 0);
  // A window in the trunk shows the pendulum.
  const glass = add(
    new THREE.PlaneGeometry(0.22, 0.7),
    new THREE.MeshStandardMaterial({ color: '#1a1008', roughness: 0.15, transparent: true, opacity: 0.6 }),
    0,
    0.9,
    0.282,
  );
  glass.renderOrder = 1;
  const pend = new THREE.Group();
  pend.position.set(0, 1.4, 0.25);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.62, 6), m.brass);
  rod.position.y = -0.31;
  const bob = new THREE.Mesh(
    lathe(
      [
        [0, -0.012],
        [0.06, -0.004],
        [0.06, 0.004],
        [0, 0.012],
      ],
      24,
    ),
    m.brass,
  );
  bob.rotation.x = Math.PI / 2;
  bob.position.y = -0.62;
  pend.add(rod, bob);
  // Hands and pendulum: the only parts of the room that move on their own.
  const moving = new THREE.Group();
  moving.add(pend, hour, minute);
  g.add(moving);
  shadows(g);
  const now = new Date();
  const base = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  return {
    root: g,
    moving,
    update(t) {
      pend.rotation.z = Math.sin(t * Math.PI) * 0.12;
      const sec = base + t;
      minute.rotation.z = -((sec / 3600) % 1) * Math.PI * 2;
      hour.rotation.z = -((sec / 43200) % 1) * Math.PI * 2;
    },
  };
}

/** A ring of neon on little brass clips, for behind the antlers. Faces +z, origin at its centre on the wall. */
export function neonring(m: Mats, r = 0.44): THREE.Group {
  const g = new THREE.Group();
  const tubeMat = toon({ color: '#401020', emissive: PAL.neon, emissiveIntensity: 3.2, roughness: 0.4, rim: 0 });
  // The tube is open at the bottom, where the plaque hangs.
  const gap = 0.5;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0085, 10, 96, Math.PI * 2 - gap), tubeMat);
  ring.rotation.z = -Math.PI / 2 + gap / 2;
  ring.position.z = 0.045;
  g.add(ring);
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + gap / 2 + ((Math.PI * 2 - gap) * (i + 0.5)) / 5;
    const clip = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.01, 0.045, 10), m.brass);
    clip.rotation.x = Math.PI / 2;
    clip.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.022);
    g.add(clip);
  }
  return g;
}

/** A wall lamp: a brass arm with a frosted tulip shade, lit. Origin at the wall. */
export function wandlampe(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.02, 24), m.brass);
  plate.rotation.x = Math.PI / 2;
  plate.position.z = 0.01;
  const arm = new THREE.Mesh(
    tube([v3(0, 0, 0.02), v3(0, -0.05, 0.08), v3(0, -0.03, 0.15), v3(0, 0.03, 0.16)], 0.008, 20),
    m.brass,
  );
  const cup = new THREE.Mesh(
    lathe([
      [0, 0],
      [0.02, 0.002],
      [0.032, 0.02],
      [0.03, 0.028],
    ]),
    m.brass,
  );
  cup.position.set(0, 0.03, 0.16);
  // Bright enough for a glow, not so bright that the shade loses its colour.
  const shade = new THREE.Mesh(
    lathe(
      [
        [0.026, 0],
        [0.055, 0.03],
        [0.062, 0.07],
        [0.05, 0.11],
        [0.058, 0.135],
      ],
      28,
      16,
    ),
    toon({
      color: '#4a2c14',
      emissive: '#ffb45c',
      emissiveIntensity: 1.35,
      roughness: 0.6,
      rim: 0,
      side: THREE.DoubleSide,
    }),
  );
  shade.position.set(0, 0.05, 0.16);
  g.add(plate, arm, cup, shade);
  return shadows(g, false);
}

/** The wrought-iron Stammtisch sign that stands on the table: scrolls, a post and a painted plate. */
export function stammtischSchild(m: Mats): THREE.Group {
  const g = new THREE.Group();
  const iron = m.iron;
  const foot = new THREE.Mesh(
    lathe(
      [
        [0, 0],
        [0.06, 0],
        [0.055, 0.012],
        [0.02, 0.02],
        [0.012, 0.03],
      ],
      24,
    ),
    iron,
  );
  g.add(foot);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.009, 0.34, 8), iron);
  post.position.y = 0.17;
  g.add(post);
  // Scrolls: spirals on either side of the post, and a curl on top.
  const spiral = (s: number, y: number, r: number, turns: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 30; i++) {
      const k = i / 30;
      const a = k * turns * Math.PI * 2;
      const rr = r * (1 - k * 0.8);
      pts.push(v3(s * (r + Math.cos(a) * rr), y + Math.sin(a) * rr, 0));
    }
    pts.unshift(v3(0, y - r * 0.2, 0));
    return new THREE.Mesh(tube(pts, 0.004, 60, 6), iron);
  };
  for (const s of [-1, 1]) g.add(spiral(s, 0.06, 0.035, 1.3), spiral(s, 0.36, 0.03, 1.2));
  // The plate.
  const plate = canvasTexture(512, 192, c => {
    c.fillStyle = '#efe2bf';
    c.fillRect(0, 0, 512, 192);
    c.strokeStyle = PAL.red;
    c.lineWidth = 10;
    c.strokeRect(10, 10, 492, 172);
    c.fillStyle = '#2a1a10';
    c.font = 'bold italic 78px Georgia, serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('Stammtisch', 256, 100, 440);
  });
  const board = new THREE.Mesh(new RoundedBoxGeometry(0.26, 0.1, 0.008, 2, 0.003), [
    iron,
    iron,
    iron,
    iron,
    toon({ map: plate, roughness: 0.7, rim: 0.2 }),
    toon({ map: plate, roughness: 0.7, rim: 0.2 }),
  ]);
  board.position.y = 0.24;
  g.add(board);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.04, 0.004, 6, 24, Math.PI), iron);
  frame.position.y = 0.3;
  g.add(frame);
  return shadows(g);
}
