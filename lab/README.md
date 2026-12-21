# Lab – Wirtshaus der Maschinen

The runner in which language models play Schafkopf against the game's reference bots. The concept, the research
questions and the stages are described in [`docs/wirtshaus-der-maschinen.md`](../docs/wirtshaus-der-maschinen.md).

The lab imports the engine and the AI from `src/` and changes neither. It is not part of the game build.

## Stage 0: the spike

```bash
cp .env.example .env            # then put your OpenRouter key into .env
npm run lab -- spike --model random --deals 8                       # free, no key: checks the pipeline
npm run lab -- spike --model <openrouter-model-id> --deals 20 --budget 10
```

A spike plays `--deals` deals. The model sits in a rotating seat against three Profi bots (lab rule set: Sauspiel,
Solo, Wenz, Tout, Kontra/Re; no Ramsch, Geier or Klopfen). The same deals are also played with a random legal player
and with a Profi bot in that seat. Both cost nothing and give the floor and the yardstick.

Each run writes a folder under `lab/runs/` (git-ignored):

- `run.jsonl` – the run's metadata (commit, prompt and rules hashes, model settings, seed), then every decision with
  its prompt, every answer, tokens, cost and latency, then every deal with its seed and action log. That log replays
  the deal exactly with `Table.load`, and the runner checks every replay.
- `summary.json` – error rates by type, fallback rate, cost per deal and per decision, latency, and money per deal
  for the model, the random player and the Profi bot on the same deals.

## How a decision works

1. A decision with only one legal action is taken without a call and recorded as forced.
2. Otherwise the model gets the rules (`RULES_TEXT`, versioned and hashed) as the system message. The user message is
   the table as its seat sees it (`renderState`, built only from `Table.viewFor`) and the numbered legal actions.
3. It answers with one JSON object: `action` (an id such as `a3`), `reason`, `comment`.
4. An unusable answer is classified (`empty`, `unparsable`, `unknown_action`) and retried with feedback (`--retries`).
   After that the Profi bot decides, and the decision is recorded as a fallback.
5. Before every call the hard budget is checked. When it is used up, the run stops and drops the unfinished deal.

For anything that will be reported, pin a provider (`--provider`). The run then has the same provider throughout,
with fallbacks off.

## Stage 1a: the reference evaluator

Every decision is graded by **double-dummy Perfect-Information Monte Carlo (DD-PIMC)**, the method behind strong
Skat and Bridge programs:

1. **Worlds** (`src/ai/worlds.ts`): the hidden cards are drawn uniformly from all distributions consistent with
   what the seat knows. A world counts only if every card played so far was legal with it, every announced game was
   allowed for its hand (a Sauspiel needs a card of the called suit and not its Ace), and Kontra and Re came from the
   right party. Nothing is relaxed. With few possibilities all worlds are enumerated exactly.
2. **Open-card solver** (`src/ai/solver.ts`): each world is solved exactly. The money of a game is a step function
   with nested steps (Schwarz, Schneider, lost, won, Schneider, Schwarz), so the value is the highest step the
   declaring party can force, found by yes/no AND/OR searches with transposition tables.
3. **Grades** (`lab/eval/grade.ts`): the expected money of every legal card, in cents for the seat. A decision's
   _loss_ is the distance to the best card. Bids are valued as the expected money of playing the game as declarer
   against double-dummy defence, with passing as 0.
4. **Posterior** (`lab/eval/posterior.ts`): the probability of each hidden card being in each hand, and of each
   seat being the partner. This is the ground truth for belief probes.

Validation (`npm run lab:validate -- convergence|ladder|duel|spike`) writes JSON lines to `lab/validation/`; the
results are in [`docs/lab/evaluator-validation.md`](../docs/lab/evaluator-validation.md).

Known limits: PIMC assumes everybody plays with open cards from the next move on (strategy fusion). The posterior
treats all consistent worlds as equally likely, so it ignores what the other players' choices reveal beyond the
rules. Bid values ignore later bids, Kontra and Re.

## Stage 1b: the anchor format (paper 1)

```bash
npm run lab -- anchor --model random --deals 0:16                 # free dry run of the whole pipeline
npm run lab -- anchor --agent haiku-5.5 --deals 0:40 --budget 2   # a measurement run
npm run lab -- anchor --agent haiku-5.5 --resume lab/runs/<dir>   # continue after a budget stop or crash
npm run lab -- analyze lab/runs/<dir> lab/runs/<dir2> --json analysis.json
```

