import { type Card, type Seat, SEATS, fullDeck, shuffle, cardName } from '../engine/cards';
import type { Round } from '../engine/round';
import { type Rng, mulberry32 } from '../engine/rng';
import { heuristicPlay } from './heuristic';
import type { Decision } from './bidding';

/**
 * "Profi" strength: Perfect-Information Monte Carlo (PIMC).
 *
 * The hidden cards are dealt randomly many times in a way that is consistent with
 * everything the player could know (own hand, played cards, who showed out of which suit,
 * who can't hold the called ace). For each sampled world, every legal card is tried and
 * the game is played out with the rule-based heuristic. The card with the best average
 * outcome wins. This is how strong card-game AIs (e.g. for Skat and Bridge) work too.
 */

export interface MoveEval {
  card: Card;
  /** Average utility (points of the own party plus bonuses for winning / Schneider). */
  utility: number;
  /** Average final points ("Augen") of the own party. */
  avgPoints: number;
  /** Share of samples where the own party wins the game (0..1). */
  winRate: number;
}

/** Deal the unknown cards to the other seats, respecting known voids. Returns null if impossible. */
export function sampleWorld(R: Round, seat: Seat, rng: Rng): Round | null {
  const w = R.clone();
  const own = new Set(R.hands[seat]);
  const unseen = shuffle(
    fullDeck().filter(c => !R.played.has(c) && !own.has(c)),
    rng,
  );
  const others = SEATS.filter(s => s !== seat);
  const g = R.game!;
  const calledAce = g.type === 'sau' && !R.revealed ? (`${g.suit}A` as Card) : null;
  // The partner knows who called; nobody else can know who holds the ace.
  const eligible = (c: Card, s: Seat) => {
    if (R.voids[s]!.has(R.ctx.eff(c))) return false;
    if (c === calledAce && s === R.player) return false;
    return true;
  };
  for (let attempt = 0; attempt < 40; attempt++) {
    const need = SEATS.map(s => (s === seat ? 0 : R.handSize(s)));
    const hands: Card[][] = [[], [], [], []];
    const order = unseen
      .slice()
      .sort((a, b) => others.filter(s => eligible(a, s)).length - others.filter(s => eligible(b, s)).length);
    let ok = true;
    for (const c of order) {
      const opts = others.filter(s => need[s]! > 0 && (attempt > 30 || eligible(c, s)));
      if (!opts.length) {
        ok = false;
        break;
      }
      const s = opts[Math.floor(rng() * opts.length)]!;
      hands[s]!.push(c);
      need[s]!--;
    }
    if (!ok) continue;
    for (const s of others) w.hands[s] = hands[s]!;
    w.counts = null;
    if (calledAce) {
      const holder = w.hands.findIndex(h => h.includes(calledAce));
      w.partner = holder as Seat;
    }
    return w;
  }
  return null;
}

function playOut(w: Round): void {
  while (!w.done) {
    const s = w.turn();
    w.play(s, heuristicPlay(w, s).value);
  }
}

/** Utility of a finished round from the point of view of `seat`. */
function utility(w: Round, seat: Seat): { u: number; pts: number; win: boolean } {
  const g = w.game!;
  if (g.type === 'ramsch') {
    const pts = w.taken[seat]!;
    const max = Math.max(...w.taken);
    return { u: -pts - (pts === max ? 40 : 0), pts, win: pts !== max };
  }
  const team = w.teamOf(seat);
  const playerSide = team.includes(w.player!);
  const pts = team.reduce<number>((a, s) => a + w.taken[s]!, 0);
  const tricks = team.reduce<number>((a, s) => a + w.won[s]!, 0);
  if (g.type === 'bettel') {
    const lost = w.won[w.player!]! > 0;
    const win = playerSide ? !lost : lost;
    return { u: win ? 100 : 0, pts, win };
  }
  if (g.tout) {
    const allTricks = w.tricks.every(t => team.includes(t.winner) === playerSide);
    const win = playerSide ? allTricks && tricks > 0 : !allTricks;
    return { u: (win ? 100 : 0) + pts / 4, pts, win };
  }
  const win = pts >= (playerSide ? 61 : 60);
  const u = pts + (win ? 40 : 0) + (pts >= 31 ? 15 : 0) + (pts >= 91 ? 15 : 0);
  return { u, pts, win };
}

/** Evaluate every legal card for `seat` by sampling `samples` hidden-card distributions. */
export function evaluateMoves(R: Round, seat: Seat, samples = 40, rng: Rng = mulberry32(0x5eed)): MoveEval[] {
  const legal = R.legal(seat);
  const worlds: Round[] = [];
  for (let i = 0; i < samples; i++) {
    const w = sampleWorld(R, seat, rng);
    if (w) worlds.push(w);
  }
  return legal
    .map(card => {
      let u = 0;
      let pts = 0;
      let wins = 0;
      for (const base of worlds) {
        const w = base.clone();
        w.play(seat, card);
        playOut(w);
        const r = utility(w, seat);
        u += r.u;
        pts += r.pts;
        wins += r.win ? 1 : 0;
      }
      const n = Math.max(1, worlds.length);
      return { card, utility: u / n, avgPoints: pts / n, winRate: wins / n };
    })
    .sort((a, b) => b.utility - a.utility);
}

export function monteCarloPlay(R: Round, seat: Seat, samples = 40, rng?: Rng): Decision<Card> & { evals: MoveEval[] } {
  const legal = R.legal(seat);
  const h = heuristicPlay(R, seat);
  if (legal.length === 1) return { ...h, evals: [] };
  const evals = evaluateMoves(R, seat, samples, rng);
  const best = evals[0]!;
  if (best.card === h.value || evals.find(e => e.card === h.value)!.utility >= best.utility - 0.5)
    return { value: h.value, reason: h.reason, evals };
  const alt = evals.find(e => e.card === h.value)!;
  return {
    value: best.card,
    reason:
      Math.abs(best.winRate - alt.winRate) >= 0.05
        ? `Durchgerechnet: Mit ${cardName(best.card)} gewinnt die Partei in ${pct(best.winRate)} der Verteilungen, mit ${cardName(alt.card)} nur in ${pct(alt.winRate)}.`
        : `Durchgerechnet: Mit ${cardName(best.card)} holt die Partei im Schnitt ${Math.round(best.avgPoints)} Augen, mit ${cardName(alt.card)} nur ${Math.round(alt.avgPoints)}.`,
    evals,
  };
}

export const pct = (x: number): string => `${Math.round(x * 100)} %`;
