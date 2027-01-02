# 0109: What is left in the street

- **Status:** proposed. It is built, tested, and drawn, but nobody has watched it in motion, and only agents have judged it
- **Date:** 2027-01-02
- **Belongs to:** [scene 4](../scenes.md#4-what-is-left), row R31 of the plan

## The goal, written before the work

Twelve towns on known and drawn worlds after 40 to 100 years. Somebody without any context sees two pictures of a street and names up to three things that the town has lived through.

- **Towns:** mars 3 after 60 years, trappist-1e 1 after 60, titan 1 after 70, starless 1 after 60, maren 1 after 80, and the drawn worlds r2 after 50, r9 after 60, r10 after 45, r12 after 45, r13 after 60, r18 after 60, and r20 after 100, each with luck 1 except Mars. They were chosen from their logs before a single picture was drawn.
- **Pictures:** the same eyes before and after, set by a rule and not by hand.
- **A town counts** if more of what is named is true by its log than not.
- **It is reached** with 8 of 12 or more, against at most 4 today, and if nothing stands there that the log does not know.
- **It is stopped** if a second round wins less than two towns.

## Context

Walls and ground already kept fires, quakes, impacts, and age. What happened to the people left nothing: a hunger, an illness, a strike, a house whose people died, and a death at work could only be read in the log.

## Decision

**Each blow leaves one thing that people would really have put there, and it carries the number of its line in the log.** Three designs of ten things were drawn: what people built against it, what was carried out and left lying, and what people keep on purpose. Six viewers without context said what had happened at each. The ones they understood best stay, and the winners come from all three designs.

| What happened | What stands there |
|---|---|
| A quake cracked a wall | A split piece of wall in clamps, held by two props |
| Hunger | Drawers, a tub, and half a drum planted with greens. Where nobody can live outside: scraped crates, a row of empty bowls, and a scale |
| An illness | Beds under an awning with a curtain and drip stands. Where nobody can live outside: a ward carried out through the lock |
| A flare broke machines | A burned cabinet beside a shelter of soil bags |
| A fire | A charred door, buckets of sand, and shovels |
| A great storm | An awning bent over and torn, in a drift |
| A house whose people died | One chair, cup, and pair of boots for each of them, small for children, before a shut door |
| A strike | Tools and helmets, thrown down |
| Somebody died suddenly | Stones with a helmet for each of them, boots, and a lamp |
| A visitor burned the stores | Black shelves, and what could be saved |

- **Nothing claims more than the log.** A first storm had a broken mast and solar panels. The log knows of no such loss, so only an awning is torn.
- **Nothing stands before a window or a door of its house, or on a way.** If a building has no other place, the next one is asked, and if none has, the thing is left out.
- **What stands stays.** A town that lives on is laid out again every few hours, and a thing keeps its place unless a street or a new building needs exactly that ground.
- **Touching it says the line,** and "You changed this" if the visitor did it.

What speaks against it: a town tells by single things at single houses, so somebody who looks along another street sees none of it. And the things are the same in every town of a kind.

## What was measured

![Six streets without and with what people left](../look/what-is-left.jpg)

Pictures of 960 by 600, drawn by the processor of a cloud machine, in the middle of the morning where a world has one. A rule set the eyes: 7 to 12 m before the thing nearest to the middle of the town, and before the nearest one of another kind. The same eyes saw the town before this work. All viewers were agents who knew neither the project nor the question behind it, and two of them saw each town.

| Twelve towns | Before | After |
|---|---|---|
| Read rightly by both viewers, first round | 2 | 11 of 11, one was not drawn yet |
| Read rightly by both viewers, final pictures | at most 3 | 12 |
| Somebody would stop and ask | at most 3 | 12 |

- **The hunger** on the airless world was drawn again after the repairs had moved it. Both of two new viewers named it, and food that was weighed out.
- **The three from before** are a crack in the ground on the world without a star, sand on Mars, which all viewers took for a storm in the second round only, and a patched roof that two took for a storm. That town had eleven great ones, but the patch has nothing to do with them.
- **Eight of the towns before were not looked at again** in the final round, because nothing in them had changed.
- **Time:** to lay out 30 to 34 things took 0.4 to 0.7 s in towns of 560 to 600 people, in about 300 steps. Most steps are below 25 ms and the worst was 87 ms, on a machine on which four other programs were drawing. Before the repair, it was 1.5 s with steps of up to 0.35 s.

An independent checker tried to break it in 35 runs. It found steps that were too long, things that moved while a town lived on, chairs that stood there before anybody knew that the house would stay empty, and deaths by cold and bad air that left nothing. All four are repaired, and a test holds the second. CI found a thing on the ground of a later scaffold, which is repaired as well.

## What is not good yet

- **The cracked wall still looks a little like a stage prop** to most viewers, because the house behind it is whole. Its crack is uneven now, and its ends are toothed.
- **Two cairns in one town look like copies.**
- **Helmets stop at three, and chairs at five,** however many died. The chairs are those of a household over two years, while the line tells of its last death.
- **No fire broke out** in the 35 runs of the checker, so what it leaves has been seen only as a sketch. The same holds for a strike, an empty house, a flare, and burned stores: nobody has judged them in a street.
- **Towns at sea and in the clouds** have none of it.
- **A house that grows later** may put up its scaffold where something stands already.
