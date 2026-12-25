# The look: what the frame withholds

Handoff for the branch `look/ash`. Frames: `node tools/look/shoot.ts <folder> <names> draft`.

## The idea

A frame is impressive because of what it holds back. One light matters, it falls on one place, and
everything else gives way to it. The dark is a shape with an edge, not a veil over everything. The
ground says what it is only where light grazes it. In the unseen frames ordinary light nearly goes
out, and what no eye sees is the only thing that shines.

Nothing depends on the name of a planet. Every rule below reads values of the planet.

## What the big decisions do, and where they are

| Decision                                                                                                                                          | Where                                                                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| Exposure for the brightest place, not the average. Evenings stay darker than their noon. Thick smog and planets without air are exposed lower.    | `Stage.adapt` in `src/view/stage.ts`                                              |
| Broken clouds leave one gap of light over the middle of the town by day, and the rest lies in their shade.                                        | `broken` in `src/view/town.ts`, `cloudGap` and `GAP_SHADE` in `shaders/air.ts`    |
| At night one house has its curtain open. Its window lights the ground, and the ground lights the wall. All other windows are dimmed.              | `CURTAIN`, `BESIDE`, `PORCH` in `src/view/town.ts`                                |
| The lamp for the ground outside does not light the room, which would burn out the people in it.                                                   | end of `finish == 2` in `shaders/object.ts`                                       |
| Lamps show at noon only under thick smog, where the day is about as dim as a room.                                                                | `burning` in `Stage.adapt`                                                        |
| Highlights keep their color for a long way before they turn white.                                                                                | `develop` in `shaders/passes.ts`                                                  |
| Planets fill the frame and run out of it, with real black beside them.                                                                            | `SPACE` in `tools/look/frames.ts`, craters and ice in `shaders/terrain.ts`        |
| The ground: damp, sand, crust, coarse grain, dust, or powder, mixed from `look.footing`.                                                          | `shaders/ground.ts`                                                               |
| Prints, trodden ways, and drifts are drawn into one map around the town. Marks are as deep as a step sinks and as old as `printDays` allows.      | `src/view/traces.ts`, parallax in `enter` in `shaders/ground.ts`                  |
| Houses stand in the ground: soil or snow gathers against real walls, and the foot lies in shade.                                                  | `footOf` in `src/view/town.ts`, drifts in `src/view/traces.ts`                    |
| The unseen: field lines pressed in by stellar wind, auroras where lines open, the shell of air that stops rays, and single rays that reach the ground. | `src/view/unseen.ts`, `shaders/unseen.ts`, `closeEye` in `src/view/stage.ts` |

Camera places did not change. Aim, lens (at most 21% narrower), and shift did, in
`tools/look/frames.ts`.

## How the six grounds differ

| Place              | Stepping on it                                             | What shows it                                                    |
| ------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------- |
| TRAPPIST-1e, noon  | Firm and damp. The boot leaves a clean, shallow edge.      | Dark damp patches, wet hollows, few crisp prints                 |
| TRAPPIST-1e, dusk  | Loose. It gives way, and wind has closed the print by day. | Small ripples, soft prints, snow lying in patches                |
| TRAPPIST-1e, night | Hard. It crunches and barely gives.                        | Plates and edges cut by wind, shallow prints, a few glints       |
| Titan              | Firm, coarse, and wet.                                     | Rounded pebbles with wet highlights, almost no prints            |
| Moon               | Soft for a finger's width, then firm.                      | Fine powder without grain, every print kept, no wind             |
| Neral              | To the shin. Walking is work.                              | Trenches with walls, slumped edges, unbroken snow beside them    |

## Frame by frame

"First" is where the eye goes. "Withheld" is what the frame refuses.

