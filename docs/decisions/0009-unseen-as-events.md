# 0009: What no eye sees is drawn as an event, not as a tint

- **Status:** proposed
- **Date:** 2026-12-25

## Context

The first unseen frames covered the scene in violet and teal haze. The owner could not tell what they showed. He wants them as beautiful as the scene, not as a chart, and drawn from the simulation.

## Decision

- The place keeps its own colors, a little darker. It must stay the same planet or town.
- Violet comes from outside. Teal holds it off, be it a field or the depth of air at which the rays have died out. No other color is added.
- Rays and field lines are lines with a beginning, a way, and an end (`src/view/strands.ts`). A ray has a bright head and a thin trail, so its direction shows. The share of rays that reach a height equals the share of the dose that is left there.
- Where air stops rays, they break into showers high up. Without air, they end in the ground in violet, and on the roofs of houses in teal, because soil on the walls stops most of the dose (`DOSE_INDOORS`). From space, many are caught in flight, and some miss the planet. That tells that they come from outside.
- A field turns rays away. Their number follows the share of the dose that the field keeps out.
- One event leads each picture, chosen by value: the wind of the star if a field holds off a strong one, or else the rays between the stars.
- From space, field lines and lanes of wind are drawn near the plane through noon, midnight, and the poles, where one sees from the side how the wind parts. The distance at which it is held comes from the core. The eye goes back until that place fits into the picture.
- From the town, the lines of the field stand as arches one behind the other, up to the place where the wind is held, and the wind parts above the outermost one.

## Consequences

- The lines are a choice, and there are fewer over the flanks than the shape of the field would allow. Near the poles, the edge is drawn closer in than the formula for the equator says.
- Over the town, the wind is always drawn as if it met the field head on. That is true only at noon. At night it would stream past, and nobody would see from the picture that it is held off.
- A weak wind that is held more than about ten radii away is not drawn. Its effect stays: the auroras.
- Every house that is struck gets one ray, more than its size would. Lengths, widths, and the number of rays are made for the eye. A line stands for many rays.
- The lines turn with the star and are made anew for every quarter of a degree. That takes about 0.1 seconds on the machine in the cloud, too long for a moving picture. Before the page offers this eye, it has to move to a worker or to the graphics card.
- The rays over the town are made once for each `Unseen`. If houses are added while it stays the same, their roofs are not struck until a new one is set.
