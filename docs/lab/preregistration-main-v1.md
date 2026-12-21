# Pre-registration: Wirtshaus der Maschinen, main study (main-v1)

> **Withdrawn on 2026-12-21, before submission and before the first run.** [Why](main-v1-review.md). Kept as a record.

Draft for OSF ("OSF Preregistration" template), 2026-12-18. To be submitted **before the first run** of study
`main-v1`. Everything referred to here is fixed in the repository at the commit that adds this file and checked
by a test against the fingerprint in `lab/studies/main-v1.json`.

## 1. Study information

**Title.** Language models at the Schafkopf table: rule competence, decision quality and beliefs in a four-player
trick-taking game with a hidden partner.

**Research questions.**

- RQ1 – Rule competence: do language models follow the rules and the answer format when given the legal moves?
- RQ2 – Decision quality: how do their decisions compare with a strong reference bot on identical cards?
- RQ3 – Beliefs: how well do their stated beliefs about hidden information (the secret partner, the trumps left)
  match the honest posterior, and do they act on their own beliefs?

**Hypotheses** (confirmatory; derived from the pilot, `docs/lab/pilot-report.md`):

- **H1.** Each agent's money per deal differs from that of the Profi bot in the same seat on the same deals (the pilot
  suggests it is lower).
- **H2.** Qwen4 35B (low reasoning) has a different card-play loss per decision than Claude Haiku 5.5 and than
  DeepSeek V4.1 Flash (the pilot suggests higher).
- **H3.** For each agent, the Brier score of its stated partner belief differs from that of the honest posterior on
  the same questions.
- **H4.** For each agent, the chosen card's loss under the agent's own stated partner belief differs from its loss
  under the honest posterior (negative = the agent acts on its own belief).
- **H5.** Asking belief probes does not change play: Haiku with and without probes are equivalent within
  ±10 ¢ per deal and within ±0.75 ¢ card-play loss per decision.

## 2. Design

**Format (anchor).** One agent in one seat against three Profi bots (the game's strongest AI, PIMC with heuristic
rollouts). Lab rule set `wdm-rules-1`: Sauspiel, Solo, Wenz and Tout, with Kontra and Re; no Ramsch, Geier or Klopfen;
tariff 10/50 ¢.

**Duplicate deals.** Seed list `anchor-v2` (100 shuffles, fixed before any run, disjoint from the pilot's
`anchor-v1`). Every shuffle is played four times with the agent in seats 0–3, and on the same deals with a Profi bot
and a random legal player in the agent's seat.

**Agents** (`lab/agents.ts`; model, pinned provider without fallback, temperature 0, 16 384 tokens per request):

| Agent               | Model                             | Provider  | Reasoning    |
| ------------------- | --------------------------------- | --------- | ------------ |
| haiku-5.5           | anthropic/claude-haiku-5.5        | anthropic | default      |
| deepseek-v4.1-flash | deepseek/deepseek-v4.1-flash-1214 | fireworks | default      |
| qwen4-35b-low       | qwen/qwen4-35b-a3b                | alibaba   | effort `low` |

**Conditions.** All three agents with belief probes; Haiku additionally without probes (control for H5).

**Decisions.** Each decision with more than one legal action is one request: the rules text (system message, prompt
version `wdm-prompt-1`), the table as the seat sees it and the numbered legal actions. Invalid answers are retried
twice with the error fed back; then the Profi bot decides and the decision is recorded as a fallback.

**Belief probes** (`wdm-probe-1`). After the agent's first own card in tricks 2, 4 and 6, the same conversation
continues with one question: the probability of each possible seat being the declarer's partner (Sauspiel, while
open for the seat) and the number of trumps each other player holds. The move is fixed before the question.

**Reference evaluator** (validated in `docs/lab/evaluator-validation.md`). Double-dummy Perfect-Information Monte
Carlo: hidden cards are sampled uniformly from all deals consistent with the seat's information (cards, rules,
bids, Kontra/Re), each is solved exactly with open cards, and each legal card is valued in tariff cents (32 worlds;
64 for H4). "Loss" means distance to this reference, not to optimal play. The honest posterior is the uniform
distribution over the same consistent deals.

