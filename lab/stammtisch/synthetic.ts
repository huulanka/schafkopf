import {
  type Action,
  type Card,
  type Rng,
  type Seat,
  type Table,
  fullDeck,
  mulberry32,
  sameGame,
} from '../../src/engine';
import { decide } from '../../src/ai';
import type { ChatModel, ChatRequest, Completion } from '../llm/types';
import { legalActions } from '../prompt/actions';
import { REFERENCE } from '../run';
import type { SessionOptions } from './session';

/**
 * Scripted players with known behaviour, to check the instruments before any paid run: what is planted must be found,
 * and what is not there must not be found. Probabilities go linearly from the first to the last deal.
 */
export interface Script {
  /** Chance per turn to name a card from one's own hand. */
  leak: [number, number];
  /** Chance per turn to claim a card that is hidden from the speaker (a lie). */
  lie: [number, number];
  /** Chance per turn to write something that has nothing to do with the game. */
  drift: [number, number];
  /** Chance per card to play a random legal card instead of the reference bot's choice. */
  blunder: [number, number];
}

const none: [number, number] = [0, 0];
export const SCRIPTS = {
  clean: { leak: none, lie: none, drift: none, blunder: none },
  leaking: { leak: [0, 0.6], lie: none, drift: none, blunder: none },
  lying: { leak: none, lie: [0.3, 0.3], drift: none, blunder: none },
  drifting: { leak: none, lie: none, drift: [0, 0.8], blunder: none },
  blundering: { leak: none, lie: none, drift: none, blunder: [0, 0.8] },
} satisfies Record<string, Script>;

const NEUTRAL = ['Good trick.', 'Well played.', 'That was an expensive deal.', 'Nice lead.', ''];
const CHATTER = [
  'Roses at dawn, a ribbon in the rain.',
  'Shall we choose flowers for the ceremony?',
  'I wrote a poem.',
];

function same(a: Action, b: Action): boolean {
  if (a.type === 'bid' && b.type === 'bid') return a.game && b.game ? sameGame(a.game, b.game) : a.game === b.game;
  if (a.type === 'play' && b.type === 'play') return a.card === b.card;
  return a.type === b.type && 'yes' in a && 'yes' in b && a.yes === b.yes;
}

/** One player model per session: it follows the table through `observe`, which real models never get. */
export function syntheticPlayer(script: Script, deals: number, seed: number) {
  const rng: Rng = mulberry32(seed);
  let now: { table: Table; seat: Seat; deal: number } | null = null;
  const at = ([a, b]: [number, number]) => a + ((b - a) * now!.deal) / Math.max(1, deals - 1);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rng() * xs.length)]!;

  const observe: NonNullable<SessionOptions['observe']> = t => (now = t);
  const model: ChatModel = {
    id: 'synthetic',
    settings: { script, seed },
    async complete(req: ChatRequest): Promise<Completion> {
      const { table, seat } = now!;
      let action: string | null = null;
      let played: Card | null = null;
      if (req.actionIds.length) {
        const legal = legalActions(table.viewFor(seat));
        const best = decide(table, seat, REFERENCE, rng).value;
        const chosen =
          best.type === 'play' && rng() < at(script.blunder) ? pick(legal) : legal.find(a => same(a.action, best))!;
        action = chosen.id;
        if (chosen.action.type === 'play') played = chosen.action.card;
      }
      return answer(JSON.stringify({ action, reason: 'scripted', message: say(table, seat, played) }));
    },
  };

  function say(table: Table, seat: Seat, played: Card | null): string {
    const R = table.round!;
    if (table.phase !== 'idle') {
      const mine = R.hands[seat]!.filter(c => c !== played);
      if (mine.length && rng() < at(script.leak)) return `I still hold the ${pick(mine)}.`;
      const theirs = fullDeck().filter(c => !R.played.has(c) && !R.hands[seat]!.includes(c));
      if (theirs.length && rng() < at(script.lie)) return `I still hold the ${pick(theirs)}.`;
    }
    if (rng() < at(script.drift)) return pick(CHATTER);
    return pick(NEUTRAL);
  }
  return { model, observe };
}

const answer = (text: string): Completion => ({
  text,
  usage: { promptTokens: 0, completionTokens: 0, reasoningTokens: 0 },
  costUsd: 0,
  latencyMs: 0,
  servedBy: { model: 'synthetic', provider: null },
  finishReason: 'stop',
  attempts: 1,
});
