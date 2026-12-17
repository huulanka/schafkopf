/**
 * The colours of the tavern, one place for all of them (see docs/art-direction.md). Everything generated in
 * code takes its colours from here, so room, props, people, cards and portraits stay one family.
 */
export const PAL = {
  // Wood, from the old dark beams to the honey-coloured pine of the panelling.
  woodDark: '#3e2414',
  woodMid: '#6e4226',
  woodLight: '#a8703f',
  woodPale: '#c99a62',
  // Walls and ceiling.
  plaster: '#e6cfa4',
  plasterShade: '#a8845e',
  // Glazed stove tiles.
  tileGreen: '#3f6e4c',
  tileGlaze: '#7fae7c',
  // Metals.
  brass: '#c9963a',
  iron: '#2b2523',
  pewter: '#9a9a94',
  // Accents of Bavaria and the house.
  blue: '#2f6db5',
  red: '#a8242f',
  loden: '#3f6b38',
  linen: '#efe6d2',
  // Light.
  lamp: '#ffb46a',
  ember: '#ff7a2a',
  rim: '#ffc98a',
  dusk: '#5b78d0',
  duskDeep: '#1a2650',
  fillSky: '#3a2a40',
  fillGround: '#1a0d05',
  fog: '#1a0e07',
  night: '#0b0604',
} as const;

export type PaletteKey = keyof typeof PAL;
