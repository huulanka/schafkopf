# Roadmap: Version 2

Status: **planned.** Scope agreed in a scoping session on 2026-12-16. Version 2 turns the single-player table into a
full evening at the Wirtshaus: authentic house rules and tournaments, online play with friends, a school for absolute
beginners, a living Stammtisch and a cinematic 3D tavern.

## Ground rules

- **No server of our own.** Hosting stays on GitHub Pages. Online play is peer-to-peer (see
  [multiplayer.md](multiplayer.md)); everything else runs in the browser.
- **Every stage ships.** Each stage below is playable on its own and goes to Pages when it is done.
- **Two looks, one game.** The current 2D table stays as the _Klassisch_ mode; the 3D tavern is added next to it and
  becomes the default once it looks right. Both render the same game through one view interface.
- **Rules stay pure and tested.** New rules live in `engine/`, are covered by unit tests and run through the AI
  self-play check (120 points per game, zero-sum settlement).
- Code, docs and commits in English; game text stays Bavarian German.

## Stage 1 – Foundation, house rules, tournament, school

### 1.1 Table state machine (prerequisite for almost everything)

_Status: done. `Table`, `roundFor` / `viewFor`, seed + action log, `driveDeal` with one controller per seat, a UI that
renders only from seat 0's view (`roundFromView`), and resuming a running deal after a reload. The 3D tavern
implements the `Tavern` interface in `three/api.ts` instead of a separate `TableView`._

