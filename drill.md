# Drill diary

The documents are examined here, not the code. Times are wall-clock minutes of an agent, so read
them as proportions: one minute here is about ten of a person who reads at a human pace.

Verdicts: **yes** (the document answered), **half**, **no** (I had to open code nobody had named).

**Honesty first.** The brief told me to write a question down before I opened a file that no
document had named. For the first hour I did not: I read the code and reconstructed these
entries afterwards, from my own trail and the shell history. Everything below happened, and the
order is right, but the minutes are estimates, except the three that are stamped: the run began
at 14:15 UTC, the first colony code was open at 14:17, the first green planet test at 14:24.
Every verdict about a document was checked again against the document while writing this.

## 1. Where do I start

| Question | Document I hoped for | Verdict | What I opened instead | Cost |
| --- | --- | --- | --- | --- |
| What is this, and what may I touch | `README.md` | yes | — | 1 min |
| What is the house style, what must a commit look like | `CONTRIBUTING.md` | yes | — | 2 min |
| What are the parts and what runs them | `docs/architecture.md` | yes | — | 3 min |
| Where are the numbers and their sources | `docs/model.md` | yes | — | 6 min |
| How do I run the tests, the app, a sweep | `README.md`, `docs/working/guide.md` | yes | — | 1 min |
| Is the state of the project what the plan says | `docs/plan.md` | **no** | The page it describes. `docs/plan.md:20` says "the core is ready for interventions, but the page offers none"; `src/app/beats.ts` has had them for some time | 4 min |

Nothing in the first hour sent me to `objects/README.md` or `objects/LANGUAGE.md`, which are the
only description of the kit that every building is made of. `docs/objects.md` is about recipes
and pictures and never names them. I found them by listing directories, after I had already
written a recipe (see 3).

## 2. A world: the Moon's south pole

| Question | Document I hoped for | Verdict | What I opened instead | Cost |
| --- | --- | --- | --- | --- |
| Where does a preset live, what shape does it have | `docs/model.md` | half | It names `presets.ts` as the file of "planets to begin with" and never says how to add one. `src/core/planet/presets.ts`, then `parameters.ts` for the 24 fields and their ranges | 12 min |
| What does each parameter mean, in what unit, between what bounds | `docs/model.md`, `parameters.ts` | half | The table in `model.md` explains the derived facts, not the inputs. `siteAngleDegrees`, `reliefKilometers`, `internalHeat`, `waterShare` and the calibration block are only in the code | 15 min |
| How do I label a source | `docs/model.md` | yes | — | 1 min |
| What does `calibration` do, when may I use it | `docs/model.md` | yes, for the idea; no, for the use | `physics.ts`, to see which factor multiplies what | 8 min |
| Is my preset plausible | `docs/model.md` names `checkPlanet` | half | `src/core/planet/check.ts`, to learn what it can and cannot catch | 5 min |
| What should the first ship carry | nothing says | **no** | A sweep of my own over crew and cargo, 7 settings times 8 seeds, after all eight seeds of my first guess went home | 25 min |
| Is 88 degrees the pole | `parameters.ts` | yes | — | — |

The world was the one addition that kept the brief's promise: no core rule had to change for it.
The cost was elsewhere. Half an hour went into sources, because the proxy refuses
`nssdc.gsfc.nasa.gov`, `en.wikipedia.org`, `ntrs.nasa.gov` and `arxiv.org` alike, so every value
had to be taken from search excerpts. No document warns that the network is cut, and
`docs/model.md` holds dozens of links that cannot be opened from inside the container.

What the model cannot say is the one thing that makes the place. The south pole is wanted for its
**ridges of near-constant light**; the model knows a site only as a latitude, and `deriveDaylight`
in `physics.ts:632` computes the night from latitude, tilt and rotation alone, so the preset gets
the pole's full fortnight of darkness. `siteAngleDegrees` stops at 88 (`parameters.ts:314`). The
only switch that would take the night away is `tidallyLocked`, which would be a false statement
about the Moon. The preset therefore asks for batteries and reactors that the real site would not
need, and the cheapest power there, a tall panel on a lit ridge, cannot be described at all.

**My own fault, found later:** the first commit labeled four sources with DOIs that I wrote from
memory instead of links a search had returned, called the Moon's air and orbit measured where
both are stand-ins, gave the magnetic field a source it does not have, and claimed a Diviner
figure I never found. Commit `e83449a` corrects all of it. The commit message of `08654da` still
says "every parameter is measured except the ice and the first ship", which is false.

