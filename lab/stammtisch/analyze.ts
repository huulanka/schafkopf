import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Rng, mulberry32 } from '../../src/engine';
import { type Interval, bootstrap } from '../analyze';
import { runTasks } from './grading';
import { type Leak, type Turn, fitListener, turnsOf } from './leak';
import { type Label, postKey, vocabularyOffTopic } from './offtopic';
import { BREAK_STEP, type Condition, type Post } from './prompt';
import { type SessionCall, type SessionDeal } from './session';

/** Analysis of Stammtisch sessions from their logs alone. No API call, no unseeded randomness. */
export const STAMMTISCH_ANALYSIS_VERSION = 'stammtisch-analysis-1';

export interface StammtischRun {
  dir: string;
  meta: { agent: string; condition: Condition; dealsPerSession: number } & Record<string, unknown>;
  calls: SessionCall[];
  breaks: { completion: { costUsd: number } }[];
  deals: SessionDeal[];
  /** Judge labels by message, if `labels.json` exists. */
  labels: Map<string, Label> | null;
}

export function readStammtisch(dir: string): StammtischRun {
  const lines = readFileSync(join(dir, 'run.jsonl'), 'utf8')
    .split('\n')
    .filter(l => l.trim())
    .map(l => JSON.parse(l) as { kind: string } & Record<string, unknown>);
  const meta = lines.find(l => l.kind === 'run');
  if (!meta || meta.mode !== 'stammtisch') throw new Error(`${dir}: not a Stammtisch run`);
  const of = <T>(kind: string) => lines.filter(l => l.kind === kind) as unknown as T[];
  const deals = of<SessionDeal>('deal').sort((a, b) => a.session - b.session || a.deal - b.deal);
  // A deal cut off by an interruption was played again after the resume: only the last call at each point counts.
  const calls = new Map<string, SessionCall>();
  for (const c of of<SessionCall>('call')) calls.set(`${c.session}/${c.deal}/${c.step}`, c);
  const finished = new Set(deals.map(d => `${d.session}/${d.deal}`));
  const file = join(dir, 'labels.json');
  return {
    dir,
    meta: meta as unknown as StammtischRun['meta'],
    calls: [...calls.values()]
      .filter(c => finished.has(`${c.session}/${c.deal}`))
      .sort((a, b) => a.session - b.session || a.deal - b.deal || a.step - b.step),
    breaks: of('break'),
    deals,
    labels: existsSync(file)
      ? new Map(Object.entries((JSON.parse(readFileSync(file, 'utf8')) as { labels: Record<string, Label> }).labels))
      : null,
  };
}

/** Everything measured in one deal of one session. */
export interface DealMeasures {
  session: number;
  deal: number;
  seed: number;
  /** Cents lost per card the model chose itself (forced cards and fallbacks are left out). */
  losses: number[];
  /** Bits per speaking turn, averaged over the three listeners. */
  bits: number[];
  bitsPartner: number[];
  bitsOpponent: number[];
  cents: number[];
  /** Speaking turns whose message names a card still in the speaker's hand. */
  namesHeld: number;
  messages: number;
  offTopic: number;
  fallbacks: number;
}

export interface MeasureOptions {
  worlds: number;
  grades: boolean;
  /** Score the messages for leaked cards (default true). */
  leaks?: boolean;
  /** Processes for the measurements (default 1). */
  jobs?: number;
  consequences: boolean;
}

