# Making: what the page needs

`src/kit/MAKING.md` explains the way of drawing. This page says what each building needs from yours.

```ts
const making = makingOf(built, planFor(id, built)); // src/kit/making.ts, src/making/index.ts
const show = showMaking(built.root, making); // src/stage/making-view.ts, the lab's own drawing
show(work); // 0 is bare ground, 1 is finished; the same number backward takes it down
```

- Call `planFor` before you merge or freeze the geometry. It may add one mesh, `making-site`, to `built.root`.
- Temporary meshes are named `making-…`. None has to be drawn at 0 or at 1. No building has more than 2,500
  temporary triangles.
- Loads on a carrier start 110 m up. Do not cull them by the bounds of the finished building.
- Multiply `totalEmissiveRadiance` by `makingLight(work)` from `MAKING_LIGHT_GLSL`, or windows shine on an
  unfinished building. It is 0.12 until 0.95 and 1 from 0.99. Real light sources, and the light in the material of
  a room, are yours to dim.
- Shadows need the same movement of corners. Otherwise the shadow of the finished building lies on bare ground.
- `home-coil` reads `userData.laid` of its walls, so bake the built object and not a copy without `userData`.
- Additions to the ship's houses have no plan here yet, and use the default order. The house below them has to be
  drawn with `work` = 1. The commit `eaa4c14` in the history holds a plan for the version of `grown-crate` before this one.

## Temporary parts of what is framed and raised

| Building (limit 2,500) | Triangles | In `making-site`: stands only for a while                  |
| ---------------------- | --------- | ---------------------------------------------------------- |
| home-eaves, landed     | 2032      | string, carrier, poles, boards, crutches, ridge rope       |
| home-eaves, `hands=1`  | 668       | string, poles, boards, crutches, ridge rope                |
| workshop               | 1366      | string, carrier, cart, poles, winch, cloth roll            |
| foundry                | 2492      | string, carrier, cart, scaffold, hoops, poles, roll, props |
| clinic                 | 2006      | string, carrier, cart, hoops, poles, roll, hoist           |
| school                 | 1890      | string, carrier, roll, winches, mast lines                 |
| electronics-works      | 1282      | string, carrier, cart, jacks, roll, ladder                 |
| oxygen-plant           | 1524      | string, carrier, cart, roll, winch, line                   |
| stores-rack            | 652       | string, cart, poles, pallet of flat bins                   |
| reactor                | 1002      | string, carrier, poles, roll                               |
| heat-well              | 1394      | string, carrier, cart, trestles, poles, gin pole, lines    |
| water-plant            | 1444      | string, carrier, cart, roll                                |
| battery-bank           | 2360      | string, carrier (four flights), cart, roll                 |
| wind-turbine           | 1022      | string, carrier, cart, trestles, gin pole, lines           |
| landing-pad            | 444       | sheet roll, two stacks of mats                             |
| solar-field            | 954       | string, carrier, cart, poles                               |
| antenna                | 874       | string, carrier, cart, poles                               |

## Seen as weak

- The mast of `wind-turbine` stands at 0.66. After that only small things happen.
- The mats of `landing-pad` arrive with soot already on them.
- `home-strata` from the ship: around 0.7 the soil beside the house hangs over an open hollow for a moment.
- `home-strata` of ice, from behind between 0.25 and 0.42: the inside of the front wall looks ragged.
- Nobody stands at the site. Only ladder, barrow, shovel, and heap say that people work here.
