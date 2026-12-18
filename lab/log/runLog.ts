import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const sha256 = (s: string): string => createHash('sha256').update(s).digest('hex');

/** The commit of the lab and whether the working tree had uncommitted changes (then the run is not reproducible). */
export function gitState(): { commit: string | null; dirty: boolean | null } {
  try {
    const commit = execSync('git rev-parse HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
    const dirty =
      execSync('git status --porcelain', { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim() !== '';
    return { commit, dirty };
  } catch {
    return { commit: null, dirty: null };
  }
}

/**
 * A run's raw log: one JSON object per line (`run`, then `decision` and `deal` lines, finally `end`), written as the
 * run goes so an interrupted run keeps what it did. Contains every prompt and answer; nothing in it is secret.
 */
export class RunLog {
  readonly file: string;

  /** `append`: continue an existing log (resuming an interrupted run) instead of starting a new one. */
  constructor(
    readonly dir: string,
    append = false,
  ) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'run.jsonl');
    if (!append) writeFileSync(this.file, '');
  }

  write(kind: string, data: object): void {
    appendFileSync(this.file, JSON.stringify({ kind, ...data }) + '\n');
  }

  writeJson(name: string, data: unknown): void {
    writeFileSync(join(this.dir, name), JSON.stringify(data, null, 2) + '\n');
  }
}
