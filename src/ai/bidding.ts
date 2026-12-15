import { type Card, type Seat, SUITS, rankOf, suitOf, OBER, UNTER } from '../engine/cards';
import { SAU_CTX, makeCtx } from '../engine/context';
import { type Game, type RuleOptions, canCall, gameRank, gameName, hasSie } from '../engine/games';
import type { Round } from '../engine/round';
import type { Rng } from '../engine/rng';
import { evalTrump, evalFigur, topRun, describeTrump } from './evaluate';

/** Any AI decision comes with a reason, so players can learn from it. */
export interface Decision<T> {
  value: T;
  reason: string;
}

interface Candidate {
  game: Game;
  score: number;
  why: string;
}

/**
 * All games the hand is strong enough for. `aggr` shifts the thresholds:
 * positive = bolder (characters like Resi), negative = more careful (Sepp).
 */
export function candidates(hand: readonly Card[], rules: RuleOptions, aggr = 0): Candidate[] {
  const out: Candidate[] = [];
  const sauE = evalTrump(hand, SAU_CTX);
  const callable = (['E', 'G', 'S'] as const).filter(s => canCall(hand, s));
  if (callable.length && sauE.trumps >= 4 && sauE.score >= 9.5 - aggr) {
    // Call the suit where we hold the fewest cards (partner's ace is then most likely to stand).
    callable.sort(
      (a, b) =>
        hand.filter(c => SAU_CTX.eff(c) === a).length - hand.filter(c => SAU_CTX.eff(c) === b).length ||
        (hand.includes(`${a}10`) ? 1 : 0) - (hand.includes(`${b}10`) ? 1 : 0),
    );
    out.push({
      game: { type: 'sau', suit: callable[0]! },
      score: sauE.score,
      why: `${describeTrump(sauE)} – genug für a Sauspiel, mit dem Partner zsamm.`,
    });
  }
  for (const s of SUITS) {
    const ctx = makeCtx({ type: 'solo', suit: s });
    const e = evalTrump(hand, ctx);
    if (e.trumps >= 6 && e.score >= 14 - aggr) {
      const run = topRun(hand, ctx);
      const side = hand.filter(c => !ctx.isTrump(c));
      const tout = (e.trumps === 8 && run >= 2) || (e.trumps >= 7 && run >= 4 && side.every(c => rankOf(c) === 'A'));
      out.push({
        game: { type: 'solo', suit: s, ...(tout ? { tout: true } : {}) },
        score: e.score,
        why: `${describeTrump(e)} – des reicht alloa${tout ? ', und es geht koa Stich weg' : ''}.`,
      });
    }
  }
  const wctx = makeCtx({ type: 'wenz' });
  const w = evalFigur(hand, UNTER, wctx);
  if ((w.figures >= 3 || (w.figures >= 2 && w.top)) && w.score >= 13 - aggr) {
    const tout =
      w.figures === 4 &&
      hand
        .filter(c => !wctx.isTrump(c))
        .every(c => rankOf(c) === 'A' || (rankOf(c) === '10' && hand.includes(`${suitOf(c)}A`)));
    out.push({
      game: { type: 'wenz', ...(tout ? { tout: true } : {}) },
      score: w.score,
      why: `${w.figures} Unter${w.top ? ' mit dem Eichel-Unter' : ''} und stehende Säue – a Wenz.`,
    });
  }
  if (rules.geier) {
    const gctx = makeCtx({ type: 'geier' });
    const ge = evalFigur(hand, OBER, gctx);
    if ((ge.figures >= 3 || (ge.figures >= 2 && ge.top)) && ge.score >= 13 - aggr)
      out.push({ game: { type: 'geier' }, score: ge.score, why: `${ge.figures} Ober und gute Farben – a Geier.` });
  }
  if (rules.farbwenz) {
    for (const s of SUITS) {
      const ctx = makeCtx({ type: 'farbwenz', suit: s });
      const e = evalTrump(hand, ctx, 3);
      if (e.trumps >= 6 && e.score >= 15 - aggr && hand.includes('EU'))
        out.push({ game: { type: 'farbwenz', suit: s }, score: e.score, why: `${describeTrump(e)} – a Farbwenz.` });
    }
  }
  if (rules.bettel) {
    const low = hand.every(c => ['7', '8', '9', '10', 'U'].includes(rankOf(c)));
    const safe = SUITS.every(s => {
      const rs = hand.filter(c => suitOf(c) === s).map(rankOf);
      return !rs.length || rs.includes('7') || (rs.includes('8') && rs.length <= 2);
    });
    if (low && safe)
      out.push({ game: { type: 'bettel' }, score: 10, why: 'Lauter kloane Kartn mit Siebener – Bettel.' });
  }
  if (hasSie(hand))
    out.push({ game: { type: 'solo', suit: 'H', sie: true }, score: 99, why: 'Alle Ober und Unter – Sie!' });
  return out;
}

