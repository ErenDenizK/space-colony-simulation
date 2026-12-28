# Worlds worth choosing

A plan of 28 December 2026 for the landing place and eight striking features. All of them are in scope by Eren's word, and the eighth, an impressive end, is his own idea. **Nothing here is built.** It replaces steps 3 and 5 of [an experiment on any planet](any-planet.md). What stands under [Now](../plan.md#now) is finished first.

The checkers were models, and the lead ran the numbers marked *repeated* again. Counts of worlds mean `generatePlanet(1)` to `(1000)`, runs use rules 20, and sizes are guesses (1 is the [scaffold](../decisions/0065-a-scaffold-around-every-site.md)). **Every web source was read as a search excerpt only.** Open it before a rule depends on it.

## The heart

You choose a place because you have stood in it, and the sky above it decides what its people can live on. When something they stand on goes away, they try what they can, some leave, and the last lamp is followed until it goes out. Then the place stays on the planet with its reason, and the next ship can land beside it.

## Two laws and one memory

- **The sky, here and today.** Where the star stands, how much light arrives, and whether water is open: *at one place, on one day*. Today the picture shows an equinox all year (`src/view/sky.ts`), although 456 of 932 worlds with a star have clear seasons, and a sea is open or frozen for good (`src/core/planet/physics.ts`). With this law, a long winter, a second sun, a moving star, a comet, and an eruption are only different pushes.
- **What people do changes the loss.** Today every reactor empties at its own pace, empty houses are heated, and a great mold has its course fixed on its first day. Fuel should burn with the load, streets should close, and a mold should spread by beds, water, and hands.
- **A place remembers.** An experiment gets a point on the planet. A colony that ended leaves a sheet with its place, names, and reasons.

**The risk under all of it:** the sky decides little today. A year of 40 of ours changed no life against one of 2.5, because people live behind doors. Something has to depend on open water first. Nobody has tried that, so step 4 does.

## The landing place

The details, with what the core holds, stand in [where the ship comes down](landing-place.md).

The planet turns, and three small lights lie on it. The crew proposes them for reasons that differ and that one sees at once: open water, a view, warm ground, old walls. You touch one, or any other spot, fall through the clouds, stand there, and watch one day in 20 seconds. Then you compare a second place, and say "Here".

- **What light shows is free and true.** What lies below is a range until a probe or a well finds it, and the range should hold the truth in 8 of 10 cases.
- **A place may kill, but only by something that one could have seen or asked about.** It belongs to the planet, not to luck.
- **Five quantities:** slope, height above water, shelter, ore, soil. Each has two causes, two effects, and a remedy.
- **Not proven:** on Maren, four places gave the same life in 3 of 4 lucks. On TRAPPIST-1e, the low place ended all four towns. The dark side and the south cannot be entered yet. A point takes 5 to 8 seconds to prepare, and a century with land 2.7 times as long.

## The eight

Marks from 1 to 5: what one sees in ten seconds, what changes in lives, what it lends to the others.

| | Feature | What strikes | Marks | Drawn worlds | Size |
|---|---|---|---|---|---|
| 1 | **Ruins** | Dark roofs and a field of stones on the best shore. Later they are your own | 4, 4, 5 | 620 of 874 with ground keep traces | 2 |
| 2 | **An impressive end** | A star that stood still for weeks slides and sets. Or a lit town where nobody moves | 4, 4, 5 | All with people: 85 of 160 usual colonies end within a century | 12 in three parts |
| 3 | **A winter as long as a generation** | A harbor shut for 14 years, and children who do not know the sound of breaking ice | 4, 4, 5 | 456 gain the seasons. The old star has to be added | 4 |
| 4 | **Two suns** | Two shadows of two colors, and a season without a dark night | 5, 2, 3 | None yet, perhaps 4% | 4 to 5 |
| 5 | **A system to arrive in** | A star with its worlds. The bright point over your sea is the other town's | 4, 2, 4 | 225 of 252 systems hold four or five lawful worlds | 3 |
| 6 | **A sea under the ice** | You fall through a shaft, and the ground is above you | 5, 3, 1 | 24 where people could live at the pressure of the water | 6 |
| 7 | **Native life** | A ring of color on a coast that comes and goes | 3, 2, 2 | 131 lit seas | 4 |
| 8 | **A town that follows the dawn** | Three towns, one people. Each year they come home to dark doors | 4, 3, 1 | None yet | 6 to 8 |

The end ranks second as a whole. Its telling is cheap and is built first. The comet alone would rank sixth.

![The same bay with a closed and an open sea](../look/bay-in-winter-and-summer.jpg)

*True: ice, snow, surf, and light follow from the warmth. Sketch: the warmth was set by hand (250 K and 296 K), and each town was computed for its own climate. It is not one town in two seasons.*

