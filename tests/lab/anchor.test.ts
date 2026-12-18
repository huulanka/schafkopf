import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { AGENTS, ALLOWED_PROVIDERS, agentSpec } from '../../lab/agents';
import { runAnchor } from '../../lab/anchor';
import { parseProbe } from '../../lab/agent/probe';
import { analyzeRun, readRun } from '../../lab/analyze';
import { RunLog } from '../../lab/log/runLog';
import { OpenRouterModel } from '../../lab/llm/openrouter';
import { RandomModel } from '../../lab/llm/random';
import { Budget, type ChatModel, type Completion } from '../../lab/llm/types';
import { anchorDeals, loadSeedList } from '../../lab/seeds';

const list = loadSeedList('anchor-v1');

/** Run the anchor format into a fresh log directory and return it. */
async function anchorRun(
  model: ChatModel,
  n: number,
  opts: { concurrency?: number; budget?: number; dir?: string; done?: Set<number> } = {},
) {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'wdm-anchor-'));
  const log = new RunLog(dir, !!opts.dir);
  if (!opts.dir)
    log.write('run', { mode: 'anchor', agent: model.id, model: { id: model.id, settings: model.settings } });
  const outcome = await runAnchor({
    model,
    deals: anchorDeals(list).slice(0, n),
    concurrency: opts.concurrency ?? 1,
    budget: new Budget(opts.budget ?? 1),
    maxRetries: 1,
    probeTricks: [2, 4, 6],
    ...(opts.done ? { done: opts.done } : {}),
    emit: (kind, data) => log.write(kind, data),
  });
  return { dir, outcome };
}

/** A model that answers with the first legal action and the probe template filled in, at a fixed price per call. */
function priced(cost: number): ChatModel {
  const r = new RandomModel(3);
  return {
    id: 'priced',
    settings: {},
    async complete(req): Promise<Completion> {
      return { ...(await r.complete(req)), costUsd: cost };
    },
  };
}

describe('lab: anchor format', { timeout: 120_000 }, () => {
  it('plays every seed of the list in all four seats', () => {
    const deals = anchorDeals(list);
    expect(list.seeds).toHaveLength(100);
    expect(deals).toHaveLength(400);
    for (let i = 0; i < 100; i++)
      expect(deals.slice(4 * i, 4 * i + 4).map(d => [d.seed, d.seat])).toEqual(
        [0, 1, 2, 3].map(s => [list.seeds[i], s]),
      );
  });

  it('gives the same results whether deals run one at a time or in parallel', async () => {
    const lines = async (concurrency: number) => {
      const { dir } = await anchorRun(new RandomModel(7), 6, { concurrency });
      const run = readRun(dir);
      const key = (x: object) => JSON.stringify(x);
      return {
        deals: run.deals.map(key).sort(),
        decisions: run.decisions.map(d => key({ ...d, attempts: d.attempts.map(a => a.text) })).sort(),
        probes: run.probes.map(p => key({ ...p, attempt: p.attempt.text })).sort(),
      };
    };
    const [a, b] = [await lines(1), await lines(4)];
    expect(b).toEqual(a);
    expect(a.deals).toHaveLength(18); // model, random and reference for each of 6 deals
    expect(a.probes.length).toBeGreaterThan(0);
  });

  it('re-analyses a run from its log alone, identically every time', async () => {
    const { dir } = await anchorRun(new RandomModel(11), 4);
    const run = readRun(dir);
    const a = analyzeRun(run, { grades: true, probes: true, worlds: 8 });
    const b = analyzeRun(readRun(dir), { grades: true, probes: true, worlds: 8 });
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
    expect(a.deals).toBe(4);
    expect(a.completeSeeds).toBe(1);
    expect(a.rq2.cardLoss!.n).toBeGreaterThan(0);
    expect(a.rq3.trumps!.n).toBeGreaterThan(0);
    // The money in the analysis is the money in the deal lines.
    const model = run.deals.filter(d => d.variant === 'model');
    expect(a.rq2.centsPerDeal.model).toBe(model.reduce((s, d) => s + d.delta, 0) / model.length);
  });

  it('stops on the budget, marks unfinished deals, and resumes where it stopped', async () => {
    const first = await anchorRun(priced(0.01), 8, { concurrency: 2, budget: 0.15 });
    expect(first.outcome.budgetExhausted).toBe(true);
    expect(first.outcome.abandoned.length).toBeGreaterThan(0);
    const done = new Set(
      readRun(first.dir)
        .deals.filter(d => d.variant === 'model')
        .map(d => d.deal),
    );
    expect(done.size).toBeLessThan(8);
    // Decisions of abandoned deals stay in the log (their cost was real) but are not analysed.
    const partial = analyzeRun(readRun(first.dir), { grades: false, probes: false, worlds: 0 });
    expect(partial.deals).toBe(done.size);
    expect(partial.cost.totalUsd).toBeGreaterThan(partial.cost.perDealUsd * done.size - 1e-9);

    const second = await anchorRun(priced(0.01), 8, { budget: 10, dir: first.dir, done });
    expect(second.outcome.budgetExhausted).toBe(false);
    const all = readRun(first.dir).deals.filter(d => d.variant === 'model');
    expect(new Set(all.map(d => d.deal)).size).toBe(8);
    expect(all).toHaveLength(8);
  });
});

