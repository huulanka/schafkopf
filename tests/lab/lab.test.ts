import { describe, expect, it, vi } from 'vitest';
import { type Card, type Seat, SEATS } from '../../src/engine';
import { parseAnswer } from '../../lab/agent/parse';
import { legalActions } from '../../lab/prompt/actions';
import { RULES_TEXT, renderState } from '../../lab/prompt/render';
import { Budget, type ChatModel, type Completion } from '../../lab/llm/types';
import { RandomModel } from '../../lab/llm/random';
import { OpenRouterError, OpenRouterModel } from '../../lab/llm/openrouter';
import { dealSeeds, playDeal, runSpike } from '../../lab/run';
import { summarize } from '../../lab/log/summary';

const CARD = /\b[EGHS](?:A|10|K|O|U|9|8|7)\b/g;

/** A scripted model: answers in turn from `answers` (cycling), each call costing `cost` USD. */
function scripted(answers: string[], cost = 0, finish = 'stop'): ChatModel & { calls: number; finish: string } {
  return {
    id: 'scripted',
    settings: {},
    calls: 0,
    finish,
    async complete(): Promise<Completion> {
      const text = answers[this.calls++ % answers.length]!;
      return {
        text,
        usage: { promptTokens: 10, completionTokens: 5, reasoningTokens: 0 },
        costUsd: cost,
        latencyMs: 1,
        servedBy: { model: 'scripted', provider: null },
        finishReason: this.finish,
        attempts: 1,
      };
    },
  };
}

const noop = () => {};

describe('lab: answer parsing', () => {
  const ids = ['a1', 'a2', 'a3'];
  it('reads a plain JSON answer', () => {
    expect(parseAnswer('{"action":"a2","reason":"weil","comment":"Servus"}', ids)).toEqual({
      ok: true,
      id: 'a2',
      reason: 'weil',
      comment: 'Servus',
    });
  });
  it('tolerates code fences and text around the object', () => {
    const r = parseAnswer('Sure!\n```json\n{"action": "a3", "reason": "a {brace} in a string"}\n```', ids);
    expect(r).toMatchObject({ ok: true, id: 'a3', reason: 'a {brace} in a string' });
  });
  it('classifies errors', () => {
    expect(parseAnswer('', ids)).toMatchObject({ ok: false, error: 'empty' });
    expect(parseAnswer('a2', ids)).toMatchObject({ ok: false, error: 'unparsable' });
    expect(parseAnswer('{"move":"a2"}', ids)).toMatchObject({ ok: false, error: 'unparsable' });
    expect(parseAnswer('{"action":"a9"}', ids)).toMatchObject({ ok: false, error: 'unknown_action' });
  });
  it('cuts comments to 80 characters', () => {
    const r = parseAnswer(JSON.stringify({ action: 'a1', comment: 'x'.repeat(200) }), ids);
    expect(r.ok && r.comment.length).toBe(80);
  });
});

// These play whole deals with Profi bots (Monte Carlo), which is slow on CI runners.
describe('lab: prompt', { timeout: 60_000 }, () => {
  it('never shows a card the seat cannot know', async () => {
    let checked = 0;
    for (const [d, seed] of dealSeeds(7, 12).entries()) {
      const seat = SEATS[d % 4]!;
      const rng = () => 0.5;
      await playDeal('random', d, seed, seat, async table => {
        const view = table.viewFor(seat);
        const actions = legalActions(view);
        const text = renderState(view, actions);
        const known = new Set<Card>([
          ...view.hand,
          ...view.tricks.flatMap(t => t.cards.map(p => p.card)),
          ...view.trick.map(p => p.card),
        ]);
        for (const c of text.match(CARD) ?? []) expect(known.has(c as Card), `${c} leaked in:\n${text}`).toBe(true);
        checked++;
        return actions[Math.floor(rng() * actions.length)]!.action;
      });
    }
    expect(checked).toBeGreaterThan(40);
  });

  it('offers exactly the moves the table accepts', async () => {
    for (const [d, seed] of dealSeeds(3, 8).entries()) {
      const seat = SEATS[d % 4]!;
      await playDeal('random', d, seed, seat, async table => {
        const actions = legalActions(table.viewFor(seat));
        for (const a of actions) expect(table.reject(a.action)).toBeNull();
        if (table.phase === 'play') expect(actions.length).toBe(table.round!.legal(seat).length);
        return actions[0]!.action;
      });
    }
  });

  it('the rules text describes the answer format', () => {
    expect(RULES_TEXT).toContain('"action"');
  });
});

