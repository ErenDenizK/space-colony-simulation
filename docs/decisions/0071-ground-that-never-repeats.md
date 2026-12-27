# 0071: Ground that never repeats, sea ice with causes, and craters of all ages

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Strangers judged 48 views drawn by lot (`docs/look/lots-1226.md`). Ice by day got 3.5 of 10: "wallpaper", "camouflage", strokes that begin and end anywhere. Craters looked like flowers sprinkled evenly, and a torn, round patch of cloud lay over the town. The measure is a picture that somebody has filmed there.

## Decision

- **A pattern is cut out of the noise by a plane that is slanted, and that rises and falls** (`src/view/shaders/cut.ts`). The block of noise repeats after its own width. A read at a constant third coordinate repeats with it, exactly. So does a read at a place on the planet, because the town's east is one of the planet's axes. All patterns on the ground, on ice, on sand, in snow, and in foam now go through `cutAt` or `cutThrough`. Flakes of foam that gusts push on go through `cutAround`, a cut that ends where it began, because their way begins again after 1288 m.
- **Snow obeys the wind that can lift it, and ice obeys the wind that can push it.** Where gusts lift snow, it is worn into sastrugi: long, sharp crests along the wind that throw shadows under a low star. In calm air it lies as it fell, soft and without a direction. Ridges of broken ice follow the push on the sheet, which is another number.
- **Dark patches on ice have two causes, and each shows its own.** Wind sweeps ice bare in streaks along its way. The weight of snow presses the sheet down, and water comes up through cracks that work. So from the crack outward there is black water, thin gray ice, slush, damp snow, and white snow.
- **Floes that drift apart open leads.** Each floe has drifted some way of its own, and whole rows of them have drifted together. Where two floes went apart, a lead has opened, wide where their border lies across that way and narrow where it lies along it. So a lead runs in steps and goes on past many floes. Each floe has turned a little as well, so most leads are wedges and run out into a crack. What opened together froze together, so a lead keeps its color. Where two have come closer, they have pressed up a ridge. There are floes of 290 m and of a kilometer. The town has chosen one that holds, so no wide lead comes near it.
- **Ice that floats takes nothing from the land below it.** It had the normals, the grain, and the skin of the sea floor, and from a kilometer up that showed as a square of dark dots and as broad worms. Now it starts from level water. That also saves the work on a ground that nobody sees.
- **What houses, feet, and wheels do to snow, they do on ice as well.** Drifts lie behind houses, and ways are trodden and gray.
- **From above, ice is as bright as the snow on it.** Forms and shares of the snow ended between 500 and 1400 m from the eye, and the bare ice below them showed as a dark, stained ring. Now the mean of the snow takes over at that distance. From 4 to 40 km, it goes over to the color that the look of the world gives to ice, so a planet looks from space as before.
- **Ridges are heaps of blocks.** Slabs lie tilted over each other in two sizes, with blue broken sides. Snow lies against them on both sides, and they throw a ragged shadow.
- **Small craters are mostly old, and they gather.** Cells in blocks of 4 and of 13 share how likely a crater is. Chance moves the place from which a cell asks its block, so no edge of a block shows. Craters of more than 500 m in radius keep the ages and places that they had, because small impacts hardly wear them, and because the sites of towns depend on them. The border begins at 150 m. With one at 200 m, the town of the starless planet moved to a coast where a storm reaches 14 floors.
- **Only high walls slide.** From 40 to 120 m of radius on, loose ground slides where it lies steeper than about 20 degrees, in tongues some 25 m wide. On a wall of a kilometer or more they are wider, up to 100 m, or they would be hairs. Each tongue lies alone and ends after a part of the wall. Bare rock below a rim has edges that follow the relief of the ground, and not the tongues.
- **What the smallest craters threw lies in torn rays.** A sine had drawn seven even spokes around each fresh pit.
- **The small clouds over a town end for an eye above 4 to 22 km.** Their shade ends with them.
- **Clouds that open before a free eye take their shade with them.** Only a closed deck keeps four tenths of it, because it shades all of the ground alike. The light of the sky below them follows: it is the same everywhere there, or it would leave stains without a cloud.
- **Slow waves bend a pattern, and noise does not.** Streaks of dust, and the number that says how deep loose ground lies, were pushed about by noise with details finer than themselves. That folds a pattern like marbled paper. Now sines bend them, and they turn slower than a pattern is wide. On Mars, streaks run nearly straight along the wind, gather where gusts have passed, and leave other ground plain. The mean color of the land stays within 2%.
- **From some kilometers up, patches of rock give way to their mean.** There, each is a crumb of a few pixels, and thousands of them look like camouflage. The mean follows from the shares of rock, gravel, and sand, so no tone changes.

