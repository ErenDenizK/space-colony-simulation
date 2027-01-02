# The model: assumptions, numbers, and gaps

This document describes the rules in `src/core`: what each one assumes, how sure we are of it, and which file holds it. The model keeps a planet and a colony consistent with themselves. It doesn't predict real climates or real colonies.

## How sure we are

Every rule carries one of the four labels that the project uses:

| Label | Meaning here |
|---|---|
| Measured | Someone observed the value |
| Derived | It follows from measured values or known physics by calculation |
| Theoretical | It comes from a published model, a design study, or a fit |
| Invented | We chose it. It may be a reasonable estimate, but no source supports it |

**Nearly all sourced numbers were read in search excerpts, not in the opened papers.** The only files that were opened belong to two open-source simulators, SIMOC and the Mars Simulation Project. A link shows where a value was reported, not that someone checked it there. "From memory" marks values that no excerpt confirmed. Check a number against its paper before you rely on it.

## How a run works

- An experiment is a planet, a colony, a seed, a duration, and dated interventions. `foundColony` in `src/core/colony/engine.ts` lands the first ship.
- Time advances in steps of ten Earth days. In each step, the 25 systems listed in `SYSTEMS` run in a fixed order: interventions, environment, giant, supply, labor, power, farm, life support, lift, industry, maintenance, nitrogen, fire, construction, afloat, planner, health, population, ship, ties, society, council, rules, retreat, chronicle.
- Every event records at least one cause: an earlier event or a plain fact. The final report follows these causes back to a root.
- Stocks change only through `move`, which books each kilogram under a reason. The books always balance, but they are not a closed mass balance. Harvested food, for example, appears without using up carbon or an equal mass of water, and buildings that are taken apart can return more electronics than simple controls had used.
- Random numbers are looked up by seed, planet, purpose, step, and entity. A changed decision therefore doesn't reshuffle unrelated luck, and one seed gives each planet its own people. Editing a parameter keeps the planet's name in the key, so the people stay the same. The core uses its own `sin`, `exp`, and `log`, so that every browser can give the same result.
- Some things are written down only for the picture: the mean share of power that reached the homes, the farms, and the industry between two samples, every crop disease with its first and last day, the day on which work on a broken machine began, how each building ended, how warm it was outside on the day of each sample, since when somebody has had their trade, how strong each storm, quake, and flare was, and where each new field of water lies. No rule reads them, with one exception: a council that has seen a storm of more than 110 days wants power without sun.
- Who walks outside is read from the record, too: whose stone is new, who came by ship, what is broken, who goes to school, who is close to whom. The hours, and how many of those with a usual reason are on their way at one moment, are invented: 42% of builders, miners, and engineers, 12% of all others, and a third of those who are out in the evening and have somebody close in another house. No rule reads any of it.

### Interventions

A visitor can change one thing on one day (`systems/interventions.ts`). All of it is invented, because nobody has ever done it:

- **A ship** brings adults of 24 to 40 years in the trades that the colony lacks most, or 40 tonnes of spares, of which 8% are electronics.
- **No more ships**, or a promise that they never stop.
- **Half of the people go home.** Families stay together, and chance decides which of them go.
- **A fire** burns all spare parts and electronics in store.
- **A machine is replaced** 90 days before it would have failed.
- **A day is spared:** no storm, flare, quake, impact, illness, blight, lost ship, or cut of the budget begins on it.
- **Other luck:** from this day on, chance falls out differently.

From `commandsAt` in `commands.ts`, a visitor can also send a blow. It goes through the rule for its kind, and only the roll of the dice is replaced:

| Command | What it does | Where |
|---|---|---|
| A great storm | a strength of 2.4, for as long as the longest storms there last | where storms blow and take light or work |
| A great flare | a strength of 8 | where at least 8 mSv reach people outside, or cables suffer |
| A violent quake | a strength of 4 | on ground |
| An illness | one that no medicine stops, as rarely comes to large towns | from 8 people |
| A torn wall | all the air of one building is lost, and people inside may die | where thin or foul air is outside |
| A stone from the sky | destroys one building | where small stones reach the ground more often than once in 100,000 years |
| A broken machine | one machine stops until somebody repairs it | everywhere |
| Two reactors | they only have to be set up | everywhere |
| A lost ship | the next one never lands, and the one after it comes as planned | while ships come |

1 is an ordinary storm, flare, or quake. The strengths are invented, so that something can come of them. Chance alone brings a storm so strong once in 50 storms, such a flare once in 34, and such a quake once in 73. [Decision 0037](decisions/0037-stepping-in.md) says why, and what the log tells.

The page asks each question again under twenty other lucks. It speaks of help or harm where the pairs that differ would split so unevenly in fewer than 5 of 100 fair draws (a sign test). With twenty pairs, a small effect stays hidden, and the page then says that luck decides more.

## The planet

