/** Cards of the Bavarian deck (Bayerisches Blatt, 32 cards). */

export const SUITS = ['E', 'G', 'H', 'S'] as const;
export const RANKS = ['A', '10', 'K', 'O', 'U', '9', '8', '7'] as const;

export type Suit = (typeof SUITS)[number];
export type Rank = (typeof RANKS)[number];
/** A card is encoded as suit + rank, e.g. `EO` (Eichel-Ober) or `H10` (Herz-Zehn). */
export type Card = `${Suit}${Rank}`;
/** Seat index: 0 is the human (bottom), 1..3 clockwise. */
export type Seat = 0 | 1 | 2 | 3;
export const SEATS: readonly Seat[] = [0, 1, 2, 3];

/** Card points ("Augen"). The whole deck has 120. */
export const POINTS: Record<Rank, number> = { A: 11, '10': 10, K: 4, O: 3, U: 2, '9': 0, '8': 0, '7': 0 };

export const SUIT_NAME: Record<Suit, string> = { E: 'Eichel', G: 'Gras', H: 'Herz', S: 'Schelln' };
export const RANK_NAME: Record<Rank, string> = {
  A: 'Sau',
  '10': 'Zehner',
  K: 'Kini',
  O: 'Ober',
  U: 'Unter',
  '9': 'Neuner',
  '8': 'Achter',
  '7': 'Siebener',
};

export const suitOf = (c: Card): Suit => c[0] as Suit;
export const rankOf = (c: Card): Rank => c.slice(1) as Rank;
export const points = (c: Card): number => POINTS[rankOf(c)];
export const sumPoints = (cards: readonly Card[]): number => cards.reduce((a, c) => a + points(c), 0);
export const cardName = (c: Card): string => `${SUIT_NAME[suitOf(c)]}-${RANK_NAME[rankOf(c)]}`;
export const card = (s: Suit, r: Rank): Card => `${s}${r}`;
export const nextSeat = (s: Seat, k = 1): Seat => ((s + k) % 4) as Seat;

export function fullDeck(): Card[] {
  const d: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) d.push(card(s, r));
  return d;
}

export function shuffle<T>(a: T[], rng: () => number = Math.random): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export const OBER: readonly Card[] = ['EO', 'GO', 'HO', 'SO'];
export const UNTER: readonly Card[] = ['EU', 'GU', 'HU', 'SU'];
