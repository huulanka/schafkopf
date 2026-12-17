# Art direction: the Wirtshaus, made in code

Status: **in force** for everything drawn in the 3D tavern, the cards and the portraits. Decided on 2026-12-17:
one stylised look, _diorama / animated film_, and **every asset generated in code** – no third-party models,
textures or HDRIs. The 2D table (_Klassisch_) uses the same shapes and colours, so both views read as one game.

## The look in one sentence

A warm, slightly saturated miniature of a Bavarian Wirtsstube at dusk: soft, readable light-and-shadow shapes, honey
wood and cream plaster under one lamp, cool blue from the window, and figures with big heads and friendly faces –
seen as if through the lens of an animated film, never as a photo.

## Palette

All colours live in [`src/three/gen/palette.ts`](../src/three/gen/palette.ts); code takes them from there.

| Group  | Colours                                                                                | Use                                         |
| ------ | -------------------------------------------------------------------------------------- | ------------------------------------------- |
| Wood   | `woodDark #3e2414` · `woodMid #6e4226` · `woodLight #a8703f` · `woodPale #c99a62`      | beams, floor · table · panelling · chairs   |
| Walls  | `plaster #e6cfa4` · `plasterShade #a8845e`                                             | upper walls, ceiling                        |
| Stove  | `tileGreen #3f6e4c` · `tileGlaze #7fae7c`                                              | Kachelofen                                  |
| Metal  | `brass #c9963a` · `iron #2b2523` · `pewter #9a9a94`                                    | lamp, clock · sign, hinges · lids           |
| Accent | `blue #2f6db5` · `red #a8242f` · `loden #3f6b38` · `linen #efe6d2`                     | Bavaria, the house, Janker, shirts          |
| Light  | `lamp #ffb46a` · `ember #ff7a2a` · `rim #ffc98a` · `dusk #5b78d0` · `duskDeep #1a2650` | key, stove glow, rim, window, window shadow |
| Air    | `fillSky #3a2a40` · `fillGround #1a0d05` · `fog #1a0e07` · `night #0b0604`             | ambient fill, haze, background              |

Rules: saturation a touch above life, never neon. Warm wins in the light, cool lives only in the shadows and the
window. Red and blue are accents (a ribbon, the coaster, the Rauten), not surfaces.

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
- **Fill:** a dim sky/ground hemisphere plus environment light from a PMREM of a small procedural room (no HDRI),
  warm from below and the walls, cooler from above.
- **Accent:** blue dusk through the window (`dusk`), the ember glow of the Kachelofen (`ember`).
- **Rim:** a warm rim term in the shader (`TOON.rimColor`), stronger on surfaces facing up, so heads and mugs stand out
  against the dark room. Off for floors, walls and ceilings.
- **Post:** bloom only on true light sources (lamp, embers, window), grade with warm highlights and cool shadows, a
  little extra saturation and a soft vignette. No depth of field, no grain.

## Materials

The house shading is `toon()` / `stylize()` in [`src/three/gen/stylize.ts`](../src/three/gen/stylize.ts): physically
based materials with a **soft two-band toon ramp** for direct light and the **warm rim**. Physically based, so brass
shines and glass reflects; toon ramp, so light and shadow form clear shapes.

- Roughness ≥ 0.5 for wood, plaster, cloth and skin; brass 0.3–0.45; glass ≥ 0.15 (never mirror-sharp, so highlights
  stay soft and don't sparkle in the bloom).
- Textures are **painterly, not photographic:** big features (planks, grain, tiles, rhombs) are clear; micro noise is
  faint. Normal maps are gentle. Textures are baked at load from noise in code (`src/three/gen/`) at a size that
  depends on the quality tier.
- **Cards stay unlit and sharp:** `MeshBasicMaterial` with the SVG art, a slight warm tint, below the bloom
  threshold. The lamp never blows them out.
- Skin is warm and slightly translucent-looking (a peach rim, rosy cheeks), eyes are glossy and big enough to read
  the mood from across the table.

## Tools

- **Atelier** (`?ansicht=atelier`): every generated asset on a turntable under the tavern's light, with its real
  size. `&stueck=<id>` opens one directly; click or ← → to switch, space pauses the turntables. New assets register in
  [`src/three/exhibits.ts`](../src/three/exhibits.ts).
- **Quality tiers:** `?qualitaet=hoch|mittel`. Texture size, shadow map size and bloom resolution follow the tier; the
  look must hold on _mittel_ on a phone.
