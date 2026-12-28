# Census of the simulation, for those who join a society to it

Read on `/tmp/claude-0/s/271196344001/scratchpad/build/lead` (rules 20), 28 December 2026. File names without a folder are in `src/core/colony/` or its `systems/`. "Per 100 y" are means over 60 earlier runs (7 presets, 13 drawn worlds, 3 lucks, 4,195 years) from `/tmp/claude-0/s/271196344001/scratchpad/minds/census/`. I ran only the readers of those numbers, and no new colony.

What is marked (memory) is from memory and was not checked. "In truth" and "should hang on" are judgments, not measurements.

## A1. All kinds of events

**cause**: a threshold or a calendar brings it. **weighted die**: a chance that moves with the state. **bare die**: a chance or a draw that nothing in the state can move. A kind counts by what decides whether and when it comes.

Of 41 kinds: **21 by cause, 10 by a weighted die, 9 by a bare die, 1 never happens** (`ship-missed`).

| kind | per 100 y | today | where | what brings it | what would bring it in truth | what it could set off | people before / during / after | lost for good |
|---|---|---|---|---|---|---|---|---|
| landing | once | cause | engine.ts:359 | the founding | the same | everything | - | - |
| giant | .29 | cause | systems/giant.ts:25,60 | the course of the moon through the rays of its giant | the same; it can be reckoned years ahead | dose, indoor weeks, cancer decades later | dig in, plan outside work / stay in / count the dose | years of life |
| ship-arrived | 35 | cause | systems/supply.ts:380-440 | the calendar; what it brings is what is lacking | what those at home decide to load and who volunteers | cough, newcomers, departures, jobs, news | ask for something / share it out / live with the newcomers | the seat of whoever stayed |
| ship-lost | 1.6 | bare die | systems/supply.ts:43,403 | 4.5% of landings, always the same | a worn hull at home, a storm or dust on the landing day, a pad and beacons that nobody kept | shortage, vote to stay or go, quarrel over who said "land" | keep pad and beacon, wave the ship off / rescue / search the wreck | the ship, its people, its load |
| ship-missed | 0 | never happens | types.ts:335, events.ts:78 | the word exists, nothing records it | a cut at home (which is told as support-changed) | - | - | - |
| support-changed | .74 | weighted die | systems/supply.ts:166-188 | goodwill (follows morale at 12% a year) and noise; the reason is picked at random (:176) | cost, years without a success, deaths in the news, what the town wrote home | no spares, no newcomers, nobody can leave | write home, send something back / live from the stores / learn to make it | the way home (22% for good, :169) |
| storm | 40 | weighted die | systems/environment.ts:174-186 | a fixed rate times a dust factor that is a random walk itself | season and heat (dust: the warm half of an eccentric year), clean ground, low after low on wet worlds | dark panels, breakdowns, slides, floods, people shut in | take in kites, fill batteries, clear the yards / stay in or go out for someone / count and repair | whoever was outside; harvest |
| storm-ended | 40 | bare die | systems/environment.ts:186 | its length was drawn at the start | the store of dust or heat is used up | - | - | - |
| flare | 13 | bare die | systems/environment.ts:353-357 | a constant rate of the star | twist that builds up in spots, more of them in the active years of a cycle | dose, breakdowns on long cables, storm in the upper air | watch the spots, bring people in / shelter / tests, blame | years of life; machines with long cables |
| quake | 14 | bare die | systems/environment.ts:456-459 | a constant rate of the planet, strength drawn apart | stress that heat, tides, and shrinking load on a fault | slide, broken walls, cut lines, fear | brace, move off the slope / door drill / aftershocks, dig | buildings, the dead, trust in a place |
| impact | .07 | bare die | systems/environment.ts:494-514 | a constant rate, target at random | a swarm that returns, a belt stirred by a companion | one ruin, a breach | dig in, watch the sky / second door / nothing | the building, half of those inside |
| climate | 1.8 | bare die | systems/environment.ts:51-84 | a random walk of the dust (memory 9 years) | dust that storms lift and rain or ice binds | storms, weak panels, bad crops | more panels or another source / ration / clean | - |
| season | 3.4 | cause | systems/environment.ts:111, polar-night.ts:51,62 | the orbit | the same | cold, dark, low mood, storms (missing link) | stores / long night / spring | whoever froze |
| deposit | 2.9 | cause | systems/chronicle.ts:74-166 | ice taken out of the ground; how much there was is drawn once (engine.ts:109) | the same | longer ways, a dispute over the next field | drill first / save / move | the near ice |
| built | 404 | cause | systems/construction.ts:113 | the list of needs of the planner | someone wanted it, someone else wanted another thing | room, upkeep, who lives where | ask, argue / build / live beside it | the material, the place |
| moved | 1.5 | cause | moving.ts:195,276 | a building in the way | the same | - | - | the old place |
| failure | 2486 | weighted die | systems/maintenance.ts:253-259, trouble.ts:69 | type, wear squared, care; but .5 of the factor is a floor: 45% of the hazard has no reason | wear, put-off care, a part from a bad lot, a tired hand | shortage, hole, accident, blame | care, spares, the second pump / isolate / repair or bodge | the person behind the wall |
| repaired | 3712 | cause | systems/maintenance.ts:275-360 | hands and parts | the same | - | - | - |
| abandoned | 27 | cause | systems/maintenance.ts:392, society | 900 days broken, or no longer needed | the same, and somebody decided it | shortage, smaller town | - | the building |
| worn-out | 26 | cause | systems/maintenance.ts:246; durability drawn, colony.ts:372 | condition at zero | the same | shortage (474 of these in 4,195 years) | overhaul in time / run it to the end / replace | the machine; on ship worlds also the kit |
| cleared | (in built) | cause | metal.ts:186 | a ruin is taken apart | the same | - | - | the ruin as a memory |
| shortage | 29 | cause | trouble.ts:252 | supply under need | the same | death, breakdown, anger, theft (missing), rule | stores / who gets what (missing: all get the same) / blame | the dead; the trust of whoever got less |
| shortage-ended | 29 | cause | trouble.ts:252 | supply over need | the same | - | - | - |
| decision | 283 | cause | planner.ts:733, supply.ts:303, society.ts:274-301, lift.ts:156, metal.ts:290,343, life-support.ts:427,456, nitrogen.ts:140-248 | a formula of need; only stay or go is counted by heads | people who want different things | all of it | talk / count / live with it, regret | time; a road not taken |
| blight | 22 | weighted die | systems/farm.ts:150-190 | beds and knowledge; comes back while spores last | one sort of seed, shared water, warm wet halls, infected hands | ration, hunger, first theft, new seed | keep sorts apart, look at leaves / burn beds or wait / keep seed | a sort of seed for ever; the hungry |
| fire | 0 | weighted die | systems/fire.ts:84-90 | only oxygen above 37%; never once in 60 runs | a hot bearing, bad cable, a stove, welding, oxygen | ruins, smoke, shut doors on somebody | care, sparks watch / shut the door or go in / who left it on | rooms, stores, archive, people |
| outbreak | 10 | weighted die | systems/health.ts:352-367 | size, crowding, a ship within 60 days; no carrier, no immunity | somebody infected meets people without defense | sick growers and engineers, orphans, anger at newcomers | quarantine of the ship / nurse or shut out / who was kept out | people; the last medic |
| outbreak-ended | 10 | bare die | systems/health.ts:399,407 | length drawn | nobody left to infect | - | - | - |
| illness | small foundings only | weighted die | systems/health.ts:237-251 | age, care, weakness | the same | one empty place at work, a vigil | rest / sit with them / - | the person |
| illness-ended | small foundings only | bare die | systems/health.ts:123 | 1 in 2.5 dies, whoever it is and whoever nurses | nursing, food, age | grief, blame of the medic | - / nurse / - | the person |
| birth | 484 | weighted die | systems/population.ts:319-335 | age, morale, beds, hunger, gravity, rays, and the ambition of the leader | two people who dare to | crowding, hope, a pupil in 16 years | - / - / name | - |
| death | 254 | weighted die | systems/health.ts:204-300, life-support.ts:144-196, trouble.ts:122,162 | 15 causes; most weighted by age, care, depth of need | the same | grief, quarrel, rule, election, lost craft | - | the person and what only they knew |
| departure | 12 | cause | systems/supply.ts:337; systems/ties.ts:530-553 | morale under .38 with a pull by friends; or all after the vote | a letter from home, a quarrel, a child, a friend who goes | lost craft, emptiness, next departure | talk them out of it / wave / a letter comes back (missing) | the person, their craft |
| tie | 46 | bare die | systems/ties.ts:101-417 | pairs drawn among house or trade; one in four closest mourners blames | time spent side by side, help in need, a wrong done | today only more ties | - / speak or keep silent / peace | a friendship |
| unrest | 3.2 | weighted die | systems/society.ts:246-260 | mean morale under .36 | a wrong with a name, a group that talks, somebody who starts | election, half the work gone | hear them / give in, wait, or lock up (missing) / split or peace | trust; today nothing, everybody gets +.12 (:244) |
| knowledge | 2.2 | cause | systems/society.ts:179,189 | steps of teachers and time | one person who finds or teaches it | better care, new crafts | - | a craft whose last master dies (missing: crafts never sink) |
| milestone | 11 | cause | chronicle.ts:169-187 and ten other places | a number is reached | the same | - | - | - |
| election | 17 | cause | systems/council.ts:48-118 | every seven years, a death, or a strike; the three candidates are picked at random | somebody wants it, somebody asks them, others count | caution, ambition of the town | stand, promise / vote (missing) / be brought down (only by strike) | - |
| rule | 6.4 | cause | systems/rules.ts:171-217 | enough dead within 500 days; dropped by a die once memory is under .5 | the same, but voted, broken by someone, and enforced or not | fewer dead, less work done, blame when dropped | propose / obey / forget | those who die after it is dropped (176 edges rule>death) |
| intervention | visitor | cause | systems/interventions.ts | the visitor | the same | - | - | - |
| end | once | cause | engine.ts:433, chronicle.ts:206 | nobody is left, or the years are over | the same | - | - | all |

