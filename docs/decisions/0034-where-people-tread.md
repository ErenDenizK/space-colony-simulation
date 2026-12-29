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
- **Traffic decides how wide a way is.** Walkers spread to the side by habit, and rovers leave two ruts. The middle becomes hard and pale, the sides stay loose and dark, and dust closes what few use.
- **People keep their windows free.** Whatever lies against a wall ends 0.4 m below every sill, and what was dug out lies beside it. No ground rises above a floor inside. These limits come last, after all that adds to the ground (`src/view/sills.ts`).
- **The eye decides what is drawn finely, not its height.** The finer map lies where the middle of the picture meets the ground, as wide as the picture is there. The finer mesh goes with it and flattens on the way up, until it ends about 50 m above the ground. Its triangles would be a few pixels wide there, and the light alone shows the forms.
- **`Footing` is the only cause of a difference between worlds.** Snow is packed, wet ground turns to mud, dust loses its pale top, and bare rock keeps no form.

## Reasons for the details

- **No rim around single soles in a way.** With rims, trodden ground looked like a heap of noodles.
- **A house does not lie deeper because of drifts.** On Mars that buried the steps just where people walk.
- **The room is what two outlines enclose.** Hulls lean out over their feet, and slopes of earth lean in. Held down by either outline alone, the ground lay in a trench in front of the house, seen as a dark line.
- **Only what rises stops sand.** Models have thin feet of earth and sheets that lie flat. When these counted as walls, a curb ran around every house where nobody could see a reason.
- **What is trodden around a house has no rim.** Nobody keeps to one lane there.
- **A door is no window.** Its sill lies at the ground, so there the ground only stays level. In an empty house, sand closes the door and stops 0.1 m below the windows.
- **Wide differences at walls.** The distance to the nearest foot jumps halfway between two feet. Read closely, that cut cliffs into the ground.

## Consequences

- It costs no new texture for the ground, no pass in each picture, and no read per pixel. The map of the ground is drawn in more layers, and only when something in it changes or the eye has moved on.
- Beyond the finer mesh, the mesh of the planet has steps of 2 m and more. No test covers how it rounds the ground at a wall there.
- The simulation knows nothing of it. Nobody walks slower through snow.
