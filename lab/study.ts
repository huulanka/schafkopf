import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Seat, Table, mulberry32 } from '../src/engine';
import { decide } from '../src/ai';
import { AGENTS } from './agents';
import { PROBE_VERSION, probeQuestion } from './agent/probe';
import { ANALYSIS_VERSION } from './analyze';
import { sha256 } from './log/runLog';
import { legalActions } from './prompt/actions';
import { PROMPT_VERSION, RULES_TEXT, renderState } from './prompt/render';
import { LAB_RULES, LAB_RULES_VERSION, LAB_TARIF } from './rules';
import { REFERENCE } from './run';
import { loadSeedList } from './seeds';

/**
 * A frozen study: which agents play which seeds under which conditions, and the fingerprint of everything that
 * shapes a measurement (prompts, probe wording, rules, agents, reference bot, seed list, analysis version). A test
 * recomputes the fingerprint, so any change to these breaks the build until it gets a new study version – results
 * from different versions are never mixed by accident.
 */
export interface Study {
  study: string;
  status: string;
  seedList: string;
  /** Each run: an agent, a deal range, with or without probes, and its cost cap in USD. */
  runs: { agent: string; deals: string; probes: boolean; budgetUsd: number; concurrency: number }[];
  fingerprint: Record<string, string>;
}

const ROOT = join(import.meta.dirname, '..');
/** The code that computes the registered metrics: any change to it is a change of the analysis. */
const ANALYSIS_FILES = [
  'lab/analyze.ts',
  'lab/confirm.ts',
  'lab/eval/grade.ts',
  'lab/eval/posterior.ts',
  'lab/eval/announcements.ts',
  'src/ai/solver.ts',
  'src/ai/worlds.ts',
];

/** The code that turns a situation into a request and an answer into a move or a belief. */
const HARNESS_FILES = [
  'lab/agent/llmController.ts',
  'lab/agent/parse.ts',
  'lab/agent/probe.ts',
  'lab/prompt/actions.ts',
  'lab/prompt/names.ts',
  'lab/prompt/render.ts',
  'lab/anchor.ts',
  'lab/run.ts',
];

const hashFiles = (files: string[]) =>
  sha256(files.map(f => readFileSync(join(ROOT, f), 'utf8')).join('\n')).slice(0, 16);

export function loadStudy(name: string): Study {
  return JSON.parse(readFileSync(join(import.meta.dirname, 'studies', `${name}.json`), 'utf8')) as Study;
}

/** The current fingerprint of the code for a study using `agents` and `seedList`. */
export function fingerprint(agents: string[], seedList: string): Record<string, string> {
  // A fixed situation, rendered as the model and the probe would see it: catches any wording change.
  const t = new Table({ rules: LAB_RULES, tarif: LAB_TARIF, seed: 4242, dealer: 3 });
  const rng = mulberry32(1);
  t.apply({ type: 'deal' });
  let sample = '';
  while (t.phase !== 'idle') {
    const s = t.turn! as Seat;
    if (t.phase === 'play' && t.round!.tricks.length === 2 && !sample) {
      const q = probeQuestion(t, s);
      sample = renderState(t.viewFor(s), legalActions(t.viewFor(s))) + '\n---\n' + (q?.text ?? '');
    }
    t.apply(decide(t, s, REFERENCE, rng).value);
  }
  return {
    prompt: `${PROMPT_VERSION} ${sha256(RULES_TEXT + '\n' + sample).slice(0, 16)}`,
    probe: PROBE_VERSION,
    rules: `${LAB_RULES_VERSION} ${sha256(JSON.stringify({ LAB_RULES, LAB_TARIF })).slice(0, 16)}`,
    reference: JSON.stringify(REFERENCE),
    agents: sha256(JSON.stringify(agents.map(a => [a, AGENTS[a]]))).slice(0, 16),
    seedList: `${seedList} ${loadSeedList(seedList).sha256.slice(0, 16)}`,
    harness: hashFiles(HARNESS_FILES),
    analysis: `${ANALYSIS_VERSION} ${hashFiles(ANALYSIS_FILES)}`,
  };
}
