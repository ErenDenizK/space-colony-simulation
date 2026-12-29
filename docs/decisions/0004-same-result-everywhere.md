# 0004: The same result everywhere

- **Status:** accepted
- **Date:** 2026-12-25

## Context

Chrome's and Safari's engines return slightly different values for sine, exponential, and logarithm. A colony amplifies the last digit into another history. With one sequence of random numbers, a small change also shifts all later luck, so a comparison of two runs shows noise.

## Decision

- The core uses its own functions (`src/core/math.ts`), built from `+`, `-`, `*`, `/`, and `Math.sqrt`. A lint rule bans the others.
- Random numbers are looked up with a key: seed, planet, purpose, and person, building, or date. Nothing draws them in sequence.
- The planet is part of the key. Without it, one seed gave every planet the same people, the same accidents, and the same election at home. An edited planet keeps its name in the key, so that "what if" compares the same people.
- `RULES_VERSION` rises whenever a rule changes a result.

## Consequences

- `tools/engines.ts` compares whole runs between Node and real browsers, and CI does so for Chromium, Firefox, and WebKit.
- A new system leaves the luck of the others alone.
- Old results do not survive a change of the rules. Links carry a version, so that the page can say so.
