import * as THREE from 'three';
import type { Look } from '../../characters/types';
import { PAL } from '../gen/palette';
import { type Paint, Sculpt, type V3, paint } from '../gen/sdf';

/**
 * The head of an Original, sculpted from signed distance fields: skull, jaw, cheekbones, a defined nose
 * with nostril wings, eye sockets, full lips with a mouth cavity, ears with a hollow, nasolabial folds and,
 * with the years, forehead lines and eye bags. Hair, beards and hats are a second sculpt with combed strand
 * grooves; the brows a third, so they can move. Head bone space: the skull centre sits `HC` above the
 * bone, +z is the face, +x the figure's left.
 */

export const HC = 0.12;

export interface HeadPlan {
  skin: Sculpt;
  hair: Sculpt | null;
  /** Hats are their own sculpt: their clipping must not cut the hair or beard. */
  hat: Sculpt | null;
  brows: [Sculpt, Sculpt];
  /** Where the eyes sit (centre of the eyeball) and their radius. */
  eyeL: V3;
  eyeR: V3;
  eyeRadius: number;
  mouth: { y: number; z: number; w: number };
  /** Brow anchor (inner end) of the left and right brow. */
  browL: V3;
  browR: V3;
  woman: boolean;
  old: boolean;
}

/** A woman's figure: from `Look.body`, or for older looks without it, guessed from the outfit and hair. */
export const isWoman = (l: Look) =>
  l.body ? l.body === 'w' : l.outfit === 'dirndl' || l.hairStyle === 'bun' || !!l.earrings;

const mixHex = (a: string, b: string, t: number) => new THREE.Color(a).lerp(new THREE.Color(b), t);

