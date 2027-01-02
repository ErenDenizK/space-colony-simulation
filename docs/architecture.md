# Architecture

How the parts fit together, and which rules keep them apart. The [model](model.md) says what the simulation assumes, and [objects](objects.md) describes the interface for things that stand in the picture.

## The three layers

| Folder | What it does | What it must not do |
|---|---|---|
| `src/core` | Planets, colonies, and the explanation of what happened. Plain data in, plain data out. | Import from `src/view` or `src/app`, touch the page, or use a clock or `Math.random` |
| `src/view` | Turns a planet and a finished run into a picture at one moment. | Change the core's state, or hold a rule about a single planet |
| `src/app` | The page: choosing, editing, running, reading, and going down. | Draw the planet itself |

A lint rule guards the first row: it bans rendering imports and the built-in functions that differ between browsers.

`tools/` holds scripts that run the same code without a visitor: many colonies at once, pictures, and recordings.

## From a planet to a picture

```text
PlanetParameters ──► derivePlanet() ──► PlanetFacts ──┬─► runColony() ──► ColonyState ──► writeReport()
  27 numbers,          physics.ts        gravity, air, │     engine.ts      log, people,      report.ts
  each with its                          warmth, light │                    buildings
  source                                               └─► createLook() ──► Look ──► buildWorld() ──► Stage
                                                             look.ts        colors,    terrain, air    draws one
                                                                            haze,      tables, cloud   moment
                                                                            landforms  map
```

Two consequences matter most:

- **A planet is data.** Presets, random planets, and edited planets take the same path. No code asks which planet it is.
- **The picture follows from the parameters.** `createLook` is the only place where physics becomes color, haze, and landforms. Everything after it reads the `Look`.

## The simulation

`runColony` founds a colony and steps it ten days at a time. In every step, 26 systems run in a fixed order, from the interventions and the weather to the chronicle. Each one is a module in `src/core/colony/systems` that declares which parts of the state it reads and writes; two tests compare that declaration with what the module really does, one for what it changes and one, through a proxy that records every lookup, for what it reads.

- **Stocks move only through `move()`.** It keeps a ledger, and a test checks that every stock equals the sum of what moved.
- **A link holds a whole experiment.** `src/core/changes.ts` writes what differs from the preset or the imagined planet as one short text. The address also carries the seed and the version of the rules, so the page can say when an old link may tell another story.
- **What only the picture needs is written down, too.** The core keeps the mean of a hundred days of power, past crop diseases, and the start of each repair, because the picture shows any day of a finished run. No system may read them, and `test/core/record.test.ts` runs colonies that forget them in every step to prove it.
- **Events are recorded with causes.** `record()` takes the text, a weight from 0 to 3, and the events or facts that led to it. The report walks these links backward from the end.
- **Random numbers are looked up, not drawn in sequence.** `RandomStream` takes a key such as seed, planet, system, person, and date. A new system therefore does not change old results.
- **Math is our own.** `src/core/math.ts` builds sine, exponential, and logarithm from basic arithmetic, because browsers disagree in the last digits, and a colony amplifies them.

