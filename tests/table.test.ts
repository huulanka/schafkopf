import { describe, expect, it } from 'vitest';
import { type Card, type Seat, SEATS, Table, TableError, DEFAULT_TARIF, mulberry32, gameOptions } from '../src/engine';
import {
  type AgentProfile,
  decide,
  chooseGame,
  chooseKontra,
  chooseRe,
  heuristicPlay,
  monteCarloPlay,
} from '../src/ai';
import { playDeal } from '../src/sim/simulate';

const RULES = { ramsch: true, geier: true, farbwenz: true, bettel: true };
const AI: AgentProfile[] = SEATS.map(() => ({ strength: 'stammtisch', aggr: 0.3 }));

const newTable = (seed = 7, rules = RULES) => new Table({ rules, tarif: DEFAULT_TARIF, seed });

/** Run a whole session of `deals` deals with four AIs. */
function session(deals: number, seed = 7): Table {
  const t = newTable(seed);
  const rng = mulberry32(seed);
  for (let i = 0; i < deals; i++) playDeal(t, AI, rng);
  return t;
}

/** Drive the AIs until `stop` is true for the table (or the deal ends). */
function until(t: Table, stop: (t: Table) => boolean, rng = mulberry32(3)): void {
  if (t.phase === 'idle') t.apply({ type: 'deal' });
  while (t.phase !== 'idle' && !stop(t)) t.apply(decide(t, t.turn!, AI[t.turn!]!, rng).value);
}

describe('table session', () => {
  it('plays many deals with balances that stay zero-sum', () => {
    const t = session(60);
    expect(t.balances.reduce((a, b) => a + b, 0)).toBe(0);
    expect(t.games).toBe(60);
    expect(t.phase).toBe('idle');
  });

  it('moves the deal on after every game and after throwing in', () => {
    const t = newTable(1, { ...RULES, ramsch: false });
    const rng = mulberry32(1);
    let dealer = t.dealer;
    for (let i = 0; i < 40; i++) {
      playDeal(t, AI, rng);
      expect(t.dealer).toBe(((dealer + 1) % 4) as Seat);
      dealer = t.dealer;
    }
    // with Ramsch off some deals are thrown in and not counted
    expect(t.games).toBeLessThan(40);
    expect(t.log.filter(a => a.type === 'deal').length).toBe(40);
  });

  it('runs the phases in order and asks the seats from forehand on', () => {
    const t = newTable(5);
    const ev = t.apply({ type: 'deal' });
    expect(ev).toEqual([{ type: 'dealt', packet: 0, dealer: 3 }]);
    expect(t.phase).toBe('klopf');
    const order = t.round!.order;
    expect(order[0]).toBe(0);
    for (const s of order) {
      expect(t.turn).toBe(s);
      t.apply({ type: 'klopf', seat: s, yes: false });
    }
    expect(t.phase).toBe('bid');
    expect(t.turn).toBe(order[0]);
  });
});

