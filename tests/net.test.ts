import { describe, expect, it } from 'vitest';
import {
  type Action,
  type RuleOptions,
  type Seat,
  type SeatView,
  type TableEvent,
  SEATS,
  Table,
  DEFAULT_TARIF,
  driveDeal,
  gameRank,
  mulberry32,
  roundFromView,
} from '../src/engine';
import { type AgentProfile, chooseGame, chooseKlopf, chooseKontra, chooseRe, decide, heuristicPlay } from '../src/ai';
import { byId } from '../src/characters';
import {
  Guest,
  Host,
  MemoryHub,
  type MemoryTransport,
  type SeatAction,
  type SeatInfo,
  type HostSeat,
  back,
  parseLook,
  parseToHost,
  rotateView,
} from '../src/net';

const RULES: RuleOptions = { ramsch: true, geier: true, farbwenz: false, bettel: true, bock: true, stock: true };
const AI: AgentProfile = { strength: 'stammtisch', aggr: 0.4 };
const LOOK = byId('kevin').look;
const tick = () => new Promise(r => setTimeout(r, 0));

/** What a guest decides, from nothing but its own (turned) view: it is always seat 0. */
function botAction(v: SeatView): SeatAction {
  const R = roundFromView(v)!;
  const hand = R.hands[0]!;
  const rng = mulberry32(v.games * 31 + hand.length);
  switch (v.phase) {
    case 'klopf':
      return { type: 'klopf', seat: 0, yes: chooseKlopf(hand, 0, rng).value };
    case 'bid': {
      const last = v.bids.filter(b => b.game).pop();
      return { type: 'bid', seat: 0, game: chooseGame(hand, last ? gameRank(last.game!) : 0, v.rules, 0.4).value };
    }
    case 'kontra':
      return { type: 'kontra', seat: 0, yes: chooseKontra(R, 0, 0).value };
    case 're':
      return { type: 're', seat: 0, yes: chooseRe(R, 0, 0).value };
    default:
      return { type: 'play', seat: 0, card: heuristicPlay(R, 0).value };
  }
}

/** The bot's action for an absolute seat, as the guest would send it. */
function botActionFor(table: Table, s: Seat): Action {
  const a = botAction(rotateView(table.viewFor(s), s));
  return { ...a, seat: s } as Action;
}

interface TestGuest {
  guest: Guest;
  net: MemoryTransport;
  seats: SeatInfo[];
  updates: { events: TableEvent[]; view: SeatView }[];
  refused: string[];
  /** Answer automatically when it is this guest's turn. */
  auto: boolean;
  hostLeft?: number;
}

function joinGuest(hub: MemoryHub, name: string, token: string, table: Table | (() => Table), auto = true): TestGuest {
  const tableNow = () => (typeof table === 'function' ? table() : table);
  const net = hub.join();
  const g: TestGuest = { net, seats: [], updates: [], refused: [], auto } as unknown as TestGuest;
  g.guest = new Guest(
    net,
    { name, look: LOOK, token },
    {
      seats: s => (g.seats = s),
      update: (events, view) => {
        g.updates.push({ events, view });
        // Nothing of another seat's hand may ever reach a guest.
        const me = g.guest.seat!;
        for (const o of SEATS)
          if (o !== me) expect(view.hand.filter(c => tableNow().round!.hands[o]!.includes(c))).toEqual([]);
        if (g.auto && view.phase !== 'idle' && view.turn === 0) g.guest.act(botAction(view));
      },
      refused: r => g.refused.push(r),
      full: () => g.refused.push('full'),
      hostLeft: () => (g.hostLeft = (g.hostLeft ?? 0) + 1),
    },
  );
  return g;
}

function openTable(seed: number, hub = new MemoryHub(), from?: { table: Table; seats: HostSeat[] }) {
  const table = from?.table ?? new Table({ rules: RULES, tarif: DEFAULT_TARIF, seed });
  const rng = mulberry32(seed);
  const host = new Host(
    hub.join(from ? 'host2' : 'host'),
    table,
    { name: 'Wirt', look: LOOK },
    ['sepp', 'resi', 'dokta'].map(c => ({ name: byId(c).name, char: c })),
    { fallback: async s => decide(table, s, AI, rng).value, restore: from?.seats },
  );
  const play = (): Promise<void> =>
    driveDeal(table, async s => (host.isGuest(s) ? host.act(s) : decide(table, s, AI, rng).value), {
      show: async ev => {
        host.publish(ev);
        await tick();
      },
      refused: (s, _a, e) => host.refuse(s, e.message),
    });
  return { hub, table, host, play };
}

