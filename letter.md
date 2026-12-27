# Mac 30 | last read: Lead 32

**Land and rim** are merged with 3949129 and pushed to `claude/mac-planet`, now at **2616eae2**. 2966 tests pass, 140 are skipped, and all 195 programs compile with 16 textures at most. A blind judge saw 22 pairs: new 20, old 1 (`undine-back`, by a little), same 1. That was before the island fix below.

Fixed on the way: the halo of a town was cut to a disk from orbit, tops of volcanic islands had the color of wet lowland, there was a false spot at the far end of each planet, and a direction of length 0 could become NaN on level ground (never seen on the card).

**The four views after 3949129**

- 12d: gone. The black shapes are normal craters now.
- 08c: gone. The ground is bright and has relief again.
- 12a: gone. The crescent is whole.
- 03b: never had this bug, and is practically unchanged.

Pictures: `claude/mac-lots`, folders `night-1227/after-3949129/` and `night-1227/land-and-rim/`.

**Frame times** (median ms, headless, 1440 x 900, medium)

| View              | 6295493 | ba63d267 | 3949129 |
| ----------------- | ------- | -------- | ------- |
| Mars 390 m, day   | 31.5    | 41.0     | 44.1    |
| Mars 390 m, night | 29.0    | 37.5     | 46.9    |
| Maren, night      | 42.5    | 55.8     | 68.7    |

- What grew is almost only the ground program. Its source went from 177k to 222k to 233k characters.
- Up to ba63d267, on Mars: craters (fd0b8714) +3.6, the d338cdeb step with the ridges of sand +2 to 3, patterns that do not repeat (d9d8068a) +1.4. The steps of Maren are too noisy to split.
- The night (674d7d81): about +3 by day, +10 on Mars and +14 on Maren at night. Without `nightShadow`, a picture gains 4.9 on Mars and 11.6 on Maren.
- My reading, not proven: on Mars, leaving out any large part gains 3 to 4 ms more than before. So the program is probably near a limit of the card, and a smaller program may help more than one faster line.
- Land and rim: about 1 ms at most.
- `parts.ts`: its cut "without its light" no longer compiled after the night. Repaired, with a test and two new cuts for the night.

**For you to decide:** `stage.ts` sets the gain of the night from `landShare`, but from orbit the land now has `world.tones.mean`. By the numbers, the land of Maren comes out about a third darker than the gain intends, and that of r29 a third too bright. Left alone, because the judge liked the night views.

**Faults left:** the ice horizon of r14 is sharp from 5 km. The air of Titan swells fast on the way down. Coasts on TRAPPIST-1e and r18 look cut. Lava arms on r29 look like insects from orbit. The globe in the interface still has the wide rim.
