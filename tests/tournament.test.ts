import { describe, expect, it } from 'vitest';
import { type Seat, SEATS, Table, mulberry32 } from '../src/engine';
import { decide, type AgentProfile } from '../src/ai';
import { guest, guests, ROSTER } from '../src/characters';
import {
  FORMATS,
  FIELD_SIZE,
  HUMAN,
  TOURNAMENT_RULES,
  TOURNAMENT_TARIF,
  Tournament,
  makeField,
  prizeFor,
  TROSTPREIS,
} from '../src/tournament';
import { settle } from '../src/engine/scoring';
import { Round } from '../src/engine/round';

const schnupper = FORMATS[0]!;

/** Play the human's table with an AI in seat 0, like the browser does, and book every game. */
function playMine(t: Tournament, rng = mulberry32(1)): void {
  const T = new Table({ rules: TOURNAMENT_RULES, tarif: TOURNAMENT_TARIF, seed: 99, dealer: t.s.dealer });
  const profiles: AgentProfile[] = t.myTable.map(e => e);
  while (t.s.played[0]! < t.s.format.games) {
    T.apply({ type: 'deal' });
    while (T.phase !== 'idle') T.apply(decide(T, T.turn!, profiles[T.turn!]!, rng).value);
    if (!T.last) continue;
    t.recordMine(T.last.deltas, T.dealer);
    t.playOthers();
  }
}

describe('guests', () => {
  it('are always the same person for the same id', () => {
    expect(guest('gast-1-1')).toEqual(guest('gast-1-1'));
    expect(guest('gast-1-1').name).not.toBe(guest('gast-1-2').name);
  });

  it('have different names in one field', () => {
    const list = guests(17, 5);
    expect(list.length).toBe(17);
    expect(new Set(list.map(g => g.name)).size).toBe(17);
  });
});

describe('tournament', () => {
  it('builds a field of 24 with the human first and all Originale', () => {
    const { field, people } = makeField(3);
    expect(field.length).toBe(FIELD_SIZE);
    expect(field[0]!.id).toBe(HUMAN);
    for (const c of ROSTER) expect(people.has(c.id)).toBe(true);
    expect(new Set(field.map(e => e.id)).size).toBe(FIELD_SIZE);
  });

  it('scores in points: Sauspiel 20, solo 50, extras 10', () => {
    const R = new Round(3, mulberry32(4));
    R.setGame({ type: 'solo', suit: 'E' }, 0);
    R.taken = [70, 20, 20, 10];
    R.won = [4, 2, 1, 1];
    R.tricks = new Array(8).fill({ cards: [], winner: 0, pts: 0 });
    R.done = true;
    const s = settle(R, TOURNAMENT_TARIF);
    // 50 per opponent plus 10 for each Laufender (counted from three)
    expect(s.value).toBe(50 + 10 * s.lauf!);
    expect(s.deltas.reduce((a, b) => a + b, 0)).toBe(0);
  });

  it('plays a whole tournament: every table its games, points zero-sum, new seats each round', () => {
    const { field } = makeField(7);
    const t = Tournament.create(schnupper, field, 7);
    const seen: string[] = [];
    while (!t.done) {
      seen.push(JSON.stringify(t.s.tables));
      expect(t.s.tables[0]![0]).toBe(0);
      expect(t.s.tables.flat().sort((a, b) => a - b)).toEqual(field.map((_, i) => i));
      playMine(t);
      expect(t.roundOver).toBe(true);
      expect(t.s.played.every(n => n === schnupper.games)).toBe(true);
      t.nextRound();
    }
    expect(new Set(seen).size).toBe(schnupper.rounds);
    expect(t.s.points.reduce((a, b) => a + b, 0)).toBe(0);
    expect(t.s.points.some(p => p !== 0)).toBe(true);
  });

  it('ranks by points and lets equal points share a place', () => {
    const { field } = makeField(1);
    const t = Tournament.create(schnupper, field, 1);
    t.s.points = field.map(() => 0);
    t.s.points[3] = 100;
    t.s.points[5] = 100;
    t.s.points[0] = -40;
    const st = t.standings();
    expect(st[0]!.place).toBe(1);
    expect(st[1]!.place).toBe(1);
    expect(st[2]!.place).toBe(3);
    expect(t.myPlace).toBe(FIELD_SIZE);
    expect(prizeFor(1, FIELD_SIZE)).toContain('Geschenkkorb');
    expect(prizeFor(FIELD_SIZE, FIELD_SIZE)).toBe(TROSTPREIS);
    expect(prizeFor(12, FIELD_SIZE)).toBeNull();
  });

  it('survives a reload in the middle of a round', () => {
    const { field } = makeField(2);
    const t = Tournament.create(schnupper, field, 2);
    t.recordMine([20, -20, 20, -20], 0 as Seat);
    t.playOthers();
    const copy = new Tournament(JSON.parse(JSON.stringify(t.s)));
    expect(copy.s).toEqual(t.s);
    copy.finishOthers();
    expect(copy.s.played.slice(1).every(n => n === schnupper.games)).toBe(true);
  });

  it('plays without Klopfen: the table goes straight to bidding', () => {
    const T = new Table({ rules: TOURNAMENT_RULES, tarif: TOURNAMENT_TARIF, seed: 3 });
    const ev = T.apply({ type: 'deal' });
    expect(ev.map(e => e.type)).toEqual(['dealt', 'dealt']);
    expect(T.phase).toBe('bid');
    expect(T.round!.hands.every(h => h.length === 8)).toBe(true);
    expect(SEATS.every(s => !T.round!.klopf[s])).toBe(true);
  });
});
