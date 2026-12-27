# 0073: A survey before the landing

- **Status:** proposed. The page draws the trial on it since [decision 0078](0078-the-first-picture-of-a-founding.md), and nothing of that is published
- **Date:** 2026-12-27
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and step 1 of [the picture of a founding](../working/founding-picture.md)

## Context

In a founding that takes time, the rules know four buildings on the first day, and fifty more follow. If the picture laid out the town from what stands there, each new site would move streets that somebody is looking at. So a surveyor goes over the ground before anybody lands, and draws a sheet with a lot for everything that may come in 40 years. The rules say what is built next, and the sheet says where.

[![The plan of the trial from above](../look/founding/plan.jpg)](../look/founding/plan.jpg)

A first sheet was drawn, and an art director judged nine pictures of it. Four faults could not stay: nobody was there, stakes threw the shade of a house, the frame cut the giant that the moon belongs to, and the ship leaned against three buildings. This page describes the second sheet.

## Decision

**The sheet is a file, and a tool draws it.** `node tools/survey.ts` writes `shared/founding-trial.json`: the ship, the eye of the quiet window, the heap, the field of the dead, the square, streets, yard, shelves, pad, and 101 lots, each with its way to the square. It may change until the trial has landed. A test draws the sheet anew and compares every byte.

**People choose what gives the place its character, and the land decides the rest** (`src/view/survey/outline.ts`). The ship, the square, and where each street begins were chosen by hand. Streets along the water keep an even distance from the ground that storms flood, so they bend where the shore bends.

**Lots lie along streets** (`lay.ts`). Each kind takes the nearest free ground on the rows that suit it, and whatever finds none gets ground behind them with a way of its own. A test guards what must hold on any sheet: 1.1 m between any two walls, 1.65 m from every way to every wall, dry and level ground, nothing in the circles of ship and pad, nothing close before the eye, no way over a pile, over the dead, or under the soil of the full heap. A rover keeps 3.4 m from the middle of its street to any wall. Each version of a building has its own door, so the way and the pile of a lot follow from that door (`approach.ts`). People enter a greenhouse by the one tunnel that opens at its gate.

**A plot gets its lot by its number** (`places.ts`). The next building of a kind takes the next lot of that kind, or that of a wreck that fell 100 days before its stakes. The foundry of the robots keeps its lot for good.

**The ship stands alone.** It is the landmark of the town, and a landmark needs sky or empty ground on both sides. In the quiet window, a lot costs up to 220 m more when it looks out within 10 m beside the hull. What stands right behind the hull is hidden and costs nothing, which is where the oxygen plant of the robots went. For the first 59 days nothing stands beside the ship, and a test keeps it so.

**What stands in the window should be seen there.** A lot costs more the more it hides of the first houses, or the more they hide of it, and during the first 1,000 days a building goes up to 70 m farther for that (`sight.ts`).

**Whoever marks a lot also clears it.** No slab of rock and no puddle is left on any lot, in the yard, or before the ramp, from the first day on. Before, two of the first four plots were staked out in standing water. The sand stays as it was, and cleared ground ends here and there and never along a line.

**A ship brings the ground that it needs.** The sheet knows the circle of the ships for 12, 36, and 80 people. It refuses the one for 200, which is wider than the streets around it leave room for, instead of drawing it through them.

**More room is another sheet.** `addLots` appends one, and all that was drawn before stays, to the byte.

## Why this town

- **The window sees a story from left to right.** The ship stands at the left. The yard lies before its ramp, so one sees who carries what. The ruined foundry of the robots closes the view across the square. The first houses and the clinic stand in a bow around the green. That bow is the heart of the town. Courts of three houses each were considered and left out: a court takes 38 m of street for three houses instead of four, and the level ground is short already.
- **The shelves stand along the road from the hold to the square,** and the window looks along their row. So all eight of them take as much of the picture as one.
- **The green stays open.** Nobody builds between the ship and the water, so whoever lives aboard looks at the sea, and somebody who walks along the strand passes close to the eye.
- **The dead lie apart, between the heap and the town,** with the sea in front of them. From every stone, at least three of five directions between southwest and west reach the water past every building, and a test looks along each. No lot is closer than 10 m, and what hums by day and night, such as a reactor, keeps 85 m.
- **Work is inland, homes are at the water.** On Maren the wind comes from the sea, from 220 degrees, and carries dust and noise away from the homes. Greenhouses climb the gentle slope behind the town, because each tunnel follows the ground by itself.
- **From the heap,** people look over the dead and the ship to the houses and the sea.

