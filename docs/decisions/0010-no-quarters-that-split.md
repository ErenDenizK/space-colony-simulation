# 0010: No quarters that split

- **Status:** proposed
- **Date:** 2026-12-25

## Context

Whatever a town of a thousand lacks, everybody lacks it alike. Real towns share by a queue, and somebody always stands at its end. The plan was a quarter that goes short again and again, complains, shuts its gate, and leaves its houses dark. What is left on both sides might be too small to live.

## What was built

Thirty houses were a quarter. Warmth, food, care for houses, and the gate that is locked in a plague were dealt out by a queue: the leader's quarter first, then the oldest. A quarter remembered what it lacked beyond the mean. It complained in the log, then kept 40% of its work for itself, and then went home by ship or moved away with its share of all stores and machines. Lots drawn by the council were the way back. Commit `f33ba87` holds all of it, with its tests.

## What the trials showed

The same 168 runs with the same luck, 28 worlds with crews of 200 and 300:

| Version | Large towns that ended | Towns with a shut gate | Towns that split | Endings with a quarter on their trail |
|---|---|---|---|---|
| Without quarters | 59 | 0 | 0 | 0 |
| As built | 59 | 23 | 1 | 1 |
| Gates and splits made far more common | 61 | 51 | 14 | 2 |

In the last version, 58 of the 61 towns also ended without quarters, and 13 of the 14 that split were alive after 100 years.

The reason lies in the model. A quarter that leaves takes its mouths and its machines along in the same proportion, and size alone hardly decides who lives: of colonies that landed with 80 people, half end, and of those with 300, two in five. A split would have to be made deadly by hand, and then the surprise would be invented.

## Decision

Quarters are left out completely. Their complaints were good to read, but they stood beside every ending and explained none.

## What stays from the work

- Causes that weigh how long a trouble lasted, and trails that say it.
- Great crop failures that take less and last longer, so that hunger comes with a warning.

## When to try again

If work, stores, or knowledge ever depend on size much more than now, a split could end a town for a reason that can be followed.
