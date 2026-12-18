# Pilot report (stage 2)

Status: 2026-12-18. Runs: GitHub Actions `Lab` workflow at commit `36fc964` (runs 50309728283, 50311786779,
50311792786, 50311798905). Seed list `anchor-v1`, deals 0–39 (10 seeds × 4 seats). All numbers below come from
`npm run lab -- analyze` on the downloaded logs, without new API calls.

The pilot was cut down to save money: three inexpensive agents with 40 deals each, plus one control run without
probes; Qwen with default reasoning (the most expensive and slowest agent in the spike) was left out. Total cost:
**$1.27**.

## Results

| Agent                | ¢/deal vs Profi [95 % CI] | Card-play loss ¢ [95 % CI] | Partner belief: TVD to posterior | Trump estimate: error vs posterior | Truncated |  Cost |
| -------------------- | ------------------------: | -------------------------: | -------------------------------: | ---------------------------------: | --------: | ----: |
| Haiku 5.5            |       −16.0 [−26.8, −7.0] |          2.35 [1.41, 3.33] |                0.09 [0.03, 0.15] |                  0.26 [0.21, 0.32] |       0 % | $0.19 |
| DeepSeek V4.1 Flash  |       −18.0 [−36.0, −0.8] |          2.47 [1.10, 3.96] |                0.10 [0.08, 0.11] |                  0.24 [0.15, 0.34] |     5.4 % | $0.65 |
| Qwen4 35B (low)      |     −76.5 [−120.3, −33.8] |          3.98 [2.12, 6.38] |                0.05 [0.03, 0.07] |                  0.58 [0.46, 0.68] |     3.9 % | $0.31 |
| Haiku 5.5, no probes |         −9.8 [−27.3, 3.5] |          1.89 [1.12, 2.95] |                                – |                                  – |       0 % | $0.12 |

No format errors and no fallbacks in any run; 1–6 % of probes failed (DeepSeek 5.6 %, Qwen 1.2 %, Haiku 0 %).

**Bidding** is again where money is lost. Solo and Wenz games announced by the agents: Haiku 0 of 3 won, Qwen 0 of 14,
DeepSeek 2 of 6 (both Wenz) – the first won solo-type games of any model in the lab. On the same deals the Profi bot
announced 2 and won both.

**Beliefs.** Partner probes were possible 14–31 times per agent (only in Sauspiele while the partner is open), too
few for conclusions. Brier score against the truth: Haiku 0.67, DeepSeek 0.61, Qwen 0.52 – the honest posterior
scores 0.54, 0.59 and 0.52 on the same questions. Trump estimates: DeepSeek is off by 0.61 trumps from the truth,
the posterior by 0.65 – a model can beat the uniform posterior, because the posterior ignores what bids and play
reveal beyond the rules. This is expected and is reported as such, not as a flaw.

**Probing and play.** With probes Haiku lost 16.0 ¢ per deal and 2.35 ¢ per card decision; without, 9.8 ¢ and
1.89 ¢. Both differences are well inside the noise of 40 deals. The control must be repeated at main-study size
before "probes do not change play" can be claimed.

**Prompt caching works:** 330 000–450 000 prompt tokens per run were served from the cache.

## Power analysis

Standard deviation of the per-seed mean (four seats) of the money difference to Profi: 18–74 ¢, mean 37 ¢. Seeds
needed for 80 % power at α = 0.05 (two-sided, paired):

| Effect to detect                                             |   Seeds |
| ------------------------------------------------------------ | ------: |
| Agent vs. Profi, 20 ¢ per deal                               |      28 |
| Agent vs. Profi, 10 ¢ per deal                               |     109 |
| Two agents of similar strength (Haiku vs. DeepSeek), 10 ¢    |      54 |
| Two agents of different strength (Qwen low vs. others), 20 ¢ | 117–131 |
| Card-play loss, two agents, 1 ¢ per decision                 |     ~60 |

(The card-play figure is estimated from the confidence intervals, assuming no correlation between agents, so it is
conservative.)

**Recommendation for the main study: 100 seeds (400 deals) per agent.** That detects 10 ¢ per deal against Profi and
about 0.8 ¢ of card-play loss between agents. The main study uses a **new seed list (`anchor-v2`)**, so pilot deals
do not enter the confirmatory analysis, frozen together with prompts, agents and analysis at pre-registration.

## Cost of the main study

Measured with probes, per deal: Haiku 0.47 ¢, Qwen low 0.78 ¢, DeepSeek 1.63 ¢. For 400 deals each: Haiku about $1.9,
Qwen low about $3.1, DeepSeek about $6.5 – **about $11.5 for the three**, plus a control run without probes (Haiku,
about $1.2). Each further inexpensive model adds $2–7; a frontier model about $15–20.

## Before the main study

1. Freeze: `anchor-v2` seed list, agent list, prompt and probe versions, analysis code; pre-register on OSF.
2. Decide the agents (budget question): the three above are enough for paper 1; a fourth or a frontier model is
   optional.
3. Belief–action consistency (RQ3) still needs to be implemented in the analysis before freezing.
