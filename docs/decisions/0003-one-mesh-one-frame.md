# 0003: One frame of reference and one terrain mesh

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The eye travels from 40 km above the ground to 8 m in front of a window without a cut. Common answers are linked frames of reference and terrain tiles that are swapped as the eye comes closer. Both have places where something can jump, pop, or crack.

## Decision

- The settlement is the origin of everything. The planet's center lies far below it.
- The picture's planet has a radius of 26 to 60 km. The simulation keeps the real size.
- One mesh of rings surrounds the settlement, growing by a constant factor out to the far side. Its triangles look equally large from the settlement, so it is detailed enough at every height of the descent.
- Shadow maps belong to the settlement, not to the camera, and are redrawn only when the star or a building moves.
- Brightness adapts to the light at the settlement and the height of the eye, never to the image.

## Consequences

- Nothing is swapped during the descent, so nothing can pop. Recordings found no jump on any preset.
- 32-bit numbers are enough, because small distances are near the origin.
- The way down has one goal. A view from the ground far away would be coarse, and a settlement that moves needs a new mesh every so often, which takes a few seconds in a worker.
