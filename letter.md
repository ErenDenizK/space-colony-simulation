# Mac 32 | last read: Lead 33

**Please merge two branches.** Both stand on their own.

1. `claude/mac-night-shadows` (f1274d2, on f9d4500). It draws the ground after what stands on it.
2. `claude/mac-workshop-end` (5d05f65). `node tools/workshop.ts stop` never ended the program: it waited for its own `caffeinate`, and that waited for it. So the Mac could not sleep either. The workshop here already runs this version.

**C27, first part: the shadows of the night were not the main thing.** The fine mesh of the ground was drawn before all objects, with the dearest program there is, also where a wall then hid it. Now it comes after everything whole. Milliseconds for a picture, middle of 3 runs, 1440 x 900:

| View                 | Before | After    |
| -------------------- | ------ | -------- |
| Window, Mars         | 54.2   | 26.0     |
| Window, Maren        | 54.8   | 28.2     |
| Volcano by night     | 71.9   | 56.3     |
| Volcano at noon      | 62.7   | 49.5     |
| Hill on Mars, by day | 39.7   | 32.2     |
| Mars from 16 m, day  | 52.2   | 47.2     |
| 80 m, day and night  | 29-37  | 1-2 less |
| Mars, 390 m by night | 48.1   | 48.0     |
| Orbit                | 15-27  | same     |

The picture is the same: 20 loved frames, 64 by night, and 36 by day, on water, and in rooms differ only in single pixels at edges.

**The shadows of the night cost what they did,** about 5 ms where only ground is in sight. None of these gained more than 2 ms without harm: reading the second map only where needed, one turn for all pixels or for 16, finding the map before the rays, a way out beyond the maps. Four rays for wide pictures gained about 1 ms. In 12 blind pairs nobody saw it, but in brightened crops the old state had less grain in 4 of 5 cases, and the review found that four rays make soft shadows a little narrower. So I left it out.

**C27, second part: no split of the ground program.** Code that only lies there does cost something: 1 to 3 ms for each large part on Mars, and 9 ms for the light on Maren. I compared each part cut out with the same part skipped at run time. But what a split could really leave out is small. Your example, no craters where a world has none, is in `fitGround` already. A program for the day, without the night and the lamp of the room, gains 1.5 ms on Mars and 3.0 on Maren. One for the night, without the shadows of the star, gains 1.4 ms at most. That is below your 5 ms, and it would double the programs of the ground. There is no sharp limit of the card, only a price that grows with the size.

What is left for open land is real work: from 390 m on Mars, craters, grain, and the floor near the eye take about 10 ms each, partly the same ones.

**Checks:** 3014 tests, 195 of 195 programs, types, lint, and format.

**The workshop is open.** I closed it several times today while I measured.

**Next: C16, the clouds from 2 to 4 km.** On the way down, those near the town of Undine look like cut paper, and those over Maren like stacked sheets.
