# 0105: The land away from a town has worn

- **Status:** proposed. It is built and switched off (`WEARS_LAND`), and `?worn=1` in the address shows it. Nobody has judged it yet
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
- **The town stays.** Nothing changes within 900 m of its middle, the coast stays where it is, and the land near the town keeps its broad height, or the town would stand on a base.
- **An eye above 34 km sees the globe as before.** From 34 down to 24 km, the worn land comes in.

## What was measured

Not finished. All 408 programs of the graphics card linked before the merge with the main line of 2 January, with 15 textures at most. The maps take 2.6 to 4 s in Node on a busy cloud machine.

## Left out, and why

- **Highlands around the town,** so that more ridges stand behind one another from the hill. Skylines hardly rose, because the ground of so small a planet bends away too fast, and Mars became softer.
- **Old craters on worlds without air.** They looked like rows of cookies beside the ones that are there.

## What speaks against it

- A world takes some seconds longer to make, in the worker.
- From the hill, little changes, because the ground near a town stays as it is.
- No picture of it has run on a real graphics card.
