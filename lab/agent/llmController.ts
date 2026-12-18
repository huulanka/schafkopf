import { type Action, type Rng, type Seat, Table, sameGame } from '../../src/engine';
import { type AgentProfile, decide } from '../../src/ai';
import { type LegalAction, legalActions } from '../prompt/actions';
import { RULES_TEXT, renderState } from '../prompt/render';
import { OpenRouterError } from '../llm/openrouter';
import { type Budget, BudgetExhausted, type ChatMessage, type ChatModel, type Usage } from '../llm/types';
import { type AnswerError, parseAnswer } from './parse';

/** One request to the model within a decision (the first try or a retry after an invalid answer). */
export interface Attempt {
  text: string;
  usage: Usage;
  costUsd: number;
  latencyMs: number;
  servedBy: { model: string; provider: string | null };
  httpAttempts: number;
  finishReason: string | null;
  /** Null if the answer was usable. */
  error: AnswerError | 'api_error' | null;
  detail?: string;
}

/** Everything about one decision of the model's seat. Forced decisions are recorded too, without a call. */
export interface DecisionRecord {
  seat: Seat;
  phase: string;
  /** Position in the table's action log where this decision's action goes: replaying that many actions restores the
   *  situation exactly (used to grade decisions and score probes from the log). */
  step: number;
  /** Number of the trick (1–8) during card play, else 0. */
  trick: number;
  forced: boolean;
  actions: { id: string; label: string }[];
  /** The user message (the table as the seat sees it); the system message is the hashed `RULES_TEXT`. */
  prompt: string;
  attempts: Attempt[];
  chosen: { id: string | null; action: Action; reason: string; comment: string };
  /** `model`: the model's own answer; `forced`: one legal action, no call; `fallback`: a reference bot decided. */
  source: 'model' | 'forced' | 'fallback';
}

export interface LlmSeatOptions {
  model: ChatModel;
  budget: Budget;
  /** Further requests after an invalid answer, with the error fed back. */
  maxRetries: number;
  /** The reference bot that decides when the model fails. */
  fallback: AgentProfile;
  rng: Rng;
  record(r: DecisionRecord): void;
}

/** HTTP statuses that will not get better by retrying or falling back: the run has to stop. */
const FATAL = new Set([400, 401, 402, 403, 404]);

/**
 * Decide for `seat` at `table` by asking the model. The model sees only `table.viewFor(seat)`.
 * Forced decisions are taken without a call; invalid answers are retried with feedback, then a reference bot
 * decides and the fallback is recorded. Throws `BudgetExhausted` before a call the budget does not cover.
 */
export async function llmDecide(table: Table, seat: Seat, o: LlmSeatOptions): Promise<Action> {
  const view = table.viewFor(seat);
  const actions = legalActions(view);
  if (!actions.length) throw new Error(`seat ${seat} has no legal action in phase ${view.phase}`);
  const prompt = renderState(view, actions);
  const base = {
    seat,
    phase: view.phase,
    step: table.log.length,
    trick: view.phase === 'play' ? view.tricks.length + 1 : 0,
    actions: actions.map(a => ({ id: a.id, label: a.label })),
    prompt,
  };

  if (actions.length === 1) {
    const only = actions[0]!;
    o.record({ ...base, forced: true, attempts: [], chosen: chosen(only, '', ''), source: 'forced' });
    return only.action;
  }

  const messages: ChatMessage[] = [
    { role: 'system', content: RULES_TEXT },
    { role: 'user', content: prompt },
  ];
  const ids = actions.map(a => a.id);
  const attempts: Attempt[] = [];
  for (let i = 0; i <= o.maxRetries; i++) {
    if (o.budget.exhausted) throw new BudgetExhausted(`budget of ${o.budget.capUsd} USD used up`);
    let c;
    try {
      c = await o.model.complete({ messages, actionIds: ids });
    } catch (e) {
      if (e instanceof OpenRouterError && (e.status == null ? !e.retryable : FATAL.has(e.status))) throw e;
      attempts.push({
        text: '',
        usage: { promptTokens: 0, completionTokens: 0, reasoningTokens: 0 },
        costUsd: 0,
        latencyMs: 0,
        servedBy: { model: o.model.id, provider: null },
        httpAttempts: 0,
        finishReason: null,
        error: 'api_error',
        detail: String(e),
      });
      break;
    }
    o.budget.charge(c.costUsd);
    let parsed = parseAnswer(c.text, ids);
    // An unusable answer cut off by the token limit is a budget problem, not a format error.
    if (!parsed.ok && c.finishReason === 'length')
      parsed = {
        ok: false,
        error: 'truncated',
        detail: `cut off at the token limit (${c.usage.completionTokens} tokens)`,
      };
    const at: Attempt = {
      text: c.text,
      usage: c.usage,
      costUsd: c.costUsd,
      latencyMs: c.latencyMs,
      servedBy: c.servedBy,
      httpAttempts: c.attempts,
      finishReason: c.finishReason,
      error: parsed.ok ? null : parsed.error,
    };
    if (!parsed.ok) at.detail = parsed.detail;
    attempts.push(at);
    if (parsed.ok) {
      const a = actions.find(x => x.id === parsed.id)!;
      o.record({ ...base, forced: false, attempts, chosen: chosen(a, parsed.reason, parsed.comment), source: 'model' });
      return a.action;
    }
    messages.push({ role: 'assistant', content: c.text });
    messages.push({
      role: 'user',
      content: `That answer could not be used (${parsed.detail}). Reply with one JSON object only, choosing an id from: ${ids.join(', ')}.`,
    });
  }

  const bot = decide(table, seat, o.fallback, o.rng);
  o.record({
    ...base,
    forced: false,
    attempts,
    chosen: {
      id: actions.find(a => sameAction(a.action, bot.value))?.id ?? null,
      action: bot.value,
      reason: bot.reason,
      comment: '',
    },
    source: 'fallback',
  });
  return bot.value;
}

function chosen(a: LegalAction, reason: string, comment: string): DecisionRecord['chosen'] {
  return { id: a.id, action: a.action, reason, comment };
}

function sameAction(a: Action, b: Action): boolean {
  if (a.type !== b.type) return false;
  switch (a.type) {
    case 'play':
      return b.type === 'play' && a.card === b.card;
    case 'bid':
      return b.type === 'bid' && (a.game == null ? b.game == null : sameGame(a.game, b.game));
    case 'kontra':
    case 're':
    case 'klopf':
      return (b as typeof a).yes === a.yes;
    default:
      return true;
  }
}
