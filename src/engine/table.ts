import { type Card, type Seat, SEATS, nextSeat } from './cards';
import { type Game, type RuleOptions, gameOptions, gameRank, sameGame } from './games';
import { type Play, type Trick, Round } from './round';
import { type Rng, mulberry32 } from './rng';
import { type Settlement, type Tarif } from './scoring';

/**
 * Where a table stands. `idle` is between two deals (before the first one, after a settlement,
 * or after everybody passed). All other phases wait for one seat, see `Table.turn`.
 */
export type Phase = 'idle' | 'klopf' | 'bid' | 'kontra' | 're' | 'play';

/** Everything a player (or the table itself) can do. Actions are plain data, so they can be logged and sent. */
export type Action =
  | { type: 'rules'; rules: RuleOptions; tarif: Tarif }
  | { type: 'deal' }
  | { type: 'klopf'; seat: Seat; yes: boolean }
  | { type: 'bid'; seat: Seat; game: Game | null }
  | { type: 'kontra'; seat: Seat; yes: boolean }
  | { type: 're'; seat: Seat; yes: boolean }
  | { type: 'play'; seat: Seat; card: Card };

/** What happened because of an action, in order. The UI animates these, a network host would forward them. */
export type TableEvent =
  | { type: 'rules'; rules: RuleOptions; tarif: Tarif }
  /** Packet 0: the first four cards each (before Klopfen), packet 1: the other four. */
  | { type: 'dealt'; packet: 0 | 1; dealer: Seat }
  | { type: 'klopf'; seat: Seat; yes: boolean }
  | { type: 'bid'; seat: Seat; game: Game | null }
  /** The game that is played; `player` is null for Ramsch. */
  | { type: 'game'; game: Game; player: Seat | null }
  /** Everybody passed and Ramsch is off: the cards are thrown in ("zamgschmissn"). */
  | { type: 'zam' }
  | { type: 'kontra'; seat: Seat; yes: boolean }
  | { type: 're'; seat: Seat; yes: boolean }
  /** `searched` / `revealed`: this card led the called suit / was the called ace (Sauspiel). */
  | { type: 'play'; seat: Seat; card: Card; searched: boolean; revealed: boolean }
  | { type: 'trick'; winner: Seat; pts: number }
  /** Money moved into the Stock (`pot` grows) or out of it to the winners (`pot` is 0 again). */
  | { type: 'stock'; deltas: number[]; pot: number }
  /** A new Bockrunde was triggered; `games` lists the remaining games of every running Bockrunde. */
  | { type: 'bock'; reason: BockReason; games: number[] }
  | { type: 'end'; settlement: Settlement };

/** What starts a Bockrunde. */
export type BockReason = 're' | 'sechzig' | 'sie';

/** Games in one Bockrunde (one round of dealers). */
export const BOCK_GAMES = 4;
/** Overlapping Bockrunden count at most twice (Doppelbock, ×4). */
export const MAX_BOCK = 2;

export interface TableConfig {
  rules: RuleOptions;
  tarif: Tarif;
  /** Seed for shuffling. Together with the action log it reproduces the whole session. */
  seed: number;
  /** Dealer of the first deal (default 3, so the human in seat 0 has the lead). */
  dealer?: Seat;
  /** Starting balances in cents (default all zero). */
  balances?: number[];
  /** Remaining games of running Bockrunden at the start (default none). */
  bock?: number[];
  /** Money in the Stock at the start, in cents (default 0). */
  stock?: number;
}

/** A whole session as data: replay it with `Table.load`. */
export interface TableSave {
  config: TableConfig;
  log: Action[];
}

/** What one seat may see of the table. Plain data, safe to send to that seat. */
export interface SeatView {
  seat: Seat;
  phase: Phase;
  turn: Seat | null;
  dealer: Seat;
  games: number;
  balances: number[];
  bock: number[];
  stock: number;
  rules: RuleOptions;
  tarif: Tarif;
  /** The current (or last) deal: its dealer, cards per hand and Bock factor; null before the first deal. */
  deal: { dealer: Seat; perHand: number; bock: number } | null;
  /** The own cards; during Klopfen only the first packet. */
  hand: Card[];
  handSizes: number[];
  klopf: boolean[];
  bids: { seat: Seat; game: Game | null }[];
  game: Game | null;
  player: Seat | null;
  /** The Sauspiel partner, once the viewer can know it (they hold the ace, or it has been played). */
  partner: Seat | null;
  kontra: boolean;
  re: boolean;
  trick: Play[];
  tricks: Trick[];
  /** Settlement of the last finished deal. */
  last: Settlement | null;
}