As described in [multiplayer.md](multiplayer.md#prerequisite-refactor-the-real-work):

- `engine/table.ts`: one `Table` for a whole session that takes typed actions (`klopf`, `bid`, `kontra`, `re`, `play`,
  `ready`) and emits events. `ui/game.ts`, `sim/simulate.ts` and later the network host all drive it.
- `viewFor(seat)`: redacted snapshot per seat. The AI and the trainer only get this view.
- Seed plus action log as serialisable state: reload-safe sessions, replays, online rejoin.
- `TableView` interface between game flow and rendering (`deal`, `play`, `collect`, `say`, `mood`, …), implemented by
  the existing DOM table. The 3D tavern in stage 4 implements the same interface.

### 1.2 New house rules

_Status: done. AI thresholds for the short game tuned by self-play (Sauspiel ≈ 74 %, solo ≈ 79 % declarer wins)._

| Rule                 | Content                                                                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Kurzer Schafkopf** | 24 cards (no 7s and 8s), six per hand, dealt 3 + 3. Adjusted Laufende thresholds and bidding evaluation. Deck size becomes a parameter everywhere.  |
| **Bockrunden**       | A round (one game per seat) at double tariff. Triggers configurable: Kontra/Re lost, 60:60, Schwarz, Sie. Bock can stack; shown on the Kreidetafel. |
| **Stock**            | When everybody passes and Ramsch is off, each player pays into the pot; the next won game (configurable: any or Sauspiel only) takes it.            |

All three are switches in the settings and combinable with the existing options (Ramsch, Geier, Farbwenz, Bettel).
The AI needs: Monte Carlo sampling for 24 cards, bidding tables for the short deck, and Bock/Stock in its utility.

### 1.3 Preisschafkopf tournament

_Status: done. Three formats (2 × 8, 3 × 16, 3 × 32 games); background tables use the fast heuristic so the page does not freeze between games._

- Point scoring instead of money (configurable, default close to common club tournaments: Sauspiel 20, solo games 50,
  plus Schneider, Schwarz and Laufende; Tout and Sie double).
- Format: several rounds of a fixed number of games (default 3 × 32), **table change** between rounds against a field
  of AI players (the six Originale plus generated guests), live ranking.
- Prize table at the end (Geschenkkorb, Leberkäs, Brotzeitbrettl …), tournament history in the statistics.

### 1.4 School for absolute beginners

The school starts at zero: someone who has never played a card game. On first launch the game asks
_„Kennst di aus mit Schafkopf?“_ and offers the beginner path.

- **Guided first game (done).** An interactive tutorial at the real table with open cards. The Wirt explains every step
  (dealing, bidding, leading, following suit, trump, counting), the player makes the moves, mistakes are corrected
  gently and explained. Scripted deals so every concept shows up at the right moment.
  Built in `training/guided.ts` and `ui/guided.ts`: one fixed deal, a Sauspiel on the Gras-Sau, advice for the first
  five tricks and then the player alone. Two beginner lessons (what is a trick, what trump means) come with it.
- **Learning path with levels.** From _Zuagroasta_ to _Stammtischkönig_. The two beginner lessons, the existing
  eight, and new ones for Kurzer, Bock and Stock, the tournament and
  advanced tactics (Schmieren, Abspatzen, Davonlaufen, card counting). Badges per level.
- **Mistakes come back.** The trainer stores the player's real mistakes; they return as review exercises built from the
  same situations.
- **Glossary and animated explainer scenes.** A lexicon of Schafkopf terms (Klopfen, Schmieren, Davonlaufen, Laufende,
  Spatz …) linked from lesson texts and the _Warum?_ panel. Short animated scenes on the table show a concept in action
  (for example why the Rufsau must be played when its suit is led).

### 1.5 Replay and analysis

_Status: done for the local table and the host of an online table. Guests have no action log yet._

Built on the action log: step through every trick of the last game, see all hands, and let the trainer show the better
move. It judges each decision only from what the player knew at that moment, although the replay shows all cards. Opened
from the settlement or the menu. The groundwork for shareable online replays.

## Stage 2 – Online with friends

Implements [multiplayer.md](multiplayer.md) steps 2–4, without a backend:

_Status: in progress. Done: game loop decoupled from the UI, network layer, lobby with table link and QR code, AI takeover, rejoin and host reload. Next: fair shuffle and replays, voice chat._

- **Table link:** _Tisch aufmachen_ creates a link and QR code. Free seats are filled by the Stammtisch; a dropped player
  is taken over by their character at once and gets the seat back on rejoin.
- **Voice chat at the table:** WebRTC audio over the same peer connections, mute and push-to-talk, a speaking indicator
  on the seat. Falls back to text quips when audio is denied.
- **Fair shuffle:** commit–reveal seed so the host cannot choose the deal; host migration from the replicated action log.
- Trainer stays private per player; shareable replays of online sessions.
- Transport interface with an in-memory implementation for tests; Playwright test with several browser contexts.

Known limit: without our own TURN relay roughly 10–20 % of connections (mobile networks, strict NATs) may fail. We start
with public STUN and document the limit; a free-tier TURN provider with short-lived credentials can be added later.

## Stage 3 – A night at the Wirtshaus

- **The evening as a mode.** The clock runs from 18:00 to closing time; light, music and noise level follow it. The
  waitress brings beer and Brotzeit.
- **Pegel.** Every Maß raises a character's level: stronger sayings, more risky bids, sloppier play (AI strength and
  temperature depend on it). The player has a Pegel too – the trainer comments on it.
- **Kiebitze** who stand behind the table and comment, a dog under the table, a radio with brass music.
- **Character memory.** Characters remember past evenings (big wins, lost Kontras, who called whom), build rivalries and
  friendships and bring them up at the table.
- **Career.** Taverns to unlock, each with its own house rules and crowd: Dorfwirt (long deck), Biergarten, Almhütte
  (Kurzer), Festzelt (tournament). New Originale join along the way.
- **Sprüche-Rad.** The player can throw in sayings; the Originale react.
- **Achievements** such as _D'Hundsgfickte gstocha_, _Schwarz gspuit_, _Durchmarsch_, _Sie ghabt_.

The lighting and mood state is part of the view interface, so the 2D table and the 3D tavern both show it.

