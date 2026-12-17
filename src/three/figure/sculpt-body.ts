import * as THREE from 'three';
import type { Look } from '../../characters/types';
import { PAL } from '../gen/palette';
import { type Paint, type PrimOptions, Sculpt, type V3, paint } from '../gen/sdf';
import { isWoman } from './sculpt-head';

/**
 * The clothed body of an Original as one sculpt, in its seated bind pose: pelvis, belly, chest and
 * shoulders blend into each other; sleeves and trouser legs follow the bones; folds gather at the elbows,
 * the waist and the lap; collars, lapels, pockets and seams are sculpted or painted in. Every primitive
 * names the bone that carries it, so the mesh can be skinned. Hands are sculpted on their own (`planHand`).
 */

/** Bone order of the skinned body. */
export const BONES = [
  'hips',
  'spine',
  'chest',
  'neck',
  'upperArm.L',
  'foreArm.L',
  'upperArm.R',
  'foreArm.R',
  'thigh.L',
  'shin.L',
  'thigh.R',
  'shin.R',
] as const;
export type BoneName = (typeof BONES)[number];
const B = (n: BoneName) => BONES.indexOf(n);

/** Joint positions (figure space, bind pose). */
export interface Joints {
  hips: V3;
  chest: V3;
  neck: V3;
  shoulder: { L: V3; R: V3 };
  elbow: { L: V3; R: V3 };
  wrist: { L: V3; R: V3 };
  hip: { L: V3; R: V3 };
  knee: { L: V3; R: V3 };
  ankle: { L: V3; R: V3 };
}

/** The same paint, darker (seams, hems, pocket shadows). */
const shade = (p: Paint, f: number): Paint => [p[0] * f, p[1] * f, p[2] * f, p[3], p[4]];
/** A dirndl blouse: a cool, clean white, so under the warm lamp it still reads as cloth and not as skin. */
const BLOUSE = '#fbf9f4';
const sub = (a: V3, b: V3): [number, number, number] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const lerp = (a: V3, b: V3, t: number): V3 => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];
const add = (a: V3, x: number, y: number, z: number): V3 => [a[0] + x, a[1] + y, a[2] + z];

/**
 * Cloth folds along a limb from `a` to `b`: rings of creases where t (0 at a, 1 at b) is between `from` and
 * `to`, wavering around the limb so they never look machined. Coordinates are relative to `a` (round cones
 * are evaluated in that frame).
 */
function folds(a: V3, b: V3, from: number, to: number, count: number, amp: number) {
  const d = sub(b, a);
  const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  return (x: number, y: number, z: number) => {
    const t = (x * d[0] + y * d[1] + z * d[2]) / l2;
    if (t < from - 0.05 || t > to + 0.05) return 0;
    const w = Math.min(1, (t - from + 0.05) / 0.1, (to + 0.05 - t) / 0.1);
    const around = Math.atan2(x * d[2] - z * d[0], y) * 2;
    const k = ((t - from) / (to - from)) * count * Math.PI * 2 + Math.sin(around + t * 9) * 1.2;
    return -amp * w * Math.max(0, Math.sin(k)) ** 2;
  };
}

/** Horizontal creases (a belly under a belt, a waistcoat over a waist), with y relative to the centre. */
const creases =
  (amp: number, freq: number, wobble = 40) =>
  (x: number, y: number) =>
    -amp * Math.max(0, Math.sin(y * freq + Math.sin(x * wobble) * 0.8)) ** 3;

interface Dress {
  jacket: Paint;
  sleeve: Paint;
  /** Forearm (bare skin for the dirndl). */
  fore: Paint;
  trousers: Paint;
  socks: Paint | null;
  shoes: Paint;
  collar: Paint;
  /** A long garment covering the legs (dirndl skirt, soutane). */
  robe: Paint | null;
  waist: number;
  chest: number;
}

const cloth = (c: string) => paint(c, 0, 1);

