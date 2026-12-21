import {
  type Action,
  type Card,
  type Game,
  type Seat,
  type SeatView,
  type TableSave,
  Table,
  cardName,
  gameName,
  gameRank,
  roundFromView,
} from '../engine';
import { type BidAssessment, type PlayAssessment, assessBid, assessPlay } from './trainer';

/** One moment of a finished deal, with all hands open. */
export interface ReplayStep {
  /** What led here; null for the start (cards dealt, nobody has said anything yet). */
  action: Action | null;
  hands: Card[][];
  /** The cards on the table; a complete trick stays until the next card. */
  trick: { seat: Seat; card: Card }[];
  /** Who takes the complete trick, and what it is worth. */
  winner: Seat | null;
  pts: number;
  /** Number of the trick (from 1), 0 before the first card. */
  trickNo: number;
  /** Points per seat so far. */
  taken: number[];
}

/** A decision of seat 0 worth looking at: there was a choice. */
export interface OwnDecision {
  /** Index of the step that shows its result. */
  step: number;
  /** Exactly what seat 0 knew then; the assessment uses nothing else. */
  view: SeatView;
  action: Extract<Action, { type: 'bid' | 'play' }>;
}

export interface Replay {
  game: Game;
  /** The declarer's party; empty in a Ramsch. */
  team: Seat[];
  steps: ReplayStep[];
  decisions: OwnDecision[];
}

/** Take the last deal of a saved table apart, or null if no trick was played in it (thrown in, or a Sie). */
export function replayOf(save: TableSave): Replay | null {
  const start = save.log.map(a => a.type).lastIndexOf('deal');
  if (start < 0) return null;
  const T = Table.load({ config: save.config, log: save.log.slice(0, start + 1) });
  const steps: ReplayStep[] = [];
  const decisions: OwnDecision[] = [];
  const snap = (action: Action | null) => {
    const R = T.round!;
    const complete = action?.type === 'play' && !R.trick.length ? R.lastTrick : null;
    steps.push({
      action,
      hands: R.hands.map(h => h.slice()),
      trick: (complete?.cards ?? R.trick).map(p => ({ seat: p.seat, card: p.card })),
      winner: complete?.winner ?? null,
      pts: complete?.pts ?? 0,
      trickNo: R.tricks.length + (R.trick.length ? 1 : 0),
      taken: R.taken.slice(),
    });
  };
  snap(null);
  for (const a of save.log.slice(start + 1)) {
    if (a.type === 'rules') break;
    const view = 'seat' in a && a.seat === 0 ? T.viewFor(0) : null;
    const choice = a.type === 'bid' || (a.type === 'play' && T.round!.legal(a.seat).length > 1);
    T.apply(a);
    // Silence ("ned klopft", "koa Kontra") is not worth a step.
    if ((a.type === 'klopf' || a.type === 'kontra' || a.type === 're') && !a.yes) continue;
    snap(a);
    if (view && choice && (a.type === 'bid' || a.type === 'play'))
      decisions.push({ step: steps.length - 1, view, action: a });
  }
  const R = T.round!;
  if (!R.game || !R.tricks.length) return null;
  return { game: R.game, team: R.player == null ? [] : R.teamOf(R.player), steps, decisions };
}

/** What the trainer says about a decision, from what seat 0 knew at that moment. */
export function assessDecision(d: OwnDecision, derb = true): BidAssessment | PlayAssessment | null {
  if (d.action.type === 'play') return assessPlay(roundFromView(d.view)!, 0, d.action.card);
  const min = Math.max(0, ...d.view.bids.map(b => (b.game ? gameRank(b.game) : 0)));
  return assessBid(d.view.hand, min, d.view.rules, d.action.game, derb);
}

/** A step in words. `name` gives the players' names. */
export function describeStep(s: ReplayStep, name: (s: Seat) => string, derb = true): string {
  const a = s.action;
  if (!a || !('seat' in a)) return 'De Kartn san gebn.';
  const me = a.seat === 0;
  const who = name(a.seat);
  switch (a.type) {
    case 'klopf':
      return `${who} ${me ? 'klopfst' : 'klopft'}.`;
    case 'bid':
      return a.game
        ? `${who} ${me ? 'sagst' : 'sagt'} ${gameName(a.game, derb)} an.`
        : `${who} ${me ? 'sagst' : 'sagt'} weiter.`;
    case 'kontra':
      return `${who} ${me ? 'gibst' : 'gibt'} Kontra.`;
    case 're':
      return `${who} ${me ? 'sagst' : 'sagt'} Re.`;
    case 'play': {
      const won = s.winner == null ? '' : ` Da Stich ghert ${s.winner === 0 ? 'dir' : name(s.winner)}, ${s.pts} Augn.`;
      return `${who} ${me ? 'spuist' : 'spuit'} ${cardName(a.card)}.${won}`;
    }
  }
}
