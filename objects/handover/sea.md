# Things at sea: what is wired, and how to add yours

`sea-page.patch` was made on `f4a2d86`. The page has changed since, and six files conflict: `lab.ts`,
`deck-life.ts`, `flotilla.ts`, `catalog.ts`, `riding.ts`, and `view.ts`. Read it as a plan for the wiring.

The patch also holds what the second version of the things needs. Each part was seen in a page of its own, and the
three were put together at the end. Types, lint, and 8 tests pass with all of it. Nobody has drawn them together yet.

- A skiff lies on the long waves (`onWater` in `shaders/riding.ts`), and its lines blend over to the raft between 0.9
  and 2.25 m. Before, the sea stood inside it now and then.
- A joint tears when the record says that a raft is `broken`, and stays wound with rope after it is mended (`linksOf`
  in `afloat.ts`). It never cuts anybody off from the first raft.
- The lantern lights the deck around its foot (`town.ts`).
- The plain fenders and bollards in `rafts.ts` are gone, because `raft-edge` brings better ones.

Paths are from the root of the repository. The changes outside `objects/` are in `sea-page.patch`.

## What you find ready

- `objects/src/kit/sea.ts` (with `sea-lines.ts`): rope, coil, heap, cleat and hitch, lashing, crossed
  lashing, chafe guard, bollard, fender, weed, bolt, `castBeam`, `tube`, the tones `SEA`, the sizes of the
  raft `RAFT`, `seaworn` (wet band, chalk, salt), and `dressSea`, which turns the groups of a `PartBin`
  into meshes. `objects/src/objects/raft-edge/` shows how they go together.
- Lab: `--setting sea` and `--setting sea-night`. Water lies at y = 0. In your definition, `atSea` says
  where the origin is: `{ origin: 'water' | 'deck' | 'edge' | 'gap' }`. `deck` lifts the thing by 2.2 m and
  lays planks below it, `edge` shows beam, rail, and pipe with +z outward, `gap` shows two rafts with 4 m of
  water between them. In a browser, `&sun=30` moves the star around.

## Adding a recipe

1. `objects/recipes/<name>.ts`:

   ```ts
   import { definition } from '../src/objects/skiff/index';
   import { versionsAtSea } from './sea';

   export const recipes = versionsAtSea('skiff', definition, [{ variant: 0 }, { variant: 1 }]);
   ```

2. `tools/objects/thread/recipes/<name>.ts`, one line:
   `export { recipes } from '../../../../objects/recipes/skiff';`
3. `node tools/objects/make.ts` in `sea` makes the meshes and prints the triangles of all six.

That is all. The page takes the design as soon as ids `<name>-0`, `<name>-1`, ... exist, and the plain
version until then (`designedOr` in `src/view/objects/catalog.ts`). These names count:

| Name           | Kind in the page | Versions that the page asks for                         |
| -------------- | ---------------- | ------------------------------------------------------- |
| `skiff`        | `skiff`          | any number; a random one, and version 1 in the lane     |
| `weed-rack`    | `weed-rack`      | any number, a random one                                |
| `lantern-mast` | `deck-lamp`      | 0 beside each bridge home, 1 at an outer corner         |
| `raft-link`    | `raft-link`      | 0 and 1 whole, 2 mended, 3 torn                         |
| `raft-edge`    | `raft-edge`      | 0 fenders, 1 ladder, 2 bollards, 3 line and ring (done) |
| `breakwater`   | `breakwater`     | any number: along a row they take turns, 0, 1, 2, ...   |

The page does not ask for `raft-stand` any more: the visitor stands on a spar, so nothing is left for the
watch over the anchor to carry. Its design and its tests stay here.

If a kind has fewer versions than the page asks for, they repeat from 0.

A lamp needs a fourth argument, because the page must know where it is and what shines:

