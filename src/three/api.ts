import type { Card, Seat } from '../engine';
import type { Look, Mood } from '../characters/types';

/**
 * The contract between the game and the 3D tavern. The game bundle only knows these types; three.js and
 * the scene live in a separate module that is loaded on demand (see `ui/view3d.ts`).
 */

export type Quality = 'hoch' | 'mittel';
export type Sound = 'karte' | 'knall' | 'stich';
/** Cinematic camera moments: somebody knocks, the called ace falls, the last trick of a Tout. */
export type Moment = 'klopf' | 'rufsau' | 'tout';
export type Gesture = 'play' | 'slam' | 'wave' | 'hit' | 'drink' | 'cheer' | 'pound';

/** Where one card of the player's hand is on the screen, read from the DOM hand every frame. */
export interface HandSpot {
  card: Card;
  /** Centre and width in CSS pixels, roll in radians (clockwise). */
  x: number;
  y: number;
  w: number;
  roll: number;
  /** Above the other cards (hovered, focused or dragged). */
  top: boolean;
  /** Marked as legal / greyed out as not allowed. */
  glow: boolean;
  dim: boolean;
}

export interface TavernOptions {
  /** @deprecated Unused: the tavern has no asset files any more, everything is built in code. */
  assets: string;
  /** Animation time factor of the game (1 = normal, smaller = faster). */
  speed: () => number;
  quality: Quality;
  sound: (s: Sound) => void;
  /**
   * The player's own hand: its canvas, and where the cards are right now (null: the DOM shows the hand itself,
   * as on upright phones).
   */
  hand?: { canvas: HTMLCanvasElement; spots: () => readonly HandSpot[] | null };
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
  /** The camera leans in for a moment; 'tout' also slows the cards down. The game keeps these rare. */
  moment(m: Moment, seat: Seat): void;
  /**
   * A rare big moment: the figure at `seat` pounds the table with both fists, the camera jolts and everything
   * on the table jumps and lands again. Resolves when it has settled.
   */
  pound(seat: Seat): Promise<void>;
  /** Who sits at seats 1–3 (the human is seat 0 and not shown). Loads their models on first use. */
  setPeople(looks: readonly (Look | null)[]): Promise<void>;
  gesture(seat: Seat, g: Gesture): void;
  /** Shows a mood on a face for `hold` seconds (default: until the next mood). */
  mood(seat: Seat, m: Mood, hold?: number): void;
  /** Moves a figure's lips while it speaks (a quip, or voice chat). */
  speaking(seat: Seat, seconds: number): void;
  dispose(): void;
}

export type CreateTavern = (canvas: HTMLCanvasElement, opts: TavernOptions) => Tavern;

export interface AtelierOptions {
  /** Characters to show as figures (their looks come from the game bundle). */
  figures?: readonly { id: string; label: string; look: Look }[];
  /** Building progress between 0 and 1. */
  progress?: (p: number) => void;
}

/** The look-dev view (`?ansicht=atelier`): every generated asset on a turntable. */
export interface Atelier {
  readonly ready: Promise<void>;
  dispose(): void;
}

export type CreateAtelier = (host: HTMLElement, opts: AtelierOptions) => Atelier;
