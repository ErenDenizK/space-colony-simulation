# 0086: Places that the program proposes

- **Status:** proposed. The page shows the marks behind a switch that is off ([0097](0097-choose-where-the-ship-comes-down.md))
- **Date:** 2026-12-28
- **Belongs to:** choosing a world and a place on it

## Context

Until now a town stood at the best of 280 places at one latitude, and nobody could stand anywhere else. Eren asked for proposed places: some where life is easier, some with a better view, each with its own mark on the planet and with the reason at hand.

## Decision

- **A place is a latitude and a longitude.** The address says it as `at_-12.4_133.1` among the changes. `landedAt` in `src/core/land/point.ts` gives the planet as it is for whoever lands there: star, seasons, and giant stand where they have to. On a moon, longitude 0 is the side below its giant.
- **The ground belongs to the planet.** `landShape` follows from the planet as it was described, and never from the chosen place. So a hill stays where it is, whoever looks at it. The volcano that otherwise comes to the town stays too.
- **Search and picture share one ground.** `Terrain.leaveWild` leaves out what is made for a town: the level circle, the slope toward the walls, the filled craters. The search walks over this ground, and the picture can show it without a town.
- **Four kinds, few places.** One can live here, rich, beautiful, daring: at most 1, 1, 2, and 2, at least 14° apart. Where a planet has nothing of a kind, nothing is proposed.
- **Every reason is numbers.** `because` holds what was measured, `why.ts` makes one sentence of it, and a test measures the ground again by another way. No place and no planet is named in the code.
- **Beauty is what an eye at 1.7 m gets.** Rays run over the ground until it bends away. What counts is land that shows beyond the first 250 m, lines of land behind each other, an uneven skyline, a wall, water, a low star from the side, and a giant that is lit. The weights are invented and were set by looking at pictures.

## Consequences

- A town at a chosen place is leveled as always. A visitor who opens an address with a place sees that leveled ground from the start, since the page prepares it for the town.
- The far south of a planet has the climate of its north. Its year begins in its own spring.
- The dark side of a locked planet can't be entered yet, nor the last two degrees before a pole.
- Ore is still one answer for a whole planet. So "rich" says only what lies bare: a wall, or what an impact has thrown out.
