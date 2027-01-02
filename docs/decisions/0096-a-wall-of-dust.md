# 0096: The front of a storm of dust is a body that comes and goes

- **Status:** a trial behind a switch that is off. Eren chooses among three directions
- **Date:** 2027-01-02
- **Belongs to:** the fifth moment in [every minute has its light](../look/light.md), and row R12 of [the plan](../plan.md)

## Context

A storm of dust was an even veil. It had no place, came from nowhere, and went nowhere. Eren asked for a storm that swallows the evening, in which the light of one house stands for a settlement beside how terrible and how invisible everything around it is.

## Decision

**The front is one body in the air, and every eye looks at the same one.** The pass that draws the air marches through it once. So the street, the hill, and space need no versions of their own, and houses, hills, and lamps vanish in it at their true distance.

**Its law follows from the world** (`src/view/dust-front.ts`). Cold air runs under warmer air as water runs over a floor: height follows from the square of the wind, over gravity and the difference in heat. Dust follows from loose, dry, unfrozen ground, from gusts that can lift grains, and from the depth of the storm in the record. A world without one of these has no front, and no world is named.

**It takes as long as a real one, by the calendar of the colony.** A planet in the picture is about a hundred times smaller than in truth. So the front needs the hours that a real one would from the horizon to the town, and not the minutes of the short way in the picture. In the shared colony, which lives thirty times as fast as we do, all of it passes in 9 to 19 minutes.

**Nobody learns of it too early.** It sets out behind the horizon with the first day of the storm in the record. When that storm ends stays unknown, as [0074](0074-nobody-knows-the-end.md) asks. Behind the front lies the veil of the storm as before.

**Light comes through the means that exist.** The front takes the star from the ground and the air behind it. Its dust over the town goes into the same number as that of a storm, so the eye, the light on walls, and the [lamps of a dull day](0089-lamps-on-a-dull-day.md) follow without a rule of their own.

## Three directions

| Word | What one sees |
|---|---|
| `wall` | A brown wall with billows, lit along its crest, dark at its foot |
| `night` | Nearly black, much higher, leaning over the town, with sparks inside |
| `river` | Sand that runs along the ground in streams, below a clear sky |

They differ only in the numbers of `MANNERS`. On the page, `?front=wall` in the address switches one on, and in the lab `front: { kind, hours }`, where hours count from the moment at which it reaches the town.

## What speaks against it

- **Sparks in dust contradict [0084](0084-one-weather.md),** which keeps the sky dark where no lightning is known. Flashes in dust are known on Earth, and on Mars only sparks of centimeters. If Eren chooses `night`, he also decides this.
- A front in the picture is higher than the same share of its air would be, because the air of the picture is pressed flat. Heights between worlds keep their order.
- While years race by, no front is shown, because it would only flash. It fades within a second then. A storm of the record begins on a step of ten days, and its front is gone after 4 to 10 hours. So on an ordinary run hardly anybody meets it. The lab and the shared colony show it best.
- The air of the whole scene thickens with the town, and not with the place where somebody looks. So a hill outside the front is hazy as soon as the town lies in it.

## What judges said

Three models without context saw five moments on a hill and in a street, with the storm of today and with one direction, unnamed and mixed (2 January 2027).

| | First round, over today | Second round, over today | Where the storm is, and where it goes |
|---|---|---|---|
| `wall` | 6 of 6 | 3 of 3, on Mars | Yes, and yes: "the best of all" |
| `night` | 6 of 6 | 3 of 3, on the second world | Yes in the second moment, partly in the third, and yes |
| `river` | 2 of 6 | 6 of 6, narrowly | Partly, and partly |

They called the storm of today "a color filter that gets stronger". Between the rounds, gusts and the light of lamps came into both walls, and the river got a body that one sees from afar. **The second question was milder:** the first one asked for a storm that swallows the evening and leaves one light, and the second only for a storm that comes over a town in the evening. So the two numbers of the river cannot be compared.

What they still hold against them: the inside seen from the hill is nearly empty. `night` reads as a rain cloud on the pale world, and torn scraps hang at the edge of the wall. The river smears what stands behind it when it arrives, its edge looks like paint, and hill and street do not agree inside.

![The brown wall: Mars above, a pale world below it, and both from the air and from space](../look/dust-wall.jpg)
![The black wall](../look/dust-night.jpg)
![The river of sand](../look/dust-river.jpg)

An independent checker then found six faults in the code, all with the switch on, and they are repaired.

## What it costs

Measured on the workshop's Mac at 1440 by 900, the median of 40 drawings, twice each, Mars with the high quality, in milliseconds. The goal was 3 inside the storm, and it is missed.

| | Clear | Storm of today | Far off | Near | Inside |
|---|---|---|---|---|---|
| Hill, both walls | 50 | 51 | 53.5 | 55 | 56 to 57 |
| Hill, river | 50 | 51 | 53 to 54 | 56 | 57.5 |
| Street, both walls | 39 | 40 | 41 | 43 | 43 |
| Street, river | 39 | 40 | 41.5 | 43 | 45 |

The commit before this work took 49.6 on the hill and 36.9 in the street under a clear sky. That was measured an hour and a half earlier, and other work was merged in between. So on the hill a clear picture costs the same, and where the 2 ms in the street come from is not known. The sheets of both walls are from a state shortly before the last savings.
