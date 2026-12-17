/**
 * How the players of an online table reach each other. The game only needs to send plain JSON to one peer
 * or to everybody and to hear when peers come and go; WebRTC (Trystero), a BroadcastChannel between tabs
 * and an in-memory hub for tests all fit behind this.
 *
 * Everything that arrives is untrusted: it is parsed and checked in `protocol.ts` before it is used.
 */
export interface Transport {
  /** This peer's id in the room. */
  readonly self: string;
  /** Send to one peer, or to every other peer when `to` is left out. */
  send(msg: unknown, to?: string): void;
  onMessage(cb: (msg: unknown, from: string) => void): void;
  onPeerJoin(cb: (peer: string) => void): void;
  onPeerLeave(cb: (peer: string) => void): void;
  leave(): void;
}

/** A random id from the browser's (or Node's) crypto source, base 36. */
export function randomId(len = 12): string {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, b => (b % 36).toString(36)).join('');
}

/** Callback lists shared by the transports. */
export class Listeners {
  readonly message: ((msg: unknown, from: string) => void)[] = [];
  readonly join: ((peer: string) => void)[] = [];
  readonly leave: ((peer: string) => void)[] = [];
}
