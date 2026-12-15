import { type Seat, SEATS } from '../engine/cards';
import { type Game, type RuleOptions, gameRank } from '../engine/games';
import { Round } from '../engine/round';
import { type Rng, mulberry32 } from '../engine/rng';
import { type Settlement, type Tarif, DEFAULT_TARIF } from '../engine/scoring';
import { type Strength, chooseGame, chooseKlopf, chooseKontra, chooseRe, playCard } from '../ai';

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
}

/** Play one complete game with four AI players. Used by tests and the benchmark script. */
export function simulateGame(dealer: Seat, opts: SimOptions, rng: Rng): SimResult {
  // Beginners overbid, as in the game (see aggrOf in src/ui/game.ts).
  const aggr = opts.aggr ?? opts.strengths.map(st => (st === 'anfaenger' ? 1.2 : 0));
  const R = new Round(dealer, rng);
  for (const s of R.order) R.klopf[s] = chooseKlopf(R.first4[s]!, aggr[s], rng).value;
  let best: Game | null = null;
  let bp: Seat | null = null;
  for (const s of R.order) {
    const g: Game | null = chooseGame(R.hands[s]!, best ? gameRank(best) : 0, opts.rules, aggr[s]).value;
    if (g) {
      best = g;
      bp = s;
    }
  }
  const game: Game = best ?? { type: 'ramsch' };
  R.setGame(game, bp);
  if (game.type !== 'ramsch' && !game.sie) {
    for (const s of R.order)
      if (chooseKontra(R, s, aggr[s]).value) {
        R.kontra = true;
        break;
      }
    if (R.kontra) for (const s of SEATS) if (R.onPlayerSide(s) && chooseRe(R, s, aggr[s]).value) R.re = true;
  }
  while (!R.done) {
    const s = R.turn();
    R.play(s, playCard(R, s, opts.strengths[s], rng).value);
  }
  return { round: R, game, player: bp, settlement: R.settle(opts.tarif ?? DEFAULT_TARIF) };
}

export function simulateMany(n: number, opts: SimOptions, seed = 1): SimResult[] {
  const rng = mulberry32(seed);
  const out: SimResult[] = [];
  for (let i = 0; i < n; i++) out.push(simulateGame((i % 4) as Seat, opts, rng));
  return out;
}