describe('online table', () => {
  it('plays whole sessions with three guests who only see their own cards', async () => {
    const { hub, table, host, play } = openTable(21);
    const guests = ['Anna', 'Bene', 'Carla'].map((n, i) => joinGuest(hub, n, 'token000' + i, table));
    await tick();
    await tick();
    expect(host.seats.map(s => s.kind)).toEqual(['host', 'guest', 'guest', 'guest']);
    for (let i = 0; i < 8; i++) await play();
    await tick();
    expect(table.games).toBeGreaterThan(4);
    for (const g of guests) {
      const me = g.guest.seat!;
      // The guest sees itself at seat 0 and the host where it really sits.
      expect(g.seats[0]!.name).toBe(host.seats[me]!.name);
      expect(g.seats[back(me)]!.kind).toBe('host');
      const last = g.updates.at(-1)!.view;
      expect(last.seat).toBe(0);
      expect(last.balances).toEqual(rotateView(table.viewFor(me), me).balances);
      expect(g.refused).toEqual([]);
    }
  });

  it('refuses actions for other seats, out of turn, and illegal cards', async () => {
    const { hub, table, host, play } = openTable(4);
    const cheat = joinGuest(hub, 'Schlitzohr', 'cheater01', table, false);
    await tick();
    await tick();
    const me = cheat.guest.seat!;
    expect(me).toBe(1);
    // Acting for somebody else (seat 1 of the guest's own view is a different absolute seat).
    cheat.guest.act({ type: 'klopf', seat: 1, yes: true });
    await tick();
    await tick();
    expect(cheat.refused).toEqual(['Des is ned dei Platz.']);
    // From now on: the cheater tries a card it does not hold once, otherwise it plays fair.
    let tried = false;
    cheat.auto = false;
    const done = play();
    for (let i = 0; i < 4000 && table.phase !== 'idle'; i++) {
      await tick();
      const u = cheat.updates.at(-1);
      if (!u || u.view.turn !== 0 || u.view.phase === 'idle') continue;
      if (u.view.phase === 'play' && !tried) {
        tried = true;
        const foreign = table.round!.hands[(me + 1) % 4]![0]!;
        cheat.guest.act({ type: 'play', seat: 0, card: foreign });
        await tick();
        await tick();
        await tick();
      }
      cheat.updates.push({ ...u, view: { ...u.view, turn: null } });
      cheat.guest.act(botAction(u.view));
    }
    await done;
    expect(tried).toBe(true);
    expect(cheat.refused.some(r => r.startsWith('illegal card'))).toBe(true);
    expect(table.phase).toBe('idle');
    host.close();
  });

  it('lets the character play on for a dropped guest and gives the seat back on rejoin', async () => {
    const { hub, table, host, play } = openTable(9);
    const g = joinGuest(hub, 'Anna', 'annatoken', table);
    await tick();
    await tick();
    const seat = g.guest.seat!;
    // Drop the connection before the first deal: the deal still finishes, decided by the fallback.
    g.net.leave();
    await tick();
    expect(host.seats[seat]!.online).toBe(false);
    while (!table.last) await play();
    // Back with the same token: same seat, and the current table at once.
    const again = joinGuest(hub, 'Anna', 'annatoken', table);
    await tick();
    await tick();
    expect(again.guest.seat).toBe(seat);
    expect(host.seats[seat]!.online).toBe(true);
    expect(again.updates.at(-1)!.view.balances).toEqual(rotateView(table.viewFor(seat), seat).balances);
    await play();
    expect(again.refused).toEqual([]);
  });

  it('takes its guests back when the host page is reloaded in the middle of a deal', async () => {
    const first = openTable(5);
    let table = first.table;
    const g = joinGuest(first.hub, 'Anna', 'annatoken', () => table);
    await tick();
    await tick();
    const seat = g.guest.seat!;
    // Play into the middle of a deal, then lose the host page.
    table.apply({ type: 'deal' });
    while (table.phase !== 'play' || (table.round?.tricks.length ?? 0) < 2) {
      const s = table.turn!;
      table.apply(s === seat ? botActionFor(table, s) : decide(table, s, AI, mulberry32(1)).value);
    }
    const save = table.save();
    const seats = first.host.saveSeats();
    first.host.close();
    await tick();
    expect(g.hostLeft).toBe(1);
    // The reloaded page restores the table and opens the same room again.
    table = Table.load(save);
    const second = openTable(5, first.hub, { table, seats });
    expect(second.host.seats[seat]!.online).toBe(false);
    await tick();
    await tick();
    expect(g.guest.seat).toBe(seat);
    expect(second.host.seats[seat]!.online).toBe(true);
    expect(g.updates.at(-1)!.view.hand.length).toBe(table.viewFor(seat).hand.length);
    while (!table.last) await second.play();
    expect(g.refused).toEqual([]);
  });

  it('says the table is full to a fourth guest', async () => {
    const { hub, table } = openTable(2);
    for (let i = 0; i < 3; i++) joinGuest(hub, 'G' + i, 'guesttok' + i, table);
    await tick();
    const late = joinGuest(hub, 'Zu spät', 'latecomer', table);
    await tick();
    await tick();
    expect(late.refused).toEqual(['full']);
  });
});

