import type { Seat } from '../engine/cards';
import type { Rng } from '../engine/rng';
import type { Action, Table } from '../engine/table';
import { type Decision, chooseGame, chooseKlopf, chooseKontra, chooseRe } from './bidding';
import { type Strength, playCard } from './index';

/** How an AI seat plays: its strength and its boldness when bidding (see `candidates`). */
export interface AgentProfile {
  strength: Strength;
  aggr: number;
}

/**
 * The AI's next action at `table` for `seat`, with its reason.
 * It only looks at `table.roundFor(seat)`, so it sees exactly what a human in that seat would see.
 */
export function decide(table: Table, seat: Seat, p: AgentProfile, rng: Rng): Decision<Action> {
  const R = table.roundFor(seat);
  const with_ = <T>(d: Decision<T>, action: (v: T) => Action): Decision<Action> => ({
    value: action(d.value),
    reason: d.reason,
  });
  switch (table.phase) {
    case 'klopf':
      return with_(chooseKlopf(R.hands[seat]!, p.aggr, rng), yes => ({ type: 'klopf', seat, yes }));
    case 'bid':
      return with_(chooseGame(R.hands[seat]!, table.minRank, table.rules, p.aggr), game => ({
        type: 'bid',
        seat,
        game,
      }));
    case 'kontra':
      return with_(chooseKontra(R, seat, p.aggr), yes => ({ type: 'kontra', seat, yes }));
    case 're':
      return with_(chooseRe(R, seat, p.aggr), yes => ({ type: 're', seat, yes }));
    case 'play':
      return with_(playCard(R, seat, p.strength, rng), card => ({ type: 'play', seat, card }));
    case 'idle':
      return { value: { type: 'deal' }, reason: 'Neu gebn.' };
  }
}