describe('lab: belief probes', () => {
  it('normalises partner probabilities and keeps the raw sum', () => {
    const r = parseProbe(
      '{"partner": {"1": 0.125, "2": 0.375}, "trumps": {"1": 2, "2": 0, "3": 1.5}}',
      [1, 2],
      [1, 2, 3],
    );
    expect(r).toEqual({
      ok: true,
      answer: { partner: { 1: 0.25, 2: 0.75 }, partnerSum: 0.5, trumps: { 1: 2, 2: 0, 3: 1.5 } },
    });
  });
  it('rejects missing, negative or impossible values', () => {
    expect(parseProbe('', null, [1, 2, 3])).toEqual({ ok: false, error: 'empty' });
    expect(parseProbe('no json', null, [1, 2, 3])).toEqual({ ok: false, error: 'unparsable' });
    expect(parseProbe('{"trumps": {"1": 2, "2": 1}}', null, [1, 2, 3])).toEqual({ ok: false, error: 'incomplete' });
    expect(parseProbe('{"trumps": {"1": -1, "2": 1, "3": 1}}', null, [1, 2, 3])).toEqual({
      ok: false,
      error: 'incomplete',
    });
    expect(parseProbe('{"partner": {"1": 0, "2": 0}, "trumps": {"1": 1, "2": 1, "3": 1}}', [1, 2], [1, 2, 3])).toEqual({
      ok: false,
      error: 'incomplete',
    });
  });
});

describe('lab: agents and caching', () => {
  it('every agent is pinned to an allowed provider', () => {
    for (const name of Object.keys(AGENTS)) expect(ALLOWED_PROVIDERS).toContain(agentSpec(name).provider);
    expect(() => agentSpec('nope')).toThrow(/unknown agent/);
  });

  it('marks the rules text for caching and reports cached tokens', async () => {
    const fetch = vi.fn(async () => ({
      ok: true,
      status: 200,
      text: async () =>
        JSON.stringify({
          choices: [{ message: { content: '{"action":"a1"}' }, finish_reason: 'stop' }],
          usage: {
            prompt_tokens: 1200,
            completion_tokens: 5,
            prompt_tokens_details: { cached_tokens: 1100 },
            cost: 0.0001,
          },
        }),
    })) as unknown as typeof globalThis.fetch;
    const m = new OpenRouterModel({ apiKey: 'k', model: 'x/y', provider: 'anthropic', cacheSystem: true, fetch });
    const req = {
      messages: [
        { role: 'system' as const, content: 'RULES' },
        { role: 'user' as const, content: 'state' },
      ],
      actionIds: ['a1'],
    };
    expect(m.body(req).messages).toEqual([
      { role: 'system', content: [{ type: 'text', text: 'RULES', cache_control: { type: 'ephemeral' } }] },
      { role: 'user', content: 'state' },
    ]);
    expect((await m.complete(req)).usage.cachedTokens).toBe(1100);
  });
});
