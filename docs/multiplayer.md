# Multiplayer concept

Status: **steps 1 and 2 are implemented**: the `Table` state machine, `driveDeal` with a controller per seat, a UI that
renders from one seat's view via `roundFromView`, the network layer, and the lobby with table link and QR code. Step 3 (AI
takes over, rejoin, host reload) is done too; steps 4–5 are next. This document describes how online play could work while the game stays a single
static HTML file on GitHub Pages, with no server of our own to run.

## Does online play need a server?

Not for the game itself. Browsers can talk directly to each other over **WebRTC** data channels. What they cannot do on
their own is _find_ each other: before a direct connection exists, both sides have to exchange connection offers
(SDP and ICE candidates). This step is called **signaling**, and it needs some meeting point. That meeting point does not
have to be ours:

| Signaling option                                                                                                                        | Own server | Notes                                                                                 |
| --------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------- |
| Public decentralised networks: BitTorrent trackers, Nostr relays, MQTT brokers (e.g. via [Trystero](https://github.com/dmotz/trystero)) | no         | **Preferred.** Free, no account, nothing to maintain; several relays give redundancy. |
| Manual exchange: the offer is compressed into a link or QR code and sent through a messenger                                            | no         | Truly infrastructure-free, but every guest needs a round trip. Good as a fallback.    |
| Backend-as-a-service free tiers: Firebase, Supabase Realtime, Cloudflare Durable Objects / PartyKit                                     | no         | Most reliable, but ties the project to a provider account.                            |

**NAT traversal.** Public STUN servers are enough for most connections. Roughly 10–20 % fail behind symmetric NATs or
carrier-grade NAT (common on mobile networks) and need a **TURN** relay. Several providers offer free TURN quotas; a
whole Schafkopf session is a few kilobytes, so it stays far inside any free tier. TURN credentials must not be hard-coded
long-lived secrets in a public bundle; use a provider that issues short-lived credentials, or accept that some players
cannot connect.

## Architecture: authoritative host

One player opens the table and becomes the **host**. The host's browser runs the existing engine; the others are thin
clients.

```mermaid
sequenceDiagram
  participant G as Guest
  participant H as Host (runs engine)
  G->>H: action { seat, type: "play", card: "GO" }
  H->>H: validate with legalMoves() / illegalReason()
  H->>H: apply to Round
  H-->>G: viewFor(guestSeat)
  H-->>G: event { seat, card, trickWinner? }
```

- **Guests send intents, never state.** Every action ("bid Herz-Solo", "Kontra", "play Gras-Ober") is checked by the
  same rule code the single-player game uses. A modified client cannot play an illegal card or see another hand.
- **Each guest only receives what they may see:** their own hand, the current trick, announcements, scores.
- **No conflict resolution needed.** CRDT/local-first tools (Yjs, Automerge) are built for concurrent edits of shared
  documents. A turn-based game with hidden information wants a single authority instead, so they are not a fit here.

### Prerequisite refactor (the real work)

_Done: see `src/engine/table.ts`._ Before, `engine/Round` covered dealing and trick play, while the sequence around it
(Klopfen, bidding, Kontra/Re, the next deal) lived in `ui/game.ts` and was duplicated in `sim/simulate.ts`. Multiplayer
needs that sequence as pure, serialisable logic:

1. **`engine/table.ts`**: a `Table` state machine over a whole session that accepts typed actions
   (`klopf`, `bid`, `kontra`, `re`, `play`, `ready`) and emits events. The UI, the simulator and the network host all
   drive this one class.
2. **`viewFor(seat)`**: a redacted snapshot of the table for one seat. It is useful even offline: the AI and the trainer
   could be restricted to it, which makes "the AI does not cheat" checkable by type.
3. **Serialisable state**: seed plus action log, so a table can be rebuilt after a reload.

All three are testable in Node without any networking, and the existing simulation tests can run through them.

### Network layer

_Status: built and tested (`src/net/`, `tests/net.test.ts`), with the Trystero transport and the lobby in the game._

- `net/transport.ts`: a small interface (`send`, `onMessage`, `onPeerJoin`, `onPeerLeave`). Implementations: an
  in-memory hub for tests (`memory.ts`), a BroadcastChannel between tabs of one browser for local end-to-end tests
  (`broadcast.ts`), and Trystero for real games.
- `net/protocol.ts`: versioned messages. Everything from the network is `unknown` until it is parsed: a guest can only
  send a join and actions for a seat; names are cleaned to short plain text; a figure's look is rebuilt field by field
  from known parts and `#rrggbb` colours, because it ends up in SVG.
- `net/host.ts`: holds the `Table`. An action is only taken from the guest who holds the seat and only on that seat's
  turn (one that arrives a moment early is kept until the host asks); each guest only ever gets its own `viewFor`.
  Seats 1–3 start as Stammtisch characters; a joining guest takes the first one, a dropped guest's character plays on
  at once, and the same guest (by a secret token) gets the seat back with the current table.
- `net/guest.ts` and `net/rotate.ts`: the guest turns every seat number so that it sits at seat 0. The browser game
  can then show an online table with the same code as the offline one (it renders from a `SeatView` only).
- `net/online.ts` is built as its own module (`dist/net/online.js`, about 70 KB gzip: Trystero with its Nostr
  signalling, plus `qrcode-generator` for the QR code) and loaded only when a table is opened or joined. The page stays
  a static file; the service worker and offline single-player mode are unaffected.
- `ui/online.ts` is the lobby: _Mit Freind spuin_ asks for a name and a figure, opens a table and shows the link, its QR
  code and who has sat down. The host's browser runs the normal game loop in host mode; a guest opening the link runs
  `guestLoop`, which shows each update with the offline presenter and answers when it is the guest's turn.
- **Reloads:** the host stores its table (seed + action log) and seats with the guests' tokens after every
  action. A reloaded host page offers to open the same table again; guests wait up to 90 seconds for the host to
  come back and then get their seats again, while their characters play in between. A guest's own reload sits
  down again at once, without asking for name and figure.
- When no table answers within 20 seconds, the guest gets a hint (link still valid? company or hotel Wi-Fi often
  blocks direct connections, mobile data usually works).
- `?netz=lokal` swaps Trystero for the BroadcastChannel transport, so a table can be tried with two tabs of one
  browser and no network.

## Player experience

- **Open a table:** creates a link such as `…/schafkopf/#tisch=k7f3x` plus a QR code. The room id is random and the
  traffic between peers is encrypted by WebRTC anyway.
- **Empty seats are filled by the Stammtisch.** Two friends can play against Sepp and Resi.
- **AI takes over on disconnect.** If a guest drops, their character keeps playing immediately; when the guest rejoins
  with the same link, they get the seat back with the current `viewFor` snapshot.
- **Private trainer.** The Wirt's feedback runs locally for each player and is never sent to the table.
- **Replays.** Because the engine is deterministic, seed plus action log reproduces any online game. A replay can be
  shared as a link and opened in trainer mode for review.

## Fairness

The host's machine holds the full deck, so the levels of trust are:

1. **Trusted host (MVP).** Fine among friends: the host UI simply does not show other hands.
2. **Commit–reveal shuffle.** Each player picks a random value and first sends only its SHA-256 hash; once all hashes
   are in, everyone reveals their value and the deck seed is derived from all of them. The host can no longer choose the
   deal, and every player can verify the seed after the game. Cheap to build because dealing already runs from a seed.
3. **Mental poker (optional).** With commutative encryption (SRA) every player encrypts and shuffles the deck in turn,
   and each card is only decrypted for its owner. Then nobody, including the host, knows the other hands. It is feasible
   in the browser with WebCrypto and `BigInt`, but adds several message rounds per deal. Overkill for a game among
   friends; interesting as a showcase.

## Host migration

If the host leaves, the table is lost unless state is replicated. The simple approach: the host broadcasts the action
log (not the hands) after every trick; with commit–reveal, every guest can also recompute the deck, so the next seat in
order can take over. Without commit–reveal, a dropped host ends the session and everyone gets the replay.

## Roadmap

| Step | Content                                                                         | Testable offline    |
| ---- | ------------------------------------------------------------------------------- | ------------------- |
| 1    | `Table` state machine, typed actions, `viewFor`, UI and simulator moved onto it | yes                 |
| 2    | Transport interface, Trystero transport, host/guest, table link and QR code     | in-memory transport |
| 3    | AI fills seats and takes over on disconnect, rejoin                             | yes                 |
| 4    | Commit–reveal shuffle, shareable replays, host migration                        | yes                 |
| 5    | Optional: mental poker                                                          | yes                 |

Most of the effort is in steps 1 and 3, not in the networking code.
