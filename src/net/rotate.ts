import type { Action, Play, Seat, SeatView, Settlement, TableEvent, Trick } from '../engine';

/**
 * Turning the table: the UI always shows its own player at seat 0. A guest at absolute seat `k` sees
 * everything shifted by `k` – seat `s` becomes `s - k`, and arrays indexed by seat are rotated the same
 * way. `rotate…(x, k)` goes from absolute to the guest's seats, `rotate…(x, back(k))` the other way.
 */

export const back = (k: number): number => (4 - k) % 4;
export const seat = (s: Seat, k: number): Seat => ((s - k + 4) % 4) as Seat;
const seatN = (s: Seat | null, k: number): Seat | null => (s == null ? null : seat(s, k));
const seats = (a: Seat[], k: number): Seat[] => a.map(s => seat(s, k));
/** An array indexed by seat: the new index `i` holds what the old index `i + k` held. */
export const bySeat = <T>(a: readonly T[], k: number): T[] => a.map((_, i) => a[(i + k) % 4]!);
const play = (p: Play, k: number): Play => ({ ...p, seat: seat(p.seat, k) });
const trick = (t: Trick, k: number): Trick => ({
  ...t,
  cards: t.cards.map(p => play(p, k)),
  winner: seat(t.winner, k),
});

export function rotateSettlement(s: Settlement, k: number): Settlement {
  const r: Settlement = { ...s, taken: bySeat(s.taken, k), stiche: bySeat(s.stiche, k), deltas: bySeat(s.deltas, k) };
  if (s.stock) r.stock = { ...s.stock, seats: seats(s.stock.seats, k) };
  if (s.team) r.team = seats(s.team, k);
  if (s.opp) r.opp = seats(s.opp, k);
  if (s.losers) r.losers = seats(s.losers, k);
  if (s.durchmarsch != null) r.durchmarsch = seat(s.durchmarsch, k);
  return r;
}

export function rotateView(v: SeatView, k: number): SeatView {
  return {
    ...v,
    seat: seat(v.seat, k),
    turn: seatN(v.turn, k),
    dealer: seat(v.dealer, k),
    balances: bySeat(v.balances, k),
    deal: v.deal && { ...v.deal, dealer: seat(v.deal.dealer, k) },
    handSizes: bySeat(v.handSizes, k),
    klopf: bySeat(v.klopf, k),
    bids: v.bids.map(b => ({ ...b, seat: seat(b.seat, k) })),
    player: seatN(v.player, k),
    partner: seatN(v.partner, k),
    trick: v.trick.map(p => play(p, k)),
    tricks: v.tricks.map(t => trick(t, k)),
    last: v.last && rotateSettlement(v.last, k),
  };
}

export function rotateEvent(e: TableEvent, k: number): TableEvent {
  switch (e.type) {
    case 'dealt':
      return { ...e, dealer: seat(e.dealer, k) };
    case 'klopf':
    case 'bid':
    case 'kontra':
    case 're':
    case 'play':
      return { ...e, seat: seat(e.seat, k) };
    case 'game':
      return { ...e, player: seatN(e.player, k) };
    case 'trick':
      return { ...e, winner: seat(e.winner, k) };
    case 'stock':
      return { ...e, deltas: bySeat(e.deltas, k) };
    case 'end':
      return { ...e, settlement: rotateSettlement(e.settlement, k) };
    case 'rules':
    case 'zam':
    case 'bock':
      return e;
  }
}

export function rotateAction(a: Action, k: number): Action {
  return 'seat' in a ? { ...a, seat: seat(a.seat, k) } : a;
}
