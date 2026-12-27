# 0073: A town planned before the landing

- **Status:** proposed. Drawn as a plan from above, not yet in any picture. Nothing in the page uses it
- **Date:** 2026-12-27
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and step 1 of [the picture of a founding](../working/founding-picture.md)

## Context

In a founding that takes time, the rules know four buildings on the first day, and fifty more follow. If the picture laid out the town from what stands there, each new site would move streets that somebody is looking at. So a surveyor goes over the ground before anybody lands, and draws a sheet with a lot for everything that may come in 40 years. The rules say what is built next, and the sheet says where.

[![The plan of the trial from above](../look/founding/plan.jpg)](../look/founding/plan.jpg)

## Decision

**The sheet is a file, and a tool draws it.** `node tools/survey.ts` writes `shared/founding-trial.json`: the ship, the eye of the quiet window, the heap, the field of the dead, the square, streets, yard, shelves, pad, and 107 lots, each with its pile and its way to the square. It may change until the trial has landed. A test draws the sheet anew and compares every byte.

**People choose what gives the place its character, and the land decides the rest** (`src/view/survey/outline.ts`). The ship, the square, and where each street begins were chosen by hand. Streets along the water keep an even distance from the ground that storms flood, so they bend where the shore bends.

**Lots lie along streets** (`lay.ts`). Each kind takes the nearest free ground on the rows that suit it, and whatever finds none gets ground behind them with a way of its own. A test guards what must hold on any sheet: 1.1 m between any two walls, 1.65 m from every way to every wall, dry and level ground, nothing in the circles of ship and pad, nothing close before the eye, no way over a pile, over the dead, or under the soil of the full heap.

**A plot gets its lot by its number** (`places.ts`). The next building of a kind takes the next lot of that kind, or that of a wreck that fell 100 days before its stakes. The foundry of the robots keeps its lot for good.

**More room is another sheet.** `addLots` appends one, and all that was drawn before stays, to the byte.

## Why this town

- **The window sees a story from left to right.** The ship stands at the left. The ruined foundry of the robots closes the view across the square. Ten of the first twelve houses stand in a bow around the green, and the other two behind the first greenhouse, left of the ship.
- **The green stays open.** Nobody builds between the ship and the water, so whoever lives aboard looks at the sea, and somebody who walks along the strand passes close to the eye.
- **The dead lie apart, between the heap and the town,** with the sea in front of them. No house stands beside them, and no lot is closer than 10 m.
- **Work is inland, homes are at the water.** On Maren the wind comes from the sea, from 220 degrees, and carries dust and noise away from the homes. Greenhouses climb the gentle slope behind the town, because each tunnel follows the ground by itself.
- **From the heap,** people look over the dead and the ship to the houses and the sea.

[![Boxes in the frame of the quiet window: at the landing, and after 3 and 12 houses](../look/founding/eye.jpg)](../look/founding/eye.jpg)

These are only boxes with the sizes of the buildings. Red marks are as tall as a person.

## What was tried

Some twenty arrangements were drawn from above and as such a sketch.

- **Rows alone** left five to ten buildings without ground. Ground behind the rows gave them a place, and at first some of it lay on the green and beside the ship. So the green, the view of the first greenhouse, and the sea side of the dead are now written down as open.
- **A water plant beside the dead** was allowed at first. It stood between the stones and the sea, and a second sheet would have added a workshop there. That row is gone.
- **The heap where the brief had it** covered the place for later ships and the road to its own back. It now stands farther out, and the pad lies between it and the greenhouses.
- **A pad farther north** lay on a slope of ten percent. Where it lies now, the ground differs by about 0.8 m within 13 m, and no free place is better by much. The picture does not level the ground under a pad today, because a pad belongs to no structure (`settleGround` in `shown.ts`). It has to before anybody sees this one, or the lower side hangs in the air.
- **A lane that crosses all streets at the foot of the hill** cost eight houses at the water. It now begins at Works Road.
- **Luck only moves things by meters.** Of 24 sheets with the same outline, 13 had ground for everything. "maren 10" was chosen: its first 37 houses are 138 m from the square on average, those of the others 142 to 151 m. The edge of the window cuts one of its first twelve houses.

## What it costs, and where it ends

- The file has 105 kB, and 17 kB when compressed. The page does not load it yet. Drawing it takes about 10 seconds on a busy machine, so the page must not do that while somebody watches.
- In 24 rehearsals of 40 years, which are 87 real days, no building was without a lot and none changed its lot. In 100 years, eight of eight needed more, one of them 44 more houses. The level ground is full then. Of each kind alone, twelve more houses or oxygen plants still fit, nine reactors, five foundries, and one workshop, but no greenhouse, school, or solar field. Before day 87, somebody has to draw streets on new ground.
- The outline was drawn for one cape. It turns with the front of a town, and on Mars, TRAPPIST-1e, Titan, and the starless planet every building found ground as well. What was placed by hand did not: on Mars, the yard lies in a street. So a person has to look at each new place first.
