import {
  type Card,
  type Game,
  type Rng,
  type Seat,
  type Table,
  gameOptions,
  gameRank,
  mulberry32,
  sameGame,
} from '../../src/engine';
import { OpenDeal, moneyAt } from '../../src/ai/solver';
import { sampleWorlds } from '../../src/ai/worlds';
import { announcementsOf } from './announcements';

/**
 * The lab's reference evaluator: double-dummy Perfect-Information Monte Carlo (DD-PIMC).
 *
 * For a decision of `seat`, the hidden cards are drawn uniformly from all worlds consistent with what the seat knows
 * (`sampleWorlds`), each world is solved exactly with open cards (`OpenDeal`), and the money the seat ends with is
 * averaged. A grade therefore means "agrees with a strong reference player", not "optimal": PIMC assumes everybody
 * plays as if they could see all cards afterwards (strategy fusion). Values are in cents for `seat`.
 */

export interface Option<T> {
  value: T;
  /** Expected money for the seat in cents. */
  ev: number;
}

export interface Grade<T> {
  /** Every option, best first. */
  options: Option<T>[];
  worlds: number;
  method: 'exact' | 'rejection';
}

/** Expected value of every legal card for `seat`, which must be on turn in the card play of `table`. */
export function gradePlay(table: Table, seat: Seat, nWorlds = 32, rng: Rng = mulberry32(0xdd)): Grade<Card> {
  if (table.phase !== 'play' || table.turn !== seat) throw new Error('gradePlay: not this seat’s card to play');
  const view = table.roundFor(seat);
  const set = sampleWorlds(view, seat, nWorlds, rng, announcementsOf(table));
  const sum = new Map<Card, number>();
  for (const w of set.worlds)
    for (const { card, level } of OpenDeal.fromRound(w).values())
      sum.set(card, (sum.get(card) ?? 0) + moneyAt(w, seat, level, table.tarif));
  const options = [...sum].map(([value, s]) => ({ value, ev: s / set.worlds.length })).sort((a, b) => b.ev - a.ev);
  return { options, worlds: set.worlds.length, method: set.method };
}

/**
 * Expected value of every bid `seat` may make now: each game as if the seat played it as declarer against perfect
 * double-dummy defence, and passing as 0. Later bids, Kontra and Re of the others are not modelled; this is the
 * usual "hand value" approximation and is reported as such. Worlds respect the earlier bids of the deal.
 */
export function gradeBid(table: Table, seat: Seat, nWorlds = 24, rng: Rng = mulberry32(0xb1d)): Grade<Game | null> {
  if (table.phase !== 'bid' || table.turn !== seat) throw new Error('gradeBid: not this seat’s bid');
  const R = table.round!;
  const ann = announcementsOf(table);
  const min = Math.max(0, ...(ann.bids ?? []).filter(b => b.game).map(b => gameRank(b.game!)));
  const games = gameOptions(R.hands[seat]!, table.rules).filter(g => gameRank(g) > min && !g.sie);
  const own = new Set(R.hands[seat]);
  const unseen = R.deck.filter(c => !own.has(c));
  const others = [0, 1, 2, 3].filter(s => s !== seat) as Seat[];
  // Worlds at bidding time: the other hands, consistent with the bids made so far.
  const worlds: Card[][][] = [];
  let proposals = 0;
  while (worlds.length < nWorlds) {
    if (++proposals > 200_000) throw new Error('gradeBid: no hands consistent with the bids');
    const d = unseen.slice();
    for (let i = d.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [d[i], d[j]] = [d[j]!, d[i]!];
    }
    const hands: Card[][] = [[], [], [], []];
    hands[seat] = R.hands[seat]!.slice();
    others.forEach((s, k) => (hands[s] = d.slice(k * R.perHand, (k + 1) * R.perHand)));
    const ok = (ann.bids ?? []).every(
      b => !b.game || gameOptions(hands[b.seat]!, table.rules).some(x => sameGame(x, b.game)),
    );
    if (ok) worlds.push(hands);
  }
  const options: Option<Game | null>[] = [{ value: null, ev: 0 }];
  for (const g of games) {
    let s = 0;
    for (const hands of worlds) {
      const w = R.clone();
      w.hands = hands.map(h => h.slice());
      w.setGame(g, seat);
      s += moneyAt(w, seat, OpenDeal.fromRound(w).level(), table.tarif);
    }
    options.push({ value: g, ev: s / worlds.length });
  }
  options.sort((a, b) => b.ev - a.ev);
  return { options, worlds: worlds.length, method: 'rejection' };
}

/** The loss of a choice: how many cents worse than the best option (0 for the best). */
export function lossOf<T>(g: Grade<T>, same: (x: T) => boolean): number {
  const chosen = g.options.find(o => same(o.value));
  if (!chosen) throw new Error('lossOf: the chosen option was not graded');
  return g.options[0]!.ev - chosen.ev;
}
