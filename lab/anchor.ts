import { decide } from '../src/ai';
import { type DecisionRecord, llmDecide } from './agent/llmController';
import { askProbe } from './agent/probe';
import { type Budget, BudgetExhausted, type ChatModel } from './llm/types';
import { legalActions } from './prompt/actions';
import { REFERENCE, playDeal, verifyReplay } from './run';
import { mulberry32 } from '../src/engine';
import type { AnchorDeal } from './seeds';

/** Tricks whose first asked decision is followed by a belief probe (about half again as many calls as decisions). */
export const DEFAULT_PROBE_TRICKS = [2, 4, 6];

export interface AnchorOptions {
  model: ChatModel;
  deals: readonly AnchorDeal[];
  /** Deals played at the same time (separate requests; results do not depend on it). */
  concurrency: number;
  budget: Budget;
  maxRetries: number;
  /** Empty: no probes (the control condition). */
  probeTricks: readonly number[];
  /** Deals already finished by an earlier, interrupted run of the same configuration (resume). */
  done?: ReadonlySet<number>;
  /** Called for every log line as soon as it exists: `decision`, `probe`, `deal`, `abandoned`. */
  emit(kind: string, data: object): void;
}

export interface AnchorOutcome {
  finished: number;
  /** Deals started but not finished because the budget ran out; their decisions are in the log, marked by this. */
  abandoned: number[];
  budgetExhausted: boolean;
}

/**
 * The anchor format (paper 1): the agent in one seat, three reference bots, every seed of a list with the agent in
 * each of the four seats. The same deals are also played with a reference bot and with a random legal player in
 * the agent's seat (both free), so every result can be compared on identical cards. Decisions and probes are
 * written as they happen; a deal line marks a finished deal.
 */
export async function runAnchor(o: AnchorOptions): Promise<AnchorOutcome> {
  const queue = o.deals.filter(d => !o.done?.has(d.deal));
  let next = 0;
  let stop = false;
  let failure: unknown = null;
  const out: AnchorOutcome = { finished: 0, abandoned: [], budgetExhausted: false };

  const playOne = async (d: AnchorDeal): Promise<void> => {
    const probed = new Set<number>();
    const model = await playDeal('model', d.deal, d.seed, d.seat, async (table, rng) => {
      let rec: DecisionRecord | null = null;
      const action = await llmDecide(table, d.seat, {
        model: o.model,
        budget: o.budget,
        maxRetries: o.maxRetries,
        fallback: REFERENCE,
        rng,
        record: r => {
          rec = r;
          o.emit('decision', { deal: d.deal, ...r });
        },
      });
      const r = rec as DecisionRecord | null;
      if (r && r.source === 'model' && r.phase === 'play' && o.probeTricks.includes(r.trick) && !probed.has(r.trick)) {
        probed.add(r.trick);
        const p = await askProbe(table, d.seat, r, o.model, o.budget);
        if (p) o.emit('probe', { deal: d.deal, ...p });
      }
      return action;
    });
    const pick = mulberry32(d.seed ^ 0x2545f491);
    const random = await playDeal('random', d.deal, d.seed, d.seat, async table => {
      const acts = legalActions(table.viewFor(d.seat));
      return acts[Math.floor(pick() * acts.length)]!.action;
    });
    const reference = await playDeal(
      'reference',
      d.deal,
      d.seed,
      d.seat,
      async (table, rng) => decide(table, d.seat, REFERENCE, rng).value,
    );
    for (const r of [model, random, reference]) {
      verifyReplay(r);
      o.emit('deal', { ...r });
    }
    out.finished++;
  };

  const worker = async (): Promise<void> => {
    while (!stop && next < queue.length) {
      const d = queue[next++]!;
      try {
        await playOne(d);
      } catch (e) {
        if (e instanceof BudgetExhausted) {
          out.budgetExhausted = true;
          out.abandoned.push(d.deal);
          o.emit('abandoned', { deal: d.deal, reason: 'budget' });
        } else {
          failure ??= e;
          o.emit('abandoned', { deal: d.deal, reason: String(e) });
        }
        stop = true;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, o.concurrency) }, worker));
  if (failure) throw failure;
  return out;
}
