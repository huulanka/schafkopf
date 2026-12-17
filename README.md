<div align="center">

<img src="public/icon.svg" width="96" alt="Schafkopf icon">

# Schafkopf im Wirtshaus

**Bavaria's favourite card game in the browser – with a Stammtisch full of characters, an AI that explains its moves, and a school that gets you back to the table.**

[![CI](https://github.com/huulanka/schafkopf/actions/workflows/ci.yml/badge.svg)](https://github.com/huulanka/schafkopf/actions/workflows/ci.yml)
[![Deploy](https://github.com/huulanka/schafkopf/actions/workflows/pages.yml/badge.svg)](https://github.com/huulanka/schafkopf/actions/workflows/pages.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Dependencies](https://img.shields.io/badge/runtime%20dependencies-0-success)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

### [▶ Play now](https://huulanka.github.io/schafkopf/)

<img src="docs/images/gameplay.gif" width="760" alt="Gameplay: cards are dealt, played and collected at the tavern table">

</div>

---

## Why another Schafkopf?

Most Schafkopf apps are either online card rooms or bare-bones rule engines. This one is built for **learning and enjoying** the game alone:

|                               |                                                                                                                                                                                                                                                                                           |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🧠 **Explainable AI**         | Every AI move comes with a reason in plain Bavarian German – _"Schmieren: Der Partner hat den Stich sicher, also Schelln-Zehner mit 10 Augen drauf."_ Open the **Warum?** panel at any time.                                                                                              |
| 🎓 **Schafkopf school**       | Eight short lessons (cards & points, trump, following suit, the called ace, solos, bidding, scoring, Ramsch), each with generated exercises. Unlimited free practice.                                                                                                                     |
| 👨‍🏫 **Trainer at the table**   | Optional: the landlord grades your bids and every card you play by Monte-Carlo analysis – and tells you what would have been better and why.                                                                                                                                              |
| 🍺 **A real Stammtisch**      | Six characters with backstories, moods, animated portraits and hundreds of situational sayings (switchable _derb_ / _zahm_). Pick your three opponents.                                                                                                                                   |
| 🍺 **Wirtshaus 3D (preview)** | The same game in a 3D tavern built with three.js, entirely from code: no models or textures, even the Originale are sculpted at load time. Lamp-lit Stammtisch, smoke, Maß, Weißbier and Steinkrug, cards flying into the trick. Loads on demand; the classic table stays one small file. |
| 🌐 **Mit Freind spuin**       | Open a table and send the link (or show the QR code): friends join from their browser over WebRTC – no server, no account. Free seats are played by the Stammtisch; nobody sees another hand.                                                                                             |
| 🏆 **Preisschafkopf**         | A tournament with 24 players at six tables: points instead of money, a new draw every round, a live ranking and a prize table – from the Geschenkkorb to the consolation pack of cards.                                                                                                   |
| 📈 **Statistics**             | Balance curve, win rate by role and game type, trainer accuracy, highlights.                                                                                                                                                                                                              |
| 📱 **Everywhere, offline**    | Responsive down to phone portrait, touch drag & drop, keyboard play, installable PWA that works offline.                                                                                                                                                                                  |
| 📦 **One file**               | The production build is a single self-contained `index.html` (~160 KB, no images, no runtime dependencies).                                                                                                                                                                               |

## Screenshots

<table>
  <tr>
    <td><img src="docs/images/table.png" alt="Table during a Herz-Solo"></td>
    <td><img src="docs/images/explain.png" alt="The 'Warum?' panel explaining AI moves"></td>
  </tr>
  <tr>
    <td align="center"><sub>At the table – all cards and portraits are hand-written SVG</sub></td>
    <td align="center"><sub>The <i>Warum?</i> panel explains each AI decision</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/school.png" alt="Schafkopf school overview"></td>
    <td><img src="docs/images/quiz.png" alt="A quiz question with explanation"></td>
  </tr>
  <tr>
    <td align="center"><sub>Schafkopf school: lessons and free practice</sub></td>
    <td align="center"><sub>Generated exercises with explanations</sub></td>
  </tr>
  <tr>
    <td><img src="docs/images/stammtisch.png" alt="Choosing three of six characters"></td>
    <td align="center"><img src="docs/images/mobile.png" width="220" alt="Phone layout"></td>
  </tr>
  <tr>
    <td align="center"><sub>Choose your Stammtisch</sub></td>
    <td align="center"><sub>Phone portrait layout</sub></td>
  </tr>
</table>

## Rules

Full _Schafkopfordnung_ for the deck of 32 cards, optionally the short game with 24:

- **Sauspiel** (called ace, including _davonlaufen_ rules), **Farb-Solo**, **Wenz**, each also as **Tout**; **Sie** is detected automatically
- Optional: **Ramsch** (with _Jungfrau_ and _Durchmarsch_), **Geier**, **Farbwenz**, **Bettel**
- **Klopfen**, **Kontra** and **Re**, Schneider, Schwarz, _Laufende_
- House rules: **Kurzer Schafkopf** (24 cards, six per hand), **Bockrunden** (after Re, 60:60 or Sie; up to Doppelbock) and the **Stock** (the pot when the cards are thrown in)
- Configurable tariff (default 10 ct / 50 ct), running balance stored locally

## Getting started

```bash
git clone https://github.com/huulanka/schafkopf.git
cd schafkopf
npm install
npm run dev        # http://localhost:5173 with hot reload
```

| Command                           | What it does                                                       |
| --------------------------------- | ------------------------------------------------------------------ |
| `npm run build`                   | Type-check and build the single-file game into `dist/index.html`   |
| `npm test`                        | Unit tests and a 1 500-game AI self-play rules check (Vitest)      |
| `npm run lint` / `npm run format` | ESLint (typescript-eslint) and Prettier                            |
| `npm run check`                   | Everything CI runs: lint, types, tests, build                      |
| `npm run simulate`                | Benchmark AI strengths and update the table below                  |
| `npm run screenshots`             | Re-create the README images and GIF with Playwright (needs ffmpeg) |

Handy URL parameters while developing: `?seed=42` (reproducible deal), `?autoplay=1` (AI plays your seat), `?tempo=schnell`, `?open=schule`, `?open=lektion:trumpf`, `?open=stammtisch`, `?open=statistik`.

## Architecture

```text
src/
├── engine/      Pure game rules: cards, games, legal moves, round state machine, scoring
├── ai/          Hand evaluation, bidding, heuristic play and Monte-Carlo search – all with reasons
├── training/    Lessons, quiz generators and the move/bid trainer
├── characters/  Roster, sayings per character and event, banter between characters
├── three/       3D tavern (loaded on demand): room, cards, drinks, post-processing
├── net/         Online tables: transports, checked protocol, authoritative host, thin guest
├── tournament/  Preisschafkopf: field, draw, background tables, standings, prizes
├── stats/       Statistics model
├── sim/         Headless self-play (used by tests and benchmarks)
├── art/         SVG cards, parametric portraits, tavern props
├── ui/          DOM rendering, animation, input, dialogs, sound (WebAudio), game flow
└── styles/      CSS split by area
```

The layers only depend downwards: `engine` knows nothing about AI or UI, `ai` and `training` use only `engine`, and the UI is the only part that touches the DOM. That keeps the rules and the AI testable in Node and lets the benchmark run thousands of games without a browser. More in [docs/architecture.md](docs/architecture.md) and [docs/ai.md](docs/ai.md); serverless online play is described in [docs/multiplayer.md](docs/multiplayer.md).

## AI & benchmarks

Three strengths: **Anfänger** (overbids, sometimes plays a random legal card), **Stammtisch** (rule-based heuristics) and **Profi** (Perfect-Information Monte Carlo: samples card distributions consistent with everything seen so far – including who can no longer follow suit – and plays them out with the heuristic). Each character has a default strength and temperament.

<!-- BENCH:START -->
<!-- generated by `npm run simulate` – do not edit by hand -->

### How often each game is played (2,000 games, four "Stammtisch" AIs)

| Game           |  Share | Declarer wins |
| -------------- | -----: | ------------: |
| Sauspiel       | 53.1 % |        82.9 % |
| Ramsch         | 28.9 % |             – |
| Farb-Solo      | 15.8 % |        74.1 % |
| Geier          |  0.9 % |        89.5 % |
| Wenz           |  0.9 % |        84.2 % |
| Farb-Solo Tout |  0.2 % |        75.0 % |

### Strength duels (two seats each, seats alternating)

| Matchup                | Games | Result per game & seat | Declarer win rate (first named) | Time per game |
| ---------------------- | ----: | ---------------------- | ------------------------------: | ------------: |
| Stammtisch vs Anfänger | 2,000 | 0,03 € vs -0,03 €      |                          84.0 % |        0.3 ms |
| Profi vs Stammtisch    |   400 | 0,06 € vs -0,06 €      |                          86.8 % |      173.0 ms |

Tariff 10 ct / 50 ct, Ramsch and Geier on. Every simulated game is checked for 120 points and a zero-sum settlement.
<!-- BENCH:END -->

## Built with

TypeScript (strict) · Vite + vite-plugin-singlefile · Vitest · ESLint · Prettier · Playwright · GitHub Actions & Pages. No frameworks; the only runtime dependencies are Trystero and a QR encoder, loaded only for online tables. Rendering is plain DOM, all graphics are SVG generated in code, all sounds are synthesised with WebAudio.

## Auf Deutsch

Schafkopf im Wirtshaus ist ein komplettes bayerisches Schafkopf für den Browser: Du sitzt mit drei von sechs Stammtisch-Originalen am Tisch (Sepp, Resi, Da Dokta, Hochwürden, Wastl und Kevin), die frotzeln, granteln und – wenn du willst – richtig derb werden. Die KI erklärt jeden Zug, die **Schafkopf-Schule** bringt dich mit Lektionen und Übungen wieder rein, und der **Wirt als Trainer** bewertet im echten Spiel deine Ansagen und Karten. Spielt sich am Rechner und am Handy, auch offline. [Gleich spuin!](https://huulanka.github.io/schafkopf/)

## License

[MIT](LICENSE) © huulanka
