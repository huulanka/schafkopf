import * as THREE from 'three';
import type { Mood } from '../../characters/types';
import type { Gesture } from '../api';
import { HAND_REST, type Rig, type Side, reach, sit } from './body';
import { MOUTH, type MouthShape } from './head';

/**
 * Procedural animation for a seated figure – no clips. Every frame the pose is rebuilt from a few layers:
 * breathing and a slow sway, blinking, a look towards whatever matters, the hands resting on the table or
 * following a gesture (two-bone IK), and the face following the mood. All positions are in the figure's own
 * space: +z towards the table, the table edge at z ≈ 0.25, the top at y = 0.78.
 */

const TABLE_Y = 0.8;
const REST = HAND_REST;
const MUG = new THREE.Vector3(-0.38, TABLE_Y + 0.12, 0.4);
const MOUTH_AT = new THREE.Vector3(-0.04, 1.13, 0.16);

interface Pose {
  hand: Partial<Record<Side, THREE.Vector3>>;
  /** Forward lean of the upper body, radians. */
  lean: number;
  /** Extra head pitch (positive looks down). */
  nod: number;
  /** Weight 0…1 of this pose over the rest pose. */
  w: number;
  mouth?: Partial<Record<MouthShape, number>>;
}

type Track = (k: number) => Omit<Pose, 'w'>;

const lerpV = (a: THREE.Vector3, b: THREE.Vector3, t: number) => a.clone().lerp(b, t);
const bump = (k: number, a: number, b: number) => THREE.MathUtils.smoothstep(k, a, b);
const env = (k: number, inT: number, outT: number) => bump(k, 0, inT) * (1 - bump(k, 1 - outT, 1));

/** Gesture tracks: `k` runs 0…1 over the gesture's duration. */
const TRACKS: Record<Gesture, { dur: number; track: Track }> = {
  play: {
    dur: 0.75,
    track: k => {
      const reach = new THREE.Vector3(-0.04, TABLE_Y + 0.03, 0.62);
      const lift = new THREE.Vector3(-0.1, TABLE_Y + 0.14, 0.45);
      const p =
        k < 0.45
          ? lerpV(REST.R, lift, bump(k, 0, 0.25)).lerp(reach, bump(k, 0.2, 0.45))
          : lerpV(reach, REST.R, bump(k, 0.55, 1));
      return { hand: { R: p }, lean: 0.25 * env(k, 0.35, 0.4), nod: 0.25 * env(k, 0.3, 0.4) };
    },
  },
  slam: {
    dur: 0.9,
    track: k => {
      const up = new THREE.Vector3(-0.14, 1.28, 0.18);
      const down = new THREE.Vector3(-0.08, TABLE_Y + 0.04, 0.46);
      const p =
        k < 0.4
          ? lerpV(REST.R, up, bump(k, 0, 0.4))
          : k < 0.5
            ? lerpV(up, down, (k - 0.4) / 0.1)
            : lerpV(down, REST.R, bump(k, 0.65, 1));
      return {
        hand: { R: p },
        lean: (k < 0.4 ? -0.08 * bump(k, 0, 0.4) : 0.3 * (1 - bump(k, 0.5, 1))) * env(k, 0.1, 0.3),
        nod: 0.15 * env(k, 0.4, 0.4),
        mouth: { frown: env(k, 0.2, 0.3), open: 0.5 * env(k, 0.35, 0.3) },
      };
    },
  },
  wave: {
    dur: 1.5,
    track: k => {
      const w = Math.sin(k * Math.PI * 6) * 0.08;
      return {
        hand: { R: new THREE.Vector3(-0.28 + w, 1.32, 0.12) },
        lean: -0.05,
        nod: -0.1,
        mouth: { smile: 1, open: 0.3 },
      };
    },
  },
  hit: {
    dur: 0.8,
    track: k => ({
      hand: {
        L: lerpV(REST.L, new THREE.Vector3(0.2, 1.0, 0.3), env(k, 0.2, 0.6)),
        R: lerpV(REST.R, new THREE.Vector3(-0.2, 1.0, 0.3), env(k, 0.2, 0.6)),
      },
      lean: -0.2 * env(k, 0.15, 0.6),
      nod: -0.2 * env(k, 0.15, 0.6),
      mouth: { wide: env(k, 0.1, 0.5) },
    }),
  },
  drink: {
    dur: 2.4,
    track: k => {
      const p =
        k < 0.3
          ? lerpV(REST.R, MUG, bump(k, 0, 0.3))
          : k < 0.75
            ? lerpV(MUG, MOUTH_AT, bump(k, 0.3, 0.5))
            : lerpV(MOUTH_AT, REST.R, bump(k, 0.75, 1));
      return { hand: { R: p }, lean: 0.05, nod: -0.35 * env(k, 0.45, 0.35), mouth: { open: 0.4 * env(k, 0.45, 0.3) } };
    },
  },
  cheer: {
    dur: 1.4,
    track: k => {
      const w = Math.sin(k * Math.PI * 4) * 0.04;
      return {
        hand: { L: new THREE.Vector3(0.24, 1.42 + w, 0.1), R: new THREE.Vector3(-0.24, 1.42 - w, 0.1) },
        lean: -0.12,
        nod: -0.2,
        mouth: { smile: 1, open: 0.8 },
      };
    },
  },
};

