# What the page needs from this branch

`page.patch` holds every change outside `objects/` that belongs to the state of 2026-12-26. It was made on
`c1d9211` of `claude/clever-keller-fah63r` with this branch merged in. Merge first, then run
`git apply --3way objects/handover/page.patch` from the root. Without it, the page does not compile, because
`describeHome().door` is a `HomeDoorway` now and no longer a point.

Types and lint pass with it. On 2026-12-26 it was drawn at 1100 by 680 with the software renderer of the cloud, and
no picture reported an error:

| World                                | Seen                                                                                         | Not right yet                                                                                                                                                                                 |
| ------------------------------------ | -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mars, years 14 and 39                | from above, houses that grew, front and back, a school, a workshop, greenhouses near and far | The long back of soil on a grown house is empty. The drum that keeps soil from the round window is full of soil (`addSleeve` in `grown-crate/buried.ts`), because the hill has no hole there. |
| The starless planet, years 14 and 39 | from above, a house with a wall of ice                                                       | Backs are nearly black.                                                                                                                                                                       |
| TRAPPIST-1e, year 39                 | from above, houses that grew, front and back, greenhouses                                    | Nothing that stands out.                                                                                                                                                                      |
| Venus, year 25                       | from above, the back of a house with kites and patches                                       | Nothing that stands out.                                                                                                                                                                      |

These pictures show the objects of commit `2c6589d`. The second versions of the halls, plants, masts, racks, and homes
came after it. They were seen in the lab, but not in the page. The frame rate was not measured.

| Change                                                                        | Files                                                                                          |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Halls, plants, racks, sitters, and residents come from `objects/src/objects/` | `tools/objects/thread/recipes/`                                                                |
| Doors open, and a lock has an inner door                                      | `homes.ts`, `doors.ts`, `traffic.ts`, `places.ts`, `manifest.ts`                               |
| A child has its own body                                                      | `walkers.ts`, `traffic.ts`, `people.ts`, `catalog.ts`, `recipes/person.ts`                     |
| Houses from the ship grow                                                     | `homes.ts`, `objects/homes.ts`, `shown.ts`, `settling.ts`, `town.ts`, `recipes/grown-crate.ts` |

- The green slab before greenhouses far away was a card of `glow.ts`, which takes the film for a window. A recipe can
  name such windows now (`clear`).
- `manifest.ts` has a new line, so every object is baked again once.
- Additions to houses are left out of towns at sea, because only what carries the number of a structure
  sways with a raft.
- `workshop`, `clinic`, `school`, `foundry`, and `electronics-works` have solid parts behind them now, up to
  2.9 m. They stand where the soft bank of soil lay. The airlock, which the page does not use, reaches 4.7 m further back into its heap.
  `home-eaves` and `home-strata` are up to 0.6 m wider.
- Making is not in the patch. Read `making.md` beside this file, and `objects/src/kit/MAKING.md`.

## Later: the town at sea

`sea-page.patch` and `sea.md` belong to the skiff, the weed rack, the lantern mast, the bridge between rafts,
the edge of a raft, the winch of the sea anchor, and the breakwater. They do not fit your newest page yet.