function dress(l: Look): Dress {
  const woman = isWoman(l);
  const base = { waist: woman ? 0.115 : 0.14, chest: woman ? 0.13 : 0.155, socks: null, robe: null };
  switch (l.outfit) {
    case 'janker':
      return {
        ...base,
        jacket: cloth(l.outfitColor),
        sleeve: cloth(l.outfitColor),
        fore: cloth(l.outfitColor),
        trousers: cloth('#5a3e22'),
        socks: cloth('#d9d2c0'),
        shoes: paint('#2a1a10'),
        collar: cloth(PAL.linen),
      };
    case 'dirndl':
      return {
        ...base,
        jacket: cloth(l.outfitColor),
        sleeve: cloth(BLOUSE),
        fore: paint(l.skin, 1),
        trousers: cloth(l.outfitColor),
        shoes: paint('#2a1a10'),
        collar: cloth(BLOUSE),
        robe: cloth(l.outfitColor),
      };
    case 'anzug':
      return {
        ...base,
        jacket: cloth(l.outfitColor),
        sleeve: cloth(l.outfitColor),
        fore: cloth(l.outfitColor),
        trousers: cloth(l.outfitColor),
        shoes: paint('#151515'),
        collar: cloth('#f2efe8'),
      };
    case 'soutane':
      return {
        ...base,
        jacket: cloth('#1a1a20'),
        sleeve: cloth('#1a1a20'),
        fore: cloth('#1a1a20'),
        trousers: cloth('#1a1a20'),
        shoes: paint('#111111'),
        collar: cloth('#f3ede0'),
        robe: cloth('#1a1a20'),
      };
    case 'stallgwand':
      return {
        ...base,
        jacket: cloth('#4f6c8c'),
        sleeve: cloth('#4f6c8c'),
        fore: cloth('#4f6c8c'),
        trousers: cloth('#34465e'),
        shoes: paint('#3a2a1a'),
        collar: cloth(PAL.red),
      };
    case 'hoodie':
      return {
        ...base,
        jacket: cloth(l.outfitColor),
        sleeve: cloth(l.outfitColor),
        fore: cloth(l.outfitColor),
        trousers: cloth('#2c3e5c'),
        shoes: paint('#e8e4dc'),
        collar: cloth(l.outfitColor),
      };
  }
}

