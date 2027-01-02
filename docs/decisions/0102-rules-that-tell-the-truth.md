# 0102: Rules that tell the truth

- **Status:** proposed. It is built and measured, and waits for the lead
- **Date:** 2027-01-02
- **Belongs to:** the rules of the colony, version 22. [The balance under rules 18](../working/balance-18.md) says what was found

## Context

Ten faults of bookkeeping decided more towns than their planets did. A water plant drew full power whatever it won, so whole towns starved beside full tanks. All reactors burned their fuel by the calendar and went dark in the same weeks. And the log often named a reason that had decided nothing.

## The goal, written down first

Over the 47 worlds of that page, with at least 20 seeds each:

1. **No town starves beside full tanks** because its pumps draw power for water that nobody wins.
2. **Endings no longer bunch** around one year.
3. **The share of towns alive after 100 years** is told for each world, before and after. It is not a goal to raise it.
4. **The log names the cause that decided.** An independent reader checks 30 endings against the state, and at least 27 are right.


## Decision

**A machine is charged for its work, and not for standing there.**

- **Water and oxygen plants pay by the kilogram** ([`pumps.ts`](../../src/core/colony/pumps.ts)). They win what is used in a day and a part of what the tanks lack. Poor ground costs more for each kilogram. While the lamps are dark and the tanks hold more than 40 days, they win only what is used that day, and the refill waits.
- **Reactor fuel burns with the load** ([`fuel.ts`](../../src/core/colony/fuel.ts)): what nothing else covers, in power or in heat, and a tenth on standby. The emptiest reactors carry the town, so they go dark one after another.
- **Dark weeks count for as long as they last.** A sun that is gone for 9 of 103 days is still a sun, so the council builds solar fields there.
- **Batteries carry homes and farms through the night.** Foundries and workshops run by day.
- **The ships cannot end for good at the first trouble,** unless nobody at home cares any more. One last ship still comes, and people choose whether they go.
- **Nobody catches the same plague twice.** Each case is 1.8 times as deadly in return, so the toll stays as it was.

**The log names what decided.** It blames fuel only where the lost reactors gave a quarter of the power or more and no full one waits in its crate, and it says who ended the ships. The sun is a reason only where power was short. Above the pressure of the rooms, air floods in and nothing decompresses. A lack of parts remembers the years without power, the lost foundry, and the rays that keep hands inside. And the trail of an end passes through the blow that took most people.

## What was tried and left out

With ten seeds on 16 undecided worlds, differences of a few towns are chance:

| Trial | Alive of 160 without it | with it |
|---|---|---|
| A fifth of the builders kept back, and vital sites first | 75 | 66 |
| Rations and food orders on the first day of a heavy blight | 66 | 66 |
| A second source against flares | 73 | 73 |
| Pumps closed in a shrinking town | 73 | 73 |

Sealed reactors instead of spare parts in the first hold gave random-1 and random-7 ten more years, and brought all ends into the same year again. So they are out as well. Two separate loops for the beds of a large town, and a larger cargo where little can be landed, were not tried.

## Measured

`node tools/sweep.ts --presets --random 40 --seeds 20 --years 100`, before with rules 21 and after with rules 22. A difference of one to three towns in 20 is chance.

