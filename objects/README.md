# Objects for the colony

A kit of objects that survive a close look, and the one stage where they are judged. See [the task](../docs/batches/01b-objects.md).

## Run it

```bash
npm install
npm run dev
```

Choose the object, the setting, and the view at the bottom of the page. Drag to turn, scroll to move closer.

Take pictures without a graphics card, about 4 seconds each:

```bash
node tools/shoot.mjs --object house --setting day,night,starless --view far,near,close --out .shots --sheet
```

`npm run build`, `npm run lint`, and `npm test` must pass before a commit.

## How it fits together

| Path              | What it holds                                                                        |
| ----------------- | ------------------------------------------------------------------------------------ |
| `src/contract.ts` | What an object is: a definition with shots, parameters, and a `build` function       |
| `src/kit/`        | What objects may use: materials (`surfaces.ts`), seeded random numbers, glTF loading |
| `src/stage/`      | Light, air, ground, and cameras. Objects never import from here.                     |
| `src/entries/`    | Entries of the house contest, one folder each                                        |
| `src/objects/`    | The finished set, one folder each                                                    |
| `blender/`        | Scripts that build glTF files with Blender, and nothing else                         |

An object is found automatically when its folder has an `index.ts` that exports `definition`.

## Rules for an object

- Sizes in meters, y up, origin on the ground, front toward +z.
- Take every material from `context.surfaces`: `createSurface` (dust, variation), `createGlass`, `createGlow`, and `ground` for banks and drifts that belong to the terrain. Then the object fits any world and any light.
- Rooms: give interior surfaces the `room` option. The material computes that light itself, so it costs nothing and cannot leak through walls. `position` is in the geometry's own space, so build a room without moving its meshes.
- Light that leaves a window: return `lamps`. At night, the stage turns the nearest ones into real lights with shadows, so frames, plants, and people throw shadows on the ground.
- Set `castShadow` and `receiveShadow` on meshes yourself. Do not cast shadows from glass.
- Merge parts that share a material. Few meshes matter more than few triangles.

## Shared parts

### Hard parts

Import them from `src/kit/hard-parts.ts`. Each function adds to a `PartBin`: `jackFoot(parts, { at: { position: [2, 0, 1], facing: [1, 0, 0] }, height: 0.4 })`.

- `at` is `{ position, facing, up, turn }` or a function `(x, y, z) => Vector3`. In a part's own space, x is to the right, y is up, and z points out of the wall.
- `groups` renames the groups that pieces go to: `hard`, `fittings`, `grip`, `lining`, `glass`, `glow`, and `ground`. `grip` and `lining` are in `hard` by default. `allIn('bay')` puts all solid pieces into one group.
- Create a mesh for every group in use. On soil, `jackFoot` adds a lip of soil to `ground`, which takes `surfaces.ground`.
- The source documents the origin of each part and all of its options.

| Function          | File               | What it is                                                                     | Key options                                                                                                   |
| ----------------- | ------------------ | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `clampedWindow`   | `hard-openings.ts` | Window clamped through a wall: flange, bolts, gasket, lip, seal, glass, reveal | `width`, `height`, `radius`, `depth`, `reach`, `stand`, `boltPitch`, `gasket`, `mullions`, `sill`             |
| `pressureDoor`    | `hard-openings.ts` | Ochre leaf in its frame, with hinges, latch, port, gauge, and valve            | `width`, `height`, `depth` (hood around it), `hingeSide`, `portAt`, `leverAt`; cut the wall with `doorHole()` |
| `crateShell`      | `hard-shell.ts`    | Rounded crate along z, with thick rims                                         | `width`, `height`, `depth`, `radius`, `front`, `back`, `recess`, `bulkhead`, `right`, `left`, `hoops`         |
| `radiator`        | `hard-shell.ts`    | Fins between two header pipes                                                  | `width`, `height`, `depth`, `pitch`                                                                           |
| `jackFoot`        | `hard-fittings.ts` | Screw foot on a bolted plate                                                   | `height`, `plate`, `footing`, `bracketTo` (wall behind it), `head`                                            |
| `gasStrut`        | `hard-fittings.ts` | Strut between two bolted brackets                                              | `from`, `fromFacing`, `to`, `toFacing`, `radius`                                                              |
| `grabRail`        | `hard-fittings.ts` | Ochre bar for a gloved hand, upright                                           | `length`, `stand`, `radius`; `at.turn` lays it down                                                           |
| `lampStrip`       | `hard-fittings.ts` | Light sunk into a housing                                                      | `length`, `width`, `height`                                                                                   |
| `hinge`           | `hard-fittings.ts` | Two plates on one pin                                                          | `height`, `leafReach`, `frameReach` (0 leaves a plate out), `leafDrop`                                        |
| `slattedDeck`     | `hard-fittings.ts` | Boards of one length inside a frame                                            | `width`, `depth`, `pitch`, `innerRadius`, `outerRadius`, `wornAt`                                             |
| `steps`           | `hard-fittings.ts` | Steps between two cheeks                                                       | `height`, `width`, `count`, `run`, `handrail`                                                                 |
| `bottle`          | `hard-fittings.ts` | Gas bottle with valve and straps                                               | `height`, `radius`, `paint`, `straps`, `strapTo` (wall behind it)                                             |
| `hoseReel`        | `hard-fittings.ts` | Hose on a reel, with rim, hub, and coupling                                    | `radius`, `depth`, `tail`, `hosePaint`                                                                        |
| `pressureGauge`   | `hard-fittings.ts` | Round dial                                                                     | `radius`, `reading` (0 to 1)                                                                                  |
| `equalizingValve` | `hard-fittings.ts` | Small valve with an ochre handle                                               | none                                                                                                          |

