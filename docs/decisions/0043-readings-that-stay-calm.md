# 0043: Readings that are true on every day, and that stay calm

- **Status:** accepted
- **Date:** 2026-12-26

## Context

The owner wants everything to be measured, as the tools of a computer measure its processor and its memory. A finished run keeps a count of the stores every hundred days, every person, every building, and the log. It does not keep everything for every day.

## Decision

- **A reading says when it holds.** `play/measures.ts` gives each one a value, a unit, a time, its past, and its reason. What no past day keeps is left out, and is never shown as if it held on that day.
- **Reasons come from the log,** in its own words, two sentences at most.
- **An alarm rises at once and falls slowly.** From 0.4 on, a reading asks for a place at a glance, and from 0.75 on, people are dying or soon will. After a trouble it keeps the last place for two and a half years.
- **People, food, power, and the weather stand there in calm times.** The owner named the weather and the wind. The weather is the wind where it can be felt, and the temperature elsewhere.

## What was measured

Seventeen colonies on eight worlds, day by day. The first version changed its glance up to 300 times in a century, because values wavered around a limit. Now it is 1 to 14 times for a colony that lives long.

| Colony | End | Of | Its own reading before | Any alarm before |
|---|---|---|---|---|
| Venus, luck 4 | Year 14 | Hunger | 0.7 years | 5.6 years |
| Starless, 1 | Year 55 | Lack of air | 1.2 years | 15 years |
| Undine, 4 | Year 95 | Hunger | 26 years | 38 years |
| Imagined 12, 3 | Year 71 | Hunger | 1.6 years | 3 years |
| Imagined 12, 1 | Year 49 | A plague | None | None |

A plague breaks out at once, and so does a storm that freezes people on its first day. Nothing in the record could warn of either.

Reading everything takes 0.3 ms in a town of 4,400 people, on a busy machine, and 35 to 75 ms once for each run.

## Consequences

The list of what the core would have to keep for better readings is in the [handover](../working/handover-interface.md#what-the-core-could-keep).
