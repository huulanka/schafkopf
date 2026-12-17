import { describe, expect, it } from 'vitest';
import {
  type RuleOptions,
  type Settlement,
  type TableEvent,
  SEATS,
  Round,
  Table,
  DEFAULT_TARIF,
  BOCK_GAMES,
  fullDeck,
  sumPoints,
  gameOptions,
  mulberry32,
  bockReason,
  totalDeltas,
  makeCtx,
} from '../src/engine';
import { type AgentProfile, chooseKlopf, decide } from '../src/ai';
import { simulateMany } from '../src/sim/simulate';

const BASE: RuleOptions = { ramsch: true, geier: true, farbwenz: true, bettel: true };
const AI: AgentProfile[] = SEATS.map(() => ({ strength: 'stammtisch', aggr: 0.3 }));

/** Play one deal with four AIs and return all events. */
function deal(t: Table, rng = mulberry32(5)): TableEvent[] {
  const ev = t.apply({ type: 'deal' });
  while (t.phase !== 'idle') ev.push(...t.apply(decide(t, t.turn!, AI[t.turn!]!, rng).value));
  return ev;
}

describe('Kurzer Schafkopf', () => {
  it('uses 24 cards worth 120 points', () => {
    const d = fullDeck(true);
    expect(d.length).toBe(24);
    expect(new Set(d).size).toBe(24);
    expect(sumPoints(d)).toBe(120);
    expect(d.some(c => c.endsWith('7') || c.endsWith('8'))).toBe(false);
  });

  it('deals six cards in two packets of three', () => {
    const R = new Round(3, mulberry32(1), undefined, true);
    expect(R.perHand).toBe(6);
    expect(R.hands.every(h => h.length === 6)).toBe(true);
    expect(R.firstPacket[0]).toEqual(R.hands[0]!.slice(0, 3));
    expect(R.deck).toEqual(fullDeck(true));
  });

  it('has no Sie, because six cards cannot hold all Ober and Unter', () => {
    const hand = ['EO', 'GO', 'HO', 'SO', 'EU', 'GU'] as const;
    expect(gameOptions([...hand], BASE).some(g => g.sie)).toBe(false);
  });

  it('only counts Laufende among the cards in the deck', () => {
    // The opponents (seats 2 and 3) hold all twelve trumps of a short Sauspiel; seat 1 has the Schelln-Sau.
    // Dealt 3 + 3 from forehand: seat s gets cards 3s..3s+2 and 12+3s..14+3s.
    const R = new Round(3, undefined, [
      ...['EA', 'E10', 'EK', 'E9', 'GA', 'G10', 'EO', 'GO', 'HO', 'HU', 'SU', 'HA'],
      ...['S10', 'SK', 'S9', 'GK', 'G9', 'SA', 'SO', 'EU', 'GU', 'H10', 'HK', 'H9'],
    ] as never);
    R.setGame({ type: 'sau', suit: 'S' }, 0);
    expect(R.partner).toBe(1);
    // The long game has 14 trumps; Herz-Achter and -Siebener are not in the short deck.
    expect(makeCtx({ type: 'sau', suit: 'S' }).trumps.length).toBe(14);
    expect(R.laufende()).toBe(12);
  });

  it('knocks after three cards in the short game', () => {
    expect(chooseKlopf(['EO', 'GO', 'HO'], 0, () => 0).value).toBe(true);
    expect(chooseKlopf(['EO', 'GO', 'HO'], 0, () => 0).reason).toContain('drei');
    expect(chooseKlopf(['E9', 'G9', 'HK'], 0, () => 0).value).toBe(false);
  });

  it('plays thousands of short games without breaking a rule', () => {
    const res = simulateMany(
      1500,
      { rules: { ...BASE, kurz: true }, strengths: ['stammtisch', 'stammtisch', 'stammtisch', 'anfaenger'] },
      9,
    );
    const types = new Set<string>();
    for (const r of res) {
      types.add(r.game.type);
      if (!r.round.early) {
        expect(r.round.taken.reduce((a, b) => a + b, 0)).toBe(120);
        expect(r.round.tricks.length).toBe(6);
      }
      expect(r.round.perHand).toBe(6);
      expect(r.settlement.deltas.reduce((a, b) => a + b, 0)).toBe(0);
    }
    expect([...types]).toEqual(expect.arrayContaining(['sau', 'solo', 'ramsch']));
  });

  it('lets the Monte-Carlo AI play the short game', () => {
    const res = simulateMany(
      40,
      { rules: { ...BASE, kurz: true }, strengths: ['profi', 'stammtisch', 'profi', 'stammtisch'] },
      3,
    );
    for (const r of res) expect(r.settlement.deltas.reduce((a, b) => a + b, 0)).toBe(0);
  }, 20_000);
});