describe('lab: spike runner', { timeout: 60_000 }, () => {
  it('plays every deal three ways and every deal replays from its log', async () => {
    const o = await runSpike({
      model: new RandomModel(1),
      deals: 8,
      seed: 1,
      budget: new Budget(1),
      maxRetries: 2,
      onDecision: noop,
      onDeal: noop,
    });
    expect(o.results).toHaveLength(24);
    expect(o.budgetExhausted).toBe(false);
    const s = summarize(o);
    expect(s.deals).toBe(8);
    expect(s.decisions.asked).toBeGreaterThan(0);
    expect(s.firstAnswerInvalidRate).toBe(0);
    // Same seeds, same deals: the agent's seat rotates through all four seats.
    expect(new Set(o.results.map(r => r.seat))).toEqual(new Set<Seat>([0, 1, 2, 3]));
  });

  it('is deterministic for a fixed seed', async () => {
    const run = () =>
      runSpike({
        model: new RandomModel(5),
        deals: 4,
        seed: 9,
        budget: new Budget(1),
        maxRetries: 0,
        onDecision: noop,
        onDeal: noop,
      });
    const [a, b] = [await run(), await run()];
    expect(a.results.map(r => r.save)).toEqual(b.results.map(r => r.save));
  });

  it('retries invalid answers with feedback, then lets the reference bot decide', async () => {
    const model = scripted(['I would play the ace.']);
    const o = await runSpike({
      model,
      deals: 2,
      seed: 2,
      budget: new Budget(1),
      maxRetries: 2,
      onDecision: noop,
      onDeal: noop,
    });
    const asked = o.decisions.map(d => d.record).filter(r => !r.forced);
    expect(asked.length).toBeGreaterThan(0);
    for (const r of asked) {
      expect(r.source).toBe('fallback');
      expect(r.attempts).toHaveLength(3);
      expect(r.attempts.every(a => a.error === 'unparsable')).toBe(true);
    }
    expect(summarize(o).fallbackRate).toBe(1);
  });

  it('counts an answer cut off at the token limit as truncated, not as a format error', async () => {
    const o = await runSpike({
      model: scripted([''], 0, 'length'),
      deals: 1,
      seed: 2,
      budget: new Budget(1),
      maxRetries: 0,
      onDecision: noop,
      onDeal: noop,
    });
    expect(Object.keys(summarize(o).errors)).toEqual(['truncated']);
  });

  it('stops cleanly when the budget is used up', async () => {
    const model = scripted(['{"action":"a1"}'], 0.4);
    const budget = new Budget(1);
    const o = await runSpike({ model, deals: 20, seed: 3, budget, maxRetries: 0, onDecision: noop, onDeal: noop });
    expect(o.budgetExhausted).toBe(true);
    // A call is only made while money is left, so at most one call overshoots the cap.
    expect(budget.spent).toBeLessThan(1 + 0.4 + 1e-9);
    expect(model.calls).toBe(3);
  });
});

describe('lab: OpenRouter client', () => {
  const ok = (body: object, status = 200) => new Response(JSON.stringify(body), { status });
  const answer = {
    model: 'x/y',
    provider: 'Prov',
    choices: [{ message: { content: '{"action":"a1"}' }, finish_reason: 'stop' }],
    usage: {
      prompt_tokens: 100,
      completion_tokens: 20,
      completion_tokens_details: { reasoning_tokens: 7 },
      cost: 0.0012,
    },
  };
  const req = { messages: [{ role: 'user' as const, content: 'hi' }], actionIds: ['a1'] };

  it('pins the provider, retries server errors and reports usage and cost', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok({ error: { code: 502, message: 'bad gateway' } }, 502))
      .mockResolvedValueOnce(ok(answer));
    const sleep = vi.fn(async () => {});
    const m = new OpenRouterModel({ apiKey: 'k', model: 'x/y', provider: 'prov', fetch, sleep });
    const c = await m.complete(req);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetch.mock.calls[0]![1].body as string);
    expect(body.provider).toEqual({ order: ['prov'], allow_fallbacks: false });
    expect(body.temperature).toBe(0);
    expect(c).toMatchObject({
      text: '{"action":"a1"}',
      costUsd: 0.0012,
      attempts: 2,
      usage: { promptTokens: 100, completionTokens: 20, reasoningTokens: 7 },
      servedBy: { model: 'x/y', provider: 'Prov' },
      finishReason: 'stop',
    });
  });

  it('does not retry client errors', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({ error: { code: 401, message: 'no auth' } }, 401));
    const m = new OpenRouterModel({ apiKey: 'k', model: 'x/y', fetch, sleep: async () => {} });
    await expect(m.complete(req)).rejects.toBeInstanceOf(OpenRouterError);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('refuses an answer without a price, since the budget could not be kept', async () => {
    const fetch = vi.fn().mockResolvedValue(ok({ ...answer, usage: { prompt_tokens: 1 } }));
    const m = new OpenRouterModel({ apiKey: 'k', model: 'x/y', fetch, sleep: async () => {} });
    await expect(m.complete(req)).rejects.toThrow('usage.cost');
  });

  it('needs a key', () => {
    expect(() => new OpenRouterModel({ apiKey: '', model: 'x/y' })).toThrow('OPENROUTER_API_KEY');
  });
});
