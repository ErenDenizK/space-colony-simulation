# Raw material behind the five changes

Asked for in Lead 51. Part A is my own check, part B the four views as they came, part C the doubter as it came. B and C are unshortened. The only change: names and personal details of the owner are taken out, because this branch is public. Four independent readers and one doubter, all models, read documents and code. Nobody ran a simulation for B and C. Lines are those of `7137d29d`, rules 20.

## A. What I checked myself

### 1. Wrong causes of an end

I ran the examples of `balance-18.md`, point 9, again today with `runColony` and `writeReport`, 100 years, default crew. They were measured on rules 18. All three kinds that it names (fuel, sun, pressure) are still there, but two of its examples no longer hold as endings.

| Colony | The page says | What the run shows | Still wrong under rules 20? |
|---|---|---|---|
| Mars, seed 19, dies out in year 22.2 | "The trail leads back to year 12. The reactors have about 3 years of fuel left" | 12 solar fields and 1 reactor. The program ended in year 7.1. The last spare electronics were shared out in 12.7, before the warning about fuel (12.8). The lasting lack of power began in 15.4, before the reactor burned out (16.0). After that, machine after machine is "repaired without its electronics". Food is gone in 20.4. The chain names neither the end of the ships nor the electronics; only one sentence beside it says "already short of electronics" | Yes |
| Venus, seed 12, dies out in year 16.6 | The same words, year 10 | The program ended in year 0.11, day 40. Both reactors burned out in 13.7, and there was one solar field. So the fuel is a true link here. What is missing is the end of the ships behind it, which the chain never names | Yes, incomplete and not false |
| random-29, seed 1, abandoned in year 19.7 | "All its power came from the sun, and nothing could take over", after a great flare in year 8 | 21 die of radiation. Power in the sample nearest to it: 2,072 kW made, 1,027 needed. All four shortages of power in its life begin after the flare (9.4, 9.7, 12.8, 14.3), and none is in the chain | Yes |
| random-29, seed 2, abandoned in year 14.8 | The same words, flare in year 13 | 11 die of radiation. Power in the nearest sample 1,808 against 835 kW. A short lack of power does open in the same year (13.9), but it is not in the chain, and nobody dies of it there | Yes, less clearly than seed 1 |
| random-33, seed 4 | | Lives to year 100 under rules 20 with 3,130 people. 4.17 bar outside, and 73 deaths are still counted as decompression | As an ending no, as a kind of death yes |
| random-11, seed 6, dies out in year 25.5 | Storm in year 15, all power from the sun | 26 solar fields and nothing else, shortage and frost in the same month, 15 die of cold | No. This one looks right now |

"What the run shows" is my reading of dates and amounts. I have removed no suspect and lived nothing again, so for Mars 19 "electronics after the end of the ships" is the better suspect and not a proven cause.

Where it comes from:

- `src/core/colony/systems/power.ts:72-77`, `powerCauses`: any warning about fuel of the last 15 years goes before the shortage itself. It never asks how much of the power came from reactors.
- `src/core/colony/systems/maintenance.ts:132-154`, `warnAboutFuel`: knows the share of the reactors and writes it down, but not as a condition. Its causes do not lead to the end of the ships, although it only runs when no ship will come (line 136).
- `src/core/colony/report.ts:554-580`, `leadOn`: adds "All its power came from the sun" without asking for a shortage of power in the chain.
- `src/core/colony/trouble.ts:110`: 0.05 danger above 2 bar; the deaths are recorded as `decompression` in lines 130 and 169.

I do not know how often the page is wrong over all endings. Point 9 gives reactor fuel as the root of 251 of 811 endings under rules 18, not how many of these are false.

### 2. Ships, storms, broken machines

These are the project's own numbers. I read them again and did not repeat the run.

- File `docs/working/commands-20.md`, on `c1d9211`: `node tools/commands.ts --only mars,venus,titan,trappist-1e --seeds 24 --year 20 --years 100`. One command in year 20, up to 24 seeds, sign test over pairs.
- `end-ships`, alive with and without: Mars 17 to 1 (21 pairs), Venus 15 to 0 (18), Titan 12 to 0 (22), each p 0.000. Venus and Titan each have one pair that went the other way in lived years.
- `start-storm`: Mars 15 to 15 (20 pairs, p 0.503), Venus 13 to 12 (17, p 1.000), TRAPPIST-1e 20 to 20 (23, p 1.000). Not run on Titan.
- `break-machine`: the largest change of living colonies is two, in either direction, over greenhouse, water plant and workshop on four worlds; smallest p 0.109 (Mars, greenhouse).
- Not without effect: outbreak (TRAPPIST-1e 21 to 11, p 0.000), and on Mars a lost ship (17 to 14, p 0.019).
- What this does not say: at most 24 seeds cannot see small effects, and it is one storm or one machine in year 20, not a storm at a weak moment. "No effect that could be measured" is right, "no effect" is not.
- Ships by default, checked on a founded colony for each preset: first ship on Mars day 780, Venus 584, Titan 756. None for TRAPPIST-1e, the starless planet, Maren and Undine.

### 3. "78% are first seen from the same heap"

**I did not count this, and neither did the four views.** It stands in your own page, `docs/working/any-planet.md:20`, added in 36dc7976 with "The study found". I found no script for it in the repository.

What I could check: of the planets 1 to 1,000 from `generatePlanet`, 874 have a site on ground, 88 float, and 38 are without land. So at most 87% can have the heap at all. 78% fits below that if some towns find no place for a lookout, but I have not shown that. Please count it again before anything rests on it.

### 4. Share of ground, light and shadows on the M1 Pro

All of it is my own, 1440 x 900, headless Chrome with the real card, medium quality, workshop idle. Mars, seed 3, year 40, on `0159e02d` (Mac 38). It is older than the present head, so take the shares and not the last millisecond.

| Milliseconds for a picture, two pixels per point | Day | Evening | From the hill | At the window, dusk |
|---|---|---|---|---|
| As it is | 89 | 97 | 79 | 88 |
| One sample | 66 | 67 | 58 | 66 |
| Ground from pages | 60 | 69 | | |
| Pages, one sample, `scale` 0.5 | 28 | 31 | 26 | 32 |

- **Steps finished alone, town by day:** scene 74, shadow 13, air 8, glow 7, composed 5, lamp 1.4. Finished alone they add up to more than the picture, so they are not shares of 89. Shadows are not drawn in every picture.
- **Within the scene, by leaving out:** without the ground 42, without the objects 74, without both 21. So the ground is about half (47), the objects about 15.
- **Within the ground, by leaving out:** craters 18, the floor near the eye 16, grain and drifts 11, its light 9, rock and stones 6, reading the shadow maps 4. Parts overlap and must not be added.
- **Shadows of the night** (Mac 32): about 5 ms where only ground is in sight.
- **At the window** the ground now comes after everything whole: 54 to 26 ms on Mars, 55 to 28 on Maren (Mac 32, on another build and with other scenes, so do not set it beside the table).
- **Not measured:** light as one share over ground, objects, walls and haze together; the floor of a flat color on ground and objects at half size, which is the gate for change 5; anything on Safari.

### 5. Claims about the code that I looked up

- `src/core/colony/systems/planner.ts:218`: `urgency: (weight * (want - have)) / want`, added only when `want > have`. True. That this pulls small causes back to the same town is a reading that fits the numbers, not a measurement.
- `src/view/terrain.ts:6`: "The simulation never reads them." True.
- `src/view/world.ts:38`: `PAD = { inner: 190, outer: 430 }`, the level ground under a town. True. That it costs no work I have not traced.
- `src/view/lookout.ts:1-7`: one heap as the resting place for every town. True.
- Everything else about files in B and C was checked by the readers or the doubter and not by me.

## B. The four views

### simulation: A colony that chooses a way to live, and can be wrong

**In one sentence.** Replace the council's list of missing buildings with a few hard, lasting choices, which people make by imagining the years ahead from what they themselves have seen, so that a colony can perish of a decision that made sense at the time.

**What one sees.** Mars, year 6. Thirty people sit in the lit hall while lamps go out in the houses. The page shows two roads: 'Dig the next homes into the slope and have no children for three years' or 'Build four greenhouses before the ship comes'. Under them stands what they reckon with: 'We have seen one storm. It lasted 40 days.' They build the greenhouses. In year 9 a storm stays for 130 days. The visitor touches the dark greenhouse and reads: 'They expected 40 days, because nobody here had seen a longer one.' The visitor goes back to that evening, lets them choose the other road, and a second colony starts from there.

**Root change.** (1) src/core/colony/systems/planner.ts (761 lines): assessNeeds stops being the mind of the colony. It becomes the routine that carries out a chosen way. (2) A new part of ColonyState, 'beliefs': how often and how long blows come, how long machines last, what a field yields. It begins with what Earth expected and is corrected only by the town's own record (counted.ts already counts blows). The council may no longer read the true facts of the planet, as planner.ts:517 does with facts.stormsPerYear. (3) A new system, 'ways': five or six choices that close other doors for 10 to 30 years, such as dug in or in the open, one large town or a second site, grow or stay few, rely on ships or on oneself, one source of power or two. (4) At such a crossroads the council runs our own rules forward from a copy of the state, with its beliefs in place of the truth and with other luck. continueColony (engine.ts:464) already lives on from a copy. (5) council.ts: leaders stand for a way, not for two numbers. (6) The two sliders caution and ambition go. (7) RULES_VERSION rises and upgrade.ts needs an entry.

