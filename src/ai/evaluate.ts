import { type Card, SUITS, SUIT_NAME, OBER, UNTER, rankOf, suitOf } from '../engine/cards';
import type { GameContext } from '../engine/context';

/** Hand evaluation for trump games (Sauspiel, Farbsolo, Farbwenz). */
export interface TrumpEval {
  score: number;
  trumps: number;
  ober: number;
  unter: number;
  /** Side suits with their ace ("freie Sau"). */
  aces: string[];
  /** Side suits without any card ("frei" = void). */
  voids: string[];
  /** Side suits with cards but no ace. */
  weak: string[];
}

const W_TRUMP: Partial<Record<string, number>> = { O: 3, U: 2, A: 1.5, '10': 1.2 };

export function evalTrump(hand: readonly Card[], ctx: GameContext, unterWeight = 2): TrumpEval {
  let score = 0;
  let trumps = 0;
  let ober = 0;
  let unter = 0;
  const aces: string[] = [];
  const voids: string[] = [];
  const weak: string[] = [];
  for (const c of hand) {
    if (!ctx.isTrump(c)) continue;
    trumps++;
    const r = rankOf(c);
    if (r === 'O') ober++;
    if (r === 'U') unter++;
    score += r === 'U' ? unterWeight : (W_TRUMP[r] ?? 1);
  }
  for (const s of SUITS) {
    const hasSide = ctx.suitOrder.some(r => !ctx.isTrump(`${s}${r}` as Card));
    if (!hasSide) continue;
    const cs = hand.filter(c => !ctx.isTrump(c) && suitOf(c) === s);
    if (!cs.length) {
      score += 0.8;
      voids.push(SUIT_NAME[s]);
      continue;
    }
    const rs = cs.map(rankOf);
    if (rs.includes('A')) {
      score += 2;
      aces.push(SUIT_NAME[s]);
      if (rs.includes('10')) score += 1;
    } else {
      score -= 0.5 * Math.min(cs.length, 2);
      weak.push(SUIT_NAME[s]);
    }
  }
  return { score, trumps, ober, unter, aces, voids, weak };
}

/** Hand evaluation for Wenz and Geier, where only four figures are trump. */
export interface FigurEval {
  score: number;
  figures: number;
  top: boolean;
  longAce: boolean;
}

export function evalFigur(hand: readonly Card[], figs: readonly Card[], ctx: GameContext): FigurEval {
  const W = [3, 2.5, 2, 1.8];
  let score = 0;
  let figures = 0;
  let longAce = false;
  figs.forEach((c, i) => {
    if (hand.includes(c)) {
      score += W[i]!;
      figures++;
    }
  });
  for (const s of SUITS) {
    const cs = hand.filter(c => !ctx.isTrump(c) && suitOf(c) === s).map(rankOf);
    if (!cs.length) {
      score += 0.6;
      continue;
    }
    if (cs.includes('A')) {
      score += 2.5;
      if (cs.includes('10')) {
        score += 2;
        if (cs.includes('K')) score += 1;
      }
      if (cs.length >= 4) {
        score += 1.5;
        longAce = true;
      }
    } else score -= 0.7 * cs.length;
  }
  return { score, figures, top: hand.includes(figs[0]!), longAce };
}

/** How many of the highest trumps the hand holds without a gap. */
export function topRun(hand: readonly Card[], ctx: GameContext): number {
  let n = 0;
  for (const c of ctx.trumps) {
    if (hand.includes(c)) n++;
    else break;
  }
  return n;
}

export const FIG = { ober: OBER, unter: UNTER };

/** Short German summary of a trump evaluation for explanations. */
export function describeTrump(e: TrumpEval): string {
  const parts = [`${e.trumps} Trümpfe`];
  const ou = e.ober + e.unter;
  if (ou) parts.push(`davon ${ou} Ober/Unter`);
  if (e.aces.length) parts.push(`freie ${e.aces.join('- und ')}-Sau`);
  if (e.voids.length) parts.push(`${e.voids.join(' und ')} frei`);
  return parts.join(', ');
}
