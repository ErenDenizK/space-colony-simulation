# 0029: Homes that answer their world

- **Status:** proposed
- **Date:** 2026-12-25

## Context

Every house on every planet was one of six crates. `objects/` now designs four more ways to build, and says which of them fits a world and its builders. All their versions together would be more than the page and the first build are worth.

## Decision

Six crates come with the first ship and are used up first. Every later house follows from the world and from who built it: whoever came by ship builds in one way, and whoever was born here in another. A house keeps the shape in which it was begun.

23 of the 63 homes are made, each in two shapes. A plan for any other one gets its nearest relative, in this order: the same hands, the same matter, the same cold, the same weight.

## Reasons for the details

- **Counted, not guessed.** We planned the homes of 2,000 generated colonies. Of these plans, 1,229 find exactly their home, 594 one that is a step off in weight, 163 one that differs in the frozen soil at its feet, and 14 one that differs in both. None gets the wrong hands or matter. With only the homes of our own planets, 199 would.
- **Cost.** The 46 meshes take 32.1 MB with all their levels, and roughly 15 to 20 minutes of one processor after a change to the tool. A town loads only its own versions, which is four of them on Mars.
- **Shapes change walls, not seeds.** Two seeds of a home in `objects/` differ by millimeters. So the second shape of a home takes other values for its length or its windows.
- **A lot names the builders.** At first a house followed from those who moved in first. In a colony that still lives, nobody knows them on the day it is begun, so the house would have changed its shape later. Now a lot decides, with the share of those between 18 and 36 on that day who were born here, because they found the new households.
- **Earth walls come out of the ground.** Strangers said that the printed house of Mars hovers. In `objects/`, a coil on frozen ground stands on short feet, so that its warmth does not thaw the soil. We give every coil its closed foot instead, because dry loose soil below the floor keeps the warmth in as well. Coils stand 20 cm deeper than drawn and rammed walls 15 cm, both measured from the lowest ground around their outline.
- **The way in is felt out.** A design says where its path begins. The tool walks from there up the steps until a leaf stands in the way. The doors of homes do not open yet, so people go in through a door that stays shut.
- **The soil is the planet's.** Rammed walls and coils carry a share of the color of the ground outside. The page mixes it in, so one mesh serves red and gray worlds.

## Consequences

- A home that is designed and not made breaks nothing. It only looks like its relative.
- A row of two shapes repeats itself. More shapes cost 0.7 MB each.
- A visitor who returns to a year finds the same houses, because the way to build follows from the day a house was begun and not from the day that is shown.