export function planHead(l: Look): HeadPlan {
  const woman = isWoman(l);
  const old = l.age === 'old';
  const young = l.age === 'young';
  const skin = paint(l.skin, 1);
  const s = new Sculpt(skin);
  const cheek = paint(mixHex(l.skin, l.cheeks, old ? 0.45 : 0.35), 1);
  const lip = paint(mixHex(l.skin, woman ? '#c8505a' : '#b0645a', woman ? 0.5 : 0.35), 1);
  const inside: Paint = paint('#3a0f10', 0.3);
  const noseTint = paint(mixHex(l.skin, l.cheeks, old ? 0.4 : 0.18), 1);

  const jawW = woman ? 0.074 : 0.084;
  // Skull and face.
  s.ellipsoid([0, HC + 0.02, -0.012], [0.1, 0.106, 0.106], {
    k: 0.01,
    // Forehead lines with age.
    disp: old
      ? (_x, y, z) => (z > 0.05 && y > 0.02 && y < 0.07 ? 0.0006 * Math.sin(y * 520) * Math.min(1, (z - 0.05) * 40) : 0)
      : undefined,
    amp: 0.001,
  });
  s.ellipsoid([0, HC - 0.04, 0.014], [jawW, 0.062, 0.084], { k: 0.04 });
  s.sphere([0, HC - 0.084, 0.064], woman ? 0.027 : 0.031, { k: 0.03 });
  for (const x of [-1, 1]) {
    s.ellipsoid([x * 0.052, HC - 0.022, 0.056], [0.034, 0.028, 0.03], { k: 0.03, paint: cheek });
    // Ears, with a hollow.
    s.ellipsoid([x * 0.094, HC - 0.004, -0.008], [0.013, 0.031, 0.022], { k: 0.012, rot: [0, x * 0.35, x * -0.08] });
    s.carve.sphere([x * 0.104, HC - 0.006, -0.002], 0.011, {
      k: 0.004,
      paint: paint(mixHex(l.skin, '#7a3a2a', 0.25), 1),
    });
  }
  // Brow ridge.
  s.cone([-0.05, HC + 0.033, 0.074], [0.05, HC + 0.033, 0.074], 0.015, 0.015, { k: 0.025 });
  // Eye sockets.
  const eyeR = young ? 0.0215 : 0.0205;
  const ex = 0.037;
  const ey = HC + 0.006;
  const ez = 0.065;
  for (const x of [-1, 1]) {
    s.carve.sphere([x * ex, ey, ez + 0.007], eyeR + 0.003, {
      k: 0.012,
      paint: paint(mixHex(l.skin, '#6a3a30', 0.08), 1),
    });
    if (old) s.ellipsoid([x * ex, ey - 0.021, ez + 0.006], [0.017, 0.006, 0.009], { k: 0.008 });
  }
  // Nose: bridge to tip, wings, tip. Short and soft; bigger and redder with the years.
  const nose = old ? 1.08 : woman ? 0.82 : young ? 0.88 : 0.95;
  const tz = 0.106 + nose * 0.004;
  s.cone([0, HC + 0.022, 0.083], [0, HC - 0.022, tz - 0.004], 0.0075 * nose, 0.012 * nose, { k: 0.016 });
  s.sphere([0, HC - 0.023, tz], 0.0145 * nose, { k: 0.01, paint: noseTint });
  for (const x of [-1, 1]) {
    s.sphere([x * 0.013 * nose, HC - 0.03, tz - 0.012], 0.0095 * nose, { k: 0.008, paint: noseTint });
    s.carve.sphere([x * 0.0075 * nose, HC - 0.037, tz - 0.005], 0.004, { k: 0.003, paint: paint('#4a2020', 0.5) });
    // Nasolabial folds, only with age.
    if (old) s.carve.cone([x * 0.021, HC - 0.03, 0.098], [x * 0.033, HC - 0.058, 0.088], 0.0026, 0.001, { k: 0.008 });
  }
  // Mouth: lips, the slit between them and the cavity behind.
  const my = HC - 0.052;
  const mz = 0.094;
  const mw = woman ? 0.023 : 0.025;
  const full = woman ? 1.25 : young ? 1.05 : 0.9;
  s.ellipsoid([0, my + 0.006, mz], [mw, 0.007 * full, 0.011], { k: 0.007, paint: lip });
  s.ellipsoid([0, my - 0.007, mz - 0.002], [mw * 0.9, 0.009 * full, 0.012], { k: 0.007, paint: lip });
  s.carve.ellipsoid([0, my, mz + 0.004], [mw + 0.002, 0.0022, 0.02], { k: 0.0025, paint: inside });
  s.carve.ellipsoid([0, my - 0.004, mz - 0.024], [mw * 0.85, 0.014, 0.022], { k: 0.004, paint: inside });
  // Stubble darkens the jaw.
  if (l.beard === 'stubble') {
    const st = paint(mixHex(l.skin, l.beardColor ?? l.hair, 0.4), 1);
    s.tint.ellipsoid([0, HC - 0.075, 0.03], [0.085, 0.06, 0.09], { k: 0.012, paint: st });
  }
  // Neck, down into the collar.
  s.cone([0, HC - 0.07, -0.025], [0, -0.09, -0.01], woman ? 0.046 : 0.052, woman ? 0.052 : 0.06, { k: 0.03 });

  const brows = (x: number): Sculpt => {
    const b = new Sculpt(paint(mixHex(l.beardColor ?? l.hair, '#000000', 0.3)));
    const t = old ? 1.35 : woman ? 0.75 : 1;
    // Inner end, arch and the tapered outer end; each brow in its own little frame at the inner end.
    // Flattened against the brow ridge, with hair strands combed outwards.
    const strands = (px: number, py: number) => 0.0004 * Math.sin(py * 1500 + px * 500);
    b.ellipsoid([x * 0.009, 0.001, 0], [0.013, 0.0055 * t, 0.0035], {
      k: 0.004,
      rot: [0, 0, x * 0.12],
      disp: strands,
      amp: 0.0005,
    });
    b.ellipsoid([x * 0.026, 0.0012, -0.006], [0.013, 0.0042 * t, 0.003], {
      k: 0.005,
      rot: [0, x * 0.35, x * -0.2],
      disp: strands,
      amp: 0.0005,
    });
    return b;
  };

  return {
    skin: s,
    hair: planHair(l, woman),
    hat: planHat(l),
    brows: [brows(-1), brows(1)],
    eyeL: [ex, ey, ez],
    eyeR: [-ex, ey, ez],
    eyeRadius: eyeR,
    mouth: { y: my, z: mz, w: mw },
    browL: [0.016, HC + 0.039, 0.09],
    browR: [-0.016, HC + 0.039, 0.09],
    woman,
    old,
  };
}

