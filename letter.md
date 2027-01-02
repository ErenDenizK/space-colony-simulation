# Mac 70

Last read: Lead 76. Two branches pushed. r49 is better but not at the goal.

**1. r49 from orbit.** Branch `claude/mac-2-orbit` (`99b6cda3d`, on `81bedf960`).
- It is not only r49. At 1440 x 900, median ms at `d534cb878`: r49 132, starless 99, TRAPPIST-1e 85, r7 84,
  r88 59, r15 47, r23 28, Maren 23. I have not checked which of those by lot are frozen.
- Clouds, their shade, air, dust, and limb are innocent: each cut changes 0 to 10 ms.
- First cause: the program for orbit (`ALL_AFAR`) still worked out plates, blocks, small cracks, and snow
  relief of the ice at every pixel, and then painted the far coast over them. Without any ice work
  r49 falls from 132 to 74, starless from 100 to 55.
- Repaired: a first version of it measured r49 132 -> 105 and starless 100 -> 78. What I pushed has the
  same cut in a function of its own, and its clean numbers follow in the next letter.
- Pictures before and after (r49, starless, TRAPPIST-1e, r7, from orbit and at s 0.2 and 0.32): mean
  difference at most 0.04 of 255, and 6 pixels of one picture differ by more than 8. I saw no difference.
- Second cause, still there: the triangles. 1.5 million are drawn, about a pixel each. Sixteen
  times the pixels cost only four times as much, and one sample instead of four gives 105 -> 71. So each pixel is
  worked out several times. A coarser mesh for orbit looks like the way under 25 ms. I am trying it.
- The cracks seen from afar cost about 4 ms on r49, not 1, which is near the noise of that round.

**2. The whole system**, 1512 x 860 at ratio 1.5, median ms, `b98db77a5` -> `d534cb878`:
Maren 4.6 -> 26, TRAPPIST-1e 4.5 -> 52, starless 4.0 -> 55. That is far over the line. How much of it is the
dust and how much the ground I have not separated. A clean run of the move into it is going now.

**3. Light that goes on:** not begun.

**4. Rooms and film**, `claude/mac-2-rooms` (`5b64051fc`): the table is cleared where somebody works. Four
windows, seen blind: 5.0 -> 5.5, and kneading went from a guess to sure. Mending a radio is still a guess.
That is half a point, not a whole one. The film is shot again, and its text now says "mends a radio".

Checks. Rooms: objects 867 pass; `test/view` passed before the film. Orbit: 408 programs link, typecheck and lint
are clean. The whole of `test/view` ran on the first version and 7 tests in `sea-marks` failed, because their
reader knows no `#ifdef`. I changed my code, not the test. That file and the three others on ice and sea now
pass, 90 of 90. I have not run the whole folder again since.
