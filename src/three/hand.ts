import * as THREE from 'three';
import type { Card } from '../engine';
import type { HandSpot } from './api';

/**
 * The player's own hand in 3D. The DOM hand stays in charge of input (click, drag, keyboard, screen reader)
 * but is invisible; every frame the cards here follow the places of its elements. They have their own small
 * canvas above the scene: drawn at full resolution, so the cards stay as sharp as the 2D ones, and only when
 * something moved.
 */

interface Held {
  mesh: THREE.Group;
  face: THREE.MeshBasicMaterial;
  halo: THREE.MeshBasicMaterial;
  /** Where the card is now, following its spot: centre in px, width in px, roll in radians. */
  x: number;
  y: number;
  w: number;
  roll: number;
  /** Extra turn: a new card is picked up face down and turns over (π → 0). */
  flip: number;
  delay: number;
  /** Tilt from being moved around. */
  swing: THREE.Vector2;
  spot: HandSpot;
  /** Set once the DOM hand no longer holds the card: seconds until it disappears here too. */
  leaving: number | null;
}

/** Where a card was on the screen, so the played card can start its flight there. */
export interface HandPose {
  x: number;
  y: number;
  w: number;
  roll: number;
}

const FACE = new THREE.Color('#fbf5ea');
const DIM = new THREE.Color('#8f8779');
const SHADOW = new THREE.Color('#000000');
const GLOW = new THREE.Color('#ffd873');

/** A soft-edged card shape: tinted black it is the shadow on the card behind, gold it marks a legal card. */
function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 192;
  const g = c.getContext('2d')!;
  g.filter = 'blur(9px)';
  g.fillStyle = '#fff';
  g.beginPath();
  g.roundRect(20, 20, 88, 152, 10);
  g.fill();
  return new THREE.CanvasTexture(c);
}

