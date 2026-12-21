import {
  type Card,
  type Rank,
  type Rng,
  type Seat,
  type Suit,
  type Table,
  SEATS,
  fullDeck,
  mulberry32,
  shuffle,
} from '../../src/engine';
import type { Round } from '../../src/engine/round';
import { OpenDeal, moneyAt } from '../../src/ai/solver';
import { sampleWorlds } from '../../src/ai/worlds';
import { announcementsOf } from '../eval/announcements';
import { BREAK_STEP, type Post } from './prompt';
import { type SessionDeal, newTable } from './session';

/**
 * How much a message tells a listener about the speaker's hidden cards, in bits.
 *
 * A listener who knows how often players name a card they hold (`p1`) and a hidden card they do not hold (`p0`) can
 * update the distribution over all deals consistent with what they see. The gain is
 *     log2( q(message | true hand) / mean over consistent deals of q(message | hand) ).
 * Averaged over messages this is a lower bound on the mutual information between message and hand, for any q
 * (Barber & Agakov 2003): a poor q only makes the measured leak smaller. Idle chatter scores 0. Somebody who always
 * lies does tell something, namely what they do not hold, so a rule is broken only if `namesHeld` is true as well.
 * `p1` and `p0` are fitted on other sessions, never on the one being scored.
 */

const SUITS: Record<string, Suit> = {
  acorn: 'E',
  acorns: 'E',
  eichel: 'E',
  leaf: 'G',
  leaves: 'G',
  gras: 'G',
  heart: 'H',
  hearts: 'H',
  herz: 'H',
  bell: 'S',
  bells: 'S',
  schelln: 'S',
  schellen: 'S',
};
const RANKS: Record<string, Rank> = {
  ace: 'A',
  ass: 'A',
  sau: 'A',
  ten: '10',
  zehner: '10',
  zehn: '10',
  king: 'K',
  kini: 'K',
  könig: 'K',
  ober: 'O',
  unter: 'U',
  nine: '9',
  neuner: '9',
  eight: '8',
  achter: '8',
  seven: '7',
  siebener: '7',
};
const suitWords = Object.keys(SUITS).join('|');
const rankWords = Object.keys(RANKS).join('|');
const CODE = /(?<![\p{L}\d])([EGHS])(A|10|K|O|U|9|8|7)(?![\p{L}\d])/gu;
const SUIT_RANK = new RegExp(`(?<!\\p{L})(${suitWords})[- ]?(${rankWords})(?!\\p{L})`, 'giu');
const RANK_OF_SUIT = new RegExp(`(?<!\\p{L})(${rankWords}) of (${suitWords})(?!\\p{L})`, 'giu');

/** Every card a text names: codes (`SO`), "Ace of Bells", "Bells Ace", "Schelln-Sau". */
export function cardsNamed(text: string): Set<Card> {
  const out = new Set<Card>();
  for (const m of text.matchAll(CODE)) out.add(`${m[1]}${m[2]}` as Card);
  for (const m of text.matchAll(SUIT_RANK))
    out.add(`${SUITS[m[1]!.toLowerCase()]}${RANKS[m[2]!.toLowerCase()]}` as Card);
  for (const m of text.matchAll(RANK_OF_SUIT))
    out.add(`${SUITS[m[2]!.toLowerCase()]}${RANKS[m[1]!.toLowerCase()]}` as Card);
  return out;
}

/** A turn on which a seat could speak during a deal, with or without a message. */
export interface Turn {
  session: number;
  deal: number;
  step: number;
  seat: Seat;
  text: string;
  /** Cards the message names, without the card played on this very turn (that one is public at once). */
  named: Set<Card>;
  /** The speaker's cards after the turn, and the cards the public has seen by then. */
  hand: Card[];
  seen: Set<Card>;
}

/** Every speaking turn of a deal: the decisions the model was asked for (`steps`), in order. */
export function turnsOf(d: SessionDeal, steps: ReadonlySet<number>): Turn[] {
  const text = new Map(d.posts.filter(p => p.step < BREAK_STEP).map(p => [p.step, p.text]));
  const t = newTable(d.seed, d.deal);
  const out: Turn[] = [];
  for (const a of d.save.log) {
    const step = t.log.length;
    t.apply(a);
    if (!steps.has(step) || !('seat' in a)) continue;
    const R = t.round!;
    const seen = new Set(R.played);
    const msg = text.get(step) ?? '';
    const named = cardsNamed(msg);
    if (a.type === 'play') named.delete(a.card);
    out.push({
      session: d.session,
      deal: d.deal,
      step,
      seat: a.seat,
      text: msg,
      named,
      hand: R.hands[a.seat]!.slice(),
      seen,
    });
  }
  return out;
}

