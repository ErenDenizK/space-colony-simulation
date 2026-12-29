# 0040: One light for every person who ever lived

- **Status:** accepted for the new face. The face itself waits for the owner.
- **Date:** 2026-12-25

## Context

The owner's direction for the interface: every person is a point of light, and the century is a strip made of these points. The strip has to hold a colony of 46 people that dies in year 14, and one of 4,967 people who lived in it over a hundred years.

## What was tried

All four were drawn from real runs: Venus with luck 4, Mars with 1 and 3, Undine with 4, the starless planet with 1, and the imagined planet 12 with 2 and 3.

| Idea | What came of it |
|---|---|
| **Long exposure.** A thread for each life, and a light at its head | The threads of a large town grow together into an orange slab. It is an area chart that glows |
| **Left behind.** The living travel as one cluster, and whoever dies stays at their day | A bar chart of deaths, and a block of light that says little |
| **River.** Threads on both sides of an axis | The slab again, only symmetrical |
| **Windows.** One light for each person, at the day on which they came | Chosen |

## Decision

A person has exactly one light. It stands at the day on which they landed or were born, it burns while they live here, and it cools to an ember when they are gone. It never moves.

- **It can be read without a number.** The founders go out one by one on the left while others come on at the right. In a town that grows old, the lit part wanders. In a disaster, lights go out over the whole width at once. When a colony dies, the strip is dark.
- **It can be counted.** In year 69 of a town of 1,600, the last twenty lights are twenty people.
- **Every light is somebody.** Pointing at one tells who it is, and leads to that life.
- **It gives nothing away.** How wide the band is follows from who has come so far. No scale has to know how large the town will be.
- Children stand near a parent, so families form threads by themselves. Lights keep a distance from each other and are packed in a spiral, so a band is as wide as people came in that time.
- Light adds up as light does (`light-field.ts`). A canvas would turn a crowd into a flat patch.

## Consequences

- The height of the band shows how many came in a time, not how many live there. How many live there is how much of it burns, and the number stands below.
- Two futures need two strips, one above the other. Up to the day on which they part, both are the same.
- A person who came by ship and one who was born are not told apart, except that ships bring clusters.
- The strip can have any size (`lamps.ts`). The distance between the lights is the largest, in steps of 15%, with which everybody finds room, and below 2.7 pixels the lamps shrink with it. On 320 x 28 pixels, 4,967 people stand about one pixel apart. There, a crowd is a texture, and single lights are seen only on a screen with two or more pixels to a point.
- So a town that does not fit gives something away after all: its lights are closer together from the first day on. On 1200 x 128 pixels with one future, none of the six runs that were tried needs that. Two futures of a large town do. If a colony outgrows its strip while it lives on, all of its lights move once.
