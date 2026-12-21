import * as THREE from 'three';
import type { Card, Seat } from '../engine';
import { fullDeck } from '../engine/cards';
import type { CreateTavern, Tavern, TavernOptions } from './api';
import { type CardPose, CardTable } from './cards';
import { Director } from './director';
import { Hand3D } from './hand';
import { People } from './people';
import { serveFigureJobs, setWorkerScript } from './figure/meshes';
import { createPost } from './post';
import { buildRoom } from './scene';
import { Tweens, easeInOut } from './tween';
import { Hops } from './hop';
import { POUND_DUR, POUND_HIT } from './figure/animate';

export { createAtelier } from './atelier';

// The same module is the figure worker's script: there it only answers figure jobs (see figure/meshes.ts).
serveFigureJobs();
setWorkerScript(import.meta.url);

/** Milliseconds between two pictures while something moves (also on 120 Hz screens), and while the table is still. */
const FULL = 1000 / 60;
const STILL = 1000 / 15;
/** A still table for people who asked for less motion: only the figures' small life goes on. */
const CALM = 1000 / 10;
/** Most pixels drawn per frame and tier: a 5K screen does not get a picture four times as dear. */
const MAX_PIXELS = { hoch: 6e6, mittel: 1.8e6 } as const;

/** Share of the loading bar for the room; the Originale fill the rest. */
const ROOM_SHARE = 0.45;

/**
 * Entry point of the 3D tavern, loaded on demand. Owns the renderer, the camera director (opening dolly,
 * idle breathing, mouse parallax, impact shake) and the render loop; the room and the cards do the rest.
 */

