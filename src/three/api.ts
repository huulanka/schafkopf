import type { Card, Seat } from '../engine';

/**
 * The contract between the game and the 3D tavern. The game bundle only knows these types; three.js and
 * the scene live in a separate module that is loaded on demand (see `ui/view3d.ts`).
 */

export type Quality = 'hoch' | 'mittel';
export type Sound = 'karte' | 'knall' | 'stich';

export interface TavernOptions {
  /** Folder with models, textures and the HDRI, ending in a slash. */
  assets: string;
  /** Animation time factor of the game (1 = normal, smaller = faster). */
  speed: () => number;
  quality: Quality;
  sound: (s: Sound) => void;
  /** Loading progress between 0 and 1. */
  progress?: (p: number) => void;
}

export interface Tavern {
  /** Resolves once models and textures are loaded and the first frame is drawn. */
  readonly ready: Promise<void>;
  /** Deals one packet: `pass` 0 clears the table first. `order` is the dealing order. */
  deal(order: readonly Seat[], perPacket: number, pass: 0 | 1): Promise<void>;
  play(seat: Seat, card: Card, slam: boolean): Promise<void>;
  collect(winner: Seat): Promise<void>;
  /** Removes all cards from the table. */
  clear(): void;
  /** Puts the table into a given state at once, e.g. when switching to 3D in the middle of a game. */
  sync(backs: readonly number[], trick: readonly { seat: Seat; card: Card }[]): void;
  shake(): void;
  dispose(): void;
}

export type CreateTavern = (canvas: HTMLCanvasElement, opts: TavernOptions) => Tavern;
