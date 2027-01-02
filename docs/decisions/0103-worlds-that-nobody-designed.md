# 0103: Worlds that nobody designed are measured, and repaired by law

- **Status:** proposed on 2 January 2027. Built and measured on a cloud machine without a graphics card. Eren has not seen it
- **Date:** 2027-01-02
- **Belongs to:** row R25 of [the plan](../plan.md), "Worlds that people make are as good as ours"

## Context

Visitors draw worlds by lot and push dials to their ends within a minute. Our tests and our eyes stay with seven presets. The goal, written down first: of 200 worlds by lot and both ends of every dial, none gives a wrong number, an exception, a black or blown-out picture, or a town that stands wrong. And on 12 worlds by lot, a blind judge rates the picture not lower than that of the presets.

## Decision

**A tool looks where nobody does.** [`tools/strange-worlds.ts`](../../tools/strange-worlds.ts) knows four kinds of worlds: the presets, worlds by lot, one dial of a preset at its end, and all dials thrown at once. `numbers` goes through every value and every sentence of 785 worlds in three seconds. `towns` lets people live there for 30 years and finds what hovers, lies buried, stands in water, cuts into something else, or has no place at all. `jobs` and `light` draw such worlds and measure black, burnt, and empty pictures.

**Twelve finders each searched one corner, and others tried to refute them.** What was left was grouped by cause. Each repair is a law that reads numbers:

| Cause | Law |
|---|---|
| Where ice covers everything, the town was founded on the sea floor, and nearly all its buildings found no place | Ice without a shore is the ground |
| Leveled ground of neighbors added up | Each leveled ground ends where the next one begins |
| Long buildings stood at the height of their door, over ground that was leveled through their middle | Both take the middle |
| Fields and tunnels lay over ridges and hollows, and houses with their backs over cliffs | A place may rise by 5 m and bend by 1.5 m from the middle to the edge of what is built there, on all sides |
| Lots reached out of the circles that stood for them | Lots are compared as rectangles |
| Dust, fog, and closed clouds hung in a vacuum | The air that is left after freezing carries them, or does not |
| Air that froze on the dark side lay as snow on the day side | Frozen air lies where the gas above it keeps it there, and only below its triple point |
| Under 20 bar or in deep dust, a town 200 m away was gone | The air of the picture is ten times too shallow, so its depth levels off |
| Air high up cooled to 20 K and below zero by night | It keeps the warmth that the planet gives off |

Causes that were found and not repaired stand on [the board](../working/board.md#strange-worlds-found-on-2-january).

## What it costs

- **The presets keep every number.** Their facts are the same to the last bit, and so are those of 493 of 500 worlds by lot. In the other seven, a town floats so high that the old law had it at 50 K where nature has 80 to 110. Towns look for the best height, so about 15 of 1,000 worlds by lot float higher than before, and an old link to one of them opens a slightly different world. **This belongs into the next version of the rules,** which tonight's work on the rules raises anyway.
- **Some buildings stand elsewhere.** On Titan, 33 of 137 moved by a place, because two tunnels had cut into their neighbors. On TRAPPIST-1e it was 4 of 33, on the starless planet 1 of 83, and on the others none. The loved frames have to be drawn again before the merge.
- No program of the graphics card was added. One number that was always 0 now says how wide a bank may be.