## What the numbers come from

- Relief, length, and direction of sastrugi, thickness and shape of blocks, the angle of 48 degrees between fractures, and the brightness of ice by its thickness are measured on Earth. Sources: [sastrugi](https://en.wikipedia.org/wiki/Sastrugi), [snow on sea ice](https://zendy.io/title/10.1002/2015jf003529), [blocks in ridges](https://tc.copernicus.org/articles/17/4047/2023/), [leads](<https://en.wikipedia.org/wiki/Lead_(sea_ice)>), [brightness of ice](https://atmos.washington.edu/~brandt/ANARE_pages/tables1.htm).
- That height is lost with time over the square of the radius is theoretical (diffusion of slopes). How strongly small craters gather is invented. On the Moon, craters 20 to 50 m in radius are [about 0.13 as deep as they are wide](https://meetingorganizer.copernicus.org/EPSC2026/EPSC2026-726.html), new ones up to 0.2. Here, half of the small ones keep less than 0.31 of the height of a new one, so more of them are shallow than there.
- How many leads are narrow and how few are wide follows a power law, [measured from the air](https://hal-insu.archives-ouvertes.fr/insu-00843924/) and [from satellites](https://tc.copernicus.org/articles/15/4527/2021/). The shader only comes near it: a lead is as wide as the square of the distance that two floes have drifted apart.
- How far water spreads beside a crack is invented. So are the sizes of the floes and how far each has drifted.

## Measured

| What | Before | After |
| --- | --- | --- |
| Return of the snow at its old period of 3.4 by 2.8 m, on a world with wind and a calm one | 0.97, 0.97 | 0.05, 0.25 |
| Strongest return of the sea ice from above, for periods up to 15, 60, and 200 m, with wind | 0.97, 0.45, 0.21 | 0.04, 0.09, 0.13 |
| The same on the calm world | 0.98, 0.24, 0.19 | 0.14, 0.11, 0.08 |
| Strongest return of land, on Mars and on a world without air | 0.12, 0.10 | 0.14, 0.15 |
| Free ends of leads in three views from 3 to 5 km, and per lead | 261, 1.9 | 62, 1.4 |
| Reads of the noise for a pixel of ice, from 1.7 m to 330 m away | 46 to 56 | 26 to 29 |
| The same, from 3 to 30 km | 26 to 28 | 15 to 17 |
| Reads for a pixel of land, Mars and no air | 18.6 to 25.6 | 18.6 to 25.6 |
| Spread of craters per square, where chance gives 1 | 0.1 (no air), 0.6 to 0.8 (Mars) | 1.4 to 4.8, 1.8 to 5.4 |
| Small craters that have kept two thirds of their height | 3 in 10 | 1 in 7 |
| Things in hollows, in seven towns with thin air or none | 1298 | 937 |
| Share of cloud within 2.5 km of a town, seen from 30 km up (from there to 5 km, there is none) | 33% | 0% |

"Return" is the autocorrelation of the picture, as a mean of four places on a world. A single picture reaches 0.28 at most, over 800 m of ice, where only a few leads lie. On the calm world, the 0.25 is no period: at 2.8 to 3.4 m it is the same in all directions, because swells of the snow are wider than that, and from 4.4 m on it is gone.

The pictures for these numbers came from the real fragment shader, translated to C++ and run on the processor. Nobody has measured the time that a picture takes on a graphics card.

## Consequences

- A cut costs four sines and no read. A pattern is stretched by up to a third in places.
- Two patterns that must not know of each other start at different places in the cut. Whoever adds a read should use `cutAt`, and `test/view/cut.test.ts` says how well it hides the period.
- Worlds without air have other small craters than before, so some of their towns have moved along their latitude. Mars and the Moon keep their sites.
- The mesh carries blocks and drifts only close to the eye. Shadow maps still know nothing of them, so a block has a dark side but throws no long shadow.

## What was tried and dropped

- **A slanted plane alone.** Nothing in the block is wider than a quarter of it, so a plane passes close to where it has already been within two or three widths. The picture returned by 0.97.
- **Noise that switches leads on and off.** It cut a net into loose strokes.
- **Hard borders around flooded ice.** They were what looked like camouflage.
- **Noise that bends a pattern.** Where it turns faster than the pattern is wide, the pattern folds.
- **Small craters worn down to a twentieth.** The ground looked like wax.
- **Tongues on worn walls.** Around a crater that had nearly gone, they drew a wheel. Now the slope that is there decides, and not the slope that was.
