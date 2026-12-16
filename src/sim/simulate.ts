import type { Seat } from '../engine/cards';
import type { Game, RuleOptions } from '../engine/games';
import type { Round } from '../engine/round';
import { type Rng, mulberry32 } from '../engine/rng';
import { type Settlement, type Tarif, DEFAULT_TARIF } from '../engine/scoring';
import { Table } from '../engine/table';
import { type Strength, type AgentProfile, decide } from '../ai';

export interface SimOptions {
  rules: RuleOptions;
  tarif?: Tarif;
  /** Strength per seat. */
  strengths: [Strength, Strength, Strength, Strength];
  /** Boldness per seat (see `candidates`). */
  aggr?: [number, number, number, number];
}

export interface SimResult {
  round: Round;
  game: Game;
  player: Seat | null;
  settlement: Settlement;
  /** The table, with its action log. */
  table: Table;
}

/** Let the four AI seats act until the current deal is over. */
export function playDeal(table: Table, profiles: AgentProfile[], rng: Rng): void {
  if (table.phase === 'idle') table.apply({ type: 'deal' });
  while (table.phase !== 'idle') {
    const s = table.turn!;
    table.apply(decide(table, s, profiles[s]!, rng).value);
  }
}

export function profilesOf(opts: SimOptions): AgentProfile[] {
  // Beginners overbid, as in the game (see aggrOf in src/ui/game.ts).
  return opts.strengths.map((strength, s) => ({
    strength,
    aggr: opts.aggr?.[s] ?? (strength === 'anfaenger' ? 1.2 : 0),
  }));
}

/**
 * Play one complete game with four AI players on a fresh table. Used by tests and the benchmark script.
 * If everybody passes and Ramsch is off, the next dealer deals again.
 */
export function simulateGame(dealer: Seat, opts: SimOptions, rng: Rng): SimResult {
  const table = new Table({
    rules: opts.rules,
    tarif: opts.tarif ?? DEFAULT_TARIF,
    seed: Math.floor(rng() * 2 ** 32),
    dealer,
  });
  const profiles = profilesOf(opts);
  while (!table.last) playDeal(table, profiles, rng);
  const R = table.round!;
  return { round: R, game: R.game!, player: R.player, settlement: table.last, table };
}

export function simulateMany(n: number, opts: SimOptions, seed = 1): SimResult[] {
  const rng = mulberry32(seed);
  const out: SimResult[] = [];
  for (let i = 0; i < n; i++) out.push(simulateGame((i % 4) as Seat, opts, rng));
  return out;
}
