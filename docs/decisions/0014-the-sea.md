# 0014: A sea made by the wind

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The sea was a flat color with a mirrored sky, and it looked matte from every height. At night it was brighter than the land. A visitor should believe that a town stands beside real water, and the look has to follow from the planet.

## Decision

- **Causes first.** `src/core/planet/waves.ts` gives height, length, and period of the waves from wind, gravity, air density, and open water. The picture reads them, and the simulation can too.
- **Ten long waves, and a texture for all others.** The long waves lift the mesh near the settlement. The shader and `swellAt` add them up with the same formula, so something that floats can ride them. Shorter waves are one small texture, laid down four times, that only bends the light. Between 120 and 420 m from the eye, the same texture takes over from the long waves, because ten waves cross in a pattern that shows from above.
- **What is too small to see becomes roughness.** Every wave fades as it gets smaller than a pixel, and its slope goes into the width of the glitter. The sea is therefore as bright from orbit as from a boat, and nothing flickers.
- **Lengths stay, heights change.** Each planet has one fixed set of wavelengths, from the longest wave of its storms to the shortest of its calm days. A storm changes only their heights. Otherwise a slow change of the wind would make distant waves race.
- **Up to 24 lamps lie on the water.** The town groups its windows by distance from the shore. Each group is a small light over rough water, by the same formula as the star.
- **Lamps are brighter on the water than the window that casts them.** The picture shows the night far brighter than it is against a lamp. Without a gain, the paths would drown in that night. It is off by day.
- **Seas of methane.** Where methane is liquid and the air holds enough of it, the basins fill with it. Until now such a planet had bare ground there. A sea of acid is not possible: a sea needs less than 390 K, and our acid clouds need more than 450 K.
- **The shader for the sea is a build of its own.** Planets without a sea do not carry it.

## Consequences

- The heights of the waves are the planet's own, although the picture's planet is small. A swell looks as large beside a house as it would there.
- What floats fits the drawn water within about 120 m of the eye. Farther away, its height is right, but the light on the waves around it no longer belongs to them.
- On a software renderer, a planet without a sea costs the same as before, to the pixel and within the noise of the clock. A picture with a sea took up to a third more time, and one of nothing but sea up to three quarters more. Nobody has measured it on a graphics card yet.
- Waves do not bend toward the shore, and do not wrap around headlands.
- Water near the settlement moves, so the page keeps drawing there. It stands still for visitors who ask for less motion, and from high above.
- Waves do not touch the simulation yet. `RULES_VERSION` stays.
