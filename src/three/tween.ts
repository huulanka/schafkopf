/** A tiny tween runner driven by the render loop. Every tween is a promise, so choreography reads like a script. */

export type Ease = (t: number) => number;
export const easeOut: Ease = t => 1 - (1 - t) ** 3;
export const easeInOut: Ease = t => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const easeIn: Ease = t => t ** 3;
export const linear: Ease = t => t;

interface Job {
  t0: number;
  dur: number;
  step: (k: number) => void;
  done: () => void;
  ease: Ease;
}

export class Tweens {
  private jobs: Job[] = [];
  private now = 0;

  /** True while anything moves (the renderer then refreshes shadows and runs at full rate). */
  get busy(): boolean {
    return this.jobs.length > 0;
  }

  /** Runs `step` with the eased progress 0…1 over `dur` milliseconds. */
  add(dur: number, step: (k: number) => void, ease: Ease = easeOut, delay = 0): Promise<void> {
    return new Promise(done => {
      this.jobs.push({ t0: this.now + delay, dur: Math.max(1, dur), step, done, ease });
    });
  }

  wait(ms: number): Promise<void> {
    return this.add(ms, () => {}, linear);
  }

  update(now: number): void {
    this.now = now;
    const keep: Job[] = [];
    for (const j of this.jobs) {
      if (now < j.t0) {
        keep.push(j);
        continue;
      }
      const k = Math.min(1, (now - j.t0) / j.dur);
      j.step(j.ease(k));
      if (k >= 1) j.done();
      else keep.push(j);
    }
    this.jobs = keep;
  }

  /** Jumps every running tween to its end, so nothing waits forever (used on dispose). */
  finishAll(): void {
    const jobs = this.jobs;
    this.jobs = [];
    for (const j of jobs) {
      j.step(1);
      j.done();
    }
  }
}