const MOODS: Record<
  Mood,
  {
    mouth: Partial<Record<MouthShape, number>>;
    brow: [number, number];
    tilt: [number, number];
    /** Upper lids (positive heavier, negative wider) and lower lids (raised by a squint). */
    lid: number;
    squint: number;
  }
> = {
  // brow: lift of [left, right] in metres; tilt: inner-end rotation of [left, right].
  neutral: { mouth: { smile: 0.2 }, brow: [0.002, 0.002], tilt: [-0.12, -0.12], lid: 0, squint: 0.1 },
  happy: { mouth: { smile: 1, open: 0.3 }, brow: [0.01, 0.01], tilt: [-0.15, -0.15], lid: 0.12, squint: 0.7 },
  angry: { mouth: { frown: 1 }, brow: [-0.012, -0.012], tilt: [0.6, 0.6], lid: 0.3, squint: 0.35 },
  shocked: { mouth: { open: 0.75, wide: 0.5 }, brow: [0.026, 0.026], tilt: [-0.22, -0.22], lid: -0.3, squint: -0.15 },
  smug: { mouth: { smirk: 1 }, brow: [0.02, -0.006], tilt: [-0.15, 0.32], lid: 0.42, squint: 0.25 },
};

export class Animator {
  private t = Math.random() * 100;
  private rate = 0.85 + Math.random() * 0.3;
  private blinkAt = 1 + Math.random() * 3;
  private blink = 0;
  private gestures: { g: Gesture; t0: number; dur: number }[] = [];
  private moodNow: Mood = 'neutral';
  private moodUntil = Infinity;
  private mouthW = MOUTH.map(() => 0);
  private browL = 0;
  private browR = 0;
  private tiltL = 0;
  private tiltR = 0;
  private lidW = 0;
  private squintW = 0;
  /** Where the eyes dart to (yaw, pitch), and when they move next. */
  private gaze = new THREE.Vector2();
  private gazeNow = new THREE.Vector2();
  private gazeAt = 0;
  private yaw = 0;
  private pitch = 0;
  private look: THREE.Vector3 | null = null;
  private talkUntil = 0;
  private lean = 0;
  private nod = 0;
  private hands: Record<Side, THREE.Vector3> = { L: REST.L.clone(), R: REST.R.clone() };

  constructor(private rig: Rig) {
    sit(rig);
  }

  gesture(g: Gesture): void {
    const tr = TRACKS[g];
    // A new gesture of the same arm replaces the old one.
    this.gestures = this.gestures.filter(x => x.g !== g);
    this.gestures.push({ g, t0: this.t, dur: tr.dur });
  }

  /** Shows a mood; `hold` seconds, then back to neutral (default: until changed). */
  mood(m: Mood, hold = Infinity): void {
    this.moodNow = m;
    this.moodUntil = this.t + hold;
  }

  /** Where to look, in world space; null looks at the table. */
  lookAt(p: THREE.Vector3 | null): void {
    this.look = p ? p.clone() : null;
  }

  /** Moves the lips for `sec` seconds. */
  talk(sec: number): void {
    this.talkUntil = this.t + sec;
  }

  get busy(): boolean {
    return this.gestures.length > 0;
  }

  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    const r = this.rig;
    const ease = (k: number) => 1 - Math.exp(-dt * k);

    // ---- gestures: blend their poses over the rest pose ----
    const want: Record<Side, THREE.Vector3> = { L: REST.L.clone(), R: REST.R.clone() };
    let lean = 0;
    let nod = 0;
    const mouthAdd: Partial<Record<MouthShape, number>> = {};
    this.gestures = this.gestures.filter(x => t - x.t0 < x.dur);
    for (const x of this.gestures) {
      const k = (t - x.t0) / x.dur;
      const p = TRACKS[x.g].track(k);
      const w = env(k, 0.08, 0.1);
      for (const s of ['L', 'R'] as const) if (p.hand[s]) want[s].lerp(p.hand[s]!, w);
      lean += p.lean;
      nod += p.nod;
      for (const [m, v] of Object.entries(p.mouth ?? {}))
        mouthAdd[m as MouthShape] = Math.max(mouthAdd[m as MouthShape] ?? 0, v * w);
    }
    // Hands follow quickly during gestures, softly at rest; resting hands drift a little.
    const fast = this.gestures.length ? 30 : 6;
    for (const s of ['L', 'R'] as const) {
      if (!this.gestures.length)
        want[s].add(
          new THREE.Vector3(
            Math.sin(t * 0.4 + (s === 'L' ? 0 : 2)) * 0.015,
            0,
            Math.sin(t * 0.3 + (s === 'L' ? 1 : 3)) * 0.02,
          ),
        );
      this.hands[s].lerp(want[s], ease(fast));
    }
    this.lean += (lean - this.lean) * ease(10);
    this.nod += (nod - this.nod) * ease(10);

