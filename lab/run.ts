import {
  type Action,
  type Rng,
  type Seat,
  type Settlement,
  type TableSave,
  SEATS,
  Table,
  driveDeal,
  mulberry32,
} from '../src/engine';
import { type AgentProfile, decide } from '../src/ai';
import { type DecisionRecord, llmDecide } from './agent/llmController';
import { type Budget, BudgetExhausted, type ChatModel } from './llm/types';
import { legalActions } from './prompt/actions';
import { LAB_RULES, LAB_TARIF } from './rules';

/** The reference bots at the table and the fallback for failed answers. */
export const REFERENCE: AgentProfile = { strength: 'profi', aggr: 0 };

export type Variant = 'model' | 'random' | 'reference';

export interface DealResult {
  variant: Variant;
  deal: number;
  seed: number;
  /** The seat of the agent under test; the other three are reference bots. */
  seat: Seat;
  save: TableSave;
  /** Everybody passed: no game, nothing paid. */
  thrownIn: boolean;
  settlement: Settlement | null;
  /** Money won or lost by the agent's seat, in cents. */
  delta: number;
}

export interface SpikeOptions {
  model: ChatModel;
  deals: number;
  seed: number;
  budget: Budget;
  maxRetries: number;
  onDecision(deal: number, r: DecisionRecord): void;
  onDeal(r: DealResult): void;
}

export interface SpikeOutcome {
  results: DealResult[];
  decisions: { deal: number; record: DecisionRecord }[];
  /** The run stopped early because the budget was used up. */
  budgetExhausted: boolean;
}

/** One shuffle seed per deal, derived from the run seed: the same run seed always gives the same deals. */
export function dealSeeds(seed: number, n: number): number[] {
  const rng = mulberry32(seed);
  return Array.from({ length: n }, () => Math.floor(rng() * 2 ** 32));
}

/**
 * Play one deal: the agent in `seat`, reference bots elsewhere. `agent` decides for the agent's seat.
 * The bots' random generator depends only on the deal seed, so variants of the same deal start alike.
 */
export async function playDeal(
  variant: Variant,
  deal: number,
  seed: number,
  seat: Seat,
  agent: (table: Table, rng: Rng) => Promise<Action>,
): Promise<DealResult> {
  const table = new Table({ rules: LAB_RULES, tarif: LAB_TARIF, seed, dealer: 3 });
  const rng = mulberry32(seed ^ 0x9e3779b9);
  await driveDeal(table, async s => (s === seat ? agent(table, rng) : decide(table, s, REFERENCE, rng).value), {
    show: async () => {},
  });
  const settlement = table.last;
  return {
    variant,
    deal,
    seed,
    seat,
    save: table.save(),
    thrownIn: settlement == null,
    settlement,
    delta: settlement ? settlement.deltas[seat]! : 0,
  };
}

/**
 * The stage 0 spike: `deals` deals with the model in a rotating seat against three reference bots. The same deals
 * are also played with a random legal player and with a reference bot in that seat (both free), as floor and
 * yardstick. Stops cleanly when the budget is used up: the unfinished deal is dropped.
 */
export async function runSpike(o: SpikeOptions): Promise<SpikeOutcome> {
  const seeds = dealSeeds(o.seed, o.deals);
  const results: DealResult[] = [];
  const decisions: SpikeOutcome['decisions'] = [];
  let budgetExhausted = false;
  for (let d = 0; d < seeds.length; d++) {
    const seed = seeds[d]!;
    const seat = SEATS[d % 4]!;
    const pending: SpikeOutcome['decisions'] = [];
    let modelResult: DealResult;
    try {
      modelResult = await playDeal('model', d, seed, seat, (table, rng) =>
        llmDecide(table, seat, {
          model: o.model,
          budget: o.budget,
          maxRetries: o.maxRetries,
          fallback: REFERENCE,
          rng,
          record: r => pending.push({ deal: d, record: r }),
        }),
      );
    } catch (e) {
      if (e instanceof BudgetExhausted) {
        budgetExhausted = true;
        break;
      }
      throw e;
    }
    for (const x of pending) {
      decisions.push(x);
      o.onDecision(x.deal, x.record);
    }
    const pick = mulberry32(seed ^ 0x2545f491);
    const baselines = [
      await playDeal('random', d, seed, seat, async table => {
        const acts = legalActions(table.viewFor(seat));
        return acts[Math.floor(pick() * acts.length)]!.action;
      }),
      await playDeal('reference', d, seed, seat, async (table, rng) => decide(table, seat, REFERENCE, rng).value),
    ];
    for (const r of [modelResult, ...baselines]) {
      verifyReplay(r);
      results.push(r);
      o.onDeal(r);
    }
  }
  return { results, decisions, budgetExhausted };
}

/** Every logged deal must replay to the same settlement from its seed and action log alone. */
export function verifyReplay(r: DealResult): void {
  const again = Table.load(r.save).last;
  const a = JSON.stringify(again?.deltas ?? null);
  const b = JSON.stringify(r.settlement?.deltas ?? null);
  if (a !== b) throw new Error(`replay of deal ${r.deal} (${r.variant}) differs: ${a} vs ${b}`);
}
