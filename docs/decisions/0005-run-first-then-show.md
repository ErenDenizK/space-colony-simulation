# 0005: Compute the run first, then show it

- **Status:** accepted
- **Date:** 2026-12-25

## Context

A hundred years take between a tenth of a second and about eight seconds to compute. A visitor wants to move through time freely, and the descent has to stay smooth.

## Decision

- A worker computes the whole run. The page then shows any day of it from the record: statuses with dates, moves, deaths, and samples.
- The visitor does not see the future. The timeline fills up only as far as time has come, although the page knows the rest.
- One lit window is one person awake at home. A dying colony goes dark light by light.
- The page is plain HTML and TypeScript without a framework. It has few elements, and one picture behind them.

## Consequences

- Going back in time is instant and exact.
- An intervention in the middle of a run means computing it again. It goes on from a copy of the state on that day; see [0008](0008-what-if.md).
- The core has to keep a dated record of everything that the picture shows.
