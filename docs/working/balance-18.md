# Balance under rules 18

Measured on 2026-12-26 with `tools/sweep.ts --presets --random 40 --seeds 30 --years 100`. Three readers looked through the runs, and a fourth tried to refute them. What follows is what was left. Nothing in `src/core/` has been changed. Rules 22 have since changed points 1 to 4, 7, 8, and 9 ([0102](../decisions/0102-rules-that-tell-the-truth.md)).

## Numbers

- Rules 18, 47 worlds with 30 seeds each: 1,410 runs. 599 alive at year 100 (42%), 609 died out (43%), 202 abandoned (14%).
- Known worlds, alive of 30: TRAPPIST-1e 27 (90%), Undine 24 (80%), Mars 23 (77%), Venus 20 (67%), Maren 17 (57%), Titan 13 (43%), the starless planet 8 (27%). Together 132 of 210 (63%).
- 40 drawn worlds: 467 of 1,200 runs alive (39%). On 16 worlds nobody lives to year 100, on 9 worlds at least 24 of 30 do, and 15 lie between.
- With supply ships 411 of 750 runs live (55%, 25 worlds). Without them 188 of 660 (28%, 22 worlds).
- Causes of all 352,835 deaths: old age 32.7%, illness 27.1%, hunger 22.1%, accident 5.9%, decompression 4.8%, cold 4.4%, suffocation 1.4%, thirst 0.6%, cancer 0.5%. Radiation, heat, fire, drowning and impact together 0.5%.
- Median people at year 100 among living colonies: Mars 1,107, Titan 670, Venus 401, the starless planet 196, TRAPPIST-1e 90, Maren 75, Undine 58. Drawn worlds 554. The largest town has 3,861 people (random-12 seed 25).
- Median end of the runs that ended: year 26 over all, year 56 on the known worlds, year 24 on the drawn ones. 131 of 811 endings (16%) fall between year 13.5 and 15.5.
- Most frequent root: reactor fuel, 251 of 811 endings (31%), 118 of them on four worlds. Next: shared crop beds 46, and an election, war or recession at home 63 together.
- Ten dry worlds hold 33,818 of 77,957 hunger deaths (43%).
- Pumps charged for real use, alive of 20 before and after: random-8 5 to 17, random-9 8 to 15, random-11 0 to 4, random-36 10 to 13, random-13 12 to 13. No gain on Venus (12 to 11), random-6 (11 to 12), random-39 (15 to 15); worse on random-29.
- Fuel by load, median end year, 20 seeds: random-23 25 to 51, random-25 26 to 51, random-31 24 to 36. With planning for the polar night as well, random-21 14 to 51.
- Limits: all changes were tried as rough switches in a copy, mostly with 20 seeds a world and never on all 47 worlds together. A changed rule also changes the later luck of a run, so differences of one to three colonies in 20 mean little. src was not changed.

## What to change, in this order

Each change was tried in a copy of the rules. The numbers are rough: mostly 20 seeds for a world, and never all worlds together.

### 1. Water plants are charged for power by their number, not by the water they win

On the ten dry worlds this phantom load takes the place of lamps, greenhouses and growth, and in a storm whole towns starve beside full tanks. It is the rule with the largest effect I measured: small towns are helped too.

On these worlds a plant draws 168 kW whatever it does.

Charged against really needed for the water won, in year 2:

- random-8 seed 1: 336 against 36 kW, of 445 kW in all.
- random-9 seed 1: 336 against 71 kW.
- random-36 seed 1: 504 against 178 kW.

random-12 seed 3, year 68.6: 1,367 people. Life support asks 17,323 kW, of which 14,448 for 86 water plants. The people and beds need water worth about 2,800 kW. Tanks hold 118 days, the lamps get 3% and then nothing, and 128 people are left 100 days later. For those 128 the pumps still draw 14,112 kW, because retreat.ts never closes a water plant.

Test copy, pumps charged for what they win, 20 seeds each, alive before and after:

- random-8: 5 to 17
- random-9: 8 to 15
- random-11: 0 to 4 (median end 26 to 47)
- random-36: 10 to 13
- random-13: 12 to 13

Eight random-12 seeds that had ended in famine (3, 5, 6, 8, 13, 26, 28, 29) all live to year 100, with 13 hunger deaths instead of 10,187. Eight seeds taken without choosing (14 to 21) stay at 5 alive.

No help on random-15, random-39, Venus or random-6. random-29 gets worse (median 9.9 to 2.5 years), probably because its surplus fields had protected it from flares.

**See it:** random-12 seed 3 (year 68); random-8 seed 1; random-36 seed 23

