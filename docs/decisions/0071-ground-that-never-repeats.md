# 0071: Ground that never repeats, sea ice with causes, and craters of all ages

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Strangers judged 48 views drawn by lot (`docs/look/lots-1226.md`). Ice by day got 3.5 of 10: "wallpaper", "camouflage", strokes that begin and end anywhere. Craters looked like flowers sprinkled evenly, and a torn, round patch of cloud lay over the town. The measure is a picture that somebody has filmed there.

## Decision

- **A pattern is cut out of the noise by a plane that is slanted, and that rises and falls** (`src/view/shaders/cut.ts`). The block of noise repeats after its own width. A read at a constant third coordinate repeats with it, exactly. So does a read at a place on the planet, because the town's east is one of the planet's axes. All patterns on the ground, on ice, on sand, in snow, and in foam now go through `cutAt` or `cutThrough`.
- **Snow obeys the wind that can lift it, and ice obeys the wind that can push it.** Where gusts lift snow, it is worn into sastrugi: long, sharp crests along the wind that throw shadows under a low star. In calm air it lies as it fell, soft and without a direction. Ridges of broken ice follow the push on the sheet, which is another number.
- **Dark patches on ice have two causes, and each shows its own.** Wind sweeps ice bare in streaks along its way. The weight of snow presses the sheet down, and water comes up through cracks that work. So from the crack outward there is black water, thin gray ice, slush, damp snow, and white snow.
- **Floes that drift apart open leads.** Each floe has a pace of its own. Where the paces of two floes differ much, a lead opens along their whole border. Where they are alike, the floes press up a ridge, and in between a crack works. Where three floes meet, the third one differs from one of the two others, so a lead mostly goes on there. Noise decides how wide a lead is and no longer whether it is there.
- **From above, ice is as bright as the snow on it.** Forms and shares of the snow ended between 500 and 1400 m from the eye, and the bare ice below them showed as a dark, stained ring. Now the mean of the snow takes over at that distance. From 4 to 40 km, it goes over to the color that the look of the world gives to ice, so a planet looks from space as before.
- **Ridges are heaps of blocks.** Slabs lie tilted over each other in two sizes, with blue broken sides, and snow gathers beside them.
- **Small craters are mostly old, and they gather.** Cells in blocks of 4 and of 13 share how likely a crater is. Chance moves the place from which a cell asks its block, so no edge of a block shows. Craters wider than about a kilometer keep the ages and places that they had, because small impacts hardly wear them, and because the sites of towns depend on them.
- **Only high walls slide.** From 40 to 120 m of radius on, loose ground slides where it lies steeper than about 20 degrees, in tongues some 25 m wide.
- **The small clouds over a town end for an eye above 4 to 22 km.** Their shade ends with them.
- **Clouds that open before a free eye take their shade with them.** Only a closed deck keeps four tenths of it, because it shades all of the ground alike.

## What the numbers come from

- Relief, length, and direction of sastrugi, thickness and shape of blocks, the angle of 48 degrees between fractures, and the brightness of ice by its thickness are measured on Earth. Sources: [sastrugi](https://en.wikipedia.org/wiki/Sastrugi), [snow on sea ice](https://zendy.io/title/10.1002/2015jf003529), [blocks in ridges](https://tc.copernicus.org/articles/17/4047/2023/), [leads](<https://en.wikipedia.org/wiki/Lead_(sea_ice)>), [brightness of ice](https://atmos.washington.edu/~brandt/ANARE_pages/tables1.htm).
- That height is lost with time over the square of the radius is theoretical (diffusion of slopes). How strongly small craters gather is invented.
- How far water spreads beside a crack is invented.

## Measured

| What | Before | After |
| --- | --- | --- |
| Return of the snow at its old period of 3.4 by 2.8 m, on two worlds | 0.99, 0.96 | 0.07, 0.20 |
| Strongest return of the sea ice from above, 1 to 500 m, on two worlds | 0.99, 0.97 | 0.24, 0.30 |
| Reads of the noise for a pixel of near ice | 55 to 59 | 36 to 46 |
| Reads for a pixel of land with craters | 25 to 36 | 24 to 36 |
| Spread of craters per square, where chance gives 1 | 0.1 (no air), 0.6 to 0.8 (Mars) | 1.0 to 4.8, 1.4 to 5.5 |
| Share of small craters that have kept two thirds of their height | 3 in 10 | 1 in 16 |
| Things in hollows, in seven towns with thin air or none | 1297 | 829 |

"Return" is the autocorrelation of the picture. The pictures for these numbers came from the real fragment shader, translated to C++ and run on the processor. Nobody has measured the time that a picture takes on a graphics card.

## Consequences

- A cut costs four sines and no read. A pattern is stretched by up to a third in places.
- Two patterns that must not know of each other start at different places in the cut. Whoever adds a read should use `cutAt`, and `test/view/cut.test.ts` says how well it hides the period.
- Worlds without air have other small craters than before, so some of their towns have moved along their latitude. Mars and the Moon keep their sites.
- The mesh carries blocks and drifts only close to the eye. Shadow maps still know nothing of them, so a block has a dark side but throws no long shadow.

## What was tried and dropped

- **A slanted plane alone.** Nothing in the block is wider than a quarter of it, so a plane passes close to where it has already been within two or three widths. The picture returned by 0.97.
- **Noise that switches leads on and off.** It cut a net into loose strokes.
- **Hard borders around flooded ice.** They were what looked like camouflage.
- **Tongues on worn walls.** Around a crater that had nearly gone, they drew a wheel. Now the slope that is there decides, and not the slope that was.
