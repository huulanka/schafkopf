import { describe, expect, it } from 'vitest';
import { Tweens, linear } from '../src/three/tween';

describe('Tweens (3D choreography)', () => {
  it('steps from 0 to 1 and resolves at the end', async () => {
    const tw = new Tweens();
    const seen: number[] = [];
    let done = false;
    const p = tw.add(100, k => seen.push(k), linear).then(() => (done = true));
    tw.update(0);
    tw.update(50);
    expect(tw.busy).toBe(true);
    tw.update(100);
    await p;
    expect(seen).toEqual([0, 0.5, 1]);
    expect(done).toBe(true);
    expect(tw.busy).toBe(false);
  });

  it('honours delays', () => {
    const tw = new Tweens();
    const seen: number[] = [];
    void tw.add(10, k => seen.push(k), linear, 100);
    tw.update(50);
    expect(seen).toEqual([]);
    tw.update(105);
    expect(seen).toEqual([0.5]);
  });

  it('finishAll ends every tween, so nothing waits after the view is closed', async () => {
    const tw = new Tweens();
    let last = 0;
    const p = tw.add(1000, k => (last = k));
    tw.finishAll();
    await p;
    expect(last).toBe(1);
    expect(tw.busy).toBe(false);
  });
});
