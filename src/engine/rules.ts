import { type Card, SUIT_NAME } from './cards';
import type { GameContext } from './context';
import type { Game } from './games';

/**
 * Cards a player may play.
 *
 * Besides "follow suit" (trump counts as its own suit, there is no obligation to
 * win a trick) the Sauspiel adds the Rufsau rules for the holder of the called ace:
 * - when the called suit is led for the first time ("gesucht"), the ace must be played;
 * - the ace may not be discarded on another suit while the suit hasn't been searched;
 * - the holder may only lead the called suit with the ace itself, unless they hold
 *   four or more cards of it ("davonlaufen").
 */
export function legalMoves(
  hand: readonly Card[],
  trick: readonly Card[],
  game: Game | null,
  ctx: GameContext,
  searched: boolean,
): Card[] {
  const sau = game?.type === 'sau' && !searched;
  const ace = sau ? (`${game.suit}A` as Card) : null;
  const hasAce = !!ace && hand.includes(ace);
  if (trick.length === 0) {
    if (hasAce) {
      const n = hand.filter(c => ctx.eff(c) === game!.suit).length;
      if (n < 4) return hand.filter(c => ctx.eff(c) !== game!.suit || c === ace);
    }
    return hand.slice();
  }
  const led = ctx.eff(trick[0]!);
  const follow = hand.filter(c => ctx.eff(c) === led);
  if (hasAce) {
    if (led === game!.suit) return [ace];
    if (follow.length) return follow;
    const others = hand.filter(c => c !== ace);
    return others.length ? others : [ace];
  }
  return follow.length ? follow : hand.slice();
}

/** Human-readable (Bavarian) reason why `card` is not allowed right now. */
export function illegalReason(
  hand: readonly Card[],
  trick: readonly Card[],
  game: Game,
  ctx: GameContext,
  searched: boolean,
  card: Card,
): string {
  const ace = game.type === 'sau' ? (`${game.suit}A` as Card) : null;
  if (trick.length === 0)
    return 'Davonlaufen geht erst ab vier Karten der Ruffarbe – spiel die Rufsau oder was anders.';
  const led = ctx.eff(trick[0]!);
  if (ace && hand.includes(ace) && !searched && led === game.suit)
    return 'Die Ruffarbe is gsuacht – jetzt muasst de Rufsau spuin.';
  if (hand.some(c => ctx.eff(c) === led))
    return led === 'T'
      ? 'Trumpf is ausgspuit – Trumpf muasst zugeben.'
      : `${SUIT_NAME[led]} is ausgspuit – de Farb muasst bedienen.`;
  if (card === ace) return 'Die Rufsau derf ned abgschmiert werdn, solang ned gsuacht is.';
  return 'Ned erlaubt.';
}
