# Brief: Space Colony Simulation

A simulation of colonies that grow by themselves on very different worlds, and a laboratory for experimenting with them. Half art, half engineering: the look must be truly striking, and the engineering must make it believable.

"Goal" and "Two ways to use it" state what Eren wants. The rest is a proposal: if you find something better, change it and record why in `docs/decisions/`.

## Goal

- Colonies grow steadily without a player managing them.
- Worlds differ for real: planets, moons, atmospheres, weather, surface conditions, and orbits. A settlement can be on the ground, below it, afloat in an atmosphere, or in orbit.
- Many parameters can be changed, and worlds can be generated procedurally, so that a visitor can run very different experiments.
- It is both a very good simulation and an astonishing thing to look at.

## Two ways to use it

**Watch.** One shared colony lives at the pace of the real calendar: one real day is about one colony month. Its state is computed only from a start date and a seed, so everyone sees the same colony, with no server and no computer left on. It still loads quickly years later, from checkpoints that a scheduled job computes and publishes with the site.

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

Start with **three worlds that differ as much as possible**: Mars, Venus or Titan, and one generated world. Three deep worlds are worth more than twelve shallow ones. A named world gets its own art direction. A generated world is assembled from the same parts and will look good but less singular; do not promise otherwise.

## The colony

- It decides for itself what to build, repair, ration, or abandon, from the balance of power, heat, water, oxygen, food, material, spare parts, labor, and morale.
- Needs come from the world, and structures from needs. The same rules must produce buried tunnels on one world and floating platforms on another.
- Events emerge from state: a dust storm starves the panels, a missed launch window empties the spares, a flare sends everyone below. A short log tells them in plain English, with causes: the visitor can always ask why something happened.
- Growth is not guaranteed. Decline and evacuation are honest results.

## Scientific standard

