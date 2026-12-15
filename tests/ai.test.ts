import { describe, expect, it } from 'vitest';
import { type Card, SAU_CTX, DEFAULT_RULES, Round, mulberry32, SEATS } from '../src/engine';
import { chooseGame, evalTrump, heuristicPlay, monteCarloPlay, sampleWorld } from '../src/ai';
import { simulateMany } from '../src/sim/simulate';

const ALL_RULES = { ramsch: true, geier: true, farbwenz: true, bettel: true };

describe('bidding', () => {
  it('passes with a weak hand and explains why', () => {
    const d = chooseGame(['E7', 'E8', 'G7', 'G9', 'S7', 'S8', 'H7', 'GK'], 0, DEFAULT_RULES);
    expect(d.value).toBeNull();
    expect(d.reason).toMatch(/Trümpfe/);
  });
  it('plays a solo with a monster hand', () => {
    const hand: Card[] = ['EO', 'GO', 'HO', 'EU', 'GU', 'HA', 'H10', 'EA'];
    const d = chooseGame(hand, 0, DEFAULT_RULES);
    expect(d.value?.type).toBe('solo');
    expect(d.reason.length).toBeGreaterThan(10);
  });
  it('evaluates trumps and free aces', () => {
    const e = evalTrump(['EO', 'GU', 'H7', 'GA', 'S7', 'S8', 'E9', 'H8'], SAU_CTX);
    expect(e.trumps).toBe(4);
    expect(e.aces).toEqual(['Gras']);
  });
});

describe('card play', () => {
  it('always returns a legal card with a reason', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 30; i++) {
      const R = new Round(0, rng);
      R.setGame({ type: 'sau', suit: 'E' }, null);
      if (R.partner == null || R.partner < 0) continue;
      R.player =
        SEATS.find(
          s => s !== R.partner && R.hands[s]!.some(c => c[0] === 'E' && c !== 'EO' && c !== 'EU' && c !== 'EA'),
        ) ?? null;
      if (R.player == null) continue;
      while (!R.done) {
        const s = R.turn();
        const d = heuristicPlay(R, s);
        expect(R.legal(s)).toContain(d.value);
        expect(d.reason).not.toBe('');
        R.play(s, d.value);
      }
    }
  });

  it('samples hidden cards consistent with known voids', () => {
    const R = new Round(3, mulberry32(11));
    R.setGame({ type: 'wenz' }, 0);
    R.voids[2]!.add('E');
    for (let i = 0; i < 20; i++) {
      const w = sampleWorld(R, 0, mulberry32(i))!;
      expect(w.hands[0]).toEqual(R.hands[0]);
      expect(w.hands[2]!.some(c => c[0] === 'E' && c[1] !== 'U')).toBe(false);
      expect(w.hands.flat().length).toBe(32);
    }
  });

  it('Monte-Carlo returns a legal card and ranks all options', () => {
    const R = new Round(3, mulberry32(5));
    R.setGame({ type: 'solo', suit: 'H' }, 0);
    const d = monteCarloPlay(R, 0, 12, mulberry32(1));
    expect(R.legal(0)).toContain(d.value);
    expect(d.evals.length).toBe(R.legal(0).length);
  });
});

describe('simulation', () => {
  it('plays thousands of games without breaking a rule', () => {
    const res = simulateMany(
      1500,
      { rules: ALL_RULES, strengths: ['stammtisch', 'stammtisch', 'stammtisch', 'anfaenger'] },
      42,
    );
    for (const r of res) {
      if (!r.round.early) {
        expect(r.round.taken.reduce((a, b) => a + b, 0)).toBe(120);
        expect(r.round.tricks.length).toBe(8);
      }
      expect(r.settlement.deltas.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });
});