/** Grooves that follow combed hair: ridges around an axis through `c`, `n` strands per turn. */
const comb =
  (n: number, depth: number, cx = 0, cz = 0) =>
  (x: number, _y: number, z: number) =>
    depth * (Math.sin(Math.atan2(x - cx, z - cz) * n) * 0.6 + Math.sin(Math.atan2(x - cx, z - cz) * n * 2.3 + 1) * 0.4);

function planHair(l: Look, woman: boolean): Sculpt | null {
  // Never quite black: the combed strands have to catch some light, or dark hair reads as a helmet.
  const hair = paint(mixHex(l.hair, '#8a5a5a', 0.2));
  const s = new Sculpt(hair);
  const hatted = !!l.hat && l.hat !== 'pileolus';
  let any = false;
  // The scalp shell: the skull grown by `t`, with the face and the neck cut away.
  const shell = (t: number, grooves: number, depth: number, front = 0.062) => {
    s.ellipsoid([0, HC + 0.02, -0.012], [0.1 + t, 0.106 + t, 0.106 + t], {
      k: 0.006,
      disp: comb(grooves, depth),
      amp: depth * 1.2,
    });
    // Hairline: forehead, temples, behind the ears.
    s.carve.ellipsoid([0, HC - 0.06, 0.07], [0.098, 0.12 + front * 0.2, 0.09], { k: 0.012 });
    s.carve.ellipsoid([0, HC - 0.11, -0.02], [0.13, 0.07, 0.14], { k: 0.02 });
    for (const x of [-1, 1]) s.carve.sphere([x * 0.1, HC - 0.01, 0.0], 0.034, { k: 0.01 });
    any = true;
  };
  if (!hatted) {
    switch (l.hairStyle) {
      case 'short':
        shell(0.01, 90, 0.0009);
        break;
      case 'parted':
        shell(0.012, 70, 0.0012);
        // The swept side and the part line.
        s.ellipsoid([-0.03, HC + 0.105, 0.04], [0.07, 0.03, 0.06], {
          k: 0.03,
          rot: [0.2, 0, 0.25],
          disp: comb(60, 0.0012, 0.04, 0),
          amp: 0.0015,
        });
        s.carve.cone([0.03, HC + 0.12, 0.08], [0.03, HC + 0.13, -0.05], 0.002, 0.002, { k: 0.004 });
        break;
      case 'bun':
        // Hair pulled back from a middle parting into a big bun.
        shell(0.012, 110, 0.0008);
        // Soft volume swept back over the ears, and the parting.
        for (const x of [-1, 1])
          s.ellipsoid([x * 0.088, HC + 0.03, -0.022], [0.03, 0.055, 0.075], {
            k: 0.025,
            rot: [0.3, 0, x * -0.15],
            disp: comb(90, 0.0009),
            amp: 0.001,
          });
        s.carve.cone([0, HC + 0.135, 0.075], [0, HC + 0.14, -0.02], 0.0025, 0.0015, { k: 0.003 });
        s.sphere([0, HC + 0.075, -0.115], 0.05, {
          k: 0.02,
          disp: (x, y) => 0.0015 * Math.sin(Math.atan2(y, x) * 9 + Math.hypot(x, y) * 200),
          amp: 0.0016,
        });
        s.torus([0, HC + 0.06, -0.085], 0.03, 0.006, { k: 0.004, rot: [1.0, 0, 0], paint: paint(l.accent) });
        break;
      case 'curly': {
        shell(0.012, 40, 0.001);
        for (let i = 0; i < 46; i++) {
          const a = i * 2.39996;
          const h = 0.05 + (i / 46) * 0.95;
          const r = Math.sqrt(1 - h * h);
          const dx = Math.cos(a) * r;
          const dz = Math.sin(a) * r;
          if (dz > 0.62 && h < 0.75) continue;
          s.sphere([dx * 0.11, HC + 0.02 + h * 0.12, dz * 0.115 - 0.012], 0.019 + (i % 3) * 0.003, { k: 0.008 });
        }
        break;
      }
      case 'undercut':
        shell(0.003, 160, 0.0003);
        s.ellipsoid([0, HC + 0.095, 0.0], [0.085, 0.05, 0.1], {
          k: 0.02,
          rot: [-0.25, 0, 0],
          disp: comb(70, 0.0014, 0, -0.1),
          amp: 0.0016,
        });
        break;
      case 'bald':
        // A horseshoe of hair round the back and the sides.
        s.ellipsoid([0, HC + 0.0, -0.02], [0.1, 0.05, 0.106], { k: 0.01, disp: comb(120, 0.0008), amp: 0.001 });
        s.carve.ellipsoid([0, HC - 0.04, 0.09], [0.11, 0.12, 0.1], { k: 0.02 });
        s.carve.ellipsoid([0, HC + 0.08, 0], [0.12, 0.05, 0.12], { k: 0.02 });
        any = true;
        break;
    }
  } else if (l.hairStyle !== 'bald' && l.hairStyle !== 'undercut') {
    // Under a hat only the back and sides show.
    s.ellipsoid([0, HC - 0.005, -0.02], [0.1, 0.05, 0.106], { k: 0.01, disp: comb(100, 0.0009), amp: 0.001 });
    s.carve.ellipsoid([0, HC - 0.04, 0.09], [0.11, 0.12, 0.1], { k: 0.02 });
    any = true;
  } else if (l.hairStyle === 'bald') {
    s.ellipsoid([0, HC - 0.005, -0.02], [0.1, 0.04, 0.106], { k: 0.01, disp: comb(120, 0.0008), amp: 0.001 });
    s.carve.ellipsoid([0, HC - 0.04, 0.09], [0.11, 0.12, 0.1], { k: 0.02 });
    any = true;
  }
  if (beard(l, s)) any = true;
  void woman;
  return any ? s : null;
}

