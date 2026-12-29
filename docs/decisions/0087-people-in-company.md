# 0087: People in company

- **Status:** proposed. It is built, tested, and drawn on a real card, but nobody has watched it in motion yet
- **Date:** 2026-12-29
- **Belongs to:** all scenes in which people are outside. [The architecture](../architecture.md#errands) explains the parts

## Context

People outside looked as if they waited for a bus. They stood side by side and looked the same way: of the pairs who stood together for more than five seconds, none faced each other. All grown people had one height, and the color of a suit was chance. On a slow day, figures became other people in sight, and one person could be outside twice. Nobody ever met more than one other person on purpose, and nobody came home to the window that one watches.

The record knows far more than that. It holds partners, parents, friends, quarrels, homes, trades, illness, and deaths. A visitor sees almost nothing of it in the first days.

The page of a living town comes to rest at about hour 0.77 of the day (read in `src/app/visit.ts`, not seen in a browser). Few people were outside then.

## Decision

**Who belongs together can be seen, and all of it comes from the record.** Where the record does not know something, the picture claims nothing. Where it has to choose an hour or a place, that is invented, and the architecture says so.

- **A person is recognizable.** Everybody has their own height, and a household dyes its suits in one tub. On a slow day, a figure keeps its person until a door has shut behind it.
- **The tie decides the distance and the direction** (`stance.ts`, `arriving.ts`). Partners stand 0.7 m apart, and strangers 2 m where there is room. Those who came to be with each other stand in an open arc and look at its middle. Two who don't speak never go together.
- **Circles meet in the evening** (`circles.ts`, `meeting.ts`). Three to five people, read from the oldest friendships and the families, come to the same place at the same hour as long as they are a circle. Only `circlesOf` knows where a circle comes from. The core may later say who eats at which table, with up to ten people, inside a house, or alone.
- **A visit is one visit.** Guests stay for the evening, and the room shows them with their host. Children play near the school until it gets dark.
- **The watched window lives.** Those behind it go out and come home, and the room does not become empty because of an errand.
- **The sick stay in,** as far as the record tells who is ill.
- **The place of the dead stays empty** in their circle for half a year of colony days, and the others still come. The page names who is missing and since when. It says nothing about what anybody feels.
- **Where the hour never changes,** circles and visits take turns of 8 hours, because no dusk can call people together.

Not one rule of the colony changes, and no stored run. The core only got a function that names the sick, and a name for a limit that it already had.

## What was measured

All of this was counted without a picture, in eleven towns that were played as the page plays them, before and after. "Face" means that both have the other within 60 degrees of where they look. Pairs count if they stand together for more than five seconds. Those at a rail look out on purpose and are left out of the shares.

| At hour 0.77, for 300 s | People outside | Time with a standing group | Groups of three or more that have arrived | Pairs that face each other |
|---|---|---|---|---|
| Mars, 36 people | 1.9 → 5.9 | 0% → 100% | 0 → 1 | none → 2 of 3 |
| Mars, 117 | 5.8 → 21.2 | 16% → 100% | 0 → 4 | 0 of 2 → 22 of 25 |
| Mars, 603 | 34.9 → 33.6 | 25% → 100% | 1 → 7 | 0 of 5 → 17 of 28 |
| Maren, 38 | 2.6 → 7.6 | 8% → 100% | 0 → 2 | 0 of 1 → 5 of 7 |
| Maren, 120 | 6.0 → 18.8 | 13% → 100% | 0 → 4 | 0 of 1 → 23 of 28 |
| Maren, 602 | 34.0 → 35.1 | 25% → 100% | 0 → 5 | 0 of 2 → 17 of 20 |
| Undine, 33 | 8.5 → 10.3 | 40% → 26% | 0 → 0 | 0 of 2 → none |
| Undine, 120 | 6.7 → 20.0 | 39% → 100% | 0 → 4 | none → 16 of 20 |
| Locked world, 48 | 7.0 → 19.4 | 1% → 100% | 0 → 3 | none → 25 of 30 |
| No star, 120 | 20.9 → 35.5 | 5% → 100% | 0 → 5 | none → 14 of 15 |
| Venus, 34 | 0 → 0 | 0% → 0% | 0 → 0 | none |

- **The goal was that 7 of 10 pairs face each other.** At this hour, 141 of 176 do. Over one full day it is **missed**: 142 of 222, and only 44 of 96 in towns with days. The others mostly stand before a stone, or wait on the way to and from school.
- **Over a full day,** the towns with days had 9 to 128 changes of person in sight, apart from Venus, and now have none, and nobody is outside twice any more (up to 56% of the time before).
- **A group of three or more that has arrived somewhere** is there on a full day in nine of the eleven towns. Before, there was none. In the small town on Undine, they are mourners at a stone. The small town on Mars has none on that day, and on Venus nobody is ever outside.

**A plan costs more.** In milliseconds on an M1 Pro on which other work ran too, in the towns of 600. Before is the median of two runs, and after is one run, once the circles of a day were kept:

| Plan of who goes where | Mars before | Mars after | Maren before | Maren after |
|---|---|---|---|---|
| The first one, at hour 0.77 | 53 to 56 | 119 | 109 to 110 | 122 |
| A later one on a slow day | 2.1 to 2.3 | 6.6 | 2.1 | 5.9 |
| A later one in a flight through the years | 6.5 to 6.7 | 16 | 7.2 to 7.7 | 13 |
| Everybody's steps, for each picture | 1.0 | 2.0 | 1.3 | 2.2 |

The slowest later plan took 35 ms before and 42 ms after, and the slowest first one 132 and 144 ms. The rest is spread over finding the errands and the walks. The first plan also looks for free ground for circles and games.

**What a stranger saw.** Somebody who knew nothing of this work looked at 14 pictures of five evenings, 11 with the change and 3 without it. In each of the 10 new ones that showed people, they named the same groups that the record has, although some of those who stood behind others were miscounted. Nobody was said to wait for anything. What they disliked: everybody stands in one pose with hanging arms, partners at 0.7 m merge into one body from some sides, and there is no shadow at anybody's feet.

## Consequences

- A new reason to stand together only needs a circle, and its place, distances, and headings follow.
- Whatever changes who is outside changes what happens at every door and site. Some tests looked at one second of one town, and had to say what they wait for.
- **The plan is over the 4 ms of [decision 0082](0082-nothing-freezes.md),** as the first one was before, and in a large town the first one takes about half of its limit of 250 ms for a gap. Whoever makes that work go in pieces has to include the search for ground.
- **The first evening has no circle.** In 35 runs that were read, on all presets and ten drawn worlds, no circle exists on days 0, 1, or 5, and each has one on day 10. While the ship is still a home, almost none of them could be seen in the first 30 days. The core would have to give ties among those who land.
- Those in suits still come closer than 0.7 m at doors and in bends.
- In a dying town, too few are left who belong together, so its evenings stay empty.
- On decks in the clouds nobody walks at all, because the plan of such a town has no paths.

## What was not tested

- **It was drawn as single pictures, and as eight of one evening, 8 s apart.** Nobody has watched yet how people turn around a door or go home, and nobody has looked at guests in a room or at children at play. In two views of a gap in a circle, one could count that somebody is missing, but not feel it.
- **What it costs on a page** beside the drawing, and on a tablet, is unknown.
- **Illness** was always put into a run by hand in the tests.
