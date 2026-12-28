# 0062: The skin of the land in pages

- **Status:** accepted. Pages are the usual skin since 2026-12-28, see [the second look](#the-second-look-28-december-2026). `?land=pixels` works the land out for each pixel, for comparing.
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
- Every tool can draw both ways: `land: 'pixels'` in a file for `tools/shoot.ts`, and `npm run measure -- --pages`.

## Measured

On an M1 Pro at 2160x1350, medium quality, Mars, milliseconds of a whole picture:

| View           | Pages | Pixels |
| -------------- | ----- | ------ |
| from the hill  | 61.6  | 70.2   |
| halfway        | 51.4  | 72.7   |
| beside a house | 79.1  | 86.8   |
| from orbit     | 68.5  | 61.5   |

The ground's own share fell from 35.1 to 12.9 ms on the hill and from 38.5 to 14.6 halfway. But every picture became about 10 ms dearer, even one without ground, objects, or pixels. About 4 of these were the processor: it looked for the pages in view again for every picture, although nothing had moved. That is repaired and not measured again.

The other 5 to 6 ms are not explained. A count of all calls to the card, on Mars from the hill with nothing moving, is the same with pages and without them, but for five more textures that are bound: no page is drawn, nothing is uploaded, cleared, or made smaller. Two guesses are left. The card may have waited for the processor and lowered its clock, or the 180 MB of pages may cost something by themselves. A new measurement tells the first one apart, and one with low quality, which has half as many pages, the second. Until then, pages stay behind the switch.

Pages and pixels were compared in software, at 240x150 and low quality, from the same commit or from two that differ only in what the picture does not show. On Mars from the hill, 0.4% of the pixels differ by more than 8 of 255, and none by more than 19. Above the town of TRAPPIST-1e, 19% differ by more than 8, and the largest difference is 84: pages are softer there, and small dark marks in bright sand grow fainter. No picture shows a shore yet, where the land goes back to its own program, and pages have not been judged in motion or at full size.
