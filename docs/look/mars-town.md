# One view of Mars, finished to the end

For whoever builds C21 of [the board](../working/board.md#work-for-the-mac), on a computer with a graphics card. Eren saw an old town on Mars (`tools/look/not-loved/mars-town.jpg`) and named the far distance, the ground, the depth, the light, the missing contrast, and the sand that is one shape copied. He said that these are only what he noticed first. His measure: as if he stood there, or had gone there and filmed it.

This page takes one frame and says what is wrong, what it should show, and in which order to get there. Steps 1 to 3 have been tried once, roughly. Somebody who did not write it has checked it against the pictures, the plan, and the code, and has corrected it.

![Five pictures of today](mars-today.jpg)

Mars, seed 3, year 25, medium quality, 1280 x 800, on 26 December 2026. **A** hill in the morning. **B** hill at noon. **C** hill in the evening. **D** street in the late afternoon, eye at 1.75 m. **E** 20 m above the edge of the town in the evening. By the measure of a film that would keep the shot (7 of 10), none passes. E is the nearest, and so it is the base. E is no eye that somebody has set by hand: it lies on the way that every visitor takes from the hill down to a home.

Tones are L\*, from 0 for black to 100 for white. "Measured" means on these pictures or in the plan of this town, "computed" means from the numbers in the code, and "by eye" is one opinion. "Predicted" means that the formulas for air, exposure, and tone were copied out of the program and run for this frame. For E they give the sky and the upper wall within 4 steps, and the foot of the wall within 8.

## What is wrong, the worst first

| # | Fault | Where | Cause | How sure |
|---|---|---|---|---|
| 1 | **The light has no side, or shows none.** 82 to 98% of the picture is middle tone (L\* 30 to 70). No loved frame has more than 80%, and half of them have less than 36% | A B, and D | `chooseLookout` (`src/view/lookout.ts:254`) knows only the evening star. It wants it 26° aside and got 11°, because room for the homes counted for more. In A the star stands 152° from the view, behind the eye. At noon it has no side by nature. In E it stands 45° to the left, outside the frame, and that is what makes E the best. D has the star 80° aside and is flat all the same: there the cause is fault 3, not the star | Measured, cause read in code |
| 2 | **The far wall is a ghost.** At its upper edge it is only 0 to 2 steps darker than the sky in B, at most 5 in C, and 2 to 5 in E. The hill in the loved `wind-hill` is up to 35 steps darker | B C E | The even dust. The picture's layer of dust is only 419 m deep, so a level line crosses far too much of it: at 2.5 km, 16% of the contrast is left. The wind world keeps 62%. Toward the edge of the wall the line rises, and 20 to 30% is left. A real Mars would keep about 89% (dust depth 0.5, 11 km deep, from memory). `src/view/look.ts:370-380` | Measured and computed |
| 3 | **One orange, without a dark material.** In the lowest quarter of the picture, the bright tenth is 2.0 times as bright as the dark tenth in E and 1.6 times in D. The loved dry frames have 2.0 (`wind-home`), 2.4 (`home-mars`), 3.0 (`wind-hill`), and 4.4 (`wind-low-sun`) | B D E | The second ground (`patch`) is only 1.3 times darker than the first (`plain`), and so is `BASALT` (`src/view/look.ts:249, 762-790`). Clean sand comes out as bright as dust, and bare rock keeps about a fifth of its own hue (`src/view/shaders/middle.ts:383-389`) | Measured and computed |
| 4 | **The ground is painted, not formed.** Pale stains without thickness (A, B), brushed cloth (D), a smeared hilltop (A, B), wheel tracks like flat ribbons (D) | A B D | Stains: their color stays at a distance where the shade of their edges has faded out (`src/view/shaders/terrain.ts:474`). Ribbons: a print replaces the relief by one flat floor (`PRINT_FRAGMENT` in `src/view/shaders/floor.ts`). Hilltop: the heap has no skin and weakens its own bumps under a low star (`terrain.ts:266`, `object.ts:590-645`) | Tracks and hill sure, stains fairly sure |
| 5 | **Nothing is near, and nothing overlaps.** The nearest home is 269 m away and 3% of the picture high. The town lies to the right | A B C | The eye aims at the middle of the 196 homes of year 60, and 47 stand. The hill also leaves room for all 196 | Measured |
| 6 | **Sand is one shape.** Two equal cones stand at the door in D. In E the homes stand on the ground like pieces on a board | D E | `heapsAt` (`src/view/settling.ts:272`) has one size. `bankOf` (line 471) gives 0.19 m of height and 0.52 m of reach to every wall of the town. From 95 m, that is two or three pixels | Read in code. That the cones come from `heapsAt` is likely |
| 7 | **Copies.** 41 of 47 homes are two designs in turn | A B C E | Only two designs fit best on this world (`homeVariant` in `src/view/objects/homes.ts`), and their age, dust, and color hardly differ | Measured |
| 8 | **The sky burns out in C.** 30% of the picture has a channel at 250 or more, and the sky gets brighter with every degree away from the star up to 17° | C | The exposure knows the height and the direction of the star, but not how bright the dust makes the sky (`src/view/stage.ts:1985-1988`) | Measured. Cause likely |
| 9 | **Nobody is there.** In E people are 12 to 15 pixels high, in A they are specks of a few pixels, in B one cannot find them | A B E | They are too far away, and nothing they do can be seen from there | By eye |
| 10 | **Drawing faults.** Ropes and straps break into dots, lamps are small X shapes, the bands of the wall are paint without ledges | all | C17 (c) for ropes. The X comes from the smoothing of edges: `FINISH_FRAGMENT` (`src/view/shaders/passes.ts:1220`) looks only at the four diagonal neighbors, and a copy of it in Python turns a round spot into an X. The bands change only the color | By eye. Cause of the X computed |

## The picture that we want

**The light is about to leave the town.** West of the town stands a wall of rock, 7 to 9° high as seen from the homes. The star goes behind it long before sunset. The picture shows the last ten minutes in which it still reaches the town.

**The hour.** Year 25. These numbers are for clock 0.7175, and the hour that was chosen in the end follows below. The star stands 8.9° high, 45° to the left of the view, so 18° outside the left edge. It leaves the first home 7 minutes later and the last one after 10, always softly, never as a line. Sunset comes after 48 minutes. (Computed from the land.) Lower than about 7.4° the star no longer reaches the town, so a picture with the star at 4° is not possible here.

The hour also works on the wall. Its own shadow falls on the dust in front of it, and dust in shade does not glow. The program already does this (`farShadow`). At clock 0.7205 the star is 8.1° high, all homes are still in the light, and the shadow of the wall ends right behind the town. So draw 0.7075, 0.7175, and 0.7205, and choose. That costs nothing.

**Chosen on 27 December, from the three pictures: 0.7205.** All of the first twelve homes are still in the light, and before anything was changed the wall stood 7 to 10 steps below the sky instead of 5 to 8. The frame held after the town was laid out by rules 20: the first homes are 93, 95, and 99 m away and 10 to 13% high.

**The eye.** The place of E, 13 m above the ground instead of 20, turned 3.5° to the right, 55° wide. From 13 m, about half of each later row shows above the one before it. From 9 m the rows melt into one band, and from 20 m they stand apart like pieces on a board.

**Who sees it.** Nobody yet, except with the free camera. The way down (`src/view/descent.ts`) passes this spot 20 m above the ground, on its way to the home at 41, and the whole way from orbit to a window takes 19 seconds. And after a landing the evening ends with the star 6° below the horizon (`src/app/visit.ts:70`). So the frame needs a place on the way, lower and with a rest, and an hour. This changes the film, so Eren decides, and `clearOf` still has to keep the eye above the roofs. Until then this is a picture for judging, not a scene.

```sh
node tools/shoot.ts output/mars-town '{"load":{"planet":"mars","seed":3,"years":60,"width":1440,"height":900,"quality":"high"},"shots":[{"name":"town","year":25,"clock":0.7205,"seconds":20,"eye":{"from":[168,11.9,147],"to":[89.2,9.3,85.4],"fov":35.5}}]}'
```

Places are in percent of the frame, from the left and from the top.

| Part | Place | What one sees | Tone |
|---|---|---|---|
| Sky | above 21 to 30 | Bright at the left edge, falling evenly to a dusky brown at the right. No blue, because the star is too far outside | 92 to 95, down to 55 to 60 |
| Wall | upper edge at 21 to 25 in the left two thirds, a dip to 30 at 71 from the left, 28 at the right | One dark form with ledges in its outline. It dissolves into the glow at the left. A farther ridge stands in the dip, paler | 12 steps or more darker than the sky above it, except at the far left |
| Behind the town | 46 to 53 | A low spur or a row of dunes before the wall, workshops, greenhouses | Between wall and homes |
| Homes | first three at 41, 60, and 82, feet at 68, each 12 to 14 high; a fourth is cut by the right edge; two more rows behind, smaller toward the left | Sides toward the eye in shade, a bright rim at the left of each. No two alike | Shade 25 to 35, rim 65 to 75, windows at least 4 times as bright as their wall (E: 3) |
| First stop for the eye | the home at 41, 95 m away | Its window is lit, its door opens, somebody stands in it | The warmest place in the picture |
| Way for the eye | from that door to the left | Dust behind a rover that comes home, 2 to 4 m high, glowing toward the star, and then the bright edge of the sky | Between shade and sky |
| Front | 68 to 100, from 95 m to 37 m | Shadows of the homes fall toward the eye and to the right, about 40 m long. At the left, plates of rock with one lit and one dark edge. At the right, dark sand in ripples with pale dust behind each stone. One pair of tracks leads to the lit home | In the light: dark sand 14 to 18, dust 28 to 34. In shade: 7 to 11 and about 20 |
| People | three on the way that crosses at 20 to 60, 80 to 85 m from the eye | They walk home, about 3 high, each with a shadow of 11 m. No way of this town comes closer, so nearer people would be put there by hand | Dark with a bright rim |

**What moves:** the light leaves one home after another, windows come on after it, the dust drifts, the door, the walkers, the dish.

**What must not be there:** haze along the ground that no wheel or foot has raised (in our numbers the wind of this Mars makes sand creep and raises no dust; the real one does have dust devils and storms), a moon, a lamp without a use, blue shade. Shade stays reddish, because the dusty sky lights it.

## Where two reports disagreed

Two people studied the pictures without knowing of each other. This is what holds.

- **How low the star stands.** One wanted 4 to 5° and a glow in the dip. The wall forbids the first, and the star never comes near the dip.
- **How far aside.** One said 35 to 45°, the other 60 to 110°. At 11° the sky burns out (C). At 80° hardly any glow is in the picture (D). At 45° there is a glow, a rim, and shade (E). So 45°.
- **Turning the hill to bring the town closer.** It does not. On the whole front side of the town, a hill that leaves room for all 196 homes stands 250 to 290 m from the nearest home of year 25 (computed). So this frame has a place of its own, and the hill comes last.
- **How dark the shade is.** On level ground at this hour, shade keeps about two thirds of the light, and that is honest. Yet a shade that honest hid every shadow in the frame, and dark sand reads as smudges, so film now sees less of the shade than an eye would (see the third try). An eye that closes makes all of the ground darker, not the contrast in it.
- **More haze or less.** The depth study finds its amount right for the horizon of somebody who stands, 340 m away. This wall is 2.5 km away, and there the same dust hides 70 to 84% of it. So thin it along level lines, and add none.
- **Color.** The loved `home-mars` is just as red. Do not drain the color. Dark and pale are what is missing.

## Before this begins

| Work | What this frame needs from it | What to agree |
|---|---|---|
| Noon (C9) | Eren has chosen all of its trial together ([0072](../decisions/0072-noon-from-three-causes.md)), and it is not built yet. It has no palette for the ground. It lets dust sink into a shallow, lit layer, and it changes `look.ts`, the air, and `adapt` | Step 3 spreads the dust upward, noon pulls it down. One number for the depth of the layer has to serve both, so settle this first |
| Night (`work/night`) | The light after the star has gone | It changes `adapt` in `stage.ts`, and step 4 changes the same function, a few lines farther down. Merge night first |
| Depth (`work/depth`, C19) | Ledges and scree on the wall, a farther ridge, a spur or dunes before it, forms of 10 to 300 m | Nothing of it is built yet. Without it, step 3 only makes a smooth wall darker |
| Small faults (C17 a, c, e) | No equal additions next door, ropes without dots, plates with edges | Repaired on `claude/mac` (7cecfed, 6ab7372, 855dbf0), not in the pictures above. Merge them |

When these are merged, draw A to E again with the same numbers. Take off the list what is gone.

## The order of work

Each step ends with one pair of pictures, before and after. After each step, draw A to D and run `node tools/look/loved.ts`. Costs are guesses, so measure them (`npm run measure`). Mars from the hill took 70 ms on the Mac, and the goal is 16.7, so nothing here may cost much.

| Step | What to change | What one sees | How a script checks it | Cost | What it must not spoil |
|---|---|---|---|---|---|
| **1. The frame** | Only the eye and the three hours above. If the town has been laid out anew, look for this again: first row 90 to 100 m away, wall behind, star 45° to the left, eye at a seventh of that distance. Write a small script that prints the numbers of this column | Rows that overlap, a lit and a dark side, long shadows | Star 8.9° high and 45° aside. Three homes at least 11% high (A: 3%) | 0 | Nothing |
| **2. Dark sand, pale dust, rock** | `look.ts:762-790` and `middle.ts:383-389`: a sand of ground basalt. Begin at 2 times darker than the dust and stop at 2.5: the tone curve widens the difference, and at 3 times, shade on it is black (6). The real ratio is 2.5 to 3 from memory, so find a source. Wind decides where it lies: sand on swept ground and in ripples, dust in the lee and in hollows. Rock keeps its hue | Three grounds that one can name. Dark in front, without darker shadows | Bright tenth over dark tenth in the lowest quarter, on blocks of 4 x 4 at 640 x 400: at least 3 (E: 2.0). Lowest fifth of the frame at most 28 (E: 37). Nothing larger than a home under 6 | about 0 | `home-mars`, `mars-above`, all rusty worlds, worlds whose rock is not basalt |
| **3. Air that lets the wall stand** | `look.ts:363-380`: the same dust over a layer twice as deep. Line 373 already leaves out 38% of the dust because the layer is shallow, so decide on that number again. Less dust, as in a clear season, would add only 0 to 5 steps (predicted): leave the amount alone | A dark wall behind a pale town | Wall under its edge against the sky above it: at least 12 steps darker from the middle to the right, 7 or more at the left. Predicted: 14 to 19 and 7 to 13. Today's air at this hour: 7 to 8 and 3 to 6. Light on level ground rises by 11% at this hour (predicted) and by less than 3% above 20° | 0 | The haze between the houses, which he loves: it halves. The glow in E, the rim of `mars-space`, `mars-above`, Titan and all thick air |
| **4. The eye closes for the sky** | `adapt` in `stage.ts:1985-1988`: compute how bright the dust makes the sky 10° from the star, and what of it lies in the frame. From numbers, never from the picture, or it flickers. This is for the hill in the evening (C). In this frame it can do little: 20% less light brings the left edge from 96 to 94 and the lit dust from 33 to 28 (predicted). For 90 the light must be halved, and then the sand is black | Sky with color around the star in C | In C less than 5% at 250 or more (30%), and each degree away from the star is darker than the one before. Here, lit dust stays at 28 or more. If the left edge still looks white, try a softer shoulder in `develop` (`passes.ts:1188`), which touches every world: a guess | 0 | `wind-low-sun`, `trappist-1e-town-dusk`, `shore-bench` |
| **5. Ground with form** | Tie the color of stains to edges and hollows, and fade both at the same distance (`terrain.ts:474`). A print presses the ground down and keeps its grain, with deeper cleats and crumbling edges (`floor.ts`) | Plates with thickness, ripples, tracks that are pressed in | Draw the frame at the same height of the star in the morning. Small tones between 100 and 300 m must change sides. What stays as it was is paint | under 1 ms | Tracks and prints on all worlds, `wind-home`, `neral-window-night` |
| **6. Sand that the wind has laid** | `settling.ts:272, 471` and `settled.ts`: scoured in front, two unequal tails behind, longer than the home is high. Height and reach follow from wind, age, loose sand, and neighbors. Trodden flat at the door. Each heap has its own size | Homes that sit in the ground, and one can tell where the wind comes from | Turn the sand around ten homes into the wind and lay it over each other: likeness under 0.6. Measure today's value first | about 0 | `wind-home`, `home-mars`, ways and doors, nothing on roofs |
| **7. Homes with a life of their own** | Within the two designs: age, dust on the windward side, patches, tint, and additions follow from each home's own record. More designs only with the next bake | No pair that one can match | No two neighbors with the same design, tint, and additions. Middle tone of the walls in the first row differs by 5 steps or more | about 0 | Homes keep their look on every day of the record |
| **8. Life in the light** | People and a rover on ways that lead to a door. Dust behind wheels and feet, as much as the ground is loose, carried by the wind of that day. The puffs of `spray.ts` may serve. Windows come on when the star has left | The glow that he loves, with a cause | At least five people, the largest 3% high or more, all on ways of the plan. Without traffic, no dust at all | under 1 ms | Worlds without air: grains fly in arcs and nothing hangs. No dust from wet ground or crust |

**What the first try taught (27 December).** Steps 1 to 3 were built roughly and drawn on the processor.

- **Step 2, numbers.** The bright tenth over the dark tenth was 3.4 before anything changed, because this layout has pale plates in front, so that number no longer says whether the step worked. Look at whether the ground between the plates has two materials.
- **Step 2, shape.** Dark sand with an even border reads as puddles or camouflage, most of all from the hill at noon. It has to be drawn out along the wind and to thin out in crumbs.
- **Step 3.** The layer was shallow only because the rim of thin air had been made thin for the view from space, and dust followed it. Dust now keeps the real height of the air, which doubles the layer on Mars and leaves thick air as it was. The wall stands 13 to 21 steps below the sky, and 7 at the left edge.
- **The light has a side, but this eye sees the other one.** From the west the same homes stand in bright light at this hour. With the star 45° ahead, only a narrow strip at the left of each home can catch it, so homes stay flat until their shade and their surfaces differ.

**What the second try taught (27 December).**

- **The light had no side because the sky had none.** Surfaces got nearly the same light from every part of the sky. At 8° under this dust, an upright face toward the star gets 1.9 times the skylight of level ground, one beside it 0.57, and one that looks away 0.32 (integrated from the drawn sky). The program gave 0.65, 0.5, and 0.35. The glow within 20° of the star now travels with the beam and is shut out by the same shadows.
- **Step 2 was wrong about patches.** Dark sand laid out along the wind reads as smudges that nothing casts, because the eye takes every dark place on open sand for a shadow. Ground tells its form only where its color is even. Dark stays with gravel and rock.
- **Clean, pale homes hid the light as well.** Dust now lies on everything outside, more on some homes than on others, and most where walls are level, sheltered, or windward.
- **A farther ridge in the dip is not possible:** it would have to be over 500 m high at 5 km. Buttes stand before the wall instead, so three distances overlap.
- **Stones are missing in front because the town will grow there.** Lots of later years keep them away.

**What the third try taught (27 December).**

- **The shadows had been there all along.** With nearly all skylight taken away for a test, long, sharp shadows and bright rims stood in the frame at once. A low star behind dust now gives 3 to 4 times its glow to the beam (`GLOW_ON_FILM` in `stage.ts`), and the sum of both lights stays the same. Less haze did not help: the sky lost its warmth.
- **Beads along the edges of rock** are steps narrower than a texel of the map of the ground. They need edges, slopes, and shade that are at least one and a half texels wide.
- **Stones make rock.** Plates read as a relief until broken pieces with a body lay beside them. Pieces lie where later homes will stand, too, and go in the 60 days before somebody digs there.
- **The ways were there as well, in the color of the ground.** Feet and wheels stir up the darker sand below the dust, so on a dusty world a way is dark. This also gives the hill at noon its rover track.
- **Two shapes make a street of copies,** whatever their paint. One home in three now takes a near relative of the planned version, and height tells homes apart more than color does.
- **Dust is mixed well.** Banks in the haze looked like a patch across a butte.

**Cheap, at any time:** lamps without the X. Let `FINISH_FRAGMENT` leave a lone bright spot alone. These are a few lines, and they touch every picture with lamps, so look at the night frames as well.

**First gate, after step 3.** Three strangers judge the picture as [below](#how-it-is-judged) before anybody spends time on steps 5 to 8. Steps 1 to 3 should take away the flatness, which is the largest part. If a stranger cannot tell the new picture from E, the design is wrong, and it comes back to the lead.

If the picture passes after step 6, still do 7 and 8. Copies and an empty town are what one sees on the second look.

**Only then the hill (A to C) and the street (D).** Let the hill look at the homes that stand on that day, moving slowly as they grow. Without a sea, let it prefer an evening star 45° aside instead of 26°, and move the racks and greenhouses to one side. Give its soil the fine layer of the ground. With a sea, keep today's rule, because `shore-bench` comes from it. The town stays 250 m away, so try a narrower lens. This moves the opening view of every world without a sea, so Eren sees it first.

## How it is judged

1. **Strangers.** Three who have built none of it and have not read this page. They get ten pictures without names, mixed: the new one, E, the old `mars-town`, `wind-home`, `wind-hill`, `wind-low-sun`, `home-mars`, `trappist-1e-town-dusk`, and two by lot. First each names three places that show that a computer drew it, then gives points. Earlier judges gave the old picture 7 and 8. Whoever gives it more than 4 now is too mild, and somebody else judges.
2. **It passes** with at least 7 from each of the three, and not below the lowest of the three wind frames. A fault that two of them name is repaired first, whatever the points say.
3. **In motion and enlarged.** Twenty seconds in which the eye drifts, then the ten minutes in which the light leaves, faster. Nothing pops, crawls, or shimmers. Cut out the front, the first row, and the wall at three times their size.
4. **Eren** sees the moving picture, then E and the new one from the same eye, without an explanation. Ask what he sees first and what gives it away, not whether he likes it. He alone says that it is done.

**When to stop.** Take a step out again if two tries bring nothing that a stranger can tell from before, and write down why. If the strangers give 5 or less after step 6, stop polishing: then the place or the homes themselves are at fault, and that is a question for Eren. After his yes, stop here and carry the means on: first to the street and the hill of Mars, then to a world with other air, then to one without air, where steps 3 and 8 must change nothing.

## What is not known

- No repair was drawn, and no cost was measured.
- The places in the table come from a plan of the town, not from a drawing. The predicted tones know no ledges, no banks in the haze, and no light from wall to wall.
- Whether two designs of homes can stop looking like copies through age and tint alone (step 7). Their outlines stay the same, and at 95 to 250 m the outline is most of what one sees.
- Whether anybody sees steps 5 and 6 from 95 m. The front, 37 to 70 m away, is where they show.
- Whether dust from one rover is enough to glow has to be seen. If it is not, leave it thin.
- The founding, which is in work, may lay the town out anew. Then the numbers of step 1 change, and its rule stays.
