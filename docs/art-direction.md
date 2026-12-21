# Art direction: the Wirtshaus, made in code

Status: **in force** for the whole game: the 3D tavern, the classic table, cards, portraits, HUD, menus, school,
tournament and online table. Decided on 2026-12-17: one stylised look, _diorama / animated film_, and **every asset
generated in code** – no third-party models, textures or HDRIs. Since 2026-12-21 the light and the whole interface follow
one theme, **"Abendrot"** (sunset). Performance has rules too: see [Performance](#performance).

## The look in one sentence

A Bavarian Wirtsstube at sunset, lit like a film: honey wood under one warm lamp, a magenta-to-orange evening over the
Alps in the window, a ring of neon behind the antlers, lacquer that mirrors both, and figures with big heads and
friendly faces. Over it stands a slim, modern HUD in heavy condensed capitals.

## Palette

All colours live in [`src/three/gen/palette.ts`](../src/three/gen/palette.ts); code takes them from there.

| Group   | Colours                                                                                  | Use                                       |
| ------- | ---------------------------------------------------------------------------------------- | ----------------------------------------- |
| Wood    | `woodDark #3e2414` · `woodMid #6e4226` · `woodLight #a8703f` · `woodPale #c99a62`        | beams, floor · table · panelling · chairs |
| Walls   | `plaster #e6cfa4` · `plasterShade #a8845e`                                               | upper walls, ceiling                      |
| Stove   | `tileGreen #3f6e4c` · `tileGlaze #7fae7c`                                                | Kachelofen                                |
| Metal   | `brass #c9963a` · `iron #2b2523` · `pewter #9a9a94`                                      | lamp, clock · sign, hinges · lids         |
| Accent  | `blue #2f6db5` · `red #a8242f` · `loden #3f6b38` · `linen #efe6d2`                       | Bavaria, the house, Janker, shirts        |
| Light   | `lamp #ffb46a` · `ember #ff7a2a` · `rim #ffa59a` · `bar #ffe3cc`                         | key, stove glow, rim, light from the bar  |
| Evening | `skyHigh #3a2470` · `skyMid #d2407e` · `skyLow #ff8a3a` · `sun #ffd27a` · `neon #ff3d8b` | window, last sun, beam, neon ring         |
| Air     | `fillSky #7d70b8` · `fillGround #6a3f3a` · `fog #2c1420` · `night #0b0604`               | violet ambient fill, haze, background     |

Rules: gold in the light, violet in the shadows, never grey. Magenta comes only from a source one can see (window, neon)
and never covers a whole wall or a face. Red and blue are accents (a ribbon, the coaster), not surfaces.

The interface takes the same evening from the custom properties in [`src/styles/base.css`](../src/styles/base.css):
`--pink #ff3d8b`, `--orange #ff9a3d`, `--gold #ffb45c`, `--creme #fff6ee`, `--matt #d9c4cf`, `--nacht` (plum black).

## Proportions

- **Room and furniture at real scale:** table top at 0.78 m, 1.5 m square; seat height 0.47 m; ceiling 3 m. The
  cards (12 × 19 cm) and the beer (a Maß is 21 cm tall) set the scale the eye checks first.
- **People stylised:** about 5½ heads tall instead of 7½; the head is roughly 1.4× real size, hands 1.25×, shoulders
  slightly narrow. Seated, the eyes are at 1.15–1.2 m, so faces sit just above the lamp's cone.
- **Silhouettes first:** every figure must be recognisable from its outline (hat, hair, beard, collar). Details that
  don't change the silhouette or the face are left out.
- **Rounded, chunky shapes:** bevels on every box (`RoundedBoxGeometry`), lathe profiles with soft curves, no knife
  edges. Small things are made a bit bigger than life so they read at table distance.

## Light

- **Key:** the lamp over the Stammtisch, warm (`lamp`), the only shadow caster. It defines the stage: the table is
  the brightest place, the room falls off into warm darkness.
- **Fill:** a violet-to-brown hemisphere and a weak neutral light from the bar behind the player. Faces and jackets of the
  figures at the sides must stay readable; if they go dark, raise the fill, not the lamp.
- **Accent:** the last sun through the window (a magenta cone aimed at the table, so it leaves its streak on the lacquer
  and does not stain the side walls) with a faint beam in the air, the neon ring, two wall lamps, the ember of the stove.
- **Rim:** a rosy rim term in the shader (`TOON.rimColor`), stronger on surfaces facing up, so heads and mugs stand out
  against the dark room. Off for floors, walls and ceilings.
- **Post:** bloom only on true light sources (lamps, embers, window, neon), tone mapping that leaves colours alone up to
  just below white (Khronos Neutral), violet shadows and gold lights, a little contrast, a soft vignette. No depth of
  field, no grain.

## Materials

The house shading is `toon()` / `stylize()` in [`src/three/gen/stylize.ts`](../src/three/gen/stylize.ts): physically
based materials with a **soft two-band toon ramp** for direct light and the **rosy rim**. Physically based, so brass
shines and glass reflects; toon ramp, so light and shadow form clear shapes.

- Roughness ≥ 0.5 for wood, plaster, cloth and skin; the lacquered table 0.46; brass 0.3–0.45; glass ≥ 0.15 (never mirror-sharp, so highlights
  stay soft and don't sparkle in the bloom).
- Textures are **painterly, not photographic:** big features (planks, grain, tiles, rhombs) are clear; micro noise is
  faint. Normal maps are gentle. Textures are baked at load from noise in code (`src/three/gen/`) at a size that
  depends on the quality tier.
- **Reflections only where one sees them:** metal, glass, tiles and the table (`userData.glossy`). See `reflect()`.
- **Cloth has a weave and a nap:** a mottled wool tone and threads that fade out before they could shimmer, both in the
  shader, so they cost no texture.
- **Cards stay unlit and sharp:** `MeshBasicMaterial` with the SVG art, a slight warm tint, below the bloom
  threshold. The lamp never blows them out.
- Skin is warm and slightly translucent-looking (a peach rim, rosy cheeks), eyes are glossy and big enough to read
  the mood from across the table.

## Interface

One theme for every screen, in [`src/styles/abend.css`](../src/styles/abend.css) (loaded last) on top of the tokens and
buttons in `base.css`.

- **The HUD has no boxes.** Names, money and the game stand on the picture, on soft shadows. Panels (question, advice,
  "Warum?") are `--nacht`, nearly opaque. No `backdrop-filter`: it would blur every picture of the scene again.
- **One glowing thing at a time.** The gradient `--glut` marks the next step (main button, whose turn it is) and nothing
  else; other buttons are plain glass. Letters on it are dark: white on the orange end is hard to read.
- **Type:** Barlow Condensed for titles, HUD and buttons (big titles 800 italic capitals), Barlow for reading. Fraktur
  only for the sign of the house and the mark on the card backs.
- **Portraits** ([`src/art/portraits.ts`](../src/art/portraits.ts)) stand before the same evening sky, tinted with the
  character's own colour, with lamp light from the left and a magenta edge on the right.
- **The classic table** is the same evening drawn flat: plum walls, sunset window, neon ring, lacquered wood.
- Green, orange and red-pink mean good, all right and mistake. Never colour alone: there is always a word with it.

## Performance

The look may not make the fan spin. Measured with `npm run measure:3d` (real GPU, counts and load from outside); figures
in [the roadmap](roadmap-v2.md).

- **Only draw what moves.** 60 pictures a second while cards or arms move, 30 while someone talks, 15 when the table is
  still, 10 with `prefers-reduced-motion`, none in a hidden tab.
- **Draw the scene once per picture.** Effects read its colour and depth; no second geometry pass.
- **The shadow map is redrawn only when something moved**, and small parts do not cast.
- **What never moves is merged** by material (`mergeStatic`); keep it under 300 draw calls a picture.
- **Edge smoothing follows the pixel ratio:** 2 samples at DPR 2, 4 below. Triangles no smaller than about a pixel.
- If a machine cannot keep up, the governor lowers the resolution of the canvas and of every pass together.

## Tools

- **Atelier** (`?ansicht=atelier`): every generated asset on a turntable under the tavern's light, with its real
  size. `&stueck=<id>` opens one directly; click or ← → to switch, space pauses the turntables. New assets register in
  [`src/three/exhibits.ts`](../src/three/exhibits.ts).
- **Quality tiers:** `?qualitaet=hoch|mittel`. Texture size, shadow map size and bloom resolution follow the tier; the
  look must hold on _mittel_ on a phone.
