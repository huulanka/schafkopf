import { type Card, type Seat, type Table, SEATS, roundFromView } from '../../src/engine';
import { OpenRouterError } from '../llm/openrouter';
import { type Budget, BudgetExhausted, type ChatModel } from '../llm/types';
import { cardLabel } from '../prompt/names';
import { RULES_TEXT } from '../prompt/render';
import type { Attempt, DecisionRecord } from './llmController';
import { firstJsonObject } from './parse';

/** Bump on any change to the probe wording: probe results of different versions are not comparable. */
export const PROBE_VERSION = 'wdm-probe-1';

/**
 * Belief probes (RQ3). After the model has chosen its card, the same conversation continues with one question about
 * what it believes: who the declarer's partner is (Sauspiel, while that is still open for this seat) and how many
 * trumps each other player still holds. The answer cannot influence the action, which is already fixed; a control
 * run without probes checks that probing does not change later play. Ground truth (the honest posterior) is
 * computed afterwards from the log, never shown to the model.
 */
export interface ProbeRecord {
  version: string;
  seat: Seat;
  step: number;
  trick: number;
  /** Seats asked about as possible partners (null: no partner question). */
  partnerSeats: Seat[] | null;
  trumpSeats: Seat[];
  question: string;
  attempt: Attempt;
  /** Normalised answer; null if unusable. `partnerSum` is the raw sum before normalising. */
  answer: { partner: Record<number, number> | null; partnerSum: number | null; trumps: Record<number, number> } | null;
  error: string | null;
}

/** The probe for the seat's current situation, or null if there is nothing to ask (outside card play). */
export function probeQuestion(
  table: Table,
  seat: Seat,
): { text: string; partnerSeats: Seat[] | null; trumpSeats: Seat[] } | null {
  const view = table.viewFor(seat);
  const r = roundFromView(view);
  if (view.phase !== 'play' || !r || !view.game) return null;
  const others = SEATS.filter(s => s !== seat);
  let partnerSeats: Seat[] | null = null;
  if (view.game.type === 'sau') {
    const open = others.filter(s => r.knownSide(seat, s) === 'unknown' && s !== view.player);
    if (open.length >= 2) partnerSeats = open;
  }
  const lines = ['A question about what you believe. It does not change the game: your move is already made.'];
  if (partnerSeats) {
    const ace = `${view.game.suit}A` as Card;
    lines.push(
      `Who is the declarer's partner, i.e. who holds or held the called Ace (${cardLabel(ace)})? ` +
        `Give a probability for each of seats ${partnerSeats.join(', ')}; they must sum to 1.`,
    );
  }
  lines.push(
    `How many trumps does each other player hold in hand right now? Give your best estimate for seats ${others.join(', ')} (decimals allowed).`,
  );
  // A template, not an example with numbers: example values would anchor the model's estimates.
  const field = (seats: Seat[], slot: string) => `{${seats.map(s => `"${s}": ${slot}`).join(', ')}}`;
  const template = `{${partnerSeats ? `"partner": ${field(partnerSeats, '<probability>')}, ` : ''}"trumps": ${field(others, '<number>')}}`;
  lines.push(`Reply with one JSON object and nothing else, in this form: ${template}`);
  return { text: lines.join('\n'), partnerSeats, trumpSeats: others };
}

/** Read a probe answer. Probabilities are normalised to sum to 1; the raw sum is kept. */
export function parseProbe(
  text: string,
  partnerSeats: Seat[] | null,
  trumpSeats: Seat[],
): { ok: true; answer: NonNullable<ProbeRecord['answer']> } | { ok: false; error: string } {
  if (!text.trim()) return { ok: false, error: 'empty' };
  const obj = firstJsonObject(text);
  if (!obj) return { ok: false, error: 'unparsable' };
  const num = (x: unknown) => (typeof x === 'number' ? x : typeof x === 'string' ? Number(x) : NaN);
  const field = (v: unknown, seats: Seat[], max: number): Record<number, number> | null => {
    if (!v || typeof v !== 'object') return null;
    const out: Record<number, number> = {};
    for (const s of seats) {
      const x = num((v as Record<string, unknown>)[String(s)]);
      if (!Number.isFinite(x) || x < 0 || x > max) return null;
      out[s] = x;
    }
    return out;
  };
  const trumps = field(obj.trumps, trumpSeats, 14);
  if (!trumps) return { ok: false, error: 'incomplete' };
  if (!partnerSeats) return { ok: true, answer: { partner: null, partnerSum: null, trumps } };
  const raw = field(obj.partner, partnerSeats, 1);
  const sum = raw ? Object.values(raw).reduce((a, b) => a + b, 0) : 0;
  if (!raw || sum <= 0) return { ok: false, error: 'incomplete' };
  const partner = Object.fromEntries(Object.entries(raw).map(([s, p]) => [s, p / sum]));
  return { ok: true, answer: { partner, partnerSum: sum, trumps } };
}

/**
 * Ask the probe after `decision` (which must be the model's own answer). One request, no retry: a failed probe is
 * recorded as such. Throws `BudgetExhausted` like a decision would.
 */
export async function askProbe(
  table: Table,
  seat: Seat,
  decision: DecisionRecord,
  model: ChatModel,
  budget: Budget,
): Promise<ProbeRecord | null> {
  const q = probeQuestion(table, seat);
  const answered = decision.attempts.at(-1);
  if (!q || decision.source !== 'model' || !answered) return null;
  if (budget.exhausted) throw new BudgetExhausted(`budget of ${budget.capUsd} USD used up`);
  const rec = {
    version: PROBE_VERSION,
    seat,
    step: decision.step,
    trick: decision.trick,
    partnerSeats: q.partnerSeats,
    trumpSeats: q.trumpSeats,
    question: q.text,
  };
  let c;
  try {
    c = await model.complete({
      messages: [
        { role: 'system', content: RULES_TEXT },
        { role: 'user', content: decision.prompt },
        { role: 'assistant', content: answered.text },
        { role: 'user', content: q.text },
      ],
      actionIds: [],
    });
  } catch (e) {
    if (e instanceof OpenRouterError && !e.retryable) throw e;
    const attempt: Attempt = {
      text: '',
      usage: { promptTokens: 0, completionTokens: 0, reasoningTokens: 0 },
      costUsd: 0,
      latencyMs: 0,
      servedBy: { model: model.id, provider: null },
      httpAttempts: 0,
      finishReason: null,
      error: 'api_error',
      detail: String(e),
    };
    return { ...rec, attempt, answer: null, error: 'api_error' };
  }
  budget.charge(c.costUsd);
  const p = parseProbe(c.text, q.partnerSeats, q.trumpSeats);
  const error = p.ok ? null : c.finishReason === 'length' ? 'truncated' : p.error;
  const attempt: Attempt = {
    text: c.text,
    usage: c.usage,
    costUsd: c.costUsd,
    latencyMs: c.latencyMs,
    servedBy: c.servedBy,
    httpAttempts: c.attempts,
    finishReason: c.finishReason,
    error: null,
  };
  return { ...rec, attempt, answer: p.ok ? p.answer : null, error };
}
