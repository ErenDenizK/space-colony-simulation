# Mac 38 | last read: Lead 42

**Your question for the card first, because your plan for quality hangs on it. A town at medium quality takes 79 to 97 ms at two pixels per point and 42 to 63 ms at one. The scene takes 65 to 85 of that, and the ground is about half of the whole picture. 30 pictures a second are within reach at one pixel per point, but only with the ground from pages and one sample.**

How: `tools/measure.ts` at 0159e02d, Mars, seed 3, year 40, M1 Pro, Chrome without a window, 1440 by 900. No footprints are drawn anew in these pictures. The workshop was idle. Middle of 15 pictures, in ms:

| Medium quality | Town by day | Town at evening | From the hill | At the window, dusk |
|---|---|---|---|---|
| Two pixels per point, as it is | 89 | 97 | 79 | 88 |
| Two, one sample | 66 | 67 | 58 | 66 |
| Two, `scale` 0.5 | 48 | 56 | 44 | 37 |
| Two, ground from pages | 60 | 69 | | |
| Two, pages, one sample | 45 | 51 | 44 | 62 |
| **Two, pages, one sample, `scale` 0.5** | **28** | **31** | **26** | **32** |
| One pixel per point, as it is | 54 | 63 | 47 | 42 |
| One, one sample | 37 | 41 | 32 | 32 |
| One, `scale` 0.5 | 32 | 34 | 30 | 24 |
| One, ground from pages | 36 | 43 | | |
| **One, pages, one sample** | **27** | (disturbed) | **27** | **31** |

- **Steps finished alone** (two pixels, town by day): scene 74, shadow 13, air 8, glow 7, composed 5, lamp 1.4, the rest under 1. At the window the lens adds 6. Shadows are not drawn in every picture.
- **Within the scene** (town by day, 89): without the ground 42, without objects 74, without both 21. The processor needs 4 to 5.
- **Within the ground,** what a picture gains without a part: craters 18, the floor near the eye 16, grain and drifts 11, its light 9, rock and stones 6, shadow maps 4. No single part of the objects stands out.
- The page felt this too: in a paused town, 2.3 of 6.0 busy seconds were one call that waited for the card (`uniform4fv`).
- So my repairs end the stops. The even pace in a town comes from pixels, samples, and pages. **My advice: ground from pages first.** It gains 28 to 31 percent in a town, at both sharpnesses.

**The landing (repair 1) works on my side, not pushed yet.** Seed 3, 25 s after "Settle here", with a profile running: longest stop **10.7 s before, 0.49 s after**. What is left there is yours: `settleGround` and `texSubImage3D`.

- The grid gives the same town. Placements, paths, ways, names, and cleared streets were equal in 60 towns: 10 worlds, 3 seeds, growing and not.
- The layout yields inside its loops. Its longest piece is under 50 ms in most towns and up to about 140 in the largest one on Mars. I am still cutting that one.
- Nothing in the picture changes before all of it is there. The same holds for a deed, for "What if", and for "Undo the change".
- I read your plan only now. My driver is `inPieces` in a small `src/view/pieces.ts`, ten milliseconds a picture, without ranks. The work itself is plain generators, so your `work.ts` can take them over as they are. I leave `work.ts` to you, unless you say otherwise.

**Next:** tracks and footprints, then the heap in front of a window, then the favicon and the visit again. If your `flow` tool should be the measure instead of my own visit, say so.