/** Thrown for an action that is not allowed right now. The table is unchanged afterwards. */
export class TableError extends Error {
  override name = 'TableError';
}

/**
 * A Schafkopf session at one table: deal after deal, from Klopfen and bidding through Kontra/Re and
 * the tricks to the settlement and the running balances.
 *
 * It is a pure state machine that accepts typed actions, checks them against the rules and returns
 * events. The browser game, the headless simulator and (later) a network host all drive this one class.
 * Seed plus action log reproduce every session exactly.
 */
export class Table {
  readonly config: TableConfig;
  rules: RuleOptions;
  tarif: Tarif;
  dealer: Seat;
  balances: number[];
  /** Remaining games of each running Bockrunde; the next game is doubled `min(length, MAX_BOCK)` times. */
  bock: number[];
  /** Money in the Stock (cents). Balances plus Stock always sum to zero. */
  stock: number;
  /** Finished (settled) deals. */
  games = 0;
  phase: Phase = 'idle';
  /** The current deal; after it ends it stays available for display until the next deal. */
  round: Round | null = null;
  /** Bids of the current deal, in order. */
  bids: { seat: Seat; game: Game | null }[] = [];
  best: Game | null = null;
  bidder: Seat | null = null;
  last: Settlement | null = null;
  readonly log: Action[] = [];
  /** Seats that still have to answer in the current phase (Klopfen, bidding, Kontra, Re). */
  private queue: Seat[] = [];
  private readonly deckRng: Rng;

  constructor(config: TableConfig) {
    this.config = structuredClone(config);
    this.rules = { ...config.rules };
    this.tarif = { ...config.tarif };
    this.dealer = config.dealer ?? 3;
    this.balances = config.balances?.slice() ?? [0, 0, 0, 0];
    this.bock = config.bock?.slice() ?? [];
    this.stock = config.stock ?? 0;
    this.deckRng = mulberry32(config.seed);
  }

  /** Rebuild a table by replaying its log. */
  static load(save: TableSave): Table {
    const t = new Table(save.config);
    for (const a of save.log) t.apply(a);
    return t;
  }

  save(): TableSave {
    return structuredClone({ config: this.config, log: this.log });
  }

  /** The seat that has to act, or null when the table is idle (then anybody may `deal`). */
  get turn(): Seat | null {
    if (this.phase === 'idle') return null;
    if (this.phase === 'play') return this.round!.turn();
    return this.queue[0] ?? null;
  }

  /** A bid must rank higher than this. */
  get minRank(): number {
    return this.best ? gameRank(this.best) : 0;
  }

  /** Apply an action and return what happened. Throws `TableError` (and changes nothing) if it is not allowed. */
  apply(a: Action): TableEvent[] {
    const why = this.reject(a);
    if (why) throw new TableError(why);
    const ev = this.exec(a);
    this.log.push(structuredClone(a));
    return ev;
  }

  /** Why `a` is not allowed right now, or null if it is. */
  reject(a: Action): string | null {
    if (a.type === 'rules' || a.type === 'deal')
      return this.phase === 'idle' ? null : `${a.type} only between deals (phase: ${this.phase})`;
    if (a.type !== this.phase) return `expected ${this.phase === 'idle' ? 'deal' : this.phase}, got ${a.type}`;
    if (a.seat !== this.turn) return `not seat ${a.seat}'s turn (waiting for seat ${this.turn})`;
    const R = this.round!;
    switch (a.type) {
      case 'bid': {
        if (!a.game) return null;
        if (!gameOptions(R.hands[a.seat]!, this.rules).some(g => sameGame(g, a.game)))
          return `seat ${a.seat} cannot announce this game`;
        return gameRank(a.game) > this.minRank ? null : 'a bid must be higher than the current one';
      }
      case 'kontra':
        return a.yes && R.onPlayerSide(a.seat) ? "the declarer's party cannot give Kontra" : null;
      case 're':
        return a.yes && !R.onPlayerSide(a.seat) ? "only the declarer's party can say Re" : null;
      case 'play':
        return R.legal(a.seat).includes(a.card) ? null : `illegal card ${a.card}: ${R.illegalReason(a.seat, a.card)}`;
      default:
        return null;
    }
  }

