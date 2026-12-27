# 0078: The first picture of a founding

- **Status:** proposed. It runs in the page for the trial, and nothing of it is published
- **Date:** 2026-12-27
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and step 2 of [the picture of a founding](../working/founding-picture.md)

## Context

[Decision 0073](0073-a-town-planned-before-the-landing.md) gave every building a lot before anybody lands. The page still drew the trial with the layout of a finished town: the ship was missing, a small one stood on a pad, and the eye of the small window looked past all of it.

[![Day 0 in the late afternoon](../look/founding/day-0.jpg)](../look/founding/day-0.jpg)

[![Day 40 at night, with two sites behind cloth](../look/founding/day-40-night.jpg)](../look/founding/day-40-night.jpg)

[![Day 1,500 at noon, with twenty houses](../look/founding/day-1500.jpg)](../look/founding/day-1500.jpg)

## Decision

**The window stands where the surveyors stood:** at x -160, z -56, 21 m above the ground, looking at 112 degrees and 3.3 degrees down, with a lens of 29 degrees from top to bottom. The ship stands at the left third as the tallest thing for years, the first houses grow to the right of it, and the sea closes the picture. The window stays there until somebody moves it, and then it is the usual free camera.

**What the state says is what lies there.** Tonnes of wall panels become panels on racks in the yard, and a site shows those that were carried there and are not built in yet. The yard keeps only the racks that it needs, so it shrinks as the town grows. The hold empties in six steps. Stakes and cord mark each lot that people have decided on.

**A site and its building are one thing.** Both carry the number of their plot, so a house keeps the name, the version, and the place that its site had. The scaffold follows the labor that is done and not the time that has passed, up to closed cloth.

**The ship empties window by window.** Five people share a cabin, and as many cabins are lit as those aboard need, from the bottom up. When a family moves out, the highest one goes dark. After the last one, a lamp stays on over the door until the reactor of the ship is out. This reading belongs to the picture alone. The rules do not know who sleeps where, and no text may claim it.

**The foundry of the robots looks its age.** It cast in its own dust for two years before anybody landed. Each of those days counts for three without care (invented), so on day 0 it looks half neglected.

**Nothing changes where no ship is a home.** `state.ship === null` leads around all of this. Seven worlds after 30 years, and the finished town of the present trial on days 0 and 2,000, were compared with the commit before this step, by a hash over plan, names, growth, wear, lamps, ground, and streets. All nine agreed.

## What was tried

- **A frame 13 m up,** in sketches only, showed the houses as one line of roofs. From 21 m, one sees the ground between them.
- **A lens of 31 degrees, 4 down** left the lowest fifth of the picture empty in every state, and the water works stood on the right edge.
- **Flat stacks of panels** looked like bundles of timber. Panels now stand on edge, some with the hole for a window.

## What it costs, and where it ends

- **Nobody is outside before the first house stands.** Errands only know people with a house, so 80 people have landed and only two rovers move. That is step 5 of the brief, and it is what these pictures lack most.
- Panels, crates, and the load change without somebody beside them (step 6). Poles and cloth follow the labor in many small steps instead of acts (step 4). Heat wells and other things that nobody builds behind cloth show stakes until they are done.
- In a film of days gone by, the yard shows the panels of the present state, because nobody writes them down day by day.
- Pictures were drawn without a graphics card. How fast it runs on a real one was not measured. At noon, the day of the landing has 512 draw calls and 3.7 million triangles, and day 1,500 has 705 and 4.2 million.
- **A step of the calendar costs as much as in the present trial.** On day 1,500, planning the town took 317 ms, nearly all of it to find free ground for rocks. It takes 93 ms since rocks ask only the streets near them, and the plans stayed the same to the last byte. That is time on a shared computer and only good for comparing.
