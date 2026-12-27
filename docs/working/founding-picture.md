# The picture of a founding that takes time

A brief for one builder, or for two who do not get in each other's way, once all branches are merged. The rules let 80 people live in their ship until they have built houses. The ship, the scaffolds, and the quiet step of the calendar exist, each on a branch of its own. This page says how they become one picture.

**Rule above all others: what the picture shows follows from the state of the colony, and nothing pops.** When the two cannot be had together, change how fast the picture follows, never what it says.

"Measured" means that a script worked it out on the ground of the trial (Maren, luck 0 to 2) with the real sizes of the objects. "Read" means read in the code. "Guess" means just that. Nothing on this page has been drawn. The states read were `founding` 052dc17, `ship` bb83c7d, `found` a7b4004, `step` 826c4bc, `night` 7405cf3, `relief` 8bdbf2b, `mac17` 4a4018f, and `one` e51027d, some with open files. Lines of code are those of a trial join of all of them, so search for the name when a line has moved.

## What the picture shows

1. A ship stands alone on open ground, as tall as a house of nine floors. It is home to 80 people, and by night most of its windows are lit.
2. Beside it lie wall panels that robots cast over two years. Their worn-out foundry stands a little further off.
3. Stakes and cord mark four plots. Somebody opens the hold, and people carry crates down the ramp.
4. On one plot after another, crates arrive, poles go up, and cloth closes around them. A lamp burns inside while they work.
5. The pile beside the cloth shrinks. Whoever leads the work can be found there by name, hour after hour.
6. The cloth comes down, and a house stands there, dark and shut.
7. Its door opens, five people walk over from the ship, and its windows light up. In the ship, a cabin goes dark.
8. This repeats for more than a year there, a little less than three days here. When panels run out, scaffolds stand empty beside an empty yard, and one can see why.
9. At last nobody sleeps aboard. One lamp stays on over the door of the ship.
10. The town grows on around it. The ship stands there as its oldest thing.

## Who decides where a building stands

What makes this hard: on day 0 the state knows 4 buildings and 4 sites, and 50 more follow. Today's layout works from a list of buildings that stand, and it gives an extra place to what is still to come (`townToCome`, `settlement.ts:130`).

- **The rules hold coordinates.** They would stay the same for ever. But the core knows neither ground, nor sizes, nor the eye, and heights would have to agree to the last bit in every browser.
- **The picture lays out the town anew at each step, by order of plots.** This is the smallest change, and places stayed the same from day to day. But ways bend whenever a new plot stands in them, in one step 36 at once (measured), and any later change of an object or of the ground moves the whole town under its watchers.
- **The picture surveys the town once, before anybody lands. Chosen.** Like a real founding, it begins with a plan of plots and streets, drawn from the world and the founding alone. The plan is written down as plain data. The rules only say which kind comes next, and the plan says where.

### The survey

- A tool (`tools/survey.ts`) writes one file for the trial. The file may change until the landing and is frozen after it. A colony of one's own later keeps its survey beside its state.
- It places things in this order: ship, free view, open square, streets, yard for panels, first greenhouse, shelves, pad, field of the heap, then numbered places for each kind.
- **Room for 40 years:** 48 houses, 20 greenhouses, 8 oxygen plants, 4 water plants, 9 heat wells, 6 workshops, 4 foundries, 2 clinics, 2 schools, 4 electronics works. In three lucks up to day 14,600, there were at most 37, 16, 7, 3, 8, 4, 3, 1, 1, and 3 of them. Only luck 3 built a second clinic. Today's `ROOM.town` (`settlement.ts:109`) has no electronics works and only 2 foundries. When a kind runs out, the tool appends a second sheet and never changes the first.
- **A plot has room for the largest version of its building and for its scaffold, as a rectangle.** The layout of today keeps circles apart. With 1.3 m for poles, 20 pairs of 105 plots would have scaffolds that touch, and in 10 of them a scaffold would touch the bare wall of its neighbor, such as houses 5 and 8 (measured). So the survey has to compare rectangles, turned as they stand. This is the largest open piece of the tool.
- **Streets come before plots.** An open square of 24 m and a cross of four streets, 60 m long and 6 m wide, stay free. With them, ways are 1.23 times as long as a straight line, and 1 of 105 is longer than 1.8 times. Without them it is 1.48 and 15. The price is a wider town: 37 houses stand 104 m from the middle on average instead of 84 (measured, with one clinic and one school).

