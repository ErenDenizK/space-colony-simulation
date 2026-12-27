# 0053: A hand on the ground

- **Status:** proposed
- **Date:** 2026-12-26

## Context

The eye had one path, from orbit to a window and out to the star. Eren watched it and felt that fixed cameras were showing him something. He wants a simulation that works like a game: the visitor holds the camera, comes nearer and goes away from the whole system down to a small square, and sees the town at a slant, from any side.

## Decision

The free camera is the ordinary state, and the old path stays as a film. The first gesture takes the eye out of the film, where it is.

- **The size of the picture is what changes, not the distance.** A narrow lens stands three times farther away for the same picture. With the size as the measure, the lens can change on the way down and nobody feels a jerk.
- **The ground is held, not steered.** The eye turns around the middle of the planet together with the ground, so the point under the finger stays there exactly, in a street and on the globe. There are no poles at which a compass would whirl.
- **The slant follows the height.** Low in a street, 36 to 40 degrees over the town, and straight down on the globe. The visitor's own tilt is added.
- **Far out, one more turn.** Around the globe the eye rises over the plane of the orbits, and what it turns around goes from the world to its giant and its star. It depends on the size alone, so the way back is the same.
- **Flights rise.** Over a long way the eye goes up until it sees where it is going, after a published method (van Wijk and Nuij, 2003).
- **Film and hand melt into each other.** The camera finds the view that comes closest to the film and lets the rest of the difference fade in 0.9 seconds.

## Consequences

- Whatever the picture prepared for one path has to follow the eye now: shadows, the fine ground, footprints, people. [The handover page](../working/handover-eyes.md) lists what does and what does not yet.
- `view.position` means two things. It is kept because much of the page reads it.
- With two futures side by side, the way out into the system stays closed.
