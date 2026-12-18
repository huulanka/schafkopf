import { type Card, type Seat, SEATS, canCall, gameOptions, legalMoves, sameGame } from '../engine';
import type { Game, RuleOptions } from '../engine/games';
import type { Round } from '../engine/round';
import { type Rng, mulberry32 } from '../engine/rng';

/**
 * Exact sampling of the hidden cards ("worlds") for the lab's reference evaluator.
 *
 * A world is a distribution of the cards `seat` cannot see to the other seats. It is **consistent** when everything
 * that happened could have happened with those hands: every card played was legal (following suit and the Rufsau
 * rules), every announced game was allowed for its hand (a Sauspiel needs a card of the called suit and not its
 * Ace), and Kontra and Re were said by the right party. Worlds are drawn uniformly from all consistent worlds – by
 * rejection from uniform deals, or by enumerating all deals when there are few. Nothing is relaxed: if no world can
 * be found, that is an error.
 *
 * "Uniform" means the honest posterior of a card counter: it uses what the rules reveal, not a model of how the
 * other players choose their cards or bids. (The game's Profi AI uses a faster, approximate sampler, `sampleWorld`.)
 */

/** Public announcements that constrain hands, from the table's log. */
export interface Announcements {
  /** Every bid of the deal, in order (also the ones that were overbid). */
  bids?: { seat: Seat; game: Game | null }[];
  /** Seats that said Kontra / Re. */
  kontra?: Seat[];
  re?: Seat[];
  rules?: RuleOptions;
}

/** Deals with at most this many possibilities are enumerated instead of sampled. */
export const ENUMERATE_LIMIT = 50_000;
/** Proposals tried by rejection sampling before giving up. */
const MAX_PROPOSALS = 400_000;

export interface WorldSet {
  worlds: Round[];
  /** `exact`: all consistent worlds were enumerated (then `worlds` is that list, sampled with replacement). */
  method: 'exact' | 'rejection';
  /** All consistent worlds when enumerated; for rejection sampling the share of proposals accepted. */
  consistent: number;
  acceptance: number;
}

/** What is fixed for a seat: its own cards, the cards played, and who must receive how many unseen cards. */
function frame(R: Round, seat: Seat) {
  const plays = [...R.tricks.flatMap(t => t.cards), ...R.trick];
  const played = new Set(plays.map(p => p.card));
  const own = new Set(R.hands[seat]);
  const unseen = R.deck.filter(c => !played.has(c) && !own.has(c));
  const others = SEATS.filter(s => s !== seat);
  const sizes = SEATS.map(s => (s === seat ? 0 : R.handSize(s)));
  if (unseen.length !== sizes.reduce((a, b) => a + b, 0)) throw new Error('hand sizes do not match the unseen cards');
  return { plays, unseen, others, sizes };
}

/**
 * Is `hands` (the current hands of all seats) consistent with everything `R` and `ann` reveal?
 * Exported for tests.
 */
export function isConsistent(R: Round, hands: Card[][], ann: Announcements = {}): boolean {
  const g = R.game!;
  const plays = [...R.tricks.flatMap(t => t.cards), ...R.trick];
  // The hands at the start of the card play: what is left plus what was played.
  const initial = hands.map(h => h.slice());
  for (const p of plays) initial[p.seat]!.push(p.card);

  // Announced games must have been allowed for the hand that announced them.
  if (g.type === 'sau' && R.player != null && !canCall(initial[R.player]!, g.suit!)) return false;
  if (ann.bids && ann.rules)
    for (const b of ann.bids)
      if (b.game && !gameOptions(initial[b.seat]!, ann.rules).some(x => sameGame(x, b.game))) return false;

  // Parties: in a Sauspiel the holder of the called Ace is the partner.
  if (g.type === 'sau') {
    const ace = `${g.suit}A` as Card;
    const partner = initial.findIndex(h => h.includes(ace));
    if (partner === R.player) return false;
    for (const s of ann.kontra ?? []) if (s === partner) return false;
    for (const s of ann.re ?? []) if (s !== R.player && s !== partner) return false;
  }

  // Every card played must have been legal with these hands.
  const h = initial.map(x => x.slice());
  let trick: Card[] = [];
  let searched = false;
  for (const p of plays) {
    if (!legalMoves(h[p.seat]!, trick, g, R.ctx, searched).includes(p.card)) return false;
    if (g.type === 'sau' && trick.length === 0 && R.ctx.eff(p.card) === g.suit) searched = true;
    h[p.seat]!.splice(h[p.seat]!.indexOf(p.card), 1);
    trick.push(p.card);
    if (trick.length === 4) trick = [];
  }
  return true;
}

