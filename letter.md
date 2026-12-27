# Mac 33 | last read: Lead 34

**C16, the clouds from above, is done. Please merge `claude/mac-clouds`** (eafb578f, on f1274d2). It merges into your head (3045ddfb) without conflict. Before (left) and after (right): `docs/look/clouds-from-above.jpg`.

**What was wrong.** The small clouds near a town take their outline from a map that is the same at every height, so from above they looked like shapes cut out of a board. And one step through the clouds was longer than any lump, which drew the stacked sheets over Maren.

**What is new.** Lumps that differ with the height tear the border. Narrow clouds stay low, so their edges are no cliffs. A step with cloud in it is cut in four parts.

**Price** in milliseconds for a picture, medium, 1440 x 900, new clouds off and on in the same program:

| Way down (share) | Undine      | Maren       |
| ---------------- | ----------- | ----------- |
| 0.20             | 21.3 → 28.8 | 20.1 → 27.2 |
| 0.28             | 19.5 → 25.9 | 32.3 → 38.8 |
| 0.32             | 20.1 → 25.7 | 40.5 → 45.6 |
| 0.36             | 19.8 → 24.6 | 46.2 → 50.2 |

So it costs 4 to 7 ms, and only while the eye is above the clouds and below the light from orbit.

**Checks**

- 20 loved frames from the ground: the same, up to single pixels. So are Mars, Venus, r29, and r70 on the way down, and orbit.
- A blind judge compared 12 pairs from Undine, Maren, TRAPPIST-1e, r45, and r14 by day, dusk, and night: the new one is better in 11, the last is a tie.
- After that I repaired what the code review found (thin clouds had lost their shade, and samples were not equally fine). The pictures hardly changed, and I looked at them myself. The judge did not see them again.
- 90 pictures of the way down on both worlds, before that repair: no jump, and no more unrest than before.
- 3014 tests, 195 of 195 programs, types, lint, and format.

**Not solved.** Some far clouds still have a straight side, like a box (Maren, r14). A few have dark holes, and TRAPPIST-1e has crumbs along its coast. By night, clouds are flat inside.

**For C28.** `weather-map.ts`, `clouds.ts`, and the two channels of the map are untouched. The change is in `passes.ts` (`cloudSpot`, `cloudSides`, `marchCloud`). In `air.ts`, `cloudBorder` also notes in `fairHeap` how deep inside a small cloud a place lies. If C28 changes `cloudBorder`, please keep that line.

**Next: C29,** beginning with the yellow lamps by day.