| World | Alive of 20, before | now | Middle year of the ends, before | now |
|---|---|---|---|---|
| Mars | 15 | 16 | 34 | 49 |
| Venus | 13 | 16 | 17 | 51 |
| TRAPPIST-1e | 19 | 18 | 60 | 75 |
| Titan | 10 | 14 | 68 | 91 |
| The starless planet | 9 | 16 | 37 | 51 |
| Maren | 17 | 17 | 33 | 33 |
| Undine | 16 | 19 | 85 | 77 |
| random-1 | 0 | 0 | 14 | 18 |
| random-2 | 0 | 0 | 62 | 60 |
| random-3 | 0 | 0 | 14 | 19 |
| random-4 | 0 | 0 | 57 | 68 |
| random-5 | 0 | 1 | 21 | 28 |
| random-6 | 11 | 13 | 92 | 92 |
| random-7 | 0 | 0 | 14 | 19 |
| random-8 | 5 | 18 | 20 | 64 |
| random-9 | 10 | 15 | 25 | 35 |
| random-10 | 14 | 20 | 50 | – |
| random-11 | 0 | 2 | 27 | 32 |
| random-12 | 12 | 17 | 62 | 67 |
| random-13 | 13 | 16 | 36 | 66 |
| random-14 | 6 | 6 | 39 | 46 |
| random-15 | 0 | 0 | 9 | 9 |
| random-16 | 11 | 15 | 40 | 48 |
| random-17 | 16 | 19 | 87 | 76 |
| random-18 | 17 | 18 | 59 | 52 |
| random-19 | 18 | 18 | 44 | 6 |
| random-20 | 17 | 17 | 37 | 85 |
| random-21 | 0 | 0 | 14 | 50 |
| random-22 | 17 | 17 | 74 | 73 |
| random-23 | 0 | 18 | 24 | 61 |
| random-24 | 20 | 20 | – | – |
| random-25 | 0 | 6 | 21 | 41 |
| random-26 | 12 | 16 | 75 | 43 |
| random-27 | 6 | 15 | 37 | 34 |
| random-28 | 0 | 0 | 20 | 27 |
| random-29 | 0 | 0 | 10 | 4 |
| random-30 | 1 | 0 | 88 | 81 |
| random-31 | 0 | 0 | 23 | 42 |
| random-32 | 18 | 18 | 88 | 99 |
| random-33 | 17 | 19 | 43 | 47 |
| random-34 | 20 | 20 | – | – |
| random-35 | 16 | 17 | 76 | 76 |
| random-36 | 10 | 14 | 56 | 75 |
| random-37 | 17 | 20 | 77 | – |
| random-38 | 0 | 0 | 26 | 39 |
| random-39 | 14 | 18 | 40 | 57 |
| random-40 | 0 | 0 | 10 | 10 |

- **Alive:** 529 of 940 towns (56%), before 417 (44%). Known worlds 116 of 140, before 99. Drawn worlds 413 of 800, before 318. That was not a goal: nearly all of it follows from paying for water by the kilogram and from fuel that burns with the load.
- **On other seeds and worlds** the gain was smaller: 88 of 125 towns alive instead of 80, which could still be chance. On the dry worlds it was clear: random-8 went from 3 to 13 of 15, and random-9 from 5 to 9.
- **Bunching:** the two years with the most ends hold 29 of 411 (7%), before 87 of 523 (17%). Before, all ends of random-1, 7, and 21 and 18 of 20 on random-3 fell within one year. Now no world has half of its ends in one year. Random-1 and 7 still end within a few years of each other, because their only power is the fuel that came with them.
- **Hunger beside full tanks** while pumps drew power for nothing: on random-8, 9, and 11 with ten seeds each, 914 of 916 deaths by hunger before.

## What independent readers found

1. A first reader judged 29 endings against the state and found 23 right. The reasons were repaired.
2. A second reader judged 30 others and found 24 right. The reasons were repaired once more.
3. A checker tried to refute the rules on other seeds, and found that resting pumps emptied the reserve: 854 people died of thirst on four worlds, and 77 without the rest. Since then only the refill of the tanks waits. On the 940 towns, 747 people die of thirst, before 1,530.

4. A third reader judged 30 new endings after the last repair and found 26 right. **The goal of 27 is missed by one,** and nothing was repaired after that.

## What stays open

- **Four kinds of wrong reasons** that the third reader found. A fresh crop disease outranks years of lost greenhouses (`blameForHunger`). A storm inside a long lack of power is taken for its beginning (`tellWorse`). A vote to leave names the homes before the spares (`grievances`). And an old decision to build no more houses always comes first when food runs out (`noNewRooms` in `life-support.ts`).
- **Random-29 ends sooner,** in year 4 instead of 10 in the middle. Cheaper pumps mean that it lands with fewer solar fields, and one flare can now burn out the last.
- **Warnings about fuel reckon with today's load,** so a town that shrinks can outlive its warning by years.
- A reactor ends only with its fuel. The wear of the machine itself is not modeled.
- Illness costs about 15% fewer lives for each year lived than before.