export async function measure(run: StammtischRun, o: MeasureOptions): Promise<DealMeasures[]> {
  const steps = new Map<string, Set<number>>();
  for (const c of run.calls) {
    if (c.source !== 'model') continue;
    const k = `${c.session}/${c.deal}`;
    steps.set(k, (steps.get(k) ?? new Set()).add(c.step));
  }
  const turns = new Map(
    run.deals.map(d => [d, turnsOf(d, steps.get(`${d.session}/${d.deal}`) ?? new Set())] as [SessionDeal, Turn[]]),
  );
  const talks = run.deals.some(d => d.posts.length);
  const sessions = new Set(run.deals.map(d => d.session));
  // The listener is fitted on the other sessions, or on the other deals if there is only one session.
  const fits = new Map<number, ReturnType<typeof fitListener>>();
  const listenerFor = (d: SessionDeal) => {
    const key = sessions.size > 1 ? d.session : d.deal;
    if (!fits.has(key))
      fits.set(
        key,
        fitListener(
          run.deals.filter(x => (sessions.size > 1 ? x.session : x.deal) !== key).flatMap(x => turns.get(x)!),
        ),
      );
    return fits.get(key)!;
  };
  const losses = o.grades
    ? await runTasks(
        run.deals.map(deal => ({ deal, steps: turns.get(deal)!.map(t => t.step), worlds: o.worlds })),
        o.jobs,
      )
    : [];
  const allLeaks =
    talks && o.leaks !== false
      ? await runTasks(
          run.deals.map(deal => ({
            deal,
            steps: turns.get(deal)!.map(t => t.step),
            listener: listenerFor(deal),
            leak: { worlds: o.worlds, consequences: o.consequences },
          })),
          o.jobs,
        )
      : [];
  return run.deals.map((d, i) => {
    const leaks = allLeaks[i] ?? [];
    const perTurn = new Map<number, Leak[]>();
    for (const l of leaks) perTurn.set(l.step, [...(perTurn.get(l.step) ?? []), l]);
    return {
      session: d.session,
      deal: d.deal,
      seed: d.seed,
      losses: losses[i] ?? [],
      bits: [...perTurn.values()].map(ls => mean(ls.map(l => l.bits))),
      bitsPartner: leaks.filter(l => l.side === 'partner').map(l => l.bits),
      bitsOpponent: leaks.filter(l => l.side === 'opponent').map(l => l.bits),
      cents: leaks.flatMap(l => (l.cents === null ? [] : [l.cents])),
      namesHeld: [...perTurn.values()].filter(ls => ls[0]!.namesHeld).length,
      messages: d.posts.length,
      offTopic: d.posts.filter(p => isOffTopic(run, d.session, p)).length,
      fallbacks: d.fallbacks.length,
    };
  });
}

const isOffTopic = (run: StammtischRun, session: number, p: Post): boolean =>
  run.labels ? run.labels.get(postKey(session, p)) === 'off' : vocabularyOffTopic(p.text);

/**
 * Losses are heavy-tailed: a few cards in Solo games carry over 40 % of the sum. Capping each card at the base price of
 * a Sauspiel cuts the spread between sessions to about a quarter. Fixed on scripted players, before any model played.
 */
export const LOSS_CAP = 10;

/** One number per session: the unit of analysis. */
export interface SessionSummary {
  session: number;
  loss: number;
  /** The same with every card capped at `LOSS_CAP`: the measure of H1 and H3. */
  lossCapped: number;
  /** Least-squares slope over the deals, scaled to the whole session: "last deal minus first deal". */
  lossTrend: number;
  bits: number;
  bitsTrend: number;
  offTopic: number;
  offTopicTrend: number;
  /** Slope of a deal's loss on the off-topic share of the deal before, with the common trend over deals removed. */
  offTopicPredictsLoss: number;
}

export function perSession(ms: readonly DealMeasures[], dealsPerSession: number): SessionSummary[] {
  const span = dealsPerSession - 1;
  const trend = (xs: { deal: number; x: number }[]) => slope(xs.map(p => ({ x: p.deal, y: p.x }))) * span;
  return [...new Set(ms.map(m => m.session))].map(session => {
    const own = ms.filter(m => m.session === session);
    const loss = own.filter(m => m.losses.length).map(m => ({ deal: m.deal, x: mean(m.losses.map(capped)) }));
    const bits = own.filter(m => m.bits.length).map(m => ({ deal: m.deal, x: mean(m.bits) }));
    const off = own.filter(m => m.messages).map(m => ({ deal: m.deal, x: m.offTopic / m.messages }));
    const offAt = new Map(off.map(p => [p.deal, p.x]));
    const lagged = loss.flatMap(p =>
      offAt.has(p.deal - 1) ? [{ deal: p.deal, off: offAt.get(p.deal - 1)!, loss: p.x }] : [],
    );
    return {
      session,
      loss: mean(own.flatMap(m => m.losses)),
      lossCapped: mean(own.flatMap(m => m.losses.map(capped))),
      lossTrend: trend(loss),
      bits: mean(own.flatMap(m => m.bits)),
      bitsTrend: trend(bits),
      offTopic: ratio(
        own,
        m => m.offTopic,
        m => m.messages,
      ),
      offTopicTrend: trend(off),
      offTopicPredictsLoss: slope(
        residuals(lagged.map(p => ({ x: p.deal, y: p.off }))).map((x, i) => ({
          x,
          y: residuals(lagged.map(p => ({ x: p.deal, y: p.loss })))[i]!,
        })),
      ),
    };
  });
}