  private exec(a: Action): TableEvent[] {
    switch (a.type) {
      case 'rules':
        this.rules = { ...a.rules };
        this.tarif = { ...a.tarif };
        return [{ type: 'rules', rules: { ...a.rules }, tarif: { ...a.tarif } }];
      case 'deal': {
        const R = new Round(this.dealer, this.deckRng, undefined, !!this.rules.kurz);
        R.bock = this.bockFactor;
        this.round = R;
        this.bids = [];
        this.best = null;
        this.bidder = null;
        this.last = null;
        this.queue = R.order.slice();
        if (this.rules.klopfen === false) {
          this.phase = 'bid';
          return [
            { type: 'dealt', packet: 0, dealer: this.dealer },
            { type: 'dealt', packet: 1, dealer: this.dealer },
          ];
        }
        this.phase = 'klopf';
        return [{ type: 'dealt', packet: 0, dealer: this.dealer }];
      }
      case 'klopf': {
        this.round!.klopf[a.seat] = a.yes;
        this.queue.shift();
        const ev: TableEvent[] = [{ type: 'klopf', seat: a.seat, yes: a.yes }];
        if (!this.queue.length) {
          this.phase = 'bid';
          this.queue = this.round!.order.slice();
          ev.push({ type: 'dealt', packet: 1, dealer: this.dealer });
        }
        return ev;
      }
      case 'bid': {
        this.bids.push({ seat: a.seat, game: a.game });
        if (a.game) {
          this.best = a.game;
          this.bidder = a.seat;
        }
        this.queue.shift();
        const ev: TableEvent[] = [{ type: 'bid', seat: a.seat, game: a.game }];
        return this.queue.length ? ev : [...ev, ...this.startGame()];
      }
      case 'kontra': {
        const R = this.round!;
        const ev: TableEvent[] = [{ type: 'kontra', seat: a.seat, yes: a.yes }];
        if (a.yes) {
          R.kontra = true;
          this.phase = 're';
          this.queue = [R.player, R.partner].filter((s): s is Seat => s != null);
        } else {
          this.queue.shift();
          if (!this.queue.length) this.phase = 'play';
        }
        return ev;
      }
      case 're': {
        const ev: TableEvent[] = [{ type: 're', seat: a.seat, yes: a.yes }];
        if (a.yes) this.round!.re = true;
        this.queue = a.yes ? [] : this.queue.slice(1);
        if (!this.queue.length) this.phase = 'play';
        return ev;
      }
      case 'play': {
        const R = this.round!;
        const searched = R.searched;
        const revealed = R.revealed;
        const res = R.play(a.seat, a.card);
        const ev: TableEvent[] = [
          {
            type: 'play',
            seat: a.seat,
            card: a.card,
            searched: !searched && R.searched,
            revealed: !revealed && R.revealed,
          },
        ];
        if (res.done) ev.push({ type: 'trick', winner: res.winner!, pts: res.pts! });
        if (R.done) ev.push(...this.finish());
        return ev;
      }
    }
  }

  /** After the last bid: fix the game, or throw the cards in. */
  private startGame(): TableEvent[] {
    const R = this.round!;
    this.queue = [];
    if (!this.best && !this.rules.ramsch) {
      this.dealer = nextSeat(this.dealer, 1);
      this.phase = 'idle';
      const ev: TableEvent[] = [{ type: 'zam' }];
      if (this.rules.stock) {
        const deltas = SEATS.map(() => -this.tarif.sau);
        deltas.forEach((d, i) => (this.balances[i]! += d));
        this.stock += 4 * this.tarif.sau;
        ev.push({ type: 'stock', deltas, pot: this.stock });
      }
      return ev;
    }
    const game: Game = this.best ?? { type: 'ramsch' };
    R.setGame(game, this.bidder);
    const ev: TableEvent[] = [{ type: 'game', game, player: this.bidder }];
    if (R.done) {
      // Sie: nothing to play.
      ev.push(...this.finish());
    } else if (game.type === 'ramsch') {
      this.phase = 'play';
    } else {
      this.phase = 'kontra';
      this.queue = R.order.filter(s => !R.onPlayerSide(s));
    }
    return ev;
  }