- Every quantity carries a unit. Every number is marked as sourced, derived, or assumed, with links for sourced ones.
- Check the core against known results: surface gravity and escape velocity, equilibrium temperatures, the Earth-Mars launch interval of about 26 months, and Hohmann transfer times.
- Study existing models before writing one, such as [SIMOC](https://github.com/overthesun/simoc), the [Mars Simulation Project](https://mars-sim.github.io), and the [2023 minimum-population study](https://arxiv.org/abs/2308.05916). Check licenses before reusing anything.
- State what the model leaves out. A plausible picture must not hide an unknown.

## Look

Three-dimensional, in the browser. A living miniature from afar, a working place up close. Each world has its own light, air, and materials. Avoid dashboards, bright blue science-fiction screens, and template looks. It must stay readable as it grows, and day and night must differ clearly.

Experiment controls stay quiet until needed. Show a parameter only if it changes a decision or the picture. Offer a few meaningful choices first and the full set on request.

## Foundations

Eren approved these six decisions. They shape the core, so they hold from the first version even where the feature itself comes later.

1. **The planet can change.** Air, temperature, and water are state, not constants, so a colony can alter its world.
2. **People are individuals** with a name, an occupation, an age, and health. A very large population is computed as groups, without breaking totals.
3. **More than one settlement is possible.** The first version has one; trade, migration, and breakaway colonies can follow.
4. **Experiments accept interventions:** send a ship, start a storm, break a machine. Each is a dated entry in the experiment, so it replays exactly. Nobody can intervene in the shared colony.
5. **Technology is present-day or near-future.** No teleportation and no artificial gravity except by spinning.
6. **The descent is seamless.** One continuous move leads from the whole planet in space, through its air, to the settlement, and up to a single lit window, and back out again. No cut, no loading screen, no fade to hide a change.

## Built to grow

New worlds, structures, vehicles, illnesses, politics, impacts, and views will keep arriving. The foundation must take them without being rewritten.

**Simulation**

- **Core:** deterministic, with units and no rendering code. It runs in a worker and headless in tests.
- **The same result in every browser.** JavaScript engines may approximate `Math.sin`, `Math.exp`, `Math.log`, and similar functions differently; Chrome's and Safari's engines did in a check on 2026-12-25. The core therefore uses its own versions, built only from `+`, `-`, `*`, `/`, and `Math.sqrt`. A lint rule bans the others in the core, and CI compares results across Chromium, WebKit, and Firefox.
- **The shared colony's past is frozen.** A new release must not rewrite what visitors already saw. New rules take effect from a stated colony date, and checkpoints record the rule version.
- **Systems** such as power, air, health, and trade are separate modules. Each declares what it reads, writes, and conserves. They run in a fixed order and share state only through that contract.
- **Content is data.** Worlds, structures, technologies, and event rules are versioned, validated files. The generator emits the same format.
- **Every event records its causes,** from the first version. A report can then explain why a colony failed.
- **Experiments are small documents:** world, colony, seed, duration, interventions. A link stores one. Old links keep working or say clearly why they do not.
- **Random numbers are separated by system,** so a new system does not silently change every old result.

**View**

- **Two clocks.** The calendar runs about 30 times faster than life, so a day on Mars passes in about 49 minutes, on Titan in about 12.6 hours, and at the Moon's pole in about 23 hours. People, vehicles, and machines move at natural speed; sped up 30 times, a walker would cross the screen at 30 m/s. The scene shows typical work for that moment of the colony, not a replay of every step.
- It reads the core's documented output and never changes it.
- **Sky, light, air, ground, and weather are derived from the world's physical values** and then art-directed. A new world does not need a new renderer.
- **Structures are assembled from a kit** of parts with defined connections, materials, wear, night lighting, and levels of detail.
- **Scale is solved once.** Planet, region, and settlement are three linked frames of reference with a camera-relative origin and enough depth precision for all three. Terrain and structures refine as the camera approaches. The sun, the weather, and the time are the same at every height: a storm seen from orbit is the storm outside the window.
- The same descent must work for a floating settlement and for a station in orbit, where there is no ground to arrive at.
- Unknown content appears as a clear, plain stand-in and is reported. It never breaks the scene.
- Reference frames for fixed worlds, moments, and cameras are captured for every visual change, so quality cannot slip unnoticed.
- Frame-time and memory budgets are written down, and there are quality levels for weaker machines.

**Proof: the extension drill.** At the end of stages 1 and 3, a fresh agent that did not write the foundation adds one world, one structure, one event, and one new system, using only the documentation. Worlds, structures, and events must need no change to core code. A system must need only its own module and its registration. In stage 3 the additions must also look finished. Whatever gets in the way is fixed before work goes on.

Do not build the later features early. Build the places where they attach, and only as far as the drill requires.

## Stages

This is a large project. Stop after each stage and wait for Eren.

1. **Exploration.** Three agents, without seeing each other's work, each build one real-time scene for one art direction. A fourth builds the first simulation core and world format, and runs the three starting worlds without graphics. It ends with the simulation half of the extension drill. A fifth proves the seamless descent with plain materials on `spike/descent`. See [art directions](art-directions.md). The lead reviews everything and brings Eren the images, how the worlds differed, and a few questions at most.
2. **One world, one slice.** One area of the Mars colony in the chosen direction at final quality: day, night, the seamless descent from space to a window, one ship landing, and the real core running.
3. **A second world.** The one least like Mars, at the same quality. This proves the approach is general. It ends with the full extension drill. If it needs special cases in the core, fix the design before going on.
4. **The laboratory.** Change parameters, generate a world, fork, repeat over many seeds, compare, and share.
5. **Growth loop.** One subject per round: worlds, structures, events, weather, orbits, sound, speed. Build, run, look at the image, have a fresh agent review it, fix, and open a pull request.

Stop the loop when two rounds in a row bring no visible gain. Using up the allowance is not a goal.

## Definition of done

1. Tests show that the same experiment gives the same result, resources never appear from nothing, and colony years 1, 10, 30, and 300 compute on every world. (The shared colony reaches year 300 after ten real years.)
   Results are identical in Chromium, WebKit, and Firefox.
2. Over at least 200 seeds per world, colonies take clearly different paths, and the worlds have clearly different typical problems, structures, and failures.
3. Changing one important parameter changes the outcome in a direction that can be explained.
4. Someone who sees three worlds without labels can tell them apart by how the settlement is built.
5. The full descent and return runs without a visible jump, pop, or stall, in a recording made on every starting world.
6. Load time, frame time, and the time for ten simulated years are measured. Without a graphics card in the cloud, the frame-time verdict is left to Eren's computer and the documentation says so.
7. The extension drill passes for the simulation and the view.
8. The documents in `CONTRIBUTING.md` are complete and current.

## Constraints

- Two agents never edit the same file. The lead integrates.
- Use only well-known npm packages. Set the build's `base` so it works under a GitHub Pages subpath. Pages goes live only after Eren approves it.
- The first pull request that adds a package also adds CI for type checking, linting, tests, and the build.

## Taste

- Elements share vertical and horizontal edges. One main action; the rest stays quiet. Nothing appears twice.
- Nothing vanishes and reappears: it slides, moves, or transforms.
- Simple does not mean cheap. Glass effects are not a default. A reference is a clue, not something to copy.
- Nothing is on screen just to fill it.
