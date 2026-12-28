# One weather, from space down to the street

The design of [C28](board.md#work-for-the-mac), begun on 27 December 2026. **Nothing here is built.** Step 1 begins when the water of C25 is one. It belongs to [weather by its causes](worlds-and-weather.md) and to the water of C25.

Eren: whoever looks at the planet has to be able to read the weather there, because it belongs to clouds that move over the whole planet. A simulation has to be one whole, from near and from afar.

## What is wrong today

Seen in the code and in [four pictures](../look/storm-from-space.jpg):

- The clouds are laid out once for each world and never move (`buildCloudMap` in `src/view/clouds.ts`). One number, `turn`, picks a moment with a gap over the town, for ever.
- A storm is one number for the town (`opticalDepth` in the state). The picture turns the whole sky of the planet thicker with it (`cloudsIn` in `src/view/weather.ts`).
- The rules draw a storm by lot on the day on which it begins. Nobody could see it come, because it does not exist before.

## What is there to build on

The layout of the clouds already has what a weather needs: 4 to 13 whirls, each with a place, a size, and a twist, belts that follow from the rotation, and the side of a star that never moves. They lack only time. The sky over the town reads the same map as the view from space, so whatever moves there comes over the town by itself.

## The design

A doubter took the first version apart on 27 December, with scripts and pictures. What follows is the second version. Measured there means: in Node, on a busy machine, without a graphics card.

**1. A list of weather systems, in the core** (`src/core/planet/weather.ts`). `systemsOn(planet, luck, day)` gives what is under way on a day. Each system has a kind, a place, a size, a strength, a birth, a way, and an end. The list follows from the planet, the luck of the colony, and the day alone, so any day can be asked for, in any order. Ways follow the true axis of rotation. The map of a world whose star never moves has the star at its pole instead, so its list is turned before it is drawn.

| Kind | Where it comes from | How it goes | Drawn by |
| --- | --- | --- | --- |
| Whirl with its front, a long band of cloud | A sea or wet land, and a rotation that is quick enough | Drifts with the wind of its latitude, winds up, and fades within about five days | The map of clouds |
| A spell of storms | Several whirls that follow each other under standing cloud | As long as the storm in the record | The same |
| Rain at its place | A star that never moves | Stays under the star, swells and fades, and sends off single showers | The same |
| Dust | Dry ground, thin or dry air | Begins in one region. Most stay there. A few join and take the planet, and then it settles | The air, not the map: Mars has hardly any cloud |
| Updrafts | Air of a floating town | Circles the planet with the wind | The air as well: Venus has no map |

**2. Weather is renewed, not wound up.** Whirls that only go on turning look right for a day, like marble after two, and like watch springs after four. Two layers that are each renewed every 2.5 days, half a turn apart, look like weather on every day that was tried ([left: wound up, right: renewed](../look/weather-rules.jpg), days 0, 0.25, 1, 2, 4, and 8).

**3. The small map belongs to a moment, and the large one is drawn from it strip by strip.** A small map takes about half a second in a worker, and twice that with two layers. At a week an hour, one for every six hours of the colony is due every two minutes, which is under 1% of a core. Between two of them, the shader blends **where the weather came from**, and then asks the noise. To blend the two finished maps instead would take away 30% of the fine contrast in the middle, so the sky would blur and sharpen every two minutes. The ranks that keep the share of the sky under clouds are worked out anew for each small map (9 ms). No other program needs another texture.

**4. One speed.** The drawn planet is about a hundred times too small, so a front crosses the roofs at 9 to 14 m/s at a week an hour, which is an ordinary wind. The first version feared that clouds would race. It is the other way round: the heaps of today drift about eight times too fast. They will go with the front. From space, clouds move by 0.1 pixels in a second, so motion is judged by ten minutes shown in twenty seconds.

**5. A front has to look like one from below.** Today, small clouds fade out within 5 km of the town, so that it stands in a gap, and a wet storm adds white fog. Where a system covers the town, the gap gives way, the base of the clouds gets darker, and the fog goes. Seen from high above, the storm is in the map and no longer in the haze of the whole planet.

**6. Faster years.** At a year an hour, a small map would be due every 2.5 seconds. So the map keeps a moment and melts into a later one.

**7. Who else reads the clouds:** the shade of the clouds on the ground (it needs a number that says that the map is new), the mirrored sky and the relief (their coarse copies have to be made in each round), the globe of the interface (it works out clouds of its own), and the page itself, which waits only for the first round. Tools that draw one picture draw all strips of its moment. Where two futures stand on one stage, the second keeps the uniform storm of today.

## What can be known beforehand

- The visitor sees a system on its way, three to five days ahead, as far as the picture shows it. That does not break [0074](../decisions/0074-nobody-knows-the-end.md): these are its first signs. They are about half an hour to three quarters of an hour for whoever watches at a week an hour.
- How strong it will be over the town stays open, because it passes north or south of it, or fades.
- Showers come without a warning. Beyond some ten days, only the season says something.
- The people know less than the visitor: what they see from the hill. A mast, and later an eye in orbit, could tell them more. That is an idea, not part of this.

## Steps

| | Step | Gate |
| --- | --- | --- |
| 1 | **One still moment on Maren.** The list with its whirls and one spell, made from the first day and the strength of a storm in the record. The spell has a front of its own. The gap over the town opens under it, the base darkens, the fog goes, and the planet no longer thickens as a whole. Without a storm, the old whirls stay to the bit | **Three pictures of one moment:** from space, from the hill, and from the street, which is wet by the water of C25. A stranger finds the town's weather in the picture from space. Loved frames on calm days do not change |
| 2 | **Motion:** two layers that are renewed, strips, one speed | Ten minutes from space and of the small window, shown in twenty seconds, on a real card. No step, no blur that comes and goes, at most 1 ms for a picture |
| 3 | Rain at its place on TRAPPIST-1e, and dust that begins in one region of Mars, in the air | The same three pictures for each |
| 4 | **The rules read the list:** storms are what passes, so they exist before they arrive. New rules, one time, and only after the founding is merged, because every colony takes another course | As many colonies live for a century as before, within the spread of luck. The council no longer wants power for a long storm on its first day |
| 5 | Rain wets the ground by the one account of C25, and fills what stores water | Before, during, and after, in the same street |

**Until step 4, nobody sees a storm come days ahead.** The rules draw it on the day on which it begins, and a living colony is computed only up to today. So until then, a system is born upwind on that day and reaches the town within the four days in which a storm rises today. It never reads its end before that day has passed. Ordinary whirls pass beside the town, because the record knows nothing of them.

## What speaks against it

- **A calm town in a gap was chosen for its beauty.** With real weather, the first view of a world may be gray. The page can open on the day that the list gives, and yet rest a moment on a clear one when nobody has asked for a day. The loved frames need days that are clear in the list.
- **Storms of 10 to 160 days** are right for dust and wrong for rain. Step 4 makes wet storms short and frequent, which moves the balance of every wet world.
- **Eren's first wish is beauty.** Clouds that move are worth nothing if they look worse than the still ones. The still map took days to get right, so its look is the bar.
- **The four loved frames of the volcano** stand in a storm of the record, so step 1 changes them. They move to a calm day first, or Eren sees both.
- Not measured yet: what one strip costs on a real card.
- Clouds from above ([C16](board.md)) take the side of a small cloud from `fairHeap`, which `cloudBorder` in `air.ts` notes by the way. Whoever changes `cloudBorder` keeps that line.
