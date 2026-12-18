import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Rng, type Seat, Table, mulberry32 } from '../src/engine';
import type { DecisionRecord } from './agent/llmController';
import type { ProbeRecord } from './agent/probe';
import { gradePlay, gradePlayUnderBelief, lossOf } from './eval/grade';
import { posterior } from './eval/posterior';
import type { DealResult } from './run';

/**
 * Analysis of anchor runs from their logs alone: no API call, no randomness that is not seeded. Running it twice on
 * the same logs gives identical output (tested). This is what paper 1's numbers are computed with.
 */

/** Bump on any change to how a metric is computed: a frozen study records the version it was registered with. */
export const ANALYSIS_VERSION = 'wdm-analysis-1';

export type DecisionLine = DecisionRecord & { deal: number };
export type ProbeLine = ProbeRecord & { deal: number };

export interface RunData {
  dir: string;
  /** The first `run` line (later `resume` lines must match it). */
  meta: Record<string, unknown> & { model: { id: string; settings: Record<string, unknown> } };
  decisions: DecisionLine[];
  probes: ProbeLine[];
  deals: DealResult[];
}

export function readRun(dir: string): RunData {
  const lines = readFileSync(join(dir, 'run.jsonl'), 'utf8')
    .split('\n')
    .filter(l => l.trim())
    .map(l => JSON.parse(l) as { kind: string } & Record<string, unknown>);
  const meta = lines.find(l => l.kind === 'run');
  if (!meta) throw new Error(`${dir}: no run line`);
  const of = <T>(kind: string) => lines.filter(l => l.kind === kind).map(({ kind: _k, ...rest }) => rest as T);
  return {
    dir,
    meta: meta as unknown as RunData['meta'],
    decisions: of<DecisionLine>('decision'),
    probes: of<ProbeLine>('probe'),
    deals: of<DealResult>('deal'),
  };
}

/**
 * Several runs of one configuration (e.g. deals 0:200 and 200:400 of a seed list, run separately) as one run.
 * Refuses runs that differ in anything but the deal range and session fields, and overlapping deals.
 */
export function mergeRuns(runs: RunData[]): RunData {
  if (runs.length === 1) return runs[0]!;
  const config = (r: RunData) => {
    const m = r.meta as Record<string, unknown>;
    const seedList = { ...(m.seedList as Record<string, unknown>), deals: null };
    return JSON.stringify({ ...m, seedList, git: null, startedAt: null, node: null, budgetUsd: null });
  };
  const first = config(runs[0]!);
  for (const r of runs) if (config(r) !== first) throw new Error(`${r.dir}: other configuration than ${runs[0]!.dir}`);
  const seen = new Set<number>();
  for (const r of runs)
    for (const d of r.deals.filter(x => x.variant === 'model')) {
      if (seen.has(d.deal)) throw new Error(`deal ${d.deal} occurs in more than one run`);
      seen.add(d.deal);
    }
  // The deal ranges of the parts, joined where they touch (0:200 + 200:400 → 0:400).
  const ranges = runs
    .map(r => ((r.meta as Record<string, unknown>).seedList as { deals?: [number, number] } | undefined)?.deals)
    .filter((x): x is [number, number] => !!x)
    .sort((a, b) => a[0] - b[0]);
  const joined: [number, number][] = [];
  for (const r of ranges) {
    const last = joined.at(-1);
    if (last && last[1] === r[0]) last[1] = r[1];
    else joined.push([r[0], r[1]]);
  }
  const seedList = (runs[0]!.meta as Record<string, unknown>).seedList as Record<string, unknown> | undefined;
  return {
    dir: runs.map(r => r.dir).join(' + '),
    meta: {
      ...runs[0]!.meta,
      ...(seedList ? { seedList: { ...seedList, deals: joined.length === 1 ? joined[0] : joined } } : {}),
    },
    decisions: runs.flatMap(r => r.decisions),
    probes: runs.flatMap(r => r.probes),
    deals: runs.flatMap(r => r.deals),
  };
}

/** Group runs by agent and condition (with or without probes), in the order first seen. */
export function groupRuns(runs: RunData[]): RunData[][] {
  const key = (r: RunData) => {
    const m = r.meta as Record<string, unknown>;
    return `${String(m.agent ?? r.meta.model.id)}|${JSON.stringify(m.probeTricks ?? null)}`;
  };
  const groups = new Map<string, RunData[]>();
  for (const r of runs) groups.set(key(r), [...(groups.get(key(r)) ?? []), r]);
  return [...groups.values()];
}

