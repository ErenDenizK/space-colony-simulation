# One weather, from space down to the street

The design of [C28](board.md#work-for-the-mac), begun on 27 December 2026. **Steps 1 and 2 are built, and so is [the light of a storm](#the-light-of-a-storm).** Nothing else here is built. Where the design below and what was built differ, [what step 2 does](#what-step-2-does) holds. It belongs to [weather by its causes](worlds-and-weather.md) and to the water of C25.

Eren: whoever looks at the planet has to be able to read the weather there, because it belongs to clouds that move over the whole planet. A simulation has to be one whole, from near and from afar.

## What was wrong

Seen before step 1 in the code and in [four pictures](../look/storm-from-space.jpg):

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

## What step 1 does

Built on 28 December 2026, and built a second time on the same day after a stranger and a doubter had looked at it. `src/core/planet/weather-systems.ts` holds the whirls and the storm. [Decision 0084](../decisions/0084-one-weather.md) says why it is as it is.

- **A storm stands.** A low lies beside the town for as long as the record says that there is a storm. An arm of cloud winds out of it and covers the town all that time, so the sky over the town is closed between two showers as well. Behind the arm dry air winds in, and the sky opens there.
- **Each shower is a band that turns around the low,** like the hand of a clock. It has the shape of the arm. It gathers upwind and dissolves downwind, both far from the town, so none of them leaps.
- **One shape for all distances.** `passedOver` says how much of a band has passed over any place. The clouds from space, the cloud of the shower from below, its rain, and its light all ask the same function, and over the town it gives exactly the part that `showers.ts` counts. It exists twice, in TypeScript and as `armPart` in `shaders/air.ts`. A test runs the text of the shader and compares the two.
- **Its size follows from the planet:** from how far cold air flows before rotation turns it aside. On Maren the low lies 0.36 radii from the town and the arm is 11 km wide. Undine turns faster, so its low is smaller. A world that hardly turns gets a straight wall. A soft curve holds the size between 0.16 and 0.46 radii, so worlds keep their order.
- **The map held both skies** until step 2, the calm one and the one with the storm. The calm one is copied as it is. The strength of the storm blends them, and the map goes when the storm has gone.
- **A sky that is closed all over the planet stays closed.** There a storm is only deeper cloud. The first version cut holes into such worlds.
- **The eye reads the same map.** `openToward` asks the weather how much of the star's light gets past the clouds on its way to the town. So a star that stands lower than the edge of the cloud lights houses and wet ground while the sky above is closed. The shader asks the same with `openFor`, so rain glows only in front of a real gap. Before, the whole sky on that side turned yellow.
- **A storm stays shut for an eye above it.** On other days, clouds make way over the town for whoever comes down.

Left open then, and changed by step 2 where it says so:

- The low stands still while its bands turn. Step 2 gave it a way.
- Two futures on one stage share one map and the bands of the one that is drawn. The light for each town follows its own shower. Nobody has looked at that yet.
- The old whirls wind against the way in which the planet turns, and the new low winds with it. Step 2 turned all of them the right way.
- What is invented: the arm is 0.8 of its reach wide, the reach is 0.6 of the radius of deformation, and the borders of the arm are half as wide as the arm itself.

## What step 2 does

Built on 28 December 2026. `src/core/planet/weather-course.ts` says where lows are on a day, `src/view/weather-field.ts` turns that into the large weather, and `src/view/weather-map.ts` keeps it going in the picture.

**First in the small.** Strips of small maps were drawn for days 0 to 8, on Maren, on a world bound to its star, and on a closed one, before anything was built. Two renewed layers alone keep the weather fresh, but a whirl in them has no life: it is as wound up on its first day as on its last. So the winding went to the lows:

- **A low is born, winds up, and fades** within some days. Two layers of noise, each renewed every five days and half a turn apart, carry the clouds that it winds.
- **All of it goes along with the wind.** The whole sky turns around the axis at one speed, and the belts slide past each other in that frame. To move all clouds, a picture only turns the map, which costs nothing.
- **A storm lays no shape on the sky.** The first strip had an arm drawn for each low, and it looked stamped. Now a storm only makes clouds more likely over the town and less likely behind, with wide borders, and the usual swirls draw them. During a storm of many weeks, lows follow each other, and the cloud over the town stays shut from the first half day until the storm has passed.
- **Its end is not told.** `courseOn` takes the end of a storm only from the day on which the record knows it. Until then, the next low is always on its way.

**One angle for everything.** `adrift` in `shaders/air.ts` turns a place by the same angle for clouds, their shade, the mirrored sky, the heaps over the town, and the curls at their edges. A shower turns with the low that was nearest when it began. Only fog and steam still follow the wind at the ground.

**The card works the weather out, not the worker.** A small pass finds where the weather of each place comes from, and a large one draws the clouds, in 36 strips together. So no map crosses from the worker, and any day can be had at once. The worker only learns once for each world how often each value comes, about 0.1 s.

**Two moments side by side.** The large map holds one moment in two of its channels and a later one in the other two. At a week an hour they lie 24 seconds of the visitor apart, and the picture goes over from one to the other just as the clock does. Between two moments of the page, a planet seen from space rests, as before. If the clock leaps, the picture melts in 1.5 s. While years race by, it melts from one weather into a later one, and the sky never turns faster than 0.03 radians in a second.

**The sky over the town is what the weather gives.** The gap for ever is gone. On Maren, open, broken, and gray hours follow each other within days. The eye gets used to the cloud that is really there.

**A first visit rests on a clear day.** `src/view/clear-day.ts` looks through the first six days for one on which half of the sky in the picture from the hill is open. A link that asks for a moment, a life, or a question, a second landing, and the shared colony keep their day. Counted for 200 lucks each, without storms: Maren is clear at once in 128, moves by a median of 0.75 days in 71, and stays gray in 1. TRAPPIST-1e: 82, 116, and 2. On a nearly closed world of the lot (r18), 184 stay gray. Before a colony has landed, the weather goes by one luck for everybody, so that the live planet has the clouds of its still picture.

**An evening glows only through a gap.** Overhead clouds made two old shortcuts visible. A star that had set lit every cloud from below, so a closed sky burned out in beige. `openFor` now asks whether the light found a way in, and a gray evening is gray, while broken clouds glow in front of dark ones. One case is still wrong: for about an hour after sunset, a deck that is closed only nearly can still turn flat beige. And clouds right above the town had smooth, cut borders, because they were read as coarsely as distant ones. Straight up, they now show all that the map knows. On a slanted ray they may not: a border finer than a step of the march comes apart in layers, like fingers.

Measured on the M1 Pro of the workshop, headless Chrome, 1440 x 900:

| | |
| --- | --- |
| One strip | 0.1 ms in the middle, 0.2 ms in 19 of 20. The clock of the browser counts in steps of 0.1 ms, and an empty read takes as long |
| A whole picture, clock standing, a week an hour, a year an hour | From orbit 18.7, 18.6, 18.6 ms. In the town 33.4, 33.6, 33.8 ms |
| Work of the page for the weather in a picture | Below 0.02 ms |
| A walk through the built page, before and after | From first days to ten years: 9 to 11 pictures in a second before, and 10 to 11 after. This branch lacks the later work on the pace of the page |
| Memory on the card | 45 MB for the large map with its coarser copies and 17 MB for the small one, at medium and high quality. 11 and 17 MB at low quality. Worked out from the sizes. Before it was 51 MB on calm days and 144 MB in a storm. At the opening, the whole page holds 8 MB more than the main line |

The large weather exists twice, on the card and in TypeScript, because the page has to know how open the sky over the town is. `node tools/weather.ts` reads the card back: the two are 0.01 to 0.02 apart on average, on a scale from 0 to 1.

Left open:

- **The card held too much, and holds enough now.** After this was joined with the smooth pages, a walk through the built page held up to 866 MB where 850 are allowed. The map now keeps each number in one byte instead of two. In 38 pairs at 1600 x 1000, no picture changed by more than 0.4 of 255 on average. The next two walks held 804 MB and, with a larger picture, 832. The main line held 813 on the same day, with the smaller picture.
- **The very first visitor waits 34 to 39 s,** where 35 are allowed. The main line did the same on that evening: 36.4 s on average in 8 runs, against 37.0 in 18 runs of this branch.
- **Two futures side by side share one sky,** that of the first of them, whichever of them grows faster. Nobody has looked at two that differ in a storm.
- **The small globe of the interface** draws clouds of its own. They are of the same kind, and they stand still.
- Storms still last 10 to 160 days, and still begin by lot (step 4).

## What the second round of step 2 repaired

A stranger looked at the films, and a doubter ran the parts without a card. What they found, and what became of it:

- **A dark patch flashed over a sea, seen from space.** It was the band of a shower. It sweeps past in an hour or two, and all other weather needs days, so in a film it stood in one picture and live it crossed the sea in half a minute. An eye in space no longer sees it. The cloud of the storm stands there anyway. Neighboring pictures of the film `h` now differ by 5.3 of 255 at most, instead of 7.7.
- **The clouds of a planet leapt when a storm was forgotten,** by up to 0.9 of a rank. The course of a storm now ends only when the air that its last lows had turned has been renewed. That takes up to 48.3 days.
- **While years raced by, clouds pulsed.** Halfway between two skies, the mean of two ranks is no rank any more, and a planet with few clouds lost all of them. `meltedRank` turns the mean back into a rank, by as much as the two skies differ.
- **Another future or another record left the old sky standing** while the clock stood. The map now asks for both of its moments whether they still follow from their causes.
- **A page that had slept for a minute** showed the sky of before for 20 seconds. It now takes four.
- **A white pillar of light stood on a sea under a closed night sky.** It was the road of a giant planet far away, which no cloud held back. The lamp of the night now asks the same weather as the star does.
- **Bright lines ran around thin clouds,** because their rims stood in full light. And **the sea had a dark edge of stairs,** because mist was measured from the bed of the sea.
- **Eight loved frames were gray.** They stand on clear days close by now, see [the choice](../look/choice.md).

The same walk through the built page costs what it did after the first round: 10 pictures a second in the first days, 10 in the street, 37 on the way up to space, and 53 MB more on the card than before step 2.

One finding was no fault of the weather: **a morning that turned to night** for five pictures is an eclipse by the giant of Maren. It lasts 1.8 hours, or 36 seconds at a week an hour, and its light goes and comes within a few seconds.

**How often the star is hidden** on calm days, over the hours of day: 30 percent on Maren and 46 percent on TRAPPIST-1e. On Maren, the longest gray spell at noon was 6.3 days, which is 54 minutes for a visitor. Whether a town should be gray that often is a question for Eren. One rule for all worlds could make clouds less likely over towns outside of storms.

Seen and left as it is:

- **Combed strands** in some decks from space. They come from streaks that were tuned to look like streets of clouds, and without them decks looked like felt.
- **Small square crumbs** beside clouds from orbit. They are 2 to 3 pixels wide at any size of the picture, so they come from the image of the air, which is drawn at half its size. That is older than this work and belongs to [C16](board.md).
- **Clouds right overhead** can look smeared.

## The light of a storm

Eren saw three directions for the light of a storm and wanted all three: the storm closes in teal, lightning wakes in the cloud, and a low star comes under the edge with a bow. They are one course now, and numbers decide which part of it comes on a world. The reasons are in [0084](../decisions/0084-one-weather.md).

**It closes.** `throughWater` in `src/view/storm-light.ts` works out what a deep cloud leaves of red, green, and blue. Water keeps red, so the core of a heavy shower on Maren is teal, while its edge, its rear, and a light shower are gray. `deepAt` says how deep the cloud is at a part of the shower. The deck of a storm lets 36 percent through, its base is dark where the cloud is deep, and it hangs in folds.

**It flashes.** `src/core/planet/lightning.ts` gives a world its color, its rate, and every single flash. `src/view/lightning.ts` places them: in the band over the town, in the lows of the storm, and in all other lows of the planet, where the map of the clouds has a deep one. The eye in space and the eye in the street get one list.

**It opens.** Behind about half of all showers the deck tears for some hours. Whether a star stands low enough then is up to the day. If rain falls opposite to it, `bowOf` in `shaders/passes.ts` draws both bows at the angle of the liquid.

What stood in the way, and was repaired at its root:

- **A storm was a pale blue sheet.** The air below its deck was lit by the full star, as if there were no deck. It gets none now, and what comes through is gray.
- **No star could ever come under a storm.** The standing cloud closed the sky from the first day to the last. It tears now.
- **Evenings were yellow.** The planet of the picture is small, so the ray of a low star left its air after four tenths of the true way on Maren. `airOnWay` in `src/view/air.ts` counts the gas on that ray as over the real planet.
- **A third of an evening sky was white.** The contrast that lets the land sink before a low star also doubled every bright stop, so the picture got worse the more the eye closed. That contrast now fades above the middle tones, and since the repair below it holds them back.
- **Clouds right overhead looked like strokes of a brush.** Soft lumps and frayed rims take the place of the creases there.

**How often somebody meets it** who comes for ten minutes every evening, which is 28 hours of the colony each time. `node tools/storm-light.ts` works it out from the same lists that the page asks:

| | Flashes in a minute, at most | Lightning in the sky of the town | A bow |
| --- | --- | --- | --- |
| Maren | 15 | one evening in four | one evening in 2,300 to 4,100 |
| Undine | 3.8 | one evening in four | one evening in 155 to 185 |
| Ebve (r212), drawn by lot | 15 | two evenings in three | one evening in 1,700 to 3,600 |
| Vemuta (r14), methane | none | never | one evening in 10,000 to 12,400 |
| Titan, Mars, Venus | none | never | never |

The first column but one comes from 360 visits for each world, so it is good to a few percent. Bows were counted three times, with other seeds each time and over 80 to 280 years, so they are good to about a factor of two. From orbit, lightning is somewhere on the night side of a stormy world in nearly every visit.

**The bow is rarer than a rare thing should be.** Rain falls only in the storms of the record, and Maren has one in about ten years. A strike to the ground needs such a storm as well: one visit in 68 meets one on Maren, in 19 on Undine, and in 201 on Ebve. In the dark and within 3 km it is one in 210, 70, and 573. A reviewer counted that over 160, 40, and 120 years. Step 4 below, where ordinary lows bring their own weather, would change that by itself. Until then, whoever wants to see a bow has to know its day.

**For people whom flashes harm:** one flash at most in two seconds for all of the sky above a town, two peaks in it, and no picture that turns white. Whoever asks the browser for less motion gets a faint glow instead, which rests like the rest of that picture.

**What it costs:** single pictures of 1600 by 900 on the Mac, four of each view, the middle of them, before and after: noon in a storm 219 and 222 ms, a clear hour 214 and 215 ms, a shower 161 and 162 ms, the street 197 and 207 ms, a night with lightning 180 and 196 ms, from orbit 67 and 74 ms. No view got cheaper, and the last two may cost about a tenth more. The four numbers of a view differ by a third among themselves, so this shows only that nothing got much slower. Each holds all the work for one picture from nothing. What a moving page loses has not been measured.

**A second round** on the same day repaired what a stranger and a doubter found in the first films:

| What was seen | What it was |
| --- | --- |
| From orbit, or with the day standing still, one flash stayed alight or none came | Flashes went by the seconds of the sea, and those stop where the sea is too far away to move. They have a clock of their own now, `skySeconds` |
| Rain rose | With each gust the drops grew, and with them their speed. A drop stands where its speed times up to an hour puts it, so all of them jumped. A gust brings more drops now and not larger ones |
| A bolt shone through a closed deck, and from 2 to 5 km up the cloud had spots like a leopard | The channel was dimmed by the third root of what is left, and that lifted a closed cloud from 0.01 to 0.2. The spots were heaps far smaller than the cloud is high |
| The edge of a storm was a flat, blue-green wall | One color for all of the band, worked out from all of its rain. See above |
| By night the rain shone gray and a flash looked pale | The light of the night was added below the cloud as if there were none |
| Behind the storm the sky was olive | In part true, see [0084](../decisions/0084-one-weather.md). In part light of the sky taken at the town, where a low star has left no blue, and not on top of the cloud |
| Behind the storm, a yellow mist hid the land and the bow | A shower takes about two thirds of the haze out of the air now (`WASHED`), and where its cloud gets thin behind, more light comes through (`thinsAt`) |
| Under a storm, the steam over the lava lake stood there like a lamp, cut off by a line full of grains | It got the full star, as if there were no deck, and it was either all before a cloud or all behind it. Now it is gray there and red from its lake, and part of it stands before the cloud |
| Water and ground lit up before the sky did | They looked for the low star at a nearer place in the cloud than the air did |
| The same moment had other flashes when the days ran backward | A flash took its place from the moment that asked first. Now the start of its two seconds decides |

**A third round, after the join,** won back two loved frames. `volcano-morning` had turned from pale blue and cream to mustard, and three walkers in `shore-walk` had sunk into the dark. Switching the parts off one by one showed three causes, and the ray of the low star was the smallest:

| Part | What it did | Now |
| --- | --- | --- |
| The eye closed twice for a low star | About 0.8 stops darker in `volcano-morning`, on top of the new contrast. That contrast alone keeps the sky from burning out | It closes once, nearly as on the main line, and the bright sky is held back as far as the land is lowered |
| In a storm, it closed once more for the glow, even with a house before the star | It hid the walkers | Only an eye that looks straight at the star does |
| The ray of a low star crosses the air of the real planet | Less blue, as it should be. Without it, the frame stayed as dark | It stays, and an eye under an open sky forgets four tenths of the color of a low star (`adaptedToLowStar`). A sunset and a storm keep theirs |

- Mean brightness on the main line, after the join, and now, of 255: `volcano-morning` 143, 99, 125, and `shore-walk` 87, 49, 65. The walkers stay darker than on the main line, because a storm hangs over them that had no weight there.
- Tried and not taken: bending the drawn light rays as little as the real planet does. Away from the star the sky got bluer in numbers, and in the picture the yellow near the star grew.
- `volcano-evening` has less glow in its upper right corner since the steam of the crater stands before the clouds (`9f853afe`, by the dates of the pictures; the part was not switched off). It was so before this round.

Weak, and left as it is:

- A bolt that strikes the far side of a mountain in thick rain ends in the air, because the rain hides the mountain and not the bolt.
- Lightning in a low over the town comes without rain, because rain belongs to the record (step 4).
- The sound of thunder is missing.
- On Maren the sky behind a bow is dark gray-green and not the gray-blue of the picture that Eren loved. Light with no blue in it falls on that rain, see [0084](../decisions/0084-one-weather.md).
- Under a white star in heavy rain, the light inside of a bow still looks like a pale plate, though a darker one than before.
- Water worlds of red dwarfs in the lot all keep one face to their star, which stands too high or too low there for a good bow. The best red bow is one of methane.

## What speaks against it

- **A calm town in a gap was chosen for its beauty.** With real weather, a town may be gray. Only the first visit looks for a clear day. The loved frames have moved to clear days for the same reason.
- **Storms of 10 to 160 days** are right for dust and wrong for rain. Step 4 makes wet storms short and frequent, which moves the balance of every wet world.
- **Eren's first wish is beauty.** Clouds that move are worth nothing if they look worse than the still ones. The still map took days to get right, so its look is the bar.
- **Eight loved frames have moved to other days,** the four of the volcano among them. Light, giant, and stars are back, but the clouds are others, and the white fog of the noon is gone. `shore-walk` has changed a little with step 1. Eren has to see all nine.
- Clouds from above ([C16](board.md)) take the side of a small cloud from `fairHeap`, which `cloudBorder` in `air.ts` notes by the way. Whoever changes `cloudBorder` keeps that line.
