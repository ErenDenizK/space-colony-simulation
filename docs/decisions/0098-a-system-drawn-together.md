# 0098: A system is drawn together around its planet

- **Status:** accepted for the trial on `claude/night-system`, and Eren has not seen it
- **Date:** 2027-01-02
- **Changes:** the way outward, which kept every distance true ([architecture](../architecture.md#the-picture))

## Context

From outside, a system was a bright point, a dim point, and two thin lines on black. Every distance was true, and that was the fault: between a star and its planet lie about 10,000 widths of the planet. Nobody could see a day, a shadow, or a reason in it. [Scene 5](../scenes.md#5-the-planet-in-its-system) asks that one look explains how long a day is, where the cold comes from, and what would change closer to the star.

## Decision

**The planet keeps its size, and everything else comes nearer while the eye leaves.** `drawnTogether` in `src/view/system.ts` moves the star, the orbits, and a giant by one rule for all systems. Directions stay true, farther stays farther, and a star that looks large from its planet is large in the picture. The page says that distances are drawn together.

**The eye hangs in the frame of the orbits, not of the town** (`src/view/closer.ts`). So the light stays where it is, and the world turns under it. A day there takes 0.8 seconds for each of its hours, between 7 and 150 seconds in all.

**What causes a day is drawn where it happens** (`src/view/causes.ts`, one program):

| Cause | What one sees |
|---|---|
| A world that turns | The way of the town around the axis, gold by day and blue by night, with a stroke for every hour of ours, or for every day of ours where the day is long |
| A world that never turns | The same world at eight places of its orbit. The town on it always has the star at the same side |
| A moon | The same around the giant, fading with the time that has passed, and the part of the way that lies in its shadow |
| Night | The shadow of every ball in the dust between the planets |
| Cold | Light in that dust, which falls with the square of the distance, and a belt where a sea would stay open |
| No star | None of this. Only the disc of the galaxy lights the world |

The belt comes from the climate of the colony itself (`src/core/planet/thaw.ts`), with the air that this world has. So it is not the usual habitable zone, and a world with hardly any air has none.

**Before a landing, the planet can be pulled** toward its star or away (`src/app/edges/outside.ts`). The numbers and the sentence for the people come from the core while the hand moves. The land is made anew when it lets go.

## What was measured

The goal was written down first: on six worlds, judges who know nothing of the work take the new view in at least 10 of 12 pairs, and say from the picture alone why the day is as long as it is on at least 4 of 6. The judges were models, and all pictures were drawn without a graphics card.

- **12 of 12** for the new view, from two judges who saw the pairs in opposite order.
- **The cause of the day on 6 of 6,** read by a third one from pictures without any words. Its length in hours could be read only on Mars, by counting the strokes. Elsewhere the words say it.
- Both judges took the smaller pictures of a moon for other moons. They fade with time since then, and the nearest one is named. Nobody has judged that again.

Pictures: [the moon of a giant](../look/system-maren.jpg), [a world that never turns](../look/system-trappist-1e.jpg), [no star](../look/system-starless.jpg).

## What was weighed

- **True distances with larger dots.** Honest, and it was what stood there. A dot has no day and no night.
- **A drawing beside the picture.** It would explain as well, and nobody would want to stay in it.
- **A model of its own for this view.** It would need a cut, and would show a planet that is not the one below.

## What it costs, and what is open

- The eye in this view belongs to the film. A hand turns it around the world, and a wheel leads in and out. The free camera no longer reaches the system by itself.
- The dust is far denser than around our Sun, and the other worlds are nearer and larger than they are.
- The orbit is a circle in the picture, as it was, also where the world has an oval one.
- While a hand pulls, the face of the planet stays as it was. Ice and clouds follow when it lets go.
- On a phone held upright, the pane covers the star while one pulls the planet toward it.
- What a frame costs on a real card is not measured. The program works on the whole picture, with at most 10 balls, 9 orbits, and 8 smaller worlds for each pixel.
- Only `?ui=edges` has the words beside things and the orbit to pull. The other face shows the picture with its names.
