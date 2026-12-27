# One weather, from space down to the street

The design of [C28](board.md#work-for-the-mac), begun on 27 December 2026. **Nothing here is built.** It belongs to [weather by its causes](worlds-and-weather.md) and to the water of C25.

Eren: whoever looks at the planet has to be able to read the weather there, because it belongs to clouds that move over the whole planet. A simulation has to be one whole, from near and from afar.

## What is wrong today

Seen in the code and in [four pictures](../look/storm-from-space.jpg):

- The clouds are laid out once for each world and never move (`buildCloudMap` in `src/view/clouds.ts`). One number, `turn`, picks a moment with a gap over the town, for ever.
- A storm is one number for the town (`opticalDepth` in the state). The picture turns the whole sky of the planet thicker with it (`cloudsIn` in `src/view/weather.ts`).
- The rules draw a storm by lot on the day on which it begins. Nobody could see it come, because it does not exist before.

## What is there to build on

The layout of the clouds already has what a weather needs: 4 to 13 whirls, each with a place, a size, and a twist, belts that follow from the rotation, and the side of a star that never moves. They lack only time. The sky over the town reads the same map as the view from space, so whatever moves there comes over the town by itself.

## The design

**1. A list of weather systems, in the core** (`src/core/planet/weather.ts`). `systemsOn(planet, luck, day)` gives what is under way on a day. Each system has a kind, a place, a size, a strength, a day of birth, a way, and an end. The list follows from the planet, the luck of the colony, and the day alone. It needs no past and no colony, so any day can be asked for, in any order.

| Kind | Where it comes from | How it goes |
| --- | --- | --- |
| Whirl with its front | A sea or wet land, and a rotation that is quick enough | Drifts with the wind of its latitude, lives for days, turns the other way in the south |
| Dust | Dry ground, thin or dry air | Begins in one region. Most stay there. A few join and take the planet, and then it fades everywhere for weeks |
| Rain at its place | A star that never moves | Stays under the star, swells and fades, and sends off single showers |
| Belt of updrafts | Air of a floating town | Circles the planet with the wind |

Size and speed follow from rotation, gravity, warmth, and wind, as the whirls of today do in part. Rates begin with those of today (`stormsPerYear`).

**2. What passes over the town, in the core.** `overTown(systems, day)` gives cover, rain, wind, and dust there, from the list alone. It has to be cheap: a century has thousands of steps.

**3. The picture draws the same list.** The map of clouds takes its whirls from it, and the small map that the large one is drawn from exists for two moments, a few hours apart. The large one is drawn between the two, one strip at a time and without a pause, so no other program needs another texture. A cloud moves by about 1.7 km in a second at a week an hour, and a texel of the map has about 10 km. So from space nobody can see that strips are drawn one after the other.

**4. Two speeds near the ground.** At a week an hour, clouds would race over the roofs like in a hasty film. What passes, passes by the clock of the colony: cover, rain, light, and wind. The single heaps overhead drift slowly, as today, and grow or dissolve while the front passes. The strip over the town is drawn more often, so that this stays smooth.

**5. Faster years.** At a year an hour or faster, the map keeps a moment and melts into the next one. Weather that flickers says nothing.

## What can be known beforehand

- The visitor sees a system on its way, three to five days ahead, as far as the picture shows it. That does not break [0074](../decisions/0074-nobody-knows-the-end.md): these are its first signs. They are about half an hour to three quarters of an hour for whoever watches at a week an hour.
- How strong it will be over the town stays open, because it passes north or south of it, or fades.
- Showers come without a warning. Beyond some ten days, only the season says something.
- The people know less than the visitor: what they see from the hill. A mast, and later an eye in orbit, could tell them more. That is an idea, not part of this.

## Steps

| | Step | Gate |
| --- | --- | --- |
| 1 | The list, and the map that draws it. The rules stay as they are: a storm in the record becomes a system that reaches the town on its day | **One front on Maren at one moment, in three pictures:** from space, from the hill, from the street. A stranger finds the town's weather in the picture from space. All loved frames on calm days stay close to what they are |
| 2 | Motion on a real card | Ten seconds from space, and ten minutes of the small window while a front passes. No step, no racing, and at most 1 ms for a picture |
| 3 | Dust that begins in one region of Mars, and the rain of TRAPPIST-1e at its place | The same three pictures for each |
| 4 | The rules read the list: storms are what passes. New rules, one time, and only after the founding is merged, because every colony takes another course | As many colonies live for a century as before, within the spread of luck. The council no longer wants power for a long storm on its first day |
| 5 | Rain wets the ground by the one account of C25, and fills what stores water | Before, during, and after, in the same street |

## What speaks against it

- **A calm town in a gap was chosen for its beauty.** With real weather, the first view of a world may be gray. The page can open on the day that the list gives, and yet rest a moment on a clear one when nobody has asked for a day. The loved frames need days that are clear in the list.
- **Storms of 10 to 160 days** are right for dust and wrong for rain. Step 4 makes wet storms short and frequent, which moves the balance of every wet world.
- **Eren's first wish is beauty.** Clouds that move are worth nothing if they look worse than the still ones. The still map took days to get right, so its look is the bar.
- Not measured yet: what one strip costs on a real card, how long the small map takes in the worker, and whether whirls that age look like whirls.