describe('table rejects what the rules forbid', () => {
  it('rejects actions out of turn or phase without changing anything', () => {
    const t = newTable(5);
    expect(() => t.apply({ type: 'play', seat: 0, card: 'EO' })).toThrow(TableError);
    t.apply({ type: 'deal' });
    const before = JSON.stringify(t.save());
    expect(() => t.apply({ type: 'klopf', seat: 2, yes: true })).toThrow(/not seat 2's turn/);
    expect(() => t.apply({ type: 'deal' })).toThrow(/between deals/);
    expect(() => t.apply({ type: 'bid', seat: 0, game: null })).toThrow(/expected klopf/);
    expect(JSON.stringify(t.save())).toBe(before);
  });

  it('rejects games the hand cannot announce and bids that are not higher', () => {
    const t = newTable(5);
    until(t, x => x.phase === 'bid');
    const s = t.turn!;
    const hand = t.round!.hands[s]!;
    const cannot = (['E', 'G', 'S'] as const).find(
      x => !gameOptions(hand, RULES).some(g => g.suit === x && g.type === 'sau'),
    );
    if (cannot)
      expect(() => t.apply({ type: 'bid', seat: s, game: { type: 'sau', suit: cannot } })).toThrow(/cannot announce/);
    t.apply({ type: 'bid', seat: s, game: { type: 'solo', suit: 'E', tout: true } });
    const next = t.turn!;
    expect(() => t.apply({ type: 'bid', seat: next, game: { type: 'solo', suit: 'G' } })).toThrow(/higher/);
  });

  it('rejects illegal cards with the reason', () => {
    for (let seed = 1; seed < 40; seed++) {
      const t = newTable(seed);
      until(t, x => x.phase === 'play' && x.round!.trick.length === 1);
      if (t.phase !== 'play') continue;
      const s = t.turn!;
      const bad = t.round!.hands[s]!.find(c => !t.round!.legal(s).includes(c));
      if (!bad) continue;
      expect(() => t.apply({ type: 'play', seat: s, card: bad })).toThrow(/illegal card/);
      return;
    }
    throw new Error('no position with an illegal card found');
  });
});

describe('replay', () => {
  it('rebuilds a session exactly from seed and action log', () => {
    const t = session(25, 11);
    const copy = Table.load(JSON.parse(JSON.stringify(t.save())));
    expect(copy.balances).toEqual(t.balances);
    expect(copy.games).toBe(t.games);
    expect(copy.dealer).toBe(t.dealer);
    expect(copy.round!.tricks).toEqual(t.round!.tricks);
    expect(copy.log).toEqual(t.log);
  });

  it('can continue a session mid-deal after loading', () => {
    const t = newTable(13);
    until(t, x => x.phase === 'play' && x.round!.tricks.length === 3);
    const copy = Table.load(t.save());
    expect(copy.phase).toBe(t.phase);
    expect(copy.turn).toBe(t.turn);
    expect(copy.round!.hands).toEqual(t.round!.hands);
    const rngA = mulberry32(99);
    const rngB = mulberry32(99);
    playDeal(t, AI, rngA);
    playDeal(copy, AI, rngB);
    expect(copy.balances).toEqual(t.balances);
  });
});

describe('what a seat may see', () => {
  /** Cards of other seats that have not been played yet. */
  const hidden = (t: Table, seat: Seat): Card[] => SEATS.filter(s => s !== seat).flatMap(s => t.round!.hands[s]!);

  it('never shows another hand, at any point of many deals', () => {
    const rng = mulberry32(21);
    for (let seed = 1; seed <= 12; seed++) {
      const t = newTable(seed);
      t.apply({ type: 'deal' });
      while (t.phase !== 'idle') {
        for (const v of SEATS) {
          const json = JSON.stringify(t.viewFor(v));
          for (const c of hidden(t, v)) expect(json).not.toContain(`"${c}"`);
          const r = t.roundFor(v);
          expect(SEATS.filter(s => s !== v).every(s => r.hands[s]!.length === 0)).toBe(true);
          expect(r.initialHands.filter((_, s) => s !== v).flat()).toEqual([]);
        }
        t.apply(decide(t, t.turn!, AI[t.turn!]!, rng).value);
      }
    }
  });

  it('shows only the first four cards during Klopfen', () => {
    const t = newTable(3);
    t.apply({ type: 'deal' });
    const v = t.viewFor(0);
    expect(v.hand).toEqual(t.round!.firstPacket[0]);
    expect(v.handSizes).toEqual([4, 4, 4, 4]);
  });

  it('hides the Sauspiel partner until the called ace falls', () => {
    for (let seed = 1; seed < 200; seed++) {
      const t = newTable(seed);
      until(t, x => x.phase !== 'bid' && x.phase !== 'klopf');
      const R = t.round!;
      if (R.game?.type !== 'sau' || R.done) continue;
      const outsider = SEATS.find(s => s !== R.player && s !== R.partner)!;
      expect(t.viewFor(R.player!).partner).toBeNull();
      expect(t.viewFor(outsider).partner).toBeNull();
      expect(t.viewFor(R.partner!).partner).toBe(R.partner);
      until(t, x => x.round!.revealed);
      if (t.round!.revealed) expect(t.viewFor(outsider).partner).toBe(R.partner);
      return;
    }
    throw new Error('no Sauspiel found');
  });

  it('gives the AI the same decisions on the redacted view as on the full deal', () => {
    let checked = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const t = newTable(seed);
      const rng = mulberry32(seed);
      t.apply({ type: 'deal' });
      while (t.phase !== 'idle') {
        const s = t.turn!;
        const full = t.round!;
        const seen = t.roundFor(s);
        if (t.phase === 'bid')
          expect(chooseGame(seen.hands[s]!, t.minRank, RULES, 0.3)).toEqual(
            chooseGame(full.hands[s]!, t.minRank, RULES, 0.3),
          );
        if (t.phase === 'kontra') expect(chooseKontra(seen, s, 0.3)).toEqual(chooseKontra(full, s, 0.3));
        if (t.phase === 're') expect(chooseRe(seen, s, 0.3)).toEqual(chooseRe(full, s, 0.3));
        if (t.phase === 'play') {
          expect(heuristicPlay(seen, s)).toEqual(heuristicPlay(full, s));
          if (checked++ % 7 === 0)
            expect(monteCarloPlay(seen, s, 8, mulberry32(seed)).value).toBe(
              monteCarloPlay(full, s, 8, mulberry32(seed)).value,
            );
        }
        t.apply(decide(t, s, AI[s]!, rng).value);
      }
    }
    expect(checked).toBeGreaterThan(100);
  });
});