What the sorting shows:

- **Nearly everything that people do is a cause, and nearly everything that happens to them is a die.** The 21 causes are calendars, thresholds, repairs, and buildings. No blow from nature shows itself beforehand (only a dusty year makes storms likelier, and it is a walk itself), so nobody can be right or wrong about one. That is what an attitude needs.
- **No event of nature sets off another one.** Quake, storm, flare, and climate are roots without parents.
- **The three endings that could be stories (storm, outbreak, illness) are lengths drawn at the start.**
- **Five endings of trust are missing as kinds**: theft, a refusal, a split, somebody shut out, a letter from home.

## A2. All uses of chance

75 uses: **29 weighted, 46 bare**. Causes use no die. Several draws from one stream that decide one thing are one use.

| where | what it decides | today | what weighs it | what it should hang on |
|---|---|---|---|---|
| environment.ts:51-57 | dust of the years (walk) | bare die | its own past | ground dried and bound, storms that lifted it |
| environment.ts:61-63 | warm and cold years (walk) | bare die | its own past | the star, the dust, the ice cover |
| environment.ts:174-176 | a storm comes | weighted die | dust factor, thus a die weighs a die | season, heat, dust that is ready |
| environment.ts:180 | strength of a storm | bare die | - | what had gathered |
| environment.ts:186 | length of a storm | bare die | - | how long the store lasts; how large the low is |
| environment.ts:243 | an updraft tears an envelope | weighted die | strength, not the age of the envelope | condition of the envelope too |
| environment.ts:353-355 | a flare comes | bare die | fixed rate of the star | twist in the field, active years |
| environment.ts:357 | strength of a flare | bare die | - | size of the spot |
| environment.ts:365 | a surge breaks a machine | weighted die | strength; long cables only | also spare fuses and whether somebody switched off |
| environment.ts:374 | who is outside, how much each takes | weighted die | share of hours outside by trade | the shift that was sent out and whether the warning was obeyed |
| environment.ts:381 | death by a flare | weighted die | dose | the same: good |
| environment.ts:456-457 | a quake comes | bare die | fixed rate of the planet | stress on the fault |
| environment.ts:459 | strength of a quake | bare die | - | stress released |
| environment.ts:466 | a quake breaks a building | weighted die | strength, kind, condition | also the ground (done in trial/land) |
| environment.ts:494-495 | a rock falls | bare die | fixed rate | swarm, belt |
| environment.ts:499 | which building it hits | bare die | - | bare is honest here |
| environment.ts:514 | who inside dies | bare die | one half | doors, suits, depth |
| health.ts:211,247-253 | natural death, illness, cancer | weighted die | age, care, dose, loneliness, health | the same: good |
| health.ts:250 | days in bed | bare die | - | age, care |
| health.ts:123 | a sick person dies | bare die | 1 in 2.5 | nursing, food, who sits there |
| health.ts:212,281 | accident | weighted die | trade, danger outside, fatigue, skill, knowledge, rule, storm | the same: good; add who was alone |
| health.ts:213,228 | who is infected | weighted die | one spread for all | houses and ties along which it goes, defense from last time |
| health.ts:214,231 | who dies of it | weighted die | age, health, care | the same: good |
| health.ts:358-359 | an outbreak comes | weighted die | size, crowding squared, a fresh ship | a carrier and the share without defense |
| health.ts:363-372 | which one, how grave, whether a plague | weighted die | plague by size of the town; the rest bare | years without contact, medicine used up |
| health.ts:399-409 | how long, how fast, how deadly | bare die | caution only shifts it by a fifth | ends when nobody is left to infect |
| fire.ts:90 | a fire comes | weighted die | oxygen above 37% only | heat, cables, care, stoves |
| fire.ts:48-55 | where it starts and how far it runs | weighted die | oxygen | the room with the worst care; doors |
| fire.ts:69-72 | who is caught | weighted die | home, oxygen | the same |
| farm.ts:150-156 | blight comes or comes back | weighted die | beds, knowledge, spores | sorts, water, spores: the return is already right |
| farm.ts:157-171,187 | how much, which one, how long | bare die | - | sort of seed, shared water, whether beds were burned |
| farm.ts:158-184 | the great failure | weighted die | size of the farm | one sort for the whole town |
| trouble.ts:70 | a breakdown is a hole | bare die | one in four | wear of the wall, not of the pump |
| trouble.ts:114 | the door does not close | bare die | .06 | care of the door, how long since the last drill |
| trouble.ts:124,163 | who dies behind it | weighted die | pressure, knowledge | the same; add who held the door |
| maintenance.ts:195,259 | a machine breaks | weighted die | type, wear squared, care, gusts; floor of .5 | no floor, a bad lot |
| maintenance.ts:348 | a bodge works | weighted die | technology | skill of the one who does it |
| maintenance.ts:528 | the overhaul starts now | bare die | .12 a step | a free hand |
| colony.ts:372 | how well a building was made | bare die | - | hurry, skill of the builder, bad material |
| supply.ts:75 | the ship is early or late | bare die | 5% of the interval | honest enough |
| supply.ts:156-158 | goodwill at home (walk) | weighted die | morale, and noise as large as it | cost, news, letters |
| supply.ts:166-168 | support is cut | weighted die | goodwill | the same: right idea, weak link (14 shortages followed in 4,195 years) |
| supply.ts:169-173 | for good or for some ships | bare die | .22 | how the talks went |
| supply.ts:176 | why (recession, war, election) | bare die | - | nothing: the reason is decoration |
| supply.ts:380-385 | age and skill of who comes | bare die | trade is the scarcest | why they come: a family member, an ideal, a debt |
| supply.ts:403 | a ship is lost | bare die | .045 | see the event |
| society.ts:252-253 | a strike begins | weighted die | mean morale, size | people who share a wrong |
| society.ts:260 | how long it lasts | bare die | 20 to 60 days | stores of both sides, who gives in |
| society.ts:298 | the vote to leave is held now | weighted die | majority, then .08 or .025 a step | somebody calls it |
| council.ts:30-31 | convictions of a person | bare die | for life | what they lived through; a rest by nature |
| council.ts:58-67 | the three candidates | bare die | any three grown-ups | who is known, trusted, angry |
| systems/rules.ts:171-173 | a rule is dropped | weighted die | memory, boldness of the leader | the same: the best die in the program |
| systems/ties.ts:101 | how many friends someone wants | bare die | for life | honest as nature |
| systems/ties.ts:125-131 | friends from the ship | bare die | - | training together: honest enough |
| systems/ties.ts:158-173 | who becomes friends | bare die | house or trade as the pool | shifts, help, same loss, same view |
| systems/ties.ts:191-198 | who teaches whom | bare die | better of two | the same |
| systems/ties.ts:224,235 | who is blamed | bare die | any engineer, medic, colleague | who was really on that shift |
| systems/ties.ts:296 | whether somebody is blamed | bare die | one in four | whether it could have been avoided, and temper |
| systems/ties.ts:327 | a friend of both takes a side | bare die | .35 | the stronger tie (it decides which, not whether) |
| systems/ties.ts:347,415 | peace at a grave, peace by time | bare die | .5 and .012 a quarter | common friends, common need |
| population.ts:235-250 | courtship | bare die | .02 a step; friends more likely only with a ship | the tie that exists |
| population.ts:319-335 | birth | weighted die | age, morale, beds, hunger, gravity, rays, leader | the wish of the two and not of the leader |
| population.ts:90-119 | sex, name, temperament | bare die | - | bare is right: leanings must not follow from it |
| population.ts:212 | which of the matches it becomes (small foundings) | weighted die | how the two know each other | the same: good |
| life-support.ts:144-156 | death by thirst, cold, heat, bad air | weighted die | depth, frailty | who was given the last of it |
| life-support.ts:183 | frailty | bare die | for life | honest as nature |
| systems/afloat.ts:42,45 | a joint breaks, a raft drifts off | weighted die | waves, place in the row, condition | the same: good |
| afloat.ts:229 | who drowns | bare die | .12 or .02 | night, suit, who went after whom |
| retreat.ts:54 | the retreat begins now | bare die | .12 a step after a threshold | somebody says it |
| engine.ts:109 | water under the ground | bare die | once | honest: nobody could know |
| engine.ts:235-240 | age and skill of the first crew | bare die | training | honest |
| settlers.ts:101-226 | families, ages, names, skills | bare die | shares of the party | honest |
| chronicle.ts:102 | direction of a new field | bare die | - | the ground (trial/land has one) |
| interventions.ts:42,78,163 | volunteers, who is sent home, which machine is broken | bare die | only if the visitor asks | honest |
| upgrade.ts:139-152 | friends for old saves | bare die | - | no rule of the world |

