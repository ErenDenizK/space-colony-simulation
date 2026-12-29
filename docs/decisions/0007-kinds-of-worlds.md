# 0007: The kind of world comes first

- **Status:** accepted
- **Date:** 2026-12-25

## Context

Imagined planets were drawn cause by cause, from the star down to the site. The laws were sound, but two of three planets came out thin, dry, and cold, and most of them looked alike: the same brown haze under the same tinted light.

## Decision

- `generatePlanet` first draws one of 14 kinds of world by weight. A kind only narrows the causes, for example how much light the planet gets or whether tides knead it. Everything else still follows from the causes, and `checkPlanet` still judges the result. A draw that becomes another kind is repeated.
- The air holds dust only where the wind is strong enough to lift it. Elsewhere it is clear.
- The picture adapts to the color of the light, as eyes do. Whoever lives under a red star sees white walls as white. Dusk stays warm, and orange smog stays orange.
- Walls of rock show what happened there: lava, lake beds, salt, rust, or buried ice. Where the ground is hot enough, a few cracks in the lowlands glow.
- `RULES_VERSION` rises to 11. Links to imagined planets from before open other planets, which the page says. The page has not been published, so keeping the old generator beside the new one is not worth its weight.

## Consequences

- Tests look for a kind of planet or a kind of ending instead of naming a number, so that the next change of the rules does not break them.
- The weights are a choice about variety, not a census of the galaxy.
