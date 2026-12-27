# 0078: The first picture of a founding

- **Status:** proposed. It runs in the page for the trial, and nothing of it is published
- **Date:** 2026-12-27
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and step 2 of [the picture of a founding](../working/founding-picture.md)

## Context

[Decision 0073](0073-a-survey-before-the-landing.md) gave every building a lot before anybody lands. The page still drew the trial with the layout of a finished town: the ship was missing, a small one stood on a pad, and the eye of the small window looked past all of it.

[![Day 0 in the morning](../look/founding/day-0-morning.jpg)](../look/founding/day-0-morning.jpg)

[![Day 0 in the late afternoon](../look/founding/day-0.jpg)](../look/founding/day-0.jpg)

[![Day 40 at night, with the first house behind its cloth](../look/founding/day-40-night.jpg)](../look/founding/day-40-night.jpg)

[![Day 1,500 in the late afternoon, with fifteen houses](../look/founding/day-1500.jpg)](../look/founding/day-1500.jpg)

## Decision

**The window stands where the surveyors stood:** at x -160, z -56, 21 m above the ground, looking at 112 degrees and 3 degrees up, with a lens of 36 degrees from top to bottom. The ship stands at the left third as the tallest thing for years, and nothing else leans on it. The giant that this moon belongs to hangs whole above it, and each morning the sun passes behind it. The first houses grow to the right, and the sea closes the picture. The window stays there until somebody moves it, and then it is the usual free camera.

**What the state says is what lies there.** Tonnes of wall panels become pieces on racks in the yard, and a site shows those that were carried there and are not built in yet. A rack holds flat walls, walls with a door or a window, halves of gables, or timber and rolls of canvas. The first houses are made of these, so whoever looks at the yard sees that houses come out of it. The state only counts tonnes. What kind of piece they are is invented. The yard keeps only the racks that it needs, so it shrinks as the town grows. The hold empties in six steps. Stakes and cord mark each lot that people have decided on.

**A site and its building are one thing.** Both carry the number of their plot, so a house keeps the name, the version, and the place that its site had. The scaffold follows the labor that is done and not the time that has passed, up to closed cloth.

**People are outside from the first hour** (`toSites` in `errands.ts`). Until somebody has a house, the ship is the home at which an errand begins. Whoever has a turn at the hold, as the core names them, carries panels to the yard or supplies to the shelves. Before work begins on a plot, two of those who will have the first turn measure it. Then one carries from the yard, and the others build. By night, one keeps watch at each place. At most four are drawn at one site, twelve at all of them, and four at the hold.

**A greenhouse goes up tunnel by tunnel.** Its labor is spread over six tunnels, one after the other, so there is always a closed one, one with bare poles, and an empty place. Only the tunnel at which people work is lit.

**By night, the ship is what counts.** The flows of molten rock at the horizon are the strongest light in other pictures of Maren. Before this town they are held back to a quarter, and they leave a faint red path on the sea. A lantern burns at the yard and one at the shelves.

**The ship empties window by window.** Five people share a cabin, and as many cabins are lit as those aboard need, from the bottom up. When a family moves out, the highest one goes dark. After the last one, a lamp stays on over the door until the reactor of the ship is out. This reading belongs to the picture alone. The rules do not know who sleeps where, and no text may claim it.

**The foundry of the robots looks its age.** It cast in its own dust for two years before anybody landed. Each of those days counts for three without care (invented), so on day 0 it looks half neglected.

**Nothing changes where no ship is a home.** `state.ship === null` leads around all of this. Seven worlds after 30 years, and the finished town of the present trial on days 0 and 2,000, were compared with the commit before this step, by a hash over plan, names, growth, wear, lamps, ground, and streets. All nine agreed.

## What was tried

- **A frame 13 m up,** in sketches only, showed the houses as one line of roofs. From 21 m, one sees the ground between them.
- **The first frame,** a lens of 29 degrees looking 3.3 degrees down, cut the giant in every picture. A narrower one of 25.5 degrees that looks 4.8 degrees down leaves the giant out. It showed the town larger and lost where one is, so the wide one was chosen from both.
- **A lens of 31 degrees, 4 down** left the lowest fifth of the picture empty in every state, and the water works stood on the right edge.
- **Ground cleared like trodden ground** lost its loose sand and became darker, with edges as straight as the box around it. One saw a rectangle on the shore. Now machines take only rock and hollows, and the edge wanders by some meters.
- **Flat stacks of panels** looked like bundles of timber. Panels now stand on edge, some with the hole for a window.

## What it costs, and where it ends

- **On day 1,500, the window hardly shows anybody.** Between 8 and 24 people are outside at the hours that were counted, but at the houses each is 5 pixels tall, and shelves, wells, and roofs hide the square.
- **With families, the town grows more slowly.** They have fewer hands than a crew of the same size. The first house is finished by day 60 in all of eight rehearsals, the first greenhouse is staked between day 140 and day 210, and 14 to 17 houses stand on day 1,500, where the crew had twenty. Until day 60 there is one site, or two.
- **People walk, and they do not act yet.** Whoever carries has empty hands, and whoever builds stands at the stakes or the cloth. Panels, crates, and the load still change without somebody beside them (step 6). Poles and cloth follow the labor in many small steps instead of acts (step 4). Heat wells and other things that nobody builds behind cloth show stakes until they are done.
- In a film of days gone by, the yard shows the panels of the present state, because nobody writes them down day by day.
- The pictures on this page come from the graphics card of a Mac. How many frames a second it reaches was not measured. At noon, the day of the landing has 555 draw calls and 3.7 million triangles, and day 1,500 has 706 and 4.1 million. In the morning, when shade is long, day 1,500 has 825 and 5.0 million.
- **A step of the calendar costs as much as in the present trial.** On day 1,500, planning the town took 317 ms, nearly all of it to find free ground for rocks. It takes 93 ms since rocks ask only the streets near them, and the plans stayed the same to the last byte. That is time on a shared computer and only good for comparing.
