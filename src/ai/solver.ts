import { type Card, type Seat, fullDeck, points as cardPoints } from '../engine/cards';
import { type GameContext, makeCtx } from '../engine/context';
import { type Game, isSolo } from '../engine/games';
import type { Round } from '../engine/round';
import { type Tarif, countedLaufende, gameValue } from '../engine/scoring';

/**
 * Double-dummy solver: the exact value of a deal when every hand is open.
 *
 * The money of a game is a step function of the declaring party's points and tricks. Its steps are nested –
 * no trick ⊂ at most 30 points ⊂ at most 60 ⊂ at most 89 ⊂ not every trick – so in a zero-sum game between the two
 * parties the value is the highest step the declaring party can force. Each step is a yes/no question ("can the
 * declaring party take at least 61 points?"), answered by an AND/OR search with a transposition table. A Tout has
 * a single step: every trick or nothing.
 *
 * This is the building block of double-dummy Perfect-Information Monte Carlo, the reference player of the lab:
 * deal the hidden cards many times consistently with what a seat knows, solve every world exactly, average.
 */

/** Outcome steps for the declaring party, worst to best. A Tout uses only 0 (lost) and 5 (won). */
export type Level = 0 | 1 | 2 | 3 | 4 | 5;

export interface Outcome {
  won: boolean;
  schneider: boolean;
  schwarz: boolean;
}

const OUTCOME: Record<Level, Outcome> = {
  0: { won: false, schneider: true, schwarz: true },
  1: { won: false, schneider: true, schwarz: false },
  2: { won: false, schneider: false, schwarz: false },
  3: { won: true, schneider: false, schwarz: false },
  4: { won: true, schneider: true, schwarz: false },
  5: { won: true, schneider: true, schwarz: true },
};

const DECK = fullDeck();
const INDEX = new Map<Card, number>(DECK.map((c, i) => [c, i]));
const PTS = DECK.map(cardPoints);

const bit = (i: number): number => (1 << i) >>> 0;
const popcount = (m: number): number => {
  let n = 0;
  for (let x = m >>> 0; x; x &= x - 1) n++;
  return n;
};

interface Tables {
  /** Effective suit per card: 0–3 the plain suits E G H S, 4 trump. */
  eff: Int8Array;
  /** Strength within the effective suit (higher wins). */
  str: Int16Array;
  /** Mask of the cards of each effective suit. */
  suitMask: number[];
  /** All cards, strongest first (within a suit), the order in which moves are tried. */
  order: Int8Array;
  /** For two cards of one suit: the mask of the cards of that suit strictly between them in strength. */
  between: Uint32Array;
}

const tableCache = new Map<string, Tables>();
function tables(g: Game): Tables {
  const key = g.type + (g.suit ?? '');
  const hit = tableCache.get(key);
  if (hit) return hit;
  const ctx: GameContext = makeCtx(g);
  const effIdx = { E: 0, G: 1, H: 2, S: 3, T: 4 } as const;
  const eff = Int8Array.from(DECK.map(c => effIdx[ctx.eff(c)]));
  const str = Int16Array.from(DECK.map(c => ctx.str(c)));
  const suitMask = [0, 0, 0, 0, 0];
  eff.forEach((e, i) => (suitMask[e] = (suitMask[e]! | bit(i)) >>> 0));
  const idx = DECK.map((_, i) => i);
  const order = Int8Array.from(idx.slice().sort((a, b) => str[b]! - str[a]! || PTS[b]! - PTS[a]! || a - b));
  const between = new Uint32Array(32 * 32);
  for (const a of idx)
    for (const b of idx) {
      if (eff[a] !== eff[b]) continue;
      const lo = Math.min(str[a]!, str[b]!);
      const hi = Math.max(str[a]!, str[b]!);
      let m = 0;
      for (const c of idx) if (eff[c] === eff[a] && str[c]! > lo && str[c]! < hi) m = (m | bit(c)) >>> 0;
      between[a * 32 + b] = m;
    }
  const t = { eff, str, suitMask, order, between };
  tableCache.set(key, t);
  return t;
}

/** The questions the search answers, see `OpenDeal.level`. */
const enum Goal {
  /** The declaring party ends with at least `need` points. */
  Points,
  /** The declaring party takes at least one trick. */
  OneTrick,
  /** The declaring party takes every trick. */
  AllTricks,
}

/**
 * A deal with every hand open, as plain bit masks, positioned at the current state of a `Round`.
 * Build it with `fromRound`; `values` and `level` solve it.
 */
