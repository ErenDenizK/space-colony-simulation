# Brief: Space Colony Simulation

A parametric simulation of colonies that grow by themselves on very different worlds. Whoever starts a colony enters parameters, lets it live, comes back to it, and observes where it goes, how people hold on, or why it collapses. Half art, half engineering: the look must be truly striking, and the engineering must make it believable.

"Goal" and "Ways to use it" state what Eren wants. The rest is a proposal: if you find something better, change it and record why in `docs/decisions/`. The batches in `docs/batches/` say what is built now, and win where they disagree. [Batch 1](batches/01-foundation.md) turned this brief from a few handmade worlds into one parametric system.

## Goal

The project stands on two legs. The first is the surroundings: planets, weather, land, and what they ask of a town. The second is the people: a society that runs by itself, with characters, circles, politics, and justice, where many answer one event in different ways ([design](working/society.md)). Neither may become the backdrop of the other.

- Colonies grow steadily without a player managing them.
- Worlds differ for real: planets, moons, atmospheres, weather, surface conditions, and orbits. A settlement can be on the ground, below it, afloat in an atmosphere, or in orbit.
- Many parameters can be changed, and worlds can be generated procedurally, so that a visitor can run very different experiments.
- It is both a very good simulation and an astonishing thing to look at.
- The visitor is the one who does the experiment, not a player. They set the conditions, watch, step in if they want to, and come to understand why things happened. Nobody knows what comes, not even they.
- It simplifies, but it does not cheat. Rules decide what happens and never a script, and the page says openly what is simplified. Everything that one can look at or touch is made with care.

## Ways to use it

**Live with it.** The main way since 26 December 2026. A visitor founds a colony and calls it their own. It lives on by the real clock while they are away, at about one week an hour in the beginning, and faster once it is large and quiet. It can stay open in a small window beside other work, like an ant farm on the desk. Whoever comes back reads in a few lines what happened, looks at an important moment again as if a camera had kept it, or goes straight to now. The past never changes: stepping into it opens a second colony. [Decision 0063](decisions/0063-a-colony-that-lives-on.md) says how, and [five scenes](scenes.md) have to be worth looking at, each by its own measure.

**Watch together.** One shared colony lives at the pace of the real calendar: one real day is about one colony month. Its state is computed only from a start date and a seed, so everyone sees the same colony, with no server and no computer left on. It still loads quickly years later, from checkpoints that a scheduled job computes and publishes with the site.

**Experiment.** Choose a world or generate one, change its conditions and the colony's starting point, and run years in seconds. Then:

- **Fork** any moment: change one thing and watch both futures side by side.
- **Repeat** an experiment over hundreds of seeds and see the spread of outcomes, not one lucky run.
- **Share** it: a link contains the complete experiment and reproduces it exactly.

All of them use the same simulation core. A colony of one's own comes first now, the laboratory stays one key away, and the shared colony follows later.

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

**Each world must change how people live and what you see.** A new color on the same base does not count. This has to follow from the parameters: no world gets its own code, scene, or art direction. Real planets are presets, imagined ones are drawn at random, and every value can be edited. Worlds that force different answers:

| World | What it forces |
|---|---|
| Mars | The reference case: thin air, dust, ice, and a 26-month supply rhythm |
| The Moon's south pole | Two-week nights, ridges of near-constant light, ice in permanent shadow |
| Titan | Dense air and extreme cold: heat is the problem, not pressure; methane rain and rivers |
| Venus, about 50 km up | A floating settlement: near-Earth pressure, acid clouds, no ground |
| A starless planet | Heat from below and no light but the colony's own windows. Eren's favorite |
| Europa or Ceres | Life inside ice or a small body, very low gravity or hard radiation |
| A tidally locked planet | A settlement in the ring of permanent twilight, between fire and ice |
| An orbital station | Spin gravity, no local material, everything recycled |

The first presets are Mars for calibration, Venus at cloud height, TRAPPIST-1e, and a starless planet, next to any number of imagined ones.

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

- **People move at natural speed** while the calendar runs much faster than life. Sped up like the calendar, a walker would shoot across the screen. The scene shows typical work for that moment of the colony, not a replay of every step. Once days become too short for the eye, light follows a calmer clock of its own.
- It reads the core's documented output and never changes it.
- **Sky, light, air, ground, and weather are derived from the world's physical values** and then art-directed. A new world does not need a new renderer.
- **Structures are assembled from a kit** of parts with defined connections, materials, wear, night lighting, and levels of detail.
- **Scale is solved once.** Planet, region, and settlement are three linked frames of reference with a camera-relative origin and enough depth precision for all three. Terrain and structures refine as the camera approaches. The sun, the weather, and the time are the same at every height: a storm seen from orbit is the storm outside the window.
- The same descent must work for a floating settlement and for a station in orbit, where there is no ground to arrive at.
- Unknown content appears as a clear, plain stand-in and is reported. It never breaks the scene.
- Reference frames for fixed worlds, moments, and cameras are captured for every visual change, so quality cannot slip unnoticed.
- Frame-time and memory budgets are written down, and there are quality levels for weaker machines.

**Proof: the extension drill.** At the end of stages 2 and 3, a fresh agent that did not write the foundation adds one world, one structure, one event, and one new system, using only the documentation. Worlds, structures, and events must need no change to core code. A system must need only its own module and its registration. In stage 3 the additions must also look finished. Whatever gets in the way is fixed before work goes on.

Do not build the later features early. Build the places where they attach, and only as far as the drill requires. One thing cannot wait: the record. A picture can be added later, but a past that nobody wrote down is gone.

## Stages

This is a large project. Each stage ends with a review by Eren.

1. **Exploration.** Done: three sketches led to the [visual direction](visual-direction/README.md).
2. **Foundation.** One system for every planet: engine, generator, picture from parameters, descent, and many runs, in [batch 1](batches/01-foundation.md). Good objects come at the same time from [batch 1b](batches/01b-objects.md).
3. **Real objects.** The designed parts replace the stand-ins. It ends with the full extension drill.
4. **The laboratory.** Fork, repeat over many seeds, compare, and share.
5. **Growth loop.** One [scene](scenes.md) per round: write its measure, build, run, look at the image, have a fresh agent review it, and fix. Begin with a small step, and let the next one grow only if the result is worth it.

Stop the loop when two rounds in a row bring no visible gain.

## Definition of done

1. Tests show that the same experiment gives the same result, resources never appear from nothing, and colony years 1, 10, 30, and 300 compute on every preset. (The shared colony reaches year 300 after ten real years.)
   Results are identical in Chromium, WebKit, and Firefox.
2. Over hundreds of planets with many colonies each, colonies take clearly different paths, and the worlds have clearly different typical problems, structures, and failures.
3. Changing one important parameter changes the outcome in a direction that can be explained.
4. Someone who sees three worlds without labels can tell them apart by how the settlement is built.
5. The full descent and return runs without a visible jump, pop, or stall, in a recording made on every preset and on several imagined planets.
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