export function planBody(l: Look, j: Joints): Sculpt {
  const d = dress(l);
  const s = new Sculpt(d.jacket);
  const on = (bone: BoneName, o: PrimOptions = {}): PrimOptions => ({ ...o, bone: B(bone) });
  const woman = isWoman(l);
  const dirndl = l.outfit === 'dirndl';
  const hy = j.hips[1];
  const cz = j.chest[2];

  // ---- torso: pelvis, belly, ribcage, shoulders ----
  s.ellipsoid([0, hy - 0.01, -0.03], [0.17, 0.1, 0.14], on('hips', { k: 0.02, paint: d.trousers }));
  s.ellipsoid(
    [0, hy + 0.13, 0.0],
    [d.waist, 0.12, 0.12],
    on('spine', { k: 0.06, disp: creases(0.0025, 160), amp: 0.003 }),
  );
  // The ribcage. A man's is broad with a flat front (a rounded box); a woman's narrower and rounder.
  // A dirndl's blouse covers it: the bodice is painted on further down, with crisp edges.
  const upper = dirndl ? d.collar : undefined;
  if (woman)
    s.ellipsoid(
      [0, j.chest[1] + 0.03, cz],
      [d.chest, 0.14, 0.11],
      on('chest', {
        k: 0.06,
        paint: upper,
        // A blouse gathers in soft vertical folds; a plain bodice front stays smooth.
        disp: dirndl ? (x, y) => -0.0035 * Math.max(0, Math.sin(x * 90 + Math.sin(y * 40) * 0.8)) ** 2 : undefined,
        amp: dirndl ? 0.0035 : 0,
      }),
    );
  else {
    s.ellipsoid([0, j.chest[1] + 0.03, cz - 0.01], [d.chest, 0.15, 0.1], on('chest', { k: 0.06 }));
    s.box([0, j.chest[1] + 0.01, cz + 0.005], [d.chest - 0.03, 0.11, 0.075], 0.045, on('chest', { k: 0.05 }));
  }
  for (const side of ['L', 'R'] as const) {
    const sh = j.shoulder[side];
    const x = Math.sign(sh[0]);
    // The trapezius slope from the neck to the shoulder, and the round shoulder itself.
    s.cone(
      [x * 0.035, j.neck[1] + 0.005, cz - 0.012],
      [sh[0] - x * 0.035, sh[1] + 0.008, sh[2]],
      0.052,
      0.052,
      on('chest', { k: 0.05, paint: upper }),
    );
    s.sphere(add(sh, -x * 0.012, -0.005, 0), 0.058, on(`upperArm.${side}`, { k: 0.04, paint: d.sleeve }));
  }
  // Belt or waistband line.
  if (l.outfit === 'janker' || l.outfit === 'stallgwand' || l.outfit === 'anzug')
    s.tint.ellipsoid([0, hy + 0.06, 0.0], [0.2, 0.012, 0.2], { k: 0.004, paint: paint('#1c140e') });

  // ---- arms ----
  for (const side of ['L', 'R'] as const) {
    const sh = j.shoulder[side];
    const el = j.elbow[side];
    const wr = j.wrist[side];
    const up = `upperArm.${side}` as const;
    const fo = `foreArm.${side}` as const;
    if (dirndl) {
      // Puffed blouse sleeve to above the elbow, then the bare arm.
      const mid = lerp(sh, el, 0.3);
      s.ellipsoid(
        mid,
        [0.055, 0.058, 0.055],
        on(up, {
          k: 0.03,
          paint: d.sleeve,
          disp: (x, y, z) => -0.004 * Math.max(0, Math.sin(Math.atan2(x, z) * 7 + y * 30)) ** 2,
          amp: 0.004,
        }),
      );
      s.cone(lerp(sh, el, 0.5), el, 0.04, 0.035, on(up, { k: 0.02, paint: d.fore }));
      s.cone(el, wr, 0.036, 0.029, on(fo, { k: 0.02, paint: d.fore }));
    } else {
      s.cone(
        sh,
        el,
        0.052,
        0.045,
        on(up, { k: 0.03, paint: d.sleeve, disp: folds(sh, el, 0.72, 1.0, 2.5, 0.006), amp: 0.006 }),
      );
      s.cone(
        el,
        wr,
        0.045,
        0.039,
        on(fo, { k: 0.025, paint: d.fore, disp: folds(el, wr, 0.0, 0.3, 2, 0.006), amp: 0.006 }),
      );
      // The cuff, a hair wider than the wrist.
      s.cone(lerp(el, wr, 0.9), add(wr, 0, 0, 0), 0.042, 0.042, on(fo, { k: 0.006, paint: d.fore }));
      s.tint.cone(lerp(el, wr, 0.88), lerp(el, wr, 0.9), 0.05, 0.05, { k: 0.002, paint: shade(d.fore, 0.6) });
    }
  }

  // ---- robes: the dirndl skirt and the soutane, draped over the lap ----
  if (d.robe) {
    const long = l.outfit === 'soutane';
    const knee = j.knee.L;
    const hem = long ? 0.1 : 0.28;
    // Over the lap to the knees, then falling down in folds.
    const drape = (x: number, _y: number, z: number) =>
      -0.008 * Math.max(0, Math.sin(Math.atan2(x, z) * 9 + x * 20)) ** 2;
    s.box(
      [0, hy + 0.04, knee[2] * 0.5],
      [0.19, 0.075, knee[2] * 0.5 + 0.12],
      0.07,
      on('hips', { k: 0.05, paint: d.robe }),
    );
    s.cone(
      [0, knee[1] - 0.02, knee[2] - 0.05],
      [0, hem, knee[2] + 0.02],
      0.15,
      0.2,
      on('hips', { k: 0.06, paint: d.robe, disp: drape, amp: 0.008 }),
    );
    // The hem: cut straight (legs and shoes come after, so they stay).
    s.carve.box([0, hem - 0.3, knee[2] * 0.5], [0.4, 0.3, 0.7], 0, { k: 0.01 });
    if (dirndl) {
      // The apron, in the accent colour, over the lap and down the front.
      s.tint.box([0, hy, knee[2] + 0.1], [0.14, 0.5, 0.2], 0.03, { k: 0.01, paint: paint(l.accent, 0, 1) });
    }
  }

  // ---- legs: thighs forward under the table, shins down, shoes ----
  for (const side of ['L', 'R'] as const) {
    const hp = j.hip[side];
    const kn = j.knee[side];
    const an = j.ankle[side];
    const th = `thigh.${side}` as const;
    const sn = `shin.${side}` as const;
    s.cone(
      hp,
      kn,
      0.085,
      0.062,
      on(th, { k: d.robe ? 0.015 : 0.04, paint: d.trousers, disp: folds(hp, kn, 0.75, 1, 2, 0.006), amp: 0.006 }),
    );
    s.cone(kn, an, 0.058, 0.044, on(sn, { k: 0.025, paint: d.trousers }));
    if (d.socks) s.tint.cone(lerp(kn, an, 0.18), an, 0.07, 0.07, { k: 0.006, paint: d.socks });
    // Shoe: heel under the ankle, toe forward.
    const toe = add(an, 0, -0.07, 0.13);
    s.cone(add(an, 0, -0.06, -0.02), toe, 0.042, 0.038, on(sn, { k: 0.03, paint: d.shoes }));
    // A darker sole.
    s.tint.box([an[0], 0.005, an[2] + 0.05], [0.06, 0.01, 0.12], 0.002, { k: 0.003, paint: paint('#120c08') });
  }

  // Shoe soles stand flat on the floor.
  s.carve.box([0, -0.1, 0.2], [0.5, 0.1, 0.6], 0, { k: 0.004 });

  // ---- outfit details ----
  const front = j.chest[2] + 0.1;
  /** Under the collar (sculpted on its own, finer: see `planCollar`) the body rises to the neck. */
  const collar = (_c: Paint) => {
    s.cone(
      [0, j.neck[1] - 0.02, cz + 0.006],
      [0, j.neck[1] + 0.012, cz + 0.012],
      0.06,
      0.054,
      on('chest', { k: 0.02, paint: d.jacket }),
    );
  };
  switch (l.outfit) {
    case 'janker': {
      // A Trachtenjanker: the stand collar, broad lapel borders in the accent colour, a row of horn buttons,
      // flapped pockets and trimmed cuffs. The borders are raised, so they catch the light like real piping.
      collar(d.collar);
      const trim = paint(l.accent, 0, 1);
      const horn = paint('#3a2616', 0.2);
      for (const x of [-1, 1]) {
        // Lapel border from the collar down to the hem.
        s.cone(
          [x * 0.052, j.neck[1] - 0.02, front - 0.025],
          [x * 0.026, hy + 0.13, front + 0.004],
          0.011,
          0.01,
          on('chest', { k: 0.006, paint: trim }),
        );
        s.cone([x * 0.026, hy + 0.13, front + 0.004], [x * 0.03, hy + 0.01, front - 0.01], 0.01, 0.01, {
          ...on('spine', { k: 0.006, paint: trim }),
        });
        // Pocket with its flap, trimmed.
        s.box(
          [x * 0.085, hy + 0.07, front - 0.03],
          [0.038, 0.012, 0.012],
          0.005,
          on('spine', { k: 0.006, rot: [0, x * -0.5, 0], paint: trim }),
        );
      }
      // Horn buttons down the front.
      for (let i = 0; i < 4; i++)
        s.sphere([0.012, j.chest[1] + 0.04 - i * 0.055, front + 0.012 - i * 0.004], 0.0085, {
          ...on(i < 2 ? 'chest' : 'spine', { k: 0.002, paint: horn }),
        });
      // The opening of the jacket, a dark line between the borders.
      s.tint.cone([0, j.neck[1] - 0.04, front], [0, hy + 0.02, front + 0.02], 0.003, 0.003, {
        k: 0.002,
        paint: paint('#1a120a', 0, 1),
      });
      // Trimmed cuffs.
      for (const side of ['L', 'R'] as const) {
        const el = j.elbow[side];
        const wr = j.wrist[side];
        s.cone(lerp(el, wr, 0.84), lerp(el, wr, 0.94), 0.044, 0.043, on(`foreArm.${side}`, { k: 0.004, paint: trim }));
      }
      break;
    }
    case 'anzug': {
      // Shirt V and tie; lapels.
      s.tint.cone([0, j.neck[1] - 0.02, front], [0, j.chest[1] - 0.05, front], 0.045, 0.004, {
        k: 0.01,
        paint: d.collar,
      });
      s.box(
        [0, j.chest[1] + 0.02, front + 0.012],
        [0.011, 0.09, 0.004],
        0.003,
        on('chest', { k: 0.006, paint: paint(l.accent, 0, 1) }),
      );
      s.sphere([0, j.neck[1] - 0.03, front + 0.006], 0.012, on('chest', { k: 0.006, paint: paint(l.accent, 0, 1) }));
      for (const x of [-1, 1])
        s.cone(
          [x * 0.05, j.neck[1] - 0.025, front - 0.02],
          [x * 0.012, j.chest[1] - 0.07, front + 0.012],
          0.007,
          0.006,
          on('chest', { k: 0.01 }),
        );
      collar(d.collar);
      break;
    }
    case 'soutane': {
      collar(d.jacket);
      break;
    }
    case 'dirndl': {
      // A real bodice over the white blouse: a garment with its own volume and a clear top edge at the bust
      // line, straps over the shoulders, lacing down the front and a frilled neckline. Built as geometry, not
      // paint, so every edge is a true edge in light and shadow.
      const top = j.chest[1] + 0.085;
      const bodice = paint(l.outfitColor, 0, 1);
      const trim = paint(l.accent, 0, 1);
      s.box(
        [0, (top + hy + 0.02) / 2, cz - 0.004],
        [d.chest + 0.014, (top - hy - 0.02) / 2, 0.127],
        0.07,
        on('spine', { k: 0.008, paint: bodice }),
      );
      // A piped edge along the top of the bodice, in the accent colour.
      s.tint.box([0, top - 0.004, cz], [0.2, 0.006, 0.2], 0.002, { k: 0.002, paint: trim });
      // Straps: front and back of each shoulder, meeting over it.
      for (const x of [-1, 1]) {
        const over: V3 = [x * 0.078, j.neck[1] + 0.028, cz - 0.01];
        s.cone([x * 0.068, top - 0.004, cz + 0.098], over, 0.011, 0.01, on('chest', { k: 0.006, paint: bodice }));
        s.cone(over, [x * 0.068, top - 0.004, cz - 0.11], 0.01, 0.011, on('chest', { k: 0.006, paint: bodice }));
      }
      // Lacing: silver hooks and a crossed ribbon down the front of the bodice.
      for (let i = 0; i < 5; i++) {
        const y = top - 0.025 - i * 0.03;
        for (const x of [-1, 1])
          s.sphere([x * 0.022, y, cz + 0.121], 0.0045, on('spine', { k: 0.002, paint: paint(PAL.pewter) }));
        s.box(
          [0, y - 0.015, cz + 0.124],
          [0.024, 0.0022, 0.003],
          0.0015,
          on('spine', { k: 0.002, rot: [0, 0, i % 2 ? 0.55 : -0.55], paint: trim }),
        );
      }
      // The neckline of the blouse: skin above a frilled white edge.
      s.cone(
        [0, j.neck[1] - 0.03, cz + 0.004],
        [0, j.neck[1] + 0.03, cz + 0.012],
        0.058,
        0.05,
        on('chest', { k: 0.03, paint: paint(l.skin, 1) }),
      );
      s.tint.ellipsoid([0, j.neck[1] - 0.012, cz + 0.075], [0.052, 0.034, 0.06], { k: 0.004, paint: paint(l.skin, 1) });
      s.torus(
        [0, j.neck[1] - 0.045, cz + 0.01],
        0.07,
        0.0055,
        on('chest', {
          k: 0.008,
          rot: [-0.55, 0, 0],
          paint: cloth(BLOUSE),
          disp: (x, _y, z) => -0.003 * Math.max(0, Math.sin(Math.atan2(x, z) * 22)) ** 2,
          amp: 0.003,
        }),
      );
      break;
    }
    case 'stallgwand': {
      collar(d.collar);
      // Breast pocket with its flap.
      s.box(
        [0.065, j.chest[1] + 0.02, front - 0.01],
        [0.035, 0.035, 0.012],
        0.006,
        on('chest', { k: 0.006, paint: paint('#45607d', 0, 1) }),
      );
      s.tint.box([0.065, j.chest[1] + 0.05, front], [0.036, 0.006, 0.03], 0.002, {
        k: 0.002,
        paint: paint('#34465e', 0, 1),
      });
      break;
    }
    case 'hoodie': {
      // The hood bunched behind the neck, drawstrings, the pouch pocket.
      s.torus(
        [0, j.neck[1] - 0.005, cz - 0.02],
        0.075,
        0.03,
        on('chest', {
          k: 0.02,
          rot: [0.35, 0, 0],
          disp: (x, y) => -0.004 * Math.max(0, Math.sin(x * 60 + y * 20)) ** 2,
          amp: 0.004,
        }),
      );
      for (const x of [-1, 1])
        s.cone(
          [x * 0.025, j.neck[1] - 0.03, front],
          [x * 0.03, j.chest[1] - 0.05, front + 0.01],
          0.0035,
          0.003,
          on('chest', { k: 0.004, paint: paint('#eeeeee') }),
        );
      s.box([0, hy + 0.11, 0.12], [0.08, 0.045, 0.012], 0.01, on('spine', { k: 0.01 }));
      s.tint.box([0, hy + 0.11, 0.135], [0.081, 0.046, 0.01], 0.01, { k: 0.002, paint: shade(d.jacket, 0.75) });
      break;
    }
  }
  return s;
}

