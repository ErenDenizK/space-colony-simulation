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
