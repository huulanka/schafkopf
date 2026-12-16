import { type Card, type Suit, SUITS, SUIT_NAME, OBER, UNTER } from './cards';

/** All game types ("Spielarten"). */
export type GameType = 'sau' | 'solo' | 'wenz' | 'geier' | 'farbwenz' | 'bettel' | 'ramsch';

export interface Game {
  type: GameType;
  /** Called suit (Sauspiel) or trump suit (Solo, Farbwenz). */
  suit?: Suit;
  /** Tout: the declarer must take every trick; counts double. */
  tout?: boolean;
  /** Sie: all four Ober and Unter in one hand; counts fourfold. */
  sie?: boolean;
}

/** Optional games that can be switched on and off in the settings. */
export interface RuleOptions {
  ramsch: boolean;
  geier: boolean;
  farbwenz: boolean;
  bettel: boolean;
  /** Kurzer Schafkopf: 24 cards without 8s and 7s, six per hand. */
  kurz?: boolean;
  /** Bockrunden: after a Re, a 60:60 or a Sie the next four games count double. */
  bock?: boolean;
  /** Stock: when the cards are thrown in, everybody pays into a pot that the next winning party takes. */
  stock?: boolean;
  /** Klopfen after the first packet (default on; tournaments play without). */
  klopfen?: boolean;
}

export const DEFAULT_RULES: RuleOptions = {
  ramsch: true,
  geier: true,
  farbwenz: false,
  bettel: false,
  kurz: false,
  bock: false,
  stock: false,
};

const BASE_RANK: Record<Exclude<GameType, 'ramsch'>, number> = {
  sau: 1,
  bettel: 2,
  wenz: 3,
  geier: 3,
  farbwenz: 4,
  solo: 5,
};
const SOLO_TYPES = new Set<GameType>(['solo', 'wenz', 'geier', 'farbwenz']);

/** Bidding rank: a higher game overrides a lower one; ties go to the earlier seat. */
export function gameRank(g: Game): number {
  if (g.type === 'ramsch') return 0;
  if (g.sie) return 100;
  return BASE_RANK[g.type] + (g.tout ? 10 : 0);
}

/** Can be played as Tout (solo games only). */
export const canTout = (t: GameType): boolean => SOLO_TYPES.has(t);
/** One against three. */
export const isSolo = (g: Game): boolean => SOLO_TYPES.has(g.type) || g.type === 'bettel';

/** A suit can be called if it isn't Herz, you don't hold its Sau, and you hold a non-trump card of it. */
export function canCall(hand: readonly Card[], s: Suit): boolean {
  if (s === 'H' || hand.includes(`${s}A`)) return false;
  return hand.some(c => c[0] === s && c[1] !== 'O' && c[1] !== 'U');
}

export const hasSie = (hand: readonly Card[]): boolean => [...OBER, ...UNTER].every(c => hand.includes(c));

/** Every game the given hand may announce under the given rule options. */
export function gameOptions(hand: readonly Card[], rules: RuleOptions): Game[] {
  const list: Game[] = [];
  for (const s of ['E', 'G', 'S'] as const) if (canCall(hand, s)) list.push({ type: 'sau', suit: s });
  if (rules.bettel) list.push({ type: 'bettel' });
  list.push({ type: 'wenz' });
  if (rules.geier) list.push({ type: 'geier' });
  if (rules.farbwenz) for (const s of SUITS) list.push({ type: 'farbwenz', suit: s });
  for (const s of SUITS) list.push({ type: 'solo', suit: s });
  for (const g of list.slice()) if (canTout(g.type)) list.push({ ...g, tout: true });
  if (hasSie(hand)) list.push({ type: 'solo', suit: 'H', sie: true });
  return list;
}

export const sameGame = (a: Game | null, b: Game | null): boolean =>
  !!a && !!b && a.type === b.type && (a.suit ?? '') === (b.suit ?? '') && !!a.tout === !!b.tout && !!a.sie === !!b.sie;

/** Nicknames of the callable aces; the Schelln-Sau has a famously rude one. */
export const SAU_NICK: Record<'E' | 'G' | 'S', { mild: string; derb: string }> = {
  E: { mild: 'die Alte', derb: 'die Alte' },
  G: { mild: 'die Blaue', derb: 'die Blaue' },
  S: { mild: 'die Schelln', derb: 'die Hundsgfickte' },
};

export function gameName(g: Game | null, derb = true): string {
  if (!g) return '';
  if (g.sie) return 'Sie';
  const t = g.tout ? ' Tout' : '';
  switch (g.type) {
    case 'sau':
      return 'Sauspiel auf ' + SAU_NICK[g.suit as 'E' | 'G' | 'S'][derb ? 'derb' : 'mild'];
    case 'solo':
      return `${SUIT_NAME[g.suit!]}-Solo${t}`;
    case 'wenz':
      return 'Wenz' + t;
    case 'farbwenz':
      return `${SUIT_NAME[g.suit!]}-Wenz${t}`;
    case 'geier':
      return 'Geier' + t;
    case 'bettel':
      return 'Bettel';
    case 'ramsch':
      return 'Ramsch';
  }
}
