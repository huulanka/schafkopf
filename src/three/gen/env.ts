import * as THREE from 'three';
import { PAL } from './palette';

/**
 * Environment light without an HDRI: a tiny stand-in of the tavern (dark wood below, warm walls, a bright
 * lamp above the middle, the blue window on one side, the glowing stove on another) rendered into a PMREM.
 * It gives brass, glass and the rim of every object something believable to reflect.
 */
export function roomEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const box = new THREE.BoxGeometry(1, 1, 1);
  const glow = (c: string, k: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) });
  const room = new THREE.Mesh(
    box,
    // +x, -x, +y, -y, +z, -z
    [
      glow(PAL.woodMid, 0.35),
      glow(PAL.woodMid, 0.3),
      glow(PAL.plaster, 0.22),
      glow(PAL.woodDark, 0.18),
      glow(PAL.woodLight, 0.3),
      glow(PAL.woodMid, 0.3),
    ],
  );
  room.material.forEach(m => (m.side = THREE.BackSide));
  room.scale.set(7, 3, 7);
  room.position.y = 1.5;
  scene.add(room);
  const panel = (
    c: string,
    k: number,
    w: number,
    h: number,
    pos: [number, number, number],
    rot: [number, number, number],
  ) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glow(c, k));
    m.position.set(...pos);
    m.rotation.set(...rot);
    scene.add(m);
  };
  // The lamp over the table, the window at the back left, the stove's glow on the right.
  panel(PAL.lamp, 14, 0.6, 0.6, [0, 2.6, 0], [Math.PI / 2, 0, 0]);
  panel(PAL.skyMid, 5, 1.2, 0.7, [-1.3, 2.0, -3.4], [0, 0, 0]);
  panel(PAL.skyLow, 9, 1.2, 0.5, [-1.3, 1.4, -3.4], [0, 0, 0]);
  panel(PAL.neon, 7, 0.8, 0.2, [0, 2.3, -3.4], [0, 0, 0]);
  panel(PAL.ember, 3, 0.8, 0.5, [3.4, 0.6, 1], [0, -Math.PI / 2, 0]);
  // The lit table top below the lamp bounces warm light up.
  panel(PAL.woodLight, 1.6, 1.5, 1.5, [0, 0.78, 0], [-Math.PI / 2, 0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.04, 0.1, 20, { position: new THREE.Vector3(0, 1.2, 0) }).texture;
  pmrem.dispose();
  scene.traverse(o => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      for (const x of Array.isArray(m.material) ? m.material : [m.material]) x.dispose();
    }
  });
  return env;
}
