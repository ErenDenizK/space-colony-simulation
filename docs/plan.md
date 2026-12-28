# Plan

What stands, what comes next, and what could go wrong. The [board](working/board.md) shows who works on what today. [What was agreed](working/agreed.md) keeps every wish and promise with its state. [Opportunities](opportunities.md) says why things are worth building.

## In two minutes

As of 26 December 2026.

- **Where it goes:** a colony of one's own that lives on while its owner is away. One comes back to see what happened and why.
- **What one can do today:** choose or shape a planet, settle it, watch a century, move the eye freely from the whole system to a window, read why things happened, and keep a trial colony in a small window (`?ui=window`).
- **What is still missing:** nobody can found a colony and come back to it yet. The new interface has a layout, the edges, and does not know the colony of one's own yet. None of the [five scenes](scenes.md) has passed its measure.
- **How good the picture is:** models that had not built it gave 7 of 10 or more to [10 of 48 views by lot](look/lots-1226.md). The goal is nine of ten. Most of the loss is night, and far views are weak.
- **How fast it is:** the small window is light on the computer. While the eye moves in the full page, one picture takes four to six times too long.
- **Now:** a founding that takes time, night, depth, and noon. Building sites, the quiet step of the calendar, and the rules and the ship of the founding are merged. Its picture, night, depth, and noon are not ([now](#now), [next](#next), [later](#later)).
- **Only Eren can decide:** [this list](working/agreed.md#waits-for-eren).

## What stands

- **Simulation core** (`src/core/colony`): systems run one after another in ten-day steps. Every event names its causes, stocks always equal the sum of what moved, and one seed gives one result. The rules carry a version, so that a stored colony can go on under newer rules.
- **People** in the core are bound to each other. Grief falls on those who knew the dead, some do not speak to each other, and some stay for somebody.
- **Planets** (`src/core/planet`): 27 numbers, one switch, and the air mix describe any planet. Seven presets carry their sources or say that they are invented: Mars, Venus, TRAPPIST-1e, Titan, a starless planet, Maren (the moon of a giant and the first world that a visitor meets), and Undine, which has no land. A generator draws consistent new ones.
- **What a town stands on** decides its fate: ore, rock, ice, or none of them. Metal is kept in one ledger, and a town without ore lives from what came with the ship.
- **Picture** (`src/view`): light, air, weather, ground, landforms, sea, and the plan of the town follow from the parameters, with no code per planet. One surface turns into another for a reason, and things sink into the ground, catch the sand, and wear their ways.
- **Three ways to live:** on the ground, on platforms above the clouds, and on rafts at sea.
- **Homes, bodies, and things** come from `objects/`, simplified in steps by our own tool. Homes answer their world: earth against cold and radiation, eaves against rain, posts over wet ground. People walk by their own joints and gait and have an errand.
- **Marks of the past:** fires, quakes, impacts, storms, and neglect leave traces that age.
- **Descent**: one number moves the eye from space to a lit window, and outward again to the whole system.
- **Page** (`src/app`): choose, imagine, or edit a planet, settle it, watch a hundred years pass, read why, follow one life, go down, ask what would have happened otherwise, and share all of it as a link.
- **The shared colony** that lives by the real calendar is built and rehearsed. It has no beginning yet: Eren chooses the day.
- **Many runs** (`tools/sweep.ts`): under rules 18, 63% of the colonies on the known worlds live for a hundred years, from 90% on TRAPPIST-1e to 27% on the starless planet, and 39% on 40 drawn worlds. [The balance](working/balance-18.md) names ten rules to change.
- **A free camera** ([how to use it](camera.md)), and three more ways of seeing: a thermal camera, what the town has left, and what the ground is made of. The eyes have keys only in the new layouts.
- **Stepping in:** a visitor can send a ship or strike the town, and the log names what came of it. It is played in the new interface (`?ui=edges`).
- **Nothing pops** while years pass: houses rise, lamps fade, and people change rooms in the dark. A test fails when anything but a few named things, such as somebody who sits down, jumps by more than 25 pixels. When the calendar of a colony that lives by the clock steps on, nothing jumps but the loose stones on a new street.
- **A small window beside the work** (`?ui=window`): one trial colony lives a week in every real hour, and one key shows its last two days as a film. Its town stands nearly finished on the day of the landing.
- **Sound** from the numbers of the world (`src/sound`) is built and silent. It has no button, and nobody has listened to it yet.

## What comes next

The direction is a colony of one's own that lives on while its owner is away ([decision 0063](decisions/0063-a-colony-that-lives-on.md)), and [five scenes](scenes.md) that are worth looking at, each by its own measure. The three stages below are the short, the middle, and the long term. They have an order and no dates. Something moves up only when what it waits for is true.

### Now

Begun, and not finished yet. Finish these before anything new begins.

| Work | It is done when |
|---|---|
| **Building sites** with a scaffold in the shape of the building (merged) | A test over a century finds no site that blocks a way or a lived-in door, and Eren has seen the same moment before and after |
| **A calendar that steps on without a jump,** and nobody who walks through anybody (merged) | In a film across a step, people walk on and lamps stay lit, and tests guard it |
| **Night, ice, craters, and the cloud over the town** (`work/night`, `work/relief`) | Repairs 1 to 6 and 8 of the [48 views](look/lots-1226.md) are in or put off with a reason, every program compiles, and no loved frame has become worse |
| **A founding that takes time** (its rules and its ship are merged, then comes the picture that joins them) | In the small window one can watch people live in their ship and move into one home after another, each built by people with names |
| **Depth of the ground, and far views** (`work/depth`) | The design names the causes and the share of the test settings, answers [Eren's two ideas](working/agreed.md#almost-lost), and shows before and after, or says that it failed |
| **Light at noon** ([C9](working/board.md#work-for-the-mac)) | The version that Eren has chosen ([0072](decisions/0072-noon-from-three-causes.md)) is merged, and a stranger finds nothing lost against the pictures of the trial |

The rules and the picture of the founding belong together. The small window therefore keeps a town that stood finished until the ship and the first sites are drawn, or people would live in a ship that nobody sees.

### Next

| Work | It waits for | It is done when |
|---|---|---|
| **One view of Mars, finished to the end** (C21 on the board): far distance, ground, depth, light, and what stands around the homes, in one place until Eren is impressed | The night. Noon and depth are built here first ([0076](decisions/0076-one-place-first.md)) | Eren has seen it moving and says so. Then its means go to the other worlds |
| **Judge the same 48 views again** ([by lot](look/lots-1226.md)) | Night, ice, and craters | Strangers have judged them blind, and the [loved frames](look/choice.md) that had become worse are repaired. The goal is nine of ten at 7 of 10 or more |
| **Limits for the free camera** | The 48 views | Every angle that is allowed holds |
| **The planet from space,** three of [eight steps](look/planet-from-space.md) | Nothing | Eren has seen before and after, and says whether the rest is worth it |
| **Small things that look careless,** and a trial of cloth and metal that answer to light (C17, C18) | The planet from space for the trial, a pause for the new bake | Nothing hangs in the air, also on gentle slopes, and no rope breaks into dots. The trial stays only if it is seen and costs little |
| **Rules that tell the truth:** water plants, then wrong reasons ([balance](working/balance-18.md)), then a log that knows no more than the people ([0074](decisions/0074-nobody-knows-the-end.md#where-the-log-knows-too-much)), then every setting at both ends | The founding, because both change the rules | Towns no longer starve beside full stores, the story names the real cause, and whatever can be set changes something in a direction that makes sense |
| **Coming back:** found a colony of one's own, keep it, and read on return what happened | The founding | After a day away, the [picture that one left](opportunities.md#views-of-our-own) lives on to now, one reads the outcome and its chain in a few lines, and can see one moment again |
| **Daily life:** names for repairs and nursing, and steps of days while a colony is small | The founding, and the reason why a century of daily steps ended every colony on Maren | An unfinished matter that somebody in the colony has to solve gives a reason to come back, and it matters who can solve it |
| **One interface:** the edges, which Eren has chosen. The other two are gone | Coming back, because the words have to be true | The words speak of a colony that one comes back to instead of a century that passes |
| **The code on `main`** | A quiet moment, and Eren's approval | `main` holds what runs, and branches start from it again |

### Later

Wanted, without a date.

- **Building on slopes.** A colony at a wall of rock or on the rim of a crater should cost more work and grow more tightly. The simulation knows no slope today, and the ground under a town is leveled for free. On gentle slopes, ground is leveled and foundations are laid. On steeper ones come terraces and retaining walls. Beyond about 45 degrees, there are no homes: only masts, stairs, and doors into the rock. The rules come first, then the picture. It waits for the founding.
- **The storm and the quake** ([scene 3](scenes.md#3-a-storm-a-quake)): one wind that everything answers to, lightning, and people who struggle. The quake gets a moment and not only traces.
- **An experiment on any planet** ([proposal](working/any-planet.md)): true answers that may be deadly, a planet that one can ask, a place of its own for each world, rain on TRAPPIST-1e, a wall with ore. Then people look at it. Its first two steps change only rules and page, and come with "rules that tell the truth".
- **Worlds worth choosing** ([plan](working/worlds-worth-choosing.md), and what [five trials](working/five-trials.md) changed in it): one chooses where the ship comes down, and eight striking features grow from two laws, the sky at one place on one day, and a loss that people can change. It starts with a last lamp that is true, and halts once one can land beside a dead town.
- **What is left** ([scene 4](scenes.md#4-what-is-left)): illness and hunger leave something that one can see.
- **The planet in its system** ([scene 5](scenes.md#5-the-planet-in-its-system)): what its place causes, and moving its orbit before the landing.
- **Building piece by piece,** with people at work, once the record knows who builds.
- **The whole interface:** the chosen layout gets the hour of the day, the eclipse, a key that copies the link, the shared colony, and a phone. It joins with the colony of one's own.
- **A pace that changes,** and a telling that grows from single people to families and neighborhoods.
- **The shared colony** begins on a day that Eren chooses, after the rules have settled.
- **Sound** gets a key, off at first, once Eren has listened.
- **Sixty pictures a second** on a MacBook, without harm to a picture that was approved.
- **A second [drill](opportunities.md#x-the-drill):** a stranger adds a world, a structure, and an event from the documents alone.
- **More ways to live:** two towns under one star first, then a station. Homes under the ground and a colony that changes its planet are [ideas](opportunities.md#raised-and-not-worked-out-yet).
- **One experiment from end to end:** a stranger sets it up, watches, sees why, changes one thing, and compares, in the chosen interface.
- **A mode in which one plays:** the visitor decides for the colony. Nobody builds it now, and nothing may stand in its way.

The rest of the older list stands on the [board](working/board.md#after-that), with a table of [what is built and still out of reach](working/board.md#built-but-nobody-meets-it).

## Risks

- **Speed.** On an M1 Pro, one picture takes four to six times as long as sixty pictures a second allow ([measurements](working/board.md#what-it-said)). Most of the time goes into painting the ground and the sea, not into triangles. The lead has no graphics card, so speed and films come from the Mac session.
- **Many open branches.** The `work/...` branches exist only on the machine of the lead, and some of them are not even committed. If it is lost, so is all that stands under "Now" and is not on the Mac. Push them, or merge soon. Several of them change the same files of `src/view`. Merge one at a time, and compile every program after each (`npm run shaders`).
- **A colony of one's own is not proven.** Nobody has lived beside the small window yet, so nobody knows whether one comes back to it ([decision 0064](decisions/0064-a-small-window-beside-the-work.md)).
- **Sources.** Most measured values were read in search excerpts, not in the opened papers. They need a check by a person.
- **Browsers.** CI compares the results in Chromium, Firefox, and WebKit, and they agree. The page itself was only looked at in Chromium.
- **Generous assumptions.** Reactors are light for their power, electronics can be made by about 30 people, and a floating settlement on a locked planet stays where it is. [The model](model.md) lists them.
