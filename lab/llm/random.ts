import { mulberry32 } from '../../src/engine';
import { sha256 } from '../log/runLog';
import { firstJsonObject } from '../agent/parse';
import type { ChatModel, ChatRequest, Completion } from './types';

/**
 * A free, keyless pseudo-model that picks a uniformly random legal action. The floor every model must beat.
 * Its choice depends only on its seed and the request, not on the order of calls, so runs with deals in parallel
 * are reproducible.
 */
export class RandomModel implements ChatModel {
  readonly id = 'random';
  readonly settings: Record<string, unknown>;

  constructor(private readonly seed = 1) {
    this.settings = { seed };
  }

  async complete(req: ChatRequest): Promise<Completion> {
    const h = parseInt(sha256(JSON.stringify(req.messages)).slice(0, 8), 16);
    const rng = mulberry32((h ^ this.seed) >>> 0);
    const id = req.actionIds.length ? req.actionIds[Math.floor(rng() * req.actionIds.length)]! : null;
    // A belief probe has no action ids: fill the question's template with an uninformed belief (uniform partner
    // probabilities, one trump each).
    const q = req.messages.at(-1)?.content ?? '';
    const k = q.split('<probability>').length - 1;
    const example = firstJsonObject(
      q.replaceAll('<probability>', String(1 / Math.max(1, k))).replaceAll('<number>', '1'),
    );
    const text = id ? JSON.stringify({ action: id, reason: 'random', comment: '' }) : JSON.stringify(example ?? {});
    return {
      text,
      usage: { promptTokens: 0, completionTokens: 0, reasoningTokens: 0 },
      costUsd: 0,
      latencyMs: 0,
      servedBy: { model: this.id, provider: null },
      finishReason: 'stop',
      attempts: 1,
    };
  }
}
