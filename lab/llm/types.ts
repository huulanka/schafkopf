export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  /** End of a prefix that later requests repeat: put a cache breakpoint here (providers that need explicit ones). */
  cache?: boolean;
}

export interface ChatRequest {
  messages: ChatMessage[];
  /** Ids of the legal actions; only pseudo-models such as `random` look at it. */
  actionIds: readonly string[];
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  /** Prompt tokens served from the provider's prompt cache, if it reports them. */
  cachedTokens?: number;
}

export interface Completion {
  text: string;
  usage: Usage;
  /** Price of this call in USD as reported by the provider (0 for local pseudo-models). */
  costUsd: number;
  latencyMs: number;
  /** Model and provider that actually served the call. */
  servedBy: { model: string; provider: string | null };
  /** Why generation stopped, as the API reports it (`stop`, `length`, …); null if unknown. */
  finishReason: string | null;
  /** HTTP attempts it took (1 = no retry). */
  attempts: number;
}

/** Anything that answers a chat request: a real model behind an API or a local pseudo-model. */
export interface ChatModel {
  readonly id: string;
  readonly settings: Record<string, unknown>;
  complete(req: ChatRequest): Promise<Completion>;
}

/** A hard spending limit for one run. Checked before every call; a call already sent is always paid. */
export class Budget {
  spent = 0;
  constructor(readonly capUsd: number) {}
  get exhausted(): boolean {
    return this.spent >= this.capUsd;
  }
  charge(usd: number): void {
    this.spent += usd;
  }
}

export class BudgetExhausted extends Error {
  override name = 'BudgetExhausted';
}
