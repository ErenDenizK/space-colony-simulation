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
  22 numbers,          physics.ts        gravity, air, │     engine.ts      log, people,      report.ts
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

`runColony` founds a colony and steps it ten days at a time. In every step, 21 systems run in a fixed order, from the interventions and the weather to the chronicle. Each one is a module in `src/core/colony/systems` that declares which parts of the state it reads and writes; a test compares that declaration with what the module really does.

- **Stocks move only through `move()`.** It keeps a ledger, and a test checks that every stock equals the sum of what moved.
- **A link holds a whole experiment.** `src/core/changes.ts` writes what differs from the preset or the imagined planet as one short text. The address also carries the seed and the version of the rules, so the page can say when an old link may tell another story.
- **What only the picture needs is written down, too.** The core keeps the mean of a hundred days of power, past crop diseases, and the start of each repair, because the picture shows any day of a finished run. No system may read them, and `test/core/record.test.ts` runs colonies that forget them in every step to prove it.
- **Events are recorded with causes.** `record()` takes the text, a weight from 0 to 3, and the events or facts that led to it. The report walks these links backward from the end.
- **Random numbers are looked up, not drawn in sequence.** `RandomStream` takes a key such as seed, planet, system, person, and date. A new system therefore does not change old results.
- **Math is our own.** `src/core/math.ts` builds sine, exponential, and logarithm from basic arithmetic, because browsers disagree in the last digits, and a colony amplifies them.

To add a system, write its module and register it in `engine.ts`. To add a building, add an entry to `content.ts`, a district in `src/view/settlement.ts`, and an object in `src/view/objects/catalog.ts`.

### Forks

An experiment holds dated interventions, and one of them, `other-luck`, lets chance fall out differently from a day on. `runColonyUntil` stops on a day, and `continueColony` goes on from a copy of that state with other interventions. The copy can be used as often as needed, so twenty lucks share one past.

`questions.ts` turns interventions into sentences that a visitor can ask, and into a short text for the address. `compare.ts` reads the records of both futures: where they part, which store differed most, and what twenty lucks have in common.

## The picture

### One frame of reference

The settlement stands at the origin, x east, y up, z south, in meters. The planet's center lies far below. Because the finest detail and the end of every descent are at the origin, 32-bit numbers are precise where it matters.

The picture's planet has a radius of 26 to 60 km, so that its curve shows early and the way down stays short. The simulation keeps the real values.

### One terrain mesh

`terrain-mesh.ts` builds rings around the settlement that grow by a constant factor, out to the far side of the planet. Every triangle covers about the same angle seen from the settlement. The eye always travels toward that point, so nothing has to be swapped on the way down, and there is no level of detail that could pop or crack.

The price: a view from far to the side would look coarse. A settlement that moves needs a new mesh, which takes a few seconds in the worker.

Details below the size of a triangle come from the shader: ripples, small craters, cracks in frozen ground, streaks of dust, and small billows on a cloud deck. Each fades out before it gets smaller than a pixel.

### Light and air

`air.ts` computes how light travels through the planet's air once per planet, into small tables. The shaders read them for the sky, the light on the ground, and the haze between. The star, the glow of the night, and the colony's lamps all pass through the same function `lightAt`, outdoors and on objects. The lamp in the room at the end has two shadow maps of its own, one toward the window and one toward the back wall.

A cloud deck gets its shape from the same field at every distance: tall storms seen from orbit, hills and valleys from close by. Above a closed deck, the eye adapts to the bright cloud instead of the dim ground.

Shadow maps are fixed to the settlement and not to the camera, so shadows do not crawl during a descent. They are redrawn only when the star or the settlement changes.

`Stage.adapt` sets the exposure from the light at the settlement and the height of the eye, never from the image. Nothing in the picture can therefore make it flicker.

### One frame

1. Ground and objects, with depth.
2. Air and clouds at half the size, marched along each ray.
3. Both joined, with the star's disc.
4. Glow, exposure, tone curve, edge smoothing, and a trace of noise against banding.

### The settlement

The simulation fixes the latitude and leaves the longitude open. `site.ts` looks for the strongest feature at that latitude, a coast or a wall of rock, and decides which way the town faces. The ground right below the buildings is eased to a gentle slope, and a small map of its heights lets banked soil follow it.

`settlement.ts` gives every building a place that it keeps for the whole run. Homes stand in lanes, a ring, a strand along the water, rows, yards, or a street. The wind, the cold, the air, and what the town lies against decide which. On a cloud planet they stand on decks, and new decks join at the sides and behind, so that the way down to the first homes stays free.

### Two futures in one picture

A `Town` holds everything about one settlement that the graphics card needs: objects, lights, paths, shadows. The `Stage` owns the ground, the air, and the star, which two futures share. With a `Split`, it draws the scene and the air twice, each on its side of the border, and then the glow and the tone curve once over both. `ShownColony` does the same for the record: it knows who is at home, what is lit, and what has been built on a day. The way down ends at a window that stands in both futures.

### Windows and people

`household.ts` furnishes the rooms around the window that the descent ends at. The work of the resident decides the things, the family sits beside them, and the food and power of the colony decide what is on the shelf. `traffic.ts` sends those who are neither at home nor asleep along the paths. Both choose by person, so the same person always does the same.

`windows.ts` gives every person a window. It is lit while they are awake at home, so a dying colony goes dark light by light. When power is short, the simulation cuts off industry first, then farms, and homes last, and the lamps show it. From far away a window becomes a point of light of fixed size that dims with distance, so that it neither flickers nor disappears.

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
- **The bench is empty.** When morale is below 0.45, nobody sits and looks at the town. The two on the bench are the largest people in the picture, and of all signs this one tells best how a colony will end. `outdoorsOn` says which share of the usual walks remains on a day: none for five days after a flare whose rays reach the ground, fewer in deep storms, 40% in a serious outbreak. Only the bench asks it so far.

### The descent

`descentPose` maps one number, from 0 in orbit to 1 at the glass, to a place, a direction, and a field of view. The distance shrinks by a constant factor per step. `clearOf` raises the path just enough to pass over the roofs in front of the window, and the picture shifts so that the town lies in its lower third. A test checks that no step jumps.

## Work away from the page

A worker (`src/app/worker.ts`) runs colonies and builds worlds, so that the picture keeps moving. Planets are rebuilt when an edit comes to rest. Questions under other lucks run on several workers at once and leave one core free.

## The telling

A run writes thousands of lines, far more than anyone can read in a minute. `beats.ts` chooses about nine moments that carry the story: those that cost or changed the most, spread over the years, with few of the same kind. `Telling` maps seconds to days: time slows down at each moment for as long as it takes to read, and hurries on in between. With two futures, it says for each moment which of them it belongs to.

## Dependencies

| Package | Why |
|---|---|
| three | Matrices, geometry buffers, and WebGL state. All shaders are our own. |
| Atkinson Hyperlegible Next | The page's typeface; see [assets](assets.md) |
| vite, vitest, typescript, eslint, prettier | Building and checking |
| playwright | Takes pictures and recordings in a real browser |
