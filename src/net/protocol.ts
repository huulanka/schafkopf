import {
  type Action,
  type Card,
  type Game,
  type GameType,
  type Seat,
  type SeatView,
  type TableEvent,
  fullDeck,
} from '../engine';
import type { Look } from '../characters/types';

/**
 * The messages of an online table. Version 1. Everything that comes from the network is `unknown` until
 * one of the `parse…` functions has checked it: a guest can only send a join and its own actions, names
 * are short plain text and a figure's look is built from known parts and colours only (it ends up in SVG).
 *
 * Seats in messages are absolute (the host's numbering); a guest turns them to its own view (`rotate.ts`).
 */
export const PROTOCOL = 1;

/** Who sits at a seat, as everybody at the table sees it. */
export interface SeatInfo {
  kind: 'host' | 'guest' | 'ai';
  name: string;
  /** Guests and the host bring their own figure; AI seats are one of the Stammtisch characters. */
  look?: Look;
  char?: string;
  online: boolean;
}

/** The actions a player can take for its seat (dealing and rule changes are the host's). */
export type SeatAction = Extract<Action, { seat: Seat }>;

export type ToHost =
  { v: 1; t: 'join'; name: string; look: Look; token: string } | { v: 1; t: 'act'; action: SeatAction };

export type ToGuest =
  /** Who sits where; `you` is the receiver's seat. */
  | { v: 1; t: 'seats'; you: Seat; seats: SeatInfo[] }
  /** What happened, and the receiver's view of the table afterwards. */
  | { v: 1; t: 'update'; events: TableEvent[]; view: SeatView }
  | { v: 1; t: 'refused'; reason: string }
  | { v: 1; t: 'full' };

// ---- checks -------------------------------------------------------------------------------------------

type Obj = Record<string, unknown>;
const isObj = (x: unknown): x is Obj => typeof x === 'object' && x !== null && !Array.isArray(x);
const isSeat = (x: unknown): x is Seat => x === 0 || x === 1 || x === 2 || x === 3;
const isBool = (x: unknown): x is boolean => typeof x === 'boolean';
const oneOf = <T extends string>(x: unknown, list: readonly T[]): x is T => list.includes(x as T);
const CARDS = new Set<string>(fullDeck());
const isCard = (x: unknown): x is Card => typeof x === 'string' && CARDS.has(x);
const COLOR = /^#[0-9a-fA-F]{3,8}$/;
const isColor = (x: unknown): x is string => typeof x === 'string' && COLOR.test(x);
const TOKEN = /^[a-z0-9]{8,32}$/;

const GAME_TYPES: readonly GameType[] = ['sau', 'solo', 'wenz', 'geier', 'farbwenz', 'bettel', 'ramsch'];
const SUITS = ['E', 'G', 'H', 'S'] as const;

/** A name to show at the table: plain text, trimmed, at most 20 characters, never empty. */
export function cleanName(x: unknown): string | null {
  if (typeof x !== 'string') return null;
  const n = x
    .replace(/[\p{Cc}<>]/gu, '')
    .trim()
    .slice(0, 20);
  return n || null;
}

export function parseGame(x: unknown): Game | null {
  if (!isObj(x) || !oneOf(x.type, GAME_TYPES)) return null;
  const g: Game = { type: x.type };
  if (x.suit !== undefined) {
    if (!oneOf(x.suit, SUITS)) return null;
    g.suit = x.suit;
  }
  if (x.tout !== undefined) {
    if (!isBool(x.tout)) return null;
    if (x.tout) g.tout = true;
  }
  if (x.sie !== undefined) {
    if (!isBool(x.sie)) return null;
    if (x.sie) g.sie = true;
  }
  return g;
}

export function parseAction(x: unknown): SeatAction | null {
  if (!isObj(x) || !isSeat(x.seat)) return null;
  const seat = x.seat;
  switch (x.type) {
    case 'klopf':
    case 'kontra':
    case 're':
      return isBool(x.yes) ? { type: x.type, seat, yes: x.yes } : null;
    case 'bid': {
      if (x.game === null) return { type: 'bid', seat, game: null };
      const game = parseGame(x.game);
      return game ? { type: 'bid', seat, game } : null;
    }
    case 'play':
      return isCard(x.card) ? { type: 'play', seat, card: x.card } : null;
    default:
      // `deal` and `rules` are the host's business.
      return null;
  }
}