**Why it matters most.** The rules work like a thermostat today: count what is there, compare it with what is wanted, build the difference. Every 30 days that pulls each colony back to the same target, so blows, sliders, and settings vanish in it. That is my reading of the code and not a measurement. It fits what was measured: single blows are erased, while ending the ships or an outbreak, which the thermostat cannot build against, do decide. A choice that cannot be taken back is what turns a small cause into a fate. It also answers three wishes at once. 'Why they perished' becomes something that people believed. Culture comes from the land, because two towns that lived through different blows believe different things and build differently. And the later mode in which one plays needs no second system, because the visitor simply takes the council's seat at the same crossroads.

**Evidence.** planner.ts:218 ranks needs by (want - have) / want, and planner.ts:661 does it every third step. council.ts:31: a leader's convictions are two random numbers. docs/model.md:625: 'Hardly any politics. Elections change two numbers'. opportunities.md:280: caution changed the end of none of 16 colonies. any-planet.md:28: on TRAPPIST-1e luck explains 92% of the number of people among the colonies that lived, and all settings 2%. commands-20.md: single machines, storms, and quakes are not measurable, but ending the ships leaves 1 of 17 on Mars, and an outbreak leaves 11 instead of 21 on TRAPPIST-1e. Cost, derived from decision 0074 (0.2 to 1.6 ms a step on average): imagining 10 years is 365 steps, about 0.1 to 0.6 s. Three ways with three lucks each take about 1 to 5 s, so only a dozen such evenings in a century are affordable.

**Already planned.** Not planned. Close to it are the rules that blows leave behind (built, rules.ts), houses that remember the last quake (opportunities.md:235, first new rule after the founding), counting instead of knowing rates (decision 0074, built for the log only), and the mode in which one plays (plan.md, Later). Personality and caution as sliders were dropped, and this does not bring them back. In a trial with five shared quantities, decisions among them, long chains became 3.7 times as frequent and about as many people died (any-planet.md:36). So more decisions alone are not enough. They have to exclude each other.

**Risk.** One way may be best everywhere, and then the choice is decoration. The council may look stupid instead of mistaken, so its reckoning must be shown in one line. Large sweeps become roughly ten times slower unless they use a coarser reckoning. All old colonies change. The council must never imagine with the colony's true luck, or the page would know the end (decision 0074).

**Smallest proof.** No new system and no picture. In a copy, force three ways by hand from the landing on: dug in and few, grow fast, two sources of power and full stores. Run 8 worlds (4 presets, 4 drawn) with 24 seeds for 60 years, the same luck in each triple. Kill the idea if the way explains less than 15% of the differences in years lived on at least 5 of the 8 worlds, or if one way is best on 7 of the 8. If it passes, run a second test on the worlds with storms: let the council reckon with a storm rate that is wrong by a factor of three. If that changes fewer than 1 fate in 10, drop beliefs and keep only the ways.

### simulation: One land, owned by the rules

**In one sentence.** Move the ground out of the picture and into the simulation, and give every building, store, pipe, cable, and way a place on it, so that where people settle decides what they get, what hits them, and what cuts them off.

**What one sees.** Before the landing the visitor holds the ship over the planet and moves it. Below the wall of rock the ground shows dark ore and a cracked line. By the water it is flat, with old flood marks. They set it down below the wall. In year 11 rain loosens the slope and buries 60 m of the only way to the upper houses. One cable lay beside it. The upper row of windows goes dark, the lower one stays lit, and people climb with lamps to dig. The same crew with the same luck by the water never had that night. It had less metal, and half the houses.

**Root change.** (1) A new src/core/land: from planet, seed, and landing point, a small grid (for example 4 km wide in cells of 25 m) with height, slope, rock or loose ground, ice, ore, flood line, and shelter from wind. The core writes it, and src/view/terrain.ts only refines it. Today terrain.ts:6 says 'The simulation never reads them'. (2) src/view/site.ts no longer looks for the place, because the landing point becomes part of the experiment and of the link. (3) Plots and streets (settlement.ts and survey/ in src/view) get their positions from the core. (4) state.stocks, state.power, and site.waterEffort stop being one number for the whole town: stores lie in places, and power, air, and water run in sections that can be cut apart. (5) Blows get a place and a reach. (6) The free leveled ground 190 m around every town (PAD in src/view/world.ts:38) goes, and leveling costs work. The core bans the engine's own sin and exp, so the shape of the land has to be written with src/core/math.ts.

**Why it matters most.** The owner wants causes that chain: rain, slope, way, cable, dark house, ill people. A chain needs a place where its links meet, and a town that is one ledger has none. Whatever a town lacks, all lack alike. The land also repairs the sameness of the picture at its source: the first view, the form of the town, and its dangers then follow from one map and not from a search that always prefers flat ground with water in front. It carries the first proposal as well, because the hardest choices are choices of place.

**Evidence.** any-planet.md:76: 'The rules know no land', called the largest hidden cost. docs/model.md:618: one settlement, in one place, with no trips. any-planet.md:28: tides, quakes, and relief exist and decide nothing. any-planet.md:20: 78% of drawn worlds are first seen from the same heap. The best sign that place works is opportunities.md:251: far from ore a town stays half as large, and beside it the town grows and is hit more often. In 20 pairs, neither was clearly right, which is what a real choice looks like. Water already gets harder to win as one scalar (chronicle.ts:142).

**Already planned.** In part. Step 5 of any-planet.md lets the core describe a site (height, slope, way to ore and ice), and the picture must then find such a place on 80 of 100 drawn worlds. 'Building on slopes' stands under Later in plan.md. The bolder form turns this around: the core makes the land, the picture draws that land, and nothing has to be searched. It also splits the ledger into sections, which no plan names. Without that, land would only be another price. Step 4 (rain and one account of water) should run on this grid and not get a map of its own.

**Risk.** The largest work of the three, and it touches both halves. Loved frames would move, because the land under them changes. So old worlds keep the old ground under their rules version until somebody has judged the new one. Quarters failed (decision 0013: 59 large towns ended with them and 59 without) because a part of a town was only a smaller copy of it. Sections must differ in what they hold and what threatens them, or the same happens again. A finer town also makes the count of twenty colonies slower.

**Smallest proof.** No terrain and no picture. In a copy, describe two sites by hand with five numbers each: way to ore, way to ice, share of houses in reach of slides or floods, number of separate power sections, and work for leveling. Same crew and luck, 6 worlds with 24 seeds, 60 years. Kill it if the site explains less than 10% of the differences in years lived on at least 4 of 6 worlds, or if one site wins more than 80% of the decided pairs everywhere. Then cut one section in year 5. If in fewer than 1 of 4 runs any later told event names that cut as its cause, leave the sections out and keep only the site.

### simulation: Nobody works as an average

**In one sentence.** Give each vital task to a named person at a place and an hour before it is done, and let what has been learned about this world live only in heads, so that one ill engineer is really missed.

**What one sees.** Maren, day 40. The only pump that wins oxygen stands still. Two people have ever opened it. Ada lies in the sick bay with a fever, and Tomas is a day away at the ice. A lamp moves along the way, and it is Tomas walking back. A boy who has twice handed Ada the tools kneels before the open pump with her voice on the radio. The visitor closes the page and wants to know in the evening whether it runs. If it does, the boy is the third who can do it, and that stays so for forty years.

**Root change.** (1) src/core/colony/systems/labor.ts: the pool goes for vital work. Today one share, coverage.engineer, stands for all engineers together, and five systems read it (maintenance, power, life-support, health, retreat). In its place come tasks with a bearer, a place, a length, and a deadline. (2) maintenance.ts: a repair begins when somebody who can do it arrives. Today the name is dealt out after the repair is finished. (3) People carry what they have learned about single machines here, gained by doing or by helping, and never from a pool. (4) Days instead of ten-day steps while a colony is small. (5) Large towns may go on with pools, except for the few things that only a handful of people can do. (6) health.ts: illness passes between people who really meet and leaves immunity, so it can take exactly those who work together.

**Why it matters most.** This is the owner's own example, an ill engineer who brings a colony down, and the reason to come back in the evening. Today the picture shows people, and the rules count hours. As long as that is so, faces and friendships are decoration over a ledger. It comes third because its proof is the weakest: two trials with people have already ended in nothing.

**Evidence.** maintenance.ts:319: the repairer is engineers[(id + step) % count], chosen for the log line when the machine already works, and only while there is a ship to live in. roster.ts:7-8: in a town that stood finished, the colony lives the same life whoever stands on which site. labor.ts:24: anybody replaces a missing specialist at once with 55% of the effect. decision 0024: lost skills ended 69 colonies against 68 without, and friends and grief 145 against 148 in 224 pairs. The same decision names the likely reason: 'no single person is needed for them long enough.' docs/model.md:621: nobody infects anyone, and nobody becomes immune.