**Rule:** src/core/colony/systems/power.ts, measurePowerDemand: waterPower = waterPlants * WATER_PLANT_OUTPUT * 0.6 * waterKilowattHoursPerKilogram / 24, and oxygenPower in the same way. src/core/colony/systems/life-support.ts, winWater, only fills the room left in the tanks. src/core/colony/systems/retreat.ts, keptCounts, leaves out water and oxygen plants.

**Repair:** Charge water and oxygen for the kilograms made in the step: daily use plus what the tanks lack. That alone gave the full gain on random-8 (17 of 20). As a second step, let the pumps rest while the lamps are dark and the tanks hold more than 40 days. Let a shrinking town close plants. Then look at random-29 again.

### 2. Reactor fuel burns by the calendar, needed or not, and all reactors start on day 0

So they all go dark in the same weeks. This is the root of 251 of 811 endings (31%) and of nearly every ending on four worlds in year 14.

random-1, 3, 7 and 21: all 120 runs end between year 13.97 and 14.33, and 118 name the fuel.

random-21 seed 1: nine reactors (1,350 kW) for a demand of about 700 to 1,250 kW. They go dark around year 13.7, and nobody is left in year 14.2, with 177 t of parts and 22 t of electronics in store.

Test copy with fuel by load (at least 10%), 20 seeds, median end year:

- random-23: 25 to 51
- random-25: 26 to 51
- random-31: 24 to 36
- random-5: 24 to 31
- random-38: 23 to 31
- random-3: 14 to 24
- random-28: 24 to 27
- starless, 30 seeds: 8 to 12 alive

It does nothing for random-1 (14.1 to 14.6), random-7 (14.1 to 14.8) or random-4 (56). They need nearly all their power. An ending there is honest; that it always falls in the same month is not. One reader's higher numbers for these two worlds come from four times the reactor kits, which I did not repeat.

**See it:** random-21 seed 1; random-23 seed 1; random-1 any seed for the honest case

**Rule:** src/core/colony/systems/maintenance.ts, wear loop: a reactor's wear factor is 1 ("Fuel burns at its own pace"). src/core/colony/content.ts: reactor lifetimeYears 14. src/core/colony/engine.ts, foundColony: at most 12 kits, all set up at the landing, and the rest of the cargo becomes parts.

**Repair:** Let fuel burn with the share of output that the other sources do not cover, with a floor of about 0.1. Keep kits sealed until they are needed. Where nothing local gives power, pack more fuel or kits instead of up to 300 t of spare parts. Make both warnings (maintenance.ts and fuel.ts) reckon with the present rate.

### 3. A polar night of days or weeks makes the council treat a sunny world as one without sun

It builds no solar field, has an empty list of needs until the last day, and the log says "Nothing else here makes enough power", which is false.

random-3: one field gives 179 kW, more than a reactor. The sun is gone for 9 of 103 days. random-21: 63 kW a field, dark for 79 of 719 days. In both, bestGenerator returns null.

random-21 seed 1: apart from one house in year 3, the list of needs was empty at every check from the landing to year 13.6, with about 190 units of idle labor.

Test copy, 20 seeds, median end year for random-21: 14 before, 17.5 with sun planning alone, 17.4 with fuel by load alone, 51 with both. For random-3: 14, 17.5, 23.6 and 25.4. No run lives to year 100, so these stay harsh worlds with a true reason. Now random-21 ends because each field gives only 63 kW, and random-3 mostly because of 480 mSv a day.

**See it:** random-21 seed 1; random-3 seed 1

**Rule:** src/core/colony/systems/planner.ts, plannedOutput: care = max(0.35 + 0.6 * caution, 0.95 - winterLight). With winterLight 0 a field counts 5%, and costPerKilowatt then returns Infinity. The false line is LAST_FUEL in src/core/colony/fuel.ts.

**Repair:** Weigh the dark time by its length in days. Plan with the light of the rest of the year and let reactors or stores bridge the gap. Change this together with the fuel rule, since each alone gains about three years on random-21. Write "nothing else here" only where no generator could work.

### 4. On worlds with long nights the council buys batteries so that foundries and workshops can run at full power through the night

The banks eat the parts that the town needs to live.

random-27 (night 159 h) seed 6 has 822 banks for 138 houses and 559 people. Seed 1 has 794 for 138. The median there is 5.2 banks a house.

Test copy with works that rest at night, 20 seeds:

- random-8 (84 h): 5 to 11 alive.
- random-38 (179 h): median end 23 to 32 years, and 61 together with changes 1, 2, 3 and 5 of this list.
- random-27, random-11 and Venus: no clear change.
- On random-8 the pump rule alone does more (17 alive), and both together give 16.

