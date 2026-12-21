import * as THREE from 'three';
import type { Card, Seat } from '../engine';
import { BACK, CARD_DEFS, cardSVG } from '../art/cards';
import type { Sound } from './api';
import { type Tweens, easeIn, easeInOut, easeOut } from './tween';

/**
 * Cards on the 3D table: textures drawn from the same SVG art as the 2D table, and the choreography for
 * dealing, playing and collecting tricks. Seat 0's hand is drawn by `hand.ts`; its cards only appear
 * here once they are played.
 */

export const TABLE_TOP = 0.781;
const W = 0.12;
const H = W * 1.6;
const LIFT = 0.0012;
const FACE_TINT = '#f4ede2';
const BACK_TINT = '#d9cfbd';
/** Played cards are shown bigger and tilted up towards the viewer, so the trick reads at a glance. */
const TRICK_SCALE = 1.35;
/** How far a played card leans up from the table towards the player's low, seated camera. */
const TRICK_TILT = 0.95;
/**
 * Where each seat's card lands in the trick (x, z): a cross, each card towards the one who played it,
 * spread wide enough that, leaning up, the cards in front hide no more than the foot of those behind.
 */
const TRICK_AT: readonly [number, number][] = [
  [0, 0.22],
  [-0.25, 0.0],
  [0, -0.24],
  [0.25, 0.0],
];

/** A rounded rectangle the size of a card, a little bigger: the dark edge that sets a card off the wood. */
function edgeGeometry(): THREE.ShapeGeometry {
  const w = W * 1.04;
  const h = H * 1.026;
  const r = W * 0.09;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -h / 2);
  s.lineTo(w / 2 - r, -h / 2);
  s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  s.lineTo(w / 2, h / 2 - r);
  s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  s.lineTo(-w / 2 + r, h / 2);
  s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  s.lineTo(-w / 2, -h / 2 + r);
  s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  return new THREE.ShapeGeometry(s, 4);
}

/** The warm glow under the card just played. */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(64, 64, 10, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,214,140,0.9)');
  grad.addColorStop(0.45, 'rgba(255,180,90,0.45)');
  grad.addColorStop(1, 'rgba(255,150,60,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Direction from the table centre towards each seat, and the yaw that turns a card to face that seat. */
const DIR: readonly THREE.Vector3[] = [
  new THREE.Vector3(0, 0, 1),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3(0, 0, -1),
  new THREE.Vector3(1, 0, 0),
];
const YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2];
/** To the player's right, seen from the seat (facing the table centre). */
const RIGHT = DIR.map(d => new THREE.Vector3(d.z, 0, -d.x));

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export async function svgTexture(svg: string, w = 512): Promise<THREE.Texture> {
  const body = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
  const h = Math.round(w * 1.6);
  const full = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 160" width="${w}" height="${h}"><defs>${CARD_DEFS}</defs>${body}</svg>`;
  const img = new Image();
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(full);
  await img.decode();
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  c.getContext('2d')!.drawImage(img, 0, 0, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/**
 * A card in an opponent's hand: the fan stands upright between the figure's hands, its faces turned to the
 * figure and tipped back so they can be read from above, the backs towards the rest of the table. It is
 * spread around a point below the cards, like a fan held at the bottom.
 */
function heldSpot(s: Seat, off: number): [THREE.Vector3, THREE.Quaternion] {
  const TIP = 0.42;
  const roll = -off * 0.13;
  // The pivot: just in front of the hands, a little towards the figure's left hand.
  const pivot = DIR[s]!.clone().multiplyScalar(0.6).addScaledVector(RIGHT[s]!, -0.04);
  pivot.y = TABLE_TOP + 0.05;
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-TIP, YAW[s]!, roll, 'YXZ'));
  // From the pivot up along the card's own (rolled, tipped) up axis to its centre; each card a hair
  // further back so they don't fight in depth.
  const p = pivot
    .addScaledVector(new THREE.Vector3(0, 1, 0).applyQuaternion(q), H * 0.42)
    .addScaledVector(new THREE.Vector3(0, 0, 1).applyQuaternion(q), off * 0.0012);
  return [p, q];
}

/** Flat orientation on the table: face up or down, turned towards `yaw`. */
function flat(yaw: number, faceUp: boolean): THREE.Quaternion {
  const e = new THREE.Euler(faceUp ? -Math.PI / 2 : Math.PI / 2, yaw, 0, 'YXZ');
  return new THREE.Quaternion().setFromEuler(e);
}

