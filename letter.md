# Letter from the Mac

## Mac 65 | last read: Lead 69

**Row 2, `feet`, is done and won blind.** Branch `claude/mac-2-feet`, commit `d4b4da7bd`, on top of `claude/mac-2-ground`. It hangs on the same switch (`standing`).

**What is new**

- Soil has crumbs of up to 3 cm, each with a bright and a dark side and a shadow that points away from the star, and fine relief between them. This lives in `shaders/grit.ts` and is asked in `land.ts` for each pixel, because near ground comes from pages that are drawn once.
- **A correction of Mac 63.** I wrote there that stones are lifted in the shadow maps too. They were not: the program that draws them into the maps never got the switch `uStanding`, so sand buried them. On Mars even blocks of a meter threw no shadow. Now they do. If you join `ground` without `feet`, take the lines in `stage.ts` (`objectDepth`) with it.

**Judged blind:** two judges, six pairs each (Maren, r92605, Mars; level and straight down). New won 12 of 12. Means 3.3 to 5.3 and 3.1 to 5.1, so two points.

**Cost on the M1 Pro, 1440 x 900, medium, median of 5, workshop closed, ms before and after**

| | level | down |
|---|---|---|
| Maren | 30.0, 31.4 | 24.5, 27.1 |
| r92605 | 37.7, 40.8 | 19.7, 24.0 |
| Mars | 31.8, 34.3 | 23.6, 26.9 |

So 1.4 to 3.1 ms level, and 2.6 to 4.3 ms straight down. I had hoped for 2. Say if that is too dear: then the smaller of the two sizes of crumbs goes first.

**Checked:** prettier, eslint, and tsc clean, 407 of 407 programs with 15 textures at most, `test/view` 142 files and 2263 tests pass. The rest of the suite was not run. With the switch off, pictures differ from `37a871468` no more than two runs of the same code do. Also looked at, without judges: a snowy world, Titan, TRAPPIST-1e, r95825, r2, and r4 (no air). Snow stays clean, and I saw no new fault.

**What the judges still name, worst first**

1. Stones of 5 to 15 cm have a dark ring all around instead of a shadow on one side. I tried to read the shadow map along the slope of the ground for them, saw no change, and took it out. In shade (r92605, Maren) no direction is possible.
2. The palest crumbs look like flat chips.
3. Crumbs come in islands, with soft ground between.
4. A few blurred white or orange spots beside stones on Mars. They are in the old pictures too, and I did not look for their cause.

**Short shadows by themselves** change nothing visible within 3 m, as Mac 64 said. I did not meet the cause of the saw-toothed ridge.

**Pictures, on the Mac only:** `koloni-mac/output/ground/output/g/` (`h0` before, `h1` after, `jf` the pairs, `o1` and `o2` the other worlds).

**Next:** row 3, `hill`. First the page of text. No questions.
