# 0019: The land is rock under a cover

- **Status:** proposed
- **Date:** 2026-12-25

## Context

Sand, stone, soil, and the hill met in soft bands of color, or in a line where the hill began. Nobody could say why one ended and the other started. The foot of a hill was often behind the horizon, because the planet in the picture is small, so a wall seemed to float behind the town.

## Decision

- **Two heights instead of a blend.** Rock has a relief of its own, and loose ground lies on it with a depth in meters. Rock shows wherever its relief stands higher than the cover is deep. `src/view/terrain.ts` gives each place its depth, and `src/view/shaders/cover.ts` compares it with the relief of the rock. An edge between two grounds is then as ragged as the rock, and it has a cause.
- **The cause is where the depth comes from.** Walls shed what lies on them. It collects below as a steep heap of blocks, then as an apron that gets flatter and finer over up to 1,500 m. Where the ground swells, wind and rain have carried soil off, and it fills the hollows. Crests of mountains are bare. Water stays in low, deep soil. Snow fills the gaps between small stones first.
- **Hard and soft layers.** Each layer of a wall has a hardness. A hard one stands out as a step, and a soft one wears back into a slope that carries rubble. Gullies cut through all of them.
- **The plain rises toward a wall.** Within 2,800 m of the town, the ground climbs to the foot of a wall in a hollow curve, so that no foot disappears behind the horizon.
- **Sand as high as hills.** Where wind moves loose grains in dense air, wide plains carry dunes in long rows, about 100 m high. The town stands between two of them, so its horizon is not empty. Titan is the model.
- **Blocks are bodies.** `src/view/scree.ts` puts up to 5,000 blocks on the slopes. They belong to the mesh of the ground and have its light, shadow, and color. A block rests only where the slope can hold it.
- **From afar, less.** What is thinner than a pixel gives way to the mean of its surroundings. From orbit, land has few broad tones, and only walls stand out.
- **Cliffs meet the sea in one line.** Where triangles are large, their corners next to the water move onto its edge.

## Consequences

- No new texture is needed. Open ground costs up to three more reads of the noise per pixel. A wall costs nine more on top of that.
- The mesh of Mars has 854,000 triangles instead of 790,000. Building it takes 2.0 s of processor time instead of 0.8 s, and the world around it 2.3 s instead of 1.4 s. That includes the craters, which take the largest part. The blocks take 0.25 s. Nobody has measured the cost on a graphics card.
- A nearer hill or a crater can still hide the foot of a wall. On one of the worlds that the tests look at, one direction of 36 has a gap for another reason: two walls stand there at different distances.
- `test/view/land.test.ts` looks at six worlds for finite numbers, for walls without a foot, for blocks in the water or inside a slope, and for cliffs with teeth.

## What was tried and dropped

- **Drawn stones.** A stone that is only drawn has no height. At the low angle from which people see a plain, it looks like a dark flake. Blocks are bodies now, and the skin of the ground draws whatever is smaller ([0023](0023-one-ground-two-scales.md)).
- **Slopes taken from neighboring pixels.** They broke up into squares of two by two pixels.
- **Smooth noise for the relief of a wall.** Under a low sun it looked like flames. Sharp gullies and flat faces look like rock.
- **Rubble and thin soil at every distance.** From orbit they drew rings around each hill, like the contours of a map.
