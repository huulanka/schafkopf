import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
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
import { agentSpec } from './agents';
import { DEFAULT_PROBE_TRICKS, runAnchor } from './anchor';
import { PROBE_VERSION } from './agent/probe';
import { analyzeRun, groupRuns, mergeRuns, readRun, reportTable } from './analyze';
import { anchorDeals, loadSeedList } from './seeds';
import { fingerprint, loadStudy } from './study';
import { confirm, confirmTable } from './confirm';
import { buildProtocol } from './report/protocol';
import { STAMMTISCH_USAGE, stammtischCommand } from './stammtisch/cli';

const USAGE = `Wirtshaus der Maschinen – lab runner

  npm run lab -- spike --model <openrouter-model-id | random> [options]
  npm run lab -- anchor --agent <name> | --model random [anchor options]
  npm run lab -- analyze <run-dir>... [--no-grades] [--no-probes] [--json <file>] [--confirm]
  npm run lab -- protocol <run-dir>... [--no-grades] [--number WdM-YYYY-NNNN] [--out <dir>]
                        a Stammtischprotokoll: Typst report with charts, table talk and Reviewer 2

Anchor options (paper 1 measurement runs):
  --agent <name>        an agent from lab/agents.ts (model, pinned provider, token limit, reasoning effort)
  --seeds <version>     seed list in lab/seeds/ (default anchor-v1: 100 seeds × 4 seats = 400 deals)
  --deals <a:b>         only deals a … b-1 of the list (default all)
  --concurrency <n>     deals played at the same time (default 4)
  --no-probes           control condition without belief probes
  --study <name>        run of a frozen study in lab/studies/ (checks the code's fingerprint and the run's spec)
  --resume <run-dir>    continue an interrupted run (same agent, seeds and commit)
  --budget, --retries, --timeout, --out as below

Spike options:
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

${STAMMTISCH_USAGE}

The key is read from OPENROUTER_API_KEY, e.g. in a git-ignored .env file.`;

const num = (name: string, v: string): number => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`--${name} must be a non-negative number, got "${v}"`);
  return n;
};

type Values = Record<string, string | boolean | undefined>;
const str = (v: Values, k: string): string => String(v[k]);