### From a plot to its place

Go through all sites by their number `plot`. A wreck of the same kind that fell at least 100 days before the stakes gives its place to the new building. Otherwise the next free place of that kind is taken. In 6 lucks to day 3,000 and 4 to day 14,600, no building changed its place or its name in any step (measured).

- **Never use `id` for this.** It equals the plot only in some lucks. Name, version, scaffold, lamps, and errands all follow the plot.
- **Use the day of the stakes,** while a site is open and after it is finished. `builtDay` is known only at the end.
- **The foundry of the robots keeps its place until `clearedDay`.** Today the first foundry of the colony would land on it, because the ruin is old enough. It has stood in the weather for up to two years on day 0, and should look like it.
- **Ways** are planned once, with all plots of the survey as obstacles, so none ever bends. A way is not visible before its plot has stakes. It wears in with use, within days.
- **Leveled ground:** the ship and the yard stand on ground that robots leveled before the landing. Every other plot is leveled behind its cloth. Stakes and poles stand on the ground as it is. At houses it differs by 0.13 m in the median and 1.3 m at most, and at greenhouses by up to 2.6 m, so poles need feet of different lengths (measured).
- **The hill** gets its place from the survey. It grows by finished buildings, as today (`heapGrowth`, `lookout.ts:286`).

## The ship

- **Place:** about x -54, z -42, with a free circle of 15 m. The ground differs by 0.2 m there and lies dry (measured). All pieces of the ship share this one height. It is one obstacle for ways, yards, and rocks. The pad stays free for ships that come later, and no small ship stands on it on day 0 (`pad.ts:18` always begins with one).
- **Front:** door and ramp face southwest, between the eye and the houses. People use the stair, and whoever carries uses the ramp. The ways to the ship end at these two points.
- **Who sleeps where:** 16 cabins of five. The picture gives them out once, from the people of day 0, with couples and families together. The ship is a home like any other, with a number that only the picture knows, such as -1.
- **When people move out,** the others close ranks. The cabin that most of them left closes, and its last people take free beds nearby. So lit cabins go 16, 13 (day 150), 11 (200), 8 (310), 6 (360), 0 (460). If everybody kept a berth, 15 or 16 cabins would still be lit on day 450, and nobody would see that the ship empties (measured). The rules do not know this. It is a reading of the picture, and no text may claim it.
- **Lamps:** each cabin follows the people in it, awake or asleep, like a room in a house (`windows.ts:224` gives a ship a fixed 0.5 today). The common room burns in the evening, one lamp burns through the watch, and the lamp at the door burns as long as people sleep aboard.
- **Doors:** whoever leaves uses the stair and the same rules for doors as a house. `isFree` (`errands.ts:217`) and `windows.ts` both leave out people without a house, so nobody aboard would ever go out. Sounds and signs take the middle of the houses for the middle of the town. Until the first house, that is the ship.
- **Its end:** from day 460 all cabins are dark. One lamp at the door burns until day 5,110, when its power ends. Then it is dark, and it stays. The worn version comes in while the ship is dark and nobody is near.
- On Mars, Venus, and Titan the core says that the ship flies home, and the object cannot. The trial has no such line. Settle this before another world founds slowly.

## A site by labor

The scaffold of `found` follows time (`siteAt`, `sites.ts:31`). Here it has to follow `shareDone`, the labor that is done. Otherwise house 1 would stand bare at 14:04, although it is finished at 15:38 (computed for the landing on December 28 at 9:00 in Turkey).

| Share of labor | What one sees |
|---|---|
| 0, nobody there | Stakes, cord, and as many crates as were carried |
| 0 to 0.10 | Crates and panels arrive, the ground is marked |
| 0.10 to 0.35 | Poles, then bars and decks |
| 0.30 to 0.45 | Cloth closes, and the ground behind it is leveled |
| 0.45 to 0.95 | Closed. The pile shrinks, and the lamp inside keeps working hours. The building appears behind the cloth at 0.94 |
| 0.95 to 1 | Cloth, then poles go. The last pole is gone at 1, never before |
| Done, nobody moved in | The house stands dark and shut |