```ts
const at = [0.36, 2.35, 0] as const;
const glow = { center: [...at], width: 1.3, height: 1.3, room: 0 };
versionsAtSea('lantern-mast', definition, [{ variant: 0 }, { variant: 1 }], () => ({
  lamps: [{ at: [...at], room: 0 }],
  // The size of the glow, once for each way it shines.
  windows: [
    { ...glow, heading: 0 },
    { ...glow, heading: Math.PI },
  ],
  shining: { flame: 0 },
}));
```

`shining` names the mesh that glows. Give that group to `dressSea` in `glows`: `{ flame: [color, 4] }`.
I tried this with a ball on a pole, and it shone in the page at night. The numbers are those of the plain lamp.

## Rules of the bake that cost me time

- **One broken recipe stops everybody**, because `make.ts` bundles all of them. Add the one-line file only
  when `npx tsc --noEmit` in `objects` passes. Never leave a half-written file there.
- **Do not save files below `sea` while pictures are being taken.** The page may reload, and all share it.
- Anything round, thinner than 14 cm, and longer than 0.7 m is redrawn at every distance as a smooth tube
  in **one** color. So a rope or a pole that changes its tone must be two pieces. `layRope` cuts at
  `wetBelow` itself.
- Level 1 (4 mm) is used up to about 5 to 17 m. A sleeve that lies less than 4 mm above what is below it
  tears. Leave out what it covers instead, as the ring in `raft-edge/lifeline.ts` does.
- Always `dust: 0`. `dressSea` does it. With dust, soil would climb up everything below the deck.
- The page darkens the splash zone and lays salt on level faces of its own accord. `seaworn` is moderate
  for that reason. Do not add more.

## What I changed in the page (`src/`)

- `view/objects/library.ts` `versionsOf`, `view/objects/catalog.ts` `designedOr`: see above. Two new kinds,
  `raft-edge` and `breakwater`, with plain versions in `view/objects/deck-things.ts`.
- `view/deck-life.ts`: the places.
  - `barriersOf`: a row of breakwaters before the raft that the waves reach first, 7 m outside its beam
    (`BARRIER`). When a raft comes to lie farther out, the row moves there.
  - `rowsOf` fills 34 m with as many lengths as fit. It reads the width of your object, and leaves 0.5 m
    between two of them.
  - `atEdge`: fenders and the ring on the rafts of the first 7 cells, a ladder at a gate with open water
    before it, two pairs of bollards on the raft behind each breakwater.
  - A second `deck-lamp`, version 1, at the outermost corner of each raft while it is free.
- `view/riding.ts`, `view/shaders/riding.ts`, `view/flotilla.ts`: things ride with a raft up to its very
  edge (`ABOARD`; before, 5 cm less). A breakwater rides on a plane of its own in the free cell where it
  lies, so its row is rigid. Its plane has a negative `w`, so that spray still flies over that cell.
- `view/town.ts`, `view/view.ts`: the new kinds cast no shade in the light of the town, and `raft-edge` is
  no obstacle for the eye.
- `app/lab.ts`, `view/view.ts`: `near` in jobs knows `"variant": 2`, and `"now": true` to count only what is
  there on that day. Without `now`, `nth` also counts things of other years.
- `sea/node_modules` and `sea/objects/node_modules` were links into the main tree. They are folders of
  links now, so that caches stay here.

## Origins and axes

- `skiff`: still water, 4.5 by 1.5 m, bow toward +z, tied up toward +x. The page puts its middle 0.95 m
  outside the beam.
- `weed-rack`, `lantern-mast`: the deck.
- `lantern-mast` 1 stands 1.3 m inside the corner of a raft, with +z toward the sea. It carries two lights since the second version.
- `raft-link`: still water in the middle between two rafts, and it leads along z.
- `raft-edge`: the deck at the outer edge of the beam, +z outward.
- `breakwater` (new): still water below the middle of one length, +z toward the open sea, length along x.
  It is a bar of canes with floats now, and weed grows on
  lines between it and the raft.
