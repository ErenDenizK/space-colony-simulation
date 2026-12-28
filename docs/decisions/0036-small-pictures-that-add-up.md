# 0036: Small pictures that add up

- **Status:** accepted, and the rule for everybody since 2026-12-28 (see the last section). The numbers are open to tuning
- **Date:** 2026-12-26

## Context

The page should draw 60 pictures a second on an M1 Pro. There, one of Mars from the hill took 70 ms and one of the sea 168, and most of that went into the pixels of the ground. Until now, a slow card got a smaller picture that the browser stretched, for good: coarse at rest, and with stairs at every edge.

## Decision

**The picture has a size of its own, and several of them add up to one of the size of the canvas.** The samples of each are shifted by a part of a pixel. A pass lays the new picture over what the ones before have gathered, looks up by depth where each thing was before the eye moved, and cuts what no longer fits to the colors that the new picture has there. A last pass sharpens a little.

**A pace chooses the size.** It knows only the time between two pictures. It gives way at once when they come late, tries a finer step after a while, and waits longer each time that one was too much. When smaller pictures do not come any faster, something else takes the time, and it goes back.

## Reasons for the details

- **Adding up comes after the tone curve and the glow.** Before them, one bright sample of a lamp would outweigh everything around it, and edges against the light would keep their stairs.
- **The level of detail follows the canvas and not the picture.** Otherwise houses would change their shape whenever the pace does.
- **The pace never looks at the clock of the card.** Browsers do not offer it everywhere. A screen rounds each time up to its own beat, so a card with room to spare looks like a busy one. Only trying tells them apart.
- **Tools draw whole pictures.** `tools/shoot.ts`, the lab, and every comparison give the same picture each time, unless they ask for a scale. So does the page for whoever has `?quality` in the address.
- **It has no edge smoothing of its own.** The shifted samples do that job.

## Consequences

- When nothing moves, the page goes on drawing until 24 to 42 pictures of the same moment have added up, in whole rounds of shifts, and then rests.
- Whatever moves by itself is not looked up where it was, because no pass writes down how it moves. It is cut to the colors around it, so it is a little coarser than what stands still.
- Two more passes have the size of the canvas. They cost the same however small the picture is.

## Since 2026-12-28: each picture on the way stands for itself

**Why there were rows of dots.** Pictures of the Mac showed a comb of ghosts beside a post, one for each picture of a turn. What a thin thing has just uncovered was looked up in the memory at a place where that thing still stood, and the colors around it let it pass.

**So nothing is remembered while the eye moves.** No sample is shifted, and `gather.ts` enlarges the one new picture with a sharp curve that never leaves the colors around it. Adding up begins when the eye rests. In the same turn the comb is gone, and the ground is sharper than before. The price is stairs at thin ropes in the smallest sizes. When the eye stops, the picture goes over into the one that adds up without a jump.

**The pace now belongs to everybody,** except to tools and to whoever names a quality or a scale in the address.

- **Its goal is 30 pictures a second and not 60.** Eren accepts few pictures and wants the best quality that holds.
- **It gives way at any time, but becomes finer only while the eye rests.** A picture that changes its sharpness under a moving hand would pop.
- **It keeps one pixel for each point** as long as a picture takes less than 100 ms. Only above that may it be coarser, because then the picture is about to stand still.
- **Each slowest one in five times is left out.** One piece of long work on the page says nothing about the card.
- **A step costs no stop.** It remakes the targets, and the first picture of a new size took 3 to 7 ms longer than the next one, in four of six steps on the Mac. The other two lay in the noise of other work.
- **A town begins with the size that held in the last one.** The first begins with what the second half of the way down has shown. It is set on that way, or behind a jump, and never drops back to a size that did not hold.

**Tablets draw at most 1.25 pixels a point.** The plan said 1.1. Side by side at 1366 by 1024, with 1.5 as the measure: 1 loses the grain and the small relief of the ground, and ropes break up. 1.1 is a little better. 1.25 can hardly be told from 1.5. It takes about 45 MB more than 1.1. That is reckoned, and no iPad was at hand.

## Since the evening of 2026-12-28: what the pace cannot do

**The question** was why the M1 Pro drew only 11 to 19 pictures a second in a town. The pace was neither switched off nor stuck. It chose one pixel for each point in every town, the least that it may, and that was not enough. The goal of 24 is still missed in most towns.

Walks up to the first deed, all at 1512 by 860 points, one pixel for each point, and four samples unless it says otherwise. Pictures a second, on Maren, after another luck, and while years pass after a deed:

| | Maren | Another luck | A deed |
|---|---|---|---|
| All of it | 33 | 18 | 13 |
| Without the finer ground around the eye | 34 | 23 | 15 |
| Without the ground of the planet | 41 | 27 | 32 |
| Its corners, but none of its pixels | 41 | 39 | 36 |
| The planet with half as many segments and rings | 36 | 22 | 19 |
| Two samples for each pixel | 36 | 23 | 16 |
| One sample | 38 | 27 | 21 |

