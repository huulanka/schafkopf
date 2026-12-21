import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Quality } from './api';
import { TABLE_TOP } from './cards';
import { type Drink, Drinks } from './drinks';
import { canvasTexture, coasterTexture } from './gen/canvas';
import { roomEnvironment } from './gen/env';
import { PAL } from './gen/palette';
import { mergeStatic } from './gen/shapes';
import { reflect, stylizeAll } from './gen/stylize';
import { chair, stammtisch } from './props/furniture';
import { geweih, herrgottswinkel, neonring, standuhr, stammtischSchild, wandlampe } from './props/decor';
import { mats } from './props/materials';
import { kachelofen } from './props/stove';
import { butzenfenster } from './props/window';

/**
 * The tavern room: panelled walls, beams, a dusk window, the Stammtisch under a lamp, chairs,
 * Maßkrüge, smoke and a visible cone of lamp light. Everything is built in code: furniture and decor in
 * props/, materials from the procedural kit, the reflections from a PMREM environment.
 */

export interface Room {
  scene: THREE.Scene;
  /** Each seat's beer, standing on its Bierfilzl (index = seat). */
  mugs: THREE.Group[];
  update(t: number): void;
}

const ROOM = { w: 7, d: 7, h: 3 };
const LAMP = 12;
const WALL = 0.95;
const NEON = 0.5;
const SEAT_DIR = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
] as const;