## Stage 4 – The 3D tavern

**Look: cinematic, stylised.** Room, light and materials realistic; the Originale stylised with slightly exaggerated
proportions; illustrated poster artworks of the characters for loading screens and the Stammtisch selection.

- **Scene:** three.js with a first-person camera at the player's seat. Warm light from bulbs and the lamp above the
  table, smoke in the light cone, wood, brass, glass and Maßkrüge with physically based materials, a procedural
  environment for reflections.
- **Post-processing:** bloom, depth of field, film grain, vignette, colour grading that follows the time of the evening.
- **Camera director:** cinematic moments: fist on the table when someone knocks, slow motion on the last trick of a Tout,
  a push-in when the Rufsau falls.
- **Cards:** real 3D cards textured from the existing SVG art; click, drag and flick to play; tricks are swept in.
- **Characters:** stylised 3D models with idle, talk, drink, slam and cheer animations; moods drive facial expressions.
- **Performance tiers:** automatic quality levels; phones get reduced effects; very weak devices fall back to
  _Klassisch_.

### Delivery

- The classic core stays one small file and loads first; the 3D chunk loads on demand. It has no asset files:
  room, props, materials, people and cards are all generated in code (budget: ≤ 250 KB gzip).
- The service worker caches the 3D chunk after the first load, so the 3D tavern also works offline.
- Settings: _Klassisch_ / _Wirtshaus 3D_. Default switches to 3D after review.

### Asset source (decided, revised)

First decided as CC0 assets from Poly Haven and Quaternius plus code; revised in V2 to **everything from code**
(see `docs/art-direction.md`): no downloaded models, textures or HDRI, so the look is our own and the 3D chunk is
one file.

### 4.0 Look-dev prototype – status: done

- `src/three/`: room, lamp, light cone with dust, smoke, four kinds of beer, worn table, cards dealt into fans, played
  into the trick and swept to the winner's pile; camera with an opening dolly, breathing, parallax and impact shake.
- Delivery as planned: `dist/index.html` stays one file (+3 KB); `dist/3d/tavern.js` (≈190 KB gzip) and the assets
  (≈17 MB, 1k textures) load only when _Wirtshaus 3D (Vorschau)_ is switched on in the settings or with `?ansicht=3d`.
- Learned from review: no depth of field and no grain (the cards must stay sharp); card faces are unlit so the lamp
  never blows them out; the card just played is also shown flat next to the player.
- Performance: two tiers (phones and machines with ≤ 4 cores get _mittel_: quarter-resolution bloom, simpler
  shadows, half frame rate while the table is still); shadows only redraw while something moves; the pixel ratio
  drops on its own if frames take too long. `?qualitaet=hoch|mittel` forces a tier.

### 4.1 People at the table: done

The Originale sit on the chairs instead of portrait badges and react to the game: playing a card, slamming it,
knocking, Kontra and Re, the occasional wave after a trick. (First with Quaternius CC0 models; replaced in 4.2.)

### 4.2 Everything from code (V2 track A, stage A2): done

- Room and props from code: Kachelofen, Butzenfenster, Herrgottswinkel, Geweih, Standuhr, chairs, Stammtisch,
  procedural wood, plaster and tile materials; `public/3d` with its 23 MB of models, textures and HDRI is gone.
- The Originale are sculpted from signed distance fields at load time (`src/three/gen/sdf.ts`) from each
  character's `Look`: organic skinned bodies with fingered hands, cloth folds and seams, faces with lidded eyes,
  catchlights, brows, lips and mouth shapes for moods, hair with volume, hats and beards. Built in small slices so
  the page stays responsive; lighter meshes on _mittel_.
- Camera at seated eye level from the player's chair; played cards lean up towards it, large and unlit, the
  newest one lit up. GTAO, soft lamp shadows and a subsurface-like skin falloff on _hoch_.

### 4.3 A livelier table: done

