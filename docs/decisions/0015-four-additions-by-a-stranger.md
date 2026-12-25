# 0015: Four additions by a stranger

- **Status:** accepted
- **Date:** 2026-12-25

## Context

The [brief](../brief.md) asks for a proof: somebody who did not write any of this adds one world, one structure, one event, and one system with the documents as the only guide, and writes down where the documents fail. This is that run. The diary is in [`drill.md`](../../drill.md) at the root of the worktree; it is the result that matters, and this record only holds the choices behind the four additions.

The additions were made with the documents first and the code only where a document ran out, which is most of the time. Everything here was run; what was not run is named in the diary.

## Decision

- **The Moon's south pole** is a preset in `src/core/planet/presets.ts`. Measured where a source could be reached, derived where the model's quantities do not fit the measurement, and chosen otherwise. The first ship carries 28 people and 100 tonnes, which is where the world stops being hopeless: with 20 people and one lander all eight seeds go home within 18 years. The model cannot give the place what makes it real, a ridge that is lit nine days in ten, so the preset is harder than the Moon.
- **A common hall** is a structure kind. A town of 40 asks for one room that holds 120 people, behind every machine and every bed, and only where the nitrogen covers another 1,400 cubic meters. While the halls can gather the whole town, the mood at rest is 0.05 higher and grief counts for three quarters. The log says when the town first fits under one roof and when it no longer does. In the picture it borrows the school's design: it is a second school in the town, which is the weakest part of this work. A design of its own belongs under `buildings/common-hall/`.
- **A water main freezes and bursts** in `environment.ts`, on the ground, below freezing, when the pump is down or the trace heating went off with the rest of life support. It takes the plant with it and part of the tanks. After the second burst the council digs the main in below the frost. There is no file of event rules to put this in; it is code in the system that owns the weather.
- **Dust in the lungs** is `systems/dust.ts` and one line in `SYSTEMS`. Whoever works outside carries it in, sharp dust cuts four times as deep as dust that wind or water has rounded, the lung stops clearing what it can no longer lift, and the load of a working life takes people off the work outside. It also needs `Person.dustMilligrams` in `types.ts` and a line in `population.ts`.

## Consequences

- `RULES_VERSION` rises to 13. Results change on every world: morale, a new structure that eats nitrogen and material, a new way to lose water and a water plant, and health that falls with the dust.
- Measured over 8 seeds a preset, 100 years: Mars went from 4 colonies alive to 6 and the starless planet from 5 to 4 with the hall alone. That is noise in both directions; what the hall does is lower the number of towns that vote to go home.
- The dust is felt where the ground is dry and the gravity is low: after 70 years at the Moon's south pole people give up work outside, and on TRAPPIST-1e and above Venus nothing happens at all.
- Four of the five promises in the brief did not hold. The diary lists them with file and line.