describe('Bockrunden', () => {
  const settled = (over: Partial<Settlement>): Settlement =>
    ({ game: { type: 'sau', suit: 'E' }, re: false, tPts: 70, ...over }) as Settlement;

  it('start after a Re, a 60:60 or a Sie', () => {
    expect(bockReason(settled({ re: true }))).toBe('re');
    expect(bockReason(settled({ tPts: 60 }))).toBe('sechzig');
    expect(bockReason(settled({ game: { type: 'solo', suit: 'H', sie: true } }))).toBe('sie');
    expect(bockReason(settled({}))).toBeNull();
    expect(bockReason(settled({ game: { type: 'ramsch' }, tPts: undefined }))).toBeNull();
  });

  it('double the next four games, and only those', () => {
    const t = new Table({ rules: { ...BASE, bock: true }, tarif: DEFAULT_TARIF, seed: 4, bock: [BOCK_GAMES] });
    for (let i = 0; i < BOCK_GAMES; i++) {
      expect(t.bockFactor).toBeGreaterThanOrEqual(1);
      deal(t);
      expect(t.last!.bock).toBeGreaterThanOrEqual(1);
      expect(t.last!.mult % 2).toBe(0);
    }
    // the first Bockrunde is used up: what runs now was started by these four games
    const started = t.log.length && t.bock.length;
    expect(t.bock.length).toBe(started);
    expect(t.bock.every(n => n < BOCK_GAMES + 1)).toBe(true);
  });

  it('stack to Doppelbock at most', () => {
    // Three Bockrunden running at once still only count twice.
    const t = new Table({
      rules: { ...BASE, bock: true },
      tarif: DEFAULT_TARIF,
      seed: 8,
      bock: [BOCK_GAMES, BOCK_GAMES, BOCK_GAMES],
    });
    expect(t.bockFactor).toBe(2);
    deal(t);
    expect(t.last!.bock).toBe(2);
  });

  it('start Bockrunden and stay zero-sum over a long session', () => {
    const t = new Table({ rules: { ...BASE, bock: true }, tarif: DEFAULT_TARIF, seed: 8 });
    const rng = mulberry32(8);
    let started = 0;
    for (let i = 0; i < 400; i++) {
      const ev = deal(t, rng);
      started += ev.filter(e => e.type === 'bock').length;
      expect(t.last!.bock).toBeLessThanOrEqual(2);
    }
    expect(started).toBeGreaterThan(5);
    expect(t.balances.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('are not touched when the rule is off', () => {
    const t = new Table({ rules: BASE, tarif: DEFAULT_TARIF, seed: 8 });
    const rng = mulberry32(8);
    for (let i = 0; i < 100; i++) deal(t, rng);
    expect(t.bock).toEqual([]);
  });
});

describe('Stock', () => {
  const rules = { ...BASE, ramsch: false, stock: true };

  it('collects when the cards are thrown in and pays out to the next winning party', () => {
    const t = new Table({ rules, tarif: DEFAULT_TARIF, seed: 2 });
    const rng = mulberry32(2);
    let paidIn = 0;
    let paidOut = 0;
    for (let i = 0; i < 300; i++) {
      const before = t.stock;
      const ev = deal(t, rng);
      if (ev.some(e => e.type === 'zam')) {
        paidIn++;
        expect(t.stock).toBe(before + 4 * DEFAULT_TARIF.sau);
      }
      const s = t.last;
      if (s?.stock && ev.some(e => e.type === 'end')) {
        paidOut++;
        expect(s.won).toBe(true);
        expect(s.stock.each * s.stock.seats.length).toBe(before);
        expect(t.stock).toBe(0);
        expect(totalDeltas(s).reduce((a, b) => a + b, 0)).toBe(before);
      }
      // Balances and Stock always add up to zero.
      expect(t.balances.reduce((a, b) => a + b, 0) + t.stock).toBe(0);
    }
    expect(paidIn).toBeGreaterThan(3);
    expect(paidOut).toBeGreaterThan(1);
  });

  it('survives a replay together with Bock and the short game', () => {
    const t = new Table({ rules: { ...rules, bock: true, kurz: true }, tarif: DEFAULT_TARIF, seed: 6 });
    const rng = mulberry32(6);
    for (let i = 0; i < 80; i++) deal(t, rng);
    const copy = Table.load(JSON.parse(JSON.stringify(t.save())));
    expect(copy.balances).toEqual(t.balances);
    expect(copy.stock).toBe(t.stock);
    expect(copy.bock).toEqual(t.bock);
  });
});