| Frame                    | First, and why                                         | Withheld                               |
| ------------------------ | ------------------------------------------------------ | -------------------------------------- |
| trappist-1e-space-noon   | The bare coast between cloud and night, the only edge  | Half of the globe                      |
| trappist-1e-space-dusk   | The lit town at the edge of the day                    | The night side                         |
| trappist-1e-space-night  | The star behind the thin ring of air                   | The whole planet                       |
| trappist-1e-town-noon    | Two houses in the gap of light                         | The ground in front and the plain      |
| trappist-1e-town-dusk    | The glow behind the hills, then the roofs against it   | The faces of the houses                |
| trappist-1e-town-night   | The one open window and its light on the crust         | Everyone outside, and the plain        |
| trappist-1e-window-noon  | Prints that lead to the shaded window                  | Who stands in the room                 |
| trappist-1e-window-dusk  | The bright corner of the sky, then snow in the shade   | The star itself                        |
| trappist-1e-window-night | The light on crusted snow, with the person above it    | All but one house                      |
| titan-space-noon         | The clean edge of the smog against black               | The surface                            |
| titan-space-dusk         | The ember of the town under smog                       | The line between day and night         |
| titan-space-night        | The bright side of the thick ring                      | The whole planet                       |
| titan-town-noon          | The pale roofs, with one lit floor among them          | Distance, which sinks into smog        |
| titan-town-dusk          | The one warm window in a red dark                      | The horizon                            |
| titan-town-night         | The lit ground before one house                        | The sky, which is most of the frame    |
| titan-window-noon        | The window, as bright as the day                       | The sky                                |
| titan-window-dusk        | The light on wet pebbles                               | The ground beside it                   |
| titan-window-night       | The same light, now alone                              | Everything else                        |
| moon-space-noon          | Bright highlands against black                         | The far edge                           |
| moon-space-dusk          | The lamp in a dark crater                              | Craters beyond the line                |
| moon-space-night         | The hairline of light, then the lamp                   | The whole moon                         |
| moon-town-noon           | White gables                                           | The sky, black at noon                 |
| moon-town-dusk           | Rims of craters that still catch light                 | The floor of the crater                |
| moon-town-night          | The open window                                        | The crater                             |
| moon-window-noon         | The white gable behind the dark wall                   | The near house                         |
| moon-window-dusk         | The strip of sunlight, then a person in a faint window | Nearly all of the near house           |
| moon-window-night        | Prints in the light                                    | The neighbors                          |
| neral-space-noon         | Broken cloud over ice                                  | The edge where night begins            |
| neral-space-dusk         | The town between two bands of cloud                    | The night side                         |
| neral-space-night        | The colored ring                                       | The whole planet                       |
| neral-town-noon          | The lit side of the house against snow                 | The foreground, in shade               |
| neral-town-dusk          | The dark gable against a yellow sky                    | The face of the house                  |
| neral-town-night         | The round window                                       | What lies behind the house             |
| neral-window-noon        | The bright trench toward the door                      | The room                               |
| neral-window-dusk        | Low sunlight on the walls of the trenches              | The wall of the house                  |
| neral-window-night       | The same trenches in lamp light                        | The snow around                        |
| trappist-1e, both unseen | The arc of the field, short because the wind is strong | Clouds and coast; the houses           |
| titan, both unseen       | The shell high in the air where rays end               | Everything below it, which is shelter  |
| moon, both unseen        | Ground that glows, because nothing stops the rays      | The rooms, the only dark and safe spot |
| neral, both unseen       | Tall beams and folds of a wide field                   | The planet and the house               |

## Tried and dropped

- A thin veil of high cloud from space. It blurred the line between day and night.
- Strong belts on smog. They made a small world look like a gas giant.
- One blue cast for all nights. It made everything equal.
- Rays as thick beams, and stacked shells for the aurora. The shells showed as rings.
- Violet over the whole unseen frame. With a floor of black, less of it shows more.
- Deep single footholes in powder. Loose snow slides back, so people leave furrows.
- Lamps lifted by day on planets without air. It looked good, but a lamp cannot stand against bare
  sunlight.

## What happened when the main device was taken out

- Without the gap in the clouds, noon at TRAPPIST-1e turns into the flat tan paint it was before. The
  gap carries that frame.
- Without the dimmed neighbors, towns at night stay good. The single light is mostly the work of the
  lit ground, and the dimming only makes it calmer.

## What is weak

- Titan by day is one hue. The town at noon is the weakest frame: the smog leaves no shadow, so little
  is really held back.
- Two unseen towns (TRAPPIST-1e and Titan) are very dark. On a phone in daylight the houses may be lost.
- Unseen fields show fine grain at full size, from the jitter that hides steps.
- The moon at night from space is only a hairline. The place of the eye is fixed, and there is no air.
- The gap in the clouds is placed over the town on purpose. Clouds decide whether there is a gap, not
  where.
- Lamps by day are still brighter against sunlight than in reality, as they were before this branch.
- The unseen uses the real ratio of field size and dose, but its colors and brightness are chosen.
- Prints of people do not come from recorded walks. Ways join the doors of houses, and a fixed rate of visits per day fills them.
