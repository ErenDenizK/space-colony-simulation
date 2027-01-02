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
| Where ice covers everything, or where the sea leaves no land at the chosen latitude, the town was founded on the sea floor, and nearly all its buildings found no place | Ice without a shore is the ground, and people land on the nearest land that there is |
| Worlds without air had no mountain at all, whatever their relief, and the least relief still gave cliffs | Impacts and faults raise mountains everywhere, and weather turns them into other kinds. Below 1.5 km of relief, a planet turns into a plain |
| Ground that lava keeps covering was full of craters, and a volcano of 1 km appeared at once | Heat buries craters, and lava builds the volcano |
| Sentences told of frozen air where none was frozen, of molten rock below an ice sheet, and of masks at 90 °C, and were silent about polar nights and weak gravity | Each sentence reads the number that it speaks of |
| Leveled ground of neighbors added up | Each leveled ground ends where the next one begins |
| Long buildings stood at the height of their door, over ground that was leveled through their middle | Both take the middle |
| Fields and tunnels lay over ridges and hollows, and houses with their backs over cliffs | A place may rise by 5 m and bend by 1.5 m from the middle to the edge of what is built there, on all sides |
| Lots reached out of the circles that stood for them | Lots are compared as rectangles |
| Dust, fog, and closed clouds hung in a vacuum | The air that is left after freezing carries them, or does not |
| Air that froze on the dark side lay as snow on the day side | Frozen air lies where the gas above it keeps it there, and only below its triple point |
| Under 20 bar or in deep dust, a town 200 m away was gone | The air of the picture is ten times too shallow, so its depth levels off |
| Air high up cooled to 20 K and below zero by night | It keeps the warmth that the planet gives off |

Causes that were found and not repaired stand on [the board](../working/board.md#strange-worlds-found-on-2-january).

![Left as it was, right as it is: a planet under ice, and one that is nearly all sea](../look/strange-worlds-towns.jpg)

## What was measured

| | Before | After |
|---|---|---|
| Worlds with a number that is none or that nature forbids, or a broken sentence, of 785 | 11 | **0** |
| Worlds by lot whose town lies under the sea or its ice, of the first 200 | 11 | **1** |
| Of 54 worlds by lot: things that hover by more than 0.6 m over ground or doorstep | 3,042 on 31 worlds | **649 on 19,** nearly all rows of panels at the far edge |
| Buildings other than panels that hover by more than 1.5 m, and the worst | 43, and 9.9 m | **4, and 2.7 m** |
| Things buried by more than 2.5 m | 382 on 9 worlds | **4 on 3** |
| Pairs that cut into each other | 100 on 18 worlds | **5 on 3** |

"Before" is the same tool on the commit from which this work began, for 47 of these 54 worlds.

**Three strangers rated 19 pictures blind,** seven presets and twelve worlds by lot that nobody had looked at, all from the hill in the evening. The worlds by lot got 6.1 of 10 on average and the presets 6.1, with medians of 6.7 and 5.7. A first round had shown most worlds by lot at noon and the presets in the evening, which was our mistake, and gave 5.2 against 7.2. So **flat noon light costs more than any world does**. That round also found the town under the sea of r1011. Models judged, and not people.

**The goal is not wholly reached.** Towns still stand wrong in places, and r1001 burns white in its evening without air.

![Six of the twelve worlds by lot](../look/strange-worlds-by-lot.jpg)

## What it costs

- **The presets keep every number** to the last bit, and the land of all of them its heights. So do 500 of 507 worlds, presets and the first by lot. In the others, air high up is warmer now.
- **17 of the first 1,000 worlds by lot are others than before.** Eleven float a little higher, or take to the air. Six are another planet altogether (r213, r590, r675, r690, r939, r996), because their first draw would no longer pass. An old link to one of them opens that other planet, and colonies there live differently. **This belongs into the next version of the rules,** so nobody should merge it without one.
- **Some buildings stand elsewhere.** On Titan, 33 of 137 moved by a place, because two tunnels had cut into their neighbors. On TRAPPIST-1e it was 4 of 33, on the starless planet 1 of 83, and on the others none. The loved frames have to be drawn again before the merge.
- No program of the graphics card was added. One number that was always 0 now says how wide a bank may be.