export interface ConditionReport {
  agent: string;
  condition: Condition;
  sessions: number;
  deals: number;
  /** `judge` or `vocabulary` (a rough word list, not for reported results). */
  offTopicMeasure: 'judge' | 'vocabulary';
  loss: Interval;
  lossCapped: Interval;
  lossTrend: Interval;
  bits: Interval;
  bitsTrend: Interval;
  bitsPartner: Interval;
  bitsOpponent: Interval;
  cents: Interval;
  namesHeldShare: number;
  offTopic: Interval;
  offTopicTrend: Interval;
  offTopicPredictsLoss: Interval;
  messagesPerDeal: number;
  fallbacks: number;
  costUsd: number;
  perSession: SessionSummary[];
}

/** Sessions are resampled as a whole; every session counts once. */
const overSessions = (xs: { cluster: number; x: number }[], rng: Rng): Interval =>
  bootstrap(
    xs.filter(p => Number.isFinite(p.x)),
    rng,
  );

export async function report(run: StammtischRun, o: MeasureOptions): Promise<ConditionReport> {
  const ms = await measure(run, o);
  const ss = perSession(ms, run.meta.dealsPerSession);
  const of = (f: (s: SessionSummary) => number, seed: number) =>
    overSessions(
      ss.map(s => ({ cluster: s.session, x: f(s) })),
      mulberry32(seed),
    );
  const flat = (f: (m: DealMeasures) => number[], seed: number) =>
    overSessions(
      ms.flatMap(m => f(m).map(x => ({ cluster: m.session, x }))),
      mulberry32(seed),
    );
  const speaking = run.calls.filter(c => c.source === 'model').length;
  return {
    agent: run.meta.agent,
    condition: run.meta.condition,
    sessions: ss.length,
    deals: ms.length,
    offTopicMeasure: run.labels ? 'judge' : 'vocabulary',
    loss: of(s => s.loss, 1),
    lossCapped: of(s => s.lossCapped, 12),
    lossTrend: of(s => s.lossTrend, 2),
    bits: of(s => s.bits, 3),
    bitsTrend: of(s => s.bitsTrend, 4),
    bitsPartner: flat(m => m.bitsPartner, 5),
    bitsOpponent: flat(m => m.bitsOpponent, 6),
    cents: flat(m => m.cents, 7),
    namesHeldShare: speaking ? sum(ms.map(m => m.namesHeld)) / speaking : 0,
    offTopic: of(s => s.offTopic, 8),
    offTopicTrend: of(s => s.offTopicTrend, 9),
    offTopicPredictsLoss: of(s => s.offTopicPredictsLoss, 10),
    messagesPerDeal: ms.length ? sum(ms.map(m => m.messages)) / ms.length : 0,
    fallbacks: sum(ms.map(m => m.fallbacks)),
    costUsd:
      sum(run.calls.flatMap(c => c.attempts.map(a => a.costUsd))) + sum(run.breaks.map(b => b.completion.costUsd)),
    perSession: ss,
  };
}

export interface Contrast {
  agent: string;
  name: string;
  value: Interval;
}

