# 0014: A sea made by the wind

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The sea was a flat color with a mirrored sky, and it looked matte from every height. At night it was brighter than the land. A visitor should believe that a town stands beside real water, and the look has to follow from the planet.

## Decision

- **Causes first.** `src/core/planet/waves.ts` gives height, length, and period of the waves from wind, gravity, air density, and open water. The picture reads them, and the simulation can too.
- **Ten long waves, and a texture for all others.** The long waves lift the mesh near the settlement. The shader and `swellAt` add them up with the same formula, so something that floats can ride them. Shorter waves are one small texture, laid down four times, that only bends the light. Between 120 and 420 m from the eye, the same texture takes over from the long waves, because ten waves cross in a pattern that shows from above.
- **What is too small to see becomes roughness.** Every wave fades as it gets smaller than a pixel, and its slope goes into the width of the glitter. The sea is therefore as bright from orbit as from a boat, and nothing flickers.
- **Lengths stay, heights change.** Each planet has one fixed set of wavelengths, from the longest wave of its storms to the shortest of its calm days. A storm changes only their heights. Otherwise a slow change of the wind would make distant waves race.
- **Up to 24 lamps lie on the water.** The town groups its windows by distance from the shore. Each group is a small light over rough water, by the same formula as the star.
- **Lamps are brighter on the water than the window that casts them.** The picture shows the night far brighter than it is against a lamp. Without a gain, the paths would drown in that night. It is off by day.
- **Seas of methane.** Where methane is liquid and the air holds enough of it, the basins fill with it. Until now such a planet had bare ground there. A sea of acid is not possible: a sea needs less than 390 K, and our acid clouds need more than 450 K.
- **The shader for the sea is a build of its own.** Planets without a sea do not carry it. Since 2026-12-26 a planet with a sea has several, see below.

### At the shore

Until now, the long waves faded out where the water got shallow, and lines of noise stood for the surf. The sea was flat where it should stand up. Now one train of waves takes over there.

- **Waves arrive.** On the map around the town, `src/view/shore.ts` works out when a wave from the open sea reaches each place, at the speed that the depth allows. Crests are lines of equal time. So they bend toward the coast, and only a little of them gets behind a headland. The map gives them to the shaders in two free channels of a texture that was there already.
- **Every wave is one.** Waves have numbers, and each number has a height, so some of them come in sets of large ones. A wave gets slower, shorter, and higher where it gets shallow, and breaks at 0.8 of the depth. Then it rolls on as a white wall, climbs the beach, and drains. Weak gravity makes all of that slow and tall.
- **The sea changes the ground through one function.** `wash` soaks it, sorts it, and never paints a third kind of sand. Pebbles lie where waves break and where the last storm turned, dark grains where single waves did, and a step where the storm has cut the beach. The film that a wave leaves is a mirror until it has drained.
- **Without waves, other causes show.** A calm sea leaves a wet rim and pale lines from higher levels. A frozen one gets an ice foot, a crack that opens and closes, and heaps of slabs where the ice runs aground. Methane hardly foams, and its shore is dark.
- **Triangles are small only in the surf.** The front of a breaker is a meter or two wide. The mesh around the town cuts its triangles in half there, and nowhere else.
- **Spray is a cloud of soft, flat pieces, and its places are fixed.** The vertex shader works out alone when a wave breaks at each of them, or at one of the twelve stones that look largest. The program sends nothing per frame but the wind and those stones.
- **A storm does not reach a floor.** Each corner of a building lies at least 0.5 m above the highest climb of the worst storm by the law, or of the ice where the sea is frozen. Before that, people looked only at the middle of a place, and greenhouses hung down the beach into the water. Where no such place is left, a wet one is still taken, so no building is missing.

### What a pixel of the sea may cost

On 2026-12-26, a picture with a sea took 168 ms on an M1 Pro, and 44 without the ground and the water. One program could draw everything from a dune to the deep, and each pixel paid for all of it.

- **Each kind of place has a program of its own.** `open-sea.ts` sorts the triangles when the world is built: dry land that no wave reaches, the shore, water whose bed nobody sees, and water that is too deep for any storm to feel the ground. The borders follow from the worst storm of each world: dry land begins 15 cm above the highest water, foam, or line of pebbles that it leaves. Until 2026-12-28, no border was lower than 4.1 m, and beside a quiet sea a whole town was drawn as shore. Farther than 1.2 km from the town, that is still the rule. All of them share their corners, so no gap opens. The finer mesh around the eye is sorted the same way, in tiles.
- **What is large is worked out at the corners.** On open water, the light of the day and the gusts change over hundreds of meters. They are read inside of each triangle (`centroid`), because light that is continued beyond an edge can fall below zero.
- **Water mirrors the sky from a table.** The sum along a mirrored ray depends on three numbers. The table is drawn anew only when the air changes. Clouds are still read at each pixel.

## Consequences

- The heights of the waves are the planet's own, although the picture's planet is small. A swell looks as large beside a house as it would there.
- What floats fits the drawn water within about 120 m of the eye, and in the surf within 480 m of the middle of the town. Farther away, its height is right, but the light on the waves around it no longer belongs to them.
- On a software renderer, a planet without a sea costs the same as before, to the pixel and within the noise of the clock. A picture with a sea took up to a third more time, and one of nothing but sea up to three quarters more. Nobody has measured it on a graphics card yet.
- Two formulas have to stay the same in TypeScript and in the shader. A test runs the text of the shader as JavaScript and compares them.
- Waves come from one direction and do not cross, and none is thrown back by a cliff. There are no tides and no currents along the shore.
- The water of a storm climbs at most 1.7 m above the still sea. By the law it would climb higher in some worlds and stand in the houses.
- Outside of the map, 600 m from the middle, waves arrive as they do over the same depth inside of it. From the hill and from space, that is hard to tell apart.
- Water near the settlement moves, so the page keeps drawing there. It stands still for visitors who ask for less motion, and from high above.
- Waves do not touch the simulation yet. `RULES_VERSION` stays.