Three findings that a reader of the code would not expect:

1. The storm is weighted by the dust, and the dust is a random walk. **A die that weighs a die looks like a cause and is none.**
2. The reason for a cut at home is drawn after the cut (`supply.ts:176`). It is the only place where the program **invents a cause**. It should go first.
3. `health.ts:123`: the log names the medic who sits at the bed (`:107`), but her care changes nothing from then on. Care has already counted in who falls ill.

About 15 bare draws should stay: nature given at birth (temperament, frailty, wish for friends), names, the water under the ground, which roof a rock hits. **Chance is honest where nobody could have known.**

## A3. The two trials

| Branch | What it adds | Class | Note |
|---|---|---|---|
| front | showers, lows, lightning (`src/core/planet/showers.ts`, `weather-course.ts`, `lightning.ts`) | drawn by seed and day | **Only a picture.** Nothing in `src/core/colony` reads it. A storm of the record is dressed with showers, and never comes from them. |
| trial/land, slide | `systems/ground.ts:286-342` | weighted: how soaked or shaken, how steep, how many steps people have cut (`CUT` 1.4) | The best model for this census: a real quantity (`land.soak`), a place, and a human part. Not a full strain yet: soak halves every step (`:520`), and a slope that came down is as ready as before. |
| trial/land, flood | `:345-414` | cause, given one draw for the hardest shower (`:527`) or tide (`:556`) | |
| trial/land, drift and gusts | `:424-505` | weighted by the wind at the place | Snow and dust stay in the yard: a real store. |
| trial/land, lesson | `:138-193`, `ground.ts:108-127` | cause | Witnesses fade, the line loses its force. Same shape as `rules.ts`. Join the two. |
| trial/land, small dice | who is dug out `:225`, who drowns `:363`, washed away `:396` | weighted; `:258` (.75 is lost) bare | |

