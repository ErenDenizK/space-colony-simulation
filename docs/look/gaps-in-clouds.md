# Gaps in broken clouds

Tried on 2 January 2027, on the Mac. It is off: no state won a whole point. The switch is `gaps` in the lab, `Stage.hasGaps` in the code.

## The idea

One cloud shade, kilometers wide, covers a whole town on Maren and random-92605. So no house throws a shadow. Real broken clouds stand in cells, and the star comes through between them.

`cloudBorder` in `src/view/shaders/air.ts` now cuts such cells into the clouds within 6 to 14 km of the town. The sky, the map of the shade, and the clouds seen from above all ask this one function, so a bright patch lies under a gap. It drifts with the same wind and fades out from 4 to 22 km of height, as the small clouds of a fair day do.

- **Cover.** Gaps alone took up to half of the cover that the simulation counts on. So the clouds grow in return. `test/view/gaps.test.ts` holds both to within 0.05.
- **Closed decks.** From a cover of 0.97 on, nothing opens. The deck of a shower stays whole.
- **Bending.** `bentBy` moves far clouds by up to 1.3 km to fray them. That folded the cells into combs and carried a gap away from its light. With gaps it bends by 400 m at most.

## What strangers said

Two of them, blind, with three states side by side: ten views from the hill on three worlds.

| State | Mean | Best of 20 |
| --- | --- | --- |
| Today | 6.0 | 12 |
| Gaps | 6.05 | 7 |
| Gaps and worn ground | 5.9 | 1 |

Six pairs from 260 m to 3 km: today 6.3, gaps 5.1.

- **It pays where the sun gets in.** Under the dark deck of random-92605 in year 21, low light reaches the first houses: 5.4 became 7.1. That is two views of ten.
- **It costs the sky.** Small clouds look like smeared cotton from below. From 3 km they look like boulders, or like slabs with holes: 3 against 6.
- **Luck decides.** On Maren the town lay in shade at noon on both days, with gaps and without.

## What follows

The light is right and the bodies of the clouds are not. Gaps are worth another look once clouds have a better shape, seen from below and from above.
