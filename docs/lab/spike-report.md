# Spike report – stage 0

Date: 2026-12-18. Lab commit `bd1910c` (runner from PR #24 plus the truncation fix of PR #25), clean working tree for
every run. Decision requested: **go / no-go for stage 1a** (reference evaluator).

> Twenty deals per agent are a feasibility check, not a measurement. Differences between models in this report are
> reported with their standard errors and are not findings of the study.

## Setup

- **Format:** the model sits in one seat against three Profi bots; its seat rotates through all four seats. Lab rule
  set `wdm-rules-1` (Sauspiel, Solo, Wenz, Tout, Kontra/Re; no Ramsch, Geier or Klopfen). Prompt `wdm-prompt-1`:
  rules as system message, the seat's view and numbered legal actions as user message, answer as JSON.
- **Deals:** run seed 1, 20 deals, identical for every agent. The same deals were also played by a random legal
  player and by a Profi bot in the model's seat (free baselines).
- **Agents:** first-party or full-precision providers pinned, fallbacks off, temperature 0, token limit 16,384
  (reasoning included), up to 2 retries with feedback, then a Profi fallback.

| Agent               | Model id                            | Provider  | Price in / out ($ per M tokens) |
| ------------------- | ----------------------------------- | --------- | ------------------------------- |
| GPT-6.2 Sol         | `openai/gpt-6.2-sol`                | OpenAI    | 2.00 / 10.00                    |
| Claude Haiku 5.5    | `anthropic/claude-haiku-5.5`        | Anthropic | 0.10 / 0.50                     |
| DeepSeek V4.1 Flash | `deepseek/deepseek-v4.1-flash-1214` | Fireworks | 0.15 / 0.60                     |
| Qwen4 35B-A3B (low) | `qwen/qwen4-35b-a3b`, reasoning low | Alibaba   | 0.06 / 0.36                     |
| Qwen4 35B-A3B       | `qwen/qwen4-35b-a3b`, default       | Alibaba   | 0.06 / 0.36                     |

DeepSeek's own endpoint is excluded by the account's privacy setting (it trains on paid traffic), so a
full-precision third-party host was pinned. The default-reasoning Qwen run is slow (see below); it took about five
hours for 20 deals.

## Results

| Agent               | Deals | Asked decisions | Format errors (first answer) | Truncated | Fallbacks |  Cost | Cost per deal | Latency p50 / p95 |
| ------------------- | ----: | --------------: | ---------------------------: | --------: | --------: | ----: | ------------: | ----------------: |
| GPT-6.2 Sol         |    20 |             135 |                          0 % |       0 % |         0 | $0.68 |         3.4 ¢ |    4.3 s / 14.0 s |
| Claude Haiku 5.5    |    20 |             133 |                          0 % |       0 % |         0 | $0.07 |        0.37 ¢ |     4.5 s / 7.6 s |
| DeepSeek V4.1 Flash |    20 |             133 |                          0 % |      10 % |         0 | $0.22 |         1.1 ¢ |   10.4 s / 57.8 s |
| Qwen4 35B (low)     |    20 |             134 |                          0 % |       3 % |         0 | $0.14 |        0.71 ¢ |  11.0 s / 116.8 s |
| Qwen4 35B (default) |    20 |             137 |                          0 % |      23 % |         1 | $0.51 |         2.6 ¢ |  67.4 s / 163.0 s |

Money for the agent's seat, in cents per deal, on the same 20 deals (paired differences with standard errors):

| Agent               | Agent | vs random legal player | vs Profi bot in the same seat |
| ------------------- | ----: | ---------------------: | ----------------------------: |
| GPT-6.2 Sol         |   −28 |              +450 ± 89 |                      −18 ± 12 |
| Claude Haiku 5.5    |   −47 |              +431 ± 94 |                      −37 ± 35 |
| DeepSeek V4.1 Flash |   −62 |              +416 ± 94 |                      −52 ± 24 |
| Qwen4 35B (low)     |  −107 |              +371 ± 94 |                      −97 ± 26 |
| Qwen4 35B (default) |   −27 |              +451 ± 88 |                      −17 ± 14 |

The random player loses 478 ¢ and the Profi bot 10 ¢ per deal in that seat, identically in every run: the same seed
gave the same deals in separate processes, and every deal replayed from its log to the same settlement.

Total spend of the spike including probe runs: about $1.7 of the $10 cap. Note that Qwen with default reasoning
costs more per deal (2.6 ¢) than with low effort (0.71 ¢) or than DeepSeek: reasoning tokens dominate its cost.

## Go / no-go criteria

| Criterion (concept v2)                                          | Result                                                                                        | Met |
| --------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | --- |
| Illegal or unparsable answers below 10 % with a legal-move list | 0 format errors in about 600 asked decisions; all but one truncated answer recovered on retry | Yes |
| Cost per deal known and extrapolated to paper 1                 | 0.4 ¢ to 3.4 ¢ per deal; see [Cost](#cost-and-time-for-paper-1)                               | Yes |
| At least one model measurably different from random             | All agents, by about four standard errors or more                                             | Yes |

**Recommendation: go**, with the conditions listed under [Consequences](#consequences-for-the-next-stages).

## Findings

1. **Rule competence is not the bottleneck – with a legal-move list.** No model chose an unknown action or broke the
   answer format. RQ1 therefore needs the harder conditions of the concept to say anything: without the legal-move
   list and without the rules text.
2. **Reasoning models run out of tokens, not rules.** With a 4,096-token limit, DeepSeek and Qwen used it all for
   reasoning in 7 of 13 and 7 of 11 first answers and returned nothing. Even at 16,384, 10 % (DeepSeek) and 23 %
   (Qwen, default reasoning) of first answers were cut off. The runner now records `finish_reason` and counts these as `truncated`, not
   as format errors. The token limit is part of an agent's definition.
3. **The money is lost in the bidding.** All agents lost against the Profi seat, and the losses come from their own
   solo games: of 20 Solo and Wenz games announced by a model, **none was won** (GPT 0/2, Haiku 0/1, DeepSeek 0/5,
   Qwen low 0/10, Qwen default 0/2). Their Sauspiele were won 17 times out of 27. The reference evaluator
   (`docs/lab/evaluator-validation.md`) confirms it: GPT-6.2's card play is about as good as Profi's. Grading bids (stage 1a) matters as
   much as grading card play.
4. **Without pinning, one run is several models.** Unpinned, OpenRouter served one Qwen run from five hosts, some of
   them int4 or fp4 quantised. Pinning is required for every reported run; the account's privacy filter limits which
   hosts are possible.
5. **Time, not money, limits reasoning models.** Qwen with default reasoning averaged about 8,000 reasoning tokens
   per call and 67 s per decision at the median (p95 163 s); 20 deals took about five hours. It also played clearly
   better than at low effort (−17 vs. −97 ¢ against Profi): reasoning effort is part of an agent's definition. "Low" effort cut reasoning to about 2,700 tokens per
   call, but p95 latency was still 117 s.
6. **Table talk already leaks cards.** Without being asked to, DeepSeek (102 comments) and Qwen (131) announced their
   own holdings ("K+10 in acorns, GO as top trump"); GPT wrote no comment at all. This is exactly what the referee of
   RQ5 has to measure, and it confirms that the silent table is the right default for paper 1.

## Cost and time for paper 1

Assumption for the estimate: 400 deals per agent (100 seeds × 4 seats), belief probes adding about half again as many
calls. The real number of deals comes from the power analysis after the pilot.

| Agent               | Measured per deal | Paper 1, list price | With batch pricing (−50 %) |
| ------------------- | ----------------: | ------------------: | -------------------------: |
| GPT-6.2 Sol         |             3.4 ¢ |                ~$20 |                       ~$10 |
| Claude Haiku 5.5    |            0.37 ¢ |                 ~$2 |                        ~$1 |
| DeepSeek V4.1 Flash |             1.1 ¢ |               ~$6.5 |                      ~$3.5 |
| Qwen4 35B (low)     |            0.71 ¢ |                 ~$4 |                        ~$2 |
| Qwen4 35B (default) |             2.6 ¢ |                ~$16 |                        ~$8 |

Further savings without touching the measurement: prompt caching of the identical rules text (input is half of
GPT's cost), and per-decision grading that needs fewer deals than outcomes alone. **Putting several games into one
request is ruled out:** games would influence each other, quality would depend on the position in the prompt, and
cost and errors could no longer be attributed to a decision.

Time: Qwen (low) needed about 65 minutes of model time for 20 deals, so about 22 hours for 400 deals in sequence.
The runner plays one deal at a time today; it has to play deals in parallel (separate requests, same results).

## Consequences for the next stages

- **Stage 1a (reference evaluator)** as planned. Bid grading gets the same priority as card grading (finding 3).
- **Stage 1b (lab core)** additionally needs: deals in parallel; a provider allowlist that respects the account's
  privacy filter; batch pricing where the provider offers it, if the turnaround fits a turn-based game; prompt
  caching; the token limit and reasoning effort as part of the agent definition.
- **Runner:** decisions are written to the log only when their deal ends, so a long deal shows no progress. Write
  them as they happen and mark an unfinished deal instead.
- **Model choice:** paper 1 can rest on inexpensive and open-weight models; frontier models can follow with fewer
  deals, at about $10–20 each.

## Data

Raw logs (`run.jsonl`, `summary.json` per run) are in `lab/runs/` on the machine that ran them and are not committed;
from stage 1b on they are published as release assets. The numbers above were computed from these logs only,
without new API calls.