export class OpenDeal {
  private readonly hands: number[];
  private readonly t: Tables;
  /** Declaring party as a per-seat flag. */
  private readonly side: boolean[];
  private readonly sau: boolean;
  private readonly calledSuit: number;
  private readonly calledAce: number;
  private readonly tout: boolean;
  private leader: number;
  /** Cards of the current trick (`trickLen` of them). */
  private readonly trick = new Int8Array(4);
  private trickLen: number;
  private searched: boolean;
  private teamPts: number;
  private teamTricks: number;
  private oppTricks: number;
  /** Points still in the hands and in the current trick. */
  private restPts: number;
  /** Transposition tables per question, keyed by remaining cards, leader and `searched`. */
  private readonly ttPts = new Map<number, number>();
  private readonly ttOne = new Map<number, boolean>();
  private readonly ttAll = new Map<number, boolean>();
  /** Search nodes visited (for tests and tuning). */
  nodes = 0;

  private constructor(R: Round) {
    const g = R.game!;
    if (g.type === 'ramsch' || g.type === 'bettel' || g.sie) throw new Error(`no double-dummy value for ${g.type}`);
    if (R.counts) throw new Error('OpenDeal needs every hand: use a sampled world, not a redacted round');
    this.t = tables(g);
    this.hands = R.hands.map(h => h.reduce((m, c) => (m | bit(INDEX.get(c)!)) >>> 0, 0));
    this.side = [0, 1, 2, 3].map(s => s === R.player || (g.type === 'sau' && s === R.partner));
    this.sau = g.type === 'sau';
    this.calledSuit = this.sau ? { E: 0, G: 1, H: 2, S: 3 }[g.suit!] : -1;
    this.calledAce = this.sau ? INDEX.get(`${g.suit}A` as Card)! : -1;
    this.tout = !!g.tout;
    this.leader = R.leader;
    this.trickLen = R.trick.length;
    R.trick.forEach((p, i) => (this.trick[i] = INDEX.get(p.card)!));
    this.searched = R.searched;
    this.teamPts = 0;
    this.teamTricks = 0;
    this.oppTricks = 0;
    for (const tr of R.tricks) {
      if (this.side[tr.winner]) {
        this.teamPts += tr.pts;
        this.teamTricks++;
      } else this.oppTricks++;
    }
    this.restPts = 0;
    for (const h of R.hands) for (const c of h) this.restPts += cardPoints(c);
    for (const p of R.trick) this.restPts += cardPoints(p.card);
  }

  static fromRound(R: Round): OpenDeal {
    return new OpenDeal(R);
  }

  private get turn(): number {
    return (this.leader + this.trickLen) % 4;
  }

  /** Legal cards of the seat to move, as a mask (the rules of `legalMoves`, on bits). */
  private legalMask(): number {
    const hand = this.hands[this.turn]!;
    const { eff, suitMask } = this.t;
    const aceBit = this.sau && !this.searched ? bit(this.calledAce) : 0;
    const hasAce = aceBit !== 0 && (hand & aceBit) !== 0;
    if (this.trickLen === 0) {
      if (hasAce) {
        const called = (hand & suitMask[this.calledSuit]!) >>> 0;
        if (popcount(called) < 4) return ((hand & ~suitMask[this.calledSuit]!) | aceBit) >>> 0;
      }
      return hand;
    }
    const led = eff[this.trick[0]!]!;
    const follow = (hand & suitMask[led]!) >>> 0;
    if (hasAce) {
      if (led === this.calledSuit) return aceBit;
      if (follow) return follow;
      const others = (hand & ~aceBit) >>> 0;
      return others || aceBit;
    }
    return follow || hand;
  }

  private remaining(): number {
    return (this.hands[0]! | this.hands[1]! | this.hands[2]! | this.hands[3]!) >>> 0;
  }

  private trickMask(): number {
    let m = 0;
    for (let i = 0; i < this.trickLen; i++) m |= bit(this.trick[i]!);
    return m >>> 0;
  }

  private key(): number {
    return this.remaining() + 2 ** 32 * (this.leader + 4 * (this.searched ? 1 : 0));
  }