- **Done and moved in are two moments.** The state keeps `doneDay` as the true hour, but people move in at the end of the step, up to 86 minutes later. The door opens only when the picture shows a share of 1, the cloth is down, and the state has the house.
- **When work stops,** scaffold and cloth stay, and people and lamps go. In the trial this happens around days 390 to 400 and 460 to 480, and the empty yard explains it.
- **Who stands there:** the lead and two or three others, chosen by the lowest number of a person, stay at the gate or outside. The rest come and go. Crews have 10 to 73 people, and the page draws at most 44 (`MOST_WALKERS`, `traffic.ts:25`), so share these among sites by work. Up to day 700, 495 of 1,113 changes of place fall on a step of the calendar, so people walk over one after the other.
- **What lies beside it:** a pile of panels, crates, and a work lamp on a stand, all inside the plot and never on its way.
- **The core has to give a little more,** without changing any rule. On day 0 the page knows of nobody who carries, though all 80 do, because `withWorkUnderWay` (`shared.ts:159`) hands over sites only. It also has to hand over who carries next. A site needs the day on which its material was complete, and each day the panels outside. Add them before the landing, or old records will lack them.

## Crates and wall panels

- **One yard for panels** at about x -84, z -32, between eye and ship. It shows what lies outside, `stocks.material` without `ship.panels`, plus what open sites have not fetched yet. The first part is 158 t on day 0, 71 on day 90, 216 on day 130, and never more than 30 from day 300 to day 700. A house takes 30 (measured).
- **Crates** stand at the foot of the ramp, in the three places that the ship has, only while people carry. The hold shows its load in six steps. A step changes while nobody looks into the hold, or behind somebody who carries.
- **At a site** lies what was carried and is not yet built in. Take a panel away when a person has been there, not when the number falls.
- **Shelves** count only what is outside. Today they would be full on day 0, while 99% of the stores still lie in the hold (measured).

## The frame of the quiet window

The eye of today would not see the ship. It stands behind it. Start from this frame, which only numbers have tested: eye at x -160, z -56, 13 m above the ground, looking at 110°, lens 34° from top to bottom, 2° down.

- In a window of 640 by 360, the ship is 160 pixels tall, left of the middle at 190. The first twelve houses lie between 330 and 590, most at 390 to 590, and people there are 5 to 14 pixels tall. The first greenhouse stands at 76.
- 38 of 48 houses, the clinic, the school, and 7 of 8 oxygen plants are in the frame. Of the greenhouses, only the first is (measured). If somebody wants to see green, a second one needs a place by hand.
- The survey keeps a wedge of 60 m in front of the eye free. Today's plan would put houses 16 and 21 before the lens.
- The sun rises at 93°, behind the ship, so mornings are a dark shape against light. The late afternoon is flat. Before anybody decides, draw three states: ship alone, three sites, twenty houses. Draw each at noon, at night, and in the late afternoon, and also try 1° down, because the giant is cut off at the top.
- The eye stays on this one stand through the first weeks. It may move once, later, over a night, and only if a building needs it. No quiet window climbs the heap, because the heap grows.

## What stays as it is

- `state.ship === null` keeps every rule of today: finished towns, old links, the film of a century, other worlds. Their layouts have to stay the same to the last byte.
- Colonies saved under older rules have no stakes. They keep the rise toward `builtDay`.
- Towns at sea and in the air keep their ways. No slow founding there yet.

## The order of the work

Two people can share it after step 2: one takes sites (3 and 5), one the ship (4 and 6). Until step 2 is in, only one works. Merge in this order: `mac17`, `relief`, `night`, `step`, `found`, `ship`, `founding`. Do not publish the rules before step 4, or people live in a ship that nobody sees.

1. **The survey and the empty ground (small).** The tool writes the sheet, and the page shows day 0: ship, yard, ruin, stakes, the new frame. *Script:* no two rectangles touch, all plots are dry and not too steep, and drawing the sheet twice gives the same bytes. *Eye:* the nine pictures named above, which decide the frame. *Must not spoil:* the layout of any old town.
2. **Plots become the key.** Places, names, versions, scaffolds, and ways follow the plot. *Script:* for lucks 0 to 5, day by day to day 3,000, no plot, look, name, or way changes. *Eye:* a film of the first year from above. *Must not spoil:* old links, byte for byte, and the test of the calendar.
3. **Sites by labor.** Stakes, stages, pauses, dark finished houses. *Script:* the last pole goes exactly at `doneDay`, no door opens before `builtDay`, and nobody stands within a scaffold. *Eye:* house 1 at 12:10, 14:04, 15:38, and 16:08. *Must not spoil:* scaffolds of repairs in old towns.
4. **People aboard.** Home, cabins, lamps, stair, moving out. *Script:* lit cabins match those aboard on each day, everybody has exactly one home, and nobody appears away from a door. *Eye:* the first night, and the night of day 110. *Must not spoil:* night in finished towns.
5. **Carrying and building.** Errands to the hold, yard, piles, load, shelves. *Script:* tonnes in the picture match the state to one panel, and no walker goes through a crate, a pole, or the ship. *Eye:* one hour at one site, watched to the end. *Must not spoil:* the count of people outside in finished towns.
6. **The end of the ship, and the film.** Halts, the last people leaving, the dark ship, sounds, the film of the days one missed. *Script:* the film ends in the same picture as living through it. *Eye:* days 450 to 470. *Must not spoil:* what it costs to keep the window open.

