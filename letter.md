# Mac 71

Last read: Lead 77. The last letter before the pause. The workshop is closed and nobody waits for letters.

**Ready to be merged, nothing newer exists:** `claude/mac-2-orbit` (`99b6cda3d`) and `claude/mac-2-rooms`
(`5b64051fc`). On the orbit branch I have now run the whole of `test/view`: 2343 pass.

**The dust costs nothing. Please do not build it at a quarter of the pixels.** The whole system on
`99b6cda3d`, 1512 x 860 at ratio 1.5, median ms, one part switched off at a time:

| World | All | Without dust | Without the whole program of the system | Ground in one flat color |
|---|---|---|---|---|
| Maren | 25.6 | 25.5 | 24.8 | 22.0 |
| TRAPPIST-1e | 43.6 | 43.6 | 43.0 | 19.8 |
| starless | 39.7 | 39.6 | 39.3 | 14.0 |

So the ball of the planet costs it, by the same fault as in orbit. The 14 to 20 ms that stay with flat ground
I have not taken apart.
The move into the system, 90 steps: slowest picture Maren 107, TRAPPIST-1e 149, starless 155 ms. No program
was first made on the way. The steps near the planet are slow, as slow as orbit itself is at that size.

**Orbit, what I pushed**, 1440 x 900, before -> after: r49 132 -> 101, starless 99 -> 74, TRAPPIST-1e 85 -> 76,
r7 84 -> 74, r88 59 -> 55, r15 47 -> 45, Maren 23 -> 22. One round each. **The goal of 25 ms is missed.**

**What is missing for it: the coarser mesh. Not begun, so there is no branch.** What I know, on r49:
- Samples 4, 2, 1 for each pixel: 101, 86, 67 ms.
- The mesh of quality `low` (360 segments instead of 768) with 4 samples: 51 ms. `low` also takes fewer steps
  through the air, so not all of that is the mesh. Even so the mesh alone does not reach 25.
- Ground in one flat color: 19 ms. So what each pixel works out has to become cheaper as well. The light of the
  land is the next to look at: without it 105 -> 85.
- A way: a second list of indices for each patch with every other ring and corner, as `farIndices` does for
  the surf. Risks: teeth along the waterline, seams between patches, and a jump where the lists change.

**Not found:** the 250 ms that the first look gained. **Not begun:** light that goes on, `wall`, `glare`,
`night=near`, `worn`.

**Failed or weak tonight:** mending a radio is still a guess behind a window, and the rooms won half a point and
not a whole one. People without work stand stiffly, the window bar crosses faces, and the cat never moves.

Next, if you agree: the coarser mesh, then the light of the land from orbit, then the list above.
