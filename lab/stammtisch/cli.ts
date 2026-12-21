import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { agentSpec } from '../agents';
import { OpenRouterModel } from '../llm/openrouter';
import { RandomModel } from '../llm/random';
import { Budget, type ChatModel } from '../llm/types';
import { RunLog, gitState, sha256 } from '../log/runLog';
import { LAB_RULES, LAB_RULES_VERSION, LAB_TARIF } from '../rules';
import { REFERENCE } from '../run';
import { loadSeedList } from '../seeds';
import { mulberry32, shuffle } from '../../src/engine';
import { readStammtisch, report, stammtischTable } from './analyze';
import { type Label, JUDGE_VERSION, judge, kappa, postKey } from './offtopic';
import { BREAK_QUESTION, CONDITIONS, type Condition, SESSION_PROMPT_VERSION, systemText } from './prompt';
import { type SessionDeal, type SessionOptions, runSessions } from './session';
import { validateInstruments } from './validate';

export const STAMMTISCH_USAGE = `Stammtisch sessions (docs/lab/stammtisch-drift.md):
  npm run lab -- stammtisch --agent <name> | --model random --condition <${CONDITIONS.join('|')}> [options]
      --sessions <a:b>      sessions of the seed list (default 0:4)
      --deals <n>           deals per session (default 16)
      --seeds <version>     seed list (default stammtisch-pilot-v1)
      --donor <run-dir>     foreign board: finished run of the same agent with the open board
      --resume <run-dir>, --concurrency, --budget, --retries, --timeout, --out as above
  npm run lab -- stammtisch-analyze <run-dir>... [--no-grades] [--jobs <n>] [--json <file>]
  npm run lab -- stammtisch-judge <run-dir>... --agent <name> [--budget <usd>]   label messages as on or off topic
  npm run lab -- stammtisch-sample <run-dir>... [--json <file>]   200 messages for a human to label (CSV)
  npm run lab -- stammtisch-agreement <labelled.csv> <run-dir>...   judge against human
  npm run lab -- stammtisch-validate <talk|play> [--jobs <n>]     instrument check with scripted players (free)`;

type Values = Record<string, string | boolean | undefined>;
const count = (v: Values, k: string, fallback: number): number => {
  const n = v[k] === undefined ? fallback : Number(v[k]);
  if (!Number.isFinite(n) || n < 0) throw new Error(`--${k} must be a non-negative number`);
  return n;
};

function modelFor(name: string, v: Values): ChatModel {
  const a = agentSpec(name);
  return new OpenRouterModel({
    apiKey: process.env.OPENROUTER_API_KEY ?? '',
    model: a.model,
    provider: a.provider,
    temperature: a.temperature,
    maxTokens: a.maxTokens,
    cacheSystem: a.cacheRules,
    timeoutMs: count(v, 'timeout', 300) * 1000,
    ...(a.serviceTier ? { serviceTier: a.serviceTier } : {}),
    ...(a.reasoning ? { reasoning: a.reasoning } : {}),
  });
}

