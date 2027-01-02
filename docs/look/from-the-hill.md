# The view from the hill

**One page on what makes it weak, and a sketch of one change.** Written on the Mac on 2 January 2027, from an eye 22 to 38 m above the town on Maren, Mars, and r92605, at 1440 x 900 and quality medium. Two people who did not know the project named the faults. Two others each judged six pairs blind.

## What makes it weak

The ground fills about half of the picture, and the town stands on it as on a sheet. Both said so, in this order:

1. **Nothing on the ground has a body between 0.3 and 3 m.** No bank hides what lies behind it, and none throws a shadow. Tracks, puddles, and rock are color and bent light. People have leveled the town, so the forms of the land only begin at its edge.
2. **On Maren and r92605, no sun reaches the town.** The shade of the clouds is kilometers wide and lies over all of it at once. With that shade taken out (tried), houses throw shadows again, but the plain stays a sheet.
3. **Distance has no steps.** Mars ends in a hard line. By the sea, one straight band of mist stands at the foot of the far shore.
4. **Smaller:** still water is flat and gray, the waves of the sea are as even as a comb, houses repeat, and the edges of clouds are smeared.

## The one change: open ground has worn down

Light needs something to hold on to, and only the first point is the same on all three worlds. So the ground that nobody treads and no wall covers lies up to 2.3 m lower, in hollows drawn out along the wind. Houses and ways stand out, because they protect what lies below them.

- **It costs 0 to 1.6 ms** of 28 to 51 on an M1 Pro (medians of 31 pictures, twice each, old and new in turn). It is one more layer in the map of what has settled (`shaders/settled.ts`, `worn.ts`), which is drawn once. That map already lifts the mesh, bends the light, and throws its own shadow.
- **It only takes ground away.** So water gathers in the hollows by itself, and drifts and colors need no change.
- **The world decides how deep:** wind that lifts sand, or rain, and loose ground. Snow and hard frost take most of it back. Without wind and water there is none, so r2 stays as it was.

## What the sketch shows

| | Won | Old | New |
|---|---|---|---|
| First form, two judges | 10 of 12 | 5.0 | 5.5 |
| Second form, two other judges | 11 of 12 | 4.9 | 5.5 |

By world, the second form gains 0.9 on Mars, 0.75 on r92605, and 0.4 on Maren, where no sun reaches it. **That is a clear direction and not yet a whole point.**

Seen without judges: TRAPPIST-1e gains, because its snow gathers in the hollows, Titan hardly changes, and Venus, Undine, and Starless stay as they were.

Faults that the judges still name: water in the hollows mirrors nothing and ends like cut paper, the banks are soft as clay up close, and the shore on Maren has a ragged, pale patch.

## What it would take to build it

1. **A bank needs rock and rubble.** Its light comes from a map with texels of some decimeters, so it looks like wax from close by.
2. **Water needs a sky and a wet rim.** It is the first thing that the judges name.
3. **The processor has to know the height.** Today only the graphics card does. People and stones follow it, but the eye of a walker and the search for a place do not.
4. **The shore has to be left out,** and things that are built later must find their ground level.

**Next after this,** and worth a row of its own: holes of 100 to 400 m in the shade of broken clouds, so that bright and dark bands cross the land. That would help Maren and r92605 most, and Mars not at all.
