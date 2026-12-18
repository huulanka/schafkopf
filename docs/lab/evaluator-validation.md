# Reference evaluator – validation (stage 1a)

Status: 2026-12-18. Code: `src/ai/solver.ts`, `src/ai/worlds.ts`, `lab/eval/`. Raw results: `npm run lab:validate`
(JSON lines in `lab/validation/`, not committed; every run is reproducible from its seeds).

## What is being validated

Paper 1 grades every model decision by **DD-PIMC**: sample the hidden cards uniformly from all worlds consistent
with what the seat knows, solve each world exactly with open cards, and average the money (tariff cents) each legal
card is worth. A decision's **loss** is its distance to the best card. Before any grade goes into a paper, four
questions must have an answer:

1. Are the parts correct? (solver, sampler)
2. How many worlds are enough? (convergence)
3. Does the grade measure playing strength? (ladder: grades of players of known strength; grade vs. result)
4. Is the reference at least as strong as the game's best bot? (duel: DD-PIMC vs. Profi, duplicate)

## 1. Correctness (unit tests, run in CI)

- **Solver** (`tests/solver.test.ts`): legal-move masks equal the engine's in > 1500 positions; the result equals
  brute-force minimax over the last three tricks; per-card values equal brute force; `moneyAt` equals `settle`.
- **Sampler** (`tests/worlds.test.ts`): the true deal is always consistent; every sampled world keeps the seat's
  own hand, the hand sizes and every known void, and replays legally; Kontra/Re place the called Ace; rejection
  sampling is uniform over the enumerated consistent worlds (χ² at 0.1 %).
- **Grades and posterior** (`tests/lab/eval.test.ts`): every legal card is graded; with few consistent worlds the
  sampled grade converges to the exact average over them; posterior marginals sum to 1, and where the posterior is
  certain, the card really is there.

Speed (one core, M-series laptop, Sauspiel deals): solving a full deal p50 19 ms, p90 199 ms; all opening leads
p50 49 ms. Averaged over all card-play decisions of a deal, one `values()` call takes 10 ms, so a grade with 32
worlds takes about 0.3 s, and grading a whole deal for one seat about 2 s.

## 2. Convergence

40 random card-play decisions (tricks 1–7), graded with 8–64 worlds and compared with a reference grade of 192
worlds (different random streams):

| Worlds | Same best card | Loss of the chosen card, mean / max | Mean error per card |
| ------ | -------------- | ----------------------------------- | ------------------- |
| 8      | 65 %           | 0.85 / 9.9 ¢                        | 6.9 ¢               |
| 16     | 75 %           | 0.38 / 8.9 ¢                        | 4.4 ¢               |
| **32** | 78 %           | **0.13 / 1.6 ¢**                    | 3.1 ¢               |
| 64     | 88 %           | 0.21 / 7.0 ¢                        | 2.7 ¢               |

From 32 worlds on, when the grade disagrees with the reference about the best card, the two cards are practically
equal (0.13 ¢ on average). **32 worlds is the default.** The noise of a single card's value (≈ 3 ¢) is why losses
below ~3 ¢ should be read as "equal" and the paper reports losses aggregated over many decisions.

## 3. Does the grade measure strength?

**Ladder.** 40 deals; one seat (rotating) played by a player of known strength, the other three by Profi; every
decision of that seat graded (32 worlds for cards, 16 for bids).

| Player                                      | Card-play loss, mean ¢ | Decisions with loss > 12 ¢ | Money per deal ¢ |
| ------------------------------------------- | ---------------------- | -------------------------- | ---------------- |
| Profi (PIMC, heuristic rollouts)            | **0.91**               | 0.9 %                      | −11.2            |
| Stammtisch (heuristics)                     | 2.97                   | 2.8 %                      | −15.8            |
| Random card play                            | 3.73                   | 5.3 %                      | −25.5            |
| Anfänger (weak heuristics, aggressive bids) | 5.81                   | 5.5 %                      | −29.0            |

The order matches the known strengths, with one twist: Anfänger loses more per decision than random card play,
because it also _bids_ aggressively and so plays more Solos, where every mistake costs five times as much. Losses
are in money, so they scale with the stakes of the game being played; the paper must compare agents on the same
deals (duplicate) or normalise by game type.

**Grade vs. result.** Over all 160 seat-deals, a deal's total loss correlates with the money won at r = −0.44; on
the same deal, the difference in total loss between two players predicts the difference in money at r = −0.31
(240 pairs). Card luck dominates single deals, as expected; the grade removes most of it.