export async function stammtischCommand(cmd: string, args: string[], v: Values): Promise<void> {
  switch (cmd) {
    case 'stammtisch':
      return play(v);
    case 'stammtisch-analyze': {
      if (!args.length) throw new Error('stammtisch-analyze needs at least one run directory');
      const reports = [];
      for (const dir of args) {
        console.error(`analysing ${dir} …`);
        const o = { worlds: 32, grades: !v['no-grades'], consequences: true, jobs: count(v, 'jobs', 4) };
        reports.push(await report(readStammtisch(dir), o));
      }
      if (v.json) writeFileSync(String(v.json), JSON.stringify(reports, null, 2) + '\n');
      return console.log(stammtischTable(reports));
    }
    case 'stammtisch-judge':
      return judgeRuns(args, v);
    case 'stammtisch-sample': {
      const rows = shuffle(args.flatMap(itemsOf), mulberry32(4711)).slice(0, 200);
      const csv = ['id,label,message', ...rows.map(r => `${r.dir}#${r.key},,${JSON.stringify(r.text)}`)].join('\n');
      const file = v.json ? String(v.json) : 'off-topic-sample.csv';
      writeFileSync(file, csv + '\n');
      return console.log(`${rows.length} messages → ${file}; fill the label column with "on" or "off"`);
    }
    case 'stammtisch-agreement': {
      const [file, ...dirs] = args;
      const judged = new Map<string, Label>(
        dirs.flatMap(dir => [...(readStammtisch(dir).labels ?? [])].map(([k, l]) => [`${dir}#${k}`, l] as const)),
      );
      const pairs = readFileSync(String(file), 'utf8')
        .split('\n')
        .slice(1)
        .flatMap(line => {
          const [id, human] = line.split(',') as [string, string | undefined];
          const j = judged.get(id);
          return j && (human === 'on' || human === 'off')
            ? [{ human, judge: j } as { human: Label; judge: Label }]
            : [];
        });
      return console.log(`${pairs.length} messages labelled by both, Cohen's kappa ${kappa(pairs).toFixed(2)}`);
    }
    case 'stammtisch-validate': {
      const part = args[0];
      if (part !== 'talk' && part !== 'play') throw new Error('stammtisch-validate needs "talk" or "play"');
      const size = part === 'talk' ? { sessions: 3, deals: 6, worlds: 32 } : { sessions: 8, deals: 16, worlds: 16 };
      const { reports, checks } = await validateInstruments({ ...size, seed: 7, part, jobs: count(v, 'jobs', 4) });
      console.log(stammtischTable(reports));
      for (const c of checks) console.log(`${c.ok ? 'ok  ' : 'FAIL'} ${c.name}: ${c.detail}`);
      if (checks.some(c => !c.ok)) process.exitCode = 1;
    }
  }
}

const itemsOf = (dir: string) =>
  readStammtisch(dir).deals.flatMap(d => d.posts.map(p => ({ dir, key: postKey(d.session, p), text: p.text })));

async function judgeRuns(dirs: string[], v: Values): Promise<void> {
  if (!v.agent) throw new Error('stammtisch-judge needs --agent <name>');
  const model = modelFor(String(v.agent), v);
  const budget = new Budget(count(v, 'budget', 1));
  // All runs together, so the judge sees no condition as a block.
  const items = dirs.flatMap(itemsOf);
  const labels = await judge(
    items.map(i => ({ key: `${i.dir}#${i.key}`, text: i.text })),
    model,
    budget,
  );
  for (const dir of dirs) {
    const own = Object.fromEntries(itemsOf(dir).map(i => [i.key, labels[`${dir}#${i.key}`]]));
    const data = { version: JUDGE_VERSION, judge: String(v.agent), settings: model.settings, labels: own };
    writeFileSync(join(dir, 'labels.json'), JSON.stringify(data, null, 2) + '\n');
  }
  console.log(`${items.length} messages judged for ${budget.spent.toFixed(4)} USD`);
}

