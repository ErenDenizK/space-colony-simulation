# 0071: Ground that never repeats, sea ice with causes, and craters of all ages

- **Status:** proposed
- **Date:** 2026-12-26, corrected on 2026-12-27 after somebody had tried to take it apart

## Context

Strangers judged 48 views drawn by lot (`docs/look/lots-1226.md`). Ice by day got 3.5 of 10: "wallpaper", "camouflage", strokes that begin and end anywhere. Craters looked like flowers sprinkled evenly, and a torn, round patch of cloud lay over the town. The measure is a picture that somebody has filmed there.

## Decision

- **A pattern is cut out of the noise by a plane that is slanted, and that rises and falls** (`src/view/shaders/cut.ts`). The block of noise repeats after its own width. A read at a constant third coordinate repeats with it, exactly. So does a read at a place on the planet, because the town's east is one of the planet's axes. All patterns on the ground, on ice, on sand, in snow, and in foam now go through `cutAt` or `cutThrough`. Flakes of foam that gusts push on go through `cutAround`, a cut that ends where it began, because their way begins again after 1288 m.
- **Snow obeys the wind that can lift it, and ice obeys the wind that can push it.** Where gusts lift snow, it is worn into sastrugi: long, sharp crests along the wind that throw shadows under a low star. In calm air it lies as it fell, soft and without a direction. Ridges of broken ice follow the push on the sheet, which is another number.
- **The thickness of the ice decides what it shows** (`src/view/sea-ice.ts`). Ice grows until the warmth from below goes through it as fast as it comes. On a world that is frozen all over, that takes kilometers: 12 and 11 km on the two worlds that strangers had judged. Of 442 imagined worlds with a frozen sea below air, 357 have more than a kilometer, and 9 have ice that a crack goes through. Where a sea stays open elsewhere, currents bring more warmth, and the ice is as thin as on Earth.
- **Thin ice shows water, and a thick shell does not.** Below 20 to 60 m, cracks reach the water. There are leads, whose ice is dark in the middle and paler in steps toward both sides, and beside a crack that works lie slush and damp snow. A thick shell is dry. It has swelled while the water below it froze, as Pluto's moon Charon did, and has torn into troughs with a floor, two broken walls of blue ice, and rims that have risen a little. Cold spells tear it along a net of cracks some tens of meters apart, and the snow above them sinks in. Where no tide works, there is no step at the shore, only a narrow crack.
- **Leads and troughs are long.** They run in five families, from 560 m to 9 km apart. Two that cross lie at 48 degrees, as fractures in ice under pressure do. Each line opens in some places, is pressed to a ridge in others, and is a faint scar in between, so it tapers and goes on, and does not end. The first repair made leads from the borders of cells, and from 4 km up they were short, gray strokes. Close to the town all of them narrow to a scar, because the town has looked for ice that holds.
- **Every world draws its own lots.** Its name decides where it begins in the endless field of cracks and drifts. Before, all frozen worlds had the same leads at the same meters from the town. The first version did this for ice only. Plates of rock, blocks, and ridges lay at the same meters on every world until 27 December, when somebody laid two worlds side by side.
- **What lies there ends where a pixel hides it, and not at a distance.** Drifts, bare ice, and swells fade one size after the other, and each gives way to its mean. Before, all of them ended between 500 and 1400 m from the eye, whatever a picture could still show. From 4 to 40 km, the ice goes over to the color that the look of the world gives it, so a planet looks from space as before.
- **Wind sweeps level ice bare.** Little holds the snow there, so in wind a fifth of the ice lies bare, in streaks that follow the wind from some meters to some kilometers. Old ice is blue and sends back about seven tenths of what snow does, so the streaks are no longer dark blots.
- **Bare ice is a mirror, and snow is not.** Both sent the same faint, even shine to the eye. Where the wind has swept the ice, it now mirrors the sky, the star, and the lamps of the town as water does, by the same laws, only rougher. Toward a low star it burns in a long path. Wind and dry air eat hollows into such ice, as wide as a hand, and close by each of them holds a glint of its own. Where a pixel hides them, their slopes make the mirror rougher instead.
- **Ice that floats takes nothing from the land below it.** It had the normals, the grain, and the skin of the sea floor, and from a kilometer up that showed as a square of dark dots and as broad worms. Now it starts from level water. That also saves the work on a ground that nobody sees.
- **What houses, feet, and wheels do to snow, they do on ice as well.** Drifts lie behind houses, and ways are trodden and gray.
- **The mesh below the ice is level.** It had ridges of its own, 7 m high. The shader no longer drew them, but they still threw shadows: short, dark strokes from 4 km up. Without air they stay, because there the sheet is land under dust.
- **Ridges are heaps of blocks.** Slabs lie tilted over each other in two sizes, with blue broken sides. Snow lies against them on both sides, and they throw a ragged shadow.
- **Small craters are mostly old, and they gather.** Cells in blocks of 4 and of 13 share how likely a crater is. Chance moves the place from which a cell asks its block, so no edge of a block shows. Craters of more than 500 m in radius keep the ages and places that they had, because small impacts hardly wear them, and because the sites of towns depend on them. The border begins at 150 m. With one at 200 m, the town of the starless planet moved to a coast where a storm reaches 14 floors.
- **Only high walls slide.** From 40 to 120 m of radius on, loose ground slides where it lies steeper than about 20 degrees, in tongues some 25 m wide. On a wall of a kilometer or more they are wider, up to 100 m, or they would be hairs. Each tongue lies alone and ends after a part of the wall. Bare rock below a rim has edges that follow the relief of the ground, and not the tongues.
- **What the smallest craters threw lies in torn rays.** A sine had drawn seven even spokes around each fresh pit.
- **A town fills small craters as far as it builds**, which is some 400 m and not 330.
- **The small clouds over a town end for an eye above 4 to 22 km.** Their shade ends with them.
- **Clouds that open before a free eye take their shade with them.** Only a closed deck keeps four tenths of it, because it shades all of the ground alike. The light of the sky below them follows: it is the same everywhere there, or it would leave stains without a cloud.
- **Slow waves bend a pattern, and noise does not.** Streaks of dust, and the number that says how deep loose ground lies, were pushed about by noise with details finer than themselves. That folds a pattern like marbled paper. Now sines bend them, and they turn slower than a pattern is wide. On Mars, streaks run nearly straight along the wind, gather where gusts have passed, and leave other ground plain. They end at the rim of a crater and are missing on its walls and its floor, or the land looks like brushed metal.
- **Between 10 and 100 m, sand lies in ridges.** They stand across the wind, about 30 m apart and a meter high, in patches where sand has gathered. On Mars there are such ridges in many places. Where rock looks out, it stands a step higher than the loose ground around it, so a low star draws its edge.
- **From some kilometers up, patches of rock give way to their mean.** There, each is a crumb of a few pixels, and thousands of them look like camouflage. The mean follows from the shares of rock, gravel, and sand, so no tone changes.

