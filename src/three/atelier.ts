import * as THREE from 'three';
import type { CreateAtelier } from './api';
import { EXHIBITS as BASE, type Exhibit, figureExhibit } from './exhibits';
import { roomEnvironment } from './gen/env';
import { PAL } from './gen/palette';
import { stylizeAll, toon } from './gen/stylize';
import { createPost } from './post';

/**
 * The Atelier (`?ansicht=atelier`): a dev view that shows every asset generated in code on its own turntable,
 * lit like the tavern (warm key from above, cool dusk fill, warm rim) and graded by the same post pass. Click
 * an exhibit or pick it from the list to look closer; `&stueck=<id>` opens one directly (for screenshots).
 */

const CELL = 1.2;
const FIT = 0.8;

interface Stand {
  ex: Exhibit;
  turn: THREE.Group;
  centre: THREE.Vector3;
  size: string;
}

export const createAtelier: CreateAtelier = (host, opts) => {
  const canvas = document.createElement('canvas');
  canvas.className = 'atelier-canvas';
  host.appendChild(canvas);
  const list = document.createElement('nav');
  list.className = 'atelier-list';
  host.appendChild(list);
  const caption = document.createElement('p');
  caption.className = 'atelier-caption';
  host.appendChild(caption);

  const EXHIBITS: Exhibit[] = [...(opts.figures ?? []).map(f => figureExhibit(f.id, f.label, f.look)), ...BASE];
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.95;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PAL.night);
  scene.fog = new THREE.Fog(PAL.night, 8, 22);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 60);

  // The tavern's light, on a stage: warm key from above the front, cool dusk from behind, a dim sky fill.
  const key = new THREE.DirectionalLight(PAL.lamp, 2.4);
  key.position.set(-3, 6, 5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(2048);
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  key.shadow.radius = 3;
  const dusk = new THREE.DirectionalLight(PAL.dusk, 1.1);
  dusk.position.set(4, 3, -5);
  const sky = new THREE.HemisphereLight(PAL.fillSky, PAL.fillGround, 0.9);
  scene.add(key, key.target, dusk, sky);
  scene.environment = roomEnvironment(renderer);
  scene.environmentIntensity = 0.5;

  const floorMat = toon({ color: PAL.woodDark, roughness: 0.9, rim: 0 });
  const plinthMat = toon({ color: PAL.woodMid, roughness: 0.7, rim: 0.2 });
  const plinthGeo = new THREE.CylinderGeometry(0.46, 0.5, 0.06, 48);

  const cols = Math.ceil(Math.sqrt(EXHIBITS.length * 1.6));
  const rows = Math.ceil(EXHIBITS.length / cols);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(cols * CELL + 6, rows * CELL + 6), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const half = Math.max(cols, rows) * CELL * 0.6;
  /** The key light's shadow covers the whole grid, or tightly the one piece in focus (crisp close-ups). */
  const fitShadow = (centre: THREE.Vector3 | null, r: number) => {
    const c = centre ?? new THREE.Vector3();
    key.target.position.copy(c);
    key.position.copy(c).add(new THREE.Vector3(-3, 6, 5));
    Object.assign(key.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 0.5, far: 20 });
    key.shadow.camera.updateProjectionMatrix();
  };
  fitShadow(null, half);

  const stands: Stand[] = [];
  const params = new URLSearchParams(location.search);
  let focus: Stand | null = null;
  // `&kopf` frames a figure's head, still; `&winkel=0.6` turns it (radians).
  const kopf = params.has('kopf');
  const winkel = Number(params.get('winkel') ?? 0);
  let spin = !kopf;
  let first = true;
  let close = params.has('nah');

  const select = (s: Stand | null) => {
    focus = s;
    first = true;
    fitShadow(s?.centre ?? null, s ? 1.1 : half);
    // Alone on stage when focused, so neighbours never stand in the way.
    for (const o of stands) o.turn.parent!.visible = !s || o === s;
    for (const b of list.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === (s?.ex.id ?? ''));
    caption.textContent = s ? `${s.ex.label} · ${s.size}` : `${EXHIBITS.length} Stücke, alle aus Code`;
  };

  const all = document.createElement('button');
  all.textContent = 'Alle';
  all.dataset.id = '';
  all.onclick = () => select(null);
  list.appendChild(all);

  const ready = (async () => {
    let i = 0;
    for (const ex of EXHIBITS) {
      const obj = await ex.make();
      stylizeAll(obj);
      obj.traverse(o => {
        if ((o as THREE.Mesh).isMesh) o.castShadow = o.receiveShadow = true;
      });
      // Fit the exhibit into its cell, standing on the plinth, but say how big it really is.
      const box = new THREE.Box3().setFromObject(obj);
      const dim = box.getSize(new THREE.Vector3());
      const k = FIT / Math.max(dim.x, dim.y, dim.z, 1e-3);
      obj.scale.multiplyScalar(k);
      obj.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2).multiplyScalar(k);
      const turn = new THREE.Group();
      turn.add(obj);
      turn.position.y = 0.06;
      const stand = new THREE.Group();
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = 0.03;
      plinth.receiveShadow = true;
      stand.add(plinth, turn);
      const c = i % cols;
      const r = Math.floor(i / cols);
      stand.position.set((c - (cols - 1) / 2) * CELL, 0, (r - (rows - 1) / 2) * CELL);
      scene.add(stand);
      const cm = (v: number) => `${Math.round(v * 100)}`;
      const s: Stand = {
        ex,
        turn,
        centre: stand.position.clone().add(new THREE.Vector3(0, 0.06 + (dim.y * k) / 2, 0)),
        size: `${cm(dim.x)} × ${cm(dim.y)} × ${cm(dim.z)} cm`,
      };
      turn.userData.stand = s;
      stands.push(s);
      const b = document.createElement('button');
      b.textContent = ex.label;
      b.dataset.id = ex.id;
      b.title = ex.group;
      b.onclick = () => select(s);
      list.appendChild(b);
      i++;
      opts.progress?.(i / EXHIBITS.length);
    }
    select(stands.find(s => s.ex.id === params.get('stueck')) ?? null);
    await renderer.compileAsync(scene, camera);
  })();

  const post = createPost(renderer, scene, camera, 'hoch');
  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    post.setSize(w, h);
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();

  const ray = new THREE.Raycaster();
  const onClick = (e: MouseEvent) => {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1),
      camera,
    );
    for (const hit of ray.intersectObjects(stands.map(s => s.turn))) {
      let o: THREE.Object3D | null = hit.object;
      while (o && !o.userData.stand) o = o.parent;
      if (o) return select(o.userData.stand as Stand);
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === ' ') spin = !spin;
    if (e.key === 'z') {
      close = !close;
      first = true;
    }
    // Figures: 1–6 play a gesture, q–t show a mood.
    const anim = focus?.turn.children[0]?.userData.anim as
      { gesture(g: string): void; mood(m: string, hold?: number): void } | undefined;
    const g = ['play', 'slam', 'wave', 'hit', 'drink', 'cheer'][Number(e.key) - 1];
    if (anim && g) anim.gesture(g);
    const m = { q: 'neutral', w: 'happy', e: 'angry', r: 'shocked', t: 'smug' }[e.key];
    if (anim && m) anim.mood(m);
    if (e.key === 'Escape') select(null);
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const i = focus ? stands.indexOf(focus) : -1;
      const n = stands.length;
      const d = e.key === 'ArrowRight' ? 1 : n - 1;
      select(stands[i < 0 ? (d === 1 ? 0 : n - 1) : (i + d) % n] ?? null);
    }
  };
  canvas.addEventListener('click', onClick);
  window.addEventListener('keydown', onKey);

  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const wantPos = new THREE.Vector3();
  const wantLook = new THREE.Vector3();
  let disposed = false;
  let last = performance.now();
  const frame = () => {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    for (const s of stands) {
      if (spin) s.turn.rotation.y += dt * (s === focus ? 0.35 : 0.5);
      s.turn.children[0]?.userData.update?.(dt);
    }
    if (focus) {
      wantLook.copy(focus.centre);
      wantPos.copy(focus.centre).add(new THREE.Vector3(0, 0.7, 2.5));
      if (kopf) {
        focus.turn.rotation.y = winkel;
        const head = focus.turn.getObjectByName('head');
        const s = head ? head.getWorldScale(new THREE.Vector3()).x : 1;
        if (head) head.localToWorld(wantLook.set(0, 0.1, 0.02));
        wantPos.copy(wantLook).add(new THREE.Vector3(0, 0.01, 0.75 * s));
      } else if (close) {
        // Close-up on the upper third (faces).
        wantLook.y += 0.25;
        wantPos.copy(wantLook).add(new THREE.Vector3(0, 0.08, 0.75));
      }
    } else {
      // Frame the whole grid from the front, a little from above.
      const w = (cols * CELL) / Math.min(camera.aspect, 1.6);
      const d = (Math.max(w, rows * CELL * 1.2) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)))) * 1.2 + 1.5;
      wantLook.set(0, 0.25, 0);
      wantPos.set(0, d * 0.5, d * 0.87);
    }
    const k = first ? 1 : 1 - Math.exp(-dt * 4);
    first = false;
    camPos.lerp(wantPos, k);
    camLook.lerp(wantLook, k);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    post.render();
    requestAnimationFrame(frame);
  };
  frame();
  if (import.meta.env.DEV)
    Object.assign(window, {
      __atelier: {
        renderer,
        scene,
        camera,
        ready,
        select: (id: string) => select(stands.find(s => s.ex.id === id) ?? null),
        key: (k: string) => onKey(new KeyboardEvent('keydown', { key: k })),
      },
    });

  return {
    ready,
    dispose() {
      disposed = true;
      ro.disconnect();
      canvas.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
      post.dispose();
      renderer.dispose();
      host.replaceChildren();
    },
  };
};
