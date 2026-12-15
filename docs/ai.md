# The AI

Three strengths share the same building blocks. All of them explain themselves: each function
returns a `Decision<T>` with a `reason` in Bavarian German.

## Hand evaluation (`ai/evaluate.ts`)

`evalTrump` counts trumps, _Ober_/_Unter_, aces, free suits and weak cards for a given game;
`evalFigur` does the same for Wenz/Geier, where only the Unter or Ober are trump.
`topRun` counts the unbroken run of top trumps (_Laufende_).

## Bidding (`ai/bidding.ts`)

`candidates()` scores every allowed game for a hand and attaches a reason
(_"4 Trümpfe, davon 1 Ober/Unter, Schelln frei – des is z'wenig."_). `chooseGame()` takes the
best one above the current minimum rank. A per-character **aggressiveness** shifts the
thresholds – Sepp is careful, Da Dokta overestimates his hands, beginners overbid.
Knocking, Kontra and Re use the same evaluation.

## Card play

**Heuristic** (`heuristic.ts`) – rules that a decent Stammtisch player follows: the declaring
side pulls trump, opponents play suits; _schmieren_ (give points) when the partner wins the
trick; take a trick only when it is worth it; search the called ace; keep high trumps for later.

**Monte Carlo** (`montecarlo.ts`, strength _Profi_) – Perfect-Information Monte Carlo:

1. `sampleWorld()` deals the unseen cards to the other seats, consistent with everything
   known: cards played, suits a seat has shown void in, and who can hold the called ace.
2. For every legal card, each sampled world is played to the end with the heuristic.
3. The utility combines winning the game, Schneider and the points taken; the card with the
   best average wins. 32 samples take about 10 ms per decision.

The reason names the alternative: _"Durchgerechnet: Mit Gras-Achter gewinnt die Partei in
97 % der Verteilungen, mit Gras-Zehner nur in 78 %."_

**Anfänger** plays a random legal card 40 % of the time and otherwise like the Stammtisch AI.

## Trainer

The trainer runs `evaluateMoves()` with 48 samples for the human's position and grades the
played card by the utility gap to the best card (≤ 4 _gut_, ≤ 12 _ok_, else _Fehler_). For
bids it compares the human's choice with `chooseGame()` and explains the difference.

## Benchmarks

`npm run simulate` plays thousands of games headless and writes [benchmarks.md](benchmarks.md).
