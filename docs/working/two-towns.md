# Two towns under one star, and other ways to live

**A design from 25 December, and nothing of it is built.** It was made on rules version 12, with small prototypes that are gone. The shared colony, which came first in it, is built since ([decision 0027](../decisions/0027-the-shared-colony.md)), so its part is left out here. The [plan](../plan.md#later) says when the rest may come.

No web page was opened for it: sources are search excerpts. Small, medium, and large are meant as in [opportunities](../opportunities.md).

## What a visitor would see

**Two towns.** Low in the sky stands a second moon, with one point of light on its dark side. It is the lamp of the other town. For fifty years ships go up to it, and in the lean years the visitor reads what that costs at home. In one future the lamp stays lit and both towns are poor. In the other it goes out one evening, and the first town is large, and knows.

## What decided it

| | (a) Another life, from physics? | (b) An end no other world has? | (c) Cost here | Verdict |
|---|---|---|---|---|
| **Shared colony** | Not another place, but another kind of being there: it goes on while nobody looks | Yes: it ends on a date, and it stays ended | Medium to large. State, rules, and picture exist | **First** |
| **Two towns under one star** | **Yes.** What each lacks decides what the other gives up | **Yes: a town dies of helping, or lives and has let the other go dark** | Large in the core, medium in the picture | **Second** |
| Station in orbit | Yes, the strangest of all: no ground, no weather, "up" differs from house to house | Half. Alone it always ends the same way (6 of 6, within six years of each other). But nothing stays behind: it burns up | The largest of all. Every file of the picture takes for granted that up is +y | Later, and only as the second town above a world |
| A system, random or by hand, one town | No. It is another choice of planet | No | Small | Later, as a way to choose |
| Utopia | No | No | – | Never as a world of its own |

**What decided it.** Two settlements were run side by side, with and without ferries between them (see "What the prototype showed" below):

| 100 years | No ferry | Ferry |
|---|---|---|
| Two towns of 80 on two moons, 6 seeds | first town 6 of 6 alive, second **0 of 6** (gone in years 42 to 55) | **both, 6 of 6**, but the first has 98 to 213 people (middle 136) instead of 42 to 333 (middle 280) |
| Two towns of 24 on the same moons, 24 seeds | first 12 of 24 alive, second 0 of 24 | first **1 of 24**, second 0 of 24, about eight years later than without |

So help saves the neighbor when the helper is large, and kills both when it is small. That is a different fate, it follows from stocks and hands, and nobody wrote it into the rules. Quarters that split (decision 0013) had no such effect.

**It has happened.** Henderson and Pitcairn, two small islands, lived by canoes from Mangareva: shell and oven stones one way, stone for axes the other. When Mangareva ran out of its own resources around 1450, the canoes stopped. Both islands were empty when Europeans came (Weisler, University of Queensland; Rolett, Asian Perspectives; excerpts).

## Two towns under one star

### Where the second one is
Maren needs a sister moon, or the giant's moon would lose its oval way and its warmth. Three moons in step, as at Jupiter (1 : 2 : 4), do that. The middle one lies in the belts, where nobody works outside. **The second town stands on the outer one.**

| Derived (`sums.ts`) | First moon, "here" | Outer moon, "the sister" |
|---|---|---|
| Distance to the giant, day | 760,000 km, 59 h | 1,915,000 km, 238 h |
| Mass, radius, gravity | 0.22 Earths, 4,330 km, 4.7 m/s² | 0.05, 2,950 km, 2.3 |
| Air, ground | 0.8 bar, sea | none; ice in the soil (0.6) |
| Rays of the belts on open ground | none, thanks to the air | about 0.2 mSv a day (computed) |
| Width in the other's sky | 0.19° to 0.43° | 0.13° to 0.29°, our Moon has 0.52° |
| Good moment to fly | every 79 hours, 69 hours of flight. Both are shorter than a step, so a ship can go in any step |
| Speed needed, engines only | up to the sister 11.5 km/s with swings past the middle moon (invented: 1.5 km/s left at each end), 13.8 without; **back 4.5**, because the air here brakes for free |

So **sending up costs ten times as much as sending down**: with hydrogen and oxygen from water (4.4 km/s), 30 t of fuel for each tonne that arrives above, 3 t for each below (derived 12.7 and 1.8 without tanks and stages, then rounded up). A tonne of fuel takes a tonne of water and 6.2 MWh. **One tonne up costs what 21 kilowatts give in a year.** The prototype did not charge this.

### What the prototype showed (`duo.ts`)
Two full colonies in lockstep. Every step, each looks at the other. A ship takes 10 t of food, electronics, parts, or nitrogen, when the other falls below a need and the sender owns 1.5 years of its own upkeep beyond that. Every two years up to three single people move to where partners are missing. Each flight wears 500 kg of parts and 10 kg of electronics. Sister with a day of 119 h.

| Crew each, cargo | Rule | First alive | Second alive |
|---|---|---|---|
| 24, 260 t, 24 seeds | no ferry | 12 | 0, years 17 to 43 |
| | goods only | 6 | 0 |
| | people only | 5 | 0 |
| | both | **1** | 0, years 32 to 52 |
| | both, second builds no chip works | 2 | 0 |
| same, 6 seeds | both, sender keeps 4 years | 0 (without ferry 2) | 0 |
| 80, 900 t, 6 seeds | no ferry | 6 | 0, years 42 to 55 |
| | both | 6 | **6** |
| Two towns of 24 on the *same* kind of moon, 6 seeds | no ferry / both | 5 of 12 / 5 of 12 towns | |

- **The helper pays with people.** About ten of 24 to 40 leave a small town in a lifetime, and "too few hands" stands on its trail afterward. Even goods alone halved the survivors (12 to 6; so small a difference can still be chance, the 12 to 1 cannot).
- **A greater reserve did not save the small helper.** Too few runs to say more.
- Two equal towns gain little from each other. The difference between the worlds is what makes the story.
- The large pair moved 637 t of parts in 100 years, both ways together. At the price above, that is up to 134 kilowatts for good, half of what one heat well gives. It has to be charged and measured again.

### Rules for the builder
**Nothing in the 21 systems changes.** Each town stays a `ColonyContext`. New file `src/core/colony/pair.ts`:
```ts
interface Sister { planet: Planet; colony: ColonyParameters }         // Experiment.sister?: Sister
interface Bond {                                                      // ColonyState.bond: Bond | null
  sent: number; came: number;                    // flights
  given: Partial<Stocks>; taken: Partial<Stocks>; movedAway: number; movedHere: number;
  asks: { event: number; kind: ShortageKind } | null;                 // open request from the other
  refused: number | null; silent: number | null;                      // events
  lastFlight: number;                                                 // day
}
foundPair(experiment): [ColonyContext, ColonyContext]
stepPair(pair): void       // step both, then exchange(pair, 0, 1), then exchange(pair, 1, 0)
runPairUntil, continuePair // as for one
```
| Rule | Number | Basis |
|---|---|---|
| Who asks | food below 90 days, parts below 0.5 or electronics below 0.7 years of upkeep, nitrogen below what fills the rooms | prototype |
| Who can give | at least 12 people, no open shortage of the same kind, and after the flight still `0.75 + 2.25 · caution` years of its own upkeep, 110 days of food, 1.15 fillings of nitrogen | first two from the prototype, slope invented |
| Load | 5 t, once in 100 days at most | invented; half the ship of the prototype, because of the fuel |
| Fuel | 30 t of water for each tonne up, 3 t down, 6.2 MWh each. Asked of `power` as part of industry over the 100 days before the flight, water through `move` | derived, rounded |
| Wear, loss | 500 kg of parts and 10 kg of electronics each; 4.5% of the landings fail, as with ships today; a lost ship costs 12 t of parts and a year | invented |
| People | single, 19 to 36, up to three every two years, toward the town where partners are missing, and **only if at least 40 stay** | the 40 is invented, after the finding above |
| Leaning on each other | none. The council plans for its own town only | tried, made no difference |
| Silence | the other has no people left | – |

People who move end with `left` here and begin there with the same name, age, skill, and `from` (their number at home), so that a life can be followed across.
`move` books go under "sent to the sister" and "came from the sister". A test compares both books.

**Events**, each before it costs anything:
| When | Text | Weight | Causes |
|---|---|---|---|
| Landing | "A second ship lands on the sister moon. 80 people live there now, under another sky." | 2 | fact: "Both ships left home together." |
| First request | "The sister town asks for spare parts." | 1 | its shortage, as a fact: "Its nights last 120 hours, and the cold breaks its machines." |
| First flight | "A ship goes up with 5 tonnes of spare parts. It burns 150 tonnes of water." | 1 | the request |
| Refusal | "The council sends nothing this time. There is too little here as well." | 2 | own shortage or low stock |
| Every tenth flight | "The tenth ship goes up. The workshops have worked two of ten days for the sister." (share of parts sent in ten years) | 1 | the request |
| Someone moves | "Selin Demir, 24, flies to the sister town. She does not know anyone there." | 0 | "There are few people of her age here." |
| Saved | "The sister town has food again." | 1 | the flight |
| Silence | "The lamp on the sister moon does not come on. Nobody answers." | 3 | what the other's report names first; the refusal, if there was one |
| In the first year after | morale −0.08, fading in three years | – | invented |

**Explaining an end.** `burden.ts`: parts, food, and people that went to the sister in the last 12 years count as a burden. If they are heavier than the others: "In 12 years, they sent 31 tonnes of parts to the sister town, and seven of their young people went there." The other way round, the last push can be: "The ships from the sister moon had stopped in year 41."

**The question that makes it worth it** (`questions.ts`): "What if they had sent nothing?" and "What if they had gone on?" as interventions `no-ferry` and `keep-ferry`. The two futures of the large pair are the two lines at the top of this file. No page has to say which is right.

### In the picture
- **The sister** is a `Companion` of the planet, so `system.ts` and `bodies.ts` already draw it in the right place with its phase.
- **Its lamp.** Windows of a town cannot be seen from another moon. A lamp that is aimed can: one kilowatt in a beam of a thousandth of a radian arrives as a star of magnitude 3.6 at the shortest distance and 5.4 at the longest (derived). One warm point on the disc, only where it is night there, through `bodies.ts`. From the end on, it is dark. It does not blink.
- **A ship** on the landing pad for the days of loading, and the point of light on its way in `outward.ts`, as for supply ships.
- **The way outward** names both towns. A click on the other name leads down there: `setWorld` with the other planet, and the same day. One world is loaded at a time.
- **The line of years** gets a second, thinner line for the sister. No table that compares them.
- One sentence on the page, by the day shown: "The sister town: 61 people." / "The sister town has been silent since year 47."

### Order of work and tests
1. `pair.ts` with the fuel, and 24 seeds for crews of 24, 50, and 80, with and without ferry. **Go on only if** help changes the fate of one of the two in at least a quarter of the runs *and* neither "always saves" nor "always kills" holds over the three sizes. If the price of fuel ends all help, use electronics, nitrogen, and people only: they weigh little (25 kg, 130 kg, and half a person a year in the large pair).
2. Then events, questions, and the end; the picture last.

Tests: a pair without ferry equals two single runs, bit for bit. What leaves one book arrives in the other, less lost ships. Nobody lives in both towns. A town of 11 sends nothing. An experiment without `sister` gives exactly the old result. The report of a town that sent much names it. After silence, no flight, no request, no lamp.
Preset: "Two moons", crews 80 and 80, 900 t each. A size of 50 may be where it is open who lives; look for it in step 1 and take that as the preset.

## Later: a station in orbit
**How large.** From the volumes in `air.ts`, 80 people need about 25,000 m³ and 300 about 95,000. A ring **200 m across** is 628 m around: 13 m wide for 80 people, or two floors, each 25 m wide, for 300. At three turns a minute it gives full weight, at 1.8 the weight of Mars; both are borne. Its rim moves at 31 m/s.
**From inside** the floor climbs ahead and behind, and under a ceiling of 3 m one sees 41 m of it before the ceiling hides the rest. A cup dropped from the table lands 17 cm beside the place below it. Neighbors stand tilted. Through a window in the floor the planet passes every 20 seconds.
**What runs out first is not air.** At 0.01% a day, the ring for 80 loses 0.4 t of nitrogen a year, which one ship brings for decades. It is metal: every worn part has to be made of something. In a trial without any local material (crew 80, 1,500 t, 6 seeds), **all ended in years 57 to 63, all for lack of spare parts**. With 60 t a year 4 of 6 lived, and both others began to end with "The program ends". One cause, one date: Pluto once more (`known.md`), with a better view.
**What it has alone:** the spin that must not be lost, and an end without ruins. When nobody lifts the orbit, it sinks and burns up.
**Why not now.** Sea and air stay flat. In a ring, "up" is another direction at every house, and `settlement`, `paths`, `traffic`, `graves`, `lookout`, `windows`, `site`, and `terrain` all count on one. And a lit window moves at 31 m/s for whoever comes from outside: the way down has to go in at the hub, where nothing moves, turn along once with the wheel, and go out through a spoke. That is a second descent. A shield of 7 t/m² would need some 170,000 t for 80 people, so it is only true low over a planet with a strong field, which the giant's moon does not have.
**When.** After two towns work, and if the 3D session wants to build a curved house. Then as the *second town above a world*: everything it needs comes up from below by `pair.ts`, and the town below sees it pass each evening. That gives it a reason, a source, and somebody who watches it fall.

## Never as a world: utopia
The mildest planet that the model can describe: Earth's air, weight, and light, 284 K, nobody comes (100 years, 24 seeds).

| Crew | Alive | Ends | Beside it, TRAPPIST-1e with 28 |
|---|---|---|---|
| 12 | **0** | years 15 to 28; most trails begin with the last chip | |
| 24 | 18 | years 63 to 87: too few children, no spare parts | 21 of 24 |
| 80 | 24 | – | |

**Air that people can breathe does not mend a pump.** But this is also where the model is blind: it knows no field under the open sky, no wood, no fire on a hearth. On such a planet, people without chips would plow. Then the danger is no longer physics but history: who keeps the machines, who stays. Rules that are forgotten in quiet years exist already. "Children leave the town" would be invented, and so would "mildness makes careless". Free oxygen does point to life (`check.ts` says so), but nobody knows what that life would do to us.
**What stays of it:** two sentences for worlds with air that can be breathed. At the landing: "Nobody needs a mask here. The door can stand open." At an end for lack of chips: "The air was good to the last day. The machines were not."

## Rejected
| Idea | Why |
|---|---|
| Checkpoints for every year, to look up the past | The state already holds it |
| A date in the future from which new rules hold | The page would have to carry both versions until then, or a file with days that have not come yet |
| Choosing a luck that lives long | Then somebody knew. The day should be the luck |
| A new shared colony as soon as one ends | An ending that is replaced says that it did not matter |
| Messages "what you missed" with numbers and charts | Every second week they would be empty, and a dashboard besides |
| A real sky date for ships to Mars | The colony's calendar runs 30 times too fast for it |
| Mars and the sister moon as the pair | Mars would do, but the two would never see each other |
| The other town lit by its windows in the sky | Too faint by far. The aimed lamp is true |

## Open doubts
1. **Few runs.** The large pair rests on 6 seeds and a sister with a shorter night than 5.1 says, without fuel, belts, or eclipses. The direction is strong (0 of 6 against 6 of 6), the size is not known.
2. The two towns share chance at home only by accident: names and luck differ by the planet's id. Good, but flares of the common star should hit both on the same day. Use the first planet's id for flares in both.
3. What the giant's moon does after 300 years was not run (I stopped the run to free the machine). `rehearse` has to answer it before a date is chosen.
4. Hundreds of ruins and a thousand graves after ten real years may be too much for the picture. Look at year 300 of a rehearsal.
5. `publish.yml` cannot be tested without publishing. Try its steps by hand in two folders with two rules versions; say that the job itself never ran.
6. Whether GitHub sends `.json.gz` untouched to the browser was not checked. If it unpacks the file on the way, `readCheckpoint` must accept plain JSON as well: look at the first two bytes.

