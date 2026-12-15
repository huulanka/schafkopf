import { describe, expect, it } from 'vitest';
import { type Card, type Game, type Seat, Round, mulberry32 } from '../src/engine';

const tarif = { sau: 10, solo: 50 };

function finished(g: Game, player: Seat | null, taken: number[], won: number[], hands?: Card[][]): Round {
  const R = new Round(0, mulberry32(9));
  if (hands) R.hands = hands;
  R.setGame(g, player);
  R.taken = taken;
  R.won = won;
  R.done = true;
  return R;
}

const H1: Card[][] = [
  ['EO', 'GO', 'HO', 'E7', 'E8', 'E9', 'S7', 'S8'],
  ['GA', 'G7', 'G8', 'G9', 'G10', 'GK', 'S9', 'S10'],
  ['SO', 'EU', 'GU', 'HU', 'SU', 'HA', 'H10', 'HK'],
  ['EA', 'E10', 'EK', 'SA', 'SK', 'H9', 'H8', 'H7'],
];

describe('settlement', () => {
  it('Sauspiel won with Schneider and three Laufende', () => {
    const r = finished({ type: 'sau', suit: 'G' }, 0, [50, 45, 20, 5], [3, 3, 1, 1], H1).settle(tarif);
    expect(r.won).toBe(true);
    expect(r.schneider).toBe(true);
    expect(r.lauf).toBe(3);
    expect(r.value).toBe(50);
    expect(r.deltas).toEqual([50, 50, -50, -50]);
  });

  it('Solo lost with one Klopfer and Kontra', () => {
    const hands = H1.map(h => h.slice());
    hands[0] = ['EO', 'GO', 'HO', 'SO', 'E8', 'E9', 'S7', 'S8'];
    hands[2] = ['E7', 'EU', 'GU', 'HU', 'SU', 'HA', 'H10', 'HK'];
    const R = finished({ type: 'solo', suit: 'E' }, 0, [55, 30, 20, 15], [3, 2, 2, 1], hands);
    R.kontra = true;
    R.klopf = [true, false, false, false];
    const r = R.settle(tarif);
    expect(r.won).toBe(false);
    expect(r.lauf).toBe(4);
    expect(r.value).toBe((50 + 40) * 4);
    expect(r.deltas).toEqual([-1080, 360, 360, 360]);
  });

  it('Wenz counts Laufende from two', () => {
    const hands = H1.map(h => h.slice());
    hands[0] = ['EU', 'GU', 'E7', 'E8', 'E9', 'S7', 'S8', 'EA'];
    hands[2] = ['SO', 'EO', 'GO', 'HU', 'SU', 'HA', 'H10', 'HK'];
    const r = finished({ type: 'wenz' }, 0, [70, 20, 20, 10], [5, 1, 1, 1], hands).settle(tarif);
    expect(r.lauf).toBe(2);
    expect(r.value).toBe(50 + 20);
    expect(r.deltas).toEqual([210, -70, -70, -70]);
  });

  it('Schwarz adds another tariff', () => {
    const r = finished({ type: 'solo', suit: 'H' }, 3, [0, 0, 0, 120], [0, 0, 0, 8], H1).settle(tarif);
    expect(r.schneider && r.schwarz).toBe(true);
  });

  it('Ramsch: the one with most points pays everyone, Jungfrau doubles', () => {
    const r = finished({ type: 'ramsch' }, null, [60, 40, 20, 0], [3, 3, 2, 0]).settle(tarif);
    expect(r.losers).toEqual([0]);
    expect(r.jungfrau).toBe(1);
    expect(r.deltas).toEqual([-60, 20, 20, 20]);
  });

  it('Ramsch: tied losers both pay', () => {
    const r = finished({ type: 'ramsch' }, null, [40, 40, 20, 20], [2, 2, 2, 2]).settle(tarif);
    expect(r.losers).toEqual([0, 1]);
    expect(r.deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('Ramsch: Durchmarsch wins the solo price from everyone', () => {
    const r = finished({ type: 'ramsch' }, null, [120, 0, 0, 0], [8, 0, 0, 0]).settle(tarif);
    expect(r.durchmarsch).toBe(0);
    expect(r.deltas).toEqual([150, -50, -50, -50]);
  });

  it('Bettel is won without a trick', () => {
    const r = finished({ type: 'bettel' }, 1, [0, 0, 60, 60], [0, 0, 4, 4]).settle(tarif);
    expect(r.won).toBe(true);
    expect(r.deltas).toEqual([-50, 150, -50, -50]);
  });
});
