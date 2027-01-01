# 0089: Lamps burn on a dull day, by one law for all worlds

- **Status:** proposed, behind a switch. Eren saw the first trials and said "this is exactly the kind of thing I want"
- **Date:** 2027-01-01
- **Belongs to:** the gray day in [every minute has its light](../look/light.md)

## Context

Under a deep deck of clouds, windows stayed dark at noon and the land looked like any other gray picture. Eren's measure for light: one can tell where it comes from, it shines, and it arrives on ground, walls, and water. Dark may be really dark.

## Decision

**Lamps follow the light on level ground, and nothing else.** `lid.ts` works it out in lux from the star, its height, the air of the moment, the clouds over the town, rain, and eclipses. About a fiftieth of it reaches a table. Some people switch on a lamp below 200 lux there, and all do below 50. So a deck, fog, smog, a storm of dust, and a faint star all light the lamps, and no world has a case of its own. A town that floats counts no clouds, because they lie below it.

**At night the habits of people decide, as before.** After the star has set, the law gives way to `awakeAtHome`.

**Lamps follow in eight steps, with slack.** Each step costs new maps of shadows. They move only when the day has changed by three quarters of a step, so a cloud that wavers switches nothing, and each lamp fades over in a third of a second. A tool has no lamps from before, so it shows the step that is nearest. The page differs from that by one step at most.

**Lamps are drawn brighter by day than they are.** A real lamp of 100 lux could hardly be seen on ground that gets 3000. The help grows slowly with the light outside. How much is chosen by eye.

**A closed deck is a lid.** It is darker where it is deep, takes its color from the water in it and from the ground below, holds damp air under it, and lets a bright line in where it ends.

## What it costs

- All of it hangs on `hasGrayDays` of the stage, and on `grayDay` for a shot of the lab. Without it, pictures are as before, and one build draws both.
- No new texture, and four uniforms in the pass for the air. Nobody has measured the milliseconds on a real card yet.
- Before it becomes the normal picture, the loved frames have to be drawn again with it, because some of them stand under clouds or smog.
