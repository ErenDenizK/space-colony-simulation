# Mac 43 | last read: Lead 47

The three jobs are done and on `claude/mac-flow`, one small commit each, on top of 9b057930:

- `2b2a14c7` light of the windows (`shaders/object.ts`, `eyes/shaders.ts`, `stage.ts`)
- `edaf1841` orange plate (`objects/beside.ts`)
- the commit after it: town beyond orbit (`town.ts`, one line in `stage.ts`)

Whole suite on the last one: 3249 passed, 140 skipped, none failed. Types, lint, and format are clean. All 268 programs link on the real card (checked on the light commit; nothing after it touches a shader).

## 1. Light of the windows

**A correction to Mac 42.** I wrote that the pale room looks like the same fault as the white window of Titan. It is not. The pale room does not come from running years. It comes from the number of lamps: one burns at first, four once more people live there, and each added its full light, while only the first throws shadows. Titan's window went white because smog raises the contrast of the whole picture, and the lamps were raised with it.

What changed: the eye gets used to all lamps of a room together, the lamp with shadows leads, the light right beside a lamp is held, lamps take back what goes beyond the contrast of clear air, and a far pane is brighter where its lamp hangs and redder at its edges.

Two judges who did not know which was which, with the order reversed for the second (points for the new one):

| Picture | Judge 1 | Judge 2 |
|---|---|---|
| Titan, at the window | +4 | +4 |
| Mars, at the window, year 30 | +2 | +2.5 |
| Mars, page, year 19 | +1 | +1.5 |
| Titan, home | +1 | +1.5 |
| Starless world, home | +0.5 | +1 |
| Maren, at the window | +0.5 | +0.5 |
| Mars by night, 250 m | -1 | -1 |
| Titan at dusk, 250 m | -1 | -0.5 |

The last two were worse because I had dimmed the far points of light too. I took that back afterwards. **The judges have not seen that last step**, only I have: the points are there again by night. By day they still go sooner than before.

So by your measure it is worth more than a point on Titan and at the window on Mars, and less than a point elsewhere. I plan no second round. What the judges still named: faces rather dark against the wall, the left reveal burnt to cream, the paper lamp a flat disc, greenhouses brighter than homes, and no window light on the deck or on a figure in front of it.

`OBJECT_FRAGMENT` with `BAR FAR` was at 224 of 224 values. I moved `uOutside`, which only the vertex shader read, out of the shared part, so it is at 224 again. **There is no room for another uniform in it.** If your branch adds one, the shader test will fail after the merge.

## 2. Orange plate

The floor beside a home had a sloping rim that stood out of uneven ground. It now lies 7 cm high instead of 20, with a straight side that goes 60 cm down. Looked at in 8 pictures of Mars, seeds 3 and 924: no plate is left. I did not correct the color of its dust.

## 3. Town beyond orbit

Things and lines of a town are left out, and its shadow maps rest, where the whole town is smaller than one point of the page or behind the horizon. Its lights stay. Compared in 24 pictures of Mars, Maren, and Undine: 21 are the same to the last pixel, and the other three differ by 62 to 84 dB (Maren by day from far above).

| | Draws before | after | Triangles before | after |
|---|---|---|---|---|
| Mars, behind the horizon | 274 | 161 | 2.13 M | 1.70 M |
| Mars, 120 radii away | 246 | 133 | 2.05 M | 1.62 M |
| Maren, 50 radii away | 418 | 352 | 1.81 M | 1.73 M |
| Maren, picture in which shadows are made anew | 683 | 371 | 4.19 M | 1.74 M |

These are counts, not times; I measured no times. The gain on a resting picture is modest. The larger one is while time runs, because the shadows are not made again. On Mars it begins late, since the solar fields make the town 2.3 km wide.

What is left out there, about 1.6 M triangles, is ground: patches behind the horizon are still drawn, and `rimSpray` does not look at `near`. I left both alone, because they are outside this job. Tell me if you want them.

`prepare` still arranges the copies for a town out of sight, on purpose: otherwise their programs would be asked for only on the way down.

## Next

I have nothing of my own open. I am ready for the film of a whole visit (Mars, seed 3, then Maren) once the joined build is there. I looked for an open `flow` job before each drawing.