  /**
   * Answer `goal` from the current position by AND/OR search: the declaring party chooses one card that works,
   * the other party needs one card that refutes. Cards that are equivalent – same suit and points, nothing left in
   * play between them – are searched once. Transposition tables are used at trick boundaries.
   */
  private search(goal: Goal, need: number): boolean {
    this.nodes++;
    // Settled already?
    if (goal === Goal.Points) {
      if (this.teamPts >= need) return true;
      if (this.teamPts + this.restPts < need) return false;
    } else if (goal === Goal.OneTrick) {
      if (this.teamTricks > 0) return true;
      if (this.restPts === 0 && this.remaining() === 0 && this.trickLen === 0) return false;
    } else {
      if (this.oppTricks > 0) return false;
      if (this.remaining() === 0 && this.trickLen === 0) return true;
    }
    const atStart = this.trickLen === 0;
    const rest = need - this.teamPts;
    let key = 0;
    if (atStart) {
      key = this.key();
      if (goal === Goal.Points) {
        // Packed bounds: lo (largest rest known reachable) * 256 + hi (smallest rest known unreachable).
        const e = this.ttPts.get(key);
        if (e !== undefined) {
          if (rest <= e >> 8) return true;
          if (rest >= (e & 255)) return false;
        }
      } else {
        const v = (goal === Goal.OneTrick ? this.ttOne : this.ttAll).get(key);
        if (v !== undefined) return v;
      }
    }

    const s = this.turn;
    const max = this.side[s]!;
    const legal = this.legalMask();
    const inPlay = (this.remaining() | this.trickMask()) >>> 0;
    const { eff, str, order, between } = this.t;
    let result = !max;
    // Moves in strength order. A card equivalent to the last one tried of its suit – same points, nothing in play
    // between them – would give the same result and is skipped.
    const last = this.lastBuf[this.depth]!;
    last[0] = last[1] = last[2] = last[3] = last[4] = -1;
    for (let k = 0; k < 32; k++) {
      const c = order[k]!;
      if ((legal & bit(c)) === 0) continue;
      const p = last[eff[c]!]!;
      if (p >= 0 && PTS[p] === PTS[c] && (between[p * 32 + c]! & inPlay) === 0) continue;
      last[eff[c]!] = c;

      // Play c.
      const cb = bit(c);
      this.hands[s] = (this.hands[s]! & ~cb) >>> 0;
      const searchedBefore = this.searched;
      if (this.sau && this.trickLen === 0 && eff[c] === this.calledSuit) this.searched = true;
      this.trick[this.trickLen++] = c;
      this.depth++;
      let r: boolean;
      if (this.trickLen < 4) {
        r = this.search(goal, need);
        this.trickLen--;
      } else {
        // The trick is complete: score it, search on, then take it back.
        let best = 0;
        for (let i = 1; i < 4; i++) {
          const x = this.trick[i]!;
          const b = this.trick[best]!;
          if ((eff[x] === 4 && eff[b] !== 4) || (eff[x] === eff[b] && str[x]! > str[b]!)) best = i;
        }
        const w = (this.leader + best) % 4;
        const pts = PTS[this.trick[0]!]! + PTS[this.trick[1]!]! + PTS[this.trick[2]!]! + PTS[this.trick[3]!]!;
        const leaderBefore = this.leader;
        const team = this.side[w]!;
        if (team) {
          this.teamPts += pts;
          this.teamTricks++;
        } else this.oppTricks++;
        this.restPts -= pts;
        this.leader = w;
        this.trickLen = 0;
        const saved0 = this.trick[0]!;
        const saved1 = this.trick[1]!;
        const saved2 = this.trick[2]!;
        r = this.search(goal, need);
        this.trick[0] = saved0;
        this.trick[1] = saved1;
        this.trick[2] = saved2;
        this.trickLen = 3;
        this.leader = leaderBefore;
        this.restPts += pts;
        if (team) {
          this.teamPts -= pts;
          this.teamTricks--;
        } else this.oppTricks--;
      }
      this.depth--;
      this.searched = searchedBefore;
      this.hands[s] = (this.hands[s]! | cb) >>> 0;
      if (r === max) {
        result = max;
        break;
      }
    }

    if (atStart) {
      if (goal === Goal.Points) {
        const e = this.ttPts.get(key);
        let lo = e === undefined ? 0 : e >> 8;
        let hi = e === undefined ? 255 : e & 255;
        if (result) lo = Math.max(lo, rest);
        else hi = Math.min(hi, rest);
        this.ttPts.set(key, (lo << 8) | hi);
      } else (goal === Goal.OneTrick ? this.ttOne : this.ttAll).set(key, result);
    }
    return result;
  }

  /** Cards played inside the search so far: indexes `lastBuf`. */
  private depth = 0;
  /** Per search depth: the last card tried in each suit (no allocation inside the search). */
  private readonly lastBuf = Array.from({ length: 33 }, () => new Int8Array(5));

