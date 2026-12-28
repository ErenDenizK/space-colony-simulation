# 0036: Small pictures that add up

- **Status:** accepted for looking at it with `?pace` in the address. The numbers are open to tuning. It becomes the rule for everybody once pictures of the page itself show that nothing crawls while the eye turns.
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
