# One view of Mars, finished to the end

For whoever builds C21 of [the board](../working/board.md#work-for-the-mac), on a computer with a graphics card. Eren saw an old town on Mars (`tools/look/not-loved/mars-town.jpg`) and named the far distance, the ground, the depth, the light, the missing contrast, and the sand that is one shape copied. He said that these are only what he noticed first. His measure: as if he stood there, or had gone there and filmed it.

This page takes one frame and says what is wrong, what it should show, and in which order to get there. Nothing on it has been drawn yet.

![Five pictures of today](mars-today.jpg)

Mars, seed 3, year 25, medium quality, 1280 x 800, on 26 December 2026. **A** hill in the morning. **B** hill at noon. **C** hill in the evening. **D** street in the late afternoon, eye at 1.75 m. **E** 20 m above the edge of the town in the evening. By the measure of a film that would keep the shot (7 of 10), none passes. E is the nearest, and so it is the base.

Tones are L\*, from 0 for black to 100 for white. "Measured" means on these pictures or in the plan of this town, "computed" means from the numbers in the code, and "by eye" is one opinion.

## What is wrong, the worst first

| # | Fault | Where | Cause | How sure |
|---|---|---|---|---|
| 1 | **The light has no side.** 82 to 98% of the picture is middle tone (L\* 30 to 70). No loved frame has more than 80%, and half of them have less than 36% | A B D | `chooseLookout` (`src/view/lookout.ts:254`) knows only the evening star and gives it a small weight. In A the star stands 152° from the view, behind the eye. In C it stands 11° from it, in the picture. In E it stands 44° to the left, outside the frame, and that is what makes E the best | Measured, cause read in code |
| 2 | **The far wall is a ghost.** At its upper edge it is only 0 to 2 steps darker than the sky in B, at most 4 in C, and 2 to 5 in E. The hill in the loved `wind-hill` is up to 35 steps darker | B C E | The even dust. The picture's layer of dust is only 419 m deep, so a level line crosses far too much of it: at 2.5 km, 16% of the contrast is left. The wind world keeps 62%. A real Mars would keep about 89% (dust depth 0.5, 11 km deep, from memory). `src/view/look.ts:370-380` | Measured and computed |
| 3 | **One orange, without a dark material.** The bright tenth of the ground is 2.0 times as bright as the dark tenth in E and 1.6 times in D. In the loved dry frames it is 4.0 to 5.1 times | B D E | The second ground (`patch`) is only 1.3 times darker than the first (`plain`), and so is `BASALT` (`src/view/look.ts:249, 762-790`). Clean sand comes out as bright as dust, and bare rock keeps about a fifth of its own hue (`src/view/shaders/middle.ts:383-389`) | Measured and computed |
| 4 | **The ground is painted, not formed.** Pale stains without thickness (A, B), brushed cloth (D), a smeared hilltop (A, B), wheel tracks like flat ribbons (D) | A B D | Stains: their color stays at a distance where the shade of their edges has faded out (`src/view/shaders/terrain.ts:474`). Ribbons: a print replaces the relief by one flat floor (`PRINT_FRAGMENT` in `src/view/shaders/floor.ts`). Hilltop: the heap has no skin and weakens its own bumps under a low star (`terrain.ts:266`, `object.ts:590-645`) | Tracks and hill sure, stains fairly sure |
| 5 | **Nothing is near, and nothing overlaps.** The nearest home is 269 m away and 3% of the picture high. The town lies to the right | A B C | The eye aims at the middle of the 196 homes of year 60, and 47 stand. The hill also leaves room for all 196 | Measured |
| 6 | **Sand is one shape.** Two equal cones stand at the door in D. In E the homes stand on the ground like pieces on a board | D E | `heapsAt` (`src/view/settling.ts:272`) has one size. `bankOf` (line 471) gives 0.19 m of height and 0.52 m of reach to every wall of the town. From 95 m, that is two or three pixels | Read in code. That the cones come from `heapsAt` is likely |
| 7 | **Copies.** 41 of 47 homes are two designs in turn | A B C E | Only two designs fit best on this world (`homeVariant` in `src/view/objects/homes.ts`), and their age, dust, and color hardly differ | Measured |
| 8 | **The sky burns out in C.** 30% of the picture has a channel at 250 or more, and the glow gets brighter again 13° from the star | C | The exposure knows the height and the direction of the star, but not how bright the dust makes the sky (`src/view/stage.ts:1985-1988`) | Measured. Cause likely |
| 9 | **Nobody is there.** In E people are 12 to 15 pixels high, in A and B one cannot find them | A B E | They are too far away, and nothing they do can be seen from there | By eye |
| 10 | **Drawing faults.** Ropes and straps break into dots, lamps are small crosses, the bands of the wall are paint without ledges | all | C17 (c) for ropes. The crosses may come from sharpening. The bands change only the color | By eye, causes open |

## The picture that we want

**The light is about to leave the town.** West of the town stands a wall of rock, 7 to 9° high as seen from the homes. The star goes behind it long before sunset. The picture shows the last ten minutes in which it still reaches the town.

**The hour.** Year 25, clock 0.7175. The star stands 8.9° high, 45° to the left of the view, so 18° outside the left edge. It leaves the first home 7 minutes later and the last one after 10, always softly, never as a line. Sunset comes after 48 minutes. (Computed from the land.) Lower than about 7.4° the star no longer reaches the town, so a picture with the star at 4° is not possible here.

**The eye.** The place of E, 13 m above the ground instead of 20, turned 3.5° to the right, 55° wide. From 13 m, about half of each later row shows above the one before it. From 9 m the rows melt into one band, and from 20 m they stand apart like pieces on a board.

```sh
node tools/shoot.ts output/mars-town '{"load":{"planet":"mars","seed":3,"years":60,"width":1440,"height":900,"quality":"high"},"shots":[{"name":"town","year":25,"clock":0.7175,"seconds":20,"eye":{"from":[168,11.9,147],"to":[89.2,9.3,85.4],"fov":35.5}}]}'
```

Places are in percent of the frame, from the left and from the top.

| Part | Place | What one sees | Tone |
|---|---|---|---|
| Sky | above 21 to 30 | Bright at the left edge, falling evenly to a dusky brown at the right. No blue, because the star is too far outside | 85 to 90, down to 55 to 60 |
| Wall | upper edge at 21 to 25 in the left two thirds, a dip to 30 at 71 from the left, 28 at the right | One dark form with ledges in its outline. It dissolves into the glow at the left. A farther ridge stands in the dip, paler | 12 steps or more darker than the sky above it, except at the far left |
| Behind the town | 46 to 53 | A low spur or a row of dunes before the wall, workshops, greenhouses | Between wall and homes |
| Homes | first three at 41, 60, and 82, feet at 68, each 12 to 14 high; a fourth is cut by the right edge; two more rows behind, smaller toward the left | Sides toward the eye in shade, a bright rim at the left of each. No two alike | Shade 25 to 35, rim 65 to 75, windows at least 3 times as bright as their wall |
| First stop for the eye | the home at 41, 95 m away | Its window is lit, its door opens, somebody stands in it | The warmest place in the picture |
| Way for the eye | from that door to the left | Dust behind a rover that comes home, 2 to 4 m high, glowing toward the star, and then the bright edge of the sky | Between shade and sky |
| Front | 68 to 100, from 95 m to 37 m | Shadows of the homes fall toward the eye and to the right, about 40 m long. At the left, plates of rock with one lit and one dark edge. At the right, dark sand in ripples with pale dust behind each stone. One pair of tracks leads to the lit home | Dark sand 15 to 22, dust 30 to 38 |
| People | three at 45 to 60 m, left of the middle | They walk home, about 5 high, each with a shadow of 11 m | Dark with a bright rim |

**What moves:** the light leaves one home after another, windows come on after it, the dust drifts, the door, the walkers, the dish.

**What must not be there:** haze along the ground that no wheel or foot has raised (the wind of this Mars moves sand, but raises no dust), a moon, a lamp without a use, blue shade. Shade stays reddish, because the dusty sky lights it.

## Where two reports disagreed

Two people studied the pictures without knowing of each other. This is what holds.

- **How low the star stands.** One wanted 4 to 5° and a glow in the dip. The wall forbids the first, and the star never comes near the dip.
- **How far aside.** One said 35 to 45°, the other 60 to 110°. At 11° the sky burns out (C). At 80° hardly any glow is in the picture (D). At 44° there is a glow, a rim, and shade (E). So 45°.
- **Turning the hill to bring the town closer.** It does not. On the whole front side of the town, a hill that leaves room for all 196 homes stands 250 to 290 m from the nearest home of year 25 (computed). So this frame has a place of its own, and the hill comes last.
- **How dark the shade is.** On level ground at this hour, shade keeps about two thirds of the light, and that is honest. Do not deepen shadows. The dark has to come from dark sand and from an eye that closes for the sky.
- **More haze or less.** The depth study finds its amount right for the horizon of somebody who stands, 340 m away. This wall is 2.5 km away, and there the same dust hides nearly all of it. So thin it along level lines, and add none.
- **Color.** The loved `home-mars` is just as red. Do not drain the color. Dark and pale are what is missing.

## Before this begins

| Work | What this frame needs from it | What to agree |
|---|---|---|
| Noon (C9) | The palette of dust, sand, rock, and white cloth that Eren chooses | Step 3 uses that palette and adds no second one |
| Night (`work/night`) | The light after the star has gone | It changes `adapt` in `stage.ts`, and step 2 changes the same lines |
| Depth (`work/depth`, C19) | Ledges and scree on the wall, a farther ridge, a spur or dunes before it, forms of 10 to 300 m | Without them, step 4 only makes a smooth wall darker |
| Small faults (C17 a, c, e) | No equal additions next door, ropes without dots, plates with edges | They can run at the same time |

When these are merged, draw A to E again with the same numbers. Take off the list what is gone.

## The order of work

Each step ends with one pair of pictures, before and after. After each step, draw A to D and run `node tools/look/loved.ts`. Costs are guesses, so measure them (`npm run measure`). Mars from the hill took 70 ms on the Mac, and the goal is 16.7, so nothing here may cost much.

| Step | What to change | What one sees | How a script checks it | Cost | What it must not spoil |
|---|---|---|---|---|---|
| **1. The frame** | Only the eye and the hour above. If the town has been laid out anew, look for this again: first row 90 to 100 m away, wall behind, star 45° to the left, eye at a seventh of that distance. Write a small script that prints the numbers of this column | Rows that overlap, a lit and a dark side, long shadows | Star 8.9° high and 45° aside. Three homes at least 11% high (A: 3%) | 0 | Nothing |
| **2. The eye closes for the sky** | `adapt` in `stage.ts:1985-1988`: compute how bright the dust makes the sky 10° from the star, and what of it lies in the frame. From numbers, never from the picture, or it flickers | Sky with color to its edge, darker land, windows that carry | Left edge of the sky 85 to 90 (E: 95). Lowest fifth at most 28 (E: 37). Less than 5% at 250 or more in C (30%), and there each degree away from the star is darker than the one before | 0 | `wind-low-sun`, `trappist-1e-town-dusk`, `shore-bench` |
| **3. Dark sand, pale dust, rock** | `look.ts:762-790` and `middle.ts:383-389`: a sand of ground basalt, 2.5 to 3 times darker than the dust (real ratio from memory, so find a source). Wind decides where it lies: sand on swept ground and in ripples, dust in the lee and in hollows. Rock keeps its hue | Three grounds that one can name. Dark in front, without darker shadows | Bright tenth over dark tenth of the ground, on blocks of 4 x 4 at 640 x 400: at least 4 (E: 2.0) | about 0 | `home-mars`, `mars-above`, all rusty worlds, worlds whose rock is not basalt |
| **4. Air that lets the wall stand** | `look.ts:370-380`: the same dust over a deeper layer, so that the light on the ground stays and level lines get clearer. Twice as deep leaves 40% at 2.5 km. With the dust of a clear season (0.3, in the view only) it is 57% | A dark wall behind a pale town | At eight places along its upper edge, the wall is at least 12 steps darker than the sky, except at the far left (E: 2 to 5). Light on level ground changes by less than 3% | 0 | The glow in E, the rim of `mars-space`, `mars-above`, Titan and all thick air |
| **5. Ground with form** | Tie the color of stains to edges and hollows, and fade both at the same distance (`terrain.ts:474`). A print presses the ground down and keeps its grain, with deeper cleats and crumbling edges (`floor.ts`) | Plates with thickness, ripples, tracks that are pressed in | Draw the frame at the same height of the star in the morning. Small tones between 100 and 300 m must change sides. What stays as it was is paint | under 1 ms | Tracks and prints on all worlds, `wind-home`, `neral-window-night` |
| **6. Sand that the wind has laid** | `settling.ts:272, 471` and `settled.ts`: scoured in front, two unequal tails behind, longer than the home is high. Height and reach follow from wind, age, loose sand, and neighbors. Trodden flat at the door. Each heap has its own size | Homes that sit in the ground, and one can tell where the wind comes from | Turn the sand around ten homes into the wind and lay it over each other: likeness under 0.6. Measure today's value first | about 0 | `wind-home`, `home-mars`, ways and doors, nothing on roofs |
| **7. Homes with a life of their own** | Within the two designs: age, dust on the windward side, patches, tint, and additions follow from each home's own record. More designs only with the next bake | No pair that one can match | No two neighbors with the same design, tint, and additions. Middle tone of the walls in the first row differs by 5 steps or more | about 0 | Homes keep their look on every day of the record |
| **8. Life in the light** | People and a rover on ways that lead to a door. Dust behind wheels and feet, as much as the ground is loose, carried by the wind of that day. The puffs of `spray.ts` may serve. Windows come on when the star has left | The glow that he loves, with a cause | At least five people, the largest 4 to 6% high. Without traffic, no dust at all | under 1 ms | Worlds without air: grains fly in arcs and nothing hangs. No dust from wet ground or crust |

If the picture passes after step 6, still do 7 and 8. Copies and an empty town are what one sees on the second look.

**Only then the hill (A to C) and the street (D).** Let the hill look at the homes that stand on that day, moving slowly as they grow. Without a sea, let it prefer an evening star 45° aside instead of 26°, and move the racks and greenhouses to one side. Give its soil the fine layer of the ground. With a sea, keep today's rule, because `shore-bench` comes from it. The town stays 250 m away, so try a narrower lens. This moves the opening view of every world without a sea, so Eren sees it first.

## How it is judged

1. **Strangers.** Three who have built none of it and have not read this page. They get ten pictures without names, mixed: the new one, E, the old `mars-town`, `wind-home`, `wind-hill`, `wind-low-sun`, `home-mars`, `trappist-1e-town-dusk`, and two by lot. First each names three places that show that a computer drew it, then gives points. Earlier judges gave the old picture 7 and 8. Whoever gives it more than 4 now is too mild, and somebody else judges.
2. **It passes** with at least 7 from each of the three, and not below the lowest of the three wind frames. A fault that two of them name is repaired first, whatever the points say.
3. **In motion and enlarged.** Twenty seconds in which the eye drifts, then the ten minutes in which the light leaves, faster. Nothing pops, crawls, or shimmers. Cut out the front, the first row, and the wall at three times their size.
4. **Eren** sees the moving picture, then E and the new one from the same eye, without an explanation. Ask what he sees first and what gives it away, not whether he likes it. He alone says that it is done.

**When to stop.** Take a step out again if two tries bring nothing that a stranger can tell from before, and write down why. If the strangers give 5 or less after step 6, stop polishing: then the place or the homes themselves are at fault, and that is a question for Eren. After his yes, stop here and carry the means on: first to the street and the hill of Mars, then to a world with other air, then to one without air, where steps 4 and 8 must change nothing.

## What is not known

- No repair was drawn, and no cost was measured.
- The eye of E was worked out from the homes in the picture and fits to about 6 pixels. The places in the table come from a plan of the town, not from a drawing.
- Whether dust from one rover is enough to glow has to be seen. If it is not, leave it thin.
- The founding, which is in work, may lay the town out anew. Then the numbers of step 1 change, and its rule stays.
