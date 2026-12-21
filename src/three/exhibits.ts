import * as THREE from 'three';
import type { Card } from '../engine';
import type { Look } from '../characters/types';
import { Animator } from './figure/animate';
import { buildFigure } from './figure/body';
import { geweih, herrgottswinkel, neonring, standuhr, stammtischSchild, wandlampe } from './props/decor';
import { chair, stammtisch } from './props/furniture';
import { kachelofen } from './props/stove';
import { butzenfenster } from './props/window';
import { mats } from './props/materials';
import { BACK, cardSVG } from '../art/cards';
import { svgTexture } from './cards';
import { Drinks } from './drinks';
import { coasterTexture } from './gen/canvas';
import { PAL } from './gen/palette';
import { toon } from './gen/stylize';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { type Surface, brass, bullseye, fabric, iron, plaster, surfaceParams, tiles, wood } from './gen/textures';

/**
 * Everything the tavern generates in code, as a list for the Atelier (`?ansicht=atelier`): each exhibit
 * builds a fresh object at its real size. New props, materials and figures register here.
 */

export interface Exhibit {
  id: string;
  label: string;
  group: string;
  make(): THREE.Object3D | Promise<THREE.Object3D>;
}

let drinks: Drinks | null = null;
const drink = (k: 'hell' | 'dunkel' | 'weiss' | 'stein') => () => {
  drinks ??= new Drinks(coasterTexture());
  return drinks.make(k, 0.8);
};

async function cardPair(c: Card): Promise<THREE.Object3D> {
  const [front, back] = await Promise.all([svgTexture(cardSVG(c)), svgTexture(BACK)]);
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(0.12, 0.192);
  const f = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: front, alphaTest: 0.5 }));
  const b = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: back, alphaTest: 0.5 }));
  b.rotation.y = Math.PI;
  g.add(f, b);
  g.position.y = 0.096;
  const holder = new THREE.Group();
  holder.add(g);
  return holder;
}

/** A sphere per palette colour, to judge the ramp and the rim on plain surfaces. */
function swatches(): THREE.Object3D {
  const g = new THREE.Group();
  const keys = ['woodDark', 'woodMid', 'woodLight', 'plaster', 'tileGreen', 'brass', 'iron', 'blue', 'red', 'loden'];
  const geo = new THREE.SphereGeometry(0.05, 32, 16);
  keys.forEach((k, i) => {
    const metal = k === 'brass' || k === 'iron';
    const m = new THREE.Mesh(
      geo,
      toon({ color: PAL[k as keyof typeof PAL], roughness: metal ? 0.35 : 0.8, metalness: metal ? 1 : 0 }),
    );
    m.position.set((i % 5) * 0.12 - 0.24, 0.05 + Math.floor(i / 5) * 0.12, 0);
    m.castShadow = true;
    g.add(m);
  });
  return g;
}

/** A material sample: a bevelled tile and a ball, at 512 px. */
function sample(surf: () => Surface, extra: THREE.MeshStandardMaterialParameters = {}) {
  return () => {
    const m = toon({ ...surfaceParams(surf()), ...extra });
    const g = new THREE.Group();
    const tile = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.3, 0.03, 3, 0.008), m);
    tile.position.set(-0.1, 0.15, 0);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.08, 48, 24), m);
    ball.position.set(0.16, 0.08, 0.05);
    g.add(tile, ball);
    return g;
  };
}

/** An Original on a chair, posed and animated as at the table (the animator is kept on the object). */
export function figureExhibit(id: string, label: string, look: Look): Exhibit {
  return {
    id: `figur-${id}`,
    label,
    group: 'Figuren',
    make: () => {
      const g = new THREE.Group();
      g.add(chair(mats(true)));
      const rig = buildFigure(look);
      g.add(rig.root);
      const anim = new Animator(rig);
      g.userData.update = (dt: number) => anim.update(dt);
      g.userData.anim = anim;
      return g;
    },
  };
}