export interface Interval {
  mean: number;
  /** 95 % percentile bootstrap interval, resampling seeds (each seed is a cluster of up to four deals). */
  lo: number;
  hi: number;
  n: number;
}

export interface AnchorAnalysis {
  agent: string;
  model: string;
  settings: Record<string, unknown>;
  seedList: unknown;
  deals: number;
  /** Seeds with all four seats finished. */
  completeSeeds: number;
  rq1: {
    asked: number;
    forced: number;
    firstAnswerFormatErrorRate: number;
    firstAnswerTruncatedRate: number;
    fallbackRate: number;
    errors: Record<string, number>;
  };
  rq2: {
    centsPerDeal: { model: number; reference: number; random: number };
    vsReference: Interval;
    vsRandom: Interval;
    /** DD-PIMC loss per asked card-play decision (the model's own answers; fallbacks excluded). Null: not graded. */
    cardLoss: (Interval & { over12: number; early: number; late: number }) | null;
    /** Games announced by the agent, by type: how many, how many won. Same for the reference bot on the same deals. */
    games: Record<string, { n: number; won: number; refN: number; refWon: number }>;
  };
  rq3: {
    probes: number;
    errorRate: number;
    /** Total-variation distance of the stated partner belief to the honest posterior; Brier scores against the truth. */
    partner: { n: number; tvd: Interval; brier: number; brierPosterior: number } | null;
    /**
     * Belief–action consistency at decisions with a partner probe: the loss of the chosen card under the model's own
     * stated partner belief and under the honest posterior; `consistent` = share within 1 ¢ of the best card under
     * its own belief. `skipped`: the belief put ≥ 5 % on a seat that never occurred in the sampled worlds.
     */
    consistency: {
      n: number;
      consistent: number;
      lossUnderBelief: Interval;
      lossUnderPosterior: number;
      skipped: number;
    } | null;
    /** Mean absolute error of the stated trump counts, against the posterior's expectation and against the truth. */
    trumps: { n: number; maePosterior: Interval; maeTruth: number; maeTruthPosterior: number } | null;
  };
  /**
   * Per-seed values for the confirmatory tests (`lab/confirm.ts`): seed → list of values. Money: model minus Profi
   * per deal; cardLoss: per graded decision; brierGap: model's Brier minus the posterior's, per partner probe;
   * consistencyGap: loss under own belief minus loss under the posterior, per partner probe.
   */
  perSeed: Record<'money' | 'cardLoss' | 'brierGap' | 'consistencyGap', Record<number, number[]>>;
  cost: {
    totalUsd: number;
    perDealUsd: number;
    probeUsd: number;
    tokens: { prompt: number; completion: number; reasoning: number; cached: number };
    latencyMs: { p50: number; p95: number };
  };
}

const FORMAT = new Set(['empty', 'unparsable', 'unknown_action', 'illegal']);
const BOOT = 2000;

export interface AnalyzeOptions {
  /** Grade card play with DD-PIMC (slow: about 0.3 s per decision). */
  grades: boolean;
  /** Score probes against the honest posterior. */
  probes: boolean;
  worlds: number;
}