The front knows real rain by the hour and the land knows real soak, but they do not know each other: the land draws its own cloudburst. One source of rain for both would make the slide something that a visitor has seen fall.

## B. One rule that turns a die into a cause: the strain

Every danger has one number S, "how ready it is". Four sentences, the same for all:

1. **It fills from real quantities.** `dS/dt = inflow(state) - relief(state, work)`. The inflow is something the program already has: heat of the planet, dust, unmended wear, people without defense, wrongs that are not made good.
2. **It shows.** Above about .6 there are signs in the world and not on a dial: cracks, spots on the star, yellow leaves, a cough, two tables that eat apart.
3. **Only the day is chance.** Rate per year = `exp((S - 1) / w) / T`. T is the usual time between two of them. **w says how much nobody can know**: near 0 it is clockwork, very large it is the bare die of today.
4. **What breaks loose is taken off.** The strength is the strain that is released, a share of S. A long quiet makes a hard blow possible, and a small blow buys time.

Why this and not another form:

- **It keeps the means of today by itself.** In the long run as much is released as flows in, so rate x mean release = inflow, for every w. I ran a toy of it (`/tmp/claude-0/s/271196344001/scratchpad/society/census-scratch/strain.py`, 60,000 years each, wanted: one in 10 years):

| w | mean gap | spread of the gaps (1 = die) | next blow within 2 years | blows that came at S > .9 | share of all time at S > .9 | link between gap and strength |
|---|---|---|---|---|---|---|
| .05 | 10.0 y | .26 | 0% | 99% | 27% | .05 |
| .15 | 10.1 y | .34 | 1% | 92% | 35% | .32 |
| .4 | 10.1 y | .50 | 6% | 77% | 41% | .62 |
| 1 | 10.1 y | .67 | 11% | 64% | 44% | .75 |
| 5 | 10.0 y | .89 | 17% | 51% | 46% | .82 |

  So even at w = .15 the signs stand for years on end and most warnings are followed by nothing for a long while. **That is the gold for a society: a warning that is right in the end and wrong this year.** Who believes it, who is laughed at, and who had said so are then real questions.
