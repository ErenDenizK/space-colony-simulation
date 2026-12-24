# Brief: Space Colony Simulation

Half art, half engineering: a simulation that grows by itself, steadily. The look comes first and must be truly striking; the engineering makes it believable. The details below are proposals. If you find something better, change it and record why in `docs/decisions/`.

## What to build

- A first module lands on an empty planet. The colony grows, shrinks, and abandons areas by its own decisions, from the balance of power, water, oxygen, food, material, and population. The visitor does not manage it; they watch, move closer, and look at its past.
- One real day is about one colony month. The state is computed only from the start date and a seed: the same moment gives the same colony on every device, with no server and no computer left on. It must still load in reasonable time a year later, for example through checkpoints.
- Ships arrive by real orbit and landing calculations. Resource calculations carry units, and invented values are labeled as invented.
- Events (a dust storm, the first greenhouse, a failure, an evacuation) emerge from the balance. They are not random text. A short log tells them in plain English.

## Look

Three-dimensional, in the browser. A living miniature from afar, a working place up close. Avoid dashboards, bright blue science-fiction screens, and template looks. It must stay readable as it grows, and day and night must differ clearly.

## Stages

Stop after each stage and wait for Eren.

1. **Exploration.** Three agents, without seeing each other's work, each build one real-time scene for one art direction. A fourth researches and writes the simulation core. See [art directions](art-directions.md). The lead reviews everything and brings Eren the images and a few questions at most.
2. **One slice.** A single area of the colony in the chosen direction at final quality: day, night, moving closer, one ship landing, and the real model running. Fitting details from the other directions are kept; the rest is recorded with reasons.
3. **Growth loop.** One subject per round: new structures, events, weather, sound, speed. Build, run, look at the image, have a fresh agent review it, fix, and open a pull request.

Stop when the definition of done is met, or when two rounds in a row bring no visible gain. The loop is not endless, and using up the allowance is not a goal.

## Definition of done

1. Tests show that the same seed and moment give the same result, that resources never appear from nothing, that days 1, 30, 365, and 3650 compute, and that colonies take different paths but rarely die in the first month.
2. Images of those days have been captured and reviewed critically.
3. Load time and frame time are measured. Without a graphics card in the cloud, the frame-time verdict is left to Eren's computer and the documentation says so.
4. The documents in `CONTRIBUTING.md` are complete and current.

## Constraints

- The simulation core is independent of rendering and has its own tests.
- Two agents never edit the same file. The lead integrates.
- Use only well-known npm packages. Set the build's `base` so it works under a GitHub Pages subpath. Pages goes live only after Eren approves it.
- The first pull request that adds a package also adds CI for type checking, linting, tests, and the build.

## Taste

- Elements share vertical and horizontal edges. One main action; the rest stays quiet. Nothing appears twice.
- Nothing vanishes and reappears: it slides, moves, or transforms.
- Simple does not mean cheap. Glass effects are not a default. A reference is a clue, not something to copy.
- Nothing is on screen just to fill it.
