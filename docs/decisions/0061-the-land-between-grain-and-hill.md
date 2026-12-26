# 0061: The land between grain and hill

- **Status:** proposed
- **Date:** 2026-12-26

## Context

At a door, the ground was rich. From 95 m, it looked sprayed. Fine detail has to fade as pixels grow, but nothing between half a meter and ten meters took its place, and that is what one sees from a hill or from the air.

## Decision

- **One number leads.** It says how deep loose ground lies over the rock. Where it is thin, plates of rock look out, with dark gravel and blocks around them. Where it is deep, sand lies in rows of ridges. Most places are in between and stay quiet.
- **The world decides how much there is of each.** `src/view/middle.ts` derives the shares from air, wind, ice, rain, and snow. The forms are in `src/view/shaders/middle.ts`.
- **What a texel cannot show fades to its mean.** A share of rock stays a share, so the ground keeps its tone from every height.
- **Relief goes into the map of heights, and color into one function.** Slopes, puddles, and snow follow the relief by themselves: snow fills the troughs between ridges.
- **Plates and walls are one rock.** Both take their color from the layer at their height.
- **Rock is stained by the land.** It keeps the light of its layer and takes two thirds of its color from the dust around it. Before that, it caught the eye before the homes did.
- **People clear their yards.** They break out whole plates near ways and doors, and small stones lie beside the lane. Soil that they have heaped up holds no rock and no craters.

## Reasons for the details

- **An outcrop ends in single plates.** Each plate has its own height, and sand covers the low ones first. No edge becomes a line.
- **Cells get their numbers from whole numbers.** They are the same on every graphics card, and a script can compute them as well.
- **Gravel took the place of two soft patterns.** They were 47 and 610 m wide, had no cause, and were what looked sprayed.

## Consequences

- To find all of this takes 20 to 40 reads. Done for the color of every pixel, it cost about 47 ms per picture on a laptop. So it is done once for each map: the view from the hill of Mars went from 139 ms to between 70 and 82. The maps of the floor have a second half that keeps four numbers: rock, gravel, sand, and how light a place is. A pixel reads them once.
- Beyond the maps, a pixel gets only the mean shares, from two reads of noise.
- The image of the maps is twice as large in memory: 6 layers of 1536² texels take about 150 MB at medium quality.
- The maps grow with the height of the eye.
- This relief only bends the light, so a ledge has no body. Its shadow is searched for in the map of heights, up to pixels of 0.8 m. Farther away it has none.
- An object under soil reads the same maps, which know only the plain. Whoever adds a form to them has to ask what it does on a heap.
- Proportions come from numbers in search results and from memory. We could not open pictures from drones or orbiters while making this.

## What was tried and dropped

- **Cracks bent by fine noise.** Rock looked like dried mud. Joints are nearly straight.
- **A color for each plate from any layer.** Orange lay beside gray like a patchwork.
- **All cracks open and dark.** The plates looked like tiles.
- **Hollows of the land that gather sand.** Their map knows heights only to a few centimeters, and we think that its steps drew a grid beside a landing pad.
- **Ridges on half of a snowy land.** The snow between them drew stripes over everything.
