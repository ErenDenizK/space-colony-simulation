# What remains to be done at the sea

Left on 26 December 2026 by the session that looked after `sea.ts`, `shore*.ts`, `open-sea.ts`, `water.ts`, and `mirrored-sky.ts`. The largest gain for the time stands first. Nothing here has been begun unless it says so.

On the Mac, two views at sea took 129 and 148 ms after the last steps, and 181 and 190 before them. The goal is 16.7.

## Waves from maps

- **A visitor would notice** nothing, if it is done well, except that the picture moves more smoothly. If it is done badly, the sea repeats itself from above.
- **Size:** large. **Depends on** pictures in motion, from the hill, from above, at a flat angle, and in a storm.
- **What it can gain:** leaving out all waves saved 16 ms of 168, before land and water had programs of their own. Measure that row again first. If it is below 5 ms now, leave this and take the next point.

The design:

1. Once for each picture, before the scene, draw the shape of the waves into one square map of 512 texels (`RGBA16F`, with smaller copies). A pixel of water then reads it, where it now adds up ten sines and reads one texture six times.
2. The map holds the slope along x and z, the height of the crest in deviations, and the square of the slope. The last one says after averaging how much roughness was lost, as in `buildChop`.
3. One copy covers 20 lengths of the shortest long wave, which is 4 times `tiles[0]` in `seaScale`.
4. Every wave has to fit into the copy a whole number of times. So round the wave vectors in `seaState` to multiples of 2π over that width, and take each frequency from the rounded length. `swellAt`, `swellHeight`, and the map then use the same waves, and whatever floats still sits on the drawn water. `sea.test.ts` should check that.
5. The two widest layers of short waves go into the same map. Their axes need whole numbers too, such as (4, 1) and (5, −2).
6. The two finest layers stay what they are. They fade out a few dozen meters from the eye anyway.
7. Farther away, read the map a second time at another scale and turned, each with a weight of √½, so that no eye can count the copies. The rule `clear` in `chopAt` says when a copy has to give way to roughness.
8. Gusts and the shelter of the shore change only the short waves. So the map keeps long and short ones apart, or the short ones get their strength from a mean value. This is the open question of the design.
9. Near the shore, `freeSwell` fades the long waves out, and `SURF` takes over. That stays.
10. The map costs a quarter of a million pixels in each picture. Do not draw it when no sea is in sight.

## Far water with fewer triangles

- **A visitor would notice** smoother flights. From the air and from orbit, water fills half of the picture and more, and most of its pixels are worked out twice or more often, because the rings of the mesh are thinner than a pixel there.
- **Size:** medium. **Depends on** the light of open water, see the last line of this point.
- From the hill it gains little, about 1 ms by estimate. All water in sight lies within 8 km there, and waves lift the mesh up to 6 km.
- Merge the triangles of the deep into blocks of 16 rings by 8 corners. Where two blocks differ, the coarser one takes up the corners of the finer one along the border, so no gap can open. Every ring is turned by half a step against the next, so steps have to be 1 or even.
- A test can prove the seams without a picture: the edges that belong to only one triangle must be the same before and after.
- The surface is a ball. A side of length `s` cuts off `s² / 8R`, so keep `s` below about 6 km.
- `open-sea.ts` works out the shade of clouds and the gusts at the corners. With large triangles that would blur them. Read both in the pixel again first. Since the small map of cloud shade, that is one or two reads.

## The sharp corner in the coast beside the town of Maren

- **A visitor would notice** on every flight along the coast that two straight pieces of beach meet in a point. A coast bends.
- **Size:** medium. **Depends on** whoever owns `terrain.ts`. It moves land, so houses may move too, and the towns of all worlds with a sea need a look.
- The land has the corner before the town levels anything. Neither the triangles nor the map of the coast makes it, so `coastAt` cannot round it. The other landforms change nothing there, and without mountain ranges there is no land at all in that place.
- The likely cause is `rangeHeight`. It builds a crest from `1 − |n|`, which has an edge, and here one crest runs into the sea. Nobody has tested the edge alone.
- Two ways: give the crest a round top everywhere, which changes the mountains of every world. Or round only the coast around a town, by blurring the distances in `coastAround` over about 40 m, digging the tip away, and filling the bays with beach. The second one keeps the mountains and fits what waves do.

## The sea from orbit has become darker

- **A visitor would notice** a deeper blue. Maren's sea from orbit went from about (194, 199, 205) at 6532b00 to (174, 184, 198) at a69f853. Land and clouds there stayed within 4 of 255. Nobody chose this, so the old tone is the goal.
- **Size:** small once the cause is known. **Depends on** nothing.
- The cause is not known. One picture of a69f853 had the open water cut into stripes. In each, one step was put back: the exact sum of the mirrored sky, the light in the pixel, the gusts in the pixel, all three, the old field of clouds, and the edge of the sea. No stripe stood out, and their means lay within about 2 of 255 of the untouched one.
- So the new programs for open water are probably not to blame. One doubt is left: nobody checked that this patch of water is drawn by them and not by the program of the shore, where the stripes had no effect.
- The two pictures also had different sizes, 800 by 500 and 480 by 300. So first draw the orbit at 6532b00, 99d9c0f, and a69f853 in one size. If the difference is still there, search the merges between them. Since then, `chartOf` has changed the waves far from the town, so look at the newest state as well.

## Smaller things

| What a visitor would notice | Size | Depends on |
|---|---|---|
| Foam looks like soft noise from close by, not like bubbles and torn threads | medium | the maps of waves, or it is built twice |
| Plates of ice stop at cliffs as if they were cut, and no spray stands there | medium | branch `work/shore-shell` (7528282) has unfinished lines for it |
| On some worlds (r104, r22, r67), the edge between two kinds of shore can still be seen as an edge | small each | nothing |
| A storm is felt too little at the shore: water climbs at most 1.7 m | medium | places of the houses, which stand above that height |
| Seas of methane, seas under weak gravity, and seas without wind have had the fewest looks | small each | nothing |
| Towns on ice keep their height when the ice moves | medium | the ground under towns |

## What nobody has seen

After the split into programs and the light at the corners, only Maren was drawn: from the hill, in a storm, from 95 m above, at night, and from orbit.

- TRAPPIST-1e, Titan, and a town on rafts (r418) with the new programs.
- Any sea in motion. Look for light that jumps between triangles, and for borders between two programs that show while the eye moves.
- The border between land and shore from a few meters away.
