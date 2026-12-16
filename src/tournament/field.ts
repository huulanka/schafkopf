import { ROSTER } from '../characters/roster';
import { guests } from '../characters/guests';
import type { Character } from '../characters/types';
import { type Entrant, HUMAN } from './tournament';

/** Size of a tournament field: six tables. */
export const FIELD_SIZE = 24;

/**
 * The field: the human, all six Originale and generated guests up to `size`.
 * Returns the entrants and the characters behind them (by id).
 */
export function makeField(seed: number, size = FIELD_SIZE): { field: Entrant[]; people: Map<string, Character> } {
  const people = new Map<string, Character>();
  for (const c of [...ROSTER, ...guests(size - 1 - ROSTER.length, seed)]) people.set(c.id, c);
  const field: Entrant[] = [
    { id: HUMAN, strength: 'stammtisch', aggr: 0 },
    ...[...people.values()].map(c => ({ id: c.id, strength: c.strength, aggr: c.aggr })),
  ];
  return { field, people };
}