function beard(l: Look, s: Sculpt): boolean {
  const c = paint(l.beardColor ?? l.hair);
  let any = false;
  if (l.beard === 'full') {
    s.ellipsoid([0, HC - 0.05, 0.014], [0.088, 0.084, 0.094], {
      k: 0.01,
      paint: c,
      disp: (x, y) => 0.0012 * Math.sin(x * 380 + Math.sin(y * 60) * 2),
      amp: 0.0013,
    });
    s.sphere([0, HC - 0.11, 0.062], 0.04, { k: 0.03, paint: c });
    // Keep it below the cheekbones and free the mouth.
    s.carve.ellipsoid([0, HC + 0.03, 0.03], [0.12, 0.07, 0.13], { k: 0.02 });
    s.carve.ellipsoid([0, HC - 0.052, 0.1], [0.024, 0.012, 0.02], { k: 0.006 });
    s.carve.ellipsoid([0, HC - 0.11, -0.05], [0.1, 0.06, 0.06], { k: 0.02 });
    any = true;
  } else if (l.beard === 'goatee') {
    s.ellipsoid([0, HC - 0.094, 0.074], [0.018, 0.026, 0.014], {
      k: 0.006,
      paint: c,
      disp: x => 0.0008 * Math.sin(x * 500),
      amp: 0.001,
    });
    any = true;
  }
  if (l.mustache) {
    const walrus = l.mustache === 'walrus';
    const r = walrus ? 0.011 : 0.004;
    for (const x of [-1, 1]) {
      s.cone([x * 0.004, HC - 0.041, 0.106], [x * 0.024, HC - 0.045, 0.1], r, r * 0.9, {
        k: 0.006,
        paint: c,
        disp: (_x, y) => 0.0007 * Math.sin(y * 700),
        amp: 0.0008,
      });
      s.cone(
        [x * 0.024, HC - 0.045, 0.1],
        [x * (walrus ? 0.036 : 0.03), HC - (walrus ? 0.067 : 0.051), 0.092],
        r * 0.9,
        r * 0.4,
        {
          k: 0.006,
          paint: c,
        },
      );
    }
    any = true;
  }
  return any;
}

