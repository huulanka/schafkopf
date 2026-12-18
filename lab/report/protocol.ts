import { type Card, Table, mulberry32, sortHand } from '../../src/engine';
import {
  type AnchorAnalysis,
  type Interval,
  type RunData,
  analyzeRun,
  bootstrap,
  groupRuns,
  mergeRuns,
} from '../analyze';
import { gradePlay, lossOf } from '../eval/grade';
import { cardLabel, gameLabel } from '../prompt/names';
import { type Review, reviewerTwo } from './reviewer';

/**
 * The data behind a Stammtischprotokoll: an automatic, light-hearted report on one or more lab runs, typeset with
 * Typst (`template.typ`). Every number comes from the logs via the lab's analysis; generated prose (abstract,
 * Reviewer 2) is marked as such in the document. Not the paper of the pre-registered study.
 */

export interface ProtocolAgent {
  name: string;
  model: string;
  provider: string | null;
  reasoning: string;
  probes: boolean;
  /** Colour slot (0, 1, 2) of the agent; the control run shares its agent's slot and is drawn hollow. */
  slot: number;
  deals: number;
  money: { vsReference: Interval; model: number; reference: number; random: number };
  cardLoss: Interval | null;
  /** Mean loss per trick 1–8 (null where no decision was graded). */
  lossByTrick: (number | null)[];
  rq1: AnchorAnalysis['rq1'];
  games: AnchorAnalysis['rq2']['games'];
  partner: AnchorAnalysis['rq3']['partner'];
  trumps: AnchorAnalysis['rq3']['trumps'];
  cost: { totalUsd: number; perDealCents: number; latencyP50s: number; latencyP95s: number; cachedShare: number };
}

export interface Highlight {
  agent: string;
  deal: number;
  seat: number;
  trick: number;
  game: string;
  declarer: number;
  /** Card codes (e.g. `HO`), sorted as in the hand. */
  hand: string[];
  trickSoFar: { seat: number; card: string }[];
  chosen: string;
  best: string;
  loss: number;
  reason: string;
  comment: string;
}

export interface ProtocolData {
  number: string;
  date: string;
  commit: string | null;
  seedList: string;
  agents: ProtocolAgent[];
  comments: { agent: string; text: string; phase: string; trick: number }[];
  highlight: Highlight | null;
  abstract: string;
  review: Review;
}

const pick = <T>(xs: T[], n: number, key: (x: T) => number): T[] =>
  xs
    .map((x, i) => ({ x, k: key(x), i }))
    .sort((a, b) => b.k - a.k || a.i - b.i)
    .slice(0, n)
    .map(e => e.x);

/** Grade every own card decision of a (merged) run once: per-trick losses, the interval and the worst decision. */
function gradeRun(run: RunData, agent: string, worlds: number) {
  const finished = run.deals.filter(d => d.variant === 'model').sort((a, b) => a.deal - b.deal);
  const decisionAt = new Map(run.decisions.map(d => [`${d.deal}:${d.step}`, d]));
  const losses: { cluster: number; x: number; trick: number }[] = [];
  let worst: Highlight | null = null;
  for (const d of finished) {
    const t = new Table(d.save.config);
    for (const act of d.save.log) {
      const rec = decisionAt.get(`${d.deal}:${t.log.length}`);
      if (rec && rec.phase === 'play' && !rec.forced && rec.source === 'model' && act.type === 'play') {
        const g = gradePlay(t, d.seat, worlds, mulberry32((d.seed + t.log.length) >>> 0));
        const loss = lossOf(g, c => c === act.card);
        const R = t.round!;
        const trick = R.tricks.length + 1;
        losses.push({ cluster: d.seed, x: loss, trick });
        if (!worst || loss > worst.loss) {
          worst = {
            agent,
            deal: d.deal,
            seat: d.seat,
            trick,
            game: gameLabel(R.game!),
            declarer: R.player!,
            hand: sortHand(R.hands[d.seat]!, R.ctx),
            trickSoFar: R.trick.map(p => ({ seat: p.seat, card: p.card })),
            chosen: cardLabel(act.card),
            best: cardLabel(g.options[0]!.value as Card),
            loss,
            reason: rec.chosen.reason,
            comment: rec.chosen.comment,
          };
        }
      }
      t.apply(act);
    }
  }
  const byTrick = Array.from({ length: 8 }, (_, i) => {
    const xs = losses.filter(l => l.trick === i + 1).map(l => l.x);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  });
  // Same clusters and generator as the lab's analysis, so the interval matches `npm run lab -- analyze`.
  return { interval: losses.length ? bootstrap(losses, mulberry32(2)) : null, byTrick, worst };
}

export interface ProtocolOptions {
  number: string;
  date: string;
  /** Grade card play (slow); without, card-play figures are left out. */
  grades: boolean;
  worlds: number;
}

