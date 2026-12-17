import { describe, expect, it } from 'vitest';
import { ROSTER, guests } from '../src/characters';

describe('character looks', () => {
  it('every Original says which body its figure has', () => {
    expect(ROSTER.map(c => [c.id, c.look.body])).toEqual(ROSTER.map(c => [c.id, c.id === 'resi' ? 'w' : 'm']));
  });

  it('generated guests get a body that fits their outfit', () => {
    for (const g of guests(60, 7)) {
      expect(g.look.body === 'm' || g.look.body === 'w').toBe(true);
      if (g.look.outfit === 'dirndl') expect(g.look.body).toBe('w');
      if (g.look.beard || g.look.mustache) expect(g.look.body).toBe('m');
    }
  });
});