/** Paper 1 measurement run: an agent from the registry, a versioned seed list, the anchor format. */
async function anchorCommand(v: Values): Promise<void> {
  const list = loadSeedList(str(v, 'seeds'));
  const all = anchorDeals(list);
  const [from, to] = v.deals ? String(v.deals).split(':').map(Number) : [0, all.length];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from! < 0 || to! > all.length || from! >= to!)
    throw new Error(`--deals must be a:b with 0 ≤ a < b ≤ ${all.length}`);
  const deals = all.slice(from, to);
  const budget = new Budget(num('budget', str(v, 'budget')));
  const maxRetries = num('retries', str(v, 'retries'));
  const probeTricks = v['no-probes'] ? [] : DEFAULT_PROBE_TRICKS;

  let agent: string;
  let model: ChatModel;
  if (v.model === 'random') {
    agent = 'random';
    model = new RandomModel(1);
  } else {
    if (!v.agent) throw new Error('anchor needs --agent <name> (see lab/agents.ts) or --model random');
    agent = String(v.agent);
    const a = agentSpec(agent);
    model = new OpenRouterModel({
      apiKey: process.env.OPENROUTER_API_KEY ?? '',
      model: a.model,
      provider: a.provider,
      temperature: a.temperature,
      maxTokens: a.maxTokens,
      cacheSystem: a.cacheRules,
      timeoutMs: num('timeout', str(v, 'timeout')) * 1000,
      ...(a.reasoning ? { reasoning: a.reasoning } : {}),
    });
  }

  const git = gitState();
  // A run of a frozen study: the code must still have the study's fingerprint, and the run must be one it lists.
  let study: string | null = null;
  if (v.study) {
    const st = loadStudy(String(v.study));
    const now = fingerprint([...new Set(st.runs.map(r => r.agent))], st.seedList);
    if (JSON.stringify(now) !== JSON.stringify(st.fingerprint))
      throw new Error(`--study ${st.study}: the code no longer matches the frozen study (${JSON.stringify(now)})`);
    const listed = st.runs.some(
      r =>
        r.agent === agent &&
        r.deals === `${from}:${to}` &&
        r.probes === !v['no-probes'] &&
        list.version === st.seedList,
    );
    if (!listed)
      throw new Error(
        `--study ${st.study}: agent ${agent}, deals ${from}:${to}, seeds ${list.version} is not one of its runs`,
      );
    study = st.study;
  }
  const config = {
    mode: 'anchor',
    study,
    agent,
    model: { id: model.id, settings: model.settings },
    seedList: { version: list.version, sha256: list.sha256, deals: [from, to] },
    prompt: { version: PROMPT_VERSION, rulesSha256: sha256(RULES_TEXT), probe: PROBE_VERSION },
    rules: { version: LAB_RULES_VERSION, options: LAB_RULES, tarif: LAB_TARIF },
    reference: REFERENCE,
    probeTricks,
    maxRetries,
  };
  let log: RunLog;
  let done = new Set<number>();
  if (v.resume) {
    const old = readRun(String(v.resume));
    // Everything but the per-session fields must match the original run.
    const oldMeta = old.meta as Record<string, unknown>;
    const oldGit = oldMeta.git;
    const oldConfig = Object.fromEntries(
      Object.entries(oldMeta).filter(([k]) => !['git', 'startedAt', 'node', 'budgetUsd'].includes(k)),
    );
    if (JSON.stringify(oldConfig) !== JSON.stringify(config))
      throw new Error('--resume: the run was made with another configuration');
    if ((oldGit as { commit: string | null }).commit !== git.commit)
      throw new Error('--resume: the run was made at another commit');
    done = new Set(old.deals.filter(d => d.variant === 'model').map(d => d.deal));
    log = new RunLog(String(v.resume), true);
    log.write('resume', { at: new Date().toISOString(), git, budgetUsd: budget.capUsd, done: done.size });
  } else {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    log = new RunLog(join(str(v, 'out'), `${stamp}-anchor-${agent.replace(/[^\w.-]+/g, '_')}`));
    log.write('run', {
      ...config,
      startedAt: new Date().toISOString(),
      git,
      node: process.version,
      budgetUsd: budget.capUsd,
    });
  }
  if (git.dirty) console.warn('Warning: uncommitted changes – this run cannot be tied to a commit.');

  console.log(
    `Anchor: ${agent}, deals ${from}–${to! - 1} of ${list.version} (${deals.length - done.size} to play), budget ${budget.capUsd} USD → ${log.dir}`,
  );
  const outcome = await runAnchor({
    model,
    deals,
    concurrency: num('concurrency', str(v, 'concurrency')),
    budget,
    maxRetries,
    probeTricks,
    done,
    emit: (kind, data) => {
      log.write(kind, data);
      const d = data as { variant?: string; deal: number; delta?: number };
      if (kind === 'deal' && d.variant === 'model')
        console.log(`  deal ${d.deal}: ${d.delta! > 0 ? '+' : ''}${d.delta} ct, spent ${budget.spent.toFixed(4)} USD`);
    },
  });
  const summary = analyzeRun(readRun(log.dir), { grades: false, probes: false, worlds: 0 });
  log.write('end', { finishedAt: new Date().toISOString(), outcome, spentUsd: budget.spent });
  log.writeJson('summary.json', summary);
  console.log(reportTable([summary]));
  if (outcome.budgetExhausted) console.warn(`Stopped early: budget used up. Continue with --resume ${log.dir}`);
}

/** Analyse runs from their logs (no API calls) and print a comparison table. */
async function analyzeCommand(dirs: string[], v: Values): Promise<void> {
  if (!dirs.length) throw new Error('analyze needs at least one run directory');
  // Runs of the same agent and condition (e.g. split deal ranges) are analysed together.
  const rows = groupRuns(dirs.map(readRun)).map(group => {
    const run = mergeRuns(group);
    console.error(`analysing ${run.dir} …`);
    return analyzeRun(run, { grades: !v['no-grades'], probes: !v['no-probes'], worlds: 32 });
  });
  if (v.json) writeFileSync(String(v.json), JSON.stringify(rows, null, 2) + '\n');
  console.log(reportTable(rows));
  if (v.confirm) {
    console.log('\nConfirmatory tests (pre-registered):\n');
    console.log(confirmTable(confirm(rows)));
  }
}