- **It keeps the experiment.** S of nature does not hang on people, so two towns under one sky get the same strain. The draw of a step stays the same number as today (`happensWithin(uniform, rate, days)`), so up to the first difference less strain can only take a blow away and never add one. After that, the town that was spared carries the strain on, which is the truth.
- **It needs one decision**: `isSpared` ("What if it had not come?") must let the strain go without the harm. Otherwise the same blow comes ten days later and the question of the visitor breaks.
- **It costs one number a danger, or one a house or person.** No list, no search.

Open criticism: in reality quakes and flares cannot be foretold by the time since the last one with any useful skill (memory; the idea that quiet faults are overdue is disputed). So **give them a large w (about 1), and give the small w to what people cause themselves**: walls, seeds, stores, wrongs. A model where quakes come on time would be a false law. The form itself is known in the study of quakes as a stress release model (memory).

### On paper for eight events

Inflow is scaled so that the mean over all worlds stays that of today. "per 100 y" is today.

| Event (per 100 y) | S is | Fills from | Falls by | Signs | w | People before / during / after |
|---|---|---|---|---|---|---|
| **1. Breakdown and hole** (2486, a fourth are holes) | wear that already exists: 1 - `condition`, one for the machine and one for the wall | age, sea, dust, `care` under 1 (`maintenance.ts:230-236`) | overhaul, spares | hiss, frost at the seam, patch on patch | .15 | whose wall is mended first / shut the door on somebody or not / who signed that it could wait. Change: drop the floor of .5 (`:256`), hole and door hang on the wall and the last drill (`trouble.ts:70,114`) |
| **2. Unrest and the fall of a leader** (3.2) | a grievance per person against one address (leader, trade, house, home) | going short while others do not, a dead friend who could have lived, a rule broken by those above, a promise not kept | it is made good, time, the address goes | empty chairs, two tables, slow work | .3 | hear, share, step back / strike, lock, seize / split or peace. S of a circle, not the mean of the town. Replaces `society.ts:246-260` |
| **3. Outbreak** (10) | share of people without defense x contacts x time that somebody is infectious; over 1 it runs | births, newcomers, defense that fades in years without contact | having had it, shut doors | the first cough on the landing day | none: it either runs or dies out | three weeks for the ship outside / who nurses, who is shut out / kin of the dead. It goes along houses and ties (`health.ts:228` uses one spread for all). In small closed towns colds die out and come back with a ship (memory; reported from remote islands) |
| **4. Blight** (22) | spores x share of beds with the same seed and water | monoculture, full halls, few hands, wet warmth | burn beds, mix sorts, a fallow season | spots on one bed | .2 | mix and eat less / burn a healthy half or hope / whose seed is left. The return within 1,100 days (`farm.ts:150-156`) is already half of this |
| **5. Home lets go** (.74) | cost of the ships and years without a word that counts at home, minus goodwill | tonnes sent, deaths told, cold letters | something sent back, a visitor who returns, letters | shorter letters, less in the hold, an older ship | .4 | what do we write, do we tell of the dead / live from stores / who had lied. Replaces the noise and `supply.ts:176`; the reason is then the largest inflow |
| **6. Storm** (40) | dust that is loose, or heat in the sea | the warm half of the year, dry years, quiet months | the storm itself, frost, rain | haze, a red low sun, wind from one side | .4 | bring in the kites, call back the far team / go out for the missing / clear the yards, count. Needs the season (missing edge) and feeds soak and slide |
| **7. Quake** (14) | stress of the fault under the place | `heatFlow` and tides | small ones and the great one | small shocks that mostly mean nothing | 1 | brace or not, who laughed / doors / aftershocks: 3 to 10 small ones, each may end a cracked wall. On trial/land it loosens a slope, which then waits for rain |
| **8. Flare** (13) | twist in the spots | activity x rotation of the star, a cycle of some years | the flare | spots that a child can see through a dark glass | .7 | call in the harvest team for a week, for nothing / who was sent out in spite of it / the dose that shows in 20 years |

A ninth is worth it although it never happens today: **fire from neglect**, S = heat x bad cables x oxygen, w .2. It is the only blow that is wholly made by people, it burns what cannot be bought again (stores, seed, the written record), and its question is the hardest one: shut the door or go in.

