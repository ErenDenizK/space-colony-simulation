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
| Mars | 96, 33, and 88% | 209, 181, 160 | 26, 31, 24 | Differ, all three |
| r2 | 38, 0, and 0% | 83, 0, 7 | 23, 92, 93 | Differ, all three |
| Maren | 92, 92, and 100% | 57, 56, 61 | 9, 9, 6 | Alike |
| TRAPPIST-1e | 100% each | 45 each | 5 each | Alike |
| r1 | 0% each, after 14 years | 0 | 99 each | Alike |
| r3 | 0% each, after 13 to 14 years | 0 | 82, 91, 92 | Alike |

*Measured with `node tools/three-lives.ts mars maren trappist-1e r1 r2 r3` on rules 21. Rules 20 gave the same two worlds.* The three places were chosen by a rule about the planet, but that rule was written after the lives at all five or six proposed places of these worlds had been seen. So 36 more drawn worlds were asked, 4 to 40 without 14, 32 with ground among them. On rules 20, all three lives differed on 1 of them (r27), and at least two of the three on 7. Worlds 23 to 40 were asked again on rules 21: on none do all three differ, and on 4 of 16 at least two.

**Why so few.** The rules know light, warmth, and the year of a place, and nothing of its ground, its water, or its wind. Other numbers would not help either: with the wind halved, the heat from below tripled, or the energy for water doubled or halved, the number of towns alive moved by no more than two in ten on any of the six worlds, and people by a tenth at most (10 lucks each at one place, a quick trial whose output was not kept). The council evens it out. Only who lives from panels feels where they are.

**A reader without context** saw only the words of the page for six worlds. They named the worst place and the main reason on both worlds that count: no power through the long night, so cold and hunger. They were right about r11, Maren, and r18 as well, and wrong about r12. That half of the goal is met, with one reader. Afterward, some words were changed where this reader had stumbled, and nobody has read the new ones.

## Decision

- **Three places, as different as they can be in what the rules know** (`src/core/land/prospects.ts`): power that is sure in the darkest weeks, warmth, and then the kind. The first is the one where one can live best, if there is one.
- **The page says what decides, and where nothing does.** What people would live from comes from the function with which the council chooses its generators. An older wording said on 3 of 12 worlds (4 to 22) that the place hardly matters, and was wrong. The rule of today came out of these three, so only worlds 23 to 40 test it: on rules 21 it was right on 9 of 11 by the three signs above (10 of 11 on rules 20). Where it says that the place *can* decide, lives differed on 2 of 5. One of the two misses, r29, has 120 °C at one place and −66 °C at another, and the page now names a warmth as unequal as that. The signs are blind to when a town dies: on r38, which counts as alike, towns lasted 27, 14, and 21 years on rules 20.
- **Nothing is promised of the ground.** Walls and craters are named as what they are, a view.
- **The eye falls onto natural ground** (`src/view/standing.ts`) and stands at the height of a person. A hand turns the head. From one place to the next, the hour stays and the one melts over the other.
- **A landing builds the world again,** because a town levels its ground.

## What speaks against it

- The first visit to a place waits until its world is built.
- The ground near the eye is the weakest part of the picture (R50), and here one stands on it with nothing else to see.
- Not every sentence can be checked by eye. On Maren, the place where the land ends over the sea shows a flat plain from the height of a person, and hardly any sea.
- On arrival, all three lights may lie on the far side of the planet, as on Maren. The words say so, and the panel leads there as well.
- Only a proposed place can be touched, and not any other spot.
- The program of the lights is not in the rehearsal, which would cost every visitor something for a switch that is off. Like all late programs it is made in the background, and the lights come once it is ready. Nobody has measured its first draw on a real card.

## What has to come first

A rule that reads the land and that nobody there can repair, as [the landing place](../working/landing-place.md) asks: ore, soil, or the depth of the ice. Then the same six worlds are asked again.

## What an independent checker found

A helper that had not built it looked for faults and found eleven. The two worst: after any life the page stopped moving, and undoing a change could leave the eye on ground that nobody had leveled. All are repaired, in one round. Without the switch, the checker found nothing that changes, and `node tools/same.ts` finds 21 of 21 colonies the same as before.

## How it looks

| One can live here | The beautiful place, by day |
|---|---|
| ![A level plain on Mars at dusk, with a hill far away](../look/landing/mars-where-one-can-live.jpg) | ![A wall of colored layers over a plain on Mars](../look/landing/mars-the-beautiful-place.jpg) |

[The comparison](../look/landing/mars-compared.jpg), opened. Drawn on a processor.

## Hands

Whoever stands at a place only turns their head. The wheel does nothing there, and the keys for the planet and the system first let go of the place. While the whole system is in view, the panel and its lights are gone, and pulling the orbit belongs to `outside.ts`. Places are looked for again once the orbit rests.