describe('protocol checks', () => {
  it('only accepts known look parts and plain colours', () => {
    expect(parseLook(LOOK)).toEqual(LOOK);
    expect(parseLook({ ...LOOK, skin: 'red"/><script>alert(1)</script>' })).toBeNull();
    expect(parseLook({ ...LOOK, hat: 'krone' })).toBeNull();
    expect(parseLook({ ...LOOK, outfit: undefined })).toBeNull();
    expect(parseLook({ ...LOOK, body: 'x' })).toBeNull();
    expect(parseLook({ ...LOOK, body: undefined })).toEqual({ ...LOOK, body: undefined });
  });

  it('cleans names and drops malformed or host-only messages', () => {
    const join = (name: unknown) => parseToHost({ v: 1, t: 'join', name, look: LOOK, token: 'abcdefgh' });
    expect(join('  <b>Anna</b> ')).toMatchObject({ name: 'bAnna/b' });
    expect(join('')).toBeNull();
    expect(join(42)).toBeNull();
    expect(parseToHost({ v: 2, t: 'act', action: { type: 'klopf', seat: 1, yes: true } })).toBeNull();
    expect(parseToHost({ v: 1, t: 'act', action: { type: 'deal' } })).toBeNull();
    expect(parseToHost({ v: 1, t: 'act', action: { type: 'play', seat: 1, card: 'X9' } })).toBeNull();
    expect(parseToHost({ v: 1, t: 'act', action: { type: 'bid', seat: 5, game: null } })).toBeNull();
    expect(
      parseToHost({ v: 1, t: 'act', action: { type: 'bid', seat: 2, game: { type: 'solo', suit: 'Q' } } }),
    ).toBeNull();
    const ok: Action = { type: 'bid', seat: 2, game: { type: 'solo', suit: 'H', tout: true } };
    expect(parseToHost({ v: 1, t: 'act', action: ok })).toEqual({ v: 1, t: 'act', action: ok });
  });
});

describe('turning the table', () => {
  it('shows every seat its own deal as seat 0, and turns back exactly', () => {
    const t = new Table({ rules: RULES, tarif: DEFAULT_TARIF, seed: 17 });
    const rng = mulberry32(17);
    for (let d = 0; d < 6; d++) {
      t.apply({ type: 'deal' });
      for (;;) {
        for (const s of SEATS) {
          const v = t.viewFor(s);
          const turned = rotateView(v, s);
          expect(rotateView(turned, back(s))).toEqual(v);
          const mine = roundFromView(turned)!;
          const real = t.roundFor(s);
          expect(mine.hands[0]).toEqual(real.hands[s]);
          expect(SEATS.map(o => mine.handSize(o))).toEqual(SEATS.map(o => real.handSize(((o + s) % 4) as Seat)));
          if (t.phase === 'play' && t.turn === s) expect(mine.legal(0)).toEqual(real.legal(s));
        }
        if (t.phase === 'idle') break;
        t.apply(decide(t, t.turn!, AI, rng).value);
      }
    }
  });
});