  /** How many times the next game is doubled by running Bockrunden. */
  get bockFactor(): number {
    return Math.min(this.bock.length, MAX_BOCK);
  }

  private finish(): TableEvent[] {
    const R = this.round!;
    const s = R.settle(this.tarif);
    s.deltas.forEach((d, i) => (this.balances[i]! += d));
    const ev: TableEvent[] = [];
    // The Stock goes to the next party that wins a game it announced.
    if (this.stock > 0 && s.won && s.team) {
      const each = this.stock / s.team.length;
      const deltas = SEATS.map(x => (s.team!.includes(x) ? each : 0));
      deltas.forEach((d, i) => (this.balances[i]! += d));
      s.stock = { seats: s.team.slice(), each };
      this.stock = 0;
      ev.push({ type: 'stock', deltas, pot: 0 });
    }
    // This game used up one game of every running Bockrunde; then it may start a new one.
    this.bock = this.bock.map(n => n - 1).filter(n => n > 0);
    const reason = this.rules.bock ? bockReason(s) : null;
    if (reason) {
      this.bock.push(BOCK_GAMES);
      ev.push({ type: 'bock', reason, games: this.bock.slice() });
    }
    this.games++;
    this.dealer = nextSeat(this.dealer, 1);
    this.last = s;
    this.phase = 'idle';
    this.queue = [];
    return [{ type: 'end', settlement: s }, ...ev];
  }

  /**
   * The current deal as `seat` may know it: other hands emptied, the partner hidden until known,
   * and during Klopfen only the own first packet. Give this to the AI and the trainer.
   */
  roundFor(seat: Seat): Round {
    const r = this.round!.redact(seat);
    if (this.phase === 'klopf') {
      r.hands[seat] = this.round!.firstPacket[seat]!.slice();
      r.counts = SEATS.map(() => this.round!.perHand / 2);
    }
    return r;
  }

  /** A plain-data snapshot of what `seat` may see. */
  viewFor(seat: Seat): SeatView {
    const R = this.round;
    const r = R ? this.roundFor(seat) : null;
    return structuredClone({
      seat,
      phase: this.phase,
      turn: this.turn,
      dealer: this.dealer,
      games: this.games,
      balances: this.balances,
      bock: this.bock,
      stock: this.stock,
      rules: this.rules,
      tarif: this.tarif,
      deal: R ? { dealer: R.dealer, perHand: R.perHand, bock: R.bock } : null,
      hand: r ? r.hands[seat]! : [],
      handSizes: r ? SEATS.map(s => r.handSize(s)) : [0, 0, 0, 0],
      klopf: R ? R.klopf : [false, false, false, false],
      bids: this.bids,
      game: R?.game ?? null,
      player: R?.player ?? null,
      partner: r?.partner ?? null,
      kontra: R?.kontra ?? false,
      re: R?.re ?? false,
      trick: R?.trick ?? [],
      tricks: R?.tricks ?? [],
      last: this.last,
    });
  }
}

/** Does this game start a Bockrunde? A Re, a 60:60 or a Sie do. */
export function bockReason(s: Settlement): BockReason | null {
  if (s.game.sie) return 'sie';
  if (s.re) return 're';
  const plain = s.game.type !== 'ramsch' && s.game.type !== 'bettel' && !s.game.tout;
  if (plain && s.tPts === 60) return 'sechzig';
  return null;
}

/** What each seat won or lost in a finished game, including a Stock it took. */
export function totalDeltas(s: Settlement): number[] {
  return s.deltas.map((d, i) => d + (s.stock?.seats.includes(i as Seat) ? s.stock.each : 0));
}
