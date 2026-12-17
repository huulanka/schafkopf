import type { Action, Seat, Table, TableEvent } from '../engine';
import type { Look } from '../characters/types';
import { PROTOCOL, type SeatInfo, type ToGuest, parseToHost } from './protocol';
import type { Transport } from './transport';

/** A seat as the host keeps it: what everybody sees, plus who is behind it. */
export interface HostSeat extends SeatInfo {
  peer?: string;
  /** A guest's secret, so the same guest gets the seat back after a dropped connection. */
  token?: string;
}

export interface HostOptions {
  /** Decides for a guest's seat while the guest is offline (the seat's Stammtisch character plays on). */
  fallback(seat: Seat): Promise<Action>;
  /** Called when somebody sits down, leaves or comes back. */
  changed?(seats: readonly HostSeat[]): void;
  /**
   * Seats from before a reload of the host's page (`Host.saveSeats`). Guests start offline and get their
   * seat back when they join again with their token; until then their character plays.
   */
  restore?: readonly HostSeat[];
}

/**
 * The authoritative end of an online table. The host's browser holds the `Table`; guests only send
 * intents. Every message is checked (`parseToHost`), an action is only taken from the guest who holds
 * the seat and only when it is that seat's turn, and each guest only ever receives its own `viewFor`.
 *
 * Seat 0 is the host. Seats 1–3 start as Stammtisch characters; a joining guest takes the first of them.
 */
export class Host {
  readonly seats: HostSeat[];
  private waiting = new Map<Seat, (a: Action) => void>();
  /** An action that arrived just before the host asked for it (the network can be faster than the UI). */
  private early = new Map<Seat, Action>();

  constructor(
    private net: Transport,
    private table: Table,
    host: { name: string; look: Look },
    ai: { name: string; char: string }[],
    private opts: HostOptions,
  ) {
    this.seats =
      opts.restore?.length === 4
        ? opts.restore.map(({ peer: _peer, ...s }, i) => ({ ...s, online: i === 0 || s.kind === 'ai' }))
        : [
            { kind: 'host', name: host.name, look: host.look, online: true },
            ...ai.slice(0, 3).map(a => ({ kind: 'ai' as const, name: a.name, char: a.char, online: true })),
          ];
    net.onMessage((m, from) => this.receive(m, from));
    net.onPeerLeave(p => this.left(p));
  }

  /** True if a guest (online or not) holds the seat. */
  isGuest(s: Seat): boolean {
    return this.seats[s]!.kind === 'guest';
  }

  /** Wait for the guest at `s` to act; while it is offline its character decides. */
  act(s: Seat): Promise<Action> {
    const seat = this.seats[s]!;
    if (!seat.online) return this.opts.fallback(s);
    const a = this.early.get(s);
    if (a) {
      this.early.delete(s);
      return Promise.resolve(a);
    }
    return new Promise(resolve => this.waiting.set(s, resolve));
  }

  /** Send every guest the events of an action and its own view of the table afterwards. */
  publish(events: TableEvent[]): void {
    this.seats.forEach((s, i) => {
      if (s.kind === 'guest' && s.online && s.peer) this.update(i as Seat, s.peer, events);
    });
  }

  /** Tell a guest that its action was not allowed (it will be asked again). */
  refuse(s: Seat, reason: string): void {
    const peer = this.seats[s]!.peer;
    if (peer) this.send({ v: PROTOCOL, t: 'refused', reason }, peer);
  }

  /** The seats to store with the table, so a reloaded host page can take its guests back (`restore`). */
  saveSeats(): HostSeat[] {
    return this.seats.map(({ peer: _peer, ...s }) => ({ ...s }));
  }

  close(): void {
    this.net.leave();
  }

  private update(s: Seat, peer: string, events: TableEvent[]): void {
    this.send({ v: PROTOCOL, t: 'update', events, view: this.table.viewFor(s) }, peer);
  }

  private send(m: ToGuest, to?: string): void {
    this.net.send(m, to);
  }

  private seatOf(peer: string): Seat | null {
    const i = this.seats.findIndex(s => s.kind === 'guest' && s.peer === peer);
    return i < 0 ? null : (i as Seat);
  }

  private receive(raw: unknown, from: string): void {
    const m = parseToHost(raw);
    if (!m) return;
    if (m.t === 'join') return this.join(from, m.name, m.look, m.token);
    const s = this.seatOf(from);
    const w = s == null ? undefined : this.waiting.get(s);
    if (s == null) return;
    if (m.action.seat !== s) return this.refuse(s, 'Des is ned dei Platz.');
    if (w) {
      this.waiting.delete(s);
      return w(m.action);
    }
    if (this.table.turn === s && this.table.phase === m.action.type) this.early.set(s, m.action);
    else this.refuse(s, 'Du bist ned dran.');
  }

  private join(peer: string, name: string, look: Look, token: string): void {
    let s = this.seats.findIndex(x => x.kind === 'guest' && x.token === token);
    if (s < 0) s = this.seats.findIndex(x => x.kind === 'ai');
    if (s < 0) return this.send({ v: PROTOCOL, t: 'full' }, peer);
    const before = this.seats[s]!;
    this.seats[s] = { kind: 'guest', name, look, online: true, peer, token, char: before.char };
    this.announce();
    // A guest who arrives in the middle of a deal gets the table as it stands.
    if (this.table.round) this.update(s as Seat, peer, []);
  }

  private left(peer: string): void {
    const s = this.seatOf(peer);
    if (s == null) return;
    this.seats[s]!.online = false;
    this.announce();
    // The character takes over a decision the guest still owed.
    const w = this.waiting.get(s);
    if (w) {
      this.waiting.delete(s);
      void this.opts.fallback(s).then(w);
    }
  }

  /** Tell everybody who sits where. */
  private announce(): void {
    const pub = this.seats.map(({ kind, name, look, char, online }) => ({ kind, name, look, char, online }));
    this.seats.forEach((s, i) => {
      if (s.kind === 'guest' && s.online && s.peer)
        this.send({ v: PROTOCOL, t: 'seats', you: i as Seat, seats: pub }, s.peer);
    });
    this.opts.changed?.(this.seats);
  }
}
