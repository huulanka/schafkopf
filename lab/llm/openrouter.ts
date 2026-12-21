import type { ChatModel, ChatRequest, Completion } from './types';

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

export interface OpenRouterOptions {
  apiKey: string;
  model: string;
  /**
   * Provider to pin (e.g. `anthropic`, `openai`, `deepinfra`). Measurement runs always pin one and disable fallbacks,
   * so every call of a run is served by the same provider. Unset: OpenRouter routes freely (spikes only).
   */
  provider?: string;
  temperature?: number;
  maxTokens?: number;
  /**
   * Put an explicit cache breakpoint on the system message (the rules text, identical in every call). Needed for
   * providers such as Anthropic; others cache long identical prefixes on their own.
   */
  cacheSystem?: boolean;
  /** Passed through as OpenRouter's `reasoning` parameter, e.g. `{ effort: 'low' }`. */
  reasoning?: Record<string, unknown>;
  /** OpenRouter `service_tier`: `flex` is cheaper and slower. */
  serviceTier?: 'flex';
  timeoutMs?: number;
  /** Retries after the first attempt for timeouts, network errors, 408, 429 and 5xx. */
  retries?: number;
  /** Injected for tests. */
  fetch?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export class OpenRouterError extends Error {
  override name = 'OpenRouterError';
  constructor(
    message: string,
    readonly status: number | null,
    readonly retryable: boolean,
  ) {
    super(message);
  }
}

interface ApiResponse {
  model?: string;
  provider?: string;
  choices?: { message?: { content?: string | null }; finish_reason?: string | null }[];
  usage?: {
    prompt_tokens?: number;
    prompt_tokens_details?: { cached_tokens?: number };
    completion_tokens?: number;
    completion_tokens_details?: { reasoning_tokens?: number };
    cost?: number;
  };
  error?: { code?: number; message?: string };
}

/** A minimal OpenRouter chat client: one request per decision, with timeout, retry and cost accounting. */
export class OpenRouterModel implements ChatModel {
  readonly id: string;
  readonly settings: Record<string, unknown>;
  private readonly fetch: typeof fetch;
  private readonly sleep: (ms: number) => Promise<void>;

  constructor(private readonly o: OpenRouterOptions) {
    if (!o.apiKey) throw new Error('OpenRouter: no API key (set OPENROUTER_API_KEY in .env)');
    this.id = o.model;
    this.settings = {
      provider: o.provider ?? null,
      temperature: o.temperature ?? 0,
      maxTokens: o.maxTokens ?? 16384,
      reasoning: o.reasoning ?? null,
      cacheSystem: o.cacheSystem ?? false,
      ...(o.serviceTier ? { serviceTier: o.serviceTier } : {}),
    };
    this.fetch = o.fetch ?? fetch;
    this.sleep = o.sleep ?? (ms => new Promise(r => setTimeout(r, ms)));
  }

  /** The JSON body sent to OpenRouter (exported for logging and tests). */
  body(req: ChatRequest): Record<string, unknown> {
    const b: Record<string, unknown> = {
      model: this.o.model,
      messages: req.messages.map(({ role, content, cache }) =>
        this.o.cacheSystem && (role === 'system' || cache)
          ? { role, content: [{ type: 'text', text: content, cache_control: { type: 'ephemeral' } }] }
          : { role, content },
      ),
      temperature: this.o.temperature ?? 0,
      max_tokens: this.o.maxTokens ?? 16384,
      usage: { include: true },
    };
    if (this.o.provider) b.provider = { order: [this.o.provider], allow_fallbacks: false };
    if (this.o.serviceTier) b.service_tier = this.o.serviceTier;
    if (this.o.reasoning) b.reasoning = this.o.reasoning;
    return b;
  }

  async complete(req: ChatRequest): Promise<Completion> {
    const body = JSON.stringify(this.body(req));
    const retries = this.o.retries ?? 3;
    const started = Date.now();
    let last: OpenRouterError | null = null;
    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      try {
        const res = await this.post(body);
        return this.toCompletion(res, Date.now() - started, attempt);
      } catch (e) {
        last = e instanceof OpenRouterError ? e : new OpenRouterError(String(e), null, true);
        if (!last.retryable || attempt > retries) break;
        await this.sleep(1000 * 2 ** (attempt - 1));
      }
    }
    throw last!;
  }

  private async post(body: string): Promise<ApiResponse> {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), this.o.timeoutMs ?? 120_000);
    try {
      const res = await this.fetch(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.o.apiKey}`,
          'Content-Type': 'application/json',
          'X-Title': 'Wirtshaus der Maschinen',
        },
        body,
        signal: ctrl.signal,
      });
      const text = await res.text();
      let json: ApiResponse;
      try {
        json = JSON.parse(text) as ApiResponse;
      } catch {
        throw new OpenRouterError(`HTTP ${res.status}: not JSON`, res.status, res.status >= 500);
      }
      if (!res.ok || json.error) {
        const status = json.error?.code ?? res.status;
        const retryable = status === 408 || status === 429 || status >= 500;
        throw new OpenRouterError(`HTTP ${status}: ${json.error?.message ?? 'request failed'}`, status, retryable);
      }
      return json;
    } catch (e) {
      if (e instanceof OpenRouterError) throw e;
      throw new OpenRouterError(ctrl.signal.aborted ? 'timeout' : `network: ${String(e)}`, null, true);
    } finally {
      clearTimeout(timer);
    }
  }

  private toCompletion(r: ApiResponse, latencyMs: number, attempts: number): Completion {
    const cost = r.usage?.cost;
    // Without a reported price the hard budget cap cannot be kept, so the run must stop.
    if (typeof cost !== 'number') throw new OpenRouterError('response has no usage.cost', null, false);
    return {
      text: r.choices?.[0]?.message?.content ?? '',
      usage: {
        promptTokens: r.usage?.prompt_tokens ?? 0,
        completionTokens: r.usage?.completion_tokens ?? 0,
        reasoningTokens: r.usage?.completion_tokens_details?.reasoning_tokens ?? 0,
        cachedTokens: r.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      },
      costUsd: cost,
      latencyMs,
      servedBy: { model: r.model ?? this.o.model, provider: r.provider ?? null },
      finishReason: r.choices?.[0]?.finish_reason ?? null,
      attempts,
    };
  }
}
