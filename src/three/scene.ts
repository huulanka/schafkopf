import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { Quality } from './api';
import { TABLE_TOP } from './cards';
import { type Drink, Drinks } from './drinks';

/**
 * The tavern room: panelled walls, beams, a dusk window, the Stammtisch under a hanging lantern, chairs,
 * Maßkrüge, smoke and a visible cone of lamp light. Models, textures and the HDRI are CC0 assets from
 * Poly Haven (see public/3d/CREDITS.md); mugs, coasters, smoke and light are built here.
 */

export interface Room {
  scene: THREE.Scene;
  update(t: number, dt: number): void;
}

const ROOM = { w: 7, d: 7, h: 3 };
const LAMP = 13;
const GLOW = 0.7;
const SEAT_DIR = [
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 0],
] as const;

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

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
  base: string,
  quality: Quality,
  progress: (p: number) => void,
): Promise<Room> {
  const manager = new THREE.LoadingManager();
  manager.onProgress = (_u, done, total) => progress(done / total);
  const texLoader = new THREE.TextureLoader(manager);
  const gltf = new GLTFLoader(manager);
  const hdr = new HDRLoader(manager);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#0b0604');
  scene.fog = new THREE.FogExp2('#1a0e07', 0.09);

  // ---- materials from CC0 textures ----
  const pbr = (name: string, repeat: [number, number], tint?: string): THREE.MeshStandardMaterial => {
    const load = (k: string, srgb: boolean) => {
      const t = texLoader.load(`${base}textures/${name}_${k}.jpg`);
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(...repeat);
      t.anisotropy = 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    };
    const arm = load('arm', false);
    return new THREE.MeshStandardMaterial({
      map: load('diff', true),
      normalMap: load('nor', false),
      aoMap: arm,
      roughnessMap: arm,
      metalnessMap: arm,
      color: tint ?? '#ffffff',
    });
  };
  const floorMat = pbr('floor', [5, 5], '#b89a80');
  const panelMat = pbr('panel', [5, 1], '#a88566');
  const plasterMat = pbr('plaster', [4, 1.5], '#e8d2a8');
  const beamMat = pbr('beam', [1, 6], '#8a6a50');
  const tableMat = pbr('table', [1.2, 1.2], '#c89a70');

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
    beam.castShadow = true;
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

  // ---- the dusk window on the back wall ----
  const sky = canvasTexture(256, 256, g => {
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#0b1636');
    grad.addColorStop(0.55, '#24407a');
    grad.addColorStop(0.8, '#8a5a6a');
    grad.addColorStop(1, '#d08a55');
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#0a0a14';
    for (let x = 0; x < 256; x += 22) {
      const h = 30 + ((x * 37) % 50);
      g.fillRect(x, 256 - h, 20, h);
    }
    g.fillStyle = '#ffcf7a';
    for (let i = 0; i < 18; i++) g.fillRect((i * 53) % 250, 200 + ((i * 29) % 45), 3, 4);
  });
  const win = new THREE.Group();
  win.position.set(-1.5, 1.75, -ROOM.d / 2 + 0.03);
  const glass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.1, 1.2),
    new THREE.MeshBasicMaterial({ map: sky, color: '#9fb4ff' }),
  );
  win.add(glass);
  for (const [w, h, x, y] of [
    [1.24, 0.08, 0, 0.64],
    [1.24, 0.08, 0, -0.64],
    [0.08, 1.36, -0.58, 0],
    [0.08, 1.36, 0.58, 0],
    [0.05, 1.2, 0, 0],
    [1.1, 0.05, 0, 0.1],
  ] as const) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.07), beamMat);
    bar.position.set(x, y, 0.03);
    bar.castShadow = true;
    win.add(bar);
  }
  scene.add(win);
  const moon = new THREE.SpotLight('#7f9cff', 9, 9, 0.6, 0.9, 1.6);
  moon.position.set(-1.5, 1.9, -ROOM.d / 2 + 0.2);
  moon.target.position.set(0.2, 0.6, 0.4);
  scene.add(moon, moon.target);

  // ---- the Stammtisch ----
  const table = new THREE.Group();
  const top = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.06, 1.5, 4, 0.02), tableMat);
  top.position.y = TABLE_TOP - 0.03;
  top.castShadow = top.receiveShadow = true;
  table.add(top);
  for (const [x, z] of [
    [-0.62, -0.62],
    [0.62, -0.62],
    [-0.62, 0.62],
    [0.62, 0.62],
  ] as const) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, TABLE_TOP - 0.06, 0.08), beamMat);
    leg.position.set(x, (TABLE_TOP - 0.06) / 2, z);
    leg.castShadow = true;
    table.add(leg);
  }
  const apron = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.1, 1.32), beamMat);
  apron.position.y = TABLE_TOP - 0.11;
  table.add(apron);
  scene.add(table);

  // ---- models ----
  const load = (id: string) => gltf.loadAsync(`${base}models/${id}/${id}.gltf`).then(g => g.scene);
  const env = hdr.loadAsync(`${base}hdri/warm_restaurant_night_1k.hdr`);
  const [chair, lantern, clock, frame, jug, hdri] = await Promise.all([
    load('WoodenChair_01'),
    load('lantern_chandelier_01'),
    load('vintage_grandfather_clock_01'),
    load('fancy_picture_frame_01'),
    load('jug_01'),
    env,
  ]);
  const shadows = (o: THREE.Object3D) =>
    o.traverse(m => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true;
    });
  for (const o of [chair, lantern, clock, frame, jug]) shadows(o);

  for (const s of [1, 2, 3]) {
    const [dx, dz] = SEAT_DIR[s]!;
    const c = chair.clone();
    c.position.set(dx * 1.12, 0, dz * 1.12);
    c.rotation.y = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.25;
    scene.add(c);
  }

  // Hang the lantern so its top touches the ceiling.
  const lb = new THREE.Box3().setFromObject(lantern);
  lantern.position.set(0, ROOM.h - lb.max.y, 0);
  scene.add(lantern);
  const lampY = ROOM.h - (lb.max.y - lb.min.y) * 0.55;

  clock.position.set(2.2, 0, -ROOM.d / 2 + 0.25);
  scene.add(clock);
  frame.position.set(0.9, 1.65, -ROOM.d / 2 + 0.05);
  scene.add(frame);
  const shelf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.05, 0.28), beamMat);
  shelf.position.set(-ROOM.w / 2 + 0.16, 1.55, -0.6);
  shelf.rotation.y = Math.PI / 2;
  shelf.castShadow = shelf.receiveShadow = true;
  scene.add(shelf);
  for (const z of [-1.05, -0.6, -0.15]) {
    const j = jug.clone();
    j.position.set(-ROOM.w / 2 + 0.16, 1.575, z);
    j.rotation.y = z * 3;
    scene.add(j);
  }

  // ---- environment light from the HDRI (dimmed: the lamp does the work) ----
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromEquirectangular(hdri).texture;
  scene.environmentIntensity = 0.14;
  hdri.dispose();
  pmrem.dispose();

  // ---- lamp light ----
  const lamp = new THREE.SpotLight('#ffb26a', LAMP, 7, 0.6, 0.65, 1.7);
  lamp.position.set(0, lampY, 0);
  lamp.target.position.set(0, TABLE_TOP, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.setScalar(quality === 'hoch' ? 2048 : 1024);
  lamp.shadow.bias = -0.0004;
  lamp.shadow.normalBias = 0.01;
  lamp.shadow.radius = 4;
  scene.add(lamp, lamp.target);
  const glow = new THREE.PointLight('#ff9a4a', GLOW, 6, 1.6);
  glow.position.set(0, lampY + 0.1, 0);
  scene.add(glow);
  const fill = new THREE.HemisphereLight('#3a2a40', '#1a0d05', 0.35);
  scene.add(fill);

  // ---- Maßkrüge on Bierfilzl ----
  const filz = canvasTexture(256, 256, g => {
    g.fillStyle = '#f7f1e3';
    g.beginPath();
    g.arc(128, 128, 126, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 14;
    g.strokeStyle = '#1d6fb8';
    g.beginPath();
    g.arc(128, 128, 112, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#7a1020';
    g.font = 'bold 30px Georgia, serif';
    g.textAlign = 'center';
    g.fillText("Gold'ner", 128, 120);
    g.fillText('Ochs', 128, 156);
  });
  const drinks = new Drinks(filz);
  const order: Drink[] = ['hell', 'stein', 'weiss', 'dunkel'];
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
gl_FragColor = vec4(uColor * f * h * n * 0.16, 1.); }`,
    }),
  );
  cone.position.y = TABLE_TOP + coneH / 2;
  scene.add(cone);

  const DUST = quality === 'hoch' ? 300 : 140;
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
      size: 0.012,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      color: '#ffd9a0',
    }),
  );
  scene.add(dust);

  // ---- pipe smoke drifting under the ceiling ----
  const puff = canvasTexture(128, 128, g => {
    for (let i = 0; i < 26; i++) {
      const x = 30 + Math.random() * 68;
      const y = 30 + Math.random() * 68;
      const r = 14 + Math.random() * 26;
      const grd = g.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.22)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(0, 0, 128, 128);
    }
  });
  const smoke: { s: THREE.Sprite; v: number; base: THREE.Vector3 }[] = [];
  for (let i = 0; i < (quality === 'hoch' ? 14 : 7); i++) {
    const m = new THREE.SpriteMaterial({
      map: puff,
      color: '#c9b49a',
      transparent: true,
      opacity: 0.16,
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

  const coneMat = cone.material;
  return {
    scene,
    update(t: number) {
      coneMat.uniforms.uTime!.value = t;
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
      glow.intensity = GLOW * flick;
    },
  };
}
