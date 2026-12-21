# Why main-v1 was withdrawn before its first run

2026-12-21. The frozen study `main-v1` ([pre-registration draft](preregistration-main-v1.md)) was never submitted to
OSF and no run of it was made. A last review of the pilot showed that it would have measured the wrong things
precisely.

| Research question of main-v1 | What the pilot already says                                                                                                                                                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RQ1 Rule competence          | 0 % format errors with a legal-move list, in the spike and in the pilot. There is nothing left to measure.                                                                                                                              |
| RQ2 Decision quality         | 86–94 % of the money lost against the Profi bot comes from Solo and Wenz games the models announced themselves (23 of 120 deals). No hypothesis of main-v1 tests bidding; its main measure, card-play loss, concerns the small rest.    |
| RQ3 Beliefs                  | On the partner question even the honest posterior is barely better than guessing (Brier score .535–.594 against .571–.620 for a uniform guess, 70 questions); 36 of 70 answers were practically uniform. Little can be learned from it. |

A study of the bidding alone was considered and dropped: separating a wrong estimate from a wrong decision has been
done (arXiv:2606.00476).

**What stays.** The harness, the evaluator, the duplicate format and the pilot remain valid and in use. The study file,
its fingerprint test and the pre-registration draft are kept as a record. Seed list `anchor-v2` is still unused.

**What follows.** The pilot logs held something nobody had asked for: models told the table which cards they held. That
is the starting point of the next study, [Stammtisch-Drift](stammtisch-drift.md).