Parameters are in `planet/parameters.ts`, each with its unit, its limits, and what it changes. Presets and their sources are in `planet/presets.ts`, and the relations below in `planet/physics.ts` unless another file is named. All paths in this section are under `src/core`. A preset parameter without a source counts as invented. [Adding a world](architecture.md#a-world) says what a preset needs.

`checkPlanet` in `planet/check.ts` finds what cannot exist, such as air that would escape or relief that would sink, and warns of what is unlikely. It does not notice a wrong number that is possible.

### Model against measurement

These values were computed with the presets on 2026-12-25.

| Quantity | Mars, model | Mars, published | Venus, model | Venus, published |
|---|---|---|---|---|
| Radius (km) | 3,391 | 3,389.5 | 6,046 | 6,051.8 |
| Gravity (m/s²) | 3.72 | 3.73 | 8.88 | 8.87 (from memory) |
| Starlight (W/m²) | 588.6 | 586.2 | 2,602 | 2,601.3 |
| Year (days) | 687.2 | 686.98 | 224.7 | 224.70 |
| Solar day | 24.66 h | 24.66 h | 116.75 days | 116.75 days |
| Bond albedo | 0.256 | 0.250 | 0.757 | 0.76 to 0.77 |
| Mean surface temperature (K) | 212 | about 210 | 737 | 733; 737 (from memory) |
| Scale height (km) | 10.96 | 11.0 to 11.1 | 15.9 | 15.9 |
| Surface dose (mSv/year) | 259 | 234 to 245 | not compared | none found |

Most published values are from the NASA fact sheets for [Mars][mars] and [Venus][venus]. Others are the [Mars temperature][mars-temperature], the [Venus temperature][venus-temperature], the [Venus day and orbit][venus-wiki], and the dose measured by [Curiosity][dose] and reported by [SwRI][swri].

In the Venusian clouds, the model gives 339 K and 1.00 bar at 50 km, and 307 K and 0.56 bar at the settlement, 54 km up. The reference profile, from memory, has 350 K and 1.07 bar at 50 km, and 302 K and 0.53 bar at 55 km. The model gives 299 K and 0.48 bar there. At 52 km the model gives 323 K, while [Venera 4][venera] reported about 306 K.

Titan has values of its own to compare. The published ones come from the Huygens probe:

| Quantity | Titan, model | Titan, published |
|---|---|---|
| Radius (km) | 2,575 | 2,575 (from memory) |
| Gravity (m/s²) | 1.35 | 1.352 (from memory) |
| Pressure at the ground (bar) | 1.467, put in | [1.467][huygens-air] |
| Mean surface temperature (K) | 94.1 | [93.65][huygens-air] |
| Depth of the smog at 531 nm | 4.5, fitted | [4.5][huygens-light] |
| Depth of the smog at 939 nm | 2.0, fitted | [2][huygens-light] |
| Temperature between the coldest and the warmest season (K) | 8 at 72° north | about 2 to 4 (from memory) |

### Calibration

A calibration factor multiplies a general relation so that a real planet comes out right. Agreement in a calibrated row is therefore no proof of the relation. Without calibration, Mars would have an albedo of 0.18 and a temperature of 217 K. Venus would have 6,058 km, 0.74, and 740 K. Titan would have 2,462 km and 93 K.

| Factor | Mars | Venus | TRAPPIST-1e | Titan | Imagined and starless |
|---|---|---|---|---|---|
| Star luminosity | 1 | 1 | 0.694 | 1 | 1 |
| Star radius | 1 | 1 | 1.043 | 1 | 1 |
| Planet radius | 1 | 0.998 | 0.993 | 1.046 | 1 |
| Albedo | 1.42 | 1.025 | 1 | 1 | 1 |
| Greenhouse | 1 | 1.06 | 1 | 1 | 1 |

`winterTurn` is stored with these factors but isn't a ratio. It is the share of the year between the closest approach to the star and midwinter at the settlement. It is 0.045 on Mars and 0.976 on Titan, our estimates for their northern hemispheres, and an invented 0.25 elsewhere.

### Rules

| Subject | Relation | Label and source | Known misses |
|---|---|---|---|
| Star | Luminosity follows four power laws in mass, with exponents from 2.03 to 5.54. Radius is M^0.9 below the Sun's mass and M^1.05 above | Theoretical. Mass ranges and the lowest exponent follow [Eker et al. 2018][eker]; the others are adjusted so that the pieces meet. The radius exponents are ours; a [textbook][star-radius] has 0.8 | Extended below 0.18 solar masses, where TRAPPIST-1 needs corrections. Stars don't brighten with age |
| Orbit | Kepler's third law and the inverse square law, averaged over the orbit | Derived | Planets don't pull at each other |
| Size and gravity | Radius is (1.07 − 0.21 × iron share) M^(1/3.7); gravity is M/R² | Theoretical, [Zeng et al. 2016][zeng], for 1 to 8 Earth masses. The increase for water is invented | |
| Small bodies, `planet/body.ts` | Below 0.2266 Earth masses, the radius grows with M^(1/3), because rock is hardly squeezed | Derived; the mass where it begins is fitted to Mars | Without calibration, Mercury comes out 1.3% too large, the Moon 1% too small, Europa 3%, and Pluto 3.5% |
| Smog, `planet/smog.ts` | Starlight breaks methane. The amount follows from the light, the gases, and how long a grain falls: 95 years on Titan. Carbon dioxide holds it back until there is a methane molecule for every five to ten of it, free oxygen burns it, and rain washes it out. It stops more blue light than red, and swallows it | Theoretical. The form is ours, and [Titan][huygens-light] is the one point it is fitted to. The rate there, 4e-14 g/cm²/s, is from Lavvas et al. (excerpt), and the limit under carbon dioxide from [Trainer et al. 2006][smog-early]. Independent of the fit: the limit, and Pluto, which gets a thin haze with a depth of 0.024, twice as deep in blue. [Measured][pluto-haze] are 0.013 to 0.018 (excerpts) | On drawn worlds the depth may be wrong by a factor of two. At 1,500 nm Titan gets 1.0 instead of 0.5 |
| Cooling by smog | It draws the albedo toward 0.28. The light it swallows high up warms the ground only by half | Theoretical form, fitted to [Titan, where smog cools by about 9 K][smog-cools] | An early Earth under smog cools by 2 K. [Arney et al. 2016][smog-early-cool] have about 20 K |
| Albedo | Ground 0.17, brighter with ice or frost, darker with seas; clouds approach 0.76 | Invented, tuned to Earth and Venus | Mars needs a factor of 1.42 |
| Temperature | T⁴ = T₀⁴ (1 + 0.75 τ), including heat from below; τ depends on each gas | Theoretical form. The hydrogen and other gas terms are fits through very few points; hydrogen follows [Stevenson][stevenson]. Below 220 K, methane stops up to 3.6 times as much warmth, fitted to [Titan, where gas warms by 21 K][smog-cools] | A mean temperature, not a climate. It picks the warm answer when a frozen one is also stable |
| Local warmth | The mean temperature shifts with the star's height, by up to 25% (rotating) or 55% (locked) in thin air and 10% in thick air. Air heavier than Earth's evens it out further, `planet/evenness.ts`, and also softens nights and seasons | Invented | |
| Frozen air | Each gas is capped at its vapor pressure over ice | Carbon dioxide: theoretical fit from [James et al., quoted here][james]. Others: our estimates | Methane ice lies up to 5 K warmer than nitrogen ice in very thin air, fitted to the [0.3% of methane][pluto-air] over Pluto. On a locked planet the coldest place of the night side sets the cap, so thin air can freeze out there altogether. Elsewhere frost is spread evenly, without polar caps |
| Pressure and temperature with height | Dry adiabat, eased by moisture | Derived; the heat capacities are approximate | Too warm at 52 km on Venus if the Venera 4 value holds |
| What hangs in the air | Dust and clouds need a ten-thousandth of Earth's air to hang as the parameters say. With less, they thin out to nothing | Estimated: Pluto keeps haze at a hundred-thousandth, and Mars thin clouds at 6 millibars | A cloud in thin air could hold more ice than there is vapor |
| Air far above the ground | It cools by the adiabat until it glows as much as the planet, and keeps that warmth above. Its pressure falls accordingly | Theoretical, after Eddington. On Mars it gives 176 K, and landers met about 140 to 180 (from memory) | No ozone, and no heat from dust or smog |
| Frozen air at a place | It lies where the gas above it is dense enough to keep it, and below its triple point | Theoretical. Triple points are textbook values | What is liquid is named and not drawn |
| Light through haze and cloud | Clouds only scatter, by Eddington's two-stream solution. Dust also absorbs. Low light takes a longer way. Upright panels on a locked planet get the beam and half of the bright sky | Theoretical form. The dust term is fitted, from memory, to what Opportunity's panels got in 2018 | 3% of the light at the Mars site arrives at τ = 10.8. The angle is one value for the whole year |
| Color of the sky | Rayleigh depth scaled from [Earth][rayleigh] by the amount and kind of gas | Theoretical; ratios from [measured cross sections][cross-sections], except oxygen and methane, which are ours | Argon isn't a gas here; Mars counts it as nitrogen, so its 4.7% is two measured shares added up |
| Day and night | From rotation and orbit. A tilt above 90° means backward spin. Winds of 250 km/h carry a floating settlement around its planet if that is faster than the day | Derived. The wind is that of [Venus at 54 km, 69 m/s][vega], and gives 6.3 days there | The same wind blows on every planet. On a locked planet, a floating settlement stands still |
| Seasons, `planet/seasons.ts` | Kepler's equation and day length at the site; 24 samples a year | Derived light; invented response of temperature | None for years under 60 days. Mars swings by 24 K, but its light falls only 10% below the mean |
| Storms | Ground: more often with air, dryness, and wind. Depth is 1.5 + 0.35 × wind, times a strength of 0.4 to 2.8, usually near 0.86. Dry ground gives dust; elsewhere a storm is thicker cloud. On a sea without land, 0.12 a year for each m/s of mean wind, from 0.1 to 2.5 | Invented | Mars gets 0.27 a year, usually τ near 3.4 and at most 11.1. A global storm comes [every 3 to 4 Martian years][mars-storm]; peaks of 8.5 and [10.8][mars-storm-peak] were reported |
| Cosmic rays | Two exponentials in the air's column mass; a magnetic field turns the slower ones away, see [below](#giants-moons-and-neighbors). Without a star, the dose is 2.3 times higher | Theoretical fit through [cruise][cruise], [Mars][dose], and Earth (from memory). The factor of 2.3 is our estimate | No secondary peak under thin shields |
| Flares | More from small and young stars. The strength is star mass × distance^−1.2, at most 12 times that of the Sun at Earth. Air and a magnetic field stop it by the range of its protons: 0.5 GV leave 2% | Invented; the TRAPPIST-1 rate, 2.5 a year, is near the [reported 4][trappist] for the strongest | TRAPPIST-1e gets 6.2 times the Sun's effect at Earth, an estimate that nothing checks |
| Quakes and impacts | Quakes follow the heat from below and mass. An airless site loses a building every 1,250 years, and more often on the moon of a giant | Invented; the impact rate is estimated from small craters on the Moon, without a source here | The impact rate doesn't grow with the settlement |
| Ground heat | Temperature gradient is heat flow divided by 2.5 W/m/K | Derived; Earth gives 35 K/km against [25 to 30][gradient] | One rock everywhere; no volcanoes. Heat from tides comes on top of a planet's own |
| Wind far above, `planet/high-wind.ts` | At 0.25 bar, over ground with thicker air and under a star: 20 m/s, or 80 where a planet hardly turns, times (starlight / 2,602)^0.4. Air up there is never colder than 0.84 times the balance with starlight | **Invented** between Venus, with about 80 m/s, and Titan | On Titan it gives 10 m/s at 31 km. The one probe that fell there met about 10 (ESA, sci.esa.int 55223, excerpt), and another reading of it is 17. It has only been measured on one day, and [it decides who lives](#titan-and-its-kites) |
| Water | Sea, ice, ground ice, cloud droplets, or scarce, from 0.01 to 16 kWh/kg | Theoretical for ice. 4.5 for acid droplets, 1.6 for others, and 16 for scarce are invented; warming 100 kg of dry rock by 400 K for one liter takes about 9 kWh. Where a planet has much water and stays below 230 K, the ground itself is ice | Mars needs 0.85 kWh/kg; studies give [about 0.75][rodwell] to [2.8][ice-one] |
| Waves, `planet/waves.ts` | Height 0.22 U²/g on an open sea, less near a shore or in thin air. Below a least wind there are none | [Measured on Earth][waves], from excerpts; growth near a shore is from memory. The step to other air and liquids is ours. It gives least winds of 2.7 m/s on Earth and 0.3 m/s on Titan, against [reported 2.2 on Lake Superior and 0.5][titan-waves] | Only the picture uses them so far. No currents or tides |
| Surf, `src/view/shore.ts` | Speed by depth after Fenton and McKee 1990; height grows by Green's law, up to 0.8 of the depth (McCowan 1894 has 0.78 for a single wave); rise and run-up at the beach after Stockdon and others 2006 | Published forms, all from memory. Invented: sets of waves, how much gets behind a headland, the most that water may climb (1.7 m), and the shelf that makes the sea floor shallower near the land | Only the picture. Gravity sets the height of the waves at sea and their speed. When they break depends on their shape and not on it |
| Frozen shores, `src/view/sea.ts` and `water.ts` | Wind pushes the ice by air density × wind², in full from 60 kg/m/s² on. It lays drifts along itself, opens the cracks, and piles up slabs of ice. Heaps are 0.25 to 2.3 m high, and up to 1.3 m without air. There, ice goes off into space and leaves its dust behind | Water grows by 9% when it freezes (textbook value). All else is **invented** | Towns count on ice that climbs 2.2 m, also where no wind pushes it, so that they stand out against the plain. Cracks open and close every 24 s, far faster than any tide |
| Thickness of sea ice, `src/view/sea-ice.ts` | Grown until 567 W/m × ln(271 K / T) over the warmth from below is the thickness: kilometers on a world that is frozen all over, meters where currents bring 10 W/m² below it. Cracks reach the water below 20 to 60 m, and tides work at any ice from 0.1 to 2 m on | [Conductivity of ice][ice-conducts] (Klinger 1980); the balance is derived. The warmth of currents lies between those [measured on Earth][ice-from-below]. How deep cracks go is from memory | Only the picture uses it. It takes the mean temperature of the town, no snow on the ice, and an ice that lies still and does not flow. Two judged worlds get 12 and 11 km |

### Craters, in the picture only

`src/view/craters.ts` and `src/view/shaders/craters.ts`. The simulation doesn't know them. The picture's planet is much smaller than the real one, the Moon's by a factor of 67. Craters near a town have their true size in meters, and the largest have about their true share of the globe.

| What | Rule | How sure |
| --- | --- | --- |
| Depth | A new crater is 0.19 of its width deep, from rim to floor | Measured: [about 0.2 on the Moon][crater-depth] for craters below 15 km. Fresh ones below 400 m are shallower, [0.11 to 0.17][crater-small] (excerpts). We keep the larger value for all |
| Rim and wall | The rim stands up to 4% of the width above the plain. Walls rise by 31° | Measured rim, [3.6% of the width][crater-rim], quoted there from Pike 1977. The wall is the slope at which loose rock comes to rest, from memory |
| What is thrown out | Thins with the cube of the distance, and ends at 1.7 radii | [Measured][crater-ejecta] by McGetchin and others 1973, quoted there. That it ends so early is invented |
| Large craters | From a width of 1.8 km on, the depth grows only with width^0.3. A peak stands in the middle, and parts of the wall slide. The limit goes with 1/gravity | Measured: [15 km on the Moon][crater-depth], and a power of [0.30][crater-wide]. The 1.8 km are invented, as a middle between true meters and true share of the globe |
| Wear | The oldest keep a fifth of their depth, and their rim is ten times as round | Theoretical: slopes creep like heat spreads, as [on the lunar plains][crater-wear]. The numbers are invented |
| How many | Half as wide means four times as many. 90% of the places on the Moon are taken, 49% on Mars for large ones | Slope measured for old ground. Before the young wipe out the old, this is about 17% of the closest packing, by our own estimate. Studies find [1 to 10%][crater-count] on the Moon |
| Smallest | 0.1 m wide for each g/cm² of air above the ground: 2 m on Mars | Estimated. Studies give [0.5 to 6 m][crater-least] for stones on Mars (excerpt) |
| Sand and wind | Where air stops small ones, sand fills up to 55% of the depth | Invented |
| Light in a hole | Every place in a bowl gets light from its walls in the share 1 / (1 + width² / 4 depth²), and loses the same share of the sky | Derived for a part of a sphere, as in [Ingersoll and others 1992][crater-light] |
| Blocks | Around craters wider than 24 m, and fewer with age. The larger ones are 0.1 m × width^(2/3) wide, at most 4 m | Theoretical form, from memory (Moore 1971). How many is invented |
| Rays | The five largest that are younger than 9% of the life of a crater, only without air. Up to 16 radii long | Invented |

### Land, in the picture only

`src/view/terrain.ts`, `src/view/scree.ts`, and `src/view/shaders/cover.ts`. The simulation doesn't know any of it. [Decision 0019](decisions/0019-cover-over-relief.md) says how it fits together.

| What | Rule | How sure |
| --- | --- | --- |
| Heap below a wall | Up to 26% of the height of the wall, with a slope of 31° | Measured slope: heaps of broken rock approach [35°][scree] and are often less steep (excerpt). The height is invented |
| Apron in front of it | Ends after 1,500 m, and rises to 24% of the height of the wall. A wall of 300 m gives a mean slope of 2.7° | Fans of rivers have [1.5 to 25°][fan], steepest at the top (excerpt). Reach and height are invented |
| Where blocks stay | Up to a slope of 38° | Estimated: a little more than the 35° above, because the ground is only sampled every few meters |
| Sizes of blocks | At most 11 m wide. For half the width, there are about four times as many | Invented |
| Dust on a world without air | At least 6 m deep on level ground | Measured: [4 to 5 m in the maria of the Moon and 10 to 14 m in the highlands][regolith], quoted there from McKay and others 1991. A newer map has [4 and 6 m][regolith-new] (excerpts) |
| Loose ground elsewhere | About 1.9 m on level ground, less on swells, and more in hollows | Invented |
| Long dunes | Rows from east to west, 1.7 km apart and 45 to 110 m high, on plains where the wind lifts loose grains and the air has more than about 0.1 bar. Not where seas cover half of the planet, nor under snow | Measured on Titan: [about 100 m high][long-dunes], and [2.7 km apart on average][dune-rows], or 1 to 3 km in an older survey (excerpts). We keep the shorter distance, so that the small planet in the picture does not hide them. The limits of wind and air, and the use on other worlds, are invented. So is how much darker the sand is: up to half as bright where smog rains down grains, and a tenth darker elsewhere |
| Rise of the plain toward a wall | The foot of a wall stands at least 4.5% of its distance above the town | Invented, so that the small planet in the picture doesn't hide it |

### Places that the program proposes

`src/core/land/proposals.ts`, `outlook.ts`, and `why.ts`. [Decision 0086](decisions/0086-places-that-the-program-proposes.md) says why. Distances are those of the picture, whose planet is small.

| What | Rule | How sure |
| --- | --- | --- |
| Level enough for a town | At most 16 m between the lowest and the highest ground within 170 m | Invented, close to what `site.ts` puts up with |
| Water near | A sea within 450 m, frost on more than 40% of the ground, or at least 5% of ice in the ground | Invented |
| What an impact lays open | Rock from a depth of a tenth of the width of the crater | From memory, after Melosh 1989, for simple craters. For the widest it is too much |
| Sight | Haze leaves 5% of what lies one sight away. Land counts less the farther away it is | Derived from the haze of the picture. The weight is invented |
| A beautiful view | A sum of seven parts, listed in `bestOutlook` | Invented, and set by looking at pictures |
| Height of the star at noon | For the middle between summer and winter | Derived |
| Which three are shown | Farthest apart in sure power, warmth, and kind (`prospects.ts`) | The weights are invented |

### What stands in the wind, in the picture only

`src/view/settling.ts`, `src/view/ways.ts`, and `src/view/shaders/settled.ts`. The simulation doesn't know them. `Footing` in `src/core/planet/footing.ts` says how loose, wet, snowy, or frozen the ground is, and how far gusts exceed the wind that lifts sand.

| What | Rule | How sure |
| --- | --- | --- |
| Where sand lies | Before the wall in a crescent, behind it in two tails, and none along the front and the sides, where the wind digs | Measured on [boxes on a beach][drift-size] by Poppema and others 2021, and on [a cube of 1 m in snow][drift-cube] by Oikawa and others 1999 (excerpts) |
| Size of a drift | Its tails are 2.7 times (width² × height)^(1/3) long, up to 3.9 times without anybody who shovels. The width is the one across the wind | [Form measured][drift-size] on the same boxes: width counts more than height, and length hardly (excerpt). The factors are invented. The excerpts say that a pattern can be ten times as large as the building |
| Height | The tails reach a quarter to a third of the height of the wall, and 0.68 of it where nobody shovels. The hollow at the windward corners is a tenth of the height deep | Invented |
| Growth | Two thirds after 3 years where gusts just reach the wind that lifts sand, and faster in stronger wind | Invented. The boxes on the beach had their pattern after days, but in loose sand without people |
| No wind | Below a quarter of the wind that lifts sand, nothing drifts | Derived for calm and airless worlds, the quarter is invented |
| Heaped soil | People push soil up to 0.4 of the height of a wall against it, at most as steep as 44° | Invented. Dry sand comes to rest at [about 34°][repose], damp soil is steeper (excerpt) |
| A stone in the wind | A tail in its lee that is 4.6 times half its width long, and a hollow before it a seventh of its height deep | Form from memory, numbers invented |
| A stone without air | A low, hollow skirt, the same on all sides, up to 0.3 of its height. Its edges are ground down | Small impacts wear stones down evenly on the Moon, and what they lose lies around them, after [Ruesch and Wöhler 2021][fillets] (abstract). The height is invented |
| Ways | People choose a line that costs less where others have walked, down to 0.6 of the open ground | Theoretical form by [Helbing and others 1997][trails]. The numbers are invented |
| Depth of a way | Up to 3.5 times the depth of one step, at most 30 cm, and 12 cm where sand flies | Invented |
| How trodden a way is | Walks / (walks + 13), counted since the wind last wiped out prints, over at most 30 days. Ten walks a day lead from a house to the square | Invented |
| How wide a way is | Walkers spread to both sides by 0.38 m plus 0.13 m times the root of the traffic, at most 1.1 m, as a normal distribution. A rover leaves two ruts 1.9 m apart and presses as much as six walkers | Invented |
| How heavy things sink | Four times as deep as a boot in loose ground, at most 13 cm for the bank at the foot. The thing itself goes down by 0.6 of that, and by no more than 6% of its height | Invented. That feet press harder than boots is estimated |
| Windows and floors | What lies against a wall ends 0.4 m below every sill, 0.1 m where nobody lives any more, and rises from there by at most 0.8 m per meter. Inside, it stays 0.4 m below the floor | Invented |
| Rovers at a gate | One to three a day at halls and plants, so that their lines are deeper than prints | Invented |
| Once nobody comes any more | Single prints go with the next wind. Half of a way is gone after 30 times the life of a print, at least 4 years, and a bowl before a step in a third of that | Invented |
| Stones around the eye | Around a block, in patches where the wind has dug, and small ones around large ones. Between them lies none. A stone sits 0.12 to 0.3 of its size deep | Form from memory of deserts and beaches, numbers invented |
| Pebbles | None is wider than a hand. They lie around blocks, in scoured ground, and in beds that water has left on slopes, sunk by a third to two thirds | Same |
| Ripples | In pockets of loose sand, 10 to 15 times as long as high. Between the pockets the ground is flat | On Earth it is [15 to 20 times][ripple-index] (search excerpt, not opened). Ours are a little higher, or nobody would see them. The pockets are invented |
| Thin snow | It fills hollows up to one level. The troughs of the ripples fill first | Theoretical form, depth of the hollows invented |
| Foot of the soil heap | 0.15 of its height where the steep part ends, and it runs out over about half of that height | Form of old slopes from memory, numbers invented |
| Rock on open ground | Plates look out on up to 30% of the land where wind can lift grains, 9% where much sand moves, 14% where it rains, and nowhere without air | The causes are theoretical, the shares invented. Without air, impacts have ground rock to dust many meters deep |
| Width of a plate | About 3.4 m, and some have broken on into pieces of 1.2 m. They lie in sheets of 22 cm | Invented |
| Ridges of sand | Across the wind, on 20 to 32% of the land. As far apart as the smallest dune: about 53 grains, times the density of a grain over that of the air, within 2.4 and 9 m | The law is by [Claudin and Andreotti 2006][dune-law] (abstract), its factor from memory. On Mars, ridges are mostly [30 to 60 m apart][ridges] (search excerpt), so ours are the small ones |
| Nets over ice in the ground | 4.3 m wide, with troughs up to 17 cm deep. Only where water ice is near the surface and there are seasons | Measured on Mars by the Phoenix lander, after a [search excerpt][nets] about the landing site (not opened) |
| Tone of wet ground | Darkest where loose ground lies deep, because it holds the rain longer | Theoretical cause, amount invented |
| Craters of the size of a room | Radius 0.5 to 12 m, and shallow old ones of up to 27 m, twice as wide means a quarter as many. None below air of more than about 0.03 bar. Where wind blows, sand fills them | Theoretical form, numbers invented |
| Beds of rain on open land | 1.3 to 3.2 m wide and 24 cm deep, with gravel | Invented |
| Steepest ground with loose rock | 37°, a height of 0.75 of the distance | Estimated from the slope at which loose rock comes to rest, from memory |
| Water on the ground | It stands where the ground rises less than 3.5%, and up to 10% in ruts and prints. Steeper ground shows wet streaks | Invented |
| Where puddles lie | In few hollows of 40 to 70 m, most of them in the low parts of the land, and along ways. After rain they cover 2 to 4% of the ground | Invented |

### What disasters leave, in the picture only

`src/view/traces.ts`, `src/view/marks.ts`, and `src/view/graves.ts`. The day, the kind, and the building come from the log. No rule reads what they leave.

| What | Rule | How sure |
| --- | --- | --- |
| Crater of an impact | 7 to 13 m wide and a fifth as deep, at the wall of the building that was hit | A stone of some 10 to 40 kg does this on the Moon (from memory). Depth as for young craters above. Size and place are invented |
| Crack of a quake | 0.4 to 0.8 m wide, 0.7 m deep, and up to 26 m long on each side. One side sinks by 15 cm | Invented. The log only says which buildings a quake broke |
| Soot without air | Lies up to 12 m in front of every opening, black at the opening | Theoretical: the rooms are vented to end the fire, and nothing slows down what flies out. The distance is estimated |
| Soot in air | Lies up to 4 m in front of the openings. Smoke that rises along the wall is not drawn | Estimated |
| What people leave behind | One thing for each quake that cracked a wall, hunger, outbreak, flare that broke a machine, fire, great storm, strike, sudden death, burned store, and house whose people died. One to three of a kind stand at once, for 30 to 60 years, and props as long as their wall (`src/view/remains.ts`) | Day, kind, number of people, and building come from the log. What it is, how long it stays, and where at the building it stands are invented |
| How long a hollow lasts | It fills by half the growth of a drift, 3 cm a year in full rain, and 2 cm in snow | Invented |
| How long soot lasts | 0.1 mm of dust hides most of it, which takes three months where sand flies. Rain washes half of it off in a year, and snow covers half in half a year | Estimated thickness, invented rates |
| Without air | Everything stays | On the Moon, about 0.1 mm of dust settles in a century (from memory), so soot would grow paler toward the end of a run |
| Stones after a quake | An ordinary quake tilts a stone by about 2° under the gravity of Mars, and by more where things weigh less. No stone leans further than 11° | Invented |

### Sites and imagined planets

Outside, people need a pressure suit, a mask, or nothing (`planet/suit.ts`). A mask is enough between 0.5 and 4 bar, on Titan as in the clouds of Venus. The limits are theoretical and from memory: below, blood takes up too little oxygen, and above, breathing gets hard.

A site is on the ground, in the clouds, or on a sea without land. Clouds count as acid where carbon dioxide dominates and the ground is above 450 K; otherwise they are mild. Acid clouds make machines wear 1.5 times as fast, and mild ones 1.2 times; heat and cold add to that as on the ground. No settlement is possible above 420 K, on the ground or in the clouds. A floating site gets its water from droplets, and has hardly any where the planet has no clouds. It also feels a calm 1.5 m/s wind and never changes its height unless it falls.

On a locked planet, clouds gather below the star: the site at TRAPPIST-1e has about half of the mean cloud. The code credits a simplified Yang et al. 2013, which isn't in our research files. Panels there get 75 W/m², against 150 W/m² on Mars and 621 W/m² at the Venus site.

Titan is the coldest preset and the only one with smog, and nobody typed that in: `hazeOpticalDepth`, which stands for dust and mist, is 0. Its internal heat, clouds, and relief are estimates from memory.

Two presets are more imagined than measured:

- **TRAPPIST-1e:** mass, orbit, and star are [measured or derived][agol]. The air is invented. Webb [can't yet tell][jwst] whether there is any.
- **The starless planet:** it has 46 K at the surface and 0.05 bar of mostly hydrogen, above frozen nitrogen. [Stevenson's][stevenson] warm starless worlds need 100 to 10,000 bar, so its air and its mass are invented. Its internal heat fits the [Steppenwolf][steppenwolf] scaling for its mass and younger age.

`planet/generate.ts` first draws one of 14 kinds of world, such as a sea under a mild sky, a furnace below clouds, or bare rock kneaded by tides. One world in twelve is the moon of a giant instead. The kind only narrows the causes. Then come the star, light, mass, gases, water, and a site, each from the one before. A draw that turns into another kind is repeated. Chance alone made two of three planets thin, dry, and cold.

- **Dust:** the air holds dust where gusts, taken as three times the mean wind, push harder than about 1.8 Pa for each m/s² of gravity. Elsewhere it is clear. The threshold is our rounding of what lifts sand on Earth and Mars. Smog is never drawn, because it follows from the gases.
- **Drowned land:** a planet keeps dry land up to about 0.2% of water in its mass, whatever it weighs, as [Cowan and Abbot 2014][drowned] found for moving plates (excerpt). `planet/water.ts` turns that into one share from 0.1 to 0.3%, and the width is invented. Where an open sea leaves no land, the town stands on rafts. Of 1,000 drawn worlds, 138 have an open sea, and 38 of those have no land. Under ice it doesn't matter, because people can stand on it.
- **Lost seas:** a sea boils away above 1.06 times Earth's light, 0.92 times under a red star, and 1.6 times on a locked planet that clouds shade. The values are rounded from memory after Kopparapu et al. 2013 and Yang et al. 2013. A lost sea can leave oxygen behind.
- **Seas that boil:** `check.ts` refuses a sea whose steam would press harder than all the air (`steamBar` in `planet/water.ts`, after Buck 1996, from memory), and any sea above 390 K. The steam itself is not added to the air, so a sea at 90 °C still lies under a clear sky.
- **Air that fell out of the sky:** `planet/frost.ts` calls it liquid above the triple point of its gas. The picture and the colony still treat all of it as ice.
- **Tides:** where the kind asks for kneaded ground, the orbit is close and slightly out of round, and the heat follows from it. A neighbor then circles in step, at 3:2 or 2:1, because only that keeps an orbit out of round. Everywhere else, tides have rounded the orbit until at most 0.2 W/m² are left (invented).

`planet/check.ts` rejects draws that break a rule:

- Gas escape and the [cosmic shoreline][shoreline] decide which air survives. The shoreline constant is loose: 20, where an anchor at Mars gives 10.6.
- Tidal locking uses the [Gladman formula][locking] with typical values from memory.
- Relief is capped at 24 km times Earth's gravity over local gravity, and at 30 km. The inverse scaling is [theoretical][mountains]; the 24 km are ours.

The kinds, their weights, and the distributions of star types, masses, and air are invented for variety. They are not a census. Of 400 imagined worlds, 44% receive ships: half of those every 1.4 years or more often, and the rarest every 6 years. Where home circles is drawn, which is a story choice and not a claim about interstellar travel.

### Giants, moons, and neighbors

A world can be the moon of a giant, and it can have other planets of its star as neighbors. The formulas are in `planet/neighbors.ts` and `planet/orbits.ts`. Below 0.05 Jupiter masses there is no giant, and then nothing here changes a number.

| Subject | Relation | Label and source | Known misses |
|---|---|---|---|
| Day of a moon | Kepler's third law; the moon always shows its giant the same side, so its month is its day | Derived. Titan 382.7 h and Io 42.5 h come out right | The parameter for the day is set by the giant |
| Size of a giant | 1.045 (1 + (0.33/m)^1.75)^−0.33 Jupiter radii | Our fit: Jupiter 1.00, Saturn 0.81 (0.83), Neptune 0.36 (0.35), Uranus 0.33 (0.36) | No curve meets both Uranus and Neptune. Young, hot giants are larger |
| Heat from tides | (21/2) × 0.008 × G^1.5 M^2.5 R³ e² / a^7.5 over the surface, doubled where the rock is half melted | Theoretical form, from memory (Peale). The 0.008 and the doubling are chosen so that Io fits: 2.39 W/m² against [2.24 ± 0.45][io] | One rock for all. A sister moon that keeps the orbit out of round is assumed. TRAPPIST-1e gets 0.12 W/m²; a [study][trappist-tides] has 0.13 to 0.51 |
| Eclipse | The giant's shadow is a cylinder. Length and season follow from its size, the tilt, and the orbit; the light lost from where the giant stands in the sky | Derived. A test follows the sky for a year and gets the same within 0.1% of the light | No half shadow, and no light bent through the giant's air |
| Belts of rays | On open ground without air, 36,000 mSv a day at Io's distance, falling with distance in radii of the giant | A fit through Io, Europa, Ganymede, and Callisto, from popular pages only. **How it grows with the mass of the giant is invented:** m³ below one Jupiter, √m above | Real belts depend on what moons feed into them |
| Work under the belts | 4.8 hours a day outside, behind 10 g/cm² of a cab, and at most 50 mSv a year. What does not fit is not done, and a quarter of the work goes on by machine | The limit is that for workers on Earth, from memory. Hours, cab, and quarter are invented | Io, Europa, and Ganymede 25%, Callisto 100% |
| Magnetic fields | A field turns cosmic rays away below 14.9 GV × cos⁴(latitude) × strength; the giant's field helps. Air stops the slow ones anyway, so under one bar a field changes little | The limit is measured for Earth; the shape of the factor is ours. It gives low orbits near the equator about half the dose of steep ones, as reported | With Earth's field and no air: 35 mSv a year at the equator, 129 at 45°, 296 at 65° |
| Lights in the sky | They stand where field lines reach the edge of the field: 72° on Earth, 42° on a moon like Ganymede, which has its own small bubble inside the field of its giant | Derived for Earth. Seen at Ganymede at about 40 to 50° (from memory). The wind of a star is taken to grow with its surface, an estimate | Only the picture uses it |
| Color of a giant | From the temperature of its cloud tops: cream and brown with ammonia clouds near 120 K, white over gray-blue with water clouds near 240 K, clear dark blue from 360 K | The classes follow theory (Sudarsky), from memory. **The colors themselves and the pattern of the stripes are invented** | Only the picture uses it. No giant with water clouds has been seen up close |
| Falling stones | The giant pulls more stones in: 1 + 2 (v/12)², with v the speed of the moon in km/s | Derived; the 12 km/s are invented | 3.6 times as many at Europa |
| Limits, `check.ts` | A moon is lost beyond 0.49 of the giant's [Hill radius][hill], torn apart within the Roche distance, and has no solid ground above 3 W/m² of heat from tides | Theoretical; the 3 W/m² are invented | |

How near the giant stands decides fates. On an airless moon of Jupiter, with 80 people and ships, 9 of 24 colonies lived for 100 years at 9 radii and 20 of 24 at 20 radii, with nothing else changed.

**The preset Maren is imagined.** Its giant has 3 Jupiter masses and stands 11° wide in the sky, 21 times as wide as our Moon. It gives 1.20 W/m² of the 1.23 W/m² that come from below, a 60-hour day, an eclipse of up to 1.8 hours, and a tide of about 19 meters. Its air stops the belts completely. For its giant, the moon is twice as heavy as theory expects of all moons together, so it is possible but not likely.

**Its rock is molten two kilometers down,** if all the heat seeps up through solid rock (`planet/below.ts`: 1,300 K, 2.5 W/m/K). So one short well there gives about 250 kW, eight times as much as on Earth, and the landing names this as a reason. What follows from such a thin crust is not simulated. If lava carried all the heat instead, it would cover the moon with 7 to 8 mm a year. In flows about ten meters thick, that buries a given place with a chance of about 7% in a century. The more heat lava carries, the thicker and colder the crust between the vents gets, as on Io, so 2 km is the thinnest that it can be. The picture shows flows far from the town, and the rules never let one arrive.

Colonies alive after 100 years, with the ordinary crew and cargo, before giants and the shelter against rays existed and with them. The runs ended before the rules for the ground, smog, and kites were added, so they need a new count.

| World | Before | After | Same seeds |
| --- | --- | --- | --- |
| Mars | 25 of 37 (68%) | 26 of 37 (70%) | 5 ended differently |
| Venus | 28 of 41 (68%) | 25 of 41 (61%) | 7 ended differently |
| TRAPPIST-1e | 21 of 24 (88%) | 21 of 24 (88%) | None ended differently |
| Starless planet | 12 of 24 (50%) | 10 of 24 (42%) | 2 ended differently |
| Maren | – | 68 of 120 (57%) | 11 of 52 losses go back to a quake of the giant |

The heat of TRAPPIST-1e is now split: 0.04 W/m² of its own, which is invented, and 0.12 from tides. The starless planet has a quarter of Earth's field, because a full one, now that latitude counts, would have cut its dose to a third and made it a safe place.

## The colony

Systems are in `src/core/colony/systems`. What can be built, and its masses, labor, lifetimes, and failure rates, are data in `src/core/colony/content.ts`. Those structure values are invented engineering estimates unless this section names a source.

### Needs and supplies

| System and file | Numbers that matter most | Label and source |
|---|---|---|
| Air, `life-support.ts` | 0.84 kg of oxygen per person and day; 7 kWh and 1.125 kg of water per kilogram made | Theoretical: planning values of [0.82][oxygen] to [0.89 kg][simoc]. The energy is from memory; the physical floor is 5 kWh. The water ratio is derived. Where people can breathe the air outside, nobody makes oxygen: 0.16 to 0.4 bar of oxygen, less than 0.01 bar of carbon dioxide, less than 3.5 bar of nitrogen |
| | Crops return up to 75% of breathing, in proportion to the harvest | Invented |
| Leaks, `air.ts` | A new building loses 0.01% of its air a day, a worn-out one 3.5 times as much, times how much harder the rooms push out than the air outside pushes in, from 0.6 bar, and at least a tenth of that where the air outside is as dense or denser, times 1.2 to 0.4 with growing knowledge. A house holds 400 m³, a greenhouse 1,800 m³. Panels and turbines hold no air. Through a torn wall, air rushes out below 0.25 bar, and above 2 bar the air outside floods in and kills half as often, by its heat, its cold, or what it is made of | The rate is Theoretical: [the same as a study of closed habitats][leak], which puts the space station at 0.06 to 0.23 kg a day in quiet times. We read only an excerpt. Volumes and the effect of age are invented |
| Nitrogen, `nitrogen.ts` | Rooms hold 0.21 bar of oxygen and 0.39 bar of nitrogen. Each new room has to be filled, 180 kg for a house and 900 kg for a greenhouse with its beds. Besides leaks, airlocks lose 10 g per person and day, and the beds 2.4 g | The mix is close to [NASA's 0.56 bar with 34% oxygen][atmosphere]. Losses are invented; [one exit from the station costs about 1.6 kg of air][airlock]. Excerpts only |
| | A colony takes the cheapest source that its world offers. Oxygen plants press nitrogen out of the air outside, if one plant gets at least 1 kg a day and it costs less than digging, and never above 50 kWh per kilogram (Mars 4.2, Venus 0.9). Frozen nitrogen gives 0.25 kg for each kilogram of ice, but only on ground that is itself colder than 77 K, so that the frost lies where people live. Old ice below 150 K gives 8 g per kilogram, from 1% of ammonia. Bare rock gives nothing. Wherever the air outside has none, the first ship carries 2.5% of its cargo as a reserve, or 7% if no other ship will come | Derived from the planet's gases, pressure, and frost. Yields and the cost limit are invented, except the ammonia: [about 0.8% in comets][ammonia], excerpt only |
| | A council first counts every use of an airlock, which cuts leaks to 55% and costs work. Then it asks for nitrogen on ships, stops building houses, and closes rooms. A bold council lets the rooms fall to 55% of their nitrogen first, a careful one closes some as soon as they are no longer full | Invented. The 55% is what the council aims at, not a floor: it can close at most a quarter of the houses in a year, and keeps the beds that feed people, so the filling of a dying colony drifts well below it, down to 14% in the worst runs, and people burn |
| Fire, `fire.ts` | The usual mix has 35% oxygen, and at 80% of the nitrogen it has 40%. Below 37% this model has no great fires. At 50% oxygen, each building has a great fire 0.0016 times a year, and the rate grows with the square of the share above 37%. A fire can reach five more buildings | Invented, and optimistic below 37%: NASA plans for 34% in thin air and [tests materials up to 37%][oxygen-fire] (excerpt only), where things already catch fire sooner than on Earth. No limit for a whole town is known to us |
| Water, `life-support.ts` | 0.9 kg per person and day lost for good, 22 kg per greenhouse | Invented, and pessimistic: the space station [recovers 98%][water], which would lose less than 0.1 kg |
| | The plants work only as much as they have to, `pumps.ts`: what is used in a day, and a sixtieth of what the tanks lack (120 days of water, 90 of oxygen). Power goes by the kilogram, and poor ground takes more for each. Where the same plants win nitrogen out of ice, they dig for whichever asks for more. While the lamps are dark and the tanks hold more than 40 days, the plants win what is used in the day and leave the refill for later | Derived from the energy for a kilogram. The days are invented |
| Food, `life-support.ts` | 0.62 kg of dry food per person and day; a 600 m² greenhouse feeds 12 | Theoretical: [0.62 kg][food] and [about 50 m² per person][area] |
| | Food target of 110 to 410 days, depending on caution | Invented |
| Crop disease, `farm.ts` | 0.045 outbreaks a year at four greenhouses, taking 25% to 80% of the harvest for 80 to 210 days. For three years afterward, the same disease can return, 0.42 times a year where nobody knows better | Invented. No closed farm ran long enough to know |
| | In a large farm, up to 35% of new outbreaks are a gray mold or a root rot that no crop is safe from. It takes 35% to 52% of the first sowing, 70% to 92% of the next, and 25% to 50% of the one after that, with 280 to 440 days between sowings. The chance grows between 12 and 70 greenhouses, and none follows for 20 years | Theoretical in shape: [root rot swims from plant to plant wherever the beds share their water, and losses run from slight to total][root-rot] (excerpt only), and the [Irish potato blight took a third to a half of the first harvest, three quarters or more of the second, and came back after a better year][famine] (excerpt only). The numbers are invented |
| Power, `power.ts` | 1.7 kW per person; 80 kW of lamps per greenhouse; life support first, then farms, then industry | Living power is invented. The lamps match [0.2 kW/m² for 16 hours][lamps], an illustrative assumption |
| | Solar field: 2,000 m² at 24%. On Mars, 72 kW | Invented. On dry ground with air, output falls to 55% when no engineer is left to wipe off dust. Measured losses are [0.2% a sol][panel-dust]; here dust doesn't build up over time |
| | Batteries carry life support and farms through the night. Works run while there is power to spare, so nobody builds a bank for them | Invented |
| | Fuel burns with the work that a reactor does: what no other source covers, in power or in heat, and a tenth on standby. The emptiest reactors carry the town, and the others wait. A broken one burns nothing. Nothing but its fuel ends a reactor: wear of the machine itself is not modeled | Derived from the demand. The tenth is invented |
| | Reactor: 150 kW for 14 years at full power, about 80 kg of imports per kW, and 64 kg packed for the first ship | Optimistic: a study has [40 kW, 6.6 tonnes, and 8 years][reactor], or 165 kg per kW |
| | Battery bank: 1,000 kWh from 3.1 tonnes of parts | About 320 Wh/kg, twice the [150 to 200 Wh/kg][battery] of flown packs |
| | Heat well: 3.5 km deep, or less where the rock reaches 700 K before that, half the Carnot limit, at most 260 kW. A worn well falls to 30%, until it is drilled deeper | Derived form, invented size and cooling |
| | Wind turbine: 900 m² rotor, 33% efficient, 1.9 for gusts | Derived form, invented size |
| | High kite, `kites.ts`: a sail as large as the turbine's rotor, 33% efficient, at most 260 kW. 175 kW on Titan | Derived form, invented size, wear, and breakdowns. Kites are proposed for Titan by Hendrix and Yung 2017 (excerpt) |
| | Reactors also give off three times their power as heat, and pipes bring up to 85% of the warmth that houses need, `heat.ts` | [About a quarter of the heat becomes power][kilopower]. The 85% is invented |
| Lift, `lift.ts` | Each 58,000 m³ balloon lifts by the difference between the air and helium. With a little too much weight, a platform only sinks into denser air. Below 92% support, the crew makes it lighter, by a tonne at least: first with building material, then with scrap that no workshop can use within five years, then with what is broken, then with the rest of the scrap, and last with what works and is least missed. Below 80%, everyone dies | Derived lift, invented size and limits. Helium is free |
| Ships, `supply.ts` and `planet/orbits.ts` | They fly when home and the world stand right for half an ellipse, which is every 2.13 years for Mars and 1.60 for Venus. Nobody builds and loads one in less than 1.2 years, so to Saturn they take every second window. Where home and the world have nearly the same year, windows are decades apart; after 12 years a ship takes a slower way (invented). 100 tonnes for Mars. Ships keep to whole windows, 3% early to 5% late | Derived; it agrees with the [780-day cycle][synodic]. The 1.2 years are invented; the cargo is a [vendor claim][starship] |
| | A flight takes 259 days to Mars and 146 to Venus. A ship that has left lands, whatever happens at home | Derived. Orbits are circles, and nobody pays for a faster way |
| | 4.5% of landings fail; strong gravity cuts the landed share by exp(−(g − 3.7)/20). A moon without air loses more, because the ship has to brake in the pull of the giant: 0.47 is left at Europa and 0.56 at Callisto | Invented. The direction is physical. The brake follows from the rocket equation with 5 km/s of arrival and 8.8 km/s of exhaust |
| | Support at home drifts with morale. A cut skips whole windows, beginning with the first whose ship has not left, and 22% of cuts end the ships for good, but never the first one while support is above 0.3. Then one last ship still comes: the one that is on its way, or else one more | Invented |

The first ship is part of `foundColony`. Its stores aim at 640 days of food, 130 kg of water and 70 days of oxygen per person, 3 tonnes of parts plus 110 kg per person, and 420 kg of electronics plus 26 kg per person. All are invented. Reactors come along where the sun is weak, the night lasts more than 60 hours, or nothing else gives 25 kW a piece: 11 kW per person, or 17 where nothing else will ever make power. Who lands is [a setting](#who-lands). An overloaded ship carries less of each. Robots are said to have worked for two years, so the first buildings cost their machines plus only 8% of their local material, even on a floating site.

### Who lands

`ColonyParameters.party` in `settlers.ts` is a work crew or families. An experiment that says nothing means a crew. A new one gets families where no ship can ever come, and a crew elsewhere. [Decision 0075](decisions/0075-who-lands.md) has the reasons and the numbers.

| Party | Rule | Label and source |
|---|---|---|
| Work crew | 23 to 41 years old, without partners, children, or parents, with skills that vary around their training | Invented |
| Families | A third are children from 2 to under 16. There are 0.183 couples for each person, one person in 25 is 56 to 72 years old, and the rest are single and 20 to 45. Of 80 people, 27 are children and 3 are old | The shares follow the [Mimosa of 1865](https://en.wikipedia.org/wiki/Y_Wladfa), the [Mayflower of 1620](https://www.pilgrimhall.org/women-girls-on-the-mayflower/) (both excerpts only), and the [Donner party of 1846](https://pmc.ncbi.nlm.nih.gov/articles/PMC1022425). The Donner party had more children (46%) and more old people (6% over 54). We stay lower, because only grown-ups work and there is a town to build. The ages are invented |
| Households | At most three children, because a house has five beds, two to four years apart. One child in twelve has one parent aboard. An old person is the parent of a grown-up aboard | Invented |
| Trades | They go round among the grown-ups, so seven of them hold every one. People over 56 teach, heal, or grow | Invented |
| Small parties | Fewer than 12 people land as a work crew, whatever was wished | Measured with our rules: of 24 small parties in slow foundings on Maren, none of 6 people lived for five years, 4 to 7 of 8, 23 or 24 of 9, and all from 10 people on, in two sets of lucks. Two more leave room for other worlds, and that is invented |

**Families change three rules, and only for themselves.** A household moves out of the ship together, and whole households get a place before single people do, when the beds aboard are gone and on the first day in a finished town. A child goes with its parents, also into a house that is full. And the council wants its first clinic the more, the less time the ship's sick bay has left, up to twice as much. A work crew keeps the course that it always had.

### A founding that takes time

`foundColony` can begin in two ways. A finished founding is the one described above. In a gradual one (`Experiment.founding` is `'gradual'`), the same loop still plans the same town, but `founding.ts` packs it again: its parts and electronics lie in the hold, and people build it themselves. Only the trial colony begins like this for now. [Decision 0067](decisions/0067-a-founding-that-takes-time.md) has the reasons.

| Rule and file | Numbers that matter most | Label and source |
|---|---|---|
| What robots set up, `founding.ts` | All rafts or balloons, one water plant, one oxygen plant, and then generators in the order of the plan until life support is covered by day and night. On the ground, their worn-out foundry stands there as a ruin | Invented |
| Panels, `founding.ts` | From robots: the walls of the planned town and 40 tonnes more, but at most 241 tonnes. In the hold: 40% of the cargo that is not spoken for, as in a finished founding. For the trial, that is 199 tonnes, so its first town has 440 | Derived: one foundry at 330 kg a day for 730 days. The 330 kg are invented, see [Work and machines](#work-and-machines) |
| | The panels for the first foundry, and at sea for its raft, belong to nobody else. When what the council wants next would touch them, the foundry comes first, and only one is built at a time | Derived: without a foundry, there will never be another panel |
| | When people stood idle for want of panels in the last 90 days, the council wants one foundry more, with 2.5 times the usual weight | Invented. The foundry pays for its own panels in 50 days |
| Power of the ship, `home-ship.ts` | 1.7 kW for each bed, until the next ship is due, or for 14 years where none comes. The council never counts on it | Invented: living power and the life of a reactor are the same as in the town |
| Air aboard, `home-ship.ts` | Filters for 300 days and bed. They last longer the fewer people sleep there, and every night counts, also of those who come back. At zero, the beds are gone, and everybody finds a place in a house in the same step | Invented |
| | Half of the oxygen that people breathe aboard is won back | Theoretical, from memory: a reactor that makes water and methane out of carbon dioxide and hydrogen gives back about half, because the hydrogen in the methane is lost |
| Sick bay, `home-ship.ts` | Half of what a clinic with room for everybody does, for 730 days | Invented |
| Crates, `construction.ts` | 0.7 person-days for each tonne, out of the hold and to the site. At most 40 person-days in ten days, and at most a quarter of the free hands, empty the hold. Below 60 free person-days in ten days it is a smaller part, and below 20 nothing. On the first day, everybody carries until that is done | Invented. It is work that one can see, and never the reason for a delay. A handful of people starved when they carried and built at once |
| Weights of the council, `waiting.ts` | A wish weighs its usual weight times the lead divided by the days that the store lasts, from 0.3 to 1. Leads: food 300 days or the target, and the time that the free hands take for a house and a greenhouse; parts 6 years, electronics 8 years, panels for 8 houses | Invented |
| | A house weighs from 0.3 to 1.6 times as much: 60 days and the work on all missing houses, divided by the days for which the filters last. When the beds aboard are gone, it weighs as much more as there are people for each good bed, up to 1.6 times, and the council saves its panels for it | Invented |
| When the council meets, `planner.ts` | On the day of the landing, every 30 days, and as soon as 45 person-days lie idle. While people sleep aboard, it opens one site for every 90 person-days of ten days, and otherwise for every 45 | Invented |
| | No more oxygen plants than planned while there is air for 30 days | Invented |
| Nitrogen, `air.ts` | The plants also win what the next hall needs, within 60 days | Invented. A town with hardly any rooms loses hardly any air, so it would never win enough for the first ones |
| Beds, `homes.ts` | Five to a house while the ship has beds. Whoever worked longest on a house goes first, with partner and children, also from another house. When nobody aboard has worked there, it is whoever finds life in the ship hardest | Invented |
| | When the beds aboard are gone, five become up to eight, and then people sleep on the floor of the house with the fewest. Where no house has room for a couple, or for a family that is spread over houses, people without a family change places with them. Nobody is taken away from a partner or a parent beside them | Invented |
| Mood, `society.ts` | A bunk costs 0.06 of morale, and no home at all 0.12. A place on the floor costs 0.12 times the share of a house that has no bed | Invented |
| Leads, `roster.ts` | The builder who has led the fewest sites so far leads the next one, and stays there to the end | Invented |
| Couples, `population.ts` | A friend is 12 times as likely to be chosen as a stranger, and a housemate or somebody with whom one worked on a site for ten days 4 times. As many couples form as elsewhere | Invented |
| Illness, `health.ts` | For everybody who will die of an illness before old age, two or three fall seriously ill (2.5), and it is known after 20 to 50 days who lives. As many die as elsewhere. The sick do not build | Invented |
| Names, `population.ts` | Two living people never have the same full name. A newcomer gets a family name that few have | Invented |

**What comes of it in the trial,** 80 people on Maren without other ships, 24 rehearsals: 7 buildings after 90 days, 12 after half a year, 20 after 340 days, 30 after two years, and 39 after three, in the middle. Of these, 1, 4, 8, 12, and 16 are houses. The last night aboard is around day 450, because the filters are used up then, and 24 to 32 people move in with others. Up to 9 live in a house for 5, and everybody has a good bed again around day 1200. People run out of wall panels two or three times, and on about 29 of the first 1100 days there is no site at all.

**These numbers belong to work crews.** They and the table below were measured under rules 19, before families landed in the trial. [Decision 0075](decisions/0075-who-lands.md) has the numbers for families.

**What comes of it elsewhere.** `node tools/gate.ts --seeds 24 --century 8` counts the colonies that are alive, in a town that stood finished and in one that people build. Eight of the 24 were followed for a century. That shows large differences only, so read the last column as a hint.

| World | Alive after 5 years, finished / gradual | People then, in the middle | Alive after 30 years | After 100 years, of 8 | Deaths in the first three years, all 24 together |
|---|---|---|---|---|---|
| Trial | 24 / 24 | 104 / 95 | 24 / 24 | 8 / 8 | 24 / 23 |
| Mars | 23 / 22 | 49 / 30 | 21 / 22 | 7 / 7 | 28 / 28 |
| Venus | 24 / 24 | 41 / 28 | 17 / 17 | 4 / 4 | 5 / 5 |
| TRAPPIST-1e | 24 / 24 | 36 / 34 | 24 / 24 | 7 / 7 | 3 / 7 |
| Titan | 24 / 23 | 45 / 26 | 20 / 20 | 4 / 3 | 9 / 17 |
| Starless | 24 / 24 | 123 / 106 | 24 / 24 | 2 / 0 | 67 / 83 |
| Maren | 24 / 24 | 46 / 42 | 23 / 24 | 4 / 4 | 5 / 6 |
| Undine | 24 / 24 | 78 / 74 | 24 / 24 | 7 / 7 | 16 / 14 |

**When a world passes.** Compared with the finished town, at most five in a hundred colonies fewer live after five years. At most five more people die for every hundred who landed, and at most one colony in twenty loses twenty more in a hundred. The median town has half as many people after 5 years and seven tenths as many after 30. No town stands still for 200 days without a foundry, and nobody dies of thirst, bad air, cold, or hunger in the first 400 days unless the log explains it. All these limits are invented, and we chose them after we had seen the numbers. They would have caught the rule that starved the trial when 200 people landed.

**Mars failed with 24 seeds, and passed with 96.** Two colonies had lost many more people than their finished twins, and two others many fewer. On Mars, one storm over a town with solar power, or one door between two houses, kills a third of 24 people. With 96 seeds, 76 people died and not 68, which is 3.3 instead of 3.0 for every hundred who landed. With 96 seeds, the starless world loses 302 people instead of 269, and Titan 49 instead of 27. Titan is the one with the largest difference: 2.1 instead of 1.2 for every hundred.

**These deaths do not show that building is safe.** The ten people who die in an accident in the finished trial also die in the gradual one, on the same days. Illness kills 13 instead of 14, and mostly others, because it takes its own time in a gradual founding. Everybody has a luck of their own, and the risk of an accident depends on the trade, the skill, and the world. No rule says that a building site is more dangerous than a finished town, or that a cook who carries walls is in more danger than one who cooks. So the numbers only show what crowding, care, and shortages change. On the starless world that is the most: 100 people live in about 14 houses there after three years, and a lung fever that kills one or two in a finished town can kill 20.

**A crew of four starves.** They cannot finish one greenhouse before the food is gone, around day 670. With five or more, they live. In a finished town, four live as well. Above the clouds of Venus, 140 people are too many for either kind of founding: 11 of 12 finished towns are empty after five years, and 4 of 12 gradual ones.

**Who works where** (`roster.ts`) is worked out for both kinds of founding. The hands that `labor.ts` has left over are shared out by name: a site gets a builder as its lead, or a miner for a well, then whoever was there before, then the most skilled. Outside their trade, people do 55% as much. The days of all of them add up to what was spent. Where the town stood finished, no rule reads any of it.

### Work and machines

| System and file | Numbers that matter most | Label and source |
|---|---|---|
| Labor, `labor.ts` | 6.2 working days in ten; from age 16, with three quarters of their strength after 62 and a quarter of it after 72; 55% output outside one's trade | Invented. Work slows above 10 m/s². Low gravity has no effect here |
| Industry, `industry.ts` | Per day at full output: foundry 330 kg, workshop 22 kg, electronics works 1.5 kg | Invented. The foundry's 3.3 kWh/kg is near a [NASA sintering figure of 1.8 to 2.6][sintering] |
| | An isolated colony may build an electronics works from 30 people | Invented, and the most generous assumption of all. Real chips need a vast supply chain |
| Storms, `environment.ts` | On the ground, the pressure of gusts at 2.5 times the mean wind, relative to 1,000 Pa. A storm as strong as a hurricane makes turbines fail 13 times as often and accidents four times as likely | Derived pressure, invented effects |
| Wear, `maintenance.ts` | The colony plans for upkeep, repairs, and overhauls to use about 4.8% of a structure's parts a year on a mild world | Theoretical: [about 5% of dry mass][spares]. Here it applies only to parts, not to local material |
| | Dust, cold, heat, and temperature swings add wear; worn machines fail up to ten times as often | Invented |
| | Simple controls replace up to 75% of the chips as knowledge grows from 0.32 to 0.75 | Invented. It makes isolation much easier to survive |
| | Without electronics, a vital machine may be improvised: 2.5 times the parts, a 10% to 35% chance per step, slower work | Invented |
| | Each machine lasts 0.5 to 1.9 times its normal life, by luck; reactors don't vary, and a repair brings them no new fuel | Invented |
| | Broken or less vital structures yield 40% of their parts, less when worn. After 900 days a broken one is given up | Invented |
| Metal without rock, `metal.ts` | Where the nearest rock is out of reach, in clouds, on a deep shell of ice, or on a sea without land, there is no ore. 80% of a spare part is metal, and 40% once everything is known. Of a worn part, 70% to 95% of the metal comes back | Invented. At home, 18 of 60 metals come back to more than half ([UNEP 2011][recycling], read in an excerpt), and steel to 70% to 90% (from memory) |
| | The empty hull of the first ship adds 5% of its load in metal. A wreck is taken apart within 400 days and gives back 55% of its metal. Reactors stay | Invented |
| | A council that has no ore starts nothing new unless the stores could still keep up the town for 3 to 13 years, a careful one for longer. While ships come, it is one and a half years. For what is urgent, it is one year, or a third of one. While a ship is due, it waits for that ship. Without ships, it says that it stops building, and that is over only when the stores hold 1.6 times as much as it keeps back | Invented |
| Rafts, `afloat.ts`, `honeycomb.ts` | A raft is 48 m across and carries one to four things, counted in quarters of its deck. Its hull is cast out of the sea; 0.9 tonnes of joints come out of the store of parts. A workshop, foundry, clinic, or school goes to the raft with the fewest of these, so that no storm takes them all | Invented |
| | Waves tilt one raft against the next. Joints tire with the third power of that angle and the 3.5th of gravity; the second row gets less than a quarter of it, the third still less | The angle is our fit to a sum over the [spectrum of waves][waves] on rafts of this size. The rest is theoretical |
| | An ordinary storm on Undine blows at 19 m/s. It breaks a sound joint of the outer row in 1.4% of all cases and one that is worn out in 15%. A raft whose joint is already broken is lost in 59%. In the second row, it is about a fifth of the first two and half of the last | Invented |
| | Of the people who live on a raft, 12% drown when a storm takes it and 2% when it goes down in calm water | Invented |
| | A foundry at sea draws magnesium out of the water. That takes 3.6 times the power and gives a third as much | 35 kWh/kg from a modeled plant, read in an excerpt |
| Building, `construction.ts` | Spare hands finish projects; 160 (battery bank) to 2,600 (electronics works) person-days each | Invented |
| Planning, `planner.ts` | Every 30 days the council ranks needs by urgency, keeps reserves, and picks the cheapest power source. Dark weeks count for as much as they last, and in full from 120 days on. It plans 2% (careless) to 32% (careful) more air and water than people need, and 8% to 16% more power and food. One more oxygen plant stands ready for every 60 people. A careful one also adds power that runs through storms. Generators and workshops become urgent when the works stand still or parts run low, and when nothing gets built for years, the council spends more of its reserve | Invented. It follows no plan beyond the next shortage |
| Retreat, `retreat.ts` | When people fill less than 68% of the beds and engineers are short, surplus buildings close, and 45% of their parts are kept, less when worn. As many clinics, schools, and foundries stay as the council would want for so few people | Invented |
| Water deposit, `chronicle.ts` | 4,000 tonnes plus 90,000 times the ice share, then a new and costlier one: the work grows by 0.3 times the root of the number of fields used up. Poorer ground makes a plant win less for the same power. Where people dig for water, luck multiplies the effort by 0.65 to 1.6 for the whole run | Invented |

### People

| System and file | Numbers that matter most | Label and source |
|---|---|---|
| Death, `health.ts` | Risk grows by 8.6% per year of age and doubles about every eight years; care lowers it | Theoretical form (Gompertz), invented constants |
| Radiation, `health.ts`, `planet/rays.ts` | Two meters of soil on a wall of 10 g/cm² let 18% of cosmic rays through. Builders, miners, and engineers are outside for 20% of the time, everyone else for 3%, so the mean is 24% of the site's dose, 63 mSv a year on Mars. 5% cancer deaths per sievert, spread over the 50 years after age 28 | The law for soil is a theoretical form that meets the 1 to 1.6 m which studies of Mars ask for (excerpts). Soil and hours are invented. The risk is from memory. Every house has its soil from the first day; a town that floats has none |
| Flares, `environment.ts`, `planet/rays.ts` | A strong flare gives 1,500 mSv outside, without air or field, at Earth's distance, falling as 1/(1 + x/2)² with x g/cm² of cover. A field counts as the cover that stops the same protons. Under two meters of soil hardly anything is left. Whoever is outside gets 4% of the storm on the way home, and up to 12% near a star, where the warning is short. The chance of death reaches one half at 4 Sv in one flare. Currents also burn out machines with long cables | The range of protons is derived. The 1,500 are from memory and good to a factor of three. A warning of 60 minutes at Earth's distance is reported as 30 to 90; the way home of 30 minutes and the storm of six hours are invented |
| Accidents, `health.ts` | 0.11% a year, times trade, outside danger, storms, fatigue, and skill. As knowledge grows, accidents and leaks kill fewer people, down to 0.4 times as many | Invented, and about eight times [US mining at 0.014%][mining] before the multipliers |
| Outbreaks, `health.ts` | 0.045 a year at 30 people, more in crowds and after a ship; 20 to 70 days | Invented |
| Plagues, `health.ts` | From 150 people on, and fully at 1,200, one outbreak in seven is an illness that nobody here can fight. Within three years of a ship it is a germ from outside that nobody has met; otherwise it is an old illness that the last medicines no longer hold. It lasts 60 to 130 days and often kills a tenth to a third. A careful council slows it by up to a third. None follows for 25 years | Theoretical that a town of a few hundred is far too small to keep a crowd disease going by itself: on [Tristan da Cunha colds came with the ships][colds], and influenza found almost everyone after nine years without it (excerpts only). That a resistant germ fills that place is invented, and so are the numbers |
| Lost rows, `trouble.ts` | Where the air outside is thin or very dense, one house breakdown in four is a hole. In 6% of those, the door to the next house does not close, and the whole row loses its air. A row holds as many houses as the square root of their number, and up to half of its people die, fewer as knowledge grows | Derived length, as in a square town with as many rows as houses in a row; the rest is invented |
| Hunger, thirst, bad air, `life-support.ts` | A body goes without 40% of its food for a long time, growing thin and weak. Below that it starves, and the loss of strength goes with the square of what is missing: without any food at all, about two months; on two thirds of a ration, years. Each person has a fixed frailty, and the old and the small lose 1.4 times as fast. Thirst and bad air kill by chance, in proportion to what is missing | Invented in detail, but fitted to the [Minnesota experiment][starvation], where men lived 24 weeks on 1,570 kcal instead of 3,468 and their basal rate fell by about 40% (excerpt only) |
| Cold and heat, `life-support.ts` | Below 80% of life-support power, people share a few warm rooms and slowly weaken. Below 45%, they start to die. A mild climate softens both | Invented |
| Birth, `population.ts` | Partnered women from 20 to 43; more with ambition, morale, and room; less with hunger. Weak gravity, strong gravity, and radiation make pregnancies fail: 78% end well on Mars, 88% on the starless planet | Invented. Nobody knows the effect of weak gravity. The radiation is the 24% that reaches people behind their walls |
| Homes, `homes.ts` | Five beds a house, eight at worst. Partners and their children under 18 move as one household, and an old parent who landed with them does as well, while there are no more than five. People move to marry, to take an empty house from 21, out of a crowded one, or out of one that is gone or has been broken for 60 days, and go back when it works. A grown child without a house of its own gets a parent's | Invented |
| Friends, `ties.ts` | Everybody has room for one to five friends for life, on top of the family. They come from the same ship, the same house, the same work, childhood, or the one who taught the trade. Whoever has room finds one with a chance of 20% a quarter | Measured that people have [about five close ones][layers], and that adults in Honduran villages name [about 4.3 ties and 0.67 bad ones][villages]; that is our division of the totals. The chances are invented |
| Grief, `ties.ts` | A death takes 2.2 from the morale of all others together. A partner carries up to 0.55 of it, a child, parent, sibling, or friend 0.1 to 0.5, and everybody shares the rest. Somebody who goes home is missed half as much, by those who were close only. It fades to a third in 420 days | Measured that a friend's death is felt for [at least four years][friend]; the numbers are invented |
| Death after a loss, `ties.ts` | Natural death is 41% more likely for half a year after a partner's death, and 14% more after that. Whoever has nobody dies half as often again | Measured: [widows and widowers][widows], and [people with few ties][ties]. The second is a ratio of odds over many kinds of ties, used here as a ratio of risks |
| Quarrels, `ties.ts` | After one death in four, the closest blames somebody, if there is anybody to blame: a workmate, a medic, an engineer, the leader, or whoever let a rule go. They stop speaking. Friends of both may take a side. It ends with 1.2% a quarter, or with one half at a grave where both stand. It costs no work and causes no accident | Invented |
| Morale, `society.ts` | Rests near 0.68, lowered by shortages, grief, rationing, darkness, isolation, and by empty streets: 0.2 times the square of the share of people lost since the best of the last 20 years. Raised by family | Invented |
| Strikes, `society.ts` | From 30 people when morale is at most 0.36; half the work stops for 20 to 60 days. Then the next council gets 900 days | Invented |
| Leaving, `society.ts` | If a ship is due, a vote can pass when more than half of the grown-ups have a morale below 0.26; below 0.5 once half of the people are gone; or below 0.52 in a town of fewer than 150 whose spares have been short for 400 days. If the ship brings those spares, people vote again and may stay. Without a vote, up to 12 people take each ship. A family thinks of it when the lowest morale in it is below 0.38. That line moves by up to 0.1, up when their close ones go or have gone within four years, down when they stay | Invented. That people follow others who leave is measured among [Swedish emigrants][emigrants], without a number that fits here |
| Knowledge, `society.ts` | One number from 0 to 1. Experts and schools raise it toward what they can hold between them: 0.35 + 0.65 × (1 − exp(−experts / 24)). Above that, it fades by up to 4.5% a year of the difference | Theoretical. That small, cut-off groups lose crafts is an [idea from anthropology][tasmania] that others [dispute][vaesen]; the numbers are invented. Knowledge improves harvests, power, work, and repairs |
| Caution, `society.ts` | Disasters raise it; quiet years pull it back toward three quarters of the council's wish over about 11 years | Invented |
| Rules, `rules.ts` | See [below](#rules-that-blows-leave-behind) | Invented |
| The seat, `seat.ts` | From 12 people on, somebody leads from the first step: whoever has the strongest ties among those from 28 to 74, without a vote and without a change of course. Everybody weighs the one who leads, plus 0.35 for holding the seat, against whoever has helped or was right: a tie counts as much as it does elsewhere, a deed 1 for those whom it touched and 0.15 for all others, and it fades within three years. Once more than half of the grown-ups prefer somebody else, the seat changes hands | Invented, [with the reasons](decisions/0091-who-leads-and-who-disagrees.md) |
| Disputes, `wishes.ts`, `seat.ts` | Somebody asks the leader for something else than the town does. For **another building** when one is begun: over a dead or a sick one who was close, a machine that they had to repair, a shortage at home, a bed in the ship, or a house that is too full. For **one more** of what the council counts as enough, after the last or the last but one stood still, after a death, or after a year in the house of their parents. For **a rule** after a death that was not yet enough for one. For **their house to be repaired first** while something more vital is repaired. For **full meals for the children** under rations, and for **the ship home** below the morale that votes for it. Each log entry is a reason only once and for 400 days, and the town does not begin with the same wish again for a year, and later for three. At most one dispute in 110 days until the first vote, and one in 720 after that. If what they feared comes within 500 days, nobody builds against it, and the building could have stood by then, people remember both names. What is built does not change | Invented |
| Elections, `council.ts` | First in year 5, then every 7 years, after a leader's death, and after a strike; at least 12 people. Of the three whom most people look to, the one wins who fits the last years best. While food, air, water, or warmth is short, a deputy leads and the vote waits up to three years. The winner changes caution and ambition | Invented |

### Titan and its kites

On Titan the sun gives 0.4 W/m², the ground is cold, and hardly any wind blows near it. Reactors last 14 years and come only by ship. All other power hangs on kites, and so on a wind that is partly a guess. 24 colonies of 100 years, with the same seeds:

| Wind at 31 km (m/s) | 0, no kites | 5 | 7 | 10, the model | 13 | 17 |
|---|---|---|---|---|---|---|
| Power of one kite (kW) | 0 | 21 | 58 | 175 | 260, the largest | 260 |
| Colonies alive after 100 years | 0 | 0 | 14 | 16 | 17 | 17 |

Without kites the last one ends in year 77. So the question is only whether the wind blows harder than about 6 m/s. Of the 8 that end at 10 m/s, 5 go through failing kites, cold, or spares that run out, and 3 through a crop disease. The log says of the first kite that its wind is assumed.

What people notice there follows from general rules. `arrival.ts` says that a mask is enough, and that houses stand on legs where a warm floor would drive something out of the ground: methane, which boils at 116 K under that air, or frozen nitrogen. Ice alone carries a warm house. The ground below an insulated floor warms by about 22 K (derived). `polar-night.ts` tells of a night that lasts longer than one of our years, on Titan almost eight. `fuel.ts` warns two years before the last reactor goes dark where nothing can take over.

### Rules that blows leave behind

A blow that kills enough people within 500 days makes a rule. Every rule costs something each year and makes the same blow smaller. All numbers are invented.

| Rule | Made after | What it costs | What it saves |
|---|---|---|---|
| Second door | 3 deaths and 1% of the people, behind walls that lose their air | 3.65 days of work and 45 kg of parts a year for each house | No row is lost |
| Sealed store | 3 deaths and 1%, of hunger | 3% of the store spoils each year, about 5 days of food | 180 more days of food |
| Never alone | 3 deaths and 0.8%, in accidents | 7% of the work of builders, miners, and engineers | Half of the accidents |
| Distance | 3 deaths and 1.2%, in outbreaks | 1.5% of all work, and 4% more homes | Illness spreads half as fast |

A rule lasts while people remember why. Each grown-up who was there, and at least five years old, counts fully. A child of such a person counts 0.35. When the sum falls below half of the grown-ups, the council may drop the rule: up to 12% in each quarter of a year when it is bold, and less when it is careful. A new blow of the same kind refreshes the memory, so a rule that works too well is forgotten sooner. When the blow returns, the log names the year and the council that dropped the rule, and a hard blow brings it back.

`state.rules` keeps every rule, also the dropped ones, with `kind`, `since`, `until`, `event`, and `author`.

These two measurements are older than the present numbers for great crop failures, which take less and last longer now. In 140 runs of 100 years, blows made 155 rules, and 38 of them were dropped after 5 to 74 years, half of them within 43. Second doors came back 18 times. No sealed store was dropped, because the great crop failures came late.

The same blow was set on copies of 124 towns of more than 200 people, 60 to 90 years old, and on 191 young ones of about 110 people. Rows were tested only where the air outside kills, in 49 and 109 towns. A dropped rule protects as little as one that never was.

| Blow | Large and old, rule dropped | Large and old, rule kept | Young, rule kept |
|---|---|---|---|
| A row loses its air | 12.4 dead, 2.9% | 0.2 | 0.3 |
| A plague | 69 dead, 16% | 25, 5.6% | 6, 5.4% |
| A great crop failure | 135 dead, 33% | 0.2 | 1.5, 1.7% |
| Accidents in ten years | 3.3 dead | 1.7 | 1.0 |

These runs copied the state by hand and set the blow, the rule, and a full store. Without its rule, a small town loses a larger share to a lost row or a plague, and a large one to a failed harvest.

### What metal decides

Without ore, a town can only shrink its losses. The same worlds and seeds with the rules before and with metal, over 100 years:

| World | Pairs | Alive before | Alive after | People at the end, middle, before and after |
| --- | --- | --- | --- | --- |
| Venus | 12 | 7 | 7 | 831 and 400 |
| Titan | 12 | 7 | 6 | 604 and 671 |
| Imagined, in clouds or on ice, with ships | 18 | 10 | 9 | 644 and 307 |
| The same, without ships | 6 | 4 | 4 | 274 and 38 |
| 44 runs on 40 worlds with rock | 44 | same | same | No entry of the log and no person differs |

- **Without ships and without rock, a town shrinks but need not die.** Each round of use loses some metal, so four of six towns ended their century with 29 to 98 people and hardly any metal in store. Three of the four were still losing people.
- **It is the counting that saves many of them.** In 28 pairs of runs, 12 towns lived where the council held no metal back, and 19 where it did. None lived only without it. They had grown on parts that nobody could replace.
- **Parts need building material too.** The council never takes its last foundry apart for a workshop, because the workshop could then make nothing. It may take its last workshop apart for a pump. With a rule against that, ten towns of 12 people on Venus lived no longer, because nobody could mend that workshop anyway.
- On the ground of an ordinary world, the ledger is empty and changes nothing.
- The rows above are from rules 16. Since then, a sinking platform on Venus throws scrap away before what works. The same seven of 12 towns live, with 407 people at the end in the middle instead of 400. Titan was not measured again.

**How to ask the ledger.** Only `metal.ts` has numbers for metal. `hasOre(facts)` says whether there is rock in reach; `facts.farRock` says what lies above it and how deep, and is found in one place, `findFarRock` in `planet/water.ts`. A rule that uses up parts takes them with `move` and then calls `keepWorn(context, kilograms)`, so that their metal goes into `stocks.scrap`. A rule that makes parts asks `mostParts` and calls `makeParts`. `partsToSpare` is what the council may give away, and `metalCauses` is why there are no parts, if metal is the reason. For the picture, `Structure.clearedDay` is the day on which a wreck is gone, and `Sample.metalShare` the least metal so far as a share of what landed.

### What the sea decides

The preset Undine is a sea without land. All of it is invented. Water, power, and room come from the sea, and no iron does. Twelve seeds for each row, over 100 years. The row in bold was measured with rules 18, and all others with rules 17, before the halls stood apart:

| People and cargo at the landing | Alive | People at the end, middle | Alive if no wave ever worked a joint |
| --- | --- | --- | --- |
| 24, 600 tonnes | 11 | 52 | 12 |
| 40, 600 tonnes | 11 | 66 | 11 |
| **60, 600 tonnes, as the preset has it** | **11** | **57** | 12 |
| 80, 600 tonnes | 7 | 24 | 7 |
| 24, 240 tonnes | 0 | 0 | 0 |
| 40, 400 tonnes | 1 | 0 | not run |
| 60, 240 tonnes | 0 | 0 | not run |
| 80, 800 tonnes | 10 | 96 | not run |

- **Metal decides, and a small town needs more of it for each person.** The 24 people with 240 tonnes all die, in the middle after 58 years. Give the same towns 100 tonnes more of nothing but spare parts, and 7 of 12 live. With ten tonnes for each person, 0, 1, 8, and 10 of 12 towns lived as they grew from 24 to 80 people (rules 17), probably because each needs some machines whatever its size.
- **Not everything on one raft.** Until rules 18, the foundry, the clinic, and both workshops landed on one raft in every run. With the same seeds and the halls apart, 11 of 12 towns live instead of 8, and none lives only the old way. The direction fits the reason. The size is not known: of the four towns that did better, only two had lost such halls before.
- **Lost rafts are what a visitor can see, and their weight in the outcome is not proven.** In the 48 pairs with 600 tonnes (rules 17), 8 towns live only without waves and 4 only with them. That may be luck.
- **To be alive after 100 years is not to be safe.** Towns of 60 have used up their ship after 34 to 59 years. From then on, they live on worn parts and on houses that they take apart. Six towns of 60 people were run for 200 years. All were gone by year 140.
- **Of the 11 dead towns with 600 tonnes (rules 17), the trail of each leads to a lost raft or to spare parts that nobody could make,** and four of them pass a raft.

**How it is told.** The log names whatever goes down with a raft. A shortage at sea names the last loss that nobody made up for, even if the tanks lasted for years after it. On land, the log looks back three years.

### How an ending is explained

This changes no run. It decides only which cause the log names first, and what the report makes of it.

- `burden.ts` names the heaviest burden behind a shortage of parts or electronics, such as weak generators, strong gravity, or fast growth. Where a quarter of the people died or left within eight years, that comes first. Ships that no longer come count for twelve years, until one lands that left after the cut.
- Where the belts of a giant keep people inside, a shortage of parts or power names them. The log tells of the rays on the first day.
- The first storm, flare, or quake says what in nature brings it, and so do the first that does harm and the first great one. After that, the log says what the town has counted: "It is the third quake in a year." It never names a rate, because nobody there knows one ([decision 0074](decisions/0074-nobody-knows-the-end.md)).
- A storm is called great for its strength, from 1.4 on, and a quake violent from 2 on. How long a storm lasted is told when it is over. What a disease took of the crops is told when the new beds are planted.
- A quake names the giant, or the star, where more than half of the heat below comes from its tides.
- A parts shortage weighs its reasons in kilograms: the spares that the ships would have brought since they stopped, those that empty workshops did not make, and those that a power cut cost. The largest comes first. A power cut counts only after 90 days.
- A shortage that takes a fifth more of the need than on the day it began is told again, with the later blow as its reason, and whatever follows points to that line instead of the first one. When the blow passes, the trail goes back to the first line.
- Workshops that stand half empty for five hundred days become a line of their own, with how many people are past sixty-two and how many are children. A store of spares that has fallen for two years and holds less than two years of upkeep becomes a warning. Where reactors are the only power and no ship will bring fuel, the colony is told about four years before the last of it burns.
- A flare says that not everyone was fast enough only if someone died of it, and otherwise that everyone got below in time, or came back ill.
- A town that died out after most of its people had gone home says so in its headline.
- An empty food store names what took most of the harvest: a disease now or in the last 500 days, too few or worn greenhouses, too little power, or too few hands. Diseases and power cuts count in full only after 180 days, because a store that holds months empties slowly.
- A vote to go home says whether one ship is enough. It names a day first on which more than 6% of the people died.
- `report.ts` tells a wave of broken machines as one, says how long a shortage had lasted before it did harm, and how many died or how many ships it took after a vote. It names the greatest blow of a famine, with the number that the summary gives.
- A storm, flare, or illness of a kind that the colony had come through three times is called the last trouble on the trail, not the reason. The trail then goes on to the years without spares, or to how little of the power was left without the sun.

### How large towns end

Mars, Venus, TRAPPIST-1e, the starless planet, and 40 imagined planets, seeds 3 and 4, and crews of 24, 80, 200, and 300 with 11
tonnes of cargo a head, at least 260: 352 runs of 100 years. A large town is one that passed 200
people and grew by a quarter. "Before" is the same 352 runs with the version of the last batch. The
figures of earlier batches were measured with seeds 1 and 2, so they are not the same runs.

| | Before | Now |
|---|---|---|
| Large towns that ended or were abandoned | 73 of 224, 33% | 69 of 225, 31% |
| Of those, landed with 24 or 80 people | 8 of 67 | 8 of 67 |
| Colonies that never passed 200 people and ended | 99 of 110 | 101 of 109 |
| Presets with their ordinary cargo and crews of 24, 50, and 80, eight seeds | 37 of 96 | 36 of 96 |
| Of the large towns that ended, those whose first cause lies more than ten years before the last day | 34 of 73 | 28 of 69 |
| Of those, more than ten years before half of the people were gone | 7 of 73 | 7 of 69 |
| Of those, half of the people gone within two years of the last good year | 57 of 73 | 52 of 69 |

The first causes of the 69 are a crop disease in 13, one machine that broke in 13, a storm in 12, a
warning that the colony was given in 11 (empty workshops, thinning shelves, the last reactor fuel),
a shortage of spares in 9, something worn out in 4, an illness in 3, and one each in 4 more. No
first cause stands behind more than a fifth. How people die is less varied: hunger took the most in
41 of the 69, bad air in 13, and cold in 6.

**A town that loses its farm or its power falls within a year, and the model does not hide it.** The
trail now reaches years back, but the last part is short: half of the towns that ended lost half of
their people within half a year of their last good year. Where a dust storm takes the only power, or
a disease the whole harvest, there is no slower path: people die of cold or hunger in weeks. Hunger
itself is slower than it was, because a body can go without 40% of its food, so a town that keeps
part of its harvest now shrinks and lives on instead of dying. The runs in which that happens show
up as towns that are alive at year 100 with a third of their people.

Historical settlements such as [Jamestown][jamestown] failed through a similar mix of late ships,
hunger, and disease. No number here was fitted to them.

### What there is to hear

Sound changes nothing in a colony. It follows from the same facts, in `src/sound/`. Levels of machines and people are estimates, and how loud a scene is played is a choice. Papers were read in search excerpts.

| What                                        | Model                                                                                                                                | How sure                |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| Speed of sound                              | From the gas, its warmth, and how many vibrations keep up. On Mars 233 m/s for low tones and 238 m/s for high ones                   | derived                 |
| The same on Mars, by Perseverance           | About 240 and 250 m/s, with the step near 240 Hz ([Maurice and others 2022][mars-sound])                                             | measured                |
| Tones that air swallows                     | Friction, and vibrations that lag behind. The step on Mars is set to 240 Hz                                                          | theoretical, one fitted |
| High tones on Mars                          | 41 dB lost at 8 kHz over 8 m, spreading included. Measured: about 40 dB ([Physics Today][mars-tones])                                | derived, compared       |
| A wall that shakes in thin air              | Its sound falls with density times speed of sound: 41 dB weaker on Mars than on Earth. A source of equal power is 21 dB weaker       | derived                 |
| Wind at an ear                              | Pressure goes with density and the square of the speed ([Stott and others 2023][mars-wind]), 55 dB in 5 m/s on Earth                 | theoretical, fitted     |
| Spectrum of wind                            | Power falls with the 5/3 power of the frequency, as in whirling air                                                                  | theoretical             |
| Ropes that sing                             | 0.2 times wind over width in hertz, power with the sixth power of the wind. None below a Reynolds number of about 50. Level from Curle's formula, 64 dB for 3 m of rope in 10 m/s | theoretical |
| Grains that tick                            | Where wind throws them. Once they fly, weaker wind is enough, far weaker on Mars (Kok 2010, from memory)                             | derived, level invented |
| Breaking waves                              | Level with the height of the wave. Flat from 100 to 1,600 Hz, then 5 to 6 dB less per octave ([surf in Nova Scotia][surf-sound])     | measured shape          |
| Rain                                        | Level and pitch from the speed and size of its drops                                                                                 | derived, level estimate |
| Through the ground                          | Mostly low tones, weaker by 0.35 dB on each meter of soil and 0.05 dB on a deck                                                        | invented                |
| In a suit                                   | Its fan and pump, and what comes through hard parts, as astronauts tell ([Reisman][suit-one], [Jones][suit-two])                     | reported                |
| What an ear finds in noise                  | Only noise in the same third of an octave hides a sound. A settled ear finds people up to 18 dB below it, and one on its way 6 dB     | from memory, estimate   |
| Gusts | Stronger where day and night differ more: 0.35 of Earth's without a day, 2.2 of them on Mars | invented size |
| Cloth over a town in the air | Snaps with the pressure of the wind, more often in a stronger one | level estimate |
| A mask | Takes 6 dB from a voice, and most above 1,800 Hz. Nobody is heard through a helmet | estimate |
| A door in the wind                          | Its push on a leaf of 2 m² adds to the 10 J of an arm                                                                                | derived, estimates      |
| An open door                                | 16 dB more of what its room holds                                                                     | estimate                |
| Steps                                       | 1.8 in a second on Earth, with the fourth root of gravity                                                                            | estimate                |
| A storm on its way                          | The roar of its full wind, from up to 2.5 km upwind, without the tones that the air swallows                                         | level estimate          |
| How loud a quiet world is played            | Almost as loud as others, down to 24 dB. Below that, 0.9 dB less for each decibel                                                    | invented                |

Titan has the best air for sound of all worlds here, as [Petculescu and Lueptow 2007][titan-sound] found for real ones. Its wind blows at 0.6 m/s, and the sound of that is too deep to hear.

## What the model leaves out

We checked each item against the code.

- **The planet doesn't answer.** A colony can't change the air, water, or climate. The weather is storms, a slow dust drift, and a slow temperature drift. There is no rain, snow, changing wind, or volcano. The tide of a giant moves no water.
- **A town at sea never drifts.** On a deep sea no anchor holds, and where the star never sets, a town that loses its engines would leave the light. The waves come from one wind that never turns, and no current carries anyone.
- **One settlement, in one place.** It never moves, splits, or meets another. Quarters that shut their gates and leave were built and [taken out again](decisions/0013-no-quarters-that-split.md). There are no trips, vehicles, trade, or migration between worlds. Ships are deliveries.
- **Air outside is all or nothing.** A planet either has air that people can breathe or it does not; nothing lies between. Carbon dioxide buildup is missing, and so are fires in ordinary air. All rooms share one mix. The weight of nitrogen doesn't pull on a floating site, and nobody bakes nitrogen out of rock.
- **Friends and grudges end no colony.** They decide who mourns, who goes home, and who stays. They don't slow work or repairs: that was [tried and left out](decisions/0024-friends-and-grief.md). Nobody becomes a friend by character, and nobody quarrels over anything but a death.
- **Disease isn't an epidemic model.** During an outbreak, everyone who has not had it has the same chance in each step. Nobody infects anyone. Nobody catches it twice while it goes around, but the next time everybody can.
- **Children eat like adults.** Only their trades and their hours differ. That is hard on a small party with families.
- **Nobody mourns a grandparent more than a neighbor.** A grandchild and a grandparent have no tie of their own.
- **No genetics.** Parents, children, and siblings don't become couples, but inbreeding has no cost. This hides a known limit on small populations.
- **Hardly any politics.** Elections change two numbers, caution and ambition, and a council can drop a rule. There are no parties, laws, money, crime, or war in the colony. A war at home is only a reason for fewer ships.
- **No mental illness, disability, or maternal death.** Morale stands in for the mind.
- **Radiation sickness comes only from flares,** and only as sudden death or lost health. It has no course or treatment.
- **No robots that work.** They appear only in the story of the landing, in its first drill holes, and in the worn-out foundry that they leave in [a founding that takes time](#a-founding-that-takes-time).
- **A building site is no more dangerous than a finished town.** Accidents depend on the trade, the skill, and the world, and not on who carries walls or stands on a scaffold.
- **Technology is one number.** Nobody discovers a new kind of machine.
- **Panels ignore the star's color.** Crops do get less usable light from a red star.
- **People are always individuals.** Large populations aren't grouped, which costs time in big colonies.

## How to change a rule

1. **Find it.** Planet relations are in `src/core/planet/physics.ts`, structure data in `src/core/colony/content.ts`, and behavior in one file per system. For something new, see [Adding something](architecture.md#adding-something).
2. **Change it.** Name the source in a comment, or say that the number is invented. A machine in the cloud may reach no web pages. Then say that a number comes from an excerpt or from memory, and never write a link that you have not seen. Use the functions in `src/core/math.ts`; a lint rule bans the engine's own. Change stocks with `move`, and give every event a cause.
3. **Test it.** Run `npm test`. Add the case that showed the problem to `rules.test.ts`, or a file of its own for a new subject.
4. **Compare many runs** before and after, with the same seeds.
5. **Update this document.** Raise `RULES_VERSION` in `engine.ts`, now 22, if old experiments no longer replay. Then the shared colony needs a way over: add an entry to `UPGRADES` in `upgrade.ts` that gives new parts of the state a value, commit that, and then run `node tools/shared.ts fixture`. It stores a colony of the new rules under the name of the commit that made it. Never make an old one again with newer code.

| Test in `test/core` | What it guards |
|---|---|
| `planet.test.ts` | Mars, Venus, TRAPPIST-1e, and Earth against published values; the Venusian day; light through dust and cloud; consistent imagined planets |
| `planet-waves.test.ts` | Waves against Earth's laws, half and full gravity, thin air, and short ways over water |
| `smog.test.ts` | Titan against Huygens; where smog forms and where it does not; Pluto, the Moon, Mercury, and Europa; the warmth in the clouds of Venus; the wind that kites reach |
| `titan.test.ts` | Legs, kites, warmth from reactors, the long night, and the warning before the last reactor goes dark |
| `seasons.test.ts` | Yearly means, tilt, stretched orbits, and polar night |
| `gradual.test.ts` | A founding that takes time: the same cargo, at most the panels of one foundry, every free day spent or idle, nothing dated after its step, who moves out first, names that change no number, and the same colony from a checkpoint |
| `first-town.test.ts` | What went wrong in a gradual founding once: panels for the first foundry, a bed for everybody when the ship closes, a handful of people who starve, houses before schools, and people whom one can tell apart |
| `sites.test.ts`, `under-way.test.ts` | Who built what: names and days that add up to the work, and a page that shows the running step without telling what comes |
| `colony.test.ts` | Same seed, same result; balanced books; no electronics or reactors from nothing; causes; every person accounted for; what each system may read and write |
| `structures.test.ts` | That every kind of structure is wanted somewhere, draws its power, and does something |
| `events.test.ts` | That a visitor can take away what chance brings, and that great blows have a name |
| `record.test.ts` | That what is written down for the picture is true and changes no run |
| `rules.test.ts` | Rules that once went wrong, launch windows, elections, retreat, and different people on each planet |
| `blows.test.ts` | Rules after blows: who makes them, what they cost and save, and when they are forgotten |
| `metal.test.ts` | Where rock is out of reach, that metal never grows without ships, that no wreck lies there for long, and that people are told before parts run out |
| `afloat.test.ts` | Waves at the joints; that everything has its place on a raft for as long as it floats; that a storm takes only what was broken; that the end of a dead town leads to a raft or to the metal |
| `honeycomb.test.ts` | Rows, neighbors, and free places among the rafts |
| `settlers.test.ts` | Who lands: shares, ages, ties that hold in both directions, trades, links, and parties of 4 and 300 |
| `what-the-log-knows.test.ts`, `blow-record.test.ts` | That no line tells what nobody can know yet, and that the record keeps what the log leaves out |
| `homes.test.ts` | Who moves, who inherits a house, and who waits for one |
| `seat.test.ts` | Who is asked to lead and why, that one mistake is forgiven and two are not, that a helper can rise, and that every dispute names both and leads back to what happened |
| `ties.test.ts` | Whom a death falls on, who is left alone, who goes along on a ship, and that ties hold in both directions on every past day |
| `partners.test.ts` | That a partnership stays on record after a death |
| `report.test.ts` | The words of the trail: waves, long shortages, deaths before a ship, power behind dust |
| `neighbors.test.ts` | Tides against Io and Europa, months, windows for ships, eclipses against a sky watched for a year, fields, belts, and what a giant leaves unchanged |
| `shared.test.ts` | The shared colony: its calendar, a stored state that goes on as if nothing had stopped it, a past that no other rules can change, and a rising version whenever a colony lives in another way |
| `shared-store.test.ts` | Which code may store it and when, and that files are only added |
| `moons.test.ts` | Colonies under a giant: rays told before they are blamed, quakes traced to the giant, ships that brake, and 400 drawn worlds |
| `ships.test.ts` | That a cut never calls back a ship that has left |
| `rays.test.ts` | One shelter for steady rays and flares, and who is hurt |
| `water.test.ts` | When a sea drowns all land, and how many drawn worlds it drowns |
| `below.test.ts` | How deep the rock is molten, where ice turns to water first, and what a well gains from it |
| `summary.test.ts` | That summaries and notes of 500 worlds agree with their numbers: fallen air, the color of the star, winters, and seas that boil |
| `changes.test.ts` | Changes to a planet in a link |
| `nitrogen.test.ts` | Where nitrogen comes from, the leak against the space station, warnings before the shortage, what a council closes, and fires |
| `math.test.ts` | Accuracy and exact bits of the math; the random numbers |

The tests don't check whether the invented numbers are plausible. Many runs help with that:

```bash
node tools/sweep.ts --presets --random 60 --seeds 20 --years 100 --name before
```

The table shows, for each planet, how many colonies survive, their size, their causes of death, what they build, and the roots of their endings. The saved file also has `fallDays`, the length of the final decline. All runs are saved in `output/before.json`. Use `--threads` to limit the load, and `--crew`, `--cargoTonnes`, `--caution`, `--ambition`, or `--training` to change the start. Look for one cause that ends most colonies, for planets that all fail alike, and for long quiet stretches. Trace the cause to a rule and change the rule, not the outcome.

[ice-conducts]: https://arxiv.org/pdf/2101.04211
[ice-from-below]: https://resolve.cambridge.org/core/journals/annals-of-glaciology/article/oceanic-heat-flux-as-a-component-of-the-heat-budget-of-sea-ice/E9C4B7388BE7D9407C7D2815287C139D
[mars]: https://nssdc.gsfc.nasa.gov/planetary/factsheet/marsfact.html
[venus]: https://nssdc.gsfc.nasa.gov/planetary/factsheet/venusfact.html
[venus-wiki]: https://en.wikipedia.org/wiki/Venus
[mars-temperature]: https://www.ebsco.com/research-starters/earth-and-atmospheric-sciences/marss-atmosphere/
[venus-temperature]: https://lco.global/spacebook/solar-system/venus/
[venera]: https://en.wikipedia.org/wiki/Venera_4
[huygens-air]: https://doi.org/10.1038/nature04314
[huygens-light]: https://hal-insu.archives-ouvertes.fr/insu-00356824
[smog-early]: https://doi.org/10.1073/pnas.0608561103
[smog-early-cool]: https://arxiv.org/abs/1610.04515
[smog-cools]: https://ntrs.nasa.gov/citations/19920059300
[pluto-haze]: https://arxiv.org/abs/1702.07771
[pluto-air]: https://arxiv.org/abs/1704.01511
[kilopower]: https://ntrs.nasa.gov/citations/20180004431
[vega]: https://www.osti.gov/etdeweb/biblio/5086756
[dose]: https://www.michaeleisen.org/blog/wp-content/uploads/2013/12/Science-2013-Hassler-science.1244797.pdf
[swri]: https://www.swri.org/newsroom/press-releases/swri-scientists-publish-first-radiation-measurements-the-surface-of-mars
[cruise]: https://www.scientificamerican.com/article/radiation-on-mars-managea/
[mars-storm]: https://arxiv.org/pdf/2008.01968
[eker]: https://arxiv.org/pdf/1807.02568
[mars-storm-peak]: https://arxiv.org/pdf/1907.08187
[star-radius]: https://jila.colorado.edu/~ajsh/courses/astr1120_03/text/chapter5/l5S1.htm
[zeng]: https://ui.adsabs.harvard.edu/abs/2016ApJ...819..127Z/abstract
[stevenson]: https://www.nature.com/articles/21811
[steppenwolf]: https://arxiv.org/pdf/1102.1108
[james]: https://agupubs.onlinelibrary.wiley.com/doi/full/10.1002/2016JE005034
[rayleigh]: https://openlab.citytech.cuny.edu/remote_sensing/files/2011/07/Rayleigh-Optical-Depth-Comp-from-various-sources.pdf
[cross-sections]: https://cefrc.princeton.edu/document/38
[trappist]: https://en.wikipedia.org/wiki/TRAPPIST-1
[agol]: https://arxiv.org/pdf/2010.01074
[jwst]: https://arxiv.org/pdf/2509.05414
[gradient]: https://glossary.slb.com/terms/g/geothermal_gradient
[rodwell]: https://strathprints.strath.ac.uk/94675/13/Inglezakis-ASR-2025-Martian-aqua-occurrence-of-water-and-appraisal-of-acquisition-technologies.pdf
[ice-one]: https://www.lpi.usra.edu/meetings/LEA/whitepapers/Nozette_polar_strategy_FINAL.pdf
[shoreline]: https://arxiv.org/pdf/1702.03386
[io]: https://arxiv.org/abs/2310.12382
[trappist-tides]: https://arxiv.org/abs/2601.03408
[hill]: https://arxiv.org/abs/1007.4500
[drowned]: https://arxiv.org/abs/1401.0720
[locking]: https://www.wikiwand.com/en/Tidal_locking
[mountains]: https://arxiv.org/pdf/1511.04297
[oxygen]: https://www.frontiersin.org/journals/space-technologies/articles/10.3389/frspt.2024.1461389/full
[simoc]: https://github.com/overthesun/simoc/blob/master/data_files/agent_desc.json
[water]: https://www.nasa.gov/missions/station/iss-research/nasa-achieves-water-recovery-milestone-on-international-space-station
[food]: https://spacearchitect.org/pubs/NASA-CR-2004-208941.pdf
[area]: https://ntrs.nasa.gov/api/citations/20200002230/downloads/20200002230.pdf
[lamps]: https://arxiv.org/pdf/2610.00167
[leak]: https://arxiv.org/pdf/2610.00167
[atmosphere]: https://ntrs.nasa.gov/citations/20080012607
[airlock]: https://ntrs.nasa.gov/citations/20110012997
[ammonia]: https://arxiv.org/pdf/1908.04046
[oxygen-fire]: https://ntrs.nasa.gov/citations/20260003042
[panel-dust]: https://www.sciencedirect.com/science/article/pii/S0032063321001768
[recycling]: https://resourcepanel.org/reports/recycling-rates-metals
[reactor]: https://ntrs.nasa.gov/api/citations/20230006731/downloads/NETS%202023%20FSP%20Presentation%20FINAL.pdf
[battery]: https://ntrs.nasa.gov/api/citations/20130013133/downloads/20130013133.pdf
[synodic]: http://www.heavens-above.com/mars.aspx
[starship]: https://www.nature.com/articles/s41598-024-54012-0
[sintering]: https://ntrs.nasa.gov/api/citations/20230014145/downloads/MST%20Invited091923.pdf
[spares]: https://dspace.mit.edu/bitstream/handle/1721.1/122499/1121186424-MIT.pdf
[limit]: https://www.nationalacademies.org/news/2021/06/nasa-should-update-astronaut-radiation-exposure-limits-improve-communication-of-cancer-risks
[mining]: https://www.bls.gov/opub/ted/2023/mining-fatalities-rose-21-8-percent-from-2020-to-2021.htm
[root-rot]: https://www.scielo.br/j/sp/a/cGCh3FGRRzGLVFJf577mypy/
[famine]: https://pmc.ncbi.nlm.nih.gov/articles/PMC6735970/
[starvation]: https://www.fao.org/3/m2758e/m2758e00.htm
[colds]: https://pmc.ncbi.nlm.nih.gov/articles/PMC2130434/
[jamestown]: https://en.wikipedia.org/wiki/Starving_Time
[tasmania]: https://henrich.fas.harvard.edu/resource/pdf-69
[vaesen]: https://pmc.ncbi.nlm.nih.gov/articles/PMC3404092
[waves]: https://geo.libretexts.org/Bookshelves/Oceanography/Introduction_to_Physical_Oceanography_(Stewart)
[titan-waves]: https://news.mit.edu/2026/waves-hit-different-on-other-planets-0416
[crater-depth]: https://ntrs.nasa.gov/citations/19780057837
[crater-rim]: https://arxiv.org/pdf/2203.07476
[crater-wide]: https://arxiv.org/pdf/1906.08826
[crater-small]: https://experts.arizona.edu/en/publications/relative-depths-of-simple-craters-and-the-nature-of-the-lunar-reg-2/
[crater-ejecta]: https://arxiv.org/pdf/1902.07746
[crater-wear]: https://ui.adsabs.harvard.edu/abs/2014JGRE..119.2255F
[crater-count]: https://arxiv.org/pdf/1902.07746
[crater-least]: https://repository.arizona.edu/handle/10150/655706
[long-dunes]: https://pirlwww.lpl.arizona.edu/~jani/radebaugh-titandunes-aeolian13.pdf
[dune-rows]: https://pirlwww.lpl.arizona.edu/~jani/savage-dunepatternanalysis-icarus14.pdf
[scree]: https://en.wikipedia.org/wiki/Scree
[fan]: https://en.wikipedia.org/wiki/Alluvial_fan
[regolith]: https://dx.doi.org/10.1007/978-3-319-05546-6_42-1
[regolith-new]: https://www.brown.edu/news/2026-07-14/moon-regolith
[crater-light]: https://authors.library.caltech.edu/35838
[drift-size]: https://doi.org/10.1016/j.coastaleng.2021.103866
[drift-cube]: https://www.jstage.jst.go.jp/article/jsse1986/15/4/15_4_283/_article/-char/en
[trails]: https://doi.org/10.1038/40353
[ripple-index]: https://personal.math.ubc.ca/~njb/Research/ripples.pdf
[dune-law]: https://arxiv.org/abs/cond-mat/0603656
[ridges]: https://hirise.lpl.arizona.edu/ESP_038227_2020
[nets]: https://hirise.lpl.arizona.edu/PSP_008301_2480
[repose]: https://en.wikipedia.org/wiki/Angle_of_repose
[fillets]: https://arxiv.org/abs/2109.00052
[layers]: https://pmc.ncbi.nlm.nih.gov/articles/PMC11918532/
[villages]: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7340493/
[friend]: https://pmc.ncbi.nlm.nih.gov/articles/PMC6448887
[widows]: https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3157386/
[ties]: https://pmc.ncbi.nlm.nih.gov/articles/PMC2910600
[emigrants]: https://ideas.repec.org/a/taf/rpstxx/v74y2020i1p103-118.html
[mars-sound]: https://doi.org/10.1038/s41586-022-04679-0
[mars-tones]: https://physicstoday.aip.org/news/listening-to-the-martian-soundscape
[mars-wind]: https://doi.org/10.1029/2022JE007547
[surf-sound]: https://jcaa.caa-aca.ca
[suit-one]: https://www.forbes.com/sites/quora/2017/04/14/what-sounds-do-astronauts-hear-during-a-spacewalk/
[suit-two]: https://astronauttomjones.com/2011/06/23/the-sound-of-a-spacewalk/
[titan-sound]: https://www.sciencenews.org/article/music-alien-ears
