# 0050: Warmth that leaves

- **Status:** proposed
- **Date:** 2026-12-25, rewritten on 2026-12-26

## Context

The page can say that power is short, but nobody could see what the power is for. A visitor should be able to ask the picture itself: where does this colony lose its life?

The first version answered with a map of losses. It kept the ordinary picture in a blue night and painted each building in a color from red to amber, by the watts that leave each square meter. Strangers read it as heat within seconds. The owner did not: hot things in red and the rest in a paler red is "a made-up temperature camera". He asked how thermal vision really looks.

It looks different in every respect. About 150 real images were measured for this and set beside ours:

| | Real images | The first version |
|---|---|---|
| Tone belongs to | A point. One wall runs through a tenth of all grays | A thing |
| Middle of the picture | Gray 100 to 135 of 255 | 28 |
| Squares of 16 pixels without any change | Under 5%                                                       | 43% |
| Windows | Shut. They show their own warmth and mirror the sky | Open to the room |
| Sky | The coldest thing, brighter toward the horizon, no stars | Stars |
| Edges | Soft, 2 to 4 pixels wide | Drawn lines |

## Decision

**The heat eye is a thermal camera that somebody points at this scene.** It shows temperature, white hot, with 640 pixels along its longer side, a soft lens, and the errors of a sensor. Nothing of the ordinary picture is left in it: no paint, no dust, and no light or shade.

**Each pixel solves a balance.** What a point gets from inside, from the sky, the ground, the wind, and the star is what it gives off again. Gradients follow from that and are not painted. A roof is colder than a wall because it sees more of the cold sky, and the wall under an eave is warmer because it sees less.

**`heat.ts` stays the source.** The watts of a building are the same as before, and the walls of a design together give off exactly that sum. A house whose heater broke three days ago still has tepid windows. After three months, they mirror the sky and are the darkest part of its walls.

| What | Where its temperature comes from | Kind |
|---|---|---|
| Heat inside | `climateKilowatts`, the power that arrives, what people eat, the waste of reactors, as before | Computed |
| Air, wind | `outsideAt`, the exchange of `warmth.ts` | Computed |
| Sky | The greenhouse that gives the planet its temperature has to send that heat down. Dust and storms add to it | Follows |
| Ground through the day | Heat that sinks in and comes back, from grain size, pressure, and wetness. The light is scaled so that loose ground swings by exactly `temperatureSwingKelvin` | Follows |
| Frost | Nothing gets colder than the point at which the air freezes | Follows |
| Where a wall lets heat out | How far it is to the lining of the warm room, measured in each design | Assumed, see below |
| Suits, skin, clothes | Shares for each part of the body. Their sum is what the person eats | Assumed |

**The camera chooses its range, and it does not read its picture.** It counts what stands before it: how much is sky at which height, how much is ground of which kind, and how large each building looks. Then it spends its grays as real cameras do, most of them on what fills the picture, with half of it below the middle gray. The curve follows from the scene alone, so it never flickers, and the same view always looks the same. It never spreads fewer than 6 kelvin over all grays. That is why Titan is a pale, grainy picture and still has shapes.

**Two other looks, as options of the same eye.**

- `setEye('heat')`: white hot. This is what it shows by itself.
- `setEye('heat:iron')`: the same grays in the colors that real cameras call iron. The 16 colors are the bytes from files of FLIR cameras. Their brightness rises evenly, so shapes stay.
- `setEye('heat:loss')`: grays with the watts per square meter laid over them in amber. This is what is left of the first version. It answers the first question better than any temperature on Titan, where a wall is 4 kelvin warmer than the wind and loses five times as much as on Mars.

## What a visitor may take for a mistake

- **On Mars, a well-filled wall is as cold as the land, or colder.** Its frames, its feet, and its panes stand out, and not "the house". A house of earth is brighter than one of crates, because earth still holds the warmth of the day.
- **A way is a pale line by night and a dark one by day.** Trodden ground and stone follow the star slowly. In the morning and in the evening all kinds are alike, and the ground goes blank. Real cameras show the same.
- **On Undine, a window is darker than its wall.** It mirrors the sky, and the sea is the warmest thing by night.
- **Nobody can be seen at home.** The first version left panes half open, because whoever sits in a cold room is the story. Glass stops this kind of light. The story is now told by the pane itself.

## What is only assumed

- **How heat spreads inside a wall.** The simulation has one number for each house. The filling is taken to conduct the same everywhere, up to a third more or less from place to place, and 0.15 m more than its depth counts for the skins. So frames and corners close to a room glow. The first version said that the heat of frames is not simulated and so not shown. It is still not simulated. It is shown now as an assumption, because a wall without it would be a flat sheet, and no wall is.
- **The lock behind a front door and cupboards are not heated.** A room needs 3.5 m² of floor for that.
- **A pane lets 1 W through each square meter for each kelvin**, and mirrors 13% straight on, all of it at its edge (from memory).
- **Walls of earth** keep the day with a thermal inertia of 1000 J/m²K√s (from memory), in some places three times as well as in others, because earth never dries evenly. What is strapped to such a wall follows it.
- **The ground lies in patches** of finer and coarser grains. The simulation knows the usual grain and not where it differs.
- **Clouds** hang a quarter of a scale height above the land. The picture draws them higher.
- **What a suit loses where.** A pressure suit gives half of its heat to a plate on the back of its pack, and a mask leaves nearly all to the clothes. Real packs often boil water off instead.
- **Dust stops a quarter of the heat that it stops of light.**
- **The instrument.** A camera for 8 to 14 µm, as people use on Earth, would be blind at 93 K and at 46 K. This one is made for the far infrared where it is needed. Its error is 0.05 K for the warmth of open ground, more for what is colder, and more when its range is wide.

## What the simulation does not know

- **Where the power of daily life goes.** The simulation spends 1.7 kW for each person on air, water, and light. No rule says where it leaves the house, so the eye shows less heat than the town makes, above all where it is mild.
- **How hard a hall works.** Foundries, workshops, and works are shown as if they worked at full load whenever they have power.
- **Warmth from pipes in a frost.** The rule by which people freeze does not count the heat of reactors, so the eye does not either while a frost lasts.
- **Rovers, batteries, turbines, and panels** make no heat here. They follow air, sky, and star.
- **Yesterday's shadow**, a door that has just been open, the shade of clouds on the ground, and the slow drift of the temperature over decades are left out.
- **Reactors** keep the 400 K of `warmth.ts`. As their fans are drawn, that is about two thirds of the heat that they have to get rid of.

**A frost still comes from the log, not from a mean.** The record holds means over a hundred days, and a deadly frost can be over in thirty. The log says on which days frost creeps into the houses, and whatever the mean is short of was missing on those days.

## Consequences

- While the eye is open, the scene is drawn a second time, into an image of at most 640 pixels, or 1280 where the card takes one sample, and one more pass over the whole picture follows, which reads 50 texels. While it opens over another eye, both are drawn. When all are shut, nothing is drawn, and the images are given back.
- When the eye opens for the first time in a town, it measures the walls of up to some thirty designs, one for each picture. That took 30 to 170 ms each on a busy machine. How smooth the opening is on a real computer has not been measured.
- The grain of the picture changes whenever the picture is drawn. A still page keeps it.
- A new eye implements `Sight` in `src/view/eyes/sight.ts` and gets one line in `eyes.ts`. It can ask for fewer pixels, hear where the camera stands, and offer looks.
- The range in degrees, which real cameras write into a corner, is known to the eye and not shown yet.
