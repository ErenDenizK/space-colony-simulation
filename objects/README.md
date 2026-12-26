# Objects for the colony

![The eight objects by day](screenshots/set-day.jpg)

A kit of objects that survive a close look, and the one stage where they are judged. See [the task](../docs/batches/01b-objects.md), [the design language](LANGUAGE.md), [what the page needs](HANDOVER.md), and [the log](LOG.md). The [five houses](screenshots/contest-five-houses.jpg) of the contest are kept in `src/entries/`; the one built further is in `src/objects/house/`.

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

Any object can also be seen while it is being built: add `&work=0.4` to the address, and read `src/kit/MAKING.md` to say how it comes together.

A free camera sees everything, so look at an object from everywhere before you call it done. One sheet shows eight directions, the same from above, and four each from 40 m and 150 m at the size they have in the page:

```sh
node tools/shoot.mjs --object house --setting day --view near --query round=1 --size 2880x720 --out .shots/round
```

Settings: `day`, `night`, `starless` (no light but the object's own), `ice`, and `clouds` (above a sea of clouds, on a deck). The seed and the parameters (with `p.` in front) go into `--query`, for example `--query "seed=5&p.bays=4&p.windows=2"`.

Many objects together, as listed in `src/settlements.ts`:

```bash
node tools/shoot.mjs --settlement soil,ice,clouds --view wide,street --out .shots
```

Films of people, as MP4, for the names in `src/film/films/`:

```bash
node tools/film.mjs --film walk-worlds --out .shots --size 1280x480
```

`npm run build`, `npm run lint`, and `npm test` must pass before a commit.

## How it fits together

| Path                 | What it holds                                                                        |
| -------------------- | ------------------------------------------------------------------------------------ |
| `src/contract.ts`    | What an object is: a definition with shots, parameters, and a `build` function       |
| `src/kit/`           | What objects may use: materials (`surfaces.ts`), seeded random numbers, glTF loading |
| `src/stage/`         | Light, air, ground, and cameras. Objects never import from here.                     |
| `src/settlements.ts` | Settlements as data: which object stands where, with which seed and parameters       |
| `src/entries/`       | Entries of the house contest, one folder each                                        |
| `src/objects/`       | The finished set, one folder each                                                    |
| `src/homes/`         | Which house fits a world, its builders, and its years                                |
| `src/body/`          | How people walk, wait, and live at home, from weight, wind, age, and tiredness       |
| `src/film/`          | Short films of bodies in motion, to judge the motion alone                           |
| `recipes/`           | How the page makes its meshes from the newer objects                                 |
| `blender/`           | Scripts that build glTF files with Blender, and nothing else                         |

An object is found automatically when its folder has an `index.ts` that exports `definition`.

## Rules for an object

- Sizes in meters, y up, origin on the ground, front toward +z.
- Take every material from `context.surfaces`: `createSurface` (dust, variation), `createGlass`, `createGlow`, and `ground` for banks and drifts that belong to the terrain. Then the object fits any world and any light.
- Rooms: give interior surfaces the `room` option. The material computes that light itself, so it costs nothing and cannot leak through walls. `position` is in the geometry's own space, so build a room without moving its meshes.
- Light that leaves a window: return `lamps`. At night, the stage turns the nearest ones into real lights with shadows, so frames, plants, and people throw shadows on the ground.
- Set `castShadow` and `receiveShadow` on meshes yourself. Do not cast shadows from glass.
- Merge parts that share a material. Few meshes matter more than few triangles.
- Ask `context.footing` what the object stands on. Banks of soil belong on `soil`, blocks and screws on `ice`, bolted feet on a `deck`.
- Let the seed and the parameters change what a neighbor would notice: size, windows, wear, dust, light, things left outside.

## Cost

Seed 1 with initial parameters, on soil by day. Code is compressed; objects share another 17 kB of hard parts and a common base.

| Object                    | Triangles | Meshes | Materials | Geometry in memory | Code to download |
| ------------------------- | --------: | -----: | --------: | -----------------: | ---------------: |
| House                     |   213,454 |     16 |        14 |            10.8 MB |            30 kB |
| Greenhouse                |   161,641 |     14 |        13 |             7.6 MB |            19 kB |
| Airlock door              |   115,047 |     12 |        12 |             5.6 MB |            22 kB |
| Rover                     |   136,314 |     15 |        14 |             7.3 MB |            17 kB |
| Landing ship              |   191,716 |     13 |        13 |            11.3 MB |            17 kB |
| Balloon platform          |   171,090 |     13 |        12 |             8.2 MB |            19 kB |
| Antenna with solar panels |    99,254 |     18 |        13 |             4.6 MB |            17 kB |
| Person                    |    41,806 |     11 |         9 |             2.1 MB |            26 kB |

These objects are made for a close look and are still heavy. The settlement on sand has about 1.2 million triangles. Before a town is built from them, each needs a simpler version for the distance. Speed on a real graphics card has not been measured.

The five entries of the contest:

| Entry                                           | Tool    | Triangles | Meshes | Materials | To download |
| ----------------------------------------------- | ------- | --------: | -----: | --------: | ----------: |
| `house-a`                                       | code    |    89,739 |     12 |        12 |       15 kB |
| `house-b`, the winner, before it became `house` | code    |   118,496 |     15 |        13 |       23 kB |
| `house-c`                                       | code    |    89,468 |     16 |        12 |       11 kB |
| `house-d`                                       | Blender |    89,762 |     11 |        11 |      2.7 MB |
| `house-e`, second                               | Blender |   113,105 |     14 |        14 |      2.9 MB |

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