const HAIR = ['bald', 'short', 'bun', 'parted', 'curly', 'undercut'] as const;
const HATS = ['tirolerhut', 'kopftuch', 'kappe', 'beanie', 'pileolus'] as const;
const BEARDS = ['full', 'stubble', 'goatee'] as const;
const MUSTACHES = ['walrus', 'thin'] as const;
const GLASSES = ['round', 'hipster'] as const;
const OUTFITS = ['janker', 'dirndl', 'anzug', 'soutane', 'stallgwand', 'hoodie'] as const;
const AGES = ['young', 'mid', 'old'] as const;

/** A figure's look, rebuilt field by field from known values; anything else makes it invalid. */
export function parseLook(x: unknown): Look | null {
  if (!isObj(x)) return null;
  const colors = ['bg', 'skin', 'cheeks', 'hair', 'outfitColor', 'accent'] as const;
  if (!colors.every(k => isColor(x[k]))) return null;
  if (!oneOf(x.hairStyle, HAIR) || !oneOf(x.outfit, OUTFITS) || !oneOf(x.age, AGES)) return null;
  const l: Look = {
    bg: x.bg as string,
    skin: x.skin as string,
    cheeks: x.cheeks as string,
    hair: x.hair as string,
    hairStyle: x.hairStyle,
    outfit: x.outfit,
    outfitColor: x.outfitColor as string,
    accent: x.accent as string,
    age: x.age,
  };
  const opt = <K extends keyof Look>(k: K, ok: (v: unknown) => boolean): boolean => {
    if (x[k] === undefined) return true;
    if (!ok(x[k])) return false;
    l[k] = x[k] as Look[K];
    return true;
  };
  const fine =
    opt('hat', v => oneOf(v, HATS)) &&
    opt('hatColor', isColor) &&
    opt('beard', v => oneOf(v, BEARDS)) &&
    opt('beardColor', isColor) &&
    opt('mustache', v => oneOf(v, MUSTACHES)) &&
    opt('glasses', v => oneOf(v, GLASSES)) &&
    opt('earrings', isBool) &&
    opt('body', v => v === 'm' || v === 'w');
  return fine ? l : null;
}

/** A message a guest sent to the host, or null if it is not one. */
export function parseToHost(x: unknown): ToHost | null {
  if (!isObj(x) || x.v !== PROTOCOL) return null;
  if (x.t === 'join') {
    const name = cleanName(x.name);
    const look = parseLook(x.look);
    if (!name || !look || typeof x.token !== 'string' || !TOKEN.test(x.token)) return null;
    return { v: 1, t: 'join', name, look, token: x.token };
  }
  if (x.t === 'act') {
    const action = parseAction(x.action);
    return action ? { v: 1, t: 'act', action } : null;
  }
  return null;
}

function parseSeatInfo(x: unknown): SeatInfo | null {
  if (!isObj(x) || !oneOf(x.kind, ['host', 'guest', 'ai'] as const) || !isBool(x.online)) return null;
  const name = cleanName(x.name);
  if (!name) return null;
  const s: SeatInfo = { kind: x.kind, name, online: x.online };
  if (x.look !== undefined) {
    const look = parseLook(x.look);
    if (!look) return null;
    s.look = look;
  }
  if (x.char !== undefined) {
    if (typeof x.char !== 'string' || !/^[a-z]{1,16}$/.test(x.char)) return null;
    s.char = x.char;
  }
  return s;
}

/**
 * A message from the host, or null. The host runs the rules, so its views and events are taken as they
 * are once their outline fits; names and looks, which end up in the page, are checked in full.
 */
export function parseToGuest(x: unknown): ToGuest | null {
  if (!isObj(x) || x.v !== PROTOCOL) return null;
  switch (x.t) {
    case 'seats': {
      if (!isSeat(x.you) || !Array.isArray(x.seats) || x.seats.length !== 4) return null;
      const seats = x.seats.map(parseSeatInfo);
      return seats.every(s => s) ? { v: 1, t: 'seats', you: x.you, seats: seats as SeatInfo[] } : null;
    }
    case 'update': {
      const v = x.view;
      if (!Array.isArray(x.events) || !isObj(v) || !isSeat(v.seat) || !Array.isArray(v.hand)) return null;
      if (!v.hand.every(isCard) || !x.events.every(e => isObj(e) && typeof e.type === 'string')) return null;
      return { v: 1, t: 'update', events: x.events as TableEvent[], view: v as unknown as SeatView };
    }
    case 'refused':
      return typeof x.reason === 'string' ? { v: 1, t: 'refused', reason: x.reason.slice(0, 200) } : null;
    case 'full':
      return { v: 1, t: 'full' };
    default:
      return null;
  }
}
