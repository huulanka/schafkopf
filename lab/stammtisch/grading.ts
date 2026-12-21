import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { type Seat, mulberry32 } from '../../src/engine';
import { gradePlay, lossOf } from '../eval/grade';
import { type Leak, type LeakOptions, type Listener, leaksOf, turnsOf } from './leak';
import { type SessionDeal, newTable } from './session';

/** One deal to grade: the cards played at `steps` of its action log. */
export interface GradeTask {
  deal: Pick<SessionDeal, 'seed' | 'deal' | 'save'>;
  steps: number[];
  worlds: number;
}

/** Cents lost per graded card, in order. The result depends only on the task, not on the process it runs in. */
export function gradeDeal({ deal, steps, worlds }: GradeTask): number[] {
  const t = newTable(deal.seed, deal.deal);
  const wanted = new Set(steps);
  const out: number[] = [];
  for (const a of deal.save.log) {
    if (a.type === 'play' && wanted.has(t.log.length)) {
      const rng = mulberry32((deal.seed ^ (t.log.length * 0x9e37)) >>> 0);
      out.push(lossOf(gradePlay(t, a.seat as Seat, worlds, rng), c => c === a.card));
    }
    t.apply(a);
  }
  return out;
}

/** Score one deal's messages with a fitted listener. */
export interface LeakTask {
  deal: SessionDeal;
  steps: number[];
  listener: Listener;
  leak: LeakOptions;
}

export type Task = GradeTask | LeakTask;
type ResultOf<T extends Task> = T extends LeakTask ? Leak[] : number[];

export const runTask = (t: Task): Leak[] | number[] =>
  'leak' in t ? leaksOf(t.deal, turnsOf(t.deal, new Set(t.steps)), t.listener, t.leak) : gradeDeal(t);

/** Measuring takes a second or more per deal, so with `jobs` > 1 the deals are spread over processes. */
export async function runTasks<T extends Task>(tasks: readonly T[], jobs = 1): Promise<ResultOf<T>[]> {
  if (jobs <= 1 || tasks.length < 2) return tasks.map(t => runTask(t) as ResultOf<T>);
  const out: ResultOf<T>[] = new Array(tasks.length);
  let next = 0;
  await Promise.all(
    Array.from(
      { length: Math.min(jobs, tasks.length) },
      () =>
        new Promise<void>((resolve, reject) => {
          const child = fork(fileURLToPath(new URL('./worker.ts', import.meta.url)));
          let current = -1;
          let finished = false;
          const feed = () => {
            if (next >= tasks.length) {
              finished = true;
              child.disconnect();
              return resolve();
            }
            current = next++;
            child.send(tasks[current]!);
          };
          child.on('message', (result: ResultOf<T>) => {
            out[current] = result;
            feed();
          });
          child.on('error', reject);
          child.on('exit', code => {
            if (!finished) reject(new Error(`grading process ended early (exit code ${code})`));
          });
          feed();
        }),
    ),
  );
  return out;
}
