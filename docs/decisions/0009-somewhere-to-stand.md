# 0009: The eye stands on the soil that the town dug out

- **Status:** accepted
- **Date:** 2026-12-25

## Context

Eren asked whether the picture looks like a screenshot, or as if somebody had stood there and taken it. While the years passed, the eye hung about 200 meters up in the air, where nobody can stand. The town looked like a map with toys on it.

The first idea was a natural hill. A search over 26 planets found almost none with a rise in front of the town, because towns stand on open ground for good reasons.

## Decision

- Every town on solid ground has a heap of soil outside it. It holds what people dug for foundations and mines, so its size follows from the run: 1.1 cubic meters per square meter of a building's ground, and 2.5 cubic meters per person and year. Loose soil comes to rest at about 33 degrees on every planet, so all heaps have one shape and differ in size.
- The heap stands where one sees the front windows, with the evening light beside the town, on firm ground, and in nobody's way.
- The way from orbit to the window passes exactly through the place of a person on that heap. The century is watched from there. The heap grows, so the eye rises with the town over the years.
- The lens is that of a camera with a focal length of 37 millimeters. By night it is open at f/2, by day at f/8, and close to a window at f/4 or less. Everything that is not in focus spreads as physics says. This is why the soil in front is soft, while the town 200 meters away is sharp.
- On worlds without ground, the eye keeps its old place in the air.

## Considered and left out

- **An eye that sways a little, as a person does.** It would redraw the whole picture without an end, also on a quiet night when nothing moves, and nobody would miss it.
- **A stronger blur.** It looks good at first sight, but it turns a town into a model railway. A real lens cannot do it from this distance.

## Consequences

- The heap changes its size every day, so it is drawn with the things that move.
- `HOVER`, a fixed share of the way, is now only for floating towns. `ColonyView.restOn` finds the place for all others.
- 2.5 cubic meters per person and year is an estimate: people on Earth use about 12 tonnes of raw material a year, and small towns that mend everything were given a third of it.