const S = 512;
const M = () => mats(true);
const animated = <T extends { root: THREE.Object3D; update(t: number): void }>(x: T) => {
  let t = 0;
  x.root.userData.update = (dt: number) => x.update((t += dt));
  return x.root;
};

export const EXHIBITS: Exhibit[] = [
  { id: 'kachelofen', label: 'Kachelofen', group: 'Raum', make: () => animated(kachelofen(M(), false)) },
  { id: 'fenster', label: 'Butzenfenster', group: 'Raum', make: () => butzenfenster(M()) },
  { id: 'stuhl', label: 'Bauernstuhl', group: 'Raum', make: () => chair(M()) },
  { id: 'stammtisch', label: 'Stammtisch', group: 'Raum', make: () => stammtisch(M(), 0.781) },
  { id: 'geweih', label: 'Hirschgeweih', group: 'Raum', make: () => geweih(M()) },
  { id: 'herrgottswinkel', label: 'Herrgottswinkel', group: 'Raum', make: () => herrgottswinkel(M()) },
  { id: 'standuhr', label: 'Standuhr', group: 'Raum', make: () => animated(standuhr(M())) },
  { id: 'wandlampe', label: 'Wandlampe', group: 'Raum', make: () => wandlampe(M()) },
  { id: 'neon', label: 'Neonring', group: 'Raum', make: () => neonring(M()) },
  { id: 'schild', label: 'Stammtisch-Schild', group: 'Raum', make: () => stammtischSchild(M()) },
  {
    id: 'holz-dielen',
    label: 'Dielen',
    group: 'Material',
    make: sample(() => wood(S, { planks: 6, seed: 2, knots: 3 })),
  },
  {
    id: 'holz-balken',
    label: 'Balkenholz',
    group: 'Material',
    make: sample(() => wood(S, { base: PAL.woodDark, light: PAL.woodMid, seed: 8, rings: 14, knots: 1 })),
  },
  { id: 'putz', label: 'Kalkputz', group: 'Material', make: sample(() => plaster(S)) },
  { id: 'kacheln', label: 'Ofenkacheln', group: 'Material', make: sample(() => tiles(S)) },
  { id: 'messing', label: 'Messing', group: 'Material', make: sample(() => brass(S), { metalness: 1 }) },
  { id: 'eisen', label: 'Schmiedeeisen', group: 'Material', make: sample(() => iron(S), { metalness: 0.7 }) },
  {
    id: 'butzen',
    label: 'Butzenscheiben',
    group: 'Material',
    make: sample(() => bullseye(S), { emissive: '#6a7fb8', emissiveIntensity: 0.3 }),
  },
  {
    id: 'rauten',
    label: 'Rautenstoff',
    group: 'Material',
    make: sample(() => fabric(S, 'rauten', PAL.blue, PAL.linen, 6)),
  },
  { id: 'karo', label: 'Karostoff', group: 'Material', make: sample(() => fabric(S, 'karo', PAL.red, PAL.linen, 8)) },
  { id: 'palette', label: 'Palette', group: 'Material', make: swatches },
  { id: 'mass-hell', label: 'Maß Helles', group: 'Tisch', make: drink('hell') },
  { id: 'mass-dunkel', label: 'Maß Dunkles', group: 'Tisch', make: drink('dunkel') },
  { id: 'weissbier', label: 'Weißbier', group: 'Tisch', make: drink('weiss') },
  { id: 'steinkrug', label: 'Steinkrug', group: 'Tisch', make: drink('stein') },
  { id: 'eichel-ober', label: 'Eichel-Ober', group: 'Karten', make: () => cardPair('EO') },
  { id: 'herz-sau', label: 'Herz-Sau', group: 'Karten', make: () => cardPair('HA') },
  { id: 'gras-koenig', label: 'Gras-König', group: 'Karten', make: () => cardPair('GK') },
  { id: 'schelln-unter', label: 'Schelln-Unter', group: 'Karten', make: () => cardPair('SU') },
];
