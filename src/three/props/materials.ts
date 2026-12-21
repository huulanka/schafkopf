import * as THREE from 'three';
import { PAL } from '../gen/palette';
import { toon } from '../gen/stylize';
import { brass, iron, plaster, surfaceParams, texSize, tiles, wood } from '../gen/textures';

/**
 * The materials of the room, built once per quality tier from the material kit. Props take what they need
 * from here, so the whole room shares a handful of textures and shader programs.
 */
export interface Mats {
  size: number;
  floor: THREE.MeshStandardMaterial;
  panel: THREE.MeshStandardMaterial;
  plaster: THREE.MeshStandardMaterial;
  beam: THREE.MeshStandardMaterial;
  table: THREE.MeshStandardMaterial;
  chair: THREE.MeshStandardMaterial;
  furniture: THREE.MeshStandardMaterial;
  tiles: THREE.MeshStandardMaterial;
  iron: THREE.MeshStandardMaterial;
  brass: THREE.MeshStandardMaterial;
  ember: THREE.MeshStandardMaterial;
}

const byTier = new Map<boolean, Mats>();

export function mats(hoch: boolean): Mats {
  let m = byTier.get(hoch);
  if (m) return m;
  const size = texSize(hoch);
  const soft = new THREE.Vector2(0.8, 0.8);
  m = {
    size,
    floor: toon({
      ...surfaceParams(wood(size, { planks: 6, base: PAL.woodMid, light: PAL.woodLight, seed: 2, knots: 3 }), [5, 2.5]),
      rim: 0,
      normalScale: soft,
    }),
    panel: toon({
      ...surfaceParams(wood(size, { planks: 5, base: PAL.woodLight, light: PAL.woodPale, seed: 5, rings: 6 }), [6, 1]),
      rim: 0,
    }),
    plaster: toon({ ...surfaceParams(plaster(size), [3, 1.5]), rim: 0 }),
    beam: toon({
      ...surfaceParams(wood(size, { base: PAL.woodDark, light: PAL.woodMid, seed: 8, rings: 14, knots: 1 }), [1, 4]),
      rim: 0.15,
    }),
    table: toon({
      // The table fills the lower half of the picture: twice the texels of everything else.
      ...surfaceParams(wood(size * 2, { planks: 5, base: '#7d5138', light: '#b58a62', seed: 3, rings: 6 })),
      rim: 0.1,
    }),
    chair: toon({
      ...surfaceParams(wood(size, { base: PAL.woodLight, light: PAL.woodPale, seed: 21, rings: 8, knots: 1 })),
      rim: 0.3,
    }),
    furniture: toon({
      ...surfaceParams(wood(size, { base: PAL.woodMid, light: PAL.woodLight, seed: 23, rings: 10, knots: 1 })),
      rim: 0.25,
    }),
    tiles: toon({ ...surfaceParams(tiles(size)), rim: 0.2 }),
    iron: toon({ ...surfaceParams(iron(size)), metalness: 0.6, rim: 0.35 }),
    brass: toon({ ...surfaceParams(brass(size)), metalness: 1, rim: 0.2 }),
    ember: toon({ color: '#3a1004', emissive: PAL.ember, emissiveIntensity: 2.2, roughness: 1, rim: 0 }),
  };
  // Lacquer on the table: it mirrors the window, the neon and the lamp in long soft streaks.
  m.table.roughness = 0.46;
  for (const k of ['table', 'tiles'] as const) m[k].userData.glossy = true;
  byTier.set(hoch, m);
  return m;
}
