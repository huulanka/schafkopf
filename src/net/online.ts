import { joinRoom } from 'trystero';
import qrcode from 'qrcode-generator';
import { Listeners, type Transport, randomId } from './transport';

/**
 * The parts of online play that are too big for the main file: WebRTC through Trystero (signalling over
 * public Nostr relays, no server of our own) and the QR code for the table link. Built as its own module
 * (dist/net/online.js) and loaded only when somebody opens or joins a table.
 */

const APP_ID = 'huulanka-schafkopf-v1';

export function trysteroTransport(room: string): Transport {
  const r = joinRoom({ appId: APP_ID }, room);
  const msg = r.makeAction<string>('m');
  const ls = new Listeners();
  msg.onMessage((data, ctx) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    ls.message.forEach(cb => cb(parsed, ctx.peerId));
  });
  r.onPeerJoin(ctx => ls.join.forEach(cb => cb(ctx.peerId)));
  r.onPeerLeave(ctx => ls.leave.forEach(cb => cb(ctx.peerId)));
  return {
    self: randomId(),
    send: (m, to) => void msg.send(JSON.stringify(m), to ? { target: to } : undefined).catch(() => {}),
    onMessage: cb => void ls.message.push(cb),
    onPeerJoin: cb => void ls.join.push(cb),
    onPeerLeave: cb => void ls.leave.push(cb),
    leave: () => void r.leave(),
  };
}

/** The link as a QR code, as an SVG string (dark modules on a light square). */
export function qrSvg(text: string): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}
