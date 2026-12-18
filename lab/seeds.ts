import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Seat, SEATS } from '../src/engine';
import { sha256 } from './log/runLog';

/**
 * Versioned seed lists for the anchor format. A list is frozen once results from it are reported: a new list gets a
 * new file. Each seed is one shuffle; the anchor format plays it four times, with the agent in each seat (duplicate
 * deals), so card luck cancels out between agents and against the reference bot in the same seat.
 */
export interface SeedList {
  version: string;
  /** How the seeds were made (for the record; the list itself is authoritative). */
  origin: string;
  seeds: number[];
}

export interface AnchorDeal {
  /** Index in the run: `4 × seed index + seat`. */
  deal: number;
  seed: number;
  seat: Seat;
}

const DIR = join(import.meta.dirname, 'seeds');

export function loadSeedList(version: string): SeedList & { sha256: string } {
  const text = readFileSync(join(DIR, `${version}.json`), 'utf8');
  const list = JSON.parse(text) as SeedList;
  if (list.version !== version) throw new Error(`seed list ${version}: file says version ${list.version}`);
  if (new Set(list.seeds).size !== list.seeds.length) throw new Error(`seed list ${version}: duplicate seeds`);
  return { ...list, sha256: sha256(text) };
}

/** All deals of a seed list in the anchor format: every seed with the agent in seats 0, 1, 2 and 3. */
export function anchorDeals(list: Pick<SeedList, 'seeds'>): AnchorDeal[] {
  return list.seeds.flatMap((seed, i) => SEATS.map(seat => ({ deal: 4 * i + seat, seed, seat })));
}
