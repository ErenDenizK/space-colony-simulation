# 0104: Water answers to what it touches

- **Status:** on trial, behind a switch that is off
- **Date:** 2027-01-02
- **Belongs to:** C25 and R29 in [the plan](../plan.md), on top of [the sea](0014-the-sea.md) and [the rain](0081-storms-bring-rain.md)

## The goal, written before the work

On five worlds (Maren, Undine, TRAPPIST-1e, Titan, and one by lot), judges who know nothing of the work choose the new pictures, and short rows of pictures in motion, in at least 8 of 10 pairs, with at least one whole point more on average. It costs at most 2 ms for a picture on an M1 Pro. Worlds without a liquid stay as they are, to the bit. With less than that, the switch stays off.

## Context

Rain wetted the ground, and every world was dry again after three to four hours, all at once. Only the ground mirrored what stands on it: a wet deck beside a lit window was black. The sea knew twelve boulders and the cells of the rafts, and ran through boats and breakwaters as if they were not there.

![Six pairs, before on the left and after on the right: Undine and a world by lot after rain, TRAPPIST-1e with more air, Maren, Titan twelve hours later, and a breakwater in a storm](../look/water-answers.jpg)

## Decision

**The switch.** `src/view/wet-switch.ts` holds it. `?water=new` and `?water=old` choose one of the two in the address, and `VITE_WATER` does in tests and tools. While it is off, every shader has the same text as before, and no world is drawn differently.

**The ground keeps its water for as long as its air lets it.** `dryingIn` in `showers.ts` works out how fast wet ground dries from the light of the star, the wind, the density of the air, and how much vapor that air can hold ([Penman 1948](https://doi.org/10.1098/rspa.1948.0037)). The liquid seeps away by its weight and how thick it flows. `waterAfter` then follows one number in millimeters: what stands, and below that what lies in the skin of the soil, which dries fast at first and then slower and slower. Maren is nearly dry after 12 hours, and Titan after two days. Mounds turn pale first, and hollows and the foot of a house stay dark.

**Whatever is wet and level mirrors the picture itself.** Decks, flat roofs, and steps join the image that puddles had already, and so does the sand that a wave has just left. Where water stands, it is a clear image. Where it only runs off, lamps and windows are drawn out toward the eye.

**Roofs shed their water** in threads that follow the slope, and stop soon after the rain.

**One map tells the sea what stands in it.** `sea-standing.ts` draws how far off the nearest side is, how large that thing is, and which way leads out. Foam gathers on the side that the waves hit and runs off behind, short waves come back from the side, and the lee is calm. A thing of another kind needs one line, and no code in the shaders.

## Tried and dropped

An image of rafts, houses, and boats in the open sea, looked up in the picture as for puddles. The waves of Undine tear it to grains, and the water lost its even shine. It may be worth another try on a calm lake.

## What is invented

- The first 1.2 mm of a shower lie in the soil, and below 0.7 mm it dries more slowly.
- The air holds three quarters of the vapor that it could, on every world.
- Lamps in wet ground get up to eleven times their light, and only where they far outshine the sky. The picture draws a lit window hardly brighter than white paper, and by night it outshines a wet floor a thousand times.
- How wide the foam lies and how far it runs off.

## What the judges said

Three judges who knew nothing saw eleven pairs, each in an order of its own: two for each world, and a breakwater in a storm on Undine. A twelfth, at the shore of TRAPPIST-1e, was left out, because its camera stood before a workshop and showed no shore.

| Pair | New against old, points of three judges | Chosen |
|---|---|---|
| Undine in the rain, a row | +3, +3, +2.5 | new |
| By lot (r129) in the rain | +2.5, +2.5, +2 | new |
| Undine after the rain | +2, +2, +1.5 | new |
| By lot (r129) drying, a row | +1, +1.5, +1 | new |
| Maren drying, a row | +1, +1, +1 | new |
| TRAPPIST-1e drying, a row | +0.5, +0.5, +1 | new |
| Maren at night | +0.5, 0, +0.5 | new |
| A breakwater in a storm, a row | 0, 0, +0.5 | equal |
| Titan after the rain | -0.5, -0.5, -0.5 | old |
| Titan drying, a row | -0.5, -0.5, -0.5 | old |
| TRAPPIST-1e after the rain | -0.5, -0.5, -1 | old |

That is 7 of 11 and 0.8 points on average, and so **less than the goal**. They called Titan murky, and found hard black blotches and white worms in the glitter of TRAPPIST-1e and on the sides of rafts.
