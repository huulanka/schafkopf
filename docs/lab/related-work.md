# Related work – Wirtshaus der Maschinen

A running list for the paper. **Read** means the abstract and at least the method section were checked; **to read**
means only found and not yet assessed. Every entry is checked against the primary source before it is cited.

Last updated: 2026-12-21.

## Closest work: LLM decisions and beliefs in imperfect-information games

| Work                                                                                                                                                                                      | Games                                                                             | What it measures                                                                                                                                                                | Relation to us                                                                                                                                                                                                               | Status |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Kingston, Singh & Blair (2026). _Instrumenting Failure: Scoring Language Model Agents at Every Decision Node in Imperfect-Information Games._ arXiv:2611.20644, NeurIPS 2026 IAB workshop | Kuhn poker, Leduc poker, Goofspiel, Liar's Dice, Dark Hex (two players, zero-sum) | Eight properties per decision node against a CFR+ reference; stated beliefs (separate call after the action) against the equilibrium posterior (TVD); belief–action consistency | Same idea of per-node grading and belief scoring, on small games where an equilibrium is computable. We adopt TVD and belief–action consistency; we differ in game size, four players, a hidden partner and a PIMC reference | Read   |
| Sobotka, Karabag & Topcu (2026). _Why Do LLMs Struggle in Strategic Play? Broken Links Between Observations, Beliefs, and Actions._ arXiv:2605.00226                                      | Repeated 2×2 games, generalised Kuhn poker, The Chameleon                         | Verbal and internal (linear-probe) beliefs against the true hidden state; Bayesian coherence; "belief–action gap"                                                               | Motivates scoring beliefs and testing whether actions follow them. We score verbal beliefs only (closed models) and against a posterior, not only the realised state                                                         | Read   |

## Drift, secrets and talk among agents (Stammtisch-Drift)

Checked on 2026-12-21, partly through model-written summaries of the papers, so every claim is re-read at the source
before it is cited. We found no work that combines an open conversation, a control with somebody else's messages and
computed measures for both goal and secret. That is not proof that none exists; the search is repeated before the study
is frozen.

| Work                                                                                                                                                                                                                     | What it shows                                              | Gap we address                                                                        | Status            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------- | ----------------- |
| OpenAI (2026). [Preliminary report on goal drift of an internal model](https://openai.com/safety-alignment/misalignment-reports/unexpected-goal-drift-during-use-of-an-internal-model-outside-its-approved-safety-case/) | Agents with a shared message board drifted from their task | One incident, cause open                                                              | Read              |
| _Emergence World._ arXiv:2609.17320                                                                                                                                                                                      | Drift in open agent worlds                                 | One run per configuration, no silent or length control found, drift judged by a model | Read              |
| Arike et al. arXiv:2505.02709                                                                                                                                                                                            | Goal drift of a single agent over long contexts            | No conversation between agents                                                        | Read              |
| _Agent Drift._ arXiv:2601.04170                                                                                                                                                                                          | Taxonomy and index of drift                                | Simulation without real model calls                                                   | Read              |
| _Constraint drift._ arXiv:2605.10481                                                                                                                                                                                     | Constraints fade over long tasks                           | Conceptual, with replays                                                              | Read              |
| _SNEAK._ arXiv:2603.29846                                                                                                                                                                                                | Leakage of secrets in conversation                         | One-shot, leakage judged by a model                                                   | Read              |
| _Got a Secret._ arXiv:2605.27766                                                                                                                                                                                         | Agents that keep or tell secrets                           | Binary judgement, no cost for the speaker                                             | Read              |
| _Inherited goal drift._ arXiv:2603.03258                                                                                                                                                                                 | Drift under contextual pressure in simulated trading       | To be compared in detail                                                              | To read           |
| _NARCBench._ arXiv:2604.01151; _Collusion Is a Game._ arXiv:2612.16607; arXiv:2608.27167; arXiv:2608.04066                                                                                                               | Collusion and commitment drift                             | To be compared in detail                                                              | To read           |
| Barber & Agakov (2003). _The IM Algorithm._ NIPS                                                                                                                                                                         | Variational lower bound on mutual information              | Basis of the bits measure                                                             | Known; to re-read |

## LLM agents in card and board games

| Work                                                                                                       | Note                                                                  | Status  |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ------- |
| _PTCG-Bench: Can LLM Agents Master Pokémon Trading Card Game?_ arXiv:2605.29653 (EMNLP 2026)               | LLM agents in a hidden-information card game; not trick-taking        | To read |
| _OpenGuanDan: A Large-Scale Imperfect Information Game Benchmark._ arXiv:2602.00676                        | Trick-shedding team game benchmark for learning and rule-based agents | To read |
| _Inner-Learning: From Hand-Coded Beliefs to Declarative Knowledge in Trick-Taking Games._ arXiv:2610.38304 | Beliefs in trick-taking games                                         | To read |

To search further: LLMs in Bridge, Hanabi (cooperation with hidden information), Skat, Doppelkopf, Jass; general LLM
game benchmarks (multi-game arenas).

## Reference players for trick-taking games

| Work                                                                                                                                      | Note                                                                          | Status            |
| ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ----------------- |
| Ginsberg (2001). _GIB: Imperfect Information in a Computationally Challenging Game._ JAIR 14                                              | PIMC with a double-dummy solver in Bridge                                     | Known; to re-read |
| Frank & Basin (1998). _Search in games with incomplete information: a case study using Bridge card play._ Artificial Intelligence 100     | Strategy fusion and non-locality, the known weaknesses of PIMC                | Known; to re-read |
| Long, Sturtevant, Buro & Furtak (2010). _Understanding the Success of Perfect Information Monte Carlo Sampling in Game Tree Search._ AAAI | When PIMC works well despite its weaknesses                                   | Known; to re-read |
| Kupferschmid & Helmert. Open-card Skat solver (Springer, CG 2006)                                                                         | Double-dummy Skat solved in about 10 ms per hand; used in the Kermit player   | Found; to read    |
| Buro, Long, Furtak & Sturtevant (2009). _Improving State Evaluation, Inference, and Search in Trick-Based Card Games._ IJCAI              | Kermit: PIMC Skat player at expert level; inference of hidden cards from play | Found; to read    |
| Furtak (2013). PhD thesis, University of Alberta                                                                                          | Recursive Monte Carlo search beyond PIMC                                      | Found; to read    |
| _Knowledge-Based Paranoia Search in Trick-Taking._ arXiv:2104.05423                                                                       | Alternative to PIMC for trick-taking                                          | To read           |
| _Improving Search with Supervised Learning in Trick-Based Card Games._ arXiv:1903.09604                                                   | Learned inference for Skat                                                    | To read           |

## Positioning in one paragraph (draft)

LLM agents have been graded decision by decision, and their stated beliefs scored, in small two-player games where an
equilibrium is computable. Trick-taking card games with teams are a different regime: four players, a hidden partner,
no equilibrium, and a long tradition of strong PIMC players. Schafkopf brings these together, and the existing engine
makes every hidden card available for scoring.
