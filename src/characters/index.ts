import { pick } from '../engine/rng';
import type { Character, QuipEvent } from './types';

export * from './types';
export * from './roster';
export * from './sayings';
export * from './banter';

/** All lines for an event, filtered by the rudeness setting and with the "!" marker removed. */
export function linesFor(c: Character, ev: QuipEvent, derb: boolean): string[] {
  return (c.quips[ev] ?? []).filter(t => derb || !t.startsWith('!')).map(t => t.replace(/^!/, ''));
}

/** A random line for the event, avoiding the most recent ones. */
const recent: string[] = [];
export function quipFor(c: Character, ev: QuipEvent, derb: boolean, rng: () => number = Math.random): string {
  const all = linesFor(c, ev, derb);
  if (!all.length) return '';
  const fresh = all.filter(t => !recent.includes(t));
  const line = pick(fresh.length ? fresh : all, rng);
  recent.push(line);
  if (recent.length > 24) recent.shift();
  return line;
}
export * from './guests';
