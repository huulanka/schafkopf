import {
  type Action,
  type Card,
  type Game,
  type SeatView,
  gameOptions,
  gameRank,
  makeCtx,
  roundFromView,
  sortHand,
} from '../../src/engine';
import { cardLabel, gameLabel } from './names';

/** One choice offered to a model: a short id (`a1`, `a2`, …), the engine action and a readable label. */
export interface LegalAction {
  id: string;
  action: Action;
  label: string;
}

/**
 * Every action the seat may take now, computed only from its view, in a stable order.
 * Empty when it is not the seat's turn.
 */
export function legalActions(v: SeatView): LegalAction[] {
  if (v.turn !== v.seat) return [];
  const seat = v.seat;
  const list: { action: Action; label: string }[] = [];
  switch (v.phase) {
    case 'bid': {
      const min = Math.max(0, ...v.bids.filter(b => b.game).map(b => gameRank(b.game!)));
      list.push({ action: { type: 'bid', seat, game: null }, label: 'pass (weiter)' });
      for (const g of gameOptions(v.hand, v.rules).filter((x: Game) => gameRank(x) > min))
        list.push({ action: { type: 'bid', seat, game: g }, label: `announce ${gameLabel(g)}` });
      break;
    }
    case 'kontra':
      list.push({ action: { type: 'kontra', seat, yes: false }, label: 'no Kontra' });
      list.push({ action: { type: 'kontra', seat, yes: true }, label: 'Kontra (double the game)' });
      break;
    case 're':
      list.push({ action: { type: 're', seat, yes: false }, label: 'no Re' });
      list.push({ action: { type: 're', seat, yes: true }, label: 'Re (double again)' });
      break;
    case 'play': {
      const r = roundFromView(v)!;
      const ctx = makeCtx(v.game!);
      for (const card of sortHand(r.legal(seat), ctx) as Card[])
        list.push({ action: { type: 'play', seat, card }, label: `play ${cardLabel(card)}` });
      break;
    }
    default:
      break;
  }
  return list.map((x, i) => ({ id: `a${i + 1}`, ...x }));
}