**See it:** random-27 seed 6; random-8 seed 9; random-38 seed 1

**Rule:** src/core/colony/systems/planner.ts, addPowerNeeds: night = (wanted / margin - steady) * nightHours, where wanted includes industry. src/core/colony/systems/power.ts, usablePower: missingAtNight counts the whole demand.

**Repair:** Count only life support and farms for the night, in both places, and let the works run by day. The two places must change together.

### 5. A building site can stand without a hand for years and block the water plant behind it

People die of thirst with the parts in store. It is absurd to watch, but it is not the rule behind many endings, as one reader supposed.

random-40 seed 3: one greenhouse site stays at 0 days of work from the first year to the end, 2,350 days. A second water plant is on the list of needs, the only slot is taken, the only plant stops in year 6.3, and 30 people die of thirst with 22 t of parts and 53 t of material.

random-15 seed 1: a second water plant stands almost untouched for 7.6 years, until the last people die of thirst.

Test copy (a fifth of the builders kept back, vital sites first and with one extra slot), 20 seeds:

- random-8: 5 to 9 alive.
- random-40: median 9.8 to 8.4, no gain.
- random-2 and random-3: unchanged.
- random-15: 8.5 to 5.0 years, worse.
One reader's rise on random-40 (8 to 13, from 10 seeds) did not repeat with my version.

**See it:** random-40 seed 3; random-15 seed 1

**Rule:** src/core/colony/systems/labor.ts: the loop over ORDER lends out all builders before the 0.8 in `borrowed` keeps a fifth, against its own comment. src/core/colony/systems/construction.ts serves sites in the order of the decisions. src/core/colony/systems/planner.ts: slots = 1 + spare / 45, so a stalled site fills the only slot.

**Repair:** Take the fifth off before the loop. Serve air, water and power sites first and give them a slot of their own. Drop or pause a site that has had no hands for a year, and say so in the log. Do it for truth, and do not expect better survival.

### 6. One mold in shared pipes takes every greenhouse of a town at once, and the council does nothing for about a year

It is the root of half of all endings of large towns.

465 runs grew past 300 people, and 75 of them ended. In 39 (52%) the root is "All the beds share the same water, the same air, and the same seeds."

Titan seed 2, year 90.4: 688 people, 212 days of food, 60 greenhouses. Food is down to 174 days after eight months with no ration. The second sowing fails in year 91.3, the store is empty in year 92, and 481 people starve while about 2,000 units of labor lie idle.

Mars seed 17 loses 550 of about 800 people this way.

Test copy with half the losses from 20 greenhouses on (two separate loops), on 12 seeds that had ended this way (Titan 2, 6, 11, 24, 25, 27; Mars 15, 17; random-35 11, 16, 18, 28): 11 now live to year 100, ten of them with 566 to 1,571 people. These seeds were chosen because they had failed, so the gain over all runs is smaller.

**See it:** Titan seed 2 (year 90); Mars seed 17; random-35 seed 11

**Rule:** src/core/colony/systems/farm.ts: GREAT_LOSSES hits all beds by one share, and the second sowing always loses 70 to 92%. src/core/colony/systems/life-support.ts, updateRationing: starts only below 90 + 120 * caution days and does not look at the blight. src/core/colony/systems/supply.ts, unload: food is loaded only when rationing has begun or less than 120 days are left.

**Repair:** On the day a great blight is named: ration mildly, order food, ask for no newcomers. Let the council split the beds into loops from about 20 greenhouses or after the first serious blight, at a price in parts and hands. Keep the great failure for towns that did not.

### 7. The program can end for good weeks after the landing by a dice roll that hardly looks at the colony

Nobody is offered a flight home, and every such colony dies out.

I replayed the first three years of 750 runs on the 25 worlds with ships: 32 cuts, 11 of them for good. Venus seed 12 and random-19 seed 15 lose the program on day 40, random-18 seed 14 on day 180, random-13 seed 2 on day 280. Between 25 and 37 people lived there in year 3. Nobody left, and all 11 died out between year 7.5 and 52.5.

In the whole sweep 39 endings have "The program ends" in their chain, and all 39 died out. An election, a war or a recession at home is the root of 63 of 811 endings (8%), and of 5 of 10 on Venus.

Test copy without an end for good in the first ten years: Venus rises from 12 to 15 alive of 20. I did not test a last ship home.

**See it:** Venus seed 12 (day 40); random-19 seed 15 (day 40); random-13 seed 2 (day 280)