/** Beer rings, knife scratches, a cigar burn and carved initials, drawn once onto a transparent layer. */
function tableWear(): THREE.CanvasTexture {
  return canvasTexture(1024, 1024, g => {
    const rnd = (a: number, b: number) => a + Math.random() * (b - a);
    // Beer rings, mostly broken.
    for (let i = 0; i < 16; i++) {
      const x = rnd(120, 904);
      const y = rnd(120, 904);
      const r = rnd(38, 46);
      g.strokeStyle = `rgba(40,18,5,${rnd(0.12, 0.3)})`;
      g.lineWidth = rnd(2, 5);
      const a0 = rnd(0, Math.PI * 2);
      g.beginPath();
      g.arc(x, y, r, a0, a0 + rnd(Math.PI * 0.8, Math.PI * 2));
      g.stroke();
    }
    // Scratches: bright where the varnish is gone, dark where dirt sits in them.
    for (let i = 0; i < 140; i++) {
      const x = rnd(0, 1024);
      const y = rnd(0, 1024);
      const a = rnd(0, Math.PI);
      const l = rnd(10, 90);
      g.strokeStyle = Math.random() < 0.6 ? `rgba(255,225,180,${rnd(0.08, 0.2)})` : `rgba(20,8,2,${rnd(0.15, 0.35)})`;
      g.lineWidth = rnd(0.6, 1.8);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    // Worn varnish towards the edges, where elbows rest.
    for (let i = 0; i < 40; i++) {
      const side = i % 4;
      const t = rnd(80, 944);
      const x = side === 0 ? t : side === 1 ? t : side === 2 ? rnd(10, 90) : rnd(934, 1014);
      const y = side === 0 ? rnd(10, 90) : side === 1 ? rnd(934, 1014) : t;
      const grd = g.createRadialGradient(x, y, 0, x, y, 60);
      grd.addColorStop(0, 'rgba(240,200,150,0.09)');
      grd.addColorStop(1, 'rgba(240,200,150,0)');
      g.fillStyle = grd;
      g.fillRect(x - 60, y - 60, 120, 120);
    }
    // A cigar burn.
    const bx = 780;
    const by = 300;
    const burn = g.createRadialGradient(bx, by, 0, bx, by, 26);
    burn.addColorStop(0, 'rgba(10,4,0,0.85)');
    burn.addColorStop(0.5, 'rgba(30,10,0,0.5)');
    burn.addColorStop(1, 'rgba(30,10,0,0)');
    g.fillStyle = burn;
    g.beginPath();
    g.ellipse(bx, by, 26, 12, 0.4, 0, Math.PI * 2);
    g.fill();
    // Carved into the wood, long ago.
    g.save();
    g.translate(230, 820);
    g.rotate(-0.12);
    g.strokeStyle = 'rgba(25,10,2,0.55)';
    g.lineWidth = 3;
    g.font = 'bold 46px Georgia, serif';
    g.strokeText('S + R', 0, 0);
    g.font = 'bold 30px Georgia, serif';
    g.strokeText('1974', 18, 40);
    g.beginPath();
    g.moveTo(170, -10);
    g.bezierCurveTo(150, -40, 120, -10, 170, 20);
    g.bezierCurveTo(220, -10, 190, -40, 170, -10);
    g.stroke();
    g.restore();
    // A crack along the grain.
    g.strokeStyle = 'rgba(15,5,0,0.6)';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(1024, 560);
    let cx = 1024;
    let cy = 560;
    while (cx > 700) {
      cx -= rnd(15, 30);
      cy += rnd(-6, 6);
      g.lineTo(cx, cy);
    }
    g.stroke();
  });
}

export async function buildRoom(
  renderer: THREE.WebGLRenderer,
  quality: Quality,
  progress: (p: number) => void,
): Promise<Room> {
  // Everything is generated here; give the loading bar a chance to show between the steps.
  const step = async (p: number) => {
    progress(p);
    await new Promise(r => setTimeout(r, 0));
  };

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.night);
  scene.fog = new THREE.FogExp2(PAL.fog, 0.045);

  // ---- materials, baked from noise at load (see gen/textures.ts) ----
  await step(0.1);
  const m = mats(quality === 'hoch');
  await step(0.6);
  const floorMat = m.floor;
  const panelMat = m.panel;
  const plasterMat = m.plaster;
  const beamMat = m.beam;

  // ---- room ----
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.w, ROOM.d), plasterMat);
  ceiling.rotation.x = Math.PI / 2;
  ceiling.position.y = ROOM.h;
  scene.add(ceiling);
  for (let i = -3; i <= 3; i++) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, ROOM.d), beamMat);
    beam.position.set(i * 1.05, ROOM.h - 0.13, 0);
    scene.add(beam);
  }
  const walls: [number, number, number, number][] = [
    [0, -ROOM.d / 2, 0, ROOM.w],
    [-ROOM.w / 2, 0, Math.PI / 2, ROOM.d],
    [ROOM.w / 2, 0, -Math.PI / 2, ROOM.d],
    [0, ROOM.d / 2, Math.PI, ROOM.w],
  ];
  const PANEL = 1.15;
  for (const [x, z, ry, len] of walls) {
    const wall = new THREE.Group();
    wall.position.set(x, 0, z);
    wall.rotation.y = ry;
    const upper = new THREE.Mesh(new THREE.PlaneGeometry(len, ROOM.h - PANEL), plasterMat);
    upper.position.y = PANEL + (ROOM.h - PANEL) / 2;
    upper.receiveShadow = true;
    const lower = new THREE.Mesh(new THREE.BoxGeometry(len, PANEL, 0.04), panelMat);
    lower.position.set(0, PANEL / 2, 0.02);
    lower.receiveShadow = true;
    const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.08), beamMat);
    rail.position.set(0, PANEL + 0.02, 0.04);
    wall.add(upper, lower, rail);
    scene.add(wall);
  }

  // ---- the bullseye window on the back wall, the Kachelofen in the corner ----
  const win = butzenfenster(m);
  win.position.set(-1.25, 1.6, -ROOM.d / 2 + 0.03);
  scene.add(win);
  const stove = kachelofen(m);
  stove.root.position.set(2.2, 0, -ROOM.d / 2);
  scene.add(stove.root);
  // The last sun through the window: a magenta edge on whatever faces it, against the warm lamp. It comes in
  // dead level, so it never tints the table.
  const sunset = new THREE.SpotLight(PAL.skyMid, 0.95, 0, 0.46, 0.6, 0);
  sunset.position.set(-1.25, 1.5, -ROOM.d / 2);
  sunset.target.position.set(0.1, 1.1, 0.4);
  scene.add(sunset, sunset.target);
  // The beam itself, hanging in the smoky air from the window down towards the table.
  const beam = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uFrom: { value: new THREE.Color(PAL.skyLow) }, uTo: { value: new THREE.Color(PAL.skyMid) } },
      vertexShader: `varying vec2 vUv;
void main(){ vUv = uv; vec3 a = mix( vec3( -1.8, 2.15, -3.4 ), vec3( -0.7, 1.05, -3.4 ), uv.y );
vec3 b = mix( vec3( -0.55, 1.7, 0.1 ), vec3( 1.25, 0.1, 0.1 ), uv.y );
gl_Position = projectionMatrix * viewMatrix * vec4( mix( a, b, uv.x ), 1.0 ); }`,
      fragmentShader: `varying vec2 vUv; uniform vec3 uFrom; uniform vec3 uTo;
void main(){ float side = smoothstep( 0.0, 0.3, vUv.y ) * smoothstep( 1.0, 0.7, vUv.y );
float bars = 0.72 + 0.28 * sin( vUv.y * 26.0 );
gl_FragColor = vec4( mix( uFrom, uTo, vUv.x ) * side * bars * pow( max( 0.0, 1.0 - vUv.x ), 1.5 ) * 0.2, 1.0 ); }`,
    }),
  );
  beam.frustumCulled = false;
  scene.add(beam);

  // ---- the Stammtisch and its chairs ----
  scene.add(stammtisch(m, TABLE_TOP));
  for (const s of [1, 2, 3]) {
    const [dx, dz] = SEAT_DIR[s]!;
    const c = chair(m);
    c.position.set(dx * 1.0, 0, dz * 1.0);
    c.rotation.y = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.15;
    scene.add(c);
  }

  // ---- on the walls: antlers over the back seat, the clock, the Herrgottswinkel in the corner ----
  const antlers = geweih(m);
  antlers.position.set(0, 1.72, -ROOM.d / 2 + 0.02);
  scene.add(antlers);
  const ring = neonring(m);
  ring.position.set(0, 2.08, -ROOM.d / 2 + 0.01);
  scene.add(ring);
  const neon = new THREE.PointLight(PAL.neon, NEON, 3.2, 1.5);
  neon.position.set(0, 2.1, -ROOM.d / 2 + 0.6);
  scene.add(neon);
  const clock = standuhr(m);
  clock.root.position.set(0.95, 0, -ROOM.d / 2);
  scene.add(clock.root);
  const corner = herrgottswinkel(m);
  corner.position.set(-ROOM.w / 2, 2.05, -ROOM.d / 2);
  scene.add(corner);
  // The Stammtisch sign on the far corner of the table.
  const sign = stammtischSchild(m);
  sign.position.set(-0.6, TABLE_TOP, -0.6);
  sign.rotation.y = 0.5;
  scene.add(sign);
  // A shelf of stoneware on the left wall.
  const shelf = new THREE.Mesh(new RoundedBoxGeometry(1.4, 0.05, 0.28, 2, 0.01), beamMat);
  shelf.position.set(-ROOM.w / 2 + 0.16, 1.55, -0.6);
  shelf.rotation.y = Math.PI / 2;
  shelf.castShadow = shelf.receiveShadow = true;
  scene.add(shelf);

  // The light comes from a spot in the ceiling: no fixture hanging into the picture.
  const lampY = ROOM.h - 0.4;

  // ---- environment light from a procedural stand-in of the room (no HDRI) ----
  const env = roomEnvironment(renderer);

  // ---- lamp light ----
  const lamp = new THREE.SpotLight('#ffd2a6', LAMP, 7, 0.62, 0.7, 1.7);
  lamp.position.set(0, lampY, 0);
  lamp.target.position.set(0, TABLE_TOP, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(quality === 'hoch' ? 2048 : 1024);
  lamp.shadow.bias = -0.0002;
  lamp.shadow.normalBias = 0.018;
  // Soft, wide penumbrae: the lamp is a big shade, not a point.
  lamp.shadow.radius = quality === 'hoch' ? 5 : 3;
  lamp.shadow.camera.near = 0.8;
  lamp.shadow.camera.far = 4;
  scene.add(lamp, lamp.target);
  // Two wall lamps: they light the room behind the table and give the wall its warm pools.
  const wallLights = [-2.45, 1.52].map(x => {
    const w = wandlampe(m);
    w.position.set(x, 1.95, -ROOM.d / 2);
    scene.add(w);
    const l = new THREE.PointLight('#ffcf9e', WALL, 4.5, 1.4);
    l.position.set(x, 2.1, -ROOM.d / 2 + 0.45);
    scene.add(l);
    return l;
  });
  // The second light, from the bar behind the player: it draws the sides of the people that face the viewer.
  // Wide and without a shadow, so it never competes with the lamp.
  const bar = new THREE.DirectionalLight(PAL.bar, 0.95);
  bar.position.set(0.8, 2.3, 3);
  bar.target.position.set(0, 0.9, -0.4);
  scene.add(bar, bar.target);
  scene.add(new THREE.HemisphereLight(PAL.fillSky, PAL.fillGround, 1.25));

  // ---- Maßkrüge on Bierfilzl ----
  const filz = coasterTexture();
  const drinks = new Drinks(filz);
  for (const z of [-1.05, -0.6, -0.15]) {
    const j = drinks.make('stein', 0);
    j.position.set(-ROOM.w / 2 + 0.16, 1.575, z);
    j.rotation.y = z * 3;
    scene.add(j);
  }
  const order: Drink[] = ['hell', 'stein', 'weiss', 'dunkel'];
  const mugs: THREE.Group[] = [];
  for (const s of [0, 1, 2, 3]) {
    const [dx, dz] = SEAT_DIR[s]!;
    const k = drinks.make(order[s]!, 0.5 + Math.random() * 0.45);
    // On the player's right, where the hand goes for the beer; the human's a bit further in.
    const r = s === 0 ? 0.5 : 0.42;
    const d = s === 0 ? 0.42 : 0.58;
    k.position.set(dx * d + dz * r, TABLE_TOP + 0.004, dz * d - dx * r);
    // Handle towards the drinker's hand.
    k.rotation.y = Math.atan2(dx, dz) + Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    scene.add(k);
    mugs.push(k);
  }

  // ---- decades of Stammtisch on the table top ----
  const wear = new THREE.Mesh(
    new THREE.PlaneGeometry(1.46, 1.46),
    new THREE.MeshStandardMaterial({
      map: tableWear(),
      transparent: true,
      depthWrite: false,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  wear.rotation.x = -Math.PI / 2;
  wear.position.y = TABLE_TOP + 0.0003;
  wear.receiveShadow = true;
  scene.add(wear);

  // ---- the visible cone of lamp light, with dust in it ----
  const coneH = lampY - TABLE_TOP;
  const cone = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 1.05, coneH, 48, 1, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#ffb46a') } },
      vertexShader: `varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vP;
void main(){ vec4 wp = modelMatrix * vec4(position,1.); vP = position; vH = uv.y;
vN = normalize(normalMatrix * normal); vV = normalize(-(modelViewMatrix * vec4(position,1.)).xyz);
gl_Position = projectionMatrix * viewMatrix * wp; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying float vH; varying vec3 vP;
void main(){ float f = pow(abs(dot(vN, vV)), 2.5);
float h = smoothstep(0.0, 0.35, vH) * smoothstep(1.0, 0.75, vH) * (0.35 + 0.65 * vH);
float n = 0.75 + 0.25 * sin(vP.x * 9. + uTime * .4) * sin(vP.z * 7. - uTime * .3);
gl_FragColor = vec4(uColor * f * h * n * 0.065, 1.); }`,
    }),
  );
  cone.position.y = TABLE_TOP + coneH / 2;
  scene.add(cone);

  const DUST = quality === 'hoch' ? 130 : 70;
  const dustPos = new Float32Array(DUST * 3);
  for (let i = 0; i < DUST; i++) {
    const y = Math.random();
    const r = Math.sqrt(Math.random()) * (0.06 + (1 - y) * 0.95);
    const a = Math.random() * Math.PI * 2;
    dustPos.set([Math.cos(a) * r, TABLE_TOP + 0.05 + y * (coneH - 0.1), Math.sin(a) * r], i * 3);
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const mote = canvasTexture(32, 32, g => {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,230,190,1)');
    r.addColorStop(1, 'rgba(255,230,190,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
  });
  const dust = new THREE.Points(
    dustGeo,
    new THREE.PointsMaterial({
      map: mote,
      size: 0.008,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: '#ffd9a0',
    }),
  );
  scene.add(dust);

  // ---- pipe smoke drifting under the ceiling ----
  const puff = canvasTexture(128, 128, g => {
    for (let i = 0; i < 26; i++) {
      // Every puff stays well inside the sprite, or its square edge would show.
      const x = 42 + Math.random() * 44;
      const y = 42 + Math.random() * 44;
      const r = 12 + Math.random() * 24;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.22)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
    }
  });
  const smoke: { s: THREE.Sprite; v: number; base: THREE.Vector3 }[] = [];
  for (let i = 0; i < (quality === 'hoch' ? 5 : 3); i++) {
    const m = new THREE.SpriteMaterial({
      map: puff,
      color: '#e8c49a',
      transparent: true,
      opacity: 0.045,
      depthWrite: false,
      rotation: Math.random() * Math.PI,
    });
    const s = new THREE.Sprite(m);
    const base = new THREE.Vector3((Math.random() - 0.5) * 3, 1.6 + Math.random() * 1.0, -0.4 - Math.random() * 2.4);
    s.position.copy(base);
    s.scale.setScalar(1.2 + Math.random() * 1.4);
    scene.add(s);
    smoke.push({ s, v: 0.03 + Math.random() * 0.05, base });
  }

  // Everything standard-shaded gets the house look: soft toon ramp and warm rim.
  stylizeAll(scene);
  reflect(scene, env, 0.6);
  // Only what stands near the lamp's cone can throw a shadow into it.
  mergeStatic(scene, new Set<THREE.Object3D>([...mugs, clock.moving]), c => c.y < 2.4 && Math.hypot(c.x, c.z) < 1.7);
  await step(1);

  const coneMat = cone.material;
  return {
    scene,
    mugs,
    update(t: number) {
      coneMat.uniforms.uTime!.value = t;
      stove.update(t);
      clock.update(t);
      dust.rotation.y = t * 0.02;
      dust.position.y = Math.sin(t * 0.3) * 0.01;
      for (const [i, p] of smoke.entries()) {
        p.s.position.x = p.base.x + Math.sin(t * p.v + i) * 0.4;
        p.s.position.y = p.base.y + Math.sin(t * p.v * 0.7 + i * 2) * 0.12;
        p.s.material.rotation += 0.0006 * (i % 2 ? 1 : -1);
      }
      // The flame flickers a little.
      const flick = 1 + Math.sin(t * 13) * 0.015 + Math.sin(t * 7.3) * 0.02 + Math.sin(t * 23.1) * 0.01;
      lamp.intensity = LAMP * flick;
      for (const l of wallLights) l.intensity = WALL * (2 - flick);
    },
  };
}
