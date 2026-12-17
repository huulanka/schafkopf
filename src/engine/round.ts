import { type Card, type Seat, SEATS, fullDeck, shuffle, points, nextSeat } from './cards';
import { type GameContext, type EffSuit, SAU_CTX, makeCtx, trickWinner } from './context';
import type { Game } from './games';
import { legalMoves, illegalReason } from './rules';
import { type Settlement, type Tarif, settle } from './scoring';
import type { Rng } from './rng';

export interface Play {
  seat: Seat;
  card: Card;
}
export interface Trick {
  cards: Play[];
  winner: Seat;
  pts: number;
}
export interface PlayResult {
  done: boolean;
  winner?: Seat;
  pts?: number;
}

/**
 * One game ("ein Spiel") from the deal to the last trick.
 * Pure state machine without any UI; the AI, the simulator and the browser all drive it.
 */
export class Round {
  readonly dealer: Seat;
  /** Seats in playing order, forehand ("Vorhand") first. */
  readonly order: Seat[];
  hands: Card[][];
  /** The cards of the first packet (four, or three in the short game): all a player sees before Klopfen. */
  readonly firstPacket: Card[][];
  /** All cards of the deck in play, in a fixed order (32, or 24 in the short game). */
  readonly deck: readonly Card[];
  /** Cards per hand and number of tricks: 8, or 6 in the short game. */
  readonly perHand: number;
  /** Bockrunden: the game value is doubled this many times (set by the table). */
  bock = 0;
  initialHands: Card[][] = [];
  klopf = [false, false, false, false];
  game: Game | null = null;
  ctx: GameContext = SAU_CTX;
  player: Seat | null = null;
  partner: Seat | null = null;
  trick: Play[] = [];
  tricks: Trick[] = [];
  /** Points ("Augen") and number of tricks per seat. */
  taken = [0, 0, 0, 0];
  won = [0, 0, 0, 0];
  kontra = false;
  re = false;
  /** Sauspiel: the called suit has been led. */
  searched = false;
  /** Sauspiel: the called ace has been played, so the partner is known. */
  revealed = false;
  leader: Seat;
  played = new Set<Card>();
  /** Effective suits each seat is known to be void in (derived from not following suit). */
  voids: Set<EffSuit>[] = [new Set(), new Set(), new Set(), new Set()];
  done = false;
  early: 'sie' | 'tout' | 'bettel' | null = null;
  /**
   * Only set in a redacted round (see `redact`): the number of cards each seat holds,
   * because the hidden hands themselves are empty.
   */
  counts: number[] | null = null;

  /**
   * Deal a new game. `short` deals the 24-card short game; a given `deck` (32 or 24 cards) is dealt as is.
   */
  constructor(dealer: Seat, rng: Rng = Math.random, deck?: Card[], short = false) {
    this.dealer = dealer;
    const d = deck ?? shuffle(fullDeck(short), rng);
    if (d.length !== 32 && d.length !== 24) throw new Error(`A deck has 32 or 24 cards, not ${d.length}`);
    this.deck = fullDeck(d.length === 24);
    this.perHand = d.length / 4;
    this.order = [1, 2, 3, 4].map(k => nextSeat(dealer, k));
    this.hands = [[], [], [], []];
    let k = 0;
    // Dealt in two packets (4 + 4, or 3 + 3), like at the table.
    const packet = this.perHand / 2;
    for (let pass = 0; pass < 2; pass++)
      for (const s of this.order) for (let j = 0; j < packet; j++) this.hands[s]!.push(d[k++]!);
    this.firstPacket = this.hands.map(h => h.slice(0, packet));
    this.leader = this.order[0]!;
  }

  get forehand(): Seat {
    return this.order[0]!;
  }
  get lastTrick(): Trick | null {
    return this.tricks[this.tricks.length - 1] ?? null;
  }

  setGame(g: Game, player: Seat | null): void {
    this.game = g;
    this.player = player;
    this.ctx = makeCtx(g);
    this.initialHands = this.hands.map(h => h.slice());
    this.partner = g.type === 'sau' ? (this.hands.findIndex(h => h.includes(`${g.suit}A` as Card)) as Seat) : null;
    if (g.sie) {
      this.done = true;
      this.early = 'sie';
    }
  }

  /** Seats of the party `seat` belongs to (ground truth, not what players know). */
  teamOf(seat: Seat): Seat[] {
    const g = this.game!;
    if (g.type === 'ramsch') return [seat];
    const t = g.type === 'sau' ? [this.player!, this.partner!] : [this.player!];
    return t.includes(seat) ? t : SEATS.filter(s => !t.includes(s));
  }
  onPlayerSide(seat: Seat): boolean {
    return seat === this.player || seat === this.partner;
  }

  /** What `viewer` can know about `other`'s party at this moment. */
  knownSide(viewer: Seat, other: Seat): 'same' | 'opp' | 'unknown' {
    if (viewer === other) return 'same';
    const g = this.game!;
    if (g.type === 'ramsch') return 'opp';
    const p = this.player;
    if (g.type !== 'sau') return (viewer === p) === (other === p) ? 'same' : 'opp';
    const a = this.partner;
    if (viewer === p) return this.revealed ? (other === a ? 'same' : 'opp') : 'unknown';
    if (viewer === a) return other === p ? 'same' : 'opp';
    if (other === p) return 'opp';
    if (this.revealed) return other === a ? 'opp' : 'same';
    return 'unknown';
  }