/** A card somewhere in the room: its centre, orientation and width. */
export interface CardPose {
  pos: THREE.Vector3;
  q: THREE.Quaternion;
  width: number;
}

interface CardObj {
  group: THREE.Group;
  front: THREE.Mesh;
  card: Card | null;
}

export class CardTable {
  readonly root = new THREE.Group();
  private fronts = new Map<Card, Promise<THREE.Texture>>();
  private back!: THREE.Texture;
  private geo = new THREE.PlaneGeometry(W, H);
  private edgeGeo = edgeGeometry();
  private edgeMat = new THREE.MeshBasicMaterial({ color: '#2a1a0e', side: THREE.DoubleSide, toneMapped: false });
  private glow = new THREE.Mesh(
    new THREE.PlaneGeometry(W * TRICK_SCALE * 2.6, H * TRICK_SCALE * 2.0),
    new THREE.MeshBasicMaterial({
      map: glowTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  private backMat!: THREE.Material;
  private blank = new THREE.MeshStandardMaterial({ color: '#f3ead6', roughness: 0.6 });
  private fans: CardObj[][] = [[], [], [], []];
  private trick: CardObj[] = [];
  private piles: CardObj[][] = [[], [], [], []];
  private layer = 0;

  constructor(
    private tw: Tweens,
    private speed: () => number,
    private sound: (s: Sound) => void,
    private onImpact: (strength: number) => void,
  ) {
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.renderOrder = 1;
    this.glow.visible = false;
    this.root.add(this.glow);
  }

  async init(): Promise<void> {
    this.back = await svgTexture(BACK);
    this.backMat = this.faceMaterial(this.back, BACK_TINT);
  }

  /**
   * Card faces are unlit: they always show the art in its own colours, never blown out by the lamp right
   * above the trick, and they stay below the bloom threshold. A slight warm tint fits them into the room.
   */
  private faceMaterial(map: THREE.Texture, tint: string): THREE.Material {
    // Not tone mapped either: the art keeps its true whites and reds.
    return new THREE.MeshBasicMaterial({ map, color: tint, alphaTest: 0.5, toneMapped: false });
  }

  /** Draws every front in the background so a played card never waits. */
  preload(cards: readonly Card[]): void {
    for (const c of cards) void this.front(c);
  }

  /** The back, for the player's own hand (see `hand.ts`). */
  get backTexture(): THREE.Texture {
    return this.back;
  }

  front(c: Card): Promise<THREE.Texture> {
    let t = this.fronts.get(c);
    if (!t) {
      t = svgTexture(cardSVG(c));
      this.fronts.set(c, t);
    }
    return t;
  }

  private make(): CardObj {
    const group = new THREE.Group();
    const front = new THREE.Mesh(this.geo, this.blank);
    const back = new THREE.Mesh(this.geo, this.backMat);
    const edge = new THREE.Mesh(this.edgeGeo, this.edgeMat);
    front.position.z = 0.0004;
    back.position.z = -0.0004;
    back.rotation.y = Math.PI;
    edge.castShadow = true;
    group.add(edge);
    for (const m of [front, back]) {
      m.castShadow = true;
      m.receiveShadow = true;
      group.add(m);
    }
    this.root.add(group);
    return { group, front, card: null };
  }

  private async reveal(o: CardObj, c: Card): Promise<void> {
    o.card = c;
    const map = await this.front(c);
    o.front.material = this.faceMaterial(map, FACE_TINT);
  }

  private ms(n: number): number {
    return n * this.speed();
  }

  /** Flies a card along an arc to a position and orientation. */
  private fly(
    o: CardObj,
    to: THREE.Vector3,
    q: THREE.Quaternion,
    dur: number,
    arc = 0.12,
    ease = easeOut,
    scale = 1,
  ): Promise<void> {
    const p0 = o.group.position.clone();
    const q0 = o.group.quaternion.clone();
    const s0 = o.group.scale.x;
    return this.tw.add(
      this.ms(dur),
      k => {
        o.group.position.lerpVectors(p0, to, k);
        o.group.position.y += Math.sin(Math.PI * k) * arc;
        o.group.quaternion.slerpQuaternions(q0, q, k);
        o.group.scale.setScalar(s0 + (scale - s0) * k);
      },
      ease,
    );
  }

  private remove(o: CardObj): void {
    this.root.remove(o.group);
    if (o.front.material !== this.blank) (o.front.material as THREE.Material).dispose();
    // Shared textures stay cached; only the per-card material goes.
  }

  // ---- layout -------------------------------------------------------------------------------------

  private fanSpot(s: Seat, i: number, n: number): [THREE.Vector3, THREE.Quaternion] {
    const off = i - (n - 1) / 2;
    if (s !== 0) return heldSpot(s, off);
    const p = DIR[s]!.clone()
      .multiplyScalar(0.5 - Math.abs(off) * 0.004)
      .addScaledVector(RIGHT[s]!, -off * 0.045);
    p.y = TABLE_TOP + LIFT * (i + 1);
    return [p, flat(YAW[s]! + off * 0.07, false)];
  }

  private layoutFan(s: Seat, dur = 160): Promise<void> {
    const fan = this.fans[s]!;
    return Promise.all(
      fan.map((o, i) => {
        const [p, q] = this.fanSpot(s, i, fan.length);
        return this.fly(o, p, q, dur, 0.01);
      }),
    ).then(() => {});
  }

  private trickSpot(s: Seat): [THREE.Vector3, THREE.Quaternion] {
    const [x, z] = TRICK_AT[s]!;
    const h = H * TRICK_SCALE;
    // Upright for the viewer and tilted up towards them, the bottom edge resting on the table.
    const p = new THREE.Vector3(x + rand(-0.01, 0.01), 0, z + rand(-0.01, 0.01));
    p.y = TABLE_TOP + (Math.sin(TRICK_TILT) * h) / 2 + LIFT * (2 + ++this.layer);
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-Math.PI / 2 + TRICK_TILT, rand(-0.06, 0.06), 0, 'YXZ'),
    );
    return [p, q];
  }

  /** The newest card glows warm and the others step back a little. */
  private spotlight(): void {
    const n = this.trick.length;
    this.trick.forEach((o, i) => {
      const m = o.front.material as THREE.MeshBasicMaterial;
      if (m.isMeshBasicMaterial && m.map) m.color.set(i === n - 1 ? FACE_TINT : '#bfb6a8');
    });
    const last = this.trick[n - 1];
    if (!last) {
      this.glow.visible = false;
      return;
    }
    this.glow.visible = true;
    this.glow.position.set(last.group.position.x, TABLE_TOP + 0.0008, last.group.position.z);
    const mat = this.glow.material as THREE.MeshBasicMaterial;
    void this.tw.add(this.ms(260), k => (mat.opacity = 0.85 * k), easeOut);
  }

  private pileSpot(s: Seat, i: number): [THREE.Vector3, THREE.Quaternion] {
    const p = DIR[s]!.clone().multiplyScalar(0.42).addScaledVector(RIGHT[s]!, -0.32);
    p.y = TABLE_TOP + LIFT * (i + 1);
    return [p, flat(YAW[s]! + 0.5 + (i % 4) * 0.05 + Math.floor(i / 4) * 0.12, false)];
  }

  /** Where seat 0's cards come from: just below the camera. */
  private handSpot(): [THREE.Vector3, THREE.Quaternion] {
    return [new THREE.Vector3(0, 1.12, 0.95), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, 0, 0))];
  }

  // ---- choreography -------------------------------------------------------------------------------

  /** How many cards each seat holds. */
  get fanSizes(): number[] {
    return this.fans.map(f => f.length);
  }

  clear(): void {
    for (const o of [...this.fans.flat(), ...this.trick, ...this.piles.flat()]) this.remove(o);
    this.fans = [[], [], [], []];
    this.piles = [[], [], [], []];
    this.trick = [];
    this.layer = 0;
    this.glow.visible = false;
  }

  async deal(order: readonly Seat[], perPacket: number, pass: 0 | 1): Promise<void> {
    if (pass === 0) this.clear();
    const dealer = ((order[0]! + 3) % 4) as Seat;
    const deck = DIR[dealer]!.clone().multiplyScalar(0.34);
    deck.y = TABLE_TOP + 0.03;
    const jobs: Promise<void>[] = [];
    let d = 0;
    for (const s of order) {
      for (let j = 0; j < perPacket; j++) {
        const o = this.make();
        o.group.position.copy(deck);
        o.group.quaternion.copy(flat(YAW[dealer]!, false));
        o.group.visible = false;
        const delay = this.ms(d);
        if (s === 0) {
          const [p, q] = this.handSpot();
          jobs.push(
            this.tw.wait(delay).then(async () => {
              o.group.visible = true;
              await this.fly(o, p, q, 220, 0.06, easeIn);
              this.remove(o);
            }),
          );
        } else {
          const fan = this.fans[s]!;
          fan.push(o);
          const i = fan.length - 1;
          const total = pass === 0 ? perPacket : perPacket * 2;
          jobs.push(
            this.tw.wait(delay).then(() => {
              o.group.visible = true;
              const [p, q] = this.fanSpot(s, i, total);
              return this.fly(o, p, q, 230, 0.07);
            }),
          );
        }
        d += 24;
      }
      jobs.push(this.tw.wait(this.ms(d)).then(() => this.sound('karte')));
      d += 35;
    }
    await Promise.all(jobs);
    await Promise.all(([1, 2, 3] as const).map(s => this.layoutFan(s, 100)));
  }

  /** `from`: where the player's own card leaves the hand, asked for at the moment it takes off. */
  async play(s: Seat, c: Card, slam: boolean, from?: () => CardPose | null): Promise<void> {
    let o: CardObj;
    if (s === 0) {
      o = this.make();
      const [p, q] = this.handSpot();
      o.group.position.copy(p);
      o.group.quaternion.copy(q);
    } else {
      const fan = this.fans[s]!;
      o = fan.pop() ?? this.make();
      void this.layoutFan(s);
      o.group.position.y += 0.02;
    }
    if (s === 0) o.group.visible = false;
    await this.reveal(o, c);
    const start = from?.();
    if (start) {
      o.group.position.copy(start.pos);
      o.group.quaternion.copy(start.q);
      o.group.scale.setScalar(start.width / W);
    }
    o.group.visible = true;
    const [p, q] = this.trickSpot(s);
    this.trick.push(o);
    if (slam) {
      const hover = p.clone();
      hover.y += 0.16;
      await this.fly(o, hover, q, 170, 0.05, easeOut, TRICK_SCALE);
      await this.fly(o, p, q, 70, 0, easeIn, TRICK_SCALE);
      this.sound('knall');
      this.onImpact(1);
    } else {
      await this.fly(o, p, q, 230, s === 0 ? 0.03 : 0.07, easeOut, TRICK_SCALE);
      this.sound('karte');
      this.onImpact(0.15);
    }
    this.spotlight();
  }

  async collect(w: Seat): Promise<void> {
    const cards = this.trick;
    this.trick = [];
    this.layer = 0;
    this.glow.visible = false;
    for (const o of cards) (o.front.material as THREE.MeshBasicMaterial).color?.set(FACE_TINT);
    const mid = new THREE.Vector3(0, TABLE_TOP + 0.01, 0).addScaledVector(DIR[w]!, 0.08);
    await Promise.all(
      cards.map((o, i) => {
        const p = mid.clone();
        p.y += i * LIFT;
        return this.fly(o, p, flat(YAW[w]!, true), 130, 0.0, easeInOut);
      }),
    );
    this.sound('stich');
    const pile = this.piles[w]!;
    await Promise.all(
      cards.map((o, i) => {
        const [p, q] = this.pileSpot(w, pile.length + i);
        return this.fly(o, p, q, 250, 0.04, easeInOut, 1);
      }),
    );
    pile.push(...cards);
  }

  sync(backs: readonly number[], trick: readonly { seat: Seat; card: Card }[]): void {
    this.clear();
    for (const s of [1, 2, 3] as const) {
      const n = backs[s] ?? 0;
      for (let i = 0; i < n; i++) {
        const o = this.make();
        const [p, q] = this.fanSpot(s, i, n);
        o.group.position.copy(p);
        o.group.quaternion.copy(q);
        this.fans[s]!.push(o);
      }
    }
    for (const { seat, card } of trick) {
      const o = this.make();
      const [p, q] = this.trickSpot(seat);
      o.group.position.copy(p);
      o.group.quaternion.copy(q);
      o.group.scale.setScalar(TRICK_SCALE);
      this.trick.push(o);
      void this.reveal(o, card).then(() => this.spotlight());
    }
  }
}
