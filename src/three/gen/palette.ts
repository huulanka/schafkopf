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
  rim: '#ffa59a',
  dusk: '#6f84c4',
  duskDeep: '#26304f',
  // The evening sky through the window, from the top down, and the neon on the wall.
  skyHigh: '#3a2470',
  skyMid: '#d2407e',
  skyLow: '#ff8a3a',
  sun: '#ffd27a',
  neon: '#ff3d8b',
  /** Second light: the lamps over the bar behind the player. */
  bar: '#ffe3cc',
  fillSky: '#7d70b8',
  fillGround: '#6a3f3a',
  fog: '#2c1420',
  night: '#0b0604',
} as const;

export type PaletteKey = keyof typeof PAL;