export function analyzeRun(
  run: RunData,
  o: AnalyzeOptions = { grades: true, probes: true, worlds: 32 },
): AnchorAnalysis {
  const finished = new Map(run.deals.filter(d => d.variant === 'model').map(d => [d.deal, d]));
  const byVariant = (v: DealResult['variant']) => new Map(run.deals.filter(d => d.variant === v).map(d => [d.deal, d]));
  const reference = byVariant('reference');
  const random = byVariant('random');
  const decisions = run.decisions.filter(d => finished.has(d.deal));
  const probes = run.probes.filter(p => finished.has(p.deal));
  const asked = decisions.filter(d => !d.forced);

  // RQ1
  const errors: Record<string, number> = {};
  for (const a of asked.flatMap(d => d.attempts)) if (a.error) errors[a.error] = (errors[a.error] ?? 0) + 1;
  const rate = (f: (d: DecisionLine) => boolean) => (asked.length ? asked.filter(f).length / asked.length : 0);

  // RQ2: money on identical deals
  const deals = [...finished.values()].sort((a, b) => a.deal - b.deal);
  const diff = (other: Map<number, DealResult>) =>
    bootstrap(
      deals.filter(d => other.has(d.deal)).map(d => ({ cluster: d.seed, x: d.delta - other.get(d.deal)!.delta })),
      mulberry32(1),
    );
  const games: AnchorAnalysis['rq2']['games'] = {};
  for (const d of deals) {
    const g = declared(d);
    if (g) {
      games[g] ??= { n: 0, won: 0, refN: 0, refWon: 0 };
      games[g].n++;
      if (d.delta > 0) games[g].won++;
    }
    const ref = reference.get(d.deal);
    const rg = ref && declared(ref);
    if (ref && rg) {
      games[rg] ??= { n: 0, won: 0, refN: 0, refWon: 0 };
      games[rg].refN++;
      if (ref.delta > 0) games[rg].refWon++;
    }
  }

  // RQ2: card-play grades, RQ3: probes – both need the situation of a decision, rebuilt from the deal's log.
  const losses: { cluster: number; x: number; trick: number }[] = [];
  const partner: { cluster: number; x: number; brier: number; brierPost: number }[] = [];
  const trumps: { cluster: number; x: number; truth: number; truthPost: number }[] = [];
  const consistency: { cluster: number; x: number; post: number }[] = [];
  let consistencySkipped = 0;
  if (o.grades || o.probes) {
    const gradeAt = new Map<number, Set<number>>();
    if (o.grades)
      for (const d of asked)
        if (d.phase === 'play' && d.source === 'model')
          gradeAt.set(d.deal, (gradeAt.get(d.deal) ?? new Set()).add(d.step));
    const probesAt = new Map<string, ProbeLine>(o.probes ? probes.map(p => [`${p.deal}:${p.step}`, p]) : []);
    for (const d of deals) {
      const steps = gradeAt.get(d.deal);
      const dealProbes = probes.filter(p => p.deal === d.deal && probesAt.has(`${p.deal}:${p.step}`));
      if (!steps && !dealProbes.length) continue;
      const t = new Table(d.save.config);
      for (const act of d.save.log) {
        const step = t.log.length;
        if (steps?.has(step) && act.type === 'play') {
          const g = gradePlay(t, d.seat, o.worlds, mulberry32((d.seed + step) >>> 0));
          losses.push({ cluster: d.seed, x: lossOf(g, c => c === act.card), trick: t.round!.tricks.length + 1 });
        }
        const p = probesAt.get(`${d.deal}:${step}`);
        if (p?.answer) scoreProbe(t, d, p, step, partner, trumps);
        if (o.grades && p?.answer?.partner && act.type === 'play') {
          const rng = () => mulberry32((d.seed + 7 * step) >>> 0);
          const own = gradePlayUnderBelief(t, d.seat, p.answer.partner, 64, rng());
          if (!own) consistencySkipped++;
          else {
            const post = gradePlay(t, d.seat, 64, rng());
            consistency.push({
              cluster: d.seed,
              x: lossOf(own, c => c === act.card),
              post: lossOf(post, c => c === act.card),
            });
          }
        }
        t.apply(act);
      }
    }
  }

  // Cost: every call, including those of abandoned deals and failed probes.
  const allAttempts = [...run.decisions.flatMap(d => d.attempts), ...run.probes.map(p => p.attempt)];
  const totalUsd = sum(allAttempts.map(a => a.costUsd));
  const latencies = allAttempts.filter(a => a.error !== 'api_error').map(a => a.latencyMs);
  const meta = run.meta as Record<string, unknown>;

  const probeTricks = meta.probeTricks as number[] | undefined;
  return {
    agent: String(meta.agent ?? run.meta.model.id) + (probeTricks && !probeTricks.length ? ' (no probes)' : ''),
    model: run.meta.model.id,
    settings: run.meta.model.settings,
    seedList: meta.seedList ?? null,
    deals: deals.length,
    completeSeeds: countComplete(deals),
    rq1: {
      asked: asked.length,
      forced: decisions.length - asked.length,
      firstAnswerFormatErrorRate: rate(d => FORMAT.has(d.attempts[0]?.error ?? '')),
      firstAnswerTruncatedRate: rate(d => d.attempts[0]?.error === 'truncated'),
      fallbackRate: rate(d => d.source === 'fallback'),
      errors,
    },
    rq2: {
      centsPerDeal: {
        model: mean(deals.map(d => d.delta)),
        reference: mean(deals.map(d => reference.get(d.deal)?.delta ?? 0)),
        random: mean(deals.map(d => random.get(d.deal)?.delta ?? 0)),
      },
      vsReference: diff(reference),
      vsRandom: diff(random),
      cardLoss: o.grades
        ? {
            ...bootstrap(losses, mulberry32(2)),
            over12: losses.length ? losses.filter(l => l.x > 12).length / losses.length : 0,
            early: mean(losses.filter(l => l.trick <= 3).map(l => l.x)),
            late: mean(losses.filter(l => l.trick >= 6).map(l => l.x)),
          }
        : null,
      games,
    },
    rq3: {
      probes: probes.length,
      errorRate: probes.length ? probes.filter(p => p.error).length / probes.length : 0,
      partner:
        o.probes && partner.length
          ? {
              n: partner.length,
              tvd: bootstrap(partner, mulberry32(3)),
              brier: mean(partner.map(p => p.brier)),
              brierPosterior: mean(partner.map(p => p.brierPost)),
            }
          : null,
      consistency:
        o.grades && o.probes && (consistency.length || consistencySkipped)
          ? {
              n: consistency.length,
              consistent: consistency.length ? consistency.filter(c => c.x < 1).length / consistency.length : NaN,
              lossUnderBelief: bootstrap(consistency, mulberry32(5)),
              lossUnderPosterior: mean(consistency.map(c => c.post)),
              skipped: consistencySkipped,
            }
          : null,
      trumps:
        o.probes && trumps.length
          ? {
              n: trumps.length,
              maePosterior: bootstrap(trumps, mulberry32(4)),
              maeTruth: mean(trumps.map(t => t.truth)),
              maeTruthPosterior: mean(trumps.map(t => t.truthPost)),
            }
          : null,
    },
    perSeed: {
      money: bySeed(
        deals
          .filter(d => reference.has(d.deal))
          .map(d => ({ cluster: d.seed, x: d.delta - reference.get(d.deal)!.delta })),
      ),
      cardLoss: bySeed(losses),
      brierGap: bySeed(partner.map(p => ({ cluster: p.cluster, x: p.brier - p.brierPost }))),
      consistencyGap: bySeed(consistency.map(c => ({ cluster: c.cluster, x: c.x - c.post }))),
    },
    cost: {
      totalUsd,
      perDealUsd: deals.length ? totalUsd / deals.length : 0,
      probeUsd: sum(run.probes.map(p => p.attempt.costUsd)),
      tokens: {
        prompt: sum(allAttempts.map(a => a.usage.promptTokens)),
        completion: sum(allAttempts.map(a => a.usage.completionTokens)),
        reasoning: sum(allAttempts.map(a => a.usage.reasoningTokens)),
        cached: sum(allAttempts.map(a => a.usage.cachedTokens ?? 0)),
      },
      latencyMs: { p50: quantile(latencies, 0.5), p95: quantile(latencies, 0.95) },
    },
  };
}

