# 0052: What the ground is made of

- **Status:** proposed
- **Date:** 2026-12-26

## Context

Two worlds can look alike and end differently, because one has ice in its ground and the other has none. The drawn world Vemuta (`r2`) and its twin without ice have the same plain, and in the ordinary picture nobody can tell them apart. Water costs 0.89 kWh/kg on one and 16 kWh/kg on the other. A visitor should be able to ask the picture: what is this ground made of?

## Decision

An eye for the ground. Its model is the enhanced-color photograph of a probe: a picture with real relief and shadow whose small differences in color are stretched. It has five kinds of ground and no legend.

| Seen | Means | Comes from | Standing |
|---|---|---|---|
| Pale glacier blue, broken by dust | Ice in the ground | `waterKilowattHoursPerKilogram`, where `facts.water` is ice or ice in the ground | Amount computed. Which patch is bare is drawn by lot |
| Deep blue, nearly black | Open sea | `waterCoverage` and the climate | Share computed, coast by lot |
| Wine | Bare rock | Relief, and the share of rock in the basins that `groundLook` mixes | Estimated. Which basin is by lot |
| Ivory | Frozen air | `frostBar` and the pressures at which gases freeze, as in `climateLook` | Computed by latitude |
| Gray, or a little warmer | Loose ground. It is warmer where rock is in reach, and neutral where it is not | `farRock` | Computed |

**Wine says nothing about ore.** The colony's rules ask only whether rock is in reach at all, and this answer is in the tone of the loose ground, so it shows on every world, also where no rock lies bare.

**The color of ice follows what water costs, not the share of ice.** Costs span a factor of twenty, and most of the step lies between no ice and a little. So the scale is one of ratios, from 16 kWh/kg, where nothing shows, to 0.7. An ice share of 0.16 is clearly blue.

**Ice ends at a temperature and never at a town.** It goes between 268 and 278 K of the mean at that latitude, on every world. The width is invented. An earlier design let it end a few kelvins above the temperature of the town, so the border followed whoever settled. Where a town digs ice although its latitude is warmer, the ground around it keeps its ice out to some kilometers, because the simulation says that it is there.

**The eye shows the world as it was found.** What people have dug is not shown here.

**Lamp gold belongs to people.** Whatever they built is gray, and their light keeps its color. A lamp is what is warm, bright, solid, and without thick air before it, so twilight does not count as one.

## How it is drawn

- The functions that paint the ground get shares instead of colors: red is bedrock, green is loose ground, blue is frost. So every border lies where the ordinary picture has it. What those functions multiply in, such as grain and drifts, is left over as the sum of the three and is the brightness of the photograph.
- One pass draws the ground, and one the screen. Buildings and people are not drawn again. The ground reads how far away the finished picture is and leaves out what stands behind something.
- Rock and ice break through the dust along a field that has shapes of all sizes, from 7 km to 1 m, so at every distance the smallest ones are a few pixels wide. This is a choice of display. It replaces smooth areas, which look painted.
- The light is white, with the real direction and shadows of the star. A low star is exposed as a photographer would. By night the brighter side of the sky lights the land, about as much as a full moon would, or the colors could not be told apart on a phone.
- From far away a wall is a line around a hill and would look like a contour on a map, so there most of it gives way to the ground behind it.
- Cracks between plates of ice are ice.
- In the clouds, the deck takes on some blue where droplets are the water supply, by the same scale. Otherwise it stays graphite.
- A little noise lies over the ground, as in every stretched photograph.
- The picture first fades to a gray photograph. Then its light goes over, and the colors rise.

## Sources

- On HiRISE pictures, ice in a steep slope is bright blue in enhanced color although the ground is probably reddish, and dust lies over ice nearly everywhere else ([ESP_066552_1215](https://www.uahirise.org/ESP_066552_1215), read in an excerpt).
- The color is exaggerated to make differences between materials easier to see ([JPL](https://www.jpl.nasa.gov/images/pia22077-underground-martian-ice-deposit-exposed-at-scarp/), read in an excerpt).
- That frozen nitrogen on Pluto is cream in enhanced color, and that ice from below shows around young craters, is from memory.
