# 0097: Choose where the ship comes down

- **Status:** proposed
- **Date:** 2027-01-02
- **Belongs to:** row R14 of [the plan](../plan.md), and [the landing place](../working/landing-place.md)

## The goal, written before anything was built

**One crew at three places of one world lives three lives that differ, on at least 4 of 6 worlds.** And whoever reads only what the page says before the landing foresees the main reason on at least half of those.

- **Six worlds:** Mars, Maren, and TRAPPIST-1e, and the first three drawn worlds that have ground: 1, 2, and 3. Nobody had looked at a life there before they were named.
- **Three places:** those that the program shows. The choice among the proposed ones reads the planet and never a life.
- **The same crew with the same luck,** 24 lucks for each place, 60 years, rules as they are.
- **Two places differ** if at least one of these does, and a sign test over the 24 pairs gives less than 0.01: 25 of 100 towns more or fewer alive in year 60, a fifth more or fewer people in year 30, or a quarter more or fewer deaths in the first 30 years.
- **A world counts** if all three pairs of its places differ.
- **The work stops** as a choice, and stays behind a switch that is off, if fewer than 3 worlds count.

## What came of it

**The goal is missed: 2 of 6 worlds, where 4 were asked and 3 were the limit.** So the choice is built and stays off. It opens with `?ui=edges&places=on`.

| World | Towns alive in year 60 | People in year 30 | Deaths in 30 years | The three lives |
|---|---|---|---|---|
| Mars | 96, 42, and 79% | 204, 185, 153 | 29, 33, 23 | Differ, all three |
| r2 | 33, 0, and 0% | 84, 0, 7 | 24, 93, 93 | Differ, all three |
| Maren | 92, 92, and 100% | 57, 59, 61 | 9, 8, 6 | Alike |
| TRAPPIST-1e | 100, 96, and 96% | 44 each | 5 each | Alike |
| r1 | 0% each, after 14 years | 0 | 99 each | Alike |
| r3 | 0% each, after 13 to 14 years | 0 | 82, 91, 92 | Alike |

*Measured with `node tools/three-lives.ts mars maren trappist-1e r1 r2 r3`.* The three places were chosen by a rule about the planet, but that rule was written after the lives at all five or six proposed places of these worlds had been seen. So 34 more drawn worlds were asked, 4 to 40 without 14, 32 with ground among them. All three lives differ on 1 of them (r27), and at least two of the three on 7.

**Why so few.** The rules know light, warmth, and the year of a place, and nothing of its ground, its water, or its wind. Other numbers would not help either: with the wind halved, the heat from below tripled, the energy for water doubled or halved, or three times as many quakes, people and deaths stayed nearly the same on all six worlds (10 lucks each). The council evens it out. Only who lives from panels feels where they are.

**A reader without context** saw only the words of the page for six worlds. They named the worst place and the main reason on both worlds that count: no power through the long night, so cold and hunger. They were right about r11, Maren, and r18 as well, and wrong about r12. That half of the goal is met, with one reader.

## Decision

- **Three places, as different as they can be in what the rules know** (`src/core/land/prospects.ts`): power that is sure in the darkest weeks, warmth, and then the kind. The first is the one where one can live best, if there is one.
- **The page says what decides, and where nothing does.** What people would live from comes from the function with which the council chooses its generators. Of 11 fresh worlds on which the page says that the place hardly matters, it was right on 10. An older wording was wrong on 3 of 12. Where it says that the place *can* decide, lives differed on 2 of 5.
- **Nothing is promised of the ground.** Walls and craters are named as what they are, a view.
- **The eye falls onto natural ground** (`src/view/standing.ts`) and stands at the height of a person. A hand turns the head. From one place to the next, the hour stays and the one melts over the other.
- **A landing builds the world again,** because a town levels its ground.

## What speaks against it

- The first visit to a place waits until its world is built.
- The ground near the eye is the weakest part of the picture (R50), and here one stands on it with nothing else to see.
- Only a proposed place can be touched, and not any other spot.
- The program of the lights is made when they are first shown. Before the switch goes on, it has to join what is tried out behind the opening picture.

## What has to come first

A rule that reads the land and that nobody there can repair, as [the landing place](../working/landing-place.md) asks: ore, soil, or the depth of the ice. Then the same six worlds are asked again.