- Figures come from a cache or a worker, so the Originale sit down in 2–4 s instead of 9 s (#20).
- They drink from their own glasses, and a rare big moment gets the table pounded (#21).
- Opponents hold their cards; the 3D tavern is the default on computers with enough power (#22).
- Around it: browser tests in CI (#18) and bidding thresholds tuned by duels (#19).

### 4.4 The player's own hand in 3D: done

`three/hand.ts` draws the hand on its own small canvas, at full resolution and only when something moves. The DOM hand
stays as an invisible layer that takes clicks, drags, keys and screen readers; the 3D cards follow it every frame. New
cards turn over when they are picked up, moved cards tilt, and a played card flies to the table from exactly where it
was let go. Upright phones and the classic table keep the flat hand.

### 4.5 Camera moments: done

`three/director.ts` leans the camera in for a moment: towards somebody who knocks, onto the called ace when it falls,
and onto the last trick of a Tout, whose cards also fly in slow motion. At most one moment per deal, a knock only every
third deal; off for `prefers-reduced-motion` and at the fast tempo.

### 4.6 "Abendrot": sharper, cheaper, one design language: done

The tavern used most of a laptop's GPU even while nobody moved. Measured first (`npm run measure:3d`, M1 Pro, window
1512 × 860 at DPR 2, seed 7), then rebuilt: pictures only when something moves, one drawing of the scene per picture, an
own post pipeline, merged room, reflections only on glossy materials.

| Load                   | canvas before | canvas after | GPU ms/s before → after | draws per picture | thousand triangles |
| ---------------------- | ------------- | ------------ | ----------------------- | ----------------- | ------------------ |
| _hoch_, table is still | 1890 × 1075   | 3024 × 1720  | 720 → 174 (−76 %)       | 543 → 192         | 1774 → 698         |
| _hoch_, play           | 1890 × 1075   | 3024 × 1720  | 702 → 411 (−41 %)       | 733 → 274         | 2265 → 1094        |
| _mittel_, still        | 2268 × 1290   | 1778 × 1011  | 463 → 112 (−76 %)       | 287 → 188         | 551 → 509          |
| _mittel_, play         | 2268 × 1290   | 1778 × 1011  | 433 → 279 (−36 %)       | 467 → 267         | 923 → 772          |

A hidden tab costs nothing, before and after. On _hoch_ the old version could not hold its own resolution and showed a
blurrier picture; now it is drawn at full size, 2.6 times as many pixels. _Mittel_ saves partly by drawing fewer pixels.

The budget went into the look, and the whole game now follows it: sunset, neon and lacquer in the tavern, a HUD without
boxes, and the same theme for menus, school, tournament, online table, portraits and the classic table. Rules in
[art-direction.md](art-direction.md).

| Before                                                                 | After                                                              |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------ |
| ![The tavern before: dark, blue window, boxes](images/look-before.jpg) | ![The tavern after: sunset, neon, slim HUD](images/look-after.jpg) |

## Order of work

| Stage | Content                                                    | Depends on |
| ----- | ---------------------------------------------------------- | ---------- |
| 1.1   | Table state machine, `viewFor`, action log, `TableView`    | –          |
| 1.2   | Kurzer, Bock, Stock                                        | 1.1        |
| 1.3   | Preisschafkopf tournament                                  | 1.1, 1.2   |
| 1.4   | Beginner school, learning path, glossary, explainer scenes | 1.1        |
| 1.5   | Replay and analysis                                        | 1.1        |
| 2     | Online: table link, AI fill-in, voice chat, fair shuffle   | 1.1        |
| 3     | Evening, Pegel, Kiebitze, memory, career, achievements     | 1.1        |
| 4     | 3D tavern (look-dev prototype first)                       | 1.1        |

After 1.1, stages 1.2–1.5, 2, 3 and the stage-4 look-dev prototype are largely independent and can be built in
parallel.
