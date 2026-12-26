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
- **Many runs** (`tools/sweep.ts`): the last full sweep used older rules. Its numbers no longer hold and are being measured again.

## What comes next

It becomes a simulation game: one moves freely, looks into things, and steps in. The [board](working/board.md#where-this-is-going) quotes the decision.

1. A free camera, from the star system to a small window, and sixty pictures a second on a MacBook.
2. The new interface, beside the old one until Eren chooses.
3. Land that is beautiful from above and from every side, and the four places where one thing meets another, judged once more in gray.
4. Stepping in: change something in the town, and see what came of it and why.
5. Processes without cuts: homes that are built in stages, and nothing that pops up.
6. Ways of seeing: where a colony loses its heat, and what it has left.
7. The balance of all worlds under the present rules.
8. Sound from the numbers of the world.
9. The [drill](opportunities.md#x-the-drill): somebody who knows nothing adds a world, a structure, and an event from the documents alone.

## Risks

- **No graphics card here.** Every picture comes from a software renderer. `npm run measure -- --only mars` measures speed on a real machine. On an M1 Pro, most of the time goes into painting the ground and the sea, not into triangles.
- **Sources.** Most measured values were read in search excerpts, not in the opened papers. They need a check by a person.
- **Browsers.** CI compares the results in Chromium, Firefox, and WebKit, and they agree. The page itself was only looked at in Chromium.
- **Generous assumptions.** Reactors are light for their power, electronics can be made by about 30 people, and a floating settlement on a locked planet stays where it is. [The model](model.md) lists them.