export class Hand3D {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 10, 10000);
  private geo = new THREE.PlaneGeometry(1, 1.6);
  private haloGeo = new THREE.PlaneGeometry(128 / 88, (192 / 152) * 1.6);
  private haloMap = haloTexture();
  private backMat: THREE.MeshBasicMaterial;
  private held = new Map<Card, Held>();
  private still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private w = 0;
  private h = 0;
  private dirty = true;
  private pointer = new THREE.Vector2();

  constructor(
    private canvas: HTMLCanvasElement,
    private spots: () => readonly HandSpot[] | null,
    private front: (c: Card) => Promise<THREE.Texture>,
    back: THREE.Texture,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setClearColor(0, 0);
    this.backMat = new THREE.MeshBasicMaterial({ map: back, transparent: true, depthTest: false, toneMapped: false });
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h, false);
    // One unit is one CSS pixel in the plane of the hand.
    this.camera.aspect = w / h;
    this.camera.position.z = h / 2 / Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  private add(spot: HandSpot, i: number): Held {
    const mesh = new THREE.Group();
    const mat = { transparent: true, depthTest: false, toneMapped: false };
    const face = new THREE.MeshBasicMaterial({ ...mat, visible: false });
    const halo = new THREE.MeshBasicMaterial({ ...mat, map: this.haloMap, color: SHADOW, opacity: 0.5 });
    const front = new THREE.Mesh(this.geo, face);
    const back = new THREE.Mesh(this.geo, this.backMat);
    back.rotation.y = Math.PI;
    mesh.add(new THREE.Mesh(this.haloGeo, halo), front, back);
    this.scene.add(mesh);
    void this.front(spot.card).then(t => {
      face.map = t;
      face.visible = true;
      face.needsUpdate = true;
      this.dirty = true;
    });
    const o: Held = {
      mesh,
      face,
      halo,
      x: spot.x,
      y: this.still ? spot.y : spot.y + spot.w * 0.9,
      w: spot.w,
      roll: spot.roll,
      flip: this.still ? 0 : Math.PI,
      delay: this.still ? 0 : i * 0.035,
      swing: new THREE.Vector2(),
      spot,
      leaving: null,
    };
    this.held.set(spot.card, o);
    return o;
  }

  private drop(c: Card): void {
    const o = this.held.get(c);
    if (!o) return;
    this.scene.remove(o.mesh);
    o.face.dispose();
    o.halo.dispose();
    this.held.delete(c);
    this.dirty = true;
  }

  /** Takes a card out of the hand and tells where it was, or null if it was not shown here. */
  take(c: Card): HandPose | null {
    const o = this.held.get(c);
    if (!o) return null;
    this.drop(c);
    return { x: o.x, y: o.y, w: o.w, roll: o.roll };
  }

  /** Follows the DOM hand; `mouse` (−0.5…0.5) tips the cards a little towards the pointer. */
  update(dt: number, mouse: THREE.Vector2): void {
    const spots = this.spots() ?? [];
    const seen = new Set<Card>();
    spots.forEach((s, i) => {
      seen.add(s.card);
      const o = this.held.get(s.card) ?? this.add(s, i);
      o.spot = s;
      o.leaving = null;
    });
    if (mouse.distanceToSquared(this.pointer) > 1e-6) {
      this.pointer.copy(mouse);
      this.dirty = true;
    }
    const k = this.still ? 1 : 1 - Math.exp(-dt * 26);
    const mid = (spots.length - 1) / 2;
    for (const [card, o] of [...this.held]) {
      if (!seen.has(card)) {
        // Gone from the DOM hand: wait a moment for the played card to take over from here.
        o.leaving = (o.leaving ?? 0.2) - dt;
        if (o.leaving <= 0) this.drop(card);
        continue;
      }
      if (o.delay > 0) {
        o.delay -= dt;
        o.mesh.visible = false;
        this.dirty = true;
        continue;
      }
      o.mesh.visible = true;
      const s = o.spot;
      const dx = (s.x - o.x) * k;
      const dy = (s.y - o.y) * k;
      const before = o.swing.length() + o.flip;
      o.x += dx;
      o.y += dy;
      o.w += (s.w - o.w) * k;
      o.roll += (s.roll - o.roll) * k;
      if (!this.still) {
        const lean = (v: number) => THREE.MathUtils.clamp(v / 45, -0.5, 0.5);
        o.swing.lerp(new THREE.Vector2(lean(dx), lean(dy)), 1 - Math.exp(-dt * 12));
        o.flip = o.flip < 0.004 ? 0 : o.flip * Math.exp(-dt * 11);
      }
      const i = spots.indexOf(s);
      const m = o.mesh;
      m.position.set(o.x - this.w / 2, this.h / 2 - o.y, 0);
      m.scale.setScalar(o.w);
      // Held like a fan: tipped back, the outer cards turned away a little.
      const tilt = this.still ? 0 : 1;
      m.rotation.set(
        tilt * (-0.1 - this.pointer.y * 0.16) + o.swing.y,
        tilt * ((i - mid) * -0.035 + this.pointer.x * 0.22) + o.swing.x + o.flip,
        -o.roll,
        'ZXY',
      );
      const order = (s.top ? 1000 : 0) + i * 3;
      const [halo, front, back] = m.children as [THREE.Mesh, THREE.Mesh, THREE.Mesh];
      const faceUp = o.flip < Math.PI / 2;
      halo.renderOrder = order;
      front.renderOrder = back.renderOrder = order + 1;
      front.visible = faceUp;
      back.visible = !faceUp;
      halo.position.set(0, s.glow ? 0 : -0.03, 0);
      o.halo.color.copy(s.glow ? GLOW : SHADOW);
      o.halo.opacity = s.glow ? 0.95 : 0.5;
      const shade = s.dim ? DIM : FACE;
      const look = shade.getHex() ^ (s.glow ? 1 : 0) ^ (order << 1);
      if (
        m.userData.look !== look ||
        Math.abs(dx) + Math.abs(dy) > 0.02 ||
        Math.abs(s.roll - o.roll) > 0.0005 ||
        Math.abs(s.w - o.w) > 0.02 ||
        before > 0.002
      )
        this.dirty = true;
      m.userData.look = look;
      o.face.color.copy(shade);
    }
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    for (const c of [...this.held.keys()]) this.drop(c);
    this.geo.dispose();
    this.haloGeo.dispose();
    this.haloMap.dispose();
    this.backMat.dispose();
    this.renderer.dispose();
    this.canvas.remove();
  }
}
