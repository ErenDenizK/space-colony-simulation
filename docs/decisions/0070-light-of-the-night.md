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
- **The lamp takes the star's place, and each piece of land decides for itself.** Where the star is gone, the same maps, craters, and relief serve the lamp. So a giant lights the land from dusk on, and one picture can show the last of the day beside a night under a giant. As long as the star can still reach a place that the maps show, they stay with the star, and the lamp shines there without shadows.
- **A lamp stands where it stands.** All worlds are small in the picture, with a radius of 28 to 57 km, so 10 km of flight turn the sky by 10 to 20 degrees. A giant keeps one direction for the whole planet and sets behind each horizon. The band goes around all of the sky, so it lights each place from its own brighter side and draws no bright and no dark half of a planet.
- **Two lamps never swap in one step.** A giant goes with its own light, as long as any land in the picture has some of it (`landInSight`). Then the band begins to shine, and it has all of its light once the giant stands 3 degrees below all of that. In between, all light comes from everywhere.
- **A lit window close by dazzles** (`Town.dazzleAt`). An eye that stands before one has closed for it, as a camera would, and sees nothing of what the band alone shows. A giant shines on.

**3. Lava and lamps light what is beside them.** A flow throws red light on the ground, strongest on slopes that face it. Each building with light in it stands in a weak pool besides the small ones below its windows. It ends before the next one begins, so from above one sees homes and not embers.

## What is chosen and not measured

- **Light from one side counts 24 times** against light from everywhere. By its own light, the band of stars would lead by so little that land has no shape. A camera shows that shape after minutes, and no eye does. Which lamp is the brightest does not depend on this. Under stars, a slope of 20 degrees that faces the band gets 2 to 3.6 times the light of one that turns away, and under a giant up to 10 times. With more, the land under stars looks like a moon in sunlight.
- **The band's light comes in from 6 to 13 degrees above the horizon.** Its side is the true one. From its true height, a plain would show no shape. Where the band stands straight above, it has no side, and the light is even.
- **The band counts as a lamp 35 degrees wide.** So under stars only what touches has a shadow, and no hill throws one. Holes get darker, because a rim hides low light first.
- **The eye opens for each night until land looks about the same** (`nightGain`): wider over dark land and from high above, less over snow and under a giant that fills a good part of the sky. Near the ground, the soil around the town counts, and from above both soils of the world. It stops before it is done, so dark worlds stay darker.
- **A night with more light looks a little brighter:** 8% for each hundred times. In truth, a night under a giant can have a million times the light of one under stars alone. Here it looks a quarter brighter, and the rest shows in the shape of its shadows. More than that paled the sky over Maren, and that night is loved for its dark.
- **A shadow keeps at least a quarter of the light on a gentle slope that faces the lamp.** It stands for light that comes back from lit ground.
- **The light is silver, and things lose 72% of their color.** Eyes see little color at night. On land, the sky's own light gives up 40% of its blue as well, and all of it stays beside a lit window. Sunlight that a giant sends looks cooler than it is, because a wide open eye sees blue better than red.
- **The eye closes for smog that it sees from above,** to 40% of what it lets in elsewhere. Titan's haze glows all night with light of the star, far behind the edge of a planet this small. From 4 km up, that glow is brighter than the land, and a night with an open eye looked like a dull orange day. Below 50 m nothing of this counts.
- **Lava and lamps are held back so that they do not burn out,** lamps by an estimated ten thousand times beside starlit ground. By that measure their light would end after a few steps. So what they throw on the ground is stronger than what they show of themselves. The weak pools around homes reach 45 meters. An eye near the ground sees 30% of them, and one from 300 meters up all. Beside a lit window the eye has closed for that, and the snow around a home stays blue.

## Why not

- **A moon for every world.** See above.
- **More blue light from everywhere.** It lies over all as a veil. Extra light has to have a direction.
- **A second set of shadow maps for dusk,** when star and lamp both count. It would cost a picture as much as its town does.
- **Exposure from the picture itself.** It would flicker with every lit window.