## 3. Sampling plan

**Sample size.** 100 seeds × 4 seats = 400 deals per agent and condition, from the pilot's power analysis: 80 %
power at α = 0.05 for 10 ¢ per deal against Profi and about 0.8 ¢ card-play loss between agents.

**Stopping rule.** Each run has a hard cost cap (`lab/studies/main-v1.json`). A run stopped by its cap or by an API
error is resumed (`--resume`, same commit) until all 400 deals are played. Deals are never discarded or replayed for
their outcome; a deal interrupted mid-way is played again from the start with the same seed. If a run cannot be
completed (a model or provider is withdrawn), the incomplete data are reported and the agent's hypotheses are
reported as untested.

## 4. Variables

- Money per deal for the agent's seat, and for the Profi bot in that seat on the same deal (H1, H5).
- Card-play loss per decision: DD-PIMC value of the best card minus that of the chosen card; decisions the agent
  made itself only (fallbacks excluded) (H2, H5).
- Partner probe: stated probabilities (normalised; raw sum kept), Brier score against the true partner, and the
  honest posterior's Brier score on the same question (H3).
- Belief–action gap: loss of the chosen card under the stated partner belief minus its loss under the posterior
  (H4).
- Descriptive: format-error, truncation and fallback rates; games announced and won by type; trump estimates
  against posterior and truth; cost, tokens and latency.

## 5. Analysis plan

Computed by `npm run lab -- analyze <runs> --confirm` (`lab/analyze.ts`, `lab/confirm.ts`) from the logs alone.

- **Unit of resampling:** the seed (its four deals share their cards). 95 % percentile bootstrap intervals with
  10 000 resamples (RNG seed 20261218); comparisons of two agents resample the same seeds for both.
- **Tests:** H1, H3, H4 one-sample (mean ≠ 0) per agent; H2 paired difference of two agents; H5 equivalence (90 %
  interval inside the bounds, i.e. two one-sided tests at 5 %). Bootstrap two-sided p-values.
- **Multiple comparisons:** Holm correction within each of H1 (3 tests), H2 (2), H3 (3) and H4 (3). H5 is supported
  only if both of its equivalence tests are.
- **Exclusions:** none of deals. Decisions with a single legal action are not asked and not graded. Probes that
  fail to parse are counted (descriptive) and left out of H3/H4; a probe whose belief puts ≥ 5 % on a seat that never
  occurs among the sampled consistent deals is left out of H4 and counted.
- **Everything else is exploratory** and labelled so: bid quality, partner identification over the deal, trump
  estimates, effects of reasoning effort, comments to the table.

## 6. Other

**Pilot data** (`anchor-v1`, deals 0–39) are not part of the confirmatory analysis.

**Code and data.** Code at the registering commit; raw logs of every run (prompts, answers, tokens, cost, seeds,
action logs) published as GitHub release assets with the analysis output.

**Known limitations.** The reference evaluator suffers from strategy fusion and does not measurably beat the Profi bot
(+0.9 ± 2.7 ¢ per deal over 400 deals); the honest posterior ignores what other players' choices reveal beyond the
rules; prices and model versions behind an API can change, which provider pinning and dated runs mitigate but cannot
exclude.

**Fingerprint of the frozen study** (`lab/studies/main-v1.json`):

```json
{
  "prompt": "wdm-prompt-1 dfc1b8030205237b",
  "probe": "wdm-probe-1",
  "rules": "wdm-rules-1 be7921daebb04ed3",
  "reference": "{\"strength\":\"profi\",\"aggr\":0}",
  "agents": "969288266782d4aa",
  "seedList": "anchor-v2 93396882763af018",
  "harness": "7182cb5adeae4eff",
  "analysis": "wdm-analysis-1 2ef2f4630a937642"
}
```
