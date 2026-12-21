import { describe, expect, it } from 'vitest';
import { type Seat, Table, mulberry32 } from '../src/engine';
import { decide } from '../src/ai';
import { assessDecision, describeStep, replayOf } from '../src/training';

/** A session of `deals` deals played by the AI. */
function session(seed: number, deals: number, kurz = false): Table {
  const T = new Table({
    rules: { ramsch: true, geier: false, farbwenz: false, bettel: false, kurz },
    tarif: { sau: 20, solo: 50 },
    seed,
    dealer: 3,
  });
  const rng = mulberry32(seed);
  for (let i = 0; i < deals; i++) {
    T.apply({ type: 'deal' });
    while (T.phase !== 'idle') T.apply(decide(T, T.turn!, { strength: 'anfaenger', aggr: 0 }, rng).value);
  }
  return T;
}
const name = (s: Seat) => ['Du', 'Sepp', 'Resi', 'Wastl'][s]!;

describe('replay of the last deal', () => {
  it('starts with full hands and ends with the real result', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const T = session(seed, 3, seed % 4 === 0);
      const R = T.round!;
      const r = replayOf(T.save());
      if (!R.tricks.length) {
        expect(r).toBeNull();
        continue;
      }
      const first = r!.steps[0]!;
      const last = r!.steps.at(-1)!;
      expect(first.hands.map(h => h.slice().sort())).toEqual(R.initialHands.map(h => h.slice().sort()));
      expect(r!.game).toEqual(R.game);
      expect(last.taken).toEqual(R.taken);
      expect(last.trick.map(p => p.card)).toEqual(R.lastTrick!.cards.map(p => p.card));
      expect(last.winner).toBe(R.lastTrick!.winner);
      // Every card played is exactly one step.
      expect(r!.steps.filter(s => s.action?.type === 'play')).toHaveLength(4 * R.tricks.length);
      for (const s of r!.steps) expect(describeStep(s, name)).not.toMatch(/undefined|null/);
    }
  });

  it('judges with what the player knew, not with the hidden cards', () => {
    const T = session(5, 1);
    const r = replayOf(T.save())!;
    expect(r.decisions.length).toBeGreaterThan(0);
    for (const d of r.decisions) {
      const before = r.steps[d.step - 1]!;
      const visible = JSON.stringify(d.view);
      // Cards of the others that had not been played yet do not appear anywhere in the view.
      for (const s of [1, 2, 3] as const) for (const c of before.hands[s]!) expect(visible).not.toContain(`"${c}"`);
    }
    const plays = r.decisions.filter(d => d.action.type === 'play').slice(0, 2);
    for (const d of plays) expect(assessDecision(d)).toEqual(assessDecision(d));
    for (const d of r.decisions) expect(['gut', 'ok', 'fehler']).toContain(assessDecision(d)!.grade);
  });

  it('has nothing to show before the first deal or when the cards were thrown in', () => {
    const T = new Table({
      rules: { ramsch: false, geier: false, farbwenz: false, bettel: false, klopfen: false },
      tarif: { sau: 20, solo: 50 },
      seed: 4,
      dealer: 3,
    });
    expect(replayOf(T.save())).toBeNull();
    T.apply({ type: 'deal' });
    while (T.phase === 'bid') T.apply({ type: 'bid', seat: T.turn!, game: null });
    expect(replayOf(T.save())).toBeNull();
  });
});
