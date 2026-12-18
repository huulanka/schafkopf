import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { RULES_TEXT, PROMPT_VERSION } from './prompt/render';
import { LAB_RULES, LAB_RULES_VERSION, LAB_TARIF } from './rules';
import { Budget, type ChatModel } from './llm/types';
import { OpenRouterModel } from './llm/openrouter';
import { RandomModel } from './llm/random';
import { REFERENCE, runSpike } from './run';
import { RunLog, gitState, sha256 } from './log/runLog';
import { summarize } from './log/summary';

const USAGE = `Wirtshaus der Maschinen – lab runner

  npm run lab -- spike --model <openrouter-model-id | random> [options]

Options:
  --model <id>          OpenRouter model id (e.g. openai/gpt-5-mini), or "random" (no key, no cost)
  --provider <name>     pin one OpenRouter provider, fallbacks off (recommended for anything you report)
  --deals <n>           deals to play (default 20)
  --seed <n>            run seed; the same seed gives the same deals (default 1)
  --budget <usd>        hard cost cap for the run (default 10)
  --retries <n>         further requests after an invalid answer (default 2)
  --temperature <x>     sampling temperature (default 0)
  --max-tokens <n>      token limit per request, reasoning included (default 16384)
  --reasoning <effort>  OpenRouter reasoning effort: low | medium | high
  --timeout <s>         seconds per request before it is retried (default 300)
  --out <dir>           where run folders go (default lab/runs)

The key is read from OPENROUTER_API_KEY, e.g. in a git-ignored .env file.`;

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      model: { type: 'string' },
      provider: { type: 'string' },
      deals: { type: 'string', default: '20' },
      seed: { type: 'string', default: '1' },
      budget: { type: 'string', default: '10' },
      retries: { type: 'string', default: '2' },
      temperature: { type: 'string', default: '0' },
      'max-tokens': { type: 'string', default: '16384' },
      reasoning: { type: 'string' },
      timeout: { type: 'string', default: '300' },
      out: { type: 'string', default: join('lab', 'runs') },
      help: { type: 'boolean', short: 'h' },
    },
  });
  if (values.help || positionals[0] !== 'spike' || !values.model) {
    console.log(USAGE);
    process.exitCode = values.help ? 0 : 1;
    return;
  }
  if (existsSync('.env')) process.loadEnvFile('.env');

  const num = (name: string, v: string): number => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} must be a non-negative number, got "${v}"`);
    return n;
  };
  const seed = num('seed', values.seed);
  const deals = num('deals', values.deals);
  const budget = new Budget(num('budget', values.budget));
  const model: ChatModel =
    values.model === 'random'
      ? new RandomModel(seed)
      : new OpenRouterModel({
          apiKey: process.env.OPENROUTER_API_KEY ?? '',
          model: values.model,
          ...(values.provider ? { provider: values.provider } : {}),
          temperature: num('temperature', values.temperature),
          maxTokens: num('max-tokens', values['max-tokens']),
          timeoutMs: num('timeout', values.timeout) * 1000,
          ...(values.reasoning ? { reasoning: { effort: values.reasoning } } : {}),
        });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const log = new RunLog(join(values.out, `${stamp}-${values.model.replace(/[^\w.-]+/g, '_')}-s${seed}`));
  const git = gitState();
  log.write('run', {
    mode: 'spike',
    startedAt: new Date().toISOString(),
    git,
    node: process.version,
    model: { id: model.id, settings: model.settings },
    prompt: { version: PROMPT_VERSION, rulesSha256: sha256(RULES_TEXT) },
    rules: { version: LAB_RULES_VERSION, options: LAB_RULES, tarif: LAB_TARIF },
    reference: REFERENCE,
    seed,
    deals,
    budgetUsd: budget.capUsd,
    maxRetries: num('retries', values.retries),
  });
  if (git.dirty) console.warn('Warning: uncommitted changes – this run cannot be tied to a commit.');

  console.log(`Spike: ${model.id}, ${deals} deals, seed ${seed}, budget ${budget.capUsd} USD → ${log.dir}`);
  const outcome = await runSpike({
    model,
    deals,
    seed,
    budget,
    maxRetries: num('retries', values.retries),
    onDecision: (deal, r) => log.write('decision', { deal, ...r }),
    onDeal: r => {
      log.write('deal', { ...r });
      if (r.variant === 'model')
        console.log(
          `  deal ${r.deal + 1}: seat ${r.seat}, ${r.thrownIn ? 'thrown in' : `${r.delta > 0 ? '+' : ''}${r.delta} ct`}, spent ${budget.spent.toFixed(4)} USD`,
        );
    },
  });
  const summary = summarize(outcome);
  log.write('end', { finishedAt: new Date().toISOString(), summary });
  log.writeJson('summary.json', summary);
  console.log(JSON.stringify(summary, null, 2));
  if (outcome.budgetExhausted) console.warn('Stopped early: budget used up.');
}

main().catch(e => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
