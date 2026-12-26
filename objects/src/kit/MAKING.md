# How a building says how it was made

One finished model carries every state. `work` runs from 0 (bare ground) to 1 (in use). The page
moves corners in the vertex shader; nothing is cut out or faded. Backwards is taking down.

You write steps only for what the default gets wrong. **Look at the default first:** ground and
foot, frame, shell from low to high, roof and cloth, openings, fittings, daily life; lamps last.

```ts
// index.ts of the object. These steps were tried on the wind turbine.
import { raised, setDown } from '../../objects/src/kit/making';

const how = { foot: PIN.toArray(), toward: [-1, 0] } as const; // it lay toward -x
const making = {
  temporary: [pull.mesh('making-line', canvas)], // not part of `root`
  steps: [
    setDown({ mesh: 'hard', middle: { x: [10, 13] } }, [0.1, 0.25], { height: 3 }),
    raised({ test: ({ low, high }) => high.y > 5 && low.y > 0.3 }, [0.35, 0.65], how),
    // The line stays tied to the mast. It goes at 0.68 and needs 0.3 for that, as it did to come.
    raised({ mesh: 'making-line' }, [0.35, 0.65], { ...how, hold: [11.7, 1.6, 0.5], goes: 0.68 }),
  ],
};
return { root, lamps, making }; // or withMotions({ root, lamps, making }, …)
```

A step is `way(where, [comes, done], options)`. Places are in meters, in the space of `root`.

| Way        | What it shows                                  | Options                                                                                  |
| ---------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `rises`    | layer by layer; `around` is a printer's spiral | `along`, `base`, `around` + `layerMeters`, `open` (0.5: hollow walls without a flat lid) |
| `grows`    | from a point, a line, or its own foot          | `from`, `line`, `outward` (like a pipe pushed out)                                       |
| `setDown`  | whole, from a height or out of a crate         | `height`, `from`, `size`                                                                 |
| `drawnOut` | a skin along the spine from its folded place   | `along`, `from`, `gather`                                                                |
| `raised`   | a mast turning up on its foot                  | `foot`, `toward` [x, z], `degrees`, `lies`, `hold` (for the pulling line)                |
| `laid`     | one after another in a row                     | `along`                                                                                  |
| `fits`     | small things sliding out from what holds them  | `out`                                                                                    |

All take `inTurn` (a direction, or `true` for the order built), `overlap` (0 to 1), and `goes`.
**`where`**: `mesh` (name, list, or pattern), `middle` (box around the part's middle), `inside` (box
around all of it), `test(part)`. All that are given must hold. A part is one connected piece of a mesh.

## Rules

1. **What touches moves in one step.** Without `inTurn` a step moves all its parts as one body: name a
   skin and its ring together, or a mast and everything on it. Otherwise they come apart.
2. **The first step that names a part has it.** Put the special before the general. A step that
   names nothing throws. Everything unnamed fits itself around your times, after what carries it.
3. **A corner goes one straight way.** Nothing can lie around, wait, and then turn. `raised` starts
   as a line without thickness, stretched so that the mast does not look short halfway. Set `lies`
   only if it really lay there from the beginning, and then for less than about 50 degrees.
4. **Weight.** Nothing heavy may hang in the air alone: give it a "making-" hoist, line, or trestle.
   Those names begin with "making-", have a step with `goes` below 1, and stay under 2,500
   triangles together. They leave as slowly as they came, so `goes + (done - comes)` is at most 1.
5. **Shares are labor, not meters.** Every tenth shows a change. Glass late. Leave lamps alone (0.95 to
   0.99). Shorter than 0.02 is stretched to 0.02.
6. **Do not change the finished model for this.** At `work = 1` it is exactly as it was.

## See it (in `objects/`, one at a time)

```sh
# 11 pictures, 0 to 1. Without --still also a film of 12 s.
node tools/film.mjs --film making --still --strip 11 --whole --columns 4 --size 800x600 \
  --query "object=buildings/foundry&report=1" --out <folder> --name foundry
# One state in daylight.
node tools/shoot.mjs --object antenna --setting day --view near --query "work=0.45" --out <folder>
```

More for `--query`: `p.<name>=`, `footing=deck`, `plain=1` (without your steps, to compare), `down=1`,
`from`/`turn`/`near`/`high` (camera), `report=1` (mesh, way, comes, done, middle, size, what carries it).
Look at every picture large: what floats, what is torn, what stands on nothing?
`tsc` in `objects/` does not check files that only `buildings/` imports; the film shows such errors.
