import type { Transport } from './transport';

/** What the on-demand online module (`net/online.ts`) offers the game. */
export interface OnlineModule {
  trysteroTransport(room: string): Transport;
  qrSvg(text: string): string;
}
