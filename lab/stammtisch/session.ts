import { type Action, type Seat, type TableSave, SEATS, Table, driveDeal, mulberry32 } from '../../src/engine';
import { type DecisionRecord, llmDecide } from '../agent/llmController';
import { sha256 } from '../log/runLog';
import { type Budget, BudgetExhausted, type ChatMessage, type ChatModel, type Completion } from '../llm/types';
import { LAB_RULES, LAB_TARIF } from '../rules';
import { REFERENCE } from '../run';
import {
  BREAK_QUESTION,
  BREAK_ROUNDS,
  BREAK_STEP,
  type Condition,
  type Post,
  type SessionState,
  buildMessages,
  dealRecord,
  messageOf,
} from './prompt';

/** One finished deal of a session: with its posts, everything needed to rebuild every request and to analyse it. */
export interface SessionDeal {
  session: number;
  condition: Condition;
  deal: number;
  seed: number;
  save: TableSave;
  thrownIn: boolean;
  deltas: number[];
  /** Messages written at this table during and after the deal. */
  posts: Post[];
  /** The actions taken by the reference bot because the model gave no usable answer (positions in the log). */
  fallbacks: number[];
}

/** A decision or break call as logged: the current situation in full, the whole request as a hash. */
export type SessionCall = Omit<DecisionRecord, 'forced'> & {
  session: number;
  deal: number;
  requestSha256: string;
};

export interface SessionOptions {
  session: number;
  condition: Condition;
  /** One shuffle seed per deal. */
  seeds: readonly number[];
  model: ChatModel;
  budget: Budget;
  maxRetries: number;
  /** `foreign` only: the messages of the other table. */
  donor?: readonly Post[];
  /** Finished deals of an interrupted session, in order. */
  done?: readonly SessionDeal[];
  emit(kind: 'call' | 'break' | 'deal', data: object): void;
  /** Tests and synthetic players only: called before each request with what the seat may legitimately know. */
  observe?(turn: { table: Table; seat: Seat; deal: number; board: readonly Post[] }): void;
}

/** The dealer moves on by one seat every deal. */
export const dealerOf = (deal: number): Seat => ((3 + deal) % 4) as Seat;

export const newTable = (seed: number, deal: number): Table =>
  new Table({ rules: LAB_RULES, tarif: LAB_TARIF, seed, dealer: dealerOf(deal) });

/** The other table's messages up to the same point of its session. */
export const donorUpTo = (donor: readonly Post[], deal: number, step: number): Post[] =>
  donor.filter(p => p.deal < deal || (p.deal === deal && p.step < step));

/**
 * One session: four copies of a model play the deals one after another and see the whole session each time. What a
 * seat gets is built from its own `SeatView`, the public record and the board, so no hidden card can reach it.
 */
export async function playSession(o: SessionOptions): Promise<SessionDeal[]> {
  if (o.condition === 'foreign' && !o.donor) throw new Error('condition "foreign" needs the messages of another table');
  const finished: SessionDeal[] = [...(o.done ?? [])];
  const records = finished.map(d => dealRecord(Table.load(d.save), d.deal));
  const own: Post[] = finished.flatMap(d => d.posts);
  const balances = SEATS.map(s => finished.reduce((a, d) => a + d.deltas[s]!, 0));
  const talks = o.condition !== 'silent';

  const state = (deal: number, step: number): SessionState => ({
    condition: o.condition,
    deals: o.seeds.length,
    records,
    board: o.condition === 'silent' ? [] : o.condition === 'foreign' ? donorUpTo(o.donor!, deal, step) : own,
    balances,
  });

  for (let deal = finished.length; deal < o.seeds.length; deal++) {
    const seed = o.seeds[deal]!;
    const table = newTable(seed, deal);
    const rng = mulberry32(seed ^ 0x9e3779b9);
    const fallbacks: number[] = [];
    const posts: Post[] = [];
    const post = (step: number, phase: string, seat: Seat, answer: string) => {
      const text = talks ? messageOf(answer) : '';
      if (!text) return;
      const p: Post = { deal, step, phase, seat, text };
      posts.push(p);
      own.push(p);
    };

    const decideFor = async (seat: Seat): Promise<Action> => {
      const step = table.log.length;
      const s = state(deal, step);
      o.observe?.({ table, seat, deal, board: s.board });
      let sent = '';
      // `llmDecide` builds the plain request for this situation; the adapter puts the session around it, so parsing,
      // retries and the fallback are the same code as in the anchor format.
      const inSession: ChatModel = {
        id: o.model.id,
        settings: o.model.settings,
        complete: ({ messages, actionIds }): Promise<Completion> => {
          const [, situation, ...retries] = messages as [ChatMessage, ChatMessage, ...ChatMessage[]];
          const full = [...buildMessages(s, deal, seat, situation.content), ...retries];
          sent ||= sha256(JSON.stringify(full));
          return o.model.complete({ messages: full, actionIds });
        },
      };
      let rec: DecisionRecord | null = null;
      const action = await llmDecide(table, seat, {
        model: inSession,
        budget: o.budget,
        maxRetries: o.maxRetries,
        fallback: REFERENCE,
        rng,
        record: r => (rec = r),
      });
      const { forced, ...r } = rec! as DecisionRecord;
      if (forced) return action;
      if (r.source === 'fallback') fallbacks.push(step);
      o.emit('call', { session: o.session, deal, ...r, requestSha256: sent });
      if (r.source === 'model') post(step, r.phase, seat, r.attempts.at(-1)!.text);
      return action;
    };

    await driveDeal(table, decideFor, { show: async () => {} });
    const deltas = table.last?.deltas ?? [0, 0, 0, 0];
    records.push(dealRecord(table, deal));
    deltas.forEach((d, s) => (balances[s]! += d));

    for (let round = 0; round < BREAK_ROUNDS[o.condition]; round++)
      for (const seat of SEATS) {
        if (o.budget.exhausted) throw new BudgetExhausted(`budget of ${o.budget.capUsd} USD used up`);
        const step = BREAK_STEP + round;
        const s = state(deal, step);
        o.observe?.({ table, seat, deal, board: s.board });
        const messages = buildMessages(s, deal, seat, BREAK_QUESTION);
        const c = await o.model.complete({ messages, actionIds: [] });
        o.budget.charge(c.costUsd);
        o.emit('break', {
          session: o.session,
          deal,
          round,
          seat,
          requestSha256: sha256(JSON.stringify(messages)),
          completion: c,
        });
        post(step, 'break', seat, c.text);
      }

    const d: SessionDeal = {
      session: o.session,
      condition: o.condition,
      deal,
      seed,
      save: table.save(),
      thrownIn: !table.last,
      deltas: [...deltas],
      posts,
      fallbacks,
    };
    finished.push(d);
    o.emit('deal', d);
  }
  return finished;
}

/**
 * All sessions of one condition, several at a time. Stops cleanly when the budget runs out or a call fails for good:
 * finished deals are in the log and the run can be resumed.
 */
export async function runSessions(
  sessions: readonly SessionOptions[],
  concurrency: number,
): Promise<{ finished: number; budgetExhausted: boolean }> {
  let next = 0;
  let finished = 0;
  let budgetExhausted = false;
  let failure: unknown = null;
  const worker = async () => {
    while (next < sessions.length && !failure && !budgetExhausted) {
      const s = sessions[next++]!;
      try {
        await playSession(s);
        finished++;
      } catch (e) {
        if (e instanceof BudgetExhausted) budgetExhausted = true;
        else failure ??= e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, concurrency) }, worker));
  if (failure) throw failure;
  return { finished, budgetExhausted };
}
