import { describe, expect, it } from 'vitest';
import {
  type Round,
  type RuleOptions,
  type Seat,
  SEATS,
  Table,
  DEFAULT_TARIF,
  mulberry32,
  roundFromView,
  driveDeal,
} from '../src/engine';
import { playDeal } from '../src/sim/simulate';
import { type AgentProfile, decide } from '../src/ai';

const NONE: RuleOptions = { ramsch: false, geier: false, farbwenz: false, bettel: false };
const AI: AgentProfile[] = SEATS.map(() => ({ strength: 'stammtisch', aggr: 0.6 }));

/** Everything a seat's round tells the UI, the AI or the trainer. */
function seen(r: Round, me: Seat) {
  const playing = r.game != null && !r.done;
  return {
    dealer: r.dealer,
    order: r.order,
    perHand: r.perHand,
    bock: r.bock,
    hand: r.hands[me],
    sizes: SEATS.map(s => r.handSize(s)),
    klopf: r.klopf,
    game: r.game,
    player: r.player,
    partner: r.partner,
    kontra: r.kontra,
    re: r.re,
    trick: r.trick,
    tricks: r.tricks,
    taken: r.taken,
    won: r.won,
    leader: r.leader,
    searched: r.searched,
    revealed: r.revealed,
    voids: r.voids.map(v => [...v].sort()),
    played: [...r.played].sort(),
    done: r.done,
    early: r.early,
    legal: playing && r.turn() === me ? r.legal(me) : [],
    sides: r.game ? SEATS.map(o => r.knownSide(me, o)) : [],
  };
}

describe('roundFromView', () => {
  it('rebuilds what Table.roundFor shows, for every seat at every step', () => {
    for (const [seed, rules] of [
      [11, { ...NONE, ramsch: true, geier: true, farbwenz: true, bettel: true }],
      [12, { ...NONE, ramsch: true, bettel: true, kurz: true }],
      [13, { ...NONE, stock: true, bock: true }],
    ] as [number, RuleOptions][]) {
      const t = new Table({ rules, tarif: DEFAULT_TARIF, seed });
      const rng = mulberry32(seed);
      let checks = 0;
      for (let deal = 0; deal < 12; deal++) {
        t.apply({ type: 'deal' });
        for (;;) {
          for (const s of SEATS) {
            const v = t.viewFor(s);
            const r = roundFromView(v)!;
            expect(seen(r, s)).toEqual(seen(t.roundFor(s), s));
            checks++;
          }
          if (t.phase === 'idle') break;
          t.apply(decide(t, t.turn!, AI[t.turn!]!, rng).value);
        }
      }
      expect(checks).toBeGreaterThan(1000);
    }
  });

  it('is null before the first deal', () => {
    const t = new Table({ rules: NONE, tarif: DEFAULT_TARIF, seed: 1 });
    expect(roundFromView(t.viewFor(2))).toBeNull();
  });
});

describe('driveDeal', () => {
  it('plays the same session as the synchronous simulator', async () => {
    const rules = { ...NONE, ramsch: true, bock: true, stock: true };
    const sync = new Table({ rules, tarif: DEFAULT_TARIF, seed: 5 });
    const async_ = new Table({ rules, tarif: DEFAULT_TARIF, seed: 5 });
    const r1 = mulberry32(9);
    const r2 = mulberry32(9);
    const shown: string[] = [];
    for (let i = 0; i < 10; i++) {
      playDeal(sync, AI, r1);
      await driveDeal(async_, async s => decide(async_, s, AI[s]!, r2).value, {
        show: async ev => void shown.push(...ev.map(e => e.type)),
      });
    }
    expect(async_.save()).toEqual(sync.save());
    expect(shown.filter(t => t === 'end').length).toBe(sync.games);
  });

  it('asks the same seat again after a refused action', async () => {
    const t = new Table({ rules: { ...NONE, ramsch: true }, tarif: DEFAULT_TARIF, seed: 3 });
    const rng = mulberry32(1);
    let wrong = 0;
    const refused: string[] = [];
    while (!t.last)
      await driveDeal(
        t,
        async (s, phase) => {
          // The first answer in the play phase is a card the seat does not hold.
          if (phase === 'play' && wrong++ === 0) {
            const other = t.round!.hands[(s + 1) % 4]![0]!;
            return { type: 'play', seat: s, card: other };
          }
          return decide(t, s, AI[s]!, rng).value;
        },
        { show: async () => {}, refused: (_s, _a, e) => void refused.push(e.message) },
      );
    expect(refused).toHaveLength(1);
    expect(t.phase).toBe('idle');
  });
});
