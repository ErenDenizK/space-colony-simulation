# 0020: What stands shapes the ground

- **Status:** proposed
- **Date:** 2026-12-25

## Context

Houses stood on the ground like cups on a table. Nothing said that wind had blown here for forty years, or which door somebody uses. Around each foot ran the same dark smudge on every world. Somebody who knows nothing about the colony should be able to tell from the ground alone where the wind comes from, where people walk, and whether anybody is left.

This record covers the form of the ground, half a meter and more. Record 0023 says who owns what is smaller.

## Decision

- **One formula, one map.** Everything that stands in the wind is drawn into one image with one formula, in `src/view/shaders/settled.ts`. The image holds height, wear by feet, coarse ground, and damp. Half of it is the town, the other half lies around the eye. The mesh, the light, the prints, and the feet of people all read it, so they agree.
- **`Footing` gives the reasons.** Wind above what lifts sand makes drifts. Snow lies higher and farther out. Rain makes a drip line. A shell that gives off warmth clears the frost around it. Without wind there is no drift at all: people push soil against their walls there, and leave a gap at every door.
- **The foot of a wall is measured.** `src/view/foot.ts` reads it from the mesh of the object. Nobody has to keep a table of widths.
- **Time does the rest.** A drift comes close to its final shape over some years. As long as somebody lives in a house, the door stays free. After the last one, its ground is no longer cleared, and the drift closes over the door.
- **A house stands on level ground.** People dig on the upper side of a slope and fill the lower one. Before, a house on a slope hung in the air or sank into it.
- **Ways are a net, and people walk on it.** Paths that run side by side join and share corners. Whoever walks takes the net, and a way that many use costs less than open ground. Where ways meet, the deeper wear counts and nothing adds up twice.
- **The mesh near the eye is finer.** The planet's mesh has steps of 2 m, too coarse for a drift one can stand beside. A second mesh around the eye has steps of 25 to 50 cm. It takes the mean of the map over its own step, because anything narrower would show triangles. Farther away, ways are only light and no relief.
- **Without air, the skirt around a stone is the same on every side.** Small impacts come from everywhere. They round its edges and throw the ground against its foot, so nothing there points in one direction.
- **A stone lies along its slope.** On ground that is too steep for loose rock, none is placed.
- **What is wider than a hand is a body.** Skin only bends the light, and a stone of a meter that is only skin looks like a lid. Such stones are bodies around the eye, in `src/view/near-stones.ts`. They come from the place, so they lie where they lay when somebody returns.
- **One form of rock for all.** Boulders, stones around the eye, and the thousands of blocks on the slopes share six forms and one color. Within 120 m of the eye, a finer body takes the place of a block, and its shape and color stay.
- **Loose stones need a reason.** They lie around the block that they broke off, where the wind has dug, and in the beds of old water. Wide places have none. Each one sits deep in the ground, with a dark foot, and ripples bend around it.
- **Loose sand and thin snow gather in the same hollows.** Ripples come in pockets of sand that fade out within meters, and between them the ground is swept flat. Snow fills the hollows up to one level, the troughs of the ripples first, so its rim is thin.
- **Every heap runs out.** What has rolled and washed down lies around the soil heap in a hollow foot, with the largest blocks farthest out.
- **Water stands in few places.** It needs level ground in a low part of the land, or a rut or a print. On a slope, it leaves soft, dark streaks. Its outline comes from the same few hollows on every map, so a puddle far away is a calm sheen with a dark bank.

## Consequences

- The ground shader reads no more images than before, 15 in all worlds that we drew.
- A house that somebody left tells it before any text does.
- New objects need nothing but a mesh. What must not get a drift goes on the list `PASSING`.
- The shape of a drift is a picture of one, not a computed flow of air. Two houses close together do not change each other's wind. Their drifts simply add up.
- A drift reaches the feet of people, but it does not slow them or block a door in the simulation.

## What was tried and dropped

- **Drifts from the box around an object.** Ropes and porches made the box far larger than the walls, and the sand kept away from the house.
- **A trench of 30 cm for every way in deep snow.** In a street with few houses, it looked like a system of ditches. Wind now fills it, and snow gets nearly no rim.
- **Ways as relief in the coarse mesh.** Steps of 2 m cut them into teeth.
- **Soil heaped all around a house.** On worlds without air it closed the doors of the living.
- **Water in thin, winding lines down a slope.** It looked like the grain of wood.
- **Puddles with fine outlines on every map.** The coarsest map has steps of 42 cm, and a hard limit on finer noise cut its puddles into stairs. White scraps covered 8 to 15% of the ground, and their pattern came again every 71 m.
- **Ripples everywhere.** Equal ripples on all open ground looked like a fingerprint, and hid the drifts that tell where the wind comes from.