**Bids** are graded as the expected money of playing the game as declarer against double-dummy defence (passing =
0). This is a known optimistic bias – the declarer sees the defenders' cards in every world – and it shows: the
aggressive Anfänger gets the _lowest_ bid loss (2.69 ¢ vs. 3.25 ¢). **Bid grades are not usable as a quality
measure in their current form.** Paper 1 reports bidding through outcomes (games announced and won, by type)
instead, until a bid grade is validated (e.g. against PIMC-with-hidden-cards rollouts).

## 4. DD-PIMC vs. Profi (duplicate)

400 deals; the same seat played once by Profi and once by DD-PIMC card play (32 worlds), identical bids and
opponents (Profi).

|                | Money per deal ¢                         |
| -------------- | ---------------------------------------- |
| Profi          | 2.3                                      |
| DD-PIMC        | 3.2                                      |
| **Difference** | **+0.9 ± 2.7** (150 of 400 deals differ) |

**DD-PIMC is not measurably stronger than Profi.** The acceptance criterion in the plan ("DD-PIMC must clearly beat
Profi") is **not met**. The 95 % interval is −4 to +6 ¢ per deal.
Two readings:

- Profi is already a PIMC player (with heuristic rollouts), and both mostly agree – Profi's mean loss under the
  DD-PIMC grade is under 1 ¢. The paired difference has a standard deviation of 54 ¢
  per deal, so a few cents of card play is not visible in 400 deals.
- Strategy fusion: DD-PIMC assumes everybody can see all cards from the next move on. That over-values plays that
  "keep options open" for the defenders and under-values information hiding.

What this means for the paper: the grade is a **consistent, low-noise measure of agreement with a strong PIMC
player**, which ranks known players correctly and predicts results – but it is not evidence of optimal play, and
"loss" must be read as "distance to a strong reference", never "distance to optimal". This wording goes into the
paper. A stronger reference (more worlds, or an α-μ / information-set search on top of the solver) is possible
future work. It does not block RQ1–RQ3: the grade separates the spike's models clearly, from Profi's level to five
times its loss (§5).

## 5. The spike, re-graded

The 20 spike deals of each finished model run (`docs/lab/spike-report.md`), graded from the logs alone – no new
API calls. Card-play decisions with a real choice; the reference row is Profi in the model's seat on the same deals.

| Agent                         | Decisions | Card-play loss, mean ± se ¢ | Loss > 12 ¢ | Tricks 1–3 | Tricks 6–8 | Money per deal ¢ |
| ----------------------------- | --------- | --------------------------- | ----------- | ---------- | ---------- | ---------------- |
| Profi (reference)             | 95        | 0.67 ± 0.14                 | 0 %         | 0.76       | 0.12       | −10.0            |
| GPT-6.2 Sol                   | 104       | 0.78 ± 0.21                 | 1.0 %       | 1.20       | 0.09       | −27.5            |
| DeepSeek V4.1 Flash           | 103       | 1.89 ± 0.61                 | 2.9 %       | 4.08       | 0.23       | −61.5            |
| Haiku 5.5                     | 101       | 2.84 ± 1.19                 | 2.0 %       | 4.03       | 0.15       | −47.0            |
| Qwen4 35B (reasoning low)     | 107       | 4.49 ± 1.11                 | 10.3 %      | 6.17       | 3.36       | −107.0           |
| Qwen4 35B (default reasoning) | 107       | 2.81 ± 0.63                 | 6.5 %       | 4.75       | 1.34       | −27.0            |

What the grade adds to the spike's money numbers:

- **Card play and bidding separate.** GPT-6.2 plays its cards about as well as Profi (0.78 vs. 0.67 ¢), yet loses
  17.5 ¢ more per deal: the difference comes from its bids (the self-announced Solos and Wenz the spike found), not
  from card play. Money alone cannot show this.
- **Where models go wrong.** The weaker models lose almost all of it in the first three tricks; the endgame, where
  little is hidden, is nearly clean – except for Qwen at low reasoning effort, which still loses 3.4 ¢ per decision
  late in the deal.
- **Noise.** With ~100 decisions per agent the standard errors are 0.2–1.2 ¢; the ranking is clear at the extremes
  and uncertain between DeepSeek and Haiku. The pilot's power analysis uses these variances.

- **Reasoning effort shows in card play.** The same Qwen model loses 2.81 ¢ per decision at default reasoning and
  4.49 ¢ at low effort, and its late-game mistakes drop from 3.4 to 1.3 ¢.

## Limits

- Uniform posterior over consistent worlds: what other players' choices reveal beyond the rules is ignored. This
  is the definition of the "honest posterior" for belief probes, not a model of the opponents.
- Strategy fusion (above).
- Bid grades are biased towards bidding (above) and are not used as a quality measure yet.
- Games without card play against a partner of choice (Ramsch, Bettel) are not supported; the lab's rule set
  excludes them.
