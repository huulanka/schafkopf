import { type Card, type Seat, fullDeck } from './cards';
import { Round } from './round';
import type { SeatView } from './table';

/**
 * Rebuild the current deal from what one seat may see: a redacted `Round` (other hands empty, their sizes
 * in `counts`) equal to what `Table.roundFor(seat)` gives at the same moment.
 *
 * This is how a seat that does not hold the table, such as an online guest, gets a working round: legal
 * moves, the known parties, voids, points and tricks all come from replaying the public plays of the view
 * on top of the own hand. Returns null before the first deal.
 */
export function roundFromView(v: SeatView): Round | null {
  if (!v.deal) return null;
  const { dealer, perHand, bock } = v.deal;
  const me = v.seat;
  const plays = [...v.tricks.flatMap(t => t.cards), ...v.trick];
  // The own cards at the start of the deal: what is left plus what was already played.
  const own = [...v.hand, ...plays.filter(p => p.seat === me).map(p => p.card)];
  const R = new Round(dealer, Math.random, deckFor(dealer, perHand, me, own), perHand === 6);
  R.bock = bock;
  R.klopf = v.klopf.slice();
  if (v.game) R.setGame(v.game, v.player);
  const r = R.redact(me);
  // setGame looked for the called ace in made-up hands; only what the viewer knows counts.
  r.partner = v.partner;
  r.hands[me] = own.slice();
  for (const p of plays) r.play(p.seat, p.card, p.seat !== me);
  r.hands[me] = v.hand.slice();
  r.counts = v.handSizes.slice();
  r.kontra = v.kontra;
  r.re = v.re;
  return r;
}

/**
 * A deck that deals `own` to `me` (in dealing order: first packet first) and the remaining cards, in any
 * order, to the other seats. Only the viewer's hand is real; the others are emptied by `redact`.
 */
function deckFor(dealer: Seat, perHand: number, me: Seat, own: Card[]): Card[] {
  const short = perHand === 6;
  const rest = fullDeck(short).filter(c => !own.includes(c));
  const mine = own.slice();
  // During Klopfen only the first packet is known; fill up the own second packet with unknown cards.
  while (mine.length < perHand) mine.push(rest.pop()!);
  const order = [1, 2, 3, 4].map(k => ((dealer + k) % 4) as Seat);
  const packet = perHand / 2;
  const deck: Card[] = [];
  let m = 0;
  for (let pass = 0; pass < 2; pass++)
    for (const s of order) for (let j = 0; j < packet; j++) deck.push(s === me ? mine[m++]! : rest.pop()!);
  return deck;
}
