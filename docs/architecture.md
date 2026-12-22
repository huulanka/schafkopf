# Architecture

The game is a static single-page app written in strict TypeScript without a UI framework.
Development happens in small modules; `vite build` with `vite-plugin-singlefile` inlines all
scripts and styles into one `dist/index.html`.

## Layers

```mermaid
flowchart TD
  UI["ui/ – DOM, animation, input, dialogs, sound, game flow"]
  ART["art/ – SVG cards, portraits, props"]
  CHAR["characters/ – roster, sayings, banter"]
  TRAIN["training/ – lessons, quiz, trainer"]
  STATS["stats/"]
  TOUR["tournament/ – field, draw, standings"]
  AI["ai/ – evaluation, bidding, heuristic, Monte Carlo"]
  SIM["sim/ – headless self-play"]
  ENG["engine/ – cards, games, rules, round, scoring"]

  UI --> ART & CHAR & TRAIN & STATS & AI & ENG & TOUR
  TOUR --> SIM & CHAR
  TRAIN --> AI --> ENG
  SIM --> AI
  CHAR --> ENG
  STATS --> ENG
```

Dependencies point downwards only. `engine`, `ai`, `training`, `characters`, `stats` and `sim`
contain no DOM code, so they run unchanged in Vitest and in the Node benchmark script.

## Engine

| Module       | Responsibility                                                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cards.ts`   | Suits, ranks, points (_Augen_), names, deck, seats                                                                                                |
| `games.ts`   | Game types (Sauspiel, Solo, Wenz, Geier, Farbwenz, Bettel, Ramsch, Tout), rule options, ranking for the bidding                                   |
| `context.ts` | A `GameContext` per game: which cards are trump, card strength, who wins a trick, sorting                                                         |
| `rules.ts`   | Legal moves including the called-ace (_Rufsau_) rules, and a human-readable reason why a card is illegal                                          |
| `round.ts`   | The `Round` state machine: dealing, knocking, bidding result, Kontra/Re, tricks, known voids, early end, `clone()` for search                     |
| `scoring.ts` | Settlement: base tariff, Schneider/Schwarz, _Laufende_, doublings, Ramsch payouts – always zero-sum                                               |
| `table.ts`   | The `Table` state machine over a whole session: typed actions, events, balances, redacted `roundFor` / `viewFor` per seat, replay from seed + log |
| `view.ts`    | `roundFromView`: rebuilds a seat's redacted `Round` from its `SeatView` alone (what an online guest gets)                                         |
| `session.ts` | `driveDeal`: plays one deal on a `Table`, asking an async controller per seat and awaiting the presentation of each action's events               |
| `rng.ts`     | Seeded `mulberry32` RNG so every deal is reproducible (`?seed=`)                                                                                  |

A round never trusts its caller: `Round.play()` rejects illegal cards, and the tests run
1 500 AI-vs-AI games asserting 120 points per game, legal play and a zero-sum balance.

### Table

`Table.apply(action)` is the only way to change a session. An action is plain data
(`deal`, `klopf`, `bid`, `kontra`, `re`, `play`, `rules`); the table checks it against the phase,
the seat whose turn it is and the rules, throws a `TableError` without changing anything if it is
not allowed, and otherwise returns events (`dealt`, `game`, `play`, `trick`, `end`, …) for the UI
to animate. The seed and the action log (`save()` / `Table.load()`) rebuild any session exactly.

`roundFor(seat)` is a copy of the current deal with every other hand emptied and the Sauspiel
partner hidden until the viewer can know it; `viewFor(seat)` is the same as plain data. The AI
(`ai/agent.ts`) and the trainer only ever get `roundFor`, and a test checks that their decisions
are identical to the ones on the full deal – the AI provably does not look into other hands.

`roundFromView(view)` goes one step further: it needs no `Table` at all. It deals the viewer's own
cards into a made-up deck, replays the public plays of the view on the redacted round and so gets
legal moves, known parties, voids, points and tricks. A test compares it with `roundFor` for every
seat after every action of many sessions. The browser game renders only from this view, so a seat
that does not hold the table (an online guest) can use the same UI.

### Network

`src/net/` connects an online table without a server of its own: the host's browser holds the `Table`
and drives it with `driveDeal`, guests send intents and get their own `viewFor` turned so they sit at
seat 0. Transports, the checked protocol and the trust model are described in
[multiplayer.md](multiplayer.md#network-layer). The tests play whole sessions with three guests over an
in-memory transport and check that no guest ever receives a card of another hand. WebRTC (Trystero) and
the QR code live in `net/online.ts`, a separate module loaded on demand like the 3D view; the lobby and
the guest's game loop are in `ui/online.ts`.

## AI

See [ai.md](ai.md). Every decision function returns `Decision<T> = { value, reason }`; the
UI shows the reasons in the _Warum?_ panel and the trainer reuses them for its feedback.

## Training

- `lessons.ts` – ten lessons as data, two of them for absolute beginners (text with `**bold**` and inline cards `[[EO,GO]]`,
  quiz kinds, optional games to draw questions from, optional practice game).
- `quiz.ts` – generators for ten exercise kinds (tricks without trumps, points, trump, trump count, trick winner,
  following suit, called-ace rules, bidding, scoring). Each question carries its explanation.
- `guided.ts` – the guided first game: a fixed deal, which ace can be called and why, and what the landlord explains
  before each trick; `ui/guided.ts` plays it with open hands, outside the money and statistics
- `replay.ts` – takes the last deal apart from `Table.save()`: every step with open hands, plus seat 0's decisions with
  the view it had then, so the verdicts never use hidden cards; `ui/replay.ts` shows it
- `trainer.ts` – grades a played card by Monte-Carlo evaluation of all legal moves
  (_gut_ / _ok_ / _Fehler_ by utility gap) and a bid by comparing it with the AI's choice.

## UI

`main.ts` wires everything; `game.ts` drives the session `Table` through one deal with `driveDeal`. Each seat has a
controller: the human answers through `input.ts` and `panel.ts`, the AI seats through `ai/`. The events of every action
go to a presenter that animates them (`anim.ts`) from seat 0's `SeatView` only, never from the full deal. The running
deal is stored after every action (seed + log), so a reload carries on where it stopped. A global pause gate in `dom.ts`
stops the game loop while a dialog or the school is open. State that survives reloads
(settings, balance, statistics, lesson progress) lives in `localStorage` (`state.ts`).

Graphics are generated: `art/cards.ts` draws all 32 cards as SVG (cached), `art/portraits.ts`
builds the character faces from parameters with five moods plus blink/talk animation.
Sounds are synthesised with WebAudio in `sound.ts` – the build contains no binary assets.

## Build & deploy

- `npm run build` → `dist/index.html` (+ `manifest.webmanifest`, `sw.js`, icons for the PWA)
- `.github/workflows/ci.yml` – lint, type-check, test and build on every push and PR
- `.github/workflows/pages.yml` – builds and deploys `main` to GitHub Pages