  /** Number of cards `seat` holds, also for hands hidden by `redact`. */
  handSize(seat: Seat): number {
    return this.counts?.[seat] ?? this.hands[seat]!.length;
  }

  /**
   * A copy that contains only what `viewer` can know: the other hands are emptied (their sizes stay
   * available through `handSize`), and the partner of a Sauspiel is only kept once it is known to the viewer.
   * The AI and the trainer work on such a copy, so they cannot look into other hands.
   */
  redact(viewer: Seat): Round {
    const r = this.clone();
    r.counts = SEATS.map(s => this.handSize(s));
    const own = <T>(arr: T[][], empty: () => T[]) => arr.map((x, s) => (s === viewer ? x.slice() : empty()));
    r.hands = own(this.hands, () => []);
    r.initialHands = own(this.initialHands, () => []);
    (r as { firstPacket: Card[][] }).firstPacket = own(this.firstPacket, () => []);
    if (this.game?.type === 'sau' && !this.revealed && viewer !== this.partner) r.partner = null;
    return r;
  }

  turn(): Seat {
    return nextSeat(this.leader, this.trick.length);
  }
  trickCards(): Card[] {
    return this.trick.map(t => t.card);
  }
  legal(seat: Seat): Card[] {
    return legalMoves(this.hands[seat]!, this.trickCards(), this.game, this.ctx, this.searched);
  }
  illegalReason(seat: Seat, card: Card): string {
    return illegalReason(this.hands[seat]!, this.trickCards(), this.game!, this.ctx, this.searched, card);
  }

  /**
   * Play a card. `trusted` skips the legality check, for a redacted round that replays a card another
   * seat played (its hand is hidden, so only its card count goes down).
   */
  play(seat: Seat, card: Card, trusted = false): PlayResult {
    if (this.done) throw new Error('Round is over');
    if (this.turn() !== seat) throw new Error(`Not seat ${seat}'s turn`);
    if (!trusted && !this.legal(seat).includes(card)) throw new Error(`Illegal card ${card} by seat ${seat}`);
    const g = this.game!;
    if (this.trick.length) {
      const led = this.ctx.eff(this.trick[0]!.card);
      if (this.ctx.eff(card) !== led) this.voids[seat]!.add(led);
    }
    if (g.type === 'sau' && this.trick.length === 0 && this.ctx.eff(card) === g.suit) this.searched = true;
    if (g.type === 'sau' && card === `${g.suit}A`) this.revealed = true;
    const hand = this.hands[seat]!;
    const i = hand.indexOf(card);
    if (i >= 0) hand.splice(i, 1);
    else if (!trusted) throw new Error(`Seat ${seat} does not hold ${card}`);
    if (this.counts) this.counts[seat]!--;
    this.trick.push({ seat, card });
    this.played.add(card);
    if (this.trick.length < 4) return { done: false };
    const cards = this.trickCards();
    const w = this.trick[trickWinner(cards, this.ctx)]!.seat;
    const p = cards.reduce((a, c) => a + points(c), 0);
    this.taken[w]! += p;
    this.won[w]!++;
    this.tricks.push({ cards: this.trick, winner: w, pts: p });
    this.trick = [];
    this.leader = w;
    this.checkEnd();
    return { done: true, winner: w, pts: p };
  }

  private checkEnd(): void {
    if (this.tricks.length === this.perHand) {
      this.done = true;
      return;
    }
    const g = this.game!;
    const P = this.player;
    if (g.tout && this.tricks.some(t => t.winner !== P && t.winner !== this.partner)) {
      this.done = true;
      this.early = 'tout';
    }
    if (g.type === 'bettel' && P != null && this.won[P]! > 0) {
      this.done = true;
      this.early = 'bettel';
    }
  }

  /** Number of "Laufende": consecutive top trumps held by one party at the start. */
  laufende(): number {
    const tr = this.ctx.trumps.filter(c => this.deck.includes(c));
    if (!tr.length || this.player == null) return 0;
    const team = new Set(this.teamOf(this.player));
    const holder = (c: Card) => this.initialHands.findIndex(h => h.includes(c)) as Seat;
    const first = team.has(holder(tr[0]!));
    let n = 0;
    for (const c of tr) {
      if (team.has(holder(c)) === first) n++;
      else break;
    }
    return n;
  }

  settle(tarif: Tarif): Settlement {
    return settle(this, tarif);
  }

  /** Deep copy, used by the Monte-Carlo AI to try out moves. */
  clone(): Round {
    const r = Object.create(Round.prototype) as Round;
    Object.assign(r, this);
    r.hands = this.hands.map(h => h.slice());
    r.klopf = this.klopf.slice();
    r.trick = this.trick.slice();
    r.tricks = this.tricks.slice();
    r.taken = this.taken.slice();
    r.won = this.won.slice();
    r.played = new Set(this.played);
    r.voids = this.voids.map(v => new Set(v));
    r.counts = this.counts?.slice() ?? null;
    return r;
  }
}