/** A full-information copy of `R` with the given current hands. */
export function worldFrom(R: Round, hands: Card[][]): Round {
  const w = R.clone();
  w.hands = hands.map(h => h.slice());
  w.counts = null;
  const plays = [...R.tricks.flatMap(t => t.cards), ...R.trick];
  w.initialHands = hands.map(h => h.slice());
  for (const p of plays) w.initialHands[p.seat]!.push(p.card);
  const g = R.game!;
  if (g.type === 'sau') w.partner = w.initialHands.findIndex(x => x.includes(`${g.suit}A` as Card)) as Seat;
  return w;
}

/** Number of ways to deal the unseen cards to the seats with the given sizes (a multinomial coefficient). */
function dealCount(sizes: number[]): number {
  let n = 0;
  let count = 1;
  for (const k of sizes) {
    for (let i = 1; i <= k; i++) count = (count * (n + i)) / i;
    n += k;
  }
  return Math.round(count);
}

/** Every consistent world, or null if there are more than `ENUMERATE_LIMIT` deals to look at. */
export function enumerateWorlds(R: Round, seat: Seat, ann: Announcements = {}): Card[][][] | null {
  const { unseen, others, sizes } = frame(R, seat);
  if (dealCount(sizes) > ENUMERATE_LIMIT) return null;
  const out: Card[][][] = [];
  const hands: Card[][] = SEATS.map(s => (s === seat ? R.hands[seat]!.slice() : []));
  const voids = R.voids;
  const place = (i: number): void => {
    if (i === unseen.length) {
      if (isConsistent(R, hands, ann)) out.push(hands.map(h => h.slice()));
      return;
    }
    const c = unseen[i]!;
    for (const s of others) {
      if (hands[s]!.length >= sizes[s]!) continue;
      if (voids[s]!.has(R.ctx.eff(c))) continue;
      hands[s]!.push(c);
      place(i + 1);
      hands[s]!.pop();
    }
  };
  place(0);
  return out;
}

/**
 * `n` worlds drawn uniformly (with replacement) from all worlds consistent with what `seat` knows.
 * `R` may be the seat's redacted round. Throws if no consistent world exists or none can be found.
 */
export function sampleWorlds(
  R: Round,
  seat: Seat,
  n: number,
  rng: Rng = mulberry32(0x5eed),
  ann: Announcements = {},
  opts: { forceRejection?: boolean } = {},
): WorldSet {
  const { unseen, others, sizes } = frame(R, seat);
  const total = dealCount(sizes);
  const exact = (): WorldSet => {
    const all = enumerateWorlds(R, seat, ann)!;
    if (!all.length) throw new Error('no consistent world: the observed play is impossible');
    const worlds = Array.from({ length: n }, () => worldFrom(R, all[Math.floor(rng() * all.length)]!));
    return { worlds, method: 'exact', consistent: all.length, acceptance: all.length / total };
  };
  if (total <= ENUMERATE_LIMIT && !opts.forceRejection) return exact();

  const worlds: Round[] = [];
  let proposals = 0;
  const deck = unseen.slice();
  while (worlds.length < n && proposals < MAX_PROPOSALS) {
    proposals++;
    // A uniform deal: shuffle, then cut by hand sizes.
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [deck[i], deck[j]] = [deck[j]!, deck[i]!];
    }
    const hands: Card[][] = SEATS.map(s => (s === seat ? R.hands[seat]!.slice() : []));
    let k = 0;
    let ok = true;
    for (const s of others) {
      for (let j = 0; j < sizes[s]!; j++) {
        const c = deck[k++]!;
        // Quick rejection on known voids before the full check.
        if (R.voids[s]!.has(R.ctx.eff(c))) ok = false;
        hands[s]!.push(c);
      }
      if (!ok) break;
    }
    if (ok && isConsistent(R, hands, ann)) worlds.push(worldFrom(R, hands));
  }
  if (worlds.length < n)
    throw new Error(`found only ${worlds.length} of ${n} consistent worlds in ${proposals} proposals`);
  return { worlds, method: 'rejection', consistent: NaN, acceptance: n / proposals };
}
