import * as THREE from 'three';
import type { Card } from '../engine';
import { BACK, cardSVG } from '../art/cards';
import { svgTexture } from './cards';
import { Drinks } from './drinks';
import { coasterTexture } from './gen/canvas';
import { PAL } from './gen/palette';
import { toon } from './gen/stylize';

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

export const EXHIBITS: Exhibit[] = [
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
