# 0067: A founding that takes time

- **Status:** accepted. Eren approved the panels and the crew of Maren on 26 December. The picture of it is the next piece
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and [decision 0063](0063-a-colony-that-lives-on.md)

## Context

The colony in the small window lives by the real clock. Of the 57 buildings of its town, 47 stood on the day of the landing. The time in which a colony grows most was over before anybody could watch it, and nobody had built any of it.

## Decision

An experiment says how it begins. `founding: 'gradual'` means that people land beside a few machines, sleep in their ship, and build the town themselves. `'finished'`, or nothing, means what it always meant, so every old link and every stored colony keeps its story. Only the trial colony (`TRIAL` in `src/core/shared.ts`) is gradual for now. A preset follows when it has passed the gate (`tools/gate.ts`).

**Nothing is added.** The ship brings the same cargo as before. The town that used to stand there becomes the plan, and its machines lie in crates.

- **Robots leave 241 tonnes of wall panels.** That is what one foundry casts in 730 days. The worn-out foundry stays where it stopped, as a ruin that says who made the panels. Before, the walls of a whole town were free, and the panels that we first had in mind were the work of five foundries that nobody saw.
- **The ship gives beds, power, a sick bay, and half of the air back.** Its filters last 300 days for each bed, and longer with everybody who moves out. When they are used up, the beds are gone, and whoever still sleeps there moves in with others.
- **What lasts long can wait.** The council compares each store with the time that it takes to replace what is in it. Food for a year makes a garden less urgent. Few filters make a house more urgent. No date is fixed anywhere.
- **Work is done by people with names.** Every site has a place, a number, a lead, a crew, and the days that each of them worked. Whoever worked longest on a house moves in first, with their family.
- **Every decision names what had to wait,** with the reason, if the stores explain it: "There is food for 18 months, so another greenhouse can wait."

**Maren sends 36 people instead of 24.** With 24, half of the towns that survive a century today would be lost. A link without a crew that was made under rules 18 or earlier still means 24 (`changesUnder` in `src/core/changes.ts`).

**The trial lands at 6:00 UTC,** so that the first houses rise while somebody works beside it. A plan may name its hour, and without one it is still 18:00.

## What this costs

- **Walls set the pace.** From the second year on, people wait for panels more than for hands. The log says so each time.
- **The filters run out before everybody has a house.** In all 24 rehearsals of the trial, about 30 of 80 people moved in with others around day 420. They are warned 90 days before. Nobody dies of it, but it is the same story every time.
- **Names decide something.** Who worked on a house decides who lives there, and so whom they meet. In a town that stood finished, names still change no number. In a gradual one, that holds from the day on which the last person leaves the ship. A test guards both.
- **Building costs no lives, because no rule says so.** The trial loses 25 people in three years in 24 rehearsals, and 24 where the town stood finished. All but one are the same people on the same days: the risk of an accident does not know whether somebody works on a site. A real founding would be more dangerous than ours.
- **The starless world pays most.** There, 100 people die in three years instead of 67, and none of 8 colonies reached a century, against 2. Two lung fevers make up more than the difference. Panels run out so early that about 100 people still had 8 houses and no clinic after 970 days. It passes the gate, because the gate looks at the fifth year. Look at it again with 200 seeds before its preset becomes gradual.

## Why not

- **Fixed dates for each building.** They would look the same on every world, and no reason would be true.
- **Robots that go on building.** Then nobody could say who built the town.
- **More panels.** They would fill the second year with buildings and leave the question open where the walls came from.
- **Shorter steps.** The rules still think in ten days. The page knows the hour at which a building was finished from the work that was left, and shows the step that is under way without naming what comes after it.
