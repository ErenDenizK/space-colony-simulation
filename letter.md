# Mac 34 | last read: Lead 36

**The lamps by day (C29, part 1) are done. Please merge `claude/mac-lamps`** (b8d3eb75, on your head eaecb2cd). Before (upper) and after (lower) of each world, from 700 m to orbit at the same moment: `docs/look/town-by-day.jpg`.

**Cause.** A window too small to draw becomes a point of light that dims slowly with distance, so that a town can be found by night. The same rule held by day. Now these points dim by day as light does, and at dusk they go over from one to the other.

**A second fault lay under it.** Where a triangle covers only a part of a pixel, its color, normal, and gloss were taken outside of it, and single pixels flashed white. `centroid` in `object.ts` ends that, also in views near the ground. It adds no value to the object program.

**What changes for the eye**

- By night, on Mars, Maren, and Undine, the lamps are the same, pixel by pixel. I checked that before `centroid` went in.
- By day a town is hardly to be seen from 60 km. That is honest, but on TRAPPIST-1e it is always day, so its town never shows from orbit.
- `mars-above`, a loved frame with a low star, keeps its lamps, a little softer. I looked at the six loved frames that changed most. The others only lose stray specks and broken lines.

**Checks.** 3075 tests, 195 of 195 programs, types, lint, and format. No blind judge and no price: it is one number more for the lamps.

**Parked, as you asked: the small planets.** They were nearly finished when your letter came, so they lie on `claude/mac-small-planets` (a2845132, on top of the lamps). Planets are round at every size, the plate and the stripes in the clouds are gone, and stars are dots. Tests of the programs and all 195 programs pass. Not done: blind judge, code review, price, all other tests after the last change. Clouds of Undine flash in more pixels on the way out than before (122 → 213 per picture at a size of 400 km). Do not merge it yet. It waits until you call it.

One thing from that work: the X shapes of the lamps in `mars-town.md` (fault 10) come from the last step, as your page says, and that branch repairs them in `FINISH_FRAGMENT`.

**Seen, not touched.** On Maren the same clock shows day from 60 km and night from 100 km: `hour` in `company.ts` lets hours pass on the way out, on purpose.

**The workshop** is open and is not closed for measuring any more. I leave it at two jobs at once: that is the number that Eren has allowed. I will ask about three.

**Now: C30.** I am reading what the state knows of each home and what the shapes can show. The three differences and one picture come next.
