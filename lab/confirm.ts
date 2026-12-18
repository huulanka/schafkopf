import { type Rng, mulberry32 } from '../src/engine';
import type { AnchorAnalysis } from './analyze';

/**
 * The confirmatory tests of study main-v1, exactly as pre-registered (`docs/lab/preregistration-main-v1.md`).
 * Every test is a 95 % percentile bootstrap interval over seeds (10 000 resamples; the deals of one seed share
 * their cards and are resampled together); comparisons of two agents resample the same seeds for both. Within each
 * family, p-values from the bootstrap are corrected with Holm's method.
 */

const B = 10_000;

export interface TestResult {
  id: string;
  claim: string;
  estimate: number;
  lo: number;
  hi: number;
  /** Two-sided bootstrap p-value (share of resamples on the other side of 0, doubled), Holm-corrected in its family. */
  p: number;
  pHolm: number;
  /** For equivalence tests: whether the 90 % interval lies inside the bounds. */
  supported: boolean;
}

type Seeds = Record<number, number[]>;

/** Bootstrap distribution of a statistic computed from resampled seeds. */
function resample(seeds: number[], stat: (pick: number[]) => number, rng: Rng): number[] {
  const out: number[] = [];
  for (let b = 0; b < B; b++) out.push(stat(seeds.map(() => seeds[Math.floor(rng() * seeds.length)]!)));
  return out.sort((x, y) => x - y);
}

const meanOf = (data: Seeds, pick: number[]) => {
  let s = 0;
  let n = 0;
  for (const k of pick) {
    const xs = data[k] ?? [];
    for (const x of xs) s += x;
    n += xs.length;
  }
  return n ? s / n : NaN;
};

function summarize(id: string, claim: string, estimate: number, dist: number[], equivalence?: number): TestResult {
  const q = (x: number) => dist[Math.min(dist.length - 1, Math.floor(x * dist.length))]!;
  const below = dist.filter(x => x <= 0).length / dist.length;
  const p = Math.min(1, 2 * Math.min(below, 1 - below));
  const supported =
    equivalence != null ? q(0.05) > -equivalence && q(0.95) < equivalence : q(0.025) > 0 || q(0.975) < 0;
  return { id, claim, estimate, lo: q(0.025), hi: q(0.975), p, pHolm: p, supported };
}

/** One agent: is the mean of `data` different from 0? */
function oneSample(id: string, claim: string, data: Seeds, rng: Rng): TestResult {
  const seeds = Object.keys(data).map(Number);
  return summarize(
    id,
    claim,
    meanOf(data, seeds),
    resample(seeds, pick => meanOf(data, pick), rng),
  );
}

/** Two agents on the same seeds: is mean(a) − mean(b) different from 0 (or, with `equivalence`, inside ±bound)? */
function twoSample(id: string, claim: string, a: Seeds, b: Seeds, rng: Rng, equivalence?: number): TestResult {
  const seeds = Object.keys(a)
    .map(Number)
    .filter(k => k in b);
  const stat = (pick: number[]) => meanOf(a, pick) - meanOf(b, pick);
  return summarize(id, claim, stat(seeds), resample(seeds, stat, rng), equivalence);
}

/** Holm's step-down correction within one family of tests. */
function holm(tests: TestResult[]): TestResult[] {
  const order = tests.map((t, i) => [t.p, i] as const).sort((x, y) => x[0] - y[0]);
  let running = 0;
  const out = tests.map(t => ({ ...t }));
  order.forEach(([p, i], rank) => {
    running = Math.max(running, Math.min(1, p * (tests.length - rank)));
    out[i]!.pHolm = running;
    if (out[i]!.supported && running >= 0.05 && tests.length > 1) out[i]!.supported = false;
  });
  return out;
}

/**
 * The registered hypotheses. `rows` are the analyses of the main study: the three agents with probes, and Haiku
 * without probes (agent name ending in "(no probes)").
 */
export function confirm(rows: AnchorAnalysis[]): TestResult[] {
  const rng = mulberry32(20261218);
  const probed = rows.filter(r => !r.agent.endsWith('(no probes)'));
  const get = (name: string) => {
    const r = rows.find(x => x.agent === name);
    if (!r) throw new Error(`confirm: no analysis for ${name}`);
    return r;
  };

  // H1: every agent loses money against Profi in the same seat on identical deals.
  const h1 = holm(probed.map(r => oneSample(`H1 ${r.agent}`, 'money vs Profi ≠ 0 (¢/deal)', r.perSeed.money, rng)));

  // H2: Qwen4 (low) has a higher card-play loss than Haiku and than DeepSeek.
  const q = get('qwen4-35b-low').perSeed.cardLoss;
  const h2 = holm(
    ['haiku-5.5', 'deepseek-v4.1-flash'].map(o =>
      twoSample(
        `H2 qwen4-35b-low vs ${o}`,
        'card-play loss difference ≠ 0 (¢/decision)',
        q,
        get(o).perSeed.cardLoss,
        rng,
      ),
    ),
  );

  // H3: partner beliefs differ from the honest posterior in Brier score (model − posterior).
  const h3 = holm(
    probed.map(r => oneSample(`H3 ${r.agent}`, 'Brier(model) − Brier(posterior) ≠ 0', r.perSeed.brierGap, rng)),
  );

  // H4: the chosen card is better under the model's own belief than under the posterior (gap ≠ 0).
  const h4 = holm(
    probed.map(r =>
      oneSample(`H4 ${r.agent}`, 'loss under own belief − loss under posterior ≠ 0 (¢)', r.perSeed.consistencyGap, rng),
    ),
  );

  // H5: probing does not change play (Haiku with vs. without probes): equivalence within ±10 ¢/deal and ±0.75 ¢/decision.
  const withP = get('haiku-5.5');
  const without = get('haiku-5.5 (no probes)');
  const h5 = [
    twoSample('H5 money', 'probes vs no probes within ±10 ¢/deal', withP.perSeed.money, without.perSeed.money, rng, 10),
    twoSample(
      'H5 card loss',
      'probes vs no probes within ±0.75 ¢/decision',
      withP.perSeed.cardLoss,
      without.perSeed.cardLoss,
      rng,
      0.75,
    ),
  ];
  return [...h1, ...h2, ...h3, ...h4, ...h5];
}

export function confirmTable(tests: TestResult[]): string {
  const f = (x: number) => (Number.isFinite(x) ? x.toFixed(3) : '–');
  return [
    '| Test | Claim | Estimate | 95 % CI | p (Holm) | Supported |',
    '|---|---|---:|---:|---:|---|',
    ...tests.map(
      t =>
        `| ${t.id} | ${t.claim} | ${f(t.estimate)} | [${f(t.lo)}, ${f(t.hi)}] | ${f(t.pHolm)} | ${t.supported ? 'yes' : 'no'} |`,
    ),
  ].join('\n');
}
