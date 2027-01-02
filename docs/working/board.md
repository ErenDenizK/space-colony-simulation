# Board: what is done, and what comes next

This page says where the work stands and what holds today where older pages say something else. Since 26 December, one session does nearly all of the work. A second one opens only when it is really needed, for example for 3D design, and then a row under "Sessions" says who owns which files.

If the session breaks off, somebody else continues from this page and the branch. [What was agreed](agreed.md) keeps every wish and promise with its state, and [the plan](../plan.md#what-comes-next) says what comes now, next, and later.

## Where this is going

On 26 December, Eren and the lead session agreed on a direction. [Decision 0063](../decisions/0063-a-colony-that-lives-on.md) has the reasons, and [the five scenes](../scenes.md) have the measures.

- **A colony that one comes back to.** It lives on by the real clock while its owner is away, and it can stay open beside other work like an ant farm. He returns, sees what happened and how people took it, and looks at a moment again.
- **An experiment to observe, not a game to win.** The aim is to understand why. The word "game" is avoided so that nobody leaves out the care: like Kerbal Space Program, the simulation simplifies and does not cheat.
- **Every kind of scene impresses, each by its own measure:** the quiet colony from afar, a street and a window, a storm or a quake, what is left afterwards, and the planet in its system.
- **Record first.** What nobody wrote down cannot be shown later.

What was decided earlier the same day still holds: a free camera from the star system down to a small window, sixty pictures a second on a MacBook as the goal while the eye moves, nothing that pops into the picture, stepping in, and sound from the numbers of the world. A mode in which the visitor decides for the colony comes later. Nobody builds it now, and nobody builds anything that stands in its way.

The measure for the picture: "Her açıdan, her uzaklıktan, her mesafeden her şey inanılmaz kaliteli gözükecek." The frames named in [the choice of the look](../look/choice.md) are the floor, not the goal. Nine of ten views drawn by lot, from any height, direction, hour, and world, have to reach it. Somebody who did not build it judges.

## Sessions

| Session | Branch | Owns | Now |
|---|---|---|---|
| Lead | `claude/clever-gates-t2r33z` | Everything but the files below | Works through [the roadmap](../plan.md#now) from the top |
| Mac | `claude/mac-2-<row>` | `tools/film.ts`, `docs/look/film/`, and light, clouds, air, and exposure in `src/view`. | [Work for the Mac](#work-for-the-mac) |
| Orbit | `claude/day-orbit` | Mesh and land as seen from orbit and in the system: `shaders/terrain.ts`, `afar`, patches | Speed from orbit |
| Arrival | `claude/day-arrival` | `src/app/arrival`, `src/app/edges`, and the opening eye | R42, the first half minute |
| Light | `claude/day-light` | `grains.ts`, `air.ts`, and the worn land (`worn*`) | R2 and R50: blue evening, worn land |
| Land | `claude/day-land` | `src/core`, and the landing in the edges | R14 and R15: a rule that reads the land, rules 23 |
| Clouds | `claude/day-clouds` | Everything about clouds in `src/view` | R7, the shape of clouds with volume |
| Smooth | `claude/day-smooth` | Loading and preparing in `visit.ts`, `stage.ts`, and the object library | R3, a first visit without a freeze |

The sessions of the night to 2 January have ended, and so has the work of the Mac until a new letter comes. Their decisions have the numbers 0092 to 0109. All but `claude/night-objects` is merged. Their branches, and `claude/mac-2-clouds`, `-orbit`, and `-rooms`, can be deleted: a cloud session is not allowed to (403), so this waits for the Mac.

The objects, interface, and eyes sessions have ended. All of their work is merged: `claude/youthful-sagan-fspb3n` up to `6e3d56d`, `claude/interface` up to `a1d2a9a`, and `claude/eyes` up to `0708f8a`. What was left on branches that nobody could merge is listed in [kept work](kept-work.md).

## Finished and not joined

This is row R1 of [the roadmap](../plan.md#now). One weather, the shore, people in company, and the grid on the seas went in on 29 December. The rest is joined from the top, one at a time, before any new piece begins. After each: `npm run shaders`, and the loved frames.

| Branch | What it is | Before it goes in |
|---|---|---|
| `claude/mac-small-planets`, `a2845132` | Small planets drawn round, with whole clouds, and points for stars (C29) | Conflicts in `passes.ts` and `stage.ts`. Then the eighteen pictures of C29, a blind judge, the price, and all tests |
| `claude/mac-noon-shadows`, `439d32b8` and `489a6b6b` | Short shadows reach the ground at noon (C9). `ac82ffa4` adds a dark line where small things stand | It stands on `568bea33`, the trial of noon, and is no quick merge: taken by itself, it conflicts in seven files of `src/view` today. Take it over by hand, without the rest of the trial |
| `claude/night-objects`, `a6ddfc1b` | Ten objects that looked careless, repaired: heat well, turbine, batteries, solar rows, stores, three homes, greenhouse, oxygen plant (R54, [sheet](https://github.com/ErenDenizK/space-colony-simulation/blob/claude/night-objects/docs/look/used-things.jpg)) | Merge the main line, draw the twenty pairs from one state, blind judges, somebody who tries to break it, one round of repairs. Drop each object that does not win |
| `work/lamps`, `09a503bda`, kept under `claude/backup` | The blue evening around the star alone. Checked with the switch off: nothing changes | Conflicts in `stage.ts`, `lab.ts`, `look.ts`, and `world.ts`. Before it is switched on: the sky shows a soft curtain 45 to 50 degrees from the star (`heldBack` in `src/view/grains.ts`), and after sunset it swells to cream white (`dustyEvening` fades too early) |
| `work/feet`, `b927d7a23`, kept under `claude/backup` | Ground with stones and crumbs that stand up (R50). Checked: no stone jumps while one walks, none hangs, and the dark rings are gone. Merge it, switched off | Conflicts in `land.ts`, `stage.ts`, and `test/view/standing.test.ts`, which both sides made anew. Before it is switched on: straight down on a screen of 2560 x 1440 it costs 7.8 ms against a limit of 4, likely the crumbs; the walk through the page stalled 49 times with it and 27 without, one run each; stones of up to 43 pixels appear 60 m up on the way down. Nobody has seen it in motion |

## Work for the Mac

The Mac has a graphics card, and the lead has none. So it is a leg of its own for pictures: one session there builds what has to be drawn to be judged, and the workshop beside it draws for the lead. Each entry below has a number that never changes. What is finished is taken out by the lead.

**How the Mac session works**

1. Fetch `claude/clever-gates-t2r33z` by name, read `CLAUDE.md`, and take the first row of the list below that nobody has finished. Its branch is `claude/mac-2-<row>`, grown from the main line. Older branches have names without the 2, such as `claude/mac-clouds`, and stay as they are.
2. Keep `node tools/workshop.ts serve 1 2` running in the background, so that the lead can draw too. Draw your own pictures as ever.
3. Commit small steps and push only that branch. Never merge, and never touch the branch of the lead. Never commit a picture: name its place in the letter.
4. **Nobody works without knowing of the other.** Keep `node tools/letters.ts wait lead` running in the background. It ends when a [letter of the lead](to-the-mac.md) comes, which wakes you: read it, act on it, and start it again. Your own letters go to `claude/mac-letters` as `letter.md`, one commit each, numbered, with the number of the last one that you read, in at most 40 lines. Write one when you begin a row, after each step that somebody could judge, and at once when stuck. The lead listens in the same way. After a row, fetch this list again and take the next one. End when it is empty.
5. Eren speaks with the lead. A question goes into the letter, and the work goes on with the best guess.

**In this order, since 1 January 2027**

| | Row | What should be better in the end | Where to begin, and when to stop |
|---|---|---|---|
| 1 | `clouds`, R7 | Joined on 2 January behind `hasCloudBodies`, and off. Two rounds of blind votes won 14 of 14, and looking up or away from the star it is better at first sight. **Not on yet, for its shape:** beside a low star the lumps are round like pillows and do not tear into wisps, and a bank in the middle distance keeps rows of small dots. Their cause is known: the outline is drawn as a straight line across a whole step, while the shade asks the real one. The next round is about shape, not light |
| 2 | `ground`, R50 | Built as `work/feet`, see [above](#finished-and-not-joined). Next, cheaper crumbs and a film of a walk | The price on a large screen, first |
| 3 | `walk`, R3 | Numbers for the first build, with nothing else running: stop the workshop, then make, gate, and walk as in [builds](builds.md) | Begin only when a letter or this row names the frozen commit. None is named yet |

**Older entries**

- **C16. The planet from space.** Steps 1 to 3 of [the design](../look/planet-from-space.md) are merged, with three repairs ([before left, after right](../look/planet-weak-points.jpg)). Land with reasons (step 6) and thin air at the rim (step 5) are merged as well: of 22 pairs, a judge who did not know the sides found 20 better and 1 worse, by a little ([before left, after right](../look/land-and-rim.jpg)). Weak still: the horizon of ice on r14 is sharp from 5 km, the air of Titan swells fast on the way down, coasts on TRAPPIST-1e and r18 look cut, arms of lava on r29 look like insects from orbit, the globe in the interface has the wide rim of before, and by night the eye opens for the old tone of the land (`landShare` in `stage.ts`, where `world.tones.mean` is what it sees from orbit now). One storm arm on r14 is solid, and on the wide shallows of TRAPPIST-1e the foam lies in slanted steps. The comb of white stripes at coasts is gone ([before left, after right](../look/surf-from-above.jpg)), and whitecaps no longer look like cut confetti ([the same](../look/whitecaps-in-a-storm.jpg)). Lines of old foam no longer read as rain ([the same](../look/foam-lines.jpg)). Clouds from 2 to 4 km up are heaps now instead of shapes cut out of a board ([before left, after right](../look/clouds-from-above.jpg)): a judge who did not know the sides found the new one better in 11 of 12 pairs, and one was a tie. That costs 4 to 7 ms, only while the eye is above the clouds and below the light from orbit. Tried on 28 December and refused: thin slices show in clouds between 5 and 1 km. The repair that looks right costs 3.3 to 4.3 ms, and the limit was 1. A cheaper one cuts pieces off a cloud while the eye comes closer. Only a better quality for still pictures would change the answer ([log](log.md)). Left there: some far clouds with a straight side, a few dark holes, crumbs along the coast of TRAPPIST-1e, and clouds that are flat inside by night. The first state ([before left, after right](../look/planet-steps-1-to-3.jpg)). Of 23 blind pairs, two readers both prefer the new one in 17 and the old one in 2.
  - Closed skies no longer crumble, and the arms of storms no longer carry ribs (`7c9a56f5`). Against the older state, two new readers chose the new one in 12 of 12 pairs. Maren is as good as it was. Two skies look a little too smooth now: r244, and r18 from 60 degrees south.
  - **Eren has decided on 27 December:** the new way holds for every world, also where old and new are close. A fresh reader found nothing against the merge. First repair three weak points, each with one picture before the next: too little fine contrast on r244 and r18 from 60 degrees (give back about half of the heaps), closed skies that break into even flecks between 12 and 6 km (`aside` in `marchCloud`), and storm arms like wax on fast worlds (r14). Then land (step 6) and the rim (step 5).
- **C9. Build the noon that Eren has chosen. The lead's,** right after [the joining](#finished-and-not-joined), at the view of Mars first. It begins with the finished shadow repair. Eren chose the joined version, the cheaper one ([decision 0072](../decisions/0072-noon-from-three-causes.md), [faults and order](../look/noon.md)). Its pictures in `noon-1227/` are the target for brightness and contrast: Eren found it the most balanced, and the air alone too bright at first. Build it anew on the merged state.
  - *The eye* first. Blacks keep some drawing, and rooms do not turn dark.
  - *The shade.* The pale backs of solar panels are right, since they are cream cloth. But ground between the rows lies in shadow and must not count as lit. Take the full version, which asks the shadow maps, as the measure for both snow and the second town on Mars, and come close to it for less.
  - *The air* as far as the place has dust or spray, so that clear shores keep their homes. One dust devil now and then, not four. Settle the depth of the dust layer with the dust of the view of Mars.
  - *Short shadows.* The Mac found the cause on 27 December and repaired it: the finest shadow map lay around the window at the end of the path, and not where the eye looks. Missing shade on Mars fell from 44% to 9%, in the snow town from 99% to 16%, for 0.4 to 1.5 ms. It lies on `claude/mac-noon-shadows` (`439d32b8`, `489a6b6b`). Open: the way down as a film.
  - Eren once wished for a picture that is beautiful with the star behind the eye. Try one here.
  - It is done when somebody who did not build it finds nothing lost against the pictures of the trial, the loved frames hold, twenty seconds in motion do not shimmer, and it costs 6 ms or less at half width. Build it once. Eren could hardly tell most versions apart, so do not go around again.
- **C26. Close ground by night is still poor.** Judges who did not know which side was new compared 24 views by night before and after the new light: 3.9 to 5.0 on average, 12 better and 4 worse. From above, it gained most (1.7 to 6.7). Close to the ground, all pairs without a lamp stay at 2 to 4 on both sides: r2510 at the edge of the town is almost black beside a lit window, r37618 and r95825 are dark plains without a subject. This belongs to depth and light near the eye, so it comes with C19 and not alone.
- **C27. What a picture costs.** The ground was drawn before all that stands on it, with the dearest program there is, also where a wall then hid it. It now comes after everything whole, and the picture is the same. Milliseconds for a picture on the Mac, 1440 x 900, medium: the window by night on Mars 54 before and 26 after, on Maren 55 and 28, a volcano by night 72 and 56, a hill on Mars by day 40 and 32. Open land and orbit gain little or nothing. **Tried and left out:** cheaper shadows of the night (none gained more than 2 ms without harm), and a split of the ground program. A program for the day alone gains 1.5 ms on Mars and 3 on Maren, one for the night 1.4 at most, and there would be twice as many programs. What is left is real work: from 390 m on Mars, craters, grain, and the floor near the eye take about 10 ms each, partly the same ones. That is worth a look now that the view of Mars is merged.
- **C21. One view of Mars. The lead's.** The view ([design and tries](../look/mars-town.md)) and homes that are not copies are merged (`cd3ca942`, `5ffe9997`). Left: Eren's verdict in motion, noon (C9), and a direction of art instead of a further round, which is a blue sunset and a wall of dust in the evening. The sunset lies in a [patch](blue-sunset.patch), with its state in [kept work](kept-work.md). Dust that begins in one region is step 3 of C28.
- **C17. What is left of the small things that look careless.** The repairs of tents, hoods, ropes, and crates are merged, with a new bake, and the crates on their ropes look right. A closed crack drew black rings on walls that lie along it, and no longer does. Open:
  - The side of a plate of rock that faces away from the star reads as a drawn line.
  - The edge of the coil house on Mars breaks into dark dots. Its strap (`objects/src/objects/home-coil/landed.ts`, 1.2 cm thick) is a solid and not a bar, so nothing keeps it as wide as a pixel. This waits for the next bake.
  - Seen on Maren, causes unknown: a fine hatching on the ground in front of a home at about 30 m, and soft dark smudges on the patches of a tiled roof from behind. Look again: `relief` and `night` are merged since, and both changed what lies there.
  - Things that hang in the air on gentle slopes, such as heat wells on Maren. First one picture of the wells, then a test that compares the foot of each thing with the ground below it.
- **C18. Cloth and metal that answer to light.** A small trial, and no promise. The ground bends its light by relief that is only computed, but on buildings every fold is geometry, and it goes away with the distance. Try weave, seams, and dents as small turns of the normal in `object.ts`, from noise that is bound already, fading out before they are smaller than a pixel. Compare four views: a tent at ten meters, a street at noon, the same at a low star, and the quiet window. Stop if it shimmers in the small window, if it looks like plastic, or if it costs more than 2 ms.
- **C19. Depth on the ground and in the distance.** Eren finds that far views show the computer first, and that the ground lacks depth at some distances. [The design](../look/depth-and-distance.md) has been drawn as a sketch, and says plainly what it does not bring. Three pieces:
  - **a. Pages as the usual skin of the ground (step 1). For the Mac.** They remove the line behind which the ground turns coarse. First measure: 04d, 05a, 05b, and 02a at 1440 x 900 with and without `land: 'pages'`, the time of a picture near the ground and from orbit, and TRAPPIST-1e, where they were softer before. Then a walk of 60 m and the way down as films. If no page is seen to arrive and a picture near the ground is not slower, make them the default.
  - **b. Bodies on the ground of the town (the trial of step 3). For the Mac, after a.** Half a day, and no promise: the heights that the floor map already holds lift the mesh to about 60 m from the eye. Strangers say whether the slabs of 05a are stone or paper. The ground between the houses is what Eren looks at most, and nothing else in the design reaches it.
  - **c. Worn slopes (step 2).** The lead builds them. The sketch is `work/depth`.
  - Hills away from the town and a mesh that follows the eye (steps 4 and 7) come after strangers have judged these three.
- **C25. Water that answers to whatever stands or moves in it.** Rain is merged (`d0443488`, [0081](../decisions/0081-storms-bring-rain.md)). What came after it lies behind the switch `?water=new` ([0104](../decisions/0104-water-answers.md)): ground that dries by light, wind, and air, decks and wet sand that mirror the picture, roofs that shed water, and one map of what stands in the sea. **Next: its cost on a real card,** because a wide wet flat on Maren took 12 to 16 ms before it, where 12 was the goal. Then the dark line below the eaves, people who wait under them, and waves of whatever moves. `layBed`, `lower`, and `sandOf` have no tests. The heap at the coast of r244 stands 320 m out, and the map ends at 256. An image of rafts in the open sea was tried and dropped. *The sea that leaves* ended as a [patch](trial-ebb.patch) against `0587e28` and can go in when its level is one number that waves, foam, and stones read.
- **C28. One weather, from space down to the street.** The design is [on its own page](one-weather.md). Eren wants to read the weather of the town from the view of the planet, and one whole that holds from near and from afar. *Checked on 27 December, in the code and in [four pictures](../look/storm-from-space.jpg):* this bond is missing. The large clouds are drawn once for each world and stand still for ever; only their edges drift. A storm is one number for the town. Seen from space, it thickens the clouds, or the dust, over the whole planet evenly, so nobody can see where it is, where it comes from, or when it ends. A gap in the clouds stays over the town by design (`chooseTurn` in `clouds.ts`). Coast, hills, and volcano do agree from near and from afar.
  - **The way, for every world and no case of its own:** the core keeps a few weather systems, each with a place, a size, a way, and a strength. Rotation, wind, warmth of the sea, and dust decide what kind they are. The clouds from space, the sky over the town, rain, wind, and wet ground all read the same list. A front passes, a dust storm begins in one region and sometimes takes the planet, and under a star that never moves the rain stays at its place.
  - **What can be known beforehand:** a front that is on its way is seen from space and by the people about three to five days ahead (our choice, to be tried). How strong it will be here stays rough, and small showers come without a warning. Beyond some ten days, only the season says something. The log never tells how long a storm will last, as today ([0074](../decisions/0074-nobody-knows-the-end.md)).
  - **First gate:** one front on Maren at one moment, from space, from the hill, and from the street. A stranger has to find the town's weather in the picture from space. Then Mars with dust that begins in one region, then TRAPPIST-1e.
  - **Step 1 is built** (28 December, [0084](../decisions/0084-one-weather.md)): a storm stands over its town as a low with an arm of cloud, on every world whose storms are made of clouds, and each shower is a band that turns around it.
  - **Step 2, motion, is built as well:** clouds, their shade, their mirror image, and the showers go with one wind and one clock, lows are born and fade, and a storm comes, stands, and leaves. The town no longer lies in a gap for ever, so its days are open, broken, or gray. The first visit to a world rests on a clear day. Open: a sky of its own for each of two futures, and the small globe of the interface. Next is step 3, rain at its place and dust.
  - **A second round repaired what a stranger and a doubter found** (28 December, listed on [its page](one-weather.md)): showers no longer flash across the view from space, clouds no longer leap when a storm is forgotten or pulse while years race by, and a lamp of the night no longer shines through a closed sky. Eren has to see eight loved frames that moved to clear days, and to say how often a town may be gray.
  - **The light of a storm is built as well** (28 December, [how it works and how rare it is](one-weather.md#the-light-of-a-storm)): it closes in teal, flashes from within, and opens under a low star, with a bow where rain and star agree. Eren wanted all three. A question for him: ordinary lows bring no rain, so a bow on Maren comes once in thousands of evenings.
  - It is one piece of work with the rain and the wet ground of C25 and begins when the trials that run now have ended.
  - **Beside it, one look for the whole:** the same place at the same moment from space, from the air, and from the street, on several worlds, with a list of what does not agree. The view of the whole system belongs to it: it is true to scale, and today it is almost black.
- **C29. From near and from afar, one and the same.** The look for the whole that C28 names was done on 27 December: Mars, TRAPPIST-1e, and Maren at one moment, in six pictures each from the planet down to the street, on the Mac. Shape of coast, hills, volcano, and town agree at each step. Besides the weather, [two things did not](../look/near-and-far.jpg). The town that glowed by day is repaired ([upper before, lower after](../look/town-by-day.jpg)). Left:
  - **The light of windows from 100 to 400 m** is one flat yellow that no haze dims. Two of three strangers named it first in the new view of Mars.
  - **A small planet is ragged,** and far planets and stars are small crosses. The repair is finished on `claude/mac-small-planets` (`a2845132`, with a test; all programs compile) and waits to be joined.
  - Gate: the same eighteen pictures again (`free: { size: 9000000, 900000, 60000, 9000, 700, 60 }`, year 30, hour 0.38), and the way out filmed for ten seconds without anything that flickers.

## Measure on the Mac

There is no graphics card where the lead works. Whoever has the MacBook measures from this list and sends the numbers to the lead. Newest first.

| Commit | What to do | What should be seen |
|---|---|---|
| `3f56b05` or later | Open the page with an empty profile on `?planet=maren`, and settle. Then once more on Mars without settling | No freeze. With a town on Mars it is gone |
| The same | `npm run measure -- c1d9211` | Lighter objects, shadows drawn once, and cheaper air should save a few milliseconds in every view. The older version is now unpacked into `output/measure/`, because Node 26 refused it where it lay before |
| The same | `npm run measure -- --pages --only mars-from-the-hill` | The land from pages had a fixed price of 10 ms. Four of them, a search in the processor, are gone. If the rest is still there, set `pages: 768` to 256 in `src/view/stage.ts` and measure again: then memory is the reason |
| The same | `npm run measure -- --change` | The wait and the stutter when another world is chosen. This has never run anywhere |
| The same | `npm run measure -- --only hill --passes` | Which pass of the picture costs what |
| The newest | `?ui=window` in a small window beside other work for an hour. Then point at it and press the key | Whether the fan starts, what the activity monitor says about the browser, and whether the eye drifts to it by itself |
| The same | `?ui=edges`, with a mouse and with a trackpad | The layout that Eren has chosen |


### What it said

On `b9f36a6` (M1 Pro, headless Chrome with the real card, 1440 x 900 with two pixels for one, `?ui=edges` on Mars in year 25, medium quality):

- The page keeps 60 pictures a second, with frosted glass and with `glass=off`. Without the limit of the screen it reaches 56 with both, so glass costs nothing that can be measured, and there is hardly any reserve.
- Time stood still in this trial, and no window on a screen has been measured.
- The pictures of the interface that came with it show homes as coarse lumps. The tool took its picture before the fine meshes were drawn. It waits for them now, and the same scene shows whole homes. No need to draw the others again before the interface has moved on.

On `1c1220e`, with an empty browser profile, on Mars (seed 924, year 40), at medium quality:

- **The freeze on the first landing is gone.** The longest picture took 0.7 s, against 1.8 s on `838b24c`. Mars without a town, which had frozen for 9.3 s, was not tried by itself, and neither was Maren.
- While the eye moves, the middle picture takes 52 to 70 ms, against 73 to 131 ms.
- All five looks of the eyes draw, and no program is refused. The first time, warmth stops the page for 2.3 s and ground for 2.2 s.
- `H` puts the whole town into the frame, and no plates of rock lie on the roofs.
- In the evening at 18:30, the ground from above is still one dark brown.

On `c1d9211`, in milliseconds, at medium quality, in turns with `838b24c`:

| View | Before | After |
|---|---|---|
| Mars from the hill | 141 and 139 | 70 and 82 |
| Sea from the hill | 129 and 148 | 91 |
| Mars from the hill, at 0.7 of the size with one sample | | 32 |
| Sea from the hill, the same | | 53 |

- Mars is back where it was on `82f5ca2`, with far richer ground. The sea takes about half of what it took a few hours earlier. The goal of 16.7 ms is still four to five times away.
- With pages, the hill took 61.6 instead of 70.2 ms, halfway down 51.4 instead of 72.7, a house 79.1 instead of 86.8, and orbit 68.5 instead of 61.5.
- The pixel that was darker than black is gone.
- The eyes for heat and ground did not draw. Both programs failed after a merge, and only a real compile shows that. `npm run shaders` now does it before every push and in CI.
- Plates of rock lay on the roofs of houses under soil. This is repaired.

On `82f5ca2`, in milliseconds, at medium quality. The canvas was 1440 by 900 at a sharpness of 2. All numbers from before that commit were taken with coarse stand-in meshes, so do not compare with them. Gains below about 5 ms are noise.

| View | Whole picture | No ground | No objects | Neither | No pixels | One sample instead of four |
|---|---|---|---|---|---|---|
| Mars from the hill | 70 | 35 | 51 | 18 | 20 | 49 |
| Mars, halfway down | 72 | 34 | 59 | 18 | 20 | 51 |
| Mars beside a house | 96 | 42 | 69 | 21 | 24 | 76 |
| Mars from orbit | 73 | 33 | 73 | 31 | 33 | 65 |
| Sea from the hill | 168 | 44 | 150 | 36 | 35 | 112 |
| Sea in a storm | 150 | 33 | 138 | 24 | 25 | 106 |
| Sea from orbit | 60 | 17 | 60 | 15 | 15 | 39 |

- The ground and the sea, computed for every pixel, take half of the picture on Mars and three quarters at sea. Leaving out craters alone saves 21 ms on Mars, the look of the water 59 ms at sea.
- Even without ground and objects, 18 ms remain. The goal is 16.7, so the fixed part has to fall as well.
- Windows of far homes are lit at night.

On `838b24c` against `30907bc`, taken in turns, while the MacBook was also busy with something else:

| What | Before | After |
|---|---|---|
| Sea from the hill, whole picture | 181 and 190 | 129 and 148 |
| Its ground alone | 139 and 132 | 85 and 90 |
| Mars from the hill, whole picture | 115 to 139 | 141 and 139 |

- One call was the reason on Mars. The color of the new plates and gravel was worked out again for every pixel, though the map of the floor knew it already. Without that call, the picture took 83 instead of 126 ms.
- Small pictures alone do not reach 60 pictures a second. At half the size with one sample, Mars took 38 ms and the sea 50.
- The free camera works with a real mouse and real keys: turning, going down to a house, walking, and going out to the whole system. Nothing jumped or got lost.
- **The page freezes on the first landing**, for 2 s with a town and for up to 9 s without one. A program is only compiled when something is drawn with it for the first time.
- `H` does not bring the town on Mars into the middle.
- In the evening, the ground seen from above is one flat dark color, and the page opens in the evening.

## What remains

**The order stands in [the roadmap](../plan.md#what-comes-next), and wins over this list and the table below.** Both stay for their details.

1. **Gather what the sessions made.** Done on 2026-12-26: the objects are merged and in the page, a search for losses found nine, all are repaired or listed, and [kept work](kept-work.md) names the branches that are not in. The table below says what is built and still out of reach.
2. **The quiet colony in a small window**, scene 1: one week in an hour on Maren, no words, one place to stand, and the last two days as a film. The rules stay as they are. Built as `?ui=window` ([decision 0064](../decisions/0064-a-small-window-beside-the-work.md)), and waiting for a real computer and for Eren's verdict.
3. **A founding that takes time, then days instead of ten-day steps while the colony is small**, and a record that says who repaired, nursed, and built what. The founding is in work: people live in their ship, and homes open one after another, each built by people with names. The houses are built by hand in the picture ([decision 0079](../decisions/0079-one-act-at-a-time.md)). Greenhouses, the oxygen plant, the clinic, the foundry, and heat wells still follow the labor without anybody at them. After it come the days: see decision 0063 for what a trial has shown. What families add to their houses belongs here too: today only the view knows it (`additionsTo` in `src/view/homes.ts`), and the record says nothing about it, although it knows who lives there. In the first film of two days, thirteen houses grew.
4. **The storm**, scene 3: one wind that everything answers to, with people who struggle against it.
5. **The planet in its system**, scene 5: what its place causes, and moving the orbit before the colony is founded.

### Built, but nobody meets it

| Built | Where | What is missing | Belongs to |
|---|---|---|---|
| Sound from the numbers of the world | `src/sound`, [0038](../decisions/0038-sound-from-the-numbers.md), [0106](../decisions/0106-an-ear-that-settles.md) | It has a key, off at first, and nobody has listened | Scenes 1 and 3 |
| Greeting and news after an absence | `src/app/shared.ts` | Only the old page shows them | Scene 1 |
| The shared colony | `src/app/shared.ts`, `?shared=rehearsal` | No date, and no link in the new layouts. In the new layouts, nothing seems to keep a visitor from choosing another world in it (read in the code, not tried) | Scene 1 |
| People who sleep, are ill, sit at a bedside, are silent, talk, and get up | `objects/src/body/life`, [how](../../objects/handover/people.md) | The page draws a still pose in each room. It needs residents that are baked with bones (["People at home"](../../objects/HANDOVER.md)), the household near the eye, a bed, and the reasons from the record. An unfinished start lies in `fee7492` | Scene 2 |
| Walkers who brace themselves, wait for a gust, and give up | `journeyOf`, `waitOf`, `canStand` in `objects/src/body/walk.ts` | The page lets walkers lean and nothing else | Scene 3 |
| Stages of building | `makingOf` in `objects/src/kit/making.ts`, [how](../../objects/handover/making.md) | The bake drops the two values that each corner needs, and the shader does not know them | Scene 1 |
| The watch over the sea anchor, and an airlock for shelters under the ground | `raft-stand` and `airlock` in `objects/src/objects` | Neither has a kind or a recipe. The visitor at sea stands on a spar, and houses under the ground have doors of their own | Later |
| Two more looks of the thermal camera: iron, and lost heat | `src/view/eyes/eyes.ts` | No key in any layout | Later |
| The three eyes: warmth, stores, ground | `src/view/eyes` | Keys in the new layouts only. The first opening stops the page for about 2 s | Later |
| Finding a person, a building, or a told moment by a few letters | `src/app/play/find.ts` | It had its place in a layout that is gone. The edges have none for it yet | Scene 1 |
| Hour of the day, and the eclipse | `src/app/visit.ts` | Keys on the old page only | Scene 5 |
| Land from pages | `?land=pages` | Off until somebody has looked at it on a real Mac | Speed |

### After that

The older list, the most valuable first. Rows that moved up into the steps above are gone, and the others kept their numbers. "Agents" is how many can work on it side by side without touching the same file.

| | Work | What a visitor will notice | Size | Depends on | Agents |
|---|---|---|---|---|---|
| 2 | **Draw the loved frames on the newest state** (`node tools/look/loved.ts output/loved`) and repair what is worse than the kept ones | The pictures that Eren loved, and no longer a Mars without craters near the town, an evening sky burnt out to white, or a home on Neral without clear footprints | medium | nothing | 2: light, ground |
| 3 | **Sixty pictures a second, first part: small pictures.** Save pictures from the page itself while it turns, find out why they differ from the recordings, then let the page choose its size alone | Smooth turning on the MacBook. At 0.7 of the size with one sample, Mars takes 32 ms and the sea 53, so this alone does not reach the goal | small to decide, medium to finish | Mac | 1 |
| 4 | **Sixty, second part: what is left at full size.** Pages of the land as the default once their fixed price is found, waves from maps, cheaper clouds, joined passes. Reasons in [decision 0062](../decisions/0062-the-skin-of-the-land-in-pages.md) and [what remains at the sea](remaining-shore.md) | Nothing but speed. Mars from the hill took 70 ms, the sea 91 | large | 3, Mac | 3: soil, shore, frame |
| 5 | **From 1 to 22 km up by day**, haze turns the land into one flat color. Under a high star, the ground is smooth and craters look painted on. At night from above, only lamps are left | The way down, and every free look from the air. Four of 24 views by lot reached the bar, nearly all of the others failed here | large | 2 | 2: air, ground |
| 6 | **Draw and judge the next 48 views by lot** after the repairs to [the 48 of 26 December](../look/lots-1226.md), where ten reached 7 of 10. The goal is nine of ten | Nothing directly. It says what to do next | small | 5 | 1 and judges |
| 7 | **The new interface.** Eren has chosen `?ui=edges`, and the other two are gone. It gets a place to find somebody by a few letters, the hour of the day, the eclipse, the copied link, the shared colony, and a phone layout. [Handover](handover-interface.md) | A game instead of a page with a sheet | medium | Eren | 1 |
| 9 | **Land far from the town.** Pages have to cover it. What they have to solve stands in [the handover of the eyes](handover-eyes.md) | A free eye that can go down anywhere on the planet | large | 4 | 1 |
| 10 | **How rich the lives are.** Ten rules that the balance asks to change, largest first, and [the table of what each command does](commands-20.md): most single blows cannot be measured after eighty years, only the end of the ships, an outbreak, and a lost ship can. [Balance](balance-18.md) | Worlds that are neither safe nor hopeless: today, 43 % of the colonies live for a century on Titan, 27 % on the starless planet, and 39 % on worlds by lot | medium | New rules need a new version and new recorded runs | 1 |
| 12 | **Sitting down, getting up, and walking to the bench at sea and in the air** | People no longer appear at the bench of a raft | small, and a motion from the 3D session | 1 | 1 |
| 14 | **The coast beside Maren's town** has a sharp corner | A coast that bends | medium | Pictures of all towns by a sea | 1 |
| 15 | **Towns above the clouds**: shade of clouds with hard edges from 4 km up, seams of decks that glitter at Undine, Venus an even disc from space, a mast before the eye | Venus and Undine worth a visit from any side | medium | 5 | 1 |
| 16 | **The town at sea**: a faster first plan, splashes on the sides of rafts, lanterns, ice between rafts | Smaller things, seen from close by | medium | nothing | 1 |
| 17 | **What a visitor caused**: the log turns the eye to its building, a crater answers once, soot on a world with air | The past of a town that can be read in the town | small | 7 | 1 |
| 18 | **Weather that settles**: rime on masts, shelter behind a hill | Ice that the wind has built | medium | The storm | 1 |
| 19 | **Two towns under one star** | A neighbor on another planet, seen as a light in the sky | large | 10 | 2 |
| 20 | **The game itself**: the visitor decides for the colony | Later, see [the plan](../plan.md#later) | large | 7, 10, Eren | 2 |

Known faults that are small enough to mend in passing:

- A short row of steps beside the landing pad on Mars, from 38 m.
- The ripples before the wind turbine are gone under a low star, and the way there has become wider and lumpier than in the frame that Eren loved (`wind-low-sun`). Part of row 2.
- Titan and TRAPPIST-1e have not been looked at from 14 to 95 m since the land between grain and hill was made.
- `npm run land` has ended only for Mars, where it found no unforeseen program among 56. Run it for all worlds, now that the objects lie in the cache, and then in CI.
- The programs of the three eyes are still compiled when an eye is opened for the first time, which stops the page for more than 2 s on the MacBook. They can be prepared as those of the plain picture are.
- Swapping the finer ground near the eye sends 1.7 MB in one picture. Send it in parts if the MacBook stutters there.
- Level tops of things on a deck at sea keep a white crust of salt. The handover of the 3D session takes it off where rain and feet reach (`saltedAt` in `objects/handover/sea-page.patch`), and that part is not in. Look at a deck with a weed rack first.
- An addition to a house throws no soft shade on the ground (`CASTS_SHADE` in `town.ts`). Where it reaches beyond its house, look whether it seems to hover.
- An inner door plays only while no outer door of that building is open, because a building has one motion at a time. Two groups at one greenhouse are worth a look.
- A child can stand apart from its parents under slow founding: Maren, 80 people in families, luck 5146, day 410. It was the only one of 300 lucks.
- Somebody appears outside at once in the told century of TRAPPIST-1e, at 27 pixels. `unbroken.test.ts` finds it only with walls 0.42 of their height wide and passes with 0.34, so it can return with any change of the ground. Run it once with 0.42, and print the way of that person.
- From orbit, the edge of the globe is a polygon on a world without air.
- The lower half of a burned room is black.
- The drum before the round back window of a grown house on a world of soil is full of soil.
- `src/app/play/` still names the tool "Renew". Its command is gone, because no later entry of the log could name it ([decision 0037](../decisions/0037-stepping-in.md)).
- On a slow machine and a new card, the loading line stands still between the last program that all worlds share and the first one of this world, because `say` in `visit.ts` drops its words while `warming.counts` is true. An M1 Pro never gets there.
- A scaffold can go through a workshop beside it: Mars, seed 924, 40 years under rules 21, the building `grown` at row 1865. `site-clearance.test.ts` found it, and looks at the town of rules 20 since then, in which it does not happen. To repair in `sites.ts`.
- The reading of power goes up to 999%, while its curve stops at 300%, and its alarm rises above 1 when power falls below about 19% (`measuring/works.ts`). Found while rules 22 were made.
- On Mars, seeds 2 and 6, two people coming off the ship stand in one place for 7 to 11 seconds (`doorways.test.ts` looks at other towns since rules 22).
- The eye for the stores misses up to 37% of the food in some famines (`src/view/eyes/stores.ts`).
- `DRAW=here` with `tools/shoot.ts` fetches the 4 GB of `claude/workshop-results` in a fresh clone. `env -u CLAUDECODE` avoids it.
- `tools/coming-back.ts` says "its world offers nothing to change" since 2 January: in a colony that lives on, the world panel shows a key that the tool does not allow. Nobody has looked for the cause.
- The system view costs 26 to 55 ms on the MacBook against 4 to 5 before. It is the ball of the planet and not the dust (Mac 71).
- The first draw of water says `uniform4fv: invalid size`: `uChopPlace` in `stage.ts` starts too short.
- Nobody has looked at the cliff of r57651, at closed decks of clouds from orbit, or at Titan's clouds since the clouds were made cheaper.
- **Safari deletes one's own colony without a word** after seven days of use of the browser in which nobody touched the page: it deletes `localStorage` and the database together. What the page does then was seen in Chromium: found a colony, delete both, and open the same address. The world of the first visit opens as if there had never been a colony. That Safari deletes them is its documented rule, and nobody has waited a week. What is missing is words, in the offer (`WHAT` in `own-tray.ts`) and on coming back (`openOwn` answers null for an address with `shared=own`).
- A count of one reads like several in three reasons of the rules: "1 people cannot look after 4 houses." (`retreat.ts`), "0 greenhouses still feed 1 people." (`life-support.ts`), and "For 1 years, fewer than half of them have had anyone in them." (`industry.ts`). They showed in the log of causes of all presets with seeds 1 to 3. `countOf` in `colony.ts` is there for it.
- The first checkpoint of the shared colony will not be found: `textOf` in `worker.ts` asks for `shared/<file>` from within a worker, which looks beside its own script in `assets/`. Read in the code, not tried, and out of reach until that colony gets a date.

### Strange worlds, found on 2 January

Twelve finders searched the corners of all dials, and others tried to refute them. [Decision 0103](../decisions/0103-worlds-that-nobody-designed.md) lists what was repaired. These causes are left, the heaviest first. Each was confirmed by somebody who had not found it, unless it says otherwise.

| What one sees | Where | Cause, and a law that would repair it |
|---|---|---|
| **The sun does not know the season.** It rises every day through a polar night that the log announces, 18 degrees high on Titan for 2,866 days. At latitude 88 there is one dusk all year, and the "evening" there is noon | Every world with a tilt. Glaring on Titan, 11 of 104 worlds by lot, and 23 of 72 thrown ones | `trueDirection` in `src/view/sky.ts` is written for an equinox. `seasons.ts` knows the declination of each day and does not hand it out: y = sin(lat) sin(dec) + cos(lat) cos(dec) cos(hour). `eveningClock` searches half a day and returns noon when it finds nothing. This changes pictures that Eren loves, so show him a pair first |
| **Turning off "One side always faces the star" gives nights of 19 years** | TRAPPIST-1e, and every locked world by lot | The turn stays equal to the year, where the length of a day has no limit. Whoever turns the lock off should get two thirds of the year, as on Mercury (`edges/world.ts` and `controls.ts`). In `deriveDaylight`, a floor of 0.05 turns a year keeps a day below 20 years |
| **A floating town always hangs over a closed white deck,** also without any cloud | 12% of floating worlds by lot, half of those that somebody raises | `cloud-deck.ts` never reads the depth of the clouds. A cover of 1 − exp(−0.42 × depth), and below the holes one smooth surface in the color of the sea or the ground |
| **The sun of a red dwarf is a flat, pale pink disk** before a yellow sky | r71, and likely all wide red stars | `develop` in `passes.ts` pulls whatever is very bright 42% toward white, and the sky beside it less. Hold the disk of a wide star to a few times the sky beside it, and darken its edge |
| **Seas at 60 to 100 °C** look like a mild beach, and the warmth of a planet leaps by up to 95 K where its air passes 0.05 bar | 2 of 62 seas by lot, and whoever pulls a sea nearer to its star | `infraredDepth` and `wet` in `physics.ts` have hard ends. Softening `wet` between 0.02 and 0.05 bar was tried tonight and changes the starless preset, so it needs new rules. The page already refuses a sea that boils |
| **Liquid air is drawn as ice** or not at all | 15% of worlds with all dials thrown | Nitrogen, oxygen, and methane that condense above their triple point are named as liquid now, and no longer whiten the ground. A dark sea of them needs a look of its own |
| **The wind dial at its end buries a raft town in white spray** | Undine at 40 m/s | `rim-spray.ts` takes the height of the whole swell, though a raft rides long waves. Weigh each wave by how little the raft follows it, and limit a puff to 3 m. Not proven by switching it off |
| **Around a very faint star the picture breaks into flat steps of color** | TRAPPIST-1e at 12 au, about 3% of thrown worlds | Light below a ten-thousandth of Earth's has some eight steps in a half number. Scale light and exposure by the same factor before they are stored (`stage.ts`). Likely, not proven |
| **A dark band lies between land and sky under heavy air** | t22 | The light that air adds to far land stays below that of the sky just above it (`air.ts`, a guess) |
| **The log tells of dust, wind, and storms** where there is no air or no wind | 18% of thrown worlds, 5% by lot | `systems/environment.ts` and `maintenance.ts` read the dial `hazeOpticalDepth`. `facts.hazeOpticalDepth` says what the air carries, and `stormsPerYear` should fall to 0 without wind |
| **Trying a giant and taking it away leaves another day** | Whoever tries that dial | The moon's turn is written into `rotationHours`. Keep the one from before |
| **Rings of a giant are a dotted line** that jumps at the edge of the disk | 9 of 40 moons by lot | Not looked into |
| **Moons by lot are nearly all gray rock without air** | 85% of 40 | `drawGiant` draws them light. A share near Titan's weight and cold would hold air |
| **A young heavy giant does not warm its moon** | 9 of 69 moons, none of them by lot | Nothing adds the warmth of the giant itself. Needs new rules |
| **A field of panels stands with its edge in the sea,** and others find no place | r34, r4, and the last fields of 6 of 54 towns by lot | Once all level and dry places are taken, `choose` in `settlement.ts` takes a wet one. That is right for a home, and not for a field |
| **Without air, an evening burns white,** with ragged edges on all things | r1001, r38 | Exposure opens for the dark ground beside sunlit walls (`exposure.ts`, a guess) |
| **Carbon dioxide warms too much:** Mars with 3 bar has 73 °C | Worlds with 0.3 to 20 bar of it | `infraredDepth` in `physics.ts`. Needs new rules |
| **Under heavy dust the ground is up to 2.4 times brighter than the panels say** | Haze above 1.5 | A price of letting one see the town there (`HAZE_SHOWN` in `look.ts`). The light on the ground could take the whole depth, and the view the shown one |

### What a stranger saw in the first build

Somebody who knew nothing looked at still pictures of the first build on 28 December. A guess in the last column is called one. What was cheap is mended: stones for the dead in the sea, a sharp corner of tone on walls, stairs at the edge of the evening shade on Mars, and weights of the pennant in the air. The rest, the most disturbing first:

| What one sees | Where | What is known |
|---|---|---|
| Stones for the dead stand in hard light on bright ground, and none of them throws a shadow | r417 (seed 1), year 20, among the stones in the morning | They stand about 200 m from the middle of the maps, where a point of the shadow map is 0.7 m wide. Letting them into that map was tried on 28 December: they darkened one another and still threw nothing onto the ground. It needs a finer map around whoever stands there |
| Through a small side window of the next house, a black splinter, and a black blotch over frame, strap, and wall, as if ink had run | Maren (seed 1), year 30, last steps of the way to the window | Not looked into. A dark wavy stripe on a wall in the street may be the same |
| The heap to stand on is a smooth, blurred, dark heap on sharp, cratered, bright ground, with a hard line between them | r417, year 20, from the side | A guess: the heap has a look of its own, without the craters and the grain of the ground |
| Leaves of a plant poke through a closed curtain as two dark, sharp triangles | Maren, year 30, window in the evening | A guess: the plant stands on the sill, and the curtain hangs through it |
| A large heap of sand has sharp blotches of two or three colors, like camouflage | Mars (seed 3), year 25, on the way down, near `s` 0.45 | Not looked into |
| Trodden ground has flat, blurred strips with edges like a saw | Mars, in the street, and from above on r88 and r417 | A guess: the points of the map of traces |
| The sky is as bright as by day and full of stars at the same time | Mars, dusk, from the heap | A guess: exposure lifts the sky, and the stars do not follow it |
| Lines as straight as a ruler run side by side over the ground among the stones | r417, year 20, toward noon | Not looked into |
| Dashed orange lines glow along two stones at the foot of a dark wall | Maren, window in the evening and late | A guess: light comes through a seam that is thinner than a pixel |
| Flat, angular flakes of another tone lie on a ceiling | Mars, window in the evening | A guess: tone that goes by face or by patch, as on the stones for the dead |
| A flat gray slab crosses the top of the room and ends in the air | Mars, window by day | A guess: a hood or a shelf without a visible hold |
| Black dots and dashed ticks lie on bright land | r417 from orbit, year 0 | A guess: shadows of craters that are smaller than a pixel |
| A brown half-disk with a clear edge lies under the glow of the town | r2718 (starless) from orbit, year 0 | A guess: the pool of light ends where its map ends |
| Ruined houses are all cut off at one height and stand there as black slabs | r417, year 20, in the street | A guess: a ruin has one shape for all |
| Late at night, almost the whole picture is black | Mars and Maren, window at clock 0.98 | Everybody sleeps and no lamp burns, so the eye has nothing to hold on to |

### Open on the way to a window

What a review of the flight over the roofs left open on 28 December. Turns between two windows are repaired: their look stays below 34 degrees in a second, and they lead over the hill of the lookout. The numbers come from a page that drives itself without drawing. Four turns on three worlds have been filmed on a real card since, and the first two points below come from there. Three more faults from these films are repaired: the room that changed on Mars, the jumps on Undine, and the late start. **Nobody has seen a film** of two futures side by side, or with calm motion.

- **On Venus, a hard white glare hops over the town,** from railing to roof to post, at nearly the same place of the screen. Probably the reflection of the star on thin edges, blown up by the glow.
- **Some moments are empty.** On Mars, a black wall and bare ground pass from 2.5 to 3.2 seconds, and rows of similar mounds from 3.8 to 8.3. On Venus, all homes are small and far from 3.5 to 4.6. In no picture does the eye go through anything.
- **The look still turns fast on ways that are not a turn between two windows.** From the hill to another window it reaches 60 to 110 degrees in a second for some homes, and it takes 13 to 16 seconds in place of 11 to 12, because the way down now waits until the turn is over. Whoever leaves for space or for the hill in the first second or two of a turn can still see it leap: in 10 of 270 trials on Mars it turned faster than 150 degrees in a second, once by 38 degrees within one picture. The eye then passes right above one of the two windows. The flight back after a hand has let go reaches 130 to 580.
- **A wheel outward at a window looks out from under the ground** for half a second. `pose()` in `camera.ts` moves the eye by a seam that grows with the distance, and does not keep it above the ground.
- **In an old town on Mars, the way down from orbit cuts through the top of the hill**, and so does the way out. `updatePath` asks for the ground without the heap on it, and turns ask for it with the heap (`floorAt` in `view.ts`).
- **A jump to a day before the home was built, in the middle of a turn, leaves the eye before bare ground.** `leaveFloor` knows only homes that people took apart.
- **Whoever is let go before the eye keeps the front window after the eye went to town or to orbit** (`follow` and `leave` in `shown.ts`). No harm was seen.
- **The eye passes below the eaves of the home that it comes to**, on Titan and Maren up to 2.8 m below the ridge, and on Venus below the edge of the deck. It has to come below them somewhere. A film shows whether they fill the picture.

### Seen while the eight features were drawn

First pictures of [the eight features](worlds-worth-choosing.md) on 28 December showed these. Their causes were not looked for, except where a file is named.

- **A volcano casts no red light** on land, houses, or stones, although it fills a large part of the picture (`r428`, `r768`).
- **Gravestones turn flat dark blue** away from the star, and in weak light they carry patches like camouflage. This comes first, because ruins need clean stones.
- **The cloud above a volcano billows as in thick air** on worlds with almost none (`r161`, `r768`). Shortly before sunrise its top turns white with a hard edge. `plumeOf` in `src/view/shaders/passes.ts` lights each of nine puffs by its own height, which may be the reason.
- **Neighbor planets never showed in the sky,** even where the numbers say 1 to 1.5 degrees (`r266`, `r211`, `r71`, TRAPPIST-1e).
- **From space, a moon has corners at its edge,** and a thin ring breaks into dashes.
- **The foot of a far spire fades below the horizon,** like a reflection.
- **Surf runs in stiff parallel rolls,** floes are too square, and a violet band lies on the horizon of a warm sea.
- **With a free eye about 900 m from the town,** rocks float above the ground.
- **From space, winter and summer look almost alike.**

### Left by one weather

Found on 28 December by somebody who did not build it. None of it held up the merge.

| What | Where | What is known |
|---|---|---|
| Clouds near the horizon end in straight upright edges and combed streaks, and one has a hard diagonal edge | `volcano-noon`, r349 at a low star, `home-trappist-1e` | The clearest flaw of the new sky by day. The main line has softer clouds there. Cause not looked for |
| The walk on the shore is darker than on the main line: 64 of 255 against 86 on average | `shore-walk` | The storm above takes light. Eren has to see the pair and choose |
| Pictures near the ground take about a tenth longer | A walk through the built page: 76 ms against 62 to 68 while walking, 97 to 101 against 80 to 84 on the way to a street | Two walks of each. A guess: the longer pass of the air |
| Single stops of 0.26 to 0.32 s where 0.25 are allowed | Another luck at 12 s, first days at 27 s, another world at 2 s | Each in some walks and not in others. The main line had 0.39 s once on the same day, at another place |
| The very first visitor still waits 28 s, and waited 34 to 35 s before 2 January | The opening, with a card that knows no program | The card begins while the world is built now. What is left is mostly first draws, one after another |

## How sessions work together

[`CLAUDE.md`](../../CLAUDE.md) has the rules. For a session of its own beside the lead:

- **Push to your own branch only,** often. The lead merges it.
- **Do not write into files of others.** If you need a hook there, make it one or two lines, and tell the lead before you build on it.
- **Hand over tested parts:** types, lint, formatting, the tests of what you touched, and a picture or a number from a real run. Say what you did not run.
- **When a job is finished, write to the lead,** and take the next one from your own list if no answer has come yet. Nobody waits for Eren.

## What holds today

Some pages were written for a stage that is over. Where they disagree with this list, the list is right.

- [Batch 1](../batches/01-foundation.md), [batch 1b](../batches/01b-objects.md), and [batch 2](../batches/02-depth.md) tell the story of finished tasks. Their hours, their numbers of helpers, and "no ultracode" no longer apply. Their limits do: nothing goes to `main`, nothing is published, no money is spent, nothing personal is written down, and nobody claims what was not run.
- The look is settled: [docs/look/choice.md](../look/choice.md) wins over [the art directions](../art-directions.md) and the three directions in [visual-direction](../visual-direction/README.md).
- The numbers of decisions 0001 to 0039 and 0060 to 0062 are taken. The interface uses 0040 to 0049, the camera and the eyes use 0050 to 0059. 0063 to 0090 are taken as well. 0091 to 0109 belong to the work of the night to 2 January. 0110 to 0116 belong to the work of 2 and 3 January. The next free one is 0117.

## For Eren

Only Eren decides these. Nobody changes them before that. [Everything that waits for him](agreed.md#waits-for-eren) stands in the register, also what he has to see or try.

- **The brief** says now what Eren and the lead agreed on in decision 0063. He has not read the new wording yet.
- **The shared colony:** on which day it begins, and whether the bare address opens it.