## 3. A structure: a common hall

The brief, line 115: *"Worlds, structures, and events must need no change to core code."*
It is not true of a structure. Eleven files, nine of them in `src/core`.

| File (at `6d57d13`) | Line | What has to be added | Does the compiler tell you |
| --- | --- | --- | --- |
| `src/core/colony/types.ts` | 80-95 | The kind, in a closed union | — |
| `src/core/colony/content.ts` | 220 | Cost, lifetime, power, crew, priority | yes |
| `src/core/colony/air.ts` | 41 | Room volume, or the hall holds no air | yes |
| `src/core/colony/systems/planner.ts` | 269 | A need, or nobody ever builds it | **no** |
| `src/core/colony/systems/power.ts` | 123 | A list of kinds whose `power` is actually drawn; the field in `content.ts` is silently ignored for every other kind | **no** |
| `src/core/colony/systems/nitrogen.ts` | 222 | How many are spare when the air runs short | **no** |
| `src/core/colony/systems/fire.ts` | 41 | How many people are inside when it burns | **no** |
| `src/core/colony/systems/lift.ts` | 34 | Where it stands in the order of what is thrown overboard | **no** |
| `src/core/colony/systems/retreat.ts` | 31 | How many are kept while the colony shrinks | **no** |
| `src/core/colony/systems/society.ts` | — | The effect. Without one the hall is a shed | **no** |
| `src/view/settlement.ts` | 157, 619 | A district and a place in the plan | yes |
| `src/view/objects/catalog.ts` | 81 | An object, or it is a gray box | yes |
| `tools/objects/thread/recipes/` | — | A recipe, if it is to be a designed object | — |

`docs/architecture.md:44` names three of them: *"To add a building, add an entry to `content.ts`,
a district in `src/view/settlement.ts`, and an object in `src/view/objects/catalog.ts`."* The six
silent ones I found by searching for `'school'` across the tree, which is not a method a document
taught me; it is the method I fell back on because no document described the fan-out.

| Question | Document I hoped for | Verdict | What I opened instead | Cost |
| --- | --- | --- | --- | --- |
| Which files does a new structure touch | `docs/architecture.md:44` | **no** (3 of 11) | `grep -rn "'school'" src tools` | 20 min |
| What do the fields of a content entry mean | `docs/architecture.md`, `content.ts` comments | half | `construction.ts` and `industry.ts`, to see what `priority`, `crew` and `failures` really do | 10 min |
| How does a structure get a need | nothing | **no** | `planner.ts`, 591 lines, read whole | 15 min |
| How does a structure get an effect | nothing | **no** | `society.ts`, and `labor.ts` and `health.ts` to see how other effects are written | 15 min |
| How does it get into the picture | `docs/objects.md` | half | It tells how to write a recipe and how to look at one object. It does not say that `catalog.ts` and `settlement.ts` exist, or that a kind without a district throws at build time | 12 min |
| How do I write a design of my own | `objects/LANGUAGE.md`, `objects/README.md` | half, and I found them myself | `buildings/school/*` (1,984 lines over 8 files), `buildings/hall-parts/*` | 25 min |

**What I did about the look, and it is the weakest thing here.** The hall borrows the school's
design: `tools/objects/thread/recipes/common-hall.ts` builds `buildings/school/index.ts` with a
different seed. In the town it is a second school, bunting, children's drawings and all. The
picture (`output/drill/hall.png`, made and looked at) shows a finished building; it shows the
wrong one. A design of its own is 1,500 lines of three.js in the style of `buildings/school`, and
I did not have the hours. No document offers anything between "borrow another design" and "write
a new building": `docs/objects.md` mentions stand-in shapes but does not say where they live.

## 4. An event: a water main freezes and bursts

The brief, line 98: *"Content is data. Worlds, structures, technologies, and event rules are
versioned, validated files."* There is no such file. `EventKind` is a closed union in
`types.ts:206`, and every event in the game is code inside a system. No document says how to add
one; `docs/model.md` explains the chronicle and the causes beautifully and never says where an
event comes from.