/** Score one probe against the honest posterior and the truth at the probe's situation. */
function scoreProbe(
  t: Table,
  d: DealResult,
  p: ProbeLine,
  step: number,
  partner: { cluster: number; x: number; brier: number; brierPost: number }[],
  trumps: { cluster: number; x: number; truth: number; truthPost: number }[],
): void {
  const R = t.round!;
  const post = posterior(t, p.seat, 400, mulberry32((d.seed ^ step) >>> 0));
  if (p.answer!.partner && p.partnerSeats && post.partner) {
    const seats = p.partnerSeats;
    const z = sum(seats.map(s => post.partner![s]!)) || 1;
    const q = (s: Seat) => post.partner![s]! / z;
    const a = (s: Seat) => p.answer!.partner![s] ?? 0;
    const truth = (s: Seat) => (s === R.partner ? 1 : 0);
    partner.push({
      cluster: d.seed,
      x: 0.5 * sum(seats.map(s => Math.abs(a(s) - q(s)))),
      brier: sum(seats.map(s => (a(s) - truth(s)) ** 2)),
      brierPost: sum(seats.map(s => (q(s) - truth(s)) ** 2)),
    });
  }
  for (const s of p.trumpSeats) {
    let expected = 0;
    for (const [card, probs] of post.holds) if (R.ctx.isTrump(card)) expected += probs[s]!;
    const actual = R.hands[s]!.filter(c => R.ctx.isTrump(c)).length;
    const stated = p.answer!.trumps[s]!;
    trumps.push({
      cluster: d.seed,
      x: Math.abs(stated - expected),
      truth: Math.abs(stated - actual),
      truthPost: Math.abs(expected - actual),
    });
  }
}

