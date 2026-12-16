import type { Card, Seat } from '../engine/cards';
import type { Round } from '../engine/round';
import { type Rng } from '../engine/rng';
import { heuristicPlay } from './heuristic';
import { monteCarloPlay } from './montecarlo';
import type { Decision } from './bidding';

export * from './bidding';
export * from './evaluate';
export * from './heuristic';
export * from './montecarlo';
export * from './agent';

/** Playing strength of an AI opponent. */
export type Strength = 'anfaenger' | 'stammtisch' | 'profi';
export const STRENGTH_LABEL: Record<Strength, string> = {
  anfaenger: 'Anfänger',
  stammtisch: 'Stammtisch',
  profi: 'Profi',
};

/** Pick a card for `seat` at the given strength. */
export function playCard(R: Round, seat: Seat, strength: Strength, rng: Rng = Math.random): Decision<Card> {
  if (strength === 'profi') return monteCarloPlay(R, seat, 32, rng);
  if (strength === 'anfaenger') {
    const legal = R.legal(seat);
    if (legal.length > 1 && rng() < 0.4) {
      const c = legal[Math.floor(rng() * legal.length)]!;
      return { value: c, reason: 'Ohne groß nachzudenken irgendwas hingeschmissen.' };
    }
  }
  return heuristicPlay(R, seat);
}
