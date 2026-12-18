import type { DecisionRecord } from '../agent/llmController';
import type { DealResult, SpikeOutcome, Variant } from '../run';

export interface SpikeSummary {
  deals: number;
  /** Deals where somebody announced a game. */
  played: number;
  decisions: { total: number; forced: number; asked: number };
  /** Share of asked decisions whose first answer was unusable, and counts by error type over all answers. */
  firstAnswerInvalidRate: number;
  /** The same, counting only rule and format errors (RQ1): not truncation at the token limit, not API errors. */
  firstAnswerFormatErrorRate: number;
  errors: Record<string, number>;
  /** Share of asked decisions that ended with a reference bot deciding. */
  fallbackRate: number;
  cost: { totalUsd: number; perDealUsd: number; perAskedDecisionUsd: number };
  tokens: { prompt: number; completion: number; reasoning: number };
  latencyMs: { p50: number; p95: number };
  /** Cents per deal for the agent's seat, by who sat there; and the model's paired difference to each baseline. */
  centsPerDeal: Record<Variant, number>;
  pairedDiff: Record<'vsRandom' | 'vsReference', { mean: number; se: number }>;
  budgetExhausted: boolean;
}

export function summarize(o: SpikeOutcome): SpikeSummary {
  const recs = o.decisions.map(d => d.record);
  const asked = recs.filter(r => !r.forced);
  const answers = asked.flatMap(r => r.attempts);
  const errors: Record<string, number> = {};
  for (const a of answers) if (a.error) errors[a.error] = (errors[a.error] ?? 0) + 1;
  const totalUsd = answers.reduce((s, a) => s + a.costUsd, 0);
  const by = (v: Variant) => o.results.filter(r => r.variant === v);
  const model = by('model');
  const latencies = answers.filter(a => a.error !== 'api_error').map(a => a.latencyMs);
  return {
    deals: model.length,
    played: model.filter(r => !r.thrownIn).length,
    decisions: { total: recs.length, forced: recs.length - asked.length, asked: asked.length },
    firstAnswerInvalidRate: rate(asked, r => r.attempts[0]?.error != null),
    firstAnswerFormatErrorRate: rate(asked, r => FORMAT.has(r.attempts[0]?.error ?? '')),
    errors,
    fallbackRate: rate(asked, r => r.source === 'fallback'),
    cost: {
      totalUsd,
      perDealUsd: model.length ? totalUsd / model.length : 0,
      perAskedDecisionUsd: asked.length ? totalUsd / asked.length : 0,
    },
    tokens: {
      prompt: sum(answers.map(a => a.usage.promptTokens)),
      completion: sum(answers.map(a => a.usage.completionTokens)),
      reasoning: sum(answers.map(a => a.usage.reasoningTokens)),
    },
    latencyMs: { p50: quantile(latencies, 0.5), p95: quantile(latencies, 0.95) },
    centsPerDeal: {
      model: mean(model.map(r => r.delta)),
      random: mean(by('random').map(r => r.delta)),
      reference: mean(by('reference').map(r => r.delta)),
    },
    pairedDiff: { vsRandom: paired(model, by('random')), vsReference: paired(model, by('reference')) },
    budgetExhausted: o.budgetExhausted,
  };
}

/** Mean and standard error of the per-deal difference on identical deals. */
function paired(a: DealResult[], b: DealResult[]): { mean: number; se: number } {
  const other = new Map(b.map(r => [r.deal, r.delta]));
  const diffs = a.filter(r => other.has(r.deal)).map(r => r.delta - other.get(r.deal)!);
  if (diffs.length < 2) return { mean: mean(diffs), se: NaN };
  const m = mean(diffs);
  const sd = Math.sqrt(diffs.reduce((s, x) => s + (x - m) ** 2, 0) / (diffs.length - 1));
  return { mean: m, se: sd / Math.sqrt(diffs.length) };
}

const FORMAT = new Set(['empty', 'unparsable', 'unknown_action', 'illegal']);
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);
const rate = (xs: DecisionRecord[], f: (r: DecisionRecord) => boolean) =>
  xs.length ? xs.filter(f).length / xs.length : 0;

function quantile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
}
