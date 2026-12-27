# 0049: The planet is its own sign

- **Status:** accepted
- **Date:** 2026-12-26

## Context

The interface needs a sign for a world, 20 to 72 pixels wide. The owner asked for the planet itself instead of a flat disc. The large picture takes seconds to build and holds the only graphics context of the page. There are endless planets, so nobody can draw the signs by hand.

## Decision

- `frost/globe.ts` draws the planet into a plain 2D canvas with typed arrays. It asks the same modules as the large picture: `look.ts` for colors, seas, and ice, `terrain.ts` for the land, `craters.ts` for craters and their rays, and `clouds.ts` for the weather. Nothing is stored for a single world.
- What does not change with the hour is worked out once per planet. An hour only lights it.
- The air has a small solution of its own, because the tables of the large picture take 0.4 seconds. Gas and haze lie in nine shells, and light that was turned aside more than once goes only up and down (Eddington's approximation).
- A new planet is first drawn with half the pixels along each side, and with all of them 50 ms later. No step holds up the page for long, and the globe follows whoever moves a value.
- `ColonyView.sideOf` hands over the place of the settlement and the turn of the clouds, which the large picture has to look for. With both, the globe shows the same coasts under the same clouds.

## Consequences

- A new kind of ground or air that `look.ts` learns shows in the globe as far as it changes the values that the globe reads. A new shader does not.
- The curve of the large picture is written a second time, in `src/view/develop.ts`. Whoever changes it in `passes.ts` has to change both. The exposure is written once, in `src/view/exposure.ts`, and both pictures ask for it there. `tools/light.ts` uses the same two.
- Some things are stronger than in the large picture, so that they can be seen at this size: slopes, the night side, the light on a planet without a star, the bands of smog, and the glow of volcanoes.
- Left out: storms and the weather of the day, moons, rings, and giants with their light, the settlement and its lamps, shadows that mountains and clouds throw, and everything smaller than about two pixels.
