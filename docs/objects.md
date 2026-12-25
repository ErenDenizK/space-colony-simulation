# Objects

How a designed object gets into the picture.

`objects/` holds the designs: programs that build shapes with their own kit and design language. `buildings/` holds more of them in the same language. A tool turns each design into plain meshes before the page is built ([decision 0006](decisions/0006-objects-made-before-the-page.md)), and `src/view/objects/catalog.ts` says which one stands for which structure.

## Add a design

1. Write a recipe in `tools/objects/thread/recipes/`. It names the design, its seed and parameters, and what the picture has to know about it: lamps, windows, lit openings, rooms, and places where people stand. Take positions from the design itself instead of measuring them, so that they stay right when the design changes.
2. Put it into its entry of `CATALOG`:

```ts
house: designed('house-0', 'house-1', 'house-2', 'house-3'),
```

3. Run `node tools/objects/make.ts`. It makes only what has changed. `npm run dev`, `npm run build`, and the tests do the same by themselves.

The settlement hands out the versions evenly, so that repetition does not show. All copies of a version are drawn in one call.

## What the tool does with a design

1. It builds the design on soil, ice, or a deck, and reads color, gloss, and finish from its materials.
2. For each corner it finds how much of the sky the design itself leaves open, how much light the lamps over its doors throw there, and which room it belongs to.
3. It joins everything to one mesh and makes six versions, with errors of 4 mm, 14 mm, 5 cm, 17 cm, 50 cm, and 1.5 m. The picture takes the plainest one whose error stays below three quarters of a pixel.
4. It packs them. The coarse versions of an object share a file, and the two finest ones have a file each.

`tools/objects/thread/` runs in threads of its own and has its own TypeScript settings, because the designs do not follow the rules of `src/`.

## What a design must hold

- **Meters, y up, origin on the ground in the middle, front toward +z.**
- **Its true size.** The settlement keeps that much ground free, and the descent looks past it and flies over it.
- **At most eight lamps.** In a house, the first five belong to one resident each, and the rest are the entrance.
- **At most 16 textures in a program.** That is all WebGL 2 promises, and many cards stop there. `test/view/shaders.test.ts` counts them, and `npm run draw` ends with an error when a card refuses a program. Pictures made without a graphics card do not show the problem.
- **No dust, frost, or night in its colors.** They depend on the planet and are added while drawing.

A structure can be many things of one kind. `UNITS` in `src/view/settlement.ts` says how many and where: a greenhouse of the model has 600 square meters of beds, which is six tunnels.

### Finishes

| Finish | Use it for | What the picture does with it |
|---|---|---|
| `solid` | Walls, metal, paint | Dust or frost settles on it, lower and on level faces first |
| `soil` | Ground banked against a wall | Takes the color and grain of the planet's own ground, bends with it, and lies flat on a platform |
| `room` | Inside faces of a room behind a window | Lit by the lamps of that room; dark when nobody is awake |
| `lamp` | Portholes, door lamps, beacons | Glows when its slot is lit |
| `membrane` | Cloth with a lamp behind it | Light from inside shines through the skin |
| `film` | Clear covers and panes | Mirrors the sky, and dust and streaks show on it. Drawn last, over everything else |
| `rock` | Loose rock | Takes the colors of the planet's layers |
| `skin`, `hair`, `top`, `trousers` | People at home | Paint is a share of a color, and each copy brings its own colors |

### Options of a recipe

- `fine: true` is for what the eye meets from a few steps away: people, the bench. Its first mesh is finer, and every corner asks for its own shade.
- `dyed` names the parts of a design that take the colors of each copy, by the name of their mesh.
- `footing` is `soil`, `ice`, or `deck`.

## Loose rock

A boulder and the stones for the dead have no designer. `src/view/objects/stand-ins.ts` breaks them out of a block with random cuts: rounded lumps for the boulder, and eight upright slabs of one meter for the stones, which take their color from the rock layers of the planet.

A new kind of structure can start the same way, as a plain shape of the right size, until a design replaces it.

## People

`buildings/resident/` makes the people at home. `src/view/objects/people.ts` lists them by age, build, and what they do, and gives every person their own skin, hair, and clothes ([decision 0010](decisions/0010-people-with-a-face.md)). `src/view/household.ts` decides who is in the room and what each of them does there, from the state of the colony: the partner first, then the children.

People outside wear suits: `walker` for eight moments of a step, and `sitter` for those on the bench.

## Who uses the paths

`traffic.ts` moves two kinds of objects. A `walker` is eight moments of one step, played in turn while it covers 1.24 meters. A `rover` drives on the wide tracks. Both face +z and stand on y = 0. The `landing-pad` always lies there. The `landing-ship` stands on it only for a while after a landing.

## What an object cannot do yet

- **Move its parts.** The designs have an `update(time)`, but the picture shows one moment of it.
- **Bring its own grain.** The kit gives surfaces a fine texture that the corners cannot hold.
- **Throw light with shadows.** Only the lamp behind the target window does. All other windows light the ground as soft pools.

## Look at an object

```bash
node tools/shoot.ts output/look '{"load":{"planet":"mars","seed":1},"shots":[{"name":"window","s":1,"sine":-0.2,"year":20}]}'
```

`s` is the place along the descent, `sine` the height of the star, and `year` the year of the colony. Instead of `s`, `"near":{"kind":"greenhouse","from":[4,2,12],"to":[0,1,0],"fov":45}` puts the eye beside the first greenhouse, in the space of that object.