**Rule:** src/core/colony/systems/supply.ts, updateSupport: rate = 0.016 + 0.1 * max(0, 0.5 - support) from day 0, and forGood has a chance of 0.22. cutShips then ends all ships that have not left. src/core/colony/systems/society.ts, considerLeaving: without a next ship, `leaving` is set to null.

**Repair:** No end for good in the first years. Let it follow from several cuts or low support, announce it, and send one last ship on which people choose to go or stay. Venus shows that this will raise survival, so check the numbers afterwards.

### 8. In a plague the same person catches the same fever again and again, so deaths climb until the last day and then stop at once

Real outbreaks burn out because survivors are immune.

random-33 seed 1, year 33.95: 662 people. Deaths for each ten days: 7, 10, 11, 13, 6, 7, 10, 13, 34, 29, 35, 52, then none. The town is abandoned in year 40.

With one infection for each person, this seed lives to year 100 with 2,912 people. That is a single seed. On Mars seeds 1 to 6, illness deaths fall only from 885 to 781 and 5 of 6 live either way. So this is a matter of truth more than of survival.

Plagues from a ship are the root of 10 endings.

**See it:** random-33 seed 1 (year 34)

**Rule:** src/core/colony/systems/health.ts, healthSystem: `if (outbreak && infection < outbreak.spread)` is drawn for every person in every ten-day step, with no memory. Each hit takes 0.25 of health and so raises the next risk. docs/model.md line 499 names it as a known limit.

**Repair:** Remember who has had the current illness. Let the spread follow the share who are sick and the share who can still catch it. Then set lethality again for the toll that is wanted.

### 9. The story gives wrong reasons

It blames reactor fuel where reactors hardly mattered, the sun where the power never failed, and "decompression" where the air outside presses in.

Fuel: Mars seed 19 had 1 reactor beside 12 solar fields. The program ended in year 7.1, electronics ran out in year 12.7, fields and batteries could not be replaced, and hunger came in year 20.4. The root given is the fuel. Venus seed 12 lost its ships on day 40, and its chain never says so.

Sun: random-29 seeds 1, 2, 7, 8 and 25 are told as "All its power came from the sun", but their chains hold only radiation from a flare. random-11 seeds 6 and 27 get the same root for a crop disease.

Pressure: four worlds have 2.1 to 5.3 bar outside and rooms at about 0.6 bar (random-17, 23, 33, 34). They hold 4,202 of 16,764 decompression deaths (25%).

**See it:** Mars seed 19; random-29 seed 1; random-33 seed 4

**Rule:** Fuel: src/core/colony/systems/power.ts, powerCauses, puts any fuel warning of the last 15 years first; warnAboutFuel in maintenance.ts never names the end of the ships. Sun: src/core/colony/report.ts, leadOn, adds aloneAsSource without asking for a power shortage, although describeWeakness does ask. Pressure: src/core/colony/trouble.ts, breachHouse (danger 0.05 above 2 bar) and loseRow (ROW_DANGER 0.5 at any pressure).

**Repair:** Name the fuel only if reactors gave a large share of the power, and lead the warning back to the end of the ships. In leadOn, ask for a power shortage in the chain first. Above room pressure, record another cause with its own words (outside air floods in: poison, cold or heat), with a danger that fits that air.

### 10. The same 24 people are sent however little the ship can land, and on a world of strong flares nobody plans a second source

Two or three worlds are lost on the first day for a reason that mission planners would have seen.

random-15 lands 29% of its 260 t: 2 houses for 24 people, one heat well with 270 kW for a demand of 343 kW, and warnings on the first days. All 30 runs end. random-8 lands 38% and also starts with 2 houses.

random-29 has about 3 strong flares a year and starts with solar fields alone, though a heat well gives 170 kW there. Seed 3 is dead after 0.9 years. In 30 runs 761 people die of radiation and 479 of heat, and nobody lives to year 100.

The pump rule helps random-8 greatly but not random-15 (median 8.5 to 8.9), so the small landing is a cause of its own there. I did not test a larger cargo or a second source.

**See it:** random-15 seed 1; random-8 seed 1; random-29 seed 3

**Rule:** src/core/experiment.ts, defaultColony: 24 people and 260 t without a look at landedShare, which src/core/colony/engine.ts, foundColony, applies afterwards. src/core/colony/systems/planner.ts, missingBackup, returns 0 when stormsPerYear < 0.02, so flares never count.

**Repair:** Send cargo ahead where little can be landed, or let it grow with 1 / landedShare. Never land people without beds and power for life support and farms. Count strong flares in missingBackup, for a source that flares do not burn out. Do this after the pump rule, because that rule changes the start of all dry worlds.