To add a world, a structure, a system, or an event, see [Adding something](#adding-something).

### Building sites

A site has a life of its own, from the stake in the ground to the finished building. `Site` in `types.ts` is what both have in common: the plot, which never changes, the number of its name, the decision behind it, its first day, who leads, how many came, what each of them did (`spells`), and how the work grew (`growth`). `Project` is a site that is still open, and `Structure` is one that is finished on `doneDay`.

- **`src/core/colony/sites.ts` answers what a picture asks:** `openSites(state, day)`, `crewOn(site, day)`, and `shareDone(site, day, labor)`.
- **The rules think in steps of ten days, and the page does not.** `withWorkUnderWay` in `src/core/shared.ts` lives the next step on a copy and takes only its open sites. So the page can show who works there at this hour, and nothing else that is dated after now.
- **A founding that takes time** is packed in `src/core/colony/founding.ts`. `home-ship.ts` holds what the ship gives, `waiting.ts` what can wait and why, `moving.ts` how the log tells of a move, and `systems/ship.ts` writes down every step aboard in `state.ship.days`. Times without wall panels are in `state.ship.halts`, and whoever is seriously ill is in `state.ship.sick`. `src/app/building-words.ts` has the words for all of it.
- **An event can have happened before the end of its step.** `trueDay` gives the day with its fraction, for the first crates, the first crew, and each finished building of a gradual founding. Everything else has only `day`.
- **`node tools/first-days.ts`** prints the first days of the trial hour by hour. **`node tools/gate.ts`** compares both foundings on every world. **`node tools/same.ts <folder>`** shows whether another version of the core still gives the same colonies.

### Forks

An experiment holds dated interventions, and one of them, `other-luck`, lets chance fall out differently from a day on. `runColonyUntil` stops on a day, and `continueColony` goes on from a copy of that state with other interventions. The copy can be used as often as needed, so twenty lucks share one past.

Another intervention, `undo`, takes one event out of the past. `undoingOf(state, event)` in `src/core/colony/undo.ts` says how, or null where nothing can be taken out. What chance brings then does not come. What wore out or ran short is given back, and the answer calls that a gift.

Three files find what decided an end. `Past` in `second-lives.ts` lives one life for each errand: from a day, with a luck, with or without one event, up to a goal. `Inquiry` in `inquiry.ts` lives nothing itself. `wanted()` names the next group of errands for the open search, `wantedFor(event)` those for one event, and `learn()` takes the lives. It decides only between two groups, so the answer does not depend on how many cores live them. `causes.ts` reads the lives, and `cause-words.ts` says what they mean in counted towns.

On the page, `Search` in `src/app/search.ts` hands the errands to workers. Two cores stay free for the picture, there are never more than six workers, and all of them go while nobody can see the story. `Why` in `why.ts` draws the questions and the answers that grow. In the new interface, the note at the end asks by itself and reads the same search (`last-lamp.ts`), so its turning point and the story never differ. `SecondLives` in `without.ts` lives one town once more without one event and with the same luck, a year at a time, in a worker of its own. A tool or a test calls `lookInto()`, which does the same on one core.

**`node tools/causes.ts kinds`** says over many worlds which kinds of events ever decide anything. Run it before and after a rule is added or changed. **`node tools/causes.ts ends`** says what decided each end. See [decision 0085](decisions/0085-causes-that-are-tried.md).

`questions.ts` turns interventions into sentences that a visitor can ask, and into a short text for the address. `compare.ts` reads the records of both futures: where they part, which store differed most, and what twenty lucks have in common.

### The shared colony

One colony lives by the real calendar and is the same for everybody. `src/core/shared.ts` says what day it is there at a real moment, and `SharedLife` lets it live up to that day and never further. It has no clock of its own: whoever asks says what time it is. `tools/shared.ts` stores the whole state at each release as a checkpoint, and the new code goes on from there. See [decision 0027](decisions/0027-the-shared-colony.md). Until `begins` in `shared/colony.json` holds a date, only `?shared=rehearsal` shows one.

**Every change of results, or of the shape of the state, needs a step.** That holds for a new part of `ColonyState` as well as for a number in a rule. Several changes that are merged together can share one step:

1. Raise `RULES_VERSION` in `engine.ts` from n to n + 1.
2. Add `UPGRADES[n]` in `src/core/colony/upgrade.ts`. It gives every new part of the state a value for a colony that has lived without it, and never touches what has happened. If the part is empty in a new colony, such as a shortage or a quarrel, put an example of it into `whole.ts`, so that a forgotten field is found.
3. Commit, and then run `node tools/shared.ts fixture`. It stores a colony of the new rules under the name of that commit.

`test/core/shared.test.ts` fails if somebody forgets. It compares the fingerprint of a rehearsal, and it lives on with a stored colony of every earlier version.

`src/app/shared.ts` holds what the page needs during a visit, and `visit-words.ts` the sentences for somebody who comes back. `account.ts` puts those sentences into an order for the new interface: the outcome, what led to it, and the rest, each with its moment. Between them stand the news of three people whom one meets again: `src/core/colony/three.ts` finds them in the record, and `three-words.ts` tells of them ([0107](decisions/0107-three-people-whose-news-one-hears.md)). `node tools/coming-back.ts` opens the trial twice, a day apart, and checks what the page tells. A town that still grows keeps every house in its place, so `ColonyView.grow` takes in a later state while the eye stays where it is and everybody goes on walking. `ColonyView.prepare` reads that state before, in pieces, so that the picture does not stop. See [what goes on and what is read](#what-goes-on-and-what-is-read).

A colony of one's own is the same thing with another plan. `src/core/own.ts` makes the plan and lives on from what was kept, also under new rules. `src/app/own.ts` keeps it in the browser and decides who may write there when several windows are open. What is small lies in `localStorage`, and the colony itself packed (`packed.ts`) in the database of the browser (`vault.ts`). `node tools/own-colony.ts` founds one, comes back some days later, and lets it go. See [decision 0090](decisions/0090-a-colony-of-ones-own.md).

`src/app/watching.ts` says what a visitor is looking at: the colony as it is now, one day of it, its years, or something told apart from the town. Only the first of these is today, although a life or an old day can end on the same date. Four things ask it: whether the next step is shown, on which day the picture stands, what the button beside the years says and does, and whether the visit is remembered. A step that is over while the visitor looks at something else waits, and counts as news until the page has shown it.

## Adding something

What the code knows about one kind of thing stands in one record, and the compiler asks for every field. The tests then ask whether anything comes of it. In every case, these come last:

1. `npx tsc --noEmit` names every record that has no entry yet.
2. The tests named below say what is still missing, and in which file.
3. If colonies fare differently now, or if the state has a new part, follow [How to change a rule](model.md#how-to-change-a-rule) and add a step for [the shared colony](#the-shared-colony).
4. Look at it with `node tools/shoot.ts`. [Objects](objects.md#look-at-an-object) shows how.

### A world

A world is data and needs no code: one entry in `PRESETS` in `src/core/planet/presets.ts`. The page, the sweep, and the tests read that list.

| Field | What to know |
|---|---|
| `parameters` | `PlanetParameters` in `parameters.ts` explains each number, and `PARAMETER_DEFINITIONS` holds its limits. A moon goes through `settle()`, so that its giant sets its day. |
| `calibration` | `NO_CALIBRATION` for an imagined world. For a real one, factors that bring the model to measured values. List them in [the model](model.md#calibration). |
| `provenance` | The source of each number. One without a source counts as invented, and the page says so. |
| `mission` | The first ship. Leave it out until a sweep shows that all colonies share one fate. |
| `companions` | Other planets in its sky, if it has any. |

**It is complete** when `test/core/planet.test.ts` passes with a test of its own that compares the world with published values, and when `node tools/sweep.ts --only <id> --seeds 20` shows more than one outcome.

**What the numbers cannot say yet:** a home that the world circles. Ships fly between two orbits around the star, and what a world circles is a giant of at least 0.05 Jupiters. So Earth's Moon would get a ship every 12 years and an empty sky.

### A structure

| File | What to add |
|---|---|
| `src/core/colony/types.ts` | Its name in `StructureKind` |
| `src/core/colony/content.ts` | Its entry in `STRUCTURE_TYPES`. Each field has a comment that says what it means |
| `src/core/colony/systems/` | What it does, in the system that it belongs to: `structuresOf(state, 'clinic')` gives those that work |
| `src/view/objects/catalog.ts` | The object that shows it. The object of another kind will do at first |

Three fields need a line elsewhere, but only if you choose so:

- `wanted` is a share for so many people, or `'planner.ts'` for a rule of its own in `assessNeeds`.
- `draws: 'by load'` means that `measurePowerDemand` in `systems/power.ts` reckons its power.
- `aloneAsSource` makes it a generator, and `generatorOutput` in `systems/power.ts` says how much it gives.

Building, repair, wear, quakes, fire, nitrogen, lift, retreat, its lamps, and its place in town follow from the entry. Two lists in the picture are for finer things: `UNITS` in `src/view/settlement.ts` if it is many things side by side, and `WORKPLACES` in `src/view/errands.ts` if people should be seen on their way to it.

**It is complete** when `test/core/structures.test.ts` passes. It fails for a structure that nobody ever builds, that draws no power, or that does nothing.

### A system

| File | What to add |
|---|---|
| `src/core/colony/systems/` | A module that exports a `ColonySystem`: its purpose, what it reads, what it writes, and its step |
| `src/core/colony/engine.ts` | One line in `SYSTEMS`. The order matters: a system sees what those before it did in this step, and what those after it did in the last one |

A system has no memory of its own. What it has to remember is a part of the state, so that a run can be copied, stored, and drawn on any day:

- **About the colony:** a field in `types.ts` and its first value in `blankState` in `engine.ts`.
- **About a person:** a field of `Person` in `types.ts` and its first value in `addPerson` in `systems/population.ts`.

Either one also needs a step in `upgrade.ts`, because [the shared colony](#the-shared-colony) has lived without it.

Most rules need only these helpers. The first four stand in `colony.ts` and the last in `trouble.ts`:

- `luck()` and `luckOfEach()` for chance in this step, `fate()` for what holds for a whole run, and `chanceWithin()` in `random.ts` to turn a rate per year into a chance per step.
- `move()` for stocks, `record()` for the log, and `eventsOf()` for earlier events. A search through the whole log in every step makes long runs slow.
- `living()` for people, and `structuresOf()` for what works or `standing()` for what is not a ruin.
- `outsideKelvin()` for the cold outside. `worksOutside()` in `systems/labor.ts` says who works in it.
- `breakStructure()`, `ruinStructure()`, and `updateShortage()` for damage and for a lack that begins, has causes, and ends.

**It is complete** when `test/core/colony.test.ts` passes. It compares what the system declares with what it reads and writes. Add a test of the rule itself, and run the sweep before and after. Keep the runs in a test short. A century of a large town takes many seconds.

### An event

An event is a call of `record()` in the system that lets it happen. Most need nothing else: `failure`, `decision`, or `milestone` fits many. `runQuakes` in `systems/environment.ts` is a good example of one with a kind of its own: chance, what it breaks, the event, and then the damage that points to it.

| Part | What to know |
|---|---|
| `text` | One or two plain sentences that say what happened, not why |
| `causes` | Why, the most important first: earlier events, or a fact. The report follows them, and an event without a cause stops the run |
| `weight` | 0 is daily life and stays out of the news, 1 is notable, 2 is serious, 3 is a turning point |
| `structures`, `people` | Whom it concerns, so that the page and the picture can find them |

A new kind needs its name in `EventKind` in `types.ts` and an entry in `EVENT_TYPES` in `src/core/colony/events.ts`. The entry says whether the first one is news, whether the world itself deals the blow, when the page stops telling of one more, how they are counted, and what a visitor can ask about it.

- If chance brings it, ask `isSpared(context, kind)` first, so that "What if it had not come" and [the search for what decided an end](decisions/0085-causes-that-are-tried.md) work. If it follows from something else, ask `isUndone(context, kind, id)`, and take it out in `undoingOf()` in `src/core/colony/undo.ts`.
- Every new kind of event needs a case in `undoingOf()`, also one that nobody can take out. Without it, neither the type check nor `test/core/causes.test.ts` passes.
- If it takes something from people, the log has to say so before or in the same step.
- Ask what it changes before you write it. Run pairs with the same seeds, with and without it. An event that breaks one machine changes hardly anything, because the stores last for months.
- Let the picture show what the event changes, and not the event: a structure that breaks, a stock that runs low, or a part of the state with a day.

**It is complete** when `test/core/events.test.ts` passes, and when you have seen it in the picture.

## The picture

### One frame of reference

The settlement stands at the origin, x east, y up, z south, in meters. The planet's center lies far below. Because the finest detail and the end of every descent are at the origin, 32-bit numbers are precise where it matters.

The picture's planet has a radius of 26 to 60 km, so that its curve shows early and the way down stays short. The simulation keeps the real values.

### One terrain mesh

`terrain-mesh.ts` builds rings around the settlement that grow by a constant factor, out to the far side of the planet. Every triangle covers about the same angle seen from the settlement. The eye always travels toward that point, so nothing has to be swapped on the way down, and there is no level of detail that could pop or crack.

The price: a view from far to the side would look coarse. A settlement that moves needs a new mesh, which takes a few seconds in the worker.

Details below the size of a triangle come from the shader: ripples, cracks in frozen ground, and streaks of dust. Each fades out before it gets smaller than a pixel.

### The land that has worn

Switched off, and on with `?worn=1` ([decision 0105](decisions/0105-the-land-has-worn.md)). `worn-land.ts` lets water run over three square maps around the town when a world is made, the widest first, and `erosion.ts` holds what water, slides, and soil do to one square. `Terrain` in the core takes what the maps have changed as one function, `change`, so the mesh and everything that stands on the ground follow. `worn-map.ts` keeps the same land on the graphics card, with the share of the star's light that far hills leave, and `shaders/worn-land.ts` bends the light of the ground by it.

### The land from far above

An eye above 14 km sees no ripple and no stone, only what kind of ground lies where. `afar.ts` gives each tone a cause: dust on level, open land, rock on slopes and crests, the second kind of ground of a world in its hollows, and wet land where a sea and clouds bring rain. `lieOf` ranks every corner of the mesh by how low it lies, and `tonesOf` shares the ground out so that the land as a whole sends back the light that the simulation reckons with. `shaders/afar.ts` draws it with the same formula, and `test/view/afar.test.ts` compares the two. Between 14 and 4 km (`uAfar`), the detailed ground takes over, first right below the eye and last at the horizon. Below 4 km nothing of this is drawn.

The ground has three programs for this: one without the land from far above, one that mixes both (`AFAR`), and one with nothing else (`ALL_AFAR`). For every picture, `Stage.readPages` gives each patch of the mesh the smallest one that will do (`afarPart`). A program with everything in it would be slower at every pixel, even in the town, where it draws nothing of the kind.

### Craters

`craters.ts` defines every crater of a planet by numbers drawn from the cells of 20 grids, and stores none. `Terrain` digs those into the mesh that are large enough for its triangles. `shaders/craters.ts` finds the same ones, follows the line of sight into the rest, and works out slopes, shadows, and light for all of them. Whoever changes a formula in one file has to change it in the other; `test/view/craters.test.ts` compares them. [Decision 0022](decisions/0022-craters-are-holes.md) has the reasons.

### Light and air

`air.ts` computes how light travels through the planet's air once per planet, into small tables. The shaders read them for the sky, the light on the ground, and the haze between. The star, the glow of the night, and the colony's lamps all pass through the same function `lightAt`, outdoors and on objects. `night.ts` finds the brightest thing in the night sky, and that takes the star's place in the same function and in the same maps of shadows. Each pixel knows from the edge of the planet whether the star still reaches it. The lamp in the room at the end has two shadow maps of its own, one toward the window and one toward the back wall.

A closed cloud deck has no mesh. The pass that draws the air marches through it, in a program of its own (`shaders/cloud-deck.ts`), so planets with ground pay nothing for it. One function gives its shape at every distance. `cloud-deck.ts` says what its droplets do to the light, and `aloft.ts` where the tallest clouds near the town rise. Above such a deck, the eye adapts to the bright cloud instead of the dim ground. [Decision 0031](decisions/0031-a-cloud-is-not-a-hill.md) has the reasons.

During the film, shadow maps are fixed to the settlement and not to the camera, so shadows do not crawl. Only the finest one goes along: on the last 700 m it reaches from the window toward the eye and shrinks on the way down, because at noon shadows are shorter than a texel of the others. It never gets wider than the next map, which would otherwise disappear under larger texels. For a free eye, the two finest lie around the place that it looks at and grow with the picture. Along a street, the finest grows toward the eye, but only if it then reaches the foot of the picture (`shadow-areas.ts`). `test/view/shadow-areas-before.ts` keeps the rule from before that, and the tests compare every view with it. In the lab, `nearShadows: false` draws with the earlier placement. The filter compares each texel with the plane of the surface, so short shadows begin at the wall. On what people built, it does so only toward the star, because grooves are finer than texels. They move in whole texels, so shadows do not crawl then either, and at most one of them moves in each picture. While the page runs, no picture draws more than one of all these maps in full (`turns.ts`). The others keep the light that they were drawn with until their turn comes. Tools draw all at once. Once the town is a small part of the picture, the finest map covers just the town. In small pictures, the one lamp that throws shadows is that of the lit window nearest to what the eye looks at. What stands still is drawn into them once and kept (`kept-depths.ts`), until the star or the settlement changes. When a walker, a rotor, or a door moves, a copy of what was kept comes back, and only what moves is drawn over it.

Other clouds are marched through as well, in a few long steps. Between two samples, the border, base, and top of a cloud count as straight lines, so the part of a step that lies inside is known exactly and no slices show. `cloudSpot` first asks with two reads whether a step can hold a cloud at all. Only then does `cloudSides` read its shape. The number that it compares must never be lower than the real one, or clouds would lose pieces.

Where clouds are, one map around the whole planet says (`uCloudMap`). `buildCloudMap` works out a small one with belts, storms, and the gap over the town, down to waves of about 700 m. From it, `WeatherMap` draws the large one on the graphics card, once for each world and in strips, and adds weather of 1,500 to 150 m. Both hold ranks: a place belongs to a cloud if its rank is above 1 minus the cover. The sizes are added as normal values. They are strong at the borders of the large weather and weak elsewhere, because they would drill holes into every storm otherwise. `evenness` works out what the sum then lacks to be a rank, so the cover stays what the simulation says. Part of the small weather lies along the large one: `buildCloudMap` also keeps where the weather of each place came from (`origins`). Where a storm has squeezed the weather, all of the small one does, because two patterns that cross look like a basket. A storm that is wound tight would draw it out to threads without an end, so most of it is replaced there by streaks that lie along the arms and rise anew (`MAPPED.streaks`). In a sky that is nearly closed (`deckOf`), broad swells replace about half of the heaps, which would stand side by side at one size, and patches keep more heaps than what lies between. The swirls of the small map end before they get narrower than its texels, or they would leave rows of beads. A second channel says how much deeper than usual the clouds are, and `unevenDepth` makes heaps and hollows of it that send back the same light together. Finer curls are drawn during the march, and only for rays that look down from near enough. Whoever reads the map asks for a size in meters (`cloudSmooth`), never for a level, because its width depends on the quality.

After sunset, most of the light that is left comes from a wide, low band above the star (`duskOver` in `shaders/air.ts`, `Stage.sideTheSky`). Slopes that face it glow and the others go blue, so the land keeps its shape without shadows. Level ground is meant to stay as bright as without the band.

`own-hour.ts` chooses the hour at which a world opens, from its air, its dust, its giant, and the hills that take the last light (`last-light.ts`). `going-on.ts` in `src/app` then lets the light go on by itself, and the calendar does not follow it ([0092](decisions/0092-every-world-has-its-own-hour.md)).

`Stage.adapt` sets the exposure from the light at the settlement and the height of the eye, never from the image. Nothing in the picture can therefore make it flicker. For an eye in orbit, `exposure.ts` opens it for the brightest large thing on that planet, which then looks nearly white. It closes further for a planet that is bright all over, as under snow, because craters and clouds could not be told from the ground otherwise. Where the star stands low in the middle of the view, it opens again, by half a stop at most, so the edge of the night stays darker than the day.

From orbit, clouds are lit in another way than from the ground. The simulation knows one optical depth for the whole sky, and `cloudGrowth` turns it into thin edges and thick cores that send back the same light together. `marchCloud` then takes the light of each place from its depth, with the formula by which the simulation lights the solar panels, and the shade below follows the same depth. A side of a cloud that faces a low star gets its light as a wall does (`litShare`). Only long waves bend the pattern of the clouds for a ray that looks down on them (`SMOOTH_BEND`), because short ones fold it into closed loops. Such rays also see its heaps. That depends on the ray (`lookingDown`) and not on the height of the eye, or clouds would change their shape on the way down. The air over open sea reads a table of its own (`scatterOverDark`), because dark water sends nearly nothing up into it. The sea marks its pixels for that (`SEA_MARK`). `uFar` blends from one way to the other, between 0.6 and 3 times the height of the air, so nothing changes at once on the way down and nothing at all near the ground.

Air is as deep as the simulation says only for an eye within it. The planets of the picture are small, so from space real air would stand around them as a wide ring. While an eye rises from 1.2 times the height of the air to 0.9 radii (3 times the height of the air, where that is more), the air sinks toward the mean height of land and sea. `rim.ts` says how far, and `uThin` carries it. As much air as before lies over each place, so the tables stay as they are: whoever asks them for a height goes through `airHeight`, and whoever puts something at a height of the air goes through `shownHeight` or `sunk`. Clouds, sheets of ice and haze, and steam come down with the air. Clouds stay above all but one hundredth of the land, which `world.ts` measures at 2,000 places. A sheet of haze has no edge, because a ray that grazes it would see the edge as a ring (`throughSheet`). Beside the edge of the planet, the layer of clouds is thinner than a pixel. There a ray asks the map of the weather at six places how high, how deep, and how closed the clouds are, and nothing is marched (`cloudsAtLimb`). Just inside of it, a pixel covers a long patch of clouds, and all that is smaller is left out (`drawnOut`). An eye far above the sheet of ice sees it only over the ground, or it would stand around the planet as a shell. The halo of a town needs air to shine in, so it ends where the air does. Stars go out in haze before the haze is thick enough to hide them (`STAR_VERTEX`). The mirrored sky keeps the clouds as they are from the ground, or its table would be worked out anew on each picture of the way down.

### The sea

`src/core/planet/waves.ts` says how high the wind raises the sea. `src/view/sea.ts` turns that into ten long waves and one texture of short ones, and `Water` holds them as numbers for the shaders, for the weather over one town. `shaders/sea.ts` draws them. `Stage.waterLevel` and `Water.ride` return the height and slope of the drawn surface, for anything that floats.

No wave is drawn that is smaller than a pixel. Its slope widens the reflections instead: of the star, of the sky, and of up to 24 lamps on the shore. Whitecaps, too small to see from above, become a share of white. Until they are, each crest breaks in several places, or it would be one white scrap ([before left, after right](look/whitecaps-from-above.jpg)). Each is a thin bright line and a pale patch that stays behind it ([before left, after right](look/whitecaps-in-a-storm.jpg)). In a gale, old foam also lies in lines along the wind. Each has a length of its own and fades, or they would look like rain ([before left, after right](look/foam-lines.jpg)). The same holds at the coast: for an eye above, each wave of the surf breaks in parts of its crest, or all of them together would look like a comb ([before left, after right](look/surf-from-above.jpg)).

Near the shore, one train of numbered waves takes over. `shore.ts` works out on the map around the town when each of them arrives, and how it rises, breaks, and climbs the beach. The block `SURF` in `shaders/sea.ts` holds the same formulas, and `shore.test.ts` runs both. `shore-mesh.ts` makes the triangles of the ground smaller in the surf. It does so twice, because from a hill the finest ones are a few pixels wide, and a card shades every pixel at an edge twice. The coarser cut takes over where no surf in the picture is close, and only after the waves have widened to its triangles, so nothing jumps. `spray.ts` and `shaders/spray.ts` draw the drops above it, `shore-stones.ts` picks the stones that foam, and `shaders/ice.ts` draws a frozen shore.

A planet with a sea has four programs for its surface: for dry land, for the shore, for open water that waves may break in, and for the deep. `open-sea.ts` sorts the triangles by what the sea can do to them. Dry land begins just above the highest mark that the sea of this world leaves in any weather, which `sea-marks.ts` works out from the rules of the shaders. A new rule that wets or changes the beach higher up needs a line there. `shaders/terrain.ts` draws the first two and `shaders/open-sea.ts` the others. The shore is by far the largest of them, and a card pays for all of its text at every pixel, whether a line runs or not. So the light and the water stand in it once each, the bed of a tide only where one has been bared (`BARED`), and ice only where `ice-border.ts` finds that some can show. It reads the noise that moves the border of the ice, because that noise is the same in every picture. Elsewhere the same shore has no ice in it (`MILD`). A world whose sea has ice in one part has both, and the larger one stands in for the smaller until that is ready. What the sea does to land that no wave reaches, such as the grain that fades toward the beach and the damp rim that an eye far away sees, stands in `BESIDE_SEA` in `shaders/sea.ts`. The shore, dry land, and the pages of the land all read it, or the border between them would show. How far the last slopes are evened out goes by the distance of the eye, which a page does not know: it keeps them as they look from close by, and `shaders/land.ts` gives back what the shore leaves from farther away. `mirrored-sky.ts` keeps the table of the sky that water mirrors. See [decision 0014](decisions/0014-the-sea.md).

The programs of the ground hold only what a planet has: `Stage.fitGround` builds craters and volcanoes in, or leaves them out. With `?land=pages`, dry land reads its finished skin from pages, which `ground-pages.ts` draws from above once and keeps, and `pages.ts` chooses by the width of a pixel ([decision 0062](decisions/0062-the-skin-of-the-land-in-pages.md)). Clouds shade everything below them through one small map, see `cloud-shade.ts`.

### One frame

1. Ground and objects, with depth.
2. Air and clouds at half the size, marched along each ray.
3. Both joined.
4. Glow, exposure, and tone curve.
5. Edge smoothing, and a trace of noise against banding. On the page, small pictures add up to a whole one here instead.

`Stage.setScale` says how large the first four steps are, as a share of the canvas. `gathering.ts` shifts the samples of each picture and remembers what the pictures before have gathered, and `shaders/gather.ts` lays the new one over it. While the eye moves, each picture stands for itself. `only-new.ts` sends lists of numbers to the card only if they have changed, because three.js sends them again for every thing. `pace.ts` chooses the size from the time between two pictures, and becomes finer only when the eye rests. `Visit.keepPace` gives a town its size behind the landing. `app/device.ts` says how fine pictures may be on a machine, and `app/leaving.ts` finds out whether the last visit broke off for want of memory. Tools draw whole pictures unless they ask for a scale. [Decision 0036](decisions/0036-small-pictures-that-add-up.md) has the reasons.

### The settlement

The simulation fixes the latitude and leaves the longitude open. `site.ts` looks for the strongest feature at that latitude, a coast or a wall of rock, and decides which way the town faces. The ground right below the buildings is eased to a gentle slope, and a small map of its heights lets banked soil follow it.

`settlement.ts` gives every building a place that it keeps for the whole run. While nobody knows how a colony goes on, room is kept for the heap and the stones to come (`ROOM`). Homes stand in lanes, a ring, a strand along the water, rows, yards, or a street. The wind, the cold, the air, and what the town lies against decide which. On a cloud planet they stand on decks, and new decks join at the sides and behind, so that the way down to the first homes stays free.

A town whose people build it themselves is planned before anybody lands. `src/view/survey/lay.ts` draws streets and a lot for each building that may ever come, and `node tools/survey.ts` writes the sheet for the trial into `shared/founding-trial.json`. `places.ts` says which building stands on which lot, and `town.ts` turns the state and the sheet into the same plan that `settlement.ts` makes for every other town. See [decision 0073](decisions/0073-a-survey-before-the-landing.md) and [decision 0078](decisions/0078-the-first-picture-of-a-founding.md).

In such a town, a site is known by its plot, so its name, its look, and its place stay the same when it becomes a building. While people sleep aboard, the ship is a house for `errands.ts` (`ABOARD`), so whoever has a turn at the hold or at a site walks there from its stair and back. `aboard.ts` lights the ship, `survey/panels.ts` counts the wall panels that lie in the yard and at the sites, and `tripod.ts` puts the eye where the surveyors stood. In front of the quiet window, `works.ts` tells the people at a house where to go next: to an act of the scaffold, to a cart, or to the pile. `routes.ts` leads them around what stands there, and `moving-out.ts` keeps a family aboard until it has walked over ([decision 0079](decisions/0079-one-act-at-a-time.md)). All of it begins with `state.ship`. Where that is null, nothing of it runs.

`homes.ts` says how each house was built. It asks `objects/src/homes/plan.ts` with the facts of the world and with the first people of the house, so the answer never changes.

### Two futures in one picture

A `Town` holds everything about one settlement that the graphics card needs: objects, lights, paths, shadows. The `Stage` owns the ground, the air, and the star, which two futures share. With a `Split`, it draws the scene and the air twice, each on its side of the border, and then the glow and the tone curve once over both. `ShownColony` does the same for the record: it knows who is at home, what is lit, and what has been built on a day. The way down ends at a window that stands in both futures.

### What goes on and what is read

A colony that lives by the calendar hands over a later state every few hours, and nobody may see when (decision [0069](decisions/0069-a-step-that-nobody-sees.md)). So two things are kept apart:

- **`ShownColony` holds what goes on:** walks, doors, how far a thing has risen, how bright a lamp is. It lives as long as the picture of its colony. A new field is remembered by itself.
- **`Reading` holds what follows from one state:** where things stand, records, errands. `ShownColony.grow` replaces it as a whole. Put a field there if a later state could make it wrong.

Rows change when a town is laid out anew. Whatever is remembered about a thing goes by its name (`names.ts`). A later layout keeps the streets of the one before (`kept-ways.ts`). The guard is `test/view/calendar.test.ts`. If the picture tells the town something new, add it to `FIELDS` in `test/view/living.ts`.

### Windows and people

`household.ts` furnishes the rooms around the window that the descent ends at. The work of the resident decides the things, the family sits beside them, and the food and power of the colony decide what is on the shelf. It chooses by person, so the same person always does the same.

A visitor can follow one person. The way down then ends at their window: when they move, the eye turns to the new house, and after their death it stays at the last one. `lives.ts` finds the lives that are worth following and writes them down from the record.

`windows.ts` gives every person a window. It is lit while they are awake at home and not outside, so a dying colony goes dark light by light. When power is short, the simulation cuts off industry first, then farms, and homes last, and the lamps show it. From far away a window becomes a point of light of fixed size that dims with distance, so that it neither flickers nor disappears.

### Errands

Nobody walks outside without a reason, and the record holds it ([decision 0087](decisions/0087-people-in-company.md)). `errands.ts` finds the reasons of any day in the finished run, so a day has the same errands whether a visitor plays, plays back, or jumps. Each person follows the first reason that they have: a new stone, a stone on the day of the year, the ship, something broken, a newborn, a game with other children, school, the circle in which they meet, somebody close in another house, a partner to walk with, and work.

- **What is true and what is read into it.** That somebody lost a brother 26 days ago is in the record. That they are on the way at this very hour is how the picture reads it, as for the lamps in the rooms. No event may follow from it.
- **Who mourns and who is visited** comes from `ties.ts`. Family and friends who still spoke with the dead go to the new stone. On the day of every later year it is one person, the closest who is left. Nobody visits a person whom they don't speak to.
- **Nobody is in two places.** Whoever is on an errand is not in a room and not on the bench. Whoever is to sit on the bench comes in from their last errand first.
- **The watched window.** Those who live behind it go out and come home as everybody else does, and so does whoever the page follows. `at-home.ts` keeps two rules for it. The room never becomes empty because of an errand: while nobody else who is grown up is up and at home, one of them stays, first of all whoever the page tells of. If all of them are out already when the eye chooses the house, one is called home and stays for the evening. And whoever has come in at the door is in the room from then on, and does not go out for the same thing again that night. A night is over at midnight. Where no midnight comes, because the hour never changes or somebody has chosen it, whoever the eye sees at home stays there until they go out through the door. While the owner of the lamp at the front is out, somebody else at home takes it. While the eye flies from one window to the next, nobody sets out from either. While years fly by, all of them stay in, because each evening is another one. In a slow telling, they go out as on a still page. The page says "Out just now." or "On the way home now." below the name of whoever is not there, also if they sit on the bench.
- **Somebody comes home.** Once the eye has come to rest at a window in the evening, one resident comes home from work within about a minute. By their habits, they are not at home at this hour, their trade is in the record, and a place for it is in use (`backFromWork`). If the record has nobody like that, nobody comes, and it happens once for a house in an evening. Most works are more than a minute away. So they are on their way already, at a place that the eye at the window cannot see: beside its picture, behind it, or behind the house. Where the way has no such place, or a free eye tells only where it looks, they come out of the door of their work and take longer. If a guest fills the room, nobody comes.
- **The sick stay in.** `inBedOn` in `colony.ts` names those who are seriously ill, from the day of the event until they are well. On the last computed day, it also names everybody whose health the rules call sick. The record holds the health of no earlier day, so the picture says nothing about those. Whoever falls ill at a site puts down what is in their hands, leaves the rest to others, and goes home.
- **Places.** `places.ts` knows every place that people go to: doors, the stair of the ship, the square, and the front of every stone, with a way through the gaps of the field. A way between two places follows both of their paths and crosses over where they meet.
- **Figures outlast errands.** At the speed of the telling, a month passes in the blink of an eye, and a walk through the town takes a hundred years. So `traffic.ts` keeps figures, and four times a second it finds out whom each of them can be now: somebody with the same errand, somebody on the same way, or a resident of the house that they walk to. A figure comes out of a door and goes in at a door. Only when hardly anybody is alive does one vanish on its way.
- **On a slow day, nobody becomes somebody else.** A figure keeps its person until a door has shut behind it. Whoever has a new errand turns to it as themselves, and all others go home, each group to one door. An errand waits until its people have come in from the last one, and then sets out without another plan, because a still page gets none. Only the first plan after a flight gives a new name to a figure whose person is outside twice or not here any more.
- **When the years stand still,** new groups set out within 25 seconds.
- **For readers who asked for less motion,** nobody walks. While the years pass, nobody is drawn outside, because people could only appear and vanish. Once the years stand still, everybody stands somewhere on their errand of that day.
- **At most 44 people** are drawn outside. Whoever stays with a host or at a table is behind a door and takes no place from them, and waits for room when they leave. Rare errands come first, then those near the place that the eye goes to.
- **Company.** Children below nine go to school with a parent or an older child of the house, couples walk side by side. Two who don't speak are never in one group (`inGroups`). A lock holds one suit, so they go through a door one after the other, and wait for each other in front of it.
- **Stance.** How far apart two people are, and which way they turn, says what they are to each other. `stance.ts` holds one table for it (invented): 0.7 m for partners and for a parent with a small child, 0.8 m for other family, 0.8 to 0.9 m for friends, 1.2 to 1.4 m at some work, and 2 m for strangers. Those who don't speak go as far from each other as a place has room, and strangers for whom one side of a rail is full take the other side. The tie is read from the record on the day of the plan, and a group keeps its distances until its next way begins. Pairs walk as far apart as they stand, and fall in behind each other before a door and in a sharp bend. There they come closer than their suits are wide: often to 0.5 m, and in a few places of a full town to 0.35 m. Where they change sides, they turn around their middle as one (`regrouped`), so they never walk through each other.
- **Looks.** `figures.ts` says which meshes stand for people outside. Three looks wait behind `?people=` until Eren has chosen ([decision 0099](decisions/0099-three-looks-of-people.md)). Only there, `bearing.ts` adds to the steps of `walkers.ts` where somebody has their weight and what their hands do, and `foot-shade.ts` takes light from the ground below each body and each sole. Skin, hair, and one piece of cloth have the colors of the same person at home, packed with the shade of the suit (`colored`).
- **Circles.** `circles.ts` tells who meets whom, always at the same place and hour. Today it reads that from the oldest friendships and the families of a day: three to five people who are grown up, one circle for every 30 who live here. A circle keeps its key, place, and hour while people join or leave it. Nothing else may assume where a circle comes from, that it has at most five members, or that it meets outside: one may have ten or only one, and may sit at a table inside, where its lamp then burns. In the evening, the members come from their own homes, those of one house together, and stay until the hour is over (`together`). At most five circles and 22 people are shown, each as a whole or not at all, and whoever is in another one has the usual errands of the day. In a full town, some of those at work go home first to make room. Where no star tells the hour, there are three times as many circles, and they take turns of 8 hours. If nobody can come after them, they stay for a second turn, but never for a third one. The record holds no shifts, so these turns are invented.
- **An empty place.** Whoever has died or gone home leaves their place in their circle free for half a year of colony days (`GAP_DAYS`, invented), and the others still come: the same people, door, and hour, in the same arc, with a gap as wide as the two were close (`bondsOn` asks for the ties of the last day). It holds if only two are left. One alone stays at home, and joins no other circle until the half year is over. `circlesOf` reads the circles of a day as if those who are gone were still here, and takes nobody for missing who was not in that circle on their last day. So a quarrel or a new friend changes such a circle as it changes any other. A gap closes between two evenings, or between two turns where no star tells the hour, never while they stand there. While a landing plays, days pass and the hour stands still, so no evening ends. There the circle goes home when the gap is over, and comes back without it (`closesGap`). If somebody dies while the circle stands there, only they go home, and whoever came with them from the same house stays (`leaveGaps`). That is the one case in which a group parts outside. During the hours of such a circle, its members do not go to a stone. They go there in the afternoon. Nobody sits on the bench without whom too few would come (`canSpare`). Where not all circles can be shown, the nearest ones are, with a gap or without.
- **Where circles stand** is found once for a day by `meeting.ts`: before a door, at the yard, at a rail, or on the square, off every way and 5 m from the next circle. Each member has a place of their own in the open arc. They reach it and leave it around the backs of the others. While years fly by, no circle comes together.
- **Visits.** `visits.ts` settles for a whole day who sees whom, so one visit is one visit: the guests come once, stay for the evening, and go home once. Who is close to whom is in the record. That they see each other on this evening is invented, and so are the hours, from 0.66 of the day on. Where no star tells the hour, guests take turns of 8 hours, as circles do, and everybody of the shift that is off goes to somebody who is at home more than they are, because they are so few. Only somebody who is at home, awake, and well is visited, and that person has no errand then. One room of a house is drawn, so a house has one visit at a time. The guests light a lamp there that is free, and the room shows them with their host before all others of the house, but only once the door has shut behind them. When they leave, the room changes first, as it does for everybody who sets out from it. In a new picture, most guests have been there for a while, and up to a third are still on their way, if there is room outside. At most 12 guests are on their way at one time, and they set out before those who go to work. While years fly by, guests go back and forth as before, because each evening is another one.
- **Children who play.** `play.ts` tells who plays with whom: two to five friends or siblings from 6 to 13 years, at most three groups in a town. They come out of the school at 0.64 of the day and go home between 0.715 and 0.73, before it is dark (invented). Nobody plays alone, so the last two go in together. `meeting.ts` finds ground for them near the school, off every way and 5 m from the circles, and keeps it for the whole day, whoever still plays. Each runs between seven spots on it, 1.4 times as fast as they walk, and stops for a moment at each. Nobody plays in a storm, in an outbreak, below the rays of a giant, or on a deck, where there is no room. In a town where 44 people are out already, no child plays either. As with the circles, nothing else may assume where a group comes from.
- **Those who have arrived** stand where `arriving.ts` puts them. It looks for a free spot before they set out, and the way itself leads there, so nobody slides to the side at its end. People who came to be with each other stand in an open arc and look at its middle, and its open side looks to what lies before them. So a couple on the square turns half to each other and half to the middle of the square. Before a stone, all look at the stone. At some work, they turn half to it, and at a rail they look out.
- **Room for each other.** A walk is a line and a time (`walk-line.ts`, `doors.ts`), so any moment of it can be drawn again. What people do because of others comes on top (`walk.ts` keeps it): a step to the right and a slower pace (`crowd.ts`), and a place in the line before a busy door (`doorways.ts`). It follows from the last picture, so it only happens while pictures follow each other closely.
- **Rovers** (`rovers.ts`) drive along the tracks, turn in a loop at both ends, and keep their distance from people.

`outdoorsOn` holds back all errands that can wait, and where the rays of a giant leave less than 30% of the usual time outside, it holds them back on every day. A stone, a ship, a repair, and a newborn cannot.

### Asking

A click or a tap that does not pull the eye asks what lies under it. `view.ask` first gives everybody outside an errand of the shown day. Then `asking.ts` finds the walker, the bench, the stone, or the building there: people win over things, and a wall hides what is behind it. `answers.ts` turns that into one to three sentences. Each is read from the log, the timelines, and the ties, on the shown day and never later. A figure that stands for nobody just now gives no answer.

The page puts the answer in the place of the line under the name, stops the years, and offers to follow whoever was meant. The next move through time or space clears it.

### Signs

A visitor should see how a colony fares before the log says it. `signs.ts` reads the finished run and answers for any day what its town shows, as `neglect.ts` does for wear.

- **Nothing blinks.** A hundred years can pass in a minute. So the share of power is the mean over 200 days before and after the shown day, which a finished run allows, and a lamp is half gone on the true day.
- **One after another.** Everything of a kind has a rank in its row. Works and greenhouses go dark from the far end toward the homes, and the share that is lit is the share of the power that is left.
- **What tells the most stands in front.** The eye rests on the heap of soil, and there it saw hardly anything but homes. So `placesInView` in `settlement.ts` picks places between the heap and the homes for three things: the shelves with spare parts, the first greenhouse, and the first workshop. It counts how many homes they would hide, and then lays the town out again around them. A home that is not in the way keeps its place, so that two runs of one place can still be compared side by side. The tunnels of that greenhouse go dark one by one, as a small copy of all of them. `chooseLookout` avoids ground that rises beside the heap, because it hid the town on slopes.
- **Shelves empty from one end.** Five shelves hold the spare parts that a town should have, 600 kg for each building. An ordinary year has 500 to 800. They empty one after another, crate by crate, and each has a lamp under its roof, so that one can count them at dusk.
- **One workshop works in the evening.** It is the one in front. It closes when the works get less than 65% of their power, so there a dark hall means that power is short, and not that the day is over.
- **Beds turn yellow, then bare.** A disease of the crops starts in one tunnel and reaches the others within 40 days. Sick beds are cut within 60 days and grow back within 120. Two small numbers per tunnel travel beside its wear in `state.y` (`packNeglect`): from 0 to 1 neglect, in steps of 2 wreckage, from 64 upward the beds, from 4096 upward the frost on the walls. So no object is built anew. The light behind the film takes the color of what grows there.
- **Frost settles on what is cold.** Where air lies frozen on the ground, the wall of a heated house is still some degrees too warm for frost. `warmth.ts` turns the walls white within months after the last resident left, a machine stopped, or a tunnel went dark. How fast follows from the heat that a cold wall radiates.
- **Warm things keep the ground bare.** Rings around reactors, heat wells, and, where there is hardly any air, homes. Only the radiated share of the heat counts, because wind carries off the rest. A ring grows with the cube root of time, as fast as the light can turn the frozen air into gas. `town.ts` draws the rings into the green channel of the map that has the paths in red, and only when a ring has moved by a twenty-fourth.
- **The bench is empty.** When morale is below 0.45, nobody sits and looks at the town. The two on the bench are the largest people in the picture, and of all signs this one tells best how a colony will end. `outdoorsOn` says which share of the usual walks remains on a day: none for five days after a flare whose rays reach the ground, fewer in deep storms, 40% in a serious outbreak, and never more than the rays of a giant allow. Where people live below, the bench stays empty. The bench and the errands ask it.

### Marks

What happened to a town stays visible in it. `marks.ts` reads the finished run and answers for any day what each building bears. All marks of one building are one whole number, and it travels above the tone of its paint in `state.w`: `tone + 4 · marks`. The shader takes it apart again with `toneOf` and `markOf`. So a mark costs no attribute, no texture, and no draw call.

- **Three ways to end.** The record says how each building ended (`StatusChange.ending`). What fell to age or was given up leans, its cloth tears beside straps and frames, and its panes are broken from one point outward (`brokenAt`). What people took apart sinks from the top down within 240 days to its floor and walls of about a meter, cut in the shader of objects (`isCarriedOff`). A reactor without fuel stands as it stood and gathers dust. What a platform cuts loose is gone.
- **Burned** is a mark of its own. The cloth between the ribs is eaten away, the rooms behind the panes are dark, and soot stands around every opening. `vents.ts` finds the openings from the windows and the door of the object, once for the walls and once for the ground.
- **Cracked** walls show the crack of a quake until their next repair, and then the dark seam that closed it. The log says which failures had a quake as their cause.
- **Leaning stones.** Every strong quake tilts the stones of the dead a little further. Nobody straightens them.

### Traces on the ground

Fires, quakes, and impacts leave something on the ground where they struck. `traces.ts` reads their days and buildings from the log and answers what still lies there on any day: soot in front of each opening, a crack that runs under the building and on up its wall, a crater at the wall of what was hit, with the blocks around it. How long each lasts follows from the footing of the world. Drifts, rain, and snow fill a hollow by its depth and hide a film of soot by the year. Without air nothing does, and all of it stays ([decision 0032](decisions/0032-what-disasters-leave.md)). Whoever points at soot or a crater gets the answer of the building that was hit.

The traces are drawn into the map of the ground (`ground-map.ts`) by the program that draws drifts, so they cost no texture and no program. The channel for damp ground says below 0 how black it is. A crack on a wall and the one in the ground follow one function, `crackLine`.

### What people leave behind

`marks.ts` and `traces.ts` show what a blow does to walls and ground. `remains.ts` shows what people do about it: props before a wall that a quake cracked, beds under an awning, tools that were thrown down, the chairs of a household that died. `toldBy` reads from the log which blows leave something, and for how long. `remainsOf` finds a place for each at the wall of a building that was hit, clear of ways, doors, and other things, or leaves it out. The shapes are made on the page, in `objects/remains/`.

- **Nothing stands there that the log does not know.** Each thing carries the number of its line (`Placement.tells`). Whoever points at it reads that line, and if the visitor did it, that too (`src/app/play/remain-words.ts`).
- **Numbers are true.** Before an empty house stand as many chairs as people of its last household died there, and small ones for children.
- **Not each blow forever.** `STAYS` says how long each kind stays and how many there are at once. A prop stays for as long as its wall.
- **Only on solid ground.** A town at sea or in the clouds has none of it yet.

### What feet and weight do to the ground

`ways.ts` lays the net of ways and counts who uses each of them. `prints.ts` turns the last walks into single prints and wheel tracks, which go into the tiles of `floor.ts`. It keeps them by fixed squares of the ground (`Tracks`), so a town at rest looks for none, and a tile that follows the eye only for those in the squares it had not come to yet. A page has them looked for between pictures (`work.ts`), and the old ones stay until the new ones are all there. `settling.ts` answers how deep a way, a bowl before a step, and the foot of a building lie on this world (`treadOf`), and what is left of them after some years without anybody (`tracesAfter`). `contact.ts` measures where each mesh touches the ground, so that banks follow the real wall and not its box. The tools do that when they make an object, and the page only measures what it builds itself, such as scaffolds. A town asks for the outlines of its whole plan at the start, because ground that changes after something stands would be seen to jump. `sills.ts` keeps the ground below every window sill and below every floor. All of it lands in the map of the ground, which the mesh, the light, and the bodies of walkers read ([decision 0034](decisions/0034-where-people-tread.md)).

That map has two halves: one for the whole town, and a finer one for the place that the eye looks at (`nearPatch` in `ground-map.ts`). The finer half grows with the distance to that place, from 80 m across at the door to some hundred from high above. The finer mesh of `near-ground.ts` grows with it until its triangles would be only a few pixels wide. `GroundMap.squareAround` draws the same map for any other square, and `changedSince` says where it has changed. A change is drawn only where it lies, and only there the floor and the shadows follow.

### A town at sea

A world without land has no ground to stand on, so other files lay out its town. `afloat.ts` puts each raft into the cell that the rules give it, and each building onto its raft. `deck-layout.ts` finds the room there, `deck-tower.ts` that for a wind turbine and its ropes, and `deck-ways.ts` the ways over bridges to the first raft. `deck-life.ts` adds what people keep there, and what floats up where a raft went down. `honeycomb.ts` turns a cell into meters.

`flotilla.ts` holds all of that for one day and moment. `riding.ts` lays a plane through the waves under each raft, and `shaders/riding.ts` moves everything that stands there with it. Light is worked out as if the raft lay still, so nothing on a deck swims. `shelter.ts` writes how much of the waves is left between and behind the rafts into the map from which the shaders of the sea read the lay of the land. `shaders/wash.ts` draws the foam beside a raft, and `rim-spray.ts` throws up water where a crest meets one. `overlook` in `afloat.ts` says where the visitor stands ([decision 0060](decisions/0060-the-shape-of-a-town-at-sea.md)).

### Storms

A storm is a depth of dust or cloud over the town on a day. `weather.ts` works out the light of the planet's air ahead of time for a few depths and mixes the nearest two, so a storm can rise and settle within days without a new computation. Each town has its own weather, because two futures may differ in it.

The front of a storm of dust is a body, and a trial that is off ([0096](decisions/0096-a-wall-of-dust.md)). `dust-front.ts` says where it is and how large, and `marchFront` in `shaders/dust-front.ts` marches through it in the pass for the air. Ground and things only ask how much of the star it takes (`pastFront`). Their programs have no uniform left, so those numbers lie in the unused alpha of the first texels of the air tables. Its dust over the town is added to the depth of the storm.

Where storms are cloud and something liquid can fall, a storm brings showers. `src/core/planet/showers.ts` works out how much one holds, how long it lasts, and how far they lie apart from the heat, the air, and the sunlight of the planet and from the liquid. The seed and the day then decide by lot, so everybody sees the same shower at the same moment, and nothing about it is stored. A cloud takes the strength that the storm has when it gathers, so it never tells when the storm ends. `rains.ts` follows these showers on the page. While years pass, it shows how wet the ground is and no single shower. The cloud of a shower is a band that the wind carries over the land: `SHOWER` in `shaders/air.ts` knows for each place how much of it has passed there, and `underShower` in `passes.ts` draws it ([decision 0081](decisions/0081-storms-bring-rain.md)). `rain.ts` turns a rate into drops, and `rainfall.ts` draws them: each has a place in a box that repeats all over the world, and the eye only chooses which box it sees. A map from above, along the way of the rain, says what stays dry and where water leaves the roofs.

The light of a storm follows from the same facts. `src/view/storm-light.ts` works out the color below its cloud and the angles of a bow. `src/core/planet/lightning.ts` says how often a world flashes and in which color, and draws each flash by lot from the seed and the second. `src/view/lightning.ts` puts them into the clouds of the moment, and the stage hands at most five to the shaders, for an eye in the street and in space alike. `node tools/storm-light.ts` counts how often a visitor meets lightning or a bow, and finds the moments.

All shallow water, from rain, damp soil, or a sea that has left its bed, goes through one account in the shaders (`wetness` in `wet.ts`) and one mirror (`waterMirror` in `passes.ts`). The programs of the ground and of the objects have no room for one more number, so `uRain` packs two numbers each into two of its four, see `rained.ts`.

### Where the eye rests

Between orbit and the window there is one place to stand: the heap of soil that the town has dug out. `lookout.ts` finds a side of the town with a free view, and the heap grows with everything that is built and mined. `bench.ts` puts a bench and a pennant there, and `graves.ts` lays the field of stones where somebody on the heap sees it. When nobody lives in the town any more, `standAmong` moves the eye down between those stones. The town then shows no lamps, and the names are the last thing in the picture.

### Wear, wind, and focus

- `neglect.ts` counts how long nobody has looked after a building. Its number reaches the shader of objects, which turns it into dust, rust, missing panels, and at last a wreck.
- `rotors.ts` turns the blades of a turbine as fast as the wind and its state allow.
- `doors.ts` lets people go in and out: the door of a hall opens for whoever stands in front of it, and closes behind them. Houses and greenhouses have no door that opens yet, so people go through the closed one.
- `objects/motions.ts` keeps the motions of all objects in one texture, and `shaders/motion.ts` plays them. The first rows of that texture are written anew in every frame, for bodies that are posed one by one. See "Objects that move" in [objects.md](objects.md).
- The picture has the focus of a real lens. It is wide open by night and narrow by day, so near things blur against the town only when the light is low. `Stage` reads the distance from the pose of the eye and leaves the pass out where nothing would blur.

### Sound

`ColonyView.heard()` gives a `Moment` in plain numbers: air, wind, where the ear is, what runs, who is awake, the next waves. `Hearing` in `src/view/heard.ts` writes it from the same records that light windows and turn rotors. `Listening` in `src/sound/listening.ts` turns it into a score, and `Player` plays that with Web Audio. `Attention` lets the ear find what people do in the noise, and `recipes.ts` holds the filters and colors that both of them read. `Sound` in `src/sound/sound.ts` is the only thing that the page needs. The key in `src/app/edges/sound.ts` loads it with the first click or letter that asks for it. `node tools/listen.ts <folder> <json>` writes scenes to files. `node tools/listen-measure.ts` measures them. Records [0038](decisions/0038-sound-from-the-numbers.md) and [0106](decisions/0106-an-ear-that-settles.md) tell why.

### Limits of a graphics card

WebGL 2 promises 16 textures for each program, and a real card may allow no more. Software drawing allows 32, so pictures from a machine without a card hide a mistake. `test/view/shaders.test.ts` counts the textures of every version of every program.

`npm run shaders` compiles and links every version of every program in a real browser. It ends with an error where one fails, and names the line and the file that it comes from. The test and the tool share one list, `tools/cost/programs.ts`. A new program or switch goes in there, and the test finds a program that is missing. CI runs both.

`npm run flow` builds the page and visits it as a person would: open it, land on Maren, try another luck and a storm, choose Mars, land, watch the first days, go to a street, walk, turn, pass a hundred years, go to space and back, look through each eye, turn the page, leave it and come back, and come again another day. For each step it prints how long the first picture and the whole world took, how long a hand waited for its answer, and every gap between two pictures above 50 ms. The longest gaps are told with what filled them, and `--profile` adds the places in the code. `node tools/flow.ts compare a.json b.json` puts two builds next to each other. `--address https://...` walks through a page that is out.

An answer is a change that belongs to the hand: something on the page that had kept still until then, a turn in the way of the eye, or a leap in the years (`tools/flow/answers.ts`). Wheels, drags, and keys are judged only from rest. Whatever only a style sheet does, such as the look of a key under the mouse, does not count. A still picture is found by its size: an image or an SVG that covers a quarter of the page and its middle, or anything else as large that carries `data-still`. The live picture counts once `#view` is no longer clear. A browser without a window never hides a page, so on leaving the walk tells the page that it is hidden and gives it no pictures.

The page knows nothing of the tool: `tools/flow/probe.ts` measures the methods of the few large objects and the calls to the card from outside, so a method that is renamed shows up under its new name. The walk finds its way by the names of the keys on the page, in `tools/flow/walk.ts`, and those have to follow when the page changes. A walk is by somebody whose card is new to every program (`--visitor "new card"`, the usual one with `--profile`) or by somebody who comes back (`"comes back"`, the usual one without), who has been to the same worlds in a visit that nobody measures. Limits stand in `tools/flow/limits.json`: those for both, and a few for each kind. A build that breaks one ends the walk with an error, and `null` sets none.

**Without a graphics card, `npm run flow` draws nothing**, so its numbers are the work of the processor alone. `node tools/workshop.ts flow <folder>` sends the walk to the Mac, which does nothing else while it runs.

**A planet seen from space** has numbers as well. `node tools/light.ts` works out within seconds, without a graphics card, how bright sea, land, snow, and clouds look from orbit on every preset and on thirty imagined worlds. `node tools/shoot.ts <folder> tools/look/space.json` draws the views that belong to it, and `node tools/pixels.ts <folder>` counts in them how the surfaces stand beside each other, how much detail they have, and how wide the air is. `test/view/space-light.test.ts` keeps the order of a photograph on all of them: sea is darker than land, and land is darker than thick clouds. It also keeps the largest surface of each world below white. The goals that `pixels.ts` prints are estimates, because nobody has measured a real photograph yet. `node tools/weather.ts` reads the map of the weather back from the graphics card and fails if clouds cover another share of a planet than the simulation says. Run it after a change to `shaders/weather-map.ts`, because no test in Node sees what the card draws.

### Programs before anybody needs them

three.js makes a program when something is first drawn with it, and then waits for the card. On the first visit to Mars, one such picture took nine seconds. So `src/view/programs.ts` sends all programs that a planet can need as soon as the planet is there, a few at a time, and those of the first picture first. `Stage.firstPrograms` and `Stage.allPrograms` list them, and a new material that draws the scene goes in there.

Until the card is done, the last picture stays. After that, a picture leaves out what has no program yet, the ground keeps to its simple programs, and the eye waits halfway down. Nothing waits for ever: after 12 seconds without an answer, or 40 in all, everything is drawn as if it were ready. Tools do not switch this on, because each of their pictures has to be whole.

A finished program is not enough on Apple cards, which build the last part at the first draw. `src/view/first-draws.ts` therefore draws one triangle without size with each of them, into tiny images of the same kind. `Stage.firstUses` lists the uses. On a card that is new to them, all of it happens behind the still picture (`drawBehind`), a long draw after a short one, and later only when nobody would notice (`Visit.occasion`). The other eyes follow when all of that is done, and `Eyes` opens none of them before it can be drawn.

`npm run land` lands on a few planets without a card and fails if a picture needed a program that nobody had foreseen. It cannot say how long a real card takes.

### The opening

The page file holds a still picture, one line of words, and a small script, `src/app/arrival/early.ts`, which `tools/arrival/plugin.ts` writes into it. `Visit` tells it each step through `window.arrival` and lets the live picture fade in once the card has drawn it. `src/view/orbit-view.ts` holds the numbers of the eye in orbit without three.js, so that both pictures agree. After a change to a planet or to how it looks from orbit, run `node tools/stills.ts` ([decision 0083](decisions/0083-the-page-opens-with-its-world.md)).

### Builds that go out

`npm run publish:pages -- <order>` makes a build that somebody can enter, and keeps it next to earlier ones. It works in `output/pages`, a repository of its own whose branch `pages` is always one commit, and only `push` sends anything. `tools/publish/site.ts` knows the folder, `branch.ts` git, `gate.ts` what a build has to pass, and `pages.ts` the two pages that lead to a build. `start/index.html` is the page from which Eren enters, the only one in Turkish, and `src/app/from-start.ts` is what a visit from there needs in the program: a way back, and the way down to the town. The head of `tools/publish.ts` lists all orders, and [Builds that one can enter](working/builds.md) says when to use which. With `?numbers` in the address, one line at the upper edge shows the build, the card, the size of the picture, pictures a second, and the longest gap of the last ten seconds.

### The descent

`descentPose` maps one number, from 0 in orbit to 1 at the glass, to a place, a direction, and a field of view. The distance shrinks by a constant factor per step. `clearOf` raises the path just enough to pass over the roofs in front of the window, and the picture shifts so that the town lies in its lower third. A test checks that no step jumps.

A floating town hangs in the way itself. There, `bendAround` looks for a detour from the railing to the window that goes through nothing, and `beforeStar` leads the eye between the star and the town. `Rafts` in `aloft.ts` lays out the town and its railing, and `moorings.ts` all of its lines.

### The sky

`system.ts` places the star, the neighbors, home, a giant, and the ships around the settled world, in radii of that world. `company.ts` turns those places into bodies with a size, a color, and light. `bodies.ts` draws all of them in one call. A body is a square that faces the eye, and its shader cuts a lit ball out of it. The bodies are drawn after the fixed stars and as far away as anything can be, so hills and roofs cover them and the air lies in front of them. A body never gets smaller than a point, and no size exists at which a disc turns into one.

`black-sky.ts` holds three ways to look at the day of a world without air, and `black-sky-drawn.ts` draws the sky for them: stars, the band of the galaxy, dust in the plane of the orbits, and the crown of the star. `sky=glare`, `sky=stars`, or `sky=lamps` in the address asks for one, and `night=near` lets lamps and starlight shape the ground close by. Without them, the picture is as it was ([0101](decisions/0101-a-black-sky-to-choose-from.md)).

A giant that covers the star takes away its light everywhere at once, because its shadow is far larger than the moon. By night it throws the shadows, and where no giant shines, the band of stars does. [Decision 0070](decisions/0070-light-of-the-night.md) says what of that light is measured and what is chosen.

A real sky would whirl while years go by. The bodies wait at their places instead, and find the new ones within a second when time stops.

### The way out

`outwardPose` goes on where `descentPose` begins. `view.position` runs from 1 at the window through 0 in orbit to −1, where the star, the orbits, and home are in view. The eye turns around the world, then around its giant, and at last around the star. A test walks the way for all known worlds and for 50 drawn ones, and checks that the world stays in the picture. When the world is only a few pixels wide, one of the bodies replaces it, and ground, town, and air are not drawn any more.

That is the way with true distances. The page takes another one: `closerPose`, while `drawnTogether` brings the star, the orbits, and a giant nearer around a world that keeps its size. `Surroundings` holds both, and `causes.ts` draws the light and the shadows between them ([0098](decisions/0098-a-system-drawn-together.md)). `test/view/closer.test.ts` walks it for all known worlds and 40 drawn ones, on four shapes of screen.

The way has one strong picture in the middle, and which one depends on the world.

- **A giant holds the world.** The first picture already looks over the edge of the moon at the giant (`riseOver`), with the town on this side of the edge. The giant cannot stand lower there than it stands over the town, so it is left out where it stands higher than about 28 degrees. On the way out, the eye sinks behind the moon and the lens gets longer, down to about 16 degrees, until the moon stands small before the giant. Hours pass meanwhile (`Surroundings.hour`), so that the star lights both from the side.
- **Only a star.** The eye goes behind the world and looks back. The world is a crescent, and the neighbors stand in a row with the star, because they share a plane.
- **Neither.** The world becomes one small point.

From the heap of soil, the giant is in view with the town if it stands low enough. `chooseSite` and `chooseLookout` look for places where it does, and the view turns, lowers its horizon, and widens its lens a little where that is not enough.

The picture gives `chart.ts` the places of the orbits, the ships, and the names on the canvas, and it draws them as ordinary elements of the page. `far.ts` says what one reads there. All distances are true. All sizes are too small to see, so bodies are drawn larger, and the page says so.

The way out is closed while two futures share the picture, because they share one sky but not their ships, and while someone's life is followed.

## Work away from the page

A worker (`src/app/worker.ts`) runs colonies and builds worlds, so that the picture keeps moving. Planets are rebuilt when an edit comes to rest. Questions under other lucks run on several workers at once and leave one core free.

## The telling

A run writes thousands of lines, far more than anyone can read in a minute. `beats.ts` chooses about nine moments that carry the story: those that cost or changed the most, spread over the years, with few of the same kind. `Telling` maps seconds to days: time slows down at each moment for as long as it takes to read, and hurries on in between. With two futures, it says for each moment which of them it belongs to.

The first moment is the landing. It has no cause in the log, so `founding.ts` gives it one: the fact about this world that decides most. Every fact there has a condition and a weight, and no text belongs to a certain planet. The first storm, quake, flare, or impact that is told says what in this world does it.

The years wait until the eye is in its place (`awaited` in `main.ts`). For the first colony on a planet, `opening.ts` leads the eye past the window of one person. `known.ts` chooses the person and writes the sentence about them under the name of the planet. While the years pass, it is written for the day of the last told moment, so it never changes by itself.

## Dependencies

| Package | Why |
|---|---|
| three | Matrices, geometry buffers, and WebGL state. All shaders are our own. |
| Atkinson Hyperlegible Next | The page's typeface; see [assets](assets.md) |
| vite, vitest, typescript, eslint, prettier | Building and checking |
| playwright | Takes pictures and recordings in a real browser |