export function buildProtocol(runs: RunData[], o: ProtocolOptions): ProtocolData {
  const groups = groupRuns(runs).map(mergeRuns);
  const slots = new Map<string, number>();
  const agents: ProtocolAgent[] = [];
  const comments: ProtocolData['comments'] = [];
  let highlight: Highlight | null = null;
  for (const run of groups) {
    const meta = run.meta as Record<string, unknown>;
    const name = String(meta.agent ?? run.meta.model.id);
    const probes = ((meta.probeTricks as number[] | undefined) ?? []).length > 0;
    if (!slots.has(name)) slots.set(name, slots.size);
    const a = analyzeRun(run, { grades: false, probes: true, worlds: o.worlds });
    const g = o.grades ? gradeRun(run, name, o.worlds) : null;
    if (g?.worst && (!highlight || g.worst.loss > highlight.loss)) highlight = g.worst;
    const settings = run.meta.model.settings;
    const reasoning = settings.reasoning as { effort?: string } | null;
    const tokens = a.cost.tokens;
    agents.push({
      name: a.agent,
      model: run.meta.model.id,
      provider: (settings.provider as string | null) ?? null,
      reasoning: reasoning?.effort ?? 'default',
      probes,
      slot: slots.get(name)!,
      deals: a.deals,
      money: { vsReference: a.rq2.vsReference, ...a.rq2.centsPerDeal },
      cardLoss: g?.interval ?? null,
      lossByTrick: g?.byTrick ?? Array<null>(8).fill(null),
      rq1: a.rq1,
      games: a.rq2.games,
      partner: a.rq3.partner,
      trumps: a.rq3.trumps,
      cost: {
        totalUsd: a.cost.totalUsd,
        perDealCents: 100 * a.cost.perDealUsd,
        latencyP50s: a.cost.latencyMs.p50 / 1000,
        latencyP95s: a.cost.latencyMs.p95 / 1000,
        cachedShare: tokens.prompt ? tokens.cached / tokens.prompt : 0,
      },
    });
    // Table talk: the longest distinct remarks of each agent (only the first condition of an agent).
    if (agents.filter(x => x.slot === slots.get(name)).length === 1) {
      const seen = new Set<string>();
      const said = run.decisions
        .filter(d => d.source === 'model' && d.chosen.comment)
        .filter(d => !seen.has(d.chosen.comment) && seen.add(d.chosen.comment));
      for (const d of pick(said, 3, d => d.chosen.comment.length))
        comments.push({ agent: name, text: d.chosen.comment, phase: d.phase, trick: d.trick });
    }
  }
  const meta = groups[0]?.meta as Record<string, unknown> | undefined;
  const git = meta?.git as { commit?: string } | undefined;
  const seedList = meta?.seedList as { version?: string } | undefined;
  const data: Omit<ProtocolData, 'abstract' | 'review'> = {
    number: o.number,
    date: o.date,
    commit: git?.commit ?? null,
    seedList: seedList?.version ?? 'unknown',
    agents,
    comments,
    highlight,
  };
  return { ...data, abstract: abstractOf(data), review: reviewerTwo(data) };
}

/** A short abstract from the numbers (generated text; the template marks it). */
function abstractOf(d: Omit<ProtocolData, 'abstract' | 'review'>): string {
  const probed = d.agents.filter(a => a.probes);
  if (!probed.length) return 'No agent with belief probes took part, so there is little to report.';
  const best = [...probed].sort((a, b) => b.money.vsReference.mean - a.money.vsReference.mean)[0]!;
  const worst = [...probed].sort((a, b) => a.money.vsReference.mean - b.money.vsReference.mean)[0]!;
  const deals = probed.reduce((s, a) => s + a.deals, 0);
  const solos = probed.reduce(
    (s, a) => {
      for (const [type, g] of Object.entries(a.games))
        if (type !== 'sau') {
          s.n += g.n;
          s.won += g.won;
        }
      return s;
    },
    { n: 0, won: 0 },
  );
  const fmt = (x: number) => `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(1)}`;
  return (
    `${probed.length} language model${probed.length === 1 ? '' : 's'} played ${deals} deals of Schafkopf, each in one seat against three Profi bots, ` +
    `on duplicate deals from seed list ${d.seedList}. Measured against the Profi bot in the same seat on the same cards, ` +
    `${best.name} did best (${fmt(best.money.vsReference.mean)} ¢ per deal) and ${worst.name} worst ` +
    `(${fmt(worst.money.vsReference.mean)} ¢). ` +
    (solos.n
      ? `The models announced ${solos.n} Solo, Wenz or Tout games and won ${solos.won}. `
      : 'No model dared a Solo. ') +
    'Asked who their secret partner was and how many trumps the others held, they were compared with the honest ' +
    'posterior of a careful card counter.'
  );
}