## Consequences

Measured in pictures of 480 x 300 at medium quality, drawn without a graphics card. Brightness goes from 0 to 255, and the ratio is that of the 95th to the 5th percentile.

| View | Mean before | Mean after | Ratio before | Ratio after |
| --- | ---: | ---: | ---: | ---: |
| 12b, a dead town from above | 3 | 9 | 2.5 | 2.8 |
| 09a, from 30 km | 2 | 23 | 2.7 | 1.9 |
| 09b, from 31 km | 2 | 26 | 2.9 | 2.2 |
| 12c, from 2 km | 6 | 24 | 2.5 | 2.6 |
| 06a, from 3 km | 10 | 22 | 2.6 | 7.8 |
| 01b, a town at sea from 4 km | 10 | 23 | 6.9 | 2.9 |
| 03d, from 2 km | 29 | 30 | 2.1 | 6.0 |
| 11a, lava from 5 km | 31 | 35 | 2.3 | 2.1 |
| 11d, a town beside lava | 20 | 31 | 2.7 | 2.1 |
| 06b, among homes | 23 | 34 | 2.0 | 3.9 |
| 06d, on the ground | 22 | 18 | 2.1 | 3.9 |
| 03c, a plain from 58 m | 31 | 37 | 1.5 | 1.9 |
| 10d, snow from 75 m under haze | 56 | 41 | 2.4 | 2.8 |
| 11b, old lava from 69 m | 32 | 19 | 1.4 | 1.5 |
| 02d, snow under thick haze | 54 | 39 | 1.6 | 1.7 |
| Titan from 4 km, under smog | 36 | 35 | 1.6 | 1.7 |

- **03c and 10d stay under the goal of 4,** with 1.9 and 2.8. Both show a plain that has one color, under nothing but stars. Craters and tents have a lit side and a shadow there now, but they fill little of the picture. An earlier try with more light from one side brought 2.1 to 03c, and its plain looked as if a moon shone.
- **The darkest soil got darker.** 11b shows old lava under a giant that stands high. Before, the sky toward the giant counted 2.4 times on level ground, by an accident of its formula. Now there is no low light, no lamp, and little relief, so it is a dull, dark plain.
- **Hills that are smears stay smears.** 05c, from 0.8 km, keeps its mean of 12. Light cannot draw forms that the ground does not have (repair 7).
- **Lava:** in 11a, the first 100 m beside the flow are 1.7 times as bright as ground 200 m away on its upper side, and 1.1 to 1.2 times on the lower one, where the soil is dark. Before, they were darker than that ground. The goal was twice. It was read from pixels of 17 m, so it is rough.
- **The loved nights stay close to what they were.** Their means differ by 2 of 255 at most. The snow in front of `home-starless`, `night-round-window`, and `neral-window-night` keeps its brightness and its blue to within 2. Footprints far from the window are a little softer there.
- **What it costs, counted from the code:** no new pass, no new texture, no second set of maps. Under a wide lamp, a pixel of the ground asks the shadow maps with 4 rays of 5 reads each, or with 8 where the first four do not agree, so 20 to 40 reads against 4 to 25 by day. Where two maps overlap, chance picks one for each pixel, so none pays twice. Under stars, nobody asks the widest map. Before, a deep night asked for none of this.
- **The maps cost by night what they cost by day.** All four are drawn when the lamp has turned by a quarter of a degree, or by up to 4 degrees for the band. The two finest follow whatever moves, and an eye that slides asks for one more map in a picture. The picture that draws all of them has 6.5 instead of 1.0 million triangles 390 m above Mars, and 7.5 instead of 3.8 close to its ground.
- **Nobody has timed it.** No graphics card was at hand.
- **Halos have no steps any more.** The light of far lamps was stored too small for a half float, and around the town on Titan it ended in nested octagons. It is stored as bright as the eye sees it now, with the same sums.
- **Merging:** the light of day does not change. `nightGain` takes no part of it, and `dayInSight` is 1 wherever the star is up below the eye.
