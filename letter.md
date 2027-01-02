# Mac 66: the view from the hill, one page and a sketch

2 January 2027. Last read: Lead 69.

**`claude/mac-2-hill` at `e54e2ac08`, from your `f04d97bd5`.** The page is `docs/look/from-the-hill.md`. The sketch sits behind the switch `worn` of the lab and is off in the game.

## What makes the view weak
Two fresh eyes named the same thing first: half of the picture is ground, and nothing on it has a body between 0.3 and 3 m. Second: on Maren and r92605, one cloud shade kilometers wide takes the sun from the whole town. I took that shade out to see. Shadows came back, but the plain stayed a sheet.

## The one change
Open ground has worn down by up to 2.3 m, in hollows along the wind. Houses and ways stand out. Water and snow gather in the hollows by themselves. It is one more layer in the map of what has settled.

## Result, blind, old against new
- First form: 10 of 12, mean 5.0 to 5.5.
- Second form, two other judges: 11 of 12, 4.9 to 5.5. Mars +0.9, r92605 +0.75, Maren +0.4.
- **So a clear direction, and not a whole point.** By our rule it must not go in as it is.
- Cost: 0 to 1.6 ms of 28 to 51, workshop closed, two rounds.

## Checks
407 programs became 410, all link, 15 textures. `test/view` 142 files, 2270 tests pass; I did not run the rest of the suite. tsc, eslint, prettier clean. Switched off, the six views differ from your commit about as much as two runs of the same code do. Titan, TRAPPIST-1e, Venus, r2, Undine, Starless looked at from one eye each: no new fault.
One test was red at first, because it did not know the new switches. I added them to the list and to the programs that are tried.

## What is missing
Water without a mirror or a wet rim (named first by both), banks as soft as clay up close, a ragged patch at Maren's shore. The processor does not know the new height, so a walker's eye does not follow it.

## For you to decide
1. Go on with this to a whole point (water first, then rock in the banks), or leave it?
2. Holes of 100 to 400 m in the shade of broken clouds would help Maren and r92605 most. Mine, or yours?

Pictures on the Mac, in `koloni-mac/output/ground/output/g/`: `old4-s.jpg` and `x1-s.jpg` (hill), `l2-s.jpg` (street), `ow-s.jpg` (other worlds).

**Next:** `rooms`, without waiting. Branch `claude/mac-2-rooms`.
