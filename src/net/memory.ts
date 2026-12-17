import { Listeners, type Transport, randomId } from './transport';

/**
 * Rooms in memory, for tests: messages are delivered asynchronously (like a network) and in order, and
 * a peer can be cut off to simulate a dropped connection.
 */
export class MemoryHub {
  private peers = new Map<string, MemoryTransport>();

  join(id = randomId()): MemoryTransport {
    const t = new MemoryTransport(this, id);
    for (const other of this.peers.values()) {
      later(() => other.ls.join.forEach(cb => cb(id)));
      later(() => t.ls.join.forEach(cb => cb(other.self)));
    }
    this.peers.set(id, t);
    return t;
  }

  /** @internal */
  deliver(from: string, msg: unknown, to?: string): void {
    // Serialise like a real channel, so nobody shares objects across peers.
    const data = JSON.stringify(msg);
    for (const [id, t] of this.peers)
      if (id !== from && (to == null || to === id)) later(() => t.ls.message.forEach(cb => cb(JSON.parse(data), from)));
  }

  /** @internal */
  remove(id: string): void {
    if (!this.peers.delete(id)) return;
    for (const t of this.peers.values()) later(() => t.ls.leave.forEach(cb => cb(id)));
  }
}

export class MemoryTransport implements Transport {
  /** @internal */
  readonly ls = new Listeners();

  constructor(
    private hub: MemoryHub,
    readonly self: string,
  ) {}

  send(msg: unknown, to?: string): void {
    this.hub.deliver(this.self, msg, to);
  }
  onMessage(cb: (msg: unknown, from: string) => void): void {
    this.ls.message.push(cb);
  }
  onPeerJoin(cb: (peer: string) => void): void {
    this.ls.join.push(cb);
  }
  onPeerLeave(cb: (peer: string) => void): void {
    this.ls.leave.push(cb);
  }
  leave(): void {
    this.hub.remove(this.self);
  }
}

const later = (fn: () => void) => void Promise.resolve().then(fn);