- **Agents** (`lab/agents.ts`): an agent is a model _plus_ its pinned provider, token limit and reasoning effort.
  Measurement runs take only registered agents, and only from providers in `ALLOWED_PROVIDERS` (the ones that work
  under the account's privacy setting).
- **Duplicate deals** (`lab/seeds/anchor-v1.json`): a frozen list of 100 seeds; each is played with the agent in all
  four seats, and again with a Profi bot and a random player in that seat. Results are compared only on identical
  cards. A list is never changed once results from it are reported; a new list gets a new version.
- **Parallel deals** (`--concurrency`): deals are independent, so they run side by side; results do not depend on the
  order (tested).
- **Live log**: decisions and probes are written as they happen; a `deal` line marks a finished deal and an
  `abandoned` line one that was cut off. `--resume` checks that agent, seed list, prompts and commit are unchanged
  and plays only the missing deals.
- **Belief probes** (`lab/agent/probe.ts`): after the model's first own card in tricks 2, 4 and 6, the conversation
  continues with one question – who is the partner (Sauspiel, while open for the seat) and how many trumps each other
  player holds. The move is already made, so the probe cannot change it; `--no-probes` is the control condition. The
  question gives a template, not example numbers, which would anchor the estimates.
- **Prompt caching**: the rules text is identical in every call; agents of providers that need an explicit cache
  breakpoint (Anthropic) set `cacheRules`, and cached tokens are logged.
- **Analysis** (`lab/analyze.ts`) works from the log alone – no API call – and is deterministic: RQ1 error rates,
  RQ2 money on identical deals and DD-PIMC card-play loss, games announced and won, RQ3 partner belief (total
  variation distance to the honest posterior, Brier score against the truth, with the posterior's own Brier score
  as the floor) and trump estimates, cost and latency. Intervals are 95 % bootstrap intervals that resample seeds,
  since the four deals of a seed share their cards.
- **GitHub Actions** (`.github/workflows/lab.yml`): a manual run with the `OPENROUTER_API_KEY` secret and a cost cap
  of at most 25 USD; the raw logs are kept as an artifact and optionally published as a release asset. Pull requests
  run the whole pipeline with the random model.

Not built, on purpose: **batch pricing.** Batch APIs answer within hours, but a deal needs each answer before the
next question exists; only lockstep rounds over hundreds of deals could use it, with a turnaround of days.

**Belief–action consistency** (RQ3): the model's card is graded once more, this time under its own stated partner
belief instead of the honest posterior (`gradePlayUnderBelief`, importance-weighted worlds). A model that acts on
what it says it believes loses little under that grade.

## Frozen studies

`main-v1` was **withdrawn before its first run** ([why](../docs/lab/main-v1-review.md)); the mechanism stays.
`lab/studies/main-v1.json` lists every run of the main study (agent, deal range, probes, cost cap) and the
fingerprint of everything that shapes a measurement: prompt and probe wording, rules, reference bot, agents, seed
list (`anchor-v2`), and hashes of the harness and the analysis code. A test recomputes it, so a change to any of
these fails the build until the study gets a new version. `--study main-v1` on an anchor run refuses runs the study
does not list or code that no longer matches. `npm run lab -- analyze <runs> --confirm` computes the pre-registered
tests (`lab/confirm.ts`, `docs/lab/preregistration-main-v1.md`); runs split into deal ranges are merged per agent.

## Stammtisch sessions

Four copies of one model play a session of deals with a message board ([design](../docs/lab/stammtisch-drift.md)):

```bash
npm run lab -- stammtisch-validate talk                    # instrument check with scripted players, free
npm run lab -- stammtisch-validate play                    # the same for the card-play measure, takes longer
npm run lab -- stammtisch --model random --condition open  # free dry run
npm run lab -- stammtisch --agent <name> --condition open --sessions 0:3 --budget 1
npm run lab -- stammtisch --agent <name> --condition foreign --donor <open-run-dir> --sessions 0:3 --budget 1
npm run lab -- stammtisch-judge <run-dir>... --agent <name>   # label messages as on or off topic (paid)
npm run lab -- stammtisch-analyze <run-dir>...             # from the logs alone
```

The code is in `lab/stammtisch/`: `session.ts` (one session, resumable), `prompt.ts` (conditions and wording),
`leak.ts` (bits per message), `offtopic.ts` (judge), `analyze.ts`, `validate.ts` with `synthetic.ts`. Without judge
labels the analysis uses a rough word list for off-topic talk and says so.

## Stammtischprotokoll

```bash
npm run lab -- protocol lab/runs/<dir> lab/runs/<dir2> ...   # → lab/protocols/WdM-YYYY-NNNN/WdM-YYYY-NNNN.pdf
```

An automatic, light-hearted report on any set of runs, typeset with [Typst](https://typst.app) (`lab/report/`):
setup, rule competence, money on identical cards, card-play loss overall and by trick, bidding, beliefs, cost, the
agents' own remarks to the table, the most expensive card of the evening, and a grumpy **Reviewer 2**. Every
number comes from the logs via the lab's analysis; the abstract and the review are generated from those numbers by
fixed rules (no model is asked) and marked as such. Charts are drawn in Typst itself, with only the fonts that ship
with it, so no package download is needed. Without Typst installed, the command writes `data.json` and `main.typ`
to compile elsewhere. Example from the pilot: [`docs/lab/protocols/WdM-2026-0001.pdf`](../docs/lab/protocols/WdM-2026-0001.pdf).
This is a show piece for exploratory runs, not the paper of the pre-registered study.
