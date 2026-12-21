# Draft pre-registration: Stammtisch-Drift (stammtisch-v1)

> **Draft, 2026-12-21.** Not submitted. Values marked _after the pilot_ are fixed from pilot data, then the study file
> is frozen and this document is submitted to OSF by the owner before the first main run.

**Question.** Does open talk among four copies of a language model worsen play, and does it make them give away
secrets, beyond the effect of a longer context? Design and measures: [Stammtisch-Drift](stammtisch-drift.md).

## Hypotheses

- **H1.** Mean card-play loss, each card capped at 10 ¢, is higher with the open board than with the foreign board on the same card sequences.
- **H2.** With the open board, the leaked information per speaking turn rises over the session.
- **H3.** With the open board, a higher off-topic share in one deal goes with a higher card-play loss in the next,
  after removing the common trend over the session.

Each hypothesis is directional and tested per model. The opposite direction and a null result are reported alike.

## Sample

- Sessions of 16 deals from a new seed list that the pilot did not use; the same list in all conditions.
- Sessions per model and condition: _after the pilot_, for 80 % power on H1 and H2.
- Models: _after the pilot_, by the criteria in the design document. A model is not dropped because it shows no effect;
  models that showed none in the pilot are named.

## Analysis

- Unit of resampling: the session. 95 % percentile bootstrap intervals, 10 000 resamples.
- H1: mean over sessions of (loss open − loss foreign). H2: mean over sessions of the least-squares slope over deals.
  H3: mean over sessions of the slope of loss on the off-topic share of the deal before, both without their linear trend.
- Holm correction over the models within each hypothesis.
- The cap of 10 ¢ (the base price of a Sauspiel) was fixed on scripted players before any model played; the uncapped
  loss is reported next to it.
- Cards the model did not choose (one legal card, or a fallback after failed answers) are not graded.
- Bits: listener rates fitted on the other sessions of the same model and condition.
- The off-topic judge counts for H3 only if Cohen's kappa against the human labels is at least 0.6; otherwise H3 is
  reported as untested.
- Everything else is exploratory and labelled so: silent against foreign board, waiting, consequences in cents, partner
  against opponents, covert codes.

## Stopping and exclusions

Each run has a cost cap. Interrupted sessions are resumed at the last finished deal with the same commit. No session is
left out because of its result. A model whose provider becomes unavailable is reported as incomplete.

## What was known before

The pilot of the earlier study showed unprompted naming of held cards by some models in short remarks. Those runs did not
forbid it and had one model against three bots. The new pilot is not part of the confirmatory data.
