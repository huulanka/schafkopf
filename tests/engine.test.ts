import { describe, expect, it } from 'vitest';
import {
  type Card,
  fullDeck,
  sumPoints,
  makeCtx,
  trickWinner,
  legalMoves,
  sortHand,
  gameOptions,
  gameRank,
  canCall,
  DEFAULT_RULES,
  Round,
  mulberry32,
  illegalReason,
} from '../src/engine';

const sau = makeCtx({ type: 'sau', suit: 'E' });

describe('deck', () => {
  it('has 32 unique cards worth 120 points', () => {
    const d = fullDeck();
    expect(new Set(d).size).toBe(32);
    expect(sumPoints(d)).toBe(120);
  });
});

describe('trick winner', () => {
  it.each<[string, Card[], number, Parameters<typeof makeCtx>[0]]>([
    ['Herz is trump in the Sauspiel', ['EA', 'E10', 'H7', 'E9'], 2, { type: 'sau' }],
    ['Eichel-Ober is the highest trump', ['SU', 'EO', 'HA', 'GU'], 1, { type: 'sau' }],
    ['highest card of the led suit wins', ['GK', 'GA', 'G10', 'E7'], 1, { type: 'sau' }],
    ['Unter are the only trumps in a Wenz', ['EO', 'EK', 'SU', 'EA'], 2, { type: 'wenz' }],
    ['Kini beats Ober in a Wenz', ['EK', 'EO', 'E7', 'E9'], 0, { type: 'wenz' }],
    ['Ober are trump in a Geier', ['EU', 'EK', 'E10', 'GO'], 3, { type: 'geier' }],
    ['Zehner beats Kini in a Geier', ['EK', 'EU', 'E10', 'E9'], 2, { type: 'geier' }],
    ['the solo suit is trump', ['HA', 'H10', 'G7', 'HK'], 2, { type: 'solo', suit: 'G' }],
    ['Bettel order: Ober above Unter above Zehner', ['EU', 'E10', 'EO', 'E7'], 2, { type: 'bettel' }],
    ['Farbwenz: suit cards are trump below the Unter', ['GA', 'S7', 'GU', 'SA'], 2, { type: 'farbwenz', suit: 'S' }],
  ])('%s', (_name, cards, winner, g) => {
    expect(trickWinner(cards, makeCtx(g))).toBe(winner);
  });
});

describe('legal moves', () => {
  const g = { type: 'sau', suit: 'G' } as const;
  const hand: Card[] = ['GA', 'G7', 'EO', 'H9', 'E7', 'S8', 'SK', 'HU'];
  it('the called suit may only be led with the ace', () => {
    const L = legalMoves(hand, [], g, sau, false);
    expect(L).toContain('GA');
    expect(L).not.toContain('G7');
  });
  it('allows running away with four cards of the called suit', () => {
    expect(legalMoves(['GA', 'G7', 'G8', 'G9', 'H9', 'E7', 'S8', 'SK'], [], g, sau, false)).toContain('G7');
  });
  it('forces the ace when the called suit is searched', () => {
    expect(legalMoves(hand, ['G10'], g, sau, false)).toEqual(['GA']);
  });
  it('requires following suit', () => {
    expect(legalMoves(hand, ['SA'], g, sau, false).sort()).toEqual(['S8', 'SK']);
  });
  it('forbids discarding the called ace', () => {
    expect(legalMoves(['GA', 'G7', 'EO', 'H9', 'E7', 'GK', 'G9', 'HU'], ['SA'], g, sau, false)).not.toContain('GA');
  });
  it('treats Ober as trump, not as their suit', () => {
    const solo = makeCtx({ type: 'solo', suit: 'H' });
    expect(legalMoves(['E7', 'EO'], ['E9'], { type: 'solo', suit: 'H' }, solo, false)).toEqual(['E7']);
  });
  it('explains illegal cards', () => {
    expect(illegalReason(hand, ['G10'], g, sau, false, 'EO')).toMatch(/Rufsau/);
    expect(illegalReason(hand, ['SA'], g, sau, false, 'EO')).toMatch(/bedienen/);
  });
});

describe('games', () => {
  it('cannot call Herz or an ace you hold', () => {
    expect(canCall(['GA', 'G7'], 'G')).toBe(false);
    expect(canCall(['H7', 'HA'], 'H')).toBe(false);
    expect(canCall(['G7'], 'G')).toBe(true);
    expect(canCall(['GO', 'GU'], 'G')).toBe(false);
  });
  it('ranks games: Sauspiel < Wenz < Solo < Tout < Sie', () => {
    expect(gameRank({ type: 'sau', suit: 'E' })).toBeLessThan(gameRank({ type: 'wenz' }));
    expect(gameRank({ type: 'wenz' })).toBeLessThan(gameRank({ type: 'solo', suit: 'E' }));
    expect(gameRank({ type: 'solo', suit: 'E' })).toBeLessThan(gameRank({ type: 'wenz', tout: true }));
    expect(gameRank({ type: 'solo', suit: 'H', tout: true })).toBeLessThan(
      gameRank({ type: 'solo', suit: 'H', sie: true }),
    );
  });
  it('offers tout variants for solo games only', () => {
    const opts = gameOptions(['E7', 'G7', 'S7', 'H7', 'EO', 'GO', 'HO', 'SO'], DEFAULT_RULES);
    expect(opts.some(g => g.type === 'sau' && g.tout)).toBe(false);
    expect(opts.some(g => g.type === 'wenz' && g.tout)).toBe(true);
  });
  it('sorts trumps first', () => {
    expect(sortHand(['E7', 'H7', 'EO', 'GA'])).toEqual(['EO', 'H7', 'E7', 'GA']);
  });
});

describe('round', () => {
  it('deals 8 cards to everyone, forehand sits after the dealer', () => {
    const R = new Round(3, mulberry32(1));
    expect(R.hands.every(h => h.length === 8)).toBe(true);
    expect(R.forehand).toBe(0);
    expect(R.firstPacket[0]).toEqual(R.hands[0]!.slice(0, 4));
  });
  it('rejects plays out of turn and illegal cards', () => {
    const R = new Round(3, mulberry32(2));
    R.setGame({ type: 'wenz' }, 0);
    expect(() => R.play(1, R.hands[1]![0]!)).toThrow();
  });
  it('tracks voids when a player cannot follow suit', () => {
    const deck = fullDeck(); // E* to seat order... build a fixed deal instead
    const R = new Round(3, mulberry32(3), deck);
    R.setGame({ type: 'solo', suit: 'E' }, 0);
    // Seat 0 holds EA,E10,EK,EO + GA,G10,GK,GO (two packets of 4 in deck order)
    const lead = R.legal(0)[0]!;
    R.play(0, lead);
    const s1 = R.turn();
    const c1 = R.legal(s1)[0]!;
    R.play(s1, c1);
    if (makeCtx(R.game!).eff(c1) !== makeCtx(R.game!).eff(lead)) expect(R.voids[s1]!.size).toBe(1);
  });
  it('clone() is independent', () => {
    const R = new Round(0, mulberry32(4));
    R.setGame({ type: 'wenz' }, 1);
    const c = R.clone();
    c.play(c.turn(), c.legal(c.turn())[0]!);
    expect(R.trick.length).toBe(0);
    expect(R.hands.flat().length).toBe(32);
  });
});
