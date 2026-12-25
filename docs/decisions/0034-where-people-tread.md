# 0034: Where people tread, and where things stand

- **Status:** proposed
- **Date:** 2026-12-25

## Context

Strangers looked at gray pictures and asked why one surface ended where another began. Prints were one stamp spread evenly, no way led to a door that hundreds had used, and houses, masts, and halls stood on the ground like models on a table. Records [0020](0020-what-stands-shapes-the-ground.md) and [0023](0023-one-ground-two-scales.md) own the forms of the ground.

## Decision

- **Few walks leave prints, many leave a way.** The number of walks decides. At the edge of a way, single prints still show. In its middle they lie over one another until no sole is whole.
- **Weight counts.** Ground that is soft lets a building sink, up to a limit, and rises beside its foot. Where the mesh touches the ground is measured, in `src/view/contact.ts`.
- **Feet win over wind at a door.** The bank that hides the lowest edge of a wall ends beside the steps. In an empty town, the wind closes the bowl before the step first, and the ways years later.
- **A gate has wheels.** Two lines swing out of a hall toward its way. A turbine and a mast get one worn line for whoever looks after them.
- **`Footing` is the only cause of a difference between worlds.** Snow is packed, wet ground turns to mud, dust loses its pale top, and bare rock keeps no form.

## Reasons for the details

- **No rim around single soles in a way.** With rims, trodden ground looked like a heap of noodles.
- **A house does not lie deeper because of drifts.** On Mars that buried the steps just where people walk.
- **Wide differences at walls.** The distance to the nearest foot jumps halfway between two feet. Read closely, that cut cliffs into the ground.

## Consequences

- It costs no texture, no pass in each picture, and no read per pixel. The map of the ground is drawn in more layers when something changes.
- The simulation knows nothing of it. Nobody walks slower through snow.
