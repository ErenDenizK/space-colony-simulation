# 0006: Make the objects before the page, not on it

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The designed objects in `objects/` are programs that build shapes. One of them has 100,000 to 300,000 triangles, a dozen materials, and needs one to four seconds to build. A town shows a hundred of them, a planet by night has no light but theirs, and a phone has to keep up. They also belong to another line of work, so nothing in their folder may change for the picture's sake.

We considered building them on the page as they are, asking for simpler versions, and drawing the simple ones only far away. The first takes a minute and far too much memory. The second makes somebody else's work a condition of ours.

## Decision

- `tools/objects/` builds every design once, on the developer's machine or in CI, and joins it to one mesh. Color, gloss, the share of the open sky, the rooms, and the light of the lamps outside are stored for each corner. The page has no textures and no materials to load.
- Every object gets six versions. The simplifier (`meshoptimizer`) tells how far each one strays from the design. The picture takes the plainest version whose error stays below three quarters of a pixel, so nobody can see a change.
- A version is loaded when somebody comes near enough to need it. Until then the next plainer one stands there.
- Results are kept in `node_modules/.cache`, by a hash of every source that an object depends on. Only what changed is made again.

## Consequences

- Designs can be as rich as their designer wants. What they cost on the page depends on their size in the picture, not on their triangles.
- The first build after a change takes a few minutes. CI keeps the results between runs.
- What moves inside a design stands still. A walk is eight objects in turn.
- `meshoptimizer` (MIT) is a new development dependency. It isn't part of the page.