**Already planned.** Half of it. 'Daily life' in plan.md wants names for repairs and nursing, and daily steps while a colony is small. Agreed.md:89 plans the broken machine with the only one who can repair it ill. The bolder form is the order: first who, then whether. Names added to a pool will change nothing, as the trial in decision 0024 suggests. Skills that die with people were tried and left out. The difference here is that helpers do not replace a specialist at once, travel and illness take time, and the vital machine is truly single.

**Risk.** It may fail a third time, because spare machines and full stores bridge days. Then somebody will be tempted to make it deadly by hand, which the project rightly refuses. Daily steps ended every colony on Maren within a century, and nobody knows why yet (decision 0063). That has to be understood first. More detail also means a longer log, not automatically a better one.

**Smallest proof.** In a copy, on founding towns of 24 to 40 people: three vital machines, each known to one or two people, no instant helpers for them, and a third person learns within a year. In year 2, make the one who knows ill for 60 days, and in the paired run somebody of the same trade who does not. 4 worlds, 24 seeds, followed for 10 years. Kill the claim about fate if years lived differ by less than 5% in the middle or if a sign test over all pairs gives p above 0.05. Keep the named tasks for the story only if at least 1 in 3 pairs still has a later told event that leads back to that illness.

### experience: You are the Earth they left

**In one sentence.** The visitor stops being a hand that throws storms and becomes the home that packs the ships, decides who boards, and has to wait with the colony for the result.

**What one sees.** On Tuesday evening a line lies beside your Mars colony: 'The window closes tomorrow at 19:00. 41 people live here. They ask for electronics, a second medic, and nitrogen. The hold has room for two of the three.' You drag the crates into a real hold, and the nitrogen stays on the pad. One real day and a half later (259 days there) you open the page, because your ship lands. The medic walks down the ramp under the name that you picked. Four weeks later a lamp goes out in a row that was never filled, and the reason leads back to that evening.

**Root change.** 1. src/core/colony/systems/supply.ts: `unload` and `welcome` choose cargo and passengers by formula today. They have to become a manifest, with today's formula as the default when nobody answers. `updateSupport` (home drifts by luck, and an election or a war cuts the ships) needs a cause that the visitor owns: a budget they spend, not a dice roll. 2. src/core/colony/types.ts: `Intervention` gets a dated `manifest` per launch window (kilograms by kind, named passengers), so that an order replays exactly. 3. src/core/colony/engine.ts, `foundColony`: the first hold is packed by hand from the same list, instead of by crew and tonnes only. 4. src/core/colony/systems/planner.ts: the list of needs becomes a request with an order, which may be wrong, because the council sees only what it knows. 5. src/core/shared.ts and src/app/worker.ts: a colony of one's own takes orders while it lives; `checkUntouched` stays for the shared one. 6. src/app: the panel of blows (commands.ts, play/tools.ts) moves into the laboratory. In the main page there is one hold, one date, one list.

**Why it matters most.** It answers four open problems with one role. Stepping in finally matters, because supply is the lever that measurably decides fates. There is an appointment, so a reason to come back, which decision 0063 lacks. Waiting gets a meaning, since distance is the physics. And it stays an experiment: the council still decides on the ground, and the visitor controls only what crosses space. It is also the honest seed of the later play mode.

**Evidence.** docs/working/commands-20.md, commands in year 20: ending the ships takes Mars from 17 living colonies to 1, Venus from 15 to 0, Titan from 12 to 0. Spare parts add lived years on Mars (16 pairs more, 3 less, p 0.004) and Venus (14 to 3, p 0.013). Storm, quake, flare, and a broken machine cannot be measured there. docs/working/balance-18.md: 55% of runs live with supply ships, 28% without (different worlds, so not a clean comparison); the program's end stands in the chain of 39 endings, and all 39 died out; trouble at home is the root of 63 of 811 endings (8%), by dice. The clock already fits. My sums from src/core/planet/orbits.ts at one week an hour: Mars has a window every 4.6 real days and 1.5 days of flight, Venus 3.5 days and 21 hours, Titan about 4.5 days and 13 days of flight, so there one packs for a need that nobody has yet.

**Already planned.** Only pieces. Sending a ship with fixed loads (40 t of spares, 2 reactors, people) is built as a 'What if' command (docs/decisions/0037-stepping-in.md). The owner's idea 'how many engineers and spare parts are sent decides what happens' stands under 'Almost lost' in docs/working/agreed.md. 'A mode in which one plays' is planned as deciding for the colony, which is another role. Nobody has proposed that the visitor is the home, or that launch windows are the rhythm of return.

**Risk.** Only 3 of 7 presets have ships (Mars, Venus, Titan; `homeOrbitAu` is 0 for the other four in src/core/planet/presets.ts), and Maren, the first world a visitor meets, has none. There you pack once and can only watch, which is strong but a different experience, so the first world may have to change. One best packing list would turn it into a chore. A missed window must never punish, or it becomes a phone game that nags. It also touches rules that the founding is changing now.

