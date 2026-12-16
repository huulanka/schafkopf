import type { Seat } from '../engine/cards';
import type { RuleOptions } from '../engine/games';
import { type Rng, mulberry32, seedFrom } from '../engine/rng';
import { type Tarif } from '../engine/scoring';
import { Table } from '../engine/table';
import type { Strength } from '../ai';
import { playDeal } from '../sim/simulate';

/**
 * Preisschafkopf: a tournament with a field of players at several tables. Every round each table
 * plays a fixed number of games for points; then seats are drawn again ("Tischwechsel").
 * The human always sits at table 0, seat 0; the other tables are played by the AI in the background.
 *
 * The state is plain data so a running tournament survives a reload.
 */

/** Tournament rules: no Ramsch, no Klopfen, no special games – as at most club tournaments. */
export const TOURNAMENT_RULES: RuleOptions = {
  ramsch: false,
  geier: false,
  farbwenz: false,
  bettel: false,
  kurz: false,
  bock: false,
  stock: false,
  klopfen: false,
};

/** Points instead of money: Sauspiel 20, solo games 50, Schneider, Schwarz and each Laufende 10. */
export const TOURNAMENT_TARIF: Tarif = { sau: 20, solo: 50, extra: 10 };

export interface Format {
  id: string;
  label: string;
  rounds: number;
  /** Games per table and round. Thrown-in deals do not count. */
  games: number;
}

export const FORMATS: Format[] = [
  { id: 'schnupper', label: 'Schnupperturnier', rounds: 2, games: 8 },
  { id: 'preis', label: 'Preisschafkopf', rounds: 3, games: 16 },
  { id: 'verein', label: 'Vereinsmeisterschaft', rounds: 3, games: 32 },
];

export interface Entrant {
  /** Character id (an Original, a generated guest, or "du" for the human). */
  id: string;
  strength: Strength;
  aggr: number;
}

export const HUMAN = 'du';

export interface TournamentState {
  version: 1;
  format: Format;
  seed: number;
  field: Entrant[];
  /** Points per entrant (same order as `field`). */
  points: number[];
  /** Current round, from 0. Equal to `format.rounds` when the tournament is over. */
  round: number;
  /** Field indices per table and seat for the current round; the human is at table 0, seat 0. */
  tables: number[][];
  /** Counted games per table in the current round. */
  played: number[];
  /** Dealer at the human's table, so a reload keeps the order. */
  dealer: Seat;
}

/** Prizes for the places, as on a real prize table. The last one gets the Trostpreis. */
export const PRIZES = [
  'an Geschenkkorb mit Schinkn, Wein und Pralinen',
  'a Brotzeitbrettl mit an Ring Gselchts',
  'an Kasten Bier',
  'zwoa Pfund Leberkäs',
  'a Flaschn Obstler',
  'an Gutschein fürs Wirtshaus',
  'a Packl Weißwürscht',
  'a Lebkuchenherz',
] as const;
export const TROSTPREIS = 'a nagelneis Packl Schafkopfkartn – zum Üben';

export function prizeFor(place: number, of: number): string | null {
  if (place === of) return TROSTPREIS;
  return PRIZES[place - 1] ?? null;
}

export interface Standing {
  index: number;
  entrant: Entrant;
  points: number;
  /** 1-based; equal points share a place. */
  place: number;
}

export class Tournament {
  readonly s: TournamentState;
  /** The AI tables (index ≥ 1) of the current round; rebuilt after a reload. */
  private aiTables = new Map<number, Table>();
  private rng: Rng;

  constructor(state: TournamentState) {
    this.s = state;
    this.rng = mulberry32(seedFrom(`${state.seed}:${state.round}:${state.played.join(',')}`));
  }

  /** A new tournament. `field[0]` must be the human; the field size must be a multiple of four. */
  static create(format: Format, field: Entrant[], seed: number): Tournament {
    if (field.length % 4 || field[0]?.id !== HUMAN) throw new Error('Field must start with the human, in fours');
    const t = new Tournament({
      version: 1,
      format,
      seed,
      field,
      points: field.map(() => 0),
      round: 0,
      tables: [],
      played: [],
      dealer: 3,
    });
    t.draw();
    return t;
  }

  get done(): boolean {
    return this.s.round >= this.s.format.rounds;
  }

  get roundOver(): boolean {
    return this.s.played.every(n => n >= this.s.format.games);
  }

  /** The entrants at the human's table, seat by seat. */
  get myTable(): Entrant[] {
    return this.s.tables[0]!.map(i => this.s.field[i]!);
  }

  /** Draw the seats for the current round. */
  private draw(): void {
    const rng = mulberry32(seedFrom(`${this.s.seed}:draw:${this.s.round}`));
    const others = this.s.field.map((_, i) => i).slice(1);
    for (let i = others.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [others[i], others[j]] = [others[j]!, others[i]!];
    }
    const order = [0, ...others];
    this.s.tables = [];
    for (let k = 0; k < order.length; k += 4) this.s.tables.push(order.slice(k, k + 4));
    this.s.played = this.s.tables.map(() => 0);
    this.s.dealer = 3;
    this.aiTables.clear();
  }

  /** Book a game of the human's table (points per seat). */
  recordMine(deltas: readonly number[], dealer: Seat): void {
    this.book(0, deltas);
    this.s.dealer = dealer;
  }

  private book(table: number, deltas: readonly number[]): void {
    this.s.tables[table]!.forEach((i, seat) => (this.s.points[i]! += deltas[seat]!));
    this.s.played[table]!++;
  }

  /** Let the AI tables catch up with the human's table (one game each, normally). */
  playOthers(): void {
    for (let t = 1; t < this.s.tables.length; t++) {
      while (this.s.played[t]! < Math.min(this.s.played[0]!, this.s.format.games)) this.playAi(t);
    }
  }

  /** Let every AI table finish the round. */
  finishOthers(): void {
    for (let t = 1; t < this.s.tables.length; t++) while (this.s.played[t]! < this.s.format.games) this.playAi(t);
  }

  private playAi(t: number): void {
    let table = this.aiTables.get(t);
    if (!table) {
      table = new Table({ rules: TOURNAMENT_RULES, tarif: TOURNAMENT_TARIF, seed: Math.floor(this.rng() * 2 ** 32) });
      this.aiTables.set(t, table);
    }
    // Background tables use the fast heuristic: the Monte-Carlo search would freeze the page between games.
    const profiles = this.s.tables[t]!.map(i => {
      const e = this.s.field[i]!;
      return { strength: e.strength === 'profi' ? ('stammtisch' as const) : e.strength, aggr: e.aggr };
    });
    // Thrown-in deals do not count: deal until a game was played.
    const games = table.games;
    while (table.games === games) playDeal(table, profiles, this.rng);
    this.book(t, table.last!.deltas);
  }

  /** Start the next round with new seats (or end the tournament). */
  nextRound(): void {
    this.finishOthers();
    this.s.round++;
    if (!this.done) this.draw();
  }

  standings(): Standing[] {
    const list = this.s.field
      .map((entrant, index) => ({ index, entrant, points: this.s.points[index]!, place: 0 }))
      .sort((a, b) => b.points - a.points || a.index - b.index);
    list.forEach((x, k) => (x.place = k > 0 && x.points === list[k - 1]!.points ? list[k - 1]!.place : k + 1));
    return list;
  }

  /** The human's place right now. */
  get myPlace(): number {
    return this.standings().find(x => x.index === 0)!.place;
  }
}