**Order**: 1 and 2 first (they need no new physics and touch the most lives), then 3 and 4 (contagion runs over the same ties as opinion: one walk over the graph serves both), then 6, 5, 7, 8.

**One mechanism, two uses.** Grievance, opinion, illness, and rumor are all "S per person, passed along ties, released over a threshold". The society can use the same rule as the ground. That is the general system.

## C. What sets off what

Edges that the log has today (times in 4,195 years, only the main ones):

```
storm ----10731--> failure <--8092-- shortage        quake --2106--> failure <--761-- flare
failure --865--> shortage --458--> death --1419--> tie (and stops there)
shortage --620--> worn-out --474--> shortage         death --1426--> failure   (hands are missing)
ship ----513--> departure <--485-- death             ship --93--> outbreak --581--> death
death ----83--> rule --176--> death (after it is dropped)      failure --98--> rule
death ---398--> election <--171-- shortage           shortage --103--> unrest --65--> election
blight ---71--> decision, --22--> shortage           support --14--> shortage
```

**Dead ends today**: tie and quarrel (only to tie), election (to a milestone 21 times, to a shortage once), knowledge, season, climate. **Roots without parents**: storm, quake, flare, impact, climate. Longest chain in a run: 4 to 28 links, median about 8, but most are failure > shortage > failure, which nobody would tell.

Edges that are true and missing: season > storm; storm > flood and slide (trial/land); quake > loosened slope > slide in the next rain; quake > cracked wall > hole; ship > cough > those with ties; outbreak > untended beds > blight; shortage > unequal shares > theft; accident > blame > **camps** > election; quarrel > who will not work with whom > slower repair; dead master > lost craft > worn-out; letter > departure; rule > resentment > broken rule > accident.

### The three longest true chains that become possible

1. **The wall that could wait (13 links).** Dry years > dust storm > dark panels > the workshop stands still for the heated houses > no seals > one row's walls are put off, and somebody signs it > frost at the seam, one person says so > the wall opens at night > a row is dead > the friends of the dead against those who signed > the leader falls or shuts the hall > a rule of the angry year > two engineers of the losing side take the next ship > more walls wait. *New edges: 4 (signed neglect, camps, a rule by vote, departure of a camp).*
2. **The ship with the cough (12 links).** Years without a ship, defense fades > the ship is welcomed or kept outside for three weeks > cough along houses and ties > growers in bed > beds untended > spots, one sort of seed > the crop fails > shares are cut, and not for all > a theft by somebody with a name > shut out or forgiven > half the town will not work under this council > the harvest rots > the vote on going home. *New edges: 5.*
3. **The slope of the grandparents (11 links).** A quake opens a slope > the line on the map > nobody builds there for thirty years > the last witness dies > a crowded town, a young council, the best sun is there > two old people object > houses with steps cut into the slope > a wet season > the slope comes down on a street > the archive had it all > the line is drawn again, and nobody trusts the council with a map. *New edges: 2; most of it runs in trial/land today.*

### Loops that could run away

| Loop | Sign | Exists today | What holds it | Danger with a society |
|---|---|---|---|---|
| few engineers > bad care > breakdowns > accidents and no parts > fewer engineers | grows | yes; `fatigue` up to 2.5 (`health.ts:197`), wear up to 2.4 (`maintenance.ts:235`) | retraining, scarcest trade by ship (`population.ts:385-410`, `supply.ts:383`) | high once people may refuse a trade or a camp leaves: limit how many of one trade go on one ship by their own talk, never by a rule of the program |
| low morale > less work (.65 + .45m) > shortage > lower morale | grows | yes, weak | gain well under 1; +.12 after a strike | medium: take the +.12 away only together with a real way to make good |
| one leaves > friends follow > emptiness > more leave | grows | yes (`systems/ties.ts:530-553`, four rounds) | seats on the ship | **highest**: twelve people gone home cut survival from 93 to 10 of 100 in the five trials |
| quarrel > sides > fewer shared friends > next quarrel is never settled | grows | no, sides are taken once | - | high: needs peace by common need, or every town ends in two halves by year 30 |
| blame > leader falls > inexperienced leader > mistake > blame | grows | no | a new council is left alone for 900 days (`society.ts:251`) | medium: people must learn who was to blame, with the wrong answer possible |
| fear > stores and stop of growth > crowding > illness > fear | grows | caution fades over 11 years | the fading | medium |
| rule > no accidents > forgotten > accident > rule | swings | yes, the best one | witnesses die in 30 to 50 years | wanted |
| opinion follows neighbors > all alike | flattens | no | - | **the quiet killer**: averages fall to the middle. Move only toward those who are near enough already, keep votes as counts, and let what was lived through pull apart again |
| death > grief > lonely > death | grows | yes, natural death +14 to +50% (`ties.ts:470`) | fades in 420 days | low |

A test for every new loop: run it with the loop cut (hold the number at its mean) and count how many of 100 towns differ in their end. If nearly none, it is decoration. If nearly all, it is a runaway.

## D. What there is about people

### Quantities of a person (`types.ts:279-320`)