/**
 * A hand in its bone's frame: the wrist at the origin, fingers along -y, palm facing -z, thumb towards the
 * body (`s` = +1 for the left hand, whose body side is -x). Fingers curl a little, as hands at rest do.
 */
export function planHand(skinHex: string, s: 1 | -1, curl = 0.35): Sculpt {
  const skin = paint(skinHex, 1);
  const h = new Sculpt(skin);
  const knuckle = paint(new THREE.Color(skinHex).lerp(new THREE.Color('#b0503c'), 0.12), 1);
  // Palm and the heel of the hand.
  h.box([0, -0.05, 0], [0.036, 0.042, 0.012], 0.011, { k: 0.01 });
  h.ellipsoid([-s * 0.008, -0.025, -0.004], [0.034, 0.03, 0.016], { k: 0.015 });
  // Wrist stub, hidden in the sleeve.
  h.cone([0, 0.03, 0], [0, -0.01, 0], 0.026, 0.028, { k: 0.015 });
  // Four fingers: three segments each, curling towards the palm.
  const fingers = [
    { x: s * -0.022, len: 0.054 },
    { x: s * -0.0075, len: 0.062 },
    { x: s * 0.0075, len: 0.059 },
    { x: s * 0.021, len: 0.047 },
  ];
  for (const [i, f] of fingers.entries()) {
    let p: V3 = [f.x, -0.088, 0];
    let a = 0.03 * (i - 1.5) * s;
    let pitch = 0;
    const segs = [0.45, 0.32, 0.23];
    const r0 = 0.0108 - i * 0.0005;
    for (const [k, frac] of segs.entries()) {
      pitch += curl * (0.6 + k * 0.4);
      const L = f.len * frac;
      const q: V3 = [p[0] + Math.sin(a) * L, p[1] - Math.cos(pitch) * L * Math.cos(a), p[2] - Math.sin(pitch) * L];
      h.cone(p, q, r0 * (1 - k * 0.12), r0 * (1 - (k + 1) * 0.12), { k: 0.004, paint: k === 0 ? knuckle : skin });
      p = q;
      a *= 0.5;
    }
    // Fingernail: a lighter, glossier patch on the last segment's back.
    h.tint.sphere([p[0], p[1] + 0.004, p[2] + 0.006], 0.006, {
      k: 0.002,
      paint: paint(new THREE.Color(skinHex).lerp(new THREE.Color('#f4d8cc'), 0.5), 0.6),
    });
  }
  // Thumb from the heel of the hand, along the side, curled over.
  const t0: V3 = [-s * 0.03, -0.03, -0.008];
  const t1: V3 = [-s * 0.05, -0.06, -0.022];
  const t2: V3 = [-s * 0.052, -0.085, -0.035];
  h.cone(t0, t1, 0.014, 0.011, { k: 0.01 });
  h.cone(t1, t2, 0.011, 0.0095, { k: 0.004 });
  // Knuckle bumps on the back of the hand.
  for (const f of fingers) h.sphere([f.x, -0.084, 0.004], 0.009, { k: 0.008 });
  return h;
}

