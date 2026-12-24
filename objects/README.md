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
node tools/shoot.mjs --object house-block --setting day,night,starless --view far,near,close --out .shots --sheet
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

## Blender

`download.blender.org` is not needed. Install the official package once, outside the repository:

```bash
python3.13 -m venv /opt/blender-env && /opt/blender-env/bin/pip install bpy==5.2.6
```

Then run a script such as `/opt/blender-env/bin/python blender/<name>.py`. It writes to `public/models/`. Blender's z axis becomes y in the export.