## What the numbers come from

- Relief, length, and direction of sastrugi, thickness and shape of blocks, the angle of 48 degrees between fractures, and the brightness of ice by its thickness are measured on Earth. Sources: [sastrugi](https://en.wikipedia.org/wiki/Sastrugi), [snow on sea ice](https://zendy.io/title/10.1002/2015jf003529), [blocks in ridges](https://tc.copernicus.org/articles/17/4047/2023/), [leads](<https://en.wikipedia.org/wiki/Lead_(sea_ice)>), [brightness of ice](https://atmos.washington.edu/~brandt/ANARE_pages/tables1.htm).
- That height is lost with time over the square of the radius is theoretical (diffusion of slopes). How strongly small craters gather is invented. On the Moon, craters 20 to 50 m in radius are [about 0.13 as deep as they are wide](https://meetingorganizer.copernicus.org/EPSC2026/EPSC2026-726.html), new ones up to 0.2. Here, half of the small ones keep less than 0.31 of the height of a new one, so more of them are shallow than there.
- Ice conducts [567 W/m over its temperature](https://arxiv.org/pdf/2101.04211) (Klinger 1980). Currents bring 10 W/m² below ice that floats on an open sea. Measured are [2 in a strait of the Arctic](https://resolve.cambridge.org/core/journals/annals-of-glaciology/article/oceanic-heat-flux-as-a-component-of-the-heat-budget-of-sea-ice/E9C4B7388BE7D9407C7D2815287C139D) and 8 to 20 at places around Antarctica. That cracks end some 30 m down follows glaciers on Earth, from memory.
- [Blue ice](https://en.wikipedia.org/wiki/Blue-ice_area) sends back 0.56 of the light, and the snow around it 0.8 (from excerpts, like the next three sources). Charon's canyons are read as [an ocean that froze and swelled](https://science.nasa.gov/photojournal/plutos-hulk-like-moon-charon-a-possible-ancient-ocean/), and [that reading is debated](https://arxiv.org/pdf/1603.00875). Ridges of sand on Mars stand [30 to 60 m apart](https://hirise.lpl.arizona.edu/ESP_038227_2020) and are [about 1.5 m high](https://pubs.usgs.gov/publication/70198079).
- Hollows in blue ice are 10 to 20 cm wide and some centimeters deep on Earth (from memory). Ours are as wide, but only about a centimeter deep. That depth is a choice, and no measurement stands behind it. Their slopes also decide how wide the path of light is.
- Invented are how far fractures lie apart, how wide and how deep they are, how much ice lies bare, and how far water spreads beside a crack.

## Measured

| What | Before | After |
| --- | --- | --- |
| Return of the ice at the old period of its snow, 3.4 by 2.8 m, on a world with wind and a calm one | 0.39, 0.26 | 0.16, 0.07 |
| Strongest return of the ice from above, for periods from 1 to 500 m, on both | up to 0.98 | 0.10 |
| The same for land, on Mars and on a world without air | 0.12, 0.10 | 0.09, 0.10 |
| Likeness of the ice on two worlds, at nine places | 0.00 | 0.06 at most (0.22 to 0.67 in the first repair) |
| Length of a dark line on the ice, seen from 3 and 4.5 km up, and its free ends on each 100 pixels | 392 pixels, 0.63 | 814 pixels, 0.21 |
| Spread of brightness over its mean, from above, at 0.2, 1.6, and 12.8 m for each pixel, with wind | 0.25, 0.17, 0.12 | 0.18, 0.17, 0.12 (0.15, 0.07, 0.06 in the first repair) |
| Likeness of Mars to itself 100 m farther along the wind and across it, at 2 m for each pixel | 0.07, 0.01 | 0.11, 0.04 (0.28, 0.00 in the first repair) |
| Reads of the noise for a pixel of ice, from 2 to 300 m up | 37 to 52 | 20 to 32 |
| The same, from 1.2 to 10 km up | 26 to 27 | 19 to 20 |
| Reads that the mirror adds where ice lies bare, in the sky and its clouds | 0 | 1 to 4 |
| Reads for a pixel of land, Mars and no air | 18.6 to 25.6 | the same |
| Spread of craters per square, where chance gives 1 | 0.1 (no air), 0.6 to 0.8 (Mars) | 1.4 to 4.8, 1.8 to 5.4 |
| Small craters that have kept two thirds of their height | 3 in 10 | 1 in 7 |
| Things in hollows, in seven towns with thin air or none, without boulders | 1298 | 824 |
| Steps of ways in hollows, in the same towns | 4660 | 2114 |
| Share of cloud within 2.5 km of a town, seen from 30 km up (from there to 5 km, there is none) | 33% | 0% |

"Return" is the autocorrelation of the picture, as a mean of eight places on a world, up to a third of the picture's width. A single picture reaches 0.59 at most, where one trough or one crater fills much of it.

The pictures for these numbers came from the real fragment shader, translated to C++ and run on the processor. Nobody has measured the time that a picture takes on a graphics card. On the processor, ice takes four fifths of the time that it took before from close by, and as long as before from 4 km up.

## Consequences

- A cut costs four sines and no read. A pattern is stretched by up to a third in places.
- Two patterns that must not know of each other start at different places in the cut. Whoever adds a read should use `cutAt`, and `test/view/cut.test.ts` says how well it hides the period. It runs the cuts as they stand in the shader, through `test/view/glsl.ts`.
- Worlds without air have other small craters than before, so some of their towns have moved along their latitude. Mars and the Moon keep their sites. On one of those that moved, a solar field now falls by 10.4 m from one side to the other, and by 7.9 m before.
- The mesh carries blocks and drifts only close to the eye. Shadow maps still know nothing of them, so a block has a dark side but throws no long shadow.

## What was tried and dropped

- **Leads from the borders of cells.** A lead was as wide as the drift of two floes, and each border had its own. So it changed at every corner, and from a kilometer up it was a short stroke with two blunt ends.
- **A slanted plane alone.** Nothing in the block is wider than a quarter of it, so a plane passes close to where it has already been within two or three widths. The picture returned by 0.97.
- **Noise that switches leads on and off.** It cut a net into loose strokes.
- **Hard borders around flooded ice.** They were what looked like camouflage.
- **Noise that bends a pattern.** Where it turns faster than the pattern is wide, the pattern folds.
- **Small craters worn down to a twentieth.** The ground looked like wax.
- **Noise on coasts far from the town.** There the triangles are 50 m long and more, and an island has eight corners. Raising and lowering the ground at the water by a meter left the corners on a steep island and frayed a flat coast into crumbs. It needs a finer mesh.
- **Tongues on worn walls.** Around a crater that had nearly gone, they drew a wheel. Now the slope that is there decides, and not the slope that was.