## What was tried and left out

Some twenty arrangements were drawn from above and as a sketch of what the window sees.

- **Rows alone** left five to ten buildings without ground. Ground behind the rows gave them a place, and at first some of it lay on the green and beside the ship. So the green, the view of the first greenhouse, and the sea side of the dead are now written down as open.
- **A water plant beside the dead** was allowed at first. It stood between the stones and the sea, and a second sheet would have added a workshop there. That row is gone. The first repair only guarded a distance, though, and claimed the view: nobody had looked from a stone. The test now does.
- **The heap where the brief had it** covered the place for later ships and the road to its own back. It now stands farther out, and the pad lies between it and the greenhouses.
- **A pad farther north** lay on a slope of ten percent. Where it lies now, the ground differs by about 0.8 m within 13 m, and no free place is better by much. The picture does not level the ground under a pad today, because a pad belongs to no structure (`settleGround` in `shown.ts`). It has to before anybody sees this one, or the lower side hangs in the air.
- **A lane that crosses all streets at the foot of the hill** cost eight houses at the water. It now begins at Works Road.
- **More lots than anybody needs** pushed houses out of the town. Their number now follows the greediest of 24 rehearsals for each kind, not a round guess. Those were lived by a crew. Families need the same or less in 23 of 24, and one lacks a house from year 37 on. Then `addLots` adds a sheet. No tool warns of that yet, and somebody has to look before year 35, which is 76 real days after the landing.
- **A price for leaning on the ship that grew from nothing** let corners look out behind the hull, and a corner is what spoils an outline. Now even the smallest one costs 130 m of way.
- **Luck only moves things by meters.** All 24 sheets of the present outline have ground for everything. "maren 16" was chosen: its first 37 houses are 160 m from the square on average, those of the others 157 to 165 m, the window shows 40% of the first fourteen, where others show 34 to 38%, and only two buildings of the first 700 days look out beside the ship, where others have three or four.

## What it costs, and where it ends

- **Houses are 7 m farther from the square** than on the first sheet, where they were 153 m away. That is what a ship that stands alone costs.
- The file has 95 kB, and 16 kB when compressed. Only a page that shows such a colony loads it. Drawing one sheet takes 11 to 25 seconds, so the page must not do that while somebody watches.
- **Two buildings still look out beside the ship.** The second greenhouse comes on day 60 with a crew, and between day 240 and 260 with families, about 20 m to the left of the hull. The second foundry comes between day 360 and 480, far behind its right side. Both are low.
- **It hides some houses still.** Of the first fourteen, two do not show at all, and one hardly does.
- In 24 rehearsals of 40 years, which are 87 real days, no building was without a lot and none changed its lot. That was measured on the first sheet, which had as many lots of each kind. The greediest took all 101, and the trial itself takes 81. In 100 years, eight of eight needed more on an earlier sheet with 107 lots, one of them 44 more houses. The level ground is full then. Before day 87, somebody has to draw streets on new ground.
- The outline was drawn for one cape. It turns with the front of a town, and on Mars and TRAPPIST-1e every building finds ground as well. What was placed by hand does not: on Mars, the yard lies in a street, and on TRAPPIST-1e, the way to the heap leads through water. So a person has to look at each new place first.

## Open

- **When the sheet is frozen.** It may change until the trial lands, and never after that.
- **Who draws the second sheet,** and whether a visitor sees the surveyors at work.
- **Whether the ship stays for ever.** The sheet keeps its ground free, and only the owner can say what becomes of it.
