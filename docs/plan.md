# Plan

One page: what stands, what comes next, and what could go wrong. The batch that this plan serves is [the working foundation](batches/01-foundation.md).

## What stands

- **Simulation core** (`src/core/colony`): 15 systems run in ten-day steps. Every event names its causes, stocks always equal the sum of what moved, and one seed gives one result.
- **Planets** (`src/core/planet`): 24 parameters and the air mix describe any planet. Four presets carry their sources. A generator draws consistent new ones.
- **Picture** (`src/view`): light, air, ground, and settlement follow from the parameters, with no code per planet.
- **Descent**: one number moves the eye from space to a lit window. One terrain mesh and fixed shadow maps leave nothing to switch on the way.
- **Page** (`src/app`): choose, imagine, or edit a planet, settle it, watch a hundred years pass, read why, and go down.

## What comes next

1. Reviews by fresh eyes of the simulation, the pictures, and the code.
2. Hundreds of planets with many colonies each. Trace absurd results to a rule and fix the rule.
3. Frame-by-frame recordings of the descent, with a count of jumps, cracks, and flicker.
4. Better pictures: the ground from orbit, clouds, Venus, and the evening light.
5. Comparison of results across Chromium, WebKit, and Firefox in CI.
6. Final objects from batch 1b, through the interface in `docs/objects.md`.

## Risks

- **No graphics card here.** Every picture comes from a software renderer. Whether the descent is smooth on a real machine is unknown.
- **One cause dominates.** Too many colonies end for lack of spare parts. Until that is balanced, different planets fail in too similar a way.
- **Sources.** Most measured values were read in search excerpts, not in the opened papers. They need a check by a person.
