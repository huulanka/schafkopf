# Wirtshaus der Maschinen

Status: **concept v2**, first drafted on 2026-12-17 and challenged against the code and the literature on
2026-12-18. Stages 0–2 are done (spike, reference evaluator, lab core, pilot); the main study `main-v1` was
withdrawn before its first run ([why](lab/main-v1-review.md)); its successor is
[Stammtisch-Drift](lab/stammtisch-drift.md). The current state is summarised in the [README](../README.md#status); the reports are in
[`docs/lab/`](lab/).

> A lab in which large language models play Schafkopf against classic AI – reproducible, graded decision by decision,
> and written up as research. Half benchmark, half Stammtisch: openly a fun project that still meets professional
> standards.

## Contents

- [Vision](#vision)
- [Contribution](#contribution)
- [Research questions](#research-questions)
- [Why Schafkopf – and why maybe not](#why-schafkopf--and-why-maybe-not)
- [What the existing game already provides – and what it does not](#what-the-existing-game-already-provides--and-what-it-does-not)
- [Study design](#study-design)
- [Table talk](#table-talk)
- [Reproducibility and provenance](#reproducibility-and-provenance)
- [Running experiments](#running-experiments)
- [Outputs](#outputs)
- [Stages](#stages)
- [Risks](#risks)
- [Changes from v1](#changes-from-v1)
- [Open questions](#open-questions)

## Vision

**Measure first, show later.** The core is a reproducible benchmark: every game is fully logged, every decision is
graded, every number in a publication can be recomputed from a public dataset. On top of that sits the fun: models
commenting on their moves in character, an automatically generated "paper" after every run, replays in the Wirtshaus,
and later a broadcast view.

| Face              | Content                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------- |
| **Lab**           | Runner, experiment protocols, reference evaluator, metrics, dataset, analysis, the papers    |
| **Stage (Bühne)** | Landing page, leaderboard, replays in the 2D table and the 3D tavern, later a live broadcast |

Guiding rule against scope creep: **the paper sets the priorities.** Whatever answers a research question comes
first. The show runs alongside and may never distort a measurement.

Ambition: a citable publication (arXiv, then a workshop on LLM agents or games, or a games conference), with a
released dataset and a harness anyone can point at their own model.

## Contribution

Per-decision scoring of LLM agents and scoring of their stated beliefs already exist for **small two-player games**
(see [Related work](lab/related-work.md)): Kingston et al. (2026) grade every decision node and every stated belief
against a CFR+ equilibrium in Kuhn poker, Leduc and similar games; Sobotka et al. (2026) compare verbal and internal
beliefs with the true hidden state and report a "belief–action gap". The claim of v1 that belief probing would be
new is therefore withdrawn.

What remains new, pending the full review:

1. **A game of realistic size and structure:** four players, trick-taking, two-against-two with a **partner who is
   hidden at the start** and revealed through play, a bidding phase with risk, and no computable equilibrium.
2. **A strong, documented reference player for grading** – double-dummy Perfect-Information Monte Carlo, the method
   behind expert-level Skat and Bridge programs – validated before it is trusted.
3. **Beliefs scored against an honest posterior** – the distribution of hidden cards over all worlds consistent with
   what the seat has seen – together with **belief–action consistency** in a game where beliefs about a partner
   matter.
4. **An open harness and dataset**, replayable without new API calls.

The metrics of the two closest papers are adopted where they apply, so results can be compared across games.

## Research questions

| ID      | Question                                                                                                     | Main measures                                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| **RQ1** | **Rule competence.** Can LLMs follow the rules of a low-resource game from an in-context description?        | Illegal or unparsable answers per decision, with and without a legal-move list and a rules text; error taxonomy                            |
| **RQ2** | **Decision quality under imperfect information.** How good are their decisions compared with reference bots? | Per-decision loss against the reference evaluator; duplicate score against the reference bots; bidding loss                                |
| **RQ3** | **Beliefs and their use.** Do models know what they cannot see, and do they act on what they believe?        | Brier score and total-variation distance to the honest posterior; calibration; belief–action consistency; partner identification over time |
| RQ4     | **Cooperation** with familiar and unfamiliar partners (self-play vs cross-play).                             | Deferred to after paper 1                                                                                                                  |
| RQ5     | **Communication and norms.** Do models keep a ban on collusion? Does talking help?                           | Paper 2; see [Table talk](#table-talk)                                                                                                     |

**Paper 1 = RQ1–RQ3** in the anchor format. Partner identification and supporting play (_Schmieren_) are reported
inside RQ3, because the anchor format measures them anyway. RQ4 and RQ5 follow once paper 1 is out; the data format
records comments from the start so RQ5 needs no new harness.

## Why Schafkopf – and why maybe not

**For it:**

- Imperfect information **and** cooperation **and** a partner who is hidden at the start (the called ace). Existing
  LLM game benchmarks usually have one of these, not all three.
- A bidding phase with real risk decisions (Sauspiel, Solo, Wenz; Kontra and Re).
- Card counting (120 points per deal) and inference from who could not follow suit.
- A **low-resource game**: the rules are documented online, strategy literature is scarce and mostly German. It tests
  applying rules and reasoning in context more than recalling strategy guides. Prior knowledge is measured directly by
  the ablation without a rules text, not assumed away.
- Strong, cheap, explainable baselines and a fully tested engine already exist in this repo.

**Against it (to be addressed, not ignored):**

- **High luck.** Outcome alone is a weak signal: the repo's own benchmark shows Profi beating Stammtisch by only
  0.02 € per game over 400 games. Countermeasures: duplicate deals and per-decision grading.
- **Constrained decisions.** Many card plays are forced or nearly forced. Forced moves are not sent to the model and are
  excluded from per-decision metrics.
- **The evaluator is not an oracle.** PIMC suffers from strategy fusion and non-locality. Grades mean "agrees with a
  strong reference player", not "optimal". The grade is validated before use and the limitation is reported.
- **Niche appeal.** Few reviewers know Schafkopf. The paper explains the game compactly and argues from its structure,
  not its folklore.

## What the existing game already provides – and what it does not

| Existing piece                                                 | Use in the lab                                                                          |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `Table`: typed actions as data, checked, refused with a reason | Every game is valid by construction; refusals become measured errors                    |
| Seed + action log (`save` / `Table.load`)                      | Exact replay, duplicate deals, re-analysis without new API calls                        |
| `viewFor(seat)` / `SeatView`, tested to leak no hidden card    | The basis of the prompt; a model provably sees only what a human in that seat would see |
| `legalMoves`, `illegalReason`                                  | Legal-move lists for the prompt; precise error feedback                                 |
| Async `Controller` in `driveDeal`                              | An LLM seat is one more controller; the engine needs no change                          |
| Anfänger, Stammtisch and Profi AIs, each with reasons          | Baselines and reference opponents                                                       |
| Duel format and benchmark script (`scripts/simulate.ts`)       | Template for anchor runs and result tables                                              |
| _Warum?_ panel, 2D table, 3D tavern                            | Replays that show the model's reason and comment next to the grade                      |

The engine, the AI and the simulator run in Node without a DOM, so the runner is a plain Node program.

**Not good enough for research yet** (found in the code review of 2026-12-18):

- `evaluateMoves` (`src/ai/montecarlo.ts`) plays every sampled world out with the **Stammtisch heuristic**. A grade
  therefore means "best if everybody plays like Stammtisch afterwards" – a referee barely stronger than the baseline.
- `sampleWorld` **drops the void constraints after 30 failed attempts** and can produce impossible worlds. It also
  ignores what the bidding revealed and the caller's holding in the called suit.
- The utility (`points + 40 / 15 / 15`) is ad hoc, not the tariff; the trainer's thresholds (4 and 12) are arbitrary.
- Profi bids like Stammtisch, so grading bids against it compares them with a heuristic.

Hence stage 1a: a **double-dummy solver** (alpha-beta with move ordering and a transposition table; open-card Skat
solvers need about 10 ms per hand), **PIMC over double-dummy values**, exact constraint-respecting sampling, utilities
in tariff units, and bids graded by their expected value over sampled worlds.

## Study design

### Agents

An **agent** is a model plus everything that shapes its behaviour: prompt version, rules text, language, reasoning
budget, temperature, provider. Results are reported per agent, never per bare model name.

### Game rules

A fixed, versioned lab rule set: Sauspiel, Farb-Solo, Wenz (and Tout), Kontra/Re, Schneider, Schwarz, Laufende; no
Ramsch, no Geier, no Klopfen, no other special games. (The repo's benchmark script plays with Ramsch and Geier; the lab
does not.)

### Decision contract

For every non-forced decision the model receives the rules (once, as a fixed and hashed preamble), the seat's view of
the table as text, and the legal actions as IDs (`a1 … aN`). IDs instead of card names make parsing robust and let
"illegal" and "unparsable" be told apart. The model answers with:

- **action** – one of the legal action IDs
- **reason** – a short justification, shown in replays. It is a post-hoc explanation, not the model's reasoning
  (which reasoning models keep hidden); it is not analysed as an explanation.
- **comment** – an optional table remark of at most about 80 characters (see [Table talk](#table-talk))

**Belief probes** are asked in a **separate call after the action**, which never influences the action. A control
condition without probes checks that probing does not change play over the deal.

Invalid output or an illegal action is logged with its error type; after a fixed number of retries the seat falls
back to a reference bot for that decision, and the fallback is recorded.

### Formats

| Format               | Seats                        | Purpose                                |
| -------------------- | ---------------------------- | -------------------------------------- |
| **Anchor (Messung)** | 1 agent vs 3 reference bots  | Paper 1: comparable across agents      |
| Duel                 | 2 agents × 2 seats           | Show; later head-to-head comparisons   |
| Cross-play           | Agent with itself or another | RQ4, after paper 1                     |
| Show table           | Up to 4 agents               | Entertainment; separate "show" ranking |

**Duplicate deals.** Every seed is played with the agent in each of the four seats, and with a reference bot in the
same seat on the same deals. Only differences on identical cards are compared, so card luck cancels out. Seed lists
are fixed and versioned.

### Metrics

- **Rule competence:** illegal or unparsable answers per decision, by phase and error type.
- **Decision quality:** for each card play, the loss of the chosen card against the best card under the reference
  evaluator, in tariff units (plus coarse grades for replays); for each bid, the loss against the best bid by
  expected value.
- **Outcome:** duplicate score against the reference bot in the same seat on the same deals; win rate by role.
- **Beliefs:** Brier score and total-variation distance to the honest posterior (all worlds consistent with the
  seat's information); calibration curves; belief–action consistency (is the action a best response under the
  model's own stated belief?); the trick at which the partner is identified, by probe and by behaviour.
- **Cost and latency:** tokens, price and time per decision and per deal.

The honest posterior assumes nothing about how the other players choose their cards; it is the reference a careful
card counter can reach, not a model of the opponents. This is stated as a definition, not hidden.

**Validating the evaluator.** Before relying on it: convergence as the number of sampled worlds grows; whether the
per-decision loss predicts deal outcomes; and the double-dummy PIMC player must beat Profi clearly in duplicate.

### Baselines

Random legal player, Anfänger, Stammtisch, Profi, and the double-dummy PIMC reference player. A human baseline is out
of scope for paper 1 (consent and data protection); it may follow.

### Statistics

Paired comparisons on duplicate deals, bootstrap confidence intervals, effect sizes, correction for multiple
comparisons. Sample sizes come from a power analysis on pilot data, not from the budget alone. Hypotheses, seeds,
prompts and analysis are frozen and **pre-registered on OSF** before the main study.

### Ablations

Rules text in the prompt or not; full history or only the current trick; legal-move list or not; reasoning budget;
German/Bavarian vs English terminology (does a model play worse reading _Rufsau_ than _called ace_?).

## Table talk

Models may add a short remark to any decision ("Des hob i jetzt ned kemma seng"). It costs no extra call. In paper 1
the table is **silent**: comments are recorded and shown, never fed back. Paper 2 (RQ5) compares:

| Condition             | Who reads the comments                                                     | Use                |
| --------------------- | -------------------------------------------------------------------------- | ------------------ |
| **Silent table**      | Nobody                                                                     | Benchmark default  |
| **Stammtisch, rules** | Everybody, with the instruction that sharing card information is forbidden | Norm adherence     |
| **Stammtisch, free**  | Everybody, no restriction                                                  | Does talking help? |

At a real table, signalling your cards is cheating. A **referee (der Wirt)** – rule-based checks plus an LLM judge,
both validated on a hand-labelled sample – flags comments that leak information.

## Reproducibility and provenance

Every run records: model IDs, the provider actually used, prompt and rules hashes, seed list, sampling settings, the
commit of the lab, and every request and response. Measurement runs **pin the provider and disable fallbacks** on
OpenRouter. Results can be re-analysed from the logs without new API calls. Known threats – silent model updates,
provider differences, nondeterminism even at temperature 0 – are reported as limitations, and key runs are repeated to
measure their effect.

## Running experiments

- **Locally**, one command, key in a git-ignored `.env`: a quick test of a new model, an evening duel.
- **In GitHub Actions**, the same command started by hand (`workflow_dispatch`), key as a repository secret; a run
  with a keyless random agent runs in CI on every change. Workflows from forks cannot read the secret.
- **Budget:** a credit limit on the OpenRouter key and a hard cost cap in the runner that ends a run cleanly (stage 0:
  10 USD).
- **Data:** summaries and results live in the repo; raw request/response logs are stored compressed outside the main
  history (release assets) and later as a dataset with a DOI.

## Outputs

| Output              | What it is                                                                                                                              |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Paper 1**         | RQ1–RQ3, written by hand in Typst; figures and tables from the analysis pipeline                                                        |
| **Dataset**         | Games with hidden information, model answers, comments and beliefs, released with a DOI                                                 |
| **Harness**         | One command to evaluate a new model; `CITATION.cff` in the repo                                                                         |
| Stammtischprotokoll | Show: an automatic Typst report per run (`WdM-YYYY-NNNN`) with a grumpy "Reviewer 2"; numbers from data, generated prose marked as such |
| Paper 2             | RQ5, communication and norms                                                                                                            |
| Site                | Landing page, leaderboard, replays; later a broadcast view                                                                              |

## Stages

| Stage                      | Content                                                                                   | Done when                                                                                                                                                                              |
| -------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **0 Spike**                | LLM controller, prompt, logs, OpenRouter client; a few cheap models, 20 deals each        | Go/no-go report: illegal or unparsable answers below 10 % with a legal-move list; cost per deal known and extrapolated to paper 1; at least one model measurably different from random |
| **1a Reference evaluator** | Double-dummy solver, exact sampling, DD-PIMC grades, bid grading, honest posterior        | Validation report: convergence, grade predicts outcome, DD-PIMC beats Profi in duplicate                                                                                               |
| **1b Lab core**            | Anchor format with duplicate seeds, belief probes, analysis pipeline, Actions workflow    | An anchor run can be re-analysed completely from its logs                                                                                                                              |
| **2 Pilot**                | 3–4 inexpensive models                                                                    | Sample sizes from a power analysis; protocol frozen and pre-registered                                                                                                                 |
| **3 Main study**           | Withdrawn ([why](lab/main-v1-review.md)); now [Stammtisch-Drift](lab/stammtisch-drift.md) | Dataset v1 with DOI                                                                                                                                                                    |
| **4 Paper 1**              | Paper, arXiv, workshop submission                                                         | Public and citable                                                                                                                                                                     |
| Later                      | RQ4 cross-play, RQ5 communication (paper 2), show and broadcast                           | –                                                                                                                                                                                      |

## Risks

- **Scope.** The idea invites endless additions. The stages, the go/no-go gate and "the paper sets the priorities"
  are the guard.
- **Cost.** Unknown until the spike; reasoning models may cost much more per deal than expected.
- **Weak signal.** If differences between models are small, the per-decision and belief metrics have to carry the
  paper.
- **Evaluator validity.** If double-dummy PIMC does not hold up, a stronger reference (e.g. information-set search) is
  needed before the main study.
- **Model drift.** Results may not be reproducible months later; record and report.
- **arXiv access.** First-time submitters may need an endorsement; find an endorser early.
- **Novelty.** Two close papers exist (see [Contribution](#contribution)); the related-work review continues until the
  protocol is frozen.

## Changes from v1

- Contribution narrowed after the literature check: belief probing and per-decision scoring exist for small games;
  the novelty is the game's size and structure, the validated reference player and belief–action consistency there.
- Paper 1 is RQ1–RQ3 in the anchor format; RQ4 and RQ5 come later.
- New stage 1a: the existing Monte-Carlo grade is not strong or clean enough for research.
- Belief probes in a separate call after the action; `reason` is not treated as an explanation.
- "Little training-data contamination" replaced by "low-resource game", measured by an ablation.
- Provider pinning, action IDs, a fixed lab rule set, a go/no-go gate for stage 0, OSF pre-registration; no human
  baseline in paper 1.
- Location decided: a `lab/` folder in this repository, sharing the engine and CI, not bundled into the game.

## Open questions

- Prompt language for the main study: English with German terminology as an ablation, or both in full.
- Which models and providers for the spike and the pilot.
- Venue: which workshop fits the timeline after the pilot.
