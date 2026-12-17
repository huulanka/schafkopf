import { Listeners, type Transport, randomId } from './transport';

type Frame =
  | { k: 'hello'; from: string; to?: string }
  | { k: 'bye'; from: string }
  | { k: 'ping'; from: string }
  | { k: 'msg'; from: string; to?: string; data: unknown };

const PING_MS = 2000;
const LOST_MS = 6500;

/**
 * Peers in other tabs of the same browser, over a BroadcastChannel. Used for local end-to-end tests and
 * for trying a table alone (`?netz=lokal`); real games go over WebRTC. Tabs that close without saying
 * goodbye are dropped after a few missed heartbeats.
 */
export class BroadcastTransport implements Transport {
  readonly self = randomId();
  private ls = new Listeners();
  private ch: BroadcastChannel;
  private seen = new Map<string, number>();
  private timer: ReturnType<typeof setInterval>;

  constructor(room: string) {
    this.ch = new BroadcastChannel('schafkopf:' + room);
    this.ch.onmessage = e => this.receive(e.data as Frame);
    this.post({ k: 'hello', from: this.self });
    this.timer = setInterval(() => {
      this.post({ k: 'ping', from: this.self });
      const now = Date.now();
      for (const [p, t] of this.seen) if (now - t > LOST_MS) this.lost(p);
    }, PING_MS);
  }

  private post(f: Frame): void {
    this.ch.postMessage(f);
  }

  private receive(f: Frame): void {
    if (!f || typeof f !== 'object' || typeof f.from !== 'string' || f.from === this.self) return;
    if (f.k === 'bye') return this.lost(f.from);
    if ('to' in f && f.to != null && f.to !== this.self) return;
    const known = this.seen.has(f.from);
    this.seen.set(f.from, Date.now());
    if (!known) {
      // Answer a newcomer's hello so it learns about us too.
      if (f.k === 'hello') this.post({ k: 'hello', from: this.self, to: f.from });
      this.ls.join.forEach(cb => cb(f.from));
    }
    if (f.k === 'msg') this.ls.message.forEach(cb => cb(f.data, f.from));
  }

  private lost(p: string): void {
    if (this.seen.delete(p)) this.ls.leave.forEach(cb => cb(p));
  }

  send(msg: unknown, to?: string): void {
    this.post({ k: 'msg', from: this.self, to, data: msg });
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
    clearInterval(this.timer);
    this.post({ k: 'bye', from: this.self });
    this.ch.close();
  }
}
