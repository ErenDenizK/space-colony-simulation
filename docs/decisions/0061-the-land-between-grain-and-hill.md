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
- **People clear their yards.** Plates and blocks end near ways and doors.

## Reasons for the details

- **An outcrop ends in single plates.** Each plate has its own height, and sand covers the low ones first. No edge becomes a line.
- **Cells get their numbers from whole numbers.** They are the same on every graphics card, and a script can compute them as well.
- **Gravel took the place of two soft patterns.** They were 47 and 610 m wide, had no cause, and were what looked sprayed.

## Consequences

- The function reads the noise about ten times and the map of the town seven times. That is little for a map that is kept, and much for every pixel of every picture. Until the skin of the ground is kept in pages, it runs per pixel.
- Until then, the maps of the floor also grow with the height of the eye.
- This relief only bends the light. A ledge has no body and throws no shadow of its own.
- Proportions come from numbers in search results and from memory. We could not open pictures from drones or orbiters while making this.

## What was tried and dropped

- **Cracks bent by fine noise.** Rock looked like dried mud. Joints are nearly straight.
- **A color for each plate from any layer.** Orange lay beside gray like a patchwork.
- **All cracks open and dark.** The plates looked like tiles.
