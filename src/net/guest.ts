import type { Seat, SeatView, TableEvent } from '../engine';
import type { Look } from '../characters/types';
import { PROTOCOL, type SeatAction, type SeatInfo, type ToHost, parseToGuest } from './protocol';
import { back, bySeat, rotateAction, rotateEvent, rotateView } from './rotate';
import type { Transport } from './transport';

export interface GuestHandlers {
  /** Who sits where, turned so that the guest is seat 0. */
  seats(seats: SeatInfo[]): void;
  /** Events and the guest's view after them, turned so that the guest is seat 0. */
  update(events: TableEvent[], view: SeatView): void;
  refused(reason: string): void;
  full(): void;
  /**
   * The host's connection is gone. It may come back (a reloaded page): the guest keeps asking every new
   * peer, and `seats` is called again when the host is back.
   */
  hostLeft(): void;
}

/**
 * A guest at an online table: it sends its join and its own actions, and turns everything the host sends
 * so that the UI sees the guest at seat 0, just like in the offline game.
 *
 * The host is the peer that answers the join; messages from anybody else are ignored.
 */
export class Guest {
  /** The guest's absolute seat (the host's numbering), once seated. */
  seat: Seat | null = null;
  private host: string | null = null;
  private turnedAway = false;

  constructor(
    private net: Transport,
    private me: { name: string; look: Look; token: string },
    private on: GuestHandlers,
  ) {
    net.onMessage((m, from) => this.receive(m, from));
    // Ask every peer that shows up until one of them seats us; only the host answers.
    net.onPeerJoin(p => {
      if (!this.host && !this.turnedAway) this.join(p);
    });
    net.onPeerLeave(p => {
      if (p !== this.host) return;
      this.host = null;
      this.on.hostLeft();
    });
  }

  /** Send an action in the guest's own seat numbering (it is at seat 0). */
  act(a: SeatAction): void {
    if (this.seat == null || !this.host) return;
    this.send({ v: PROTOCOL, t: 'act', action: rotateAction(a, back(this.seat)) as SeatAction }, this.host);
  }

  /** True while the guest is connected to a host that has seated it. */
  get seated(): boolean {
    return this.host != null && this.seat != null;
  }

  leave(): void {
    this.net.leave();
  }

  private join(peer: string): void {
    const { name, look, token } = this.me;
    this.send({ v: PROTOCOL, t: 'join', name, look, token }, peer);
  }

  private send(m: ToHost, to?: string): void {
    this.net.send(m, to);
  }

  private receive(raw: unknown, from: string): void {
    if (this.host && from !== this.host) return;
    const m = parseToGuest(raw);
    if (!m) return;
    if (m.t === 'full') {
      if (this.turnedAway) return;
      this.turnedAway = true;
      return this.on.full();
    }
    if (m.t === 'seats') {
      this.host = from;
      this.seat = m.you;
      return this.on.seats(bySeat(m.seats, m.you));
    }
    if (this.seat == null) return;
    if (m.t === 'update') {
      const k = this.seat;
      return this.on.update(
        m.events.map(e => rotateEvent(e, k)),
        rotateView(m.view, k),
      );
    }
    if (m.t === 'refused') this.on.refused(m.reason);
  }
}
