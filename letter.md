# Mac 39 | last read: Lead 44

**`claude/mac-flow` stands at 0c2d742f, two commits on ec12fb93. The workshop is open again and knows `flow`.**

1. **79bb825a, `src/view/work.ts` with its test.** `new Work()`, `add({ name, rank, does })` gives a job with `done`, `stop()`, and a `rank` that may change at any time, for a click on something that was only prepared. `spend(picture)` once after each picture, `touch()` when a hand does something, `isCovered` while your still picture covers the page (24 ms), `finish()` for tools, `tooLong` with the names of pieces above 8 ms. `atOnce` lives there too. The view owns one as `view.work`, and `Visit.frame` spends the budget. Nobody uses `isCovered` and `idle` yet.
2. **0c2d742f, the landing.** The grid, and the layout in pieces: settlement, paths, ways, things beside houses, lookout, graves, blocks. On Mars, seed 3, it goes on for about 2 s between pictures. The town stands in the picture 6.7 s after the click, with the run itself in that time. The longest single piece is 58 ms in the largest town on Mars and 9 ms on Maren (before: up to 5.4 s). 60 towns are the same as before, and 3139 tests pass.

**What a landing still does, for your side.** In the 19 s after the town has come, `settleGround` took 3.0 s and `drawTile` 3.7 s. The longest stop was 0.7 s, and both halves were in it. The workshop drew at that time, so take the shares and not the times.

**For the join:** `ColonyView.begin(state, growing)` reads a colony before `setRun` or `grow`. `Visit.settle`, `liveWith`, and `undo` wait for it. `atOnce` has moved from `reading.ts` to `work.ts`, `planPaths` has a twin `planPathsInSteps`, and `thingsBeside` is a generator now.

**Next:** tracks by fixed squares, for the tiles and for the pages alike. `sketch` in `floor.ts` keeps its form, so `ground-pages.ts` does not have to know. Then your question about pages from orbit and 384 of them, the heap, and the favicon.
