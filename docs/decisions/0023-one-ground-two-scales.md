# 0023: One ground, two scales

- **Status:** accepted
- **Date:** 2026-12-25

## Context

Two sessions built the ground near a house at the same time. One worked out why sand lies where it does: wind, years, doors, and ways. The other drew what the ground feels like under a boot: ripples, grains, stones, and prints. Both pile sand against walls, both have a map around the eye, and a graphics card reads at most 16 images in one program. The picture may have only one ground.

## Decision

The two are not rivals. They are two scales, and each has one owner.

| | Form | Skin |
|---|---|---|
| Size | Half a meter and more | Less than half a meter |
| What | Drifts, scour, soil heaped against walls, ways and doorsteps, hollows around rocks | Ripples, grains, pebbles, puddles, boot prints, wheel tracks |
| Changes with | The years, and whether anybody is left to clear a door | The ground itself, and how long a print lasts |
| Files | `settling.ts`, `ways.ts`, `ground-map.ts`, `near-ground.ts`, `shaders/settled.ts` | `floor.ts`, `shaders/floor.ts` |
| Reaches the ground shader as | `uSettled`: lift in meters, trodden, coarse, damp | `uFloor`: height, pressed, what lies there, stones |

- **`uSettled` takes the place of `uWorn`.** Its second channel says where people walk. The number of images stays the same.
- **Form first, skin on top.** The passes that draw the skin read the form, so ripples run up a drift and stop where people tread. In the ground shader, both heights add up, and so do their slopes. The form lifts the mesh, the skin only bends the light.
- **`drifts.ts` goes, and three of its ideas stay.** The foot of a wall is measured from its mesh and not from a table. Snow and crust pile up in their own way. People without wind throw soil against their walls.
- **Prints follow the ways** that `ways.ts` finds, and begin at its doorsteps. Nobody invents errands twice.
- **One wind.** `world.surface.wind` and `uWind` give its direction. The constant in `FEEL` goes.
- **One description.** `Footing` says how loose, wet, frozen, or snowy the ground is, for both.
- **`Cover` collects what lies there** before it is colored: hills, form, shore, and skin change it in turn. The colors belong to the look.

## Consequences

- The night window that Eren chose keeps its ground, because its skin stays as it was drawn.
- A drift can be read: it lies in the lee, grows with the age of the house, and closes the door of the dead.
- Whoever adds an object no longer has to measure its foot by hand.
- `Form` draws no pebbles and no prints. `Skin` lifts nothing that a person could stumble over.
