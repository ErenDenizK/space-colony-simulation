# 0065: A scaffold around every site

- **Status:** accepted by Eren as the first of two steps. The scaffold took the place of a hall of cloth on hoops, which came first
- **Belongs to:** scene 1 in [the five scenes](../scenes.md), and every scene in which time passes

## Context

A building used to grow out of the ground. Its corners were cut at the height that the work had reached, so cloth tore, roofs lay flat, and doors stood in the soil. Eren saw it in the first film of the small window and asked for one of two things: cover the site, or show people who put a building together piece by piece. The simple way first, the other one later.

The first cover was a hall of cloth, drawn out over the site like a bellows. It was much larger than the house. Eren asked whether its edges go through something when it spreads, and whether somebody can walk straight through its wall. Both were true, and it was not a pretty sight.

## Decision

- **A scaffold hides the work.** People dig in poles close around the place, tie bars across, lay boards, and hang cloth on all of it, from one field to the next. What stands below changes while the cloth is closed. Then everything comes down again in the opposite order (`src/view/sites.ts`). Nobody ever sees a building that is half there.
- **It has the shape of what it covers.** The walls stand a third of a meter from the building. The roof is let down onto it until it lies closely over each part (`src/view/objects/frame.ts`). So it takes little more ground than the building.
- **It only takes ground that is free.** `src/view/site-room.ts` draws a map of everything that ever stands beside a site, of every way, of every door, and of the edge of the deck. Boards on a second row of poles, the hoist, the ladder, and what lies around find a place there, or they are left out.
- **Everything goes up at the pace of a hand.** What is longer takes longer, and all of it moves evenly. A bar begins when its pole has passed the place where it is tied, a board when its bars are there, and a strip of cloth when the one above it hangs.
- **It never leaves its place on the way up.** Each part grows out of a pole, a bar, or an edge that it touches, and stays within the place that it takes at the end (`src/view/objects/raising.ts`). So one check of the finished scaffold holds for every moment.
- **Everybody walks around a building, on any day.** `src/view/yards.ts` knows the ground of each building, with all that people ever add to it and room for a scaffold. Ways, tracks of rovers, and the last steps of whoever is outside lead around it. Nobody has to know where people build just now.
- **A door stays open or stays shut.** Those who live in a house while others add to it walk through a gate in the scaffold, straight in front of their door. The door of a new building stays shut until its scaffold is gone. So does every other door that is behind a scaffold, or whose only way leads through one, as on a raft. Whoever is inside stays there for these days.
- **It tells what it hides.** Lamps burn inside in the hours of work, and the cloth lets some of their light through, less than the windows of a home. It is bright close to a lamp, and dark at its foot and where the cloth is dark.
- **It leaves out a corner where something else stands.** A reactor is round and stands in a square, and a gangway may end in that corner. The walls and the roof then go around it.
- **One place has one scaffold.** It is measured around everything that ever stands there. The old walls go and the new ones come behind the same cloth, so nobody sees an empty lot between them, and no scaffold turns into another. Nobody adds to a house while its own scaffold stands.
- **No scaffold comes between the eye and the house it is close to.** Somebody who looks into a window keeps their view.
- **What is too tall or too light goes up in the open.** A turbine is put together on the ground and raised around its foot. Panels, poles, batteries, and shelves open from their feet.
- **It takes its time.** A site lasts at least 8.5 seconds for whoever watches. The test that nothing pops (`test/view/unbroken.test.ts`) set that number. In a film of twenty seconds, a house takes almost half of it.
- **What it blocks is worked out once.** A town on Mars has up to 489 sites at a time while years fly by, so each scaffold keeps the list of doors and ways that it closes.

`test/view/site-clearance.test.ts` guards this on five worlds without drawing: each scaffold against its neighbors, the edge of its deck, and all ways, and everybody who is outside against the scaffolds of that day. It forgives a scaffold only what the building itself does already, such as a hall that reaches over the edge of its deck.

## What was left out

- **To push people aside when they come too close.** They would slide, or jump from one side of a scaffold to the other.
- **To plan ways anew whenever a site begins.** Worn ground would move while somebody watches, and whoever is on the way would have to turn.
- **Ways that avoid scaffolds at sea.** On a raft, there is often only one way between two buildings. There the scaffold keeps closer to the walls instead.

## What comes later

People who work on the scaffold. The boards are at a height of 2.1 meters, wide enough to walk on, and there is a ladder. The designed stages of about twenty buildings exist (`objects/handover/making.md`), but baking drops the two values that they need. They belong to the work on the founding, together with people who carry and build.
