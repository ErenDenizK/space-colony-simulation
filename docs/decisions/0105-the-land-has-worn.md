# 0105: The land away from a town has worn

- **Status:** proposed, and switched off. It missed the goal that was written down first, and won a second set of views by lot clearly. `WEARS_LAND` stays `false` until two of the loved frames are repaired and the lead has decided. `?worn=1` in the address shows it
- **Date:** 2027-01-02
- **Belongs to:** R50 of [the plan](../plan.md) and C19, [depth on the ground and in the distance](../look/depth-and-distance.md)

## Context

From 1 to 24 km up, the picture was weakest. The heights of a planet come from waves of noise, and noise knows nothing of what lies above or below a place. So valleys led nowhere, flanks were smooth, and plains were sheets. An earlier sketch cut gullies as a formula of the slope. It turned flanks into mountains, but they looked combed, never joined, and left closed hollows behind.

## The goal, written down first

Twelve views, from 24, 8, 3, and 1 km up and from the hill, on worlds of different kinds. Blind judges choose the new one in at least 10 of 12, with at least one whole point more on average. Twenty steps of the way down show no jump. A picture takes no more than 3 ms longer on an M1 Pro, or that is said as not measured. The frames that Eren loves do not get worse.

## Decision

**Water runs over the land before anybody sees it.** When a world is made, `worn-land.ts` lays three square maps of 512 cells around its town, 12, 28, and 64 km wide. On each, every cell hands on what falls on it and on all above it, and is cut the deeper, the more that is and the steeper it falls (the stream power law, solved as by Braun and Willett, 2013). The wide map comes first and hands its valleys to the finer ones, so small valleys lead into large ones, and these to the sea or off the map.

- **Between two cuts, slides and creeping soil follow,** and a share of what was worn away rises again. Without that share, mountains became plains before they had valleys.
- **Hard rock stands.** In the first picture, Mars had lost its layered walls and looked like soft clay. A wall of rock gives way eight times more slowly now.
- **The mesh, the light, and the color read one map.** So no light says something that the outline denies, which was the fault of the old steepening. Its share goes down where land has worn.
- **Hills far from the town throw shadows.** The maps of shadows end 6.5 km from it. Beyond, the worn map knows for each cell whether a hill stands before the star. It is drawn anew when the star has turned by a quarter of a degree.
- **Hollows see less of the sky.** Under thick air, most light comes from there, and without this the valleys of a dusty world vanished.
- **The world decides how much,** through its air, sea, frost, and shell of ice (`wearOf`). Without air there is none: craters are all the relief there, and those pictures were the best already.
- **The town stays, and so does what it has before its eyes.** Nothing changes within 900 m of its middle, walls and buttes that it sees keep nine tenths of their form, the coast stays where it is, and the land nearby keeps its broad height, or the town would stand on a base.
- **An eye above 34 km sees the globe as before.** From 34 down to 24 km, the worn land comes in.

## What was measured

![Today on the left of each pair and worn on the right. Above, the twelve views that were fixed first, and below, twelve worlds by lot](../look/the-land-has-worn.jpg)

Six blind judges without any context, two for each round. All pictures were drawn in software, 960 x 600, quality medium.

| | Chosen of 12 | No difference | Today | Worn |
|---|---|---|---|---|
| The twelve views fixed first | 7 and 7 | 1 and 1 | 5.4 and 5.2 | 6.1 and 5.9 |
| The same after one round of repairs | 6 and 9 | 2 and 2 | 5.6 and 5.1 | 6.3 and 6.0 |
| **Twelve worlds by lot, after the repairs** | **11 and 11** | 1 and 1 | 4.6 and 4.5 | **6.8 and 6.5** |

**The first goal was missed,** and it stays missed. Of its twelve views, r2 has no air and stays the same to the byte, smog hides all land on Titan, and the two from the hill hardly change. Where mountains or valleys fill the picture, the gain was large there too: 3 points on r11 from 3 km, 3 and 3.5 on r73798 and 2 and 2.5 on Maren from 8 km.

**The second set was drawn by lot after that,** to learn what happens on worlds that nobody had looked at: the first twelve from seed 9000 on that have air and land, from 24, 8, 3, and 1.5 km, in directions by lot. So it says nothing about the other 13 of those 25 worlds, where nothing is worn, and nothing about the hill. Nobody saw a picture of it before the judges did. In the one tie, clouds cover everything.

**A picture takes -0.5 to 0.8 ms longer on the M1 Pro in eight of ten views,** and 2.7 ms on Maren from 24 km, of 22 to 72 ms. Measured at 1440 x 900 on r73798 and Maren, from 24, 8, 3, and 1 km and from the hill, as medians of 31 pictures. r73798 from 24 km came out 8.6 ms faster, which cannot be true: it was the first view after loading, and the Mac was busy that night.

**A world takes about 2 s longer to make there:** 2.7 to 5.0 s on r73798, and 5.0 to 6.9 s on Maren, each measured once. The maps hold 10.5 MB.

**The frames that Eren loves** stay as they are where the town fills them. One loses something: in `wind-home`, the pale mountain on the left horizon is gone, because crests far away wear down by some tens of meters.

`volcano-evening` changes as well: its river of lava now dips through a valley and climbs out of it, which no lava does. `volcano-noon` gains gullies, and `mars-above` a little relief. Eleven of the 23 frames were drawn, those with open land in them first, and the other seven hardly change.

**The way down shows no jump.** r73798 was drawn at twenty heights from 30 km to 200 m, and at each again one hundredth lower. That small step changes a picture by 1.2 to 5.2 of 255, against 1.1 to 5.2 today, most between 3 and 6 km, where there is more to see. Below 1 km both are the same. Nobody has looked at a film.

## Left out, and why

- **Highlands around the town,** so that more ridges stand behind one another from the hill. Skylines hardly rose, because the ground of so small a planet bends away too fast, and Mars became softer.
- **A second set of gullies from far above.** `landAfar` draws its own along the slope of the triangles. Along the slope of worn land, both crossed like a hatching, so they fade where land has worn.
- **Old craters on worlds without air.** They looked like rows of cookies beside the ones that are there.

## What speaks against it

- **A world takes 2 s longer to make.** The worker does it, so the page does not stand still, but whoever lands waits.
- **From the hill, little changes,** because the ground near a town stays as it is.
- **From 24 km it can be too much.** One judge called r95825 crumpled paper, with straight creases and hard shadows, and both saw rims of mesas that look embossed.
- **After a jump in time, the shade of far hills is worked out for all three maps in one picture,** with up to 40 steps for each of 262,144 cells in each of them. What that picture costs is not measured.
- **The shade of far hills moves in steps** of a quarter of a degree of the star. Close to sunset that may show. Nobody has looked at a film of it.

## What a next round could try

1. Mountains far away keep the height of their crests, which brings back the one in `wind-home`, and lava follows the valleys or fills them.
2. Less steep light from 24 km (`FAR_STEEPER`), where the judges saw creases.
3. The ripples on open ground, which all six judges named, often in both pictures of a pair. They are older than this page.
4. Forms between 900 m and 2.5 km from a town, which are the ones that somebody on the hill sees.
