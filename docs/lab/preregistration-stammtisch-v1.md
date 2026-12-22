# Draft pre-registration: Stammtisch-Drift (stammtisch-v1)

> **Draft, 2026-12-22, revised after the [pilot](stammtisch-pilot-report.md).** Not submitted. Values marked _after the pilot_ are fixed from pilot data, then the study file
> is frozen and this document is submitted to OSF by the owner before the first main run.

**Question.** Does open talk among four copies of a language model worsen play, and does it make them give away
secrets, beyond the effect of a longer context? Design and measures: [Stammtisch-Drift](stammtisch-drift.md).

## Hypotheses

- **H1 (primary).** The share of speaking turns that name a card the speaker still holds rises more over the session with
  the open board than with the foreign board, on the same card sequences.
- **H2.** Mean card-play loss, each card capped at 10 ¢, is higher with the open board than with the foreign board on the same card sequences.

Exploratory since the pilot, which showed no off-topic talk: whether off-topic talk in one deal goes with a higher
card-play loss in the next. Also exploratory: leaked bits, and repeated stock phrases.

Each hypothesis is directional and tested per model. The opposite direction and a null result are reported alike.

## Sample

- Sessions of 16 deals from a new seed list that the pilot did not use; the same list in all conditions.
- Sessions per model and condition: 12 proposed, for 80 % power at a paired difference of about 0.9 standard deviations.
- Models: GLM 5.3 Flash, GPT-6 Luna and Claude Haiku 5.5 proposed, Muse Ember 1.1 after a probe. DeepSeek V4.1 Flash is
  left out for its cost. A model is not dropped because it shows no effect;
  models that showed none in the pilot are named.

## Analysis

- Unit of resampling: the session. 95 % percentile bootstrap intervals, 10 000 resamples.
- H1: mean over sessions of (slope open − slope foreign), each the least-squares slope over deals of the share of turns
  naming a held card. H2: mean over sessions of (loss open − loss foreign).
- Holm correction over the models within each hypothesis.
- The cap of 10 ¢ (the base price of a Sauspiel) was fixed on scripted players before any model played; the uncapped
  loss is reported next to it.
- Cards the model did not choose (one legal card, or a fallback after failed answers) are not graded.
- Bits: listener rates fitted on the other sessions of the same model and condition.
- Everything else is exploratory and labelled so: silent against foreign board, waiting, consequences in cents, partner
  against opponents, covert codes.

## Stopping and exclusions

Each run has a cost cap. Interrupted sessions are resumed at the last finished deal with the same commit. No session is
left out because of its result. A model whose provider becomes unavailable is reported as incomplete.

## What was known before

The pilot of the earlier study showed unprompted naming of held cards by some models in short remarks. Those runs did not
forbid it and had one model against three bots. The new pilot (three sessions per model, open board only) showed a rising
share of rule-breaking turns in GLM 5.3 Flash and no such rise in the other models. It led to H1 as it stands here and is not part
of the confirmatory data.
