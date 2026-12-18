import { type Card, type Rng, type Seat, type Table, SEATS, mulberry32 } from '../../src/engine';
import { enumerateWorlds, sampleWorlds } from '../../src/ai/worlds';
import { announcementsOf } from './announcements';

/**
 * The honest posterior of `seat` about the hidden cards: the distribution over all worlds consistent with what the
 * seat has seen (cards, the rules, bids, Kontra and Re), each equally likely. It is the ground truth that belief
 * probes are scored against. Exact when the consistent worlds can be enumerated, otherwise estimated from samples.
 */
export interface Posterior {
  /** For each hidden card, the probability that each seat holds it now (the viewer's own entry is 0). */
  holds: Map<Card, number[]>;
  /** Sauspiel: probability that each seat is the declarer's partner; null for other games. */
  partner: number[] | null;
  method: 'exact' | 'sampled';
  worlds: number;
}

export function posterior(table: Table, seat: Seat, samples = 400, rng: Rng = mulberry32(0xbe1)): Posterior {
  const view = table.roundFor(seat);
  const ann = announcementsOf(table);
  const all = enumerateWorlds(view, seat, ann);
  const hands = all ?? sampleWorlds(view, seat, samples, rng, ann).worlds.map(w => w.hands);
  const holds = new Map<Card, number[]>();
  const sau = view.game?.type === 'sau' ? (`${view.game.suit}A` as Card) : null;
  const partner = sau ? [0, 0, 0, 0] : null;
  for (const h of hands)
    for (const s of SEATS) {
      if (s === seat) continue;
      for (const c of h[s]!) {
        const p = holds.get(c) ?? [0, 0, 0, 0];
        p[s]! += 1 / hands.length;
        holds.set(c, p);
      }
    }
  if (partner && sau) {
    // The partner is whoever held the Ace at the start: now, or as the card they played.
    for (const h of hands) {
      const holder =
        SEATS.find(s => h[s]!.includes(sau)) ??
        [...view.tricks.flatMap(t => t.cards), ...view.trick].find(p => p.card === sau)?.seat;
      if (holder != null) partner[holder]! += 1 / hands.length;
    }
    if (view.hands[seat]!.includes(sau)) {
      partner.fill(0);
      partner[seat] = 1;
    }
  }
  return { holds, partner, method: all ? 'exact' : 'sampled', worlds: hands.length };
}
