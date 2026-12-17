import type { Seat } from './cards';
import { type Action, type Phase, type TableEvent, Table, TableError } from './table';

/**
 * Decides for one seat. A local player answers through the UI, the AI computes its move, a remote player
 * (later) sends it over the network. Whoever it is only gets the seat and the phase; what they may see
 * comes from `Table.viewFor` / `roundFromView`.
 */
export type Controller = (seat: Seat, phase: Exclude<Phase, 'idle'>) => Promise<Action>;

export interface DealHooks {
  /** Called with the events of each applied action, in order; the deal waits for it (animations). */
  show(events: TableEvent[], action: Action): Promise<void>;
  /** Called when an action was refused; the same seat is asked again. Default: rethrow. */
  refused?(seat: Seat, action: Action, error: TableError): void;
}

/**
 * Play one deal on `table`, from the deal to the settlement (or until everybody passed), asking `act`
 * for the seat whose turn it is. This is the async twin of `playDeal` in `sim/simulate.ts`:
 * the browser game, and later the network host, drive their table through it.
 */
export async function driveDeal(table: Table, act: Controller, hooks: DealHooks): Promise<void> {
  if (table.phase === 'idle') {
    const deal: Action = { type: 'deal' };
    await hooks.show(table.apply(deal), deal);
  }
  while (table.phase !== 'idle') {
    const seat = table.turn!;
    const phase = table.phase;
    const action = await act(seat, phase);
    let events: TableEvent[];
    try {
      events = table.apply(action);
    } catch (e) {
      if (e instanceof TableError && hooks.refused) {
        hooks.refused(seat, action, e);
        continue;
      }
      throw e;
    }
    await hooks.show(events, action);
  }
}
