# 0062: The skin of the land in pages

- **Status:** accepted. Pages are the usual skin on every world since 2026-12-28, see [the second look](#the-second-look-28-december-2026) and [the blind judgment](#the-blind-judgment-28-december-2026). `?land=pixels` works the land out for each pixel, for comparing.
- **Date:** 2026-12-26

## Context

On an M1 Pro, the ground took half of each picture of Mars from the hill, and three quarters at a sea. A pixel of it works out rock, gravel, snow, drifts, craters, and the relief near the eye again in every picture, although all of that stays as it is for hours or years. Craters cost about 20 to 30 ms of a picture even on planets with next to none, and the shade of clouds as much as 38 ms.

## Decision

**A program holds only what its planet has.** `CRATERS` and `VENTS` are defines that `Stage.fitGround` sets for a world. Fallen blocks have a program of their own, and so has ground that no crater reaches.

**Clouds shade the ground through one small map.** `cloud-shade.ts` draws it once, and then one strip in each picture. It holds the whole planet and is finest around the town.

**The finished skin of the land is kept in pages.** The ground is cut into squares of 128 texels, from a centimeter to over a kilometer for each texel. Each square is the shader of the ground, run once from straight above, and kept in one layer of an image: its color, whether snow or water lies there, its slope, how much of the sky it sees, and how high one has to look up toward the star to see past what stands around. A pixel looks up in a table which page has texels of its own size, reads it, and adds the light. `pages.ts` decides which pages there are, `ground-pages.ts` draws them, and `shaders/land.ts` reads them.

## Reasons for the details

- **The map of the pages** is x and z around the town. Farther out it keeps areas, so one map holds the whole planet and no page is wasted. The point opposite the town is its whole rim.
- **Pages of all widths share one image.** An image with a level for each width would have to follow the eye. A page stays where it is until nobody has looked at it for the longest time.
- **A picture draws a few pages, the widest first.** While a fine page is missing, the next wider one shows, and the fine one appears within a quarter of a second. Nothing waits, and nothing pops.
- **When there are more pages than room**, all texels grow by a tenth of a level at a time. Otherwise two halves of a picture would push each other out.
- **The star turns by 2.5 degrees** before the pages near the eye are drawn anew for its shadows, a few in each picture. Under a high star shadows are short, so the angle grows with its height, to 23 degrees for one that stands halfway up. The light itself is worked out for each pixel and never waits.
- **Shade that is too old fades.** The table says for each page how much its shade still counts. When the star hurries, or when a lamp takes over from it, small relief keeps its slopes and loses its shadows for a moment. No shadow points the wrong way, and none jumps.
- **Single grains, mirrors, and lamps** depend on the eye or are finer than a texel, so they stay with the pixel. So do craters, whose shadows change their length all day.
- **Only land that no wave reaches is read from pages.** The shore and the water keep their programs.

## Consequences

- Whatever changes the look of the ground has to say where, or a page shows what was there before: see `GroundMap.changedSince` and `Floor.takeChanges`.
- A page takes 153 KB of the card's memory: 115 MB for the 768 of medium quality, 57 MB for the 384 of low, 153 MB for the 1024 of high. Until 28 December it was half as much again. Slope, open sky, and horizon now have eight bits each instead of sixteen, which lie closest to each other around level ground, and chance hides their steps.
- A card that refuses this much memory, and clouds, seas without land, and two futures side by side, keep the way for each pixel.
- Two futures side by side lie on one ground with two skins, so the ground is worked out for each pixel there, as before.
- The page of the program takes pages. The tools still take pixels unless they are told otherwise: `land: 'pages'` in a file for `tools/shoot.ts`, and `npm run measure -- --pages`.

## Measured

On an M1 Pro at 2160x1350, medium quality, Mars, milliseconds of a whole picture:

| View           | Pages | Pixels |
| -------------- | ----- | ------ |
| from the hill  | 61.6  | 70.2   |
| halfway        | 51.4  | 72.7   |
| beside a house | 79.1  | 86.8   |
| from orbit     | 68.5  | 61.5   |

The ground's own share fell from 35.1 to 12.9 ms on the hill and from 38.5 to 14.6 halfway. But every picture became about 10 ms dearer, even one without ground, objects, or pixels. About 4 of these were the processor: it looked for the pages in view again for every picture, although nothing had moved. That is repaired and not measured again.

The other 5 to 6 ms are not explained. A count of all calls to the card, on Mars from the hill with nothing moving, is the same with pages and without them, but for five more textures that are bound: no page is drawn, nothing is uploaded, cleared, or made smaller. Two guesses are left. The card may have waited for the processor and lowered its clock, or the 180 MB of pages may cost something by themselves. A new measurement tells the first one apart, and one with low quality, which has half as many pages, the second. Until then, pages stayed behind the switch. The next section says what came of it.

Pages and pixels were compared in software, at 240x150 and low quality, from the same commit or from two that differ only in what the picture does not show. On Mars from the hill, 0.4% of the pixels differ by more than 8 of 255, and none by more than 19. Above the town of TRAPPIST-1e, 19% differ by more than 8, and the largest difference is 84: pages are softer there, and small dark marks in bright sand grow fainter. No picture shows a shore yet, where the land goes back to its own program, and pages have not been judged in motion or at full size.

## The second look, 28 December 2026

The Mac measured pages again in a town: Mars, seed 3, year 40, on an M1 Pro in Chrome without a window, at 1440x900 points and medium quality. The table holds the middle of 15 pictures, in milliseconds. That was before the changes below, and nobody has measured the speed since.

| Medium quality                       | Town by day | Town at evening |
| ------------------------------------ | ----------- | --------------- |
| Two pixels per point, pixels         | 89          | 97              |
| Two pixels per point, pages          | 60          | 69              |
| Two, pages, one sample               | 45          | 51              |
| Two, pages, one sample, half as wide | 28          | 31              |
| One pixel per point, pixels          | 54          | 63              |
| One pixel per point, pages           | 36          | 43              |

So pages save 29 to 33% of a picture in a town. The ground had been about half of it: without any ground, a picture took 42 ms instead of 89 by day, at two pixels per point.

Nineteen views were drawn both ways on the Mac, at 1440x900 and medium quality: streets, hills, and heights on Mars, Maren, TRAPPIST-1e, Titan, an icy world, and one with craters, by day, at a low star, and at night. Near the eye, pages are as sharp as pixels or sharper in all of them. From 400 m, ripples and slabs show that pixels had lost. These faults came to light and are repaired:

- **Rock lay in yards that machines had cleared,** in squares of 20 m. Every second map of what has settled looked like a place without a town.
- **Drifts of snow glowed on their dark side,** because the light inside of snow knew only the triangles.
- **Heaps ended at a straight line,** where the map for a page was too small for what the page looks up beyond its edge.
- **Lamps drew relief far beyond their light.**
- **Stones near the eye had no hollows around them.**
- **Pages waited in an unfair order** for new shadows, so some never got them.

In motion, pictures with pages that arrive were compared with pictures that waited for all of them. Over 20 m of a street at twelve pictures in a second, and through an hour of dusk, at most 0.14% of the pixels differ by more than 8 of 255. On the way down from orbit it is up to 1.2% for a moment, where a finer page is still missing. While two years pass, up to 0.5%.

What is still worse than pixels: snow at 8 to 15 m on the icy world has about a tenth less fine contrast. Stones seen from 30 m up lack the dark rim at their foot, because `Floor.sketch` leaves it out of texels wider than 5 cm.

With fewer pages, texels grow. At 2160x1350, 512 pages instead of 768 look the same in a street, and lose about a sixth of the fine contrast in the middle of the picture from 100 m above a town. With 384, that view has 5 to 9% less of it than with pixels.

## The blind judgment, 28 December 2026

Somebody who had not made the pages, and did not know which picture was which, compared the 19 pairs at full size and enlarged. The order was drawn by chance and opened only after the last judgment.

| Better | Views                                                                                                                                                                                                                    |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Pages  | much: Mars from 400 m, TRAPPIST-1e from above. Clearly: Mars from 100 m, in the open, and close by day, Titan from above, the world with craters from above and in its street. Hardly: four more |
| Same   | six, all of them hills, streets, and lamps at night                                                                                                                                                                      |
| Pixels | hardly: the street of the icy world                                                                                                                                                                                      |

No border of a page was seen anywhere. Pages lost nowhere clearly, so no world and no place keeps the old way. The gain is large from above and over open ground, where pixels leave soft, empty patches, and small in most streets. The judging has two limits: pages show more stones and grain, so whoever knows this can guess which is which, and still pictures say nothing about motion.

Three faults of pages came to light all the same. All of them are open:

- **Blocks in the open lie flat like lids,** seen from 30 m up. `middle.ts` lets a block rise out of the map as texels grow from 5 to 14 cm, because closer by, blocks are bodies. The floor has texels on either side of that, but pages of 8 cm lie in the middle, and draw every block at a quarter of its height. Two lines repair it: blocks that have risen fully at 8 cm, in `middle.ts`, and dark rims at the foot of stones in texels up to 17 cm, in `floor.ts`. Drawn on the Mac, the stones then have their dark sides, rims, and shadows, and the sand between them stays sharp. The two lines are not in yet, because the Mac is changing `floor.ts`.
- **The walls of large, shallow craters show a net** from above. It is not a fault of the light or of rounding: these craters belong to the relief of the ground, and the uneven rims that `middle.ts` gives them show the cells of the noise once a page draws them sharply. Pixels blur them.
- **Smooth snow near the eye has faint upright lines,** about 0.3 of 255 strong. Two guesses were tried and taken out again, because a picture on the Mac stayed the same: another pattern of chance for the eight bits, and heights in whole instead of half floats.

The net of holes at the edge of snow on TRAPPIST-1e is in both ways, and is a matter of the snow.

The speed has to be measured again with the pages as they are now, and an iPad has to be tried.

## Who still reads the map around the eye, 28 December 2026

Before the pages, `floor.ts` drew the skin into six layers of 1536 x 1536 texels around the eye. They stayed when the pages came, and with their coarser copies they were the largest thing on the card: 151 MB. These still read them:

- soil that people have heaped on their houses,
- the shore, which waves change all the time,
- the eyes for heat and for the ground,
- ground for which there are no pages: two towns side by side, a card without the room for them, and the first moments of a world.

The first repair had missed the soil. It took the maps away on Mars, and a pair of pictures showed that the roofs near the eye had lost their relief. For what is left, half as many texels do. In twelve views of Maren and Mars, from the edge of the water to orbit, no difference to 1536 can be seen even enlarged: on average it is at most 0.1 of 255, and at most 0.04% of the pixels differ by more than 16. So with pages the maps are 768 wide and take 38 MB. High up, where nobody reads them, their room goes back to the card.

One kind of town was not among those views. On a drawn world, `r45`, the first people settled less than about 4 m above the sea, so all ground within 200 m of them counts as shore. In the narrow maps, footprints and tracks end 12 m from the eye, because a texel of the second map is then 16 cm wide and prints are left out above 12 cm. The streets lost their tracks, the ground between them was smooth, and puddles covered it. Letting prints into the narrow maps brought back the tracks and left the smooth ground. So where more than a quarter of the ground in the middle of a town is shore, the maps stay 1536 wide, and there they take 151 MB as before. Whether that is so is settled once for each world, because a map that changes its width has to be drawn anew at once. Of 24 views from the edge of the towns on Maren, TRAPPIST-1e, and Earth, the four that differ most from the wide maps show no such loss.

Fewer pages were tried as well. With 512, the tracks of wheels on Mars are blurred seen from 20 m up, so medium quality keeps its 768.
