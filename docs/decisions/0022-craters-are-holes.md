# 0022: Craters are holes

- **Status:** proposed
- **Date:** 2026-12-25

## Context

Craters looked like a picture of craters on flat ground. Large ones were shallow dents in the mesh. Small ones only bent the light: no wall hid anything, no rim cast a shadow, and the two kinds knew nothing of each other. Somebody who stands at a rim should be able to guess how deep the hole is, under a low sun and under a high one.

## Decision

- **One definition, no list.** `src/view/craters.ts` lays 20 grids over the planet, each finer than the last. A number drawn from the cell says whether a crater lies in it, where, how large, and how old. The mesh and the shader compute the same numbers, so the same crater is there from orbit and from its rim, down to a few meters. Nothing has to be stored or sent to the graphics card.
- **Real height where triangles are small enough, and depth for the eye elsewhere.** A crater with more than three triangles per radius is dug into the mesh. For the others, the shader follows the line of sight down to the wall. The far wall shows, and the near one hides behind its rim.
- **All light comes from the profile.** The normals of the mesh leave craters out, and the shader adds their slopes at every size. No light jumps where the mesh takes over.
- **Shadows are computed, not looked up.** The shader knows where the ray to the star leaves a crater and how high the rim is there. One number, the height of that ray above the rims in meters, runs through all sizes. A small rim can therefore stand out of a large shadow into the light. The shadow maps leave rims out, and the widest one leaves out craters altogether.
- **Shade is not black.** The lit wall shines into the hole, by the geometry of a spherical bowl. The same number says how much sky the floor still sees.
- **Age decides the shape.** Slopes creep, so old craters are shallow bowls with round rims. A young one wipes out what is older and has blocks around it. If it is large, light and dark ground has slid down parts of its wall. How ages are spread, and where small craters gather, is in decision 0071. The five youngest large ones on a world without air have bright rays.
- **People change them.** Around a town, small craters are filled, and nobody builds in one. Where people walk, the mesh has every crater in full, so that feet and houses meet the ground that one sees.
- **A town without air looks at a crater wall.** A hill of 13 m shows a level plain as thin lines. The choice of a site now counts the rims behind the town, so the plain rises toward the eye. It leaves worlds with air alone.

## Consequences

- No new texture is needed. A pixel visits up to 20 cells, and reads the noise once for each crater whose wall it lies on and three times for each crater whose rays can reach it.
- On a software renderer at 480 by 300, one picture of the Moon took 31 to 46% more processor time than before, and one of Mars from 9% less to 4% more, or 26% more from orbit. That is one run of four pictures each, on a busy machine. Nobody has measured it on a graphics card. Building a world takes as long as before, within the noise.
- What the shader digs has no outline. A small crater at the edge of a hill does not cut into the skyline.
- Whatever stands in a crater that only the shader knows would hang in the air. No such crater is left within 340 m of a town. Farther out, blocks can stand a little too high.
- Shadows end on the slope at the place itself. Where a large crater bends strongly within the width of a small one, the edge of the small one's shadow is a little off.

## What was tried and dropped

- **Patches of rock and gravel in every young crater.** They had outlines and looked like stickers. Only craters deep enough to cut through the dust show rock now.
- **Terraces as full rings.** From orbit they looked like the grooves of a record. Now only parts of a wall slide.
- **Shadow maps for craters.** Their pixels are up to 6 m wide, and every triangle of a rim showed as a tooth.
