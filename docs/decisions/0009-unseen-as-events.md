# 0009: What no eye sees is drawn as an event, not as a tint

- **Status:** proposed
- **Date:** 2026-12-25

## Context

The first unseen frames covered the scene in violet and teal haze. The owner could not tell what they showed. He wants them as beautiful as the scene, not as a chart, and drawn from the simulation.

## Decision

- The place keeps its own colors, a little darker. It must stay the same planet or town.
- Violet comes from outside. Teal holds it off, be it a field or the depth of air at which the rays have died out. No other color is added.
- Rays and field lines are lines with a beginning, a way, and an end (`src/view/strands.ts`). The share of rays that reach a height equals the share of the dose that is left there. Where air stops them, they end in a burst high up. Without air, they end in the ground.
- One event leads each picture, chosen by value: the wind of the star if a field holds off a strong one, or else the rays between the stars.
- From space, field lines and lanes of wind are drawn near the plane through noon, midnight, and the poles, where one sees from the side how the wind parts. The distance at which it is held comes from the core.

## Consequences

- The lines are a choice, and there are fewer over the flanks than the shape of the field would allow. Near the poles, the edge is drawn closer in than the formula for the equator says.
- Lengths, widths, and the number of rays are made for the eye. A line stands for many rays.
- The lines turn with the star and are made anew for every quarter of a degree. That takes about 0.1 seconds on the machine in the cloud, too long for a moving picture. Before the page offers this eye, it has to move to a worker or to the graphics card.