### Soft parts

Import them from `src/kit/soft-parts.ts`. Each function adds to a `PartBin` in world positions: `ballastBag(parts, footing, { from, to, outward })`. A `Spot` is `{ point, normal }`, a place on any surface.

- `group`, `fittingGroup`, `clothGroup`, `groundGroup`, and `contactGroup` choose the material. The defaults are `canvas`, `fittings`, `hard`, `ground`, and `contact`.
- Create a mesh for every group in use: `parts.mesh('ground', surfaces.ground)` where the footing is not `deck`, and `contactMesh(parts)` for the dark films. Without `contactMesh`, the films are missing and nothing warns you.
- Pass `footing` from the build context. Parts that need soil or ice add nothing on a deck.

| Function       | File             | What it is                                                               | Key options                                                                                  |
| -------------- | ---------------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| `strap`        | `soft-strap.ts`  | Stitched webbing along `Spot[]`; runs around a ring, folds back, is sewn | `ring`, `buckle` (`cam`, `ratchet`), `buckleMeters`, `foldBackMeters`, `padMeters`           |
| `deltaRing`    | `soft-strap.ts`  | Forged link; returns the bar for `strap`                                 | `foot`, `pull`, `across`, `strapWidth`                                                       |
| `stay`         | `soft-strap.ts`  | Tensioned rope with bottle screw and fork, pinned to a ring              | `radiusMeters`, `screwMeters`                                                                |
| `stitches`     | `soft-strap.ts`  | A row of thread along `Spot[]`                                           | `sideways`, `lengthMeters`, `spacingMeters`                                                  |
| `groundAnchor` | `soft-ground.ts` | Screw pile, ice screw, or lashing ring; returns the bar for `strap`      | `at`, `pull`, `across`, `plateRadius`, `groundAt`                                            |
| `ballastBag`   | `soft-ground.ts` | Filled bag with piping and a collar of soil; nothing on a deck           | `from`, `to`, `outward`, `depthMeters`, `heightMeters`, `presses` (0 to 1), `collar`, `seed` |
| `soilLip`      | `soft-ground.ts` | Soil over the edge of a footprint, with a dark line of contact           | `heightMeters`, `reachMeters`, `overlapMeters`, `innerMeters`, `shade`, `groundAt`           |
| `contactShade` | `soft-ground.ts` | Soft dark film under and around a footprint, on any ground               | `reachMeters`, `strength`, `groundAt`                                                        |
| `circleLoop`   | `soft-ground.ts` | Round footprint for the two above; `boxLoop` is the rectangular one      | `radius`; `width`, `depth`, `corner`, `turnRadians`                                          |
| `clampRing`    | `soft-skin.ts`   | Joint of skin and hard part: hem, cord, bolted bar, along any path       | `toHard`, `inside`, `closed`, `hemMeters`, `boltSpacingMeters`, `boltsAboveMeters`           |
| `lacing`       | `soft-skin.ts`   | Zigzag cord between two rows of `Spot[]`                                 | `fromHoles`, `toHoles` (`eyelet`, `pin`, `none`), `cordRadius`, `drape`                      |
| `quilt`        | `soft-skin.ts`   | Pillow of skin on a function `(u, v) => Spot`; returns the swollen one   | `sizeMeters`, `strapsU`, `strapsV`, `swellMeters`, `hemRadius`                               |

## Blender

`download.blender.org` is not needed. Install the official package once, outside the repository:

```bash
python3.13 -m venv /opt/blender-env && /opt/blender-env/bin/pip install bpy==5.2.6
```

Then run a script such as `/opt/blender-env/bin/python blender/<name>.py`. It writes to `public/models/`. Blender's z axis becomes y in the export.
