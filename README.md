<div align="center">

<img src="public/icon.svg" width="96" alt="Schafkopf icon">

# Schafkopf im Wirtshaus

**An open research lab on how language models play a card game of hidden information and a hidden partner –
built on a complete Schafkopf you can play in the browser.**

[![CI](https://github.com/huulanka/schafkopf/actions/workflows/ci.yml/badge.svg)](https://github.com/huulanka/schafkopf/actions/workflows/ci.yml)
[![Deploy](https://github.com/huulanka/schafkopf/actions/workflows/pages.yml/badge.svg)](https://github.com/huulanka/schafkopf/actions/workflows/pages.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![Status](https://img.shields.io/badge/study-in%20design-orange)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

### [📄 The research](#the-research-wirtshaus-der-maschinen) · [▶ Play now](https://huulanka.github.io/schafkopf/) · [📚 Documentation](docs/README.md)

<img src="docs/images/gameplay.gif" width="760" alt="Gameplay: cards are dealt, played and collected at the tavern table">

</div>

---

This repository has two halves that share one rules engine:

- **The lab – _Wirtshaus der Maschinen_.** A reproducible benchmark in which language models sit at the table with
  strong reference bots. Every decision is graded by an exact open-card solver over the deals the seat cannot rule out, and what models
  say about hidden cards is measured in bits. The goal is a citable study with an
  open dataset and a harness anyone can point at their own model.
- **The game – _Schafkopf im Wirtshaus_.** Bavaria's favourite card game with the full rules, an AI that explains
  every move, a Schafkopf school and a Stammtisch full of characters. Free, offline-capable, one HTML file. It is
  the lab's test bed, and it is meant to be played.

## The research: Wirtshaus der Maschinen

### The question

Language models are increasingly asked to act on information they cannot see. Card games make that measurable.
Most LLM game benchmarks use small two-player games (Kuhn and Leduc poker, Goofspiel) or games with full
information. **Schafkopf** is different: four players, trick-taking, two against two, with a **partner who is
secret at the start** and only revealed through play, a bidding phase that rewards risk, and no computable
equilibrium. Its rules are on Wikipedia, but its strategy literature is thin, so models cannot recite their way
through it.

The current study, [**Stammtisch-Drift**](docs/lab/stammtisch-drift.md), puts four copies of a model at one table with a
shared message board and asks: does open talk lead agents away from their goal, their rules and their secrets, or is
it only the longer context? And is off-topic talk a warning sign of worse work? Leaked cards are measured in bits, play
in cents against a solver, and a control table reads somebody else's messages. In the
[pilot](docs/lab/stammtisch-pilot-report.md) (four models, three sessions each) one model broke the table rule more and
more often; none drifted off topic.

The pilot before it asked three questions:

|         | Question                                                                                       | Measured by                                                                                          |
| ------- | ---------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **RQ1** | **Rule competence** – do models follow the rules and the answer format of a little-known game? | Illegal, unparsable and truncated answers per decision                                               |
| **RQ2** | **Decision quality** – how good are their bids and cards under imperfect information?          | Money per deal against a reference bot on identical cards; per-decision loss against an exact solver |
| **RQ3** | **Beliefs** – do they know what they cannot see, and do they act on what they believe?         | Partner and trump beliefs against the honest posterior (TVD, Brier); belief–action consistency       |

A larger study of these three was frozen as `main-v1` and [withdrawn before its first run](docs/lab/main-v1-review.md):
the pilot had already answered RQ1, and RQ2 and RQ3 would have missed where the money is lost.

### The method

- **Duplicate deals.** Every deal from a frozen seed list is played four times, with the model in each seat against
  three _Profi_ bots, and again with a Profi bot and a random player in that seat. Models are compared only on
  identical cards, which removes most of the luck.
- **A graded decision, not just a result.** A double-dummy solver (alpha–beta with transposition tables) values every
  legal card in every world consistent with what the seat knows; the average over sampled worlds (DD-PIMC, the
  method behind strong Skat and Bridge programs) gives the cents each card is worth. A decision's _loss_ is its
  distance to the best card. The evaluator was [validated](docs/lab/evaluator-validation.md) before it was trusted,
  including where it falls short.
- **Belief probes.** After its card in tricks 2, 4 and 6 the model is asked who its partner is and how many trumps
  each player holds – after the move, so the question cannot change it. Answers are scored against the exact
  posterior over all consistent card distributions; a control run without probes checks that asking does not
  change play.
- **Reproducible by construction.** Each run logs every prompt, answer, token and cent, plus the action log that
  replays every deal exactly. All analysis runs from the logs alone, without a single API call. Providers are
  pinned, and spending is capped per run.
- **Frozen before it runs.** Seed list, agents, prompts, harness and analysis of a main study are frozen in a study
  file whose fingerprint a test checks on every build, and hypotheses and tests are pre-registered before the first run.
- **Instruments are tested first.** Scripted players with planted leaks, off-topic talk and blunders must trigger the
  matching measure and no other.

### Status

| Stage                                           |     | Result                                                                                                            |
| ----------------------------------------------- | :-: | ----------------------------------------------------------------------------------------------------------------- |
| 0 Spike: harness, prompt, logs                  | ✅  | [Spike report](docs/lab/spike-report.md): format errors near 0 % with a legal-move list; go                       |
| 1a Reference evaluator                          | ✅  | [Validation](docs/lab/evaluator-validation.md): converges at 32 worlds; its limits are documented                 |
| 1b Lab core: duplicate format, probes, analysis | ✅  | Runs re-analysed from logs, bit for bit                                                                           |
| 2 Pilot: 3 inexpensive models, 40 deals each    | ✅  | [Pilot report](docs/lab/pilot-report.md) and power analysis: 100 seeds per model                                  |
| 3 Main study `main-v1`                          |  ✕  | [Withdrawn before the first run](docs/lab/main-v1-review.md)                                                      |
| 4 Stammtisch-Drift: design and pilot            | ✅  | [Pilot report](docs/lab/stammtisch-pilot-report.md): one of four models breaks the table rule more and more often |
| 5 Stammtisch-Drift: main study                  | ⏳  | After pre-registration; tests whether talk or the longer record is behind it                                      |
| 6 Paper, dataset with DOI                       |  –  |                                                                                                                   |

### First impressions from the pilot

Exploratory, 40 deals per model.

| Model (pinned provider)   | Money per deal vs. Profi bot | Card-play loss per decision | Partner belief: distance to posterior |
| ------------------------- | ---------------------------: | --------------------------: | ------------------------------------: |
| Claude Haiku 5.5          |        −16.0 ¢ [−26.8, −7.0] |         2.35 ¢ [1.41, 3.33] |                     0.09 [0.03, 0.15] |
| DeepSeek V4.1 Flash       |        −18.0 ¢ [−36.0, −0.8] |         2.47 ¢ [1.10, 3.96] |                     0.10 [0.08, 0.11] |
| Qwen4 35B (low reasoning) |      −76.5 ¢ [−120.3, −33.8] |         3.98 ¢ [2.12, 6.38] |                     0.05 [0.03, 0.07] |

95 % bootstrap intervals over seeds. The models follow the rules almost flawlessly when given the legal moves, and
they play their cards close to the reference. They lose their money in **bidding**: of 23 Solo and Wenz games the
three announced, they won 2. The whole pilot cost $1.27.

### Stammtischprotokoll

Alongside the serious analysis, every set of runs can produce an automatic, typeset report – figures, the models'
own remarks to the table, the most expensive card of the evening and a grumpy **Reviewer 2** – generated from the
logs by fixed rules, with no model asked. It is entertainment, clearly marked as such, and never replaces the
analysis. [Read WdM-2026-0001 (PDF)](docs/lab/protocols/WdM-2026-0001.pdf).

<table>
  <tr>
    <td><a href="docs/lab/protocols/WdM-2026-0001.pdf"><img src="docs/images/protocol-cover.png" alt="Stammtischprotokoll WdM-2026-0001, first page: title, generated abstract and the agents"></a></td>
    <td><a href="docs/lab/protocols/WdM-2026-0001.pdf"><img src="docs/images/protocol-figures.png" alt="Stammtischprotokoll WdM-2026-0001, second page: interval plots of money and card-play loss"></a></td>
  </tr>
</table>

### Read more

| Document                                         | What it covers                                                    |
| ------------------------------------------------ | ----------------------------------------------------------------- |
| [Concept](docs/wirtshaus-der-maschinen.md)       | Vision, contribution, research questions, study design, risks     |
| [Related work](docs/lab/related-work.md)         | LLM game benchmarks, PIMC and double-dummy search, belief probing |
| [Lab handbook](lab/README.md)                    | How to run spikes, anchor runs, analyses and protocols            |
| [Stammtisch-Drift](docs/lab/stammtisch-drift.md) | The current study: question, conditions, measures, gates          |
| [Review of main-v1](docs/lab/main-v1-review.md)  | Why the first main study was withdrawn                            |

Run the whole pipeline for free with a random player:

```bash
npm run lab -- anchor --model random --deals 0:16
npm run lab -- analyze lab/runs/<run-dir>
```

Real models go through [OpenRouter](https://openrouter.ai) with your own key in `.env`; see the
[lab handbook](lab/README.md).

## The game: Schafkopf im Wirtshaus

### [▶ Play in the browser](https://huulanka.github.io/schafkopf/) – no account, works offline

The lab needed a correct, fast rules engine and strong bots. Around them grew a game that is built for **learning
and enjoying** Schafkopf alone or with friends:

|                             |                                                                                                                                                                                                                                                                  |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🧠 **Explainable AI**       | Every AI move comes with a reason in plain Bavarian German – _"Schmieren: Der Partner hat den Stich sicher, also Schelln-Zehner mit 10 Augen drauf."_ Open the **Warum?** panel at any time.                                                                     |
| 🎓 **Schafkopf school**     | Never played? A guided first game with open cards explains every step. Then ten short lessons (what a trick is, cards & points, trump, following suit, the called ace, solos, bidding, scoring, Ramsch), each with generated exercises. Unlimited free practice. |
| 👨‍🏫 **Trainer at the table** | Optional: the landlord grades your bids and every card you play by Monte-Carlo analysis – and tells you what would have been better and why.                                                                                                                     |
| 🍺 **A real Stammtisch**    | Six characters with backstories, moods, animated portraits and hundreds of situational sayings (switchable _derb_ / _zahm_). Pick your three opponents.                                                                                                          |
| 🍺 **Wirtshaus 3D**         | The same game in a 3D tavern made entirely in code: room, furniture, beer and the Originale are sculpted and textured procedurally, with moods, lip movement and gestures. Loads on demand; the classic table stays one small file.                              |
| 🌐 **Mit Freind spuin**     | Open a table and send the link (or show the QR code): friends join from their browser over WebRTC – no server, no account. Free seats are played by the Stammtisch; nobody sees another hand.                                                                    |
| 🏆 **Preisschafkopf**       | A tournament with 24 players at six tables: points instead of money, a new draw every round, a live ranking and a prize table – from the Geschenkkorb to the consolation pack of cards.                                                                          |
| 🔁 **Replay**               | Step through the last game card by card with all hands open; the landlord marks where you had a better move, judged only by what you knew at the time.                                                                                                           |
| 📈 **Statistics**           | Balance curve, win rate by role and game type, trainer accuracy, highlights.                                                                                                                                                                                     |
| 📱 **Everywhere, offline**  | Responsive down to phone portrait, touch drag & drop, keyboard play, installable PWA that works offline.                                                                                                                                                         |
| 📦 **One file**             | The production build is a single self-contained `index.html` (~245 KB, no images, no runtime dependencies).                                                                                                                                                      |

### Screenshots

<p align="center"><img src="docs/images/tavern.png" alt="The 3D Wirtshaus from the player's seat: Sepp, Resi and Da Dokta at the Stammtisch"></p>
<p align="center"><sub>The 3D Wirtshaus – room, furniture, the Originale and their faces are all generated in code, no asset files</sub></p>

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

### Rules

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
npm run dev        # the game at http://localhost:5173 with hot reload
```

| Command                           | What it does                                                                                         |
| --------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `npm run build`                   | Type-check and build the single-file game into `dist/index.html`                                     |
| `npm test`                        | Unit tests, the lab's pipeline and a 1 500-game AI self-play rules check (Vitest)                    |
| `npm run e2e`                     | Browser tests of the build: the guided game, a whole deal, the 3D room, an online table (Playwright) |
| `npm run measure:3d`              | What the 3D tavern costs on the real GPU: load, frames, draw calls (macOS)                           |
| `npm run lint` / `npm run format` | ESLint (typescript-eslint) and Prettier                                                              |
| `npm run check`                   | Everything CI runs: lint, types, tests, build                                                        |
| `npm run lab -- <command>`        | The research lab: `spike`, `anchor`, `analyze`, `protocol` (see [lab/](lab/README.md))               |
| `npm run lab:validate`            | Validation runs of the reference evaluator                                                           |
| `npm run simulate`                | Benchmark AI strengths and update the table below                                                    |
| `npm run screenshots`             | Re-create the README images and GIF with Playwright (needs ffmpeg)                                   |

Handy URL parameters while developing: `?seed=42` (reproducible deal), `?autoplay=1` (AI plays your seat), `?tempo=schnell`, `?open=schule`, `?open=lektion:trumpf`, `?open=stammtisch`, `?open=statistik`.

## Architecture

```text
src/
├── engine/      Pure game rules: cards, games, legal moves, round state machine, scoring
├── ai/          Bots with reasons, Monte-Carlo search, the double-dummy solver and world sampling
├── training/    Lessons, quiz generators, the move/bid trainer and the replay
├── characters/  Roster, sayings per character and event, banter between characters
├── three/       3D tavern (loaded on demand): room, cards, drinks, post-processing
├── net/         Online tables: transports, checked protocol, authoritative host, thin guest
├── tournament/  Preisschafkopf: field, draw, background tables, standings, prizes
├── stats/       Statistics model
├── sim/         Headless self-play (used by tests and benchmarks)
├── art/         SVG cards, parametric portraits, tavern props
├── ui/          DOM rendering, animation, input, dialogs, sound (WebAudio), game flow
└── styles/      CSS split by area
lab/
├── llm/         OpenRouter client with pinned providers and hard cost caps; a free random model
├── prompt/      Rules text and the seat's view as text – built only from what the seat may see
├── agent/       The model as a player: decisions, retries, fallbacks, belief probes
├── eval/        Reference evaluator: DD-PIMC grades and the honest posterior
├── studies/     Frozen study definitions with fingerprints
├── stammtisch/  Sessions of four models with a message board: leaks, drift, play
├── report/      Stammtischprotokoll (Typst)
└── analyze.ts   Analysis from logs alone; confirm.ts for the pre-registered tests
```

The layers only depend downwards: `engine` knows nothing about AI or UI, `ai` and `training` use only `engine`, and the UI is the only part that touches the DOM. The lab imports `engine` and `ai` and changes neither, and is not part of the game build. That keeps the rules, the bots and the lab testable in Node. More in [docs/architecture.md](docs/architecture.md) and [docs/ai.md](docs/ai.md); serverless online play is described in [docs/multiplayer.md](docs/multiplayer.md).

## AI & benchmarks

Three strengths: **Anfänger** (overbids, sometimes plays a random legal card), **Stammtisch** (rule-based heuristics) and **Profi** (Perfect-Information Monte Carlo: samples card distributions consistent with everything seen so far – including who can no longer follow suit – and plays them out with the heuristic). Each character has a default strength and temperament. Profi is the lab's opponent and yardstick.

<!-- BENCH:START -->
<!-- generated by `npm run simulate` – do not edit by hand -->

### How often each game is played (2,000 games, four "Stammtisch" AIs)

| Game           |  Share | Declarer wins |
| -------------- | -----: | ------------: |
| Sauspiel       | 71.4 % |        74.6 % |
| Farb-Solo      | 16.9 % |        79.0 % |
| Ramsch         |  4.6 % |             – |
| Wenz           |  4.2 % |        69.0 % |
| Geier          |  2.8 % |        76.4 % |
| Farb-Solo Tout |  0.1 % |       100.0 % |
| Wenz Tout      |  0.1 % |       100.0 % |

### Strength duels (two seats each, seats alternating)

| Matchup                | Games | Result per game & seat | Declarer win rate (first named) | Time per game |
| ---------------------- | ----: | ---------------------- | ------------------------------: | ------------: |
| Stammtisch vs Anfänger | 2,000 | 0,03 € vs -0,03 €      |                          77.5 % |        0.4 ms |
| Profi vs Stammtisch    |   400 | 0,02 € vs -0,02 €      |                          81.4 % |       98.0 ms |

Tariff 10 ct / 50 ct, Ramsch and Geier on. Every simulated game is checked for 120 points and a zero-sum settlement.
<!-- BENCH:END -->

## Built with

TypeScript (strict) · Vite + vite-plugin-singlefile · Vitest · ESLint · Prettier · Playwright · Typst · GitHub Actions & Pages. No frameworks; the game's only runtime dependencies are Trystero and a QR encoder, loaded only for online tables. Rendering is plain DOM, all graphics are SVG generated in code, all sounds are synthesised with WebAudio.

## Auf Deutsch

**Wirtshaus der Maschinen** ist ein offenes Forschungsprojekt: Sprachmodelle spielen Schafkopf gegen starke Referenz-Bots, auf identischen Karten und reproduzierbar protokolliert. Jede Entscheidung wird von einem exakten Solver bewertet, und was die Modelle über die verdeckten Karten glauben – etwa wer ihr heimlicher Partner ist –, wird mit dem verglichen, was ein perfekter Kartenzähler wissen kann. Die laufende Studie **Stammtisch-Drift** fragt, ob freies Reden Agenten von Ziel, Regeln und Geheimnissen abbringt oder ob es nur am längeren Kontext liegt; im Piloten brach eines von vier Modellen die Tischregel im Lauf der Sitzung immer öfter. Ziel ist eine zitierbare Veröffentlichung mit offenem Datensatz.

Das Fundament ist **Schafkopf im Wirtshaus**, ein komplettes bayerisches Schafkopf für den Browser: Du sitzt mit drei von sechs Stammtisch-Originalen am Tisch (Sepp, Resi, Da Dokta, Hochwürden, Wastl und Kevin), die frotzeln, granteln und – wenn du willst – richtig derb werden. Die KI erklärt jeden Zug, die **Schafkopf-Schule** bringt dich mit Lektionen und Übungen wieder rein, und der **Wirt als Trainer** bewertet im echten Spiel deine Ansagen und Karten. Spielt sich am Rechner und am Handy, auch offline. [Gleich spuin!](https://huulanka.github.io/schafkopf/)

## Citing

The study is not yet published. Until it is, please cite the repository via [`CITATION.cff`](CITATION.cff)
(GitHub shows a "Cite this repository" button).

## License

[MIT](LICENSE) © huulanka
