import { type Card, type Seat, type Game, type RuleOptions, cardName, gameName, gameRank, sameGame } from '../engine';
import type { Round } from '../engine/round';
import { type Rng, mulberry32 } from '../engine/rng';
import { type MoveEval, chooseGame, evaluateMoves, heuristicPlay, pct } from '../ai';

/** How good a decision was, from the trainer's ("da Wirt") point of view. */
export type Grade = 'gut' | 'ok' | 'fehler';

export interface PlayAssessment {
  grade: Grade;
  chosen: MoveEval;
  best: MoveEval;
  /** All legal cards ranked best-first. */
  ranking: MoveEval[];
  /** Plain-language feedback. */
  text: string;
}

/**
 * Grade a card the human played, before it is played (`R` must be the state before the move).
 * Uses the same Monte-Carlo search as the "Profi" AI, but only with what the human can know.
 */
export function assessPlay(
  R: Round,
  seat: Seat,
  card: Card,
  samples = 48,
  rng: Rng = mulberry32(0xbeef),
): PlayAssessment | null {
  const legal = R.legal(seat);
  if (legal.length < 2) return null;
  const ranking = evaluateMoves(R, seat, samples, rng);
  const best = ranking[0]!;
  const chosen = ranking.find(e => e.card === card)!;
  const diff = best.utility - chosen.utility;
  const grade: Grade = diff <= 4 ? 'gut' : diff <= 12 ? 'ok' : 'fehler';
  let text: string;
  if (chosen.card === best.card || grade === 'gut') {
    text = `Passt! ${cardName(card)} war ${chosen.card === best.card ? 'die beste Karte' : 'so gut wie die beste'}.`;
  } else {
    const why = heuristicPlay(R, seat);
    const reason = why.value === best.card ? ` ${why.reason}` : '';
    const cmp =
      Math.abs(best.winRate - chosen.winRate) >= 0.1
        ? `damit gewinnt deine Partei in ${pct(best.winRate)} der Fälle, mit ${cardName(card)} nur in ${pct(chosen.winRate)}`
        : `damit holt deine Partei im Schnitt ${Math.round(best.avgPoints)} Augen, mit ${cardName(card)} nur ${Math.round(chosen.avgPoints)}`;
    text = `${grade === 'fehler' ? 'Des war nix. Besser' : 'Geht, aber besser'}: ${cardName(best.card)} – ${cmp}.${reason}`;
  }
  return { grade, chosen, best, ranking, text };
}

export interface BidAssessment {
  grade: Grade;
  recommended: Game | null;
  text: string;
}

/** Grade the human's announcement against the AI's recommendation for the same hand. */
export function assessBid(
  hand: readonly Card[],
  minRank: number,
  rules: RuleOptions,
  chosen: Game | null,
  derb = true,
): BidAssessment {
  const rec = chooseGame(hand, minRank, rules, 0);
  const r = rec.value;
  if (sameGame(r, chosen) || (!r && !chosen))
    return { grade: 'gut', recommended: r, text: `Richtig eingeschätzt. ${rec.reason}` };
  if (r && chosen && r.type === chosen.type)
    return { grade: 'gut', recommended: r, text: `Passt – ${gameName(r, derb)} wär genauso gangen.` };
  if (!chosen)
    return { grade: 'ok', recommended: r, text: `Da wär was drin gwesen: ${gameName(r, derb)}. ${rec.reason}` };
  if (!r) return { grade: 'fehler', recommended: null, text: `Mutig! Da Wirt hätt „weiter“ gsagt. ${rec.reason}` };
  const higher = gameRank(chosen) > gameRank(r);
  return {
    grade: 'ok',
    recommended: r,
    text: `${higher ? 'Ambitioniert.' : 'Vorsichtig.'} Da Wirt hätt ${gameName(r, derb)} gspuit. ${rec.reason}`,
  };
}