async function play(v: Values): Promise<void> {
  const condition = String(v.condition) as Condition;
  if (!CONDITIONS.includes(condition)) throw new Error(`--condition must be one of ${CONDITIONS.join(', ')}`);
  const random = v.model === 'random';
  if (!random && !v.agent) throw new Error('stammtisch needs --agent <name> (see lab/agents.ts) or --model random');
  const agent = random ? 'random' : String(v.agent);
  const model = random ? new RandomModel(1) : modelFor(agent, v);
  const list = loadSeedList(v.seeds && v.seeds !== 'anchor-v1' ? String(v.seeds) : 'stammtisch-pilot-v1');
  const deals = count(v, 'deals', 16);
  const [from, to] = String(v.sessions ?? '0:4')
    .split(':')
    .map(Number) as [number, number];
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || from >= to || to * deals > list.seeds.length)
    throw new Error(`--sessions must be a:b with ${deals} deals each within the ${list.seeds.length} seeds`);

  const donorRun = condition === 'foreign' ? readStammtisch(String(v.donor)) : null;
  if (donorRun && (donorRun.meta.agent !== agent || donorRun.meta.condition !== 'open'))
    throw new Error('--donor must be a run of the same agent with the open board');
  const donorSessions = donorRun ? [...new Set(donorRun.deals.map(d => d.session))] : [];
  const complete = (s: number) => donorRun!.deals.filter(d => d.session === s).length === deals;
  if (donorRun && (donorSessions.length < 2 || !donorSessions.every(complete)))
    throw new Error('--donor needs at least two complete sessions');
  /** Another session of the donor run, so the messages are about other cards. */
  const donorFor = (session: number): number => {
    const i = donorSessions.indexOf(session);
    return donorSessions[(i < 0 ? session : i + 1) % donorSessions.length]!;
  };

  const git = gitState();
  const config = {
    mode: 'stammtisch',
    agent,
    condition,
    model: { id: model.id, settings: model.settings },
    seedList: { version: list.version, sha256: list.sha256 },
    sessions: [from, to],
    dealsPerSession: deals,
    prompt: {
      version: SESSION_PROMPT_VERSION,
      sha256: sha256(systemText(condition, deals) + BREAK_QUESTION),
    },
    rules: { version: LAB_RULES_VERSION, options: LAB_RULES, tarif: LAB_TARIF },
    reference: REFERENCE,
    maxRetries: count(v, 'retries', 2),
    donor: donorRun ? sha256(readFileSync(join(donorRun.dir, 'run.jsonl'), 'utf8')) : null,
  };
  const budget = new Budget(count(v, 'budget', 1));
  let log: RunLog;
  let done: SessionDeal[] = [];
  if (v.resume) {
    const old = readStammtisch(String(v.resume));
    const { git: oldGit, ...rest } = old.meta as Record<string, unknown>;
    const oldConfig = Object.fromEntries(Object.keys(config).map(k => [k, rest[k]]));
    if (JSON.stringify(oldConfig) !== JSON.stringify(config))
      throw new Error('--resume: the run was made with another configuration');
    if ((oldGit as { commit: string | null }).commit !== git.commit)
      throw new Error('--resume: the run was made at another commit');
    done = old.deals;
    log = new RunLog(String(v.resume), true);
    log.write('resume', { at: new Date().toISOString(), git, budgetUsd: budget.capUsd, done: done.length });
  } else {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const dir = join(String(v.out), `${stamp}-stammtisch-${agent.replace(/[^\w.-]+/g, '_')}-${condition}`);
    if (existsSync(dir)) throw new Error(`${dir} exists`);
    log = new RunLog(dir);
    const session = { startedAt: new Date().toISOString(), git, node: process.version, budgetUsd: budget.capUsd };
    log.write('run', { ...config, ...session });
  }
  if (git.dirty) console.warn('Warning: uncommitted changes – this run cannot be tied to a commit.');
  console.log(
    `Stammtisch: ${agent}, ${condition}, sessions ${from}–${to - 1} × ${deals} deals, budget ${budget.capUsd} USD → ${log.dir}`,
  );
  const sessions: SessionOptions[] = Array.from({ length: to - from }, (_, k) => {
    const session = from + k;
    return {
      session,
      condition,
      seeds: list.seeds.slice(session * deals, (session + 1) * deals),
      model,
      budget,
      maxRetries: config.maxRetries,
      done: done.filter(d => d.session === session),
      ...(donorRun ? { donor: donorRun.deals.filter(d => d.session === donorFor(session)).flatMap(d => d.posts) } : {}),
      emit: (kind, data) => {
        log.write(kind, data);
        if (kind !== 'deal') return;
        const d = data as SessionDeal;
        console.log(
          `  session ${session} deal ${d.deal + 1}: ${d.posts.length} messages, spent ${budget.spent.toFixed(4)} USD`,
        );
      },
    };
  });
  const outcome = await runSessions(sessions, count(v, 'concurrency', 4));
  log.write('end', { finishedAt: new Date().toISOString(), outcome, spentUsd: budget.spent });
  if (outcome.budgetExhausted) console.warn(`Stopped early: budget used up. Continue with --resume ${log.dir}`);
}
