import { type Seat, SEATS } from './cards';
import type { Game } from './games';
import type { Round } from './round';

/** Prices in cents: Sauspiel base and Solo base. Extras (Schneider, Schwarz, Laufende) cost the Sauspiel base. */
export interface Tarif {
  sau: number;
  solo: number;
  /** Price of Schneider, Schwarz and each Laufende (default: the Sauspiel price). */
  extra?: number;
}
export const DEFAULT_TARIF: Tarif = { sau: 10, solo: 50 };

export interface Settlement {
  game: Game;
  /** 2^(Klopfer + Kontra + Re + Bock) */
  mult: number;
  nK: number;
  /** Doublings by Bockrunden. */
  bock: number;
  /** The Stock this game won, set by the table: every seat in `seats` got `each` cents. */
  stock?: { seats: Seat[]; each: number };
  kontra: boolean;
  re: boolean;
  taken: number[];
  stiche: number[];
  /** Money change per seat in cents; always sums to zero. */
  deltas: number[];
  early: Round['early'];
  /** Value per opponent (after all multipliers). */
  value: number;
  won?: boolean;
  team?: Seat[];
  opp?: Seat[];
  tPts?: number;
  oPts?: number;
  tTr?: number;
  oTr?: number;
  schneider?: boolean;
  schwarz?: boolean;
  lauf?: number;
  /** Ramsch only */
  losers?: Seat[];
  jungfrau?: number;
  durchmarsch?: Seat;
}

/** Laufende only count from three (Wenz and Geier: from two). */
export function countedLaufende(g: Game, n: number): number {
  return n < (g.type === 'wenz' || g.type === 'geier' ? 2 : 3) ? 0 : n;
}

/** What one opponent pays (or gets) for a game, before the solo player's ×3. */
export function gameValue(
  g: Game,
  x: { schneider: boolean; schwarz: boolean; lauf: number; mult: number },
  tarif: Tarif,
): number {
  if (g.type === 'bettel') return tarif.solo * x.mult;
  let v =
    (g.type === 'sau' ? tarif.sau : tarif.solo) +
    (x.schneider ? (tarif.extra ?? tarif.sau) : 0) +
    (x.schwarz ? (tarif.extra ?? tarif.sau) : 0) +
    x.lauf * (tarif.extra ?? tarif.sau);
  if (g.tout) v *= 2;
  if (g.sie) v *= 4;
  return v * x.mult;
}

export function settle(R: Round, tarif: Tarif): Settlement {
  const g = R.game!;
  const nK = R.klopf.filter(Boolean).length;
  const mult = 2 ** (nK + (R.kontra ? 1 : 0) + (R.re ? 1 : 0) + R.bock);
  const deltas = [0, 0, 0, 0];
  const base = {
    game: g,
    mult,
    nK,
    bock: R.bock,
    kontra: R.kontra,
    re: R.re,
    taken: R.taken.slice(),
    stiche: R.won.slice(),
    deltas,
    early: R.early,
  };

  if (g.type === 'ramsch') {
    const durch = R.won.findIndex(n => n === R.perHand);
    if (durch >= 0) {
      const v = tarif.solo * mult;
      for (const s of SEATS) deltas[s] = s === durch ? 3 * v : -v;
      return { ...base, value: v, durchmarsch: durch as Seat, losers: SEATS.filter(s => s !== durch) };
    }
    const max = Math.max(...R.taken);
    const losers = SEATS.filter(s => R.taken[s] === max);
    const jungfrau = R.won.filter(n => n === 0).length;
    const v = tarif.sau * mult * 2 ** jungfrau;
    const winners = SEATS.filter(s => !losers.includes(s));
    for (const l of losers)
      for (const w of winners) {
        deltas[l]! -= v;
        deltas[w]! += v;
      }
    return { ...base, losers, jungfrau, value: v };
  }

  const P = R.player!;
  const team: Seat[] = g.type === 'sau' ? [P, R.partner!] : [P];
  const opp = SEATS.filter(s => !team.includes(s));
  const sum = (arr: number[], list: Seat[]) => list.reduce<number>((a, s) => a + arr[s]!, 0);
  const tPts = sum(R.taken, team);
  const oPts = sum(R.taken, opp);
  const tTr = sum(R.won, team);
  const oTr = sum(R.won, opp);
  let won: boolean;
  if (g.sie) won = true;
  else if (g.type === 'bettel') won = tTr === 0;
  else if (g.tout) won = oTr === 0;
  else won = tPts >= 61;

  let schneider = false;
  let schwarz = false;
  let lauf = 0;
  if (g.type !== 'bettel') {
    lauf = countedLaufende(g, R.laufende());
    if (g.sie) {
      schneider = schwarz = true;
      lauf = 8;
    } else if (!g.tout) {
      schneider = (won ? oPts : tPts) <= 30;
      schwarz = (won ? oTr : tTr) === 0;
    }
  }
  const value = gameValue(g, { schneider, schwarz, lauf, mult }, tarif);
  const sign = won ? 1 : -1;
  if (g.type === 'sau') {
    for (const s of team) deltas[s] = sign * value;
    for (const s of opp) deltas[s] = -sign * value;
  } else {
    deltas[P] = sign * 3 * value;
    for (const s of opp) deltas[s] = -sign * value;
  }
  return { ...base, won, team, opp, tPts, oPts, tTr, oTr, schneider, schwarz, lauf, value };
}
