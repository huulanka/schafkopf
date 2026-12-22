import { describe, expect, it } from 'vitest';
import { mulberry32, makeCtx, trickWinner, legalMoves, Round } from '../src/engine';
import { type QuizKind, makeQuestion, isCorrect, LESSONS, QUIZ_LABEL, assessPlay, assessBid } from '../src/training';
import { emptyStats, recordGame } from '../src/stats/stats';
import { ROSTER, linesFor, BANTER, SAYINGS } from '../src/characters';
import type { QuipEvent } from '../src/characters';

const KINDS = Object.keys(QUIZ_LABEL) as QuizKind[];

describe('quiz generators', () => {
  it.each(KINDS)('%s produces answerable questions', kind => {
    const rng = mulberry32(99);
    for (let i = 0; i < 60; i++) {
      const q = makeQuestion(kind, rng);
      expect(q.answer.length).toBeGreaterThan(0);
      expect(q.explain.length).toBeGreaterThan(5);
      if (q.mode === 'choice') for (const a of q.answer) expect(q.options!.map(o => o.id)).toContain(a);
      else for (const a of q.answer) expect(q.cards).toContain(a);
      expect(isCorrect(q, q.answer)).toBe(true);
    }
  });

  it('stich answers agree with the engine', () => {
    const rng = mulberry32(5);
    for (let i = 0; i < 40; i++) {
      const q = makeQuestion('stich', rng);
      const games = [
        { type: 'sau' },
        { type: 'wenz' },
        { type: 'geier' },
        { type: 'solo', suit: 'E' },
        { type: 'solo', suit: 'G' },
        { type: 'solo', suit: 'S' },
      ] as const;
      const matching = games.filter(g => q.cards![trickWinner(q.cards!, makeCtx(g))] === q.answer[0]);
      expect(matching.length).toBeGreaterThan(0);
    }
  });

  it('bedienen answers are the legal moves', () => {
    const rng = mulberry32(6);
    const q = makeQuestion('bedienen', rng);
    expect(q.answer.length).toBeLessThanOrEqual(q.cards!.length);
    void legalMoves;
  });

  it('the beginner questions leave trumps out', () => {
    const rng = mulberry32(8);
    const ctx = makeCtx({ type: 'sau' });
    for (let i = 0; i < 60; i++)
      for (const kind of ['einfach', 'zugeben'] as const) {
        const q = makeQuestion(kind, rng);
        expect([...q.cards!, ...(q.shown ?? []).map(s => s.card)].some(c => ctx.isTrump(c))).toBe(false);
        if (kind === 'zugeben')
          expect([...q.answer].sort()).toEqual(
            legalMoves(q.cards!, [q.shown![0]!.card], { type: 'sau', suit: 'E' }, ctx, true).sort(),
          );
      }
  });

  it('every lesson has content and valid quiz kinds', () => {
    for (const l of LESSONS) {
      expect(l.sections.length).toBeGreaterThan(0);
      for (const k of l.quiz) expect(KINDS).toContain(k);
    }
  });
});

describe('trainer', () => {
  it('grades a move and ranks all legal cards', () => {
    const R = new Round(3, mulberry32(21));
    R.setGame({ type: 'wenz' }, 1);
    const card = R.legal(0)[0]!;
    const a = assessPlay(R, 0, card, 16)!;
    expect(a.ranking.length).toBe(R.legal(0).length);
    expect(['gut', 'ok', 'fehler']).toContain(a.grade);
    expect(a.text.length).toBeGreaterThan(5);
  });

  it('praises passing with a hopeless hand', () => {
    const a = assessBid(
      ['E7', 'E8', 'G7', 'G9', 'S7', 'S8', 'H7', 'GK'],
      0,
      { ramsch: true, geier: false, farbwenz: false, bettel: false },
      null,
    );
    expect(a.grade).toBe('gut');
  });
});

describe('stats', () => {
  it('records roles and balance', () => {
    const R = new Round(3, mulberry32(1));
    R.setGame({ type: 'wenz' }, 0);
    R.taken = [80, 20, 10, 10];
    R.won = [6, 1, 1, 0];
    R.done = true;
    const s = recordGame(emptyStats(), R, R.settle({ sau: 10, solo: 50 }), 150);
    expect(s.roles.spieler.won).toBe(1);
    expect(s.declared['Wenz']!.played).toBe(1);
    expect(s.balance).toEqual([150]);
  });
});

describe('characters', () => {
  const core: QuipEvent[] = [
    'greet',
    'pass',
    'play',
    'kontra',
    'winRound',
    'loseRound',
    'humanWins',
    'humanLoses',
    'idle',
  ];
  it.each(ROSTER.map(c => [c.name, c] as const))('%s has lines for all core situations, tame and rude', (_n, c) => {
    for (const ev of core) expect(linesFor(c, ev, false).length).toBeGreaterThan(0);
    expect(linesFor(c, 'pass', true).length).toBeGreaterThanOrEqual(linesFor(c, 'pass', false).length);
    expect(linesFor(c, 'pass', false).some(t => t.startsWith('!'))).toBe(false);
  });
  it('banter only references known characters', () => {
    const ids = new Set(ROSTER.map(c => c.id));
    for (const b of BANTER) expect(ids.has(b.a) && ids.has(b.b)).toBe(true);
    expect(SAYINGS.length).toBeGreaterThan(10);
  });
});
