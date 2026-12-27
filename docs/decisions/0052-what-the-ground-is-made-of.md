# 0052: What the ground is made of

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Two worlds can look alike and end differently, because one has ice in its ground and the other has none. The drawn world Vemuta (`r2`) and its twin without ice have the same plain, and in the ordinary picture nobody can tell them apart. Water costs 0.89 kWh/kg on one and 16 kWh/kg on the other. A visitor should be able to ask the picture: what is this ground made of?

## Decision

An eye for the ground. Its model is the enhanced-color photograph of a probe: a picture with real relief and shadow whose small differences in color are stretched. It has five kinds of ground and no legend.

| Seen | Means | Comes from | Standing |
|---|---|---|---|
| Pale glacier blue, broken by dust | Ice in the ground | `waterKilowattHoursPerKilogram`, where `facts.water` is ice or ice in the ground | Amount computed, and so is how much ground is blue. Which patch is bare follows slopes and chance |
| Deep blue, nearly black | Open sea | `waterCoverage` and the climate | Share computed, coast by lot |
| Wine | Bare rock | Relief, and the share of rock in the basins that `groundLook` mixes | Estimated. Which basin is by lot |
| Ivory | Frozen air | `frostBar` and the pressures at which gases freeze, as in `climateLook` | Computed by latitude |
| Gray, or a little warmer | Loose ground. It is warmer where rock is in reach, and neutral where it is not | `farRock` | Computed |

**Wine says nothing about ore.** The colony's rules ask only whether rock is in reach at all, and this answer is in the tone of the loose ground, so it shows on every world, also where no rock lies bare.

**The color of ice follows what water costs, not the share of ice.** Costs span a factor of twenty, and most of the step lies between no ice and a little. So the scale is one of ratios, from 16 kWh/kg, where nothing shows, to 0.7. An ice share of 0.16 is clearly blue. The same number decides how much of the ground shows ice at all, so a little of it lies in few places and not everywhere at half strength.

**Ice ends at a temperature and never at a town.** It goes between 268 and 278 K of the mean at that latitude, on every world. The width is invented. An earlier design let it end a few kelvins above the temperature of the town, so the border followed whoever settled. Where a town digs ice although its latitude is warmer, the ground around it keeps its ice out to some kilometers, because the simulation says that it is there.

**The eye shows the world as it was found.** What people have dug is not shown here.

**The heap beside a town is dry.** Soil that people have heaped up is drawn as loose ground and crushed rock without ice, because they dug it for its water. So it is the one place where a visitor sees what stays behind when the ice is gone.

**Lamp gold belongs to people.** Whatever they built is gray, and their light keeps its color. A lamp is what is warm, bright, solid, and without thick air before it, so twilight does not count as one.

## How it is drawn

- The functions that paint the ground get shares instead of colors: red is bedrock, green is loose ground, blue is frost. So every border lies where the ordinary picture has it. What those functions multiply in, such as grain and drifts, is left over as the sum of the three and is the brightness of the photograph.
- One pass draws the ground, and one the screen. In the first, buildings and people are drawn as holes, so what they cover is left to the finished picture. An earlier version compared the depth of the finished picture and painted over greenhouses that are only a few pixels high. Things are developed a little brighter than in the ordinary picture, or a town would sink into ground of the same gray.
- Ice shows on slopes that face the cold, in hollows, on the floors and rims of craters, and where a young crater has thrown out what is below. Dust slides off steep ground. How much ice there is follows from the simulation. That it shows there first is what probes have found on Mars, and here it is a choice, because the simulation knows only one share for a whole region.
- **What is chosen for display:** which small patches lie bare, beyond what slopes decide, and the finest relief. Both come from one field with shapes of all sizes, whose smallest ones are a few pixels wide at every distance. High spots are bare and hollows hold dust, and both throw light and shade. Without this relief, all colors looked like paint. Around a town and from orbit it is weaker, because there it would drown out houses, craters, and basins.
- The light is white, with the real direction and shadows of the star. A low star is exposed as a photographer would. Under a high star, a part of the shading is done as if the light came lower from the same side, because maps are photographed that way. By night the brighter side of the sky lights the land far more than it really does, or the colors could not be told apart on a phone. What is brightest is held back, as film does it, and colors are stretched further, so that frozen air stays ivory and brighter than dust. What only the sky lights is a little blue then, or frozen air would look like sand. A test compares the kinds of ground after this step.
- From far away a wall is a line around a hill and would look like a contour on a map, so there most of it gives way to the ground behind it.
- Around a town, ground that is full of ice is cracked into polygons with dust in the cracks, as probes have found on Mars. Their size of 15 meters and their pattern are chosen for display.
- Cracks between plates of ice are ice.
- A world of clouds has no ground, and the pass that draws the air draws its deck. So the last pass gives the deck its color: blue where droplets are the water supply, by the same scale, and otherwise graphite.
- A little noise lies over the ground, as in every stretched photograph.
- Smog before the sky is darkened. This eye sees through it to the ground, and it would shine like a lamp around it.
- The picture first fades to a gray photograph. Then its light goes over, and the colors rise.

## What did not work

- **Patches cut out of noise at a threshold** read as camouflage, from orbit and above the town.
- **Filled basins with sharp shores** in the design made ice look like an ocean and rock like a map of treasure.
- **Noise whose sizes all lie along the same axes** showed its grid and looked like canvas or fur. Each size now lies at another angle.
- **Holding back bright ground by night** made frozen air darker than dust. The test looked only at the palette and stayed green.
- **Mixing blue ice and ivory air** gives gray. On a frozen sea, each has its own patches.
- **Finding lamps by their hue** made Titan's whole heap a lamp, because under an orange sky everything is warm. What counts now is how much warmer a place is than its surroundings.

## Consequences

- While the eye is open, the ground and all buildings are drawn a second time, and one more pass over the picture follows. Buildings cost as many draw calls as in the ordinary picture, with a much shorter program. Shut, it costs nothing.
- The ground program reads 9 textures, that of things at most 9, and the last pass 5. A pixel of open ground reads up to 28 more texels than the ordinary ground, for the field and its relief. How smoothly this runs on a real graphics card has not been measured.
- `Sight.look` is new, so that this eye also works where nobody lives.
- A colony changes little here: its ways, and the ground that reactors keep free of frozen air.
- `ground.ts` repeats three rules of `look.ts` that are private there: frost of water, frost of air, and rock in the basins. Tests compare the first two with the ordinary picture.

## Sources

- On HiRISE pictures, ice in a steep slope is bright blue in enhanced color although the ground is probably reddish, and dust lies over ice nearly everywhere else ([ESP_066552_1215](https://www.uahirise.org/ESP_066552_1215), read in an excerpt).
- The color is exaggerated to make differences between materials easier to see ([JPL](https://www.jpl.nasa.gov/images/pia22077-underground-martian-ice-deposit-exposed-at-scarp/), read in an excerpt).
- That frozen nitrogen on Pluto is cream in enhanced color, and that ice from below shows around young craters, is from memory.
