# 0089: Lamps burn on a dull day, by one law for all worlds

- **Status:** accepted on 1 January 2027, after the 23 loved frames were drawn with and without it on a graphics card: those under a clear sky stayed as they were, and the house on Titan, the walk on the shore, and two storms gained. Its cost in a picture is not measured yet. Eren saw the first trials and said "this is exactly the kind of thing I want"
- **Date:** 2027-01-01
- **Belongs to:** the gray day in [every minute has its light](../look/light.md)

## Context

Under a deep deck of clouds, windows stayed dark at noon and the land looked like any other gray picture. Eren's measure for light: one can tell where it comes from, it shines, and it arrives on ground, walls, and water. Dark may be really dark.

## Decision

**Lamps follow the light on level ground, and nothing else.** `lid.ts` works it out in lux from the star, its height, the air of the moment, the clouds over the town, rain, and eclipses. About a fiftieth of it reaches a table. Some people switch on a lamp below 200 lux there, and all do below 50. So a deck, fog, smog, a storm of dust, and a faint star all light the lamps, and no world has a case of its own. A town that floats counts no clouds, because they lie below it.

**At night the habits of people decide, as before.** After the star has set, the law gives way to `awakeAtHome`. Where no evening ever comes, on a locked world or without a star, nothing gives way: the darker the place, the more lamps burn, also past the edge of the night.

**Lamps follow in eight steps, with slack.** Each step costs new maps of shadows. They move only when the day has changed by three quarters of a step, so a cloud that wavers switches nothing, and each lamp fades over in a third of a second. A tool has no lamps from before, so it shows the step that is nearest. The page differs from that by one step at most.

**Lamps are drawn brighter by day than they are.** Two meters before a lit door, a real one gives about 30 lux, and the ground there gets 3000. So the picture presses that range together, with one power for all worlds that is chosen by eye (`POOL` in `lid.ts`): the darker the day, the more a pool adds to it. Panes are held back, so that nobody has to squint. Where a lamp is stronger than the day, it gets no help. By day, open light also falls out of the lock of each home, which has no window of its own.

**A closed deck is a lid.** It is darker where it is deep, holds damp air under it, and lets a bright line in where it ends. Its color follows from the water that makes it so dark, about two millimeters, and from the ground below, with which it trades light. So it is warm over sand and a little blue over snow. At first it took the water of the heaviest shower, and at least that of a storm cloud. That was five to ten times as much as its darkness allows, and all worlds turned to the same teal.

**Thin mist is added up over each step of the march.** Steps are longer than it is deep. With one look in the middle of each, the sum leaped with the distance at which a ray ends, and every far ridge got a dark, broken rim.

## What it costs

- All of it hangs on `hasGrayDays` of the stage, and on `grayDay` for a shot of the lab. Without it, pictures are as before, and one build draws both.
- No new texture, and four uniforms in the pass for the air. Nobody has measured the milliseconds on a real card yet.
- Level ground below a closed deck still gets a part of the clear sky, because `weatherAt` shares that out by the whole planet. So snow stays bluer there than the deck above it. To change that would make every cloudy picture darker, so it is left as it is.
- Before it becomes the normal picture, the loved frames have to be drawn again with it, because some of them stand under clouds or smog.
