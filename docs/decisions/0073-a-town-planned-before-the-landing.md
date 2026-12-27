# 0073: A town planned before the landing

- **Status:** proposed. The page draws the trial on it since [decision 0078](0078-the-first-picture-of-a-founding.md), and nothing of that is published
- **Date:** 2026-12-27
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and step 1 of [the picture of a founding](../working/founding-picture.md)

## Context

In a founding that takes time, the rules know four buildings on the first day, and fifty more follow. If the picture laid out the town from what stands there, each new site would move streets that somebody is looking at. So a surveyor goes over the ground before anybody lands, and draws a sheet with a lot for everything that may come in 40 years. The rules say what is built next, and the sheet says where.

[![The plan of the trial from above](../look/founding/plan.jpg)](../look/founding/plan.jpg)

## Decision

**The sheet is a file, and a tool draws it.** `node tools/survey.ts` writes `shared/founding-trial.json`: the ship, the eye of the quiet window, the heap, the field of the dead, the square, streets, yard, shelves, pad, and 101 lots, each with its way to the square. It may change until the trial has landed. A test draws the sheet anew and compares every byte.

**People choose what gives the place its character, and the land decides the rest** (`src/view/survey/outline.ts`). The ship, the square, and where each street begins were chosen by hand. Streets along the water keep an even distance from the ground that storms flood, so they bend where the shore bends.

**Lots lie along streets** (`lay.ts`). Each kind takes the nearest free ground on the rows that suit it, and whatever finds none gets ground behind them with a way of its own. A test guards what must hold on any sheet: 1.1 m between any two walls, 1.65 m from every way to every wall, dry and level ground, nothing in the circles of ship and pad, nothing close before the eye, no way over a pile, over the dead, or under the soil of the full heap. A rover keeps 3.4 m from the middle of its street to any wall. Each version of a building has its own door, so the way and the pile of a lot follow from that door (`approach.ts`).

**A plot gets its lot by its number** (`places.ts`). The next building of a kind takes the next lot of that kind, or that of a wreck that fell 100 days before its stakes. The foundry of the robots keeps its lot for good.

**What stands in the window should be seen there.** A lot costs more the more it hides of the first houses, or the more they hide of it, and during the first 1,000 days a building goes up to 70 m farther for that (`sight.ts`).

**A ship brings the ground that it needs.** The sheet knows the circle of the ships for 12, 36, and 80 people. It refuses the one for 200, which is wider than the streets around it leave room for, instead of drawing it through them.

**More room is another sheet.** `addLots` appends one, and all that was drawn before stays, to the byte.

## Why this town

- **The window sees a story from left to right.** The ship stands at the left. The ruined foundry of the robots closes the view across the square. The first houses and the clinic stand in a bow around the green. That bow is the heart of the town. Courts of three houses each were considered and left out: a court takes 38 m of street for three houses instead of four, and the level ground is short already.
- **The green stays open.** Nobody builds between the ship and the water, so whoever lives aboard looks at the sea, and somebody who walks along the strand passes close to the eye.
- **The dead lie apart, between the heap and the town,** with the sea in front of them. From every stone, at least three of five directions between southwest and west reach the water past every building, and a test looks along each. No lot is closer than 10 m, and what hums by day and night, such as a reactor, keeps 85 m.
- **Work is inland, homes are at the water.** On Maren the wind comes from the sea, from 220 degrees, and carries dust and noise away from the homes. Greenhouses climb the gentle slope behind the town, because each tunnel follows the ground by itself.
- **From the heap,** people look over the dead and the ship to the houses and the sea.

## What was tried

Some twenty arrangements were drawn from above and as such a sketch.

- **Rows alone** left five to ten buildings without ground. Ground behind the rows gave them a place, and at first some of it lay on the green and beside the ship. So the green, the view of the first greenhouse, and the sea side of the dead are now written down as open.
- **A water plant beside the dead** was allowed at first. It stood between the stones and the sea, and a second sheet would have added a workshop there. That row is gone. The first repair only guarded a distance, though, and claimed the view: nobody had looked from a stone. The test now does.
- **The heap where the brief had it** covered the place for later ships and the road to its own back. It now stands farther out, and the pad lies between it and the greenhouses.
- **A pad farther north** lay on a slope of ten percent. Where it lies now, the ground differs by about 0.8 m within 13 m, and no free place is better by much. The picture does not level the ground under a pad today, because a pad belongs to no structure (`settleGround` in `shown.ts`). It has to before anybody sees this one, or the lower side hangs in the air.
- **A lane that crosses all streets at the foot of the hill** cost eight houses at the water. It now begins at Works Road.
- **More lots than anybody needs** pushed houses out of the town. Their number now follows the greediest of 24 rehearsals for each kind, not a round guess.
- **Luck only moves things by meters.** Of 24 sheets with the same outline, 22 have ground for everything. "maren 2" was chosen: its first 37 houses are 153 m from the square on average, those of the others up to 160 m, and the window shows 40% of the first fourteen, where others show 32%. An earlier sheet had them at 138 m, but there houses stood behind houses, doors opened into piles of panels, and a water plant drew from dry ground.

## What it costs, and where it ends

- The file has 95 kB, and 16 kB when compressed. Only a page that shows such a colony loads it. Drawing one sheet takes about 11 seconds, so the page must not do that while somebody watches.
- **It hides some houses still.** Of the first fourteen, three do not show at all and one hardly does.
- In 24 rehearsals of 40 years, which are 87 real days, no building was without a lot and none changed its lot. The greediest took all 101, and the trial itself takes 81. In 100 years, eight of eight needed more on an earlier sheet with 107 lots, one of them 44 more houses. The level ground is full then. Of each kind alone, twelve more oxygen plants still fit, eleven houses, five reactors, and four foundries, but no greenhouse, workshop, school, wind turbine, or solar field. Before day 87, somebody has to draw streets on new ground.
- The outline was drawn for one cape. It turns with the front of a town, and on Mars, TRAPPIST-1e, Titan, and the starless planet every building found ground as well. What was placed by hand did not: on Mars, the yard lies in a street, and on TRAPPIST-1e, the way to the heap leads through water. So a person has to look at each new place first.