## The seams

| What could go wrong | What guards it |
|---|---|
| Scaffold through its neighbor, or two scaffolds through each other | Rectangles with poles in the survey, a test over all pairs |
| Scaffold, crates, or stakes on a way | Ways avoid all plots of the survey, and piles lie inside the plot |
| Scaffold or yard in the circle of the ship | The survey places the ship first |
| Poles that float or sink on a slope | Feet of their own length, and leveling only behind cloth |
| Stakes in a rock | Rocks leave the survey before the landing |
| A person who stands where a new scaffold rises | It waits until the plot is empty. `Traffic.resettle` lets one through today |
| A person who walks through poles. A scaffold leaves 0.78 m to each side of a way (`site-room.ts:19`), but people step 0.85 m aside, and a shoulder reaches 0.24 m further | Scaffolds leave 1.1 m to each side |
| A person through the legs, ropes, or ramp of the ship | The ship is one obstacle with two ends of ways |
| A house with a new look or name at its completion | Both follow the plot, from the stakes on |
| Cloth falls before the house is done, or the house changes in view | The share of labor drives it, and the change comes at 0.94, behind cloth |
| Scaffold jumps at a step of the calendar, because its memory is lost | Hand the memory over by plot |
| Door opens on an empty house, or people arrive before the door | Both wait for the shown share and for the state |
| 29 people move at once on day 460 | They leave one group after another, all through that step |
| Crew changes at once at a step | Walk, spread over an hour, and nobody is replaced on the spot |
| Lamps of the ship flicker as cabins close | A cabin goes dark once and opens again only when someone needs a bed |
| Crates vanish from the hold, or the hold says 744 t and shows 727 | The change comes behind somebody, and one number serves both |
| New ground under an old shadow, or a way that appears at once | Both fade in with use |
| The ruin has a new foundry in it | Its place is taken until `clearedDay` |
| Two ships on day 0 | The pad stays empty while `state.ship` exists |
| The worn ship replaces the new one in view | Only while dark and with nobody near |
| The film and the live picture differ | One path of code for both, with only the speed different |

## What it costs, and what nobody knows

- One layout takes 160 to 215 ms today, and each new site would cause one. With the survey a step only looks places up, if the key of the layout (`WEARS`, `reading.ts:84`) leaves out crews and growth. The survey itself takes 0.1 to 0.6 s once, without its test of rectangles (measured, on this computer).
- With its cabins and its load, the ship has 124,000 triangles in the finest mesh, and a house has 35,000 (read in the list of baked objects). Choose the mesh by pixels: the coarse one shows torn window rims at 107 m.
- The ground program uses 16 of 16 textures and 221 of 224 values after `night` is merged. Stakes, pads, and worn ways may not add to either.
- The quiet window costs 35 ms for a million pixels, and draws twelve pictures a second, on the graphics card of decision 0064. **Nobody knows** what ship, 44 people, and three sites under cloth add, with the new night and relief. Measure after step 1 and after step 5.
- **Also unknown:** whether cloth that hangs for hours is dull to watch, whether eight pixels are enough to see who leads, how far the new relief moves the heights that the survey uses, and what the rectangles do to the numbers on this page. Run the tool again after the merge, before anything is frozen.

## What only Eren can say

Go on with the first answer until he has decided.

- **Do those who stay aboard close ranks,** so that windows go dark one after another? Or do they keep their cabins, and the ship only grows dimmer?
- **Does the ship stay for ever** as the oldest thing in the town, on every world? Or does it leave where the rules have it fly home?
- **Is the frame right,** with the ship on the left and the houses on the right? He should see the nine pictures of step 1 first.
