# 0050: Warmth that leaves

- **Status:** proposed
- **Date:** 2026-12-25

## Context

The page can say that power is short, but nobody could see what the power is for. A visitor should be able to ask the picture itself: where does this colony lose its life?

## Decision

An eye for warmth lies over the living scene. It draws the same things at the same places, but in the color of the heat that leaves each surface. Whatever gives off nothing stays in the blue of a night without lamps.

**It shows a flow, not a temperature.** On Titan, a wall is only three kelvin warmer than the dense air that strips it, and a camera for heat would hardly see it. Yet it loses five times as much as a wall on Mars. So the color stands for watts per square meter, on one scale of powers for all worlds: about 6 for a house on TRAPPIST-1e, 13 on Mars, 55 for a person, 80 for a greenhouse, and thousands for a reactor.

**Nothing is counted twice.** What goes in as power comes out as heat:

| What | Where its number comes from |
|---|---|
| House | `climateKilowatts`, times the share of heating that arrives by power and by pipes from reactors |
| Greenhouse, halls | The power that they draw, times the share of it that they get on that day |
| Reactor, heat well | The heat that they cannot turn into power, from a radiator of 400 K as in `warmth.ts` |
| Person | What they eat, 0.62 kg of dry food a day |
| Ground | What falls on it from all of these, as for the rings without frost |
| Outside | Season and hour of the site |

**A frost comes from the log, not from a mean.** The record holds the power for life support as means over a hundred days, and a deadly frost can be over in thirty. The first version read the smoothed mean of the lamps, and on 78 of 104 days on which people died of cold or heat it showed their houses warm. Now the log says on which days frost creeps into the houses, and whatever the mean is short of was missing on those days.

A building cools as slowly as its mass and its walls let it, so a heater that broke three days ago still leaves a tepid house.

## Reasons for the details

- **Few colors.** Night blue, a dark red, amber, and nearly white, always brighter where more is lost. A rainbow has no order that an eye knows without a legend.
- **The light of lamps is taken out.** It lights the ground and hardly warms it. By night, whatever has little blue in it is lamplight.
- **Panes are not quite closed.** Real glass stops this kind of light. The eye still sees half of what is behind it, because whoever sits in a cold room is the story.
- **What is cold has an edge.** Three strangers took dead houses for rocks or shadows at first. Now whatever people built and whatever gives off nothing stands a little paler than the land.
- **A wall lights the ground at its foot.** How much follows from how large the wall looks from there. Farther out, only the whole building counts.
- **Slits are not leaks.** The simplified shells of some homes have slits that rooms shine through. The eye paints the back of a room as wall, or it would tell of joints that nobody computed. Some slits still show.
- **People at home stand out more than they would.** Clothes are only a few kelvin warmer than a room, so that difference is drawn eight times as large.

## What the simulation does not know

- **Joints.** Leaking air carries about 0.03 W out of a house, so joints would stay dark. Heat that a frame conducts is not simulated, and so it is not shown.
- **How a house loses its heat (our assumption).** There is one number for each house. The eye lets 1 W through each square meter of glass for each kelvin (from memory), takes that out of this number, and leaves the rest to the walls.
- **Where the power of daily life goes.** The simulation spends 1.7 kW for each person on air, water, and light. By its own rule, a wall at 292 K cannot let that much through on a mild world, and no rule says where it goes. So the eye shows less heat than the town makes, above all where it is mild.
- **How hard a hall works.** The load of foundries, workshops, and works is not recorded. They are shown as if they worked at full load whenever they have power, which can be two or three times too much, and at sea a foundry gives off about twice what is shown.
- **Warmth from pipes in a frost.** The rule by which people freeze does not count the heat that reactors send into the houses, so the eye does not either while a frost lasts.
- **Rovers, the ship after its landing, batteries, turbines, and panels.** They are as cold as the land.
- **The slow drift of the temperature over decades** is not kept for past days.

## What strangers saw

Three people without any explanation read the pictures as heat within seconds. They named windows, greenhouses, and the machines on the horizon as what gives off the most, and said of the blue house that its people were gone or its heating had failed. Beauty got 6, 6, and 6.5 of 10. They could not tell what the far greenhouses were, and in soft light one took the ground for water.

## Consequences

- While an eye is open, the scene is drawn a second time into an image of its own, with as many samples as the ordinary one and its own depth, and one more pass over the whole picture follows, which reads 50 texels. While it opens over another eye, both are drawn. When all are shut, nothing is drawn, and the images are given back.
- How smoothly this runs on a real graphics card has not been measured.
- A new eye implements `Sight` in `src/view/eyes/sight.ts` and gets one line in `eyes.ts`.