**Smallest proof.** No picture. Write four sensible manifests (spares first, people first, food and medicine first, today's formula) and run each on Mars, Venus, and Titan with the same 24 lucks for 30 years. Kill it if best and worst differ by fewer than 5 of 24 living colonies on two of the three worlds, or if the same manifest wins everywhere. Then a paper trial: The owner gets the request as plain text for one real week. If they skip two of the first three windows, the appointment does not work.

### experience: No cause without a proof

**In one sentence.** The page stops telling why a colony died: the log holds only what its people believe, and the visitor finds the true cause by taking a suspect out of the past and letting the town live again.

**What one sees.** The town is dark. Its log says: 'The reactor's fuel ran out.' You walk through and find twelve solar fields without a working battery and an empty electronics shelf. You take hold of the reactor and say 'this'. The same town lives again twenty times without that failure, and nineteen still go dark. You take hold of the last ship that never came: fourteen stay lit. The page writes one sentence, and it is yours: 'Lantern did not die of its reactor. It died of an election at home. 14 of 20.' That sentence is the link that you send to a friend, who can try to refute it.

**Root change.** 1. src/core/colony/events.ts and the `causes` in every `record()` call: a link between events becomes a belief, with who holds it and on what grounds, and no longer the truth. 2. src/core/colony/report.ts (1,015 lines) walks these links backward and writes `root` and `why`. That part goes, and the end states only what was seen. 3. src/core/colony/questions.ts and compare.ts: today one can remove blows or add ships. One must also be able to remove a condition: shared crop water, pumps that draw full power, all fuel lit on the same day, no second source. Every slow cause needs a switch in the system that owns it. 4. src/app/story.ts, recap.ts, beats.ts, and visit-words.ts stop saying 'because'. 5. A verdict becomes a small document: experiment, suspect, count. The brief's promise that every event records its causes has to be rewritten.

**Why it matters most.** The compass ends with 'to understand why they held on or perished'. Being told is not understanding, and what is told is sometimes false. This turns the visitor from a reader into an investigator, as in Outer Wilds, where the only thing one wins is knowledge. It needs no score, no quest, and hardly any new picture. It makes wrong beliefs of a town part of its culture. And it gives people something to tell others that is a finding and not a screenshot.

**Evidence.** The recorded trail has already failed as proof in the project's own trials. docs/decisions/0024-friends-and-grief.md: eleven trails led through the last person who could mend something, and all eleven colonies ended without that rule as well. Decision 0013, as docs/opportunities.md sums it up: quarters 'stood beside every ending and explained none'. docs/working/balance-18.md point 9: on Mars seed 19 the fuel is named although 1 reactor stood beside 12 solar fields and the ships had ended in year 7; Venus seed 12 lost its ships on day 40 and its chain never says so. docs/working/any-planet.md: a log blamed the council for floods that would have come anyway. The engine for the proof exists: a fork from a copy equals the full run, and twenty pairs take seconds to half a minute (docs/decisions/0008-what-if.md).

**Already planned.** 'What if it had not come?' with twenty lucks is built for blows, and decision 0008 says never 'because' where the record has no cause. 'Wrong reasons' (balance point 9) is planned as a repair of the sentences. 'The reason comes later' is a kept view, rated rare. The bolder form: do not repair the explanation, take its authority away, and make the test the only source of truth, for slow conditions as well as blows.

**Risk.** Most ends may have no single cause, so that every suspect gives 'no difference', which frustrates. Then pairs of causes are needed, and the tool gets heavy. A visitor who wants a quick answer gets less than today. Removing something from the past also shifts later luck, so 20 runs show only large effects. Without readable traces in the town it is guessing from a list; illness and hunger leave none today (docs/scenes.md, scene 4).

**Smallest proof.** Headless. Take 60 ended colonies from the sweep. For each, remove the root that the report names, and five other suspects (ships, blight, fuel, pumps, second source), with 20 lucks each. Kill it if the named root already makes the difference in more than 80% of cases, because then the report is good enough. Kill it also if fewer than a third of the colonies have any suspect whose removal saves at least 6 more of 20, because then there is nothing to find.

### experience: One planet, twenty towns

**In one sentence.** An experiment is no longer one town but twenty equal crews that land at twenty places of the same planet and live at the same time, so that the globe itself is the result.

**What one sees.** You turn your planet to its night side and count the lights: twenty on the first evening, thirteen now. Those on the coast are bright, and the row along the ridge is dark but for one. You fly down to that one without a cut and see why: it stands in the lee of a wall, beside a crack with ore. You did not read a statistic. You saw a planet answer, and you know where you would land next.

**Root change.** 1. The rules must know land. Heights live only in the picture (src/view/terrain.ts, src/view/site.ts, called from src/view/world.ts). A site has to become data in src/core: height and pressure, slope, shelter, sun, distance to water, ice, and ore. `SiteState` in src/core/colony/types.ts holds only what was dug and where new fields lie. So the shape of the planet moves from view to core, with the core's own math. 2. `Experiment` in types.ts gets a list of sites instead of one `siteAngleDegrees`. 3. src/app/worker.ts and `SharedLife` in src/core/shared.ts hold twenty lives up to now, not one. 4. `chooseSite` no longer searches for the finest view; it proposes places that differ. 5. The view draws one town in full and nineteen as lamps on the globe, and the flight between them must hold. 6. The rows of dots, the two halves of the picture, and the separate laboratory page fold into the planet.

**Why it matters most.** It repairs the weakest finding of all, that the planet hardly explains what becomes of a colony. Today other outcomes appear only as dots of luck. When the copies stand at different places, unexplained luck can become a visible reason, and the view from space, which looks empty, becomes the instrument. It also ends the same first picture on every world, and gives culture from the land a comparison: two towns under one star that build differently because they stand differently.

**Evidence.** docs/working/any-planet.md: on TRAPPIST-1e luck explains 92% of how many people there are and all settings 2%, on Mars 55% and 23%; 78% of drawn worlds are first seen from the same heap; 'the rules know no land', named there as the largest hidden cost. `chooseSite` in src/view/site.ts looks at 280 places at one latitude and keeps the best view. docs/plan.md: the ground is leveled for free. docs/decisions/0074-nobody-knows-the-end.md: a step costs 0.2 to 1.6 ms on average (50 at worst, measured outside the browser), so twenty towns that live only up to now are cheap to compute.

**Already planned.** Step 2 of docs/working/any-planet.md asks twenty colonies and shows a count, with luck as the only difference. Step 5 there brings a described site with height, slope, and ore for one crew at two sites. Two trading towns on two moons are designed in docs/working/two-towns.md. The bolder form: the twenty are not a hidden sample but real places on the globe, always there, and the site is the main variable of every experiment.

**Risk.** The largest rebuild of the three. If the land has little effect in the rules, twenty lights go out at random and the globe lies. Place and luck are mixed in one landing, so the page must be able to land the same twenty again with other luck before it says that a place kills. Nobody grows attached to twenty towns, so one has to be 'mine'. Every place must look good, while today only 10 of 48 views reach the goal. It would delay the frame rate that the owner wants.

**Smallest proof.** Two steps, without pictures. First, let the existing terrain describe 20 places on each of 100 drawn worlds. Kill it if fewer than 60 of the worlds with ground offer at least five clearly different kinds of place. Second, feed height, shelter, sun, and the way to ore and ice as rough switches into a copy of the rules, and run 20 places with 10 lucks each on Mars, TRAPPIST-1e, and two drawn worlds. Kill it if the place explains less than 25% of the spread in population on three of the four.

### picture: Make the surface once, let the light gather

**In one sentence.** Replace the renderer that recomputes land, material and light for every pixel of every picture: surfaces are computed once and kept, light is traced between ground, walls, windows and haze over many pictures, and each picture on screen is assembled from both at a lower resolution with true motion data.

**What one sees.** Dusk on Maren. A door opens. The warm light runs over the porch, onto the snow, up under the eaves and into the haze, and the neighbor's wall takes a trace of it. When the door closes, all of it fades. The visitor turns the eye meanwhile and it glides. If they stop, the picture becomes finer within a second or two, like a photograph developing.

**Root change.** Honest verdict: the present way will not get there. It is forward drawing with four samples, very large hand-made programs (about 13,800 GLSL lines in src/view, 1,442 of them in terrain.ts and 1,324 in object.ts), and one direct light plus formulas.

Three cuts, in this order:
1. Split 'what is this surface' from 'how is it lit' in shaders/terrain.ts, object.ts, ice.ts and sea.ts. Ground pages (ground-pages.ts, land.ts) become the only way and also cover shores, rain and two futures. Objects get kept surfaces too. The scene pass in stage.ts writes surface, normal and motion instead of finished light. gathering.ts takes motion from that, not from 24 listed people.
2. A light store around the town: a coarse distance shape per building design (there are few designs), the height map of the ground, and light cells that a few rays per picture keep up to date. It replaces the one-color bounce in air.ts and the hand-set interior light in object.ts, and feeds the haze in passes.ts.
3. Only for step 2 at full strength, move from WebGL2 to WebGPU, because it needs compute. As far as I know, three's WebGPU renderer does not take RawShaderMaterial, so the GLSL would have to be ported. Do not start with the port. Step 1 works in WebGL2 and brings most of the speed.

Decisions 0036 and 0062 would be replaced.

**Why it matters most.** It is the only one of the three that serves both the 60 pictures and the light the owner loves (haze that glows, light that spreads, windows that stand out). Today each new beauty adds milliseconds to every pixel for ever: the full shade of the chosen noon costs 6 to 22 ms. With kept surfaces and gathered light, richness is paid once. A town that stands still for hours under a slow star is an ideal case for this.

**Evidence.** - docs/working/board.md:128: without ground and objects 18 ms still remained, and the budget is 16.7.
- board.md:140: half the size with one sample still took 38 ms on Mars and 50 at sea. Smaller pictures alone cannot do it. Both numbers are from older commits.
- board.md:44: later repairs brought a hill on Mars by day from 40 to 32 ms, the window by night from 54 to 26. The same entry says 'what is left is real work': craters, grain and floor about 10 ms each from 390 m.
- docs/decisions/0062: pages cut the ground's own share from 35.1 to 12.9 ms, but every picture became about 10 ms dearer, of which 5 to 6 are unexplained.
- docs/decisions/0036:27: no pass writes down how things move.
- src/view/shaders/air.ts:731: light from below is one ground color times a formula. object.ts:730: walls and floor pass on a fixed 0.05.
- docs/look/noon.md: light thrown back by the ground was tried only as part of 'the shade' (5.1 against 4.6 blind).

**Already planned.** - Pages as default, small pictures, waves from maps and joined passes stand under 'Sixty pictures a second' (plan.md, Later; board.md rows 3 and 4) as separate savings. Pages and pace are built and off by default.
- WebGPU appears only as an allowed option in docs/art-directions.md:9.
- Traced or gathered light between things stands nowhere that I found.
- Froxel haze was advised against in depth-references.md because the air is already marched. I keep that march and only give it the lamps' light.
- The bolder form: one new contract for the whole picture instead of a list of savings.

**Risk.** - The largest job of the three, and it touches the files that nearly every open branch changes. It must be done on one world, beside the old renderer, until it wins.
- The unexplained 5 to 6 ms of pages may return.
- Gathered light lags. While a century runs in 75 seconds it has to fall back to today's formulas.
- Reconstruction can smear people, ropes and foam.
- Loved frames will move, and the owner has to judge them again.
- WebGPU also has texture limits and its state in Safari must be checked. My knowledge of it is from memory.

**Smallest proof.** Two tests, no new renderer.

Speed, a few hours on the resting M1 Pro: use the 'one flat color' cut of tools/measure/parts.ts for ground and objects together, at scale 0.5, one sample, everything else as it is. That is the floor that kept surfaces can never beat. Above 10 ms on Mars from the hill or in the street, the plan fails as written, and shadows, corners and passes have to shrink first.

Light, about a day: export one loved home at dusk and one street at noon, and render both offline in a path tracer with the same eye, star and materials. Show the owner and three strangers five pairs without names. If the traced side does not win at least 4 of 5, drop steps 2 and 3 and keep only the speed.

### picture: A land of true size, made by time

**In one sentence.** Throw out the toy planet of 26 to 60 km and its noise hills, and build one land at true radius whose shape and materials come from a computed history of rock, impacts, water, ice and wind, which the rules of the colony read as well.

**What one sees.** Somebody stands at the edge of the town. The plain runs on for kilometers instead of ending 340 m away. A dry valley comes down from the plateau and joins two others, rubble lies where the wall lost it, dark sand has gathered in the bend, and the town stands on the terrace above because that is where the old water left ice. The visitor points at the valley and the page can say why it is there.

**Root change.** - Decision 0003 (one mesh around the settlement, small planet) is replaced: true radius, land in tiles around the eye, heights relative to the camera, a new depth range.
- src/view/look.ts:325 (the shrunken radius), terrain-mesh.ts, near-ground.ts, rim.ts, descent.ts, outward.ts, and the air and cloud code that corrects for the small planet.
- src/view/terrain.ts stops being a sum of noise. A new module in src/core makes a coarse land by steps of uplift, impact, flow, slides and wind, using only the core's own exact math. It gives height, slope, sediment, bare rock and where water ran. The view adds only finer detail.
- site.ts and the free leveling around towns (PAD in world.ts) ask that land, and so do building cost, ways, floods and ore.
- New rules version and an upgrade step for stored colonies.

**Why it matters most.** No light can rescue a land that has no forms, and the land fills most pictures. It is also the one change that repairs picture and simulation together: today the rules know no land, so neither culture from the land nor a flood with a cause can exist. It also gives worlds that differ in shape and not in color.

**Evidence.** - docs/look/depth-references.md:15: the horizon is ten times too near, 337 m instead of 3.4 km for somebody standing on Mars, 8.3 instead of 82 km from 1,000 m. Its own words: 'a toy globe from helicopter height', from decision 0003, 'cannot be repaired cheaply'.
- docs/look/depth-and-distance.md:50: median bulge of Mars across 10, 20, 40 and 80 m is 0.01, 0.04, 0.13 and 0.36 m. Nature has about 0.25, 0.4, 0.65 and 1.1.
- Same page: gullies by formula look like combed fur at full size, do not join, and let more land drain into closed hollows (11 to 41% of a square on Maren).
- docs/look/lots-1226.md: views 08a and 05c get 1 to 2 of 10 as smeared hills.
- src/view/terrain.ts:6: 'The simulation never reads them.' any-planet.md calls this the largest hidden cost.

**Already planned.** - Planned: worn slopes by formula (C19c), a mesh that follows the eye (C19, step 4), hills behind (step 7), a wall with ore where the picture has to find a place that the core describes (any-planet.md, step 5), building on slopes (plan.md, Later).
- Left out: a drawn map with rivers, because 2048 x 1024 samples cost 15 to 60 s (planet-from-space.md:244). Accepted as a fact: the small planet.
- The bolder form turns the order round: land first, by causes, and rules and picture both read it. Then C19c and step 7 need not be built separately.

**Risk.** - Every town moves and most loved frames change place.
- The way from orbit to a window becomes far longer in meters, and tiles can pop, which 0003 avoided. The one unbroken move is a promise of the brief.
- Computing time: the land must be ready at a landing without a freeze. The history can cover only a region around the site at first, with a coarse planet beyond.
- A simulated land can still look like a computer's land if the fine detail is weak.
- Air and clouds are tuned for the small globe and need new work.

**Smallest proof.** Two throwaway sketches, two days.

1. One 8 km square of Mars made by a history on the processor, about 8 m a cell, put into today's mesh and drawn at 1280 x 800 from 2 m, 200 m and 1,200 m beside today's land and beside the gully sketch. It dies if the bulge does not reach half of nature's numbers at all four sizes, if it takes more than 20 s in a worker, or if two of three strangers name a pattern, cloth or fur.

2. The same place from standing height with ten times the radius. If strangers do not choose the larger world in at least 4 of 5 pairs, keep the small planet and only build the land.

### picture: A cinematographer in the system, not a drone

**In one sentence.** Give up the promise that any place, hour and angle must look good, and make the framed view the unit of the whole system: before a town is laid out, the program searches for the views that this land, this star and this story offer, and town, resting places, hours and the limits of the free eye follow from them.

**What one sees.** A visitor opens their colony in the evening. No heap, bench and pole. The eye stands low between two homes, the star is outside the left edge, three rows of roofs overlap into the haze, and a door in front opens on somebody who has just lost a brother. At noon the same colony is seen from under an eave, with the bright street behind. On the next world the first view is a waterline. A drag moves the eye freely around the scene, and when let go it settles in the nearest good view instead of hanging anywhere.

**Root change.** - Today the order is town, then heap, then one path down to it: settlement.ts, lookout.ts, descent.ts, with rules for the star added as small costs. Turn it round.
- A new module scores candidate views from numbers alone: star aside and height, layers behind one another, something near, horizon, dark against light, who will pass. survey/lay.ts and settlement.ts keep the axes of the best ones free as fixed constraints.
- descent.ts loses its single resting place and passes through several. camera/ gets regions of allowed views with a pull, not only limits.
- Told events (chronicle, moments) carry a place to be seen from. The hour is never changed to flatter a picture. The view changes with the hour.
- The rule in docs/scenes.md:50 (every allowed angle has to hold) stays, but the allowed set becomes small and is computed. This departs from the owner's own sentence that everything must look superb from every angle, so they have to agree first.

**Why it matters most.** This is the uncomfortable part: the renderer already makes pictures that the owner loves, and most pictures fail for reasons that a camera person would solve and no shader can. It costs no milliseconds and could save some, because the eye no longer has to be ready for everything everywhere. It is the cheapest of the three and the quickest to test, and without it a better renderer draws the same heap more beautifully.

**Evidence.** - docs/look/lots-1226.md: 10 of 48 views reach 7 of 10. docs/working/agreed.md:23: 39 of 48 show no horizon, and every view of the sketch that looks filmed has one.
- docs/look/mars-town.md:17: 82 to 98% of the disliked pictures is middle tone. The hill got the star 11 degrees aside instead of 26, and in the morning it stands 152 degrees away, behind the eye. The best picture (E) has it 45 degrees to the left, by accident of the way down.
- docs/look/choice.md: loved frames share a low star, glowing haze and few things. Ripples are three to five times stronger under a low star than at noon.
- docs/working/any-planet.md:20: 78% of drawn worlds are first seen from the same heap.
- docs/look/noon.md: a whole trial of light moved blind marks from 4.6 to 6.0, and the owner could hardly tell most versions apart.

**Already planned.** - C21 (one view of Mars) sets one frame by hand and is the best argument for this. Step 3 of any-planet.md gives each world a place of its own. 'Limits for the free camera' waits in plan.md. A second camera that moves like a film is planned for looking back (agreed.md). chooseLookout already weighs star and giant.
- The bolder form: one rule for all of them, which works before the town is laid out and not after it, for each hour and each told event.

**Risk.** - It can feel like being led. The owner wants control in the visitor's hand, so the free eye must always win while it is held.
- Rules of composition can become a new sameness, as the heap did. Variety between worlds has to be part of the score.
- Existing towns and stored trials must not be laid out anew.
- It hides weak ground and far views and does not repair them.
- A town arranged for the eye would be a lie. Views may choose among equally good plans, but never make a town worse for its people.

**Smallest proof.** No new renderer and no new town plan, one to two days. A script scores about 200 free eyes around each of 12 worlds drawn by lot, using only the planned town, the heights and the star, and picks one each for a low star and for noon. Draw these 24 beside today's resting view at the same moment. Three strangers judge the pairs blind. It passes if the found view wins at least 18 of 24, its mean is at least 1.5 points higher, and no kind of standing place serves more than 35% of the worlds. If the script's top picks do no better than eyes chosen at random among those that see the town, the score knows nothing about pictures and the idea is dead.

### outsider: One colony, one date, once

**In one sentence.** Stop leading with a generator of any planet, and make the product one colony that lands on an announced day, lives by the real clock for a season, is the same for everybody, may really die, and is never run again.

**What one sees.** Somebody gets a bare link. No menu, no planet list: a street at dusk, two lit windows, and one line: "Day 41. 31 of 36 people are alive. Nobody knows how this ends, not even the person who built it." They look for a minute and close it. Two days later a friend writes: "The greenhouse is yellow." They open it again. In week eight the last window goes out, on the same evening for everybody. The next season has another world and another date. Whoever wants to know more takes a copy of today and experiments on that.

**Root change.** Scope is turned upside down. `docs/brief.md` puts a colony of one's own first, the laboratory second and the shared colony later; the order becomes season, copy, laboratory. `shared/colony.json` gets a date. `src/core/shared.ts` gets a season with an end, a small crew and a real risk instead of the 80 people and 900 t chosen so that it survives (decision 0027). The bare address in `src/app/main.ts` opens the season; choosing and shaping planets moves behind it. For the picture, only the season's world and a few chosen standing places (`src/app/window/posts.ts`) must be finished. Work on all other worlds stops until the season is out. The way of working changes too: a public date replaces an endless list of improvements.

**Why it matters most.** "Any planet, 27 numbers" is a promise to a builder. "People are living there now, and nobody knows whether they will make it" is a promise to a stranger, and it is the owner's own first sentence. It also breaks the root habit that holds the project back: everything is improved for every world, and nothing is finished for one person. It needs no server, and it makes the end matter, because it cannot be repeated.

**Evidence.** - 1,877 commits since 24 December, and `main` holds 1 commit with documents only. No outsider has used it.
- Of 48 views by lot, 10 passed with model judges. The owner found nothing to love in a Mars town they gave 7 and 8 (`docs/look/lots-1226.md`).
- The season length fits the rules. At a week an hour (`TRIAL`, `src/core/shared.ts:77`), 26 years take about 57 real days, and 26 years is the median end of runs that ended (`docs/working/balance-18.md`). By real day 14, 139 of 140 drawn colonies had a birth and 64 a storm (`docs/opportunities.md:223`).
- Speed stops blocking: a standing eye needs 12 pictures a second, and the small window drew 0.9 W (decision 0064). The free camera is what misses 60.

**Already planned.** The shared colony is built and rehearsed (decision 0027), has no date, and stands under Later in `docs/plan.md`. Finishing one place first is decided for the look only (0076). New here: it becomes the front door and the whole scope, it has seasons with a real end, survival is not arranged, and the generator steps back.

**Risk.** - It delays the owner's wish to enter values and choose a planet at the door. The copy of today has to open with one key, or the owner will feel it was taken away.
- A season can be dull or end in week one, and nobody may pick the luck. Rehearse with other lucks to choose crew and cargo, never the date.
- The log still gives wrong causes (balance point 9). In public that hurts more.
- Publishing needs the owner's word.

**Smallest proof.** Before new code: send ten people who owe the owner nothing a link to the existing small window with one honest line of news a day, for seven days, without reminders. Kill the idea if fewer than 4 of 10 open it again by themselves on day 5 or later. Publishing the link needs the owner's yes.

### outsider: The autopsy: causes that are tested, not told

**In one sentence.** When a colony has ended, the page does not recite a chain of causes written by the rules; it relives the colony from many of its own days under other lucks and shows the day on which its fate was decided.

**What one sees.** The last lamp is out. A thin line runs under the dark town: of twenty lives begun from that day, how many would have held on. Seventeen for years, then within one winter four. The visitor pulls the line to that winter, and the town stands there again, lit, with nobody alarmed. One sentence: "Until here most lived on. After this winter hardly any did." They touch the suspect, the foundry that was put off, and twenty lives run again without it: 14 instead of 4. The famine that everybody would have blamed changes nothing: by then it was over.

**Root change.** Explanation moves from narration to experiment. `src/core/colony/report.ts` (1,015 lines: `traceCauses`, `leadOn`, `describeWeakness`) no longer decides why a colony ended; it only proposes suspects and words. A new search runs over copies of the state: chance of living on by day, the steepest fall, then each suspect removed and tested. `src/core/colony/questions.ts` must be able to take back a decision of the council, not only blows and ships. `src/app/whatif.ts` turns from a question that the visitor must think of into the ending itself. The same tool becomes the judge of new rules: a rule that never moves the line does not go in.

**Why it matters most.** The second half of the goal is to understand why they held on or perished. This is the one thing here that a game or a film cannot copy, because it rests on exact replay, which already exists. It also makes the project honest: with invented numbers it cannot say whether people could live on a planet, but it can prove what this colony hung on within its rules. And it shows its maker, colony by colony, whether anything but luck decided.

**Evidence.** - Told causes are wrong today: fuel is blamed where 1 reactor stood beside 12 solar fields, the sun where power never failed (`docs/working/balance-18.md`, point 9).
- Large towns that ended lost half of their people within two years of the last good year in 52 of 69 cases (`docs/model.md`, How large towns end), so what one watches is the collapse and not its cause.
- The parts exist: copies of a state give the same result as a full run (decision 0008), and `LUCKS = 20` in `src/app/whatif.ts:18`.
- A step takes 0.2 to 1.6 ms (decision 0074). My estimate, not measured: eight days with twenty lives each take well under a minute on several cores.

**Already planned.** Built: one question at a time, asked by the visitor, with twenty lucks (0008). "What is it here that kills?" is noted as later in `docs/opportunities.md`. Repairing wrong reasons is planned as repairs to sentences. New here: the page finds the day itself, tests its suspects, and says nothing about cause that it has not tested. Decision 0074 holds, because it runs only on what is over; a living colony is compared only up to today.

**Risk.** - The line may be flat: only luck, or lost from the landing. That is a true answer, but a poor ending if it is the usual one, and then the rules need decisions that bind.
- Twenty lives are coarse. A fall from 17 to 12 may be chance, so only large falls may be named.
- It can turn into a chart. It has to be the town that one pulls through time, not a dashboard.

**Smallest proof.** No interface. Take the 78 colonies that ended in the sweep of the known worlds, start twenty other lucks from a copy every five years, and count who lives 30 years longer. Kill it if fewer than a third show a fall of at least 8 of 20 between two neighboring points. Also count how often the cause written today lies within two years of that fall. If that is under half, the present explanation has to go in any case.

### outsider: You are Earth

**In one sentence.** Take away the buttons for storms and broken machines and give the visitor the one role that the measurements support: the people at home, who choose who goes and what each ship carries, and learn only later whether it was right.

**What one sees.** Mars, year 6. A message: the workshop stands still, two children are ill, the stores hold 200 days. The launch window closes tonight. The ship holds 11 tonnes: spare parts, a doctor and medicine, or food. The visitor drags crates into the hold until it is full, and something stays on the quay. The ship leaves. A real day and a half later it lands, and by then the doctor has died and it is parts they need. Nobody says "wrong". One sees who carries the crates, and which window stays dark.

**Root change.** `unload()` in `src/core/colony/systems/supply.ts` loads every ship perfectly today from what the colony lacks on the day of landing. That autopilot goes: cargo is fixed at departure, from what home knew then, within a hold that is too small. `src/core/colony/commands.ts` loses its blows as visitor's tools; they stay in the laboratory. `send-ship` stops arriving on the next step. The council (`planner.ts`) has to ask, wait and make do with the wrong cargo. Colonies on worlds without ships get one great choice at the start and then only news. The brief's "send a ship, start a storm, break a machine" is rewritten.

**Why it matters most.** The owner wants control without managing people, consequences, and a reason to come back. God buttons give none of these: they changed nothing, and a button without consequence teaches that nothing matters. A launch window gives all three, and it is true. On Mars it opens every 26 months, which is about every 4.7 real days at a week an hour, a rhythm for returning that physics sets. It is also the honest root of a later mode in which one plays.

**Evidence.** - Ending the ships took survivors from 17 to 1 on Mars, 12 to 0 on Titan and 15 to 0 on Venus. Storms, quakes, flares and broken machines were not measurable (`docs/working/commands-20.md`).
- Who lands decides: with the same ship and luck on TRAPPIST-1e, 39 of 40 colonies lived with today's crew and 19 of 40 with an older one (`docs/opportunities.md`, Views of our own).
- The strongest lever is played by the program: "Ships come only as full as the colony needs" (`unload()` in `supply.ts`).

**Already planned.** `send-ship` exists as an instant command. "How many engineers and spare parts are sent decides what happens" stands as an idea under Almost lost in `docs/working/agreed.md`, and who lands is a setting (0075). A mode in which one plays is Later. New here: one role instead of a set of tools, scarcity, delay, limited knowledge, and no autopilot. It is not the full game, so it need not break the owner's order.

**Risk.** - One extra ship of spares gave only about 5% more lived years on Mars and Venus, so a single choice may be too weak until holds are scarce.
- 22 of the 47 worlds in the sweep have no ships, TRAPPIST-1e among them.
- It can become a puzzle with one right answer, or homework. If nobody chooses, home must send something sensible, or absence kills.
- Survival falls when the perfect loader goes, so the balance has to be measured anew.

**Smallest proof.** In a copy of the rules, fix the cargo at departure and compare four plain ways to load (parts first, people first, food and medicine first, today's autopilot) on Mars, Venus and Titan, 24 lucks each, 50 years. Kill it if the best and the worst differ by less than 5 of 24 living colonies, or if one way wins on all three worlds, because then there is no choice. If it passes, let three people play five ships as plain text before anything is drawn.

## C. The doubter

### 1. Causes that are tested, not told

**Essence.** The page no longer recites why a colony died. It finds the stretch of years in which its fate turned, removes one suspect at a time from the past, lets twenty towns live again, and says only what that shows. Merges author's D, "No cause without a proof" and "The autopsy", which are the same idea three times.

**What one sees.** The town is dark. The log says what its people believed: "The reactor's fuel ran out." The visitor pulls the town back through its own years. In one winter it tips: before it 17 of 20 lived on, after it 4. They touch the reactor, and 19 of 20 still go dark. They touch the ship that never came, and 14 stay lit. That finding is a link that a friend can open and try to refute.

**Root change.** Three cuts. (1) `causes` in `record()` (src/core/colony/events.ts) become what people believed, not the truth. The brief's sentence "Every event records its causes" is rewritten. (2) report.ts (`traceCauses`, `leadOn`, `describeWeakness`) only proposes suspects and no longer judges. (3) questions.ts gets switches for slow conditions and council decisions: shared crop water, pumps at full power, all fuel lit on one day, no second source. Each switch lives in the system that owns the rule. The same tool then judges every new rule: what never moves the count stays out.

**Against.** Most ends may have no single cause, or the line may be flat because luck decided. Then the best ending of the project is "we do not know". Twenty lives are coarse: a fall from 17 to 12 can be chance. Removing something also shifts later luck. And somebody who wants a quick answer gets less than today, so the belief of the people has to stay readable at once.

**Already there.** A lot, so this is less new than it sounds. Built: forks from a copy, twenty lucks with a sign test, blows that can be taken away, two futures side by side, a link that holds the question (decision 0008, questions.ts, compare.ts, whatif.ts). Planned: the guess and twenty colonies before landing (any-planet.md, step 2), repair of wrong reasons (balance point 9). New: slow conditions as suspects, the search for the turning point, and no "because" without a test. It must run only on what is over, or up to today (decision 0074).

**Size.** Medium. The smallest of the five, mostly core and page, hardly any new picture. The switches for slow causes are the real work. Before it: balance points 1, 2 and 9, or it will mostly discover known faults of the rules. Time for the visitor is longer than one side claims: decision 0008 measured a few seconds to half a minute for forty lives, and eight points with twenty lives are 160 before any suspect is tested.

**Proof.** No interface. Take 60 ended colonies, half from known worlds and half drawn. For each, remove the root that the report names and five other suspects, 20 lucks each. Stop if the named root already makes the difference in more than 80%, because then the report is good enough. Stop also if fewer than a third have any suspect whose removal saves at least 8 more of 20. (The proposal said 6. With six suspects tried on each colony, 6 will turn up by luck too often.) In the same run, copy each colony every five years and count how many show a fall of 8 of 20 between neighbors. Below a third, drop the turning point and keep only the suspects.

### 2. A colony that chooses a road and can be wrong

**Essence.** At a few crossroads in its life the town takes a road that it cannot leave for 10 to 30 years. It decides by what its own people have lived through, so it can perish of a decision that made sense. Merges author's A with "A colony that chooses a way to live". "Nobody works as an average" enters only as one road: whether the town trains a second person.

**What one sees.** Thirty people sit in the lit hall while lamps go out in the houses. Two roads: live on what the ships bring and grow fast, or stay few and build the foundry first. Under them stands what they reckon with: "Every ship so far has come." They grow. In year 9 no ship comes. Years later the visitor touches the empty shelf, reads that sentence, goes back to that evening and lets a second colony take the other road.

**Root change.** planner.ts stops being the mind of the town and becomes the hand that carries out a road: today `assessNeeds` ranks (want - have) / want and works every third step toward the same target. New in ColonyState: a few beliefs with their grounds, and the road taken. council.ts: a leader stands for a road and not for two random numbers. The caution and ambition sliders go. RULES_VERSION and UPGRADES need a step. Leave out at first: the council that imagines ten years ahead by running the whole rules. A plain reckoning in one line is enough, cheaper, and can be shown.

**Against.** The project has tried three times to let people decide a fate, and all three failed: quarters (59 ends with, 59 without), lost skills (69 against 68), friends and grief (145 against 148 in 224 pairs). The rule may bend every road back to the same town. The opposite is as bad: one road is best everywhere, and the choice is decoration. The example with storms is the weakest one possible, because storms are among the blows whose effect could not be measured.

**Already there.** Not built and not planned in this form. Near it: rules that blows leave behind (rules.ts), elections, counting instead of knowing (counted.ts, decision 0074). Tried and dropped: skills that die with people, quarters, personality and caution as sliders. Unresolved: steps of days ended all 20 colonies on Maren within a century, against 11 left with ten-day steps (decision 0063). So leave days out of this change. It does not need them.

**Size.** Large in the rules, small in the picture. It changes every old course and needs the whole balance again. Before it: the repairs of the balance (pumps, fuel by load, a council that goes blind in a polar night), or the roads only choose between known faults. The instrument of point 1 has to stand, because it is the judge here.

**Proof.** By hand in a copy: three roads forced from the landing on (few and self-reliant, grow fast, two sources of power with full stores), 8 worlds, 24 lucks, 60 years, the same luck in each triple. Stop if the road explains less than 15% of the differences in years lived on at least 5 of 8 worlds, or if one road is best on 7 of 8. Then beliefs: let the council be wrong about whether ships will come (or, without ships, how long its reactors last), not about storms. If that changes fewer than 1 fate in 10, keep the roads and drop the beliefs.

### 3. One land that the rules know and the picture draws

**Essence.** The core owns the ground around the landing: height, slope, ore, ice, shelter, and where water runs. Town, danger, work and picture read the same map. Merges author's B, "One land, owned by the rules", the land made by time, and the honest part of author's C: water that falls, runs, floods and dries at a place. "One planet, twenty towns" is its later use.

**What one sees.** Before the landing one moves the ship over the ground: dark ore below a cracked wall, or flat land by the water with old flood marks. In year 11 rain loosens the slope and buries the only way to the upper houses. A cable lay beside it. The upper windows go dark, the lower ones stay lit, and people climb with lamps to dig. The same crew by the water never had that night, and never had that much metal.

**Root change.** A new land module in src/core that writes a small map of a region from planet, luck and landing point, only with the core's own math. terrain.ts refines it instead of inventing it (today its header says that the simulation never reads its heights). The landing point enters the Experiment and the link. chooseSite proposes places that differ, instead of picking the best view of 280. The free leveling 190 m around a town costs work. Water effort and new fields get places. Later, and only if proven: power, air and water in sections that can be cut apart.

**Against.** It is the dearest change and touches both halves at once. Loved frames move. Place may decide as little as tides, quakes and relief do today. The project's one trial of place is mixed: far from ore a town stays half as large, beside it it is hit more often, and in 20 pairs neither was clearly right. That is a good choice, but it is no proof that place decides who lives. And it gives nothing to floating towns and towns at sea, so Venus and Undine stay as they are.

**Already there.** Planned smaller: any-planet.md step 5 (the core describes a site, the picture has to find it) and building on slopes under Later. Built since the proposals' sources were written: showers with puddles that dry, in the picture only (decision 0081). The colony rules read none of it. Tried: a finer model of rain and floods changed no outcome once people had a fair remedy (worlds-and-weather.md), while five shared quantities made long chains 3.7 times as frequent with about as many dead. So expect richer stories first and other fates only perhaps. Quarters failed because the parts were alike: sections must differ in what they hold.

**Size.** Very large. The project rates its smaller version at 4 to 5 times the scaffold work, and rain at another 4, as guesses. The bolder form is more than both. Leave out at first: the true radius of the planet (decision 0003), which moves air, clouds, descent and every frame for a horizon that somebody standing between houses hardly sees. Keep it as a separate sketch. Old worlds keep their old ground under their rules version.

**Proof.** First without terrain: two sites described by hand with five numbers (way to ore, way to ice, share of houses in reach of slides or floods, work for leveling, number of power sections), 6 worlds with ground, 24 lucks, 60 years. Stop if the site explains less than 10% of the differences in years lived on at least 4 of 6, or if one site wins over 80% of the decided pairs everywhere. Then one 8 km square made by causes, drawn at full size beside today's from 2, 200 and 1,200 m. Stop if two of three strangers name fur, cloth or a pattern. At small size this fault was missed once already.

### 4. You are the home they left

**Essence.** The visitor's hand gets one true role: who goes, what is packed, where they land, and what each later ship carries, with scarcity and delay. The town still decides for itself. The buttons for storms and broken machines move into the laboratory. Two sides proposed it separately.

**What one sees.** The hold is too small. Families, a second medic, nitrogen, spare chips: something stays on the pad. On Mars the window closes tonight, and the ship lands a real day and a half later. The medic walks down the ramp under the name that one chose, and by now it is parts that they need. Nobody says "wrong". One sees who carries the crates, and which window stays dark.

**Root change.** supply.ts: `unload` and `welcome` load each ship by formula from what the town lacks on the day of landing. Cargo has to be fixed at departure from what home knew then, and the formula stays as the default when nobody answers. foundColony packs the first hold from the same list instead of from crew and tonnes. Intervention gets a dated manifest. In the page, the panel of blows leaves the main face.

**Against.** The evidence is weaker than both sides say. That ending all ships takes Mars from 17 living colonies to 1 proves that ships matter, not that their contents do. A whole ship of 40 t of spares gave only about 5% more lived years on Mars and Venus, and 2 colonies more of 17 on Mars. Only 3 of 7 presets have ships, and Maren, TRAPPIST-1e and the starless planet, the owner's favorite, have none. It also comes close to playing, which the owner wants last. A missed window must never punish, or it becomes a nagging phone game.

**Already there.** Built: ships with fixed loads as a command (decision 0037), and who lands as a setting (decision 0075). The best evidence stands there and needs no ship at all: with the same ship and luck on TRAPPIST-1e, 39 of 40 colonies lived with today's crew and 19 of 40 with an older one. So the part that works on every world is the first hold. Build that first, and the launch windows after it, only where ships fly.

**Size.** Medium. Rules small, one good screen, the balance again where ships fly. Before it: the founding that takes time, which changes the same first weeks, and balance point 7 (the program can end for good weeks after landing by dice), or the visitor packs for a lottery.

**Proof.** Without a picture, in a copy, cargo fixed at departure: four sensible ways to pack (spares, people, food and medicine, today's formula). Test the first hold on Maren, TRAPPIST-1e and the starless planet, and later ships on Mars, Venus and Titan. 48 lucks each, 30 years. Stop where best and worst differ by fewer than 12 of 48, or where one packing wins everywhere. (The proposed 5 of 24 is within reach of luck when four packings are compared.) Then the owner gets five windows as plain text for a week. If they skip two of the first three, there is no appointment. This is the likeliest of the five to fall. Then the season with one date takes its place.

### 5. A film picture: first where one stands, then light that gathers

**Essence.** Two stages of one change. First the program finds standing places that this land, star and hour really offer, instead of one heap for all worlds. Then surfaces are worked out once and kept, and light between ground, walls, windows and haze gathers over many pictures. Merges author's E, "Make the surface once" and "A cinematographer in the system".

**What one sees.** No heap, bench and pole. The eye stands low between two homes, the star is outside the left edge, three rows of roofs overlap into the haze. A door opens, and warm light runs over the porch, onto the snow and up under the eaves. When the eye turns it glides. When it rests, the picture becomes finer, like a photograph developing.

**Root change.** Stage one: a module scores standing places from numbers (side of the star, layers, something near, a horizon, who will pass). lookout.ts and descent.ts take several resting places from it, and variety between worlds is part of the score. The free eye always wins while it is held. Stage two: the shaders for ground, objects, ice and sea split "what is this surface" from "how is it lit", the scene pass also writes motion, and a coarse store of light replaces the one-color bounce in air.ts and the fixed 0.05 in object.ts. WebGPU is a means at the very end, not the change.

**Against.** Kept surfaces cannot beat the part that does not depend on them. In the last full table, 18 to 21 ms remained without ground and objects from the hill, halfway and beside a house, and the goal is 16.7. The project has already tried half of this: pages cut the ground from 35 to 13 ms and made every picture about 10 ms dearer, 5 to 6 of them unexplained. Gathered light smears and lags. Composed views can feel like being led and can become the next sameness.

**Already there.** Built and off: pages of the land, small pictures that add up (decisions 0062, 0036). Merged on this branch: one sun for homes and ground, dust on everything (0080). Planned: a place of its own for each world (any-planet.md step 3), limits for the free camera, the noon that the owner chose (0072). chooseLookout already weighs the star, but room for homes wins. Not there: motion for everything, light between things, and a rule for good standing places beyond one heap.

**Size.** Stage one small to medium. Stage two very large, in the files that nearly every open branch changes. It has to grow beside the old renderer on one world. A port to WebGPU means moving 15 files that use RawShaderMaterial and all of their GLSL. No measurement exists on Safari or a tablet. Before stage two: finish the one view of Mars (0076) and no freezing (0082), since the longest stops come from the processor and no renderer shortens them.

**Proof.** Three gates, cheapest first. (a) A script picks a standing place on 12 drawn worlds at a low star and at noon, drawn beside today's: strangers prefer it in at least 18 of 24, and no kind of place serves more than 35% of the worlds. It must also beat places drawn at random from which the town is seen. (b) On the resting M1 Pro, one flat color for ground and objects at half size with one sample: above 10 ms, stage two cannot reach 60 and the fixed part has to fall first. (c) Two loved places rendered offline with true light: if the owner and three strangers do not choose it in at least 4 of 5 pairs, build kept surfaces for speed and drop the gathered light.

### Not these

- WebGPU, or 'a new heart', as a goal of its own (author's E as written). What costs time is work per pixel, and the same card does that work under either interface. It would freeze the picture for a long time, and nothing on Safari or a tablet has been measured. It may come last, if gathered light has won its blind test.
- 'A planet that answers' as a planet that people change (author's C as written). The project asks itself whether any honest number lets a town of some hundred people do that at all, and living towns on TRAPPIST-1e and Maren have 90 and 75 people in the middle after a century. Only the part around the town is honest: water, heat and spoil at a place. It is inside point 3.
- 'Nobody works as an average' as a change of its own. Skills that die with their owner were tried in 84 runs: 69 ends with, 68 without. Names for repairs and nursing are planned and worth it for the story, but not as something that decides fates. Its own test is good and cheap: one ill engineer against another one ill, in small founding towns. Run it. If it wins, it joins point 2.
- Steps of days as part of a large change. A century of daily steps left none of 20 colonies on Maren alive, against 11 with steps of ten days, and nobody knows why. Find the reason first, alone.
- 'One colony, one date, once' as the whole scope now. The rules would change under it three or four times, the log still names wrong causes, and publishing needs the owner's yes. It also puts the colony of one's own and the experiment behind a door. It is the best end of the road and the substitute for point 4, not a root change today.
- The planet at true radius now. The toy horizon is real (337 m instead of 3.4 km for somebody standing on Mars). But it reopens air, clouds, the descent and every loved frame. Make one sketch with ten times the radius, and decide after point 3.
- Twenty towns on one globe as the main form. If place decides little, twenty lights go out at random and the globe lies. Nobody grows attached to twenty towns. It becomes possible, and cheap, once point 3 has passed.
- A council that runs the full rules ten years ahead at each crossroad. It makes large sweeps far slower, and a visitor cannot check it. One line of plain reckoning does the same for the story.
- Taking the visitor's stepping in away altogether. The blows teach something in the laboratory. They only should not be the main hand.

### Order

0. First what is begun: the founding, the view of Mars, no freezing. Then the repairs of the rules (pumps charged for what they win, fuel by load, the polar night, wrong reasons, no end of the program by dice in the first years). Every trial below would otherwise measure these faults.
1. The tested cause (point 1), first without an interface. It depends on nothing else, and it is the judge for points 2, 3 and 4.
2. Three cheap trials in one copy of the rules: roads (2), two sites by hand (3), four packings (4). No picture. They decide what gets built at all. If roads fail alone, try them once more together with the two sites, because choices of place are probably the hardest ones.
3. The land (3) before the roads are finished, because the best roads are about place: below the wall or by the water, one town or a second site. The first hold of point 4 comes with it, because packing and choosing the place are one moment. Launch windows follow later.
4. The picture runs beside this and not after it. Standing places (first stage of 5) can begin at once and make every later step look better. They have to be scored anew when the land changes. Kept surfaces and gathered light begin only when the shape of the new land has settled, or everything is judged twice.
Change the rules in as few versions as possible: land, roads and cargo each alter every old colony. At most three pieces of work are open at once (decision 0076). If only one of the five can be done, take 1. If two, take 1 and 3.

### Missing

A person. No one outside the project has used it, all judges but the owner were models, and nobody has lived beside the small window yet, so nobody knows whether anyone comes back. All five changes make the colony deeper. None makes sure that somebody cares about it in the first half minute or returns on the second day. So a test stands before the large work, and it needs no root change: five people whom the owner knows, ten minutes each, and then ten strangers with the small window for a week and no reminders. If fewer than 4 of 10 open it again by themselves on day 5 or later, the first minute and the reason to return come before land and renderer. Showing it to strangers needs the owner's yes, and it should wait until the founding is in the picture, because today's window shows a town that stands finished.

What this verdict rests on: I only read files. I ran no simulation, measured nothing and judged no moving picture. The numbers are the project's own, many from 20 to 24 lucks, and the thresholds are my choice.

### Claims it found false, doubtful, or right

- 'Sliders for caution changed nothing in 16' is an early trial. The log has larger ones: 265 careless against 263 careful colonies alive in 408 pairs, and after a repair 82 against 87 in 144 pairs, with half as many people suffocated. Caution still decides few fates, but it is no longer without effect.
- 'Interventions changed nothing' holds only for storms and broken machines. In commands-20.md, ending the ships takes Mars from 17 living colonies to 1, Venus from 15 to 0 and Titan from 12 to 0, and an outbreak takes TRAPPIST-1e from 21 to 11.
- 'On TRAPPIST-1e luck explains 92% and all settings 2%' is about the number of people among colonies that lived, not about who lives. In the same study 35 of 200 allowed settings changed the fate, and on Mars settings explain 23%.
- 'The council reads the true facts of the planet, as planner.ts:517 does with stormsPerYear' is half true. That line only asks whether storms exist at all (below 0.02 a year it stops). How much backup the council wants follows from caution and from storms it has seen. The known leak is another one: it reacts to a long storm from its first day.
- Both 'You are Earth' proposals take the end of all ships as proof that cargo choices decide. It proves only that ships matter. One extra ship of spares gave 5.7% more lived years on Mars and 5.1% on Venus, and no measurable gain on Titan (p 0.238).
- 'A season of 57 days fits, because the median end is year 26' mixes worlds. Year 26 is the median of ended runs over all 47 worlds. On the known worlds it is year 56, about 122 real days. With the 80 people and 900 t of the shared colony, 12 of 12 rehearsals lived 100 years. A season that may really end needs another crew and new rehearsals.
- '1,877 commits since 24 December': the number is right, but the first commit is from 25 December, 00:48. That main holds one commit is right.
- 'Eight days with twenty lives each take well under a minute' is doubtful. Decision 0008 gives a few seconds to half a minute for forty lives. This is 160 lives before any suspect is tested.
- 'The question as an instrument' (author's D) is largely built: pairs with the same luck, twenty lucks, a link that reproduces the question. The guess and twenty colonies before the landing are planned as step 2 of any-planet.md. New are only slow conditions as suspects, the turning point, and walking back inside the scene.
- 'One renderer instead of hand-made shaders per case' (author's E): there is already one renderer, and no code asks which planet it is. The hand-made part is large programs for ground, sea, ice and objects, not one for each world.
- 'The cinematographer costs no milliseconds' is not shown. In the last full table, an eye beside a house on Mars cost 96 ms against 70 from the hill. Low places between houses may be the dearest ones.
- 'The planet has no rain' (docs/model.md, which some proposals lean on) is out of date for the picture. Decision 0081 draws showers, wet ground and puddles on this branch. It is still true for the rules, which read none of it.
- 'A person who learned something here can be the one who is missed' treats an open question as likely. In decision 0024 all eleven trails that led through the last person who could mend something belonged to colonies that also ended without that rule. The difference proposed now (no instant helpers, time to travel) is untested.
- Checked and right: planner.ts ranks by (want - have) / want every third step. maintenance.ts names the repairer from a list. labor.ts lets helpers work at 0.55. terrain.ts is never read by the simulation. The ground is leveled 190 m around a town for free. chooseSite looks at 280 places at one latitude. Only Mars, Venus and Titan have ships among the presets.
