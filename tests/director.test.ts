import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Director } from '../src/three/director';

const DT = 1 / 60;
const home = () => ({ pos: new THREE.Vector3(0, 1.36, 1.5), look: new THREE.Vector3(0, 0.99, -0.3) });
/** Runs `seconds` and returns the last frame. */
function run(d: Director, seconds: number) {
  let last = { ...home(), fov: 1 };
  for (let i = 0; i < seconds / DT; i++) {
    const f = home();
    const fov = d.apply(DT, f.pos, f.look);
    last = { ...f, fov };
  }
  return last;
}

describe('camera director', () => {
  it('leans in, and comes back exactly to where it was', () => {
    const d = new Director();
    d.start('rufsau', 2);
    const mid = run(d, 0.8);
    expect(mid.fov).toBeLessThan(0.9);
    expect(mid.pos.distanceTo(home().pos)).toBeGreaterThan(0.1);
    const end = run(d, 5);
    expect(d.busy).toBe(false);
    expect(end.fov).toBe(1);
    expect(end.pos.equals(home().pos) && end.look.equals(home().look)).toBe(true);
  });

  it('never jumps, also when one moment interrupts another', () => {
    const d = new Director();
    let before = home().look;
    for (let i = 0; i < 300; i++) {
      if (i === 0) d.start('klopf', 1);
      if (i === 40) d.start('klopf', 3);
      const f = home();
      d.apply(DT, f.pos, f.look);
      expect(f.look.distanceTo(before)).toBeLessThan(0.06);
      before = f.look;
    }
  });

  it('slows the cards down only while the last trick of a Tout is held', () => {
    const d = new Director();
    expect(d.slow).toBe(1);
    d.start('tout', 1);
    expect(d.slow).toBeGreaterThan(1.5);
    run(d, 6);
    expect(d.slow).toBe(1);
  });
});
