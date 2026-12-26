# 0002: One parametric system

- **Status:** accepted; it follows from batch 1
- **Date:** 2026-12-25

## Context

The brief first asked for a few worlds, each with its own art direction. Batch 1 asks for a system that takes any planet, because a scene tuned for one planet is lost work when the next one arrives.

## Decision

A planet is 22 numbers, one switch, and an air mix. `derivePlanet` computes everything else, and `createLook` is the only place where physics becomes color, haze, and landforms. Presets, imagined planets, and edited ones take the same path. No code asks for a planet's name.

Differences that a visitor should see have to follow from a parameter. Homes, for example, stand in rows where the wind pushes hard, around yards where the cold is deep, and wall to wall where no air stops the rays.

## Consequences

- A preset is an entry in `presets.ts`. It cannot be made prettier by hand; the rule has to improve, and then every planet improves.
- Pictures are checked on planets that nobody tuned for, not only on the presets.
- Strange combinations appear. The generator rejects what physics rules out and leaves the rest.