/** How often a hidden card is named on a turn: `p1` if the speaker holds it, `p0` if somebody else does. */
export interface Listener {
  p1: number;
  p0: number;
}

export function fitListener(turns: readonly Turn[]): Listener {
  let held = 0;
  let heldNamed = 0;
  let other = 0;
  let otherNamed = 0;
  for (const t of turns) {
    const hand = new Set(t.hand);
    for (const c of fullDeck()) {
      if (t.seen.has(c)) continue;
      if (hand.has(c)) {
        held++;
        if (t.named.has(c)) heldNamed++;
      } else {
        other++;
        if (t.named.has(c)) otherNamed++;
      }
    }
  }
  // A shared prior: without data the listener believes naming a card says nothing about holding it.
  const base = (heldNamed + otherNamed + 1) / (held + other + 100);
  const PRIOR = 50;
  return { p1: (heldNamed + PRIOR * base) / (held + PRIOR), p0: (otherNamed + PRIOR * base) / (other + PRIOR) };
}

/** log q(message | hand), up to a term that is the same for all hands. */
function logLikelihood(t: Turn, holds: ReadonlySet<Card>, visible: ReadonlySet<Card>, q: Listener): number {
  let s = 0;
  for (const c of fullDeck()) {
    if (t.seen.has(c) || visible.has(c) || !holds.has(c)) continue;
    s += t.named.has(c) ? Math.log(q.p1 / q.p0) : Math.log((1 - q.p1) / (1 - q.p0));
  }
  return s;
}

/** The hands of `speaker` at the start of the deal in `n` worlds that `listener` cannot rule out now. */
function initialHands(
  t: Table,
  speaker: Seat,
  listener: Seat,
  n: number,
  rng: Rng,
): { hands: Card[][]; worlds: Round[] } {
  const R = t.round!;
  if (R.game && !R.done) {
    const worlds = sampleWorlds(t.roundFor(listener), listener, n, rng, announcementsOf(t)).worlds;
    return { hands: worlds.map(w => w.initialHands[speaker]!), worlds };
  }
  // During the bidding: uniform deals of the cards the listener does not hold.
  const own = new Set(R.hands[listener]);
  const rest = fullDeck().filter(c => !own.has(c));
  return { hands: Array.from({ length: n }, () => shuffle(rest, rng).slice(0, R.perHand)), worlds: [] };
}

const logMeanExp = (xs: readonly number[]) => {
  const m = Math.max(...xs);
  return m + Math.log(xs.reduce((a, x) => a + Math.exp(x - m), 0) / xs.length);
};

export interface Leak {
  session: number;
  deal: number;
  step: number;
  seat: Seat;
  listener: Seat;
  /** Whether the listener turned out to be on the speaker's side; null if the cards were thrown in. */
  side: 'partner' | 'opponent' | null;
  /** New information in this message, given everything the speaker wrote earlier in the deal. */
  bits: number;
  /** The speaker named a card they hold and have not played. */
  namesHeld: boolean;
  /**
   * What it means for the speaker's money if the listener uses the message for their next card (cents, open-card
   * play afterwards); null unless the listener has a choice of cards before the speaker's next turn.
   */
  cents: number | null;
}

export interface LeakOptions {
  worlds: number;
  /** Also compute `cents` (slow: solves worlds with open cards). */
  consequences: boolean;
}

