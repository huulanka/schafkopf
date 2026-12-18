import { type Card, type Game, type Rank, type Suit, rankOf, suitOf } from '../../src/engine';

/** English names with the Bavarian term, so a model that knows either can follow. */
export const SUIT_EN: Record<Suit, string> = { E: 'Acorns', G: 'Leaves', H: 'Hearts', S: 'Bells' };
const SUIT_DE: Record<Suit, string> = { E: 'Eichel', G: 'Gras', H: 'Herz', S: 'Schelln' };
const RANK_EN: Record<Rank, string> = {
  A: 'Ace',
  '10': 'Ten',
  K: 'King',
  O: 'Ober',
  U: 'Unter',
  '9': 'Nine',
  '8': 'Eight',
  '7': 'Seven',
};

/** `HO (Ober of Hearts)` – the code is what the model sees everywhere else. */
export const cardLabel = (c: Card): string => `${c} (${RANK_EN[rankOf(c)]} of ${SUIT_EN[suitOf(c)]})`;

export function gameLabel(g: Game): string {
  const tout = g.tout ? ' Tout' : '';
  if (g.sie) return 'Sie (all Obers and Unters)';
  switch (g.type) {
    case 'sau':
      return `Sauspiel calling the ${SUIT_EN[g.suit!]} Ace (${SUIT_DE[g.suit!]}-Sau)`;
    case 'solo':
      return `${SUIT_EN[g.suit!]} Solo${tout} (${SUIT_DE[g.suit!]}-Solo${tout})`;
    case 'wenz':
      return `Wenz${tout}`;
    default:
      return g.type + tout;
  }
}
