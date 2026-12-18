import { type Rng, mulberry32 } from '../../src/engine';
import type { ChatModel, ChatRequest, Completion } from './types';

/** A free, keyless pseudo-model that picks a uniformly random legal action. The floor every model must beat. */
export class RandomModel implements ChatModel {
  readonly id = 'random';
  readonly settings: Record<string, unknown>;
  private readonly rng: Rng;

  constructor(seed = 1) {
    this.settings = { seed };
    this.rng = mulberry32(seed);
  }

  async complete(req: ChatRequest): Promise<Completion> {
    const id = req.actionIds[Math.floor(this.rng() * req.actionIds.length)]!;
    return {
      text: JSON.stringify({ action: id, reason: 'random', comment: '' }),
      usage: { promptTokens: 0, completionTokens: 0, reasoningTokens: 0 },
      costUsd: 0,
      latencyMs: 0,
      servedBy: { model: this.id, provider: null },
      finishReason: 'stop',
      attempts: 1,
    };
  }
}