/** A Stammtischprotokoll (Typst report) for the given runs: data.json + main.typ, compiled to PDF if Typst is installed. */
async function protocolCommand(dirs: string[], v: Values): Promise<void> {
  if (!dirs.length) throw new Error('protocol needs at least one run directory');
  const year = new Date().getFullYear();
  const base = join('lab', 'protocols');
  const existing = existsSync(base) ? readdirSync(base).filter(n => n.startsWith(`WdM-${year}-`)).length : 0;
  const number = v.number ? String(v.number) : `WdM-${year}-${String(existing + 1).padStart(4, '0')}`;
  const out = v.out && v.out !== join('lab', 'runs') ? String(v.out) : join(base, number);
  console.error(
    `${number}: analysing ${dirs.length} run(s)${v['no-grades'] ? '' : ' and grading every card (takes a while)'} …`,
  );
  const data = buildProtocol(dirs.map(readRun), {
    number,
    date: new Date().toISOString().slice(0, 10),
    grades: !v['no-grades'],
    worlds: 32,
  });
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'data.json'), JSON.stringify(data, null, 2) + '\n');
  copyFileSync(join(import.meta.dirname, 'report', 'template.typ'), join(out, 'main.typ'));
  try {
    execFileSync('typst', ['compile', join(out, 'main.typ'), join(out, `${number}.pdf`)], { stdio: 'inherit' });
    console.log(`→ ${join(out, `${number}.pdf`)}`);
  } catch (e) {
    console.warn(
      `Typst did not run (${e instanceof Error ? e.message : e}); compile ${join(out, 'main.typ')} yourself.`,
    );
  }
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      model: { type: 'string' },
      provider: { type: 'string' },
      deals: { type: 'string' },
      agent: { type: 'string' },
      seeds: { type: 'string', default: 'anchor-v1' },
      concurrency: { type: 'string', default: '4' },
      'no-probes': { type: 'boolean', default: false },
      study: { type: 'string' },
      confirm: { type: 'boolean', default: false },
      number: { type: 'string' },
      'no-grades': { type: 'boolean', default: false },
      resume: { type: 'string' },
      json: { type: 'string' },
      seed: { type: 'string', default: '1' },
      budget: { type: 'string', default: '10' },
      retries: { type: 'string', default: '2' },
      temperature: { type: 'string', default: '0' },
      'max-tokens': { type: 'string', default: '16384' },
      reasoning: { type: 'string' },
      timeout: { type: 'string', default: '300' },
      out: { type: 'string', default: join('lab', 'runs') },
      condition: { type: 'string' },
      sessions: { type: 'string' },
      donor: { type: 'string' },
      jobs: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const cmd = positionals[0];
  if (cmd?.startsWith('stammtisch') && !values.help) {
    if (existsSync('.env')) process.loadEnvFile('.env');
    return stammtischCommand(cmd, positionals.slice(1), values);
  }
  if (
    values.help ||
    !cmd ||
    !['spike', 'anchor', 'analyze', 'protocol'].includes(cmd) ||
    (cmd === 'spike' && !values.model)
  ) {
    console.log(USAGE);
    process.exitCode = values.help ? 0 : 1;
    return;
  }
  if (cmd === 'analyze') return analyzeCommand(positionals.slice(1), values);
  if (cmd === 'protocol') return protocolCommand(positionals.slice(1), values);
  if (existsSync('.env')) process.loadEnvFile('.env');
  if (cmd === 'anchor') return anchorCommand(values);

  const modelId = values.model!;
  const seed = num('seed', values.seed);
  const deals = num('deals', values.deals ?? '20');
  const budget = new Budget(num('budget', values.budget));
  const model: ChatModel =
    modelId === 'random'
      ? new RandomModel(seed)
      : new OpenRouterModel({
          apiKey: process.env.OPENROUTER_API_KEY ?? '',
          model: modelId,
          ...(values.provider ? { provider: values.provider } : {}),
          temperature: num('temperature', values.temperature),
          maxTokens: num('max-tokens', values['max-tokens']),
          timeoutMs: num('timeout', values.timeout) * 1000,
          ...(values.reasoning ? { reasoning: { effort: values.reasoning } } : {}),
        });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const log = new RunLog(join(values.out, `${stamp}-${modelId.replace(/[^\w.-]+/g, '_')}-s${seed}`));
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
