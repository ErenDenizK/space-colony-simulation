# Roadmap

The one list of what is done, what comes next, and what was only talked about. All work starts from here. The [board](working/board.md) shows who works on what today, [what was agreed](working/agreed.md) keeps the wishes behind each row, and [the bar](look/README.md) says how good a picture has to be.

## How this page works

Agreed with Eren on 29 December 2026.

- **Whatever was talked about has a row.** If it was discussed and not refused, it counts as approved, and nobody asks him again row by row. Publishing, money, and `main` stay his.
- **A new idea gets a row the same day, and never jumps to the front.** The lead puts it where its effect and what it waits for belong, and says where that is. The order may change, with the reason in the commit.
- **At most three rows are in work,** counting the Mac. What is finished gets joined before a new row begins.
- **A number stays with its row for ever.** The place in the list is the order, not the number.
- **A row leaves when somebody who did not build it has looked at it on the page.** Then it moves to "What stands".

## In two minutes

As of 29 December 2026.

- **Where it goes:** a colony of one's own that lives on while its owner is away. One comes back to see what happened and why. The surroundings are its first leg, and people are the second.
- **What one can do today:** choose or shape a planet, settle it, watch a century, move the eye freely from the whole system to a window, read why things happened, and keep a trial colony in a small window (`?ui=window`).
- **New in the main line on 29 December:** one weather from space down to the street, the light of storms, people in company, a shore that costs far less, and seas without a grid.
- **What is still missing:** Eren cannot enter a build yet. Nobody can found a colony and come back to it. None of the [five scenes](scenes.md) has passed its measure.
- **How good the picture is:** models that had not built it gave 7 of 10 or more to [10 of 48 views by lot](look/lots-1226.md), before the nights and the new ground. The goal is nine of ten, and [the floor](look/README.md#the-floor) has risen since.
- **How fast it is:** on the MacBook, the seven measured views take 44 to 71 ms a picture with the new shore, against 53 to 128 ms before it. People in company joined after that and are not in these numbers. Sixty pictures a second would be 17 ms. Nothing has been measured on an iPad.
- **Only Eren can decide:** [this list](working/agreed.md#waits-for-eren).

## What stands

- **Simulation core** (`src/core/colony`): systems run one after another in ten-day steps. Every event names its causes, stocks always equal the sum of what moved, and one seed gives one result. The rules carry a version, so that a stored colony can go on under newer rules.
- **People** in the core are bound to each other. Grief falls on those who knew the dead, some do not speak to each other, and some stay for somebody.
- **Planets** (`src/core/planet`): 27 numbers, one switch, and the air mix describe any planet. Seven presets carry their sources or say that they are invented: Mars, Venus, TRAPPIST-1e, Titan, a starless planet, Maren (the moon of a giant and the first world that a visitor meets), and Undine, which has no land. A generator draws consistent new ones.
- **What a town stands on** decides its fate: ore, rock, ice, or none of them. Metal is kept in one ledger, and a town without ore lives from what came with the ship.
- **Picture** (`src/view`): light, air, weather, ground, landforms, sea, and the plan of the town follow from the parameters, with no code per planet. One surface turns into another for a reason, and things sink into the ground, catch the sand, and wear their ways.
- **Three ways to live:** on the ground, on platforms above the clouds, and on rafts at sea.
- **One weather:** a storm that hangs over the town can be seen from space, clouds move and are renewed, and a storm closes in teal, flashes from within, and opens under a low star with a bow ([0084](decisions/0084-one-weather.md)).
- **People in company:** in the evening, circles of three to five stand on the square and face each other. Who stands with whom comes from friendships and families in the record, and whoever died leaves a place empty for a while ([0087](decisions/0087-people-in-company.md)).
- **Homes, bodies, and things** come from `objects/`, simplified in steps by our own tool. Homes answer their world: earth against cold and radiation, eaves against rain, posts over wet ground. People walk by their own joints and gait and have an errand.
- **Marks of the past:** fires, quakes, impacts, storms, and neglect leave traces that age.
- **Descent**: one number moves the eye from space to a lit window, and outward again to the whole system.
- **Page** (`src/app`): choose, imagine, or edit a planet, settle it, watch a hundred years pass, read why, follow one life, go down, ask what would have happened otherwise, and share all of it as a link.
- **The shared colony** that lives by the real calendar is built and rehearsed. It has no beginning yet: Eren chooses the day.
- **Many runs** (`tools/sweep.ts`): under rules 18, 63% of the colonies on the known worlds live for a hundred years, from 90% on TRAPPIST-1e to 27% on the starless planet, and 39% on 40 drawn worlds. [The balance](working/balance-18.md) names ten rules to change.
- **A free camera** ([how to use it](camera.md)), and three more ways of seeing: a thermal camera, what the town has left, and what the ground is made of. The eyes have keys only in the new layouts.
- **Stepping in:** a visitor can send a ship or strike the town, and the log names what came of it. It is played in the new interface (`?ui=edges`).
- **Nothing pops** while years pass: houses rise, lamps fade, and people change rooms in the dark. A test fails when anything but a few named things, such as somebody who sits down, jumps by more than 25 pixels. When the calendar of a colony that lives by the clock steps on, nothing jumps but the loose stones on a new street.
- **A small window beside the work** (`?ui=window`): one trial colony lives a week in every real hour, and one key shows its last two days as a film. Its town stands nearly finished on the day of the landing.
- **Sound** from the numbers of the world (`src/sound`) is built and off until a visitor asks for it, with the last key of the upper left glass or the letter M. Nobody has listened to it yet.

## What comes next

The direction is a colony of one's own that lives on while its owner is away ([decision 0063](decisions/0063-a-colony-that-lives-on.md)), and [five scenes](scenes.md) that are worth looking at, each by its own measure. The rows have an order and no dates.

### The pause of 2 January 2027

Everything stopped on 2 January at 04:00 UTC and went on at 11:30 UTC, after Eren had spoken. Until 4 January, six rows are in work on machines of their own, and no two touch the same files: speed from orbit, the first half minute, the light that waited, a rule that reads the land, the shape of clouds, and a first visit without a freeze. After their merge come the near ground with cheaper crumbs, the look of people, and the ten objects. The order:

1. **He chooses** from [what waits for him](working/agreed.md#waits-for-eren). Much was built in one night, and most of it is switched off until he has seen it.
2. **First of all, speed in orbit.** The newest planet costs 22 ms on Maren and up to 101 ms on a big world on the MacBook, because each pixel is worked out several times. A coarser mesh, then cheaper light on the land.
3. **Then the first half minute and the first build** (R42, R3), so that somebody can enter what exists.
4. **At most three rows at once,** each judged by somebody who did not build it.

### The order since 1 January 2027

A new lead read the code with four readers and a doubter ([0088](decisions/0088-enter-first-then-leap.md)). The rows below keep their numbers and their goals, and this is the order in which they are worked on. A step begins when the one before it is merged, or waits for a person.

1. **A build that Eren can enter** (R3). One frozen commit, two walks on the Mac, and then his yes to publish and to the small stops that are left.
2. **Lamps by day, and light that arrives** (R2). Done: lamps follow the light on the ground ([0089](decisions/0089-lamps-on-a-dull-day.md)). The blue evening around the star alone is a leap toward the star, and waits on `work/lamps` for two repairs ([the board](working/board.md#finished-and-not-joined)). Splitting `adapt` comes only when it blocks something, because it changes no picture.
3. **Shadows that reach the ground** (R10), for worlds without cloud, where step 2 does not help. Then lamps and lava that light the ground by night (R53).
4. **One rough sketch each on three worlds** of clouds with volume (R7) and depth of the ground (R50). Only what leaps is built.
5. **Coming back** (R6). First the account of what happened in the new interface, with the trial colony. Then a colony of one's own, kept in the browser, without deeds at first.
6. **People** (R8). Three people whose news one hears, without a change of rules. The named leader and the named opponent are merged, as rules 21 ([0091](decisions/0091-who-leads-and-who-disagrees.md)). The second round in the laboratory is dropped: the engine itself answers in seconds.
7. **The new interface opens by itself** (R42), once it shows all that the old page can. Then the old page goes.

Small planets (R1) wait, because nobody would see a difference yet.

### Now

| | Work | Where it stands, and the next step | Done when |
|---|---|---|---|
| R1 | **Join what is finished** | Joined on 29 December: one weather, the shore, people in company, seas without a grid. Places that the program proposes joined on 2 January ([0086](decisions/0086-places-that-the-program-proposes.md)). Left, in this order: small planets drawn round (C29), short shadows at noon (C9) | No finished branch waits, every program compiles, and no loved frame has become worse |
| R2 | **Light that comes from somewhere, shines, and arrives** | **Built as one system and not picture by picture** ([how](look/light.md#one-system-for-light-and-eye)). One list of lights for everything, one rule for the eye, and then one pass over all pictures. Lamps by day, the bright line under a lid of cloud, and the blue evening of Mars have to follow from it. So do the three loved pictures that the one weather made weaker, without a repair for each. The paused work goes in as far as it fits | On three worlds that nobody chose, a stranger can say where the light comes from and what it falls on |
| R50 | **Depth of the ground, and far views** (C19) | A mesh that follows the eye, worn slopes, bodies on the ground of the town, edges and lamps as a lens gives them ([design](look/depth-and-distance.md)). Land far from the town, so that a free eye can go down anywhere. From 1 to 24 km up it is weakest. Night close to the ground (R53) belongs to it **Land from 1 to 24 km up** is merged and off, `?worn=1` ([0105](decisions/0105-the-land-has-worn.md)): blind, 17 of 24 pairs won, 11 of 12 on fresh views. First repair `wind-home` and `volcano-evening`, then a film and its cost on the card | On the same places, the near ground by night and the land from 1 to 24 km up gain three points each |
| R7 | **Clouds with volume** | Eren refused two skies because their clouds are flat. The first sketch is paused half way. The undersides near a town are too light as well, and since the one weather some clouds over Maren at noon look combed and cut off | The clouds of Undine at sunset, which he found not beautiful, win against today by his word |
| R4 | **People who live in their rooms.** For the Mac | Merged: the nearest 36 people at home talk, drink, read, and water their plants, by age, hunger, morale, and warmth. Blind, 4.6 became 7.0, and 3.1 became 6.0. Left: weak gestures, and those outside, who still stand with hanging arms | A stranger says what the person behind the window is doing, without a word on the screen ([scene 2](scenes.md#2-a-street-and-a-window)) |

**The three large leaps** are R2, R50, and R7, in this order. Eren asked on 29 December for rises in quality that nobody can overlook, on every planet, and at half the cost. He names a rise of at least 3, which the lead reads as three points of ten. So these rules hold for them:

- **The same views before and after.** The [48 views drawn by lot](look/lots-1226.md) are drawn anew before the work begins, some for every kind of world. A judge who does not know which picture is new scores both. The rise is counted for each kind of world, and Eren's eye decides.
- **The scene first.** It is told like a story, and Eren and the lead talk about it. A rough sketch then has to show that scene in his eyes, and small faults do not count there ([three scenes, one for each leap](look/vibes.md)).
- **No leap, no building.** The same sketch is tried on three worlds. If it does not gain three points there, the direction is dropped or changed, and nothing is built on it. So far, one whole round over all pictures has gained about one point. Only a new light, or the ground lit from above, has gained more.
- **No small repairs in between,** except for plain faults.

### Next

The order of these is a proposal of the lead. First what every world gains from, then what brings somebody back, then what is new.

| | Work | Where it stands, and the next step | Done when |
|---|---|---|---|
| R3 | **The first build that Eren can enter** ([how](working/builds.md)) | The shore is much cheaper now. The new weather costs 6 to 14 ms in the same views, and nobody knows why yet. The first visit takes 35 to 39 s, and pictures still stall on the way down. Find these three causes, and prepare what is needed before it is seen, then the gate, then the branch `pages` | He goes from orbit to a window on his Mac and his iPad, and nothing freezes |
| R5 | **Every world has its own hour, and light never stands still** | Built as a law from air, dust, giant, and hills ([0092](decisions/0092-every-world-has-its-own-hour.md)). Next, Eren sees the pair and a minute in motion, and the lead looks at the cost on a real card. This answers most of "why do all planets look at us from the same scene" | Twelve worlds by lot open with lights that a stranger can tell apart |
| R6 | **Coming back:** found a colony of one's own, keep it, and read on return what happened | Only the shared trial lives on. First the large page computes only up to the present ([0074](decisions/0074-nobody-knows-the-end.md)). Then a short account: first the outcome, then its chain. The picture that was left waits, and then lives on to now | After a day away, one reads what happened in a few lines, and can see one moment again |
| R8 | **A society, second round in the laboratory** | [The first round](working/society.md) says what to change: real ages, a famine that can stop short, help that is remembered, blame with a name, and few people whom one meets again Merged on 2 January: on coming back, one hears of three people ([0107](decisions/0107-three-people-whose-news-one-hears.md)), in 14 and 11 of 20 towns against 1 before, measured under rules 21 | In the first three real days, a visitor notices something between people in more than 7 of 100 towns, by a goal that is written down first |
| R9 | **A founding that takes time** ([its picture](working/founding-picture.md)) | Rules, ship, and all buildings behind cloth by hand ([0095](decisions/0095-one-table-for-all-that-is-built-by-hand.md)), crates carried from the hold, and the move out of the ship. Open: the heat well by hand, a ship that people live in at sea and in the air, and ten minutes in front of it by somebody who did not build it. Before the trial gets its date, the lead decides which world carries it | In the small window, people live in their ship and move into one home after another, each built by people with names |
| R10 | **Noon and other flat hours** (C9) | Chosen by Eren ([0072](decisions/0072-noon-from-three-causes.md)). The shadow repair comes with R1. Then the eye, the shade, and the dust | The chosen version is merged, and a stranger finds nothing lost against the pictures of the trial |
| R11 | **Ordinary weather brings rain, and the rules read the same sky** | Steps 3 to 5 of [one weather](working/one-weather.md): rain that stays at its place on TRAPPIST-1e, dust that begins in one region of Mars, storms that exist before they arrive, and a town that sees one coming days ahead | Before, during, and after, in the same street, agree with the view from space |
| R12 | **A wall of dust that swallows the evening,** and **the black sky** of a world without air | Moments 3 and 4 of the [plan of light](look/light.md). Eren asked for the wall himself All walls of dust ([0096](decisions/0096-a-wall-of-dust.md)) and black skies ([0101](decisions/0101-a-black-sky-to-choose-from.md)) are merged and off. The lead proposes the brown wall. It costs 4 to 8 ms, and from within, nearly nothing is to be seen | He chooses among three directions for each |
| R13 | **The last lamp,** and why it ended | Merged ([0093](decisions/0093-the-last-lamp-and-the-way-back.md)): who was last, the way back along the causes, where it could still have turned, and a second line without what one touches. Left: towns lost little by little, a lamp that really burns in the picture to the end, and a person instead of a model as the judge | 7 of 10 strangers say who was last, and why. Models that read the page: 100 of 110 |
| R14 | **Choose where the ship comes down** | Built, and off: `?ui=edges&places=on` ([0097](decisions/0097-choose-where-the-ship-comes-down.md)). One goes to three places, stands there, sees a day pass, compares, and lands. It stays off because lives differ at all three places on only 2 of 6 worlds: the rules know light, warmth, and the year of a place, and nothing of its land. Next is a rule that reads the land ([landing place](working/landing-place.md)) | One crew at three places lives three lives, and one saw the reason beforehand |
| R15 | **Rules that tell the truth** | Rules 22 are merged ([0102](decisions/0102-rules-that-tell-the-truth.md)): hunger beside full tanks fell from 4,105 deaths to none, 26 of 30 causes in the log are right, and 529 of 940 towns live for a hundred years, before 417. Left: the other points of [the balance](working/balance-18.md), a log that knows no more than the people do, every setting at both ends, and a rule that reads the land | No town starves beside full stores, and a test shows for each setting which way it pushes |

### Later

Wanted, and in no strict order inside a group.

**Worlds and nature**

| | Work | What it means, and where it stands |
|---|---|---|
| R16 | **Ruins:** somebody was here before you | Step 8 of [worlds worth choosing](working/worlds-worth-choosing.md), after the ends have become more varied |
| R17 | **An end that stays with you:** a town that fights, and a sky that turns | Steps 7, 9, and 10 there. The first part is R13 |
| R18 | **A winter as long as a generation** | Step 5 there. Tried: the date of the landing decides lives, and the ice does not |
| R19 | **Two suns** | Step 13 there |
| R20 | **A whole system to arrive in,** and causes that one can see | Merged ([0098](decisions/0098-a-system-drawn-together.md)): one move from the planet to its star, dust with shadows, the day and its cause, and an orbit that one can pull before the landing. Left: its cost on a graphics card, a phone held upright, and the wheel that should lead there ([scene 5](scenes.md#5-the-planet-in-its-system))
| R21 | **A sea under the ice** | Step 16 there |
| R22 | **Life of its own on the planet** | Step 15 there |
| R23 | **A town that follows the dawn,** and two towns under one star | Steps 14 and 17 there, with [two towns](working/two-towns.md) |
| R24 | **True answers, also deadly ones, and a planet that one can ask** | Steps 1 and 2 of [any planet](working/any-planet.md). One may land where nobody can live. A dial shows its safe edge, which moves with the other dials, and why. Going beyond it is always allowed |
| R25 | **Worlds that people make are as good as ours,** and conditions that nobody is used to | Steep land, strange seas, acid, gas, magnetism that stops machines. A corner enters as a law that reads numbers, never as a case of its own. Measured by drawing worlds by lot beside the presets. A first round has measured 785 worlds and repaired nine causes ([0103](decisions/0103-worlds-that-nobody-designed.md)), and [what it left](working/board.md#strange-worlds-found-on-2-january) is the next one |
| R26 | **What lies under the ground matters** | Deposits at a place, a town that grows toward ore and builds a road, salt that spoils a greenhouse, and a surface whose color gives it away. Step 12 there and step 5 of [any planet](working/any-planet.md) |
| R27 | **Building on slopes,** with terraces, retaining walls, and doors into the rock | The rules know no slope today, and the ground is leveled for free. First the rules charge work for it, then the picture. Eren was told that it comes later, and it is not forgotten |
| R28 | **More disasters, each with a cause:** hurricane, flood, tsunami, landslide, quake, volcano | They follow from rain, slope, sea, and depth and not from a list ([proposal](working/worlds-and-weather.md)). Rain decides the flood, not a die |
| R29 | **Water answers to all that it touches,** and things get wet and dry | Built behind a switch that is off ([0104](decisions/0104-water-answers.md)): ground that dries slowly, decks that mirror, roofs that shed water, and a sea that parts at boats and breakwaters. Next, its cost on a real card. Left: people who wait under roofs, and waves of what moves (C25) |
| R30 | **A storm and a quake that people struggle with** ([scene 3](scenes.md#3-a-storm-a-quake)) | The light stands. Missing: one wind that dust, cloth, waves, and people answer to, walkers who brace themselves, ice that the wind builds on masts, and a quake with a moment of its own. After it, the first year of repair |
| R31 | **What is left** ([scene 4](scenes.md#4-what-is-left)) | Illness, hunger, and flares leave something that one can see. Walls remember a quake longer than people do. What a visitor caused can be read in the town. Merged ([0109](decisions/0109-what-is-left.md)): strangers read 12 of 12 towns rightly, before 3 |

**People**

| | Work | What it means, and where it stands |
|---|---|---|
| R32 | **Who decides,** and what it costs | The seat, opinions that lean, several answers to each event, votes, a leader who falls. After R8 ([society](working/society.md)) |
| R33 | **Who is sent:** ages, leanings, crafts, and spare parts | Several towns side by side with other crews. How many engineers and parts are sent decides what happens |
| R34 | **A culture that comes from the land** | Customs, taboos, and stories that follow from what a town has lived through. Justice belongs here |
| R35 | **Daily life in steps of days,** and unfinished matters | A plant at half power, a part under way, the one who can repair it ill. Names for repairs and nursing, and the hour of an event. First find out why a century of daily steps ended every colony on Maren. One test is 24 people on Mars as plain text |
| R36 | **People as people** at 4 m and at 15 m | Three looks to choose from, because they look like dolls. Soft shadows at the feet, and couples who do not melt into one body. All three are merged and off ([0099](decisions/0099-three-looks-of-people.md)), and Eren chooses |
| R37 | **People keep a clock of 24 hours on any world** | On Maren, they sleep for 19 hours today |
| R38 | **From single people to families to neighborhoods** | The telling widens as the town grows. The brief still says something else, and one of the two has to change |
| R39 | **Building piece by piece,** with people at work | After R9, which knows who builds. Eren's own order was the simple way first, and that stands |

**Page, time, and modes**

| | Work | What it means, and where it stands |
|---|---|---|
| R40 | **A pace that changes,** and a look back | Quiet times pass quickly, and slower after what matters, never before. A recording from fixed places that a storm can break. An hour, two days, one moment again. Whoever steps into the past opens a second colony |
| R41 | **The small window beside other work** ([scene 1](scenes.md#1-the-colony-from-afar)) | Built. An hour beside real work, and what the fan does, have not been tried. If nobody returns by the second day, we talk before more goes into it. A message from the computer only for whoever wants it |
| R42 | **One interface,** the edges | Words of a colony that one comes back to, finding somebody by a few letters, the hour, the eclipse, a link to copy, a phone. The first half minute has to impress a guest, and the bare address opens the new page. The lead decides which world opens it. The bare address opens the edges since 2 January ([0094](decisions/0094-the-edges-open-by-themselves.md)), and the old page stands at `?ui=old`. Left: the first half minute |
| R43 | **Limits for the free eye** | So that every angle that is allowed holds. After the next 48 views. Perhaps a drag that turns around the scene, a glide back to the whole from far out, and a rest above the edge of the town on the way down |
| R44 | **One experiment from end to end** | A stranger sets it up, watches, sees why, changes one thing, and compares |
| R45 | **The shared colony** by the real calendar | Built and rehearsed. Eren chooses the day, after the rules have settled |
| R46 | **Sound** from the numbers of the world | Joined to the page, off at first ([0106](decisions/0106-an-ear-that-settles.md)). Eren hears five recordings from `tools/listen-first.json` |
| R47 | **Eyes:** warmth, stores, ground, and two more looks | Prepared before they are opened, because the first opening stops the page for 2 s. Radiation is unfinished, and magnetism is shelved |
| R48 | **Modes, once the base is very good** | A cinematic mode with films of what happened, a mode in which one plays and decides for the colony, and other modules |

**Picture and speed**

| | Work | What it means, and where it stands |
|---|---|---|
| R49 | **Judge the 48 views again,** and more by lot | Blind, after R2 and R10, against the new floor. It says what to do next. Every picture that Eren loved is kept as a frame that no merge may spoil |
| R51 | **The planet from space** (C16) | Coasts, shallows, rivers, regions of dust, cracks in ice, and belts in haze are merged ([0100](decisions/0100-what-only-orbit-sees.md)). Left: more to see on worlds of sea alone, clouds whose edges look blocky, a round edge without air ([design](look/planet-from-space.md)). Land of true size was tried and lost, 1 to 5 |
| R52 | **The same place agrees from near and from afar** (C28, C29) | One look at several worlds from space, from the air, and from the street, with a list of what does not agree |
| R53 | **Night close to the ground** (C26) | Without a lamp, near ground stays the weakest |
| R54 | **Small things that look careless** (C17, C18) | Heat wells that hang on slopes, plates of rock, dots along a strap, cloth and metal that answer to light, snow on TRAPPIST-1e from above, coarse stalagmites, the door of a shelter, the corner in the coast of Maren, and [what a stranger saw](working/board.md#what-a-stranger-saw-in-the-first-build). Ten repairs are built on `claude/night-objects` and not judged ([the board](working/board.md#finished-and-not-joined)) |
| R55 | **Towns above clouds and at sea** | Hard edges of shade, seams of decks, Venus as an even disc, splashes and ice between rafts, sitting down on a raft |
| R56 | **Mars,** judged by Eren in motion | The town that he found poor in everything has a new view and other homes. Its evening comes with R2 and its noon with R10. No round of its own any more |
| R57 | **Sixty pictures a second** on a MacBook | Small pictures first, then the fixed part, clouds, and joined passes. Never against a picture that was approved |

**Ground to build on**

| | Work | What it means, and where it stands |
|---|---|---|
| R58 | **The code on `main`** | A quiet moment and Eren's approval. Pull request 2 gets a new text and points at `main`, and number 1 is closed |
| R59 | **A second [drill](opportunities.md#x-the-drill)** | A stranger adds a world, a structure, and an event from the documents alone. With it: worlds and events as checked data files or as code |
| R60 | **Views of our own** | [Those that stay](opportunities.md#views-of-our-own) come with the row that they touch, such as the window that does not sleep, the ship that left before the end, and what hangs, swings, and flies up |
| R61 | **Five people whom Eren knows,** ten minutes each | After R3 and the first half minute of R42. All judges so far were models |
| R62 | **Sources opened and checked by a person** | Most measured values come from search excerpts |

Smaller things that belong to one of these rows stand on the board: [known faults](working/board.md#after-that) and [what is built and out of reach](working/board.md#built-but-nobody-meets-it).

### Ideas, not decided

Named in conversation, and nobody has designed them. They wait here so that they are not lost.

- **R63.** One or two new mechanics that came to Eren on 28 December. He has not told them yet.
- **R64.** Homes under the ground, a colony that changes its planet, a mild world, a station in orbit ([what to find out first](opportunities.md#raised-and-not-worked-out-yet)).
- **R65.** Before the landing, one may ask how many of twenty colonies lived, after a guess of one's own.
- **R67.** A name for the project. "No Land", or "Noland" in one word, appeals to Eren: nobody is there, and it is not Earth. Not decided. A band from Istanbul that he loves has that name ([No Land](https://en.wikipedia.org/wiki/No_Land)), so the exact same name would have to be thought about.
- **R66.** The ship of the first people stays for ever, flies home, or is eaten by a town without metal.

### Tried and dropped

So that nobody begins it again: a score that finds the most beautiful place for the eye (8 of 24 pairs, 18 were needed), a sky of rising shadow and the last fire over Undine (refused by Eren), land of true size from space (1 of 8 pairs), food from the sea and ice as laws of lives (no more than luck), sliders for caution, a guess at the start about why a town will end, and [the older list](opportunities.md#left-out-and-why).

## Risks

- **Speed.** On an M1 Pro, one picture takes four to six times as long as sixty pictures a second allow ([measurements](working/board.md#what-it-said)). Most of the time goes into painting the ground and the sea, not into triangles. The lead has no graphics card, so speed and films come from the Mac session.
- **Many open branches.** Unmerged `work/...` and `trial/...` branches have a copy on `claude/backup`, as fresh as the last `node tools/backup.ts`. The longer they wait, the harder they merge. Several of them change the same files of `src/view`. Merge one at a time, and compile every program after each (`npm run shaders`).
- **A colony of one's own is not proven.** Nobody has lived beside the small window yet, so nobody knows whether one comes back to it ([decision 0064](decisions/0064-a-small-window-beside-the-work.md)).
- **Sources.** Most measured values were read in search excerpts, not in the opened papers. They need a check by a person.
- **Browsers.** CI compares the results in Chromium, Firefox, and WebKit, and they agree. The page itself was only looked at in Chromium.
- **Generous assumptions.** Reactors are light for their power, electronics can be made by about 30 people, and a floating settlement on a locked planet stays where it is. [The model](model.md) lists them.