/**
 * The stand collar round the base of the neck, in the chest bone's frame: a band with a seam and a
 * button, finer than the body mesh could hold. The head's own neck rises out of it.
 */
export function planCollar(l: Look, j: Joints): Sculpt | null {
  const d = dress(l);
  const c =
    l.outfit === 'soutane'
      ? d.jacket
      : l.outfit === 'janker' || l.outfit === 'anzug' || l.outfit === 'stallgwand'
        ? d.collar
        : null;
  if (!c) return null;
  const s = new Sculpt(c);
  const y0 = j.neck[1] - j.chest[1];
  const z0 = 0.008;
  s.cone([0, y0 - 0.006, z0], [0, y0 + 0.016, z0 + 0.004], 0.059, 0.056, { k: 0.004 });
  s.carve.cone([0, y0 - 0.03, z0], [0, y0 + 0.05, z0 + 0.004], 0.0535, 0.051, { k: 0.002 });
  // A seam round the top edge and a button at the front.
  s.tint.cone([0, y0 + 0.012, z0 + 0.004], [0, y0 + 0.014, z0 + 0.004], 0.07, 0.07, { k: 0.001, paint: shade(c, 0.8) });
  s.sphere([0, y0 + 0.004, z0 + 0.059], 0.0035, { k: 0.001, paint: shade(c, 0.7) });
  if (l.outfit === 'soutane') {
    // The white tab of the Kollar.
    s.tint.box([0, y0 + 0.012, z0 + 0.06], [0.012, 0.012, 0.02], 0.003, { k: 0.002, paint: d.collar });
  }
  return s;
}
