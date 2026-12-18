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
