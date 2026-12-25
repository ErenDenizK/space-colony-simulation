# The look "oak": colors that need each other

A handoff for whoever continues this look. The idea: **a frame is impressive because of a relation between colors that need each other.** Light and shade have two hues, and each makes the other stronger. Every world has its own chord, its hours are movements of that chord, and one small warm light of people is found nowhere else in the frame.

## Where the idea lives

| Decision                                                                                                                                     | Code                                              |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| Hues of light, bright sky, shade, air, night, lamps, and deepest tones, from star, air, and hour                                              | `src/view/chord.ts`, `chordAt`                    |
| Shade is never the lit color made darker. Where physics gives light and shade the same hue, the shade moves to the far side of the wheel      | `chordAt`: `apart`, `missing`, `other`            |
| Smog has eaten all blue, so its shade has a hue of its own: plum                                                                             | `SHADE_IN_SMOG`, `AFTERGLOW_IN_SMOG`              |
| Exposure keeps night dark, so lamps shine                                                                                                    | `Stage.adapt` in `src/view/stage.ts`              |
| Blue stays out of the light: haze is tinted only away from the star, and the lit clouds keep the star's color                                 | `src/view/shaders/air.ts`, `passes.ts`            |
| The deepest tones lean toward the shade, or stay black where there is no air                                                                  | `uDeep`, last passes in `passes.ts`               |
| The lamp over a door is a sixth as bright as a window and redder, so the window wins                                                          | `PORCH_LAMP` in `stage.ts`, end of `object.ts`    |
| Clouds from orbit have two layers and real height. Lit tops, colored flanks, shadows on the ground. Smog has a separate, thin upper layer     | `marchOrbit`, `deckHeight`, `apart` in `passes.ts` |

**The test.** With all hues of the chord set to white, TRAPPIST-1e, Titan, and Neral fall together at dusk into one brown, and the night on TRAPPIST-1e turns gray. Light, exposure, and ground were the same. The chord carries this look. Without it the ground still reads, but no world has a face.

## The ground

All of it follows from `look.footing`. No code asks for the name of a planet.

- `src/view/traces.ts` decides who walked where, and how many walks can still be read (`printDays`). In snow deeper than 10 cm people share a trench. Where prints last for a very long time, walks cross the yard at every angle.
- `src/view/shaders/traces.ts` presses these walks, ruts, house drifts, scour, stones, and trodden ground into one height map: 26 m around the target house in fine steps, 180 m in coarse ones.
- `src/view/shaders/footing.ts` gives the material: ripples, clods, wind crust, powder, stones, standing liquid. `feelGround` changes color, normal, and openness. `feelLight` adds what tells materials apart by light: sheen of wet ground, glaze of crust, dust that is brightest away from the star, snow that glows at its edges, crystals.
- `alongCrests`: under a star lower than about 9 degrees, light touches only crests. Before this, gold light and blue shade mixed to gray on level snow.
- `mirroredSky` in `air.ts`: wet ground and water mirror the lit underside of clouds. Before, they mirrored a clear sky under a closed deck and turned gray.

What each ground should tell a foot: TRAPPIST-1e noon is damp soil that holds an edge, dusk is loose sand with ripples, night is a hard crust with bare frozen soil between. Titan is firm, wet, coarse grain with puddles. The Moon is flour that keeps every sole. Neral is powder up to the shin.

## The unseen

`otherChord` in `chord.ts` looks for the hue that lies farthest from star, night, and shade of the same hour. The gas of the air has a say through the color in which it glows. `src/view/shaders/unseen.ts` draws on a dark film of the same scene:

- Titan has no field. Its thick air stops the rays high up, so a wide blue shell glows above a dark, sheltered ground.
- The Moon has neither field nor air. The ground itself glows, and houses are dark shelters.
- TRAPPIST-1e and Neral have fields: a few lines that follow the dipole, and curtains at the latitude of the auroras.
- Warm rooms keep their own light in the town, so the place stays recognizable.

## Tried and dropped

- A shade pushed freely away from smog light gave candy purple on Titan.
- Cloud height from plain noise looked like cauliflower from orbit. Height now follows the cloud map, and noise acts only at borders.
- Ridged noise for the old lava plains looked like leather.
- Many field lines, dithered glow, and a bright flat rim turned the unseen into neon. Few lines and a thin rim are calmer.
- Darker wet soil, by one third more than now, made Titan better and TRAPPIST-1e gray.

## Weak spots

- `titan-town-noon` is nearly one color. Hours differ clearly on Titan, but noon has the least tension of all frames.
- `titan-space-dusk-unseen` is quiet to the point of empty.
- `neral-town-dusk` lies in long shadows, so little gold reaches the snow in front. The chord is there, the ground says less than in `neral-window-dusk`.
- `moon-window-noon`: some small stones look like pits, because their shadows are as large as they are.
- `trappist-1e-town-dusk` and `trappist-1e-town-noon`: ice and ponds are quiet shapes with little detail of their own.
- `trappist-1e-space-night`: at full size, clouds at the lit rim are slightly ragged.
- Prints and ruts are fine only in the yard of the target house. Others show coarse ones.
- The walls of all houses keep the same pale skin, so near the window most difference comes from light and ground.

## Practical notes

- Object and terrain shaders are at 16 textures. Pack new data into free channels: the trace map has yard height, quarter height, turned soil, worn paths.
- `src/view/objects/stains.ts` lifts single dark corners from the baked light of walls when a mesh loads. The better place for this is the tool that bakes them.
- In `tools/look/frames.ts` only the aim and lens of the `ACROSS` window changed.
- Speed was not measured on a real graphics card. The new costs are a second march through clouds from orbit and up to seven more height reads per light on ground within 60 m.
