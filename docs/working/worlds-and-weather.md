# Worlds and their weather

A proposal of 27 December 2026. **Nothing here is decided or built.** It waits for [Eren](agreed.md#waits-for-eren). It answers what Eren asked that day: how the worlds besides Mars stand, whether more kinds of worlds make sense, where the hurricane and the rain that never ends are, which disasters are worth having, and whether some fiction should be allowed.

Four readers looked at the pictures, the science, the rules, and the experience. Two rival plans followed, one that began with laws and one that began with places. A doubter then took both apart. Numbers marked *measured in the model* come from running or reading the code at `37afeaf`. Published numbers were read as search excerpts only. Open the paper before a rule depends on one.

## In short

- **Weather is the gap, and not the number of worlds.** No rain, snow, or lightning is drawn anywhere. A great storm on Maren shows a blue sky.
- **Conditions come before blows.** A town where it always rains can be seen at every glance. A storm is mostly missed.
- **Assume the air, never the law.** No wish on the list needs a broken law.
- **One chain of wet weather,** on Maren, and one new place beside it: TRAPPIST-1e under its star.

## What we have

[All worlds side by side](../look/worlds-1227.jpg), and [a rough trial](../look/worlds-trial-1227.jpg) of low water on Maren and of the town under the star of TRAPPIST-1e.

| World | Strong | Missing |
| --- | --- | --- |
| Venus, 54 km up | Cannot be mistaken for another world | Rain far below that never lands, and noon |
| Undine | The town of rafts | More than half of its first view is burned out at noon |
| Maren | Coast, giant, volcano | The tide, rain, and a storm that one sees |
| TRAPPIST-1e | Low red star, long shadows | Its star is darker than its own glow and looks like a hole |
| Titan | Heavy orange air | Its text promises lakes of methane, and none is drawn. From above it is one even yellow |
| Starless | Lamps in the dark | Views from above |
| Mars | Craters, dunes | The look, which [C21](board.md#work-for-the-mac) is for |
| Drawn worlds | r123 is better than most presets | Ice worlds look alike, and so do worlds without air |

**Why worlds look alike** although their numbers differ:

- We always stand in the same place. The heap of soil, the bench at the lower left, and the pole at the right come from the same constants on every world with land (`src/view/lookout.ts`, `src/view/bench.ts`). Venus and Undine have stands of their own and are the two that nobody confuses.
- Every world drew its stones by the same lots. Repaired on 27 December ([0071](../decisions/0071-ground-that-never-repeats.md)).
- Grounds are nearly gray on 63% of 600 drawn worlds, and houses with eaves stand on 42% of the settled ones.

## What a storm is today

- Its rate follows a law for dust. Dry air raises it and water lowers it. The warmth of the sea and the rotation have no say, so a warmer sea brings no storm.
- It is two numbers for the whole town, one for lost light and one for push. It has no side, no way, no eye, and no rain, and it lasts 10 to 160 days.
- The rules cut the light on Maren's panels to half in a great storm. The picture adds white fog instead, so a wet storm gets brighter.
- The wind of a storm reaches the walkers, the sea, and the sound. The pennant, the turbines, the clouds, and the plume keep the mean wind.
- It breaks no house. In twelve runs of 40 years, none of 51 storms on Maren and none of 732 on a dry world led to anything in the log.
- The four loved frames of the volcano stand in such a storm (days 10,860 to 11,018). **Move them to a calm day before storms get dark.**

## The hurricane and the rain that never ends

**Rain.** TRAPPIST-1e keeps one side to its star, and our town stands in the dusk. Climate models put the heaviest rain below the star, day after day. With `siteAngleDegrees` at 25 instead of 81, the model gives an open sea at 296 K. The same people, deaths, and buildings follow as in the dusk, because no rule reads the place yet. So one planet can hold two towns that live differently, and that explains such a planet better than any text.

- Promise rain on nearly every day, with pauses. Spread over all hours, it would be a drizzle that hardly shows.
- Rain shows in showers against something dark, and in what it wets. Wet ground is the picture, more than falling streaks.
- Its cloud belongs to the place. If the cloud of the whole planet thickens, the planet freezes over in the model.

**Hurricane.** It needs a sea above about 26 °C and a day between half a day and some ten days. Undine turns fast enough. At 0.795 au instead of 0.82 its sea warms from 290 to 302 K, and a simple law allows winds of about 70 m/s. No new planet is needed.

- Undine stands near an edge there. At 0.775 au its sea has 351 K.
- With today's rules, a wind of 50 m/s changes almost nothing for the rafts, and waves would grow without a limit. Both need a law first.
- What makes it worth watching is that it is seen coming: a long swell under a clear sky, ropes along the streets, the wall, the silence of the eye, and then wind from the other side.

## The tide on Maren

`tideMeters` gives Maren 18.7 m, and only cracks in sea ice read it. That is the largest value anywhere on the moon. At the town, 75 degrees from the point below the giant, the same law gives about 10.6 m, and yielding rock takes some of it. A real bay may have a fraction or a multiple. The time from one high water to the next is 59.3 hours, or 21 real minutes at a week an hour.

- **The sea that we draw is high water.** All 16 towns by the sea that were checked stand less than 10 m above it. Each plot of the founding should keep its height, so that a later flood can find it.
- There is no sea bed yet. The ground is lifted to the level of the water (`src/view/terrain.ts`).
- A film of two days in 20 seconds would show almost seven tides a second. The tide needs a slow clock there, as daylight has one.
- The stand planned for the small window shows the sea in only 1.7% of the picture.

## Disasters by cause

Three causes instead of a list of twelve events. One can then lead to another.

| Cause | What comes from it | Verdict |
| --- | --- | --- |
| **Wind, and what falls in it** | Rain, showers, storm, hurricane, snow, ash, dust. Lightning only as an accent | First. Every wet world gains |
| **Water whose level moves** | Tide, then flood when a storm meets high water, then "nobody builds below this line" | Second |
| **Ground that moves** | The minute of a quake (today only its traces show), a volcano whose plume changes from day to day | The minute is cheap. The volcano is half built and loved |

- **Landslide** waits for towns on slopes ([terraces](agreed.md#almost-lost)). Its lasting picture is a tongue of earth over the last houses.
- **Tsunami** comes last or never. All its waves pass in 43 seconds at a week an hour, and it is the easiest one to make ridiculous.
- **Drought and cold** stay numbers, as links in a chain.
- Blows do not get deadlier, as agreed. A blow has to leave a town that looks different afterwards for a reason.
- A trial of rain, floods, freezing fog, and lightning in the rules exists from 25 December. It changed no outcome once people had a fair remedy. Begin from its law of rain.

## Real, assumed, or imagined

Each world says which of three it is, from the source of its numbers (`Provenance` in `src/core/planet/parameters.ts`):

1. **A real world, measured:** Mars, Venus, Titan.
2. **A real planet, its air assumed:** TRAPPIST-1e. Nobody has found air there yet, and a telescope is looking for it.
3. **An imagined world under the same laws:** Maren, Undine, the starless planet, and all drawn ones.

One more sentence says what was assumed, and that the rest follows from it.

## The order that we propose

**Replaced on 27 December** by the order in [an experiment on any planet](any-planet.md#the-order-that-we-propose). It stays here for its reasons.

What stands under [Now](../plan.md#now) is finished first, and Mars goes on to its first gate. Each step ends with something to look at, and stops after two rounds without a gain.

| | Step | What one can look at |
| --- | --- | --- |
| 1 | **A trial on a copy:** a wet street, and the sea that leaves | Two strips from a fixed tripod, and ten seconds in motion from the Mac |
| 2 | **Showers on Maren:** dark cloud instead of white fog, ground that gets wet and dries | The same street before, during, and after |
| 3 | **TRAPPIST-1e under its star** | Two towns on one planet, built differently |
| 4 | **Looking back** at a moment that one has missed, as planned under "Coming back" | The storm that came while one was away |
| 5 | **The sea moves on Maren** | A bay that empties and fills |
| 6 | **A gale with one wind for everything, and the minute of a quake** | [Scene 3](../scenes.md) by its own measure |
| 7 | **The flood:** a gale at high water | A line on the wall with its year, and the choice that led to it |
| 8 | **The hurricane on Undine** | The warning, the eye, and the wind from the other side |

Small repairs beside it, one round each: a lake on Titan, the star of TRAPPIST-1e, a stand that follows from the site.

**Later, each with a cause of its own:** a planet on an oval orbit where every spring brings a flood, a tide of 50 m at a red star, the slow great rain of Titan with drops of a centimeter, and Io, where volcanoes are measured.

## Where this may be wrong

- Rain has never been drawn here, and it may look like scratches on a lens. The program for objects has no room left (16 of 16 textures), so wet roofs may not fit.
- Everything new happens on Maren first, so Eren may again see mostly one world. That is why step 3 comes early.
- Floods need heights in the rules, and a run without a picture has none.
- Nothing was judged in motion or on the Mac.