/** The game the agent's seat announced and played, or null. */
function declared(d: DealResult): string | null {
  const bids = d.save.log.filter(a => a.type === 'bid' && a.game);
  const last = bids.at(-1);
  if (!last || last.type !== 'bid' || last.seat !== d.seat || !last.game) return null;
  return last.game.type + (last.game.tout ? '-tout' : '');
}

function countComplete(deals: DealResult[]): number {
  const seats = new Map<number, Set<number>>();
  for (const d of deals) seats.set(d.seed, (seats.get(d.seed) ?? new Set()).add(d.seat));
  return [...seats.values()].filter(s => s.size === 4).length;
}

/** Mean with a cluster bootstrap over seeds: deals of one seed share their cards and are resampled together. */
export function bootstrap(xs: { cluster: number; x: number }[], rng: Rng): Interval {
  const n = xs.length;
  if (!n) return { mean: NaN, lo: NaN, hi: NaN, n: 0 };
  // Sorted by seed, so the result does not depend on the order of the log lines (parallel deals, split runs).
  const clusters = [...groupBy(xs, x => x.cluster)]
    .sort(([a], [b]) => a - b)
    .map(([, g]) => ({ s: sum(g.map(x => x.x)), n: g.length }));
  const means: number[] = [];
  for (let b = 0; b < BOOT; b++) {
    let s = 0;
    let k = 0;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[Math.floor(rng() * clusters.length)]!;
      s += c.s;
      k += c.n;
    }
    means.push(s / k);
  }
  means.sort((a, b) => a - b);
  return {
    mean: mean(xs.map(x => x.x)),
    lo: means[Math.floor(0.025 * BOOT)]!,
    hi: means[Math.floor(0.975 * BOOT)]!,
    n,
  };
}

function bySeed(xs: { cluster: number; x: number }[]): Record<number, number[]> {
  const out: Record<number, number[]> = {};
  for (const x of [...xs].sort((a, b) => a.cluster - b.cluster)) (out[x.cluster] ??= []).push(x.x);
  return out;
}

function groupBy<T, K>(xs: T[], key: (x: T) => K): Map<K, T[]> {
  const m = new Map<K, T[]>();
  for (const x of xs) m.set(key(x), [...(m.get(key(x)) ?? []), x]);
  return m;
}

const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const mean = (xs: number[]) => (xs.length ? sum(xs) / xs.length : 0);

function quantile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
}

/** A Markdown table comparing analysed runs. */
export function reportTable(rows: AnchorAnalysis[]): string {
  const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '–');
  const ci = (i: Interval | null | undefined, d = 1) =>
    i && i.n ? `${f(i.mean, d)} [${f(i.lo, d)}, ${f(i.hi, d)}]` : '–';
  const pct = (x: number) => `${(100 * x).toFixed(1)} %`;
  const head =
    '| Agent | Deals | Format errors | Truncated | Fallbacks | ¢/deal vs Profi | Card loss ¢ | Partner TVD | Trump MAE | Cost $ |\n' +
    '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|';
  const body = rows.map(
    r =>
      `| ${r.agent} | ${r.deals} | ${pct(r.rq1.firstAnswerFormatErrorRate)} | ${pct(r.rq1.firstAnswerTruncatedRate)} | ${pct(r.rq1.fallbackRate)} | ${ci(r.rq2.vsReference)} | ${ci(r.rq2.cardLoss, 2)} | ${ci(r.rq3.partner?.tvd, 2)} | ${ci(r.rq3.trumps?.maePosterior, 2)} | ${f(r.cost.totalUsd, 2)} |`,
  );
  return [head, ...body].join('\n');
}
