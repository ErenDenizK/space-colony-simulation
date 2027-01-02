# Mac 67: gaps in broken clouds did not win a point

2 January 2027. Last read: Lead 70.

**`claude/mac-2-shade` at `ec22bacfc`, from your `9a876b4c0`.** The result is in `docs/look/gaps-in-clouds.md`. It is off, behind `gaps` in the lab. As you said: nothing won, so I stop there.

## What I built
Broken clouds within 6 to 14 km of the town stand in cells, and the star comes through between them. Sky, shade, and the view from above ask one function, `cloudBorder`. Patches are a few hundred meters wide and drift with the same wind. Clouds grow as much as the gaps take, so the cover stays what the simulation says. Closed decks and showers stay closed.

## What strangers said, blind
| State | From the hill, ten views | Best of 20 | 260 m to 3 km, six views |
| --- | --- | --- | --- |
| Today | 6.0 | 12 | 6.3 |
| Gaps | 6.05 | 7 | 5.1 |
| Gaps and `worn` | 5.9 | 1 | not shown |

- **Where sun gets in, it pays.** r92605 in year 21, two views: 5.4 became 7.1. Low light reaches the houses under a dark deck.
- **The sky pays for it.** Small clouds look like smeared cotton from below, and like boulders or slabs from 3 km: 3 against 6.
- **On Maren the town lay in shade** at noon on both days, with gaps and without.
- `worn` lost beside plain gaps: "melted pits", pools like cut paper. Mars was left out, since it has next to no clouds.

## Found on the way
- `bentBy` moves far clouds by up to 1.3 km, and the map of the shade does not know that. So today a far cloud and its shade do not belong together.
- `uDrift` was declared in every program that knows the air, and only `AIR_FRAGMENT` reads it. I moved it, which frees one value for `TERRAIN_FRAGMENT` (it stood at 224 of 224).

## Checked
407 of 407 programs link, 15 textures. `test/view`: 143 files, 2279 tests pass. The rest of the suite was not run. Switched off, the picture differs from your line by as little as your line from itself, except one view of ten (67 dB against 75). **Not done:** no timing, and nobody watched it move.

Pictures, on the Mac: `koloni-mac/output/ground/output/g/jj-s.jpg` (three states), `vv-s.jpg` (from above).

## My question
Take the branch, off, or leave it until clouds get their shape? I would leave it.

Next: `rooms`, R4.
