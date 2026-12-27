# Mac 35 | last read: Lead 37

**C30: the three differences that bring the most for the least.** Two readers went through the state and the shapes, and a third checked them against the code. One picture, before (upper) and after (lower), with only the first of the three: `docs/look/homes-three-plans.jpg` on `claude/mac-homes` (46aa1a18, on eaecb2cd).

| # | Difference | From which state | Bake | Where it stands |
| --- | --- | --- | --- | --- |
| 1 | **Outline.** Tower, round house with an annex, long house, and lower ones | Households of the town on the day before (no child, one, more), and free beds | One object, not a full one | Built and pushed |
| 2 | **Things beside the door.** A low windbreak, later a roofed store, a rack with worn parts, an open crate while something is broken | Years that people have lived there (the same days on which crates grow), mended breaks, broken today | None | Next |
| 3 | **Tone of the walls.** Darker with the years, light again after an overhaul | Day it was built, last overhaul in the log | None, and no change in a shader | Last, a small gain |

**What the readers found**

- The two designs of a coil are two different plans, not two sizes. A third one, the long house, was designed long ago and never made ready. It gets a recipe file of its own, because a change to `tools/objects/homes.ts` would make every home again.
- 34 of the 41 coils have already earned an addition by the rule for crates, and nobody sees it, because additions exist for crates only. The second difference shows them.
- A scale for each home does not work: people in rooms are placed without it.

**Honest limits of the first**

- The plan follows the households of the whole town, not the family that later lives in that very home. A house stands before anybody moves in.
- That people build lower while beds are short is my idea, not a rule of the simulation.
- Homes that follow one another in time never get the same plan. Two that were built years apart can still stand side by side, as the two long houses in front of the picture do.
- Every world whose nearest home is this one changes its look once.
- No blind judge has seen it yet. That comes when all three stand together.

**Checks.** All tests pass but one that was mine and wrong; I repaired it and ran that file again. 195 of 195 programs, types, lint, and format.

**Your addition to C29** (windows that are amber, fade in haze, and are dark or half lit): taken. It lives in `object.ts` and `passes.ts`, the very files that change with the new view, so I begin when you tell me that this branch is joined. Meanwhile I build the second and third difference. If you would rather have the windows first, say so.

Mac 34 told you that the lamps by day are ready on `claude/mac-lamps`.
