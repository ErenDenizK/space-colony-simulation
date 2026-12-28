# The picture of a founding that takes time

A brief for one builder, or for two who do not get in each other's way, once all branches are merged. The rules let 80 people live in their ship until they have built houses. The ship, the scaffolds, and the quiet step of the calendar exist, each on a branch of its own. This page says how they become one picture.

**Rule above all others: what the picture shows follows from the state of the colony, and nothing pops.** When the two cannot be had together, change how fast the picture follows, never what it says.

"Measured" means that a script worked it out on the ground of the trial (Maren, luck 0 to 2 unless it says more) with the real sizes of the objects. "Read" means read in the code. Everything else is a guess. Steps 1 and 2 are done and drawn, with parts of steps 3 to 6. [The order of the work](#the-order-of-the-work) says which. Where a number of the plan differs from what stands now, the text says so. The states read were `founding` 467d6ba, `ship` e32e66c, `found` a7b4004, `step` 826c4bc, `night` 7405cf3, `relief` 8bdbf2b, `mac17` 4a4018f, and `one` e51027d, some with open files. Lines of code are those of a trial join, so search for the name when a line has moved.

A second reader checked and corrected this page on December 27, 2026, with separate scripts.

## What the picture shows

1. A ship stands alone on open ground, as tall as a house of nine floors. It is home to 80 people, and by night most of its windows are lit.
2. Beside it lie wall panels that robots cast over two years. Their worn-out foundry stands a little further off.
3. Stakes and cord mark four plots. Somebody opens the hold, and people carry crates down the ramp.
4. On one plot after another, crates arrive, poles go up, and cloth closes around them. A lamp burns inside, also by night. Three or four sites are open at once most of the time.
5. The pile beside the cloth shrinks. Whoever leads the work can be found there by name, hour after hour.
6. The cloth comes down, and a house stands there, dark and shut.
7. Its door opens, five people walk over from the ship, and its windows light up. In the ship, a cabin goes dark.
8. This repeats for more than a year there, a little less than three days here. When panels run out, no new plot gets stakes. For hours nothing is built, and one sees the yard fill up again.
9. At last nobody sleeps aboard. One lamp stays on over the door of the ship.
10. The town grows on around it. The ship stands there as its oldest thing.

## Who decides where a building stands

What makes this hard: on day 0 the state knows 4 buildings and 4 sites, and 50 more follow. Today's layout works from a list of buildings that stand, and it gives an extra place to what is still to come (`townToCome`, `settlement.ts:130`).

- **The rules hold coordinates.** They would stay the same for ever. But the core knows neither ground, nor sizes, nor the eye, and heights would have to agree to the last bit in every browser.
- **The picture lays out the town anew at each step, by order of plots.** This is the smallest change. But ways bend whenever a new plot stands in them, in one step 36 at once (measured), and any later change of an object or of the ground moves the whole town under its watchers.
- **The picture surveys the town once, before anybody lands. Chosen.** Like a real founding, it begins with a plan of plots and streets, drawn from the world and the founding alone. The plan is written down as plain data. The rules only say which kind comes next, and the plan says where.

### The survey

- **A function lays out the plots, and a tool writes its result into a file for the trial.** The file may change until the landing and is frozen after it. A colony of one's own later keeps its survey beside its state. There, a visitor's command or another future can bring a kind that the sheet lacks, such as a reactor, so the page itself must be able to add plots (measured: two reactors after a ship on day 100). Nobody can command the trial.
- It places things in this order: ship, eye and free view, heap with the field of the dead, open square, streets, yard for panels, first greenhouse, shelves, pad, then numbered places for each kind.
- **Fix the heap by hand, before any plot.** Today its place follows from where the houses stand, and houses keep away from it. Small changes of the sheet threw it from 176 m beside the eye to a place where the eye stands inside of it, and the stones from none to all 300 in the frame (measured).
- **Room for 40 years, which are only 87 real days at the pace of the trial:** 48 houses, 20 greenhouses, 8 oxygen plants, 4 water plants, 9 heat wells, 6 workshops, 4 foundries, 2 clinics, 2 schools, 4 electronics works. That was counted with a crew, in 24 lucks up to day 14,600. With families, 23 of 24 lucks find room for everything, with 28 to 48 houses. One lacks a house from year 37 on, and four of them by year 40 (measured). Today's `ROOM.town` (`settlement.ts:109`) has no electronics works and only 2 foundries. When a kind runs out, a second sheet is appended, and the first never changes.
- **A plot is a rectangle with room for the largest version of its building and for its scaffold.** The layout of today keeps circles apart, and with the true sizes of all houses four pairs of buildings even overlap, a heat well and a foundry by 3 m. Houses take other forms from about the 16th on, up to 16.7 by 10.2 m, and from about day 966 on, additions make some of them 11 m deep. A scaffold needs 0.55 m beyond the wall (`frame.ts`). Rectangles that keep 1.1 m apart all find a place, and 37 houses then stand 112 m from the middle on average (measured). With 2 m between them it is 137 m, and only that leaves room for piles between two sites.
- **Streets come before plots.** An open square of 24 m and a cross of four streets, 60 m long and 6 m wide, stay free. With them, ways are 1.2 times as long as a straight line, without them 1.5 times (measured).
- **What stands now:** 101 lots, with room for 48 houses. The first 37 houses are 160 m from the square on average, not 112 or 137 m, because of real streets, piles, the open green, and a ship that stands alone. Ways are 1.22 times as long as a straight line (measured on the sheet "maren 16").

### From a plot to its place

Go through all sites by their number `plot`. A wreck of the same kind that fell at least 100 days before the stakes gives its place to the new building. Otherwise the next free place of that kind is taken. In 24 lucks to day 14,600, no building changed its place in any step (measured).

- **Never use `id` for this.** It equals the plot only in some lucks. Name, version, scaffold, lamps, and errands all follow the plot.
- **Use the day of the stakes,** while a site is open and after it is finished. `builtDay` is known only at the end.
- **The foundry of the robots keeps its place for good.** `clearedDay` comes only where no rock can be dug, so never on Maren (read, `metal.ts`). Without this rule the first foundry of the colony would land on it. It has stood in the weather for up to two years on day 0, and should look like it.
- **Ways** are planned once, with all plots of the survey as obstacles, so none ever bends. They have to keep 1.65 m from walls, which is a scaffold and 1.1 m beside it. Today they keep 1.5 m at best and 0.5 m where it is narrow (`yards.ts`), and 18 of 105 come too close to some building (measured). A way is not visible before its plot has stakes. It wears in with use, within days.
- **Leveled ground:** the ship and the yard stand on ground that robots leveled before the landing. They also took the slabs of rock and the puddles from every lot (done). Every other plot is leveled behind its cloth. Stakes and poles stand on the ground as it is. At houses it differs by 0.13 m in the median and 1.3 m at most, and at greenhouses by up to 2.6 m, so poles need feet of different lengths (measured).
- **The heap** grows by finished buildings, as today (`heapGrowth`, `lookout.ts:286`).

## The ship

- **Place:** about x -54, z -42, with a free circle of 15 m. The ground differs by 0.2 m there and lies dry (measured). In the quiet window, nothing stands within 10 m beside its hull for the first 59 days (measured, and a test keeps it). All pieces of the ship share this one height. It is one obstacle for ways, yards, and rocks. The pad stays free for ships that come later, and no small ship stands on it on day 0 (`pad.ts:18` always begins with one).
- **Front:** door and ramp face southwest, between the eye and the houses. People use the stair, and whoever carries uses the ramp. The ways to the ship end at these two points.
- **Who sleeps where:** 16 cabins of five. The picture gives them out once, from the people of day 0. `householdsAtLanding(state)` in `settlers.ts` lists who belongs together, the largest household first. That nearly always fits: with 80 people, in 1 of 300 parties one household found no cabin with enough free beds, and with 20 people in 35 of 300 (lucks 1 to 300, fullest cabin first). It then takes free beds in two cabins that lie side by side, and its children stay with a parent. The ship is a home like any other, with a number that only the picture knows, such as -1.
- **When people move out,** the others close ranks. The cabin that most of them left closes, and its last people take free beds nearby. So lit cabins go 16, 15 (day 60), 14 (100), 13 (150), 11 or 12 (200), 9 or 10 (300), 7 to 9 (400), and none from day 400 to 430 on (measured with families, 8 lucks). If everybody kept a berth, 15 or 16 cabins would still be lit on day 450, and nobody would see that the ship empties (measured with a crew). The rules do not know this. It is a reading of the picture, and no text may claim it.
- **Lamps:** each cabin follows the people in it, awake or asleep, like a room in a house (`windows.ts:224` gives a ship a fixed 0.5 today). The common room burns in the evening, one lamp burns through the watch, and the lamp at the door burns as long as people sleep aboard.
- **Doors:** whoever leaves uses the stair and the same rules for doors as a house. `isFree` (`errands.ts:217`) and `windows.ts` both leave out people without a house, so nobody aboard would ever go out. **Done for errands:** whoever sleeps aboard begins at the stair (`ABOARD`). Sounds and signs take the middle of the houses for the middle of the town. Until the first house, that is the ship.
- **Its end:** from about day 420 all cabins are dark. One lamp at the door burns until day 5,110, when its power ends. Then it is dark, and it stays. The worn version comes in while the ship is dark and nobody is near.
- On Mars, Venus, and Titan the core says that the ship flies home, and the object cannot. The trial has no such line. Settle this before another world founds slowly.

## A site by labor

The scaffold of `found` follows time (`siteAt`, `sites.ts:31`). Here it has to follow `shareDone`, the labor that is done. Otherwise house 1 would stand bare at 14:04, although it is finished at 15:38 (computed for the landing on December 28 at 9:00 in Turkey).

**Labor says what comes next, and a part goes up in seconds.** This is the hardest point of the page. Poles and cloth are a third of the labor, and that is two and a half hours. If the drawn growth simply followed the share, a pole would creep out of the ground for about 20 minutes with nobody touching it, and since the picture moves a scaffold in 60 steps (`RISING_STEPS`, `shown.ts:91`), it would jump by 27 cm about every two minutes (measured). So divide a scaffold into some 20 to 40 acts, such as one side of poles, one row of planks, or one length of cloth. An act begins when its share of labor is reached and somebody stands at its place, and it takes 5 to 20 seconds. Between two acts nothing moves but people. That changes `raising.ts`, both models, and the shader, or it needs a list of shares at which the model of today may rest.

| What the state says           | What one sees                                                  |
| ----------------------------- | -------------------------------------------------------------- |
| Staked, nobody there          | Stakes and cord, for up to 30 days, which are four hours       |
| Work has begun, share still 0 | People carry crates and panels here                            |
| 0 to 0.10                     | The ground is marked, and feet for the poles are laid          |
| 0.10 to 0.35                  | Poles, then bars and decks                                     |
| 0.30 to 0.45                  | Cloth closes, and the ground behind it is leveled              |
| 0.45 to 0.95                  | Closed for more than three hours. The pile shrinks             |
| 0.94, behind cloth            | The building appears                                           |
| 0.95 to 1, about 20 minutes   | Cloth, then poles go. The last pole is gone at 1, never before |
| Done, nobody moved in         | The house stands dark and shut                                 |

- **All hauling comes before labor.** The share stays 0 as long as people carry, for a whole step at greenhouse 3. But `shareDone` draws its first line from the day on which the first person came, so where both fall into one step, poles would rise while people still carry (measured: house 1).
- **Work goes on by night.** A local day has 21 minutes, 11 of them dark. The rules count labor evenly through it, and 73 of 159 buildings were finished outside of the hours in which `atWork` sends people out (measured, 6 lucks to day 700). House 1 is finished at about two in the morning there. So while the ship is a home, sites work in shifts, with a few people and lamps by night. Otherwise poles and cloth move in the dark with nobody there.
- **Heat wells need a stage of their own.** They are 14 m tall, take 10 hours, and are not built behind cloth (`OPENS`, `unfolding.ts:39`), so today's picture would stretch one upward all that time. Give them a scaffold, or acts such as rods that go down one by one.
- **Done and moved in are two moments.** The state keeps `doneDay` as the true hour, but people move in at the end of the step, up to 86 minutes later. The door opens only when the picture shows a share of 1, the cloth is down, and the state has the house.
- **When panels run out, there is no site,** because a council pays for all panels before it sets stakes. Work that had begun paused once in some 800 sites (measured). In the trial nothing is built around days 389 to 400 and 451 to 480, which are 1.6 and 4.1 hours, and later more often. Those hours need something true to look at: the foundry adds about 3 t in a step, so people carry new panels into the yard until there are 30 for a house. Whether that is enough is open.
- **Who stands there:** the lead and two or three others, chosen by the lowest number of a person, stay at the gate or outside. The rest come and go. The page draws at most 44 people (`MOST_WALKERS`, `traffic.ts:25`). At sites and at the hold there are more than that for 39 to 52% of the time, and up to 80 (measured, 6 lucks to day 460), so share the 44 among sites by work, and let the rest be behind the cloth. Up to day 700, 495 of 1,113 changes of place fall on a step of the calendar, so people walk over one after the other.
- **What lies beside it:** a pile of panels, crates, and a work lamp on a stand, all inside the plot and never on its way.
- **Additions to houses** (`grown`) follow time today and would rise in 8.5 seconds in the quiet window. They have no labor in the state, so give them a slow pace of their own, some hours before `from`.
- **The core has to give a little more,** without changing any rule. On day 0 the page knows of nobody who carries, though all 80 do, because `withWorkUnderWay` (`shared.ts:159`) hands over sites only. It also has to hand over who carries next. A site needs the day on which its material was complete, and each day the panels outside. Add them before the landing, or old records will lack them.

**The first house is built like this now** ([decision 0079](../decisions/0079-one-act-at-a-time.md)). The table was changed in one point: poles and cloth are up at 0.34, because the first panel leaves the pile at 0.35. Greenhouses, wells, and everything else still wait for it.

## Crates and wall panels

- **One yard for panels** at x -85.5, z -24.5, before the ramp and to the right of the ship as the eye sees it. Its racks hold flat walls, openings, gables, and timber with canvas. It shows what lies outside, `stocks.material` without `ship.panels`, plus what open sites have not fetched yet. That is 254 t on day 0, 104 on day 90, and 240 on day 130. From day 300 to day 700 it is never more than 36. A house takes 30 (measured).
- **Crates** stand at the foot of the ramp, in the three places that the ship has, only while people carry. The hold shows its load in six steps. A step changes while nobody looks into the hold, or behind somebody who carries.
- **At a site** lies what was carried and is not yet built in. Take a panel away when a person has been there, not when the number falls.
- **Shelves** count only what is outside. Today they would be full on day 0, while 99% of the stores still lie in the hold (measured).

## The frame of the quiet window

Chosen from real pictures in step 2 ([decision 0078](../decisions/0078-the-first-picture-of-a-founding.md)): eye at x -160, z -56, 21 m above the ground, looking at 112°, lens 36° from top to bottom, 3° up. A first frame with 29° and 3.3° down cut the giant. The numbers stand in `EYE` (`src/view/survey/lay.ts`) and in `outline.ts`, and the file of the survey carries them.

- In a window of 960 by 540, the ship is about 250 pixels tall, with its mast 217 pixels from the left edge. Somebody beside it is about 13 pixels tall, and at the farthest houses 5 (the first two read from a picture, the last computed).
- The tool measures how much of the first fourteen houses the window shows, and chooses the sheet by that as well. In the present one it is 40% of their walls on average, and two of the fourteen do not show at all.
- The survey keeps a wedge of 60 m in front of the eye free, and 30 m around it. Today's plan would put houses 16 and 21 before the lens, and house 14 stood 23 m beside it.
- The sun rises at 93°, behind the ship, so mornings are a dark shape against light. They are the best hour of this frame, together with the moment at which the sun goes behind the giant (clock 0.29). The late afternoon comes from behind the eye and looks warm, not flat as this page feared. Three states were drawn: ship alone, three sites, twenty houses. The first round had noon, late afternoon, and night, and the rounds after the review the morning as well. Noon is the weakest hour: the ship melts into the hill behind it. That belongs to the light at noon ([decision 0072](../decisions/0072-noon-from-three-causes.md)) and is not repaired here.
- The eye stays on this one stand through the first weeks. It may move once, later, over a night, and only if a building needs it. No quiet window climbs the heap, because the heap grows.

## What stays as it is

- `state.ship === null` keeps every rule of today: finished towns, old links, the film of a century, other worlds. Their layouts have to stay the same to the last byte.
- Colonies saved under older rules have no stakes. They keep the rise toward `builtDay`.
- Towns at sea and in the air keep their ways. No slow founding there yet.

## Cases that are easy to forget

- **A page that opens on day 300** shows every site as it stands, with no act under way. `sites.jump()` does this today for scaffolds.
- **A step of the calendar in the middle of a move:** an act that has begun ends in its own time, and a person finishes a walk before a new task.
- **A death on the first days** frees a berth, and the core names another lead if it has to (read, `roster.ts:78`). In luck 0 no lead changed on an open site up to day 3,000 (measured), so test this with a made-up case.
- **A founding that fails:** `withWorkUnderWay` hands over nothing after an outcome, so open sites have to stay with cloth and poles, without people and lamps, and weather like wrecks. All 24 lucks of the trial lived on past day 14,600. With stores burnt on day 30, everybody was dead on day 1,230, and on Titan one of six lucks ended on day 760 with an open site (measured).
- **Six people or two hundred:** the ship has four sizes, and the largest reaches 23 m from its middle, so its circle, the yard, and the number of plots follow the crew. 200 people had 49 houses, 24 greenhouses, and 11 oxygen plants by day 2,000 (measured). Only 80 people have been laid out.
- **Other ships land behind the eye,** at about x -139, z -151, so the quiet window never shows one. None comes to Maren unless somebody sends it.

## The order of the work

Two people can share it after step 3: one takes sites (4 and 6), one the ship (5 and 7). Until then, only one works. Merge in this order: `mac17`, `relief`, `night`, `step`, `found`, `ship`, `founding`. Do not publish the rules before step 5, or people live in a ship that nobody sees.

1. **The survey, as data only.** Done, and drawn anew after a review of the first pictures ([decision 0073](../decisions/0073-a-survey-before-the-landing.md)). This is not small: rectangles, streets with room for scaffolds, the heap, and plots that can be added later. _Script:_ no two plots come closer than two scaffolds, all are dry and not too steep, ways keep 1.65 m from walls, and drawing the sheet twice gives the same bytes. _Eye:_ a plan from above.
2. **The empty ground of day 0.** Done, with a first part of four later steps. Of step 3, names, versions, places, and ways follow the plot. Of step 4, scaffolds follow the labor up to closed cloth, and the tunnels of a greenhouse go up one after the other. Of step 5, whoever sleeps aboard goes out and comes back by the stair. Of step 6, people walk between hold, yard, shelves, and sites, with empty hands. Ship, yard, ruin, stakes, the new frame. _Eye:_ the nine pictures named above, which decide the frame and then the sheet. _Must not spoil:_ the layout of any old town.
3. **Plots become the key.** Places, names, versions, scaffolds, and ways follow the plot. 22 files of the page read `builtDay` today. _Script:_ for lucks 0 to 5, step by step to day 3,000, no plot, look, name, or way changes. _Eye:_ a film of the first year from above. _Must not spoil:_ old links, byte for byte, and the test of the calendar.
4. **Sites by labor.** Done for the houses, for as long as the ship is a home ([decision 0079](../decisions/0079-one-act-at-a-time.md)): people carry every bar and roll, roll every panel on a dolly, and put it in its place. Open are the oxygen plant, the greenhouse, the clinic, the foundry, and the heat well, which is 14 m tall and needs acts of its own without cloth. `isInActs` in `shown.ts` and `toSites` in `errands.ts` name houses alone, and the yard has carts as long as people build by hand, also after the ship is empty. Acts, stakes, nights, heat wells, dark finished houses. Begin with one house alone and look at it for ten minutes before anything else is built. _Script:_ the last pole goes exactly at `doneDay`, no door opens before `builtDay`, nothing moves without somebody beside it, and nobody stands within a scaffold. _Eye:_ house 1 at 12:10, 14:04, 15:38, and 16:08. _Must not spoil:_ scaffolds of repairs in old towns, and the film of the days one missed.
5. **People aboard.** Home, cabins, lamps, stair, moving out. 17 files ask for the house of a person. _Script:_ lit cabins match those aboard on each day, everybody has exactly one home, and nobody appears away from a door. _Eye:_ the first night, and the night of day 110. _Must not spoil:_ night in finished towns.
6. **Carrying and building.** Errands to the hold, yard, piles, load, shelves, and the hours without a site. _Script:_ tonnes in the picture match the state to one panel, and no walker goes through a crate, a pole, or the ship. _Eye:_ one hour at one site, and days 451 to 480. _Must not spoil:_ the count of people outside in finished towns.
7. **The end of the ship.** The last people leaving, the dark ship, sounds. _Script:_ a film ends in the same picture as living through it. _Eye:_ days 450 to 470. _Must not spoil:_ what it costs to keep the window open.

### First, before other buildings go up by hand

A review of the first house on December 28, 2026, found these. None of them shows in the picture of a house today. The first three stand in the way of the next kind of building.

1. **`Works.follow` breaks when the scaffold of a site changes its version.** It begins the site anew and then goes on with the old one, so the wagon is lost and the acts of those at work belong to nothing. Let everybody drop what they are at first, or take the branch out if no version can change.
2. **A scaffold may have 31 acts (`MOST_ACTS`), and above that the page throws an error.** The school, the workshop, and the clinic come to exactly 31, and nothing limits the acts of a roof. Join acts until they fit, and test it for all kinds.
3. **`works.ts` has some 2,300 lines and knows only houses.** One reviewer asks for one table for each kind of building, for claims of who has which act, tool, and cart in one place, and for the file to be split along them. Decide on that before the second kind, not after it.
4. **The place of a panel in the wall is chosen when somebody sets out.** Others may have changed the pile by then.
5. **Whoever is lost for 40 seconds finishes all that they had planned at once** (`abandon`), and the ways of all those steps are looked for in a single picture.
6. **One bar has a model of its own.** A site had 4.24 MB of them (measured before they were cut out of one drawing, and not since). Measure that again, and what a picture costs with three sites open.
7. **Sounds may count people as at home who have not moved in yet** (read, not seen). Look at the first picture after day 60, on which a family moves.
8. **Some exports have no TSDoc,** such as `Works`, `Carts`, `Piece`, and the sizes in `haulage.ts`.

## The seams

- **Scaffolds through each other or through a neighbor:** rectangles in the survey, and a test over all pairs. `site-room.ts` knows the walls of neighbors, but not their scaffolds.
- **Scaffold, crates, or stakes on a way, or in the circle of the ship:** ways avoid all plots, piles lie inside the plot, and the ship is placed first.
- **Poles that float or sink on a slope:** feet of their own length, and leveling only behind cloth.
- **Stakes in a rock:** rocks leave the survey before the landing.
- **A person where a new scaffold rises:** the act waits until the place is empty. `Traffic.resettle` lets one through today.
- **Something that moves alone, or that somebody walks through:** `test/view/works.test.ts` measures how far bars, forks, rakes, rammers, dollies, lamps, and carts are from the nearest person in every picture, and whether anybody stands in cloth, a rack, a cart, or somebody else's bar. Do not widen that limit without a look at the picture.
- **A person through poles:** a scaffold leaves 0.78 m to each side of a way (`site-room.ts:19`), but people step 0.85 m aside, and a shoulder reaches 0.24 m further. Leave 1.1 m.
- **A person through the legs, ropes, or ramp of the ship:** the ship is one obstacle with two ends of ways.
- **A house with a new look or name at its completion:** both follow the plot, from the stakes on.
- **A scaffold that jumps at a step of the calendar, because its memory is lost:** hand the memory over by plot.
- **A door that opens on an empty house, or people who come before the door:** both wait for the shown share and for the state.
- **Many people who move at once, or a crew that changes at once:** around day 420, everybody still aboard moves out in one step, 29 people with a crew and up to 45 with families. They leave in groups, spread over the step, and nobody is replaced on the spot.
- **Lamps of the ship that flicker as cabins close:** a cabin goes dark once and opens again only when someone needs a bed.
- **Crates that vanish, or a hold that says 744 t and shows 727:** the change comes behind somebody, and one number serves both.
- **New ground under an old shadow, or a way that appears at once:** both fade in with use.
- **Two ships on day 0:** the pad stays empty while `state.ship` exists.
- **The film and the live picture differ:** the film of missed days runs at 17 days a second, so a house takes 3 seconds there, and acts of 5 to 20 seconds cannot fit. It has to begin sites early, as `coveredBy` does today, and both have to agree at the last picture.

## What it costs, and what nobody knows

- One layout takes 160 to 215 ms today, in another measurement up to 1.2 s, and each new site would cause one. With the survey a step only looks places up, if the key of the layout (`WEARS`, `reading.ts:84`) leaves out crews and growth. The survey itself takes 0.1 to 0.6 s once (measured, on this computer).
- With its cabins and its load, the ship has 124,000 triangles in the finest mesh, and a house has 35,000 (read in the list of baked objects). Choose the mesh by pixels: the coarse one shows torn window rims at 107 m.
- The program for objects uses 16 of 16 textures and 221 of 224 values after `night` is merged, and that for the ground 14 and 210 (measured). So scaffolds, stakes, and the ship may not add to either.
- The quiet window costs 35 ms for a million pixels, and draws twelve pictures a second, on the graphics card of decision 0064. **Nobody knows** what ship, 44 people, and three sites under cloth add, with the new night and relief. Measure after step 2 and after step 6.
- **Also unknown:** whether cloth that hangs for hours is dull to watch, whether eight pixels are enough to see who leads, and whether hours without a site are quiet or empty. The numbers above already stand on the ground of `relief`, and its newest state moved no plot (measured). Run the tool again after the merge, before anything is frozen.

## What only Eren can say

Go on with the first answer until he has decided.

- **Decided on 27 December:** windows go dark one after another, so those who stay aboard close ranks.
- **Does the ship stay for ever** as the oldest thing in the town, on every world? Or does it leave where the rules have it fly home?
- **Is the frame right,** with the ship on the left and the houses on the right? He should see the nine pictures of step 2 first.

**The trial lands later, and with families** ([decision 0075](../decisions/0075-who-lands.md)). Its date in the rules is only a placeholder. Its luck is that date, written as a number, and a test keeps both together, so nobody has lived what will happen there. Pictures and tests take `FOUNDING_REHEARSAL`. The lead sets a new one when step 5 is in, because people who live in a ship that nobody can see would be a poor beginning. Until then, the small window keeps `TRIAL`, the town that stood finished, and the gradual one waits beside it as `FOUNDING_TRIAL` (`src/core/shared.ts`).
