import { type Card, type Suit, type Rank, OBER, UNTER, suitOf, rankOf } from './cards';
import type { Game } from './games';

/** Effective suit of a card in a game: a real suit, or `T` for trump. */
export type EffSuit = Suit | 'T';

/** Everything that depends on the game type: which cards are trump and how cards rank. */
export interface GameContext {
  /** Trumps from highest to lowest. */
  readonly trumps: readonly Card[];
  /** Plain-suit order from highest to lowest. */
  readonly suitOrder: readonly Rank[];
  isTrump(c: Card): boolean;
  eff(c: Card): EffSuit;
  /** Comparable strength; only meaningful between cards of the same effective suit. */
  str(c: Card): number;
}

const ORDER: Record<'std' | 'wenz' | 'geier' | 'bettel', Rank[]> = {
  std: ['A', '10', 'K', '9', '8', '7'],
  wenz: ['A', '10', 'K', 'O', '9', '8', '7'],
  geier: ['A', '10', 'K', 'U', '9', '8', '7'],
  bettel: ['A', 'K', 'O', 'U', '10', '9', '8', '7'],
};

const cache = new Map<string, GameContext>();

export function makeCtx(g: Pick<Game, 'type' | 'suit'>): GameContext {
  const key = g.type + (g.suit ?? '');
  const hit = cache.get(key);
  if (hit) return hit;
  let trumps: Card[] = [];
  let so = ORDER.std;
  switch (g.type) {
    case 'sau':
    case 'ramsch':
      trumps = [...OBER, ...UNTER, ...ORDER.std.map(r => `H${r}` as Card)];
      break;
    case 'solo':
      trumps = [...OBER, ...UNTER, ...ORDER.std.map(r => `${g.suit}${r}` as Card)];
      break;
    case 'wenz':
      trumps = [...UNTER];
      so = ORDER.wenz;
      break;
    case 'farbwenz':
      trumps = [...UNTER, ...ORDER.wenz.map(r => `${g.suit}${r}` as Card)];
      so = ORDER.wenz;
      break;
    case 'geier':
      trumps = [...OBER];
      so = ORDER.geier;
      break;
    case 'bettel':
      so = ORDER.bettel;
      break;
  }
  const tIdx = new Map(trumps.map((c, i) => [c, i]));
  const isTrump = (c: Card) => tIdx.has(c);
  const ctx: GameContext = {
    trumps,
    suitOrder: so,
    isTrump,
    eff: c => (isTrump(c) ? 'T' : suitOf(c)),
    str: c => (isTrump(c) ? 100 - tIdx.get(c)! : 50 - so.indexOf(rankOf(c))),
  };
  cache.set(key, ctx);
  return ctx;
}

/** Trump context of the Sauspiel (also used for Ramsch and to sort an unannounced hand). */
export const SAU_CTX = makeCtx({ type: 'sau' });

/** Index of the winning card in a (possibly incomplete) trick. */
export function trickWinner(cards: readonly Card[], ctx: GameContext): number {
  let best = 0;
  for (let i = 1; i < cards.length; i++) {
    const c = cards[i]!;
    const b = cards[best]!;
    const ce = ctx.eff(c);
    const be = ctx.eff(b);
    if (ce === 'T' && be !== 'T') best = i;
    else if (ce === be && ctx.str(c) > ctx.str(b)) best = i;
  }
  return best;
}

const SUIT_SORT: Record<Suit, number> = { E: 0, G: 1, H: 2, S: 3 };

/** Trumps first (high to low), then suits in E-G-H-S order. */
export function sortHand(hand: readonly Card[], ctx: GameContext = SAU_CTX): Card[] {
  return hand.slice().sort((a, b) => {
    const ta = ctx.isTrump(a);
    const tb = ctx.isTrump(b);
    if (ta !== tb) return ta ? -1 : 1;
    if (!ta && suitOf(a) !== suitOf(b)) return SUIT_SORT[suitOf(a)] - SUIT_SORT[suitOf(b)];
    return ctx.str(b) - ctx.str(a);
  });
}
