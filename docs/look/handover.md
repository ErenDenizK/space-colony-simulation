# Handover: the look that the owner chose

For whoever joins this branch into the main line. It says which part of the code carries what he
loved, what breaks it, and what is unfinished. His words are in [choice.md](choice.md), the draft of
the principles in [README.md](README.md).

The branch holds the main line up to `cdbe716`. Left in each pair is the frame that he saw, right the
same frame now. Worlds and towns differ because the simulation went on.

![Five frames, before and after the merge](merged.jpg)

## What he loved, and what carries it

| He said | It comes from | It is lost when |
| --- | --- | --- |
| Haze sets things apart, adds depth, and lets light from the left strike the houses | `throughLow` in `shaders/passes.ts`, fed by `lowHaze` in `look.ts`. Its shadows come from `nearShadow`, so houses cut shafts out of it | it becomes an even gray film, or no longer reads the shadow map |
| The glow, the bright side | The strong forward scattering in `lowHaze` (`forward` 0.72 to 0.8), and `lowStar` in `Stage.adapt`, which closes the eye a little before a low star | the lens turns away from the star: with the star behind the eye, the same haze is dull |
| Lights in the houses stand out because everything around them is darker | `key` and `uWindowLight` in `Stage.adapt`. Lamps are set against the adapted eye, so they keep their brightness while the rest sinks | the surroundings are raised. Making the lamp brighter does not bring it back |
| The ground at the night window | `grazed` in `shaders/floor.ts`: ridges and prints hold back low light. Then `answered` in `shaders/terrain.ts`: snow, dust, crust, and water each send light back in their own way | normals alone shade the ground, or the height map is blurred. **The shade between the ridges is the texture, not the color** |
| The light that spreads from the window over the ground | `Skin.lamp`, the same grazing for the lamp, and `shaftOfWindow` in the air | the lamp lights the ground without `grazed` |
| Prints | `floor.ts`. They press into the height map, so they catch light like everything else | they are painted on as a dark color |
| The weight of Titan | Smog from the simulation, `forAir` in `world.ts`, and more contrast in thick smog in `Stage.adapt` | the eye gets used to the orange and turns it gray |
| Clouds in layers | The clouds of `shaders/passes.ts`, `veilLight` (ice far above), and `shellLight` (sheets of haze) | all layers get the same color of light |
| Colors that differ from world to world | `ADAPTATION` in `world.ts`, now 0.24. The main line had 0.68, which takes away two thirds of a star's tint | it goes back up |

## Which ground stays

Decision 0023 already splits it well, and this branch agrees: form from `settling.ts`, skin from
`floor.ts`. `drifts.ts` may go. Two things to watch:

- `grazed` marches over the skin alone. A drift of the form has to shade through the shadow map or
  the slope, or it will look laid on.
- Snow gathers in tongues that lie with the wind and in the lee. Sown evenly it looked like confetti,
  and he saw that.

The strictest program declares 16 images, which is the limit. A new one has to replace an old one.

## What changed in this merge

- Smog has one owner, the simulation. The look no longer adds its own.
- From orbit, the eye no longer adapts to the light below the air. That had turned Titan gray.
- `frames.ts` uses the preset of Titan. For Neral it keeps the sea at 0.527, the size it had when he saw it.

## Unfinished or unsolved

- **Full daylight is the weak place.** See the draw in [README.md](README.md).
- **The Moon.** None of the three was good. It waits for craters with real depth. Then compare the
  present light with real darkness, from the same camera.
- **Icy worlds from orbit** (07 in the draw): an even gray ball with cut-out islands.
- **Black dots at the edge of the ice** in the first TRAPPIST-1e frame. The cause was never found.
  Boulders and the mirror are ruled out. The new coast does not show them, which proves nothing.
- **The eye for the unseen** is not part of the look yet, because the owner has not seen its new
  version. It lies at `eef2385`, merged into this branch without its files. See below.
- **Nothing ran on a real graphics card.** Every picture comes from a software renderer. Speed,
  shimmer in motion, and phones are untested.

## Why the pictures of the object set work

Parts of that stage were taken away one at a time. Three carry it: the **paint** (pale skin, dark
frame, one accent), a **low light from the side** about four times as strong as the light that fills
the shade, and a **quiet sky and distance** in middle tones. Bloom, bounced light, soft edges of
shadows, and dark seams at the foot hardly mattered there. One helper judged this alone.

## The eye for the unseen, at `eef2385`

![Four worlds, each from space and from the town, seen and unseen](unseen.jpg)

Violet comes from outside and does harm. Teal is what holds it off, whether air or a magnetic field.
How many rays get through, and how far off the field holds the wind of the star, come from the values
of the world. The number, length, and width of the lines are chosen for the eye.

A fresh agent looked at the pictures without any explanation. It is a model that plays a visitor, not
a real one.

- **It understood** that violet arrives and green stops it, and that this ends differently: on the
  ground of the Moon, high in the air of Titan and Neral, and turned aside at TRAPPIST-1e. It could
  say where people are safe.
- **It did not understand** what the violet is, where it comes from, or that no eye would see it.
- **It named one drawing fault**, a dark cut through TRAPPIST-1e. That is fixed since. Nobody new has
  looked again.

Before it can go into the page: only `src/view/town.ts` conflicts with the main line. The lines are
built anew whenever the star moves, about 0.1 s here, so it would stutter. It uses 16 textures, which
leaves none to spare.