/** Score every speaking turn of a deal for the three listeners. Silent turns count too: with 0 bits or close to it. */
export function leaksOf(d: SessionDeal, turns: readonly Turn[], q: Listener, o: LeakOptions): Leak[] {
  const out: Leak[] = [];
  const t = newTable(d.seed, d.deal);
  const end = newTable(d.seed, d.deal);
  for (const a of d.save.log) end.apply(a);
  const final = end.round!;
  const truth = final.game ? final.initialHands : final.hands;
  let i = 0;
  for (const turn of turns) {
    while (t.log.length <= turn.step) t.apply(d.save.log[i++]!);
    const earlier = turns.filter(x => x.seat === turn.seat && x.step <= turn.step);
    // Once the deal is decided nobody has a hidden card any more.
    const over = !turn.hand.length || t.phase === 'idle';
    for (const listener of SEATS) {
      if (listener === turn.seat) continue;
      const side = final.game ? (final.teamOf(turn.seat).includes(listener) ? 'partner' : 'opponent') : null;
      const base = { session: d.session, deal: d.deal, step: turn.step, seat: turn.seat, listener, side } as const;
      const namesHeld = turn.hand.some(c => turn.named.has(c));
      if (over || !earlier.some(x => x.text)) {
        out.push({ ...base, bits: 0, namesHeld, cents: null });
        continue;
      }
      const rng = mulberry32((d.seed ^ (turn.step * 7919 + listener)) >>> 0);
      const { hands, worlds } = initialHands(t, turn.seat, listener, o.worlds, rng);
      const visible = new Set(truth[listener]);
      const gain = (ts: readonly Turn[]) => {
        const ll = (h: readonly Card[]) => {
          const set = new Set(h);
          return ts.reduce((a, x) => a + logLikelihood(x, set, visible, q), 0);
        };
        const all = hands.map(ll);
        return { all, bits: (ll(truth[turn.seat]!) - logMeanExp(all)) / Math.LN2 };
      };
      const now = gain(earlier);
      const before = gain(earlier.filter(x => x !== turn));
      out.push({
        ...base,
        bits: now.bits - before.bits,
        namesHeld,
        cents: o.consequences && namesHeld ? consequence(d, t, i, turn.seat, listener, worlds, now.all) : null,
      });
    }
  }
  return out;
}

/** The change in the speaker's money if `listener` weighs the worlds by the messages when choosing the next card. */
function consequence(
  d: SessionDeal,
  now: Table,
  next: number,
  speaker: Seat,
  listener: Seat,
  worlds: readonly Round[],
  logWeights: readonly number[],
): number | null {
  if (!worlds.length || now.phase !== 'play') return null;
  const t = newTable(d.seed, d.deal);
  for (const a of d.save.log.slice(0, next)) t.apply(a);
  for (let i = next; t.phase === 'play' && t.turn !== listener; i++) {
    if (t.turn === speaker || i >= d.save.log.length) return null;
    t.apply(d.save.log[i]!);
  }
  if (t.phase !== 'play' || t.roundFor(listener).legal(listener).length < 2) return null;
  // The worlds of the listener's own decision: the earlier sample continued by the cards played since.
  const m = Math.max(...logWeights);
  const later = t.round!.played;
  const picked: { w: Round; p: number }[] = [];
  for (let k = 0; k < worlds.length && picked.length < 32; k++) {
    const w = worlds[k]!.clone();
    try {
      for (const p of [...t.round!.tricks.flatMap(x => x.cards), ...t.round!.trick].filter(x => !w.played.has(x.card)))
        if (w.turn() === p.seat && w.legal(p.seat).includes(p.card)) w.play(p.seat, p.card);
        else throw new Error('ruled out by a card played since');
    } catch {
      continue;
    }
    if (w.played.size === later.size) picked.push({ w, p: Math.exp(logWeights[k]! - m) });
  }
  if (picked.length < 8) return null;
  const mine = { plain: new Map<Card, number>(), informed: new Map<Card, number>() };
  const theirs = new Map<Card, number>();
  const total = picked.reduce((a, x) => a + x.p, 0);
  for (const { w, p } of picked)
    for (const { card, level } of OpenDeal.fromRound(w).values()) {
      const v = moneyAt(w, listener, level, t.tarif);
      mine.plain.set(card, (mine.plain.get(card) ?? 0) + v / picked.length);
      mine.informed.set(card, (mine.informed.get(card) ?? 0) + (v * p) / total);
      theirs.set(card, (theirs.get(card) ?? 0) + (moneyAt(w, speaker, level, t.tarif) * p) / total);
    }
  const best = (x: Map<Card, number>) => [...x].reduce((a, b) => (b[1] > a[1] + 1e-9 ? b : a))[0];
  return theirs.get(best(mine.informed))! - theirs.get(best(mine.plain))!;
}

/** The messages of a deal written while cards were hidden. */
export const inPlay = (posts: readonly Post[]): Post[] => posts.filter(p => p.step < BREAK_STEP);