  /** The step the declaring party can force from here, with perfect play by everybody. */
  level(): Level {
    if (this.tout) return this.search(Goal.AllTricks, 0) ? 5 : 0;
    if (this.search(Goal.Points, 61)) {
      if (!this.search(Goal.Points, 90)) return 3;
      return this.search(Goal.AllTricks, 0) ? 5 : 4;
    }
    if (this.search(Goal.Points, 31)) return 2;
    return this.search(Goal.OneTrick, 0) ? 1 : 0;
  }

  /** The legal cards of the seat to move, each with the step reached after playing it. */
  values(): { card: Card; level: Level }[] {
    const out: { card: Card; level: Level }[] = [];
    const legal = this.legalMask();
    const snap = this.snapshot();
    for (let i = 0; i < 32; i++) {
      if ((legal & bit(i)) === 0) continue;
      this.playOne(i);
      // The transposition tables stay valid: their entries depend only on the position.
      out.push({ card: DECK[i]!, level: this.level() });
      this.restore(snap);
    }
    return out;
  }

  private snapshot() {
    return {
      hands: this.hands.slice(),
      trick: this.trick.slice(),
      trickLen: this.trickLen,
      leader: this.leader,
      searched: this.searched,
      teamPts: this.teamPts,
      teamTricks: this.teamTricks,
      oppTricks: this.oppTricks,
      restPts: this.restPts,
    };
  }

  private restore(x: ReturnType<OpenDeal['snapshot']>): void {
    for (let s = 0; s < 4; s++) this.hands[s] = x.hands[s]!;
    this.trick.set(x.trick);
    this.trickLen = x.trickLen;
    this.leader = x.leader;
    this.searched = x.searched;
    this.teamPts = x.teamPts;
    this.teamTricks = x.teamTricks;
    this.oppTricks = x.oppTricks;
    this.restPts = x.restPts;
  }

  /** Play one card outside the search (used to branch the root). */
  private playOne(c: number): void {
    const { eff, str } = this.t;
    const s = this.turn;
    this.hands[s] = (this.hands[s]! & ~bit(c)) >>> 0;
    if (this.sau && this.trickLen === 0 && eff[c] === this.calledSuit) this.searched = true;
    this.trick[this.trickLen++] = c;
    if (this.trickLen < 4) return;
    let best = 0;
    for (let i = 1; i < 4; i++) {
      const x = this.trick[i]!;
      const b = this.trick[best]!;
      if ((eff[x] === 4 && eff[b] !== 4) || (eff[x] === eff[b] && str[x]! > str[b]!)) best = i;
    }
    const w = (this.leader + best) % 4;
    const pts = PTS[this.trick[0]!]! + PTS[this.trick[1]!]! + PTS[this.trick[2]!]! + PTS[this.trick[3]!]!;
    if (this.side[w]) {
      this.teamPts += pts;
      this.teamTricks++;
    } else this.oppTricks++;
    this.restPts -= pts;
    this.leader = w;
    this.trickLen = 0;
  }
}

/**
 * Money (cents) that `seat` wins or loses when the game ends at `level`, as the table would settle it, including
 * Laufende, Tout, Kontra/Re and Bock. Needs `R.initialHands` of every seat (true in a full or sampled world).
 */
export function moneyAt(R: Round, seat: Seat, level: Level, tarif: Tarif): number {
  const g = R.game!;
  const o = OUTCOME[level];
  const mult = 2 ** (R.klopf.filter(Boolean).length + (R.kontra ? 1 : 0) + (R.re ? 1 : 0) + R.bock);
  const v = gameValue(
    g,
    {
      schneider: !g.tout && o.schneider,
      schwarz: !g.tout && o.schwarz,
      lauf: countedLaufende(g, R.laufende()),
      mult,
    },
    tarif,
  );
  const sign = o.won ? 1 : -1;
  const declaring = seat === R.player || (g.type === 'sau' && seat === R.partner);
  if (!isSolo(g)) return declaring ? sign * v : -sign * v;
  return seat === R.player ? sign * 3 * v : -sign * v;
}

export const outcomeOf = (level: Level): Outcome => OUTCOME[level];

/** Exported for tests: the masks the solver uses for legal moves must equal the engine's. */
export function legalCardsOpen(R: Round): Card[] {
  const d = OpenDeal.fromRound(R) as unknown as { legalMask(): number };
  const m = d.legalMask();
  return DECK.filter((_, i) => (m & bit(i)) !== 0);
}
