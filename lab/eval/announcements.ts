import type { Seat, Table } from '../../src/engine';
import type { Announcements } from '../../src/ai/worlds';

/** Everything said aloud in the current deal of `table` (bids, Kontra, Re), as constraints for world sampling. */
export function announcementsOf(table: Table): Announcements {
  let bids: NonNullable<Announcements['bids']> = [];
  let kontra: Seat[] = [];
  let re: Seat[] = [];
  for (const a of table.log) {
    if (a.type === 'deal') {
      bids = [];
      kontra = [];
      re = [];
    } else if (a.type === 'bid') bids.push({ seat: a.seat, game: a.game });
    else if (a.type === 'kontra' && a.yes) kontra.push(a.seat);
    else if (a.type === 're' && a.yes) re.push(a.seat);
  }
  return { bids, kontra, re, rules: table.rules };
}