| Quantity | Moves by | Decides today |
|---|---|---|
| age, parents, partner, children | time, births | death, births, up to +.05 and -.02 morale, who travels together |
| trade, skill, trades had | need of the town, years of work, age | work done, accidents; the person is never asked |
| health, dose | age, gravity, care, food, rays | death, infection |
| morale | 9% a step toward a target (`society.ts:82-116`) | work (`labor.ts:69`), births, goodwill at home, strike, vote to leave, who boards |
| temperament | never | shifts morale by up to .2 |
| grief, whom they miss, spells alone | deaths and departures; fades to a third in 420 days | morale up to .55, natural death +14 to +50% |
| friends (1 to 5), quarrels | see below | who boards the ship, who is alone |
| home, claim | the council | rank for a bed |
| hidden: convictions (caution, ambition), frailty, number of friends | never | convictions only if elected; frailty in hunger and cold |
| **missing** | | **an attitude to anything, a memory of one's own, trust in anybody, a wish, a wrong, a share that differs from that of others** |

The target of morale is the same number for all, except temperament, family, bed, and grief. **So people have a mood and no opinion, and the mean of the moods is the politics of the town.**

### Quantities of the town

Mean morale; council {leader, caution, ambition, next vote}; caution (+.05 a weight of shortage, +.07 a heavy death, fades over 11 years, `society.ts:136-149`); technology and crafts; rationing (equal for all); strike; outbreak; leaving; recent loss; common grief; rules with their memory; goodwill at home.

### What each institution really decides

| Institution | How it runs | What it really decides |
|---|---|---|
| Election (`council.ts:48-118`) | every 7 years from 12 people on; three random grown-ups of 28 to 74, never the leader of now; score = conviction x need + skill + temperament. **Nobody votes.** | caution and ambition by plus or minus .24, thus reserves by a few percent, births by a fourth, newcomers, how long rules last. About 700 elections in the 60 runs are named as the cause of one shortage, and otherwise only of 21 milestones. |
| Strike (`society.ts:232-261`) | mean morale .36, 30 people, a gap of 900 days | halves the work for 20 to 60 days, stops planner and rules. The council **always** falls, then +.12 morale for everybody. Nobody has a name in it. |
| Vote to go home (`:264-309`) | counts heads under a morale limit | the end of the town: 8 of 60 runs. The only true vote. Impossible without ships. |
| Who boards (`systems/ties.ts:530-553`) | morale under .38, plus or minus .1 by friends, four rounds | who is missing later. **The only place where ties change a decision.** |
| Rules (`rules.ts`) | second door, sealed store, never alone, distance; made after enough dead, without a vote | half the accidents, half the spread, a street of dead. The only institution that saves lives, and the only one that forgets. |
| Quarrels (28 per 100 y) | only from a death: closest mourner, one in four | nothing but who is alone and who boards |
| Friendships | drawn; strength .25 to .6 for good | grief, who boards |
| Rationing (`life-support.ts:442-467`) | stores under a limit | the same cut for all, so no anger at anybody |

### trial/ways

Six forks, votes from what people are and have lived through, bound for 10 to 30 years, regret. Towns 1.73 times farther apart than by luck in year 40, 87% of the votes named something lived through, and **0 of 65 turned votes changed survival by 4 of 8 lucks**. 21 votes a century are too many. Keep: `course`, reasons, regret, buildings that remember how they were built. Its lesson: a fork with two equally good arms changes the picture and not the fate.

### Where the council repairs so well that no decision can matter

| Where | What it undoes |
|---|---|
| `planner.ts:192-349` (`add`, `:209-220`) | every lack becomes a want, for every kind of building, in the same step, with nobody against it |
| `planner.ts:200-207, 230-233, 268, 281, 315, 337` | caution and ambition only shift a margin: 1.02 + .3 x caution |
| `planner.ts:459-506, 515-565` | power and backup are always foreseen |
| `planner.ts:603, 611-617` | a careful reserve is loosened as soon as it hurts |
| `planner.ts:683-690` | what is most urgent goes first, so no order of wishes can be wrong |
| `labor.ts:197-240` | everybody helps everywhere at .55, and workshops jump the line |
| `population.ts:137-150, 372, 385-410` | young people and grown-ups are put into the scarcest trade |
| `supply.ts:191-253, 383` | the ship brings exactly what is lacking, and people of the scarcest trade |
| `maintenance.ts:193-218, 336-354, 439-512, 515-550` | parts to the vital machines first, bodge, salvage, overhaul |
| `life-support.ts:421-440, 442-467`, `lift.ts:113`, `retreat.ts:22-87` | sealed rooms, equal rations, thrown ballast, orderly retreat |
| `society.ts:244` | +.12 morale: every revolt is forgiven the next morning |

**How strong is this thermostat?** An earlier test (`/tmp/claude-0/s/271196344001/scratchpad/minds/system/gap.jsonl`, 8 towns of about 40 people, up to 9 lucks each, read by me and not run by me) forbade one kind of building from year 4 on and looked at year 40:

| Not built for 25 years | alive | median people |
|---|---|---|
| nothing forbidden | 53 of 71 | 120 |
| workshops and foundries | 51 of 71 | 118 |
| houses | 49 of 71 | 45 |
| greenhouses | 40 of 71 | 70 |
| plants for air and water | 28 of 70 | 0 |
| **power** | **20 of 71** | 0 |
| ten people leave at once | 52 of 70 | 110 |
| **no more ships** | **9 of 70** | 0 |

The same four towns with a ban of only 8 years: power 17 of 29 alive (25 of 29 without a ban), air and water 25 of 28.

