import type { Seat } from '../engine/cards';
import type { Round } from '../engine/round';
import type { Settlement } from '../engine/scoring';
import type { Grade } from '../training/trainer';

export type Role = 'spieler' | 'partner' | 'gegner' | 'ramsch';

export interface Stats {
  version: 1;
  games: number;
  /** Per game type when the human declared it. */
  declared: Record<string, { played: number; won: number }>;
  roles: Record<Role, { played: number; won: number }>;
  /** Human balance after each game (cents), last 300. */
  balance: number[];
  trainer: Record<Grade, number>;
  bids: Record<Grade, number>;
  /** Most common mistake categories ("trickLead", ...). */
  highlights: { schneider: number; schwarz: number; sie: number; tout: number; durchmarsch: number };
  bestWin: number;
  worstLoss: number;
  /** Finished tournaments, newest last (last 20). */
  turniere?: TournamentResult[];
}

export interface TournamentResult {
  /** Date as YYYY-MM-DD. */
  date: string;
  format: string;
  place: number;
  of: number;
  points: number;
}

export function recordTournament(s: Stats, r: TournamentResult): Stats {
  (s.turniere ??= []).push(r);
  if (s.turniere.length > 20) s.turniere.shift();
  return s;
}

export const emptyStats = (): Stats => ({
  version: 1,
  games: 0,
  declared: {},
  roles: {
    spieler: { played: 0, won: 0 },
    partner: { played: 0, won: 0 },
    gegner: { played: 0, won: 0 },
    ramsch: { played: 0, won: 0 },
  },
  balance: [],
  trainer: { gut: 0, ok: 0, fehler: 0 },
  bids: { gut: 0, ok: 0, fehler: 0 },
  highlights: { schneider: 0, schwarz: 0, sie: 0, tout: 0, durchmarsch: 0 },
  bestWin: 0,
  worstLoss: 0,
});

const typeKey = (R: Round): string => {
  const g = R.game!;
  if (g.sie) return 'Sie';
  const base = {
    sau: 'Sauspiel',
    solo: 'Farbsolo',
    wenz: 'Wenz',
    geier: 'Geier',
    farbwenz: 'Farbwenz',
    bettel: 'Bettel',
    ramsch: 'Ramsch',
  }[g.type];
  return base + (g.tout ? ' Tout' : '');
};

/** Update the statistics after a game, from the point of view of `me` (the human). */
export function recordGame(s: Stats, R: Round, r: Settlement, balance: number, me: Seat = 0): Stats {
  const delta = r.deltas[me]!;
  const won = delta > 0;
  s.games++;
  const role: Role =
    R.game!.type === 'ramsch' ? 'ramsch' : R.player === me ? 'spieler' : R.partner === me ? 'partner' : 'gegner';
  s.roles[role].played++;
  if (won) s.roles[role].won++;
  if (role === 'spieler') {
    const k = typeKey(R);
    const e = (s.declared[k] ??= { played: 0, won: 0 });
    e.played++;
    if (won) e.won++;
  }
  s.balance.push(balance);
  if (s.balance.length > 300) s.balance.shift();
  if (r.schneider && won && R.game!.type !== 'ramsch') s.highlights.schneider++;
  if (r.schwarz && won && !R.game!.sie) s.highlights.schwarz++;
  if (R.game!.sie && role === 'spieler') s.highlights.sie++;
  if (R.game!.tout && role === 'spieler' && won) s.highlights.tout++;
  if (r.durchmarsch === me) s.highlights.durchmarsch++;
  s.bestWin = Math.max(s.bestWin, delta);
  s.worstLoss = Math.min(s.worstLoss, delta);
  return s;
}

export const winRate = (x: { played: number; won: number }): number => (x.played ? x.won / x.played : 0);
