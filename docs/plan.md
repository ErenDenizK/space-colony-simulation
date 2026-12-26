# Plan

One page: what stands, what comes next, and what could go wrong. The [board](working/board.md) shows who works on what today. [Opportunities](opportunities.md) ranks what is built next and says why.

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
- **A free camera** ([how to use it](camera.md)), and three more ways of seeing: a thermal camera, what the town has left, and what the ground is made of. They have keys only in the new layouts.
- **Stepping in:** a visitor can send a ship or strike the town, and the log names what came of it. It is played in the new interface, which waits for Eren's choice (`?ui=edges`, `?ui=island`, `?ui=near`).
- **Nothing pops:** houses rise, lamps fade, and people change rooms in the dark. A test fails when anything jumps by more than 25 pixels.
- **Sound** from the numbers of the world (`src/sound`) is built and silent. It has no button, and nobody has listened to it yet.

## What comes next

A colony of one's own that lives on while its owner is away ([decision 0063](decisions/0063-a-colony-that-lives-on.md)), and [five scenes](scenes.md) that are worth looking at, each by its own measure. The first is the quiet colony in a small window. The [board](working/board.md#what-remains) holds the steps in their order, and a table of what is built and still out of reach.

## Risks

- **No graphics card here.** Every picture comes from a software renderer. `npm run measure -- --only mars` measures speed on a real machine. On an M1 Pro, most of the time goes into painting the ground and the sea, not into triangles.
- **Sources.** Most measured values were read in search excerpts, not in the opened papers. They need a check by a person.
- **Browsers.** CI compares the results in Chromium, Firefox, and WebKit, and they agree. The page itself was only looked at in Chromium.
- **Generous assumptions.** Reactors are light for their power, electronics can be made by about 30 people, and a floating settlement on a locked planet stays where it is. [The model](model.md) lists them.