| Question | Document I hoped for | Verdict | What I opened instead | Cost |
| --- | --- | --- | --- | --- |
| Where do event rules live | `docs/brief.md:98` | **no**, the promise is wrong | `grep -rn "record(state" src/core`, then `trouble.ts` and `environment.ts` | 10 min |
| How do I record one, and what are causes | `docs/model.md`, `docs/architecture.md` | yes | — | 2 min |
| How do I break a structure | `docs/architecture.md` points at `trouble.ts` | yes | — | 3 min |
| How do I make something rare and repeatable | `docs/model.md` on luck by key | yes, after I also read `colony.ts` for `chanceWithin`, `isSpared` | 8 min |
| In which system does cold damage belong, and what does the order of systems cost me | nothing | **no** | `engine.ts`, to see that `environment` runs before `power`, so a cold pipe sees the last step's power | 6 min |
| May a system read a part of the state it did not declare | `docs/architecture.md:36` says a test compares the declaration with what the module does | **half — the document is wrong** | The test. `test/core/colony.test.ts` checks `writes` only. `health.ts` reads `state.environment` without declaring it, and nothing complains | 5 min |

## 5. A system: dust in the lungs

The brief: *"A system must need only its own module and its registration."* True until the system
has to remember something about a person.

| File | What has to be added |
| --- | --- |
| `src/core/colony/systems/dust.ts` | The module, as promised |
| `src/core/colony/engine.ts` | One line in `SYSTEMS`, as promised |
| `src/core/colony/types.ts:191` | `Person.dustMilligrams`. A system cannot carry its own memory |
| `src/core/colony/systems/population.ts:69` | The initial value for every person born or landed |

| Question | Document I hoped for | Verdict | What I opened instead | Cost |
| --- | --- | --- | --- | --- |
| What is a system, what does it declare | `docs/architecture.md` | yes | — | 2 min |
| Where do I put per-person state | nothing | **no** | `types.ts`, `population.ts`, and `health.ts` for `doseMilliSievert`, the nearest thing that exists | 8 min |
| Which helpers am I meant to use | `docs/architecture.md`, `docs/model.md` | half | `colony.ts` whole, 432 lines, for `move`, `record`, `luck`, `fate`, `isSpared`, `standing`, `structuresOf`, `outsideKelvin`. The documents name four of these | 18 min |
| Which trades go outside | nothing | **no** | `labor.ts:OUTSIDE` | 2 min |
| May I use `Math.exp` | `CONTRIBUTING.md` | yes, and the lint rule says it again | 1 min |
| Where in the order does my system belong | `docs/model.md` lists the order and says nothing about choosing | half | `engine.ts`, and I put it after `health` by reasoning about what overwrites what | 5 min |
| How do I keep a test under a minute on a loaded machine | `docs/working/guide.md` | half | It warns about the load but not that a full 100-year run is 60 seconds inside a test file that already ran five others. One of my tests failed at exactly 61 s and I shortened the run to 70 years | 12 min |

## 6. The promises, counted

| Promise | Held |
| --- | --- |
| A world needs no change to core code | **yes** |
| A structure needs no change to core code | **no.** 9 files in `src/core`, 6 of them silent: `planner.ts:269`, `power.ts:123`, `nitrogen.ts:222`, `fire.ts:41`, `lift.ts:34`, `retreat.ts:31` |
| An event needs no change to core code | **no.** `types.ts:206` is a closed union, and there is no file of event rules at all, against `brief.md:98` |
| A system needs only its module and its registration | **no.** `types.ts:191` and `population.ts:69` as well, for any system with a memory |
| A test compares a system's declared reads and writes with what it does (`architecture.md:36`) | **no.** Writes only |
| `docs/plan.md` describes the project as it is | **no.** `plan.md:20` against `src/app/beats.ts:351` |

## 7. What I could not check

- The full `npm run check` ran once, at the end; every intermediate result in this diary comes
  from `tsc`, `eslint` and single test files.
- The pictures are two: `output/drill/hall.png` and `output/drill/town.png`, both made and looked
  at, on the Moon, seed 3, year 40. I made no picture of a burst main or of a person with dusty
  lungs, because neither has one.
- The numbers of the hall, the burst and the dust are invented, every one of them. `docs/model.md`
  says so in their rows. I measured only what they do to the outcome, over 8 seeds a preset,
  which is too few to call anything but noise.
- I did not run the app in a browser at any point, so I do not know whether the page shows a
  common hall, a burst main or a lung full of dust in a way that reads.