/** The game the AI announces, or `null` to pass ("weiter"). */
export function chooseGame(
  hand: readonly Card[],
  minRank: number,
  rules: RuleOptions,
  aggr = 0,
): Decision<Game | null> {
  const all = candidates(hand, rules, aggr);
  const c = all.filter(x => gameRank(x.game) > minRank);
  if (!c.length) {
    if (all.length)
      return { value: null, reason: `${gameName(all[0]!.game)} waar drin, aber des is ned höher ois des Ogsagte.` };
    const e = evalTrump(hand, SAU_CTX);
    return {
      value: null,
      reason: `${describeTrump(e)} – des is z'wenig. Fürs Sauspiel braucht's meistens vier Trümpf mit zwoa Ober oder Unter.`,
    };
  }
  c.sort((a, b) => gameRank(b.game) - gameRank(a.game) || b.score - a.score);
  return { value: c[0]!.game, reason: c[0]!.why };
}

/** Knock ("klopfen") after seeing the first four cards. */
export function chooseKlopf(first4: readonly Card[], aggr = 0, rng: Rng = Math.random): Decision<boolean> {
  const o = first4.filter(c => rankOf(c) === 'O').length;
  const u = first4.filter(c => rankOf(c) === 'U').length;
  const a = first4.filter(c => rankOf(c) === 'A').length;
  const s = o * 1.3 + u + a * 0.5;
  const yes = s + aggr * 0.5 + rng() * 0.6 >= 4;
  return {
    value: yes,
    reason: yes
      ? `${o} Ober, ${u} Unter und ${a} Säu in de erstn vier – do derf ma klopfa.`
      : 'De erstn vier Kartn san ned stark gnua zum Klopfa.',
  };
}

export function chooseKontra(R: Round, seat: Seat, aggr = 0): Decision<boolean> {
  const g = R.game!;
  const no = (reason: string) => ({ value: false, reason });
  if (g.type === 'ramsch' || g.sie || g.type === 'bettel') return no("Do gibt's koa Kontra.");
  if (R.onPlayerSide(seat)) return no('Gega de eigene Partei gibt ma koa Kontra.');
  const hand = R.hands[seat]!;
  const e = evalTrump(hand, R.ctx);
  let yes: boolean;
  if (g.type === 'sau') yes = e.trumps >= 4 && e.score >= 12 - aggr;
  else if (g.type === 'wenz' || g.type === 'geier') {
    const f = evalFigur(hand, g.type === 'wenz' ? UNTER : OBER, R.ctx);
    yes = f.figures >= 2 && f.score >= 12 - aggr;
  } else
    yes = e.trumps >= 4 && hand.filter(c => R.ctx.isTrump(c) && rankOf(c) === 'O').length >= 2 && e.score >= 11 - aggr;
  return yes
    ? { value: true, reason: `${describeTrump(e)} – mit so vui Trumpf gega an Spieler lohnt se a Kontra.` }
    : no("Z'wenig Trumpf, um an Spieler zu ärgern.");
}

export function chooseRe(R: Round, seat: Seat, aggr = 0): Decision<boolean> {
  if (!R.onPlayerSide(seat) || R.game!.type === 'bettel')
    return { value: false, reason: "Re gibt's nur für de Spielpartei." };
  const e = evalTrump(R.hands[seat]!, R.ctx);
  const yes = e.score >= (R.game!.type === 'sau' ? 15 : 19) - aggr;
  return {
    value: yes,
    reason: yes ? `${describeTrump(e)} – des Kontra is a Witz, Re!` : 'Lieber ned no mehr riskieren.',
  };
}
