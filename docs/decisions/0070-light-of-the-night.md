# 0070: Light of the night

- **Status:** accepted, and Eren judges it in the pictures
- **Belongs to:** repairs 1, 3, and 6 of [the 48 views by lot](../look/lots-1226.md)

## Context

Strangers gave the night views 2.8 of 10. From a few kilometers up they were black, because the eye had settled for a sunlit planet that was not in view. Near the ground they looked like a blue filter over flat land. The light of the night came from everywhere, so craters had no lit side and tents stood on nothing. Lava and lamps shone and lit nothing.

One proposal was to let a faint moon shine whenever the star is gone. Most of these worlds have no moon, so that light would be a lie. **At night, nothing shines that is not there.**

## Decision

**1. An eye settles for what it has in its picture.** From orbit it settles for the lit side, but only as far as lit land lies in the picture (`dayInSight` in `src/view/night.ts`). An eye that looks down on the night opens for the night, and it closes while the day comes in at the edge, as a camera does. A world without a star never has a day.

**2. The brightest thing in the night sky throws the shadows.** `nightLamp` compares what is there and takes its light from its size, distance, reflectance, and phase:

- **a giant** in the sky of its moon, which can send thousands of times the light of our full moon,
- **another planet**, which can throw sharp shadows where no air scatters the light,
- **the band of stars** that the sky already shows. One side of it is brighter, and where nothing else is, land gets a lit side from there.

The rest comes from everywhere: single stars, glowing air, and what clouds and air scatter. Pale ground sends some of it back up.

- **Shadows are as soft as the lamp is wide.** Dark and sharp where things touch, then wider and weaker.
- **The lamp takes the star's place.** Deep in the night, the same maps, craters, and relief serve it. As long as the star can still reach a place that the maps show, they stay with the star, and the lamp fades in without shadows.
- **Two lamps never swap in one step.** One has to be six times brighter than the next before it throws all of its shadows, so they are gone at the moment when they turn.

**3. Lava and lamps light what is beside them.** A flow throws red light on the ground, strongest on slopes that face it. Each building with light in it stands in a wide, weak pool besides the small ones below its windows, so from above a town glows between its houses.

## What is chosen and not measured

- **Light from one side counts thirty times** against light from everywhere. By its own light, the band of stars would lead by so little that land has no shape. A camera shows that shape after minutes, and no eye does. Which lamp is the brightest does not depend on this.
- **The band's light comes in no steeper than 13 degrees.** Its side is the true one. From its true height, a plain would show no shape. Where the band stands straight above, it has no side, and the light is even.
- **The eye opens for each night until land looks about the same** (`nightGain`): wider over dark land and from high above, less over snow and under a giant that fills a good part of the sky. Near the ground, the soil around the town counts, and from above both soils of the world. It stops before it is done, so dark worlds stay darker.
- **A night with more light looks a little brighter:** 8% for each hundred times. In truth, a night under a giant can have a million times the light of one under stars alone. Here it looks a quarter brighter, and the rest shows in the shape of its shadows. More than that paled the sky over Maren, and that night is loved for its dark.
- **A shadow keeps at least a quarter of the light on a gentle slope that faces the lamp.** It stands for light that comes back from lit ground.
- **The light is silver, and things lose 72% of their color.** Eyes see little color at night. The sky's own light stays blue, but it is only a part now, so blue lies in the shadows and no longer over everything.
- **Lava and lamps are held back so that they do not burn out,** lamps by an estimated ten thousand times beside starlit ground. By that measure their light would end after a few steps. So what they throw on the ground is stronger than what they show of themselves. The wide pools around homes are seen from about 25 meters up and in full from 250. Beside a lit window the eye has closed for that, and the snow around a home stays blue.

## Why not

- **A moon for every world.** See above.
- **More blue light from everywhere.** It lies over all as a veil. Extra light has to have a direction.
- **A second set of shadow maps for dusk,** when star and lamp both count. It would cost a picture as much as its town does.
- **Exposure from the picture itself.** It would flicker with every lit window.

## Consequences

Measured in pictures of 480 x 300 at medium quality, drawn without a graphics card. Brightness goes from 0 to 255, and the ratio is that of the 95th to the 5th percentile.

| View | Mean before | Mean after | Ratio before | Ratio after |
| --- | ---: | ---: | ---: | ---: |
| 12b, a dead town from above | 3 | 11 | 2.5 | 2.5 |
| 09a, from 30 km | 2 | 24 | 2.7 | 3.2 |
| 09b, from 31 km | 2 | 26 | 2.9 | 3.7 |
| 12c, from 2 km | 6 | 25 | 2.5 | 2.9 |
| 06a, from 3 km | 10 | 24 | 2.6 | 7.8 |
| 01b, a town at sea from 4 km | 10 | 23 | 6.9 | 2.9 |
| 03d, from 2 km | 29 | 33 | 2.1 | 5.6 |
| 11a, lava from 5 km | 31 | 36 | 2.3 | 2.1 |
| 11d, a town beside lava | 20 | 32 | 2.7 | 2.3 |
| 06b, among homes | 23 | 38 | 2.0 | 3.9 |
| 06d, on the ground | 22 | 19 | 2.1 | 3.6 |
| 03c, a plain from 58 m | 31 | 45 | 1.5 | 2.1 |
| 10d, snow from 75 m under haze | 56 | 43 | 2.4 | 2.5 |
| 11b, old lava from 69 m | 32 | 18 | 1.4 | 1.5 |
| 02d, snow under thick haze | 54 | 40 | 1.6 | 1.5 |

- **03c and 10d stay under the goal of 4.** Both show a plain that has one color. Craters and tents have a lit side and a shadow there now, but they fill little of the picture. A stronger curve would bring the number and take the light from every other night.
- **The darkest soil got darker.** 11b shows old lava under a giant that stands high. Before, the sky toward the giant counted 2.4 times on level ground, by an accident of its formula. Now there is no low light, no lamp, and little relief, so it is a dull, dark plain.
- **Hills that are smears stay smears.** 05c, from 0.8 km, keeps its mean of 12. Light cannot draw forms that the ground does not have (repair 7).
- **Lava:** in 11a, ground right beside the flow is 3.8 times as bright as ground some 200 m away on its upper side. On the lower side it is only 1.5 times, because the soil far from it is pale there and the giant lights it. The goal was twice. The way was read from pixels, so it is rough.
- **The loved nights stay close to what they were.** Three are 1 to 2 of 255 brighter, and the snow in front of `home-starless` and `neral-window-night` is 3 to 4 darker, with less blue in its shadows. `trappist-1e-town-dusk` changes by less than 1.
- **What it costs, counted from the code:** no new pass, no new texture, no second set of maps. Under a wide lamp, a pixel of the ground asks the shadow maps with 4 to 8 rays of 5 reads each, against 4 reads, or 9 to 25 in soft edges, by day. Before, a deep night asked them nothing. The maps are drawn again only when the lamp has turned by half a degree or a little more, so a night on Mars costs 4.0 instead of 1.2 million triangles in the picture that draws all maps, and 1.0 as before in every other one.
- **Nobody has timed it.** No graphics card was at hand.
- **Merging:** the light of day does not change. `nightGain` takes no part of it, and `dayInSight` is 1 wherever the star is up below the eye.