| Feature | True or computed | Assumed or in doubt | Exists | Missing |
|---|---|---|---|---|
| Ruins | Steel lasts, and only 6 worlds rust. The median ruin has 74 structures and 92 stones | In 35 pairs, its metal let 8 towns live instead of 5. In 114 older ones it changed [nothing](../opportunities.md#what-the-lead-had-wrong) | Decay, stones, causes, salvage | An earlier colony in `Experiment`, a stored sheet, since old runs replay only under old rules |
| Long winter | An [old, swollen star](https://arxiv.org/abs/astro-ph/0503520) gives a mild planet at 12 au a year of 39.6 years. 14 winters grow 4 to 9 m of ice | How long it stays mild. A stretched orbit gives no such winter | Seasons in the rules | The old star, a sea by date, and a landing on a known day of that year |
| Two suns | A white star comes near every 29 years: 10% more light for 3.6 years. Or a close pair, up to 11.5° apart | We know of no rocky world like ours there | Climate for any light | A second star, a cycle beyond the year, thaw and flood, a second shadow |
| System | Neighbors are alike in size and spacing. Windows come every 86 days in the median | Orbits were tried for 20,000 years in one plane | Neighbors as points, flight windows | Neighbors as whole planets, an arrival, a second colony |
| Under the ice | Water of 271 K, [not warm](https://www.nasa.gov/science-research/planetary-science/astrobiology/nasa-some-icy-exoplanets-may-have-habitable-oceans-and-geysers). 1 km of ice weighs 90 bar. A shaft through 34 m takes 9 days | The ice at Dararive, the best site: none, 7 m, or 34 m | Ice thickness, rafts, heat wells | A fourth kind of site, a shaft, light under water |
| Native life | Plants may be [almost black](https://www.scientificamerican.com/article/the-color-of-plants-on-other-worlds/) or [purple](https://arxiv.org/abs/2404.10105). Films [eat steel](https://pmc.ncbi.nlm.nih.gov/articles/PMC3429863). Alien [germs](https://www.nationalacademies.org/read/5563/chapter/3) are very unlikely | That there is life. The page has to say so | Plant light by star, wear, crop disease | Life, and where it grows |
| Following the dawn | [Air can keep a planet turning](https://arxiv.org/abs/1502.01952). Near a pole the walk is slow | One town on treads needs 9.5 MW, and 80 people live on 1.2. So three towns | Long nights, rovers | A second site, and the move. With such days, 12 of 12 standing towns died |

**The choices they bring.** Land beside the metal, on ground that failed, or far away? Set the missing stones, at 8 days each? Keep a store that nobody living has needed? Build on ground that is firm only between two suns? Send the neighbor your spare part? Who goes up when the cable through the ice breaks? Use the colored shore, kill it, or move the water intake? Who stays with the sick when the town walks?

![A town at a dawn that lasts for days](../look/town-at-a-slow-dawn.jpg)

*True: light, town, and a day of about 330 of ours, on which dawn walks at some 4 km/h. Sketch: this town stands still. The far spire fades at its foot, a fault of ours.*

## The end

Its heart: something that a town stands on goes away, people try what they can, and somebody is the last to be awake.

**1. The last lamp: how it is told.** One rule holds from first day to last: the eye rests on homes where somebody is awake. A growing town pushes it back, and a dying one draws it in. In 73 of 110 ends, homes still had most of their power. So the commonest last picture is **a lit town where nothing moves**, for about six real days.

> Marrow on Rononon has no air, and its nights last 202 hours. Cold and hunger leave Deniz Kurt alone. He sets a stone every eight days for those who have none, and takes his own house apart for a battery. After 770 days, four and a half of ours, he starves at 44. There are 94 stones, and his name is on none. *(From a run.)*

- **Lamps have to be true.** Today they follow a mean over 200 days before and after, so they dim before the cause, against [0074](../decisions/0074-nobody-knows-the-end.md).
- **Whoever slept through it** sees the place, reads one line about somebody they knew, and may replay "The last nights". The median dying takes 11 real hours, and today 257 deaths can pass in 0.4 seconds.
- **Afterward** one doubts a step and lives again without it, marks the globe, sends a friend a link, or lands again. Today the questions stop then.
- No music, no closing words, no body, no "your fault", no "nothing could be done".

**2. The town answers.** Of 140 ends, 101 are five stories of wearing out. 82 of 110 dying towns had no ship, and 40 decided nothing in their last three years. They need **attempts that can fail**: clear the sick beds, split the water, dig a well, close a street, send a group away. If the second loss of Danorama's mold is held at 60% instead of 90%, 503 people live and not 53 (*repeated*).

**3. The sky turns.** True causes push the first law, each at its own odds:

| Cause | What it does | How often |
|---|---|---|
| **A comet** of 10 km, far away | Quake after 10 minutes, falling stones and a glowing sky after 26, a bang after 4 hours, then [up to two years too dark for plants](https://www.nature.com/articles/s41561-023-01290-4) | On Earth 1 km once in [500,000 years](https://wikipedia.com/wiki/S2_impact), 10 km in 10⁸. Under a [dusty sky](https://arxiv.org/abs/astro-ph/0610102) a thousand times as often (assumed) |
| **The star begins to move** | [1 to 6° a year](https://arxiv.org/abs/2409.12065) on locked worlds with a neighbor in step. One sunset lasts months. Nobody has to die, and nobody can stay | 37 worlds, 13 with air. The rate is open ([one study](https://arxiv.org/abs/2303.14546), [another](https://arxiv.org/abs/2302.11561)) |
| **The sea closes** | Ice throws light back. 28 of 138 seas freeze for good with 2 to 8% less light | Only after another cause, and it depends on how fast deep water mixes: [decades](https://francismacdonald.fas.harvard.edu/sites/projects.iq.harvard.edu/files/fmacdonald/files/macdonaldwordsworth_grl_2017.pdf) or [a thousand years](https://arxiv.org/html/2603.26700) |
| **A great eruption** | The ground rises, wells warm, then years [1.5](https://columbia.edu/%7Elmp/paps/mcgraw+etal-JCLIM-2024.pdf) to [4 K](https://www.cam.ac.uk/research/news/early-humans-were-sheltered-from-worst-effects-of-volcanic-supereruption) colder | On Earth once in [17,000 years](https://environment.blogs.bristol.ac.uk/?p=857) |
| **The air falls as snow,** or comes back | Pressure sinks week by week, or wind comes out of the dark | 19 worlds could lose it |

- **What a town stands on decides.** The comet struck 47 towns of 300 founders. With wind power cut to 5%, 18 ended. A study of nuclear winter on Earth gives [41% less wind power](https://doi.org/10.3390/en17205147), and then 11 end, all of them with solar fields and none with turbines (*repeated*). The 16 on warm ground, reactors, or kites alone all lived.
- **The fear is honest.** At a sun like ours, a telescope finds it five years ahead, 11 real days. Of those that reach 1 in 10, nine in ten miss. Near a red star, 200 days are left. The hard choice is who leaves.
- **The state holds no hidden answer.** Odds move as sightings would, and the hit is drawn on the day. Camera, sound, and pace treat a miss alike, and the date is given in the time of that world.
- **Left to chance, hardly anybody sees it.** So a visitor may send one and set only how far the fear goes. At 1 in 10, one of ten strikes.

![Graves of a town 25 years after its last death](../look/graves-under-a-volcano.jpg)

*True: the planet, its giant, the life and end of the town, the stones, the decay. Sketch: no second ship can land there. The stones are blotched and catch no red light, which step 2 repairs.*

## The order

Up to the halt it is about 18 scaffolds, and nearly 70 in all. Ruins rank first and wait until step 8, because today 22% of the ends are one story of spent fuel.

| | Step | What one sees or tries | It stops if | Size |
|---|---|---|---|---|
| 0 | **Why did it end?** | Touch one event in the past, and the town lives again many times without it. Also the scale for every rule below | Nobody understands the answer without help | 1 |
| 1 | **Marrow's last nights** | The same days from one spot, with today's lamps and with true ones. One day of work | Fewer than 7 of 10 strangers say who was last and why | ¼ |
| 2 | **The last lamp,** whole | The eye, the last nights, questions after the end, a mark, clean stones | The lit town looks alive to more than 3 of 10 | 2 |
| 3 | **Stand there,** and **the sun keeps the date** | Ten stands on two worlds. One shore in two seasons | Fewer than 5 of 10 stands are worth it | 1¼ |
| 4 | **Does the sea matter?** Rules only | Food, water, and power tied to open water, with years of 40 and of 2.5 | Lives differ by no more than luck (24 lucks). Then the law carries light only | ½ |
| 5 | **The long winter:** you arrive in the summer of a year that lasts forty | The same bay open and shut, light that fades for twenty years, and children who hear ice break for the first time | On eight unseen worlds, half of them with ships, an early and a late landing differ by less than 10 of 100 lives, or waiting is always right | 3 |
| 6 | **The place counts, then choose** | One crew, three places. Then the first ten minutes | Lives differ on fewer than 3 of 8 worlds, or one kind of place wins over 80% | 5 |
| 7 | **A town that fights** | Danorama, with its beds cleared in time and too late | Fighting always or never wins, or over 1 in 3 dying towns live, or over 1 in 10 healthy ones end | 4 |
| 8 | **Ruins** | The best shore has a dead town on it | Fewer than 7 of 10 say why it died, or over 8 of 10 second towns live | 2 |
| | **Halt.** Eren and people whom he knows land there | | | ½ |
| 9 | **The star that sets,** a film without words | A strike beyond the horizon, and a miss | Fewer than 7 of 10 say that something struck | ¼ |
| 10 | **The sky turns** | Comet, dark, miss, and who leaves. Then the eruption | Fewer than half who got a date come back for it | 6 |
| 11 | **A system to arrive in** | Its page with a reason for each world, then the arrival | Over 80% choose the same world | 3 |
| 12 | **What lies below,** and a town that follows its ground | The well at 9 m. Terraces beside a shore | Fewer than 7 of 10 ranges hold the truth, or people prefer the leveled town | 7 to 9 |
| 13 | **Two suns** | The second sun as the only beam, then its shadow | Lives differ on fewer than 3 of 8 worlds. Then it stays a sky | 4 to 5 |
| 14 | **The star that moves** | TRAPPIST-1e as its star sinks, a dawn that turns back, a round sea below the star | The opened papers make it too rare | 5 |
| 15 | **Native life** | A year of color from space | Over 3 of 10 take it for a wrong sea | 4 |
| 16 | **Under the ice** | One still from below, then the shaft | It loses to the town above in half of the pairs | 6 |
| 17 | **A second town,** then the one that follows the dawn | Two towns of one star, then three on a circle | A dug-in town on warm ground does as well | 11 to 13 |

**Changed by [five trials](five-trials.md) on the same day.** Step 0 is new. Where ships come, the visitor soon loads the next one, a step of its own after step 4. In step 6, a dangerous place also has to give something that no other has, because blows alone only kill. In step 7, a town makes one great choice that one can see from above, and the council may not repair what it gave up. A sea that turns green after a leak joins step 15.

**Changed by step 4, tried and doubted on the same day.** The sea shuts by date and stays shut for 14 years, and it costs no more lives than a winter of eight months: 395 against 393 of 592 towns lived, over 15 worlds. So ice carries light, sound, and what people tell, and no law of lives. Food from the sea stays out, because it only made lonely towns fragile. Remembering the last winter is worth nothing, because full stores do the same.

**What does decide lives in such a year is the day of the landing.** Of 192 lonely towns, 135 lived after a landing in spring and 104 after one half a year of forty later, with nothing new in the rules. It held with new lucks (74 and 52 of 96). It rests on six worlds of one recipe and on two dates, and with ships it does not show. Step 5 is built on it now. Its danger: spring was never worse, so a free choice would have one right answer. The proposal is that the crossing sets the day, and that waiting in orbit costs something.

A stop ends a form, not a wish: the feature comes back to Eren in another form. **Side by side:** step 1, the stands of step 3, and step 4. Later 7 and the choosing in 6, and the pages of 9 and 11.

**One after another,** because they share files:

- `physics.ts`, `seasons.ts`, `sky.ts` (one owner, with the weather): the date, the winter, the dark, the second sun, the moving star.
- `Experiment` and the link: place, ruin, comet, system. Agree on the form once, in step 3.
- `farm.ts`, `maintenance.ts`, `power.ts`: steps 4, 7, and 10, in as few versions of the rules as possible.
- The star's direction in the shaders: 9, 10, 13. The kind of site, in about 30 files: 16, 17.

## Where they become more than their sum

- **The shore with a dead town.** Alone, the place is weak, the long year is slow, and ruins repeat themselves. Together, the ruin shows at once what the sky will do in thirty years. Then your own town forgets the winter, and if it falls, it is the next mark.
- **The dark gives each place its price.** Nobody values warm ground until then. The color of native life goes, and somewhere it comes back.
- **Whoever leaves has somewhere to go** once there is a system. A neighbor sees a light that no longer answers.

## What was found false

- **"How early do we eat less?" is no dilemma.** Rationing costs no strength, and 66 of 70 trials hardly differed.
- **Losses that jump** (hunger to illness, cold to pipes) change little, and **choosing who gets food** saves no town. Both stay out.
- **Late help is mostly vain.** Of 31 towns, spares two years ahead saved 2, a ship with people five years ahead 10.
- **The ship as a hammer** moves only bodies that end hardly any town. **Digging in** is no sacrifice, it is cheap.
- **The long winter's star** is no giant in the sky: it looks as wide as our Sun. **A midnight under two suns** looks like an ordinary day.
- **Out as ends:** dying stars, a runaway greenhouse, superflares, torn moons, a sea that freezes in days.

## Still unknown

- Whether waiting in orbit can cost enough that the day of the landing is a choice (step 5).
- How dark it gets on worlds unlike Earth, and for how long. The trial used one curve for all.
- Whether visitors meet an end. Of 160 usual colonies, 5 ended within 14 real days. Ruins, a friend's link, and a comet that one sends are the honest ways. Nobody was asked yet.
