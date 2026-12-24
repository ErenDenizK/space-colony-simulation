# Brief: Space Colony Simulation

A simulation of colonies that grow by themselves on very different worlds, and a laboratory for experimenting with them. Half art, half engineering: the look must be truly striking, and the engineering must make it believable.

"Goal" and "Two ways to use it" state what Eren wants. The rest is a proposal: if you find something better, change it and record why in `docs/decisions/`.

## Goal

- Colonies grow steadily without a player managing them.
- Worlds differ for real: planets, moons, atmospheres, weather, surface conditions, and orbits. A settlement can be on the ground, below it, afloat in an atmosphere, or in orbit.
- Many parameters can be changed, and worlds can be generated procedurally, so that a visitor can run very different experiments.
- It is both a very good simulation and an astonishing thing to look at.

## Two ways to use it

**Watch.** One shared colony lives at the pace of the real calendar: one real day is about one colony month. Its state is computed only from a start date and a seed, so everyone sees the same colony, with no server and no computer left on. It still loads quickly a year later, for example through checkpoints.

**Experiment.** Choose a world or generate one, change its conditions and the colony's starting point, and run years in seconds. Then:

- **Fork** any moment: change one thing and watch both futures side by side.
- **Repeat** an experiment over hundreds of seeds and see the spread of outcomes, not one lucky run.
- **Share** it: a link contains the complete experiment and reproduces it exactly.

Both use the same simulation core.

## Worlds

A world is data, not code. Adding one must not require changes to the core.

| Family | Parameters |
|---|---|
| Star | Type, brightness, flares |
| Orbit | Distance, eccentricity, axial tilt, day length, tidal locking, moons, resonance |
| Body | Radius, mass, gravity, internal heat, seismic activity, magnetic field |
| Atmosphere | Pressure, composition, temperature, wind, dust, clouds, precipitation |
| Surface | Terrain, ice, regolith, minerals, liquids, caves and lava tubes |
| Access | Supply route, transfer time, launch windows, landing cost |
| Colony | Crew, first cargo, technology, supply rhythm, caution or ambition, redundancy |

Derived values are computed, never entered: gravity from mass and radius, sunlight from the star and distance, radiation from shielding, landing cost from gravity and air. The generator rejects or explains physically impossible combinations.

**Each world must change how people live and what you see.** A new color on the same base does not count. Candidate worlds that force different answers:

| World | What it forces |
|---|---|
| Mars | The reference case: thin air, dust, ice, and a 26-month supply rhythm |
| The Moon's south pole | Two-week nights, ridges of near-constant light, ice in permanent shadow |
| Titan | Dense air and extreme cold: heat is the problem, not pressure; methane rain and rivers |
| Venus, about 50 km up | A floating settlement: near-Earth pressure, acid clouds, no ground |
| Europa or Ceres | Life inside ice or a small body, very low gravity or hard radiation |
| A tidally locked planet | A settlement in the ring of permanent twilight, between fire and ice |
| An orbital station | Spin gravity, no local material, everything recycled |

Start with **three worlds that differ as much as possible**: Mars, Venus or Titan, and one generated world. Three deep worlds are worth more than twelve shallow ones.

## The colony

- It decides for itself what to build, repair, ration, or abandon, from the balance of power, heat, water, oxygen, food, material, spare parts, labor, and morale.
- Needs come from the world, and structures from needs. The same rules must produce buried tunnels on one world and floating platforms on another.
- Events emerge from state: a dust storm starves the panels, a missed launch window empties the spares, a flare sends everyone below. A short log tells them in plain English, with causes: the visitor can always ask why something happened.
- Growth is not guaranteed. Decline and evacuation are honest results.

## Scientific standard

- Every quantity carries a unit. Every number is marked as sourced, derived, or assumed, with links for sourced ones.
- Check the core against known results: surface gravity and escape velocity, equilibrium temperatures, the Earth-Mars launch interval of about 26 months, and Hohmann transfer times.
- State what the model leaves out. A plausible picture must not hide an unknown.

## Look

Three-dimensional, in the browser. A living miniature from afar, a working place up close. Each world has its own light, air, and materials. Avoid dashboards, bright blue science-fiction screens, and template looks. It must stay readable as it grows, and day and night must differ clearly.

Experiment controls stay quiet until needed. Show a parameter only if it changes a decision or the picture. Offer a few meaningful choices first and the full set on request.

## Architecture

- **Core:** deterministic, with units, no rendering code, runs in a worker and headless in tests.
- **World definitions:** versioned, validated data files; the generator emits the same format.
- **Experiment definition:** world, colony, seed, duration, and changes over time in one small document; this is what a link stores. Old links keep working or say clearly why they do not.
- **View:** reads the core's documented output and never changes it. Structures are assembled from parts that fit the world.

Settle these formats in stage 1, before anything is built on them.

## Stages

This is a large project. Stop after each stage and wait for Eren.

1. **Exploration.** Three agents, without seeing each other's work, each build one real-time scene for one art direction. A fourth builds the first simulation core and world format, and runs the three starting worlds without graphics. See [art directions](art-directions.md). The lead reviews everything and brings Eren the images, how the worlds differed, and a few questions at most.
2. **One world, one slice.** One area of the Mars colony in the chosen direction at final quality: day, night, moving closer, one ship landing, and the real core running.
3. **A second world.** The one least like Mars, at the same quality. This proves the approach is general. If it needs special cases in the core, fix the design before going on.
4. **The laboratory.** Change parameters, generate a world, fork, repeat over many seeds, compare, and share.
5. **Growth loop.** One subject per round: worlds, structures, events, weather, orbits, sound, speed. Build, run, look at the image, have a fresh agent review it, fix, and open a pull request.

Stop the loop when two rounds in a row bring no visible gain. Using up the allowance is not a goal.

## Definition of done

1. Tests show that the same experiment gives the same result, resources never appear from nothing, and days 1, 30, 365, and 3650 compute on every world.
2. Over at least 200 seeds per world, colonies take clearly different paths, and the worlds have clearly different typical problems, structures, and failures.
3. Changing one important parameter changes the outcome in a direction that can be explained.
4. Someone who sees three worlds without labels can tell them apart by how the settlement is built.
5. Load time, frame time, and the time for ten simulated years are measured. Without a graphics card in the cloud, the frame-time verdict is left to Eren's computer and the documentation says so.
6. The documents in `CONTRIBUTING.md` are complete and current.

## Constraints

- Two agents never edit the same file. The lead integrates.
- Use only well-known npm packages. Set the build's `base` so it works under a GitHub Pages subpath. Pages goes live only after Eren approves it.
- The first pull request that adds a package also adds CI for type checking, linting, tests, and the build.

## Taste

- Elements share vertical and horizontal edges. One main action; the rest stays quiet. Nothing appears twice.
- Nothing vanishes and reappears: it slides, moves, or transforms.
- Simple does not mean cheap. Glass effects are not a default. A reference is a clue, not something to copy.
- Nothing is on screen just to fill it.
