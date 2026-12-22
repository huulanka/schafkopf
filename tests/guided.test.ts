import { describe, expect, it } from 'vitest';
import { type Card, type Seat, type Table, mulberry32, pick } from '../src/engine';
import { heuristicPlay } from '../src/ai';
import {
  ALONE_FROM,
  CALLABLE,
  type Advice,
  type Topic,
  advise,
  callCheck,
  guidedTable,
  partnerNews,
  recapOf,
  resultOf,
} from '../src/training';

const name = (s: Seat) => ['Du', 'Sepp', 'Resi', 'Da Dokta'][s]!;

/** Deals, calls the only possible ace and lets the others pass, like the guided game does. */
function started(): Table {
  const T = guidedTable();
  T.apply({ type: 'deal' });
  const suit = CALLABLE.find(s => callCheck(T.round!.hands[0]!, s).ok)!;
  T.apply({ type: 'bid', seat: 0, game: { type: 'sau', suit } });
  for (const s of [1, 2, 3] as const) T.apply({ type: 'bid', seat: s, game: null });
  while (T.phase === 'kontra') T.apply({ type: 'kontra', seat: T.turn!, yes: false });
  return T;
}

function playOut(T: Table, own: (a: Advice, legal: Card[]) => Card): Advice[] {
  const seen = new Set<Topic>();
  const out: Advice[] = [];
  while (T.phase === 'play') {
    const s = T.turn!;
    const view = T.roundFor(s);
    let card = heuristicPlay(view, s).value;
    if (s === 0) {
      const a = advise(T.round!, view, seen, name);
      a.topics.forEach(t => seen.add(t));
      out.push(a);
      card = own(a, T.round!.legal(0));
    }
    T.apply({ type: 'play', seat: s, card });
  }
  return out;
}

describe('guided first game', () => {
  it('has one ace that can be called, and explains why the others cannot', () => {
    const T = guidedTable();
    T.apply({ type: 'deal' });
    const checks = CALLABLE.map(s => callCheck(T.round!.hands[0]!, s));
    expect(checks.filter(c => c.ok)).toHaveLength(1);
    // One is the player's own ace, one a suit they do not hold.
    expect(checks.some(c => /hast du selbst/.test(c.text))).toBe(true);
    expect(checks.some(c => /keine Karte/.test(c.text))).toBe(true);
  });

  it('teaches every idea once and wins when the advice is followed', () => {
    const T = started();
    const advice = playOut(T, (a, legal) => a.hint?.card ?? heuristicPlay(T.roundFor(0), 0).value ?? legal[0]!);
    const topics = advice.flatMap(a => a.topics);
    expect([...topics].sort()).toEqual(['allein', 'ausspielen', 'farbe', 'frei', 'schmieren', 'trumpf'].sort());
    expect(advice).toHaveLength(8);
    expect(advice.slice(ALONE_FROM).every(a => a.hint === null)).toBe(true);
    const news = T.round!.tricks.filter(t => t.cards.some(p => p.card === `${T.round!.game!.suit}A`));
    expect(news).toHaveLength(1);
    expect(resultOf(T.round!, name).won).toBe(true);
  });

  it('names the partner after the trick with the called ace, and only then', () => {
    const T = started();
    let told = 0;
    while (T.phase === 'play') {
      const s = T.turn!;
      const before = T.round!.tricks.length;
      T.apply({ type: 'play', seat: s, card: heuristicPlay(T.roundFor(s), s).value });
      if (T.round!.tricks.length > before && partnerNews(T.round!, name)) told++;
    }
    expect(told).toBe(1);
    expect(T.round!.revealed).toBe(true);
  });

  it('stays right whatever the player chooses', () => {
    const rng = mulberry32(4);
    for (let i = 0; i < 60; i++) {
      const T = started();
      for (const a of playOut(T, (_, legal) => pick(legal, rng))) {
        expect(a.text.length).toBeGreaterThan(10);
        expect(new Set(a.topics).size).toBe(a.topics.length);
      }
      const R = T.round!;
      const r = resultOf(R, name);
      expect(r.us).toBe(R.taken[0]! + R.taken[R.partner!]!);
      expect(r.won).toBe(T.last!.won);
      for (const t of R.tricks) expect(recapOf(t, R, name)).toContain(`${t.pts} Augen`);
    }
  });
});
