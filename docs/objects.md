# Objects

How a designed object gets into the picture. Everything in the settlement today is a plain stand-in of the right size, made in `src/view/objects/stand-ins.ts`. Batch 1b designs the real ones; replacing a stand-in changes one entry and nothing else.

## Replace a stand-in

1. Write a function that returns an `ObjectModel` (`src/view/objects/model.ts`).
2. Put it into its entry of `CATALOG` in `src/view/objects/catalog.ts`.

```ts
house: { variants: 4, create: (variant) => myHouse(variant) },
```

`variants` is the number of versions. The settlement hands them out evenly, so that repetition does not show. A model is built once and drawn as many copies in one call.

## What a model must hold

- **Meters, y up, origin on the ground in the middle, front toward +z.** The same rules as in batch 1b.
- **One geometry** with these attributes per vertex:

| Attribute | Size | Meaning |
|---|---|---|
| `position` | 3 | Meters |
| `normal` | 3 | Unit length |
| `paint` | 4 | Linear color (not sRGB), then the finish |
| `trait` | 4 | Gloss from 0 to 1, window slot, height below which soil clings, radius if this is the side of a thin bar (0 otherwise) |

- **`width`, `depth`, `height`.** The settlement keeps that much ground free, and the descent looks past it and flies over it.
- **Something below y = 0.** The ground slopes. Walls and footings go about a meter down, or a gap shows on the low side. Soil follows the ground by itself.
- **`windows`.** Up to 8 slots that light up separately.

### Finishes

| Finish | Use it for | What the picture does with it |
|---|---|---|
| `solid` | Walls, metal, paint | Dust or frost settles on it, lower and on level faces first |
| `soil` | Ground banked against a wall | Takes the color and grain of the planet's own ground, bends with it, and lies flat on a platform |
| `room` | Inside faces of a room behind a window | Lit by the lamp of its slot; dark when nobody is awake |
| `lamp` | Portholes, door lamps, beacons | Glows when its slot is lit |
| `membrane` | Greenhouse covers | Light from inside shines through the skin |
| `rock` | Loose rock | Takes the colors of the planet's layers |

Never paint dust, frost, soil, or night into the color. They depend on the planet and are added while drawing.

### Windows

```ts
interface WindowSlot {
  center: [x, y, z];   // middle of the glass
  heading: number;     // 0 looks along +z
  width: number;
  height: number;
  lamp: [x, y, z];     // the lamp in the room
}
```

- Slot 0 of a house is the window that a descent may end at. The eye stops 3.7 m in front of it, or farther on a narrow screen, so build a real room behind it: floor, walls, and ceiling, with `room` as the finish and faces turned inward. Leave it unfurnished; see below.
- Leave the glass out. The opening is open, and the room is drawn slightly farther away than it is, so that its walls never shine through the front.

### Rooms

The room of a house belongs to whoever lives there, so its things are an object of their own, `belongings`, in the same space as the house. The picture picks the version (`src/view/household.ts`):

- **Work.** Tools, seedlings, bottles, plans, a pick, or a board. Children have drawings and blocks.
- **Layout.** A bench below the window, a table for a family, or a corner to rest in.
- **Fortune.** The shelf and the plant follow the food and the power of the colony.

`stands` lists where its people stand or sit, the most visible place first. The resident takes the first, and family who are awake take the others. `facade` is what people put up in front because of the world outside: suits, shutters, slats, a porch, or a hood and a line.

A person is an object too. Its `lamp` tells where the room's lamp is in its own space.

## Sizes of the stand-ins

| Object | Width × depth × height in meters |
|---|---|
| house | 26.4 × 13.2 × 5.0 |
| greenhouse | 18.4 × 38.0 × 4.3 |
| solar-field | 59.6 × 67.1 × 2.9 |
| reactor | 42.0 × 42.0 × 6.5 |
| heat-well | 16.9 × 8.1 × 15.6 |
| wind-turbine | 27.8 × 8.2 × 43.0 |
| battery-bank | 19.4 × 9.2 × 2.8 |
| water-plant | 15.6 × 10.9 × 6.5 |
| oxygen-plant | 13.2 × 8.9 × 5.0 |
| foundry | 38.3 × 26.0 × 13.6 |
| workshop | 33.1 × 25.2 × 8.5 |
| electronics-works | 18.0 × 13.1 × 5.5 |
| clinic | 26.4 × 17.0 × 5.2 |
| school | 33.0 × 33.0 × 9.9 |
| lifting-envelope | 52.0 × 52.0 × 88.1 |
| platform | 68.0 × 68.0 × 1.2 |
| gangway | 2.6 × 18.8 × 4.1 |
| mast | 15.6 × 13.6 × 26.5 |
| landing-pad | 30.0 × 30.0 × 0.3 |
| landing-ship | 10.9 × 10.9 × 22.0 |
| belongings | 3.3 × 3.2 × 2.4 |
| facade | 5.2 × 0.7 × 2.0 |
| person | 0.5 × 1.0 × 1.8 |
| walker | 0.8 × 0.6 × 1.9 |
| rover | 2.6 × 4.1 × 3.1 |
| boulder | 1.0 × 0.9 × 0.6 |

## Who uses the paths

`traffic.ts` moves two kinds of objects. A `walker` has eight steps of one walk and three colors for the marks on the suit, so its variant number is `step + 8 × color`. A `rover` keeps one shape and drives on the wide tracks. Both face +z, stand on y = 0, and repeat after 1.5 meters of walking. The `landing-pad` always lies there. The `landing-ship` stands on it only for a while after a landing.

## What an object cannot do yet

- **Move its parts.** People and rovers travel as a whole, and a walk is eight models in turn. Turning turbines or an opening door need an `update(time)` that depends only on the time, as in the contract of batch 1b.
- **Bring its own material.** Batch 1b's kit gives surfaces a grain and an edge wear that the attributes above cannot carry. Adopting it means one more texture per finish in `src/view/shaders/object.ts`, not a new way of placing things.
- **Throw light with shadows.** Only the lamp behind the target window does. All other windows light the ground as soft pools.

## Look at an object

```bash
node tools/shoot.ts output/look '{"load":{"planet":"mars","seed":1},"shots":[{"name":"window","s":1,"sine":-0.2,"year":20}]}'
```

`s` is the place along the descent, `sine` the height of the star, and `year` the year of the colony.
