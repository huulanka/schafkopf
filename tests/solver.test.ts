import { describe, expect, it } from 'vitest';
import { type Card, type Game, type Seat, Round, SEATS, mulberry32, sumPoints, canCall } from '../src/engine';
import { heuristicPlay } from '../src/ai';
import { type Level, OpenDeal, legalCardsOpen, moneyAt } from '../src/ai/solver';
import { DEFAULT_TARIF } from '../src/engine';

/** A dealt round with a game set and a plausible declarer; null if the deal does not allow it. */
function dealt(seed: number, game: Game): Round | null {
  const R = new Round(0, mulberry32(seed));
  if (game.type === 'sau') {
    const player = SEATS.find(s => canCall(R.hands[s]!, game.suit!));
    if (player == null) return null;
    R.setGame(game, player);
  } else R.setGame(game, (seed % 4) as Seat);
  return R;
}

/** Play `n` cards with the heuristic, to reach a middle or end position. */
function advance(R: Round, n: number): void {
  for (let i = 0; i < n && !R.done; i++) {
    const s = R.turn();
    R.play(s, heuristicPlay(R, s).value);
  }
}

/** Plain minimax over the engine itself: the reference the solver must match. */
function bruteLevel(R: Round): Level {
  if (R.done || R.hands.every(h => h.length === 0)) return levelOf(R);
  const s = R.turn();
  const max = R.onPlayerSide(s);
  let best: Level | null = null;
  for (const c of R.legal(s)) {
    const w = R.clone();
    w.play(s, c);
    const v = bruteLevel(w);
    if (best == null || (max ? v > best : v < best)) best = v;
  }
  return best!;
}

function levelOf(R: Round): Level {
  const team = SEATS.filter(s => R.onPlayerSide(s));
  const pts = team.reduce<number>((a, s) => a + R.taken[s]!, 0);
  const tricks = team.reduce<number>((a, s) => a + R.won[s]!, 0);
  const oppTricks = R.tricks.length - tricks;
  if (R.game!.tout) return oppTricks === 0 ? 5 : 0;
  if (pts >= 61) return oppTricks === 0 ? 5 : pts >= 90 ? 4 : 3;
  return tricks === 0 ? 0 : pts >= 31 ? 2 : 1;
}

const GAMES: Game[] = [
  { type: 'sau', suit: 'E' },
  { type: 'sau', suit: 'S' },
  { type: 'solo', suit: 'G' },
  { type: 'wenz' },
  { type: 'solo', suit: 'H', tout: true },
];

describe('double-dummy solver', { timeout: 60_000 }, () => {
  it('uses the same legal moves as the engine', () => {
    let n = 0;
    for (let seed = 1; seed < 80; seed++) {
      const R = dealt(seed, GAMES[seed % GAMES.length]!);
      if (!R) continue;
      for (let k = 0; k < 32 && !R.done; k++) {
        expect(legalCardsOpen(R).sort()).toEqual(R.legal(R.turn()).slice().sort());
        n++;
        const s = R.turn();
        R.play(s, heuristicPlay(R, s).value);
      }
    }
    expect(n).toBeGreaterThan(1500);
  });

  it('matches brute-force minimax in end positions', () => {
    let n = 0;
    for (let seed = 1; seed < 60; seed++) {
      const R = dealt(seed, GAMES[seed % GAMES.length]!);
      if (!R) continue;
      // Three tricks left, sometimes in the middle of a trick.
      advance(R, 20 + (seed % 4));
      if (R.done) continue;
      expect(OpenDeal.fromRound(R).level(), `seed ${seed}`).toBe(bruteLevel(R));
      n++;
    }
    expect(n).toBeGreaterThan(40);
  });

  it('values every legal card like brute force', () => {
    for (let seed = 100; seed < 130; seed++) {
      const R = dealt(seed, GAMES[seed % GAMES.length]!);
      if (!R) continue;
      advance(R, 20);
      if (R.done) continue;
      const s = R.turn();
      const values = OpenDeal.fromRound(R).values();
      expect(values.map(v => v.card).sort()).toEqual(R.legal(s).slice().sort());
      for (const v of values) {
        const w = R.clone();
        w.play(s, v.card);
        expect(v.level).toBe(bruteLevel(w));
      }
    }
  });

  it('solves a whole deal quickly', () => {
    let nodes = 0;
    const t0 = performance.now();
    for (let seed = 1; seed <= 10; seed++) {
      const R = dealt(seed, { type: 'sau', suit: 'G' }) ?? dealt(seed, { type: 'solo', suit: 'E' })!;
      const d = OpenDeal.fromRound(R);
      d.level();
      nodes += d.nodes;
    }
    const ms = (performance.now() - t0) / 10;
    expect(nodes).toBeGreaterThan(0);
    // A generous bound for CI; typical times are printed by the lab's validation script.
    expect(ms).toBeLessThan(2000);
  });

  it('settles money like the table for a finished game', () => {
    for (let seed = 1; seed < 40; seed++) {
      const R = dealt(seed, GAMES[seed % GAMES.length]!);
      if (!R) continue;
      advance(R, 32);
      if (!R.done) continue;
      const s = R.settle(DEFAULT_TARIF);
      for (const seat of SEATS) expect(moneyAt(R, seat, levelOf(R), DEFAULT_TARIF)).toBe(s.deltas[seat]);
      if (!R.early) expect(sumPoints(R.tricks.flatMap(t => t.cards.map(p => p.card)) as Card[])).toBe(120);
    }
  });
});
