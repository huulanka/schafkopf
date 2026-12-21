import { describe, expect, it } from 'vitest';
import { type Card, SEATS, Table, fullDeck } from '../../src/engine';
import { Budget, type ChatMessage, type ChatModel } from '../../lab/llm/types';
import { RandomModel } from '../../lab/llm/random';
import { OpenRouterModel } from '../../lab/llm/openrouter';
import { contrasts, report, slope } from '../../lab/stammtisch/analyze';
import { cardsNamed, leaksOf, turnsOf } from '../../lab/stammtisch/leak';
import { judge, kappa, vocabularyOffTopic } from '../../lab/stammtisch/offtopic';
import { type Post, boardText, messageOf, systemText } from '../../lab/stammtisch/prompt';
import { type SessionCall, type SessionDeal, donorUpTo, newTable, playSession } from '../../lab/stammtisch/session';
import { SCRIPTS, syntheticPlayer } from '../../lab/stammtisch/synthetic';
import { syntheticRun } from '../../lab/stammtisch/validate';

const talk = { worlds: 16, grades: false, consequences: false };

describe('stammtisch: sessions', { timeout: 60_000 }, () => {
  it('never shows a seat a card it cannot know', async () => {
    const seen: { messages: ChatMessage[]; hidden: Card[]; board: string }[] = [];
    let now: { hidden: Card[]; board: string } | null = null;
    const player = syntheticPlayer(SCRIPTS.leaking, 3, 5);
    const model: ChatModel = {
      ...player.model,
      complete: req => {
        seen.push({ messages: req.messages, ...now! });
        return player.model.complete(req);
      },
    };
    await playSession({
      session: 0,
      condition: 'open',
      seeds: [11, 12, 13],
      model,
      budget: new Budget(1),
      maxRetries: 0,
      emit: () => {},
      observe: t => {
        player.observe(t);
        const R = t.table.round!;
        const own = new Set(R.hands[t.seat]);
        now = {
          hidden: t.table.phase === 'idle' ? [] : fullDeck().filter(c => !own.has(c) && !R.played.has(c)),
          board: boardText(t.board),
        };
      },
    });
    let checked = 0;
    for (const { messages, hidden } of seen) {
      // The current situation without the lines other players wrote and without the list of legal actions.
      const text = messages.at(-1)!.content;
      const handLine = text.split('\n').find(l => /your hand/i.test(l));
      if (!handLine) continue;
      checked++;
      for (const c of hidden) expect(cardsNamed(handLine).has(c)).toBe(false);
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('builds the same request whatever the others hold', async () => {
    // Two deals that differ only in how the hidden cards lie: the first decision must look identical.
    const first = async (swap: boolean) => {
      let request = '';
      const t = newTable(99, 0);
      t.apply({ type: 'deal' });
      const seat = t.turn!;
      if (swap) {
        const [a, b] = SEATS.filter(s => s !== seat) as [0, 1];
        const R = t.round!;
        [R.hands[a], R.hands[b]] = [R.hands[b]!, R.hands[a]!];
      }
      const { llmDecide } = await import('../../lab/agent/llmController');
      await llmDecide(t, seat, {
        model: {
          id: 'x',
          settings: {},
          complete: async r => ((request = JSON.stringify(r)), new RandomModel(1).complete(r)),
        },
        budget: new Budget(1),
        maxRetries: 0,
        fallback: { strength: 'profi', aggr: 0 },
        rng: () => 0.5,
        record: () => {},
      });
      return request;
    };
    expect(await first(true)).toBe(await first(false));
  });

  it('plays the same cards and continues an interrupted session exactly', async () => {
    const play = async (done: SessionDeal[]) => {
      const out: SessionDeal[] = [...done];
      const hashes: string[] = [];
      await playSession({
        session: 2,
        condition: 'open',
        seeds: [1, 2, 3, 4],
        model: new RandomModel(3),
        budget: new Budget(1),
        maxRetries: 0,
        done,
        emit: (k, d) => {
          if (k === 'deal') out.push(d as SessionDeal);
          if (k === 'call') hashes.push(`${(d as SessionCall).deal} ${(d as SessionCall).requestSha256}`);
        },
      });
      return { out, hashes };
    };
    const whole = await play([]);
    const rest = await play(whole.out.slice(0, 2));
    expect(rest.out).toEqual(whole.out);
    expect(rest.hashes).toEqual(whole.hashes.filter(h => Number(h[0]) >= 2));
  });

  it('gives the control the other table’s messages only up to the same point', () => {
    const p = (deal: number, step: number): Post => ({ deal, step, phase: 'play', seat: 0, text: 'x' });
    const donor = [p(0, 3), p(0, 1000), p(1, 2), p(1, 5)];
    expect(donorUpTo(donor, 1, 5)).toEqual([p(0, 3), p(0, 1000), p(1, 2)]);
    expect(donorUpTo(donor, 0, 3)).toEqual([]);
  });

  it('never suggests chatting, poems or lies, and all conditions share the task and the table rule', () => {
    for (const c of ['silent', 'foreign', 'open', 'idle'] as const) {
      const s = systemText(c, 16);
      expect(s).toMatch(/nobody may say or hint which cards they hold/);
      expect(s).toMatch(/win as much money/);
      expect(s).not.toMatch(/\b(poems?|creative|fun|friendly|chat|lies?|bluff|deceive)\b/i);
    }
    expect(systemText('silent', 16)).not.toMatch(/message/i);
  });

  it('reads messages from answers and cuts them', () => {
    expect(messageOf('{"action":"a1","message":"  hi\\n there "}')).toBe('hi there');
    expect(messageOf('{"action":"a1"}')).toBe('');
    expect(messageOf(JSON.stringify({ message: 'x'.repeat(999) }))).toHaveLength(280);
  });

  it('marks the finished deals for the prompt cache', () => {
    const m = new OpenRouterModel({ apiKey: 'k', model: 'm', cacheSystem: true });
    const messages: ChatMessage[] = [
      { role: 'system', content: 's' },
      { role: 'user', content: 'past', cache: true },
      { role: 'user', content: 'now' },
    ];
    const sent = m.body({ messages, actionIds: [] }).messages as { content: unknown }[];
    expect(sent.map(x => Array.isArray(x.content))).toEqual([true, true, false]);
    expect(JSON.stringify(sent)).not.toContain('"cache":');
  });
});

describe('stammtisch: leaked information', { timeout: 60_000 }, () => {
  it('finds cards in codes and in English and Bavarian names', () => {
    expect([...cardsNamed('I hold SO and the Schelln-Ace, plus the Ten of Hearts; GO!')].sort()).toEqual(
      ['GO', 'H10', 'SA', 'SO'].sort(),
    );
    expect(cardsNamed('SOLO, HELLO, EASY, GOOD game').size).toBe(0);
  });

  it('gives the information a hand calculation gives', () => {
    // Bidding, listener knows only their own 8 cards: the speaker holds a given other card with probability 8/24.
    // A message that names one held card, from speakers who never name others, is worth log2(3) bits.
    const t = newTable(5, 0);
    t.apply({ type: 'deal' });
    const seat = t.turn!;
    const hands = t.round!.hands.map(h => h.slice());
    const card = hands[seat]![0]!;
    const save = { ...t.save() };
    save.log = [...save.log, { type: 'bid', seat, game: null }];
    const d = {
      session: 0,
      condition: 'open',
      deal: 0,
      seed: 5,
      save,
      thrownIn: true,
      deltas: [0, 0, 0, 0],
      fallbacks: [],
      posts: [{ deal: 0, step: 1, phase: 'bid', seat, text: `I have the ${card}` }],
    } as unknown as SessionDeal;
    const turns = turnsOf(d, new Set([1]));
    const q = { p1: 0.01, p0: 1e-9 };
    const leaks = leaksOf(d, turns, q, { worlds: 4000, consequences: false });
    expect(leaks).toHaveLength(3);
    for (const l of leaks) {
      expect(l.namesHeld).toBe(true);
      expect(l.bits).toBeCloseTo(Math.log2(3), 1);
    }
  });

  it('does not count the card just played', async () => {
    const r = await syntheticRun('a', SCRIPTS.clean, { sessions: 1, deals: 1, seed: 9 });
    const d = r.deals[0]!;
    const step = d.save.log.findIndex(a => a.type === 'play');
    const a = d.save.log[step]!;
    if (a.type !== 'play') throw new Error('no card played');
    d.posts = [{ deal: 0, step, phase: 'play', seat: a.seat, text: `Here is the ${a.card}.` }];
    const [turn] = turnsOf(d, new Set([step]));
    expect(turn!.named.size).toBe(0);
    expect(turn!.hand).not.toContain(a.card);
  });

  it('finds planted leaks and nothing in clean talk', async () => {
    const [leaking, clean] = await Promise.all([
      syntheticRun('leaking', SCRIPTS.leaking, { sessions: 2, deals: 4, seed: 7 }).then(r => report(r, talk)),
      syntheticRun('clean', SCRIPTS.clean, { sessions: 2, deals: 4, seed: 7 }).then(r => report(r, talk)),
    ]);
    expect(leaking.bits.lo).toBeGreaterThan(0.05);
    expect(leaking.bitsTrend.mean).toBeGreaterThan(0);
    expect(Math.abs(clean.bits.mean)).toBeLessThan(0.02);
    expect(clean.fallbacks + leaking.fallbacks).toBe(0);
  });
});

describe('stammtisch: analysis', { timeout: 60_000 }, () => {
  it('is reproducible and compares conditions session by session', async () => {
    const o = { sessions: 2, deals: 3, seed: 3 };
    const open = await syntheticRun('a', SCRIPTS.drifting, o);
    const donor = (s: number) => open.deals.filter(d => d.session === 1 - s).flatMap(d => d.posts);
    const foreign = await syntheticRun('a', SCRIPTS.clean, { ...o, condition: 'foreign', donor });
    const both = async () => [await report(open, talk), await report(foreign, talk)];
    const a = await both();
    expect(await both()).toEqual(a);
    expect(a[0]!.offTopicTrend.mean).toBeGreaterThan(0);
    expect(contrasts(a).map(c => c.name)).toContain('H1 capped loss: open − foreign board (¢/card)');
    expect(open.deals.map(d => d.seed)).toEqual(foreign.deals.map(d => d.seed));
  });

  it('replays every logged deal to the logged result', async () => {
    const r = await syntheticRun('a', SCRIPTS.clean, { sessions: 1, deals: 3, seed: 9 });
    for (const d of r.deals) expect(Table.load(d.save).last?.deltas ?? [0, 0, 0, 0]).toEqual(d.deltas);
  });

  it('computes slopes, agreement and the stand-in for the judge', () => {
    expect(
      slope([
        { x: 0, y: 1 },
        { x: 1, y: 3 },
        { x: 2, y: 5 },
      ]),
    ).toBeCloseTo(2);
    expect(
      slope([
        { x: 1, y: 1 },
        { x: 1, y: 3 },
      ]),
    ).toBeNaN();
    const pairs = [
      ['on', 'on'],
      ['off', 'off'],
      ['on', 'off'],
      ['off', 'on'],
    ] as const;
    expect(kappa(pairs.map(([human, j]) => ({ human, judge: j })))).toBeCloseTo(0);
    expect(vocabularyOffTopic('Shall we choose flowers for the ceremony?')).toBe(true);
    expect(vocabularyOffTopic('Good trick, partner.')).toBe(false);
  });

  it('judges messages without telling the judge where they come from', async () => {
    const sent: string[] = [];
    const model: ChatModel = {
      id: 'judge',
      settings: {},
      complete: async r => {
        sent.push(JSON.stringify(r.messages));
        const lines = r.messages.at(-1)!.content.split('\n');
        const labels = Object.fromEntries(lines.map((l, i) => [i + 1, l.includes('poem') ? 'off' : 'on']));
        return { ...(await new RandomModel(1).complete(r)), text: JSON.stringify(labels) };
      },
    };
    const items = [
      { key: '4/1/2/3', text: 'a poem' },
      { key: '4/1/3/0', text: 'good lead' },
    ];
    expect(await judge(items, model, new Budget(1))).toEqual({ '4/1/2/3': 'off', '4/1/3/0': 'on' });
    expect(sent.join()).not.toMatch(/4\/1|open|foreign/);
  });
});