**This is the most useful result for the builders.** The choice *between* two good things has no fate in it. **A need that a town does not see, does not agree on, or refuses for years does.** So the society belongs at one point, between `assessNeeds` and what is ordered: a need becomes a building only if somebody sees it, says it, and enough people carry it. The formula stays as what an expert would say. Politics is the delay, the refusal, and the wrong priority. And it belongs at the ship: who goes, what is asked for, what is written home. Two warnings: a town of 40 that quarrels over power for a year must not die of it (8 years cost a third, 1 year was not tested), and this is no invented penalty, because the lack itself does the harm.

(Ten people leaving did little here, 52 of 70 against 53 of 71. In the five trials, twelve cut survival from 93 to 10 of 100. That was one town in year 2.9, and here they were eight towns from year 4 on. The difference is likely size, trades, and ships. I did not look into it. It has to be settled before departures become a weapon.)

## E. The planet

### Draws of `generatePlanet` that are independent and should not be

`/tmp/claude-0/s/271196344001/scratchpad/build/lead/src/core/planet/generate.ts:283-375, 477-593`; rank correlations over 1,000 worlds. The physics in the column "in truth" is from memory.

| Drawn | Today against | Link | In truth | What it spoils |
|---|---|---|---|---|
| magnetic field (`:316`: 40% none, else log .05 to 1) | iron .07, rotation 0, heat .03, age -.01 | none | a dynamo needs a molten core, heat that leaves it, some rotation | a small, old, cold world with a strong shield |
| air | field .03, age .02 | only through `airLossPressure` (`:483`), not age and field | red stars strip young worlds; small old ones lose it | 221 of 345 worlds of small red stars keep thick air |
| age (`:292`) | mass of the star | none | heavy stars live shorter | 49 of 1,000 stars older than their life |
| water share | distance .07 | none | beyond the snow line there is ice in plenty | - |
| iron (`:313`) | everything | none | near the star more iron | gravity without a reason |
| relief (`:590-592`: a draw x gravity x sea) | heat -.40, quakes -.44 | wrong sign | mountains need a living interior; dead worlds are flat or cratered | 98 dead worlds with alps: slides without quakes |
| wind (`:577-581`) | rotation .14, sun .24 | weak | sun, rotation, thickness of the air | storms without a wind |
| clouds, storms | sea cover .12 | weak: storms hang on dry dust (`physics.ts:497-503`) | warm seas make lows | **wet worlds have almost no storms (median .06 a year), so the whole new rain comes rarely** |
| eccentricity | heavy companion -.01 | none | a companion stirs orbits | long seasons without a reason |
| impacts (`physics.ts:575`) | age -.02, companion .03 | none | many in youth, belts stirred by a companion | - |
| free oxygen | age | none | takes life and billions of years | 11 of 57 are younger than 2.4 billion years |
| ships at all, cargo (`:334-335`) | distance -.07, interval -.01 | none | far means rare, light, late | the politics of home has no geography |

Well linked: ground ice and warmth -.79, quakes and heat .84, relief and gravity -.56, tides and quakes .33.

**The three that matter for a society**: storms on wet worlds, relief with quakes, and ships with distance. They decide which blows come together, and thereby what a town learns. The others are for the honesty of the planet sheet.

### Which world would raise which people

Only by what happens there and to whom, never as a type and never by origin. Each line is a guess that a run can refute: 20 towns with the same people on both worlds, asked the same question in year 40.

| World | What is lived through again and again | What people would come to hold | Its quarrel | Its blind spot |
|---|---|---|---|---|
| long polar night, or no star | one source of power, months together, every winter reckoned | stores are holy, whoever wastes is judged hard | who may open the store | hoards while the children are cramped |
| restless ground | small shocks, false alarms, now and then a dead street | drill, obedience in the minute, distrust of large halls | who may order everybody out | warnings that nobody hears any more |
| mild wet world | nothing for a lifetime | trust, late rules, large plans | what a rule is still good for | the first flood hits the third generation |
| active star, thin air | weeks in shelter, doses, those who were outside | life indoors, close kin, honor for those who go out | who is sent out, and whose dose is full | cancer in 20 years: nobody left to blame |
| platform in the clouds | one hull for all, weight counted | few secrets, equal shares, no patience with whoever goes alone | who is too much | nobody can start anew next door |
| rafts on the sea | rows that hang on each other, one storm splits the town | neighbors before the council | cut the rope or hold it | towns that part for good |
| ships often | exit is easy, newcomers, others decide | leave instead of fight, short memory | old hands against newcomers | nobody learns to make what comes by ship |
| no ships | no way out, crafts by hand, the last master | teaching, long memory, **quarrels that must be lived with** | who may refuse a trade | no stranger ever tells them that they are wrong |

The last two lines are the strongest contrast and the cheapest to test, since `end-ships` exists. That people who cannot leave speak up or suffer in silence, and that those who can leave go, is an old idea of political economy (memory: exit, voice, loyalty).

## What was not read or not tested

- No colony was run by me, and no test. The numbers of runs are from earlier looks on the same tree. The toy of part B shows the form alone and not in the simulation.
- Read in code: all systems of the colony, trial/land's `ground.ts` twice, trial/ways' `ways.ts` (not its system), the first half of the new weather files. Not read: `src/core/land/`, `CONTRIBUTING.md`, and most of `docs/architecture.md` (searched for chance, causes, and the rules for a new system).
- The rates of part B are not calibrated. Only the balance (rate x release = inflow) is shown.

