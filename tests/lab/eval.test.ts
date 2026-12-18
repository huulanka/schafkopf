import { describe, expect, it } from 'vitest';
import { type Seat, Table, mulberry32, sameGame } from '../../src/engine';
import { type AgentProfile, decide } from '../../src/ai';
import { OpenDeal, moneyAt } from '../../src/ai/solver';
import { LAB_RULES, LAB_TARIF } from '../../lab/rules';
import { gradeBid, gradePlay, lossOf } from '../../lab/eval/grade';
import { posterior } from '../../lab/eval/posterior';
import { announcementsOf } from '../../lab/eval/announcements';
import { enumerateWorlds, worldFrom } from '../../src/ai/worlds';

const BOT: AgentProfile = { strength: 'stammtisch', aggr: 0.4 };

/** Play deals with bots and call `visit` at every decision of `phase` with a real choice. */
function visitDecisions(deals: number, phase: 'play' | 'bid', visit: (t: Table, s: Seat) => void): void {
  for (let d = 0; d < deals; d++) {
    const t = new Table({ rules: LAB_RULES, tarif: LAB_TARIF, seed: 700 + d, dealer: 3 });
    const rng = mulberry32(d);
    t.apply({ type: 'deal' });
    while (t.phase !== 'idle') {
      const s = t.turn!;
      if (t.phase === phase && (phase === 'bid' || t.round!.legal(s).length > 1)) visit(t, s);
      t.apply(decide(t, s, BOT, rng).value);
    }
  }
}

describe('lab: reference evaluator', { timeout: 120_000 }, () => {
  it('grades every legal card, and an open position exactly like the solver', () => {
    let n = 0;
    let exact = 0;
    visitDecisions(12, 'play', (t, s) => {
      const R = t.round!;
      if (R.tricks.length < 5) return;
      const g = gradePlay(t, s, 8);
      expect(g.options.map(o => o.value).sort()).toEqual(R.legal(s).slice().sort());
      expect(g.options[0]!.ev).toBeGreaterThanOrEqual(g.options.at(-1)!.ev);
      expect(lossOf(g, c => c === g.options[0]!.value)).toBe(0);
      // With few consistent worlds, a large sample converges to the exact average of the open-card values.
      const all = enumerateWorlds(t.roundFor(s), s, announcementsOf(t));
      if (all && all.length <= 4 && exact < 3) {
        const big = gradePlay(t, s, 2000, mulberry32(3));
        const mean = new Map<string, number>();
        for (const hands of all) {
          const w = worldFrom(t.roundFor(s), hands);
          for (const v of OpenDeal.fromRound(w).values())
            mean.set(v.card, (mean.get(v.card) ?? 0) + moneyAt(w, s, v.level, LAB_TARIF) / all.length);
        }
        for (const o of big.options) expect(Math.abs(o.ev - mean.get(o.value)!)).toBeLessThan(8);
        exact++;
      }
      n++;
    });
    expect(n).toBeGreaterThan(10);
    expect(exact).toBeGreaterThan(0);
  });

  it('grades bids: passing is worth 0 and every allowed game is valued', () => {
    let n = 0;
    visitDecisions(3, 'bid', (t, s) => {
      const g = gradeBid(t, s, 6);
      expect(g.options.some(o => o.value === null && o.ev === 0)).toBe(true);
      for (const o of g.options) expect(Number.isFinite(o.ev)).toBe(true);
      expect(new Set(g.options.map(o => JSON.stringify(o.value))).size).toBe(g.options.length);
      expect(
        g.options.every(o => o.value == null || !g.options.some(p => p !== o && p.value && sameGame(p.value, o.value))),
      ).toBe(true);
      n++;
    });
    expect(n).toBeGreaterThan(5);
  });

  it('the posterior is a distribution and agrees with the truth where the cards are certain', () => {
    let n = 0;
    visitDecisions(6, 'play', (t, s) => {
      const R = t.round!;
      const p = posterior(t, s, 200, mulberry32(n));
      for (const [card, probs] of p.holds) {
        expect(probs[s]).toBe(0);
        expect(probs.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
        // A card the posterior is sure about is really there.
        const sure = probs.findIndex(x => x > 1 - 1e-9);
        if (sure >= 0) expect(R.hands[sure]).toContain(card);
      }
      if (p.partner) {
        expect(p.partner.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
        expect(p.partner[R.player!]).toBe(0);
        if (R.revealed || R.partner === s) expect(p.partner[R.partner!]).toBeCloseTo(1, 9);
      }
      n++;
    });
    expect(n).toBeGreaterThan(50);
  });
});