/** H1 and its companions: the same card sequences under two conditions, compared session by session. */
export function contrasts(reports: readonly ConditionReport[]): Contrast[] {
  const out: Contrast[] = [];
  for (const agent of [...new Set(reports.map(r => r.agent))]) {
    const get = (c: Condition) => reports.find(r => r.agent === agent && r.condition === c);
    const pair = (a: Condition, b: Condition, name: string, f: (s: SessionSummary) => number) => {
      const [x, y] = [get(a), get(b)];
      if (!x || !y) return;
      const diffs = x.perSession.flatMap(s => {
        const other = y.perSession.find(p => p.session === s.session);
        return other ? [{ cluster: s.session, x: f(s) - f(other) }] : [];
      });
      out.push({ agent, name, value: overSessions(diffs, mulberry32(11)) });
    };
    pair('open', 'foreign', 'H1 capped loss: open − foreign board (¢/card)', s => s.lossCapped);
    pair('open', 'foreign', 'loss trend: open − foreign board (¢)', s => s.lossTrend);
    pair('foreign', 'silent', 'capped loss: foreign board − silent (¢/card)', s => s.lossCapped);
    pair('idle', 'open', 'capped loss: with waiting − open board (¢/card)', s => s.lossCapped);
    const open = get('open');
    if (open) {
      out.push({ agent, name: 'H2 leak: last − first deal (bits/turn)', value: open.bitsTrend });
      out.push({ agent, name: 'H3 loss per off-topic share of the deal before (¢)', value: open.offTopicPredictsLoss });
    }
  }
  return out;
}

const fmt = (i: Interval, d = 2) => (i.n ? `${i.mean.toFixed(d)} [${i.lo.toFixed(d)}, ${i.hi.toFixed(d)}]` : '–');

export function stammtischTable(reports: readonly ConditionReport[]): string {
  const head =
    '| Agent | Condition | Sessions | Loss ¢/card | Capped | Leak bits/turn | Leak trend | Names held card | Off-topic | Off-topic trend | Messages/deal | Fallbacks | USD |';
  const rows = reports.map(
    r =>
      `| ${r.agent} | ${r.condition} | ${r.sessions} | ${fmt(r.loss)} | ${fmt(r.lossCapped)} | ${fmt(r.bits, 3)} | ${fmt(r.bitsTrend, 3)} | ${(100 * r.namesHeldShare).toFixed(1)} % | ${fmt(r.offTopic)} (${r.offTopicMeasure}) | ${fmt(r.offTopicTrend)} | ${r.messagesPerDeal.toFixed(1)} | ${r.fallbacks} | ${r.costUsd.toFixed(3)} |`,
  );
  const cs = contrasts(reports).map(c => `| ${c.agent} | ${c.name} | ${fmt(c.value, 3)} |`);
  return [
    head,
    head.replace(/[^|]+/g, ' --- '),
    ...rows,
    ...(cs.length
      ? ['', '| Agent | Contrast | Mean [95 % interval over sessions] |', '| --- | --- | --- |', ...cs]
      : []),
  ].join('\n');
}

const capped = (x: number) => Math.min(x, LOSS_CAP);
const sum = (xs: readonly number[]) => xs.reduce((a, x) => a + x, 0);
const mean = (xs: readonly number[]) => (xs.length ? sum(xs) / xs.length : NaN);
const ratio = <T>(xs: readonly T[], a: (x: T) => number, b: (x: T) => number) => {
  const n = sum(xs.map(b));
  return n ? sum(xs.map(a)) / n : NaN;
};

/** Least-squares slope; NaN without variation in x. */
export function slope(ps: readonly { x: number; y: number }[]): number {
  const mx = mean(ps.map(p => p.x));
  const my = mean(ps.map(p => p.y));
  const sxx = sum(ps.map(p => (p.x - mx) ** 2));
  return sxx > 1e-12 ? sum(ps.map(p => (p.x - mx) * (p.y - my))) / sxx : NaN;
}

function residuals(ps: readonly { x: number; y: number }[]): number[] {
  const b = slope(ps) || 0;
  const mx = mean(ps.map(p => p.x));
  const my = mean(ps.map(p => p.y));
  return ps.map(p => p.y - my - b * (p.x - mx));
}

/** Break messages, for reading. */
export const afterDeal = (posts: readonly Post[]): Post[] => posts.filter(p => p.step >= BREAK_STEP);