export const createTavern: CreateTavern = (canvas: HTMLCanvasElement, opts: TavernOptions): Tavern => {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  const hoch = opts.quality === 'hoch';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const minRatio = hoch ? 1 : 0.75;
  /** The highest ratio this machine has kept up with; the real one also depends on the size of the window. */
  let ratioCap = hoch ? 2 : 1.25;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  // Shadows are only redrawn while something moves: most of the time the table is still.
  renderer.shadowMap.autoUpdate = false;
  let shadowFrames = 10;

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 30);
  const tw = new Tweens();
  let shakeAmp = 0;
  const hops = new Hops();
  const people = new People(hoch);
  const director = new Director();
  const cards = new CardTable(
    tw,
    () => opts.speed() * director.slow,
    opts.sound,
    s => (shakeAmp = Math.max(shakeAmp, s)),
  );

  // Camera rig: `pose` is where the director wants the camera, the rest is added on top every frame.
  const pose = { pos: new THREE.Vector3(), look: new THREE.Vector3(0, 0.99, -0.3), fov: 38 };
  const mouse = new THREE.Vector2();
  const mouseNow = new THREE.Vector2();
  const framing = () => {
    const a = camera.aspect;
    // From the player's chair, a little above seated eye level: the Originale look back at you across
    // the table. Wide screens get the seat itself; narrower ones lean back and widen the lens until the
    // table and the shoulders of the people at the sides fit, rising a little so the hand has room below.
    const look = new THREE.Vector3(0, 0.99, -0.3);
    if (a >= 1.2) {
      // Lean back just enough that both side players fit whole (their outer shoulders are ~1.22 m to the
      // side), at 16:9 from the seat itself, at 4:3 a little further back.
      const half = Math.tan(THREE.MathUtils.degToRad(26)) * a;
      return { pos: new THREE.Vector3(0, 1.36, Math.max(1.5, 1.22 / half)), look, fov: 52 };
    }
    const hfov = THREE.MathUtils.degToRad(a >= 0.8 ? 62 : 58);
    const fov = Math.min(100, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(hfov / 2) / a)));
    const dir = new THREE.Vector3(0, a >= 0.8 ? 0.42 : 0.6, 1).normalize();
    const dist = (a >= 0.8 ? 1.25 : 1.0) / Math.tan(hfov / 2);
    // Upright phones: aim higher, so the table sits low in the tall picture, right above the hand.
    if (a < 0.8) look.y += 0.22;
    return { pos: look.clone().addScaledVector(dir, dist), look, fov };
  };

  let disposed = false;
  let post: ReturnType<typeof createPost> | null = null;
  let hand: Hand3D | null = null;
  let room: Awaited<ReturnType<typeof buildRoom>> | null = null;

  const resize = () => {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const fits = Math.sqrt(MAX_PIXELS[opts.quality] / Math.max(1, w * h));
    renderer.setPixelRatio(Math.max(minRatio, Math.min(window.devicePixelRatio, ratioCap, fits)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const f = framing();
    pose.pos.copy(f.pos);
    pose.look.copy(f.look);
    pose.fov = f.fov;
    camera.fov = f.fov;
    camera.updateProjectionMatrix();
    post?.setSize(w, h);
    hand?.resize(w, h);
    shadowFrames = 3;
  };
  /** The place in the room, close to the camera, that looks exactly like the card did in the hand. */
  const fromHand = (c: Card): CardPose | null => {
    const at = hand?.take(c);
    if (!at) return null;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const DEPTH = 0.5;
    const perPx = (2 * DEPTH * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / h;
    const pos = new THREE.Vector3((at.x - w / 2) * perPx, (h / 2 - at.y) * perPx, -DEPTH);
    camera.updateMatrixWorld();
    const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -at.roll);
    return { pos: camera.localToWorld(pos), q: camera.quaternion.clone().multiply(roll), width: at.w * perPx };
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  const onMove = (e: PointerEvent) =>
    mouse.set(e.clientX / window.innerWidth - 0.5, e.clientY / window.innerHeight - 0.5);
  window.addEventListener('pointermove', onMove);

  // If the machine can't keep up while something moves, draw fewer pixels rather than stutter.
  let slow = 0;
  const watchSpeed = (gap: number) => {
    slow = gap > 1000 / 40 ? slow + 1 : Math.max(0, slow - 2);
    const ratio = renderer.getPixelRatio();
    if (slow > 45 && ratio > minRatio) {
      ratioCap = Math.max(minRatio, ratio - 0.25);
      resize();
      slow = 0;
    }
  };

  const t0 = performance.now();
  let last = t0;
  /** When the last picture was drawn, and until when the table counts as moving. */
  let drawn = t0;
  let awakeUntil = 0;
  let wasAwake = false;
  let intro = 0;

  /** Draws one picture of the room, `dt` seconds after the one before. */
  const draw = (now: number, dt: number, moving: boolean) => {
    const t = (now - t0) / 1000;
    renderer.shadowMap.needsUpdate = moving || people.busy || shadowFrames-- > 0;
    room!.update(calm ? 0 : t);
    people.holding(cards.fanSizes);
    people.update(dt);
    // Opening shot: from the doorway in to the table.
    const k = easeInOut(Math.min(1, intro));
    intro += dt / 1.6;
    const start = pose.pos.clone().add(new THREE.Vector3(0.9, 0.5, 1.6));
    camera.position.lerpVectors(start, pose.pos, k);
    if (!calm) {
      camera.position.x += Math.sin(t * 0.21) * 0.012 + mouseNow.x * 0.07;
      camera.position.y += Math.sin(t * 0.17) * 0.007 - mouseNow.y * 0.04;
    }
    if (shakeAmp > 0.001) {
      camera.position.x += (Math.random() - 0.5) * 0.018 * shakeAmp;
      camera.position.y += (Math.random() - 0.5) * 0.012 * shakeAmp;
      shakeAmp *= Math.exp(-dt * 9);
    }
    const look = pose.look.clone();
    const fov = pose.fov * director.apply(dt, camera.position, look);
    if (fov !== camera.fov) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.lookAt(look);
    post!.render();
  };

  const frame = () => {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const moving = tw.busy || hops.busy || director.busy;
    tw.update(now);
    hops.update(dt);
    if (!document.hidden) {
      mouseNow.lerp(mouse, 1 - Math.exp(-dt * 3));
      if (room && post) {
        // Full speed only while there is something to see; then a moment longer, until everything has settled.
        const steering = !calm && mouseNow.distanceToSquared(mouse) > 1e-5;
        if (moving || people.busy || steering || intro < 1 || shakeAmp > 0.001 || shadowFrames > 0)
          awakeUntil = now + 500;
        const awake = now < awakeUntil;
        const gap = now - drawn;
        // Half a screen refresh of slack, so 60 Hz never slips to every second frame.
        if (awake !== wasAwake || gap > (awake ? FULL : people.talking ? FULL * 2 : calm ? CALM : STILL) - 5) {
          drawn = now;
          draw(now, Math.min(0.1, gap / 1000), moving);
          if (awake && wasAwake) watchSpeed(gap);
          wasAwake = awake;
        }
      }
      hand?.update(dt, mouseNow);
    }
    // Keep tweens running (and the game going) while the tab is in the background.
    if (document.hidden) setTimeout(frame, 50);
    else requestAnimationFrame(frame);
  };
  // Browsers throttle animation frames for hidden or covered views; the game must never wait on them.
  const watchdog = window.setInterval(() => {
    if (performance.now() - last > 120) tw.update(performance.now());
  }, 100);

  const ready = (async () => {
    await cards.init();
    if (opts.hand && !disposed)
      hand = new Hand3D(opts.hand.canvas, opts.hand.spots, c => cards.front(c), cards.backTexture);
    // The room is the first part of the loading bar, the people the rest (see setPeople).
    room = await buildRoom(renderer, opts.quality, p => opts.progress?.(p * ROOM_SHARE));
    if (disposed) return;
    room.scene.add(cards.root, people.root);
    people.setMugs(room.mugs);
    resize();
    post = createPost(renderer, room.scene, camera, opts.quality);
    resize();
    // Compile shaders before the first visible frame to avoid a stutter.
    await post.compile();
    cards.preload(fullDeck());
    if (import.meta.env.DEV)
      Object.assign(window, { __tavern: { renderer, camera, scene: room.scene, cards, people, pose, hand, post } });
    frame();
  })();

  const api: Tavern = {
    ready,
    deal: (order: readonly Seat[], perPacket: number, pass: 0 | 1) => cards.deal(order, perPacket, pass),
    play: (seat: Seat, card: Card, slam: boolean) => {
      people.gesture(seat, slam ? 'slam' : 'play');
      return cards.play(seat, card, slam, seat === 0 ? () => fromHand(card) : undefined);
    },
    collect: (w: Seat) => {
      if (Math.random() < 0.3) people.gesture(w, 'wave');
      return cards.collect(w);
    },
    setPeople: async looks => {
      await people.seat(looks, p => opts.progress?.(ROOM_SHARE + (1 - ROOM_SHARE) * p));
      shadowFrames = 3;
    },
    gesture: (seat, g) => people.gesture(seat, g),
    mood: (seat, m, hold) => people.mood(seat, m, hold),
    speaking: (seat, sec) => people.speaking(seat, sec),
    clear: () => {
      cards.clear();
      shadowFrames = 2;
    },
    sync: (backs, trick) => {
      cards.sync(backs, trick);
      shadowFrames = 3;
    },
    shake: () => (shakeAmp = 1),
    moment: (m, seat) => director.start(m, seat),
    pound: async seat => {
      people.gesture(seat, 'pound');
      const speed = opts.speed();
      await new Promise(r => setTimeout(r, POUND_DUR * POUND_HIT * 1000));
      if (disposed || !room) return;
      opts.sound('knall');
      shakeAmp = 3.2;
      const fists = people.fists(seat) ?? new THREE.Vector3();
      hops.start(room.mugs, fists, 0.15);
      hops.start(cards.root.children, fists, 0.17);
      shadowFrames = 60;
      await new Promise(r => setTimeout(r, 1200 * Math.max(0.5, speed)));
    },
    dispose() {
      disposed = true;
      clearInterval(watchdog);
      tw.finishAll();
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      post?.dispose();
      hand?.dispose();
      room?.scene.traverse(o => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        for (const mat of mats) {
          for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
          mat.dispose();
        }
      });
      renderer.dispose();
    },
  };
  if (import.meta.env.DEV) Object.assign(window, { __tavernApi: api });
  return api;
};