At half a pixel for each point, leaving out the shadows of the star, all objects, the air, or the maps of the sky and of the shade of clouds changed almost nothing (15 to 18 after a deed). Without the ground, it was 42.

**So the ground is dear at its edges, not in its pixels.** Its triangles are 0.6 degrees wide, seen from the town, and lie flat. From a hundred meters on they are thinner than a pixel. A card works in blocks of four pixels, and shades each triangle in all blocks where it touches a sample. A count for a flat plain gives about four shaded pixels for each one that is seen, from 2 to 200 m above it. Smaller pictures have fewer pixels, but just as many triangles.

**A computer takes two samples now, not four.** That brings a fifth more pictures and frees 30 MB with a town. In a single picture, only the enlarged edges tell the two apart, and at rest many pictures add up anyway. Changing the samples while the eye moves would need every program twice, and a new card would wait twice as long.

**Rejected:**

- **Less than one pixel for each point.** It brings 16 in place of 13, for a picture that everybody sees to be coarse.
- **Holding back a picture while the card still has one or two to do,** so that clicks and cards do not stand in line behind them. With two in line, the rate stayed the same and one picture in twenty took 165 ms instead of 107. With one, it fell from 31 to 25 on Maren, and from 56 to 27 in orbit.
- **A mesh with fewer segments.** Hills would have other shapes, and everything that stands on the ground would stand elsewhere.

**Next was** a second list of triangles over the same corners, which leaves out rings and segments where they are thin. It has been tried and is rejected, see below.

## A second list of triangles: tried, and not built

**The question** was whether fewer triangles over the same corners bring a fifth more pictures while nobody sees a difference. They do not. Two trials gave the bounds:

- **A careful list.** It keeps every corner within 260 m of the middle, apart from segments that are centimeters wide, and all of the shore. Farther out it leaves out corners if that moves the ground by less than 0.0004 of the way to an eye in the town.
- **A bold list.** It leaves out corners of dry land everywhere, also in the town. With the shore, it treats the sea and the beach in the same way, and so it flattens the waves.

Time for one picture on the M1 Pro in milliseconds, 1512 by 860 pixels, middle of 16 to 24 pictures. "Town" is an eye 60 m up and 200 m away, "hill" one 220 m up and 530 m away. A dash means not measured.

| | All | Careful | Bold | Bold, with the shore | Without the shore | Without the ground of the planet |
|---|---|---|---|---|---|---|
| Mars, at rest | 31 | 30 | 30 | no sea | no sea | 25 |
| Mars, town | 34 | 28 | 24 | no sea | no sea | 19 |
| Mars, hill | 40 | 34 | 25 | no sea | no sea | 15 |
| Titan, town | 27 | 23 | 20 | - | - | 16 |
| Maren, at rest | 58 | 54 | 53 | 41 | 38 | 32 |
| Maren, town | 49 | 46 | 43 | 34 | 29 | 22 |
| Maren, hill | 83 | 81 | 76 | 39 | 27 | 19 |
| TRAPPIST-1e, town | 54 | - | 51 | 31 | 24 | 21 |
| Drawn world 45, with walls, town | 106 | - | 107 | 52 | 25 | 23 |

Pictures a second in walks, at one pixel for each point:

| | Maren | Another luck | A deed | Mars | First days on Mars |
|---|---|---|---|---|---|
| All, two walks | 36, 36 | 23, 23 | 16, 16 | 23, 22 | 25, 25 |
| Careful | 36 | 23 | 16 | - | - |
| Bold | 37 | 24 | 17 | 27 | 27 |
| Bold, with the shore | 39 | 25 | 23 | 31 | 27 |
| Without the ground of the planet | - | - | - | 31 | 33 |

Mars has no shore, so its two bold walks drew the same list. The 27 and 31 show how far walks differ.

**The careful list cannot be seen, and brings too little.** At most 0.05 % of the pixels change by more than 24 of 255. It saves 2 to 17 % of a picture, and nothing in the walks on Maren.

**The bold list brings more, and can be seen.** Drifts are lifted at the corners of the triangles. Without those corners, the sand banks at the shelves on Mars are gone and the shelves float, and a hollow on Maren has another shape.

**Where there is a sea, the shore is dear, not the land.** The program of the shore knows land, water, waves, and ice, and reads no pages. By a rough estimate from these times, a pixel of it costs four times as much as one of paged land. It draws everything up to at least 4.1 m above the sea, so much of a low town counts as shore.

**Next:** the program of the shore. Drawing the shore above two meters as paged land took the picture of the town on Maren from 49 to 33 ms, the hill from 83 to 78, and rest from 58 to 51. On TRAPPIST-1e it took 3 to 15 % off. That was a trial for the time alone. Storms and tides reach higher than two meters, and nobody has compared the pictures. A list for the shore that keeps its waves is open as well.