function planHat(l: Look): Sculpt | null {
  if (!l.hat) return null;
  const c = paint(l.hatColor ?? PAL.loden, 0, 1);
  const s = new Sculpt(c);
  const top = HC + 0.078;
  switch (l.hat) {
    case 'tirolerhut': {
      // Crown with a pinched top, a brim rolled up at the sides, a cord band.
      s.ellipsoid([0, top + 0.04, -0.008], [0.1, 0.075, 0.112], { k: 0.01, paint: c });
      s.clip.box([0, top + 0.05, 0], [0.2, 0.08, 0.2], 0.01);
      s.carve.ellipsoid([0, top + 0.13, 0.03], [0.012, 0.035, 0.07], { k: 0.02 });
      s.ellipsoid([0, top - 0.008, -0.004], [0.158, 0.012, 0.17], { k: 0.014, paint: c });
      // The brim turns up at the sides.
      for (const x of [-1, 1])
        s.ellipsoid([x * 0.13, top + 0.012, -0.004], [0.035, 0.006, 0.13], { k: 0.02, rot: [0, 0, x * 0.7], paint: c });
      s.torus([0, top + 0.002, -0.008], 0.103, 0.007, { k: 0.004, paint: paint('#2a1a10'), rot: [0, 0, 0] });
      s.tint.ellipsoid([0, top + 0.002, -0.008], [0.12, 0.012, 0.13], { k: 0.003, paint: paint('#2a1a10') });
      break;
    }
    case 'pileolus':
      s.ellipsoid([0, HC + 0.108, -0.03], [0.07, 0.024, 0.07], { k: 0.004, rot: [-0.35, 0, 0], paint: c });
      s.clip.ellipsoid([0, HC + 0.018, -0.012], [0.1, 0.112, 0.108], { k: 0.003 });
      break;
    case 'kappe':
      s.ellipsoid([0, HC + 0.03, -0.012], [0.104, 0.112, 0.112], { k: 0.006, paint: c, rot: [-0.35, 0, 0] });
      s.clip.box([0, HC + 0.14, 0], [0.2, 0.1, 0.2], 0.005, { rot: [-0.35, 0, 0] });
      s.ellipsoid([0, HC + 0.068, 0.1], [0.085, 0.006, 0.07], { k: 0.01, rot: [0.18, 0, 0], paint: c });
      break;
    case 'beanie': {
      const rib = (x: number, _y: number, z: number) => 0.0012 * Math.sin(Math.atan2(x, z) * 60);
      s.ellipsoid([0, HC + 0.04, -0.016], [0.106, 0.13, 0.114], {
        k: 0.006,
        paint: c,
        rot: [-0.3, 0, 0],
        disp: rib,
        amp: 0.0013,
      });
      s.clip.box([0, HC + 0.17, 0], [0.2, 0.12, 0.2], 0.005, { rot: [-0.45, 0, 0] });
      s.torus([0, HC + 0.055, -0.016], 0.104, 0.014, {
        k: 0.008,
        paint: c,
        rot: [-0.45, 0, 0],
        disp: rib,
        amp: 0.0013,
      });
      break;
    }
    case 'kopftuch':
      s.ellipsoid([0, HC + 0.03, -0.02], [0.106, 0.122, 0.116], {
        k: 0.006,
        paint: c,
        rot: [-0.15, 0, 0],
        disp: (x, y) => 0.001 * Math.sin(x * 120 + y * 40),
        amp: 0.0012,
      });
      s.carve.ellipsoid([0, HC - 0.05, 0.1], [0.1, 0.14, 0.09], { k: 0.012 });
      s.sphere([0, HC - 0.07, -0.11], 0.02, { k: 0.01, paint: c });
      for (const x of [-1, 1])
        s.cone([0, HC - 0.07, -0.11], [x * 0.03, HC - 0.13, -0.12], 0.012, 0.006, { k: 0.008, paint: c });
      break;
  }
  return s;
}