    // ---- body: breathing and a slow sway ----
    const breath = Math.sin(t * 1.5 * this.rate);
    r.spine.rotation.set(
      0.06 + this.lean * 0.5 + breath * 0.008,
      Math.sin(t * 0.23) * 0.03,
      Math.sin(t * 0.31) * 0.015,
    );
    r.chest.rotation.set(this.lean * 0.5 + breath * 0.012, 0, 0);
    r.chest.scale.set(1 + breath * 0.008, 1, 1 + breath * 0.012);

    // ---- head: look at the target within what a neck can do ----
    r.root.updateMatrixWorld(true);
    let yaw = 0;
    let pitch = 0.18;
    if (this.look) {
      const local = r.neck.parent!.worldToLocal(this.look.clone());
      const from = r.neck.position.clone().add(new THREE.Vector3(0, 0.15, 0));
      const d = local.sub(from);
      yaw = THREE.MathUtils.clamp(Math.atan2(d.x, d.z), -0.9, 0.9);
      pitch = THREE.MathUtils.clamp(-Math.atan2(d.y, Math.hypot(d.x, d.z)), -0.35, 0.45);
    }
    this.yaw += (yaw - this.yaw) * ease(4);
    this.pitch += (pitch - this.pitch) * ease(4);
    r.neck.rotation.set(this.pitch * 0.4 + this.nod * 0.5, this.yaw * 0.4, 0);
    r.head.rotation.set(this.pitch * 0.6 + this.nod * 0.5, this.yaw * 0.6, Math.sin(t * 0.37) * 0.03);
    // Eyes: quick darts between still moments, a little ahead of the head when it turns.
    if (t > this.gazeAt) {
      this.gaze.set((Math.random() - 0.5) * 0.22, (Math.random() - 0.5) * 0.1);
      this.gazeAt = t + 0.6 + Math.random() * 2.4;
    }
    this.gazeNow.lerp(this.gaze, ease(28));
    const lead = (yaw - this.yaw) * 0.5;
    for (const e of r.face.eyes) e.rotation.set(this.gazeNow.y, this.gazeNow.x + lead, 0);

    // ---- arms: two-bone IK to the hand targets ----
    r.root.updateMatrixWorld(true);
    for (const s of ['L', 'R'] as const) reach(r, s, this.hands[s]);

    // ---- face: blink, mood, talk ----
    if (t > this.blinkAt) {
      this.blink = 1;
      this.blinkAt = t + 2 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt * 7);
    const lid = this.blink > 0 ? Math.sin(this.blink * Math.PI) : 0;
    if (t > this.moodUntil) this.mood('neutral');
    const m = MOODS[this.moodNow];
    this.lidW += (m.lid - this.lidW) * ease(10);
    this.squintW += (m.squint - this.squintW) * ease(10);
    // The upper lid follows the gaze up and down a little, as real lids do.
    const open = this.lidW - this.gazeNow.y * 0.6;
    for (const l of r.face.lids) l.rotation.x = open + (r.face.lidClosed - open) * lid;
    for (const l of r.face.lower) l.rotation.x = -this.squintW * 0.5;

    const talking = t < this.talkUntil ? Math.max(0, Math.sin(t * 17) * 0.5 + Math.sin(t * 7.3) * 0.3) : 0;
    const infl = r.face.mouth.morphTargetInfluences!;
    MOUTH.forEach((k, i) => {
      let v = Math.max(m.mouth[k] ?? 0, mouthAdd[k] ?? 0);
      if (k === 'open') v = Math.max(v, talking);
      this.mouthW[i]! += (v - this.mouthW[i]!) * ease(12);
      infl[i] = this.mouthW[i]!;
    });
    this.browL += (m.brow[0] - this.browL) * ease(10);
    this.browR += (m.brow[1] - this.browR) * ease(10);
    this.tiltL += (m.tilt[0] - this.tiltL) * ease(10);
    this.tiltR += (m.tilt[1] - this.tiltR) * ease(10);
    // Faces are mirrored: brows[0] is on the figure's right (-x), brows[1] on its left.
    const [bR, bL] = r.face.brows;
    bR!.position.y = r.face.browY + this.browR;
    bL!.position.y = r.face.browY + this.browL;
    // Positive tilt lowers the inner end (a frown).
    bR!.rotation.z = -this.tiltR;
    bL!.rotation.z = this.tiltL;
  }
}
