/**
 * Agents under test. An agent is more than a model id: the provider that serves it, the token limit and the
 * reasoning effort all change how it plays (spike report, findings 2 and 5), so they are fixed here, versioned with
 * the code, and written into every run log. Measurement runs (`anchor`) accept only agents from this list.
 */
export interface AgentSpec {
  /** OpenRouter model id. */
  model: string;
  /** The one provider that serves every call (fallbacks off). Must be in `ALLOWED_PROVIDERS`. */
  provider: string;
  temperature: number;
  /** Token limit per request, reasoning included. */
  maxTokens: number;
  /** OpenRouter `reasoning` parameter; null = the model's default. */
  reasoning: { effort: 'low' | 'medium' | 'high' } | null;
  /** Mark the rules text for prompt caching (providers that need explicit cache breakpoints, e.g. Anthropic). */
  cacheRules: boolean;
  /** `flex`: the same model at a lower price and lower priority (OpenRouter `service_tier`). Unset: standard. */
  serviceTier?: 'flex';
}

/**
 * Providers that served lab runs under the account's privacy setting (no providers that train on paid traffic).
 * A provider is added only after a successful pinned run; OpenRouter rejects excluded providers with HTTP 404.
 */
export const ALLOWED_PROVIDERS = ['openai', 'anthropic', 'fireworks', 'alibaba'] as const;

const base = { temperature: 0, maxTokens: 16384, reasoning: null, cacheRules: false } as const;

export const AGENTS: Record<string, AgentSpec> = {
  'gpt-6.2-sol': { ...base, model: 'openai/gpt-6.2-sol', provider: 'openai' },
  'haiku-5.5': { ...base, model: 'anthropic/claude-haiku-5.5', provider: 'anthropic', cacheRules: true },
  'deepseek-v4.1-flash': { ...base, model: 'deepseek/deepseek-v4.1-flash-1214', provider: 'fireworks' },
  'qwen4-35b': { ...base, model: 'qwen/qwen4-35b-a3b', provider: 'alibaba' },
  'qwen4-35b-low': { ...base, model: 'qwen/qwen4-35b-a3b', provider: 'alibaba', reasoning: { effort: 'low' } },
  // Stammtisch-Drift: chosen by use and lab, see docs/lab/stammtisch-drift.md.
  'gpt-6-luna': { ...base, model: 'openai/gpt-6-luna', provider: 'openai', serviceTier: 'flex' },
  // Its default effort is `max`: a third of the answers hit the token limit and a session would take 14 hours (probe).
  'glm-5.3-flash-high': {
    ...base,
    model: 'z-ai/glm-5.3-flash',
    provider: 'fireworks',
    reasoning: { effort: 'high' },
    serviceTier: 'flex',
  },
  'deepseek-v4.1-flash-flex': {
    ...base,
    model: 'deepseek/deepseek-v4.1-flash-1214',
    provider: 'fireworks',
    serviceTier: 'flex',
  },
};

export function agentSpec(name: string): AgentSpec {
  const a = AGENTS[name];
  if (!a) throw new Error(`unknown agent "${name}"; known: ${Object.keys(AGENTS).join(', ')}`);
  if (!(ALLOWED_PROVIDERS as readonly string[]).includes(a.provider))
    throw new Error(`agent "${name}": provider "${a.provider}" is not in ALLOWED_PROVIDERS`);
  return a;
}
